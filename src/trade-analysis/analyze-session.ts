import type {
  ExecutionRecord,
  JournalEntryRecord,
  MarketMarkRecord,
  TradeLifecycleState,
  TradeRecordRow,
} from '../shared/domain-records';
import {
  cmp,
  ExactNumber,
  formatMarkRaw,
  formatQuantityString,
  fromInteger,
  isPositive,
  toMoneyString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  formatOptionContractLabel,
  formatOptionContractShort,
  getStrategyShapeMeta,
  type OptionContractSpec,
  type OptionRight,
  type PositionSide,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../shared/instrument';
import { resolveEffectiveStructureCashflow } from './session-valuation';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  deriveTradePosition,
  deriveTradePositionAsOfSession,
  type DerivedLegState,
  type DerivedTradeState,
} from './derive';
import {
  computeTradeStanding,
  evaluateTrade,
  resolveSynchronizedPriorMarks,
  type MarkPointInput,
  type TradeEvaluation,
  type TradeStanding,
} from './evaluate';
import {
  assembleTradeReplayInput,
  extractReplayReviewActions,
  replayTrade,
  type TradeReplayInput,
  type TradeReplayModel,
} from './replay';

export interface StrategyShapeInput {
  readonly productKey?: string | null;
  readonly shape?: {
    readonly roles: readonly {
      readonly instrument: 'Stock' | 'Call' | 'Put';
      readonly side: 'Long' | 'Short';
      readonly relativeQuantity?: number;
    }[];
  };
}

export interface ResolvedTradeShape {
  readonly isMultiLeg: boolean;
  readonly structureCashflow: StructureCashflow | null;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly optionRight: OptionRight | null;
  readonly multiplier: 1 | 100;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly activeOptionContracts: readonly OptionContractSpec[];
  readonly strategyProductKey: string | null;
}

/**
 * Resolves canonical trade shape and active option contract across stored Trade fields,
 * Strategy metadata, and sorted opening executions.
 */
export function resolveTradeShapeAndContract(
  trade: Pick<
    TradeRecordRow,
    | 'instrumentKind'
    | 'positionSide'
    | 'multiplier'
    | 'optionContract'
    | 'plannedLegs'
    | 'structureCashflow'
    | 'selectionCriteria'
  >,
  strategy: StrategyShapeInput | null | undefined,
  sortedExecs: readonly ExecutionRecord[],
): ResolvedTradeShape {
  const stratMeta = getStrategyShapeMeta(strategy);
  const isMultiLeg = stratMeta.isMultiLeg || (trade.plannedLegs?.length ?? 0) > 1;
  const structureCashflow = trade.structureCashflow ?? stratMeta.structureCashflow ?? null;
  const instrumentKind: TradeInstrumentKind =
    trade.instrumentKind ??
    (isMultiLeg || trade.optionContract ? 'Option' : stratMeta.instrumentKind);
  const positionSide: PositionSide = trade.positionSide ?? stratMeta.positionSide;
  const multiplier: 1 | 100 = trade.multiplier ?? (instrumentKind === 'Option' ? 100 : 1);
  const openingSide = positionSide === 'Short' ? 'Sell' : 'Buy';

  const contractsByKey = new Map<string, OptionContractSpec>();
  if (isMultiLeg) {
    for (const ex of sortedExecs) {
      if (ex.optionContract && !contractsByKey.has(ex.optionContract.occKey)) {
        contractsByKey.set(ex.optionContract.occKey, ex.optionContract);
      }
    }
    if (contractsByKey.size === 0) {
      for (const leg of trade.plannedLegs ?? []) {
        if (leg.optionContract && !contractsByKey.has(leg.optionContract.occKey)) {
          contractsByKey.set(leg.optionContract.occKey, leg.optionContract);
        }
      }
    }
  }
  const activeOptionContracts = isMultiLeg ? [...contractsByKey.values()] : [];
  const activeOptionContract =
    !isMultiLeg && instrumentKind === 'Option'
      ? (sortedExecs.find((ex) => ex.side === openingSide && ex.optionContract)?.optionContract ??
        trade.optionContract ??
        null)
      : null;
  if (!isMultiLeg && activeOptionContract) {
    activeOptionContracts.push(activeOptionContract);
  }
  const optionRight =
    activeOptionContract?.right ?? activeOptionContracts[0]?.right ?? stratMeta.right;
  return {
    isMultiLeg,
    structureCashflow,
    instrumentKind,
    positionSide,
    optionRight,
    multiplier,
    activeOptionContract,
    activeOptionContracts,
    strategyProductKey: strategy?.productKey ?? null,
  };
}

