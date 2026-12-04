import type { DeviationRecord, ExecutionRecord, JournalEntryRecord } from '../persistence/idb';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  add,
  cmp,
  div,
  ExactNumber,
  formatQuantityString,
  fromDecimalString,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  neg,
  sub,
  toMoneyString,
  toRatioString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';
import {
  isPlanConditionTriggered,
  resolveEffectivePlanConditions,
} from './conditions';
import { deriveTradePosition } from './derive';
import {
  evaluateOpenCorridorSnapshot,
  evaluateStopBreachSnapshot,
  type TradeStanding,
} from './session-valuation';

export interface StopDisciplineEpisode {
  readonly episodeFingerprint: string;
  readonly startSessionDate: string;
  readonly endSessionDate: string;
  readonly sessionCount: number;
  readonly maxOverrunDollars: Rational | null;
  readonly maxOverrunDisplay: string;
  readonly message: string;
}

interface StopSessionDerivedSnapshot {
  readonly open: boolean;
  readonly realizedPnl: Rational;
  readonly averageEntryPrice: Rational | null;
  readonly openShares: Rational;
  readonly unconsumedFee: Rational;
  readonly contract: OptionContractSpec | null;
}

function buildStopSnapshotFromDerived(
  derived: ReturnType<typeof deriveTradePosition>,
  fallbackContract: OptionContractSpec | null,
): StopSessionDerivedSnapshot {
  return {
    open: isPositive(derived.openShares) && derived.averageEntryPrice !== null,
    realizedPnl: derived.realizedPnl,
    averageEntryPrice: derived.averageEntryPrice,
    openShares: derived.openShares,
    unconsumedFee: derived.feeReconciliation.openingFeesUnconsumed,
    contract: derived.activeOptionContract ?? fallbackContract,
  };
}

function foldStopDisciplineEpisodes(params: {
  readonly tradeId: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly sideMult: Rational;
  readonly stopConds: readonly PlanConditionRecord[];
  readonly plannedQty: Rational;
  readonly uMarkByDate: ReadonlyMap<string, { readonly price: SerializedRational }>;
  readonly oMarkByDate: ReadonlyMap<string, { readonly price: SerializedRational }>;
  readonly actionByDate: ReadonlyMap<string, 'Hold' | 'Exit'>;
  readonly getSnapshot: (sessionDate: string) => StopSessionDerivedSnapshot;
}): readonly StopDisciplineEpisode[] {
  const {
    tradeId,
    instrumentKind,
    sideMult,
    stopConds,
    plannedQty,
    uMarkByDate,
    oMarkByDate,
    actionByDate,
    getSnapshot,
  } = params;

  const sortedDates = [
    ...new Set([...uMarkByDate.keys(), ...oMarkByDate.keys(), ...actionByDate.keys()]),
  ].sort();

  const episodes: StopDisciplineEpisode[] = [];
  let activeStart: string | null = null;
  let activeEnd: string | null = null;
  let activeCount = 0;
  let activeMaxOverrun: Rational | null = null;
  let activeHadBreach = false;
  let activeHadGap = false;

  const flush = () => {
    if (activeStart && activeEnd && activeHadBreach) {
      const hasMeasuredOverrun = activeMaxOverrun !== null;
      const display = hasMeasuredOverrun
        ? toMoneyString(activeMaxOverrun!, true)
        : 'overrun unavailable';
      const sessionWord = activeCount === 1 ? 'session' : 'sessions';
      const msg = activeHadGap
        ? `Held past Stop across ${activeCount} observed ${sessionWord} (${activeStart} to ${activeEnd}, with missing Mark gap, ${hasMeasuredOverrun ? `max overrun ${display}` : display}).`
        : activeCount === 1
          ? `Held past Stop on ${activeStart} (${hasMeasuredOverrun ? `overrun ${display}` : display}).`
          : `Held past Stop for ${activeCount} consecutive sessions (${activeStart} to ${activeEnd}, ${hasMeasuredOverrun ? `max overrun ${display}` : display}).`;
      episodes.push({
        episodeFingerprint: `${tradeId}::stop::${activeStart}`,
        startSessionDate: activeStart,
        endSessionDate: activeEnd,
        sessionCount: activeCount,
        maxOverrunDollars: activeMaxOverrun,
        maxOverrunDisplay: display,
        message: msg,
      });
    }
    activeStart = null;
    activeEnd = null;
    activeCount = 0;
    activeMaxOverrun = null;
    activeHadBreach = false;
    activeHadGap = false;
  };

  for (const sessionDate of sortedDates) {
    const snap = getSnapshot(sessionDate);
    if (!snap.open || !snap.averageEntryPrice) {
      flush();
      continue;
    }

    const uMark = uMarkByDate.get(sessionDate);
    const oMark = oMarkByDate.get(sessionDate);
    const uPrice = uMark ? ExactNumber.fromJSON(uMark.price) : null;
    const oPrice = oMark ? ExactNumber.fromJSON(oMark.price) : null;

    const { anyBreached, allRelevantKnownAndUnbreached, worstOverrunNeg } =
      evaluateStopBreachSnapshot({
        stopConds,
        instrumentKind,
        uPrice,
        oPrice,
        realizedPnl: snap.realizedPnl,
        avgEntry: snap.averageEntryPrice,
        openQty: snap.openShares,
        plannedQty,
        unconsumedFee: snap.unconsumedFee,
        sideMult,
        contract: snap.contract,
      });

    if (allRelevantKnownAndUnbreached) {
      // Price recovered across all Stops: ends any active breach episode
      flush();
      continue;
    }

    const action = actionByDate.get(sessionDate);
    if (!anyBreached) {
      if (action === 'Exit') {
        flush();
      } else if (activeStart !== null) {
        activeEnd = sessionDate;
        activeHadGap = true;
      }
      continue;
    }
    if (!action) {
      flush();
      continue;
    }

    if (action === 'Hold') {
      if (!activeStart) {
        activeStart = sessionDate;
        activeEnd = sessionDate;
        activeCount = 1;
        activeHadBreach = true;
        activeMaxOverrun = worstOverrunNeg;
      } else {
        activeEnd = sessionDate;
        activeCount += 1;
        activeHadBreach = true;
        if (
          worstOverrunNeg !== null &&
          (activeMaxOverrun === null || cmp(worstOverrunNeg, activeMaxOverrun) < 0)
        ) {
          activeMaxOverrun = worstOverrunNeg;
        }
      }
    } else {
      flush();
    }
  }

  flush();
  return episodes;
}

/**
 * Pure TradeAnalysis.replay reconciler for continuous Stop-Discipline episodes (AC-REV-004).
 * Supports both Long Stock and Single-Leg Options (checking independent OR Stops across Underlying & Option Marks).
 */
