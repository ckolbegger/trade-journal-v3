import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import {
  computeMultiLegNetSpreadMark,
  computeTradeStanding,
  evaluateTrade,
  resolveSynchronizedMultiLegPriorMarks,
  type MarkPointInput,
} from '../../src/trade-analysis/evaluate';
import {
  evaluateOpenCorridorSnapshot,
  evaluateStopBreachSnapshot,
} from '../../src/trade-analysis/session-valuation';
import { resolveEffectivePlanConditions } from '../../src/trade-analysis/conditions';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import {
  add,
  ExactNumber,
  fromDecimalString,
  fromInteger,
  mul,
  sub,
  toDecimalString,
} from '../../src/shared/exact-number';
import type { ExecutionRecord, PlannedLegIntent } from '../../src/shared/domain-records';
import { makeExecution, ser } from '../helpers/builders';

type VerticalStrategyKey =
  | 'vertical-call-debit-spread'
  | 'vertical-call-credit-spread'
  | 'vertical-put-debit-spread'
  | 'vertical-put-credit-spread';

function buildVerticalScenario(params: {
  strategyProductKey: VerticalStrategyKey;
  symbol?: string;
  quantity?: string;
  intendedEntryPrice?: string;
  expirationDate?: string;
  lowerStrike?: string;
  higherStrike?: string;
  spreadStopPrice?: string;
  spreadTargetPrice?: string;
  underlyingStopPrice?: string;
  underlyingStopLossDollars?: string;
  underlyingTargetPrice?: string;
  execPairs?: readonly {
    readonly pcId?: string;
    readonly economicTime?: string;
    readonly leg1Side?: 'Buy' | 'Sell';
    readonly leg1Qty?: string;
    readonly leg1Price?: string;
    readonly leg1Fee?: string;
    readonly leg2Side?: 'Buy' | 'Sell';
    readonly leg2Qty?: string;
    readonly leg2Price?: string;
    readonly leg2Fee?: string;
    readonly plannedLegIntent?: PlannedLegIntent;
  }[];
}) {
  const symbol = params.symbol ?? 'AAPL';
  const assessed = assessTradePlan({
    strategyProductKey: params.strategyProductKey,
    symbol,
    quantity: params.quantity ?? '2',
    intendedEntryPrice: params.intendedEntryPrice ?? '3.00',
    expirationDate: params.expirationDate ?? '2026-12-18',
    lowerStrike: params.lowerStrike ?? '100',
    higherStrike: params.higherStrike ?? '110',
    spreadStopPrice: params.spreadStopPrice,
    spreadTargetPrice: params.spreadTargetPrice,
    underlyingStopPrice: params.underlyingStopPrice,
    underlyingStopLossDollars: params.underlyingStopLossDollars,
    underlyingTargetPrice: params.underlyingTargetPrice,
  });
  if (assessed.status !== 'Accepted') {
    throw new Error(`Expected Accepted spread plan, got ${JSON.stringify(assessed.errors)}`);
  }

  const plannedLegs = assessed.plannedLegs ?? [];
  const leg1Plan = plannedLegs[0]!;
  const leg2Plan = plannedLegs[1]!;
  const execs: ExecutionRecord[] = [];
  let seq = 2;

  const pairs = params.execPairs ?? [
    {
      leg1Qty: params.quantity ?? '2',
      leg1Price: '5.00',
      leg2Qty: params.quantity ?? '2',
      leg2Price: '2.00',
    },
  ];

  for (let i = 0; i < pairs.length; i += 1) {
    const p = pairs[i]!;
    const pcId = p.pcId ?? `pc-${i + 1}`;
    const time = p.economicTime ?? '2026-11-10T15:00:00.000Z';
    const intent = p.plannedLegIntent ?? 'PlannedLeg';
    if (p.leg1Qty && Number(p.leg1Qty) > 0) {
      execs.push(
        makeExecution({
          id: `exec-${seq}`,
          tradeId: 'trd-spread',
          positionChangeId: pcId,
          side: p.leg1Side ?? (leg1Plan.side === 'Long' ? 'Buy' : 'Sell'),
          quantity: p.leg1Qty,
          fillPrice: p.leg1Price ?? '5.00',
          fee: p.leg1Fee ?? '1.00',
          plannedLegIntent: intent,
          plannedLegId: leg1Plan.id,
          optionContract: leg1Plan.optionContract!,
          economicTime: time,
          recordedSequence: seq++,
        }),
      );
    }
    if (p.leg2Qty && Number(p.leg2Qty) > 0) {
      execs.push(
        makeExecution({
          id: `exec-${seq}`,
          tradeId: 'trd-spread',
          positionChangeId: pcId,
          side: p.leg2Side ?? (leg2Plan.side === 'Long' ? 'Buy' : 'Sell'),
          quantity: p.leg2Qty,
          fillPrice: p.leg2Price ?? '2.00',
          fee: p.leg2Fee ?? '1.00',
          plannedLegIntent: intent,
          plannedLegId: leg2Plan.id,
          optionContract: leg2Plan.optionContract!,
          economicTime: time,
          recordedSequence: seq++,
        }),
      );
    }
  }

  const planInput = {
    symbol,
    strategyProductKey: params.strategyProductKey,
    instrumentKind: assessed.instrumentKind,
    positionSide: assessed.positionSide,
    optionRight: leg1Plan.optionContract?.right ?? null,
    multiplier: assessed.multiplier,
    optionContract: null,
    plannedLegs: assessed.plannedLegs,
    structureCashflow: assessed.structureCashflow,
    plannedQuantity: ser(params.quantity ?? '2'),
    intendedEntryPrice: ser(params.intendedEntryPrice ?? '3.00'),
    stopPrice: assessed.conditions.find((c) => c.role === 'Stop')!.triggerPrice,
    targetPrice: assessed.conditions.find((c) => c.role === 'Target')!.triggerPrice,
    planConditions: assessed.conditions,
    isMultiLeg: true,
  };

  const derived = deriveTradePosition({
    storedLifecycleState: 'Open',
    plan: planInput,
    originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
    executions: execs,
    calendar: nyseSessionCalendar,
  });

  return {
    assessed,
    planInput,
    originalPlannedRiskJson: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
    derived,
    leg1Plan,
    leg2Plan,
  };
}