export interface TradePlanAnalysisInput {
  readonly strategyProductKey: string | null;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly multiplier: 1 | 100;
  readonly optionContract: OptionContractSpec | null;
  readonly selectionCriteria: TradeRecordRow['selectionCriteria'];
  readonly plannedLegs: TradeRecordRow['plannedLegs'];
  readonly structureCashflow: StructureCashflow | null;
  readonly plannedQuantity: SerializedRational;
  readonly intendedEntryPrice: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly planConditions: TradeRecordRow['planConditions'];
}

export function buildPlanAnalysisInput(
  trade: TradeRecordRow,
  shape: ResolvedTradeShape,
  optionContractOverride?: OptionContractSpec | null,
): TradePlanAnalysisInput {
  return {
    strategyProductKey: shape.strategyProductKey,
    instrumentKind: shape.instrumentKind,
    positionSide: shape.positionSide,
    multiplier: shape.multiplier,
    optionContract:
      optionContractOverride !== undefined
        ? optionContractOverride
        : (trade.optionContract ?? null),
    selectionCriteria: trade.selectionCriteria ?? null,
    plannedLegs: trade.plannedLegs,
    structureCashflow: shape.structureCashflow,
    plannedQuantity: trade.plannedQuantity,
    intendedEntryPrice: trade.intendedEntryPrice,
    stopPrice: trade.stopPrice,
    targetPrice: trade.targetPrice,
    planConditions: trade.planConditions,
  };
}

export interface SymbolMarkFrame {
  readonly todayMark: MarketMarkRecord | null;
  readonly priorMark: MarketMarkRecord | null;
  readonly todayUnavailableAcknowledged: boolean;
}

export function resolveSymbolFrame(
  symbol: string,
  expectedSessionDate: string,
  marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>,
  ackSet: ReadonlySet<string>,
): SymbolMarkFrame {
  const symMarks = marksBySymbol.get(symbol) ?? [];
  const todayMark = symMarks.find((m) => m.sessionDate === expectedSessionDate) ?? null;
  const priorMarks = symMarks
    .filter((m) => m.sessionDate < expectedSessionDate)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  const priorMark = priorMarks[0] ?? null;
  return {
    todayMark,
    priorMark,
    todayUnavailableAcknowledged: ackSet.has(`${symbol}::${expectedSessionDate}`),
  };
}

export interface TradeSessionAnalysis {
  readonly shape: ResolvedTradeShape;
  readonly derived: DerivedTradeState;
  readonly priorDerived: DerivedTradeState | null;
  readonly entrySessionDate: string | undefined;
  readonly syncPrior: {
    readonly priorUnderlyingMark: MarketMarkRecord | null;
    readonly priorOptionMark: MarketMarkRecord | null;
    readonly priorOptionMarksByOccKey?: ReadonlyMap<string, MarketMarkRecord>;
  } | null;
  readonly evaluation: TradeEvaluation | null;
  readonly standing: TradeStanding;
}

/**
 * Unified per-session trade derivation, synchronized prior-session OV-04 fallback,
 * Plan condition evaluation, and standing projection.
 * Always forwards `optionRight` (even when `optionContract` is ObjectiveCriteria null)
 * and `trade.baseline.originalPlannedRisk`.
 */