export function reconcileStopDisciplineEpisodes(input: {
  readonly tradeId: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly plannedQuantity?: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly planConditions?: readonly PlanConditionRecord[];
  readonly executions: readonly ExecutionRecord[];
  readonly effectiveMarks: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveOptionMarks?: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly reviewActions: readonly {
    readonly reviewDate: string;
    readonly action: 'Hold' | 'Exit';
  }[];
  readonly calendar: Pick<TradeAnalysisCalendar, 'getExchangeDateForInstant'>;
}): readonly StopDisciplineEpisode[] {
  const instrumentKind: TradeInstrumentKind =
    input.instrumentKind ?? (input.optionContract ? 'Option' : 'Stock');
  const positionSide: PositionSide = input.positionSide ?? 'Long';
  const multiplier: 1 | 100 = input.multiplier ?? (instrumentKind === 'Option' ? 100 : 1);
  const sideMult = fromInteger(BigInt(multiplier) * (positionSide === 'Short' ? -1n : 1n));

  const stopConds = resolveEffectivePlanConditions({
    instrumentKind,
    positionSide,
    stopPrice: input.stopPrice,
    targetPrice: input.stopPrice,
    planConditions: input.planConditions,
  }).filter((c) => c.role === 'Stop');

  const uMarkByDate = new Map(input.effectiveMarks.map((m) => [m.sessionDate, m]));
  const oMarkByDate = new Map((input.effectiveOptionMarks ?? []).map((m) => [m.sessionDate, m]));
  const actionByDate = new Map(input.reviewActions.map((a) => [a.reviewDate, a.action]));

  const sortedExecs = [...input.executions].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });

  const plannedQuantityJson = input.plannedQuantity ?? ExactNumber.toJSON(fromInteger(1));
  const dummyPlan = {
    instrumentKind,
    positionSide,
    multiplier,
    optionContract: input.optionContract ?? null,
    plannedQuantity: plannedQuantityJson,
    intendedEntryPrice: input.stopPrice,
    stopPrice: input.stopPrice,
    targetPrice: input.stopPrice,
    planConditions: input.planConditions,
  };

  return foldStopDisciplineEpisodes({
    tradeId: input.tradeId,
    instrumentKind,
    sideMult,
    stopConds,
    plannedQty: ExactNumber.fromJSON(plannedQuantityJson),
    uMarkByDate,
    oMarkByDate,
    actionByDate,
    getSnapshot: (sessionDate) => {
      const execsAsOf = sortedExecs.filter(
        (ex) => input.calendar.getExchangeDateForInstant(new Date(ex.economicTime)) <= sessionDate,
      );
      if (execsAsOf.length === 0) {
        return {
          open: false,
          realizedPnl: fromInteger(0),
          averageEntryPrice: null,
          openShares: fromInteger(0),
          unconsumedFee: fromInteger(0),
          contract: input.optionContract ?? null,
        };
      }
      const derived = deriveTradePosition({
        storedLifecycleState: 'Open',
        plan: dummyPlan,
        executions: execsAsOf,
        calendar: input.calendar,
      });
      return buildStopSnapshotFromDerived(derived, input.optionContract ?? null);
    },
  });
}

export interface ReplayExtractedReviewAction {
  readonly reviewDate: string;
  readonly action: 'Hold' | 'Exit';
  readonly reason: string | null;
  readonly conviction: number | null;
  readonly recordedAt: string;
}

export function extractReplayReviewActions(
  entries: readonly JournalEntryRecord[],
  entryTypeId: string,
): readonly ReplayExtractedReviewAction[] {
  const result: ReplayExtractedReviewAction[] = [];
  for (const e of entries) {
    if (e.entryTypeId !== entryTypeId) continue;
    let reviewDate: string | null = null;
    if (e.origin.kind === 'DailyReview') {
      reviewDate = e.origin.reviewDate;
    } else if (e.obligationKey) {
      const parts = e.obligationKey.split(':');
      const last = parts[parts.length - 1];
      if (last && /^\d{4}-\d{2}-\d{2}$/.test(last)) reviewDate = last;
    }
    const action =
      e.responses.action === 'Exit' ? 'Exit' : e.responses.action === 'Hold' ? 'Hold' : null;
    if (reviewDate && action) {
      result.push({
        reviewDate,
        action,
        reason:
          typeof e.responses.reason === 'string' && e.responses.reason.trim()
            ? e.responses.reason.trim()
            : null,
        conviction: typeof e.responses.conviction === 'number' ? e.responses.conviction : null,
        recordedAt: e.recordedAt,
      });
    }
  }
  return result;
}

export function diffStopDisciplineDeviationRecords(input: {
  readonly tradeId: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly plannedQuantity?: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly planConditions?: readonly PlanConditionRecord[];
  readonly executions: readonly ExecutionRecord[];
  readonly effectiveMarks: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveOptionMarks?: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly reviewActions: readonly {
    readonly reviewDate: string;
    readonly action: 'Hold' | 'Exit';
  }[];
  readonly existingDeviations: readonly DeviationRecord[];
  readonly nowIso: string;
  readonly generateId: (prefix: string) => string;
  readonly calendar: Pick<TradeAnalysisCalendar, 'getExchangeDateForInstant'>;
}): readonly DeviationRecord[] {
  const desiredEpisodes = reconcileStopDisciplineEpisodes({
    tradeId: input.tradeId,
    instrumentKind: input.instrumentKind,
    positionSide: input.positionSide,
    multiplier: input.multiplier,
    optionContract: input.optionContract,
    plannedQuantity: input.plannedQuantity,
    stopPrice: input.stopPrice,
    planConditions: input.planConditions,
    executions: input.executions,
    effectiveMarks: input.effectiveMarks,
    effectiveOptionMarks: input.effectiveOptionMarks,
    reviewActions: input.reviewActions,
    calendar: input.calendar,
  });

  const existingStopDevs = input.existingDeviations.filter((d) => d.kind === 'StopDiscipline');
  const existingByFingerprint = new Map(
    existingStopDevs
      .filter((d) => d.episodeFingerprint)
      .map((d) => [d.episodeFingerprint!, d]),
  );
  const desiredFingerprints = new Set(desiredEpisodes.map((e) => e.episodeFingerprint));
  const writes: DeviationRecord[] = [];

  for (const ep of desiredEpisodes) {
    const prev = existingByFingerprint.get(ep.episodeFingerprint);
    if (
      prev &&
      !prev.voided &&
      prev.startSessionDate === ep.startSessionDate &&
      prev.endSessionDate === ep.endSessionDate &&
      prev.sessionCount === ep.sessionCount &&
      prev.maxOverrunDisplay === ep.maxOverrunDisplay &&
      prev.message === ep.message
    ) {
      continue;
    }
    writes.push({
      id: prev?.id ?? input.generateId('dev'),
      tradeId: input.tradeId,
      kind: 'StopDiscipline',
      episodeFingerprint: ep.episodeFingerprint,
      startSessionDate: ep.startSessionDate,
      endSessionDate: ep.endSessionDate,
      sessionCount: ep.sessionCount,
      maxOverrunDisplay: ep.maxOverrunDisplay,
      message: ep.message,
      voided: false,
      recordedAt: prev?.recordedAt ?? input.nowIso,
    });
  }
  for (const oldDev of existingStopDevs) {
    const staleOrMissingFp =
      !oldDev.episodeFingerprint || !desiredFingerprints.has(oldDev.episodeFingerprint);
    if (staleOrMissingFp && !oldDev.voided) {
      writes.push({ ...oldDev, voided: true });
    }
  }
  return writes;
}

