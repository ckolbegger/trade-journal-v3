import {
  abs,
  add,
  cmp,
  div,
  ExactNumber,
  fromInteger,
  isPositive,
  mul,
  sub,
  toMoneyString,
  toRatioString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  computeOptionIntrinsic,
  formatOptionContractLabel,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';
import type { TradeAnalysisCalendar } from './calendar-port';
import type { DerivedTradeState } from './derive';
import {
  computeConditionBoundaryTotalPnl,
  isTriggerHit,
  resolveEffectivePlanConditions,
} from './conditions';
import {
  computeOpenPositionPnl,
  computeStopOverrun,
  computeTargetOverrun,
  computeTradeStanding,
  type TradeStanding,
} from './session-valuation';

export { computeTradeStanding, type TradeStanding };

export interface MarkPointInput {
  readonly sessionDate: string;
  readonly price: SerializedRational;
}

export interface EvaluatedStopCondition {
  readonly id?: string;
  readonly role: 'Stop';
  readonly target?: 'Underlying' | 'Option';
  readonly direction?: 'AtOrBelow' | 'AtOrAbove';
  readonly status: 'Active' | 'Breached';
  readonly nearest: boolean;
  readonly triggerPrice: Rational;
  readonly triggerPriceDisplay: string;
  readonly conditionText?: string;
  readonly explanation?: string;
  readonly impactDollars: Rational;
  readonly impactDisplay: string;
  readonly impactR: Rational;
  readonly impactRDisplay: string;
  readonly overrunDollars: Rational | null;
  readonly overrunDisplay: string | null;
}

export interface EvaluatedTargetCondition {
  readonly id?: string;
  readonly role: 'Target';
  readonly target?: 'Underlying' | 'Option';
  readonly direction?: 'AtOrBelow' | 'AtOrAbove';
  readonly status: 'Active' | 'Reached';
  readonly nearest: boolean;
  readonly triggerPrice: Rational;
  readonly triggerPriceDisplay: string;
  readonly conditionText?: string;
  readonly explanation?: string;
  readonly impactDollars: Rational;
  readonly impactDisplay: string;
  readonly impactR: Rational;
  readonly impactRDisplay: string;
  readonly overrunDollars?: Rational | null;
  readonly overrunDisplay?: string | null;
}

export type PartialConditionEvaluation =
  | EvaluatedStopCondition
  | EvaluatedTargetCondition
  | {
      readonly id?: string;
      readonly role: 'Stop' | 'Target';
      readonly target: 'Underlying' | 'Option';
      readonly direction: 'AtOrBelow' | 'AtOrAbove';
      readonly status: 'Breached' | 'Reached' | 'Unavailable';
      readonly triggerPrice: Rational;
      readonly triggerPriceDisplay: string;
      readonly conditionText: string;
      readonly unavailableReason: string;
    };

export type MaxRewardResult =
  | { readonly kind: 'Value'; readonly dollars: Rational; readonly display: string }
  | { readonly kind: 'Unbounded'; readonly display: 'No cap above' }
  | { readonly kind: 'Unavailable'; readonly reason: string };

export interface AvailableTradeEvaluation {
  readonly availability: 'Available';
  readonly sessionDate: string;
  readonly currentMark: Rational;
  readonly currentMarkDisplay: string;
  readonly priorSessionDate: string | null;
  readonly priorMark: Rational | null;
  readonly priorMarkDisplay: string | null;
  readonly markChangeDisplay: string | null;
  readonly currentOptionMark: Rational | null;
  readonly currentOptionMarkDisplay: string | null;
  readonly priorOptionMark: Rational | null;
  readonly priorOptionMarkDisplay: string | null;
  readonly optionMarkChangeDisplay: string | null;
  readonly openPnl: Rational;
  readonly openPnlDisplay: string;
  readonly openPnlR: Rational;
  readonly openPnlRDisplay: string;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly combinedPnl: Rational;
  readonly combinedPnlDisplay: string;
  readonly combinedPnlR: Rational;
  readonly combinedPnlRDisplay: string;
  readonly dailyChange: Rational | null;
  readonly dailyChangeDisplay: string | null;
  readonly atStopTotalPnl: Rational | null;
  readonly atTargetTotalPnl: Rational | null;
  /**
   * Prior session's combined trade P&L (from `priorContext`, using prior-session `openShares`).
   * Distinct from `combinedPnl - dailyChange` whenever shares changed between prior and expected sessions.
   */
  readonly priorTotalPnl: Rational | null;
  readonly stopCondition: EvaluatedStopCondition;
  readonly targetCondition: EvaluatedTargetCondition;
  readonly stopConditions: readonly EvaluatedStopCondition[];
  readonly targetConditions: readonly EvaluatedTargetCondition[];
  readonly worstCaseRisk: Rational;
  readonly worstCaseRiskDisplay: string;
  readonly worstCaseRiskRDisplay: string;
  readonly maxReward: MaxRewardResult;
  readonly expirationPnlAtUnderlying: Rational | null;
  readonly expirationPnlAtUnderlyingDisplay: string | null;
  readonly expirationSessionsLeft: number | null;
  readonly expirationCalendarDaysLeft: number | null;
}

export interface PartialTradeEvaluationDetails {
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly openPnl: Rational | null;
  readonly openPnlDisplay: string | null;
  readonly missingInstruments: readonly ('Underlying' | 'Option')[];
  readonly conditions: readonly PartialConditionEvaluation[];
  readonly acknowledgedOptionUnavailable: boolean;
}

export interface UnavailableTradeEvaluation {
  readonly availability: 'Unavailable';
  readonly expectedSessionDate: string;
  readonly acknowledgedUnavailable: boolean;
  /**
   * OV-04: Authoritative today valuation stays Unavailable, while meter and risk/reward
   * context may render explicitly dated and muted from the most recent completely marked prior session.
   */
  readonly priorContext: {
    readonly asOfSessionDate: string;
    readonly evaluation: AvailableTradeEvaluation;
  } | null;
  readonly partial: PartialTradeEvaluationDetails;
}

export interface SettlementDueEvaluation {
  readonly availability: 'SettlementDue';
  readonly expectedSessionDate: string;
  readonly expirationDate: string;
  readonly contractLabel: string;
  readonly openQuantityDisplay: string;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly unconsumedOpeningFees: Rational;
  readonly unconsumedOpeningFeesDisplay: string;
  readonly stopConditions: readonly PartialConditionEvaluation[];
  readonly targetConditions: readonly PartialConditionEvaluation[];
  readonly priorContext: {
    readonly asOfSessionDate: string;
    readonly evaluation: AvailableTradeEvaluation;
  } | null;
}

export type TradeEvaluation =
  | AvailableTradeEvaluation
  | UnavailableTradeEvaluation
  | SettlementDueEvaluation;

export interface EvaluatePlanInput {
  readonly symbol?: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly optionRight?: 'Call' | 'Put' | null;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly plannedQuantity?: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly planConditions?: readonly PlanConditionRecord[];
}

function formatConditionLabel(
  cond: PlanConditionRecord,
  underlyingLabel: string,
  triggerPrice: Rational,
): string {
  const subj = cond.target === 'Option' ? 'Option' : underlyingLabel;
  const dirText = cond.direction === 'AtOrBelow' ? 'at or below' : 'at or above';
  return `${subj} ${dirText} ${toMoneyString(triggerPrice)}`;
}

function evaluateSingleCondition(params: {
  readonly cond: PlanConditionRecord;
  readonly derived: DerivedTradeState;
  readonly plan: EvaluatePlanInput;
  readonly oneR: Rational;
  readonly currentTotalPnl: Rational | null;
  readonly underlyingMark: Rational | null;
  readonly optionMark: Rational | null;
  readonly sessionDateLabel: string;
}): PartialConditionEvaluation {
  const {
    cond,
    derived,
    plan,
    oneR,
    currentTotalPnl,
    underlyingMark,
    optionMark,
    sessionDateLabel,
  } = params;
  const triggerPrice = ExactNumber.fromJSON(cond.triggerPrice);
  const underlyingLabel = plan.symbol ?? plan.optionContract?.underlyingSymbol ?? 'Underlying';
  const conditionText = formatConditionLabel(cond, underlyingLabel, triggerPrice);
  const relevantMark = cond.target === 'Option' ? optionMark : underlyingMark;
  if (!relevantMark) {
    return {
      id: cond.id,
      role: cond.role,
      target: cond.target,
      direction: cond.direction,
      status: 'Unavailable',
      triggerPrice,
      triggerPriceDisplay: toMoneyString(triggerPrice),
      conditionText,
      unavailableReason: `Missing ${cond.target} Mark`,
    };
  }

  const isShort = derived.positionSide === 'Short';
  const sideMult = fromInteger(BigInt(derived.multiplier) * (isShort ? -1n : 1n));
  const avgEntry = derived.averageEntryPrice!;
  const plannedQty = plan.plannedQuantity
    ? ExactNumber.fromJSON(plan.plannedQuantity)
    : derived.openShares;
  const atCondTotal = computeConditionBoundaryTotalPnl({
    cond,
    realizedPnl: derived.realizedPnl,
    avgEntry,
    openQty: derived.openShares,
    plannedQty,
    unconsumedFee: derived.feeReconciliation.openingFeesUnconsumed,
    sideMult,
    contract: derived.activeOptionContract ?? plan.optionContract ?? null,
  });

  const triggered = isTriggerHit(relevantMark, triggerPrice, cond.direction);
  if (currentTotalPnl === null || atCondTotal === null) {
    const partialStatus: 'Breached' | 'Reached' | 'Unavailable' = triggered
      ? cond.role === 'Stop'
        ? 'Breached'
        : 'Reached'
      : 'Unavailable';
    return {
      id: cond.id,
      role: cond.role,
      target: cond.target,
      direction: cond.direction,
      status: partialStatus,
      triggerPrice,
      triggerPriceDisplay: toMoneyString(triggerPrice),
      conditionText,
      unavailableReason: triggered
        ? `The ${sessionDateLabel} Mark crossed this ${cond.role}, but Option Mark is needed for P&L impact.`
        : 'Option Mark needed for P&L impact.',
    };
  }
  const zero = fromInteger(0);
  const impactDollars = sub(atCondTotal, currentTotalPnl);
  const impactR = isPositive(oneR) ? div(impactDollars, oneR) : zero;
  const atText =
    cond.target === 'Option'
      ? `if the option's Mark is ${toMoneyString(triggerPrice)}`
      : derived.instrumentKind === 'Option'
        ? cond.monetaryBasis === 'FrozenLossBoundary'
          ? `using the planned frozen estimate if ${underlyingLabel} reaches ${toMoneyString(triggerPrice)}`
          : `if ${underlyingLabel} is at ${toMoneyString(triggerPrice)} at expiration`
        : `if ${underlyingLabel}'s Mark is ${toMoneyString(triggerPrice)}`;

  if (cond.role === 'Stop') {
    const overrunDollars =
      triggered && currentTotalPnl !== null && atCondTotal !== null
        ? computeStopOverrun(atCondTotal, currentTotalPnl)
        : triggered
          ? zero
          : null;
    return {
      id: cond.id,
      role: 'Stop',
      target: cond.target,
      direction: cond.direction,
      status: triggered ? 'Breached' : 'Active',
      nearest: false,
      triggerPrice,
      triggerPriceDisplay: toMoneyString(triggerPrice),
      conditionText,
      explanation: triggered
        ? `The ${sessionDateLabel} Mark crossed this Stop (${toMoneyString(overrunDollars!)} past Stop).`
        : `Change in Trade P&L from ${sessionDateLabel} Marks ${atText} (${toRatioString(impactR, true)}).`,
      impactDollars,
      impactDisplay: toMoneyString(impactDollars, true),
      impactR,
      impactRDisplay: toRatioString(impactR, true),
      overrunDollars,
      overrunDisplay: overrunDollars !== null ? toMoneyString(overrunDollars) : null,
    };
  }

  const overrunDollars =
    triggered && currentTotalPnl !== null && atCondTotal !== null
      ? computeTargetOverrun(atCondTotal, currentTotalPnl)
      : triggered
        ? zero
        : null;
  return {
    id: cond.id,
    role: 'Target',
    target: cond.target,
    direction: cond.direction,
    status: triggered ? 'Reached' : 'Active',
    nearest: false,
    triggerPrice,
    triggerPriceDisplay: toMoneyString(triggerPrice),
    conditionText,
    explanation: triggered
      ? `Target reached on ${sessionDateLabel} (${toMoneyString(overrunDollars!)} past Target).`
      : `Change in Trade P&L from ${sessionDateLabel} Marks ${atText} (${toRatioString(impactR, true)}).`,
    impactDollars,
    impactDisplay: toMoneyString(impactDollars, true),
    impactR,
    impactRDisplay: toRatioString(impactR, true),
    overrunDollars,
    overrunDisplay: overrunDollars !== null ? toMoneyString(overrunDollars) : null,
  };
}

function resolveStopsAndTargetsWithNearest(
  rawStops: readonly EvaluatedStopCondition[],
  rawTargets: readonly EvaluatedTargetCondition[],
): {
  readonly stopConditions: readonly EvaluatedStopCondition[];
  readonly stopCondition: EvaluatedStopCondition;
  readonly targetConditions: readonly EvaluatedTargetCondition[];
  readonly targetCondition: EvaluatedTargetCondition;
} {
  const anyStopBreached = rawStops.some((s) => s.status === 'Breached');
  const anyTargetReached = rawTargets.some((t) => t.status === 'Reached');

  let bestStopIdx = rawStops.length > 0 ? 0 : -1;
  for (let i = 1; i < rawStops.length; i += 1) {
    const s = rawStops[i]!;
    const best = rawStops[bestStopIdx]!;
    if (anyStopBreached) {
      if (
        s.status === 'Breached' &&
        (best.status !== 'Breached' ||
          cmp(s.overrunDollars ?? fromInteger(0), best.overrunDollars ?? fromInteger(0)) > 0)
      ) {
        bestStopIdx = i;
      }
    } else if (cmp(abs(s.impactDollars), abs(best.impactDollars)) < 0) {
      bestStopIdx = i;
    }
  }

  let bestTargetIdx = rawTargets.length > 0 ? 0 : -1;
  for (let i = 1; i < rawTargets.length; i += 1) {
    const t = rawTargets[i]!;
    const best = rawTargets[bestTargetIdx]!;
    if (anyTargetReached) {
      if (
        t.status === 'Reached' &&
        (best.status !== 'Reached' ||
          cmp(t.overrunDollars ?? fromInteger(0), best.overrunDollars ?? fromInteger(0)) > 0)
      ) {
        bestTargetIdx = i;
      }
    } else if (cmp(abs(t.impactDollars), abs(best.impactDollars)) < 0) {
      bestTargetIdx = i;
    }
  }

  let markStopNearest = false;
  let markTargetNearest = false;
  if (!anyStopBreached && !anyTargetReached) {
    if (bestStopIdx >= 0 && bestTargetIdx >= 0) {
      const stopDist = abs(rawStops[bestStopIdx]!.impactDollars);
      const targetDist = abs(rawTargets[bestTargetIdx]!.impactDollars);
      if (cmp(stopDist, targetDist) <= 0) {
        markStopNearest = true;
      } else {
        markTargetNearest = true;
      }
    } else if (bestStopIdx >= 0) {
      markStopNearest = true;
    } else if (bestTargetIdx >= 0) {
      markTargetNearest = true;
    }
  }

  const stopConditions = rawStops.map((s, idx) => ({
    ...s,
    nearest: markStopNearest && idx === bestStopIdx,
  }));
  const targetConditions = rawTargets.map((t, idx) => ({
    ...t,
    nearest: markTargetNearest && idx === bestTargetIdx,
  }));

  const stopCondition: EvaluatedStopCondition = stopConditions[bestStopIdx] ?? {
    role: 'Stop',
    status: 'Active',
    nearest: false,
    triggerPrice: fromInteger(0),
    triggerPriceDisplay: '$0.00',
    impactDollars: fromInteger(0),
    impactDisplay: '$0.00',
    impactR: fromInteger(0),
    impactRDisplay: '0.00R',
    overrunDollars: null,
    overrunDisplay: null,
  };
  const targetCondition: EvaluatedTargetCondition = targetConditions[bestTargetIdx] ?? {
    role: 'Target',
    status: 'Active',
    nearest: false,
    triggerPrice: fromInteger(0),
    triggerPriceDisplay: '$0.00',
    impactDollars: fromInteger(0),
    impactDisplay: '$0.00',
    impactR: fromInteger(0),
    impactRDisplay: '0.00R',
    overrunDollars: null,
    overrunDisplay: null,
  };

  return {
    stopConditions,
    stopCondition,
    targetConditions,
    targetCondition,
  };
}

export type EvaluateCalendar = Pick<
  TradeAnalysisCalendar,
  'countTradingSessionsBetween' | 'calendarDaysBetween' | 'formatSessionDateShort'
>;

function formatSessionDate(ymd: string, calendar?: EvaluateCalendar): string {
  return calendar ? calendar.formatSessionDateShort(ymd) : ymd;
}

function evaluateAtExactMarks(params: {
  readonly derived: DerivedTradeState;
  readonly plan: EvaluatePlanInput;
  readonly oneR: Rational;
  readonly underlyingMark: MarkPointInput;
  readonly priorUnderlyingMark: MarkPointInput | null;
  readonly optionMark: MarkPointInput | null;
  readonly priorOptionMark: MarkPointInput | null;
  readonly calendar?: EvaluateCalendar;
  readonly expirationSessionsLeft?: number | null;
  readonly expirationCalendarDaysLeft?: number | null;
  readonly priorTotalPnl?: Rational | null;
}): AvailableTradeEvaluation {
  const {
    derived,
    plan,
    oneR,
    underlyingMark,
    priorUnderlyingMark,
    optionMark,
    priorOptionMark,
    calendar,
    priorTotalPnl = null,
  } = params;
  const isOption = derived.instrumentKind === 'Option';
  const isShort = derived.positionSide === 'Short';
  const sideMult = fromInteger(BigInt(derived.multiplier) * (isShort ? -1n : 1n));
  const uPrice = ExactNumber.fromJSON(underlyingMark.price);
  const oPrice = optionMark ? ExactNumber.fromJSON(optionMark.price) : null;
  const valuationPrice = isOption && oPrice ? oPrice : uPrice;
  const avgEntry = derived.averageEntryPrice!;
  const openQty = derived.openShares;
  const unconsumedFee = derived.feeReconciliation.openingFeesUnconsumed;

  const openPnl = computeOpenPositionPnl({
    valuationPrice,
    avgEntry,
    openQty,
    sideMult,
    unconsumedFee,
  });
  const openPnlR = div(openPnl, oneR);
  const combinedPnl = add(derived.realizedPnl, openPnl);
  const combinedPnlR = div(combinedPnl, oneR);

  let priorPrice: Rational | null = null;
  let markChangeDisplay: string | null = null;
  if (priorUnderlyingMark) {
    priorPrice = ExactNumber.fromJSON(priorUnderlyingMark.price);
    const diffU = sub(uPrice, priorPrice);
    markChangeDisplay = toMoneyString(diffU, true);
  }

  let priorOptPrice: Rational | null = null;
  let optionMarkChangeDisplay: string | null = null;
  if (priorOptionMark && oPrice) {
    priorOptPrice = ExactNumber.fromJSON(priorOptionMark.price);
    optionMarkChangeDisplay = toMoneyString(sub(oPrice, priorOptPrice), true);
  }

  let dailyChange: Rational | null = null;
  if (isOption) {
    if (oPrice && priorOptPrice) {
      dailyChange = mul(mul(sub(oPrice, priorOptPrice), openQty), sideMult);
    }
  } else if (priorPrice) {
    dailyChange = mul(sub(uPrice, priorPrice), openQty);
  }

  const allConds = resolveEffectivePlanConditions(plan);
  const evalConds = allConds.map((cond) =>
    evaluateSingleCondition({
      cond,
      derived,
      plan,
      oneR,
      currentTotalPnl: combinedPnl,
      underlyingMark: uPrice,
      optionMark: oPrice,
      sessionDateLabel: formatSessionDate(underlyingMark.sessionDate, calendar),
    }),
  );

  const rawStops = evalConds.filter(
    (c): c is EvaluatedStopCondition => c.role === 'Stop' && c.status !== 'Unavailable',
  );
  const rawTargets = evalConds.filter(
    (c): c is EvaluatedTargetCondition => c.role === 'Target' && c.status !== 'Unavailable',
  );

  const { stopConditions, stopCondition, targetConditions, targetCondition } =
    resolveStopsAndTargetsWithNearest(rawStops, rawTargets);

  const contract = derived.activeOptionContract ?? plan.optionContract ?? null;
  const zero = fromInteger(0);
  const absQtyMult = mul(openQty, fromInteger(derived.multiplier));

  const effectiveRight = contract?.right ?? plan.optionRight ?? null;
  let worstCaseRisk: Rational;
  let maxReward: MaxRewardResult;
  if (!isOption) {
    worstCaseRisk = mul(uPrice, openQty);
    maxReward = { kind: 'Unbounded', display: 'No cap above' };
  } else if (!isShort) {
    // Long Call / Long Put: worst case is option expires worthless (current option Mark goes to $0)
    worstCaseRisk = oPrice ? mul(oPrice, absQtyMult) : mul(avgEntry, absQtyMult);
    if (effectiveRight === 'Put') {
      if (contract && oPrice) {
        const strike = ExactNumber.fromJSON(contract.strike);
        const gain = mul(sub(strike, oPrice), absQtyMult);
        const best = cmp(gain, zero) > 0 ? gain : zero;
        maxReward = { kind: 'Value', dollars: best, display: toMoneyString(best) };
      } else {
        maxReward = { kind: 'Unavailable', reason: 'Strike not yet settled on objective criteria.' };
      }
    } else {
      maxReward = { kind: 'Unbounded', display: 'No cap above' };
    }
  } else {
    // Cash-Secured Put (Short Put): max reward is option going to $0; worst case is underlying -> $0 (strike)
    const maxGain = oPrice ? mul(oPrice, absQtyMult) : mul(avgEntry, absQtyMult);
    maxReward = { kind: 'Value', dollars: maxGain, display: toMoneyString(maxGain) };
    if (contract && oPrice) {
      const strike = ExactNumber.fromJSON(contract.strike);
      const drop = mul(sub(strike, oPrice), absQtyMult);
      worstCaseRisk = cmp(drop, zero) > 0 ? drop : zero;
    } else if (contract) {
      const strike = ExactNumber.fromJSON(contract.strike);
      const drop = mul(sub(strike, avgEntry), absQtyMult);
      worstCaseRisk = cmp(drop, zero) > 0 ? drop : zero;
    } else {
      worstCaseRisk = cmp(oneR, zero) > 0 ? oneR : zero;
    }
  }

  const worstCaseRiskR = div(worstCaseRisk, oneR);

  let expirationPnlAtUnderlying: Rational | null = null;
  let expirationPnlAtUnderlyingDisplay: string | null = null;
  let expirationSessionsLeft: number | null = null;
  let expirationCalendarDaysLeft: number | null = null;
  if (isOption && contract) {
    const intr = computeOptionIntrinsic(
      contract.right,
      ExactNumber.fromJSON(contract.strike),
      uPrice,
    );
    const expOpen = sub(mul(mul(sub(intr, avgEntry), openQty), sideMult), unconsumedFee);
    expirationPnlAtUnderlying = add(derived.realizedPnl, expOpen);
    expirationPnlAtUnderlyingDisplay = toMoneyString(expirationPnlAtUnderlying, true);
    if (params.expirationSessionsLeft !== undefined) {
      expirationSessionsLeft = params.expirationSessionsLeft;
    } else if (params.calendar) {
      expirationSessionsLeft = params.calendar.countTradingSessionsBetween(
        underlyingMark.sessionDate,
        contract.expirationDate,
      );
    } else {
      throw new Error(
        'evaluateTrade requires calendar or expirationSessionsLeft for Option evaluation.',
      );
    }
    if (params.expirationCalendarDaysLeft !== undefined) {
      expirationCalendarDaysLeft = params.expirationCalendarDaysLeft;
    } else if (params.calendar) {
      expirationCalendarDaysLeft = params.calendar.calendarDaysBetween(
        underlyingMark.sessionDate,
        contract.expirationDate,
      );
    } else {
      throw new Error(
        'evaluateTrade requires calendar or expirationCalendarDaysLeft for Option evaluation.',
      );
    }
  }

  return {
    availability: 'Available',
    sessionDate: underlyingMark.sessionDate,
    currentMark: uPrice,
    currentMarkDisplay: toMoneyString(uPrice),
    priorSessionDate: priorUnderlyingMark?.sessionDate ?? null,
    priorMark: priorPrice,
    priorMarkDisplay: priorPrice ? toMoneyString(priorPrice) : null,
    markChangeDisplay,
    currentOptionMark: oPrice,
    currentOptionMarkDisplay: oPrice ? toMoneyString(oPrice) : null,
    priorOptionMark: priorOptPrice,
    priorOptionMarkDisplay: priorOptPrice ? toMoneyString(priorOptPrice) : null,
    optionMarkChangeDisplay,
    openPnl,
    openPnlDisplay: toMoneyString(openPnl, true),
    openPnlR,
    openPnlRDisplay: toRatioString(openPnlR, true),
    realizedPnl: derived.realizedPnl,
    realizedPnlDisplay: derived.realizedPnlDisplay,
    combinedPnl,
    combinedPnlDisplay: toMoneyString(combinedPnl, true),
    combinedPnlR,
    combinedPnlRDisplay: toRatioString(combinedPnlR, true),
    dailyChange,
    dailyChangeDisplay: dailyChange ? toMoneyString(dailyChange, true) : null,
    atStopTotalPnl: stopConditions.length > 0 ? add(combinedPnl, stopCondition.impactDollars) : null,
    atTargetTotalPnl:
      targetConditions.length > 0 ? add(combinedPnl, targetCondition.impactDollars) : null,
    priorTotalPnl,
    stopCondition,
    targetCondition,
    stopConditions,
    targetConditions,
    worstCaseRisk,
    worstCaseRiskDisplay: toMoneyString(worstCaseRisk),
    worstCaseRiskRDisplay: toRatioString(worstCaseRiskR),
    maxReward,
    expirationPnlAtUnderlying,
    expirationPnlAtUnderlyingDisplay,
    expirationSessionsLeft,
    expirationCalendarDaysLeft,
  };
}

export function evaluateTrade(input: {
  readonly derived: DerivedTradeState;
  readonly plan: EvaluatePlanInput;
  readonly originalPlannedRisk: SerializedRational;
  readonly expectedSessionDate: string;
  readonly entrySessionDate?: string;
  readonly todayMark: MarkPointInput | null;
  readonly priorMark: MarkPointInput | null;
  readonly todayOptionMark?: MarkPointInput | null;
  readonly priorOptionMark?: MarkPointInput | null;
  readonly todayUnavailableAcknowledged: boolean;
  readonly todayOptionUnavailableAcknowledged?: boolean;
  readonly priorDerived?: DerivedTradeState | null;
  readonly calendar?: EvaluateCalendar;
  readonly expirationSessionsLeft?: number | null;
  readonly expirationCalendarDaysLeft?: number | null;
}): TradeEvaluation {
  const {
    derived,
    plan,
    originalPlannedRisk,
    expectedSessionDate,
    entrySessionDate,
    todayMark,
    priorMark,
    todayOptionMark = null,
    priorOptionMark = null,
    todayUnavailableAcknowledged,
    todayOptionUnavailableAcknowledged = false,
    priorDerived,
    calendar,
    expirationSessionsLeft,
    expirationCalendarDaysLeft,
  } = input;
  const oneR = ExactNumber.fromJSON(originalPlannedRisk);
  const isOption = derived.instrumentKind === 'Option';
  const contract = derived.activeOptionContract ?? plan.optionContract ?? null;

  if (!isPositive(derived.openShares) || !derived.averageEntryPrice || !isPositive(oneR)) {
    return {
      availability: 'Unavailable',
      expectedSessionDate,
      acknowledgedUnavailable: todayUnavailableAcknowledged,
      priorContext: null,
      partial: {
        realizedPnl: derived.realizedPnl,
        realizedPnlDisplay: derived.realizedPnlDisplay,
        openPnl: null,
        openPnlDisplay: null,
        missingInstruments: isOption ? ['Underlying', 'Option'] : ['Underlying'],
        conditions: [],
        acknowledgedOptionUnavailable: todayOptionUnavailableAcknowledged,
      },
    };
  }

  const validTodayUnderlying =
    todayMark && todayMark.sessionDate === expectedSessionDate ? todayMark : null;
  const validTodayOption =
    todayOptionMark && todayOptionMark.sessionDate === expectedSessionDate ? todayOptionMark : null;

  const validPriorUnderlying =
    priorMark &&
    priorMark.sessionDate < expectedSessionDate &&
    (!entrySessionDate || priorMark.sessionDate >= entrySessionDate)
      ? priorMark
      : null;
  const validPriorOption =
    priorOptionMark &&
    priorOptionMark.sessionDate < expectedSessionDate &&
    (!entrySessionDate || priorOptionMark.sessionDate >= entrySessionDate)
      ? priorOptionMark
      : null;

  const priorSynchronized =
    isOption
      ? validPriorUnderlying &&
        validPriorOption &&
        validPriorUnderlying.sessionDate === validPriorOption.sessionDate
      : validPriorUnderlying !== null;

  const effectivePriorDerived = priorDerived !== undefined ? priorDerived : derived;
  const priorContext =
    priorSynchronized &&
    effectivePriorDerived !== null &&
    effectivePriorDerived.averageEntryPrice !== null &&
    isPositive(effectivePriorDerived.openShares)
      ? {
          asOfSessionDate: validPriorUnderlying!.sessionDate,
          evaluation: evaluateAtExactMarks({
            derived: effectivePriorDerived,
            plan,
            oneR,
            underlyingMark: validPriorUnderlying!,
            priorUnderlyingMark: null,
            optionMark: isOption ? validPriorOption : null,
            priorOptionMark: null,
            calendar,
            expirationSessionsLeft: calendar ? undefined : null,
            expirationCalendarDaysLeft: calendar ? undefined : null,
          }),
        }
      : null;

  // AC-SET-003: An open option whose expirationDate is <= expectedSessionDate requires explicit settlement
  if (isOption && contract && expectedSessionDate >= contract.expirationDate) {
    const allConds = resolveEffectivePlanConditions(plan);
    const condSpecs = allConds.map((cond) =>
      evaluateSingleCondition({
        cond,
        derived,
        plan,
        oneR,
        currentTotalPnl: null,
        underlyingMark: null,
        optionMark: null,
        sessionDateLabel: formatSessionDate(expectedSessionDate, calendar),
      }),
    );
    return {
      availability: 'SettlementDue',
      expectedSessionDate,
      expirationDate: contract.expirationDate,
      contractLabel: formatOptionContractLabel(contract),
      openQuantityDisplay: `${derived.openSharesDisplay} ${derived.openSharesDisplay === '1' ? 'contract' : 'contracts'}`,
      realizedPnl: derived.realizedPnl,
      realizedPnlDisplay: derived.realizedPnlDisplay,
      unconsumedOpeningFees: derived.feeReconciliation.openingFeesUnconsumed,
      unconsumedOpeningFeesDisplay: derived.feeReconciliation.openingFeesUnconsumedDisplay,
      stopConditions: condSpecs.filter((c) => c.role === 'Stop'),
      targetConditions: condSpecs.filter((c) => c.role === 'Target'),
      priorContext,
    };
  }

  const haveAllToday = isOption
    ? validTodayUnderlying !== null && validTodayOption !== null
    : validTodayUnderlying !== null;

  if (haveAllToday) {
    return evaluateAtExactMarks({
      derived,
      plan,
      oneR,
      underlyingMark: validTodayUnderlying!,
      priorUnderlyingMark: validPriorUnderlying,
      optionMark: isOption ? validTodayOption : null,
      priorOptionMark: isOption ? validPriorOption : null,
      calendar,
      expirationSessionsLeft,
      expirationCalendarDaysLeft,
      priorTotalPnl: priorContext?.evaluation.combinedPnl ?? null,
    });
  }

  // Partial evaluation (AC-CALC-002 + OV-04)
  const missingInstruments: ('Underlying' | 'Option')[] = [];
  if (!validTodayUnderlying) missingInstruments.push('Underlying');
  if (isOption && !validTodayOption) missingInstruments.push('Option');

  const isShort = derived.positionSide === 'Short';
  const sideMult = fromInteger(BigInt(derived.multiplier) * (isShort ? -1n : 1n));
  let partialOpenPnl: Rational | null = null;
  if (isOption && validTodayOption) {
    partialOpenPnl = computeOpenPositionPnl({
      valuationPrice: ExactNumber.fromJSON(validTodayOption.price),
      avgEntry: derived.averageEntryPrice,
      openQty: derived.openShares,
      sideMult,
      unconsumedFee: derived.feeReconciliation.openingFeesUnconsumed,
    });
  }
  const currentTotalPnl =
    partialOpenPnl !== null ? add(derived.realizedPnl, partialOpenPnl) : null;
  const uTodayRat = validTodayUnderlying ? ExactNumber.fromJSON(validTodayUnderlying.price) : null;
  const oTodayRat = validTodayOption ? ExactNumber.fromJSON(validTodayOption.price) : null;

  const partialConds = resolveEffectivePlanConditions(plan).map((cond) =>
    evaluateSingleCondition({
      cond,
      derived,
      plan,
      oneR,
      currentTotalPnl,
      underlyingMark: uTodayRat,
      optionMark: oTodayRat,
      sessionDateLabel: formatSessionDate(expectedSessionDate, calendar),
    }),
  );

  const allMissingAcknowledged =
    (!validTodayUnderlying ? todayUnavailableAcknowledged : true) &&
    (isOption && !validTodayOption ? todayOptionUnavailableAcknowledged : true);

  return {
    availability: 'Unavailable',
    expectedSessionDate,
    acknowledgedUnavailable: missingInstruments.length > 0 && allMissingAcknowledged,
    priorContext,
    partial: {
      realizedPnl: derived.realizedPnl,
      realizedPnlDisplay: derived.realizedPnlDisplay,
      openPnl: partialOpenPnl,
      openPnlDisplay: partialOpenPnl !== null ? toMoneyString(partialOpenPnl, true) : null,
      missingInstruments,
      conditions: partialConds,
      acknowledgedOptionUnavailable: todayOptionUnavailableAcknowledged,
    },
  };
}

/**
 * Resolves the newest prior session date (`< expectedSessionDate`, and `>= entrySessionDate` when present)
 * on which all required trade legs have effective Marks. Prevents OV-04 `priorContext` from returning null
 * merely because one leg had a newer isolated Mark than the other.
 */
export function resolveSynchronizedPriorMarks<TMark extends MarkPointInput>(params: {
  readonly underlyingMarks: readonly TMark[];
  readonly optionMarks: readonly TMark[] | null;
  readonly expectedSessionDate: string;
  readonly entrySessionDate?: string;
}): {
  readonly priorUnderlyingMark: TMark | null;
  readonly priorOptionMark: TMark | null;
} {
  const { underlyingMarks, optionMarks, expectedSessionDate, entrySessionDate } = params;
  const inWindow = (m: TMark) =>
    m.sessionDate < expectedSessionDate && (!entrySessionDate || m.sessionDate >= entrySessionDate);
  const sortedU = underlyingMarks
    .filter(inWindow)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));

  if (optionMarks === null) {
    return {
      priorUnderlyingMark: sortedU[0] ?? null,
      priorOptionMark: null,
    };
  }

  const optByDate = new Map<string, TMark>();
  for (const m of optionMarks) {
    if (inWindow(m) && !optByDate.has(m.sessionDate)) {
      optByDate.set(m.sessionDate, m);
    }
  }
  for (const u of sortedU) {
    const matchOpt = optByDate.get(u.sessionDate);
    if (matchOpt) {
      return {
        priorUnderlyingMark: u,
        priorOptionMark: matchOpt,
      };
    }
  }
  return {
    priorUnderlyingMark: null,
    priorOptionMark: null,
  };
}