export function analyzeTradeAsOfSession(params: {
  readonly trade: TradeRecordRow;
  readonly strategy: StrategyShapeInput | null | undefined;
  readonly sortedExecutions: readonly ExecutionRecord[];
  readonly asOfSessionDate: string;
  readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly ackSet: ReadonlySet<string>;
  readonly calendar: Pick<
    TradeAnalysisCalendar,
    | 'getExchangeDateForInstant'
    | 'countTradingSessionsBetween'
    | 'calendarDaysBetween'
    | 'formatSessionDateShort'
  >;
  readonly storedLifecycleStateOverride?: TradeLifecycleState;
  readonly evaluateOpen?: boolean;
}): TradeSessionAnalysis {
  const {
    trade,
    strategy,
    sortedExecutions,
    asOfSessionDate,
    marksBySymbol,
    ackSet,
    calendar,
  } = params;

  const shape = resolveTradeShapeAndContract(trade, strategy, sortedExecutions);
  const storedLifecycleState = params.storedLifecycleStateOverride ?? trade.lifecycleState;
  const planInput = buildPlanAnalysisInput(trade, shape);
  const derived = deriveTradePosition({
    storedLifecycleState,
    plan: planInput,
    originalPlannedRisk: trade.baseline.originalPlannedRisk,
    executions: sortedExecutions,
    calendar,
  });

  const entrySessionDate =
    sortedExecutions.length > 0
      ? calendar.getExchangeDateForInstant(new Date(sortedExecutions[0]!.economicTime))
      : undefined;

  const shouldEvaluate = params.evaluateOpen ?? storedLifecycleState === 'Open';
  if (!shouldEvaluate) {
    return {
      shape,
      derived,
      priorDerived: null,
      entrySessionDate,
      syncPrior: null,
      evaluation: null,
      standing: { kind: 'Unmarked' },
    };
  }

  const uFrame = resolveSymbolFrame(trade.symbol, asOfSessionDate, marksBySymbol, ackSet);

  if (shape.isMultiLeg) {
    // Only legs carrying an open lot and average basis participate in synchronized evaluation.
    const openLegs = derived.legs.filter(
      (l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null,
    );
    const todayOptionMarksByOccKey = new Map<string, MarkPointInput>();
    const todayOptionUnavailableAcknowledgedByOccKey = new Set<string>();
    for (const leg of openLegs) {
      const occKey = leg.optionContract.occKey;
      const frame = resolveSymbolFrame(occKey, asOfSessionDate, marksBySymbol, ackSet);
      if (frame.todayMark) {
        todayOptionMarksByOccKey.set(occKey, {
          sessionDate: frame.todayMark.sessionDate,
          price: frame.todayMark.price,
        });
      }
      if (frame.todayUnavailableAcknowledged) {
        todayOptionUnavailableAcknowledgedByOccKey.add(occKey);
      }
    }

    // OV-04 synchronized prior-context search: walk backwards through prior Underlying Marks
    // until we find the latest session where every leg open on THAT session had a recorded Mark.
    const candidateUMarks = (marksBySymbol.get(trade.symbol) ?? [])
      .filter(
        (m) =>
          m.sessionDate < asOfSessionDate &&
          (!entrySessionDate || m.sessionDate >= entrySessionDate),
      )
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));

    let priorUnderlyingMark: MarketMarkRecord | null = null;
    let priorDerived: DerivedTradeState | null = null;
    const priorOptRecordsByOcc = new Map<string, MarketMarkRecord>();
    const priorOptionMarksByOccKey = new Map<string, MarkPointInput>();

    for (const candU of candidateUMarks) {
      const candDerived = deriveTradePositionAsOfSession({
        storedLifecycleState,
        plan: planInput,
        originalPlannedRisk: trade.baseline.originalPlannedRisk,
        executions: sortedExecutions,
        asOfSessionDate: candU.sessionDate,
        calendar,
      });
      const candOpenLegs = candDerived.legs.filter(
        (l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null,
      );
      if (candOpenLegs.length === 0) continue;

      const candOptRecords = new Map<string, MarketMarkRecord>();
      let allPresent = true;
      for (const leg of candOpenLegs) {
        const occKey = leg.optionContract.occKey;
        const m = (marksBySymbol.get(occKey) ?? []).find(
          (mk) => mk.sessionDate === candU.sessionDate,
        );
        if (!m) {
          allPresent = false;
          break;
        }
        candOptRecords.set(occKey, m);
      }
      if (allPresent) {
        priorUnderlyingMark = candU;
        priorDerived = candDerived;
        for (const [k, rec] of candOptRecords.entries()) {
          priorOptRecordsByOcc.set(k, rec);
          priorOptionMarksByOccKey.set(k, { sessionDate: rec.sessionDate, price: rec.price });
        }
        break;
      }
    }

    const evaluation = evaluateTrade({
      derived,
      priorDerived,
      plan: {
        symbol: trade.symbol,
        isMultiLeg: true,
        structureCashflow: shape.structureCashflow,
        instrumentKind: shape.instrumentKind,
        positionSide: shape.positionSide,
        optionRight: shape.optionRight,
        multiplier: shape.multiplier,
        optionContract: null,
        plannedLegs: trade.plannedLegs,
        plannedQuantity: trade.plannedQuantity,
        stopPrice: trade.stopPrice,
        targetPrice: trade.targetPrice,
        planConditions: trade.planConditions,
      },
      originalPlannedRisk: trade.baseline.originalPlannedRisk,
      expectedSessionDate: asOfSessionDate,
      entrySessionDate,
      todayMark: uFrame.todayMark
        ? { sessionDate: uFrame.todayMark.sessionDate, price: uFrame.todayMark.price }
        : null,
      priorMark: priorUnderlyingMark
        ? { sessionDate: priorUnderlyingMark.sessionDate, price: priorUnderlyingMark.price }
        : null,
      todayOptionMarksByOccKey,
      priorOptionMarksByOccKey,
      todayUnavailableAcknowledged: uFrame.todayUnavailableAcknowledged,
      todayOptionUnavailableAcknowledgedByOccKey,
      calendar,
    });

    return {
      shape,
      derived,
      priorDerived,
      entrySessionDate,
      syncPrior: {
        priorUnderlyingMark,
        priorOptionMark: null,
        priorOptionMarksByOccKey: priorOptRecordsByOcc,
      },
      evaluation,
      standing: computeTradeStanding(evaluation),
    };
  }

  const activeContract = derived.activeOptionContract ?? shape.activeOptionContract;
  const oFrame = activeContract
    ? resolveSymbolFrame(activeContract.occKey, asOfSessionDate, marksBySymbol, ackSet)
    : null;

  const syncPrior = resolveSynchronizedPriorMarks({
    underlyingMarks: marksBySymbol.get(trade.symbol) ?? [],
    optionMarks: activeContract ? (marksBySymbol.get(activeContract.occKey) ?? []) : null,
    expectedSessionDate: asOfSessionDate,
    entrySessionDate,
  });

  const priorDerived = syncPrior.priorUnderlyingMark
    ? deriveTradePositionAsOfSession({
        storedLifecycleState,
        plan: planInput,
        originalPlannedRisk: trade.baseline.originalPlannedRisk,
        executions: sortedExecutions,
        asOfSessionDate: syncPrior.priorUnderlyingMark.sessionDate,
        calendar,
      })
    : null;

  const evaluation = evaluateTrade({
    derived,
    priorDerived,
    plan: {
      symbol: trade.symbol,
      instrumentKind: shape.instrumentKind,
      positionSide: shape.positionSide,
      optionRight: shape.optionRight,
      multiplier: shape.multiplier,
      optionContract: activeContract,
      plannedQuantity: trade.plannedQuantity,
      stopPrice: trade.stopPrice,
      targetPrice: trade.targetPrice,
      planConditions: trade.planConditions,
    },
    originalPlannedRisk: trade.baseline.originalPlannedRisk,
    expectedSessionDate: asOfSessionDate,
    entrySessionDate,
    todayMark: uFrame.todayMark
      ? { sessionDate: uFrame.todayMark.sessionDate, price: uFrame.todayMark.price }
      : null,
    priorMark: syncPrior.priorUnderlyingMark
      ? {
          sessionDate: syncPrior.priorUnderlyingMark.sessionDate,
          price: syncPrior.priorUnderlyingMark.price,
        }
      : null,
    todayOptionMark: oFrame?.todayMark
      ? { sessionDate: oFrame.todayMark.sessionDate, price: oFrame.todayMark.price }
      : null,
    priorOptionMark: syncPrior.priorOptionMark
      ? {
          sessionDate: syncPrior.priorOptionMark.sessionDate,
          price: syncPrior.priorOptionMark.price,
        }
      : null,
    todayUnavailableAcknowledged: uFrame.todayUnavailableAcknowledged,
    todayOptionUnavailableAcknowledged: oFrame?.todayUnavailableAcknowledged ?? false,
    calendar,
  });

  return {
    shape,
    derived,
    priorDerived,
    entrySessionDate,
    syncPrior,
    evaluation,
    standing: computeTradeStanding(evaluation),
  };
}

