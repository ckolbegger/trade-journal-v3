import {
  add,
  cmp,
  div,
  ExactNumber,
  formatQuantityString,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  sub,
  toDecimalString,
  toMoneyString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  computeOptionIntrinsic,
  type ConditionTarget,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type StructureCashflow,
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

export function computeRemainingQuantityDisplay(
  plannedQuantity: SerializedRational,
  servedQuantity?: Rational | null,
): string {
  const rem = sub(ExactNumber.fromJSON(plannedQuantity), servedQuantity ?? fromInteger(0));
  return isPositive(rem) ? formatQuantityString(rem) : '0';
}

export interface MultiLegFillPreviewRow {
  readonly side: 'Buy' | 'Sell';
  readonly quantityRaw: string;
  readonly fillPriceRaw: string;
}

export interface MultiLegNetFillPreview {
  readonly activeCount: number;
  readonly balancedQuantityRaw: string | null;
  readonly netPriceRaw: string | null;
  readonly label: string | null;
  readonly displayText: string | null;
}

export function previewMultiLegNetFill(params: {
  readonly rows: readonly MultiLegFillPreviewRow[];
  readonly structureCashflow: StructureCashflow;
  readonly isClosing?: boolean;
}): MultiLegNetFillPreview {
  let activeCount = 0;
  let buyQty = fromInteger(0);
  let buyNotional = fromInteger(0);
  let sellQty = fromInteger(0);
  let sellNotional = fromInteger(0);

  for (const row of params.rows) {
    const qtyStr = row.quantityRaw.trim();
    if (!qtyStr) continue;
    const qty = ExactNumber.tryFromDecimalString(qtyStr);
    if (!qty || !isPositive(qty)) continue;
    activeCount += 1;

    const priceStr = row.fillPriceRaw.trim();
    const price = priceStr ? ExactNumber.tryFromDecimalString(priceStr) : null;
    if (!price || isNegative(price)) {
      return {
        activeCount,
        balancedQuantityRaw: null,
        netPriceRaw: null,
        label: null,
        displayText: null,
      };
    }
    const rowNotional = mul(qty, price);
    if (row.side === 'Buy') {
      buyQty = add(buyQty, qty);
      buyNotional = add(buyNotional, rowNotional);
    } else {
      sellQty = add(sellQty, qty);
      sellNotional = add(sellNotional, rowNotional);
    }
  }

  if (activeCount === 0 || !isPositive(buyQty) || !isPositive(sellQty) || cmp(buyQty, sellQty) !== 0) {
    return {
      activeCount,
      balancedQuantityRaw: null,
      netPriceRaw: null,
      label: null,
      displayText: null,
    };
  }

  const netBuyMinusSell = div(sub(buyNotional, sellNotional), buyQty);
  const netAbs = isNegative(netBuyMinusSell)
    ? sub(fromInteger(0), netBuyMinusSell)
    : netBuyMinusSell;
  const isNetDebit = isPositive(netBuyMinusSell);
  const label = isNetDebit ? 'Net Debit' : 'Net Credit';
  const netMoney = toMoneyString(netAbs);

  // Align quoted Spread price with Credit cost-to-close / Debit value when closing a vertical spread.
  let triggerQuote: Rational;
  if (params.isClosing) {
    triggerQuote =
      params.structureCashflow === 'Credit'
        ? netBuyMinusSell
        : sub(fromInteger(0), netBuyMinusSell);
  } else {
    triggerQuote =
      params.structureCashflow === 'Credit'
        ? sub(fromInteger(0), netBuyMinusSell)
        : netBuyMinusSell;
  }

  return {
    activeCount,
    balancedQuantityRaw: formatQuantityString(buyQty),
    netPriceRaw: isNegative(triggerQuote) ? null : toDecimalString(triggerQuote, 4),
    label,
    displayText: `${label}: ${netMoney}`,
  };
}

export function filterActiveMultiLegRows<T extends { readonly quantity: string }>(
  rows: readonly T[],
): T[] {
  return rows.filter((row) => {
    const trimmed = row.quantity.trim();
    if (!trimmed) return false;
    const parsed = ExactNumber.tryFromDecimalString(trimmed);
    return !(parsed && !isPositive(parsed));
  });
}

export function assessMultiLegExitConformance(params: {
  readonly openLegs: readonly {
    readonly openQuantity: Rational;
  }[];
  readonly enteredQuantitiesRaw: readonly string[];
  readonly rows: readonly MultiLegFillPreviewRow[];
  readonly structureCashflow: StructureCashflow;
  readonly matchedSpreadQuantityDisplay: string;
  readonly conditions?: readonly PlanConditionRecord[];
}): ExitPlanConformanceResult & { readonly netPreview: MultiLegNetFillPreview } {
  const netPreview = previewMultiLegNetFill({
    rows: params.rows,
    structureCashflow: params.structureCashflow,
    isClosing: true,
  });

  let isClosingAll = params.openLegs.length > 0;
  let hasAnyEntered = false;
  for (let i = 0; i < params.openLegs.length; i += 1) {
    const leg = params.openLegs[i]!;
    const raw = (params.enteredQuantitiesRaw[i] ?? '').trim();
    const parsed = raw ? ExactNumber.tryFromDecimalString(raw) : null;
    if (parsed && isPositive(parsed)) {
      hasAnyEntered = true;
    }
    if (!parsed || !isPositive(parsed) || cmp(parsed, leg.openQuantity) !== 0) {
      isClosingAll = false;
    }
  }

  if (isClosingAll && netPreview.balancedQuantityRaw && netPreview.netPriceRaw) {
    const base = assessExitPlanConformance({
      instrumentKind: 'Option',
      positionSide: params.structureCashflow === 'Credit' ? 'Short' : 'Long',
      closingSide: params.structureCashflow === 'Credit' ? 'Buy' : 'Sell',
      isMultiLeg: true,
      quantityRaw: netPreview.balancedQuantityRaw,
      fillPriceRaw: netPreview.netPriceRaw,
      openSharesDisplay: params.matchedSpreadQuantityDisplay,
      conditions: params.conditions,
    });
    return {
      ...base,
      isClosingAll: true,
      netPreview,
    };
  }

  const messages: string[] = [];
  if (!isClosingAll && hasAnyEntered) {
    messages.push(
      "The Plan's exit closes all open spread legs together. This leaves open exposure remaining.",
    );
  }
  return {
    isClosingAll,
    isPartial: !isClosingAll && hasAnyEntered,
    matchesLine: null,
    followsPlan: false,
    messages,
    netPreview,
  };
}
