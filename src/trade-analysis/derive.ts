import type {
  ExecutionRecord,
  PlannedLegIntent,
  TradeLifecycleState,
} from '../shared/domain-records';
import type { TradeAnalysisCalendar } from './calendar-port';
import {
  add,
  cmp,
  div,
  ExactNumber,
  formatQuantityString,
  fromInteger,
  isPositive,
  isZero,
  mul,
  neg,
  sub,
  toDecimalString,
  toMoneyString,
  toRatioString,
  type Rational,
  type SerializedRational,
} from '../shared/exact-number';
import {
  formatOptionContractLabel,
  getStrategyShapeMeta,
  type ObjectiveSelectionCriteria,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PlannedLegMismatchField,
  type PlannedLegRecord,
  type PositionSide,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../shared/instrument';
import {
  computeConditionBoundaryTotalPnl,
  type OpenLegConditionInput,
} from './conditions';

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
  readonly optionContract?: OptionContractSpec;
  readonly positionSide?: PositionSide;
  readonly plannedLegId?: string;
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
  readonly optionContract?: OptionContractSpec;
  readonly positionSide?: PositionSide;
  readonly plannedLegId?: string;
}

export interface DerivedLegState {
  readonly legKey: string;
  readonly optionContract: OptionContractSpec;
  readonly positionSide: PositionSide;
  readonly plannedLegId: string | null;
  readonly openQuantity: Rational;
  readonly openQuantityDisplay: string;
  readonly totalOpenedQuantity: Rational;
  readonly totalDisposedQuantity: Rational;
  readonly averageOpenEntryPrice: Rational | null;
  readonly averageOpenEntryPriceDisplay: string;
  readonly realizedPnl: Rational;
  readonly realizedPnlDisplay: string;
  readonly unconsumedOpeningFees: Rational;
}

export interface DerivedExcessLeg {
  readonly legKey: string;
  readonly optionContract: OptionContractSpec;
  readonly positionSide: PositionSide;
  readonly excessQuantity: Rational;
  readonly excessQuantityDisplay: string;
}

