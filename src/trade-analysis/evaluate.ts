import {
  abs,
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
  toMoneyString,
  toRatioString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  computeOptionIntrinsic,
  formatOptionContractLabel,
  formatOptionContractShort,
  type ConditionTarget,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PlannedLegRecord,
  type PositionSide,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../shared/instrument';
import type { TradeAnalysisCalendar } from './calendar-port';
import type { DerivedLegState, DerivedTradeState } from './derive';
import {
  computeConditionBoundaryTotalPnl,
  isTriggerHit,
  resolveEffectivePlanConditions,
  type OpenLegConditionInput,
} from './conditions';
import {
  computeMultiLegNetSpreadMark,
  computeOpenLegNetPnl,
  computeOpenPositionPnl,
  computeOptionLegMultiplier,
  computeStopOverrun,
  computeTargetOverrun,
  computeTradeStanding,
  DEFAULT_MULTI_LEG_COUNT,
  resolveEffectiveStructureCashflow,
  toOpenLegConditionInputs,
  type TradeStanding,
} from './session-valuation';

export { computeMultiLegNetSpreadMark, computeTradeStanding, type TradeStanding };

export interface MarkPointInput {
  readonly sessionDate: string;
  readonly price: SerializedRational;
}

export interface EvaluatedStopCondition {
  readonly id?: string;
  readonly role: 'Stop';
  readonly target?: ConditionTarget;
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
  readonly coreDisclosure?: string | null;
}

export interface EvaluatedTargetCondition {
  readonly id?: string;
  readonly role: 'Target';
  readonly target?: ConditionTarget;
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
  readonly coreDisclosure?: string | null;
}

export type PartialConditionEvaluation =
  | EvaluatedStopCondition
  | EvaluatedTargetCondition
  | {
      readonly id?: string;
      readonly role: 'Stop' | 'Target';
      readonly target: ConditionTarget;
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

export interface EvaluatedLegMark {
  readonly legKey: string;
  readonly occKey: string;
  readonly contractLabel: string;
  readonly optionContract: OptionContractSpec;
  readonly positionSide: PositionSide;
  readonly openQuantity: Rational;
  readonly openQuantityDisplay: string;
  readonly currentMark: Rational;
  readonly currentMarkDisplay: string;
  readonly priorMark: Rational | null;
  readonly priorMarkDisplay: string | null;
  readonly markChangeDisplay: string | null;
  readonly legOpenPnl: Rational;
  readonly legOpenPnlDisplay: string;
}

export interface CoveredLegPnlDetail {
  readonly legKey: string;
  readonly occKey: string;
  readonly contractLabel: string;
  readonly openPnl: Rational;
  readonly openPnlDisplay: string;
}

export interface MissingLegMarkDetail {
  readonly occKey: string;
  readonly contractLabel: string;
  readonly sessionDate: string;
  readonly acknowledgedUnavailable: boolean;
}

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
  readonly netSpreadMark?: Rational | null;
  readonly netSpreadMarkDisplay?: string | null;
  readonly priorNetSpreadMark?: Rational | null;
  readonly priorNetSpreadMarkDisplay?: string | null;
  readonly netSpreadMarkChangeDisplay?: string | null;
  readonly legMarks?: readonly EvaluatedLegMark[];
  readonly matchedSpreadQuantity?: Rational;
  readonly balancedCoreNote?: string | null;
  readonly worstCaseRiskUnbounded?: boolean;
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
  readonly coveredOpenPnl?: Rational | null;
  readonly coveredOpenPnlDisplay?: string | null;
  readonly coveredLegCount?: number;
  readonly totalOpenLegCount?: number;
  readonly coveredSubtotalLabel?: string | null;
  readonly coveredLegs?: readonly CoveredLegPnlDetail[];
  readonly missingLegDetails?: readonly MissingLegMarkDetail[];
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
  readonly isMultiLeg?: boolean;
  readonly structureCashflow?: StructureCashflow | null;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly optionRight?: 'Call' | 'Put' | null;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly plannedLegs?: readonly PlannedLegRecord[];
  readonly plannedQuantity?: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly planConditions?: readonly PlanConditionRecord[];
}

function formatBalancedCoreDisclosure(derived: DerivedTradeState): string | null {
  if (!derived.isMultiLeg || !derived.excessLeg || !isPositive(derived.matchedSpreadQuantity)) {
    return null;
  }
  const spreadWord =
    derived.matchedSpreadQuantity.num === 1n && derived.matchedSpreadQuantity.den === 1n
      ? 'spread'
      : 'spreads';
  const ex = derived.excessLeg;
  return `on ${derived.matchedSpreadQuantityDisplay} balanced ${spreadWord} · ${ex.excessQuantityDisplay} excess ${ex.positionSide} ${formatOptionContractShort(ex.optionContract)} not covered by spread line`;
}

function formatConditionLabel(
  cond: PlanConditionRecord,
  underlyingLabel: string,
  triggerPrice: Rational,
): string {
  let subj = underlyingLabel;
  if (cond.target === 'Spread') {
    subj = 'Spread';
  } else if (cond.target === 'Option') {
    subj = 'Option';
  }
  const dirText = cond.direction === 'AtOrBelow' ? 'at or below' : 'at or above';
  return `${subj} ${dirText} ${toMoneyString(triggerPrice)}`;
}

function resolveConditionSubjectMark(params: {
  readonly cond: PlanConditionRecord;
  readonly underlyingMark: Rational | null;
  readonly optionMark: Rational | null;
  readonly netSpreadMark?: Rational | null;
}): Rational | null {
  if (params.cond.target === 'Spread') {
    return params.netSpreadMark ?? null;
  }
  return params.cond.target === 'Option' ? params.optionMark : params.underlyingMark;
}

function evaluateSingleCondition(params: {
  readonly cond: PlanConditionRecord;
  readonly derived: DerivedTradeState;
  readonly plan: EvaluatePlanInput;
  readonly oneR: Rational;
  readonly currentTotalPnl: Rational | null;
  readonly underlyingMark: Rational | null;
  readonly optionMark: Rational | null;
  readonly netSpreadMark?: Rational | null;
  readonly missingSpreadReason?: string | null;
  readonly condOpenLegs?: readonly OpenLegConditionInput[];
  readonly effectiveOpenQtyOverride?: Rational;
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
    netSpreadMark = null,
    missingSpreadReason = null,
    condOpenLegs,
    effectiveOpenQtyOverride,
    sessionDateLabel,
  } = params;
  const triggerPrice = ExactNumber.fromJSON(cond.triggerPrice);
  const underlyingLabel = plan.symbol ?? plan.optionContract?.underlyingSymbol ?? 'Underlying';
  const conditionText = formatConditionLabel(cond, underlyingLabel, triggerPrice);
  const relevantMark = resolveConditionSubjectMark({
    cond,
    underlyingMark,
    optionMark,
    netSpreadMark,
  });
  if (!relevantMark) {
    let unavailableReason = `Missing ${cond.target} Mark`;
    if (cond.target === 'Spread') {
      unavailableReason = !isPositive(derived.matchedSpreadQuantity)
        ? 'No balanced spread core open (0 balanced spreads).'
        : missingSpreadReason ?? 'Missing Spread Option Mark';
    } else if (missingSpreadReason && cond.target === 'Underlying') {
      unavailableReason = missingSpreadReason;
    }
    return {
      id: cond.id,
      role: cond.role,
      target: cond.target,
      direction: cond.direction,
      status: 'Unavailable',
      triggerPrice,
      triggerPriceDisplay: toMoneyString(triggerPrice),
      conditionText,
      unavailableReason,
    };
  }

  const isMultiLeg = derived.isMultiLeg || plan.isMultiLeg === true;
  const isShort = derived.positionSide === 'Short';
  const sideMult = fromInteger(BigInt(derived.multiplier) * (isShort ? -1n : 1n));
  const avgEntry = derived.averageEntryPrice ?? fromInteger(0);
  const plannedQty = plan.plannedQuantity
    ? ExactNumber.fromJSON(plan.plannedQuantity)
    : derived.openShares;
  const coreDisclosure = isMultiLeg ? formatBalancedCoreDisclosure(derived) : null;

  let atCondTotal: Rational | null = null;
  if (cond.target === 'Spread' && isMultiLeg) {
    if (currentTotalPnl !== null) {
      const cashflow = resolveEffectiveStructureCashflow(
        plan.structureCashflow ?? derived.structureCashflow,
        isShort,
      );
      const spreadSideMult = fromInteger(
        BigInt(derived.multiplier) * (cashflow === 'Credit' ? -1n : 1n),
      );
      const impactSpread = mul(
        mul(sub(triggerPrice, relevantMark), derived.matchedSpreadQuantity),
        spreadSideMult,
      );
      atCondTotal = add(currentTotalPnl, impactSpread);
    }
  } else {
    atCondTotal = computeConditionBoundaryTotalPnl({
      cond,
      realizedPnl: derived.realizedPnl,
      avgEntry,
      openQty: effectiveOpenQtyOverride ?? derived.openShares,
      plannedQty,
      unconsumedFee: derived.feeReconciliation.openingFeesUnconsumed,
      sideMult,
      contract: derived.activeOptionContract ?? plan.optionContract ?? null,
      openLegs: condOpenLegs,
    });
  }

  const triggered = isTriggerHit(relevantMark, triggerPrice, cond.direction);
  if (currentTotalPnl === null || atCondTotal === null) {
    const partialStatus: 'Breached' | 'Reached' | 'Unavailable' = triggered
      ? cond.role === 'Stop'
        ? 'Breached'
        : 'Reached'
      : 'Unavailable';
    const missingContext = missingSpreadReason ?? 'Option Mark';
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
        ? `The ${sessionDateLabel} Mark crossed this ${cond.role}, but ${missingContext} is needed for P&L impact.`
        : `${missingContext} needed for P&L impact.`,
    };
  }
  const zero = fromInteger(0);
  const impactDollars = sub(atCondTotal, currentTotalPnl);
  const impactR = isPositive(oneR) ? div(impactDollars, oneR) : zero;

  let atText = `if ${underlyingLabel}'s Mark is ${toMoneyString(triggerPrice)}`;
  if (cond.target === 'Spread') {
    const coreSuffix = coreDisclosure ? ` (${coreDisclosure})` : '';
    atText = `if the spread's Mark is ${toMoneyString(triggerPrice)}${coreSuffix}`;
  } else if (cond.target === 'Option') {
    atText = `if the option's Mark is ${toMoneyString(triggerPrice)}`;
  } else if (derived.instrumentKind === 'Option') {
    atText =
      cond.monetaryBasis === 'FrozenLossBoundary'
        ? `using the planned frozen estimate if ${underlyingLabel} reaches ${toMoneyString(triggerPrice)}`
        : `if ${underlyingLabel} is at ${toMoneyString(triggerPrice)} at expiration`;
  }

  if (cond.role === 'Stop') {
    const overrunDollars = triggered ? computeStopOverrun(atCondTotal, currentTotalPnl) : null;
    const breachCore = coreDisclosure ? ` (${coreDisclosure})` : '';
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
        ? `The ${sessionDateLabel} Mark crossed this Stop (${toMoneyString(overrunDollars!)} past Stop)${breachCore}.`
        : `Change in Trade P&L from ${sessionDateLabel} Marks ${atText} (${toRatioString(impactR, true)}).`,
      impactDollars,
      impactDisplay: toMoneyString(impactDollars, true),
      impactR,
      impactRDisplay: toRatioString(impactR, true),
      overrunDollars,
      overrunDisplay: overrunDollars !== null ? toMoneyString(overrunDollars) : null,
      ...(cond.target === 'Spread' && coreDisclosure ? { coreDisclosure } : {}),
    };
  }

  const overrunDollars = triggered ? computeTargetOverrun(atCondTotal, currentTotalPnl) : null;
  const reachCore = coreDisclosure ? ` (${coreDisclosure})` : '';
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
      ? `Target reached on ${sessionDateLabel} (${toMoneyString(overrunDollars!)} past Target)${reachCore}.`
      : `Change in Trade P&L from ${sessionDateLabel} Marks ${atText} (${toRatioString(impactR, true)}).`,
    impactDollars,
    impactDisplay: toMoneyString(impactDollars, true),
    impactR,
    impactRDisplay: toRatioString(impactR, true),
    overrunDollars,
    overrunDisplay: overrunDollars !== null ? toMoneyString(overrunDollars) : null,
    ...(cond.target === 'Spread' && coreDisclosure ? { coreDisclosure } : {}),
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

