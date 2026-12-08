import {
  add,
  cmp,
  div,
  ExactNumber,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  sub,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  computeOptionIntrinsic,
  type ConditionTarget,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';

export interface OpenLegConditionInput {
  readonly contract: OptionContractSpec;
  readonly positionSide: PositionSide;
  readonly openQuantity: Rational;
  readonly averageEntryPrice: Rational;
}

function resolveDefaultConditionTarget(
  instrumentKind?: TradeInstrumentKind,
  isMultiLeg?: boolean,
): ConditionTarget {
  if (instrumentKind !== 'Option') return 'Underlying';
  return isMultiLeg ? 'Spread' : 'Option';
}

/**
 * Resolves explicit plan conditions or synthesizes default Stock/Option/Spread Stop and Target conditions.
 */
export function resolveEffectivePlanConditions(params: {
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly isMultiLeg?: boolean;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly planConditions?: readonly PlanConditionRecord[];
}): readonly PlanConditionRecord[] {
  if (params.planConditions && params.planConditions.length > 0) {
    return params.planConditions;
  }
  const target = resolveDefaultConditionTarget(params.instrumentKind, params.isMultiLeg);
  const isShort = params.positionSide === 'Short';
  return [
    {
      id: 'cond-stop-default',
      role: 'Stop',
      target,
      direction: isShort ? 'AtOrAbove' : 'AtOrBelow',
      triggerPrice: params.stopPrice,
      monetaryBasis: 'DirectPrice',
    },
    {
      id: 'cond-target-default',
      role: 'Target',
      target,
      direction: isShort ? 'AtOrBelow' : 'AtOrAbove',
      triggerPrice: params.targetPrice,
      monetaryBasis: 'DirectPrice',
    },
  ];
}

/**
 * Checks whether a price hits or crosses a pre-parsed trigger threshold.
 */
export function isTriggerHit(
  price: Rational,
  triggerPrice: Rational,
  direction: PlanConditionRecord['direction'],
): boolean {
  return direction === 'AtOrBelow'
    ? cmp(price, triggerPrice) <= 0
    : cmp(price, triggerPrice) >= 0;
}

/**
 * Checks whether a price hits or crosses a persisted PlanConditionRecord threshold.
 */
export function isPlanConditionTriggered(
  price: Rational,
  cond: Pick<PlanConditionRecord, 'triggerPrice' | 'direction'>,
): boolean {
  return isTriggerHit(price, ExactNumber.fromJSON(cond.triggerPrice), cond.direction);
}

/**
 * Computes total trade P&L (realized + open boundary - unconsumed opening fees) at a condition boundary.
 */
export function computeConditionBoundaryTotalPnl(params: {
  readonly cond: PlanConditionRecord;
  readonly realizedPnl: Rational;
  readonly avgEntry: Rational;
  readonly openQty: Rational;
  readonly plannedQty: Rational;
  readonly unconsumedFee: Rational;
  readonly sideMult: Rational;
  readonly contract: OptionContractSpec | null;
  readonly openLegs?: readonly OpenLegConditionInput[];
}): Rational | null {
  const {
    cond,
    realizedPnl,
    avgEntry,
    openQty,
    plannedQty,
    unconsumedFee,
    sideMult,
    contract,
    openLegs,
  } = params;
  const trigger = ExactNumber.fromJSON(cond.triggerPrice);
  if (
    cond.target === 'Option' ||
    cond.target === 'Spread' ||
    cond.monetaryBasis === 'DirectPrice'
  ) {
    const open = sub(mul(mul(sub(trigger, avgEntry), openQty), sideMult), unconsumedFee);
    return add(realizedPnl, open);
  }
  if (cond.monetaryBasis === 'ExpirationIntrinsic' && openLegs && openLegs.length > 0) {
    let grossOpen = fromInteger(0);
    for (const leg of openLegs) {
      const intr = computeOptionIntrinsic(
        leg.contract.right,
        ExactNumber.fromJSON(leg.contract.strike),
        trigger,
      );
      const legSideMult = fromInteger(
        BigInt(leg.contract.multiplier) * (leg.positionSide === 'Short' ? -1n : 1n),
      );
      grossOpen = add(grossOpen, mul(mul(sub(intr, leg.averageEntryPrice), leg.openQuantity), legSideMult));
    }
    return add(realizedPnl, sub(grossOpen, unconsumedFee));
  }
  if (cond.monetaryBasis === 'ExpirationIntrinsic' && contract) {
    const intr = computeOptionIntrinsic(
      contract.right,
      ExactNumber.fromJSON(contract.strike),
      trigger,
    );
    const open = sub(mul(mul(sub(intr, avgEntry), openQty), sideMult), unconsumedFee);
    return add(realizedPnl, open);
  }
  if (cond.monetaryBasis === 'FrozenLossBoundary') {
    const ratio = isPositive(plannedQty) ? div(openQty, plannedQty) : fromInteger(1);
    if (cond.role === 'Stop' && cond.frozenLossDollars) {
      return sub(realizedPnl, add(mul(ExactNumber.fromJSON(cond.frozenLossDollars), ratio), unconsumedFee));
    }
    if (cond.role === 'Target' && cond.frozenRewardDollars) {
      return sub(add(realizedPnl, mul(ExactNumber.fromJSON(cond.frozenRewardDollars), ratio)), unconsumedFee);
    }
  }
  return null;
}

export interface ExitPlanConformanceResult {
  readonly isClosingAll: boolean;
  readonly isPartial: boolean;
  readonly matchesLine: 'Stop' | 'Target' | null;
  readonly followsPlan: boolean;
  readonly messages: readonly string[];
}

/**
 * Evaluates exit quantity and fill-price conformance against the Trade Plan's Stop/Target conditions.
 */
export function assessExitPlanConformance(params: {
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly closingSide: 'Buy' | 'Sell';
  readonly isMultiLeg?: boolean;
  readonly quantityRaw: string;
  readonly fillPriceRaw: string;
  readonly openShares?: Rational | null;
  readonly openSharesDisplay: string;
  readonly stopPrice?: Rational;
  readonly targetPrice?: Rational;
  readonly conditions?: readonly PlanConditionRecord[];
}): ExitPlanConformanceResult {
  const trimmedQty = params.quantityRaw.trim();
  const parsedQty = trimmedQty ? ExactNumber.tryFromDecimalString(trimmedQty) : null;
  const parsedOpen =
    params.openShares ??
    (params.openSharesDisplay.trim()
      ? ExactNumber.tryFromDecimalString(params.openSharesDisplay.trim())
      : null);
  const trimmedPrice = params.fillPriceRaw.trim();
  const parsedPrice = trimmedPrice ? ExactNumber.tryFromDecimalString(trimmedPrice) : null;

  const isClosingAll =
    parsedQty !== null &&
    parsedOpen !== null &&
    isPositive(parsedQty) &&
    cmp(parsedQty, parsedOpen) === 0;
  const isPartial =
    parsedQty !== null &&
    parsedOpen !== null &&
    isPositive(parsedQty) &&
    cmp(parsedQty, parsedOpen) < 0;

  const isOption = params.instrumentKind === 'Option';
  const isMultiLeg = params.isMultiLeg === true;
  let unitPlural = 'shares';
  if (isOption) {
    unitPlural = isMultiLeg ? 'spreads' : 'contracts';
  }
  const actionVerb = params.closingSide === 'Buy' ? 'Buy' : 'Sell';

  const messages: string[] = [];
  let matchesLine: 'Stop' | 'Target' | null = null;

  const priceApplicable =
    parsedPrice !== null && (isOption ? !isNegative(parsedPrice) : isPositive(parsedPrice));
  if (priceApplicable && parsedPrice) {
    const effectiveConds =
      params.conditions && params.conditions.length > 0
        ? params.conditions
        : params.stopPrice && params.targetPrice
          ? resolveEffectivePlanConditions({
              instrumentKind: params.instrumentKind,
              positionSide: params.positionSide,
              isMultiLeg,
              stopPrice: ExactNumber.toJSON(params.stopPrice),
              targetPrice: ExactNumber.toJSON(params.targetPrice),
            })
          : [];
    const targetKind = resolveDefaultConditionTarget(params.instrumentKind, isMultiLeg);
    const relevant = effectiveConds.filter((c) => c.target === targetKind);
    const stops = relevant.filter((c) => c.role === 'Stop');
    const targets = relevant.filter((c) => c.role === 'Target');
    if (stops.some((c) => isPlanConditionTriggered(parsedPrice, c))) {
      matchesLine = 'Stop';
    } else if (targets.some((c) => isPlanConditionTriggered(parsedPrice, c))) {
      matchesLine = 'Target';
    } else if (stops.length > 0 || targets.length > 0) {
      const targetNoun = isMultiLeg ? 'Spread' : 'Option';
      messages.push(
        isOption
          ? `Neither the ${targetNoun} Stop nor the ${targetNoun} Target is reached at this fill price (Underlying triggers depend on closing Mark).`
          : 'Neither the Stop nor the Target is reached at this fill price.',
      );
    }
  }

  if (isPartial) {
    messages.push(
      `The Plan's exit is all ${params.openSharesDisplay} ${unitPlural}. This ${actionVerb.toLowerCase()}s ${trimmedQty}.`,
    );
  }

  return {
    isClosingAll,
    isPartial,
    matchesLine,
    followsPlan: matchesLine !== null && messages.length === 0,
    messages,
  };
}
