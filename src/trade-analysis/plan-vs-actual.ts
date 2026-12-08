import type { ExecutionRecord, MarketMarkRecord, TradeRecordRow } from '../shared/domain-records';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  ExactNumber,
  formatQuantityString,
  toMoneyString,
  type Rational,
} from '../shared/exact-number';
import { formatOptionContractLabel, type OptionContractSpec } from '../shared/instrument';
import {
  isPlanConditionTriggered,
  resolveEffectivePlanConditions,
} from './conditions';
import {
  classifyMultiLegExecutions,
  computeMultiLegNetSpreadMark,
} from './session-valuation';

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
      if (c.target === 'Spread') return `Spread ${dirSym} ${priceStr}`;
      if (c.target === 'Option') return `Option ${dirSym} ${priceStr}`;
      return `${trade.symbol} ${dirSym} ${priceStr}`;
    })
    .join(' · ');
}

function findFirstConditionSession(params: {
  readonly trade: TradeRecordRow;
  readonly role: 'Stop' | 'Target';
  readonly uMarks: readonly MarketMarkRecord[];
  readonly oMarks: readonly MarketMarkRecord[];
  readonly optMarksByOccKey?: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly spreadLegTemplates: readonly {
    readonly optionContract: OptionContractSpec;
    readonly positionSide: 'Long' | 'Short';
    readonly openQuantity: Rational;
  }[];
}): string | null {
  const { trade, role, uMarks, oMarks, optMarksByOccKey, spreadLegTemplates } = params;
  const uByDate = new Map(uMarks.map((m) => [m.sessionDate, ExactNumber.fromJSON(m.price)]));
  const oByDate = new Map(oMarks.map((m) => [m.sessionDate, ExactNumber.fromJSON(m.price)]));
  const occDateMaps = new Map<string, Map<string, Rational>>();
  const dateSet = new Set<string>([...uByDate.keys(), ...oByDate.keys()]);

  if (optMarksByOccKey) {
    for (const [occKey, list] of optMarksByOccKey.entries()) {
      const mMap = new Map<string, Rational>();
      for (const m of list) {
        if (!m.effective) continue;
        mMap.set(m.sessionDate, ExactNumber.fromJSON(m.price));
        dateSet.add(m.sessionDate);
      }
      occDateMaps.set(occKey, mMap);
    }
  }

  const dates = [...dateSet].sort();
  const isMultiLeg = (trade.plannedLegs?.length ?? 0) > 1;
  const conds = resolveEffectivePlanConditions({
    instrumentKind: trade.instrumentKind,
    positionSide: trade.positionSide,
    isMultiLeg,
    stopPrice: trade.stopPrice,
    targetPrice: trade.targetPrice,
    planConditions: trade.planConditions,
  }).filter((c) => c.role === role);

  for (const d of dates) {
    let netSpreadMarkOnDate: Rational | null | undefined;
    for (const c of conds) {
      let p: Rational | undefined;
      if (c.target === 'Spread') {
        if (netSpreadMarkOnDate === undefined) {
          const dayMap = new Map<string, Rational>();
          for (const leg of spreadLegTemplates) {
            const val = occDateMaps.get(leg.optionContract.occKey)?.get(d);
            if (val) dayMap.set(leg.optionContract.occKey, val);
          }
          netSpreadMarkOnDate = computeMultiLegNetSpreadMark(
            spreadLegTemplates,
            dayMap,
            trade.structureCashflow ?? null,
          );
        }
        p = netSpreadMarkOnDate ?? undefined;
      } else if (c.target === 'Option') {
        p = oByDate.get(d);
      } else {
        p = uByDate.get(d);
      }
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
  readonly optMarksByOccKey?: ReadonlyMap<string, readonly MarketMarkRecord[]>;
  readonly entrySessionDate: string | null;
  readonly closedSessionDate: string | null;
  readonly realizedPnlDisplay: string;
  readonly realizedRDisplay: string | null;
  readonly realizedPnlPositive: boolean;
  readonly averageEntryPriceDisplay: string;
  readonly derivedOptionDispositionDisplay: string | null;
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
    optMarksByOccKey,
    entrySessionDate,
    closedSessionDate,
    realizedPnlDisplay,
    realizedRDisplay,
    realizedPnlPositive,
    averageEntryPriceDisplay,
    calendar,
  } = params;

  const isMultiLeg = (trade.plannedLegs?.length ?? 0) > 1;
  const isOption = trade.instrumentKind === 'Option' || isMultiLeg;
  const isShort = trade.positionSide === 'Short';
  const openingSide = isShort ? 'Sell' : 'Buy';
  const openExecs = sortedExecutions.filter((e) => e.side === openingSide);
  const closeExecs = sortedExecutions.filter((e) => e.side !== openingSide);

  const spreadLegTemplates = isMultiLeg
    ? (trade.plannedLegs ?? [])
        .filter((l) => l.optionContract !== null)
        .map((l) => ({
          optionContract: l.optionContract!,
          positionSide: l.side,
          openQuantity: ExactNumber.fromJSON(l.plannedQuantity),
        }))
    : [];

  const filterWindow = (marks: readonly MarketMarkRecord[]) =>
    marks
      .filter(
        (m) =>
          m.effective &&
          (!entrySessionDate || m.sessionDate >= entrySessionDate) &&
          (!closedSessionDate || m.sessionDate <= closedSessionDate),
      )
      .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));

  const filterOccWindow = (
    byOcc?: ReadonlyMap<string, readonly MarketMarkRecord[]>,
  ): Map<string, readonly MarketMarkRecord[]> | undefined => {
    if (!byOcc) return undefined;
    const out = new Map<string, readonly MarketMarkRecord[]>();
    for (const [k, list] of byOcc.entries()) {
      out.set(k, filterWindow(list));
    }
    return out;
  };

  const uWindow = filterWindow(symMarks);
  const oWindow = filterWindow(optMarks);
  const occWindow = filterOccWindow(optMarksByOccKey);

  const firstStopSession = findFirstConditionSession({
    trade,
    role: 'Stop',
    uMarks: uWindow,
    oMarks: oWindow,
    optMarksByOccKey: occWindow,
    spreadLegTemplates,
  });
  const firstTargetSession = findFirstConditionSession({
    trade,
    role: 'Target',
    uMarks: uWindow,
    oMarks: oWindow,
    optMarksByOccKey: occWindow,
    spreadLegTemplates,
  });

  const plannedQtyText = formatQuantityString(ExactNumber.fromJSON(trade.plannedQuantity));
  const fallbackStop = toMoneyString(ExactNumber.fromJSON(trade.stopPrice));
  const fallbackTarget = toMoneyString(ExactNumber.fromJSON(trade.targetPrice));
  const optionDispositionTimingDisplay =
    isOption && trade.lifecycleState === 'Closed'
      ? params.derivedOptionDispositionDisplay
      : null;

  const commonSummaryFields = {
    plannedStopDisplay: formatCondTriggerList(trade, 'Stop', fallbackStop),
    plannedTargetDisplay: formatCondTriggerList(trade, 'Target', fallbackTarget),
    stopFirstReachedShort: firstStopSession ? calendar.formatSessionDateShort(firstStopSession) : null,
    targetFirstReachedShort: firstTargetSession ? calendar.formatSessionDateShort(firstTargetSession) : null,
    plannedResultSummary: `+${trade.baseline.originalPlannedRewardDisplay} · +${trade.baseline.plannedRewardToRiskDisplay}`,
    actualResultSummary: `${realizedPnlDisplay}${realizedRDisplay ? ` · ${realizedRDisplay}` : ''}`,
    actualResultPositive: realizedPnlPositive,
    ...(optionDispositionTimingDisplay !== null ? { optionDispositionTimingDisplay } : {}),
  };

  if (isMultiLeg) {
    const spreadWord = (q: string) => (q === '1' ? 'spread' : 'spreads');
    const cashflowWord = trade.structureCashflow ?? (isShort ? 'Credit' : 'Debit');
    const plannedEntrySummary = `${plannedQtyText} ${spreadWord(plannedQtyText)} at ${toMoneyString(ExactNumber.fromJSON(trade.intendedEntryPrice))} net ${cashflowWord}`;

    const classified = classifyMultiLegExecutions(
      sortedExecutions.map((exec) => ({ exec })),
      trade.plannedLegs,
    );
    const openPcMap = new Map<string, ExecutionRecord[]>();
    const closePcMap = new Map<string, ExecutionRecord[]>();
    for (const { exec, isClose } of classified) {
      const targetMap = isClose ? closePcMap : openPcMap;
      const list = targetMap.get(exec.positionChangeId) ?? [];
      list.push(exec);
      targetMap.set(exec.positionChangeId, list);
    }

    const firstOpenPc = [...openPcMap.values()][0] ?? [];
    const openPcCount = openPcMap.size;
    const firstLegQty = firstOpenPc[0]
      ? formatQuantityString(ExactNumber.fromJSON(firstOpenPc[0].quantity))
      : plannedQtyText;
    let actualEntrySummary: string;
    if (openPcCount <= 1 && firstOpenPc.length > 0) {
      const entryDateShort = calendar.formatSessionDateShort(
        calendar.getExchangeDateForInstant(new Date(firstOpenPc[0]!.economicTime)),
      );
      actualEntrySummary = `Entered ${firstLegQty} ${spreadWord(firstLegQty)} at ${averageEntryPriceDisplay} net ${cashflowWord} (${entryDateShort})`;
    } else {
      actualEntrySummary = `${openPcCount} grouped entries, avg ${averageEntryPriceDisplay} net ${cashflowWord}`;
    }

    const closeSummaries = [...closePcMap.values()].map((list) => {
      const firstClose = list[0]!;
      const q = formatQuantityString(ExactNumber.fromJSON(firstClose.quantity));
      const dateStr = calendar.formatSessionDateShort(
        calendar.getExchangeDateForInstant(new Date(firstClose.economicTime)),
      );
      return `Closed ${q} ${spreadWord(q)} across ${list.length} ${list.length === 1 ? 'leg' : 'legs'} (${dateStr})`;
    });

    return {
      plannedEntrySummary,
      actualEntrySummary,
      exitSummary: closeSummaries.join('; ') || (trade.terminalDisposition ?? 'Closed'),
      ...commonSummaryFields,
    };
  }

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

  return {
    plannedEntrySummary,
    actualEntrySummary,
    exitSummary: exitSummary || (trade.terminalDisposition ?? 'Closed'),
    ...commonSummaryFields,
  };
}
