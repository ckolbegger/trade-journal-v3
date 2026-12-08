import { type ReferenceCatalog } from '../catalog/reference-catalog';
import {
  CLOSE_REVIEW_TYPE_ID,
  DAILY_TRADE_REVIEW_TYPE_ID,
  PLAN_REFLECTION_TYPE_ID,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
  validatePlanReflectionInput,
  validatePositionChangeReflectionInput,
  type Journal,
  type PlanReflectionInput,
  type PositionChangeReflectionInput,
} from '../journal/journal';
import { type MarketData } from '../market-data/market-data';
import {
  getExchangeDateForInstant,
  nyseSessionCalendar,
} from '../market-data/session-calendar';
import type { PersistenceSeam } from '../persistence/idb';
import type { Clock } from '../shared/clock';
import type {
  ExecutionRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
  PlannedLegIntent,
  PlanVersionFactRecord,
  PositionChangeRecord,
  SerializedPlanBaseline,
  TradeRecordRow,
} from '../shared/domain-records';
import {
  ExactNumber,
  isNegative,
  isPositive,
  tryFromDecimalString,
  type SerializedRational,
} from '../shared/exact-number';
import { generateId } from '../shared/id';
import {
  buildValidatedOptionContractSpec,
  getStrategyShapeMeta,
  type ExerciseIntent,
  type OptionContractSpec,
  type PositionSide,
} from '../shared/instrument';
import type { RuntimeNotWritableResult } from '../shared/result';
import type { TradeRecord } from '../trade-record/trade-record';
import { assessTradePlan } from '../trade-analysis/assess-plan';
import { deriveTradePosition, type DerivedTradeState } from '../trade-analysis/derive';
import {
  diffStopDisciplineDeviationRecords,
  extractReplayReviewActions,
} from '../trade-analysis/replay';

export interface ConfirmPlanCommand {
  readonly accountId: string;
  readonly strategyId: string;
  readonly symbol: string;
  readonly quantity: string;
  readonly intendedEntryPrice: string;
  readonly stopPrice?: string;
  readonly targetPrice?: string;
  readonly contractMode?: 'Exact' | 'ObjectiveCriteria';
  readonly expirationDate?: string;
  readonly strike?: string;
  readonly lowerStrike?: string;
  readonly higherStrike?: string;
  readonly expirationRule?: string;
  readonly strikeRule?: string;
  readonly exerciseIntent?: ExerciseIntent;
  readonly optionStopPrice?: string;
  readonly spreadStopPrice?: string;
  readonly underlyingStopPrice?: string;
  readonly underlyingStopLossDollars?: string;
  readonly optionTargetPrice?: string;
  readonly spreadTargetPrice?: string;
  readonly underlyingTargetPrice?: string;
  readonly underlyingTargetRewardDollars?: string;
  readonly economicTime: string;
  readonly planReflection: PlanReflectionInput;
}

export interface ConfirmPlanFieldError {
  readonly field: string;
  readonly message: string;
}

export type ConfirmPlanResult =
  | {
      readonly status: 'Confirmed';
      readonly postCommit: {
        readonly trade: TradeRecordRow;
        readonly planFact: PlanVersionFactRecord;
        readonly journalEntry: JournalEntryRecord;
      };
    }
  | {
      readonly status: 'Rejected';
      readonly errors: readonly ConfirmPlanFieldError[];
    }
  | RuntimeNotWritableResult;

export interface OpeningExecutionInput {
  readonly plannedLegId?: string;
  readonly side?: 'Buy' | 'Sell';
  readonly quantity: string;
  readonly fillPrice: string;
  readonly fee: string;
  readonly plannedLegIntent: PlannedLegIntent;
  readonly optionContract?: OptionContractSpec;
}

export type PositionChangeReflectionDisposition =
  | ({ readonly kind: 'Complete' } & PositionChangeReflectionInput)
  | { readonly kind: 'Defer' }
  | { readonly kind: 'Decline'; readonly reason?: string };

export interface RecordPositionChangeCommand {
  readonly tradeId: string;
  readonly expectedFactRevision: number;
  readonly economicTime: string;
  readonly executions: readonly OpeningExecutionInput[];
  readonly closeReasonId?: string;
  readonly reflection: PositionChangeReflectionDisposition;
}

export type PositionChangeJournalOutcome =
  | { readonly kind: 'Entry'; readonly entry: JournalEntryRecord }
  | { readonly kind: 'Debt'; readonly debt: JournalDebtRecord }
  | { readonly kind: 'Decline'; readonly decline: JournalDeclineRecord };