export type BuildTradeReplayForSessionResult =
  | {
      readonly status: 'Ready';
      readonly shape: ResolvedTradeShape;
      readonly firstExecDate: string;
      readonly endSessionDate: string;
      readonly closedSessionDate: string | null;
      readonly model: TradeReplayModel;
    }
  | { readonly status: 'NotEntered' };

/**
 * Unified replay model builder for Trade Detail / Replay Overlay and Daily Review cards.
 * Owns closed-end truncation, Option expiration capping (extending through later closing/roll
 * executions), in-progress session marking, and unioning execution exchange dates into sessions.
 */
export function buildTradeReplayForSession(params: {
  readonly trade: TradeRecordRow;
  readonly strategy: StrategyShapeInput | null | undefined;
  readonly sortedExecutions: readonly ExecutionRecord[];
  readonly asOfSessionDate: string;
  readonly expectedLatestCompletedSessionDate?: string;
  readonly effectiveUnderlyingMarks: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveUnderlyingBars?: TradeReplayInput['effectiveBars'];
  readonly effectiveOptionMarks?: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveOptionMarksByOccKey?: TradeReplayInput['effectiveOptionMarksByOccKey'];
  readonly acknowledgedUnderlyingDates: readonly string[];
  readonly acknowledgedOptionDates?: readonly string[];
  readonly acknowledgedOptionUnavailableDatesByOccKey?: TradeReplayInput['acknowledgedOptionUnavailableDatesByOccKey'];
  readonly reviewEntries: readonly JournalEntryRecord[];
  readonly dailyReviewEntryTypeId: string;
  readonly calendar: TradeAnalysisCalendar;
  readonly closedSessionDateOverride?: string | null;
}): BuildTradeReplayForSessionResult {
  const { trade, strategy, sortedExecutions, asOfSessionDate, calendar } = params;
  if (sortedExecutions.length === 0) {
    return { status: 'NotEntered' };
  }

  const shape = resolveTradeShapeAndContract(trade, strategy, sortedExecutions);
  const firstExecDate = calendar.getExchangeDateForInstant(
    new Date(sortedExecutions[0]!.economicTime),
  );
  const lastExecDate = calendar.getExchangeDateForInstant(
    new Date(sortedExecutions[sortedExecutions.length - 1]!.economicTime),
  );

  const closedSessionDate =
    params.closedSessionDateOverride !== undefined
      ? params.closedSessionDateOverride
      : trade.lifecycleState === 'Closed'
        ? (() => {
            const rawClosed = calendar.getExchangeDateForInstant(
              new Date(
                trade.closedAt ?? sortedExecutions[sortedExecutions.length - 1]!.economicTime,
              ),
            );
            return rawClosed <= asOfSessionDate ? rawClosed : null;
          })()
        : null;

  let endSessionDate: string;
  if (closedSessionDate !== null) {
    endSessionDate = closedSessionDate;
  } else if (asOfSessionDate >= firstExecDate) {
    endSessionDate = asOfSessionDate;
  } else {
    endSessionDate = firstExecDate;
  }

  const activeContract = shape.activeOptionContract;
  if (shape.instrumentKind === 'Option') {
    let expDates: readonly string[] = [];
    if (shape.isMultiLeg) {
      expDates = shape.activeOptionContracts.map((c) => c.expirationDate).sort();
    } else if (activeContract) {
      expDates = [activeContract.expirationDate];
    }
    const maxExp = expDates[expDates.length - 1];
    if (maxExp) {
      const baseCap = closedSessionDate !== null ? closedSessionDate : lastExecDate;
      const capDate = baseCap > maxExp ? baseCap : maxExp;
      if (capDate < endSessionDate) {
        endSessionDate = capDate;
      }
    }
  }

  const expectedCompleted = params.expectedLatestCompletedSessionDate ?? asOfSessionDate;
  const isUnfinishedToday = closedSessionDate === null && endSessionDate > expectedCompleted;

  const sessionSet = new Set(calendar.getCompletedSessionsBetween(firstExecDate, endSessionDate));
  for (const ex of sortedExecutions) {
    const exDate = calendar.getExchangeDateForInstant(new Date(ex.economicTime));
    if (exDate >= firstExecDate && exDate <= endSessionDate) {
      sessionSet.add(exDate);
    }
  }
  const sessions = [...sessionSet].sort();

  const replayInput = assembleTradeReplayInput({
    tradeId: trade.id,
    symbol: trade.symbol,
    isMultiLeg: shape.isMultiLeg,
    structureCashflow: shape.structureCashflow,
    instrumentKind: shape.instrumentKind,
    positionSide: shape.positionSide,
    multiplier: shape.multiplier,
    optionContract: activeContract,
    optionContracts: shape.activeOptionContracts,
    plan: buildPlanAnalysisInput(trade, shape, activeContract ?? undefined),
    originalPlannedRisk: trade.baseline.originalPlannedRisk,
    originalPlannedReward: trade.baseline.originalPlannedReward,
    sortedExecutions,
    sessions,
    cutoffDate: endSessionDate,
    ...(isUnfinishedToday ? { inProgressSessionDate: endSessionDate } : {}),
    effectiveMarks: params.effectiveUnderlyingMarks,
    effectiveBars: params.effectiveUnderlyingBars ?? [],
    effectiveOptionMarks: params.effectiveOptionMarks ?? [],
    ...(params.effectiveOptionMarksByOccKey
      ? { effectiveOptionMarksByOccKey: params.effectiveOptionMarksByOccKey }
      : {}),
    acknowledgedUnavailableDates: params.acknowledgedUnderlyingDates,
    acknowledgedOptionUnavailableDates: params.acknowledgedOptionDates ?? [],
    ...(params.acknowledgedOptionUnavailableDatesByOccKey
      ? {
          acknowledgedOptionUnavailableDatesByOccKey:
            params.acknowledgedOptionUnavailableDatesByOccKey,
        }
      : {}),
    reviewActions: extractReplayReviewActions(params.reviewEntries, params.dailyReviewEntryTypeId),
    calendar,
  });

  return {
    status: 'Ready',
    shape,
    firstExecDate,
    endSessionDate,
    closedSessionDate,
    model: replayTrade(replayInput),
  };
}