export interface ReplayExecutionEvent {
  readonly id: string;
  readonly side: 'Buy' | 'Sell';
  readonly quantity: Rational;
  readonly quantityDisplay: string;
  readonly fillPrice: Rational;
  readonly fillPriceDisplay: string;
  readonly fee: Rational;
  readonly feeDisplay: string;
  readonly economicTime: string;
}

export type ReplayReviewActionState =
  | {
      readonly kind: 'Hold' | 'Exit';
      readonly reason: string | null;
      readonly conviction: number | null;
    }
  | { readonly kind: 'NoReview' | 'Pending' | 'Closed' };

export type ReplayStanding =
  | TradeStanding
  | { readonly kind: 'NotEntered' | 'Closed' | 'Oversold' | 'InProgress' };

export interface ReplayDailyBar {
  readonly open: Rational;
  readonly high: Rational;
  readonly low: Rational;
  readonly close: Rational;
  readonly openDisplay: string;
  readonly highDisplay: string;
  readonly lowDisplay: string;
  readonly closeDisplay: string;
  readonly tone: 'up' | 'down' | 'flat';
}

export interface ReplaySessionPoint {
  readonly index: number;
  readonly sessionDate: string;
  readonly sessionDateShort: string;
  readonly hasEntered: boolean;
  readonly inProgress: boolean;
  readonly mark: Rational | null;
  readonly markDisplay: string | null;
  readonly bar: ReplayDailyBar | null;
  readonly optionMark: Rational | null;
  readonly optionMarkDisplay: string | null;
  readonly sessionsToExpiration: number | null;
  readonly missingMark: boolean;
  readonly unavailableAcknowledged: boolean;
  readonly executionsToday: readonly ReplayExecutionEvent[];
  readonly openShares: Rational;
  readonly openSharesDisplay: string;
  readonly adversePointExposureDisplay: string;
  readonly isClosed: boolean;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly openPnl: Rational | null;
  readonly openPnlDisplay: string | null;
  readonly totalPnl: Rational | null;
  readonly totalPnlDisplay: string | null;
  readonly totalPnlR: Rational | null;
  readonly totalPnlRDisplay: string | null;
  readonly bankedPart: Rational;
  readonly changeSincePriorPnl: Rational | null;
  readonly changeSincePriorPnlDisplay: string | null;
  readonly priorMarkedSessionDate: string | null;
  readonly priorMarkedSessionDateShort: string | null;
  readonly atStopPnl: Rational | null;
  readonly atStopPnlDisplay: string | null;
  readonly atTargetPnl: Rational | null;
  readonly atTargetPnlDisplay: string | null;
  readonly stopStatus: 'Active' | 'Breached' | 'Closed' | 'Unavailable';
  readonly targetStatus: 'Active' | 'Reached' | 'Closed' | 'Unavailable';
  readonly riskToStop: Rational | null;
  readonly riskToStopDisplay: string | null;
  readonly stopOverrun: Rational | null;
  readonly stopOverrunDisplay: string | null;
  readonly rewardToTarget: Rational | null;
  readonly rewardToTargetDisplay: string | null;
  readonly targetOverrun: Rational | null;
  readonly targetOverrunDisplay: string | null;
  readonly standing: ReplayStanding;
  readonly reviewAction: ReplayReviewActionState;
  readonly actionCode: 'H' | 'E' | '–' | '';
}

export type ReplayMomentKind = 'Entry' | 'Low' | 'Stop' | 'Target' | 'High' | 'Sale' | 'Buy' | 'Now' | 'End';

export interface ReplayKeyMoment {
  readonly sessionIndex: number;
  readonly sessionDate: string;
  readonly sessionDateShort: string;
  readonly kinds: readonly ReplayMomentKind[];
  readonly label: string;
  readonly text: string;
}

export interface TradeReplayInput {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly sessions: readonly string[];
  readonly reviewDate?: string;
  readonly inProgressSessionDate?: string;
  readonly plan: {
    readonly strategyProductKey?: string | null;
    readonly instrumentKind?: TradeInstrumentKind;
    readonly positionSide?: PositionSide;
    readonly multiplier?: 1 | 100;
    readonly optionContract?: OptionContractSpec | null;
    readonly plannedQuantity: SerializedRational;
    readonly intendedEntryPrice: SerializedRational;
    readonly stopPrice: SerializedRational;
    readonly targetPrice: SerializedRational;
    readonly planConditions?: readonly PlanConditionRecord[];
  };
  readonly originalPlannedRisk: SerializedRational;
  readonly originalPlannedReward?: SerializedRational;
  readonly executions: readonly ExecutionRecord[];
  readonly effectiveMarks: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveBars?: readonly {
    readonly sessionDate: string;
    readonly open: SerializedRational;
    readonly high: SerializedRational;
    readonly low: SerializedRational;
    readonly close: SerializedRational;
  }[];
  readonly effectiveOptionMarks?: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly acknowledgedUnavailableDates?: readonly string[];
  readonly acknowledgedOptionUnavailableDates?: readonly string[];
  readonly reviewActions?: readonly {
    readonly reviewDate: string;
    readonly action: 'Hold' | 'Exit';
    readonly reason?: string | null;
    readonly conviction?: number | null;
    readonly recordedAt?: string;
  }[];
  readonly calendar: Pick<
    TradeAnalysisCalendar,
    'getExchangeDateForInstant' | 'countTradingSessionsBetween' | 'formatSessionDateShort'
  >;
}

export type LongStockReplayInput = TradeReplayInput;

export function assembleTradeReplayInput(params: {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly plan: TradeReplayInput['plan'];
  readonly originalPlannedRisk: SerializedRational;
  readonly originalPlannedReward?: SerializedRational;
  readonly sortedExecutions: readonly ExecutionRecord[];
  readonly sessions: readonly string[];
  readonly cutoffDate: string;
  readonly inProgressSessionDate?: string;
  readonly effectiveMarks: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly effectiveBars?: readonly {
    readonly sessionDate: string;
    readonly open: SerializedRational;
    readonly high: SerializedRational;
    readonly low: SerializedRational;
    readonly close: SerializedRational;
  }[];
  readonly effectiveOptionMarks?: readonly {
    readonly sessionDate: string;
    readonly price: SerializedRational;
  }[];
  readonly acknowledgedUnavailableDates: readonly string[];
  readonly acknowledgedOptionUnavailableDates?: readonly string[];
  readonly reviewActions: readonly ReplayExtractedReviewAction[];
  readonly calendar: Pick<
    TradeAnalysisCalendar,
    'getExchangeDateForInstant' | 'countTradingSessionsBetween' | 'formatSessionDateShort'
  >;
}): TradeReplayInput {
  const firstExecDate = params.calendar.getExchangeDateForInstant(
    new Date(params.sortedExecutions[0]!.economicTime),
  );
  return {
    tradeId: params.tradeId,
    symbol: params.symbol,
    ...(params.instrumentKind !== undefined ? { instrumentKind: params.instrumentKind } : {}),
    ...(params.positionSide !== undefined ? { positionSide: params.positionSide } : {}),
    ...(params.multiplier !== undefined ? { multiplier: params.multiplier } : {}),
    optionContract: params.optionContract ?? null,
    sessions: params.sessions.length > 0 ? params.sessions : [firstExecDate],
    reviewDate: params.cutoffDate,
    ...(params.inProgressSessionDate ? { inProgressSessionDate: params.inProgressSessionDate } : {}),
    plan: params.plan,
    originalPlannedRisk: params.originalPlannedRisk,
    originalPlannedReward: params.originalPlannedReward,
    executions: params.sortedExecutions,
    effectiveMarks: params.effectiveMarks.filter((m) => m.sessionDate <= params.cutoffDate),
    effectiveBars: (params.effectiveBars ?? []).filter((b) => b.sessionDate <= params.cutoffDate),
    effectiveOptionMarks: (params.effectiveOptionMarks ?? []).filter(
      (m) => m.sessionDate <= params.cutoffDate,
    ),
    acknowledgedUnavailableDates: params.acknowledgedUnavailableDates.filter(
      (d) => d <= params.cutoffDate,
    ),
    acknowledgedOptionUnavailableDates: (params.acknowledgedOptionUnavailableDates ?? []).filter(
      (d) => d <= params.cutoffDate,
    ),
    reviewActions: params.reviewActions.filter((a) => a.reviewDate <= params.cutoffDate),
    calendar: params.calendar,
  };
}

