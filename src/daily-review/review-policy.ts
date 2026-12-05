import {
  CLOSE_REVIEW_TYPE_ID,
  DAILY_TRADE_REVIEW_TYPE_ID,
  type DailyReviewAction,
} from '../journal/journal';
import {
  formatSessionDateShort,
  getExchangeDateForInstant,
  getNextTradingDate,
  nyseSessionCalendar,
} from '../market-data/session-calendar';
import type {
  ExecutionRecord,
  JournalDebtRecord,
  JournalEntryRecord,
  MarketMarkRecord,
  TradeRecordRow,
} from '../shared/domain-records';
import {
  ExactNumber,
  add,
  formatQuantityString,
  fromInteger,
  isPositive,
  type Rational,
} from '../shared/exact-number';
import {
  formatOptionContractLabel,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';
import {
  analyzeTradeAsOfSession,
  type TradeSessionAnalysis,
} from '../trade-analysis/analyze-session';
import {
  isPlanConditionTriggered,
  resolveEffectivePlanConditions,
} from '../trade-analysis/conditions';
import { type TradeStanding } from '../trade-analysis/evaluate';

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

export interface DailyReviewDebtItem {
  readonly debt: JournalDebtRecord;
  readonly symbol: string;
  readonly strategyLabel: string;
  readonly summary: string;
}

export interface DailyReviewAfterCutoffTrade {
  readonly tradeId: string;
  readonly symbol: string;
  readonly entrySessionDate: string;
  readonly entrySessionDateShort: string;
}

export interface DailyReviewProgressSummary {
  readonly missingTodayCount: number;
  readonly missingPriorCount: number;
  readonly missingMarksCount: number;
  readonly remainingActionsCount: number;
  readonly settlementDueCount: number;
  readonly duePcrCount: number;
  readonly dueCloseReviewCount: number;
  readonly dueDebtCount: number;
  readonly hasReviewWork: boolean;
}

export type DailyReviewStrategy = Parameters<typeof analyzeTradeAsOfSession>[0]['strategy'];

export interface OpenTradeAtCutoffItem {
  readonly trade: TradeRecordRow;
  readonly strategy: DailyReviewStrategy;
  readonly execsAsOf: ExecutionRecord[];
  readonly analysis: TradeSessionAnalysis;
  readonly entrySessionDate: string;
}

export interface EvaluatedOpenTradePolicy {
  readonly analysis: TradeSessionAnalysis;
  readonly isResolvedForToday: boolean;
  readonly settlementDue: DailyReviewSettlementDueInfo | null;
  readonly tradeDtrs: JournalEntryRecord[];
  readonly todayEntry: JournalEntryRecord | null;
  readonly priorDtrs: JournalEntryRecord[];
  readonly pastDecisions: DailyReviewPastDecision[];
  readonly holdPastStopStreak: number;
  readonly holdPastTargetStreak: number;
  readonly planCheck: DailyReviewPlanCheck;
  readonly staleExit: StaleExitDecision | null;
  readonly strict: boolean;
  readonly reasonRequirementByAction: {
    readonly Hold: string | null;
    readonly Exit: string | null;
  };
}

/** Sort executions in canonical economic order for cutoff evaluation. */
export function sortExecs(list: readonly ExecutionRecord[]): ExecutionRecord[] {
  return [...list].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });
}

export function obligationKeyFor(tradeId: string, reviewDate: string): string {
  return `daily_review:${tradeId}:${reviewDate}`;
}

export function extractDailyReviewDate(entry: JournalEntryRecord): string | null {
  if (entry.origin.kind === 'DailyReview') {
    return entry.origin.reviewDate;
  }
  return null;
}

export function resolveDebtOriginIso(
  debt: JournalDebtRecord,
  pcEconomicTimeById: ReadonlyMap<string, string>,
): string {
  const pcId =
    debt.origin.kind === 'PositionChange' ? debt.origin.factId : debt.origin.positionChangeId;
  return pcEconomicTimeById.get(pcId) ?? debt.createdAt;
}

