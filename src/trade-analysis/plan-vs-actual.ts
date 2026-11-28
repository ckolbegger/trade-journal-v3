import type { ExecutionRecord, MarketMarkRecord, TradeRecordRow } from '../persistence/idb';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  add,
  ExactNumber,
  formatQuantityString,
  fromInteger,
  isZero,
  toMoneyString,
} from '../shared/exact-number';
import { formatOptionContractLabel } from '../shared/instrument';
import {
  isPlanConditionTriggered,
  resolveEffectivePlanConditions,
} from './conditions';

export interface PlanVsActualSummary {
  readonly plannedEntrySummary: string;
  readonly actualEntrySummary: string;
  readonly plannedStopDisplay: string;
  readonly plannedTargetDisplay: string;
  readonly stopFirstReachedShort: string | null;
  readonly targetFirstReachedShort: string | null;
  readonly exitSummary: string;
  readonly plannedResultSummary: string;
  readonly actualResultSummary: string;
  readonly actualResultPositive: boolean;
  readonly optionDispositionTimingDisplay?: string | null;
}

function formatCondTriggerList(
  trade: TradeRecordRow,
  role: 'Stop' | 'Target',
  fallbackDisplay: string,
): string {
  const conds = (trade.planConditions ?? []).filter((c) => c.role === role);
  if (conds.length === 0) return fallbackDisplay;
  return conds
    .map((c) => {
      const priceStr = toMoneyString(ExactNumber.fromJSON(c.triggerPrice));
      const dirSym = c.direction === 'AtOrBelow' ? '≤' : '≥';
      return c.target === 'Option'
        ? `Option ${dirSym} ${priceStr}`
        : `${trade.symbol} ${dirSym} ${priceStr}`;
    })
    .join(' · ');
}

function findFirstConditionSession(params: {
  readonly trade: TradeRecordRow;
  readonly role: 'Stop' | 'Target';
  readonly uMarks: readonly MarketMarkRecord[];
  readonly oMarks: readonly MarketMarkRecord[];
}): string | null {
  const { trade, role, uMarks, oMarks } = params;
  const uByDate = new Map(uMarks.map((m) => [m.sessionDate, ExactNumber.fromJSON(m.price)]));
  const oByDate = new Map(oMarks.map((m) => [m.sessionDate, ExactNumber.fromJSON(m.price)]));
  const dates = [...new Set([...uByDate.keys(), ...oByDate.keys()])].sort();
  const conds = resolveEffectivePlanConditions({
    instrumentKind: trade.instrumentKind,
    positionSide: trade.positionSide,
    stopPrice: trade.stopPrice,
    targetPrice: trade.targetPrice,
    planConditions: trade.planConditions,
  }).filter((c) => c.role === role);

  for (const d of dates) {
    for (const c of conds) {
      const p = c.target === 'Option' ? oByDate.get(d) : uByDate.get(d);
      if (p && isPlanConditionTriggered(p, c)) return d;
    }
  }
  return null;
}

/**
 * Pure builder for the "Plan vs. What happened" comparison table shown on
 * both Trade Detail (`Plan and Risk`) and Daily Review (`Closed · Close Review`).
 */