export interface DerivedPlannedLegFulfillment {
  readonly plannedLegId: string;
  readonly roleLabel: string;
  readonly plannedContract: OptionContractSpec | null;
  readonly plannedSide: PositionSide;
  readonly plannedQuantity: Rational;
  readonly servedQuantity: Rational;
  readonly status: PlannedLegFulfillment;
  readonly mismatchedFields: readonly PlannedLegMismatchField[];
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
  | 'Unfilled'
  | 'PartiallyFilled'
  | 'FilledAsPlanned'
  | 'FilledWithDeviation'
  | 'UnplannedExposure'
  | 'NotVerifiable';

export interface DerivedDeviation {
  readonly kind: 'PlannedLegTerms' | 'EntrySize' | 'UnplannedExposure';
  readonly message: string;
  readonly plannedLegId?: string;
  readonly mismatchedFields?: readonly PlannedLegMismatchField[];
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

export interface DerivedTradeState {
  readonly isMultiLeg: boolean;
  readonly structureCashflow: StructureCashflow | null;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly multiplier: 1 | 100;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly activeOptionContracts: readonly OptionContractSpec[];
  readonly derivedLifecycleState: TradeLifecycleState;
  readonly integrityDisagreement: boolean;
  readonly openLots: readonly DerivedOpenLot[];
  readonly lotMatches: readonly DerivedLotMatch[];
  readonly legs: readonly DerivedLegState[];
  readonly matchedSpreadQuantity: Rational;
  readonly matchedSpreadQuantityDisplay: string;
  readonly excessLeg: DerivedExcessLeg | null;
  readonly openNetSpreadBasis: Rational | null;
  readonly plannedLegFulfillment: readonly DerivedPlannedLegFulfillment[];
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

function formatUnit(count: Rational, singular: string, plural: string): string {
  return `${formatQuantityString(count)} ${count.num === 1n && count.den === 1n ? singular : plural}`;
}

function diffContractFields(
  actual: OptionContractSpec,
  planned: OptionContractSpec,
  actualSide?: PositionSide,
  plannedSide?: PositionSide,
): readonly PlannedLegMismatchField[] {
  const fields: PlannedLegMismatchField[] = [];
  if (actual.underlyingSymbol !== planned.underlyingSymbol) fields.push('underlying');
  if (actual.expirationDate !== planned.expirationDate) fields.push('expirationDate');
  if (cmp(ExactNumber.fromJSON(actual.strike), ExactNumber.fromJSON(planned.strike)) !== 0) {
    fields.push('strike');
  }
  if (actual.right !== planned.right) fields.push('right');
  if (actualSide && plannedSide && actualSide !== plannedSide) fields.push('side');
  return fields.sort();
}

function buildFeeReconciliation(params: {
  readonly totalOpeningFees: Rational;
  readonly openingFeesAllocated: Rational;
  readonly totalDisposalFees: Rational;
  readonly disposalFeesAllocated: Rational;
}): FeeReconciliation {
  const incurredFees = add(params.totalOpeningFees, params.totalDisposalFees);
  const openingFeesUnconsumed = sub(params.totalOpeningFees, params.openingFeesAllocated);
  return {
    incurredFees,
    incurredFeesDisplay: toMoneyString(incurredFees),
    openingFeesIncurred: params.totalOpeningFees,
    openingFeesIncurredDisplay: toMoneyString(params.totalOpeningFees),
    openingFeesAllocated: params.openingFeesAllocated,
    openingFeesAllocatedDisplay: toMoneyString(params.openingFeesAllocated),
    openingFeesUnconsumed,
    openingFeesUnconsumedDisplay: toMoneyString(openingFeesUnconsumed),
    disposalFeesIncurred: params.totalDisposalFees,
    disposalFeesIncurredDisplay: toMoneyString(params.totalDisposalFees),
    disposalFeesAllocated: params.disposalFeesAllocated,
    disposalFeesAllocatedDisplay: toMoneyString(params.disposalFeesAllocated),
  };
}

function buildOptionDispositionTiming(params: {
  readonly instrumentKind: TradeInstrumentKind;
  readonly derivedLifecycleState: TradeLifecycleState;
  readonly totalDisposedQty: Rational;
  readonly expirationSettlementQuantity: Rational;
}): OptionDispositionTiming {
  if (params.instrumentKind !== 'Option' || params.derivedLifecycleState !== 'Closed') {
    return { status: 'NotApplicable' };
  }
  const preExpirationQty = sub(params.totalDisposedQty, params.expirationSettlementQuantity);
  if (isZero(params.expirationSettlementQuantity)) {
    return {
      status: 'FullyDisposedPreExpiration',
      preExpirationQuantity: params.totalDisposedQty,
      expirationSettlementQuantity: fromInteger(0),
      display: `Fully disposed before expiration: ${formatQuantityString(params.totalDisposedQty)} before expiration, 0 at expiration`,
    };
  }
  if (isZero(preExpirationQty)) {
    return {
      status: 'SettledAtExpiration',
      preExpirationQuantity: fromInteger(0),
      expirationSettlementQuantity: params.expirationSettlementQuantity,
      display: `Settled at expiration: 0 before expiration, ${formatQuantityString(params.expirationSettlementQuantity)} at expiration`,
    };
  }
  return {
    status: 'Mixed',
    preExpirationQuantity: preExpirationQty,
    expirationSettlementQuantity: params.expirationSettlementQuantity,
    display: `Mixed disposition: ${formatQuantityString(preExpirationQty)} before expiration, ${formatQuantityString(params.expirationSettlementQuantity)} at expiration`,
  };
}

function resolveEntryExitScaling(
  derivedLifecycleState: TradeLifecycleState,
  openPcCount: number,
  closePcCount: number,
): EntryExitScaling | null {
  if (derivedLifecycleState !== 'Closed') return null;
  return openPcCount === 1 && closePcCount === 1 ? 'SingleEntrySingleExit' : 'Scaled';
}

function execSideToPositionSide(side: 'Buy' | 'Sell'): PositionSide {
  return side === 'Sell' ? 'Short' : 'Long';
}

function sortExecutionsChronologically(executions: readonly ExecutionRecord[]): ExecutionRecord[] {
  return [...executions].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });
}

function resolveExecutionSessionDate(params: {
  readonly exec: ExecutionRecord;
  readonly calendar?: Pick<TradeAnalysisCalendar, 'getExchangeDateForInstant'>;
  readonly executionSessionDates?: ReadonlyMap<string, string>;
}): string {
  const execSessionDate =
    params.executionSessionDates?.get(params.exec.id) ??
    params.calendar?.getExchangeDateForInstant(new Date(params.exec.economicTime));
  if (!execSessionDate) {
    throw new Error(
      'deriveTradePosition requires calendar or executionSessionDates to resolve Option disposition timing.',
    );
  }
  return execSessionDate;
}

export interface DeriveTradePositionInput {
  readonly storedLifecycleState: TradeLifecycleState;
  readonly plan: {
    readonly strategyProductKey?: string | null;
    readonly instrumentKind?: TradeInstrumentKind;
    readonly positionSide?: PositionSide;
    readonly multiplier?: 1 | 100;
    readonly optionContract?: OptionContractSpec | null;
    readonly selectionCriteria?: ObjectiveSelectionCriteria | null;
    readonly plannedLegs?: readonly PlannedLegRecord[];
    readonly structureCashflow?: StructureCashflow | null;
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
}

export function deriveTradePosition(input: DeriveTradePositionInput): DerivedTradeState {
  const shapeMeta = getStrategyShapeMeta({ productKey: input.plan.strategyProductKey });
  if ((input.plan.plannedLegs?.length ?? 0) > 1 || shapeMeta.isMultiLeg) {
    return deriveMultiLegTradePosition(input, shapeMeta);
  }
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

  const sortedExecs = sortExecutionsChronologically(input.executions);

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
  const openPositionChangeIds = new Set<string>();
  const closePositionChangeIds = new Set<string>();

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
  const mismatchedFieldSet = new Set<PlannedLegMismatchField>();

  for (const exec of sortedExecs) {
    const qty = ExactNumber.fromJSON(exec.quantity);
    const price = ExactNumber.fromJSON(exec.fillPrice);
    const fee = ExactNumber.fromJSON(exec.fee);

    if (exec.side === openingSide) {
      openPositionChangeIds.add(exec.positionChangeId);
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
          exec.optionContract.occKey !== input.plan.optionContract.occKey
        ) {
          mismatchedTermsContract = mismatchedTermsContract ?? exec.optionContract;
          for (const field of diffContractFields(exec.optionContract, input.plan.optionContract)) {
            mismatchedFieldSet.add(field);
          }
        }
      } else {
        unplannedQty = add(unplannedQty, qty);
      }
      continue;
    }

