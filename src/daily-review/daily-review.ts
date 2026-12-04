import {
  buildDailyTradeReviewDefinition,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  createJournal,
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
  createMarketData,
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
import type {
  DeviationRecord,
  ExecutionRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
  MarketMarkRecord,
  PersistenceSeam,
  TradeRecordRow,
} from '../persistence/idb';
import type { Clock } from '../shared/clock';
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
import {
  formatOptionContractLabel,
  type OptionContractSpec,
  type OptionRight,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';
import type { RuntimeNotWritableResult } from '../shared/result';
import {
  isPlanConditionTriggered,
  resolveEffectivePlanConditions,
} from '../trade-analysis/conditions';
import { createTradeRecord, type TradeRecord } from '../trade-record/trade-record';
import {
  analyzeTradeAsOfSession,
  buildTradeReplayForSession,
  resolveRequiredMarkTargets,
  resolveTradeShapeAndContract,
  type TradeSessionAnalysis,
} from '../trade-analysis/analyze-session';
import { type DerivedLongStockState } from '../trade-analysis/derive';
import { type LongStockEvaluation, type TradeStanding } from '../trade-analysis/evaluate';
import {
  buildTradePlanVsActual,
  type PlanVsActualSummary,
} from '../trade-analysis/plan-vs-actual';
import {
  diffStopDisciplineDeviationRecords,
  extractReplayReviewActions,
  type LongStockReplayModel,
} from '../trade-analysis/replay';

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

export interface DailyReviewPastDecision {
  readonly reviewDate: string;
  readonly reviewDateShort: string;
  readonly action: string;
  readonly reason: string | null;
  readonly conviction: number | null;
}

export interface DailyReviewPlanCheck {
  readonly exitFollowsPlan: boolean;
  readonly reasonIfLeaving: string | null;
}

export interface StaleExitDecision {
  readonly priorReviewDate: string;
  readonly priorReviewDateShort: string;
  readonly priorAction: DailyReviewAction;
  readonly priorReason: string | null;
  readonly soldSinceDisplay: string | null;
}

export interface DailyReviewSettlementDueInfo {
  readonly contractLabel: string;
  readonly quantityDisplay: string;
  readonly expirationDate: string;
  readonly expirationDateShort: string;
  readonly expiredPast: boolean;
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
  readonly derived: DerivedLongStockState;
  readonly evaluation: LongStockEvaluation;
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
  readonly replay: LongStockReplayModel;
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
  readonly replay: LongStockReplayModel | null;
  readonly planVsActual: PlanVsActualSummary | null;
  readonly closeReview: DailyReviewCloseReviewState;
}

export interface DailyReviewDebtItem {
  readonly debt: JournalDebtRecord;
  readonly symbol: string;
  readonly strategyLabel: string;
  readonly summary: string;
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

export interface DailyReviewAfterCutoffTrade {
  readonly tradeId: string;
  readonly symbol: string;
  readonly entrySessionDate: string;
  readonly entrySessionDateShort: string;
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
  readonly openedAfterCutoffTrades: readonly DailyReviewAfterCutoffTrade[];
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
    }
  | { readonly status: 'ReviewChanged'; readonly reason: string }
  | { readonly status: 'Conflict'; readonly reason: string }
  | { readonly status: 'Rejected'; readonly message: string }
  | RuntimeNotWritableResult;

export interface DailyReview {
  open(reviewDate?: string, options?: DailyReviewOpenOptions): Promise<DailyReviewViewModel>;
  getTrade(tradeId: string, reviewDate?: string): Promise<DailyReviewTradeItem | null>;
  getDebt(debtId: string): Promise<DailyReviewDebtItem | null>;
  save(command: DailyReviewSaveCommand): Promise<DailyReviewSaveResult>;
}

function genId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function computeActionReasonRequirements(params: {
  readonly hasStaleExit: boolean;
  readonly standing: TradeStanding;
  readonly planCheck: DailyReviewPlanCheck;
}): { readonly Hold: string | null; readonly Exit: string | null } {
  if (params.hasStaleExit) {
    return {
      Hold: 'Say what happened and why.',
      Exit: 'Say what happened and why.',
    };
  }
  return {
    Hold:
      params.standing.kind === 'PastStop' || params.standing.kind === 'AtTarget'
        ? 'Say why you are holding past your Plan line.'
        : null,
    Exit: !params.planCheck.exitFollowsPlan
      ? (params.planCheck.reasonIfLeaving ?? 'Say why you are leaving the Plan.')
      : null,
  };
}

function rankKey(item: {
  readonly standing: TradeStanding;
  readonly staleExit: StaleExitDecision | null;
  readonly settlementDue?: DailyReviewSettlementDueInfo | null;
  readonly hasTodayAction?: boolean;
}): readonly [number, number] {
  if (item.staleExit && !item.hasTodayAction) {
    return [-1, 0];
  }
  if (item.settlementDue) {
    return [0, item.settlementDue.expiredPast ? 0 : 1];
  }
  switch (item.standing.kind) {
    case 'PastStop':
      return [1, -item.standing.overrunR];
    case 'AtTarget':
      return [2, -item.standing.overrunR];
    case 'Inside':
      return item.standing.towards === 'Stop'
        ? [3, -item.standing.pct]
        : [4, item.standing.pct];
    case 'Unmarked':
      return [5, 0];
  }
}

function computeExitPlanCheck(params: {
  readonly standing: TradeStanding;
  readonly holdPastStopStreak: number;
  readonly holdPastTargetStreak: number;
}): DailyReviewPlanCheck {
  const { standing, holdPastStopStreak, holdPastTargetStreak } = params;
  if (standing.kind === 'PastStop') {
    if (holdPastStopStreak > 0) {
      return {
        exitFollowsPlan: false,
        reasonIfLeaving: `You held past the Stop for ${holdPastStopStreak} prior ${holdPastStopStreak === 1 ? 'session' : 'sessions'}; exiting now leaves the Plan.`,
      };
    }
    return { exitFollowsPlan: true, reasonIfLeaving: null };
  }
  if (standing.kind === 'AtTarget') {
    if (holdPastTargetStreak > 0) {
      return {
        exitFollowsPlan: false,
        reasonIfLeaving: `You held past the Target for ${holdPastTargetStreak} prior ${holdPastTargetStreak === 1 ? 'session' : 'sessions'}; exiting now leaves the Plan.`,
      };
    }
    return { exitFollowsPlan: true, reasonIfLeaving: null };
  }
  return {
    exitFollowsPlan: false,
    reasonIfLeaving: 'Neither the Stop nor the Target is reached; exiting now leaves the Plan.',
  };
}

function computeHoldStreaks(params: {
  readonly priorDtrs: readonly JournalEntryRecord[];
  readonly symMarks: readonly MarketMarkRecord[];
  readonly optMarks?: readonly MarketMarkRecord[];
  readonly stopPrice: Rational;
  readonly targetPrice: Rational;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly planConditions?: readonly PlanConditionRecord[];
}): { holdPastStopStreak: number; holdPastTargetStreak: number } {
  const {
    priorDtrs,
    symMarks,
    optMarks = [],
    stopPrice,
    targetPrice,
    instrumentKind = 'Stock',
    positionSide = 'Long',
    planConditions,
  } = params;
  const conds = resolveEffectivePlanConditions({
    instrumentKind,
    positionSide,
    stopPrice: ExactNumber.toJSON(stopPrice),
    targetPrice: ExactNumber.toJSON(targetPrice),
    planConditions,
  });
  const stopConds = conds.filter((c) => c.role === 'Stop');
  const targetConds = conds.filter((c) => c.role === 'Target');
  const checkRoleOnDate = (d: string, roleConds: readonly PlanConditionRecord[]): boolean | null => {
    const uM = symMarks.find((mk) => mk.sessionDate === d);
    const oM = optMarks.find((mk) => mk.sessionDate === d);
    const uP = uM ? ExactNumber.fromJSON(uM.price) : null;
    const oP = oM ? ExactNumber.fromJSON(oM.price) : null;
    let missingAny = false;
    for (const c of roleConds) {
      const p = c.target === 'Option' ? oP : uP;
      if (!p) {
        missingAny = true;
        continue;
      }
      if (isPlanConditionTriggered(p, c)) return true;
    }
    return missingAny ? null : false;
  };

  let holdPastStopStreak = 0;
  let holdPastTargetStreak = 0;
  for (const e of priorDtrs) {
    const d = extractDailyReviewDate(e);
    if (!d || e.responses.action !== 'Hold') break;
    if (checkRoleOnDate(d, stopConds) === true) {
      holdPastStopStreak += 1;
    } else {
      break;
    }
  }
  for (const e of priorDtrs) {
    const d = extractDailyReviewDate(e);
    if (!d || e.responses.action !== 'Hold') break;
    if (checkRoleOnDate(d, targetConds) === true) {
      holdPastTargetStreak += 1;
    } else {
      break;
    }
  }
  return { holdPastStopStreak, holdPastTargetStreak };
}

function obligationKeyFor(tradeId: string, reviewDate: string): string {
  return `daily_review:${tradeId}:${reviewDate}`;
}

function extractDailyReviewDate(entry: JournalEntryRecord): string | null {
  if (entry.origin.kind === 'DailyReview') {
    return entry.origin.reviewDate;
  }
  return null;
}

function resolveDebtOriginIso(
  debt: JournalDebtRecord,
  pcEconomicTimeById: ReadonlyMap<string, string>,
): string {
  const pcId =
    debt.origin.kind === 'PositionChange' ? debt.origin.factId : debt.origin.positionChangeId;
  return pcEconomicTimeById.get(pcId) ?? debt.createdAt;
}

function resolveCloseReviewDueDate(
  debt: JournalDebtRecord,
  closedDateFallback?: string | null,
): string {
  if (debt.dueSessionDate) return debt.dueSessionDate;
  const closedDate = closedDateFallback ?? getExchangeDateForInstant(new Date(debt.createdAt));
  return getNextTradingDate(closedDate);
}

function isDebtDueOnDate(
  debt: JournalDebtRecord,
  reviewDate: string,
  pcEconomicTimeById: ReadonlyMap<string, string>,
): boolean {
  if (debt.entryTypeId === CLOSE_REVIEW_TYPE_ID || debt.dueSessionDate) {
    return resolveCloseReviewDueDate(debt) <= reviewDate;
  }
  const originIso = resolveDebtOriginIso(debt, pcEconomicTimeById);
  return getExchangeDateForInstant(new Date(originIso)) <= reviewDate;
}

function toDailyReviewDebtItem(
  debt: JournalDebtRecord,
  trade: TradeRecordRow | undefined,
  stratMap: ReadonlyMap<string, string>,
  pcEconomicTimeById: ReadonlyMap<string, string>,
): DailyReviewDebtItem {
  const strategyLabel = trade ? (stratMap.get(trade.strategyId) ?? 'Unknown Strategy') : 'Trade';
  if (debt.entryTypeId === CLOSE_REVIEW_TYPE_ID) {
    const dueDate = resolveCloseReviewDueDate(debt);
    return {
      debt,
      symbol: trade?.symbol ?? 'Trade',
      strategyLabel,
      summary: `Close Review (due ${formatSessionDateShort(dueDate)})`,
    };
  }
  const originIso = resolveDebtOriginIso(debt, pcEconomicTimeById);
  return {
    debt,
    symbol: trade?.symbol ?? 'Trade',
    strategyLabel,
    summary: `Deferred Position Change Reflection (${formatSessionDateShort(getExchangeDateForInstant(new Date(originIso)))})`,
  };
}

export function createDailyReview(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
  readonly tradeRecord?: TradeRecord;
  readonly journal?: Journal;
  readonly marketData?: MarketData;
}): DailyReview {
  const { persistence, clock } = options;
  const tradeRecord = options.tradeRecord ?? createTradeRecord({ persistence });
  const journal = options.journal ?? createJournal({ persistence, clock });
  const marketData = options.marketData ?? createMarketData({ persistence, clock });

  const sortExecs = (list: readonly ExecutionRecord[]): ExecutionRecord[] =>
    [...list].sort((a, b) => {
      const byTime = a.economicTime.localeCompare(b.economicTime);
      return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
    });

  function selectOpenTradesAtCutoff(params: {
    readonly trades: readonly TradeRecordRow[];
    readonly execsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>;
    readonly stratObjMap: ReadonlyMap<
      string,
      NonNullable<Parameters<typeof analyzeTradeAsOfSession>[0]['strategy']>
    >;
    readonly reviewDate: string;
    readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
    readonly ackSet: ReadonlySet<string>;
    readonly evaluateOpen: boolean;
  }) {

    const openAtCutoff: {
      trade: TradeRecordRow;
      strategy: Parameters<typeof analyzeTradeAsOfSession>[0]['strategy'];
      execsAsOf: ExecutionRecord[];
      analysis: TradeSessionAnalysis;
      entrySessionDate: string;
    }[] = [];
    const openedAfterCutoffTrades: DailyReviewAfterCutoffTrade[] = [];

    for (const t of params.trades) {
      if (t.lifecycleState !== 'Open' && t.lifecycleState !== 'Closed') continue;
      const sorted = sortExecs(params.execsByTrade.get(t.id) ?? []);
      if (t.lifecycleState === 'Closed') {
        const closedAtIso =
          t.closedAt ?? (sorted.length > 0 ? sorted[sorted.length - 1]!.economicTime : null);
        if (!closedAtIso || getExchangeDateForInstant(new Date(closedAtIso)) <= params.reviewDate) {
          continue;
        }
      }
      const execsAsOf = sorted.filter(
        (ex) => getExchangeDateForInstant(new Date(ex.economicTime)) <= params.reviewDate,
      );
      if (execsAsOf.length === 0) {
        if (
          params.evaluateOpen &&
          sorted.length > 0 &&
          (t.lifecycleState === 'Open' || t.lifecycleState === 'Closed')
        ) {
          const firstDate = getExchangeDateForInstant(new Date(sorted[0]!.economicTime));
          openedAfterCutoffTrades.push({
            tradeId: t.id,
            symbol: t.symbol,
            entrySessionDate: firstDate,
            entrySessionDateShort: formatSessionDateShort(firstDate),
          });
        }
        continue;
      }

      const strat = params.stratObjMap.get(t.strategyId);
      const analysis = analyzeTradeAsOfSession({
        trade: t,
        strategy: strat,
        sortedExecutions: execsAsOf,
        asOfSessionDate: params.reviewDate,
        marksBySymbol: params.marksBySymbol,
        ackSet: params.ackSet,
        calendar: nyseSessionCalendar,
        storedLifecycleStateOverride: t.lifecycleState === 'Closed' ? 'Open' : t.lifecycleState,
        evaluateOpen: params.evaluateOpen,
      });
      if (!isPositive(analysis.derived.openShares)) continue;

      openAtCutoff.push({
        trade: t,
        strategy: strat,
        execsAsOf,
        analysis,
        entrySessionDate: analysis.entrySessionDate!,
      });
    }

    return { openAtCutoff, openedAfterCutoffTrades };
  }

  async function collectRecoveryTargets(reviewDate: string): Promise<readonly RecoverInstrumentTarget[]> {
    return persistence.runReadTransaction(
      ['trades', 'executions', 'catalog_strategies'],
      async (tx) => {
        const [allTrades, allExecs, strategies] = await Promise.all([
          tx.getAll('trades'),
          tx.getAll('executions'),
          tx.getAll('catalog_strategies'),
        ]);
        const execsByTrade = new Map<string, ExecutionRecord[]>();
        for (const ex of allExecs) {
          const list = execsByTrade.get(ex.tradeId) ?? [];
          list.push(ex);
          execsByTrade.set(ex.tradeId, list);
        }
        const stratObjMap = new Map(strategies.map((s) => [s.id, s]));
        const emptyMarks = new Map<string, MarketMarkRecord[]>();
        const emptyAcks = new Set<string>();
        const { openAtCutoff } = selectOpenTradesAtCutoff({
          trades: allTrades,
          execsByTrade,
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
        const [tradeBatch, institutions, accounts, strategies, closeReasons] = await Promise.all([
          tradeRecord.loadDailyReviewTradesInTx(tx),
          tx.getAll('catalog_institutions'),
          tx.getAll('catalog_accounts'),
          tx.getAll('catalog_strategies'),
          tx.getAll('catalog_close_reasons'),
        ]);

        const {
          trades,
          executionsByTrade: execsByTrade,
          latestPlanFactByTrade: planFactByTrade,
          positionChangeEconomicTimeById: pcEconomicTimeById,
          activeStopDeviationsByTrade: devsByTrade,
        } = tradeBatch;

        const reviewSymbols = new Set<string>();
        for (const t of trades) {
          reviewSymbols.add(t.symbol);
          if (t.optionContract) {
            reviewSymbols.add(t.optionContract.occKey);
          }
          for (const ex of execsByTrade.get(t.id) ?? []) {
            if (ex.optionContract) {
              reviewSymbols.add(ex.optionContract.occKey);
            }
          }
        }

        const [journalState, marketSeries] = await Promise.all([
          journal.loadReviewJournalStateInTx(
            tx,
            trades.map((t) => t.id),
          ),
          marketData.loadEffectiveSeriesForSymbolsInTx(tx, [...reviewSymbols]),
        ]);

        const instMap = new Map(institutions.map((i) => [i.id, i.currentLabel]));
        const acctMap = new Map(accounts.map((a) => [a.id, a.currentLabel]));
        const stratObjMap = new Map(strategies.map((s) => [s.id, s]));
        const stratMap = new Map(strategies.map((s) => [s.id, s.currentLabel]));
        const closeReasonMap = new Map(closeReasons.map((c) => [c.id, c.currentLabel]));

        const {
          marksBySymbol,
          barsBySymbol,
          activeAckSet: ackSet,
          activeAckDatesBySymbol: ackDatesBySymbol,
        } = marketSeries;

        const allDebt = journalState.allDebt;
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
            const { instrumentKind, positionSide, activeOptionContract } = shape;

            tradeFactRevisions[trade.id] = trade.factRevision;
            const symMarks = marksBySymbol.get(trade.symbol) ?? [];
            const optMarks = activeOptionContract
              ? (marksBySymbol.get(activeOptionContract.occKey) ?? [])
              : [];
            const todayMark = symMarks.find((m) => m.sessionDate === reviewDate) ?? null;
            const todayOptionMark = activeOptionContract
              ? (optMarks.find((m) => m.sessionDate === reviewDate) ?? null)
              : null;
            const todayUnderlyingAck = ackSet.has(`${trade.symbol}::${reviewDate}`);
            const todayOptAck = activeOptionContract
              ? ackSet.has(`${activeOptionContract.occKey}::${reviewDate}`)
              : false;

            const settlementDue: DailyReviewSettlementDueInfo | null =
              evaluation.availability === 'SettlementDue' && activeOptionContract
                ? {
                    contractLabel: formatOptionContractLabel(activeOptionContract),
                    quantityDisplay: `${positionSide} ${derived.openSharesDisplay} ${derived.openSharesDisplay === '1' ? 'contract' : 'contracts'}`,
                    expirationDate: activeOptionContract.expirationDate,
                    expirationDateShort: formatSessionDateShort(activeOptionContract.expirationDate),
                    expiredPast: reviewDate > activeOptionContract.expirationDate,
                  }
                : null;

            const expirationCountdown: DailyReviewExpirationCountdown | null =
              instrumentKind === 'Option' && activeOptionContract
                ? {
                    expirationDate: activeOptionContract.expirationDate,
                    expirationDateShort: formatSessionDateShort(activeOptionContract.expirationDate),
                    sessionsLeft: countTradingSessionsBetween(
                      reviewDate,
                      activeOptionContract.expirationDate,
                    ),
                    isToday: reviewDate === activeOptionContract.expirationDate,
                  }
                : null;

            const isResolvedForToday =
              settlementDue === null &&
              (instrumentKind === 'Option'
                ? (todayMark !== null || todayUnderlyingAck) &&
                  (todayOptionMark !== null || todayOptAck)
                : todayMark !== null || todayUnderlyingAck);

            const tradeDtrs = dtrEntriesByTrade.get(trade.id) ?? [];
            const todayEntry =
              tradeDtrs.find((e) => extractDailyReviewDate(e) === reviewDate) ?? null;
            actionEntryIds[trade.id] = todayEntry?.id ?? null;

            const priorDtrs = tradeDtrs
              .filter((e) => {
                const d = extractDailyReviewDate(e);
                return d !== null && d < reviewDate;
              })
              .sort((a, b) =>
                (extractDailyReviewDate(b) ?? '').localeCompare(extractDailyReviewDate(a) ?? ''),
              );

            const pastDecisions: DailyReviewPastDecision[] = priorDtrs.slice(0, 4).map((e) => {
              const d = extractDailyReviewDate(e) ?? '';
              return {
                reviewDate: d,
                reviewDateShort: formatSessionDateShort(d),
                action: String(e.responses.action ?? 'Hold'),
                reason:
                  typeof e.responses.reason === 'string' && e.responses.reason.trim()
                    ? e.responses.reason
                    : null,
                conviction:
                  typeof e.responses.conviction === 'number' ? e.responses.conviction : null,
              };
            });

            const stopP = ExactNumber.fromJSON(trade.stopPrice);
            const targetP = ExactNumber.fromJSON(trade.targetPrice);
            const { holdPastStopStreak, holdPastTargetStreak } = computeHoldStreaks({
              priorDtrs,
              symMarks,
              optMarks,
              stopPrice: stopP,
              targetPrice: targetP,
              instrumentKind,
              positionSide,
              planConditions: trade.planConditions,
            });
            const planCheck = computeExitPlanCheck({
              standing,
              holdPastStopStreak,
              holdPastTargetStreak,
            });

            // OV-05: Prior review Exit accountability (always populated for UI/save validation parity while Open)
            let staleExit: StaleExitDecision | null = null;
            const latestPrior = priorDtrs[0];
            if (latestPrior && latestPrior.responses.action === 'Exit') {
              const priorDate = extractDailyReviewDate(latestPrior)!;
              const closingSide = positionSide === 'Short' ? 'Buy' : 'Sell';
              const closedSinceVerb = positionSide === 'Short' ? 'Bought back' : 'Sold';
              const soldAfter = execsAsOf.filter(
                (ex) =>
                  ex.side === closingSide &&
                  getExchangeDateForInstant(new Date(ex.economicTime)) > priorDate,
              );
              const soldAfterSum = soldAfter.reduce(
                (acc, ex) => add(acc, ExactNumber.fromJSON(ex.quantity)),
                fromInteger(0),
              );
              staleExit = {
                priorReviewDate: priorDate,
                priorReviewDateShort: formatSessionDateShort(priorDate),
                priorAction: 'Exit',
                priorReason:
                  typeof latestPrior.responses.reason === 'string' &&
                  latestPrior.responses.reason.trim()
                    ? latestPrior.responses.reason
                    : null,
                soldSinceDisplay: isPositive(soldAfterSum)
                  ? `${closedSinceVerb} ${formatQuantityString(soldAfterSum)} since.`
                  : null,
              };
            }

            const strict =
              staleExit !== null ||
              standing.kind === 'PastStop' ||
              standing.kind === 'AtTarget';
            const reasonRequirementByAction = computeActionReasonRequirements({
              hasStaleExit: staleExit !== null,
              standing,
              planCheck,
            });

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
              acknowledgedUnderlyingDates: ackDatesBySymbol.get(trade.symbol) ?? [],
              acknowledgedOptionDates: activeOptionContract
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
        const dueDebt: DailyReviewDebtItem[] = allDebt
          .filter(
            (d) =>
              d.status === 'Outstanding' && isDebtDueOnDate(d, reviewDate, pcEconomicTimeById),
          )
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
          const optMarks = closedShape.activeOptionContract
            ? (marksBySymbol.get(closedShape.activeOptionContract.occKey) ?? [])
            : [];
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
            acknowledgedUnderlyingDates: ackDatesBySymbol.get(t.symbol) ?? [],
            acknowledgedOptionDates: closedShape.activeOptionContract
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
            const actionWord = t.positionSide === 'Short' ? 'Buy back' : 'Sell';
            const closeNoun = t.positionSide === 'Short' ? 'buy-back' : 'sale';
            const contractDisplay = t.activeOptionContract
              ? formatOptionContractLabel(t.activeOptionContract)
              : t.symbol;
            const unitStr = t.instrumentKind === 'Option'
              ? ` ${t.openSharesDisplay === '1' ? 'contract' : 'contracts'} (` + contractDisplay + ')'
              : ` ${contractDisplay}`;
            tomorrowItems.push(`${actionWord} ${t.openSharesDisplay}${unitStr}, then record the ${closeNoun}.`);
          }
          if (
            t.expirationCountdown &&
            t.expirationCountdown.sessionsLeft > 0 &&
            t.expirationCountdown.sessionsLeft <= 5
          ) {
            const sWord = t.expirationCountdown.sessionsLeft === 1 ? 'session' : 'sessions';
            const expLabel = t.activeOptionContract
              ? formatOptionContractLabel(t.activeOptionContract)
              : t.symbol;
            tomorrowItems.push(
              `${expLabel} expires ${t.expirationCountdown.expirationDateShort}: ${t.expirationCountdown.sessionsLeft} ${sWord} left.`,
            );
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
          openedAfterCutoffTrades,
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
      let providerStatus: ProviderConfigurationStatus = 'Disabled';
      let providerDiagnostics: readonly ProviderDiagnostic[] = [];

      try {
        const config = await marketData.getProviderConfiguration();
        providerStatus = config.status;
        if (config.status === 'Enabled' && openOptions?.autoRecover !== false) {
          const instruments = await collectRecoveryTargets(reviewDate);
          if (instruments.length > 0) {
            const rec = await marketData.recover({
              reviewDate,
              instruments,
              forceRefresh: openOptions?.forceRefresh,
            });
            providerStatus = rec.providerStatus;
            providerDiagnostics = rec.diagnostics;
          }
        }
      } catch (err) {
        providerDiagnostics = [
          {
            symbol: 'MarketData.app',
            code: 'UpstreamError',
            message:
              err instanceof Error ? err.message : 'Automated mark recovery failed unexpectedly.',
          },
        ];
      }

      return buildOpenView(reviewDate, { providerStatus, providerDiagnostics });
    },

    async getTrade(tradeId: string, reviewDate?: string) {
      const view = await buildOpenView(reviewDate, {
        providerStatus: 'Disabled',
        providerDiagnostics: [],
      });
      return view.trades.find((t) => t.tradeId === tradeId) ?? null;
    },

    async getDebt(debtId: string) {
      const reviewDate = getLatestCompletedSessionDate(clock.now());
      return persistence.runReadTransaction(
        ['journal_debt', 'trades', 'position_changes', 'catalog_strategies'],
        async (tx) => {
          const debt = await journal.loadDebtByIdInTx(tx, debtId);
          if (!debt || debt.status !== 'Outstanding') return null;
          const [bundle, strategies] = await Promise.all([
            tradeRecord.loadTradeBundleInTx(tx, debt.tradeId, {
              includeExecutions: false,
              includePositionChanges: true,
            }),
            tx.getAll('catalog_strategies'),
          ]);
          const trade = bundle?.trade;
          const pcs = bundle?.positionChanges ?? [];
          const pcMap = new Map(pcs.map((p) => [p.id, p.economicTime]));
          const due = isDebtDueOnDate(debt, reviewDate, pcMap);
          const isEligibleEarlyCloseReview =
            debt.entryTypeId === CLOSE_REVIEW_TYPE_ID &&
            getExchangeDateForInstant(new Date(resolveDebtOriginIso(debt, pcMap))) <= reviewDate;
          if (!due && !isEligibleEarlyCloseReview) {
            return null;
          }
          const stratMap = new Map(strategies.map((s) => [s.id, s.currentLabel]));
          return toDailyReviewDebtItem(debt, trade, stratMap, pcMap);
        },
      );
    },

    async save(command: DailyReviewSaveCommand): Promise<DailyReviewSaveResult> {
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
        async (tx): Promise<Exclude<DailyReviewSaveResult, RuntimeNotWritableResult>> => {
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

            const saveSymbols = new Set<string>([trade.symbol]);
            if (trade.optionContract) {
              saveSymbols.add(trade.optionContract.occKey);
            }
            for (const ex of executions) {
              if (ex.optionContract) {
                saveSymbols.add(ex.optionContract.occKey);
              }
            }
            const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
              tx,
              [...saveSymbols],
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

            // Marks-before-Action gate & SettlementDue check (OV-03 / AC-SET-003)
            const strat = await tx.get('catalog_strategies', trade.strategyId);
            const execsAsOf = executions.filter(
              (ex) => getExchangeDateForInstant(new Date(ex.economicTime)) <= command.reviewDate,
            );
            if (execsAsOf.length === 0) {
              return { status: 'Rejected', message: 'Trade was not open on this Review date.' };
            }

            const shape = resolveTradeShapeAndContract(trade, strat, execsAsOf);
            const isOption = shape.instrumentKind === 'Option';
            const positionSide = shape.positionSide;
            const multiplier = shape.multiplier;
            const activeContract = shape.activeOptionContract;

            if (isOption && activeContract && command.reviewDate >= activeContract.expirationDate) {
              return {
                status: 'Rejected',
                message: `Settlement Due: ${formatOptionContractLabel(activeContract)} reached expiration and requires explicit settlement rather than a Daily Action.`,
              };
            }

            const saveMarksBySymbol = marketSeries.marksBySymbol;
            const marksForSym = saveMarksBySymbol.get(trade.symbol) ?? [];
            const marksForOpt =
              isOption && activeContract
                ? (saveMarksBySymbol.get(activeContract.occKey) ?? [])
                : [];
            const saveAckSet = marketSeries.activeAckSet;
            const todayMark =
              marksForSym.find((m) => m.sessionDate === command.reviewDate) ?? null;
            const todayUnavailableAck = saveAckSet.has(`${trade.symbol}::${command.reviewDate}`);

            if (!todayMark && !todayUnavailableAck) {
              return {
                status: 'Rejected',
                message: `Enter today's Mark (or mark unavailable) for ${trade.symbol} before saving an Action.`,
              };
            }

            const todayOptMark =
              isOption && activeContract
                ? (marksForOpt.find((m) => m.sessionDate === command.reviewDate) ?? null)
                : null;
            const todayOptAck =
              isOption && activeContract
                ? saveAckSet.has(`${activeContract.occKey}::${command.reviewDate}`)
                : false;

            if (isOption && activeContract && !todayOptMark && !todayOptAck) {
              return {
                status: 'Rejected',
                message: `Enter today's Option Mark (or mark unavailable) for ${formatOptionContractLabel(activeContract)} before saving an Action.`,
              };
            }

            // Recompute standing at cutoff to enforce OV-02 strict rule
            const saveAnalysis = analyzeTradeAsOfSession({
              trade,
              strategy: strat,
              sortedExecutions: execsAsOf,
              asOfSessionDate: command.reviewDate,
              marksBySymbol: saveMarksBySymbol,
              ackSet: saveAckSet,
              calendar: nyseSessionCalendar,
              evaluateOpen: true,
            });
            const { derived, standing } = saveAnalysis;
            if (!isPositive(derived.openShares)) {
              return {
                status: 'Rejected',
                message: `Trade has no open ${isOption ? 'contracts' : 'shares'} on this Review date.`,
              };
            }

            const priorDtrs = tradeEntries
              .filter((e) => {
                if (e.entryTypeId !== DAILY_TRADE_REVIEW_TYPE_ID) return false;
                const d = extractDailyReviewDate(e);
                return d !== null && d < command.reviewDate;
              })
              .sort((a, b) =>
                (extractDailyReviewDate(b) ?? '').localeCompare(extractDailyReviewDate(a) ?? ''),
              );
            const { holdPastStopStreak, holdPastTargetStreak } = computeHoldStreaks({
              priorDtrs,
              symMarks: marksForSym,
              optMarks: marksForOpt,
              stopPrice: ExactNumber.fromJSON(trade.stopPrice),
              targetPrice: ExactNumber.fromJSON(trade.targetPrice),
              instrumentKind: isOption ? 'Option' : 'Stock',
              positionSide,
              planConditions: trade.planConditions,
            });
            const planCheck = computeExitPlanCheck({
              standing,
              holdPastStopStreak,
              holdPastTargetStreak,
            });
            const staleExit = priorDtrs[0]?.responses.action === 'Exit';

            const trimmedReason = command.reason?.trim() ?? '';
            const requiredReasonMessage = computeActionReasonRequirements({
              hasStaleExit: staleExit,
              standing,
              planCheck,
            })[command.action];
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

            const entryId = existingEntry?.id ?? genId('jrn');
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

            const devWrites = diffStopDisciplineDeviationRecords({
              tradeId: trade.id,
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
              reviewActions: allDtrsAfterSave,
              calendar: nyseSessionCalendar,
              existingDeviations: existingDevs,
              nowIso: now,
              generateId: genId,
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
              generateId: genId,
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
              generateId: genId,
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
            generateId: genId,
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
      return txResult.value;
    },
  };
}