export function buildTradePlanVsActual(params: {
  readonly trade: TradeRecordRow;
  readonly sortedExecutions: readonly ExecutionRecord[];
  readonly symMarks: readonly MarketMarkRecord[];
  readonly optMarks?: readonly MarketMarkRecord[];
  readonly entrySessionDate: string | null;
  readonly closedSessionDate: string | null;
  readonly realizedPnlDisplay: string;
  readonly realizedRDisplay: string | null;
  readonly realizedPnlPositive: boolean;
  readonly averageEntryPriceDisplay: string;
  readonly derivedOptionDispositionDisplay?: string | null;
  readonly calendar: Pick<
    TradeAnalysisCalendar,
    'getExchangeDateForInstant' | 'formatSessionDateShort'
  >;
}): PlanVsActualSummary {
  const {
    trade,
    sortedExecutions,
    symMarks,
    optMarks = [],
    entrySessionDate,
    closedSessionDate,
    realizedPnlDisplay,
    realizedRDisplay,
    realizedPnlPositive,
    averageEntryPriceDisplay,
    calendar,
  } = params;

  const isOption = trade.instrumentKind === 'Option';
  const isShort = trade.positionSide === 'Short';
  const openingSide = isShort ? 'Sell' : 'Buy';
  const openExecs = sortedExecutions.filter((e) => e.side === openingSide);
  const closeExecs = sortedExecutions.filter((e) => e.side !== openingSide);

  const filterWindow = (marks: readonly MarketMarkRecord[]) =>
    marks
      .filter(
        (m) =>
          m.effective &&
          (!entrySessionDate || m.sessionDate >= entrySessionDate) &&
          (!closedSessionDate || m.sessionDate <= closedSessionDate),
      )
      .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));

  const uWindow = filterWindow(symMarks);
  const oWindow = filterWindow(optMarks);

  const firstStopSession = findFirstConditionSession({
    trade,
    role: 'Stop',
    uMarks: uWindow,
    oMarks: oWindow,
  });
  const firstTargetSession = findFirstConditionSession({
    trade,
    role: 'Target',
    uMarks: uWindow,
    oMarks: oWindow,
  });

  const plannedQtyText = formatQuantityString(ExactNumber.fromJSON(trade.plannedQuantity));
  const unitPlural = isOption
    ? plannedQtyText === '1'
      ? 'contract'
      : 'contracts'
    : plannedQtyText === '1'
      ? 'share'
      : 'shares';
  const executedContract = isOption
    ? (openExecs.find((e) => e.optionContract)?.optionContract ?? trade.optionContract ?? null)
    : null;
  const criteriaSummary =
    trade.selectionCriteria
      ? [
          trade.selectionCriteria.expirationRule.trim(),
          trade.selectionCriteria.strikeRule.trim(),
        ]
          .filter(Boolean)
          .join('; ')
      : '';
  const plannedSpecNote = !isOption
    ? ''
    : trade.optionContract
      ? ` (${formatOptionContractLabel(trade.optionContract)})`
      : criteriaSummary
        ? ` (${criteriaSummary})`
        : '';
  const plannedEntrySummary = `${isShort ? 'Sell ' : ''}${plannedQtyText} ${unitPlural} at ${toMoneyString(ExactNumber.fromJSON(trade.intendedEntryPrice))}${plannedSpecNote}`;

  const openVerb = isShort ? 'Sold' : 'Bought';
  const openUnitsForExec = (q: string) =>
    isOption ? `${q} ${q === '1' ? 'contract' : 'contracts'}` : q;
  const actualContractNote = executedContract
    ? ` · ${formatOptionContractLabel(executedContract)}`
    : '';

  const actualEntrySummary =
    openExecs.length === 1
      ? `${openVerb} ${openUnitsForExec(formatQuantityString(ExactNumber.fromJSON(openExecs[0]!.quantity)))} at ${averageEntryPriceDisplay}${actualContractNote} (${calendar.formatSessionDateShort(calendar.getExchangeDateForInstant(new Date(openExecs[0]!.economicTime)))})`
      : `${openExecs.length} fills, avg ${averageEntryPriceDisplay}${actualContractNote}`;

  const closeVerb = isShort ? 'Bought back' : 'Sold';
  const exitSummary = closeExecs
    .map(
      (e) =>
        `${closeVerb} ${openUnitsForExec(formatQuantityString(ExactNumber.fromJSON(e.quantity)))} at ${toMoneyString(ExactNumber.fromJSON(e.fillPrice))} (${calendar.formatSessionDateShort(calendar.getExchangeDateForInstant(new Date(e.economicTime)))})`,
    )
    .join('; ');

  const fallbackStop = toMoneyString(ExactNumber.fromJSON(trade.stopPrice));
  const fallbackTarget = toMoneyString(ExactNumber.fromJSON(trade.targetPrice));

  let optionDispositionTimingDisplay: string | null = null;
  if (isOption && trade.lifecycleState === 'Closed') {
    if (params.derivedOptionDispositionDisplay) {
      optionDispositionTimingDisplay = params.derivedOptionDispositionDisplay;
    } else {
      let preExp = fromInteger(0);
      let atExp = fromInteger(0);
      for (const ex of closeExecs) {
        const q = ExactNumber.fromJSON(ex.quantity);
        const exDate = calendar.getExchangeDateForInstant(new Date(ex.economicTime));
        if (executedContract && exDate >= executedContract.expirationDate) {
          atExp = add(atExp, q);
        } else {
          preExp = add(preExp, q);
        }
      }
      if (isZero(atExp)) {
        optionDispositionTimingDisplay = `Fully disposed before expiration: ${formatQuantityString(preExp)} before expiration, 0 at expiration`;
      } else if (isZero(preExp)) {
        optionDispositionTimingDisplay = `Settled at expiration: 0 before expiration, ${formatQuantityString(atExp)} at expiration`;
      } else {
        optionDispositionTimingDisplay = `Mixed disposition: ${formatQuantityString(preExp)} before expiration, ${formatQuantityString(atExp)} at expiration`;
      }
    }
  }

  return {
    plannedEntrySummary,
    actualEntrySummary,
    plannedStopDisplay: formatCondTriggerList(trade, 'Stop', fallbackStop),
    plannedTargetDisplay: formatCondTriggerList(trade, 'Target', fallbackTarget),
    stopFirstReachedShort: firstStopSession ? calendar.formatSessionDateShort(firstStopSession) : null,
    targetFirstReachedShort: firstTargetSession ? calendar.formatSessionDateShort(firstTargetSession) : null,
    exitSummary: exitSummary || (trade.terminalDisposition ?? 'Closed'),
    plannedResultSummary: `+${trade.baseline.originalPlannedRewardDisplay} · +${trade.baseline.plannedRewardToRiskDisplay}`,
    actualResultSummary: `${realizedPnlDisplay}${realizedRDisplay ? ` · ${realizedRDisplay}` : ''}`,
    actualResultPositive: realizedPnlPositive,
    ...(optionDispositionTimingDisplay !== null ? { optionDispositionTimingDisplay } : {}),
  };
}