function computeMultiLegExpirationExtremes(params: {
  readonly openLegs: readonly DerivedLegState[];
  readonly optPriceByOcc: ReadonlyMap<string, Rational>;
  readonly oneR: Rational;
}): {
  readonly worstCaseRisk: Rational;
  readonly worstCaseRiskDisplay: string;
  readonly worstCaseRiskRDisplay: string;
  readonly worstCaseRiskUnbounded: boolean;
  readonly maxReward: MaxRewardResult;
} {
  const { openLegs, optPriceByOcc, oneR } = params;
  const zero = fromInteger(0);
  // Expiration payoff across options is piecewise linear with vertices only at $0 and leg strikes;
  // normalized `${num}/${den}` keys deduplicate identical rational strikes cleanly.
  const strikeMap = new Map<string, Rational>([['0/1', zero]]);
  // Right-tail slope above the highest strike depends solely on net Call quantity * multiplier (puts expire worthless above max strike).
  let tailSlope = zero;

  for (const leg of openLegs) {
    const s = ExactNumber.fromJSON(leg.optionContract.strike);
    const key = `${s.num}/${s.den}`;
    if (!strikeMap.has(key)) {
      strikeMap.set(key, s);
    }
    if (leg.optionContract.right === 'Call') {
      tailSlope = add(tailSlope, mul(leg.openQuantity, computeOptionLegMultiplier(leg)));
    }
  }

  const testPoints = [...strikeMap.values()].sort((a, b) => cmp(a, b));
  let minDelta: Rational | null = null;
  let maxDelta: Rational | null = null;

  for (const underlyingTest of testPoints) {
    let deltaV = zero;
    for (const leg of openLegs) {
      const mark = optPriceByOcc.get(leg.optionContract.occKey);
      if (!mark) continue;
      const strike = ExactNumber.fromJSON(leg.optionContract.strike);
      const intr = computeOptionIntrinsic(leg.optionContract.right, strike, underlyingTest);
      const legMult = computeOptionLegMultiplier(leg);
      deltaV = add(deltaV, mul(mul(sub(intr, mark), leg.openQuantity), legMult));
    }
    if (minDelta === null || cmp(deltaV, minDelta) < 0) minDelta = deltaV;
    if (maxDelta === null || cmp(deltaV, maxDelta) > 0) maxDelta = deltaV;
  }

  const rawLoss = minDelta ? neg(minDelta) : zero;
  const worstCaseRisk = cmp(rawLoss, zero) > 0 ? rawLoss : zero;
  const worstCaseRiskUnbounded = isNegative(tailSlope);
  const worstCaseRiskDisplay = worstCaseRiskUnbounded
    ? 'No cap above'
    : toMoneyString(worstCaseRisk);
  const worstCaseRiskRDisplay = worstCaseRiskUnbounded
    ? 'Unbounded'
    : toRatioString(div(worstCaseRisk, oneR));

  let maxReward: MaxRewardResult;
  if (isPositive(tailSlope)) {
    maxReward = { kind: 'Unbounded', display: 'No cap above' };
  } else {
    const bestGain = maxDelta && cmp(maxDelta, zero) > 0 ? maxDelta : zero;
    maxReward = { kind: 'Value', dollars: bestGain, display: toMoneyString(bestGain) };
  }

  return {
    worstCaseRisk,
    worstCaseRiskDisplay,
    worstCaseRiskRDisplay,
    worstCaseRiskUnbounded,
    maxReward,
  };
}