export interface RequiredMarkTradeInput {
  readonly trade: TradeRecordRow;
  readonly shape: ResolvedTradeShape;
  readonly derived: Pick<DerivedTradeState, 'averageEntryPrice'> & {
    readonly isMultiLeg?: boolean;
    readonly legs?: readonly DerivedLegState[];
  };
  readonly entrySessionDate?: string;
}

export interface ResolvedMarkTarget {
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly underlyingSymbol: string;
  readonly displayLabel: string;
  readonly expirationDate: string | null;
  readonly optionRight: OptionRight | null;
  readonly optionStrike: Rational | null;
  readonly earliestEntryDate: string | null;
  readonly openTradeCount: number;
  readonly priorSessionDate: string | null;
  readonly priorMark: MarketMarkRecord | null;
  readonly priorMarkDisplay: string | null;
  readonly referencePrice: Rational | null;
  readonly todayMark: MarketMarkRecord | null;
  readonly todayMarkDisplay: string | null;
  readonly todayMarkRaw: string;
  readonly todayUnavailableAcknowledged: boolean;
}

/**
 * Computes deduplicated, deterministically sorted (Underlying before Option) Mark targets
 * for all active open positions, skipping expired Option rows and promoting Stock fallbackEntry.
 */
export function resolveRequiredMarkTargets(params: {
  readonly openTrades: readonly RequiredMarkTradeInput[];
  readonly asOfSessionDate: string;
  readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly ackSet: ReadonlySet<string>;
}): readonly ResolvedMarkTarget[] {
  interface MutableMarkMeta {
    symbol: string;
    instrumentKind: TradeInstrumentKind;
    underlyingSymbol: string;
    displayLabel: string;
    expirationDate: string | null;
    optionRight: OptionRight | null;
    optionStrike: Rational | null;
    earliestEntryDate: string | null;
    count: number;
    fallbackEntry: Rational;
  }

  const symbolMap = new Map<string, MutableMarkMeta>();
  const registerTarget = (
    meta: Omit<MutableMarkMeta, 'count'>,
  ) => {
    const existing = symbolMap.get(meta.symbol);
    if (existing) {
      existing.count += 1;
      if (
        meta.earliestEntryDate &&
        (!existing.earliestEntryDate || meta.earliestEntryDate < existing.earliestEntryDate)
      ) {
        existing.earliestEntryDate = meta.earliestEntryDate;
      }
      if (existing.fallbackEntry.num === 0n && meta.fallbackEntry.num > 0n) {
        existing.fallbackEntry = meta.fallbackEntry;
      }
    } else {
      symbolMap.set(meta.symbol, { ...meta, count: 1 });
    }
  };

  for (const { trade, shape, derived, entrySessionDate } of params.openTrades) {
    if (shape.isMultiLeg || derived.isMultiLeg) {
      const openContracts: { readonly contract: OptionContractSpec; readonly fallback: Rational }[] =
        derived.legs && derived.legs.length > 0
          ? derived.legs
              .filter((l) => isPositive(l.openQuantity))
              .map((l) => ({
                contract: l.optionContract,
                fallback: l.averageOpenEntryPrice ?? fromInteger(0),
              }))
          : shape.activeOptionContracts.map((c) => ({
              contract: c,
              fallback: fromInteger(0),
            }));

      const anyExpired = openContracts.some(
        (item) => params.asOfSessionDate >= item.contract.expirationDate,
      );
      if (anyExpired) continue;

      const seenInTrade = new Set<string>();
      seenInTrade.add(trade.symbol);
      registerTarget({
        symbol: trade.symbol,
        instrumentKind: 'Stock',
        underlyingSymbol: trade.symbol,
        displayLabel: trade.symbol,
        expirationDate: null,
        optionRight: null,
        optionStrike: null,
        earliestEntryDate: entrySessionDate ?? null,
        fallbackEntry: fromInteger(0),
      });

      for (const { contract, fallback } of openContracts) {
        if (seenInTrade.has(contract.occKey)) continue;
        seenInTrade.add(contract.occKey);
        registerTarget({
          symbol: contract.occKey,
          instrumentKind: 'Option',
          underlyingSymbol: trade.symbol,
          displayLabel: formatOptionContractLabel(contract),
          expirationDate: contract.expirationDate,
          optionRight: contract.right,
          optionStrike: ExactNumber.fromJSON(contract.strike),
          earliestEntryDate: entrySessionDate ?? null,
          fallbackEntry: fallback,
        });
      }
      continue;
    }

    const activeContract = shape.activeOptionContract;
    const pastExpiration =
      shape.instrumentKind === 'Option' &&
      activeContract !== null &&
      params.asOfSessionDate >= activeContract.expirationDate;
    if (pastExpiration) continue;

    const fallbackUnderlying =
      shape.instrumentKind === 'Stock'
        ? (derived.averageEntryPrice ?? ExactNumber.fromJSON(trade.intendedEntryPrice))
        : fromInteger(0);
    registerTarget({
      symbol: trade.symbol,
      instrumentKind: 'Stock',
      underlyingSymbol: trade.symbol,
      displayLabel: trade.symbol,
      expirationDate: null,
      optionRight: null,
      optionStrike: null,
      earliestEntryDate: entrySessionDate ?? null,
      fallbackEntry: fallbackUnderlying,
    });

    if (shape.instrumentKind === 'Option' && activeContract) {
      registerTarget({
        symbol: activeContract.occKey,
        instrumentKind: 'Option',
        underlyingSymbol: trade.symbol,
        displayLabel: formatOptionContractLabel(activeContract),
        expirationDate: activeContract.expirationDate,
        optionRight: activeContract.right,
        optionStrike: ExactNumber.fromJSON(activeContract.strike),
        earliestEntryDate: entrySessionDate ?? null,
        fallbackEntry: derived.averageEntryPrice ?? ExactNumber.fromJSON(trade.intendedEntryPrice),
      });
    }
  }

  return [...symbolMap.values()]
    .sort((a, b) => {
      const byUnd = a.underlyingSymbol.localeCompare(b.underlyingSymbol);
      if (byUnd !== 0) return byUnd;
      if (a.instrumentKind !== b.instrumentKind) {
        return a.instrumentKind === 'Stock' ? -1 : 1;
      }
      return a.symbol.localeCompare(b.symbol);
    })
    .map((info) => {
      const frame = resolveSymbolFrame(
        info.symbol,
        params.asOfSessionDate,
        params.marksBySymbol,
        params.ackSet,
      );
      const priorPrice = frame.priorMark ? ExactNumber.fromJSON(frame.priorMark.price) : null;
      const todayPrice = frame.todayMark ? ExactNumber.fromJSON(frame.todayMark.price) : null;
      const fallback = info.fallbackEntry.num > 0n ? info.fallbackEntry : null;
      return {
        symbol: info.symbol,
        instrumentKind: info.instrumentKind,
        underlyingSymbol: info.underlyingSymbol,
        displayLabel: info.displayLabel,
        expirationDate: info.expirationDate,
        optionRight: info.optionRight,
        optionStrike: info.optionStrike,
        earliestEntryDate: info.earliestEntryDate,
        openTradeCount: info.count,
        priorSessionDate: frame.priorMark?.sessionDate ?? null,
        priorMark: frame.priorMark,
        priorMarkDisplay: priorPrice ? toMoneyString(priorPrice) : null,
        referencePrice: priorPrice ?? fallback,
        todayMark: frame.todayMark,
        todayMarkDisplay: todayPrice ? toMoneyString(todayPrice) : null,
        todayMarkRaw: todayPrice ? formatMarkRaw(todayPrice) : '',
        todayUnavailableAcknowledged: frame.todayUnavailableAcknowledged,
      };
    });
}

