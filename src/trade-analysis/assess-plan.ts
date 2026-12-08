import {
  cmp,
  div,
  ExactNumber,
  fromInteger,
  isNegative,
  isPositive,
  mul,
  sub,
  toMoneyString,
  toRatioString,
  tryFromDecimalString,
  type Rational,
} from '../shared/exact-number';
import {
  buildValidatedOptionContractSpec,
  computeOptionIntrinsic,
  getStrategyShapeMeta,
  normalizeUnderlyingSymbol,
  type ExerciseIntent,
  type ObjectiveSelectionCriteria,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PlannedLegRecord,
  type PositionSide,
  type StrategyShapeMeta,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../shared/instrument';

export interface TradePlanInput {
  readonly strategyProductKey?: string | null;
  readonly strategyRoles?: readonly {
    readonly instrument: 'Stock' | 'Call' | 'Put';
    readonly side: 'Long' | 'Short';
    readonly relativeQuantity?: number;
  }[];
  readonly symbol: string;
  readonly quantity: string;
  readonly intendedEntryPrice: string;
  // Long Stock fallback inputs
  readonly stopPrice?: string;
  readonly targetPrice?: string;
  // Option contract / selection inputs
  readonly contractMode?: 'Exact' | 'ObjectiveCriteria';
  readonly expirationDate?: string;
  readonly strike?: string;
  // Vertical spread leg strikes (lowerStrike < higherStrike)
  readonly lowerStrike?: string;
  readonly higherStrike?: string;
  readonly expirationRule?: string;
  readonly strikeRule?: string;
  readonly exerciseIntent?: ExerciseIntent;
  // Dual OR conditions for options & spreads
  readonly optionStopPrice?: string;
  readonly spreadStopPrice?: string;
  readonly underlyingStopPrice?: string;
  readonly underlyingStopLossDollars?: string;
  readonly optionTargetPrice?: string;
  readonly spreadTargetPrice?: string;
  readonly underlyingTargetPrice?: string;
  readonly underlyingTargetRewardDollars?: string;
}

export interface PlanFieldError {
  readonly field:
    | 'symbol'
    | 'quantity'
    | 'intendedEntryPrice'
    | 'stopPrice'
    | 'targetPrice'
    | 'expirationDate'
    | 'strike'
    | 'lowerStrike'
    | 'higherStrike'
    | 'expirationRule'
    | 'strikeRule'
    | 'optionStopPrice'
    | 'spreadStopPrice'
    | 'underlyingStopPrice'
    | 'underlyingStopLossDollars'
    | 'optionTargetPrice'
    | 'spreadTargetPrice'
    | 'underlyingTargetPrice'
    | 'underlyingTargetRewardDollars';
  readonly message: string;
}

export interface PlanBaseline {
  readonly riskPerShare: Rational;
  readonly rewardPerShare: Rational;
  readonly originalPlannedRisk: Rational;
  readonly originalPlannedReward: Rational;
  readonly plannedRewardToRisk: Rational;
  readonly originalPlannedRiskDisplay: string;
  readonly originalPlannedRewardDisplay: string;
  readonly plannedRewardToRiskDisplay: string;
}

export type AssessTradePlanResult =
  | {
      readonly status: 'Accepted';
      readonly instrumentKind: TradeInstrumentKind;
      readonly positionSide: PositionSide;
      readonly multiplier: 1 | 100;
      readonly normalizedSymbol: string;
      readonly quantity: Rational;
      readonly intendedEntryPrice: Rational;
      readonly stopPrice: Rational;
      readonly targetPrice: Rational;
      readonly optionContract: OptionContractSpec | null;
      readonly selectionCriteria: ObjectiveSelectionCriteria | null;
      readonly exerciseIntent?: ExerciseIntent;
      readonly plannedLegs?: readonly PlannedLegRecord[];
      readonly structureCashflow?: StructureCashflow;
      readonly spreadWidth?: Rational;
      readonly conditions: readonly PlanConditionRecord[];
      readonly baseline: PlanBaseline;
    }
  | {
      readonly status: 'Rejected';
      readonly errors: readonly PlanFieldError[];
    };

function resolveRolesFromProductKey(
  productKey?: string | null,
  explicitRoles?: TradePlanInput['strategyRoles'],
) {
  if (explicitRoles && explicitRoles.length > 0) {
    return explicitRoles;
  }
  if (!productKey || productKey === 'long-stock') {
    return [{ instrument: 'Stock' as const, side: 'Long' as const, relativeQuantity: 1 }];
  }
  switch (productKey) {
    case 'long-call':
      return [{ instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 }];
    case 'long-put':
      return [{ instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 }];
    case 'cash-secured-put':
      return [{ instrument: 'Put' as const, side: 'Short' as const, relativeQuantity: 1 }];
    case 'vertical-call-debit-spread':
      return [
        { instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 },
        { instrument: 'Call' as const, side: 'Short' as const, relativeQuantity: 1 },
      ];
    case 'vertical-call-credit-spread':
      return [
        { instrument: 'Call' as const, side: 'Short' as const, relativeQuantity: 1 },
        { instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 },
      ];
    case 'vertical-put-debit-spread':
      return [
        { instrument: 'Put' as const, side: 'Short' as const, relativeQuantity: 1 },
        { instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 },
      ];
    case 'vertical-put-credit-spread':
      return [
        { instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 },
        { instrument: 'Put' as const, side: 'Short' as const, relativeQuantity: 1 },
      ];
    default:
      return [];
  }
}

function finalizeOptionBaseline(params: {
  readonly quantity: Rational;
  readonly multiplier: 1 | 100;
  readonly stopRisks: readonly Rational[];
  readonly targetRewards: readonly Rational[];
}): PlanBaseline {
  // Independent OR semantics: original 1R and planned reward anchor on the nearest positive trigger boundary.
  let originalPlannedRisk = params.stopRisks[0]!;
  for (const r of params.stopRisks.slice(1)) {
    if (cmp(r, originalPlannedRisk) < 0) originalPlannedRisk = r;
  }
  let originalPlannedReward = params.targetRewards[0]!;
  for (const r of params.targetRewards.slice(1)) {
    if (cmp(r, originalPlannedReward) < 0) originalPlannedReward = r;
  }
  const plannedRewardToRisk = div(originalPlannedReward, originalPlannedRisk);
  const totalUnitMult = mul(params.quantity, fromInteger(params.multiplier));
  const riskPerShare = div(originalPlannedRisk, totalUnitMult);
  const rewardPerShare = div(originalPlannedReward, totalUnitMult);
  return {
    riskPerShare,
    rewardPerShare,
    originalPlannedRisk,
    originalPlannedReward,
    plannedRewardToRisk,
    originalPlannedRiskDisplay: toMoneyString(originalPlannedRisk),
    originalPlannedRewardDisplay: toMoneyString(originalPlannedReward),
    plannedRewardToRiskDisplay: toRatioString(plannedRewardToRisk),
  };
}

function pickPrimaryCondition(
  conditions: readonly PlanConditionRecord[],
  role: 'Stop' | 'Target',
  preferredTarget: 'Option' | 'Spread',
): PlanConditionRecord {
  return (
    conditions.find((c) => c.role === role && c.target === preferredTarget) ??
    conditions.find((c) => c.role === role)!
  );
}

function validateLegContract(params: {
  readonly underlyingSymbol: string;
  readonly expirationDate: string;
  readonly strikeRaw: string;
  readonly right: 'Call' | 'Put';
  readonly strikeField: 'lowerStrike' | 'higherStrike';
  readonly errors: PlanFieldError[];
}): { readonly spec: OptionContractSpec | null; readonly strikeRat: Rational | null } {
  const res = buildValidatedOptionContractSpec({
    underlyingSymbol: params.underlyingSymbol,
    expirationDate: params.expirationDate,
    strike: params.strikeRaw,
    right: params.right,
  });
  if (res.ok) {
    return { spec: res.spec, strikeRat: res.strikeRational };
  }
  for (const err of res.errors) {
    if (err.field === 'expirationDate' && !params.errors.some((e) => e.field === 'expirationDate')) {
      params.errors.push({ field: 'expirationDate', message: err.message });
    } else if (err.field === 'strike') {
      params.errors.push({ field: params.strikeField, message: err.message });
    }
  }
  return { spec: null, strikeRat: null };
}

function validateSpreadTriggerPrice(params: {
  readonly role: 'Stop' | 'Target';
  readonly field: 'spreadStopPrice' | 'spreadTargetPrice';
  readonly raw: string;
  readonly spreadWidth: Rational | null;
  readonly intendedEntryPrice: Rational | null;
  readonly isCredit: boolean;
  readonly errors: PlanFieldError[];
}): Rational | null {
  if (!params.raw) return null;
  const parsed = tryFromDecimalString(params.raw);
  const label = params.role === 'Stop' ? 'Spread Stop' : 'Spread Target';
  if (!parsed || isNegative(parsed)) {
    params.errors.push({ field: params.field, message: `${label} price must be $0.00 or greater.` });
    return null;
  }
  if (params.spreadWidth && cmp(parsed, params.spreadWidth) > 0) {
    params.errors.push({ field: params.field, message: `${label} price cannot exceed the strike width.` });
    return parsed;
  }
  if (params.intendedEntryPrice) {
    const entryCmp = cmp(parsed, params.intendedEntryPrice);
    // Debit increases in value toward Target (stop < entry < target); Credit profits as cost-to-close falls (target < entry < stop).
    const expectsBelow =
      (params.role === 'Stop' && !params.isCredit) ||
      (params.role === 'Target' && params.isCredit);
    const bad = expectsBelow ? entryCmp >= 0 : entryCmp <= 0;
    if (bad) {
      const sideText = expectsBelow ? 'below' : 'above';
      const spreadText = params.isCredit ? 'a credit spread' : 'a debit spread';
      const entryNoun = params.isCredit ? 'Intended Net Credit' : 'Intended Net Debit';
      params.errors.push({
        field: params.field,
        message: `For ${spreadText}, ${label} must be ${sideText} ${entryNoun}.`,
      });
    }
  }
  return parsed;
}

function parseUnderlyingTriggerPair(params: {
  readonly undStopRaw: string;
  readonly undTargetRaw: string;
  readonly underlyingBullish: boolean;
  readonly bearishLabel: string;
  readonly errors: PlanFieldError[];
}): { readonly parsedUndStop: Rational | null; readonly parsedUndTarget: Rational | null } {
  const parsedUndStop = params.undStopRaw ? tryFromDecimalString(params.undStopRaw) : null;
  if (params.undStopRaw && (!parsedUndStop || !isPositive(parsedUndStop))) {
    params.errors.push({
      field: 'underlyingStopPrice',
      message: 'Underlying Stop price must be greater than zero.',
    });
  }
  const parsedUndTarget = params.undTargetRaw ? tryFromDecimalString(params.undTargetRaw) : null;
  if (params.undTargetRaw && (!parsedUndTarget || !isPositive(parsedUndTarget))) {
    params.errors.push({
      field: 'underlyingTargetPrice',
      message: 'Underlying Target price must be greater than zero.',
    });
  }
  if (parsedUndStop && parsedUndTarget) {
    if (params.underlyingBullish && cmp(parsedUndStop, parsedUndTarget) >= 0) {
      params.errors.push({
        field: 'underlyingTargetPrice',
        message: 'Underlying Target must be above Underlying Stop for bullish exposure.',
      });
    } else if (!params.underlyingBullish && cmp(parsedUndStop, parsedUndTarget) <= 0) {
      params.errors.push({
        field: 'underlyingTargetPrice',
        message: `Underlying Target must be below Underlying Stop for ${params.bearishLabel}.`,
      });
    }
  }
  return { parsedUndStop, parsedUndTarget };
}

function appendUnderlyingCondition(params: {
  readonly role: 'Stop' | 'Target';
  readonly triggerPrice: Rational | null;
  readonly customBoundaryRaw: string;
  readonly direction: 'AtOrBelow' | 'AtOrAbove';
  readonly hasTriggerFieldError: boolean;
  readonly computeExpirationPrice: (spot: Rational) => Rational | null;
  readonly intendedEntryPrice: Rational;
  readonly quantity: Rational;
  readonly sideMult: Rational;
  readonly missingIntrinsicMessage: string;
  readonly missingBoundaryMessage: string;
  readonly conditions: PlanConditionRecord[];
  readonly results: Rational[];
  readonly errors: PlanFieldError[];
}): void {
  const { triggerPrice, role } = params;
  if (!triggerPrice || !isPositive(triggerPrice) || params.hasTriggerFieldError) return;

  const isStop = role === 'Stop';
  const boundaryField = isStop ? 'underlyingStopLossDollars' : 'underlyingTargetRewardDollars';
  const condId = isStop ? 'cond-stop-u' : 'cond-target-u';
  const customTrimmed = params.customBoundaryRaw.trim();
  const customBoundary = customTrimmed ? tryFromDecimalString(customTrimmed) : null;

  if (customTrimmed && (!customBoundary || !isPositive(customBoundary))) {
    params.errors.push({
      field: boundaryField,
      message: isStop
        ? 'Frozen loss boundary for Underlying Stop must be a positive dollar amount.'
        : 'Planned reward boundary for Underlying Target must be a positive dollar amount.',
    });
    return;
  }

  if (customBoundary && isPositive(customBoundary)) {
    params.results.push(customBoundary);
    params.conditions.push({
      id: condId,
      role,
      target: 'Underlying',
      direction: params.direction,
      triggerPrice: ExactNumber.toJSON(triggerPrice),
      monetaryBasis: 'FrozenLossBoundary',
      ...(isStop
        ? { frozenLossDollars: ExactNumber.toJSON(customBoundary) }
        : { frozenRewardDollars: ExactNumber.toJSON(customBoundary) }),
    });
    return;
  }

  const expPrice = params.computeExpirationPrice(triggerPrice);
  if (!expPrice) {
    params.errors.push({ field: boundaryField, message: params.missingBoundaryMessage });
    return;
  }
  const expPnl = mul(
    mul(sub(expPrice, params.intendedEntryPrice), params.quantity),
    params.sideMult,
  );
  const amount = isStop ? sub(fromInteger(0), expPnl) : expPnl;
  if (!isPositive(amount)) {
    params.errors.push({ field: boundaryField, message: params.missingIntrinsicMessage });
    return;
  }
  params.results.push(amount);
  params.conditions.push({
    id: condId,
    role,
    target: 'Underlying',
    direction: params.direction,
    triggerPrice: ExactNumber.toJSON(triggerPrice),
    monetaryBasis: 'ExpirationIntrinsic',
    ...(isStop
      ? { frozenLossDollars: ExactNumber.toJSON(amount) }
      : { frozenRewardDollars: ExactNumber.toJSON(amount) }),
  });
}

function assessVerticalSpreadPlan(params: {
  readonly input: TradePlanInput;
  readonly roles: readonly {
    readonly instrument: 'Stock' | 'Call' | 'Put';
    readonly side: 'Long' | 'Short';
    readonly relativeQuantity?: number;
  }[];
  readonly meta: StrategyShapeMeta;
  readonly normalizedSymbol: string;
  readonly quantity: Rational | null;
  readonly intendedEntryPrice: Rational | null;
  readonly errors: PlanFieldError[];
}): AssessTradePlanResult {
  const { input, roles, meta, normalizedSymbol, quantity, intendedEntryPrice, errors } = params;
  if (!meta.right || !meta.structureCashflow) {
    return {
      status: 'Rejected',
      errors: [{ field: 'symbol', message: 'Missing Vertical Spread strategy metadata.' }],
    };
  }
  const right = meta.right;
  const cashflow = meta.structureCashflow;
  const isCredit = cashflow === 'Credit';
  // Positive cashflow quote convention: Debit gains when spread rises (+1), Credit loses when cost-to-close rises (-1).
  const sideMult = fromInteger(BigInt(meta.multiplier) * (isCredit ? -1n : 1n));
  const underlyingBullish = (right === 'Call' && !isCredit) || (right === 'Put' && isCredit);

  if (input.contractMode === 'ObjectiveCriteria') {
    errors.push({
      field: 'expirationDate',
      message: 'Exact option contracts are required for Vertical Spreads; objective criteria is out of scope.',
    });
  }

  const expirationDate = input.expirationDate ?? '';
  const { spec: lowerContract, strikeRat: lowerStrikeRat } = validateLegContract({
    underlyingSymbol: normalizedSymbol,
    expirationDate,
    strikeRaw: input.lowerStrike ?? '',
    right,
    strikeField: 'lowerStrike',
    errors,
  });
  const { spec: higherContract, strikeRat: higherStrikeRat } = validateLegContract({
    underlyingSymbol: normalizedSymbol,
    expirationDate,
    strikeRaw: input.higherStrike ?? '',
    right,
    strikeField: 'higherStrike',
    errors,
  });

  let spreadWidth: Rational | null = null;
  if (lowerStrikeRat && higherStrikeRat) {
    if (cmp(lowerStrikeRat, higherStrikeRat) >= 0) {
      errors.push({
        field: 'higherStrike',
        message: 'Higher strike must be strictly greater than Lower strike.',
      });
    } else {
      spreadWidth = sub(higherStrikeRat, lowerStrikeRat);
      if (intendedEntryPrice && isPositive(intendedEntryPrice) && cmp(intendedEntryPrice, spreadWidth) >= 0) {
        errors.push({
          field: 'intendedEntryPrice',
          message: `Net spread price must be strictly less than the ${toMoneyString(spreadWidth)} strike width.`,
        });
      }
    }
  }

  const spreadStopRaw = (input.spreadStopPrice ?? input.optionStopPrice ?? input.stopPrice ?? '').trim();
  const undStopRaw = (input.underlyingStopPrice ?? '').trim();
  const spreadTargetRaw = (
    input.spreadTargetPrice ??
    input.optionTargetPrice ??
    input.targetPrice ??
    ''
  ).trim();
  const undTargetRaw = (input.underlyingTargetPrice ?? '').trim();

  if (!spreadStopRaw && !undStopRaw) {
    errors.push({
      field: 'spreadStopPrice',
      message: 'Specify at least one Stop (Net Spread price or Underlying price).',
    });
  }
  if (!spreadTargetRaw && !undTargetRaw) {
    errors.push({
      field: 'spreadTargetPrice',
      message: 'Specify at least one Target (Net Spread price or Underlying price).',
    });
  }

  const parsedSpreadStop = validateSpreadTriggerPrice({
    role: 'Stop',
    field: 'spreadStopPrice',
    raw: spreadStopRaw,
    spreadWidth,
    intendedEntryPrice,
    isCredit,
    errors,
  });
  const parsedSpreadTarget = validateSpreadTriggerPrice({
    role: 'Target',
    field: 'spreadTargetPrice',
    raw: spreadTargetRaw,
    spreadWidth,
    intendedEntryPrice,
    isCredit,
    errors,
  });

  const { parsedUndStop, parsedUndTarget } = parseUnderlyingTriggerPair({
    undStopRaw,
    undTargetRaw,
    underlyingBullish,
    bearishLabel: 'bearish exposure',
    errors,
  });

  const conditions: PlanConditionRecord[] = [];
  const stopRisks: Rational[] = [];
  const targetRewards: Rational[] = [];

  if (
    quantity &&
    intendedEntryPrice &&
    quantity.den === 1n &&
    isPositive(intendedEntryPrice) &&
    spreadWidth &&
    lowerStrikeRat &&
    higherStrikeRat
  ) {
    // Roles are ordered lower strike (0) -> higher strike (1); locate Long/Short strikes cleanly.
    const longStrikeRat = roles[0]!.side === 'Long' ? lowerStrikeRat : higherStrikeRat;
    const shortStrikeRat = roles[0]!.side === 'Short' ? lowerStrikeRat : higherStrikeRat;
    const computeNetExpPriceAt = (spot: Rational): Rational => {
      const longIntr = computeOptionIntrinsic(right, longStrikeRat, spot);
      const shortIntr = computeOptionIntrinsic(right, shortStrikeRat, spot);
      return isCredit ? sub(shortIntr, longIntr) : sub(longIntr, shortIntr);
    };

    if (parsedSpreadStop && !errors.some((e) => e.field === 'spreadStopPrice')) {
      const pnlAtStop = mul(mul(sub(parsedSpreadStop, intendedEntryPrice), quantity), sideMult);
      const loss = sub(fromInteger(0), pnlAtStop);
      if (isPositive(loss)) {
        stopRisks.push(loss);
        conditions.push({
          id: 'cond-stop-s',
          role: 'Stop',
          target: 'Spread',
          direction: isCredit ? 'AtOrAbove' : 'AtOrBelow',
          triggerPrice: ExactNumber.toJSON(parsedSpreadStop),
          monetaryBasis: 'DirectPrice',
          frozenLossDollars: ExactNumber.toJSON(loss),
        });
      }
    }

    appendUnderlyingCondition({
      role: 'Stop',
      triggerPrice: parsedUndStop,
      customBoundaryRaw: input.underlyingStopLossDollars ?? '',
      direction: underlyingBullish ? 'AtOrBelow' : 'AtOrAbove',
      hasTriggerFieldError: false,
      computeExpirationPrice: computeNetExpPriceAt,
      intendedEntryPrice,
      quantity,
      sideMult,
      missingIntrinsicMessage:
        'Expiration value at Underlying Stop does not yield a positive loss; specify an explicit Frozen Loss ($) boundary.',
      missingBoundaryMessage: '',
      conditions,
      results: stopRisks,
      errors,
    });

    if (parsedSpreadTarget && !errors.some((e) => e.field === 'spreadTargetPrice')) {
      const reward = mul(mul(sub(parsedSpreadTarget, intendedEntryPrice), quantity), sideMult);
      if (isPositive(reward)) {
        targetRewards.push(reward);
        conditions.push({
          id: 'cond-target-s',
          role: 'Target',
          target: 'Spread',
          direction: isCredit ? 'AtOrBelow' : 'AtOrAbove',
          triggerPrice: ExactNumber.toJSON(parsedSpreadTarget),
          monetaryBasis: 'DirectPrice',
          frozenRewardDollars: ExactNumber.toJSON(reward),
        });
      }
    }

    appendUnderlyingCondition({
      role: 'Target',
      triggerPrice: parsedUndTarget,
      customBoundaryRaw: input.underlyingTargetRewardDollars ?? '',
      direction: underlyingBullish ? 'AtOrAbove' : 'AtOrBelow',
      hasTriggerFieldError: errors.some((e) => e.field === 'underlyingTargetPrice'),
      computeExpirationPrice: computeNetExpPriceAt,
      intendedEntryPrice,
      quantity,
      sideMult,
      missingIntrinsicMessage:
        'Expiration value at Underlying Target does not yield positive profit; adjust Underlying Target or enter a Frozen Reward ($).',
      missingBoundaryMessage: '',
      conditions,
      results: targetRewards,
      errors,
    });
  }

  if (
    errors.length > 0 ||
    !quantity ||
    !intendedEntryPrice ||
    !lowerContract ||
    !higherContract ||
    !spreadWidth ||
    stopRisks.length === 0 ||
    targetRewards.length === 0
  ) {
    return { status: 'Rejected', errors };
  }

  const serializedLegQty = ExactNumber.toJSON(quantity);
  const contracts = [lowerContract, higherContract] as const;
  const plannedLegs: PlannedLegRecord[] = roles.map((role, idx) => ({
    id: `leg-${idx + 1}`,
    roleIndex: idx,
    instrument: role.instrument,
    side: role.side,
    relativeQuantity: role.relativeQuantity ?? 1,
    plannedQuantity: serializedLegQty,
    optionContract: contracts[idx]!,
    selectionCriteria: null,
    ...(role.side === 'Long'
      ? { exerciseIntent: input.exerciseIntent ?? 'NotAuthorizedInAdvance' }
      : {}),
  }));

  const primaryStopCond = pickPrimaryCondition(conditions, 'Stop', 'Spread');
  const primaryTargetCond = pickPrimaryCondition(conditions, 'Target', 'Spread');

  return {
    status: 'Accepted',
    instrumentKind: 'Option',
    positionSide: meta.positionSide,
    multiplier: meta.multiplier,
    normalizedSymbol,
    quantity,
    intendedEntryPrice,
    stopPrice: ExactNumber.fromJSON(primaryStopCond.triggerPrice),
    targetPrice: ExactNumber.fromJSON(primaryTargetCond.triggerPrice),
    optionContract: null,
    selectionCriteria: null,
    plannedLegs,
    structureCashflow: cashflow,
    spreadWidth,
    conditions,
    baseline: finalizeOptionBaseline({
      quantity,
      multiplier: meta.multiplier,
      stopRisks,
      targetRewards,
    }),
  };
}

export function assessTradePlan(input: TradePlanInput): AssessTradePlanResult {
  const errors: PlanFieldError[] = [];
  const roles = resolveRolesFromProductKey(input.strategyProductKey, input.strategyRoles);
  const singleRole = roles.length === 1 ? roles[0]! : null;
  const isSupportedSingle =
    singleRole !== null &&
    ((singleRole.instrument === 'Stock' && singleRole.side === 'Long') ||
      (singleRole.instrument === 'Call' && singleRole.side === 'Long') ||
      (singleRole.instrument === 'Put' &&
        (singleRole.side === 'Long' || singleRole.side === 'Short')));
  const isSupportedSpread =
    roles.length === 2 &&
    (roles[0]!.instrument === 'Call' || roles[0]!.instrument === 'Put') &&
    roles[1]!.instrument === roles[0]!.instrument &&
    roles[1]!.side !== roles[0]!.side &&
    (roles[0]!.relativeQuantity ?? 1) === 1 &&
    (roles[1]!.relativeQuantity ?? 1) === 1;
  if (!isSupportedSingle && !isSupportedSpread) {
    return {
      status: 'Rejected',
      errors: [
        {
          field: 'symbol',
          message:
            'Unsupported strategy shape: only Long Stock, Single-Leg Options, and 2-leg Vertical Option Spreads are supported.',
        },
      ],
    };
  }
  const meta = getStrategyShapeMeta({
    productKey: input.strategyProductKey ?? null,
    shape: { roles },
  });

  const normalizedSymbol = normalizeUnderlyingSymbol(input.symbol);
  const symbolValid = normalizedSymbol.length > 0 && /^[A-Z0-9.-]{1,12}$/.test(normalizedSymbol);
  if (!symbolValid) {
    errors.push({
      field: 'symbol',
      message: 'Enter a valid stock symbol (e.g., AAPL, NVDA, BRK.B).',
    });
  }

  const quantity = tryFromDecimalString(input.quantity);
  if (!quantity || !isPositive(quantity)) {
    errors.push({
      field: 'quantity',
      message:
        meta.instrumentKind === 'Option'
          ? 'Contract quantity must be a positive whole number.'
          : 'Share quantity must be a positive number.',
    });
  } else if (meta.instrumentKind === 'Option' && quantity.den !== 1n) {
    errors.push({
      field: 'quantity',
      message: 'Contract quantity must be a positive whole number.',
    });
  }

  const intendedEntryPrice = tryFromDecimalString(input.intendedEntryPrice);
  if (!intendedEntryPrice || !isPositive(intendedEntryPrice)) {
    errors.push({
      field: 'intendedEntryPrice',
      message:
        meta.instrumentKind === 'Option'
          ? 'Intended option price must be greater than zero.'
          : 'Intended entry price must be greater than zero.',
    });
  }

  if (meta.isMultiLeg) {
    return assessVerticalSpreadPlan({
      input,
      roles,
      meta,
      normalizedSymbol,
      quantity,
      intendedEntryPrice,
      errors,
    });
  }

  if (meta.instrumentKind === 'Stock') {
    const stopPrice = tryFromDecimalString(input.stopPrice ?? '');
    if (!stopPrice || !isPositive(stopPrice)) {
      errors.push({
        field: 'stopPrice',
        message: 'Stop price must be greater than zero.',
      });
    }

    const targetPrice = tryFromDecimalString(input.targetPrice ?? '');
    if (!targetPrice || !isPositive(targetPrice)) {
      errors.push({
        field: 'targetPrice',
        message: 'Target price must be greater than zero.',
      });
    }

    if (intendedEntryPrice && stopPrice && cmp(stopPrice, intendedEntryPrice) >= 0) {
      errors.push({
        field: 'stopPrice',
        message: 'For Long Stock, Stop price must be below Intended Entry so 1R risk is positive.',
      });
    }

    if (intendedEntryPrice && targetPrice && cmp(targetPrice, intendedEntryPrice) <= 0) {
      errors.push({
        field: 'targetPrice',
        message: 'For Long Stock, Target price must be above Intended Entry.',
      });
    }

    if (errors.length > 0 || !quantity || !intendedEntryPrice || !stopPrice || !targetPrice) {
      return { status: 'Rejected', errors };
    }

    const riskPerShare = sub(intendedEntryPrice, stopPrice);
    const rewardPerShare = sub(targetPrice, intendedEntryPrice);
    const originalPlannedRisk = mul(riskPerShare, quantity);
    const originalPlannedReward = mul(rewardPerShare, quantity);
    const plannedRewardToRisk = div(originalPlannedReward, originalPlannedRisk);

    return {
      status: 'Accepted',
      instrumentKind: 'Stock',
      positionSide: 'Long',
      multiplier: 1,
      normalizedSymbol,
      quantity,
      intendedEntryPrice,
      stopPrice,
      targetPrice,
      optionContract: null,
      selectionCriteria: null,
      conditions: [
        {
          id: 'cond-stop-u',
          role: 'Stop',
          target: 'Underlying',
          direction: 'AtOrBelow',
          triggerPrice: ExactNumber.toJSON(stopPrice),
          monetaryBasis: 'DirectPrice',
          frozenLossDollars: ExactNumber.toJSON(originalPlannedRisk),
        },
        {
          id: 'cond-target-u',
          role: 'Target',
          target: 'Underlying',
          direction: 'AtOrAbove',
          triggerPrice: ExactNumber.toJSON(targetPrice),
          monetaryBasis: 'DirectPrice',
          frozenRewardDollars: ExactNumber.toJSON(originalPlannedReward),
        },
      ],
      baseline: {
        riskPerShare,
        rewardPerShare,
        originalPlannedRisk,
        originalPlannedReward,
        plannedRewardToRisk,
        originalPlannedRiskDisplay: toMoneyString(originalPlannedRisk),
        originalPlannedRewardDisplay: toMoneyString(originalPlannedReward),
        plannedRewardToRiskDisplay: toRatioString(plannedRewardToRisk),
      },
    };
  }

  // Option planning path (Long Call, Long Put, Cash-Secured Put)
  const right = meta.right!;
  const isShort = meta.positionSide === 'Short';
  const sideMult = fromInteger(BigInt(meta.multiplier) * (isShort ? -1n : 1n));
  const contractMode = input.contractMode ?? 'Exact';

  let optionContract: OptionContractSpec | null = null;
  let selectionCriteria: ObjectiveSelectionCriteria | null = null;
  let strikeRat: Rational | null = null;

  if (contractMode === 'Exact') {
    const contractRes = buildValidatedOptionContractSpec({
      underlyingSymbol: normalizedSymbol,
      expirationDate: input.expirationDate ?? '',
      strike: input.strike ?? '',
      right,
    });
    if (contractRes.ok) {
      optionContract = contractRes.spec;
      strikeRat = contractRes.strikeRational;
    } else {
      for (const err of contractRes.errors) {
        if (err.field === 'expirationDate' || err.field === 'strike') {
          errors.push({ field: err.field, message: err.message });
        }
      }
      const maybeStrike = tryFromDecimalString(input.strike ?? '');
      if (maybeStrike && isPositive(maybeStrike)) {
        strikeRat = maybeStrike;
      }
    }
  } else {
    const expirationRule = (input.expirationRule ?? '').trim();
    const strikeRule = (input.strikeRule ?? '').trim();
    if (!expirationRule) {
      errors.push({
        field: 'expirationRule',
        message: 'Describe objective expiration selection criteria (e.g., 30-45 DTE monthly).',
      });
    }
    if (!strikeRule) {
      errors.push({
        field: 'strikeRule',
        message: 'Describe objective strike selection criteria (e.g., first OTM strike).',
      });
    }
    if (expirationRule && strikeRule) {
      selectionCriteria = { expirationRule, strikeRule };
    }
  }

  const optStopRaw = (input.optionStopPrice ?? input.stopPrice ?? '').trim();
  const undStopRaw = (input.underlyingStopPrice ?? '').trim();
  const optTargetRaw = (input.optionTargetPrice ?? input.targetPrice ?? '').trim();
  const undTargetRaw = (input.underlyingTargetPrice ?? '').trim();

  if (!optStopRaw && !undStopRaw) {
    errors.push({
      field: 'optionStopPrice',
      message: 'Specify at least one Stop (Option price or Underlying price).',
    });
  }
  if (!optTargetRaw && !undTargetRaw) {
    errors.push({
      field: 'optionTargetPrice',
      message: 'Specify at least one Target (Option price or Underlying price).',
    });
  }

  const parsedOptStop = optStopRaw ? tryFromDecimalString(optStopRaw) : null;
  if (optStopRaw) {
    if (!parsedOptStop || isNegative(parsedOptStop)) {
      errors.push({
        field: 'optionStopPrice',
        message: 'Option Stop price must be $0.00 or greater.',
      });
    } else if (intendedEntryPrice) {
      if (!isShort && cmp(parsedOptStop, intendedEntryPrice) >= 0) {
        errors.push({
          field: 'optionStopPrice',
          message: 'For a long option, Option Stop must be below Intended Entry so risk is positive.',
        });
      } else if (isShort && cmp(parsedOptStop, intendedEntryPrice) <= 0) {
        errors.push({
          field: 'optionStopPrice',
          message: 'For Cash-Secured Put, Option Stop must be above Intended Entry.',
        });
      }
    }
  }

  const parsedOptTarget = optTargetRaw ? tryFromDecimalString(optTargetRaw) : null;
  if (optTargetRaw) {
    if (!parsedOptTarget || isNegative(parsedOptTarget)) {
      errors.push({
        field: 'optionTargetPrice',
        message: 'Option Target price must be $0.00 or greater.',
      });
    } else if (intendedEntryPrice) {
      if (!isShort && cmp(parsedOptTarget, intendedEntryPrice) <= 0) {
        errors.push({
          field: 'optionTargetPrice',
          message: 'For a long option, Option Target must be above Intended Entry.',
        });
      } else if (isShort && cmp(parsedOptTarget, intendedEntryPrice) >= 0) {
        errors.push({
          field: 'optionTargetPrice',
          message: 'For Cash-Secured Put, Option Target must be below Intended Entry.',
        });
      }
    }
  }

  const underlyingBullish = right === 'Call' || isShort; // Long Call & Cash-Secured Put want underlying UP
  const { parsedUndStop, parsedUndTarget } = parseUnderlyingTriggerPair({
    undStopRaw,
    undTargetRaw,
    underlyingBullish,
    bearishLabel: 'Long Put',
    errors,
  });

  const conditions: PlanConditionRecord[] = [];
  const stopRisks: Rational[] = [];
  const targetRewards: Rational[] = [];

  if (quantity && intendedEntryPrice && quantity.den === 1n && isPositive(intendedEntryPrice)) {
    const computeSingleExpPriceAt = (spot: Rational): Rational | null =>
      strikeRat && isPositive(strikeRat) ? computeOptionIntrinsic(right, strikeRat, spot) : null;

    if (parsedOptStop && !isNegative(parsedOptStop) && errors.every((e) => e.field !== 'optionStopPrice')) {
      const pnlAtStop = mul(mul(sub(parsedOptStop, intendedEntryPrice), quantity), sideMult);
      const loss = sub(fromInteger(0), pnlAtStop);
      if (isPositive(loss)) {
        stopRisks.push(loss);
        conditions.push({
          id: 'cond-stop-o',
          role: 'Stop',
          target: 'Option',
          direction: isShort ? 'AtOrAbove' : 'AtOrBelow',
          triggerPrice: ExactNumber.toJSON(parsedOptStop),
          monetaryBasis: 'DirectPrice',
          frozenLossDollars: ExactNumber.toJSON(loss),
        });
      }
    }

    appendUnderlyingCondition({
      role: 'Stop',
      triggerPrice: parsedUndStop,
      customBoundaryRaw: input.underlyingStopLossDollars ?? '',
      direction: underlyingBullish ? 'AtOrBelow' : 'AtOrAbove',
      hasTriggerFieldError: false,
      computeExpirationPrice: computeSingleExpPriceAt,
      intendedEntryPrice,
      quantity,
      sideMult,
      missingIntrinsicMessage:
        'Expiration intrinsic value at Underlying Stop does not yield a positive loss; specify an explicit Frozen Loss ($) boundary.',
      missingBoundaryMessage:
        'Underlying Stop with objective selection criteria requires an explicit Frozen Loss ($) boundary so 1R is known.',
      conditions,
      results: stopRisks,
      errors,
    });

    if (parsedOptTarget && !isNegative(parsedOptTarget) && errors.every((e) => e.field !== 'optionTargetPrice')) {
      const reward = mul(mul(sub(parsedOptTarget, intendedEntryPrice), quantity), sideMult);
      if (isPositive(reward)) {
        targetRewards.push(reward);
        conditions.push({
          id: 'cond-target-o',
          role: 'Target',
          target: 'Option',
          direction: isShort ? 'AtOrBelow' : 'AtOrAbove',
          triggerPrice: ExactNumber.toJSON(parsedOptTarget),
          monetaryBasis: 'DirectPrice',
          frozenRewardDollars: ExactNumber.toJSON(reward),
        });
      }
    }

    appendUnderlyingCondition({
      role: 'Target',
      triggerPrice: parsedUndTarget,
      customBoundaryRaw: input.underlyingTargetRewardDollars ?? '',
      direction: underlyingBullish ? 'AtOrAbove' : 'AtOrBelow',
      hasTriggerFieldError: errors.some((e) => e.field === 'underlyingTargetPrice'),
      computeExpirationPrice: computeSingleExpPriceAt,
      intendedEntryPrice,
      quantity,
      sideMult,
      missingIntrinsicMessage:
        'Expiration intrinsic value at Underlying Target does not yield positive profit; widen Underlying Target or enter a Frozen Reward ($).',
      missingBoundaryMessage:
        'Underlying Target with objective selection criteria requires a Planned Reward ($) estimate.',
      conditions,
      results: targetRewards,
      errors,
    });
  }

  if (
    errors.length > 0 ||
    !quantity ||
    !intendedEntryPrice ||
    stopRisks.length === 0 ||
    targetRewards.length === 0
  ) {
    return { status: 'Rejected', errors };
  }

  const primaryStopCond = pickPrimaryCondition(conditions, 'Stop', 'Option');
  const primaryTargetCond = pickPrimaryCondition(conditions, 'Target', 'Option');

  return {
    status: 'Accepted',
    instrumentKind: 'Option',
    positionSide: meta.positionSide,
    multiplier: meta.multiplier,
    normalizedSymbol,
    quantity,
    intendedEntryPrice,
    stopPrice: ExactNumber.fromJSON(primaryStopCond.triggerPrice),
    targetPrice: ExactNumber.fromJSON(primaryTargetCond.triggerPrice),
    optionContract,
    selectionCriteria,
    ...(isShort ? {} : { exerciseIntent: input.exerciseIntent ?? 'NotAuthorizedInAdvance' }),
    conditions,
    baseline: finalizeOptionBaseline({
      quantity,
      multiplier: meta.multiplier,
      stopRisks,
      targetRewards,
    }),
  };
}