export interface LongStockReplayModel {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly optionContract: OptionContractSpec | null;
  readonly strikePrice: Rational | null;
  readonly strikePriceDisplay: string | null;
  readonly underlyingStopPrice: Rational | null;
  readonly underlyingTargetPrice: Rational | null;
  readonly isClosed: boolean;
  readonly plannedQuantityDisplay: string;
  readonly intendedEntryPrice: Rational;
  readonly intendedEntryDisplay: string;
  readonly stopPrice: Rational;
  readonly stopPriceDisplay: string;
  readonly targetPrice: Rational;
  readonly targetPriceDisplay: string;
  readonly oneR: Rational;
  readonly oneRDisplay: string;
  readonly planRails: {
    readonly stop: Rational;
    readonly target: Rational;
  };
  readonly sessions: readonly ReplaySessionPoint[];
  readonly keyMoments: readonly ReplayKeyMoment[];
  readonly initialSelectedIndex: number;
  readonly summaryLine: string;
  readonly highlightPrimary: boolean;
  readonly stopDisciplineEpisodes: readonly StopDisciplineEpisode[];
  readonly missingMarkCount: number;
}

export type TradeReplayModel = LongStockReplayModel;

function computeBankedPart(realizedPnl: Rational, totalPnl: Rational | null): Rational {
  if (totalPnl === null) return fromInteger(0);
  if (isPositive(realizedPnl) && isPositive(totalPnl)) {
    return cmp(realizedPnl, totalPnl) <= 0 ? realizedPnl : totalPnl;
  }
  if (isNegative(realizedPnl) && isNegative(totalPnl)) {
    return cmp(realizedPnl, totalPnl) >= 0 ? realizedPnl : totalPnl;
  }
  return fromInteger(0);
}

function buildNowSentence(point: ReplaySessionPoint): string {
  if (!point.hasEntered || point.standing.kind === 'NotEntered') {
    return 'Not entered yet.';
  }
  if (point.standing.kind === 'Oversold') {
    return 'Position oversold (derived integrity block).';
  }
  if (point.inProgress || point.standing.kind === 'InProgress') {
    return "Session still open — waiting for today's close.";
  }
  if (point.totalPnl === null || !point.totalPnlDisplay) {
    return 'A Mark is missing.';
  }
  const rPart = point.totalPnlRDisplay ? ` (${point.totalPnlRDisplay})` : '';
  let statusClause = '';
  if (point.standing.kind === 'PastStop') {
    statusClause =
      point.stopOverrun && isPositive(point.stopOverrun)
        ? `, past the Stop by ${point.stopOverrunDisplay}`
        : ', at the Stop';
  } else if (point.standing.kind === 'AtTarget') {
    statusClause =
      point.targetOverrun && isPositive(point.targetOverrun)
        ? `, past the Target by ${point.targetOverrunDisplay}`
        : ', at the Target';
  } else if (point.standing.kind === 'Inside') {
    statusClause = `, ${point.standing.pct}% of the way to the ${point.standing.towards}`;
  }
  let text = `P&L ${point.totalPnlDisplay}${rPart}${statusClause}.`;
  if (point.realizedPnl.num !== 0n && point.openPnlDisplay) {
    text += ` Realized ${point.realizedPnlDisplay}, open ${point.openPnlDisplay}.`;
  }
  if (point.changeSincePriorPnl !== null && point.priorMarkedSessionDateShort) {
    let dir = 'Unchanged';
    if (isPositive(point.changeSincePriorPnl)) {
      dir = `Up ${toMoneyString(point.changeSincePriorPnl)}`;
    } else if (isNegative(point.changeSincePriorPnl)) {
      dir = `Down ${toMoneyString(neg(point.changeSincePriorPnl))}`;
    }
    text += ` ${dir} since ${point.priorMarkedSessionDateShort}.`;
  }
  return text;
}

interface ExecWithDate {
  readonly exec: ExecutionRecord;
  readonly sessionDate: string;
}