/**
 * Collects unique Underlying and Option OCC symbols needed to evaluate or replay the given trades.
 */
export function collectTradeMarkSymbols(
  trades: readonly TradeRecordRow[],
  executionsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>,
): string[] {
  const symbols = new Set<string>();
  for (const t of trades) {
    symbols.add(t.symbol);
    if (t.optionContract) {
      symbols.add(t.optionContract.occKey);
    }
    for (const leg of t.plannedLegs ?? []) {
      if (leg.optionContract) {
        symbols.add(leg.optionContract.occKey);
      }
    }
    for (const ex of executionsByTrade.get(t.id) ?? []) {
      if (ex.optionContract) {
        symbols.add(ex.optionContract.occKey);
      }
    }
  }
  return [...symbols];
}

/**
 * Indexes per-OCC-key option Mark series (raw records, replay mark points, and optional ack dates)
 * for one multi-leg trade, reusing canonical symbol discovery from collectTradeMarkSymbols.
 */
export function buildTradeOptionMarkMaps(params: {
  readonly trade: TradeRecordRow;
  readonly executions: readonly ExecutionRecord[];
  readonly activeContracts: readonly OptionContractSpec[];
  readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly ackDatesBySymbol?: ReadonlyMap<string, readonly string[]>;
}): {
  readonly optMarksByOccKey: Map<string, readonly MarketMarkRecord[]>;
  readonly optMarkPointsByOccKey: Map<
    string,
    readonly { readonly sessionDate: string; readonly price: SerializedRational }[]
  >;
  readonly ackOptionDatesByOccKey: Map<string, readonly string[]>;
} {
  const occKeys = new Set<string>(
    collectTradeMarkSymbols([params.trade], new Map([[params.trade.id, params.executions]])).filter(
      (sym) => sym !== params.trade.symbol,
    ),
  );
  for (const c of params.activeContracts) occKeys.add(c.occKey);

  const optMarksByOccKey = new Map<string, readonly MarketMarkRecord[]>();
  const optMarkPointsByOccKey = new Map<
    string,
    readonly { readonly sessionDate: string; readonly price: SerializedRational }[]
  >();
  const ackOptionDatesByOccKey = new Map<string, readonly string[]>();
  for (const occKey of occKeys) {
    const records = params.marksBySymbol.get(occKey) ?? [];
    optMarksByOccKey.set(occKey, records);
    optMarkPointsByOccKey.set(
      occKey,
      records.map((m) => ({ sessionDate: m.sessionDate, price: m.price })),
    );
    if (params.ackDatesBySymbol) {
      ackOptionDatesByOccKey.set(occKey, params.ackDatesBySymbol.get(occKey) ?? []);
    }
  }
  return { optMarksByOccKey, optMarkPointsByOccKey, ackOptionDatesByOccKey };
}

