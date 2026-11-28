import type {
  ExecutionRecord,
  PlannedLegIntent,
  TradeLifecycleState,
} from '../persistence/idb';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  add,
  cmp,
  div,
  ExactNumber,
  fromInteger,
  isPositive,
  isZero,
  mul,
  sub,
  toDecimalString,
  toMoneyString,
  toRatioString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  computeOptionIntrinsic,
  formatOptionContractLabel,
  getStrategyShapeMeta,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';

export interface DerivedOpenLot {
  readonly executionId: string;
  readonly positionChangeId: string;
  readonly economicTime: string;
  readonly quantity: Rational;
  readonly quantityDisplay: string;
  readonly fillPrice: Rational;
  readonly fillPriceDisplay: string;
  readonly unconsumedOpeningFee: Rational;
  readonly unconsumedOpeningFeeDisplay: string;
  readonly plannedLegIntent: PlannedLegIntent;
}

export interface DerivedLotMatch {
  readonly openingExecutionId: string;
  readonly disposalExecutionId: string;
  readonly openedAtEconomicTime: string;
  readonly disposedAtEconomicTime: string;
  readonly matchedQuantity: Rational;
  readonly matchedQuantityDisplay: string;
  readonly openingPrice: Rational;
  readonly openingPriceDisplay: string;
  readonly disposalPrice: Rational;
  readonly disposalPriceDisplay: string;
  readonly allocatedOpeningFee: Rational;
  readonly allocatedDisposalFee: Rational;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
}

export interface FeeReconciliation {
  readonly incurredFees: Rational;
  readonly incurredFeesDisplay: string;
  readonly openingFeesIncurred: Rational;
  readonly openingFeesIncurredDisplay: string;
  readonly openingFeesAllocated: Rational;
  readonly openingFeesAllocatedDisplay: string;
  readonly openingFeesUnconsumed: Rational;
  readonly openingFeesUnconsumedDisplay: string;
  readonly disposalFeesIncurred: Rational;
  readonly disposalFeesIncurredDisplay: string;
  readonly disposalFeesAllocated: Rational;
  readonly disposalFeesAllocatedDisplay: string;
}

export type EntryExitScaling = 'SingleEntrySingleExit' | 'Scaled';

export type PlannedLegFulfillment =
  | 'NotEntered'
  | 'PartiallyFilled'
  | 'FilledAsPlanned'
  | 'FilledWithDeviation'
  | 'UnplannedExposure';

export interface DerivedDeviation {
  readonly kind: 'PlannedLegTerms' | 'EntrySize' | 'UnplannedExposure';
  readonly message: string;
}

export type OptionDispositionTiming =
  | { readonly status: 'NotApplicable' }
  | {
      readonly status: 'FullyDisposedPreExpiration' | 'SettledAtExpiration' | 'Mixed';
      readonly preExpirationQuantity: Rational;
      readonly expirationSettlementQuantity: Rational;
      readonly display: string;
    };

export interface EntryQualityMetrics {
  readonly averageEntryPrice: Rational;
  readonly averageEntryPriceDisplay: string;
  readonly slippagePerShare: Rational;
  readonly slippagePerShareDisplay: string;
  readonly actualInitialRisk: Rational;
  readonly actualInitialRiskDisplay: string;
  readonly actualInitialReward: Rational;
  readonly actualInitialRewardDisplay: string;
  readonly actualInitialRR: Rational | null;
  readonly actualInitialRRDisplay: string;
  readonly sizeVsPlannedRatio: Rational;
  readonly sizeVsPlannedDisplay: string;
}

export interface DerivedLongStockState {
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly multiplier: 1 | 100;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly derivedLifecycleState: TradeLifecycleState;
  readonly integrityDisagreement: boolean;
  readonly openLots: readonly DerivedOpenLot[];
  readonly lotMatches: readonly DerivedLotMatch[];
  readonly feeReconciliation: FeeReconciliation;
  readonly openShares: Rational;
  readonly openSharesDisplay: string;
  readonly totalSoldShares: Rational;
  readonly totalSoldSharesDisplay: string;
  readonly averageEntryPrice: Rational | null;
  readonly averageEntryPriceDisplay: string;
  readonly totalOpeningFees: Rational;
  readonly totalOpeningFeesDisplay: string;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly realizedR: Rational | null;
  readonly realizedRDisplay: string | null;
  readonly entryExitScaling: EntryExitScaling | null;
  readonly terminalDisposition: string | null;
  readonly optionDispositionTiming: OptionDispositionTiming;
  readonly oversold: boolean;
  readonly fulfillment: PlannedLegFulfillment;
  readonly entryQuality: EntryQualityMetrics | null;
  readonly deviations: readonly DerivedDeviation[];
}