function buildReplayKeyMoments(params: {
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly unitSingular: 'share' | 'contract';
  readonly unitPlural: 'shares' | 'contracts';
  readonly sessions: readonly ReplaySessionPoint[];
  readonly execsWithDates: readonly ExecWithDate[];
  readonly stopConds: readonly PlanConditionRecord[];
  readonly targetConds: readonly PlanConditionRecord[];
  readonly stopSummary: string;
  readonly targetSummary: string;
  readonly oneR: Rational;
  readonly isClosed: boolean;
}): { readonly keyMoments: readonly ReplayKeyMoment[] } {
  const {
    instrumentKind,
    positionSide,
    unitSingular,
    unitPlural,
    sessions,
    execsWithDates,
    stopConds,
    targetConds,
    stopSummary,
    targetSummary,
    oneR,
    isClosed,
  } = params;
  const isShort = positionSide === 'Short';
  const openSide: 'Buy' | 'Sell' = isShort ? 'Sell' : 'Buy';
  const closeSide: 'Buy' | 'Sell' = isShort ? 'Buy' : 'Sell';
  const openVerb = isShort ? 'Sold' : 'Bought';
  const closeVerb = isShort ? 'Bought back' : 'Sold';
  const unitWord = (q: string) => (q === '1' ? unitSingular : unitPlural);

  const endIndex = sessions.length - 1;
  const sessionIndexByDate = new Map(sessions.map((s) => [s.sessionDate, s.index]));
  const buckets = new Map<number, { kinds: ReplayMomentKind[]; texts: string[] }>();

  const addMoment = (idx: number, kind: ReplayMomentKind, text: string) => {
    const existing = buckets.get(idx);
    if (!existing) {
      buckets.set(idx, { kinds: [kind], texts: [text] });
      return;
    }
    if (!existing.kinds.includes(kind)) {
      existing.kinds.push(kind);
    }
    existing.texts.push(text);
  };

  const first = execsWithDates[0]!;
  const firstQty = formatQuantityString(ExactNumber.fromJSON(first.exec.quantity));
  const firstPrice = toMoneyString(ExactNumber.fromJSON(first.exec.fillPrice));
  const firstIdx = sessionIndexByDate.get(first.sessionDate) ?? 0;
  addMoment(
    firstIdx,
    'Entry',
    `${openVerb} ${firstQty} ${unitWord(firstQty)} at ${firstPrice}. Out if ${stopSummary}. Target: ${targetSummary}.`,
  );

  const endPoint = sessions[endIndex]!;
  const endRes = endPoint.totalPnl;

  let loVal = fromInteger(0);
  let loIdx: number | null = null;
  let hiVal = fromInteger(0);
  let hiIdx: number | null = null;
  for (let i = 0; i < endIndex; i += 1) {
    const v = sessions[i]!.totalPnl;
    if (v === null) continue;
    if (cmp(v, loVal) < 0) {
      loVal = v;
      loIdx = i;
    }
    if (cmp(v, hiVal) > 0) {
      hiVal = v;
      hiIdx = i;
    }
  }
  if (!isClosed && endRes !== null && loIdx !== null && cmp(endRes, loVal) <= 0) {
    loIdx = null;
  }
  if (loIdx !== null) {
    const loR = isPositive(oneR) ? ` (${toRatioString(div(loVal, oneR), true)})` : '';
    addMoment(loIdx, 'Low', `The worst session: ${toMoneyString(loVal, true)}${loR}.`);
  }

  let firstStopIndex: number | null = null;
  let firstTargetIndex: number | null = null;
  for (const s of sessions) {
    const closeDayHasExec =
      isClosed && s.index === endIndex && execsWithDates.some((e) => e.sessionDate === s.sessionDate);
    if (
      firstStopIndex === null &&
      (s.stopStatus === 'Breached' ||
        (closeDayHasExec &&
          stopConds.some((sc) => {
            const rel = sc.target === 'Option' ? s.optionMark : s.mark;
            return rel !== null && isPlanConditionTriggered(rel, sc);
          })))
    ) {
      firstStopIndex = s.index;
    }
    if (
      firstTargetIndex === null &&
      (s.targetStatus === 'Reached' ||
        (closeDayHasExec &&
          targetConds.some((tc) => {
            const rel = tc.target === 'Option' ? s.optionMark : s.mark;
            return rel !== null && isPlanConditionTriggered(rel, tc);
          })))
    ) {
      firstTargetIndex = s.index;
    }
  }
  if (firstStopIndex !== null) {
    addMoment(firstStopIndex, 'Stop', 'First session past the Stop.');
  }
  if (firstTargetIndex !== null) {
    addMoment(firstTargetIndex, 'Target', 'Target first reached.');
  }

  const quarterR = mul(oneR, fromDecimalString('0.25'));
  if (hiIdx !== null && endRes !== null && cmp(hiVal, add(endRes, quarterR)) > 0) {
    const drop = toMoneyString(sub(hiVal, endRes));
    addMoment(
      hiIdx,
      'High',
      `The best session: ${toMoneyString(hiVal, true)}. ${isClosed ? 'It ended' : 'It is now'} ${drop} lower.`,
    );
  }

  for (const { exec, sessionDate } of execsWithDates.slice(1)) {
    const idx = sessionIndexByDate.get(sessionDate);
    if (idx === undefined) continue;
    if (idx === endIndex && isClosed && exec.side === closeSide) continue;
    const qty = formatQuantityString(ExactNumber.fromJSON(exec.quantity));
    const price = toMoneyString(ExactNumber.fromJSON(exec.fillPrice));
    const isClose = exec.side === closeSide;
    const verb = isClose ? closeVerb : openVerb;
    const kind: ReplayMomentKind = isClose ? 'Sale' : 'Buy';
    const labelUnit = instrumentKind === 'Option' ? unitWord(qty) : unitWord(qty);
    addMoment(idx, kind, `${verb} ${qty} ${labelUnit} at ${price}.`);
  }

  if (!isClosed) {
    addMoment(endIndex, 'Now', buildNowSentence(endPoint));
  } else {
    const endDayCloses = execsWithDates
      .filter(
        ({ exec, sessionDate }) =>
          exec.side === closeSide && sessionIndexByDate.get(sessionDate) === endIndex,
      )
      .map(({ exec }) => exec);
    const resStr = endPoint.totalPnlDisplay ?? '$0.00';
    const resR = endPoint.totalPnlRDisplay ? ` (${endPoint.totalPnlRDisplay})` : '';
    if (endDayCloses.length > 1) {
      const parts = endDayCloses.map((ex) => {
        const q = formatQuantityString(ExactNumber.fromJSON(ex.quantity));
        const p = toMoneyString(ExactNumber.fromJSON(ex.fillPrice));
        return `${q} at ${p}`;
      });
      addMoment(endIndex, 'End', `${closeVerb} ${parts.join(', ')}. Result ${resStr}${resR}.`);
    } else {
      const closingExec =
        endDayCloses[0] ??
        [...execsWithDates].reverse().find(({ exec }) => exec.side === closeSide && exec.side !== openSide)?.exec ??
        null;
      if (closingExec) {
        const lastQty = formatQuantityString(ExactNumber.fromJSON(closingExec.quantity));
        const lastPrice = toMoneyString(ExactNumber.fromJSON(closingExec.fillPrice));
        addMoment(
          endIndex,
          'End',
          `${closeVerb} the last ${lastQty} at ${lastPrice}. Result ${resStr}${resR}.`,
        );
      } else {
        addMoment(endIndex, 'End', `Closed. Result ${resStr}${resR}.`);
      }
    }
  }

  const keyMoments: ReplayKeyMoment[] = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([idx, entry]) => {
      const s = sessions[idx]!;
      return {
        sessionIndex: idx,
        sessionDate: s.sessionDate,
        sessionDateShort: s.sessionDateShort,
        kinds: entry.kinds,
        label: entry.kinds.join(' + '),
        text: entry.texts.join(' '),
      };
    });

  return { keyMoments };
}

function findTrailingStandingRun(
  sessions: readonly ReplaySessionPoint[],
  kind: 'PastStop' | 'AtTarget',
): { readonly runStartIdx: number; readonly streak: number } {
  const endIdx = sessions.length - 1;
  let runStartIdx = endIdx;
  let streak = 0;
  for (let i = endIdx; i >= 0; i -= 1) {
    const s = sessions[i]!;
    if (s.standing.kind !== kind) {
      break;
    }
    runStartIdx = i;
    streak += 1;
  }
  return { runStartIdx, streak };
}

