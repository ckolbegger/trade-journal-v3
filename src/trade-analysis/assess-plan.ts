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
  type PositionSide,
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
  readonly expirationRule?: string;
  readonly strikeRule?: string;
  readonly exerciseIntent?: ExerciseIntent;
  // Dual OR conditions for options
  readonly optionStopPrice?: string;
  readonly underlyingStopPrice?: string;
  readonly underlyingStopLossDollars?: string;
  readonly optionTargetPrice?: string;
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
    | 'expirationRule'
    | 'strikeRule'
    | 'optionStopPrice'
    | 'underlyingStopPrice'
    | 'underlyingStopLossDollars'
    | 'optionTargetPrice'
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
    default:
      return [];
  }
}

export function assessTradePlan(input: TradePlanInput): AssessTradePlanResult {
  const errors: PlanFieldError[] = [];
  const roles = resolveRolesFromProductKey(input.strategyProductKey, input.strategyRoles);
  const singleRole = roles.length === 1 ? roles[0]! : null;
  const isSupportedShape =
    singleRole !== null &&
    ((singleRole.instrument === 'Stock' && singleRole.side === 'Long') ||
      (singleRole.instrument === 'Call' && singleRole.side === 'Long') ||
      (singleRole.instrument === 'Put' &&
        (singleRole.side === 'Long' || singleRole.side === 'Short')));
  if (!isSupportedShape) {
    return {
      status: 'Rejected',
      errors: [
        {
          field: 'symbol',
          message:
            'Unsupported strategy shape: only single-leg Long Stock, Long Call, Long Put, and Cash-Secured Put are supported.',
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
  const sideMult = fromInteger(isShort ? -100 : 100);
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
  const parsedUndStop = undStopRaw ? tryFromDecimalString(undStopRaw) : null;
  if (undStopRaw && (!parsedUndStop || !isPositive(parsedUndStop))) {
    errors.push({
      field: 'underlyingStopPrice',
      message: 'Underlying Stop price must be greater than zero.',
    });
  }

  const parsedUndTarget = undTargetRaw ? tryFromDecimalString(undTargetRaw) : null;
  if (undTargetRaw && (!parsedUndTarget || !isPositive(parsedUndTarget))) {
    errors.push({
      field: 'underlyingTargetPrice',
      message: 'Underlying Target price must be greater than zero.',
    });
  }

  if (parsedUndStop && parsedUndTarget) {
    if (underlyingBullish && cmp(parsedUndStop, parsedUndTarget) >= 0) {
      errors.push({
        field: 'underlyingTargetPrice',
        message: 'Underlying Target must be above Underlying Stop for bullish exposure.',
      });
    } else if (!underlyingBullish && cmp(parsedUndStop, parsedUndTarget) <= 0) {
      errors.push({
        field: 'underlyingTargetPrice',
        message: 'Underlying Target must be below Underlying Stop for Long Put.',
      });
    }
  }

  const conditions: PlanConditionRecord[] = [];
  const stopRisks: Rational[] = [];
  const targetRewards: Rational[] = [];

  if (quantity && intendedEntryPrice && quantity.den === 1n && isPositive(intendedEntryPrice)) {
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

    if (parsedUndStop && isPositive(parsedUndStop)) {
      const customLossRaw = (input.underlyingStopLossDollars ?? '').trim();
      const customLoss = customLossRaw ? tryFromDecimalString(customLossRaw) : null;
      if (customLossRaw && (!customLoss || !isPositive(customLoss))) {
        errors.push({
          field: 'underlyingStopLossDollars',
          message: 'Frozen loss boundary for Underlying Stop must be a positive dollar amount.',
        });
      } else if (customLoss && isPositive(customLoss)) {
        stopRisks.push(customLoss);
        conditions.push({
          id: 'cond-stop-u',
          role: 'Stop',
          target: 'Underlying',
          direction: underlyingBullish ? 'AtOrBelow' : 'AtOrAbove',
          triggerPrice: ExactNumber.toJSON(parsedUndStop),
          monetaryBasis: 'FrozenLossBoundary',
          frozenLossDollars: ExactNumber.toJSON(customLoss),
        });
      } else if (strikeRat && isPositive(strikeRat)) {
        const intrinsic = computeOptionIntrinsic(right, strikeRat, parsedUndStop);
        const pnlAtExpStop = mul(mul(sub(intrinsic, intendedEntryPrice), quantity), sideMult);
        const loss = sub(fromInteger(0), pnlAtExpStop);
        if (!isPositive(loss)) {
          errors.push({
            field: 'underlyingStopLossDollars',
            message:
              'Expiration intrinsic value at Underlying Stop does not yield a positive loss; specify an explicit Frozen Loss ($) boundary.',
          });
        } else {
          stopRisks.push(loss);
          conditions.push({
            id: 'cond-stop-u',
            role: 'Stop',
            target: 'Underlying',
            direction: underlyingBullish ? 'AtOrBelow' : 'AtOrAbove',
            triggerPrice: ExactNumber.toJSON(parsedUndStop),
            monetaryBasis: 'ExpirationIntrinsic',
            frozenLossDollars: ExactNumber.toJSON(loss),
          });
        }
      } else {
        errors.push({
          field: 'underlyingStopLossDollars',
          message:
            'Underlying Stop with objective selection criteria requires an explicit Frozen Loss ($) boundary so 1R is known.',
        });
      }
    }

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

    if (parsedUndTarget && isPositive(parsedUndTarget) && errors.every((e) => e.field !== 'underlyingTargetPrice')) {
      const customRewardRaw = (input.underlyingTargetRewardDollars ?? '').trim();
      const customReward = customRewardRaw ? tryFromDecimalString(customRewardRaw) : null;
      if (customRewardRaw && (!customReward || !isPositive(customReward))) {
        errors.push({
          field: 'underlyingTargetRewardDollars',
          message: 'Planned reward boundary for Underlying Target must be a positive dollar amount.',
        });
      } else if (customReward && isPositive(customReward)) {
        targetRewards.push(customReward);
        conditions.push({
          id: 'cond-target-u',
          role: 'Target',
          target: 'Underlying',
          direction: underlyingBullish ? 'AtOrAbove' : 'AtOrBelow',
          triggerPrice: ExactNumber.toJSON(parsedUndTarget),
          monetaryBasis: 'FrozenLossBoundary',
          frozenRewardDollars: ExactNumber.toJSON(customReward),
        });
      } else if (strikeRat && isPositive(strikeRat)) {
        const intrinsic = computeOptionIntrinsic(right, strikeRat, parsedUndTarget);
        const reward = mul(mul(sub(intrinsic, intendedEntryPrice), quantity), sideMult);
        if (!isPositive(reward)) {
          errors.push({
            field: 'underlyingTargetRewardDollars',
            message:
              'Expiration intrinsic value at Underlying Target does not yield positive profit; widen Underlying Target or enter a Frozen Reward ($).',
          });
        } else {
          targetRewards.push(reward);
          conditions.push({
            id: 'cond-target-u',
            role: 'Target',
            target: 'Underlying',
            direction: underlyingBullish ? 'AtOrAbove' : 'AtOrBelow',
            triggerPrice: ExactNumber.toJSON(parsedUndTarget),
            monetaryBasis: 'ExpirationIntrinsic',
            frozenRewardDollars: ExactNumber.toJSON(reward),
          });
        }
      } else {
        errors.push({
          field: 'underlyingTargetRewardDollars',
          message:
            'Underlying Target with objective selection criteria requires a Planned Reward ($) estimate.',
        });
      }
    }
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

  let originalPlannedRisk = stopRisks[0]!;
  for (const r of stopRisks.slice(1)) {
    if (cmp(r, originalPlannedRisk) < 0) originalPlannedRisk = r;
  }

  let originalPlannedReward = targetRewards[0]!;
  for (const r of targetRewards.slice(1)) {
    if (cmp(r, originalPlannedReward) < 0) originalPlannedReward = r;
  }

  const plannedRewardToRisk = div(originalPlannedReward, originalPlannedRisk);
  const totalUnitMult = mul(quantity, fromInteger(100));
  const riskPerShare = div(originalPlannedRisk, totalUnitMult);
  const rewardPerShare = div(originalPlannedReward, totalUnitMult);

  const primaryStopCond =
    conditions.find((c) => c.role === 'Stop' && c.target === 'Option') ??
    conditions.find((c) => c.role === 'Stop')!;
  const primaryTargetCond =
    conditions.find((c) => c.role === 'Target' && c.target === 'Option') ??
    conditions.find((c) => c.role === 'Target')!;

  return {
    status: 'Accepted',
    instrumentKind: 'Option',
    positionSide: meta.positionSide,
    multiplier: 100,
    normalizedSymbol,
    quantity,
    intendedEntryPrice,
    stopPrice: ExactNumber.fromJSON(primaryStopCond.triggerPrice),
    targetPrice: ExactNumber.fromJSON(primaryTargetCond.triggerPrice),
    optionContract,
    selectionCriteria,
    ...(isShort ? {} : { exerciseIntent: input.exerciseIntent ?? 'NotAuthorizedInAdvance' }),
    conditions,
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