function buildMultiLegConditionContext(
  derived: DerivedTradeState,
  plan: EvaluatePlanInput,
  openLegs: readonly DerivedLegState[],
): {
  readonly effectiveSpreadQty: Rational;
  readonly condOpenLegs: readonly OpenLegConditionInput[];
} {
  const plannedLegCount = Math.max(1, plan.plannedLegs?.length ?? DEFAULT_MULTI_LEG_COUNT);
  return {
    effectiveSpreadQty: div(derived.openShares, fromInteger(plannedLegCount)),
    condOpenLegs: toOpenLegConditionInputs(openLegs),
  };
}

function evaluateMultiLegAtExactMarks(params: {
  readonly derived: DerivedTradeState;
  readonly openLegs: readonly DerivedLegState[];
  readonly plan: EvaluatePlanInput;
  readonly oneR: Rational;
  readonly underlyingMark: MarkPointInput;
  readonly priorUnderlyingMark: MarkPointInput | null;
  readonly todayOptionMarksByOccKey: ReadonlyMap<string, MarkPointInput>;
  readonly priorOptionMarksByOccKey: ReadonlyMap<string, MarkPointInput>;
  readonly calendar?: EvaluateCalendar;
  readonly expirationSessionsLeft?: number | null;
  readonly expirationCalendarDaysLeft?: number | null;
  readonly priorTotalPnl?: Rational | null;
}): AvailableTradeEvaluation {
  const {
    derived,
    openLegs,
    plan,
    oneR,
    underlyingMark,
    priorUnderlyingMark,
    todayOptionMarksByOccKey,
    priorOptionMarksByOccKey,
    calendar,
    priorTotalPnl = null,
  } = params;
  const zero = fromInteger(0);
  const uPrice = ExactNumber.fromJSON(underlyingMark.price);
  const effectiveCashflow = resolveEffectiveStructureCashflow(
    plan.structureCashflow ?? derived.structureCashflow,
    derived.positionSide === 'Short',
  );

  let priorPrice: Rational | null = null;
  let markChangeDisplay: string | null = null;
  if (priorUnderlyingMark) {
    priorPrice = ExactNumber.fromJSON(priorUnderlyingMark.price);
    markChangeDisplay = toMoneyString(sub(uPrice, priorPrice), true);
  }

  const optPriceByOcc = new Map<string, Rational>();
  const priorOptPriceByOcc = new Map<string, Rational>();
  const legMarks: EvaluatedLegMark[] = [];
  let openPnl = zero;
  let allLegsHavePrior = priorUnderlyingMark !== null && openLegs.length > 0;
  let dailyChangeAccum = zero;

  for (const leg of openLegs) {
    const occKey = leg.optionContract.occKey;
    const todayRec = todayOptionMarksByOccKey.get(occKey);
    if (!todayRec) continue;
    const legPrice = ExactNumber.fromJSON(todayRec.price);
    optPriceByOcc.set(occKey, legPrice);

    const priorRec = priorOptionMarksByOccKey.get(occKey) ?? null;
    const priorLegPrice = priorRec ? ExactNumber.fromJSON(priorRec.price) : null;
    if (priorLegPrice) {
      priorOptPriceByOcc.set(occKey, priorLegPrice);
    } else {
      allLegsHavePrior = false;
    }

    const legMult = computeOptionLegMultiplier(leg);
    const legOpenPnl = computeOpenLegNetPnl(leg, legPrice);
    openPnl = add(openPnl, legOpenPnl);

    if (priorLegPrice) {
      dailyChangeAccum = add(
        dailyChangeAccum,
        mul(mul(sub(legPrice, priorLegPrice), leg.openQuantity), legMult),
      );
    }

    const legChange = priorLegPrice ? toMoneyString(sub(legPrice, priorLegPrice), true) : null;
    legMarks.push({
      legKey: leg.legKey,
      occKey,
      contractLabel: formatOptionContractLabel(leg.optionContract),
      optionContract: leg.optionContract,
      positionSide: leg.positionSide,
      openQuantity: leg.openQuantity,
      openQuantityDisplay: leg.openQuantityDisplay,
      currentMark: legPrice,
      currentMarkDisplay: toMoneyString(legPrice),
      priorMark: priorLegPrice,
      priorMarkDisplay: priorLegPrice ? toMoneyString(priorLegPrice) : null,
      markChangeDisplay: legChange,
      legOpenPnl,
      legOpenPnlDisplay: toMoneyString(legOpenPnl, true),
    });
  }

  const netSpreadMark = computeMultiLegNetSpreadMark(openLegs, optPriceByOcc, effectiveCashflow);
  const priorNetSpreadMark = allLegsHavePrior
    ? computeMultiLegNetSpreadMark(openLegs, priorOptPriceByOcc, effectiveCashflow)
    : null;
  const netSpreadMarkChangeDisplay =
    netSpreadMark !== null && priorNetSpreadMark !== null
      ? toMoneyString(sub(netSpreadMark, priorNetSpreadMark), true)
      : null;

  const dailyChange = allLegsHavePrior ? dailyChangeAccum : null;
  const openPnlR = div(openPnl, oneR);
  const combinedPnl = add(derived.realizedPnl, openPnl);
  const combinedPnlR = div(combinedPnl, oneR);

  const { effectiveSpreadQty, condOpenLegs } = buildMultiLegConditionContext(
    derived,
    plan,
    openLegs,
  );

  const allConds = resolveEffectivePlanConditions({
    ...plan,
    isMultiLeg: true,
  });
  const evalConds = allConds.map((cond) =>
    evaluateSingleCondition({
      cond,
      derived,
      plan,
      oneR,
      currentTotalPnl: combinedPnl,
      underlyingMark: uPrice,
      optionMark: null,
      netSpreadMark,
      condOpenLegs,
      effectiveOpenQtyOverride: effectiveSpreadQty,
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

  const extremes = computeMultiLegExpirationExtremes({ openLegs, optPriceByOcc, oneR });

  let expIntrinsicPnl = zero;
  let earliestExpiration = openLegs[0]!.optionContract.expirationDate;
  for (const leg of openLegs) {
    if (leg.optionContract.expirationDate < earliestExpiration) {
      earliestExpiration = leg.optionContract.expirationDate;
    }
    const intr = computeOptionIntrinsic(
      leg.optionContract.right,
      ExactNumber.fromJSON(leg.optionContract.strike),
      uPrice,
    );
    const legMult = computeOptionLegMultiplier(leg);
    const entry = leg.averageOpenEntryPrice ?? zero;
    expIntrinsicPnl = add(expIntrinsicPnl, mul(mul(sub(intr, entry), leg.openQuantity), legMult));
  }
  const expirationPnlAtUnderlying = add(
    derived.realizedPnl,
    sub(expIntrinsicPnl, derived.feeReconciliation.openingFeesUnconsumed),
  );

  let expirationSessionsLeft: number | null = null;
  let expirationCalendarDaysLeft: number | null = null;
  if (params.expirationSessionsLeft !== undefined) {
    expirationSessionsLeft = params.expirationSessionsLeft;
  } else if (calendar) {
    expirationSessionsLeft = calendar.countTradingSessionsBetween(
      underlyingMark.sessionDate,
      earliestExpiration,
    );
  }
  if (params.expirationCalendarDaysLeft !== undefined) {
    expirationCalendarDaysLeft = params.expirationCalendarDaysLeft;
  } else if (calendar) {
    expirationCalendarDaysLeft = calendar.calendarDaysBetween(
      underlyingMark.sessionDate,
      earliestExpiration,
    );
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
    currentOptionMark: null,
    currentOptionMarkDisplay: null,
    priorOptionMark: null,
    priorOptionMarkDisplay: null,
    optionMarkChangeDisplay: null,
    netSpreadMark,
    netSpreadMarkDisplay: netSpreadMark !== null ? toMoneyString(netSpreadMark) : null,
    priorNetSpreadMark,
    priorNetSpreadMarkDisplay:
      priorNetSpreadMark !== null ? toMoneyString(priorNetSpreadMark) : null,
    netSpreadMarkChangeDisplay,
    legMarks,
    matchedSpreadQuantity: derived.matchedSpreadQuantity,
    balancedCoreNote: formatBalancedCoreDisclosure(derived),
    worstCaseRiskUnbounded: extremes.worstCaseRiskUnbounded,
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
    worstCaseRisk: extremes.worstCaseRisk,
    worstCaseRiskDisplay: extremes.worstCaseRiskDisplay,
    worstCaseRiskRDisplay: extremes.worstCaseRiskRDisplay,
    maxReward: extremes.maxReward,
    expirationPnlAtUnderlying,
    expirationPnlAtUnderlyingDisplay: toMoneyString(expirationPnlAtUnderlying, true),
    expirationSessionsLeft,
    expirationCalendarDaysLeft,
  };
}

function evaluateMultiLegTrade(input: {
  readonly derived: DerivedTradeState;
  readonly plan: EvaluatePlanInput;
  readonly oneR: Rational;
  readonly expectedSessionDate: string;
  readonly entrySessionDate?: string;
  readonly todayMark: MarkPointInput | null;
  readonly priorMark: MarkPointInput | null;
  readonly todayOptionMarksByOccKey: ReadonlyMap<string, MarkPointInput>;
  readonly priorOptionMarksByOccKey: ReadonlyMap<string, MarkPointInput>;
  readonly todayUnavailableAcknowledged: boolean;
  readonly todayOptionUnavailableAcknowledged: boolean;
  readonly todayOptionUnavailableAcknowledgedByOccKey: ReadonlySet<string>;
  readonly priorDerived?: DerivedTradeState | null;
  readonly calendar?: EvaluateCalendar;
  readonly expirationSessionsLeft?: number | null;
  readonly expirationCalendarDaysLeft?: number | null;
}): TradeEvaluation {
  const {
    derived,
    plan,
    oneR,
    expectedSessionDate,
    entrySessionDate,
    todayMark,
    priorMark,
    todayOptionMarksByOccKey,
    priorOptionMarksByOccKey,
    todayUnavailableAcknowledged,
    todayOptionUnavailableAcknowledged,
    todayOptionUnavailableAcknowledgedByOccKey,
    priorDerived,
    calendar,
    expirationSessionsLeft,
    expirationCalendarDaysLeft,
  } = input;

  const openLegs = derived.legs.filter(
    (l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null,
  );

  if (openLegs.length === 0 || !isPositive(oneR)) {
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
        missingInstruments: ['Underlying', 'Option'],
        conditions: [],
        acknowledgedOptionUnavailable: todayOptionUnavailableAcknowledged,
      },
    };
  }

  const validTodayUnderlying =
    todayMark && todayMark.sessionDate === expectedSessionDate ? todayMark : null;

  const validTodayOptByOcc = new Map<string, MarkPointInput>();
  for (const leg of openLegs) {
    const m = todayOptionMarksByOccKey.get(leg.optionContract.occKey);
    if (m && m.sessionDate === expectedSessionDate) {
      validTodayOptByOcc.set(leg.optionContract.occKey, m);
    }
  }

  const validPriorUnderlying =
    priorMark &&
    priorMark.sessionDate < expectedSessionDate &&
    (!entrySessionDate || priorMark.sessionDate >= entrySessionDate)
      ? priorMark
      : null;

  const effectivePriorDerived = priorDerived !== undefined ? priorDerived : derived;
  const priorOpenLegs = effectivePriorDerived
    ? effectivePriorDerived.legs.filter(
        (l) => isPositive(l.openQuantity) && l.averageOpenEntryPrice !== null,
      )
    : [];

  const validPriorOptByOcc = new Map<string, MarkPointInput>();
  if (validPriorUnderlying) {
    for (const [occKey, m] of priorOptionMarksByOccKey.entries()) {
      if (m.sessionDate === validPriorUnderlying.sessionDate) {
        validPriorOptByOcc.set(occKey, m);
      }
    }
  }

  const priorSynchronized =
    validPriorUnderlying !== null &&
    priorOpenLegs.length > 0 &&
    priorOpenLegs.every((l) => validPriorOptByOcc.has(l.optionContract.occKey));

  const priorContext =
    priorSynchronized && effectivePriorDerived !== null
      ? {
          asOfSessionDate: validPriorUnderlying.sessionDate,
          evaluation: evaluateMultiLegAtExactMarks({
            derived: effectivePriorDerived,
            openLegs: priorOpenLegs,
            plan,
            oneR,
            underlyingMark: validPriorUnderlying,
            priorUnderlyingMark: null,
            todayOptionMarksByOccKey: validPriorOptByOcc,
            priorOptionMarksByOccKey: new Map(),
            calendar,
            expirationSessionsLeft: calendar ? undefined : null,
            expirationCalendarDaysLeft: calendar ? undefined : null,
          }),
        }
      : null;

  const expiredLegs = openLegs
    .filter((l) => expectedSessionDate >= l.optionContract.expirationDate)
    .sort((a, b) =>
      a.optionContract.expirationDate.localeCompare(b.optionContract.expirationDate),
    );
  if (expiredLegs.length > 0) {
    const allConds = resolveEffectivePlanConditions({ ...plan, isMultiLeg: true });
    const condSpecs = allConds.map((cond) =>
      evaluateSingleCondition({
        cond,
        derived,
        plan,
        oneR,
        currentTotalPnl: null,
        underlyingMark: null,
        optionMark: null,
        netSpreadMark: null,
        sessionDateLabel: formatSessionDate(expectedSessionDate, calendar),
      }),
    );
    return {
      availability: 'SettlementDue',
      expectedSessionDate,
      expirationDate: expiredLegs[0]!.optionContract.expirationDate,
      contractLabel: expiredLegs.map((l) => formatOptionContractShort(l.optionContract)).join(' / '),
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

  const haveAllLegsToday = openLegs.every((l) => validTodayOptByOcc.has(l.optionContract.occKey));
  if (validTodayUnderlying !== null && haveAllLegsToday) {
    return evaluateMultiLegAtExactMarks({
      derived,
      openLegs,
      plan,
      oneR,
      underlyingMark: validTodayUnderlying,
      priorUnderlyingMark: validPriorUnderlying,
      todayOptionMarksByOccKey: validTodayOptByOcc,
      priorOptionMarksByOccKey: validPriorOptByOcc,
      calendar,
      expirationSessionsLeft,
      expirationCalendarDaysLeft,
      priorTotalPnl: priorContext?.evaluation.combinedPnl ?? null,
    });
  }

  // Partial evaluation (AC-CALC-002 + Q5 Covered subtotal)
  const coveredLegs: CoveredLegPnlDetail[] = [];
  const missingLegDetails: MissingLegMarkDetail[] = [];
  let coveredOpenPnl = fromInteger(0);

  for (const leg of openLegs) {
    const occKey = leg.optionContract.occKey;
    const contractLabel = formatOptionContractLabel(leg.optionContract);
    const todayLegMark = validTodayOptByOcc.get(occKey);
    if (todayLegMark) {
      const legOpenPnl = computeOpenLegNetPnl(leg, ExactNumber.fromJSON(todayLegMark.price));
      coveredOpenPnl = add(coveredOpenPnl, legOpenPnl);
      coveredLegs.push({
        legKey: leg.legKey,
        occKey,
        contractLabel,
        openPnl: legOpenPnl,
        openPnlDisplay: toMoneyString(legOpenPnl, true),
      });
    } else {
      const acked =
        todayOptionUnavailableAcknowledged ||
        todayOptionUnavailableAcknowledgedByOccKey.has(occKey);
      missingLegDetails.push({
        occKey,
        contractLabel,
        sessionDate: expectedSessionDate,
        acknowledgedUnavailable: acked,
      });
    }
  }

  const missingInstruments: ('Underlying' | 'Option')[] = [];
  if (!validTodayUnderlying) missingInstruments.push('Underlying');
  if (missingLegDetails.length > 0) missingInstruments.push('Option');

  const hasCoveredSubtotal = coveredLegs.length > 0;
  const coveredOpenPnlOrNull = hasCoveredSubtotal ? coveredOpenPnl : null;
  const coveredSubtotalLabel =
    hasCoveredSubtotal && missingLegDetails.length > 0
      ? `Covered open P&L (${coveredLegs.length} of ${openLegs.length} legs)`
      : null;

  // Keep net openPnl strictly null whenever any open leg lacks today's Mark
  const partialOpenPnl =
    missingLegDetails.length === 0 && coveredOpenPnlOrNull !== null ? coveredOpenPnlOrNull : null;
  const currentTotalPnl =
    partialOpenPnl !== null ? add(derived.realizedPnl, partialOpenPnl) : null;
  const uTodayRat = validTodayUnderlying ? ExactNumber.fromJSON(validTodayUnderlying.price) : null;
  const missingSpreadReason =
    missingLegDetails.length > 0
      ? missingLegDetails.map((d) => `${d.contractLabel} on ${d.sessionDate}`).join(', ')
      : null;

  const { effectiveSpreadQty, condOpenLegs } = buildMultiLegConditionContext(
    derived,
    plan,
    openLegs,
  );

  const partialOptPriceMap = new Map<string, Rational>();
  if (missingLegDetails.length === 0) {
    for (const [occKey, m] of validTodayOptByOcc.entries()) {
      partialOptPriceMap.set(occKey, ExactNumber.fromJSON(m.price));
    }
  }
  const effectiveCashflow = resolveEffectiveStructureCashflow(
    plan.structureCashflow ?? derived.structureCashflow,
    derived.positionSide === 'Short',
  );
  const partialNetSpreadMark =
    missingLegDetails.length === 0
      ? computeMultiLegNetSpreadMark(openLegs, partialOptPriceMap, effectiveCashflow)
      : null;

  const partialConds = resolveEffectivePlanConditions({ ...plan, isMultiLeg: true }).map((cond) =>
    evaluateSingleCondition({
      cond,
      derived,
      plan,
      oneR,
      currentTotalPnl,
      underlyingMark: uTodayRat,
      optionMark: null,
      netSpreadMark: partialNetSpreadMark,
      missingSpreadReason,
      condOpenLegs,
      effectiveOpenQtyOverride: effectiveSpreadQty,
      sessionDateLabel: formatSessionDate(expectedSessionDate, calendar),
    }),
  );

  const allMissingAcknowledged =
    (!validTodayUnderlying ? todayUnavailableAcknowledged : true) &&
    missingLegDetails.every((m) => m.acknowledgedUnavailable);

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
      acknowledgedOptionUnavailable:
        missingLegDetails.length > 0 && missingLegDetails.every((m) => m.acknowledgedUnavailable),
      coveredOpenPnl: coveredOpenPnlOrNull,
      coveredOpenPnlDisplay:
        coveredOpenPnlOrNull !== null ? toMoneyString(coveredOpenPnlOrNull, true) : null,
      coveredLegCount: coveredLegs.length,
      totalOpenLegCount: openLegs.length,
      coveredSubtotalLabel,
      coveredLegs,
      missingLegDetails,
    },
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
  readonly todayOptionMarksByOccKey?: ReadonlyMap<string, MarkPointInput>;
  readonly priorOptionMarksByOccKey?: ReadonlyMap<string, MarkPointInput>;
  readonly todayUnavailableAcknowledged: boolean;
  readonly todayOptionUnavailableAcknowledged?: boolean;
  readonly todayOptionUnavailableAcknowledgedByOccKey?: ReadonlySet<string>;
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

  if (derived.isMultiLeg || plan.isMultiLeg) {
    return evaluateMultiLegTrade({
      derived,
      plan,
      oneR,
      expectedSessionDate,
      entrySessionDate,
      todayMark,
      priorMark,
      todayOptionMarksByOccKey: input.todayOptionMarksByOccKey ?? new Map(),
      priorOptionMarksByOccKey: input.priorOptionMarksByOccKey ?? new Map(),
      todayUnavailableAcknowledged,
      todayOptionUnavailableAcknowledged,
      todayOptionUnavailableAcknowledgedByOccKey:
        input.todayOptionUnavailableAcknowledgedByOccKey ?? new Set(),
      priorDerived,
      calendar,
      expirationSessionsLeft,
      expirationCalendarDaysLeft,
    });
  }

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

/**
 * Resolves the newest prior session date (`< expectedSessionDate`, and `>= entrySessionDate` when present)
 * on which Underlying AND every required option contract OCC key have effective Marks (OV-04).
 */
export function resolveSynchronizedMultiLegPriorMarks<TMark extends MarkPointInput>(params: {
  readonly underlyingMarks: readonly TMark[];
  readonly optionMarksByOccKey: ReadonlyMap<string, readonly TMark[]>;
  readonly requiredOccKeys: readonly string[];
  readonly expectedSessionDate: string;
  readonly entrySessionDate?: string;
}): {
  readonly priorUnderlyingMark: TMark | null;
  readonly priorOptionMarksByOccKey: ReadonlyMap<string, TMark>;
} {
  const {
    underlyingMarks,
    optionMarksByOccKey,
    requiredOccKeys,
    expectedSessionDate,
    entrySessionDate,
  } = params;
  const inWindow = (m: TMark) =>
    m.sessionDate < expectedSessionDate && (!entrySessionDate || m.sessionDate >= entrySessionDate);
  const sortedU = underlyingMarks
    .filter(inWindow)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));

  if (requiredOccKeys.length === 0) {
    return {
      priorUnderlyingMark: sortedU[0] ?? null,
      priorOptionMarksByOccKey: new Map(),
    };
  }

  const legDateMaps = new Map<string, Map<string, TMark>>();
  for (const occKey of requiredOccKeys) {
    const byDate = new Map<string, TMark>();
    for (const m of optionMarksByOccKey.get(occKey) ?? []) {
      if (inWindow(m) && !byDate.has(m.sessionDate)) {
        byDate.set(m.sessionDate, m);
      }
    }
    legDateMaps.set(occKey, byDate);
  }

  for (const u of sortedU) {
    const matched = new Map<string, TMark>();
    let allPresent = true;
    for (const occKey of requiredOccKeys) {
      const m = legDateMaps.get(occKey)?.get(u.sessionDate);
      if (!m) {
        allPresent = false;
        break;
      }
      matched.set(occKey, m);
    }
    if (allPresent) {
      return {
        priorUnderlyingMark: u,
        priorOptionMarksByOccKey: matched,
      };
    }
  }

  return {
    priorUnderlyingMark: null,
    priorOptionMarksByOccKey: new Map(),
  };
}
