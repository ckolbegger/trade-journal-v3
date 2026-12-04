import {
  add,
  cmp,
  div,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  neg,
  sub,
  toDecimalString,
  type Rational,
} from '../shared/exact-number';
import type {
  OptionContractSpec,
  PlanConditionRecord,
  TradeInstrumentKind,
} from '../shared/instrument';
import {
  computeConditionBoundaryTotalPnl,
  isPlanConditionTriggered,
} from './conditions';
import type { AvailableLongStockEvaluation, TradeEvaluation } from './evaluate';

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

function computeStandingFromAvailable(evalObj: AvailableLongStockEvaluation | null): TradeStanding {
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
    const negOpen = mul(pnl, fromInteger(-1));
    const distToStop = mul(evalObj.stopCondition.impactDollars, fromInteger(-1));
    const pct = clampStandingPct(negOpen, add(negOpen, distToStop));
    return { kind: 'Inside', towards: 'Stop', pct };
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

/**
 * Evaluates Stop-breach status and worst negative overrun delta (<= 0) for Stop Discipline reconciliation.
 */
export function evaluateStopBreachSnapshot(params: {
  readonly stopConds: readonly PlanConditionRecord[];
  readonly instrumentKind: TradeInstrumentKind;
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
  const valPrice = instrumentKind === 'Option' ? oPrice : uPrice;
  const currentTotalPnl =
    valPrice !== null
      ? add(
          realizedPnl,
          computeOpenPositionPnl({
            valuationPrice: valPrice,
            avgEntry,
            openQty,
            sideMult,
            unconsumedFee,
          }),
        )
      : null;

  let anyBreached = false;
  let allRelevantKnownAndUnbreached = stopConds.length > 0;
  let worstOverrunNeg: Rational | null = null;

  for (const sc of stopConds) {
    const relevant = sc.target === 'Option' ? oPrice : uPrice;
    if (!relevant) {
      allRelevantKnownAndUnbreached = false;
      continue;
    }
    if (isPlanConditionTriggered(relevant, sc)) {
      anyBreached = true;
      allRelevantKnownAndUnbreached = false;
      if (currentTotalPnl !== null) {
        const atStop = computeConditionBoundaryTotalPnl({
          cond: sc,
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
  readonly underlyingMark: Rational | null;
  readonly optionMark: Rational | null;
  readonly realizedPnl: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly plannedQty: Rational;
  readonly unconsumedFee: Rational;
  readonly sideMult: Rational;
  readonly contract: OptionContractSpec | null;
  readonly oneR?: Rational | null;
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

  const stopTotals = stopConds.map((sc) =>
    computeConditionBoundaryTotalPnl({
      cond: sc,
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
    computeConditionBoundaryTotalPnl({
      cond: tc,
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

  const valPrice = instrumentKind === 'Option' ? optionMark : underlyingMark;
  const openPnl =
    valPrice !== null
      ? computeOpenPositionPnl({
          valuationPrice: valPrice,
          avgEntry,
          openQty,
          sideMult,
          unconsumedFee,
        })
      : null;
  const totalPnl = openPnl !== null ? add(realizedPnl, openPnl) : null;

  let anyStopBreached = false;
  let maxStopOverrun: Rational | null = null;
  for (let idx = 0; idx < stopConds.length; idx += 1) {
    const sc = stopConds[idx]!;
    const rel = sc.target === 'Option' ? optionMark : underlyingMark;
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
    const rel = tc.target === 'Option' ? optionMark : underlyingMark;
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
    (sc) => (sc.target === 'Option' ? optionMark : underlyingMark) !== null,
  );
  const hasKnownTargetMark = targetConds.some(
    (tc) => (tc.target === 'Option' ? optionMark : underlyingMark) !== null,
  );

  if (valPrice !== null && openPnl !== null && totalPnl !== null) {
    stopStatus = anyStopBreached ? 'Breached' : hasKnownStopMark ? 'Active' : 'Unavailable';
    targetStatus = anyTargetReached ? 'Reached' : hasKnownTargetMark ? 'Active' : 'Unavailable';
    if (anyStopBreached) {
      stopOverrun = maxStopOverrun ?? fromInteger(0);
    } else {
      const rDiff = sub(totalPnl, atStopPnl);
      riskToStop = cmp(rDiff, fromInteger(0)) >= 0 ? rDiff : fromInteger(0);
    }
    if (anyTargetReached) {
      targetOverrun = maxTargetOverrun ?? fromInteger(0);
    } else {
      const tDiff = sub(atTargetPnl, totalPnl);
      rewardToTarget = cmp(tDiff, fromInteger(0)) >= 0 ? tDiff : fromInteger(0);
    }

    if (anyStopBreached) {
      const overrunR =
        oneR && isPositive(oneR) && stopOverrun && isPositive(stopOverrun)
          ? Math.abs(toStandingFloat(div(stopOverrun, oneR)))
          : 0;
      standing = { kind: 'PastStop', overrunR };
    } else if (anyTargetReached) {
      const overrunR =
        oneR && isPositive(oneR) && targetOverrun && isPositive(targetOverrun)
          ? Math.abs(toStandingFloat(div(targetOverrun, oneR)))
          : 0;
      standing = { kind: 'AtTarget', overrunR };
    } else if (isNegative(openPnl)) {
      const negOpen = neg(openPnl);
      const pct = clampStandingPct(negOpen, add(negOpen, riskToStop!));
      standing = { kind: 'Inside', towards: 'Stop', pct };
    } else {
      const pct = clampStandingPct(openPnl, add(openPnl, rewardToTarget!));
      standing = { kind: 'Inside', towards: 'Target', pct };
    }
  } else if (anyStopBreached || anyTargetReached) {
    if (stopConds.some((sc) => (sc.target === 'Option' ? optionMark : underlyingMark) !== null)) {
      stopStatus = anyStopBreached ? 'Breached' : 'Active';
    }
    if (targetConds.some((tc) => (tc.target === 'Option' ? optionMark : underlyingMark) !== null)) {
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
