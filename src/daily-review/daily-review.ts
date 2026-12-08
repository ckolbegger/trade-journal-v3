import { type ReferenceCatalog } from '../catalog/reference-catalog';
import {
  buildDailyTradeReviewDefinition,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  DAILY_REVIEW_ACTION_OPTIONS,
  DAILY_TRADE_REVIEW_TYPE_ID,
  isCloseReviewTakeAgain,
  validateCloseReviewInput,
  validatePositionChangeReflectionInput,
  type CloseReviewTakeAgain,
  type DailyReviewAction,
  type DecisionMode,
  type Journal,
  type PrimaryEmotion,
} from '../journal/journal';
import {
  type MarketData,
  type ProviderConfigurationStatus,
  type RecoverInstrumentTarget,
} from '../market-data/market-data';
import type { ProviderDiagnostic } from '../market-data/pricing-provider';
import {
  countTradingSessionsBetween,
  formatSessionDateShort,
  getCompletedSessionsBetween,
  getExchangeDateForInstant,
  getLatestCompletedSessionDate,
  getNextTradingDate,
  isUsTradingDay,
  nyseSessionCalendar,
} from '../market-data/session-calendar';
import type { PersistenceSeam } from '../persistence/idb';
import type { Clock } from '../shared/clock';
import type {
  CloseReasonRecord,
  DeviationRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
} from '../shared/domain-records';
import {
  add,
  ExactNumber,
  formatMarkRaw,
  formatQuantityString,
  fromInteger,
  isPositive,
  toMoneyString,
  type Rational,
} from '../shared/exact-number';
import { generateId } from '../shared/id';
import {
  formatOptionContractLabel,
  type OptionContractSpec,
  type OptionRight,
  type PlanConditionRecord,
  type PositionSide,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../shared/instrument';
import type { RuntimeNotWritableResult } from '../shared/result';
import type { TradeRecord } from '../trade-record/trade-record';
import {
  analyzeTradeAsOfSession,
  buildTradeOptionMarkMaps,
  buildTradeReplayForSession,
  collectTradeMarkSymbols,
  formatSpreadSummaryLabel,
  resolveRequiredMarkTargets,
  resolveTradeShapeAndContract,
} from '../trade-analysis/analyze-session';
import { resolveEffectiveStructureCashflow } from '../trade-analysis/session-valuation';
import { type DerivedTradeState } from '../trade-analysis/derive';
import { type TradeEvaluation, type TradeStanding } from '../trade-analysis/evaluate';
import {
  buildTradePlanVsActual,
  type PlanVsActualSummary,
} from '../trade-analysis/plan-vs-actual';
import {
  diffStopDisciplineDeviationRecords,
  extractReplayReviewActions,
  type TradeReplayModel,
} from '../trade-analysis/replay';

import {
  checkSpreadMarksSanity,
  computeDailyReviewProgress,
  evaluateOpenTradeDecisionPolicy,
  extractDailyReviewDate,
  isDebtDueOnDate,
  obligationKeyFor,
  prepareSaveTradeActionPolicy,
  rankKey,
  resolveCloseReviewDueDate,
  selectOpenTradesAtCutoff,
  sortExecs,
  toDailyReviewDebtItem,
  type DailyReviewAfterCutoffTrade,
  type DailyReviewDebtItem,
  type DailyReviewPastDecision,
  type DailyReviewPlanCheck,
  type DailyReviewProgressSummary,
  type DailyReviewSettlementDueInfo,
  type SpreadMarkSanityWarning,
  type StaleExitDecision,
} from './review-policy';

export type {
  DailyReviewAfterCutoffTrade,
  DailyReviewDebtItem,
  DailyReviewPastDecision,
  DailyReviewPlanCheck,
  DailyReviewProgressSummary,
  DailyReviewSettlementDueInfo,
  SpreadMarkSanityWarning,
  StaleExitDecision,
};

export type DailyReviewCompletionState =
  | 'Incomplete'
  | 'Complete'
  | 'CompleteWithUnavailableMarks';

export type { TradeStanding };

export interface DailyReviewExpectedSnapshot {
  readonly reviewDate: string;
  readonly marketSnapshotId: number;
  readonly tradeFactRevisions: Readonly<Record<string, number>>;
  readonly actionEntryIds: Readonly<Record<string, string | null>>;
  readonly outstandingDebtIds: readonly string[];
  readonly optionalCloseReviewDebtIds: readonly string[];
}

export interface DailyReviewMarkRow {
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly underlyingSymbol: string;
  readonly displayLabel: string;
  readonly expirationDate: string | null;
  readonly optionRight: OptionRight | null;
  readonly optionStrike: Rational | null;
  readonly earliestEntryDate: string;
  readonly openTradeCount: number;
  readonly priorSessionDate: string | null;
  readonly priorMarkDisplay: string | null;
  readonly referencePrice: Rational | null;
  readonly todayMarkDisplay: string | null;
  readonly todayMarkRaw: string;
  readonly todayMarkSource: 'Manual' | 'Provider' | null;
  readonly todayUnavailableAcknowledged: boolean;
  readonly skippedMarksByDate: Readonly<Record<string, string>>;
  readonly skippedMarkSourcesByDate: Readonly<Record<string, 'Manual' | 'Provider' | null>>;
  readonly skippedUnavailableByDate: Readonly<Record<string, boolean>>;
}

export interface DailyReviewExpirationCountdown {
  readonly expirationDate: string;
  readonly expirationDateShort: string;
  readonly sessionsLeft: number;
  readonly isToday: boolean;
}

export interface DailyReviewTradeItem {
  readonly tradeId: string;
  readonly symbol: string;
  readonly isMultiLeg: boolean;
  readonly structureCashflow: StructureCashflow | null;
  readonly spreadSummaryLabel: string | null;
  readonly spreadMarkWarning: SpreadMarkSanityWarning | null;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly settlementDue: DailyReviewSettlementDueInfo | null;
  readonly expirationCountdown: DailyReviewExpirationCountdown | null;
  readonly strategyLabel: string;
  readonly accountLabel: string;
  readonly institutionLabel: string;
  readonly openSharesDisplay: string;
  readonly plannedQuantityDisplay: string;
  readonly intendedEntryDisplay: string;
  readonly stopPriceDisplay: string;
  readonly targetPriceDisplay: string;
  readonly oneRDisplay: string;
  readonly plannedRewardDisplay: string;
  readonly thesis: string;
  readonly invalidation: string;
  readonly derived: DerivedTradeState;
  readonly evaluation: TradeEvaluation;
  readonly standing: TradeStanding;
  readonly isResolvedForToday: boolean;
  readonly strict: boolean;
  readonly planCheck: DailyReviewPlanCheck;
  readonly staleExit: StaleExitDecision | null;
  readonly reasonRequirementByAction: {
    readonly Hold: string | null;
    readonly Exit: string | null;
  };
  readonly stopDisciplineDeviations: readonly DeviationRecord[];
  readonly todayAction: {
    readonly entryId: string;
    readonly action: DailyReviewAction;
    readonly reason: string | null;
    readonly conviction: number | null;
    readonly consideredAgainst: string | null;
    readonly note: string | null;
    readonly recordedAt: string;
  } | null;
  readonly pastDecisions: readonly DailyReviewPastDecision[];
  readonly holdPastStopStreak: number;
  readonly holdPastTargetStreak: number;
  readonly stopPrice: Rational;
  readonly targetPrice: Rational;
  readonly oneR: Rational;
  readonly planConditions?: readonly PlanConditionRecord[];
  readonly replay: TradeReplayModel;
}

export type DailyReviewCloseReviewState =
  | {
      readonly kind: 'Owed';
      readonly debtId: string;
      readonly dueSessionDate: string;
      readonly dueSessionDateShort: string;
      readonly isDue: boolean;
      readonly definitionId: string;
      readonly definitionRevision: number;
    }
  | {
      readonly kind: 'Saved';
      readonly entryId: string;
      readonly recordedAt: string;
      readonly takeAgain: CloseReviewTakeAgain | null;
      readonly workedAndNot: string | null;
      readonly keyLesson: string;
    }
  | {
      readonly kind: 'Declined';
      readonly declineId: string;
      readonly recordedAt: string;
      readonly reason: string | null;
    }
  | { readonly kind: 'HistoricalNotTracked' };

export interface DailyReviewClosedTradeItem {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly strategyLabel: string;
  readonly accountLabel: string;
  readonly institutionLabel: string;
  readonly closedAtShort: string;
  readonly closedAtIso: string;
  readonly terminalDisposition: string;
  readonly closeReasonLabel: string | null;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly realizedRDisplay: string | null;
  readonly integrityBlockedReason: string | null;
  readonly replay: TradeReplayModel | null;
  readonly planVsActual: PlanVsActualSummary | null;
  readonly closeReview: DailyReviewCloseReviewState;
}

export interface DailyReviewDaySummary {
  readonly dayPnlChangeDisplay: string | null;
  readonly dayPnlChangePositive: boolean | null;
  readonly totalOpenPnlDisplay: string | null;
  readonly totalOpenPnlPositive: boolean | null;
  readonly pastStopSymbols: readonly string[];
  readonly atTargetSymbols: readonly string[];
  readonly chosenHoldSymbols: readonly string[];
  readonly chosenExitSymbols: readonly string[];
  readonly tomorrowItems: readonly string[];
  readonly nextSessionDateShort: string;
}

export interface DailyReviewOpenOptions {
  readonly forceRefresh?: boolean;
  readonly autoRecover?: boolean;
}

export interface DailyReviewViewModel {
  readonly reviewDate: string;
  readonly reviewDateShort: string;
  readonly completionState: DailyReviewCompletionState;
  readonly providerStatus: ProviderConfigurationStatus;
  readonly providerDiagnostics: readonly ProviderDiagnostic[];
  readonly expectedSnapshot: DailyReviewExpectedSnapshot;
  readonly marks: readonly DailyReviewMarkRow[];
  readonly skippedSessions: readonly { readonly date: string; readonly short: string }[];
  readonly dueDebt: readonly DailyReviewDebtItem[];
  readonly trades: readonly DailyReviewTradeItem[];
  readonly closedTrades: readonly DailyReviewClosedTradeItem[];
  readonly omittedClosedCount: number;
  readonly openedAfterCutoffTrades: readonly DailyReviewAfterCutoffTrade[];
  readonly autoRecoveredMarksCount?: number;
  readonly activeCloseReasons: readonly CloseReasonRecord[];
  readonly progress: DailyReviewProgressSummary;
  readonly daySummary: DailyReviewDaySummary;
}

export type DailyReviewSaveCommand =
  | {
      readonly kind: 'SaveTradeAction';
      readonly tradeId: string;
      readonly reviewDate: string;
      readonly action: DailyReviewAction;
      readonly reason?: string;
      readonly conviction?: number;
      readonly consideredAgainst?: string;
      readonly note?: string;
      readonly expectedSnapshot: DailyReviewExpectedSnapshot;
    }
  | {
      readonly kind: 'ResolveReviewDebt';
      readonly debtId: string;
      readonly reviewDate: string;
      readonly mode: 'Complete';
      readonly decisionMode: DecisionMode;
      readonly primaryEmotion: PrimaryEmotion;
      readonly confidence: number;
      readonly note?: string;
      readonly expectedSnapshot: DailyReviewExpectedSnapshot;
    }
  | {
      readonly kind: 'ResolveReviewDebt';
      readonly debtId: string;
      readonly reviewDate: string;
      readonly mode: 'CompleteCloseReview';
      readonly takeAgain: CloseReviewTakeAgain;
      readonly workedAndNot?: string;
      readonly keyLesson: string;
      readonly expectedSnapshot: DailyReviewExpectedSnapshot;
    }
  | {
      readonly kind: 'ResolveReviewDebt';
      readonly debtId: string;
      readonly reviewDate: string;
      readonly mode: 'Decline';
      readonly declineReason?: string;
      readonly expectedSnapshot: DailyReviewExpectedSnapshot;
    };

export type DailyReviewSaveResult =
  | {
      readonly status: 'Saved';
      readonly recordId: string;
      readonly postCommit?: {
        readonly entryId?: string;
        readonly declineId?: string;
      };
      readonly view?: DailyReviewViewModel;
      readonly viewRefreshError?: string;
    }
  | { readonly status: 'ReviewChanged'; readonly reason: string }
  | { readonly status: 'Conflict'; readonly reason: string }
  | { readonly status: 'Rejected'; readonly message: string }
  | RuntimeNotWritableResult;

export interface DailyReview {
  open(reviewDate?: string, options?: DailyReviewOpenOptions): Promise<DailyReviewViewModel>;
  save(command: DailyReviewSaveCommand): Promise<DailyReviewSaveResult>;
}

export function createDailyReview(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
  readonly catalog: ReferenceCatalog;
  readonly tradeRecord: TradeRecord;
  readonly journal: Journal;
  readonly marketData: MarketData;
}): DailyReview {
  const { persistence, clock, catalog, tradeRecord, journal, marketData } = options;

  async function collectRecoveryTargets(reviewDate: string): Promise<readonly RecoverInstrumentTarget[]> {
    return persistence.runReadTransaction(
      ['trades', 'executions', 'catalog_strategies'],
      async (tx) => {
        const [{ trades: candidateTrades, executionsByTrade }, catalogSnapshot] = await Promise.all([
          tradeRecord.loadOpenTradesAtCutoffInTx(tx, reviewDate),
          catalog.loadSnapshotInTx(tx, { families: ['Strategy'] }),
        ]);
        const stratObjMap = catalogSnapshot.strategiesById;
        const emptyMarks = new Map<string, never[]>();
        const emptyAcks = new Set<string>();
        const { openAtCutoff } = selectOpenTradesAtCutoff({
          trades: candidateTrades,
          execsByTrade: executionsByTrade,
          stratObjMap,
          reviewDate,
          marksBySymbol: emptyMarks,
          ackSet: emptyAcks,
          evaluateOpen: false,
        });

        const targets = resolveRequiredMarkTargets({
          openTrades: openAtCutoff.map(({ trade, analysis, entrySessionDate }) => ({
            trade,
            shape: analysis.shape,
            derived: analysis.derived,
            entrySessionDate,
          })),
          asOfSessionDate: reviewDate,
          marksBySymbol: emptyMarks,
          ackSet: emptyAcks,
        });
        return targets.map((tgt) => ({
          symbol: tgt.symbol,
          instrumentKind: tgt.instrumentKind,
          earliestRelevantDate: tgt.earliestEntryDate ?? reviewDate,
        }));
      },
    );
  }

  function toUpstreamProviderDiagnostic(err: unknown): ProviderDiagnostic {
    return {
      symbol: 'MarketData.app',
      code: 'UpstreamError',
      message: err instanceof Error ? err.message : 'Automated mark recovery failed unexpectedly.',
    };
  }

  async function readProviderContextSafe(): Promise<{
    readonly providerStatus: ProviderConfigurationStatus;
    readonly providerDiagnostics: readonly ProviderDiagnostic[];
  }> {
    try {
      const config = await marketData.getProviderConfiguration();
      return { providerStatus: config.status, providerDiagnostics: [] };
    } catch (err) {
      return {
        providerStatus: 'Disabled',
        providerDiagnostics: [toUpstreamProviderDiagnostic(err)],
      };
    }
  }

  async function buildOpenView(
    reviewDateOverride?: string,
    providerContext: {
      readonly providerStatus: ProviderConfigurationStatus;
      readonly providerDiagnostics: readonly ProviderDiagnostic[];
    } = { providerStatus: 'Disabled', providerDiagnostics: [] },
  ): Promise<DailyReviewViewModel> {
    const reviewDate = reviewDateOverride ?? getLatestCompletedSessionDate(clock.now());

    return persistence.runReadTransaction(
      [
        'trades',
        'trade_facts',
        'position_changes',
        'executions',
        'deviations',
        'catalog_institutions',
        'catalog_accounts',
        'catalog_strategies',
        'catalog_close_reasons',
        'market_meta',
        'market_marks',
        'market_bars',
        'market_acknowledgments',
        'journal_entries',
        'journal_debt',
        'journal_declines',
      ],
      async (tx) => {
        const [debtSnapshot, catalogSnapshot] = await Promise.all([
          journal.loadReviewDebtSnapshotInTx(tx, reviewDate),
          catalog.loadSnapshotInTx(tx, {
            families: ['Institution', 'Account', 'Strategy', 'CloseReason'],
          }),
        ]);
        const tradeBatch = await tradeRecord.loadDailyReviewTradesInTx(tx, {
          reviewDate,
          includeTradeIds: debtSnapshot.includeTradeIds,
        });

        const {
          trades,
          executionsByTrade: execsByTrade,
          latestPlanFactByTrade: planFactByTrade,
          positionChangeEconomicTimeById: pcEconomicTimeById,
          activeStopDeviationsByTrade: devsByTrade,
        } = tradeBatch;

        const reviewSymbols = collectTradeMarkSymbols(trades, execsByTrade);

        const [journalState, marketSeries] = await Promise.all([
          journal.loadTradeEntriesAndDeclinesInTx(
            tx,
            trades.map((t) => t.id),
          ),
          marketData.loadEffectiveSeriesForSymbolsInTx(tx, reviewSymbols),
        ]);

        const instMap = catalogSnapshot.institutionLabelsById;
        const acctMap = catalogSnapshot.accountLabelsById;
        const stratObjMap = catalogSnapshot.strategiesById;
        const stratMap = catalogSnapshot.strategyLabelsById;
        const closeReasonMap = catalogSnapshot.closeReasonLabelsById;

        const {
          marksBySymbol,
          barsBySymbol,
          activeAckSet: ackSet,
          activeAckDatesBySymbol: ackDatesBySymbol,
        } = marketSeries;

        const allDebt = debtSnapshot.allDebt;
        const dtrEntriesByTrade = new Map<string, JournalEntryRecord[]>();
        const closeReviewEntriesRaw: JournalEntryRecord[] = [];
        for (const [tId, list] of journalState.entriesByTrade) {
          const dtrs = list.filter((e) => e.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID);
          if (dtrs.length > 0) {
            dtrEntriesByTrade.set(tId, dtrs);
          }
          for (const e of list) {
            if (e.entryTypeId === CLOSE_REVIEW_TYPE_ID) {
              closeReviewEntriesRaw.push(e);
            }
          }
        }
        const closeReviewDeclinesRaw: JournalDeclineRecord[] = [];
        for (const list of journalState.declinesByTrade.values()) {
          for (const dec of list) {
            if (dec.entryTypeId === CLOSE_REVIEW_TYPE_ID) {
              closeReviewDeclinesRaw.push(dec);
            }
          }
        }

        // StateAtEconomicCutoff(Open): trades with earliest execution exchange date <= reviewDate
        // and derived openShares > 0 as of reviewDate.
        const { openAtCutoff, openedAfterCutoffTrades } = selectOpenTradesAtCutoff({
          trades,
          execsByTrade,
          stratObjMap,
          reviewDate,
          marksBySymbol,
          ackSet,
          evaluateOpen: true,
        });

        // Build grouped Marks rows (Underlying first, followed by live Option contracts)
        const markTargets = resolveRequiredMarkTargets({
          openTrades: openAtCutoff.map(({ trade, analysis, entrySessionDate }) => ({
            trade,
            shape: analysis.shape,
            derived: analysis.derived,
            entrySessionDate,
          })),
          asOfSessionDate: reviewDate,
          marksBySymbol,
          ackSet,
        });

        // Identify all earlier trading sessions since each symbol's entry date missing a Mark or Ack
        const missingPriorDateSet = new Set<string>();
        let hasAnyPriorAck = false;
        for (const target of markTargets) {
          if (!target.earliestEntryDate || target.earliestEntryDate >= reviewDate) continue;
          const symMarks = marksBySymbol.get(target.symbol) ?? [];
          const markedDates = new Set(symMarks.map((m) => m.sessionDate));
          const symSessions = getCompletedSessionsBetween(target.earliestEntryDate, reviewDate).filter(
            (d) => d < reviewDate,
          );
          for (const d of symSessions) {
            if (!markedDates.has(d)) {
              if (ackSet.has(`${target.symbol}::${d}`)) {
                hasAnyPriorAck = true;
              } else {
                missingPriorDateSet.add(d);
              }
            }
          }
        }
        const skippedSessions: { date: string; short: string }[] = [...missingPriorDateSet]
          .sort()
          .slice(-20)
          .map((d) => ({ date: d, short: formatSessionDateShort(d) }));

        const marks: DailyReviewMarkRow[] = markTargets.map((target) => {
          const symMarks = marksBySymbol.get(target.symbol) ?? [];
          const skippedMarksByDate: Record<string, string> = {};
          const skippedMarkSourcesByDate: Record<string, 'Manual' | 'Provider' | null> = {};
          const skippedUnavailableByDate: Record<string, boolean> = {};
          for (const sk of skippedSessions) {
            const skMark = symMarks.find((m) => m.sessionDate === sk.date);
            skippedMarksByDate[sk.date] = skMark
              ? formatMarkRaw(ExactNumber.fromJSON(skMark.price))
              : '';
            skippedMarkSourcesByDate[sk.date] = skMark?.source ?? null;
            skippedUnavailableByDate[sk.date] = ackSet.has(`${target.symbol}::${sk.date}`);
          }
          return {
            symbol: target.symbol,
            instrumentKind: target.instrumentKind,
            underlyingSymbol: target.underlyingSymbol,
            displayLabel: target.displayLabel,
            expirationDate: target.expirationDate,
            optionRight: target.optionRight,
            optionStrike: target.optionStrike,
            earliestEntryDate: target.earliestEntryDate ?? reviewDate,
            openTradeCount: target.openTradeCount,
            priorSessionDate: target.priorSessionDate,
            priorMarkDisplay: target.priorMarkDisplay,
            referencePrice: target.referencePrice,
            todayMarkDisplay: target.todayMarkDisplay,
            todayMarkRaw: target.todayMarkRaw,
            todayMarkSource: target.todayMark?.source ?? null,
            todayUnavailableAcknowledged: target.todayUnavailableAcknowledged,
            skippedMarksByDate,
            skippedMarkSourcesByDate,
            skippedUnavailableByDate,
          };
        });

        // Build trade items & expectedSnapshot bindings
        const tradeFactRevisions: Record<string, number> = {};
        const actionEntryIds: Record<string, string | null> = {};

        const tradeItems: DailyReviewTradeItem[] = openAtCutoff.map(
          ({ trade, strategy, execsAsOf, analysis }) => {
            const { shape, derived, standing } = analysis;
            const evaluation = analysis.evaluation!;
            const { instrumentKind, positionSide, activeOptionContract, isMultiLeg } = shape;

            tradeFactRevisions[trade.id] = trade.factRevision;
            const symMarks = marksBySymbol.get(trade.symbol) ?? [];
            const optMarks =
              !isMultiLeg && activeOptionContract
                ? (marksBySymbol.get(activeOptionContract.occKey) ?? [])
                : [];
            const multiLegMaps = isMultiLeg
              ? buildTradeOptionMarkMaps({
                  trade,
                  executions: execsAsOf,
                  activeContracts: shape.activeOptionContracts,
                  marksBySymbol,
                  ackDatesBySymbol,
                })
              : null;

            const policy = evaluateOpenTradeDecisionPolicy({
              trade,
              execsAsOf,
              analysis,
              reviewDate,
              symMarks,
              optMarks,
              marksBySymbol,
              ackSet,
              tradeEntries: dtrEntriesByTrade.get(trade.id) ?? [],
            });
            const {
              isResolvedForToday,
              settlementDue,
              tradeDtrs,
              todayEntry,
              pastDecisions,
              holdPastStopStreak,
              holdPastTargetStreak,
              planCheck,
              staleExit,
              strict,
              reasonRequirementByAction,
            } = policy;
            actionEntryIds[trade.id] = todayEntry?.id ?? null;

            let countdownExpDate: string | null = null;
            if (isMultiLeg) {
              const openExpDates = derived.legs
                .filter((l) => isPositive(l.openQuantity))
                .map((l) => l.optionContract.expirationDate)
                .sort();
              countdownExpDate =
                openExpDates[0] ??
                shape.activeOptionContracts.map((c) => c.expirationDate).sort()[0] ??
                null;
            } else if (instrumentKind === 'Option' && activeOptionContract) {
              countdownExpDate = activeOptionContract.expirationDate;
            }
            const expirationCountdown: DailyReviewExpirationCountdown | null =
              countdownExpDate !== null
                ? {
                    expirationDate: countdownExpDate,
                    expirationDateShort: formatSessionDateShort(countdownExpDate),
                    sessionsLeft: countTradingSessionsBetween(reviewDate, countdownExpDate),
                    isToday: reviewDate === countdownExpDate,
                  }
                : null;

            let spreadMarkWarning: SpreadMarkSanityWarning | null = null;
            if (isMultiLeg) {
              const openLegs = derived.legs.filter((l) => isPositive(l.openQuantity));
              const todayLegPrices = new Map<string, Rational>();
              for (const leg of openLegs) {
                const occKey = leg.optionContract.occKey;
                const todayRec = (marksBySymbol.get(occKey) ?? []).find(
                  (m) => m.sessionDate === reviewDate,
                );
                if (todayRec) {
                  todayLegPrices.set(occKey, ExactNumber.fromJSON(todayRec.price));
                }
              }
              spreadMarkWarning = checkSpreadMarksSanity({
                legs: openLegs,
                priceMap: todayLegPrices,
                structureCashflow: resolveEffectiveStructureCashflow(
                  shape.structureCashflow,
                  positionSide === 'Short',
                ),
              });
            }

            const stopP = ExactNumber.fromJSON(trade.stopPrice);
            const targetP = ExactNumber.fromJSON(trade.targetPrice);

            const planFact = planFactByTrade.get(trade.id);
            const sortedStopDevs = [...(devsByTrade.get(trade.id) ?? [])]
              .filter((d) => !d.startSessionDate || d.startSessionDate <= reviewDate)
              .sort((a, b) =>
                (a.startSessionDate ?? '').localeCompare(b.startSessionDate ?? ''),
              );
            const replayResult = buildTradeReplayForSession({
              trade,
              strategy,
              sortedExecutions: execsAsOf,
              asOfSessionDate: reviewDate,
              expectedLatestCompletedSessionDate: reviewDate,
              effectiveUnderlyingMarks: symMarks,
              effectiveUnderlyingBars: barsBySymbol.get(trade.symbol) ?? [],
              effectiveOptionMarks: optMarks,
              ...(multiLegMaps
                ? {
                    effectiveOptionMarksByOccKey: multiLegMaps.optMarksByOccKey,
                    acknowledgedOptionUnavailableDatesByOccKey: multiLegMaps.ackOptionDatesByOccKey,
                  }
                : {}),
              acknowledgedUnderlyingDates: ackDatesBySymbol.get(trade.symbol) ?? [],
              acknowledgedOptionDates:
                !isMultiLeg && activeOptionContract
                  ? (ackDatesBySymbol.get(activeOptionContract.occKey) ?? [])
                  : [],
              reviewEntries: tradeDtrs,
              dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
              calendar: nyseSessionCalendar,
              closedSessionDateOverride: null,
            });
            if (replayResult.status !== 'Ready') {
              throw new Error(`Invariant violation: open trade ${trade.id} replay was NotEntered.`);
            }
            const replay = replayResult.model;
            return {
              tradeId: trade.id,
              symbol: trade.symbol,
              isMultiLeg,
              structureCashflow: derived.structureCashflow,
              spreadSummaryLabel: formatSpreadSummaryLabel(trade, derived, formatSessionDateShort),
              spreadMarkWarning,
              instrumentKind,
              positionSide,
              activeOptionContract,
              settlementDue,
              expirationCountdown,
              strategyLabel: stratMap.get(trade.strategyId) ?? 'Unknown Strategy',
              accountLabel: acctMap.get(trade.accountId) ?? 'Account',
              institutionLabel: instMap.get(trade.institutionId) ?? 'Institution',
              openSharesDisplay: formatQuantityString(derived.openShares),
              plannedQuantityDisplay: formatQuantityString(ExactNumber.fromJSON(trade.plannedQuantity)),
              intendedEntryDisplay: toMoneyString(ExactNumber.fromJSON(trade.intendedEntryPrice)),
              stopPriceDisplay: toMoneyString(stopP),
              targetPriceDisplay: toMoneyString(targetP),
              oneRDisplay: trade.baseline.originalPlannedRiskDisplay,
              plannedRewardDisplay: trade.baseline.originalPlannedRewardDisplay,
              thesis: planFact?.thesis ?? '',
              invalidation: planFact?.invalidation ?? '',
              planConditions: trade.planConditions,
              derived,
              evaluation,
              standing,
              isResolvedForToday,
              strict,
              planCheck,
              staleExit,
              reasonRequirementByAction,
              stopDisciplineDeviations: sortedStopDevs,
              todayAction: todayEntry
                ? {
                    entryId: todayEntry.id,
                    action: (todayEntry.responses.action as DailyReviewAction) ?? 'Hold',
                    reason:
                      typeof todayEntry.responses.reason === 'string' &&
                      todayEntry.responses.reason.trim()
                        ? todayEntry.responses.reason
                        : null,
                    conviction:
                      typeof todayEntry.responses.conviction === 'number'
                        ? todayEntry.responses.conviction
                        : null,
                    consideredAgainst:
                      typeof todayEntry.responses.consideredAgainst === 'string' &&
                      todayEntry.responses.consideredAgainst.trim()
                        ? todayEntry.responses.consideredAgainst
                        : null,
                    note:
                      typeof todayEntry.responses.note === 'string' &&
                      todayEntry.responses.note.trim()
                        ? todayEntry.responses.note
                        : null,
                    recordedAt: todayEntry.recordedAt,
                  }
                : null,
              pastDecisions,
              holdPastStopStreak,
              holdPastTargetStreak,
              stopPrice: stopP,
              targetPrice: targetP,
              oneR: ExactNumber.fromJSON(trade.baseline.originalPlannedRisk),
              replay,
            };
          },
        );

        // Attention-rank Trade items (Stale Exit #1 -> SettlementDue -> Past Stop -> At Target -> Inside Stop -> Inside Target -> Unmarked)
        tradeItems.sort((a, b) => {
          const ra = rankKey({
            standing: a.standing,
            staleExit: a.staleExit,
            settlementDue: a.settlementDue,
            hasTodayAction: a.todayAction !== null,
          });
          const rb = rankKey({
            standing: b.standing,
            staleExit: b.staleExit,
            settlementDue: b.settlementDue,
            hasTodayAction: b.todayAction !== null,
          });
          if (ra[0] !== rb[0]) return ra[0] - rb[0];
          if (ra[1] !== rb[1]) return ra[1] - rb[1];
          return a.symbol.localeCompare(b.symbol);
        });

        // Due Journal Debt: Outstanding debt due on or before reviewDate
        const tradeById = new Map(trades.map((t) => [t.id, t]));
        const dueDebtRaw: JournalDebtRecord[] = [];
        // Non-Close-Review deferred reflections not yet due (Close Reviews use closedTrades below).
        const upcomingPcrCountByTrade = new Map<string, number>();
        for (const d of allDebt) {
          if (d.status !== 'Outstanding') continue;
          if (isDebtDueOnDate(d, reviewDate, pcEconomicTimeById)) {
            dueDebtRaw.push(d);
          } else if (d.entryTypeId !== CLOSE_REVIEW_TYPE_ID) {
            upcomingPcrCountByTrade.set(d.tradeId, (upcomingPcrCountByTrade.get(d.tradeId) ?? 0) + 1);
          }
        }
        const dueDebt: DailyReviewDebtItem[] = dueDebtRaw
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((debt) =>
            toDailyReviewDebtItem(
              debt,
              tradeById.get(debt.tradeId),
              stratMap,
              pcEconomicTimeById,
            ),
          );

        // Derive completionState purely from saved facts (zero Review Session entity!)
        const allTodayMarksResolved = marks.every(
          (m) => m.todayMarkDisplay !== null || m.todayUnavailableAcknowledged,
        );
        const allPriorMarksResolved = missingPriorDateSet.size === 0;
        const allMarksResolved = allTodayMarksResolved && allPriorMarksResolved;
        const anySettlementDue = tradeItems.some((t) => t.settlementDue !== null);
        const allTradesActioned = tradeItems.every(
          (t) => t.settlementDue === null && t.todayAction !== null,
        );
        const anyUnavailable =
          hasAnyPriorAck ||
          marks.some(
            (m) =>
              m.todayUnavailableAcknowledged ||
              skippedSessions.some((sk) => m.skippedUnavailableByDate[sk.date] ?? false),
          );

        let completionState: DailyReviewCompletionState = 'Incomplete';
        if (!anySettlementDue && allMarksResolved && dueDebt.length === 0 && allTradesActioned) {
          completionState = anyUnavailable ? 'CompleteWithUnavailableMarks' : 'Complete';
        }

        // Day summary aggregates
        let dayChgTotal: Rational = fromInteger(0);
        let hasAnyDayChg = false;
        let openPnlTotal: Rational = fromInteger(0);
        let hasAnyOpenPnl = false;
        for (const t of tradeItems) {
          if (t.evaluation.availability === 'Available') {
            openPnlTotal = add(openPnlTotal, t.evaluation.openPnl);
            hasAnyOpenPnl = true;
            if (t.evaluation.dailyChange) {
              dayChgTotal = add(dayChgTotal, t.evaluation.dailyChange);
              hasAnyDayChg = true;
            }
          }
        }

        const pastStopSymbols = tradeItems
          .filter((t) => t.standing.kind === 'PastStop')
          .map((t) => t.symbol);
        const atTargetSymbols = tradeItems
          .filter((t) => t.standing.kind === 'AtTarget')
          .map((t) => t.symbol);
        const chosenHoldSymbols = tradeItems
          .filter((t) => t.todayAction?.action === 'Hold')
          .map((t) => t.symbol);
        const chosenExitSymbols = tradeItems
          .filter((t) => t.todayAction?.action === 'Exit')
          .map((t) => t.symbol);

        // Closed Trades up to reviewDate (Replayable; Close Review outcome is trade-level per AC-JOUR-005
        // so reopening an earlier reviewDate reflects the current settled/declined state without re-prompting).
        const closeReviewEntryByTrade = new Map<string, JournalEntryRecord>();
        const closeReviewEntries = [...closeReviewEntriesRaw].sort((a, b) =>
          a.recordedAt.localeCompare(b.recordedAt),
        );
        for (const e of closeReviewEntries) {
          if (!closeReviewEntryByTrade.has(e.tradeId)) {
            closeReviewEntryByTrade.set(e.tradeId, e);
          }
        }
        const closeReviewDeclineByTrade = new Map<string, JournalDeclineRecord>();
        const closeReviewDeclines = [...closeReviewDeclinesRaw].sort((a, b) =>
          a.recordedAt.localeCompare(b.recordedAt),
        );
        for (const dec of closeReviewDeclines) {
          if (!closeReviewDeclineByTrade.has(dec.tradeId)) {
            closeReviewDeclineByTrade.set(dec.tradeId, dec);
          }
        }
        const closeReviewDebtByTrade = new Map<string, JournalDebtRecord>();
        for (const d of allDebt) {
          if (d.entryTypeId === CLOSE_REVIEW_TYPE_ID) {
            closeReviewDebtByTrade.set(d.tradeId, d);
          }
        }

        const resolveCloseReviewState = (
          tradeId: string,
          effectiveClosedDate: string | null,
        ): DailyReviewCloseReviewState => {
          const entry = closeReviewEntryByTrade.get(tradeId);
          if (entry) {
            return {
              kind: 'Saved',
              entryId: entry.id,
              recordedAt: entry.recordedAt,
              takeAgain: isCloseReviewTakeAgain(entry.responses.takeAgain)
                ? entry.responses.takeAgain
                : null,
              workedAndNot:
                typeof entry.responses.workedAndNot === 'string' && entry.responses.workedAndNot
                  ? entry.responses.workedAndNot
                  : null,
              keyLesson:
                typeof entry.responses.keyLesson === 'string' ? entry.responses.keyLesson : '',
            };
          }
          const dec = closeReviewDeclineByTrade.get(tradeId);
          if (dec) {
            return {
              kind: 'Declined',
              declineId: dec.id,
              recordedAt: dec.recordedAt,
              reason: dec.reason ?? null,
            };
          }
          const debt = closeReviewDebtByTrade.get(tradeId);
          if (debt && debt.status === 'Outstanding') {
            const dueDate = resolveCloseReviewDueDate(debt, effectiveClosedDate ?? reviewDate);
            return {
              kind: 'Owed',
              debtId: debt.id,
              dueSessionDate: dueDate,
              dueSessionDateShort: formatSessionDateShort(dueDate),
              isDue: dueDate <= reviewDate,
              definitionId: debt.definitionSnapshot.id,
              definitionRevision: debt.definitionSnapshot.revision,
            };
          }
          return { kind: 'HistoricalNotTracked' };
        };

        const closedTrades: DailyReviewClosedTradeItem[] = [];
        let extraOmittedClosedCount = 0;
        for (const t of trades) {
          if (t.lifecycleState !== 'Closed') continue;
          const sorted = sortExecs(execsByTrade.get(t.id) ?? []);
          const closedAtIso =
            t.closedAt ?? (sorted.length > 0 ? sorted[sorted.length - 1]!.economicTime : null);
          const rawClosedDate = closedAtIso
            ? getExchangeDateForInstant(new Date(closedAtIso))
            : null;

          let effectiveClosedDate = rawClosedDate;
          let effectiveClosedIso = closedAtIso;
          let cutoffExecs = sorted;

          const closedStrat = stratObjMap.get(t.strategyId);

          if (sorted.length === 0) {
            if (rawClosedDate !== null && rawClosedDate > reviewDate) {
              continue;
            }
          } else if (rawClosedDate === null || rawClosedDate > reviewDate) {
            const execsAsOf = sorted.filter(
              (ex) => getExchangeDateForInstant(new Date(ex.economicTime)) <= reviewDate,
            );
            if (execsAsOf.length === 0) continue;
            const { derived: derivedAsOf } = analyzeTradeAsOfSession({
              trade: t,
              strategy: closedStrat,
              sortedExecutions: execsAsOf,
              asOfSessionDate: reviewDate,
              marksBySymbol,
              ackSet,
              calendar: nyseSessionCalendar,
              storedLifecycleStateOverride: 'Closed',
              evaluateOpen: false,
            });
            if (isPositive(derivedAsOf.openShares) || derivedAsOf.oversold) {
              continue;
            }
            cutoffExecs = execsAsOf;
            effectiveClosedIso = execsAsOf[execsAsOf.length - 1]!.economicTime;
            effectiveClosedDate = getExchangeDateForInstant(new Date(effectiveClosedIso));
          }

          if (
            effectiveClosedDate !== null &&
            effectiveClosedDate < reviewDate &&
            !debtSnapshot.includeTradeIds.has(t.id)
          ) {
            extraOmittedClosedCount += 1;
            continue;
          }

          const closedShape = resolveTradeShapeAndContract(t, closedStrat, cutoffExecs);
          const { derived } = analyzeTradeAsOfSession({
            trade: t,
            strategy: closedStrat,
            sortedExecutions: cutoffExecs,
            asOfSessionDate: effectiveClosedDate ?? reviewDate,
            marksBySymbol,
            ackSet,
            calendar: nyseSessionCalendar,
            evaluateOpen: false,
          });
          const closeReasonLabel = t.closeReasonId
            ? (closeReasonMap.get(t.closeReasonId) ?? null)
            : null;
          const closeReview = resolveCloseReviewState(t.id, effectiveClosedDate);
          const baseItem = {
            tradeId: t.id,
            symbol: t.symbol,
            instrumentKind: closedShape.instrumentKind,
            positionSide: closedShape.positionSide,
            activeOptionContract: closedShape.activeOptionContract,
            strategyLabel: stratMap.get(t.strategyId) ?? 'Unknown Strategy',
            accountLabel: acctMap.get(t.accountId) ?? 'Account',
            institutionLabel: instMap.get(t.institutionId) ?? 'Institution',
            closedAtShort: effectiveClosedDate
              ? formatSessionDateShort(effectiveClosedDate)
              : 'Unknown date',
            closedAtIso: effectiveClosedIso ?? '',
            terminalDisposition:
              t.terminalDisposition ?? derived.terminalDisposition ?? 'Closed',
            closeReasonLabel,
            realizedPnl: derived.realizedPnl,
            realizedPnlDisplay: derived.realizedPnlDisplay,
            realizedRDisplay: derived.realizedRDisplay,
            closeReview,
          };

          if (cutoffExecs.length === 0) {
            closedTrades.push({
              ...baseItem,
              integrityBlockedReason: 'Stored lifecycle (Closed) has no recorded executions.',
              replay: null,
              planVsActual: null,
            });
            continue;
          }

          if (derived.integrityDisagreement) {
            closedTrades.push({
              ...baseItem,
              integrityBlockedReason: `Stored lifecycle (${t.lifecycleState}) disagrees with derived position (${derived.derivedLifecycleState}).`,
              replay: null,
              planVsActual: null,
            });
            continue;
          }

          const firstExecDate = getExchangeDateForInstant(new Date(cutoffExecs[0]!.economicTime));
          const closedSessionDate = effectiveClosedDate!;
          const symMarks = marksBySymbol.get(t.symbol) ?? [];
          const optMarks =
            !closedShape.isMultiLeg && closedShape.activeOptionContract
              ? (marksBySymbol.get(closedShape.activeOptionContract.occKey) ?? [])
              : [];
          const closedMultiMaps = closedShape.isMultiLeg
            ? buildTradeOptionMarkMaps({
                trade: t,
                executions: cutoffExecs,
                activeContracts: closedShape.activeOptionContracts,
                marksBySymbol,
                ackDatesBySymbol,
              })
            : null;
          const tradeDtrs = dtrEntriesByTrade.get(t.id) ?? [];

          const replayRes = buildTradeReplayForSession({
            trade: t,
            strategy: closedStrat,
            sortedExecutions: cutoffExecs,
            asOfSessionDate: reviewDate,
            expectedLatestCompletedSessionDate: reviewDate,
            effectiveUnderlyingMarks: symMarks,
            effectiveUnderlyingBars: barsBySymbol.get(t.symbol) ?? [],
            effectiveOptionMarks: optMarks,
            ...(closedMultiMaps
              ? {
                  effectiveOptionMarksByOccKey: closedMultiMaps.optMarksByOccKey,
                  acknowledgedOptionUnavailableDatesByOccKey: closedMultiMaps.ackOptionDatesByOccKey,
                }
              : {}),
            acknowledgedUnderlyingDates: ackDatesBySymbol.get(t.symbol) ?? [],
            acknowledgedOptionDates:
              !closedShape.isMultiLeg && closedShape.activeOptionContract
                ? (ackDatesBySymbol.get(closedShape.activeOptionContract.occKey) ?? [])
                : [],
            reviewEntries: tradeDtrs,
            dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
            calendar: nyseSessionCalendar,
            closedSessionDateOverride: closedSessionDate,
          });
          const replay = replayRes.status === 'Ready' ? replayRes.model : null;

          const planVsActual = buildTradePlanVsActual({
            trade: t,
            sortedExecutions: cutoffExecs,
            symMarks,
            optMarks,
            ...(closedMultiMaps ? { optMarksByOccKey: closedMultiMaps.optMarksByOccKey } : {}),
            entrySessionDate: firstExecDate,
            closedSessionDate,
            realizedPnlDisplay: derived.realizedPnlDisplay,
            realizedRDisplay: derived.realizedRDisplay,
            realizedPnlPositive: derived.realizedPnl.num >= 0n,
            averageEntryPriceDisplay: derived.entryQuality?.averageEntryPriceDisplay ?? '—',
            derivedOptionDispositionDisplay:
              derived.optionDispositionTiming.status !== 'NotApplicable'
                ? derived.optionDispositionTiming.display
                : null,
            calendar: nyseSessionCalendar,
          });

          closedTrades.push({
            ...baseItem,
            integrityBlockedReason: null,
            replay,
            planVsActual,
          });
        }
        closedTrades.sort((a, b) => b.closedAtIso.localeCompare(a.closedAtIso));

        const optionalCloseReviewDebtIds: string[] = [];
        const tomorrowItems: string[] = [];
        for (const t of tradeItems) {
          if (t.settlementDue) {
            tomorrowItems.push(
              `${t.settlementDue.contractLabel} expired ${t.settlementDue.expirationDateShort} — explicit settlement required.`,
            );
            continue;
          }
          if (t.todayAction?.action === 'Exit') {
            if (t.isMultiLeg) {
              const spreadLabel = t.spreadSummaryLabel ?? t.symbol;
              tomorrowItems.push(`Exit ${spreadLabel}, then record the spread closing fills.`);
            } else {
              const actionWord = t.positionSide === 'Short' ? 'Buy back' : 'Sell';
              const closeNoun = t.positionSide === 'Short' ? 'buy-back' : 'sale';
              const contractDisplay = t.activeOptionContract
                ? formatOptionContractLabel(t.activeOptionContract)
                : t.symbol;
              let unitStr = ` ${contractDisplay}`;
              if (t.instrumentKind === 'Option') {
                const cWord = t.openSharesDisplay === '1' ? 'contract' : 'contracts';
                unitStr = ` ${cWord} (${contractDisplay})`;
              }
              tomorrowItems.push(`${actionWord} ${t.openSharesDisplay}${unitStr}, then record the ${closeNoun}.`);
            }
          }
          if (
            t.expirationCountdown &&
            t.expirationCountdown.sessionsLeft > 0 &&
            t.expirationCountdown.sessionsLeft <= 5
          ) {
            const sWord = t.expirationCountdown.sessionsLeft === 1 ? 'session' : 'sessions';
            if (t.isMultiLeg) {
              const label = t.spreadSummaryLabel ?? t.symbol;
              tomorrowItems.push(
                `${t.symbol} (${label}) expires in ${t.expirationCountdown.sessionsLeft} ${sWord}.`,
              );
            } else {
              const expLabel = t.activeOptionContract
                ? formatOptionContractLabel(t.activeOptionContract)
                : t.symbol;
              tomorrowItems.push(
                `${expLabel} expires ${t.expirationCountdown.expirationDateShort}: ${t.expirationCountdown.sessionsLeft} ${sWord} left.`,
              );
            }
          }
        }
        for (const closed of closedTrades) {
          if (closed.closeReview.kind === 'Owed' && !closed.closeReview.isDue) {
            optionalCloseReviewDebtIds.push(closed.closeReview.debtId);
            tomorrowItems.push(`${closed.symbol}'s Close Review is due in the next Review.`);
          }
        }
        const heldPastStop = tradeItems
          .filter((t) => t.standing.kind === 'PastStop' && t.todayAction?.action === 'Hold')
          .map((t) => t.symbol);
        if (heldPastStop.length > 0) {
          tomorrowItems.push(
            `You held ${heldPastStop.join(', ')} past the Stop. Tomorrow's Review asks again.`,
          );
        }
        const heldPastTarget = tradeItems
          .filter((t) => t.standing.kind === 'AtTarget' && t.todayAction?.action === 'Hold')
          .map((t) => t.symbol);
        if (heldPastTarget.length > 0) {
          tomorrowItems.push(
            `You held ${heldPastTarget.join(', ')} past the Target, with no new line.`,
          );
        }
        const formatDeferredReflectionPhrase = (count: number): string =>
          `${count} deferred ${count === 1 ? 'reflection' : 'reflections'}`;
        const afterCutoffTradeIds = new Set(openedAfterCutoffTrades.map((t) => t.tradeId));
        for (const after of openedAfterCutoffTrades) {
          const deferredCount = upcomingPcrCountByTrade.get(after.tradeId) ?? 0;
          const prefix = `${after.symbol} (opened ${after.entrySessionDateShort}) enters the next Review after close`;
          if (deferredCount > 0) {
            tomorrowItems.push(`${prefix}, with ${formatDeferredReflectionPhrase(deferredCount)} due.`);
          } else {
            tomorrowItems.push(`${prefix}.`);
          }
        }
        const remainingUpcomingPcrEntries = [...upcomingPcrCountByTrade.entries()]
          .flatMap(([tradeId, deferredCount]) => {
            if (afterCutoffTradeIds.has(tradeId)) return [];
            const trade = tradeById.get(tradeId);
            return trade ? [{ tradeId, symbol: trade.symbol, deferredCount }] : [];
          })
          .sort((a, b) => a.symbol.localeCompare(b.symbol) || a.tradeId.localeCompare(b.tradeId));
        for (const { symbol, deferredCount } of remainingUpcomingPcrEntries) {
          tomorrowItems.push(
            `${symbol} has ${formatDeferredReflectionPhrase(deferredCount)} due in the next Review.`,
          );
        }
        if (tomorrowItems.length === 0) {
          tomorrowItems.push('Nothing waiting.');
        }

        const expectedSnapshot: DailyReviewExpectedSnapshot = {
          reviewDate,
          marketSnapshotId: marketSeries.snapshotId,
          tradeFactRevisions,
          actionEntryIds,
          outstandingDebtIds: dueDebt.map((d) => d.debt.id),
          optionalCloseReviewDebtIds,
        };

        const progress = computeDailyReviewProgress({
          marks,
          skippedSessions,
          trades: tradeItems,
          dueDebt,
          closedTrades,
        });

        return {
          reviewDate,
          reviewDateShort: formatSessionDateShort(reviewDate),
          completionState,
          providerStatus: providerContext.providerStatus,
          providerDiagnostics: providerContext.providerDiagnostics,
          expectedSnapshot,
          marks,
          skippedSessions,
          dueDebt,
          trades: tradeItems,
          closedTrades,
          omittedClosedCount: tradeBatch.omittedClosedCount + extraOmittedClosedCount,
          openedAfterCutoffTrades,
          activeCloseReasons: catalogSnapshot.activeCloseReasons,
          progress,
          daySummary: {
            dayPnlChangeDisplay: hasAnyDayChg ? toMoneyString(dayChgTotal, true) : null,
            dayPnlChangePositive: hasAnyDayChg ? dayChgTotal.num >= 0n : null,
            totalOpenPnlDisplay: hasAnyOpenPnl ? toMoneyString(openPnlTotal, true) : null,
            totalOpenPnlPositive: hasAnyOpenPnl ? openPnlTotal.num >= 0n : null,
            pastStopSymbols,
            atTargetSymbols,
            chosenHoldSymbols,
            chosenExitSymbols,
            tomorrowItems,
            nextSessionDateShort: formatSessionDateShort(getNextTradingDate(reviewDate)),
          },
        };
      },
    );
  }

  return {
    async open(reviewDateOverride?: string, openOptions?: DailyReviewOpenOptions) {
      const reviewDate = reviewDateOverride ?? getLatestCompletedSessionDate(clock.now());
      let { providerStatus, providerDiagnostics } = await readProviderContextSafe();
      let autoRecoveredMarksCount = 0;

      if (providerStatus === 'Enabled' && openOptions?.autoRecover !== false) {
        try {
          const instruments = await collectRecoveryTargets(reviewDate);
          if (instruments.length > 0) {
            const rec = await marketData.recover({
              reviewDate,
              instruments,
              forceRefresh: openOptions?.forceRefresh,
              includeSnapshot: false,
            });
            providerStatus = rec.providerStatus;
            providerDiagnostics = rec.diagnostics;
            autoRecoveredMarksCount = rec.recoveredMarksCount;
          }
        } catch (err) {
          providerDiagnostics = [toUpstreamProviderDiagnostic(err)];
        }
      }

      const view = await buildOpenView(reviewDate, { providerStatus, providerDiagnostics });
      return autoRecoveredMarksCount > 0 ? { ...view, autoRecoveredMarksCount } : view;
    },

    async save(command: DailyReviewSaveCommand): Promise<DailyReviewSaveResult> {
      type PendingSaveTxResult =
        | {
            readonly status: 'Saved';
            readonly recordId: string;
            readonly postCommit?: {
              readonly entryId?: string;
              readonly declineId?: string;
            };
          }
        | Exclude<DailyReviewSaveResult, { readonly status: 'Saved' } | RuntimeNotWritableResult>;

      const txResult = await persistence.runWriteTransaction(
        [
          'trades',
          'catalog_strategies',
          'position_changes',
          'executions',
          'deviations',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
          'journal_definitions',
          'journal_entries',
          'journal_debt',
          'journal_declines',
        ],
        async (tx): Promise<PendingSaveTxResult> => {
          const now = clock.nowIso();

          if (command.kind === 'SaveTradeAction') {
            if (!DAILY_REVIEW_ACTION_OPTIONS.includes(command.action)) {
              return { status: 'Rejected', message: `Unsupported Review Action: ${String(command.action)}.` };
            }
            const latestCompleted = getLatestCompletedSessionDate(clock.now());
            if (!isUsTradingDay(command.reviewDate) || command.reviewDate > latestCompleted) {
              return {
                status: 'Rejected',
                message: `Review date ${command.reviewDate} is not a completed U.S. trading session.`,
              };
            }
            if (command.expectedSnapshot.reviewDate !== command.reviewDate) {
              return {
                status: 'ReviewChanged',
                reason: 'Review date changed since Review opened; reload before saving.',
              };
            }

            const [bundle, defs, journalHistory] = await Promise.all([
              tradeRecord.loadTradeBundleInTx(tx, command.tradeId, { includeDeviations: true }),
              journal.loadDefinitionsInTx(tx),
              journal.loadTradeJournalHistoryInTx(tx, command.tradeId),
            ]);

            if (!bundle) {
              return { status: 'Rejected', message: 'Trade not found.' };
            }

            const { trade, executions, deviations: existingDevs } = bundle;
            const { entries: tradeEntries } = journalHistory;

            const saveSymbols = collectTradeMarkSymbols(
              [trade],
              new Map([[trade.id, executions]]),
            );
            const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
              tx,
              saveSymbols,
              { includeBars: false },
            );

            // ExpectedSnapshot recheck (AC-REV-005): zero writes if Marks, Trade, or Action changed
            const currentMarketSnapshot = marketSeries.snapshotId;
            if (currentMarketSnapshot !== command.expectedSnapshot.marketSnapshotId) {
              return {
                status: 'ReviewChanged',
                reason: 'Marks changed since Review opened; reload before saving.',
              };
            }
            if (!(trade.id in command.expectedSnapshot.tradeFactRevisions)) {
              return {
                status: 'ReviewChanged',
                reason: 'Trade was not in the opened Review snapshot; reload before saving.',
              };
            }
            const expectedFactRev = command.expectedSnapshot.tradeFactRevisions[trade.id];
            if (trade.factRevision !== expectedFactRev) {
              return {
                status: 'ReviewChanged',
                reason: 'Trade facts changed since Review opened; reload before saving.',
              };
            }

            const obKey = obligationKeyFor(trade.id, command.reviewDate);
            const existingEntry =
              tradeEntries.find(
                (e) =>
                  e.obligationKey === obKey ||
                  (e.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID &&
                    extractDailyReviewDate(e) === command.reviewDate),
              ) ?? null;
            if (!(trade.id in command.expectedSnapshot.actionEntryIds)) {
              return {
                status: 'ReviewChanged',
                reason: 'Trade Action snapshot missing; reload before saving.',
              };
            }
            const expectedEntryId = command.expectedSnapshot.actionEntryIds[trade.id];
            if ((existingEntry?.id ?? null) !== expectedEntryId) {
              return {
                status: 'ReviewChanged',
                reason: 'Another Review decision was saved for this Trade; reload first.',
              };
            }

            // Marks-before-Action gate, SettlementDue & policy check (shared with buildOpenView)
            const catalogSnapshot = await catalog.loadSnapshotInTx(tx, { families: ['Strategy'] });
            const strat = catalogSnapshot.strategiesById.get(trade.strategyId);
            const saveMarksBySymbol = marketSeries.marksBySymbol;
            const saveAckSet = marketSeries.activeAckSet;

            const prepared = prepareSaveTradeActionPolicy({
              trade,
              strategy: strat,
              executions,
              reviewDate: command.reviewDate,
              marksBySymbol: saveMarksBySymbol,
              ackSet: saveAckSet,
              tradeEntries,
            });
            if (!prepared.ok) {
              return { status: 'Rejected', message: prepared.message };
            }

            const { policy } = prepared;
            const { shape } = policy.analysis;
            const isOption = shape.instrumentKind === 'Option';
            const positionSide = shape.positionSide;
            const multiplier = shape.multiplier;
            const activeContract = shape.activeOptionContract;
            const marksForSym = saveMarksBySymbol.get(trade.symbol) ?? [];
            const marksForOpt =
              isOption && activeContract
                ? (saveMarksBySymbol.get(activeContract.occKey) ?? [])
                : [];

            const trimmedReason = command.reason?.trim() ?? '';
            const requiredReasonMessage = policy.reasonRequirementByAction[command.action];
            if (requiredReasonMessage !== null && trimmedReason.length === 0) {
              return {
                status: 'Rejected',
                message: requiredReasonMessage,
              };
            }

            if (
              command.conviction !== undefined &&
              (!Number.isInteger(command.conviction) ||
                command.conviction < 1 ||
                command.conviction > 5)
            ) {
              return {
                status: 'Rejected',
                message: 'Conviction must be an integer between 1 and 5.',
              };
            }

            const def =
              defs.find((d) => d.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID) ??
              buildDailyTradeReviewDefinition(now);

            const entryId = existingEntry?.id ?? generateId('jrn');
            const entry = journal.stageDailyReviewOutcomeInTx(tx, {
              entryId,
              tradeId: trade.id,
              reviewDate: command.reviewDate,
              obligationKey: obKey,
              definition: def,
              action: command.action,
              reason: trimmedReason || undefined,
              conviction: command.conviction,
              consideredAgainst: command.consideredAgainst?.trim() || undefined,
              note: command.note?.trim() || undefined,
              nowIso: now,
            });

            // AC-REV-004: Atomic Stop-Discipline episode reconciliation against bound Marks & Actions
            const allDtrsAfterSave = extractReplayReviewActions(
              tradeEntries
                .filter((x) => x.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID && x.id !== entryId)
                .concat(entry),
              DAILY_TRADE_REVIEW_TYPE_ID,
            );

            const saveMultiMaps = shape.isMultiLeg
              ? buildTradeOptionMarkMaps({
                  trade,
                  executions,
                  activeContracts: shape.activeOptionContracts,
                  marksBySymbol: saveMarksBySymbol,
                })
              : null;
            const effectiveOptionMarksByOccKey = saveMultiMaps?.optMarkPointsByOccKey;

            const devWrites = diffStopDisciplineDeviationRecords({
              tradeId: trade.id,
              isMultiLeg: shape.isMultiLeg,
              structureCashflow: shape.structureCashflow,
              plannedLegs: trade.plannedLegs,
              instrumentKind: isOption ? 'Option' : 'Stock',
              positionSide,
              multiplier,
              optionContract: activeContract,
              plannedQuantity: trade.plannedQuantity,
              stopPrice: trade.stopPrice,
              planConditions: trade.planConditions,
              executions,
              effectiveMarks: marksForSym.map((m) => ({
                sessionDate: m.sessionDate,
                price: m.price,
              })),
              effectiveOptionMarks: marksForOpt.map((m) => ({
                sessionDate: m.sessionDate,
                price: m.price,
              })),
              ...(effectiveOptionMarksByOccKey ? { effectiveOptionMarksByOccKey } : {}),
              reviewActions: allDtrsAfterSave,
              calendar: nyseSessionCalendar,
              existingDeviations: existingDevs,
              nowIso: now,
              generateId,
            });
            tradeRecord.stageStopDisciplineDeviationsInTx(tx, devWrites);

            return { status: 'Saved', recordId: entryId };
          }

          // ResolveReviewDebt
          const inSnapshot =
            command.expectedSnapshot.outstandingDebtIds.includes(command.debtId) ||
            command.expectedSnapshot.optionalCloseReviewDebtIds.includes(command.debtId);
          if (command.expectedSnapshot.reviewDate !== command.reviewDate || !inSnapshot) {
            return {
              status: 'ReviewChanged',
              reason: 'Due reflections changed since Review opened; reload before saving.',
            };
          }
          const debt = await journal.loadDebtByIdInTx(tx, command.debtId);
          if (!debt) {
            return { status: 'Rejected', message: 'Journal Debt record not found.' };
          }
          const isCloseReview = debt.entryTypeId === CLOSE_REVIEW_TYPE_ID;
          if (debt.status !== 'Outstanding') {
            return {
              status: 'Conflict',
              reason: isCloseReview
                ? 'This Close Review has already been resolved.'
                : 'This deferred reflection has already been resolved.',
            };
          }
          const [bundle, journalHistory] = await Promise.all([
            tradeRecord.loadTradeBundleInTx(tx, debt.tradeId, { includePositionChanges: true }),
            journal.loadTradeJournalHistoryInTx(tx, debt.tradeId),
          ]);
          const pc = bundle?.positionChanges ?? [];
          const { entries: tradeEntries, declines: tradeDeclines } = journalHistory;
          const originPcId =
            debt.origin.kind === 'PositionChange'
              ? debt.origin.factId
              : debt.origin.positionChangeId;
          const originPc = pc.find((p) => p.id === originPcId);
          const originIso = originPc?.economicTime ?? debt.createdAt;
          if (getExchangeDateForInstant(new Date(originIso)) > command.reviewDate) {
            return {
              status: 'Rejected',
              message: isCloseReview
                ? 'This Close Review is not eligible on the selected Review date.'
                : 'This deferred reflection is not due on the selected Review date.',
            };
          }

          if (isCloseReview) {
            const targetKey = debt.obligationKey ?? closeReviewObligationKey(debt.tradeId);
            const alreadySettled =
              tradeEntries.some(
                (e) =>
                  e.entryTypeId === CLOSE_REVIEW_TYPE_ID ||
                  (e.obligationKey !== undefined && e.obligationKey === targetKey),
              ) ||
              tradeDeclines.some(
                (dec) =>
                  dec.entryTypeId === CLOSE_REVIEW_TYPE_ID ||
                  (dec.obligationKey !== undefined && dec.obligationKey === targetKey),
              );
            if (alreadySettled) {
              return {
                status: 'Conflict',
                reason: 'A Close Review outcome has already been recorded for this Trade.',
              };
            }
          }

          if (command.mode === 'Decline') {
            const staged = journal.stageDebtResolutionOrDeclineInTx(tx, {
              debt,
              outcome: { kind: 'Decline', declineReason: command.declineReason },
              nowIso: now,
              resolvedSessionDate: command.reviewDate,
              generateId,
            });
            if (staged.kind !== 'Declined') {
              throw new Error('Expected Declined outcome when staging debt decline.');
            }
            return {
              status: 'Saved',
              recordId: staged.decline.id,
              postCommit: { declineId: staged.decline.id },
            };
          }

          if (isCloseReview) {
            if (command.mode !== 'CompleteCloseReview') {
              return {
                status: 'Rejected',
                message: 'Close Review debt must be completed with Close Review answers or declined.',
              };
            }
            const check = validateCloseReviewInput(debt.definitionSnapshot, {
              definitionId: debt.definitionSnapshot.id,
              definitionRevision: debt.definitionSnapshot.revision,
              takeAgain: command.takeAgain,
              workedAndNot: command.workedAndNot,
              keyLesson: command.keyLesson,
            });
            if (!check.ok) {
              return {
                status: 'Rejected',
                message: check.errors.map((e) => e.message).join(' '),
              };
            }

            const staged = journal.stageDebtResolutionOrDeclineInTx(tx, {
              debt,
              outcome: {
                kind: 'CompleteCloseReview',
                takeAgain: command.takeAgain,
                workedAndNot: check.workedAndNot,
                keyLesson: check.keyLesson,
              },
              nowIso: now,
              resolvedSessionDate: command.reviewDate,
              generateId,
            });
            if (staged.kind !== 'Settled') {
              throw new Error('Expected Settled outcome when staging Close Review settlement.');
            }
            return {
              status: 'Saved',
              recordId: staged.entry.id,
              postCommit: { entryId: staged.entry.id },
            };
          }

          if (command.mode !== 'Complete') {
            return {
              status: 'Rejected',
              message: 'Position Change Reflection debt cannot be completed as a Close Review.',
            };
          }

          // Complete Position Change Reflection debt against trigger-time prompt snapshot
          const check = validatePositionChangeReflectionInput(debt.definitionSnapshot, {
            definitionId: debt.definitionSnapshot.id,
            definitionRevision: debt.definitionSnapshot.revision,
            decisionMode: command.decisionMode,
            primaryEmotion: command.primaryEmotion,
            decisionConfidence: command.confidence,
            note: command.note,
          });
          if (!check.ok) {
            return {
              status: 'Rejected',
              message: check.errors.map((e) => e.message).join(' '),
            };
          }

          const staged = journal.stageDebtResolutionOrDeclineInTx(tx, {
            debt,
            outcome: {
              kind: 'CompletePositionChange',
              decisionMode: command.decisionMode,
              primaryEmotion: command.primaryEmotion,
              confidence: command.confidence,
              note: check.note,
            },
            nowIso: now,
            resolvedSessionDate: command.reviewDate,
            generateId,
          });
          if (staged.kind !== 'Settled') {
            throw new Error(
              'Expected Settled outcome when staging Position Change settlement.',
            );
          }
          return {
            status: 'Saved',
            recordId: staged.entry.id,
            postCommit: { entryId: staged.entry.id },
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      if (txResult.value.status !== 'Saved') {
        return txResult.value;
      }
      try {
        const providerContext = await readProviderContextSafe();
        const view = await buildOpenView(command.reviewDate, providerContext);
        return {
          ...txResult.value,
          view,
        };
      } catch (err) {
        return {
          ...txResult.value,
          viewRefreshError:
            err instanceof Error ? err.message : 'Unable to refresh Daily Review after save.',
        };
      }
    },
  };
}
