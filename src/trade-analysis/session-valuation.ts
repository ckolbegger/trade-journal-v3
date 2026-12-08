import {
  add,
  cmp,
  div,
  ExactNumber,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  neg,
  sub,
  toDecimalString,
  type Rational,
} from '../shared/exact-number';
import type { ExecutionRecord } from '../shared/domain-records';
import type {
  OptionContractSpec,
  PlanConditionRecord,
  PlannedLegRecord,
  PositionSide,
  StructureCashflow,
  TradeInstrumentKind,
} from '../shared/instrument';
import {
  computeConditionBoundaryTotalPnl,
  isPlanConditionTriggered,
  type OpenLegConditionInput,
} from './conditions';
import type { DerivedLegState } from './derive';
import type { AvailableTradeEvaluation, TradeEvaluation } from './evaluate';

export const DEFAULT_MULTI_LEG_COUNT = 2;

export function resolveEffectiveStructureCashflow(
  structureCashflow: StructureCashflow | null | undefined,
  isShort: boolean,
): StructureCashflow {
  return structureCashflow ?? (isShort ? 'Credit' : 'Debit');
}

export function computeOptionLegMultiplier(
  leg: Pick<DerivedLegState, 'optionContract' | 'positionSide'>,
): Rational {
  const sideSign = leg.positionSide === 'Short' ? -1n : 1n;
  return fromInteger(BigInt(leg.optionContract.multiplier) * sideSign);
}

export function computeOpenLegNetPnl(
  leg: Pick<
    DerivedLegState,
    'optionContract' | 'positionSide' | 'openQuantity' | 'averageOpenEntryPrice' | 'unconsumedOpeningFees'
  >,
  mark: Rational,
): Rational {
  const entry = leg.averageOpenEntryPrice ?? fromInteger(0);
  const legMult = computeOptionLegMultiplier(leg);
  return sub(mul(mul(sub(mark, entry), leg.openQuantity), legMult), leg.unconsumedOpeningFees);
}