function buildReplaySummary(params: {
  readonly sessions: readonly ReplaySessionPoint[];
  readonly isClosed: boolean;
}): { readonly summaryLine: string; readonly highlightPrimary: boolean } {
  const { sessions, isClosed } = params;
  const count = sessions.length;
  const sessionWord = count === 1 ? 'session' : 'sessions';

  if (isClosed) {
    let lo = fromInteger(0);
    let loDateShort: string | null = null;
    for (const s of sessions) {
      if (s.totalPnl !== null && cmp(s.totalPnl, lo) < 0) {
        lo = s.totalPnl;
        loDateShort = s.sessionDateShort;
      }
    }
    return {
      summaryLine: `${count} ${sessionWord} · ${loDateShort ? `low ${toMoneyString(lo, true)} on ${loDateShort}` : 'never under water'}. See the path.`,
      highlightPrimary: false,
    };
  }

  const endSession = sessions[count - 1]!;
  if (endSession.standing.kind === 'PastStop') {
    const { runStartIdx, streak } = findTrailingStandingRun(sessions, 'PastStop');
    const startShort = sessions[runStartIdx]!.sessionDateShort;
    return {
      summaryLine: `Past the Stop since ${startShort} · ${streak} ${streak === 1 ? 'session' : 'sessions'}. See how it got here.`,
      highlightPrimary: true,
    };
  }

  if (endSession.standing.kind === 'AtTarget') {
    const { runStartIdx } = findTrailingStandingRun(sessions, 'AtTarget');
    const firstReached = sessions.find((s) => s.targetStatus === 'Reached');
    const startShort = sessions[runStartIdx]!.sessionDateShort;
    const firstNote =
      firstReached && firstReached.index < runStartIdx
        ? ` · first reached ${firstReached.sessionDateShort}`
        : '';
    return {
      summaryLine: `At the Target since ${startShort}${firstNote}. See the run.`,
      highlightPrimary: true,
    };
  }

  if (endSession.missingMark) {
    const latestMarked = [...sessions].reverse().find((s) => s.mark !== null) ?? null;
    if (latestMarked) {
      return {
        summaryLine: `${count} ${sessionWord} · Mark missing for ${endSession.sessionDateShort} (latest Mark ${latestMarked.sessionDateShort}). See the path.`,
        highlightPrimary: false,
      };
    }
  }

  let lo = fromInteger(0);
  let hi = fromInteger(0);
  let anyMarked = false;
  for (const s of sessions) {
    if (s.totalPnl !== null) {
      anyMarked = true;
      if (cmp(s.totalPnl, lo) < 0) lo = s.totalPnl;
      if (cmp(s.totalPnl, hi) > 0) hi = s.totalPnl;
    }
  }
  return {
    summaryLine: anyMarked
      ? `${count} ${sessionWord} · low ${toMoneyString(lo, true)}, high ${toMoneyString(hi, true)}. See the path.`
      : `${count} ${sessionWord} · no Marks yet. See the path.`,
    highlightPrimary: false,
  };
}

/**
 * Pure TradeAnalysis.replay Corridor model over a caller-supplied completed-session lifetime.
 * OV-08: Uses observed Marks only — never Black-Scholes, IV, or delta estimates.
 */