/**
 * Formats a concise Vertical Spread summary label using active contracts (or planned legs fallback)
 * and resolved Debit/Credit cashflow semantics.
 */
export function formatSpreadSummaryLabel(
  trade: Pick<TradeRecordRow, 'plannedLegs' | 'structureCashflow'>,
  derived: Pick<
    DerivedTradeState,
    'isMultiLeg' | 'activeOptionContracts' | 'structureCashflow' | 'positionSide'
  >,
  formatDateShort: (date: string) => string,
): string | null {
  if (!derived.isMultiLeg) return null;
  const contracts =
    derived.activeOptionContracts.length > 0
      ? derived.activeOptionContracts
      : (trade.plannedLegs ?? [])
          .map((l) => l.optionContract)
          .filter((c): c is OptionContractSpec => c !== null);
  if (contracts.length === 0) return null;

  const cashflow = resolveEffectiveStructureCashflow(
    derived.structureCashflow ?? trade.structureCashflow,
    derived.positionSide === 'Short',
  );
  if (
    contracts.length === 2 &&
    contracts[0]!.expirationDate === contracts[1]!.expirationDate &&
    contracts[0]!.right === contracts[1]!.right
  ) {
    const strikes = [
      ExactNumber.fromJSON(contracts[0]!.strike),
      ExactNumber.fromJSON(contracts[1]!.strike),
    ].sort((a, b) => cmp(a, b));
    return `${formatDateShort(contracts[0]!.expirationDate)} $${formatQuantityString(strikes[0]!)}/$${formatQuantityString(strikes[1]!)} ${contracts[0]!.right} ${cashflow}`;
  }
  return `${contracts.map((c) => formatOptionContractShort(c)).join(' / ')} ${cashflow}`;
}