describe('D11-09: TradeAnalysis.evaluate & session-valuation for Vertical Spreads', () => {
  // Bucket 1: Worked Examples across all 4 spread strategies
  it('evaluates Vertical Call Debit Spread with whole-position P&L, netSpreadMark, dailyChange, finite Worst case / Max reward, and Spread OR Underlying conditions', () => {
    const { assessed, planInput, derived, leg1Plan, leg2Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      underlyingStopPrice: '98.00',
      underlyingStopLossDollars: '300.00',
      execPairs: [
        {
          leg1Qty: '2',
          leg1Price: '5.00',
          leg1Fee: '1.00',
          leg2Qty: '2',
          leg2Price: '2.00',
          leg2Fee: '1.00',
        },
      ],
    });

    const leg1Occ = leg1Plan.optionContract!.occKey;
    const leg2Occ = leg2Plan.optionContract!.occKey;

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('104.50') },
      priorMark: { sessionDate: '2026-11-11', price: ser('103.00') },
      todayOptionMarksByOccKey: new Map<string, MarkPointInput>([
        [leg1Occ, { sessionDate: '2026-11-12', price: ser('7.00') }],
        [leg2Occ, { sessionDate: '2026-11-12', price: ser('2.50') }],
      ]),
      priorOptionMarksByOccKey: new Map<string, MarkPointInput>([
        [leg1Occ, { sessionDate: '2026-11-11', price: ser('6.00') }],
        [leg2Occ, { sessionDate: '2026-11-11', price: ser('2.25') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Available');
    if (evalRes.availability !== 'Available') return;

    // Net Spread Mark = 7.00 - 2.50 = $4.50; Prior = 6.00 - 2.25 = $3.75; Change = +$0.75
    expect(evalRes.netSpreadMark).toEqual({ num: 9n, den: 2n });
    expect(evalRes.netSpreadMarkDisplay).toBe('$4.50');
    expect(evalRes.priorNetSpreadMarkDisplay).toBe('$3.75');
    expect(evalRes.netSpreadMarkChangeDisplay).toBe('+$0.75');

    // Open P&L = (4.50 - 3.00) * 2 * 100 - $2.00 fees = +$298.00
    expect(evalRes.openPnl).toEqual({ num: 298n, den: 1n });
    expect(evalRes.openPnlDisplay).toBe('+$298.00');
    // Daily change = ((7 - 6)*200) - ((2.5 - 2.25)*200) = 200 - 50 = +$150.00
    expect(evalRes.dailyChange).toEqual({ num: 150n, den: 1n });
    expect(evalRes.dailyChangeDisplay).toBe('+$150.00');

    // Payoff bounds: width 10, net mark 4.50, qty 2 => Worst case $900, Max reward $1,100
    expect(evalRes.worstCaseRisk).toEqual({ num: 900n, den: 1n });
    expect(evalRes.worstCaseRiskDisplay).toBe('$900.00');
    expect(evalRes.worstCaseRiskUnbounded).toBe(false);
    expect(evalRes.maxReward).toEqual({
      kind: 'Value',
      dollars: { num: 1100n, den: 1n },
      display: '$1,100.00',
    });

    // At Underlying $104.50 at expiration: Long $100C intrinsic = $4.50, Short $110C intrinsic = $0
    // Exp Open = (4.50 - 3.00)*200 - 2 = +$298.00
    expect(evalRes.expirationPnlAtUnderlying).toEqual({ num: 298n, den: 1n });
    expect(evalRes.expirationPnlAtUnderlyingDisplay).toBe('+$298.00');

    // Target Spread 7.00 vs 4.50 => +$500.00 (+1.67R); Stop Spread 1.50 vs 4.50 => -$600.00 (-2.00R)
    expect(evalRes.targetCondition.status).toBe('Active');
    expect(evalRes.targetCondition.impactDollars).toEqual({ num: 500n, den: 1n });
    expect(evalRes.targetCondition.nearest).toBe(true);
    expect(evalRes.stopConditions).toHaveLength(2);
    expect(evalRes.legMarks).toHaveLength(2);
  });

  it('evaluates Vertical Call Credit Spread and Put Debit/Credit Spreads with exact signed P&L and bounds', () => {
    // Call Credit $100S/$110L, qty 1, entry $3.00, marks Short=$2.00 / Long=$0.50 (net Credit=$1.50)
    const callCredit = buildVerticalScenario({
      strategyProductKey: 'vertical-call-credit-spread',
      symbol: 'MSFT',
      quantity: '1',
      intendedEntryPrice: '3.00',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '6.00',
      spreadTargetPrice: '0.50',
      execPairs: [{ leg1Qty: '1', leg1Price: '4.00', leg1Fee: '0.50', leg2Qty: '1', leg2Price: '1.00', leg2Fee: '0.50' }],
    });
    const ccEval = evaluateTrade({
      derived: callCredit.derived,
      plan: callCredit.planInput,
      originalPlannedRisk: callCredit.originalPlannedRiskJson,
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('98.00') },
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [callCredit.leg1Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('2.00') }],
        [callCredit.leg2Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('0.50') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(ccEval.availability).toBe('Available');
    if (ccEval.availability !== 'Available') return;
    expect(ccEval.netSpreadMarkDisplay).toBe('$1.50');
    // Credit gain = (3.00 - 1.50) * 100 - $1.00 fee = +$149.00
    expect(ccEval.openPnl).toEqual({ num: 149n, den: 1n });
    expect(ccEval.worstCaseRisk).toEqual({ num: 850n, den: 1n });
    expect(ccEval.maxReward).toEqual({
      kind: 'Value',
      dollars: { num: 150n, den: 1n },
      display: '$150.00',
    });

    // Put Credit $95L/$100S, qty 1, entry $2.00, marks Long=$0.40 / Short=$1.40 (net Credit=$1.00)
    const putCredit = buildVerticalScenario({
      strategyProductKey: 'vertical-put-credit-spread',
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '2.00',
      lowerStrike: '95',
      higherStrike: '100',
      spreadStopPrice: '3.50',
      spreadTargetPrice: '0.50',
      execPairs: [{ leg1Qty: '1', leg1Price: '1.00', leg1Fee: '0.00', leg2Qty: '1', leg2Price: '3.00', leg2Fee: '0.00' }],
    });
    const pcEval = evaluateTrade({
      derived: putCredit.derived,
      plan: putCredit.planInput,
      originalPlannedRisk: putCredit.originalPlannedRiskJson,
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('101.00') },
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [putCredit.leg1Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('0.40') }],
        [putCredit.leg2Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('1.40') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(pcEval.availability).toBe('Available');
    if (pcEval.availability !== 'Available') return;
    expect(pcEval.netSpreadMarkDisplay).toBe('$1.00');
    expect(pcEval.openPnl).toEqual({ num: 100n, den: 1n });
    expect(pcEval.worstCaseRisk).toEqual({ num: 400n, den: 1n });
    expect(pcEval.maxReward).toEqual({
      kind: 'Value',
      dollars: { num: 100n, den: 1n },
      display: '$100.00',
    });
  });

  // Bucket 2: Partial availability / Covered subtotal / OV-04 / SettlementDue
  it('returns Partial with labeled Covered subtotal, missing leg contract + date, and OV-04 synchronized priorContext when 1 spread leg lacks today Mark (AC-CALC-002)', () => {
    const { assessed, planInput, derived, leg1Plan, leg2Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });
    const leg1Occ = leg1Plan.optionContract!.occKey;
    const leg2Occ = leg2Plan.optionContract!.occKey;

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('104.50') },
      priorMark: { sessionDate: '2026-11-11', price: ser('103.00') },
      todayOptionMarksByOccKey: new Map([
        [leg1Occ, { sessionDate: '2026-11-12', price: ser('7.00') }],
      ]),
      priorOptionMarksByOccKey: new Map([
        [leg1Occ, { sessionDate: '2026-11-11', price: ser('6.00') }],
        [leg2Occ, { sessionDate: '2026-11-11', price: ser('2.25') }],
      ]),
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledgedByOccKey: new Set([leg2Occ]),
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Unavailable');
    if (evalRes.availability !== 'Unavailable') return;

    // Net open P&L stays null (Unavailable) while covered subtotal + realized stay available
    expect(evalRes.partial.openPnl).toBeNull();
    expect(evalRes.partial.openPnlDisplay).toBeNull();
    expect(evalRes.partial.realizedPnl).toEqual({ num: 0n, den: 1n });
    expect(evalRes.partial.realizedPnlDisplay).toBe('$0.00');
    // Leg 1 covered: (7.00 - 5.00) * 2 * 100 - $1.00 = +$399.00
    expect(evalRes.partial.coveredOpenPnl).toEqual({ num: 399n, den: 1n });
    expect(evalRes.partial.coveredOpenPnlDisplay).toBe('+$399.00');
    expect(evalRes.partial.coveredSubtotalLabel).toBe('Covered open P&L (1 of 2 legs)');
    expect(evalRes.partial.coveredLegCount).toBe(1);
    expect(evalRes.partial.totalOpenLegCount).toBe(2);
    expect(evalRes.partial.missingLegDetails).toEqual([
      {
        occKey: leg2Occ,
        contractLabel: 'AAPL 18 Dec 2026 $110 Call',
        sessionDate: '2026-11-12',
        acknowledgedUnavailable: true,
      },
    ]);
    // Both missing legs acknowledged and underlying present => acknowledgedUnavailable true
    expect(evalRes.acknowledgedUnavailable).toBe(true);
    // Spread conditions report Unavailable naming missing contract & date
    expect(evalRes.partial.conditions[0]?.status).toBe('Unavailable');
    if (evalRes.partial.conditions[0]?.status === 'Unavailable') {
      expect(evalRes.partial.conditions[0].unavailableReason).toContain('AAPL 18 Dec 2026 $110 Call');
      expect(evalRes.partial.conditions[0].unavailableReason).toContain('2026-11-12');
    }

    // OV-04 priorContext uses 2026-11-11 where Underlying + BOTH legs had marks
    expect(evalRes.priorContext?.asOfSessionDate).toBe('2026-11-11');
    // At 2026-11-11: (3.75 - 3.00) * 200 - 2 = +$148.00
    expect(evalRes.priorContext?.evaluation.openPnl).toEqual({ num: 148n, den: 1n });
  });

  it('returns SettlementDue when expectedSessionDate reaches spread expiration date', () => {
    const { assessed, planInput, derived } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      expirationDate: '2026-12-18',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-12-18',
      todayMark: { sessionDate: '2026-12-18', price: ser('105.00') },
      priorMark: null,
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('SettlementDue');
    if (evalRes.availability !== 'SettlementDue') return;
    expect(evalRes.expirationDate).toBe('2026-12-18');
    expect(evalRes.openQuantityDisplay).toContain('4 contracts');
  });

  // Bucket 3: Balanced-core Spread evaluation on unbalanced position & legged-out unbounded risk
  it('evaluates Spread Stop/Target on balanced spread core with excess-leg disclosure on 4 Long / 2 Short spread (Q4)', () => {
    const { assessed, planInput, derived, leg1Plan, leg2Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      execPairs: [
        { leg1Qty: '2', leg1Price: '5.00', leg1Fee: '0.00', leg2Qty: '2', leg2Price: '2.00', leg2Fee: '0.00' },
        {
          pcId: 'pc-2',
          economicTime: '2026-11-11T15:00:00.000Z',
          leg1Qty: '2',
          leg1Price: '5.00',
          leg1Fee: '0.00',
          leg2Qty: '0',
        },
      ],
    });

    expect(derived.matchedSpreadQuantity).toEqual({ num: 2n, den: 1n });
    expect(derived.excessLeg?.excessQuantity).toEqual({ num: 2n, den: 1n });

    // Marks: Long $100C = $3.50, Short $110C = $2.50 -> Net spread = $1.00 (Breached <= $1.50 Stop!)
    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('101.00') },
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [leg1Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('3.50') }],
        [leg2Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('2.50') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Available');
    if (evalRes.availability !== 'Available') return;

    // Whole-position Open P&L covers ALL open legs: 4*(3.5-5)*100 - 2*(2.5-2)*100 = -600 - 100 = -$700.00
    expect(evalRes.openPnl).toEqual({ num: -700n, den: 1n });
    // Spread Stop is AtOrBelow $1.50; at $1.00 spread Mark the Stop overrun is $100.00 across 2 balanced spreads.
    expect(evalRes.stopCondition.status).toBe('Breached');
    expect(evalRes.stopCondition.overrunDollars).toEqual({ num: 100n, den: 1n });
    expect(evalRes.stopCondition.overrunDisplay).toBe('$100.00');
    expect(evalRes.balancedCoreNote).toContain('2 balanced spreads');
    expect(evalRes.balancedCoreNote).toContain('2 excess Long');
    expect(evalRes.stopCondition.coreDisclosure).toContain('2 excess Long');
    // Unbalanced +2 net long calls => Max reward is Unbounded
    expect(evalRes.maxReward).toEqual({ kind: 'Unbounded', display: 'No cap above' });
  });

  it('handles 1-leg legged-out Short Call (0 balanced spreads): openPnl uses open leg directly, Spread condition is Unavailable, and Worst case is No cap above', () => {
    const { assessed, planInput, derived, leg2Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      execPairs: [
        { leg1Qty: '2', leg1Price: '5.00', leg1Fee: '0.00', leg2Qty: '2', leg2Price: '2.00', leg2Fee: '0.00' },
        {
          pcId: 'pc-2',
          economicTime: '2026-11-11T15:00:00.000Z',
          leg1Side: 'Sell',
          leg1Qty: '2',
          leg1Price: '8.00',
          leg1Fee: '0.00',
        },
      ],
    });

    // Long leg fully closed (+$600 realized); Short $110C still open (avg 2.00, qty 2)
    expect(derived.averageEntryPrice).toBeNull();
    expect(derived.matchedSpreadQuantity).toEqual({ num: 0n, den: 1n });

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('112.00') },
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [leg2Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('4.00') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Available');
    if (evalRes.availability !== 'Available') return;

    // Short leg open P&L = (4.00 - 2.00) * 2 * (-100) = -$400.00; realized +$600 -> combined +$200
    expect(evalRes.openPnl).toEqual({ num: -400n, den: 1n });
    expect(evalRes.combinedPnl).toEqual({ num: 200n, den: 1n });
    expect(evalRes.netSpreadMark).toBeNull();
    expect(evalRes.worstCaseRiskUnbounded).toBe(true);
    expect(evalRes.worstCaseRiskDisplay).toBe('No cap above');
    expect(evalRes.maxReward).toEqual({
      kind: 'Value',
      dollars: { num: 800n, den: 1n },
      display: '$800.00',
    });
    expect(computeTradeStanding(evalRes)).toEqual({ kind: 'Inside', towards: 'Stop', pct: 0 });
  });

  // Bucket 4: OV-04 unsynchronized prior marks & Breached Underlying stop during Partial missing leg mark
  it('synchronize multi-leg prior marks across Underlying + all open legs and rejects unsynchronized prior sessions', () => {
    const sync = resolveSynchronizedMultiLegPriorMarks({
      underlyingMarks: [
        { sessionDate: '2026-11-11', price: ser('104.00') },
        { sessionDate: '2026-11-10', price: ser('102.00') },
      ],
      optionMarksByOccKey: new Map([
        [
          'AAPL261218C00100000',
          [
            { sessionDate: '2026-11-11', price: ser('6.50') },
            { sessionDate: '2026-11-10', price: ser('5.50') },
          ],
        ],
        [
          'AAPL261218C00110000',
          // Missing 2026-11-11, present on 2026-11-10
          [{ sessionDate: '2026-11-10', price: ser('2.10') }],
        ],
      ]),
      requiredOccKeys: ['AAPL261218C00100000', 'AAPL261218C00110000'],
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-10',
    });

    expect(sync.priorUnderlyingMark?.sessionDate).toBe('2026-11-10');
    expect(sync.priorOptionMarksByOccKey.get('AAPL261218C00100000')?.price).toEqual(ser('5.50'));
    expect(sync.priorOptionMarksByOccKey.get('AAPL261218C00110000')?.price).toEqual(ser('2.10'));
  });

  it('elevates TradeStanding to PastStop when Underlying Stop is breached even while 1 option leg lacks today Mark', () => {
    const { assessed, planInput, derived, leg1Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      underlyingStopPrice: '98.00',
      underlyingStopLossDollars: '300.00',
      underlyingTargetPrice: '115.00',
    });

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: { sessionDate: '2026-11-12', price: ser('97.50') },
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [leg1Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('2.00') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Unavailable');
    expect(computeTradeStanding(evalRes)).toEqual({ kind: 'PastStop', overrunR: 0 });
    if (evalRes.availability === 'Unavailable') {
      expect(evalRes.partial.coveredOpenPnlDisplay).toBe('-$601.00');
      const stopCond = evalRes.partial.conditions.find((c) => c.role === 'Stop');
      expect(stopCond?.status).toBe('Breached');
      if (stopCond && 'unavailableReason' in stopCond) {
        expect(stopCond.unavailableReason).toContain('AAPL 18 Dec 2026 $110 Call on 2026-11-12');
      }
    }
  });

  it('detects breached Spread Stop and computes partial openPnl when Underlying Mark is missing but both option legs have Marks', () => {
    const { assessed, planInput, derived, leg1Plan, leg2Plan } = buildVerticalScenario({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });

    const evalRes = evaluateTrade({
      derived,
      plan: planInput,
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      todayMark: null,
      priorMark: null,
      todayOptionMarksByOccKey: new Map([
        [leg1Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('2.50') }],
        [leg2Plan.optionContract!.occKey, { sessionDate: '2026-11-12', price: ser('1.50') }],
      ]),
      todayUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(evalRes.availability).toBe('Unavailable');
    if (evalRes.availability !== 'Unavailable') return;
    // Net spread mark = 2.50 - 1.50 = $1.00 <= $1.50 Stop!
    // Open P&L = (1.00 - 3.00)*2*100 - $2.00 = -$402.00
    expect(evalRes.partial.openPnl).toEqual({ num: -402n, den: 1n });
    expect(evalRes.partial.openPnlDisplay).toBe('-$402.00');
    const spreadStop = evalRes.partial.conditions.find((c) => c.role === 'Stop');
    expect(spreadStop?.status).toBe('Breached');
    expect(computeTradeStanding(evalRes)).toEqual({ kind: 'PastStop', overrunR: 0 });
  });

  it('infers Credit cashflow from negative sideMult when structureCashflow is omitted in snapshot helpers', () => {
    const scenario = buildVerticalScenario({
      strategyProductKey: 'vertical-call-credit-spread',
      quantity: '1',
      intendedEntryPrice: '3.00',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '6.00',
      spreadTargetPrice: '0.50',
      execPairs: [{ leg1Qty: '1', leg1Price: '4.00', leg1Fee: '0.00', leg2Qty: '1', leg2Price: '1.00', leg2Fee: '0.00' }],
    });
    const stopConds = resolveEffectivePlanConditions({
      instrumentKind: 'Option',
      positionSide: 'Short',
      isMultiLeg: true,
      stopPrice: scenario.planInput.stopPrice,
      targetPrice: scenario.planInput.targetPrice,
      planConditions: scenario.planInput.planConditions,
    }).filter((c) => c.role === 'Stop');
    const targetConds = resolveEffectivePlanConditions({
      instrumentKind: 'Option',
      positionSide: 'Short',
      isMultiLeg: true,
      stopPrice: scenario.planInput.stopPrice,
      targetPrice: scenario.planInput.targetPrice,
      planConditions: scenario.planInput.planConditions,
    }).filter((c) => c.role === 'Target');

    // Short $100C = $8.00, Long $110C = $1.00 -> net Credit mark = $7.00 (breaches Stop $6.00 by $100)
    const marksMap = new Map([
      [scenario.leg1Plan.optionContract!.occKey, fromDecimalString('8.00')],
      [scenario.leg2Plan.optionContract!.occKey, fromDecimalString('1.00')],
    ]);

    const snap = evaluateOpenCorridorSnapshot({
      stopConds,
      targetConds,
      instrumentKind: 'Option',
      isMultiLeg: true,
      structureCashflow: null,
      openLegs: scenario.derived.legs,
      optionMarksByOccKey: marksMap,
      matchedSpreadQuantity: scenario.derived.matchedSpreadQuantity,
      openNetSpreadBasis: scenario.derived.openNetSpreadBasis,
      plannedLegCount: 2,
      underlyingMark: fromInteger(108),
      optionMark: null,
      realizedPnl: fromInteger(0),
      avgEntry: scenario.derived.averageEntryPrice!,
      openQty: scenario.derived.openShares,
      plannedQty: ExactNumber.fromJSON(scenario.planInput.plannedQuantity),
      unconsumedFee: fromInteger(0),
      sideMult: fromInteger(-100),
      contract: null,
      oneR: scenario.assessed.baseline.originalPlannedRisk,
    });
    expect(snap.stopStatus).toBe('Breached');
    expect(snap.stopOverrun).toEqual({ num: 100n, den: 1n });

    const breachSnap = evaluateStopBreachSnapshot({
      stopConds,
      instrumentKind: 'Option',
      isMultiLeg: true,
      structureCashflow: null,
      openLegs: scenario.derived.legs,
      optionMarksByOccKey: marksMap,
      matchedSpreadQuantity: scenario.derived.matchedSpreadQuantity,
      openNetSpreadBasis: scenario.derived.openNetSpreadBasis,
      plannedLegCount: 2,
      uPrice: fromInteger(108),
      oPrice: null,
      realizedPnl: fromInteger(0),
      avgEntry: scenario.derived.averageEntryPrice!,
      openQty: scenario.derived.openShares,
      plannedQty: ExactNumber.fromJSON(scenario.planInput.plannedQuantity),
      unconsumedFee: fromInteger(0),
      sideMult: fromInteger(-100),
      contract: null,
    });
    expect(breachSnap.anyBreached).toBe(true);
    expect(breachSnap.worstOverrunNeg).toEqual({ num: -100n, den: 1n });
  });

  // Bucket 5: Property invariants (fast-check)
  it('property: balanced Vertical Spread satisfies Worst case + Max reward === width * qty * 100 and matches session-valuation standing', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<VerticalStrategyKey>(
          'vertical-call-debit-spread',
          'vertical-call-credit-spread',
          'vertical-put-debit-spread',
          'vertical-put-credit-spread',
        ),
        fc.integer({ min: 50, max: 200 }),
        fc.integer({ min: 5, max: 30 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 99 }),
        fc.integer({ min: 1, max: 99 }),
        fc.integer({ min: 1, max: 95 }),
        (strategyKey, kLowInt, widthInt, qtyInt, entryPct, stopPct, markLongRatioPct) => {
          const kHighInt = kLowInt + widthInt;
          const widthRat = fromInteger(widthInt);
          const entryRat = mul(widthRat, fromDecimalString((entryPct / 100).toFixed(2)));
          const isCredit = strategyKey.includes('credit');
          const stopRat = isCredit
            ? add(entryRat, mul(sub(widthRat, entryRat), fromDecimalString((stopPct / 100).toFixed(2))))
            : mul(entryRat, fromDecimalString((stopPct / 100).toFixed(2)));
          const targetRat = isCredit
            ? mul(entryRat, fromDecimalString('0.50'))
            : add(entryRat, mul(sub(widthRat, entryRat), fromDecimalString('0.50')));

          // Skip degenerate equality cases on coarse rounding
          if (toDecimalString(stopRat, 2) === toDecimalString(entryRat, 2)) return;
          if (toDecimalString(targetRat, 2) === toDecimalString(entryRat, 2)) return;

          const isCall = strategyKey.includes('call');
          const scenario = buildVerticalScenario({
            strategyProductKey: strategyKey,
            quantity: String(qtyInt),
            intendedEntryPrice: toDecimalString(entryRat, 2),
            lowerStrike: String(kLowInt),
            higherStrike: String(kHighInt),
            spreadStopPrice: toDecimalString(stopRat, 2),
            spreadTargetPrice: toDecimalString(targetRat, 2),
            execPairs: [
              {
                leg1Qty: String(qtyInt),
                leg1Price: scenarioLegPrice(isCall, toDecimalString(entryRat, 2)),
                leg1Fee: '0.00',
                leg2Qty: String(qtyInt),
                leg2Price: scenarioLegPrice(!isCall, toDecimalString(entryRat, 2)),
                leg2Fee: '0.00',
              },
            ],
          });

          const markOffset = mul(widthRat, fromDecimalString((markLongRatioPct / 100).toFixed(2)));
          const longLeg = scenario.derived.legs.find((l) => l.positionSide === 'Long')!;
          const shortLeg = scenario.derived.legs.find((l) => l.positionSide === 'Short')!;
          const shortMark = fromDecimalString('2.00');
          const longMark = isCredit ? fromDecimalString('1.00') : add(shortMark, markOffset);
          const effectiveShortMark = isCredit ? add(longMark, markOffset) : shortMark;
          const marksMap = new Map<string, MarkPointInput>([
            [longLeg.optionContract.occKey, { sessionDate: '2026-11-12', price: ExactNumber.toJSON(longMark) }],
            [shortLeg.optionContract.occKey, { sessionDate: '2026-11-12', price: ExactNumber.toJSON(effectiveShortMark) }],
          ]);

          const evalRes = evaluateTrade({
            derived: scenario.derived,
            plan: scenario.planInput,
            originalPlannedRisk: scenario.originalPlannedRiskJson,
            expectedSessionDate: '2026-11-12',
            todayMark: { sessionDate: '2026-11-12', price: ser(String(kLowInt)) },
            priorMark: null,
            todayOptionMarksByOccKey: marksMap,
            todayUnavailableAcknowledged: false,
            calendar: nyseSessionCalendar,
          });

          expect(evalRes.availability).toBe('Available');
          if (evalRes.availability !== 'Available') return;
          expect(evalRes.maxReward.kind).toBe('Value');
          if (evalRes.maxReward.kind !== 'Value') return;

          const expectedTotal = mul(widthRat, fromInteger(qtyInt * 100));
          expect(add(evalRes.worstCaseRisk, evalRes.maxReward.dollars)).toEqual(expectedTotal);

          const conds = resolveEffectivePlanConditions({
            instrumentKind: 'Option',
            positionSide: scenario.derived.positionSide,
            isMultiLeg: true,
            stopPrice: scenario.planInput.stopPrice,
            targetPrice: scenario.planInput.targetPrice,
            planConditions: scenario.planInput.planConditions,
          });
          const optMarksRatMap = new Map(
            [...marksMap.entries()].map(([k, v]) => [k, ExactNumber.fromJSON(v.price)]),
          );
          const netCheck = computeMultiLegNetSpreadMark(
            scenario.derived.legs,
            optMarksRatMap,
            scenario.derived.structureCashflow,
          );
          expect(netCheck).toEqual(evalRes.netSpreadMark);

          const snap = evaluateOpenCorridorSnapshot({
            stopConds: conds.filter((c) => c.role === 'Stop'),
            targetConds: conds.filter((c) => c.role === 'Target'),
            instrumentKind: 'Option',
            isMultiLeg: true,
            structureCashflow: scenario.derived.structureCashflow,
            openLegs: scenario.derived.legs,
            optionMarksByOccKey: optMarksRatMap,
            matchedSpreadQuantity: scenario.derived.matchedSpreadQuantity,
            openNetSpreadBasis: scenario.derived.openNetSpreadBasis,
            plannedLegCount: 2,
            underlyingMark: fromInteger(kLowInt),
            optionMark: null,
            realizedPnl: scenario.derived.realizedPnl,
            avgEntry: scenario.derived.averageEntryPrice!,
            openQty: scenario.derived.openShares,
            plannedQty: ExactNumber.fromJSON(scenario.planInput.plannedQuantity),
            unconsumedFee: scenario.derived.feeReconciliation.openingFeesUnconsumed,
            sideMult: fromInteger(100),
            contract: null,
            oneR: scenario.assessed.baseline.originalPlannedRisk,
          });
          expect(snap.standing).toEqual(computeTradeStanding(evalRes));

          const stopSnap = evaluateStopBreachSnapshot({
            stopConds: conds.filter((c) => c.role === 'Stop'),
            instrumentKind: 'Option',
            isMultiLeg: true,
            structureCashflow: scenario.derived.structureCashflow,
            openLegs: scenario.derived.legs,
            optionMarksByOccKey: optMarksRatMap,
            matchedSpreadQuantity: scenario.derived.matchedSpreadQuantity,
            openNetSpreadBasis: scenario.derived.openNetSpreadBasis,
            plannedLegCount: 2,
            uPrice: fromInteger(kLowInt),
            oPrice: null,
            realizedPnl: scenario.derived.realizedPnl,
            avgEntry: scenario.derived.averageEntryPrice!,
            openQty: scenario.derived.openShares,
            plannedQty: ExactNumber.fromJSON(scenario.planInput.plannedQuantity),
            unconsumedFee: scenario.derived.feeReconciliation.openingFeesUnconsumed,
            sideMult: fromInteger(100),
            contract: null,
          });
          expect(stopSnap.anyBreached).toBe(evalRes.stopCondition.status === 'Breached');
        },
      ),
    );
  });
});

function scenarioLegPrice(isHigherPricedLeg: boolean, spreadNetStr: string): string {
  const spreadNet = fromDecimalString(spreadNetStr);
  const baseLeg = fromDecimalString('1.50');
  const higherLeg = add(baseLeg, spreadNet);
  return isHigherPricedLeg ? toDecimalString(higherLeg, 2) : toDecimalString(baseLeg, 2);
}