export type RecordPositionChangeResult =
  | {
      readonly status: 'Recorded';
      readonly postCommit: {
        readonly trade: TradeRecordRow;
        readonly positionChange: PositionChangeRecord;
        readonly executions: readonly ExecutionRecord[];
        readonly derived: DerivedTradeState;
        readonly journalOutcome: PositionChangeJournalOutcome;
        readonly closeReviewDebt?: JournalDebtRecord;
      };
    }
  | {
      readonly status: 'Conflict';
      readonly currentFactRevision: number;
      readonly message: string;
    }
  | {
      readonly status: 'Rejected';
      readonly errors: readonly ConfirmPlanFieldError[];
    }
  | RuntimeNotWritableResult;

export interface TradeWorkflows {
  confirmPlan(command: ConfirmPlanCommand): Promise<ConfirmPlanResult>;
  recordPositionChange(command: RecordPositionChangeCommand): Promise<RecordPositionChangeResult>;
}

function positionSideToOrderSide(side: PositionSide): 'Buy' | 'Sell' {
  return side === 'Short' ? 'Sell' : 'Buy';
}

export function createTradeWorkflows(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
  readonly catalog: ReferenceCatalog;
  readonly tradeRecord: TradeRecord;
  readonly journal: Journal;
  readonly marketData: MarketData;
}): TradeWorkflows {
  const { persistence, clock, catalog, tradeRecord, journal, marketData } = options;

  return {
    async confirmPlan(command: ConfirmPlanCommand): Promise<ConfirmPlanResult> {
      const txResult = await persistence.runWriteTransaction(
        [
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'journal_definitions',
          'trades',
          'trade_facts',
          'journal_entries',
          'proj_trade_analysis_input',
        ],
        async (tx): Promise<Exclude<ConfirmPlanResult, RuntimeNotWritableResult>> => {
          const errors: ConfirmPlanFieldError[] = [];

          const [catalogSnapshot, definitions] = await Promise.all([
            catalog.loadSnapshotInTx(tx, {
              families: ['Institution', 'Account', 'Strategy'],
            }),
            journal.loadDefinitionsInTx(tx),
          ]);

          const activeAcct = catalogSnapshot.findActiveAccountWithInstitution(command.accountId);
          const account = activeAcct?.account;
          const institution = activeAcct?.institution;
          if (!activeAcct) {
            errors.push({
              field: 'accountId',
              message: 'Select an active brokerage Account under an active Institution.',
            });
          }

          const strategy = catalogSnapshot.findActiveStrategy(command.strategyId);
          if (!strategy) {
            errors.push({
              field: 'strategyId',
              message: 'Select an active Strategy.',
            });
          }

          const planAssessment = strategy
            ? assessTradePlan({
                strategyProductKey: strategy.productKey,
                strategyRoles: strategy.shape.roles,
                symbol: command.symbol,
                quantity: command.quantity,
                intendedEntryPrice: command.intendedEntryPrice,
                stopPrice: command.stopPrice,
                targetPrice: command.targetPrice,
                contractMode: command.contractMode,
                expirationDate: command.expirationDate,
                strike: command.strike,
                lowerStrike: command.lowerStrike,
                higherStrike: command.higherStrike,
                expirationRule: command.expirationRule,
                strikeRule: command.strikeRule,
                exerciseIntent: command.exerciseIntent,
                optionStopPrice: command.optionStopPrice,
                spreadStopPrice: command.spreadStopPrice,
                underlyingStopPrice: command.underlyingStopPrice,
                underlyingStopLossDollars: command.underlyingStopLossDollars,
                optionTargetPrice: command.optionTargetPrice,
                spreadTargetPrice: command.spreadTargetPrice,
                underlyingTargetPrice: command.underlyingTargetPrice,
                underlyingTargetRewardDollars: command.underlyingTargetRewardDollars,
              })
            : assessTradePlan({
                strategyProductKey: 'long-stock',
                symbol: command.symbol,
                quantity: command.quantity,
                intendedEntryPrice: command.intendedEntryPrice,
                stopPrice: command.stopPrice,
                targetPrice: command.targetPrice,
              });
          if (planAssessment.status === 'Rejected') {
            errors.push(...planAssessment.errors);
          }

          const definition = definitions.find(
            (d) =>
              d.id === command.planReflection.definitionId &&
              d.entryTypeId === PLAN_REFLECTION_TYPE_ID,
          );
          const reflectionCheck = validatePlanReflectionInput(definition, command.planReflection);
          if (!reflectionCheck.ok) {
            errors.push(...reflectionCheck.errors);
          }

          if (
            errors.length > 0 ||
            !account ||
            !institution ||
            !strategy ||
            planAssessment.status !== 'Accepted' ||
            !definition ||
            !reflectionCheck.ok
          ) {
            return { status: 'Rejected', errors };
          }

          const now = clock.nowIso();
          const tradeId = generateId('trd');
          const planFactId = generateId('fact');
          const entryId = generateId('jrn');

          const serializedBaseline: SerializedPlanBaseline = {
            riskPerShare: ExactNumber.toJSON(planAssessment.baseline.riskPerShare),
            rewardPerShare: ExactNumber.toJSON(planAssessment.baseline.rewardPerShare),
            originalPlannedRisk: ExactNumber.toJSON(planAssessment.baseline.originalPlannedRisk),
            originalPlannedReward: ExactNumber.toJSON(
              planAssessment.baseline.originalPlannedReward,
            ),
            plannedRewardToRisk: ExactNumber.toJSON(planAssessment.baseline.plannedRewardToRisk),
            originalPlannedRiskDisplay: planAssessment.baseline.originalPlannedRiskDisplay,
            originalPlannedRewardDisplay: planAssessment.baseline.originalPlannedRewardDisplay,
            plannedRewardToRiskDisplay: planAssessment.baseline.plannedRewardToRiskDisplay,
          };

          const plannedQuantity = ExactNumber.toJSON(planAssessment.quantity);
          const intendedEntryPrice = ExactNumber.toJSON(planAssessment.intendedEntryPrice);
          const stopPrice = ExactNumber.toJSON(planAssessment.stopPrice);
          const targetPrice = ExactNumber.toJSON(planAssessment.targetPrice);

          const optionMetaFields =
            planAssessment.instrumentKind === 'Option'
              ? {
                  instrumentKind: planAssessment.instrumentKind,
                  positionSide: planAssessment.positionSide,
                  multiplier: planAssessment.multiplier,
                  optionContract: planAssessment.optionContract,
                  selectionCriteria: planAssessment.selectionCriteria,
                  ...(planAssessment.plannedLegs
                    ? { plannedLegs: planAssessment.plannedLegs }
                    : {}),
                  ...(planAssessment.structureCashflow
                    ? { structureCashflow: planAssessment.structureCashflow }
                    : {}),
                  ...(planAssessment.exerciseIntent
                    ? { exerciseIntent: planAssessment.exerciseIntent }
                    : {}),
                  planConditions: planAssessment.conditions,
                }
              : {
                  instrumentKind: 'Stock' as const,
                  positionSide: 'Long' as const,
                  multiplier: 1 as const,
                };

          const trade: TradeRecordRow = {
            id: tradeId,
            accountId: account.id,
            institutionId: institution.id,
            strategyId: strategy.id,
            symbol: planAssessment.normalizedSymbol,
            lifecycleState: 'Planned',
            factRevision: 1,
            createdAt: now,
            updatedAt: now,
            plannedQuantity,
            intendedEntryPrice,
            stopPrice,
            targetPrice,
            baseline: serializedBaseline,
            ...optionMetaFields,
          };

          const planFact: PlanVersionFactRecord = {
            id: planFactId,
            kind: 'PlanVersion',
            tradeId,
            recordedSequence: 1,
            economicTime: command.economicTime,
            symbol: planAssessment.normalizedSymbol,
            plannedQuantity,
            intendedEntryPrice,
            stopPrice,
            targetPrice,
            thesis: reflectionCheck.thesis,
            invalidation: reflectionCheck.invalidation,
            baseline: serializedBaseline,
            ...optionMetaFields,
            recordedAt: now,
          };

          tradeRecord.stagePlanConfirmationInTx(tx, {
            trade,
            planFact,
            nowIso: now,
          });
          const journalEntry = journal.stagePlanReflectionInTx(tx, {
            entryId,
            tradeId,
            planFactId,
            definition,
            thesis: reflectionCheck.thesis,
            invalidation: reflectionCheck.invalidation,
            conviction: command.planReflection.conviction,
            primaryEmotion: command.planReflection.primaryEmotion,
            nowIso: now,
          });

          return {
            status: 'Confirmed',
            postCommit: {
              trade,
              planFact,
              journalEntry,
            },
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },

    async recordPositionChange(
      command: RecordPositionChangeCommand,
    ): Promise<RecordPositionChangeResult> {
      const txResult = await persistence.runWriteTransaction(
        [
          'trades',
          'trade_facts',
          'catalog_strategies',
          'position_changes',
          'executions',
          'lot_matches',
          'catalog_close_reasons',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
          'deviations',
          'journal_definitions',
          'journal_entries',
          'journal_debt',
          'journal_declines',
          'proj_trade_analysis_input',
        ],
        async (tx): Promise<Exclude<RecordPositionChangeResult, RuntimeNotWritableResult>> => {
          const bundle = await tradeRecord.loadTradeBundleInTx(tx, command.tradeId, {
            includeLotMatches: true,
            includeDeviations: true,
          });
          if (!bundle) {
            return {
              status: 'Rejected',
              errors: [{ field: 'tradeId', message: 'Trade not found.' }],
            };
          }
          const {
            trade,
            executions: existingExecs,
            lotMatches: existingLotMatches,
            deviations: existingDevs,
          } = bundle;

          if (trade.factRevision !== command.expectedFactRevision) {
            return {
              status: 'Conflict',
              currentFactRevision: trade.factRevision,
              message: 'Trade was modified since it was loaded.',
            };
          }

          if (trade.lifecycleState !== 'Planned' && trade.lifecycleState !== 'Open') {
            return {
              status: 'Rejected',
              errors: [
                {
                  field: 'tradeId',
                  message: `Cannot record a position change on a ${trade.lifecycleState} Trade.`,
                },
              ],
            };
          }

          const errors: ConfirmPlanFieldError[] = [];
          if (command.executions.length === 0) {
            errors.push({
              field: 'executions',
              message: 'Add at least one fill.',
            });
          }

          const [catalogSnapshot, definitions, journalHistory] = await Promise.all([
            catalog.loadSnapshotInTx(tx, {
              families: ['Strategy', 'CloseReason'],
            }),
            journal.loadDefinitionsInTx(tx),
            journal.loadTradeJournalHistoryInTx(tx, trade.id),
          ]);
          const strategy = catalogSnapshot.strategiesById.get(trade.strategyId);
          const tradeJournalEntries = journalHistory.entries;

          const stratMeta = getStrategyShapeMeta(strategy);
          const isOption =
            (trade.instrumentKind ?? stratMeta.instrumentKind) === 'Option';
          const isMultiLeg = stratMeta.isMultiLeg || (trade.plannedLegs?.length ?? 0) > 1;
          const positionSide = trade.positionSide ?? stratMeta.positionSide;
          const multiplier = trade.multiplier ?? stratMeta.multiplier;
          const structureCashflow = trade.structureCashflow ?? stratMeta.structureCashflow ?? null;
          const openingSide: 'Buy' | 'Sell' = positionSide === 'Short' ? 'Sell' : 'Buy';
          const plannedContract = trade.optionContract ?? null;
          const heldContract =
            existingExecs.find((e) => e.side === openingSide && e.optionContract)
              ?.optionContract ??
            (existingExecs.length > 0 ? plannedContract : null);
          const effectivePreCheckContract = heldContract ?? plannedContract;

          const parsedEconMs = Date.parse(command.economicTime);
          if (Number.isNaN(parsedEconMs)) {
            errors.push({
              field: 'economicTime',
              message: 'Execution Economic Time must be a valid timestamp.',
            });
          }
          const canonicalEconomicTime = Number.isNaN(parsedEconMs)
            ? command.economicTime
            : new Date(parsedEconMs).toISOString();
          const executionExchangeDate = Number.isNaN(parsedEconMs)
            ? null
            : getExchangeDateForInstant(new Date(parsedEconMs));

          const preCheck = deriveTradePosition({
            storedLifecycleState: trade.lifecycleState,
            plan: {
              strategyProductKey: strategy?.productKey ?? null,
              instrumentKind: isOption ? 'Option' : 'Stock',
              positionSide,
              multiplier,
              optionContract: effectivePreCheckContract,
              selectionCriteria: trade.selectionCriteria ?? null,
              plannedLegs: trade.plannedLegs,
              structureCashflow,
              plannedQuantity: trade.plannedQuantity,
              intendedEntryPrice: trade.intendedEntryPrice,
              stopPrice: trade.stopPrice,
              targetPrice: trade.targetPrice,
              planConditions: trade.planConditions,
            },
            originalPlannedRisk: trade.baseline.originalPlannedRisk,
            executions: existingExecs,
            calendar: nyseSessionCalendar,
          });

          const parsedExecs: {
            plannedLegId?: string;
            side: 'Buy' | 'Sell';
            quantity: ReturnType<typeof ExactNumber.toJSON>;
            fillPrice: ReturnType<typeof ExactNumber.toJSON>;
            fee: ReturnType<typeof ExactNumber.toJSON>;
            plannedLegIntent: PlannedLegIntent;
            optionContract?: OptionContractSpec;
          }[] = [];

          let resolvedContractKey: string | null = heldContract?.occKey ?? null;
          let resolvedHeldContract: OptionContractSpec | null = heldContract;

          const plannedLegs = trade.plannedLegs ?? [];
          const plannedLegById = new Map(plannedLegs.map((l) => [l.id, l]));
          const knownLegKeys = new Set(preCheck.legs.map((l) => l.legKey));

          command.executions.forEach((ex, idx) => {
            const qty = tryFromDecimalString(ex.quantity);
            if (!qty || !isPositive(qty)) {
              errors.push({
                field: `executions[${idx}].quantity`,
                message: `Fill #${idx + 1}: ${isOption ? 'Contract' : 'Share'} quantity must be positive.`,
              });
            } else if (isOption && qty.den !== 1n) {
              errors.push({
                field: `executions[${idx}].quantity`,
                message: `Fill #${idx + 1}: Contract quantity must be a whole number.`,
              });
            }

            let resolvedSide: 'Buy' | 'Sell';
            let normalizedPlannedLegId: string | undefined;
            let execContract = ex.optionContract;
            let contractFieldInvalid = false;
            let isOpeningRow = true;
            let expForZeroCheck: string | null = null;

            if (isMultiLeg) {
              normalizedPlannedLegId = ex.plannedLegId?.trim() || undefined;
              const matchedPlannedLeg = normalizedPlannedLegId
                ? plannedLegById.get(normalizedPlannedLegId)
                : undefined;
              if (normalizedPlannedLegId && !matchedPlannedLeg) {
                contractFieldInvalid = true;
                errors.push({
                  field: `executions[${idx}].plannedLegId`,
                  message: `Fill #${idx + 1}: Unknown planned leg "${normalizedPlannedLegId}".`,
                });
              }

              const fallbackSide = matchedPlannedLeg
                ? positionSideToOrderSide(matchedPlannedLeg.side)
                : undefined;
              const maybeSide = ex.side ?? fallbackSide;
              if (!maybeSide) {
                contractFieldInvalid = true;
                errors.push({
                  field: `executions[${idx}].side`,
                  message: `Fill #${idx + 1}: Specify Buy or Sell side.`,
                });
                resolvedSide = 'Buy';
              } else {
                resolvedSide = maybeSide;
              }

              if (execContract) {
                const contractRes = buildValidatedOptionContractSpec({
                  underlyingSymbol: execContract.underlyingSymbol,
                  expirationDate: execContract.expirationDate,
                  strike: execContract.strike,
                  right: execContract.right,
                  minExpirationDate: null,
                });
                const matchesUnderlying =
                  execContract.underlyingSymbol.trim().toUpperCase() === trade.symbol;
                if (!contractRes.ok || !matchesUnderlying) {
                  contractFieldInvalid = true;
                  errors.push({
                    field: `executions[${idx}].optionContract`,
                    message: `Fill #${idx + 1}: Option contract must be a valid ${trade.symbol} option contract with positive strike.`,
                  });
                } else {
                  execContract = {
                    ...execContract,
                    ...contractRes.spec,
                  };
                }
              } else if (matchedPlannedLeg?.optionContract) {
                execContract = matchedPlannedLeg.optionContract;
              } else {
                contractFieldInvalid = true;
                errors.push({
                  field: `executions[${idx}].optionContract`,
                  message: `Fill #${idx + 1}: Specify the exact option contract filled.`,
                });
              }

              if (!contractFieldInvalid && execContract) {
                const sameSide: PositionSide = resolvedSide === 'Sell' ? 'Short' : 'Long';
                const oppositeSide: PositionSide = resolvedSide === 'Sell' ? 'Long' : 'Short';
                let targetLegSide: PositionSide;
                if (matchedPlannedLeg && ex.plannedLegIntent === 'PlannedLeg') {
                  targetLegSide = matchedPlannedLeg.side;
                  isOpeningRow = resolvedSide === positionSideToOrderSide(targetLegSide);
                } else {
                  // Without a PlannedLeg mapping, an opposite-side execution closes any known queue for that contract.
                  const oppKey = `${execContract.occKey}::${oppositeSide}`;
                  if (knownLegKeys.has(oppKey)) {
                    targetLegSide = oppositeSide;
                    isOpeningRow = false;
                  } else {
                    targetLegSide = sameSide;
                    isOpeningRow = true;
                  }
                }

                if (
                  isOpeningRow &&
                  executionExchangeDate &&
                  execContract.expirationDate < executionExchangeDate
                ) {
                  contractFieldInvalid = true;
                  errors.push({
                    field: `executions[${idx}].optionContract`,
                    message: `Fill #${idx + 1}: Contract expiration date cannot be earlier than execution date.`,
                  });
                } else {
                  knownLegKeys.add(`${execContract.occKey}::${targetLegSide}`);
                  expForZeroCheck = execContract.expirationDate;
                }
              }
            } else {
              resolvedSide = ex.side ?? openingSide;
              isOpeningRow = resolvedSide === openingSide;
              if (existingExecs.length === 0 && resolvedSide !== openingSide) {
                errors.push({
                  field: 'executions',
                  message: `${strategy?.currentLabel ?? 'Strategy'} opens with ${openingSide} fills.`,
                });
              }

              if (isOption) {
                if (execContract) {
                  const expectedRight =
                    stratMeta.right ?? effectivePreCheckContract?.right ?? null;
                  const contractRes = buildValidatedOptionContractSpec({
                    underlyingSymbol: execContract.underlyingSymbol,
                    expirationDate: execContract.expirationDate,
                    strike: execContract.strike,
                    right: execContract.right,
                    minExpirationDate: isOpeningRow ? executionExchangeDate : null,
                  });
                  const matchesTrade =
                    expectedRight !== null &&
                    execContract.underlyingSymbol.trim().toUpperCase() === trade.symbol &&
                    execContract.right === expectedRight;
                  if (!contractRes.ok || !matchesTrade) {
                    contractFieldInvalid = true;
                    const onlyExpiredBeforeExec =
                      matchesTrade &&
                      !contractRes.ok &&
                      contractRes.errors.length === 1 &&
                      contractRes.errors[0]!.code === 'ExpirationBeforeMinDate';
                    errors.push({
                      field: `executions[${idx}].optionContract`,
                      message: !expectedRight
                        ? `Fill #${idx + 1}: Option strategy metadata is missing expected option right.`
                        : onlyExpiredBeforeExec
                          ? `Fill #${idx + 1}: ${contractRes.errors[0]!.message}`
                          : `Fill #${idx + 1}: Option contract must be a valid ${trade.symbol} ${expectedRight} contract with positive strike.`,
                    });
                  } else if (
                    resolvedContractKey !== null &&
                    contractRes.spec.occKey !== resolvedContractKey
                  ) {
                    contractFieldInvalid = true;
                    errors.push({
                      field: `executions[${idx}].optionContract`,
                      message: `Fill #${idx + 1}: Option contract ${contractRes.spec.occKey} does not match held contract ${resolvedContractKey}.`,
                    });
                  } else {
                    execContract = {
                      ...execContract,
                      ...contractRes.spec,
                    };
                    resolvedContractKey = resolvedContractKey ?? contractRes.spec.occKey;
                    resolvedHeldContract = resolvedHeldContract ?? execContract;
                  }
                } else if (isOpeningRow) {
                  const inheritedContract =
                    resolvedHeldContract ?? (resolvedContractKey === null ? plannedContract : null);
                  if (!inheritedContract) {
                    contractFieldInvalid = true;
                    errors.push({
                      field: `executions[${idx}].optionContract`,
                      message: `Fill #${idx + 1}: Specify the exact option contract filled.`,
                    });
                  } else if (
                    executionExchangeDate &&
                    inheritedContract.expirationDate < executionExchangeDate
                  ) {
                    contractFieldInvalid = true;
                    errors.push({
                      field: `executions[${idx}].optionContract`,
                      message: `Fill #${idx + 1}: Contract expiration date cannot be earlier than execution date.`,
                    });
                  } else {
                    execContract = inheritedContract;
                    resolvedContractKey = resolvedContractKey ?? inheritedContract.occKey;
                    resolvedHeldContract = resolvedHeldContract ?? inheritedContract;
                  }
                }
              }

              expForZeroCheck =
                resolvedHeldContract?.expirationDate ??
                effectivePreCheckContract?.expirationDate ??
                null;
            }

            const allowZeroPrice =
              isOption &&
              !isOpeningRow &&
              expForZeroCheck !== null &&
              executionExchangeDate !== null &&
              executionExchangeDate >= expForZeroCheck;
            const price = tryFromDecimalString(ex.fillPrice);
            const validPrice =
              price !== null && (allowZeroPrice ? !isNegative(price) : isPositive(price));
            if (!validPrice) {
              errors.push({
                field: `executions[${idx}].fillPrice`,
                message:
                  isOption && !isOpeningRow && price !== null && !isNegative(price)
                    ? `Fill #${idx + 1}: $0.00 option closing fill is only allowed on or after expiration.`
                    : `Fill #${idx + 1}: Fill price must be greater than zero.`,
              });
            }
            const fee = tryFromDecimalString(ex.fee.trim() === '' ? '0' : ex.fee);
            if (!fee || isNegative(fee)) {
              errors.push({
                field: `executions[${idx}].fee`,
                message: `Fill #${idx + 1}: Fee cannot be negative.`,
              });
            }

            if (
              !contractFieldInvalid &&
              qty &&
              isPositive(qty) &&
              validPrice &&
              price &&
              fee &&
              !isNegative(fee)
            ) {
              parsedExecs.push({
                ...(normalizedPlannedLegId ? { plannedLegId: normalizedPlannedLegId } : {}),
                side: resolvedSide,
                quantity: ExactNumber.toJSON(qty),
                fillPrice: ExactNumber.toJSON(price),
                fee: ExactNumber.toJSON(fee),
                plannedLegIntent: ex.plannedLegIntent,
                ...(isOption && execContract ? { optionContract: execContract } : {}),
              });
            }
          });

          // Pre-mutation integrity agreement check: never auto-repair disagreeing stored state
          if (preCheck.integrityDisagreement) {
            return {
              status: 'Rejected',
              errors: [
                {
                  field: 'tradeId',
                  message: `Facts can't be replayed: stored lifecycle (${trade.lifecycleState}) disagrees with derived state (${preCheck.derivedLifecycleState}).`,
                },
              ],
            };
          }

          const pcDefinition = [...definitions]
            .filter((d) => d.entryTypeId === POSITION_CHANGE_REFLECTION_TYPE_ID)
            .sort((a, b) => b.revision - a.revision)[0];

          let validatedNote: string | undefined;
          if (command.reflection.kind === 'Complete') {
            const check = validatePositionChangeReflectionInput(pcDefinition, command.reflection);
            if (!check.ok) {
              errors.push(...check.errors);
            } else {
              validatedNote = check.note;
            }
          } else if (command.reflection.kind === 'Defer' && !pcDefinition) {
            errors.push({
              field: 'reflection',
              message: 'Position Change Reflection definition is missing; cannot snapshot Debt.',
            });
          }

          if (errors.length > 0) {
            return { status: 'Rejected', errors };
          }

          const now = clock.nowIso();
          const nextFactRevision = trade.factRevision + 1;
          const positionChangeId = generateId('pc');
          let seq = existingExecs.length + 2;

          const newExecRecords: ExecutionRecord[] = parsedExecs.map((p) => ({
            id: generateId('exec'),
            tradeId: trade.id,
            positionChangeId,
            side: p.side,
            quantity: p.quantity,
            fillPrice: p.fillPrice,
            fee: p.fee,
            plannedLegIntent: p.plannedLegIntent,
            ...(p.plannedLegId ? { plannedLegId: p.plannedLegId } : {}),
            ...(p.optionContract ? { optionContract: p.optionContract } : {}),
            economicTime: canonicalEconomicTime,
            recordedSequence: seq++,
            recordedAt: now,
          }));

          const allExecs = [...existingExecs, ...newExecRecords];
          const derived = deriveTradePosition({
            storedLifecycleState: 'Open',
            plan: {
              strategyProductKey: strategy?.productKey ?? null,
              instrumentKind: isOption ? 'Option' : 'Stock',
              positionSide,
              multiplier,
              optionContract: plannedContract ?? resolvedHeldContract,
              selectionCriteria: trade.selectionCriteria ?? null,
              plannedLegs: trade.plannedLegs,
              structureCashflow,
              plannedQuantity: trade.plannedQuantity,
              intendedEntryPrice: trade.intendedEntryPrice,
              stopPrice: trade.stopPrice,
              targetPrice: trade.targetPrice,
              planConditions: trade.planConditions,
            },
            originalPlannedRisk: trade.baseline.originalPlannedRisk,
            executions: allExecs,
            calendar: nyseSessionCalendar,
          });

          if (derived.oversold) {
            return {
              status: 'Rejected',
              errors: [
                {
                  field: 'executions',
                  message: `Closing quantity exceeds ${isOption ? 'contracts' : 'shares'} open at that execution time.`,
                },
              ],
            };
          }

          const requestedCloseReasonId = command.closeReasonId?.trim() || undefined;
          let activeCloseReasonId: string | undefined;
          let closeReviewDef: (typeof definitions)[number] | undefined;
          if (derived.derivedLifecycleState === 'Closed') {
            const matchedReason = catalogSnapshot.findActiveCloseReason(requestedCloseReasonId);
            if (!matchedReason) {
              return {
                status: 'Rejected',
                errors: [
                  {
                    field: 'closeReasonId',
                    message: 'Select an active Close Reason when closing a Trade.',
                  },
                ],
              };
            }
            activeCloseReasonId = matchedReason.id;
            closeReviewDef = [...definitions]
              .filter((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID)
              .sort((a, b) => b.revision - a.revision)[0];
            if (!closeReviewDef) {
              return {
                status: 'Rejected',
                errors: [
                  {
                    field: 'closeReview',
                    message:
                      'Close Review form definition is missing; cannot schedule Close Review obligation.',
                  },
                ],
              };
            }
          } else if (requestedCloseReasonId !== undefined) {
            return {
              status: 'Rejected',
              errors: [
                {
                  field: 'closeReasonId',
                  message: 'Close Reason applies only when closing all remaining shares.',
                },
              ],
            };
          }

          const latestDisposalTime =
            derived.lotMatches.reduce<string | null>(
              (latest, m) =>
                latest === null || m.disposedAtEconomicTime > latest
                  ? m.disposedAtEconomicTime
                  : latest,
              null,
            ) ?? canonicalEconomicTime;

          const positionChange: PositionChangeRecord = {
            id: positionChangeId,
            tradeId: trade.id,
            recordedSequence: nextFactRevision,
            economicTime: command.economicTime,
            executionIds: newExecRecords.map((e) => e.id),
            recordedAt: now,
          };

          const stagedFacts = tradeRecord.stagePositionChangeFactsInTx(tx, {
            trade,
            expectedFactRevision: command.expectedFactRevision,
            positionChange,
            newExecutions: newExecRecords,
            allExecutionsCount: allExecs.length,
            derived,
            existingLotMatches,
            existingDeviations: existingDevs,
            closeReasonId: activeCloseReasonId,
            closedAt:
              derived.derivedLifecycleState === 'Closed' ? latestDisposalTime : undefined,
            nowIso: now,
            generateId,
          });
          if (!stagedFacts.ok) {
            return {
              status: 'Conflict',
              currentFactRevision: stagedFacts.currentRevision,
              message: 'Trade was modified since it was loaded.',
            };
          }
          const updatedTrade = stagedFacts.updatedTrade;

          const reviewActions = extractReplayReviewActions(
            tradeJournalEntries,
            DAILY_TRADE_REVIEW_TYPE_ID,
          );
          const occKeys = new Set<string>();
          if (derived.activeOptionContract) {
            occKeys.add(derived.activeOptionContract.occKey);
          }
          for (const c of derived.activeOptionContracts) {
            occKeys.add(c.occKey);
          }
          for (const leg of trade.plannedLegs ?? []) {
            if (leg.optionContract) occKeys.add(leg.optionContract.occKey);
          }
          const symbolsToLoad = [trade.symbol, ...occKeys];
          const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
            tx,
            symbolsToLoad,
            { includeBars: false },
          );
          const toMarkPoints = (
            marks: readonly { readonly sessionDate: string; readonly price: SerializedRational }[],
          ) => marks.map((m) => ({ sessionDate: m.sessionDate, price: m.price }));
          const effectiveSymMarks = toMarkPoints(marketSeries.marksBySymbol.get(trade.symbol) ?? []);
          const effectiveOptMarks =
            !isMultiLeg && isOption && derived.activeOptionContract
              ? toMarkPoints(marketSeries.marksBySymbol.get(derived.activeOptionContract.occKey) ?? [])
              : [];
          const effectiveOptionMarksByOccKey = isMultiLeg
            ? new Map(
                [...occKeys].map((occKey) => [
                  occKey,
                  toMarkPoints(marketSeries.marksBySymbol.get(occKey) ?? []),
                ]),
              )
            : undefined;
          const stopDevWrites = diffStopDisciplineDeviationRecords({
            tradeId: trade.id,
            isMultiLeg,
            structureCashflow,
            plannedLegs: trade.plannedLegs,
            instrumentKind: isOption ? 'Option' : 'Stock',
            positionSide,
            multiplier,
            optionContract: derived.activeOptionContract,
            plannedQuantity: trade.plannedQuantity,
            stopPrice: trade.stopPrice,
            planConditions: trade.planConditions,
            executions: allExecs,
            effectiveMarks: effectiveSymMarks,
            effectiveOptionMarks: effectiveOptMarks,
            ...(effectiveOptionMarksByOccKey ? { effectiveOptionMarksByOccKey } : {}),
            reviewActions,
            existingDeviations: existingDevs,
            nowIso: now,
            generateId,
            calendar: nyseSessionCalendar,
          });
          tradeRecord.stageStopDisciplineDeviationsInTx(tx, stopDevWrites);

          const journalOutcome: PositionChangeJournalOutcome =
            journal.stagePositionChangeReflectionOrDeclineInTx(tx, {
              tradeId: trade.id,
              positionChangeId,
              disposition:
                command.reflection.kind === 'Complete'
                  ? {
                      kind: 'Complete',
                      definition: pcDefinition!,
                      decisionMode: command.reflection.decisionMode,
                      primaryEmotion: command.reflection.primaryEmotion,
                      decisionConfidence: command.reflection.decisionConfidence,
                      note: validatedNote,
                    }
                  : command.reflection.kind === 'Defer'
                    ? {
                        kind: 'Defer',
                        definition: pcDefinition!,
                      }
                    : {
                        kind: 'Decline',
                        reason: command.reflection.reason,
                      },
              nowIso: now,
              generateId,
            });

          const closeReviewDebt =
            derived.derivedLifecycleState === 'Closed' && closeReviewDef
              ? journal.stageCloseReviewDebtInTx(tx, {
                  tradeId: trade.id,
                  positionChangeId,
                  closeReviewDefinition: closeReviewDef,
                  closedAtIso: latestDisposalTime,
                  nowIso: now,
                  generateId,
                })
              : undefined;

          return {
            status: 'Recorded',
            postCommit: {
              trade: updatedTrade,
              positionChange,
              executions: newExecRecords,
              derived,
              journalOutcome,
              ...(closeReviewDebt ? { closeReviewDebt } : {}),
            },
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },
  };
}