export type DerivedTradeState = DerivedLongStockState;

function formatQty(rat: Rational): string {
  return rat.den === 1n ? rat.num.toString() : toDecimalString(rat, 4).replace(/\.?0+$/, '');
}

function formatUnit(count: Rational, singular: string, plural: string): string {
  return `${formatQty(count)} ${count.num === 1n && count.den === 1n ? singular : plural}`;
}

export function deriveTradePosition(input: {
  readonly storedLifecycleState: TradeLifecycleState;
  readonly plan: {
    readonly strategyProductKey?: string | null;
    readonly instrumentKind?: TradeInstrumentKind;
    readonly positionSide?: PositionSide;
    readonly multiplier?: 1 | 100;
    readonly optionContract?: OptionContractSpec | null;
    readonly plannedQuantity: SerializedRational;
    readonly intendedEntryPrice: SerializedRational;
    readonly stopPrice: SerializedRational;
    readonly targetPrice: SerializedRational;
    readonly planConditions?: readonly PlanConditionRecord[];
  };
  readonly originalPlannedRisk?: SerializedRational;
  readonly executions: readonly ExecutionRecord[];
  readonly calendar?: Pick<TradeAnalysisCalendar, 'getExchangeDateForInstant'>;
  readonly executionSessionDates?: ReadonlyMap<string, string>;
}): DerivedTradeState {
  const instrumentKind: TradeInstrumentKind =
    input.plan.instrumentKind ?? (input.plan.optionContract ? 'Option' : 'Stock');
  const positionSide: PositionSide =
    input.plan.positionSide ??
    (input.plan.strategyProductKey === 'cash-secured-put' ? 'Short' : 'Long');
  const multiplier: 1 | 100 = input.plan.multiplier ?? (instrumentKind === 'Option' ? 100 : 1);
  const openingSide: 'Buy' | 'Sell' = positionSide === 'Short' ? 'Sell' : 'Buy';
  const sideSign = positionSide === 'Short' ? -1n : 1n;
  const sideMultRat = fromInteger(BigInt(multiplier) * sideSign);
  const unitMeta = getStrategyShapeMeta({
    shape: {
      roles: [
        {
          instrument: instrumentKind === 'Stock' ? 'Stock' : (input.plan.optionContract?.right ?? 'Call'),
          side: positionSide,
        },
      ],
    },
  });

  const plannedQty = ExactNumber.fromJSON(input.plan.plannedQuantity);
  const intendedEntry = ExactNumber.fromJSON(input.plan.intendedEntryPrice);
  const stopPrice = ExactNumber.fromJSON(input.plan.stopPrice);
  const targetPrice = ExactNumber.fromJSON(input.plan.targetPrice);
  const oneR = input.originalPlannedRisk ? ExactNumber.fromJSON(input.originalPlannedRisk) : null;

  const sortedExecs = [...input.executions].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });

  const activeOptionContract: OptionContractSpec | null =
    instrumentKind === 'Option'
      ? (sortedExecs.find((ex) => ex.side === openingSide && ex.optionContract)?.optionContract ??
        input.plan.optionContract ??
        null)
      : null;

  interface MutableLot {
    executionId: string;
    positionChangeId: string;
    economicTime: string;
    remainingQty: Rational;
    fillPrice: Rational;
    remainingFee: Rational;
    plannedLegIntent: PlannedLegIntent;
  }

  const mutableLots: MutableLot[] = [];
  const lotMatches: DerivedLotMatch[] = [];

  let openExecCount = 0;
  let closeExecCount = 0;
  let totalOpenedQty = fromInteger(0);
  let totalOpeningCostBasis = fromInteger(0);
  let totalOpeningFees = fromInteger(0);
  let totalDisposedQty = fromInteger(0);
  let totalDisposalFees = fromInteger(0);
  let expirationSettlementQuantity = fromInteger(0);
  let openingFeesAllocated = fromInteger(0);
  let disposalFeesAllocated = fromInteger(0);
  let realizedPnl = fromInteger(0);
  let plannedIntentQty = fromInteger(0);
  let unplannedQty = fromInteger(0);
  let oversold = false;
  let mismatchedTermsContract: OptionContractSpec | null = null;

  for (const exec of sortedExecs) {
    const qty = ExactNumber.fromJSON(exec.quantity);
    const price = ExactNumber.fromJSON(exec.fillPrice);
    const fee = ExactNumber.fromJSON(exec.fee);

    if (exec.side === openingSide) {
      openExecCount += 1;
      mutableLots.push({
        executionId: exec.id,
        positionChangeId: exec.positionChangeId,
        economicTime: exec.economicTime,
        remainingQty: qty,
        fillPrice: price,
        remainingFee: fee,
        plannedLegIntent: exec.plannedLegIntent,
      });

      totalOpenedQty = add(totalOpenedQty, qty);
      totalOpeningCostBasis = add(totalOpeningCostBasis, mul(qty, price));
      totalOpeningFees = add(totalOpeningFees, fee);

      if (exec.plannedLegIntent === 'PlannedLeg') {
        plannedIntentQty = add(plannedIntentQty, qty);
        if (
          instrumentKind === 'Option' &&
          input.plan.optionContract &&
          exec.optionContract &&
          exec.optionContract.occKey !== input.plan.optionContract.occKey &&
          !mismatchedTermsContract
        ) {
          mismatchedTermsContract = exec.optionContract;
        }
      } else {
        unplannedQty = add(unplannedQty, qty);
      }
      continue;
    }

    // FIFO closing / buy-to-close matching
    closeExecCount += 1;
    totalDisposedQty = add(totalDisposedQty, qty);
    totalDisposalFees = add(totalDisposalFees, fee);
    if (instrumentKind === 'Option' && activeOptionContract) {
      const execSessionDate =
        input.executionSessionDates?.get(exec.id) ??
        input.calendar?.getExchangeDateForInstant(new Date(exec.economicTime));
      if (!execSessionDate) {
        throw new Error(
          'deriveTradePosition requires calendar or executionSessionDates to resolve Option disposition timing.',
        );
      }
      if (execSessionDate >= activeOptionContract.expirationDate) {
        expirationSettlementQuantity = add(expirationSettlementQuantity, qty);
      }
    }

    let closeRemaining = qty;
    for (const lot of mutableLots) {
      if (!isPositive(closeRemaining)) break;
      if (!isPositive(lot.remainingQty)) continue;

      const matchedQty =
        cmp(closeRemaining, lot.remainingQty) <= 0 ? closeRemaining : lot.remainingQty;
      const openFeeShare = mul(lot.remainingFee, div(matchedQty, lot.remainingQty));
      const dispFeeShare = isPositive(qty) ? mul(fee, div(matchedQty, qty)) : fromInteger(0);
      const grossPnl = mul(mul(sub(price, lot.fillPrice), matchedQty), sideMultRat);
      const matchNetPnl = sub(sub(grossPnl, openFeeShare), dispFeeShare);

      lotMatches.push({
        openingExecutionId: lot.executionId,
        disposalExecutionId: exec.id,
        openedAtEconomicTime: lot.economicTime,
        disposedAtEconomicTime: exec.economicTime,
        matchedQuantity: matchedQty,
        matchedQuantityDisplay: formatQty(matchedQty),
        openingPrice: lot.fillPrice,
        openingPriceDisplay: toMoneyString(lot.fillPrice),
        disposalPrice: price,
        disposalPriceDisplay: toMoneyString(price),
        allocatedOpeningFee: openFeeShare,
        allocatedDisposalFee: dispFeeShare,
        realizedPnl: matchNetPnl,
        realizedPnlDisplay: toMoneyString(matchNetPnl, true),
      });

      lot.remainingQty = sub(lot.remainingQty, matchedQty);
      lot.remainingFee = sub(lot.remainingFee, openFeeShare);
      closeRemaining = sub(closeRemaining, matchedQty);
      openingFeesAllocated = add(openingFeesAllocated, openFeeShare);
      disposalFeesAllocated = add(disposalFeesAllocated, dispFeeShare);
      realizedPnl = add(realizedPnl, matchNetPnl);
    }

    if (isPositive(closeRemaining)) {
      oversold = true;
    }
  }

  const openLots: DerivedOpenLot[] = [];
  let openShares = fromInteger(0);
  let openCostBasis = fromInteger(0);
  for (const lot of mutableLots) {
    if (!isPositive(lot.remainingQty)) continue;
    openLots.push({
      executionId: lot.executionId,
      positionChangeId: lot.positionChangeId,
      economicTime: lot.economicTime,
      quantity: lot.remainingQty,
      quantityDisplay: formatQty(lot.remainingQty),
      fillPrice: lot.fillPrice,
      fillPriceDisplay: toMoneyString(lot.fillPrice),
      unconsumedOpeningFee: lot.remainingFee,
      unconsumedOpeningFeeDisplay: toMoneyString(lot.remainingFee),
      plannedLegIntent: lot.plannedLegIntent,
    });
    openShares = add(openShares, lot.remainingQty);
    openCostBasis = add(openCostBasis, mul(lot.remainingQty, lot.fillPrice));
  }

  const hasOpenPosition = isPositive(openShares);
  const hasAnyOpenExec = isPositive(totalOpenedQty);
  let derivedLifecycleState: TradeLifecycleState;
  if (!hasAnyOpenExec && !isPositive(totalDisposedQty)) {
    derivedLifecycleState = 'Planned';
  } else if (hasOpenPosition || oversold) {
    derivedLifecycleState = 'Open';
  } else {
    derivedLifecycleState = 'Closed';
  }
  const integrityDisagreement = input.storedLifecycleState !== derivedLifecycleState;

  const deviations: DerivedDeviation[] = [];
  if (mismatchedTermsContract && input.plan.optionContract) {
    deviations.push({
      kind: 'PlannedLegTerms',
      message: `Filled ${formatOptionContractLabel(mismatchedTermsContract)} instead of planned ${formatOptionContractLabel(input.plan.optionContract)}.`,
    });
  }
  if (cmp(plannedIntentQty, plannedQty) > 0) {
    deviations.push({
      kind: 'EntrySize',
      message: `Entered ${formatQty(plannedIntentQty)} planned-leg ${unitMeta.unitPlural} vs ${formatQty(plannedQty)} planned.`,
    });
  }
  if (isPositive(unplannedQty)) {
    deviations.push({
      kind: 'UnplannedExposure',
      message: `Recorded ${formatQty(unplannedQty)} ${unitMeta.unitPlural} marked Explicitly Unplanned.`,
    });
  }

  let fulfillment: PlannedLegFulfillment;
  if (!hasAnyOpenExec) {
    fulfillment = 'NotEntered';
  } else if (isPositive(unplannedQty)) {
    fulfillment = 'UnplannedExposure';
  } else if (mismatchedTermsContract) {
    fulfillment = 'FilledWithDeviation';
  } else {
    const sizeCmp = cmp(plannedIntentQty, plannedQty);
    if (sizeCmp < 0) {
      fulfillment = 'PartiallyFilled';
    } else if (sizeCmp === 0) {
      fulfillment = 'FilledAsPlanned';
    } else {
      fulfillment = 'FilledWithDeviation';
    }
  }

  const averageEntryPrice = hasOpenPosition ? div(openCostBasis, openShares) : null;

  let entryQuality: EntryQualityMetrics | null = null;
  if (hasAnyOpenExec) {
    const avgEntry = div(totalOpeningCostBasis, totalOpenedQty);
    const slippagePerShare = sub(avgEntry, intendedEntry);

    let actualInitialRisk: Rational;
    let actualInitialReward: Rational;
    if (input.plan.planConditions && input.plan.planConditions.length > 0 && instrumentKind === 'Option') {
      const stopRisks: Rational[] = [];
      const targetRewards: Rational[] = [];
      for (const c of input.plan.planConditions) {
        const trigger = ExactNumber.fromJSON(c.triggerPrice);
        if (c.role === 'Stop') {
          let loss: Rational | null = null;
          if (c.target === 'Option') {
            loss = sub(fromInteger(0), mul(mul(sub(trigger, avgEntry), totalOpenedQty), sideMultRat));
          } else if (c.monetaryBasis === 'ExpirationIntrinsic' && activeOptionContract) {
            const intr = computeOptionIntrinsic(
              activeOptionContract.right,
              ExactNumber.fromJSON(activeOptionContract.strike),
              trigger,
            );
            loss = sub(fromInteger(0), mul(mul(sub(intr, avgEntry), totalOpenedQty), sideMultRat));
          } else if (c.frozenLossDollars) {
            loss = mul(ExactNumber.fromJSON(c.frozenLossDollars), div(totalOpenedQty, plannedQty));
          }
          if (loss) stopRisks.push(add(loss, totalOpeningFees));
        } else {
          let reward: Rational | null = null;
          if (c.target === 'Option') {
            reward = mul(mul(sub(trigger, avgEntry), totalOpenedQty), sideMultRat);
          } else if (c.monetaryBasis === 'ExpirationIntrinsic' && activeOptionContract) {
            const intr = computeOptionIntrinsic(
              activeOptionContract.right,
              ExactNumber.fromJSON(activeOptionContract.strike),
              trigger,
            );
            reward = mul(mul(sub(intr, avgEntry), totalOpenedQty), sideMultRat);
          } else if (c.frozenRewardDollars) {
            reward = mul(ExactNumber.fromJSON(c.frozenRewardDollars), div(totalOpenedQty, plannedQty));
          }
          if (reward) targetRewards.push(sub(reward, totalOpeningFees));
        }
      }
      actualInitialRisk =
        stopRisks.length > 0
          ? stopRisks.reduce((min, v) => (cmp(v, min) < 0 ? v : min), stopRisks[0]!)
          : totalOpeningFees;
      actualInitialReward =
        targetRewards.length > 0
          ? targetRewards.reduce((min, v) => (cmp(v, min) < 0 ? v : min), targetRewards[0]!)
          : sub(fromInteger(0), totalOpeningFees);
    } else if (instrumentKind === 'Stock') {
      actualInitialRisk = add(
        mul(mul(sub(avgEntry, stopPrice), totalOpenedQty), sideMultRat),
        totalOpeningFees,
      );
      actualInitialReward = sub(
        mul(mul(sub(targetPrice, avgEntry), totalOpenedQty), sideMultRat),
        totalOpeningFees,
      );
    } else {
      const optStopRisk = oneR
        ? mul(oneR, div(totalOpenedQty, plannedQty))
        : fromInteger(0);
      actualInitialRisk = add(optStopRisk, totalOpeningFees);
      actualInitialReward = sub(
        mul(mul(sub(targetPrice, avgEntry), totalOpenedQty), sideMultRat),
        totalOpeningFees,
      );
    }

    const actualInitialRR = isPositive(actualInitialRisk)
      ? div(actualInitialReward, actualInitialRisk)
      : null;
    const sizeVsPlannedRatio = div(totalOpenedQty, plannedQty);
    const pct = mul(sizeVsPlannedRatio, fromInteger(100));

    entryQuality = {
      averageEntryPrice: avgEntry,
      averageEntryPriceDisplay: toMoneyString(avgEntry),
      slippagePerShare,
      slippagePerShareDisplay: toMoneyString(slippagePerShare, true),
      actualInitialRisk,
      actualInitialRiskDisplay: toMoneyString(actualInitialRisk),
      actualInitialReward,
      actualInitialRewardDisplay: toMoneyString(actualInitialReward),
      actualInitialRR,
      actualInitialRRDisplay: actualInitialRR ? toRatioString(actualInitialRR) : 'Unavailable',
      sizeVsPlannedRatio,
      sizeVsPlannedDisplay: `${toDecimalString(pct, 0)}% (${formatQty(totalOpenedQty)} / ${formatQty(plannedQty)})`,
    };
  }

  const incurredFees = add(totalOpeningFees, totalDisposalFees);
  const openingFeesUnconsumed = sub(totalOpeningFees, openingFeesAllocated);
  const feeReconciliation: FeeReconciliation = {
    incurredFees,
    incurredFeesDisplay: toMoneyString(incurredFees),
    openingFeesIncurred: totalOpeningFees,
    openingFeesIncurredDisplay: toMoneyString(totalOpeningFees),
    openingFeesAllocated,
    openingFeesAllocatedDisplay: toMoneyString(openingFeesAllocated),
    openingFeesUnconsumed,
    openingFeesUnconsumedDisplay: toMoneyString(openingFeesUnconsumed),
    disposalFeesIncurred: totalDisposalFees,
    disposalFeesIncurredDisplay: toMoneyString(totalDisposalFees),
    disposalFeesAllocated,
    disposalFeesAllocatedDisplay: toMoneyString(disposalFeesAllocated),
  };

  const realizedR = oneR && isPositive(oneR) ? div(realizedPnl, oneR) : null;
  const entryExitScaling: EntryExitScaling | null =
    derivedLifecycleState === 'Closed'
      ? openExecCount === 1 && closeExecCount === 1
        ? 'SingleEntrySingleExit'
        : 'Scaled'
      : null;

  let terminalDisposition: string | null = null;
  if (derivedLifecycleState === 'Closed') {
    const mechanism = positionSide === 'Short' ? 'buy-back' : 'sale';
    terminalDisposition = `Closed via ${mechanism} of ${formatUnit(totalDisposedQty, unitMeta.unitSingular, unitMeta.unitPlural)}`;
  }

  const preExpirationQty = sub(totalDisposedQty, expirationSettlementQuantity);
  const optionDispositionTiming: OptionDispositionTiming =
    instrumentKind === 'Option' && derivedLifecycleState === 'Closed'
      ? isZero(expirationSettlementQuantity)
        ? {
            status: 'FullyDisposedPreExpiration',
            preExpirationQuantity: totalDisposedQty,
            expirationSettlementQuantity: fromInteger(0),
            display: `Fully disposed before expiration: ${formatQty(totalDisposedQty)} before expiration, 0 at expiration`,
          }
        : isZero(preExpirationQty)
          ? {
              status: 'SettledAtExpiration',
              preExpirationQuantity: fromInteger(0),
              expirationSettlementQuantity,
              display: `Settled at expiration: 0 before expiration, ${formatQty(expirationSettlementQuantity)} at expiration`,
            }
          : {
              status: 'Mixed',
              preExpirationQuantity: preExpirationQty,
              expirationSettlementQuantity,
              display: `Mixed disposition: ${formatQty(preExpirationQty)} before expiration, ${formatQty(expirationSettlementQuantity)} at expiration`,
            }
      : { status: 'NotApplicable' };

  return {
    instrumentKind,
    positionSide,
    multiplier,
    activeOptionContract,
    derivedLifecycleState,
    integrityDisagreement,
    openLots,
    lotMatches,
    feeReconciliation,
    openShares,
    openSharesDisplay: formatQty(openShares),
    totalSoldShares: totalDisposedQty,
    totalSoldSharesDisplay: formatQty(totalDisposedQty),
    averageEntryPrice,
    averageEntryPriceDisplay: averageEntryPrice ? toMoneyString(averageEntryPrice) : '—',
    totalOpeningFees,
    totalOpeningFeesDisplay: toMoneyString(totalOpeningFees),
    realizedPnl,
    realizedPnlDisplay: toMoneyString(realizedPnl, true),
    realizedR,
    realizedRDisplay: realizedR ? toRatioString(realizedR, true) : null,
    entryExitScaling,
    terminalDisposition,
    optionDispositionTiming,
    oversold,
    fulfillment,
    entryQuality,
    deviations,
  };
}

export function deriveTradePositionAsOfSession(
  input: Parameters<typeof deriveTradePosition>[0] & {
    readonly asOfSessionDate: string;
    readonly calendar: Pick<TradeAnalysisCalendar, 'getExchangeDateForInstant'>;
  },
): DerivedTradeState {
  const filteredExecs = input.executions.filter(
    (ex) => input.calendar.getExchangeDateForInstant(new Date(ex.economicTime)) <= input.asOfSessionDate,
  );
  const derived = deriveTradePosition({
    ...input,
    storedLifecycleState: filteredExecs.length > 0 ? 'Open' : 'Planned',
    executions: filteredExecs,
    calendar: input.calendar,
  });
  return {
    ...derived,
    integrityDisagreement: false,
  };
}