    // FIFO closing / buy-to-close matching
    closePositionChangeIds.add(exec.positionChangeId);
    totalDisposedQty = add(totalDisposedQty, qty);
    totalDisposalFees = add(totalDisposalFees, fee);
    if (instrumentKind === 'Option' && activeOptionContract) {
      const execSessionDate = resolveExecutionSessionDate({
        exec,
        calendar: input.calendar,
        executionSessionDates: input.executionSessionDates,
      });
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
      const dispFeeShare = mul(fee, div(matchedQty, qty));
      const grossPnl = mul(mul(sub(price, lot.fillPrice), matchedQty), sideMultRat);
      const matchNetPnl = sub(sub(grossPnl, openFeeShare), dispFeeShare);

      lotMatches.push({
        openingExecutionId: lot.executionId,
        disposalExecutionId: exec.id,
        openedAtEconomicTime: lot.economicTime,
        disposedAtEconomicTime: exec.economicTime,
        matchedQuantity: matchedQty,
        matchedQuantityDisplay: formatQuantityString(matchedQty),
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
      quantityDisplay: formatQuantityString(lot.remainingQty),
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
      mismatchedFields: [...mismatchedFieldSet].sort(),
    });
  }
  if (cmp(plannedIntentQty, plannedQty) > 0) {
    deviations.push({
      kind: 'EntrySize',
      message: `Entered ${formatQuantityString(plannedIntentQty)} planned-leg ${unitMeta.unitPlural} vs ${formatQuantityString(plannedQty)} planned.`,
    });
  }
  if (isPositive(unplannedQty)) {
    deviations.push({
      kind: 'UnplannedExposure',
      message: `Recorded ${formatQuantityString(unplannedQty)} ${unitMeta.unitPlural} marked Explicitly Unplanned.`,
    });
  }

  const isLegacyCriteriaOption =
    instrumentKind === 'Option' &&
    !input.plan.optionContract &&
    Boolean(input.plan.selectionCriteria);

  let fulfillment: PlannedLegFulfillment;
  if (!hasAnyOpenExec) {
    fulfillment = 'NotEntered';
  } else if (isPositive(unplannedQty)) {
    fulfillment = 'UnplannedExposure';
  } else if (isLegacyCriteriaOption) {
    fulfillment = 'NotVerifiable';
  } else if (mismatchedTermsContract) {
    fulfillment = 'FilledWithDeviation';
  } else if (cmp(plannedIntentQty, plannedQty) < 0) {
    fulfillment = 'PartiallyFilled';
  } else {
    fulfillment = 'FilledAsPlanned';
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
        const atBoundaryTotal = computeConditionBoundaryTotalPnl({
          cond: c,
          realizedPnl: fromInteger(0),
          avgEntry,
          openQty: totalOpenedQty,
          plannedQty,
          unconsumedFee: totalOpeningFees,
          sideMult: sideMultRat,
          contract: activeOptionContract,
        });
        if (atBoundaryTotal === null) continue;
        if (c.role === 'Stop') {
          stopRisks.push(neg(atBoundaryTotal));
        } else {
          targetRewards.push(atBoundaryTotal);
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
      sizeVsPlannedDisplay: `${toDecimalString(pct, 0)}% (${formatQuantityString(totalOpenedQty)} / ${formatQuantityString(plannedQty)})`,
    };
  }

  const feeReconciliation = buildFeeReconciliation({
    totalOpeningFees,
    openingFeesAllocated,
    totalDisposalFees,
    disposalFeesAllocated,
  });

  const realizedR = oneR && isPositive(oneR) ? div(realizedPnl, oneR) : null;
  const entryExitScaling = resolveEntryExitScaling(
    derivedLifecycleState,
    openPositionChangeIds.size,
    closePositionChangeIds.size,
  );

  let terminalDisposition: string | null = null;
  if (derivedLifecycleState === 'Closed') {
    const mechanism = positionSide === 'Short' ? 'buy-back' : 'sale';
    terminalDisposition = `Closed via ${mechanism} of ${formatUnit(totalDisposedQty, unitMeta.unitSingular, unitMeta.unitPlural)}`;
  }

  const optionDispositionTiming = buildOptionDispositionTiming({
    instrumentKind,
    derivedLifecycleState,
    totalDisposedQty,
    expirationSettlementQuantity,
  });