export function replayTrade(input: TradeReplayInput): TradeReplayModel {
  if (input.sessions.length === 0 || input.executions.length === 0) {
    throw new Error('TradeAnalysis.replay requires at least one session and one execution.');
  }

  const sortedExecs = [...input.executions].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });
  const execsWithDates: readonly ExecWithDate[] = sortedExecs.map((exec) => ({
    exec,
    sessionDate: input.calendar.getExchangeDateForInstant(new Date(exec.economicTime)),
  }));

  const resolvedContract =
    input.optionContract ??
    input.plan.optionContract ??
    sortedExecs.find((e) => e.optionContract)?.optionContract ??
    null;

  const instrumentKind: TradeInstrumentKind =
    input.instrumentKind ??
    input.plan.instrumentKind ??
    (resolvedContract ? 'Option' : 'Stock');
  const positionSide: PositionSide =
    input.positionSide ??
    input.plan.positionSide ??
    (input.plan.strategyProductKey === 'cash-secured-put' ? 'Short' : 'Long');
  const multiplier: 1 | 100 =
    input.multiplier ?? input.plan.multiplier ?? (instrumentKind === 'Option' ? 100 : 1);
  const sideMult = fromInteger(BigInt(multiplier) * (positionSide === 'Short' ? -1n : 1n));

  const plannedQty = ExactNumber.fromJSON(input.plan.plannedQuantity);
  const intendedEntryPrice = ExactNumber.fromJSON(input.plan.intendedEntryPrice);
  const stopPrice = ExactNumber.fromJSON(input.plan.stopPrice);
  const targetPrice = ExactNumber.fromJSON(input.plan.targetPrice);
  const oneR = ExactNumber.fromJSON(input.originalPlannedRisk);
  const plannedReward = input.originalPlannedReward
    ? ExactNumber.fromJSON(input.originalPlannedReward)
    : mul(mul(sub(targetPrice, intendedEntryPrice), plannedQty), sideMult);

  const conds = resolveEffectivePlanConditions({
    instrumentKind,
    positionSide,
    stopPrice: input.plan.stopPrice,
    targetPrice: input.plan.targetPrice,
    planConditions: input.plan.planConditions,
  });
  const stopConds = conds.filter((c) => c.role === 'Stop');
  const targetConds = conds.filter((c) => c.role === 'Target');

  const uMarkByDate = new Map(input.effectiveMarks.map((m) => [m.sessionDate, m]));
  const uBarByDate = new Map((input.effectiveBars ?? []).map((b) => [b.sessionDate, b]));
  const oMarkByDate = new Map((input.effectiveOptionMarks ?? []).map((m) => [m.sessionDate, m]));
  const uAckSet = new Set(input.acknowledgedUnavailableDates ?? []);
  const oAckSet = new Set(input.acknowledgedOptionUnavailableDates ?? []);
  const sortedReviewActions = [...(input.reviewActions ?? [])].sort((a, b) => {
    const byRec = (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '');
    if (byRec !== 0) return byRec;
    const byAct = a.action.localeCompare(b.action);
    if (byAct !== 0) return byAct;
    const byReason = (a.reason ?? '').localeCompare(b.reason ?? '');
    if (byReason !== 0) return byReason;
    return (a.conviction ?? -1) - (b.conviction ?? -1);
  });
  const actionByDate = new Map(sortedReviewActions.map((a) => [a.reviewDate, a]));
  const lastSessionDate = input.sessions[input.sessions.length - 1]!;
  const reviewCutoffDate = input.reviewDate ?? lastSessionDate;

  let priorMarked: {
    readonly sessionDate: string;
    readonly sessionDateShort: string;
    readonly totalPnl: Rational;
  } | null = null;

  const planInput = {
    strategyProductKey: input.plan.strategyProductKey,
    instrumentKind,
    positionSide,
    multiplier,
    optionContract: resolvedContract,
    plannedQuantity: input.plan.plannedQuantity,
    intendedEntryPrice: input.plan.intendedEntryPrice,
    stopPrice: input.plan.stopPrice,
    targetPrice: input.plan.targetPrice,
    planConditions: input.plan.planConditions,
  };
  const stopSnapshotByDate = new Map<string, StopSessionDerivedSnapshot>();

  const sessions: ReplaySessionPoint[] = input.sessions.map((sessionDate, index) => {
    const sessionDateShort = input.calendar.formatSessionDateShort(sessionDate);
    const execsAsOf: ExecutionRecord[] = [];
    const executionsToday: ReplayExecutionEvent[] = [];
    for (const item of execsWithDates) {
      if (item.sessionDate <= sessionDate) {
        execsAsOf.push(item.exec);
        if (item.sessionDate === sessionDate) {
          const ex = item.exec;
          const q = ExactNumber.fromJSON(ex.quantity);
          const p = ExactNumber.fromJSON(ex.fillPrice);
          const f = ExactNumber.fromJSON(ex.fee);
          executionsToday.push({
            id: ex.id,
            side: ex.side,
            quantity: q,
            quantityDisplay: formatQuantityString(q),
            fillPrice: p,
            fillPriceDisplay: toMoneyString(p),
            fee: f,
            feeDisplay: toMoneyString(f),
            economicTime: ex.economicTime,
          });
        }
      }
    }

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: planInput,
      originalPlannedRisk: input.originalPlannedRisk,
      executions: execsAsOf,
      calendar: input.calendar,
    });
    stopSnapshotByDate.set(
      sessionDate,
      execsAsOf.length === 0
        ? {
            open: false,
            realizedPnl: fromInteger(0),
            averageEntryPrice: null,
            openShares: fromInteger(0),
            unconsumedFee: fromInteger(0),
            contract: resolvedContract,
          }
        : buildStopSnapshotFromDerived(derived, resolvedContract),
    );

    const hasEntered = execsAsOf.length > 0;
    const isOversold = hasEntered && derived.oversold;
    const isClosed = hasEntered && !isPositive(derived.openShares) && !derived.oversold;
    const inProgress = !isClosed && sessionDate === input.inProgressSessionDate;

    const uMarkRec = uMarkByDate.get(sessionDate);
    const uBarRec = uBarByDate.get(sessionDate);
    const oMarkRec = oMarkByDate.get(sessionDate);
    const underlyingMark = !inProgress && uMarkRec ? ExactNumber.fromJSON(uMarkRec.price) : null;
    let bar: ReplayDailyBar | null = null;
    if (!inProgress && underlyingMark !== null && uBarRec) {
      const open = ExactNumber.fromJSON(uBarRec.open);
      const high = ExactNumber.fromJSON(uBarRec.high);
      const low = ExactNumber.fromJSON(uBarRec.low);
      const close = ExactNumber.fromJSON(uBarRec.close);
      const cmpCloseOpen = cmp(close, open);
      bar = {
        open,
        high,
        low,
        close,
        openDisplay: toMoneyString(open),
        highDisplay: toMoneyString(high),
        lowDisplay: toMoneyString(low),
        closeDisplay: toMoneyString(close),
        tone: cmpCloseOpen > 0 ? 'up' : cmpCloseOpen < 0 ? 'down' : 'flat',
      };
    }
    const optionMark =
      instrumentKind === 'Option' && !inProgress && oMarkRec
        ? ExactNumber.fromJSON(oMarkRec.price)
        : null;

    const hasAllRequiredMarks =
      instrumentKind === 'Option'
        ? underlyingMark !== null && optionMark !== null
        : underlyingMark !== null;
    const missingMark = hasEntered && !isClosed && !inProgress && !hasAllRequiredMarks;
    const unavailableAcknowledged =
      missingMark &&
      (underlyingMark !== null || uAckSet.has(sessionDate)) &&
      (instrumentKind === 'Stock' || optionMark !== null || oAckSet.has(sessionDate));
    const realizedPnl = derived.realizedPnl;

    let openPnl: Rational | null = null;
    let totalPnl: Rational | null = null;
    let atStopPnl: Rational | null = null;
    let atTargetPnl: Rational | null = null;
    let stopStatus: ReplaySessionPoint['stopStatus'] = 'Unavailable';
    let targetStatus: ReplaySessionPoint['targetStatus'] = 'Unavailable';
    let riskToStop: Rational | null = null;
    let stopOverrun: Rational | null = null;
    let rewardToTarget: Rational | null = null;
    let targetOverrun: Rational | null = null;
    let standing: ReplayStanding = { kind: 'Unmarked' };

    if (!hasEntered) {
      atStopPnl = neg(oneR);
      atTargetPnl = plannedReward;
      standing = { kind: 'NotEntered' };
    } else if (isOversold) {
      standing = { kind: 'Oversold' };
    } else if (isClosed) {
      openPnl = fromInteger(0);
      totalPnl = realizedPnl;
      stopStatus = 'Closed';
      targetStatus = 'Closed';
      standing = { kind: 'Closed' };
    } else if (derived.averageEntryPrice && isPositive(derived.openShares)) {
      const snap = evaluateOpenCorridorSnapshot({
        stopConds,
        targetConds,
        instrumentKind,
        underlyingMark,
        optionMark,
        realizedPnl,
        avgEntry: derived.averageEntryPrice,
        openQty: derived.openShares,
        plannedQty,
        unconsumedFee: derived.feeReconciliation.openingFeesUnconsumed,
        sideMult,
        contract: resolvedContract,
        oneR,
      });
      atStopPnl = snap.atStopPnl;
      atTargetPnl = snap.atTargetPnl;
      openPnl = snap.openPnl;
      totalPnl = snap.totalPnl;
      stopStatus = snap.stopStatus;
      targetStatus = snap.targetStatus;
      riskToStop = snap.riskToStop;
      stopOverrun = snap.stopOverrun;
      rewardToTarget = snap.rewardToTarget;
      targetOverrun = snap.targetOverrun;
      standing = inProgress ? { kind: 'InProgress' } : snap.standing;
    }

    const totalPnlR =
      totalPnl !== null && isPositive(oneR) ? div(totalPnl, oneR) : null;
    const bankedPart = computeBankedPart(realizedPnl, totalPnl);

    let changeSincePriorPnl: Rational | null = null;
    let priorMarkedSessionDate: string | null = null;
    let priorMarkedSessionDateShort: string | null = null;
    if (totalPnl !== null) {
      if (priorMarked !== null) {
        changeSincePriorPnl = sub(totalPnl, priorMarked.totalPnl);
        priorMarkedSessionDate = priorMarked.sessionDate;
        priorMarkedSessionDateShort = priorMarked.sessionDateShort;
      }
      priorMarked = { sessionDate, sessionDateShort, totalPnl };
    }

    const foundAction = actionByDate.get(sessionDate);
    let reviewAction: ReplayReviewActionState;
    let actionCode: ReplaySessionPoint['actionCode'];
    if (foundAction) {
      reviewAction = {
        kind: foundAction.action,
        reason: foundAction.reason ?? null,
        conviction: foundAction.conviction ?? null,
      };
      actionCode = foundAction.action === 'Hold' ? 'H' : 'E';
    } else if (isClosed) {
      reviewAction = { kind: 'Closed' };
      actionCode = '';
    } else if (sessionDate < reviewCutoffDate) {
      reviewAction = { kind: 'NoReview' };
      actionCode = '–';
    } else {
      reviewAction = { kind: 'Pending' };
      actionCode = '';
    }

    const sessionsToExpiration =
      instrumentKind === 'Option' && resolvedContract
        ? input.calendar.countTradingSessionsBetween(sessionDate, resolvedContract.expirationDate)
        : null;

    return {
      index,
      sessionDate,
      sessionDateShort,
      hasEntered,
      inProgress,
      mark: underlyingMark,
      markDisplay: underlyingMark ? toMoneyString(underlyingMark) : null,
      bar,
      optionMark,
      optionMarkDisplay: optionMark ? toMoneyString(optionMark) : null,
      sessionsToExpiration,
      missingMark,
      unavailableAcknowledged,
      executionsToday,
      openShares: derived.openShares,
      openSharesDisplay: derived.openSharesDisplay,
      adversePointExposureDisplay: toMoneyString(
        mul(derived.openShares, fromInteger(multiplier)),
      ),
      isClosed,
      realizedPnl,
      realizedPnlDisplay: toMoneyString(realizedPnl, true),
      openPnl,
      openPnlDisplay: openPnl !== null ? toMoneyString(openPnl, true) : null,
      totalPnl,
      totalPnlDisplay: totalPnl !== null ? toMoneyString(totalPnl, true) : null,
      totalPnlR,
      totalPnlRDisplay: totalPnlR !== null ? toRatioString(totalPnlR, true) : null,
      bankedPart,
      changeSincePriorPnl,
      changeSincePriorPnlDisplay:
        changeSincePriorPnl !== null ? toMoneyString(changeSincePriorPnl, true) : null,
      priorMarkedSessionDate,
      priorMarkedSessionDateShort,
      atStopPnl,
      atStopPnlDisplay: atStopPnl !== null ? toMoneyString(atStopPnl, true) : null,
      atTargetPnl,
      atTargetPnlDisplay: atTargetPnl !== null ? toMoneyString(atTargetPnl, true) : null,
      stopStatus,
      targetStatus,
      riskToStop,
      riskToStopDisplay: riskToStop !== null ? toMoneyString(riskToStop) : null,
      stopOverrun,
      stopOverrunDisplay: stopOverrun !== null ? toMoneyString(stopOverrun) : null,
      rewardToTarget,
      rewardToTargetDisplay: rewardToTarget !== null ? toMoneyString(rewardToTarget) : null,
      targetOverrun,
      targetOverrunDisplay: targetOverrun !== null ? toMoneyString(targetOverrun) : null,
      standing,
      reviewAction,
      actionCode,
    };
  });

  const endSession = sessions[sessions.length - 1]!;
  const tradeIsClosed = endSession.isClosed;

  const formatCondMoment = (c: PlanConditionRecord) => {
    const subj = c.target === 'Option' ? 'Option' : input.symbol;
    const dir = c.direction === 'AtOrBelow' ? 'at or below' : 'at or above';
    return `${subj} ${dir} ${toMoneyString(ExactNumber.fromJSON(c.triggerPrice))}`;
  };
  const stopSummary =
    stopConds.map(formatCondMoment).join(' or ') ||
    `${input.symbol} at or below ${toMoneyString(stopPrice)}`;
  const targetSummary =
    targetConds.map(formatCondMoment).join(' or ') ||
    `${input.symbol} at or above ${toMoneyString(targetPrice)}`;

  const { keyMoments } = buildReplayKeyMoments({
    symbol: input.symbol,
    instrumentKind,
    positionSide,
    unitSingular: instrumentKind === 'Option' ? 'contract' : 'share',
    unitPlural: instrumentKind === 'Option' ? 'contracts' : 'shares',
    sessions,
    execsWithDates,
    stopConds,
    targetConds,
    stopSummary,
    targetSummary,
    oneR,
    isClosed: tradeIsClosed,
  });

  let initialSelectedIndex = sessions.length - 1;
  if (!tradeIsClosed) {
    if (endSession.standing.kind === 'PastStop') {
      initialSelectedIndex = findTrailingStandingRun(sessions, 'PastStop').runStartIdx;
    } else if (endSession.standing.kind === 'AtTarget') {
      initialSelectedIndex = findTrailingStandingRun(sessions, 'AtTarget').runStartIdx;
    }
  }

  const { summaryLine, highlightPrimary } = buildReplaySummary({
    sessions,
    isClosed: tradeIsClosed,
  });

  const excludedInProgress = !tradeIsClosed ? input.inProgressSessionDate : undefined;
  const stopUMarks = excludedInProgress
    ? new Map([...uMarkByDate].filter(([d]) => d !== excludedInProgress))
    : uMarkByDate;
  const stopOMarks = excludedInProgress
    ? new Map([...oMarkByDate].filter(([d]) => d !== excludedInProgress))
    : oMarkByDate;
  const stopActions = new Map(
    sortedReviewActions
      .filter((a) => !excludedInProgress || a.reviewDate !== excludedInProgress)
      .map((a) => [a.reviewDate, a.action] as const),
  );
  const stopDisciplineEpisodes = foldStopDisciplineEpisodes({
    tradeId: input.tradeId,
    instrumentKind,
    sideMult,
    stopConds,
    plannedQty,
    uMarkByDate: stopUMarks,
    oMarkByDate: stopOMarks,
    actionByDate: stopActions,
    getSnapshot: (sessionDate) => {
      const cached = stopSnapshotByDate.get(sessionDate);
      if (cached) return cached;
      const execsAsOf = execsWithDates
        .filter((item) => item.sessionDate <= sessionDate)
        .map((item) => item.exec);
      if (execsAsOf.length === 0) {
        return {
          open: false,
          realizedPnl: fromInteger(0),
          averageEntryPrice: null,
          openShares: fromInteger(0),
          unconsumedFee: fromInteger(0),
          contract: resolvedContract,
        };
      }
      const derivedExtra = deriveTradePosition({
        storedLifecycleState: 'Open',
        plan: planInput,
        originalPlannedRisk: input.originalPlannedRisk,
        executions: execsAsOf,
        calendar: input.calendar,
      });
      return buildStopSnapshotFromDerived(derivedExtra, resolvedContract);
    },
  });

  const strikePrice = resolvedContract ? ExactNumber.fromJSON(resolvedContract.strike) : null;
  const uStopCond =
    instrumentKind === 'Stock'
      ? stopConds[0]
      : stopConds.find((c) => c.target === 'Underlying');
  const uTargetCond =
    instrumentKind === 'Stock'
      ? targetConds[0]
      : targetConds.find((c) => c.target === 'Underlying');

  return {
    tradeId: input.tradeId,
    symbol: input.symbol,
    instrumentKind,
    positionSide,
    optionContract: resolvedContract,
    strikePrice,
    strikePriceDisplay: strikePrice ? toMoneyString(strikePrice) : null,
    underlyingStopPrice: uStopCond ? ExactNumber.fromJSON(uStopCond.triggerPrice) : null,
    underlyingTargetPrice: uTargetCond ? ExactNumber.fromJSON(uTargetCond.triggerPrice) : null,
    isClosed: tradeIsClosed,
    plannedQuantityDisplay: formatQuantityString(plannedQty),
    intendedEntryPrice,
    intendedEntryDisplay: toMoneyString(intendedEntryPrice),
    stopPrice,
    stopPriceDisplay: toMoneyString(stopPrice),
    targetPrice,
    targetPriceDisplay: toMoneyString(targetPrice),
    oneR,
    oneRDisplay: toMoneyString(oneR),
    planRails: {
      stop: neg(oneR),
      target: plannedReward,
    },
    sessions,
    keyMoments,
    initialSelectedIndex,
    summaryLine,
    highlightPrimary,
    stopDisciplineEpisodes,
    missingMarkCount: sessions.filter((s) => s.missingMark).length,
  };
}