export function resolveCloseReviewDueDate(
  debt: JournalDebtRecord,
  closedDateFallback?: string | null,
): string {
  if (debt.dueSessionDate) return debt.dueSessionDate;
  const closedDate = closedDateFallback ?? getExchangeDateForInstant(new Date(debt.createdAt));
  return getNextTradingDate(closedDate);
}

export function isDebtDueOnDate(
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

export function toDailyReviewDebtItem(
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

/** Attention-rank tuple for open trades on a Review session. */
export function rankKey(item: {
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

export function computeHoldStreaks(params: {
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

export function computeExitPlanCheck(params: {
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

export function computeActionReasonRequirements(params: {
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

/**
 * StateAtEconomicCutoff(Open): trades with earliest execution exchange date <= reviewDate
 * and derived openShares > 0 as of reviewDate.
 */
export function selectOpenTradesAtCutoff(params: {
  readonly trades: readonly TradeRecordRow[];
  readonly execsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>;
  readonly stratObjMap: ReadonlyMap<string, NonNullable<DailyReviewStrategy>>;
  readonly reviewDate: string;
  readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly ackSet: ReadonlySet<string>;
  readonly evaluateOpen: boolean;
}): {
  readonly openAtCutoff: OpenTradeAtCutoffItem[];
  readonly openedAfterCutoffTrades: DailyReviewAfterCutoffTrade[];
} {
  const openAtCutoff: OpenTradeAtCutoffItem[] = [];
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

/**
 * Evaluate per-trade Review action policy, prior streaks, stale-Exit state,
 * and required reason rules from a single shared pure function for both
 * DailyReview.open and DailyReview.save.
 */
export function evaluateOpenTradeDecisionPolicy(params: {
  readonly trade: TradeRecordRow;
  readonly execsAsOf: readonly ExecutionRecord[];
  readonly analysis: TradeSessionAnalysis;
  readonly reviewDate: string;
  readonly symMarks: readonly MarketMarkRecord[];
  readonly optMarks: readonly MarketMarkRecord[];
  readonly ackSet: ReadonlySet<string>;
  readonly tradeEntries: readonly JournalEntryRecord[];
}): EvaluatedOpenTradePolicy {
  const { trade, execsAsOf, analysis, reviewDate, symMarks, optMarks, ackSet, tradeEntries } = params;
  const { shape, derived, standing, evaluation } = analysis;
  const { instrumentKind, positionSide, activeOptionContract } = shape;

  const todayMark = symMarks.find((m) => m.sessionDate === reviewDate) ?? null;
  const todayOptionMark = activeOptionContract
    ? (optMarks.find((m) => m.sessionDate === reviewDate) ?? null)
    : null;
  const todayUnderlyingAck = ackSet.has(`${trade.symbol}::${reviewDate}`);
  const todayOptAck = activeOptionContract
    ? ackSet.has(`${activeOptionContract.occKey}::${reviewDate}`)
    : false;

  const settlementDue: DailyReviewSettlementDueInfo | null =
    evaluation?.availability === 'SettlementDue' && activeOptionContract
      ? {
          contractLabel: formatOptionContractLabel(activeOptionContract),
          quantityDisplay: `${positionSide} ${derived.openSharesDisplay} ${derived.openSharesDisplay === '1' ? 'contract' : 'contracts'}`,
          expirationDate: activeOptionContract.expirationDate,
          expirationDateShort: formatSessionDateShort(activeOptionContract.expirationDate),
          expiredPast: reviewDate > activeOptionContract.expirationDate,
        }
      : null;

  const isResolvedForToday =
    settlementDue === null &&
    (todayMark !== null || todayUnderlyingAck) &&
    (instrumentKind !== 'Option' ||
      activeOptionContract === null ||
      todayOptionMark !== null ||
      todayOptAck);

  const tradeDtrs = tradeEntries.filter((e) => e.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID);
  const todayEntry = tradeDtrs.find((e) => extractDailyReviewDate(e) === reviewDate) ?? null;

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
      conviction: typeof e.responses.conviction === 'number' ? e.responses.conviction : null,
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
        typeof latestPrior.responses.reason === 'string' && latestPrior.responses.reason.trim()
          ? latestPrior.responses.reason
          : null,
      soldSinceDisplay: isPositive(soldAfterSum)
        ? `${closedSinceVerb} ${formatQuantityString(soldAfterSum)} since.`
        : null,
    };
  }

  const strict =
    staleExit !== null || standing.kind === 'PastStop' || standing.kind === 'AtTarget';
  const reasonRequirementByAction = computeActionReasonRequirements({
    hasStaleExit: staleExit !== null,
    standing,
    planCheck,
  });

  return {
    analysis,
    isResolvedForToday,
    settlementDue,
    tradeDtrs,
    todayEntry,
    priorDtrs,
    pastDecisions,
    holdPastStopStreak,
    holdPastTargetStreak,
    planCheck,
    staleExit,
    strict,
    reasonRequirementByAction,
  };
}

function buildMissingMarkMessage(params: {
  readonly tradeSymbol: string;
  readonly reviewDate: string;
  readonly shape: TradeSessionAnalysis['shape'];
  readonly marksForSym: readonly MarketMarkRecord[];
  readonly marksForOpt: readonly MarketMarkRecord[];
  readonly ackSet: ReadonlySet<string>;
}): string {
  const { tradeSymbol, reviewDate, shape, marksForSym, marksForOpt, ackSet } = params;
  const hasSymMark =
    marksForSym.some((m) => m.sessionDate === reviewDate) ||
    ackSet.has(`${tradeSymbol}::${reviewDate}`);
  if (!hasSymMark) {
    return `Enter today's Mark (or mark unavailable) for ${tradeSymbol} before saving an Action.`;
  }
  const activeContract = shape.activeOptionContract;
  if (shape.instrumentKind === 'Option' && activeContract) {
    const hasOptMark =
      marksForOpt.some((m) => m.sessionDate === reviewDate) ||
      ackSet.has(`${activeContract.occKey}::${reviewDate}`);
    if (!hasOptMark) {
      return `Enter today's Option Mark (or mark unavailable) for ${formatOptionContractLabel(activeContract)} before saving an Action.`;
    }
  }
  return `Enter today's Mark (or mark unavailable) for ${tradeSymbol} before saving an Action.`;
}

/**
 * Validate a single trade's save eligibility at cutoff and compute its policy
 * state identically to DailyReview.open.
 */
export function prepareSaveTradeActionPolicy(params: {
  readonly trade: TradeRecordRow;
  readonly strategy: DailyReviewStrategy;
  readonly executions: readonly ExecutionRecord[];
  readonly reviewDate: string;
  readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly ackSet: ReadonlySet<string>;
  readonly tradeEntries: readonly JournalEntryRecord[];
}):
  | { readonly ok: false; readonly message: string }
  | { readonly ok: true; readonly policy: EvaluatedOpenTradePolicy } {
  const { trade, strategy, executions, reviewDate, marksBySymbol, ackSet, tradeEntries } = params;
  const sortedExecs = sortExecs(executions);
  const execsAsOf = sortedExecs.filter(
    (ex) => getExchangeDateForInstant(new Date(ex.economicTime)) <= reviewDate,
  );
  if (execsAsOf.length === 0) {
    return { ok: false, message: 'Trade was not open on this Review date.' };
  }

  const closedAtIso =
    trade.lifecycleState === 'Closed'
      ? (trade.closedAt ??
        (sortedExecs.length > 0 ? sortedExecs[sortedExecs.length - 1]!.economicTime : null))
      : null;
  const closedAfterCutoff =
    trade.lifecycleState === 'Closed' &&
    closedAtIso !== null &&
    getExchangeDateForInstant(new Date(closedAtIso)) > reviewDate;

  const analysis = analyzeTradeAsOfSession({
    trade,
    strategy,
    sortedExecutions: execsAsOf,
    asOfSessionDate: reviewDate,
    marksBySymbol,
    ackSet,
    calendar: nyseSessionCalendar,
    storedLifecycleStateOverride: closedAfterCutoff ? 'Open' : trade.lifecycleState,
    evaluateOpen: true,
  });

  const isOption = analysis.shape.instrumentKind === 'Option';
  if (
    !isPositive(analysis.derived.openShares) ||
    (trade.lifecycleState === 'Closed' && !closedAfterCutoff)
  ) {
    return {
      ok: false,
      message: `Trade has no open ${isOption ? 'contracts' : 'shares'} on this Review date.`,
    };
  }

  const activeContract = analysis.shape.activeOptionContract;
  const marksForSym = marksBySymbol.get(trade.symbol) ?? [];
  const marksForOpt =
    isOption && activeContract ? (marksBySymbol.get(activeContract.occKey) ?? []) : [];

  const policy = evaluateOpenTradeDecisionPolicy({
    trade,
    execsAsOf,
    analysis,
    reviewDate,
    symMarks: marksForSym,
    optMarks: marksForOpt,
    ackSet,
    tradeEntries,
  });

  if (
    policy.settlementDue ||
    (isOption && activeContract && reviewDate >= activeContract.expirationDate)
  ) {
    const label =
      policy.settlementDue?.contractLabel ??
      formatOptionContractLabel(activeContract!);
    return {
      ok: false,
      message: `Settlement Due: ${label} reached expiration and requires explicit settlement rather than a Daily Action.`,
    };
  }

  if (!policy.isResolvedForToday) {
    return {
      ok: false,
      message: buildMissingMarkMessage({
        tradeSymbol: trade.symbol,
        reviewDate,
        shape: analysis.shape,
        marksForSym,
        marksForOpt,
        ackSet,
      }),
    };
  }

  return { ok: true, policy };
}

/** Precompute Daily Review header/stepper progress metrics from loaded view state. */
export function computeDailyReviewProgress(params: {
  readonly marks: readonly {
    readonly earliestEntryDate: string;
    readonly todayMarkDisplay: string | null;
    readonly todayUnavailableAcknowledged: boolean;
    readonly skippedMarksByDate: Readonly<Record<string, string>>;
    readonly skippedUnavailableByDate: Readonly<Record<string, boolean>>;
  }[];
  readonly skippedSessions: readonly { readonly date: string }[];
  readonly trades: readonly {
    readonly settlementDue: DailyReviewSettlementDueInfo | null;
    readonly todayAction: unknown;
  }[];
  readonly dueDebt: readonly {
    readonly debt: { readonly entryTypeId: string };
  }[];
  readonly closedTrades: readonly {
    readonly closeReview: { readonly kind: string; readonly isDue?: boolean };
  }[];
}): DailyReviewProgressSummary {
  const missingTodayCount = params.marks.filter(
    (m) => m.todayMarkDisplay === null && !m.todayUnavailableAcknowledged,
  ).length;
  const missingPriorCount = params.marks.reduce(
    (sum, m) =>
      sum +
      params.skippedSessions.filter(
        (sk) =>
          sk.date >= m.earliestEntryDate &&
          (m.skippedMarksByDate[sk.date] ?? '') === '' &&
          !(m.skippedUnavailableByDate[sk.date] ?? false),
      ).length,
    0,
  );
  const missingMarksCount = missingTodayCount + missingPriorCount;
  const remainingActionsCount = params.trades.filter(
    (t) => t.settlementDue === null && t.todayAction === null,
  ).length;
  const settlementDueCount = params.trades.filter((t) => t.settlementDue !== null).length;
  const duePcrCount = params.dueDebt.filter(
    (d) => d.debt.entryTypeId !== CLOSE_REVIEW_TYPE_ID,
  ).length;
  const dueCloseReviewCount = params.closedTrades.filter(
    (c) => c.closeReview.kind === 'Owed' && Boolean(c.closeReview.isDue),
  ).length;
  const dueDebtCount = params.dueDebt.length;
  const hasReviewWork =
    params.marks.length > 0 ||
    params.trades.length > 0 ||
    params.dueDebt.length > 0 ||
    params.closedTrades.length > 0;

  return {
    missingTodayCount,
    missingPriorCount,
    missingMarksCount,
    remainingActionsCount,
    settlementDueCount,
    duePcrCount,
    dueCloseReviewCount,
    dueDebtCount,
    hasReviewWork,
  };
}