  return {
    isMultiLeg: false,
    structureCashflow: null,
    instrumentKind,
    positionSide,
    multiplier,
    activeOptionContract,
    activeOptionContracts: activeOptionContract ? [activeOptionContract] : [],
    derivedLifecycleState,
    integrityDisagreement,
    openLots,
    lotMatches,
    legs: [],
    matchedSpreadQuantity: fromInteger(0),
    matchedSpreadQuantityDisplay: '0',
    excessLeg: null,
    openNetSpreadBasis: null,
    plannedLegFulfillment: [],
    feeReconciliation,
    openShares,
    openSharesDisplay: formatQuantityString(openShares),
    totalSoldShares: totalDisposedQty,
    totalSoldSharesDisplay: formatQuantityString(totalDisposedQty),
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

function deriveMultiLegTradePosition(
  input: DeriveTradePositionInput,
  shapeMeta: ReturnType<typeof getStrategyShapeMeta>,
): DerivedTradeState {
  const structureCashflow: StructureCashflow =
    input.plan.structureCashflow ?? shapeMeta.structureCashflow ?? 'Debit';
  const positionSide: PositionSide = input.plan.positionSide ?? shapeMeta.positionSide;
  const multiplier: 1 | 100 =
    input.plan.multiplier ?? (shapeMeta.isMultiLeg ? shapeMeta.multiplier : 100);
  const plannedLegs = input.plan.plannedLegs ?? [];
  const plannedLegById = new Map(plannedLegs.map((l) => [l.id, l]));

  const plannedQty = ExactNumber.fromJSON(input.plan.plannedQuantity);
  const intendedEntry = ExactNumber.fromJSON(input.plan.intendedEntryPrice);
  const oneR = input.originalPlannedRisk ? ExactNumber.fromJSON(input.originalPlannedRisk) : null;

  const sortedExecs = sortExecutionsChronologically(input.executions);

  interface MutableLegLot {
    executionId: string;
    positionChangeId: string;
    economicTime: string;
    remainingQty: Rational;
    fillPrice: Rational;
    remainingFee: Rational;
    plannedLegIntent: PlannedLegIntent;
    optionContract: OptionContractSpec;
    positionSide: PositionSide;
    plannedLegId: string | undefined;
  }

  interface MutableLegQueue {
    legKey: string;
    optionContract: OptionContractSpec;
    positionSide: PositionSide;
    plannedLegId: string | null;
    lots: MutableLegLot[];
    totalOpenedQty: Rational;
    totalDisposedQty: Rational;
    realizedPnl: Rational;
    preReductionQty: Rational;
    preReductionCostBasis: Rational;
  }

  const legQueues = new Map<string, MutableLegQueue>();
  const lotMatches: DerivedLotMatch[] = [];
  const openPositionChangeIds = new Set<string>();
  const closePositionChangeIds = new Set<string>();

  const servedQtyByPlannedLegId = new Map<string, Rational>();
  const mismatchedFieldsByPlannedLegId = new Map<string, Set<PlannedLegMismatchField>>();
  const mismatchedContractByPlannedLegId = new Map<string, OptionContractSpec>();

  let totalOpenedQty = fromInteger(0);
  let totalOpeningFees = fromInteger(0);
  let totalDisposedQty = fromInteger(0);
  let totalDisposalFees = fromInteger(0);
  let expirationSettlementQuantity = fromInteger(0);
  let openingFeesAllocated = fromInteger(0);
  let disposalFeesAllocated = fromInteger(0);
  let realizedPnl = fromInteger(0);
  let unplannedQty = fromInteger(0);
  let oversold = false;
  let hasReduced = false;
  let preReductionFees = fromInteger(0);

  function resolveMatchedPlannedLeg(
    exec: ExecutionRecord,
    execContract: OptionContractSpec,
  ): PlannedLegRecord | undefined {
    if (exec.plannedLegId) {
      return plannedLegById.get(exec.plannedLegId);
    }
    // Fall back to exact contract match first, then side match when historical/unlinked PlannedLeg omits plannedLegId.
    const exactContractMatch = plannedLegs.find(
      (l) => l.optionContract?.occKey === execContract.occKey,
    );
    if (exactContractMatch) return exactContractMatch;
    const sameSide = execSideToPositionSide(exec.side);
    return plannedLegs.find((l) => l.side === sameSide);
  }

  for (const exec of sortedExecs) {
    const qty = ExactNumber.fromJSON(exec.quantity);
    const price = ExactNumber.fromJSON(exec.fillPrice);
    const fee = ExactNumber.fromJSON(exec.fee);
    const explicitPlannedLeg = exec.plannedLegId ? plannedLegById.get(exec.plannedLegId) : undefined;
    const execContract =
      exec.optionContract ?? explicitPlannedLeg?.optionContract ?? input.plan.optionContract ?? null;
    if (!execContract) {
      throw new Error('deriveTradePosition requires optionContract on multi-leg executions.');
    }

    const sameSide = execSideToPositionSide(exec.side);
    const oppositeSide: PositionSide = exec.side === 'Sell' ? 'Long' : 'Short';

    let legSide: PositionSide;
    let isOpening: boolean;
    if (explicitPlannedLeg && exec.plannedLegIntent === 'PlannedLeg') {
      legSide = explicitPlannedLeg.side;
      const legOpenSide: 'Buy' | 'Sell' = legSide === 'Short' ? 'Sell' : 'Buy';
      isOpening = exec.side === legOpenSide;
    } else {
      // Without an explicit plannedLegId, an opposite-side execution closes any previously opened queue for that contract.
      const oppKey = `${execContract.occKey}::${oppositeSide}`;
      if (legQueues.has(oppKey)) {
        legSide = oppositeSide;
        isOpening = false;
      } else {
        legSide = sameSide;
        isOpening = true;
      }
    }

    const legKey = `${execContract.occKey}::${legSide}`;
    let queue = legQueues.get(legKey);

    if (isOpening) {
      openPositionChangeIds.add(exec.positionChangeId);
      if (!queue) {
        queue = {
          legKey,
          optionContract: execContract,
          positionSide: legSide,
          plannedLegId: exec.plannedLegId ?? null,
          lots: [],
          totalOpenedQty: fromInteger(0),
          totalDisposedQty: fromInteger(0),
          realizedPnl: fromInteger(0),
          preReductionQty: fromInteger(0),
          preReductionCostBasis: fromInteger(0),
        };
        legQueues.set(legKey, queue);
      } else if (!queue.plannedLegId && exec.plannedLegId) {
        queue.plannedLegId = exec.plannedLegId;
      }

      queue.lots.push({
        executionId: exec.id,
        positionChangeId: exec.positionChangeId,
        economicTime: exec.economicTime,
        remainingQty: qty,
        fillPrice: price,
        remainingFee: fee,
        plannedLegIntent: exec.plannedLegIntent,
        optionContract: execContract,
        positionSide: legSide,
        plannedLegId: exec.plannedLegId ?? queue.plannedLegId ?? undefined,
      });

      queue.totalOpenedQty = add(queue.totalOpenedQty, qty);
      totalOpenedQty = add(totalOpenedQty, qty);
      totalOpeningFees = add(totalOpeningFees, fee);

      // Anchor Entry Quality at the Entry Resolution Point strictly before the first closing execution.
      if (!hasReduced) {
        queue.preReductionQty = add(queue.preReductionQty, qty);
        queue.preReductionCostBasis = add(queue.preReductionCostBasis, mul(qty, price));
        preReductionFees = add(preReductionFees, fee);
      }

      if (exec.plannedLegIntent === 'PlannedLeg') {
        const targetPlannedLeg = resolveMatchedPlannedLeg(exec, execContract);
        if (targetPlannedLeg) {
          const prevServed = servedQtyByPlannedLegId.get(targetPlannedLeg.id) ?? fromInteger(0);
          servedQtyByPlannedLegId.set(targetPlannedLeg.id, add(prevServed, qty));
          if (targetPlannedLeg.optionContract) {
            const diffs = diffContractFields(
              execContract,
              targetPlannedLeg.optionContract,
              sameSide,
              targetPlannedLeg.side,
            );
            if (diffs.length > 0) {
              const fieldSet =
                mismatchedFieldsByPlannedLegId.get(targetPlannedLeg.id) ??
                new Set<PlannedLegMismatchField>();
              for (const f of diffs) fieldSet.add(f);
              mismatchedFieldsByPlannedLegId.set(targetPlannedLeg.id, fieldSet);
              if (!mismatchedContractByPlannedLegId.has(targetPlannedLeg.id)) {
                mismatchedContractByPlannedLegId.set(targetPlannedLeg.id, execContract);
              }
            }
          }
        }
      } else {
        unplannedQty = add(unplannedQty, qty);
      }
      continue;
    }

    // Closing execution within partitioned `(occKey, side)` queue
    hasReduced = true;
    closePositionChangeIds.add(exec.positionChangeId);
    totalDisposedQty = add(totalDisposedQty, qty);
    totalDisposalFees = add(totalDisposalFees, fee);

    const execSessionDate = resolveExecutionSessionDate({
      exec,
      calendar: input.calendar,
      executionSessionDates: input.executionSessionDates,
    });
    if (execSessionDate >= execContract.expirationDate) {
      expirationSettlementQuantity = add(expirationSettlementQuantity, qty);
    }

    if (!queue) {
      oversold = true;
      continue;
    }

    queue.totalDisposedQty = add(queue.totalDisposedQty, qty);
    const legSideSign = legSide === 'Short' ? -1n : 1n;
    const legSideMult = fromInteger(BigInt(multiplier) * legSideSign);

    let closeRemaining = qty;
    for (const lot of queue.lots) {
      if (!isPositive(closeRemaining)) break;
      if (!isPositive(lot.remainingQty)) continue;

      const matchedQty =
        cmp(closeRemaining, lot.remainingQty) <= 0 ? closeRemaining : lot.remainingQty;
      const openFeeShare = mul(lot.remainingFee, div(matchedQty, lot.remainingQty));
      const dispFeeShare = mul(fee, div(matchedQty, qty));
      const grossPnl = mul(mul(sub(price, lot.fillPrice), matchedQty), legSideMult);
      const matchNetPnl = sub(sub(grossPnl, openFeeShare), dispFeeShare);

      lotMatches.push({
        openingExecutionId: lot.executionId,
        disposalExecutionId: exec.id,
        openedAtEconomicTime: lot.economicTime,
        disposedAtEconomicTime: exec.economicTime,
        matchedQuantity: matchedQty,
        matchedQuantityDisplay: formatQuantityString(matchedQty),
        openingPrice: lot.fillPrice,
        openingPriceDisplay: toMoneyString(lot.fillPrice),
        disposalPrice: price,
        disposalPriceDisplay: toMoneyString(price),
        allocatedOpeningFee: openFeeShare,
        allocatedDisposalFee: dispFeeShare,
        realizedPnl: matchNetPnl,
        realizedPnlDisplay: toMoneyString(matchNetPnl, true),
        optionContract: lot.optionContract,
        positionSide: lot.positionSide,
        ...(lot.plannedLegId ? { plannedLegId: lot.plannedLegId } : {}),
      });

      lot.remainingQty = sub(lot.remainingQty, matchedQty);
      lot.remainingFee = sub(lot.remainingFee, openFeeShare);
      closeRemaining = sub(closeRemaining, matchedQty);
      openingFeesAllocated = add(openingFeesAllocated, openFeeShare);
      disposalFeesAllocated = add(disposalFeesAllocated, dispFeeShare);
      realizedPnl = add(realizedPnl, matchNetPnl);
      queue.realizedPnl = add(queue.realizedPnl, matchNetPnl);
    }

    if (isPositive(closeRemaining)) {
      oversold = true;
    }
  }

  const openLots: DerivedOpenLot[] = [];
  const legs: DerivedLegState[] = [];
  let openShares = fromInteger(0);
  let openLongQty = fromInteger(0);
  let openLongCost = fromInteger(0);
  let openShortQty = fromInteger(0);
  let openShortCost = fromInteger(0);

  for (const queue of legQueues.values()) {
    let legOpenQty = fromInteger(0);
    let legOpenCost = fromInteger(0);
    let legUnconsumedFees = fromInteger(0);

    for (const lot of queue.lots) {
      if (!isPositive(lot.remainingQty)) continue;
      openLots.push({
        executionId: lot.executionId,
        positionChangeId: lot.positionChangeId,
        economicTime: lot.economicTime,
        quantity: lot.remainingQty,
        quantityDisplay: formatQuantityString(lot.remainingQty),
        fillPrice: lot.fillPrice,
        fillPriceDisplay: toMoneyString(lot.fillPrice),
        unconsumedOpeningFee: lot.remainingFee,
        unconsumedOpeningFeeDisplay: toMoneyString(lot.remainingFee),
        plannedLegIntent: lot.plannedLegIntent,
        optionContract: lot.optionContract,
        positionSide: lot.positionSide,
        ...(lot.plannedLegId ? { plannedLegId: lot.plannedLegId } : {}),
      });
      legOpenQty = add(legOpenQty, lot.remainingQty);
      legOpenCost = add(legOpenCost, mul(lot.remainingQty, lot.fillPrice));
      legUnconsumedFees = add(legUnconsumedFees, lot.remainingFee);
    }

    const avgOpen = isPositive(legOpenQty) ? div(legOpenCost, legOpenQty) : null;
    legs.push({
      legKey: queue.legKey,
      optionContract: queue.optionContract,
      positionSide: queue.positionSide,
      plannedLegId: queue.plannedLegId,
      openQuantity: legOpenQty,
      openQuantityDisplay: formatQuantityString(legOpenQty),
      totalOpenedQuantity: queue.totalOpenedQty,
      totalDisposedQuantity: queue.totalDisposedQty,
      averageOpenEntryPrice: avgOpen,
      averageOpenEntryPriceDisplay: avgOpen ? toMoneyString(avgOpen) : '—',
      realizedPnl: queue.realizedPnl,
      realizedPnlDisplay: toMoneyString(queue.realizedPnl, true),
      unconsumedOpeningFees: legUnconsumedFees,
    });

    openShares = add(openShares, legOpenQty);
    if (queue.positionSide === 'Long') {
      openLongQty = add(openLongQty, legOpenQty);
      openLongCost = add(openLongCost, legOpenCost);
    } else {
      openShortQty = add(openShortQty, legOpenQty);
      openShortCost = add(openShortCost, legOpenCost);
    }
  }

  const matchedSpreadQuantity =
    cmp(openLongQty, openShortQty) <= 0 ? openLongQty : openShortQty;

  let excessLeg: DerivedExcessLeg | null = null;
  const openSideDiff = cmp(openLongQty, openShortQty);
  if (openSideDiff !== 0) {
    const excessSide: PositionSide = openSideDiff > 0 ? 'Long' : 'Short';
    const excessQty = openSideDiff > 0 ? sub(openLongQty, openShortQty) : sub(openShortQty, openLongQty);
    const excessLegState = legs.find(
      (l) => l.positionSide === excessSide && isPositive(l.openQuantity),
    );
    if (excessLegState) {
      excessLeg = {
        legKey: excessLegState.legKey,
        optionContract: excessLegState.optionContract,
        positionSide: excessSide,
        excessQuantity: excessQty,
        excessQuantityDisplay: formatQuantityString(excessQty),
      };
    }
  }

  let openNetSpreadBasis: Rational | null = null;
  if (isPositive(matchedSpreadQuantity)) {
    const longAvg = div(openLongCost, openLongQty);
    const shortAvg = div(openShortCost, openShortQty);
    openNetSpreadBasis =
      structureCashflow === 'Credit' ? sub(shortAvg, longAvg) : sub(longAvg, shortAvg);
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
  const plannedLegFulfillment: DerivedPlannedLegFulfillment[] = [];
  for (const plannedLeg of plannedLegs) {
    const legPlannedQty = ExactNumber.fromJSON(plannedLeg.plannedQuantity);
    const servedQty = servedQtyByPlannedLegId.get(plannedLeg.id) ?? fromInteger(0);
    const mismatchedFields = [
      ...(mismatchedFieldsByPlannedLegId.get(plannedLeg.id) ?? new Set<PlannedLegMismatchField>()),
    ].sort();
    const roleLabel =
      plannedLeg.optionContract !== null
        ? `${plannedLeg.side} ${formatOptionContractLabel(plannedLeg.optionContract)}`
        : `${plannedLeg.side} ${plannedLeg.instrument}`;

    let status: PlannedLegFulfillment;
    if (!plannedLeg.optionContract && plannedLeg.selectionCriteria) {
      status = 'NotVerifiable';
    } else if (isZero(servedQty)) {
      status = derivedLifecycleState === 'Closed' ? 'NotEntered' : 'Unfilled';
      if (derivedLifecycleState === 'Closed') {
        deviations.push({
          kind: 'EntrySize',
          plannedLegId: plannedLeg.id,
          message: `Planned leg ${roleLabel} was not entered (${formatQuantityString(legPlannedQty)} planned).`,
        });
      }
    } else if (mismatchedFields.length > 0 && plannedLeg.optionContract) {
      status = 'FilledWithDeviation';
      const actualContract = mismatchedContractByPlannedLegId.get(plannedLeg.id)!;
      deviations.push({
        kind: 'PlannedLegTerms',
        plannedLegId: plannedLeg.id,
        mismatchedFields,
        message: `Filled ${formatOptionContractLabel(actualContract)} instead of planned ${formatOptionContractLabel(plannedLeg.optionContract)}.`,
      });
    } else if (cmp(servedQty, legPlannedQty) < 0) {
      status = 'PartiallyFilled';
    } else {
      status = 'FilledAsPlanned';
    }

    if (cmp(servedQty, legPlannedQty) > 0) {
      deviations.push({
        kind: 'EntrySize',
        plannedLegId: plannedLeg.id,
        message: `Entered ${formatQuantityString(servedQty)} contracts on ${roleLabel} vs ${formatQuantityString(legPlannedQty)} planned.`,
      });
    }

    plannedLegFulfillment.push({
      plannedLegId: plannedLeg.id,
      roleLabel,
      plannedContract: plannedLeg.optionContract,
      plannedSide: plannedLeg.side,
      plannedQuantity: legPlannedQty,
      servedQuantity: servedQty,
      status,
      mismatchedFields,
    });
  }

  if (isPositive(unplannedQty)) {
    deviations.push({
      kind: 'UnplannedExposure',
      message: `Recorded ${formatQuantityString(unplannedQty)} contracts marked Explicitly Unplanned.`,
    });
  }

  let fulfillment: PlannedLegFulfillment;
  if (!hasAnyOpenExec) {
    fulfillment = 'NotEntered';
  } else if (isPositive(unplannedQty)) {
    fulfillment = 'UnplannedExposure';
  } else if (plannedLegFulfillment.some((l) => l.status === 'FilledWithDeviation')) {
    fulfillment = 'FilledWithDeviation';
  } else if (
    plannedLegFulfillment.some(
      (l) => l.status === 'PartiallyFilled' || l.status === 'Unfilled' || l.status === 'NotEntered',
    )
  ) {
    fulfillment = 'PartiallyFilled';
  } else if (
    plannedLegFulfillment.length > 0 &&
    plannedLegFulfillment.every((l) => l.status === 'NotVerifiable')
  ) {
    fulfillment = 'NotVerifiable';
  } else {
    fulfillment = 'FilledAsPlanned';
  }

  let entryQuality: EntryQualityMetrics | null = null;
  if (hasAnyOpenExec) {
    let preLongQty = fromInteger(0);
    let preLongCost = fromInteger(0);
    let preShortQty = fromInteger(0);
    let preShortCost = fromInteger(0);
    const preOpenLegs: OpenLegConditionInput[] = [];

    for (const queue of legQueues.values()) {
      if (!isPositive(queue.preReductionQty)) continue;
      const legPreAvg = div(queue.preReductionCostBasis, queue.preReductionQty);
      preOpenLegs.push({
        contract: queue.optionContract,
        positionSide: queue.positionSide,
        openQuantity: queue.preReductionQty,
        averageEntryPrice: legPreAvg,
      });
      if (queue.positionSide === 'Long') {
        preLongQty = add(preLongQty, queue.preReductionQty);
        preLongCost = add(preLongCost, queue.preReductionCostBasis);
      } else {
        preShortQty = add(preShortQty, queue.preReductionQty);
        preShortCost = add(preShortCost, queue.preReductionCostBasis);
      }
    }

    const preTotalQty = add(preLongQty, preShortQty);
    // Compute net spread entry basis (Credit = short - long, Debit = long - short) when both sides entered,
    // or weighted fill average when only one side entered in the pre-reduction window.
    let entryAvg = fromInteger(0);
    if (isPositive(preLongQty) && isPositive(preShortQty)) {
      entryAvg =
        structureCashflow === 'Credit'
          ? sub(div(preShortCost, preShortQty), div(preLongCost, preLongQty))
          : sub(div(preLongCost, preLongQty), div(preShortCost, preShortQty));
    } else if (isPositive(preTotalQty)) {
      entryAvg = div(add(preLongCost, preShortCost), preTotalQty);
    }
    const entryMatchedSpreadQty =
      cmp(preLongQty, preShortQty) <= 0 ? preLongQty : preShortQty;
    const slippagePerShare = sub(entryAvg, intendedEntry);

    let actualInitialRisk = preReductionFees;
    let actualInitialReward = sub(fromInteger(0), preReductionFees);
    const spreadSideMult = fromInteger(BigInt(multiplier) * (structureCashflow === 'Credit' ? -1n : 1n));

    if (input.plan.planConditions && input.plan.planConditions.length > 0) {
      const stopRisks: Rational[] = [];
      const targetRewards: Rational[] = [];
      for (const c of input.plan.planConditions) {
        const atBoundaryTotal = computeConditionBoundaryTotalPnl({
          cond: c,
          realizedPnl: fromInteger(0),
          avgEntry: entryAvg,
          openQty: entryMatchedSpreadQty,
          plannedQty,
          unconsumedFee: preReductionFees,
          sideMult: spreadSideMult,
          contract: null,
          openLegs: preOpenLegs,
        });
        if (atBoundaryTotal === null) continue;
        if (c.role === 'Stop') {
          stopRisks.push(neg(atBoundaryTotal));
        } else {
          targetRewards.push(atBoundaryTotal);
        }
      }
      if (stopRisks.length > 0) {
        actualInitialRisk = stopRisks.reduce((min, v) => (cmp(v, min) < 0 ? v : min), stopRisks[0]!);
      }
      if (targetRewards.length > 0) {
        actualInitialReward = targetRewards.reduce(
          (min, v) => (cmp(v, min) < 0 ? v : min),
          targetRewards[0]!,
        );
      }
    }

    const totalPlannedLegQty = plannedLegs.reduce(
      (sum, l) => add(sum, ExactNumber.fromJSON(l.plannedQuantity)),
      fromInteger(0),
    );
    const denomQty = isPositive(totalPlannedLegQty) ? totalPlannedLegQty : plannedQty;
    const sizeVsPlannedRatio = div(preTotalQty, denomQty);
    const pct = mul(sizeVsPlannedRatio, fromInteger(100));
    const actualInitialRR = isPositive(actualInitialRisk)
      ? div(actualInitialReward, actualInitialRisk)
      : null;

    entryQuality = {
      averageEntryPrice: entryAvg,
      averageEntryPriceDisplay: toMoneyString(entryAvg),
      slippagePerShare,
      slippagePerShareDisplay: toMoneyString(slippagePerShare, true),
      actualInitialRisk,
      actualInitialRiskDisplay: toMoneyString(actualInitialRisk),
      actualInitialReward,
      actualInitialRewardDisplay: toMoneyString(actualInitialReward),
      actualInitialRR,
      actualInitialRRDisplay: actualInitialRR ? toRatioString(actualInitialRR) : 'Unavailable',
      sizeVsPlannedRatio,
      sizeVsPlannedDisplay: `${toDecimalString(pct, 0)}% (${formatQuantityString(preTotalQty)} / ${formatQuantityString(denomQty)})`,
    };
  }

  const activeContractsByKey = new Map<string, OptionContractSpec>();
  for (const l of legs) {
    if (!activeContractsByKey.has(l.optionContract.occKey)) {
      activeContractsByKey.set(l.optionContract.occKey, l.optionContract);
    }
  }
  if (activeContractsByKey.size === 0) {
    for (const pl of plannedLegs) {
      if (pl.optionContract && !activeContractsByKey.has(pl.optionContract.occKey)) {
        activeContractsByKey.set(pl.optionContract.occKey, pl.optionContract);
      }
    }
  }
  const activeOptionContracts = [...activeContractsByKey.values()];

  const feeReconciliation = buildFeeReconciliation({
    totalOpeningFees,
    openingFeesAllocated,
    totalDisposalFees,
    disposalFeesAllocated,
  });

  const realizedR = oneR && isPositive(oneR) ? div(realizedPnl, oneR) : null;
  const entryExitScaling = resolveEntryExitScaling(
    derivedLifecycleState,
    openPositionChangeIds.size,
    closePositionChangeIds.size,
  );

  const terminalDisposition =
    derivedLifecycleState === 'Closed'
      ? `Closed across ${legs.length} option ${legs.length === 1 ? 'leg' : 'legs'} (${formatUnit(totalDisposedQty, 'contract', 'contracts')} disposed)`
      : null;

  const optionDispositionTiming = buildOptionDispositionTiming({
    instrumentKind: 'Option',
    derivedLifecycleState,
    totalDisposedQty,
    expirationSettlementQuantity,
  });

  return {
    isMultiLeg: true,
    structureCashflow,
    instrumentKind: 'Option',
    positionSide,
    multiplier,
    activeOptionContract: null,
    activeOptionContracts,
    derivedLifecycleState,
    integrityDisagreement,
    openLots,
    lotMatches,
    legs,
    matchedSpreadQuantity,
    matchedSpreadQuantityDisplay: formatQuantityString(matchedSpreadQuantity),
    excessLeg,
    openNetSpreadBasis,
    plannedLegFulfillment,
    feeReconciliation,
    openShares,
    openSharesDisplay: formatQuantityString(openShares),
    totalSoldShares: totalDisposedQty,
    totalSoldSharesDisplay: formatQuantityString(totalDisposedQty),
    averageEntryPrice: openNetSpreadBasis,
    averageEntryPriceDisplay: openNetSpreadBasis ? toMoneyString(openNetSpreadBasis) : '—',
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