export function toOpenLegConditionInputs(legs: readonly DerivedLegState[]): OpenLegConditionInput[] {
  return legs
    .filter((l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null)
    .map((l) => ({
      contract: l.optionContract,
      positionSide: l.positionSide,
      openQuantity: l.openQuantity,
      averageEntryPrice: l.averageOpenEntryPrice!,
    }));
}

/**
 * Computes net per-spread Mark (`longAvg - shortAvg` for Debit, `shortAvg - longAvg` for Credit)
 * when both sides have positive open quantities and exact option Marks exist for every open leg.
 */
export function computeMultiLegNetSpreadMark(
  legs: readonly Pick<DerivedLegState, 'optionContract' | 'positionSide' | 'openQuantity'>[],
  optionMarksByOccKey: ReadonlyMap<string, Rational>,
  structureCashflow: StructureCashflow | null,
): Rational | null {
  const zero = fromInteger(0);
  let openLongQty = zero;
  let openLongVal = zero;
  let openShortQty = zero;
  let openShortVal = zero;

  for (const leg of legs) {
    if (!isPositive(leg.openQuantity)) continue;
    const mark = optionMarksByOccKey.get(leg.optionContract.occKey);
    if (!mark) return null;
    const legVal = mul(leg.openQuantity, mark);
    if (leg.positionSide === 'Long') {
      openLongQty = add(openLongQty, leg.openQuantity);
      openLongVal = add(openLongVal, legVal);
    } else {
      openShortQty = add(openShortQty, leg.openQuantity);
      openShortVal = add(openShortVal, legVal);
    }
  }

  if (!isPositive(openLongQty) || !isPositive(openShortQty)) {
    return null;
  }
  const avgLong = div(openLongVal, openLongQty);
  const avgShort = div(openShortVal, openShortQty);
  return structureCashflow === 'Credit' ? sub(avgShort, avgLong) : sub(avgLong, avgShort);
}

export type TradeStanding =
  | { readonly kind: 'PastStop'; readonly overrunR: number }
  | { readonly kind: 'AtTarget'; readonly overrunR: number }
  | { readonly kind: 'Inside'; readonly towards: 'Stop' | 'Target'; readonly pct: number }
  | { readonly kind: 'Unmarked' };

/**
 * Computes unrealized open P&L for a remaining open Position minus unconsumed opening fees.
 */
export function computeOpenPositionPnl(params: {
  readonly valuationPrice: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly sideMult: Rational;
  readonly unconsumedFee: Rational;
}): Rational {
  const { valuationPrice, avgEntry, openQty, sideMult, unconsumedFee } = params;
  // Subtract only unconsumed opening fees so realized Lot Match fees are never double-counted
  return sub(mul(mul(sub(valuationPrice, avgEntry), openQty), sideMult), unconsumedFee);
}

/**
 * Clamps standing corridor progress percentage into [0, 99].
 */
export function clampStandingPct(part: Rational, whole: Rational): number {
  if (!isPositive(whole)) return 0;
  const raw = Number(toDecimalString(div(part, whole), 4));
  return Math.max(0, Math.min(99, Math.round(raw * 100)));
}

/**
 * Computes nonnegative Stop Overrun beyond an active Stop total P&L boundary.
 */
export function computeStopOverrun(atStopTotalPnl: Rational, currentTotalPnl: Rational): Rational {
  const raw = sub(atStopTotalPnl, currentTotalPnl);
  const zero = fromInteger(0);
  return cmp(raw, zero) > 0 ? raw : zero;
}

/**
 * Computes nonnegative Target Overrun beyond an active Target total P&L boundary.
 */
export function computeTargetOverrun(atTargetTotalPnl: Rational, currentTotalPnl: Rational): Rational {
  const raw = sub(currentTotalPnl, atTargetTotalPnl);
  const zero = fromInteger(0);
  return cmp(raw, zero) > 0 ? raw : zero;
}

function toStandingFloat(r: Rational): number {
  return Number(toDecimalString(r, 4));
}

function computeStandingFromAvailable(evalObj: AvailableTradeEvaluation | null): TradeStanding {
  if (!evalObj) {
    return { kind: 'Unmarked' };
  }
  if (evalObj.stopCondition.status === 'Breached') {
    const overR =
      evalObj.stopCondition.overrunDollars && isPositive(evalObj.stopCondition.overrunDollars)
        ? Math.abs(toStandingFloat(evalObj.stopCondition.impactR))
        : 0;
    return { kind: 'PastStop', overrunR: overR };
  }
  if (evalObj.targetCondition.status === 'Reached') {
    const tgtOverrun = evalObj.targetCondition.overrunDollars;
    const overR =
      tgtOverrun === undefined || (tgtOverrun !== null && isPositive(tgtOverrun))
        ? Math.abs(toStandingFloat(evalObj.targetCondition.impactR))
        : 0;
    return { kind: 'AtTarget', overrunR: overR };
  }

  const pnl = evalObj.openPnl;
  if (pnl.num < 0n) {
    if (evalObj.stopConditions.length === 0) {
      return { kind: 'Inside', towards: 'Stop', pct: 0 };
    }
    const negOpen = mul(pnl, fromInteger(-1));
    const distToStop = mul(evalObj.stopCondition.impactDollars, fromInteger(-1));
    const pct = clampStandingPct(negOpen, add(negOpen, distToStop));
    return { kind: 'Inside', towards: 'Stop', pct };
  }

  if (evalObj.targetConditions.length === 0) {
    return { kind: 'Inside', towards: 'Target', pct: 0 };
  }
  const distToTarget = evalObj.targetCondition.impactDollars;
  const pct = clampStandingPct(pnl, add(pnl, distToTarget));
  return { kind: 'Inside', towards: 'Target', pct };
}

/**
 * Derives Daily Review TradeStanding directly from a canonical TradeEvaluation (including OV-04 fallback).
 */
export function computeTradeStanding(evaluation: TradeEvaluation | null): TradeStanding {
  if (!evaluation) {
    return { kind: 'Unmarked' };
  }
  if (evaluation.availability === 'Available') {
    return computeStandingFromAvailable(evaluation);
  }
  if (evaluation.availability === 'Unavailable') {
    if (evaluation.partial.conditions.some((c) => c.role === 'Stop' && c.status === 'Breached')) {
      return { kind: 'PastStop', overrunR: 0 };
    }
    if (evaluation.partial.conditions.some((c) => c.role === 'Target' && c.status === 'Reached')) {
      return { kind: 'AtTarget', overrunR: 0 };
    }
  }
  return computeStandingFromAvailable(evaluation.priorContext?.evaluation ?? null);
}

export function computeMultiLegOpenPnlFromMap(params: {
  readonly openLegs: readonly DerivedLegState[];
  readonly optionMarksByOccKey: ReadonlyMap<string, Rational>;
  readonly unconsumedFee: Rational;
}): Rational | null {
  const { openLegs, optionMarksByOccKey, unconsumedFee } = params;
  const activeLegs = openLegs.filter(
    (l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null,
  );
  if (activeLegs.length === 0) return null;
  let grossOpen = fromInteger(0);
  for (const leg of activeLegs) {
    const mark = optionMarksByOccKey.get(leg.optionContract.occKey);
    if (!mark) return null;
    const legMult = computeOptionLegMultiplier(leg);
    grossOpen = add(
      grossOpen,
      mul(mul(sub(mark, leg.averageOpenEntryPrice!), leg.openQuantity), legMult),
    );
  }
  return sub(grossOpen, unconsumedFee);
}

function computeSnapshotOpenPnl(params: {
  readonly isMultiLeg: boolean;
  readonly instrumentKind: TradeInstrumentKind;
  readonly openLegs: readonly DerivedLegState[];
  readonly optionMarksByOccKey: ReadonlyMap<string, Rational>;
  readonly uPrice: Rational | null;
  readonly oPrice: Rational | null;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly sideMult: Rational;
  readonly unconsumedFee: Rational;
}): Rational | null {
  if (params.isMultiLeg) {
    return computeMultiLegOpenPnlFromMap({
      openLegs: params.openLegs,
      optionMarksByOccKey: params.optionMarksByOccKey,
      unconsumedFee: params.unconsumedFee,
    });
  }
  const valPrice = params.instrumentKind === 'Option' ? params.oPrice : params.uPrice;
  return valPrice !== null
    ? computeOpenPositionPnl({
        valuationPrice: valPrice,
        avgEntry: params.avgEntry,
        openQty: params.openQty,
        sideMult: params.sideMult,
        unconsumedFee: params.unconsumedFee,
      })
    : null;
}

function resolveSnapshotRelevantMark(params: {
  readonly cond: PlanConditionRecord;
  readonly uPrice: Rational | null;
  readonly oPrice: Rational | null;
  readonly netSpreadMark: Rational | null;
}): Rational | null {
  if (params.cond.target === 'Spread') return params.netSpreadMark;
  if (params.cond.target === 'Option') return params.oPrice;
  return params.uPrice;
}

function computeSnapshotConditionBoundary(params: {
  readonly cond: PlanConditionRecord;
  readonly isMultiLeg: boolean;
  readonly structureCashflow: StructureCashflow | null;
  readonly matchedSpreadQuantity?: Rational;
  readonly openNetSpreadBasis?: Rational | null;
  readonly netSpreadMark: Rational | null;
  readonly totalPnl: Rational | null;
  readonly plannedLegCount: number;
  readonly condOpenLegs?: readonly OpenLegConditionInput[];
  readonly realizedPnl: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly plannedQty: Rational;
  readonly unconsumedFee: Rational;
  readonly sideMult: Rational;
  readonly contract: OptionContractSpec | null;
}): Rational | null {
  const {
    cond,
    isMultiLeg,
    structureCashflow,
    matchedSpreadQuantity,
    openNetSpreadBasis,
    netSpreadMark,
    totalPnl,
    plannedLegCount,
    condOpenLegs,
    realizedPnl,
    avgEntry,
    openQty,
    plannedQty,
    unconsumedFee,
    sideMult,
    contract,
  } = params;

  if (isMultiLeg && cond.target === 'Spread') {
    if (!matchedSpreadQuantity || !isPositive(matchedSpreadQuantity)) return null;
    const cashflow = resolveEffectiveStructureCashflow(structureCashflow, isNegative(sideMult));
    const spreadSideMult = fromInteger((cashflow === 'Credit' ? -1n : 1n) * 100n);
    const trigger = ExactNumber.fromJSON(cond.triggerPrice);
    if (totalPnl !== null && netSpreadMark !== null) {
      return add(totalPnl, mul(mul(sub(trigger, netSpreadMark), matchedSpreadQuantity), spreadSideMult));
    }
    if (openNetSpreadBasis !== null && openNetSpreadBasis !== undefined) {
      return add(
        realizedPnl,
        sub(mul(mul(sub(trigger, openNetSpreadBasis), matchedSpreadQuantity), spreadSideMult), unconsumedFee),
      );
    }
    return null;
  }

  return computeConditionBoundaryTotalPnl({
    cond,
    realizedPnl,
    avgEntry,
    openQty: isMultiLeg ? div(openQty, fromInteger(Math.max(1, plannedLegCount))) : openQty,
    plannedQty,
    unconsumedFee,
    sideMult,
    contract,
    openLegs: isMultiLeg ? condOpenLegs : undefined,
  });
}

/**
 * Evaluates Stop-breach status and worst negative overrun delta (<= 0) for Stop Discipline reconciliation.
 */
export function evaluateStopBreachSnapshot(params: {
  readonly stopConds: readonly PlanConditionRecord[];
  readonly instrumentKind: TradeInstrumentKind;
  readonly isMultiLeg?: boolean;
  readonly structureCashflow?: StructureCashflow | null;
  readonly openLegs?: readonly DerivedLegState[];
  readonly optionMarksByOccKey?: ReadonlyMap<string, Rational>;
  readonly matchedSpreadQuantity?: Rational;
  readonly openNetSpreadBasis?: Rational | null;
  readonly plannedLegCount?: number;
  readonly uPrice: Rational | null;
  readonly oPrice: Rational | null;
  readonly realizedPnl: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly plannedQty: Rational;
  readonly unconsumedFee: Rational;
  readonly sideMult: Rational;
  readonly contract: OptionContractSpec | null;
}): {
  readonly anyBreached: boolean;
  readonly allRelevantKnownAndUnbreached: boolean;
  readonly worstOverrunNeg: Rational | null;
} {
  const {
    stopConds,
    instrumentKind,
    isMultiLeg = false,
    structureCashflow = null,
    openLegs = [],
    optionMarksByOccKey,
    matchedSpreadQuantity,
    openNetSpreadBasis = null,
    plannedLegCount = DEFAULT_MULTI_LEG_COUNT,
    uPrice,
    oPrice,
    realizedPnl,
    avgEntry,
    openQty,
    plannedQty,
    unconsumedFee,
    sideMult,
    contract,
  } = params;
  const optMap = optionMarksByOccKey ?? new Map<string, Rational>();
  const resolvedCashflow = resolveEffectiveStructureCashflow(structureCashflow, isNegative(sideMult));
  const netSpreadMark = isMultiLeg
    ? computeMultiLegNetSpreadMark(openLegs, optMap, resolvedCashflow)
    : null;
  const openPnl = computeSnapshotOpenPnl({
    isMultiLeg,
    instrumentKind,
    openLegs,
    optionMarksByOccKey: optMap,
    uPrice,
    oPrice,
    avgEntry,
    openQty,
    sideMult,
    unconsumedFee,
  });
  const currentTotalPnl = openPnl !== null ? add(realizedPnl, openPnl) : null;
  const condOpenLegs: OpenLegConditionInput[] | undefined = isMultiLeg
    ? toOpenLegConditionInputs(openLegs)
    : undefined;

  let anyBreached = false;
  let allRelevantKnownAndUnbreached = stopConds.length > 0;
  let worstOverrunNeg: Rational | null = null;

  for (const sc of stopConds) {
    const relevant = resolveSnapshotRelevantMark({ cond: sc, uPrice, oPrice, netSpreadMark });
    if (!relevant) {
      allRelevantKnownAndUnbreached = false;
      continue;
    }
    if (isPlanConditionTriggered(relevant, sc)) {
      anyBreached = true;
      allRelevantKnownAndUnbreached = false;
      if (currentTotalPnl !== null) {
        const atStop = computeSnapshotConditionBoundary({
          cond: sc,
          isMultiLeg,
          structureCashflow: resolvedCashflow,
          matchedSpreadQuantity,
          openNetSpreadBasis,
          netSpreadMark,
          totalPnl: currentTotalPnl,
          plannedLegCount,
          condOpenLegs,
          realizedPnl,
          avgEntry,
          openQty,
          plannedQty,
          unconsumedFee,
          sideMult,
          contract,
        });
        if (atStop !== null) {
          const overrunPos = computeStopOverrun(atStop, currentTotalPnl);
          const negOverrun = isPositive(overrunPos) ? neg(overrunPos) : fromInteger(0);
          if (worstOverrunNeg === null || cmp(negOverrun, worstOverrunNeg) < 0) {
            worstOverrunNeg = negOverrun;
          }
        }
      }
    }
  }

  return { anyBreached, allRelevantKnownAndUnbreached, worstOverrunNeg };
}

/**
 * Evaluates full open-position per-session corridor P&L, Stop/Target boundaries, overruns, and standing.
 */
export function evaluateOpenCorridorSnapshot(params: {
  readonly stopConds: readonly PlanConditionRecord[];
  readonly targetConds: readonly PlanConditionRecord[];
  readonly instrumentKind: TradeInstrumentKind;
  readonly isMultiLeg?: boolean;
  readonly structureCashflow?: StructureCashflow | null;
  readonly openLegs?: readonly DerivedLegState[];
  readonly optionMarksByOccKey?: ReadonlyMap<string, Rational>;
  readonly matchedSpreadQuantity?: Rational;
  readonly openNetSpreadBasis?: Rational | null;
  readonly plannedLegCount?: number;
  readonly underlyingMark: Rational | null;
  readonly optionMark: Rational | null;
  readonly realizedPnl: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly plannedQty: Rational;
  readonly unconsumedFee: Rational;
  readonly sideMult: Rational;
  readonly contract: OptionContractSpec | null;
  readonly oneR: Rational;
}): {
  readonly atStopPnl: Rational;
  readonly atTargetPnl: Rational;
  readonly openPnl: Rational | null;
  readonly totalPnl: Rational | null;
  readonly stopStatus: 'Active' | 'Breached' | 'Unavailable';
  readonly targetStatus: 'Active' | 'Reached' | 'Unavailable';
  readonly riskToStop: Rational | null;
  readonly stopOverrun: Rational | null;
  readonly rewardToTarget: Rational | null;
  readonly targetOverrun: Rational | null;
  readonly standing: TradeStanding;
} {
  const {
    stopConds,
    targetConds,
    instrumentKind,
    isMultiLeg = false,
    structureCashflow = null,
    openLegs = [],
    optionMarksByOccKey,
    matchedSpreadQuantity,
    openNetSpreadBasis = null,
    plannedLegCount = DEFAULT_MULTI_LEG_COUNT,
    underlyingMark,
    optionMark,
    realizedPnl,
    avgEntry,
    openQty,
    plannedQty,
    unconsumedFee,
    sideMult,
    contract,
    oneR,
  } = params;

  const optMap = optionMarksByOccKey ?? new Map<string, Rational>();
  const resolvedCashflow = resolveEffectiveStructureCashflow(structureCashflow, isNegative(sideMult));
  const netSpreadMark = isMultiLeg
    ? computeMultiLegNetSpreadMark(openLegs, optMap, resolvedCashflow)
    : null;
  const openPnl = computeSnapshotOpenPnl({
    isMultiLeg,
    instrumentKind,
    openLegs,
    optionMarksByOccKey: optMap,
    uPrice: underlyingMark,
    oPrice: optionMark,
    avgEntry,
    openQty,
    sideMult,
    unconsumedFee,
  });
  const totalPnl = openPnl !== null ? add(realizedPnl, openPnl) : null;
  const condOpenLegs: OpenLegConditionInput[] | undefined = isMultiLeg
    ? toOpenLegConditionInputs(openLegs)
    : undefined;

  const stopTotals = stopConds.map((sc) =>
    computeSnapshotConditionBoundary({
      cond: sc,
      isMultiLeg,
      structureCashflow: resolvedCashflow,
      matchedSpreadQuantity,
      openNetSpreadBasis,
      netSpreadMark,
      totalPnl,
      plannedLegCount,
      condOpenLegs,
      realizedPnl,
      avgEntry,
      openQty,
      plannedQty,
      unconsumedFee,
      sideMult,
      contract,
    }),
  );
  const validStopTotals = stopTotals.filter((v): v is Rational => v !== null);
  const targetTotals = targetConds.map((tc) =>
    computeSnapshotConditionBoundary({
      cond: tc,
      isMultiLeg,
      structureCashflow: resolvedCashflow,
      matchedSpreadQuantity,
      openNetSpreadBasis,
      netSpreadMark,
      totalPnl,
      plannedLegCount,
      condOpenLegs,
      realizedPnl,
      avgEntry,
      openQty,
      plannedQty,
      unconsumedFee,
      sideMult,
      contract,
    }),
  );
  const validTargetTotals = targetTotals.filter((v): v is Rational => v !== null);

  const atStopPnl =
    validStopTotals.length > 0
      ? validStopTotals.reduce((best, v) => (cmp(v, best) > 0 ? v : best), validStopTotals[0]!)
      : realizedPnl;
  const atTargetPnl =
    validTargetTotals.length > 0
      ? validTargetTotals.reduce((best, v) => (cmp(v, best) < 0 ? v : best), validTargetTotals[0]!)
      : realizedPnl;

  let anyStopBreached = false;
  let maxStopOverrun: Rational | null = null;
  for (let idx = 0; idx < stopConds.length; idx += 1) {
    const sc = stopConds[idx]!;
    const rel = resolveSnapshotRelevantMark({
      cond: sc,
      uPrice: underlyingMark,
      oPrice: optionMark,
      netSpreadMark,
    });
    const stopBound = stopTotals[idx];
    if (rel && isPlanConditionTriggered(rel, sc)) {
      anyStopBreached = true;
      if (totalPnl !== null && stopBound) {
        const over = computeStopOverrun(stopBound, totalPnl);
        if (maxStopOverrun === null || cmp(over, maxStopOverrun) > 0) {
          maxStopOverrun = over;
        }
      }
    }
  }

  let anyTargetReached = false;
  let maxTargetOverrun: Rational | null = null;
  for (let idx = 0; idx < targetConds.length; idx += 1) {
    const tc = targetConds[idx]!;
    const rel = resolveSnapshotRelevantMark({
      cond: tc,
      uPrice: underlyingMark,
      oPrice: optionMark,
      netSpreadMark,
    });
    const targetBound = targetTotals[idx];
    if (rel && isPlanConditionTriggered(rel, tc)) {
      anyTargetReached = true;
      if (totalPnl !== null && targetBound) {
        const over = computeTargetOverrun(targetBound, totalPnl);
        if (maxTargetOverrun === null || cmp(over, maxTargetOverrun) > 0) {
          maxTargetOverrun = over;
        }
      }
    }
  }

  let stopStatus: 'Active' | 'Breached' | 'Unavailable' = 'Unavailable';
  let targetStatus: 'Active' | 'Reached' | 'Unavailable' = 'Unavailable';
  let riskToStop: Rational | null = null;
  let stopOverrun: Rational | null = null;
  let rewardToTarget: Rational | null = null;
  let targetOverrun: Rational | null = null;
  let standing: TradeStanding = { kind: 'Unmarked' };

  const hasKnownStopMark = stopConds.some(
    (sc) =>
      resolveSnapshotRelevantMark({
        cond: sc,
        uPrice: underlyingMark,
        oPrice: optionMark,
        netSpreadMark,
      }) !== null,
  );
  const hasKnownTargetMark = targetConds.some(
    (tc) =>
      resolveSnapshotRelevantMark({
        cond: tc,
        uPrice: underlyingMark,
        oPrice: optionMark,
        netSpreadMark,
      }) !== null,
  );

  // Require all open legs AND Underlying when evaluating full multi-leg availability; keep Stock/Single-Leg Option identical.
  const fullSnapshotKnown = isMultiLeg
    ? underlyingMark !== null && openPnl !== null && totalPnl !== null
    : openPnl !== null && totalPnl !== null;

  if (fullSnapshotKnown && openPnl !== null && totalPnl !== null) {
    stopStatus = anyStopBreached ? 'Breached' : hasKnownStopMark ? 'Active' : 'Unavailable';
    targetStatus = anyTargetReached ? 'Reached' : hasKnownTargetMark ? 'Active' : 'Unavailable';
    if (anyStopBreached) {
      stopOverrun = maxStopOverrun ?? fromInteger(0);
    } else if (validStopTotals.length > 0) {
      const rDiff = sub(totalPnl, atStopPnl);
      riskToStop = cmp(rDiff, fromInteger(0)) >= 0 ? rDiff : fromInteger(0);
    }
    if (anyTargetReached) {
      targetOverrun = maxTargetOverrun ?? fromInteger(0);
    } else if (validTargetTotals.length > 0) {
      const tDiff = sub(atTargetPnl, totalPnl);
      rewardToTarget = cmp(tDiff, fromInteger(0)) >= 0 ? tDiff : fromInteger(0);
    }

    if (anyStopBreached) {
      const overrunR =
        isPositive(oneR) && stopOverrun && isPositive(stopOverrun)
          ? toStandingFloat(div(stopOverrun, oneR))
          : 0;
      standing = { kind: 'PastStop', overrunR };
    } else if (anyTargetReached) {
      const overrunR =
        isPositive(oneR) && targetOverrun && isPositive(targetOverrun)
          ? toStandingFloat(div(targetOverrun, oneR))
          : 0;
      standing = { kind: 'AtTarget', overrunR };
    } else if (isNegative(openPnl)) {
      if (!hasKnownStopMark || riskToStop === null) {
        standing = { kind: 'Inside', towards: 'Stop', pct: 0 };
      } else {
        const negOpen = neg(openPnl);
        const pct = clampStandingPct(negOpen, add(negOpen, riskToStop));
        standing = { kind: 'Inside', towards: 'Stop', pct };
      }
    } else if (!hasKnownTargetMark || rewardToTarget === null) {
      standing = { kind: 'Inside', towards: 'Target', pct: 0 };
    } else {
      const pct = clampStandingPct(openPnl, add(openPnl, rewardToTarget));
      standing = { kind: 'Inside', towards: 'Target', pct };
    }
  } else if (anyStopBreached || anyTargetReached) {
    if (hasKnownStopMark) {
      stopStatus = anyStopBreached ? 'Breached' : 'Active';
    }
    if (hasKnownTargetMark) {
      targetStatus = anyTargetReached ? 'Reached' : 'Active';
    }
    standing = anyStopBreached
      ? { kind: 'PastStop', overrunR: 0 }
      : { kind: 'AtTarget', overrunR: 0 };
  }

  return {
    atStopPnl,
    atTargetPnl,
    openPnl,
    totalPnl,
    stopStatus,
    targetStatus,
    riskToStop,
    stopOverrun,
    rewardToTarget,
    targetOverrun,
    standing,
  };
}

/**
 * Classifies chronological multi-leg fills using PlannedLeg role first, then per-(occKey, side) open queues.
 */
export function classifyMultiLegExecutions<T extends { readonly exec: ExecutionRecord }>(
  items: readonly T[],
  plannedLegs: readonly PlannedLegRecord[] | undefined,
): readonly (T & { readonly isClose: boolean })[] {
  const byId = new Map((plannedLegs ?? []).map((l) => [l.id, l]));
  const openQueues = new Set<string>();
  return items.map((item) => {
    const { exec } = item;
    const occKey = exec.optionContract?.occKey ?? '';
    const sameSide: PositionSide = exec.side === 'Sell' ? 'Short' : 'Long';
    const oppositeSide: PositionSide = exec.side === 'Sell' ? 'Long' : 'Short';
    const plannedLeg = exec.plannedLegId ? byId.get(exec.plannedLegId) : undefined;
    let isClose: boolean;
    if (plannedLeg && exec.plannedLegIntent === 'PlannedLeg') {
      const openSide = plannedLeg.side === 'Short' ? 'Sell' : 'Buy';
      isClose = exec.side !== openSide;
      if (!isClose && occKey) {
        openQueues.add(`${occKey}::${plannedLeg.side}`);
      }
    } else if (occKey && openQueues.has(`${occKey}::${oppositeSide}`)) {
      isClose = true;
    } else {
      isClose = false;
      if (occKey) {
        openQueues.add(`${occKey}::${sameSide}`);
      }
    }
    return { ...item, isClose };
  });
}
