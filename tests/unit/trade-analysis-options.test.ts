import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import {
  CASH_SECURED_PUT_STRATEGY_ID,
  LONG_CALL_STRATEGY_ID,
  LONG_PUT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { ExactNumber, fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import {
  assessExitPlanConformance,
  computeConditionBoundaryTotalPnl,
} from '../../src/trade-analysis/conditions';
import {
  analyzeTradeAsOfSession,
  buildTradeReplayForSession,
  resolveRequiredMarkTargets,
  resolveTradeShapeAndContract,
} from '../../src/trade-analysis/analyze-session';
import { DAILY_TRADE_REVIEW_TYPE_ID } from '../../src/journal/journal';
import {
  deriveTradePosition,
  deriveTradePositionAsOfSession,
} from '../../src/trade-analysis/derive';
import { computeTradeStanding, evaluateTrade } from '../../src/trade-analysis/evaluate';
import { buildTradePlanVsActual } from '../../src/trade-analysis/plan-vs-actual';
import { reconcileStopDisciplineEpisodes, replayTrade } from '../../src/trade-analysis/replay';
import {
  groupMarksBySymbol,
  makeExecution,
  makeMark,
  makeReviewActionEntry,
  makeTradeRow,
  ser,
} from '../helpers/builders';

function deriveClosedNvdaCallFixture() {
  return deriveTradePosition({
    storedLifecycleState: 'Closed',
    plan: {
      strategyProductKey: 'long-call',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call',
        multiplier: 100,
        occKey: 'NVDA261218C00150000',
      },
      plannedQuantity: ser('2'),
      intendedEntryPrice: ser('7.35'),
      stopPrice: ser('3.70'),
      targetPrice: ser('14.80'),
    },
    originalPlannedRisk: ser('730.00'),
    executions: [
      makeExecution({
        id: 'ex-open',
        positionChangeId: 'pc-1',
        side: 'Buy',
        quantity: '2',
        fillPrice: '7.35',
        fee: '1.30',
        economicTime: '2026-11-04T15:20:00.000Z',
        recordedSequence: 2,
      }),
      makeExecution({
        id: 'ex-exit-1',
        positionChangeId: 'pc-2',
        side: 'Sell',
        quantity: '1',
        fillPrice: '10.50',
        fee: '0.65',
        economicTime: '2026-11-10T16:30:00.000Z',
        recordedSequence: 3,
      }),
      makeExecution({
        id: 'ex-exit-2',
        positionChangeId: 'pc-3',
        side: 'Sell',
        quantity: '1',
        fillPrice: '12.40',
        fee: '0.65',
        economicTime: '2026-11-13T15:05:00.000Z',
        recordedSequence: 4,
      }),
    ],
    calendar: nyseSessionCalendar,
  });
}

function setupOpenNvdaDualConditionFixture() {
  const assessed = assessTradePlan({
    strategyProductKey: 'long-call',
    symbol: 'NVDA',
    quantity: '2',
    intendedEntryPrice: '7.35',
    contractMode: 'Exact',
    expirationDate: '2026-12-18',
    strike: '150',
    optionStopPrice: '3.70',
    underlyingStopPrice: '140.00',
    optionTargetPrice: '14.80',
    underlyingTargetPrice: '175.00',
  });
  if (assessed.status !== 'Accepted') throw new Error('expected Accepted');

  const contract = assessed.optionContract!;
  const derived = deriveTradePosition({
    storedLifecycleState: 'Open',
    plan: {
      strategyProductKey: 'long-call',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: contract,
      plannedQuantity: ExactNumber.toJSON(assessed.quantity),
      intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
      stopPrice: ExactNumber.toJSON(assessed.stopPrice),
      targetPrice: ExactNumber.toJSON(assessed.targetPrice),
      planConditions: assessed.conditions,
    },
    originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
    executions: [
      makeExecution({
        side: 'Buy',
        quantity: '2',
        fillPrice: '7.35',
        fee: '0',
        economicTime: '2026-11-04T15:00:00.000Z',
      }),
    ],
  });
  return { assessed, contract, derived };
}

function setupDaleCspScenario() {
  const assessed = assessTradePlan({
    strategyProductKey: 'cash-secured-put',
    symbol: 'DALE',
    quantity: '6',
    intendedEntryPrice: '0.94',
    contractMode: 'Exact',
    expirationDate: '2026-11-20',
    strike: '57.50',
    underlyingStopPrice: '54.00',
    optionTargetPrice: '0.20',
  });
  if (assessed.status !== 'Accepted') throw new Error('expected Accepted');

  const contract = assessed.optionContract!;
  const execs = [
    makeExecution({
      side: 'Sell',
      quantity: '6',
      fillPrice: '0.94',
      fee: '0',
      economicTime: '2026-11-02T15:00:00.000Z',
      recordedSequence: 2,
    }),
  ];
  const uMarks = [
    { sessionDate: '2026-11-02', price: ser('59.60') },
    { sessionDate: '2026-11-03', price: ser('53.70') },
    { sessionDate: '2026-11-04', price: ser('53.20') },
  ];
  const oMarks = [
    { sessionDate: '2026-11-02', price: ser('1.10') },
    { sessionDate: '2026-11-03', price: ser('4.21') },
    { sessionDate: '2026-11-04', price: ser('4.42') },
  ];
  return { assessed, contract, execs, uMarks, oMarks };
}

describe('TradeAnalysis single-leg options (D9)', () => {
  it('assesses a Long Call plan with dual Option and Underlying Stops/Targets and selects nearest 1R', () => {
    const res = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'nvda',
      quantity: '2',
      intendedEntryPrice: '7.35',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      exerciseIntent: 'NotAuthorizedInAdvance',
      optionStopPrice: '3.70',
      underlyingStopPrice: '140.00',
      optionTargetPrice: '14.80',
      underlyingTargetPrice: '175.00',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;

    expect(res.normalizedSymbol).toBe('NVDA');
    expect(res.optionContract?.occKey).toBe('NVDA261218C00150000');
    expect(res.exerciseIntent).toBe('NotAuthorizedInAdvance');
    // Option stop risk: (7.35 - 3.70) * 2 * 100 = $730.00
    // Underlying stop intrinsic at 140: $0 -> loss (7.35 - 0) * 2 * 100 = $1,470.00
    // Nearest nonnegative stop boundary = $730.00
    expect(res.baseline.originalPlannedRisk).toEqual(fromDecimalString('730.00'));
    expect(res.baseline.originalPlannedRiskDisplay).toBe('$730.00');
    // Option target reward: (14.80 - 7.35) * 2 * 100 = $1,490.00
    // Underlying target intrinsic at 175: $25 -> reward (25 - 7.35) * 2 * 100 = $3,530.00
    // Nearest nonnegative target boundary = $1,490.00
    expect(res.baseline.originalPlannedReward).toEqual(fromDecimalString('1490.00'));
    expect(res.baseline.originalPlannedRewardDisplay).toBe('$1,490.00');
    expect(res.conditions).toHaveLength(4);
  });

  it('assesses a Cash-Secured Put plan with Underlying Stop intrinsic loss and Option Target', () => {
    const res = assessTradePlan({
      strategyProductKey: 'cash-secured-put',
      symbol: 'DALE',
      quantity: '6',
      intendedEntryPrice: '0.94',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '57.50',
      optionStopPrice: '2.00',
      underlyingStopPrice: '54.00',
      optionTargetPrice: '0.20',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;

    // Option stop: (2.00 - 0.94) * 6 * 100 = $636.00
    // Underlying stop $54: intrinsic = 57.50 - 54.00 = $3.50; loss = (3.50 - 0.94) * 6 * 100 = $1,536.00
    // 1R = min($636, $1536) = $636.00
    expect(res.baseline.originalPlannedRisk).toEqual(fromDecimalString('636.00'));
    // Option target $0.20: reward = (0.94 - 0.20) * 6 * 100 = $444.00
    expect(res.baseline.originalPlannedReward).toEqual(fromDecimalString('444.00'));
    expect(res.positionSide).toBe('Short');
    expect(res.multiplier).toBe(100);
  });

  it('rejects invalid option plan inputs with exact field names', () => {
    const nonInt = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'NVDA',
      quantity: '1.5',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
    });
    expect(nonInt.status).toBe('Rejected');
    if (nonInt.status === 'Rejected') {
      expect(nonInt.errors.map((e) => e.field)).toContain('quantity');
    }

    const invertedCsp = assessTradePlan({
      strategyProductKey: 'cash-secured-put',
      symbol: 'DALE',
      quantity: '6',
      intendedEntryPrice: '0.94',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '57.50',
      optionStopPrice: '0.50', // invalid: CSP stop must be ABOVE entry
      optionTargetPrice: '1.50', // invalid: CSP target must be BELOW entry
    });
    expect(invertedCsp.status).toBe('Rejected');
    if (invertedCsp.status === 'Rejected') {
      expect(invertedCsp.errors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['optionStopPrice', 'optionTargetPrice']),
      );
    }

    const disallowedCriteria = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '5.00',
      contractMode: 'ObjectiveCriteria',
      expirationRule: '30-45 DTE',
      strikeRule: 'First OTM Call',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
    });
    expect(disallowedCriteria.status).toBe('Rejected');
    if (disallowedCriteria.status === 'Rejected') {
      expect(disallowedCriteria.errors.map((e) => e.field)).toContain('contractMode');
    }

    const missingBoundary = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '130',
      underlyingStopPrice: '140.00', // ITM at stop -> no intrinsic loss unless Frozen Loss ($) supplied
      optionTargetPrice: '10.00',
    });
    expect(missingBoundary.status).toBe('Rejected');
    if (missingBoundary.status === 'Rejected') {
      expect(missingBoundary.errors.map((e) => e.field)).toContain('underlyingStopLossDollars');
    }
  });

  it('derives FIFO Lot Matches and 100x fee allocation across partial and final Long Call closes', () => {
    const derivedCall = deriveClosedNvdaCallFixture();
    // Realized: ((10.50-7.35)*100 - 0.65 - 0.65) + ((12.40-7.35)*100 - 0.65 - 0.65) = 313.70 + 503.70 = 817.40
    expect(derivedCall.realizedPnl).toEqual(fromDecimalString('817.40'));
    expect(derivedCall.realizedPnlDisplay).toBe('+$817.40');
    expect(derivedCall.terminalDisposition).toBe('Closed via sale of 2 contracts');
  });

  it('derives OptionDispositionTiming FullyDisposedPreExpiration on pre-expiration Long Call close', () => {
    const derivedCall = deriveClosedNvdaCallFixture();
    expect(derivedCall.optionDispositionTiming.status).toBe('FullyDisposedPreExpiration');
    if (derivedCall.optionDispositionTiming.status === 'FullyDisposedPreExpiration') {
      expect(derivedCall.optionDispositionTiming.display).toBe(
        'Fully disposed before expiration: 2 before expiration, 0 at expiration',
      );
    }
  });

  it('derives Cash-Secured Put short P&L and buy-back terminal disposition', () => {
    // Cash-Secured Put (Sell 6 @ 0.94, Buy to close 6 @ 0.20, fees 0) -> +(0.94 - 0.20) * 6 * 100 = +$444.00
    const derivedCsp = deriveTradePosition({
      storedLifecycleState: 'Closed',
      plan: {
        strategyProductKey: 'cash-secured-put',
        instrumentKind: 'Option',
        positionSide: 'Short',
        multiplier: 100,
        optionContract: {
          underlyingSymbol: 'DALE',
          expirationDate: '2026-11-20',
          strike: ser('57.50'),
          right: 'Put',
          multiplier: 100,
          occKey: 'DALE261120P00057500',
        },
        plannedQuantity: ser('6'),
        intendedEntryPrice: ser('0.94'),
        stopPrice: ser('2.00'),
        targetPrice: ser('0.20'),
      },
      originalPlannedRisk: ser('636.00'),
      executions: [
        makeExecution({
          id: 'csp-open',
          side: 'Sell',
          quantity: '6',
          fillPrice: '0.94',
          fee: '0',
          economicTime: '2026-11-02T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'csp-close',
          side: 'Buy',
          quantity: '6',
          fillPrice: '0.20',
          fee: '0',
          economicTime: '2026-11-16T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
      calendar: nyseSessionCalendar,
    });
    expect(derivedCsp.realizedPnl).toEqual(fromDecimalString('444.00'));
    expect(derivedCsp.terminalDisposition).toBe('Closed via buy-back of 6 contracts');
  });

  it('detects PlannedLegTerms deviation when filled option contract differs from exact planned contract', () => {
    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: {
          underlyingSymbol: 'NVDA',
          expirationDate: '2026-12-18',
          strike: ser('150'),
          right: 'Call',
          multiplier: 100,
          occKey: 'NVDA261218C00150000',
        },
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('7.35'),
        stopPrice: ser('3.70'),
        targetPrice: ser('14.80'),
      },
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '6.10',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-12-18',
            strike: ser('155'),
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261218C00155000',
          },
        }),
      ],
    });

    expect(derived.fulfillment).toBe('FilledWithDeviation');
    expect(derived.deviations.some((d) => d.kind === 'PlannedLegTerms')).toBe(true);
  });

  it('evaluates dual OR Stops & Targets (AC-CALC-003) when Underlying breaches while Option stays Active', () => {
    const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
    const breached = evaluateTrade({
      derived,
      plan: {
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-12', price: ser('138.00') },
      priorMark: { sessionDate: '2026-11-11', price: ser('142.00') },
      todayOptionMark: { sessionDate: '2026-11-12', price: ser('4.10') },
      priorOptionMark: { sessionDate: '2026-11-11', price: ser('4.60') },
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(breached.availability).toBe('Available');
    if (breached.availability !== 'Available') return;
    expect(breached.stopCondition.status).toBe('Breached');
    expect(breached.stopConditions.find((c) => c.target === 'Underlying')?.status).toBe('Breached');
    expect(breached.stopConditions.find((c) => c.target === 'Option')?.status).toBe('Active');
    expect(breached.stopCondition.overrunDollars!.num >= 0n).toBe(true);
    // Worst case (long call expires worthless): 4.10 * 2 * 100 = $820.00
    expect(breached.worstCaseRisk).toEqual(fromDecimalString('820.00'));
    expect(breached.maxReward.kind).toBe('Unbounded');
  });

  it('returns Partial Unavailable with Option openPnl and OV-04 priorContext when Underlying Mark is missing (AC-CALC-002)', () => {
    const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
    const partial = evaluateTrade({
      derived,
      plan: {
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-13',
      entrySessionDate: '2026-11-04',
      todayMark: null,
      priorMark: { sessionDate: '2026-11-12', price: ser('138.00') },
      todayOptionMark: { sessionDate: '2026-11-13', price: ser('5.00') },
      priorOptionMark: { sessionDate: '2026-11-12', price: ser('4.10') },
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(partial.availability).toBe('Unavailable');
    if (partial.availability !== 'Unavailable') return;
    expect(partial.partial.missingInstruments).toContain('Underlying');
    expect(partial.partial.realizedPnl).toEqual(fromInteger(0));
    expect(partial.partial.openPnl).toEqual(fromDecimalString('-470.00'));
    expect(partial.priorContext?.asOfSessionDate).toBe('2026-11-12');
  });

  it('evaluates open Option trade as SettlementDue when expectedSessionDate >= expirationDate (AC-SET-003)', () => {
    const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
    const due = evaluateTrade({
      derived,
      plan: {
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-12-21',
      entrySessionDate: '2026-11-04',
      todayMark: null,
      priorMark: { sessionDate: '2026-12-18', price: ser('160.00') },
      todayOptionMark: null,
      priorOptionMark: { sessionDate: '2026-12-18', price: ser('10.00') },
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(due.availability).toBe('SettlementDue');
  });

  it('reconciles Stop-Discipline episodes across consecutive underlying breaches in Option replay', () => {
    const { assessed, contract, execs, uMarks, oMarks } = setupDaleCspScenario();
    const episodes = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-dale',
      instrumentKind: 'Option',
      positionSide: 'Short',
      multiplier: 100,
      optionContract: contract,
      stopPrice: ExactNumber.toJSON(assessed.stopPrice),
      planConditions: assessed.conditions,
      executions: execs,
      effectiveMarks: uMarks,
      effectiveOptionMarks: oMarks,
      reviewActions: [
        { reviewDate: '2026-11-02', action: 'Hold' },
        { reviewDate: '2026-11-03', action: 'Hold' },
        { reviewDate: '2026-11-04', action: 'Hold' },
      ],
      calendar: nyseSessionCalendar,
    });
    expect(episodes).toHaveLength(1);
    expect(episodes[0]!.sessionCount).toBe(2);
    expect(episodes[0]!.startSessionDate).toBe('2026-11-03');
    expect(episodes[0]!.endSessionDate).toBe('2026-11-04');
  });

  it('computes pure Mark-based option Corridor replay (OV-08) for Cash-Secured Put', () => {
    const { assessed, contract, execs, uMarks, oMarks } = setupDaleCspScenario();
    const model = replayTrade({
      tradeId: 'trd-dale',
      symbol: 'DALE',
      instrumentKind: 'Option',
      positionSide: 'Short',
      multiplier: 100,
      optionContract: contract,
      sessions: ['2026-11-02', '2026-11-03', '2026-11-04'],
      reviewDate: '2026-11-04',
      plan: {
        strategyProductKey: 'cash-secured-put',
        instrumentKind: 'Option',
        positionSide: 'Short',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ExactNumber.toJSON(assessed.quantity),
        intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward),
      executions: execs,
      effectiveMarks: uMarks,
      effectiveOptionMarks: oMarks,
      reviewActions: [
        { reviewDate: '2026-11-02', action: 'Hold' },
        { reviewDate: '2026-11-03', action: 'Hold' },
        { reviewDate: '2026-11-04', action: 'Hold' },
      ],
      calendar: nyseSessionCalendar,
    });
    expect(model.instrumentKind).toBe('Option');
    expect(model.strikePrice).toEqual(fromDecimalString('57.50'));
    expect(model.underlyingStopPrice).toEqual(fromDecimalString('54.00'));
    expect(model.underlyingTargetPrice).toBeNull();
    // Day 2 total P&L at M_o = $4.42 vs entry $0.94 -> (0.94 - 4.42)*6*100 = -$2,088.00
    expect(model.sessions[2]!.totalPnl).toEqual(fromDecimalString('-2088.00'));
    expect(model.sessions[2]!.optionMarkDisplay).toBe('$4.42');
    expect(model.sessions[2]!.stopStatus).toBe('Breached');
  });

  it('builds Cash-Secured Put PlanVsActual summary with option contract and strategy constants', () => {
    const { assessed, contract, execs, uMarks, oMarks } = setupDaleCspScenario();
    expect([LONG_CALL_STRATEGY_ID, LONG_PUT_STRATEGY_ID, CASH_SECURED_PUT_STRATEGY_ID]).toHaveLength(
      3,
    );
    const pva = buildTradePlanVsActual({
      trade: makeTradeRow({
        symbol: 'DALE',
        instrumentKind: 'Option',
        positionSide: 'Short',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('6'),
        intendedEntryPrice: ser('0.94'),
        stopPrice: ser('54.00'),
        targetPrice: ser('0.20'),
        planConditions: assessed.conditions,
      }),
      sortedExecutions: execs,
      symMarks: uMarks.map((m) => makeMark({ symbol: 'DALE', sessionDate: m.sessionDate, price: '59.60' })),
      optMarks: oMarks.map((m) => makeMark({ symbol: contract.occKey, sessionDate: m.sessionDate, price: '1.10' })),
      entrySessionDate: '2026-11-02',
      closedSessionDate: '2026-11-16',
      realizedPnlDisplay: '+$444.00',
      realizedRDisplay: '+0.29R',
      realizedPnlPositive: true,
      averageEntryPriceDisplay: '$0.94',
      derivedOptionDispositionDisplay: null,
      calendar: nyseSessionCalendar,
    });
    expect(pva.plannedEntrySummary).toContain('6 contracts');
    expect(pva.actualEntrySummary).toContain('Sold 6 contracts');
  });

  it('rejects unsupported strategy shapes (Short Stock / 4-leg Iron Condor) in assessTradePlan', () => {
    const shortStock = assessTradePlan({
      strategyProductKey: 'short-stock',
      strategyRoles: [{ instrument: 'Stock', side: 'Short', relativeQuantity: 1 }],
      symbol: 'AAPL',
      quantity: '100',
      intendedEntryPrice: '150.00',
      stopPrice: '155.00',
      targetPrice: '135.00',
    });
    expect(shortStock).toEqual({
      status: 'Rejected',
      errors: [
        {
          field: 'symbol',
          message:
            'Unsupported strategy shape: only Long Stock, Single-Leg Options, and 2-leg Vertical Option Spreads are supported.',
        },
      ],
    });

    const ironCondor = assessTradePlan({
      strategyProductKey: 'iron-condor',
      strategyRoles: [
        { instrument: 'Put', side: 'Long', relativeQuantity: 1 },
        { instrument: 'Put', side: 'Short', relativeQuantity: 1 },
        { instrument: 'Call', side: 'Short', relativeQuantity: 1 },
        { instrument: 'Call', side: 'Long', relativeQuantity: 1 },
      ],
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '2.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      lowerStrike: '140',
      higherStrike: '150',
      spreadStopPrice: '4.00',
      spreadTargetPrice: '0.50',
    });
    expect(ironCondor).toEqual({
      status: 'Rejected',
      errors: [
        {
          field: 'symbol',
          message:
            'Unsupported strategy shape: only Long Stock, Single-Leg Options, and 2-leg Vertical Option Spreads are supported.',
        },
      ],
    });
  });

  it('derives SettledAtExpiration and Mixed OptionDispositionTiming accurately', () => {
    const plan = {
      strategyProductKey: 'long-call',
      instrumentKind: 'Option' as const,
      positionSide: 'Long' as const,
      multiplier: 100 as const,
      optionContract: {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-11-20',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261120C00150000',
      },
      plannedQuantity: ser('2'),
      intendedEntryPrice: ser('5.00'),
      stopPrice: ser('2.50'),
      targetPrice: ser('10.00'),
    };
    const mixed = deriveTradePosition({
      storedLifecycleState: 'Closed',
      plan,
      originalPlannedRisk: ser('500.00'),
      executions: [
        makeExecution({
          id: 'o1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'c1',
          side: 'Sell',
          quantity: '1',
          fillPrice: '6.00',
          fee: '0',
          economicTime: '2026-11-16T15:00:00.000Z',
          recordedSequence: 3,
        }),
        makeExecution({
          id: 'c2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '0.00',
          fee: '0',
          economicTime: '2026-11-23T15:00:00.000Z',
          recordedSequence: 4,
        }),
      ],
      calendar: nyseSessionCalendar,
    });
    expect(mixed.optionDispositionTiming.status).toBe('Mixed');
    if (mixed.optionDispositionTiming.status === 'Mixed') {
      expect(mixed.optionDispositionTiming.preExpirationQuantity).toEqual(fromInteger(1));
      expect(mixed.optionDispositionTiming.expirationSettlementQuantity).toEqual(fromInteger(1));
    }

    const expOnly = deriveTradePosition({
      storedLifecycleState: 'Closed',
      plan,
      originalPlannedRisk: ser('500.00'),
      executions: [
        makeExecution({
          id: 'o1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'c1',
          side: 'Sell',
          quantity: '2',
          fillPrice: '0.00',
          fee: '0',
          economicTime: '2026-11-20T21:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
      calendar: nyseSessionCalendar,
    });
    expect(expOnly.optionDispositionTiming.status).toBe('SettledAtExpiration');
  });

  it('requires all missing instruments acknowledged and leaves Partial condition impact Unavailable when Option Mark is missing', () => {
    const legacyConditions = [
      {
        id: 'cond-stop-o',
        role: 'Stop' as const,
        target: 'Option' as const,
        direction: 'AtOrBelow' as const,
        triggerPrice: ser('1.50'),
        monetaryBasis: 'DirectPrice' as const,
        frozenLossDollars: ser('300.00'),
      },
      {
        id: 'cond-stop-u',
        role: 'Stop' as const,
        target: 'Underlying' as const,
        direction: 'AtOrAbove' as const,
        triggerPrice: ser('85.00'),
        monetaryBasis: 'FrozenLossBoundary' as const,
        frozenLossDollars: ser('300.00'),
      },
      {
        id: 'cond-target-o',
        role: 'Target' as const,
        target: 'Option' as const,
        direction: 'AtOrAbove' as const,
        triggerPrice: ser('6.00'),
        monetaryBasis: 'DirectPrice' as const,
        frozenRewardDollars: ser('600.00'),
      },
    ];

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-put',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: null,
        selectionCriteria: { expirationRule: 'Monthly', strikeRule: 'ATM Put' },
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('3.00'),
        stopPrice: ser('1.50'),
        targetPrice: ser('6.00'),
        planConditions: legacyConditions,
      },
      originalPlannedRisk: ser('300.00'),
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '3.00',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
        }),
      ],
    });

    // Underlying Mark present, Option Mark missing, ONLY Option acknowledged -> still incomplete!
    const partial = evaluateTrade({
      derived,
      plan: {
        symbol: 'CORV',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Put',
        multiplier: 100,
        stopPrice: ser('1.50'),
        targetPrice: ser('6.00'),
        planConditions: legacyConditions,
      },
      originalPlannedRisk: ser('300.00'),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('84.00') },
      priorMark: null,
      todayOptionMark: null,
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: true,
    });
    expect(partial.availability).toBe('Unavailable');
    if (partial.availability === 'Unavailable') {
      expect(partial.partial.missingInstruments).toEqual(['Option']);
      expect(partial.acknowledgedUnavailable).toBe(true);
      const uCond = partial.partial.conditions.find((c) => c.target === 'Underlying');
      expect(uCond?.status).toBe('Unavailable');
    }

    // Long Put with both Marks available but legacy ObjectiveCriteria unsettled strike -> Max Reward Unavailable
    const evalNoStrike = evaluateTrade({
      derived,
      plan: {
        symbol: 'CORV',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Put',
        multiplier: 100,
        stopPrice: ser('1.50'),
        targetPrice: ser('6.00'),
        planConditions: legacyConditions,
      },
      originalPlannedRisk: ser('300.00'),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('84.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-05', price: ser('4.00') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
    });
    expect(evalNoStrike.availability).toBe('Available');
    if (evalNoStrike.availability === 'Available') {
      expect(evalNoStrike.maxReward.kind).toBe('Unavailable');
    }
  });

  it('rejects covered-call unsupported strategy shape with symbol field error', () => {
    const badProd = assessTradePlan({
      strategyProductKey: 'covered-call',
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '5.00',
      stopPrice: '3.00',
      targetPrice: '9.00',
    });
    expect(badProd.status).toBe('Rejected');
    if (badProd.status === 'Rejected') {
      expect(badProd.errors[0]?.field).toBe('symbol');
      expect(badProd.errors[0]?.message).toContain('Unsupported strategy shape');
    }
  });

  it('marks at most one nearest condition across multi-condition stops and targets', () => {
    const { assessed, derived } = setupOpenNvdaDualConditionFixture();
    const evalRes = evaluateTrade({
      derived,
      plan: {
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('150.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-05', price: ser('7.00') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(evalRes.availability).toBe('Available');
    if (evalRes.availability === 'Available') {
      const totalNearest =
        evalRes.stopConditions.filter((s) => s.nearest).length +
        evalRes.targetConditions.filter((t) => t.nearest).length;
      expect(totalNearest).toBe(1);
    }
  });

  it('keeps replay Standing coherent as PastStop when only Underlying Mark triggers Stop', () => {
    const { assessed } = setupOpenNvdaDualConditionFixture();
    const replay = replayTrade({
      tradeId: 'trd-nvda-partial-breach',
      symbol: 'NVDA',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: assessed.optionContract,
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        intendedEntryPrice: ExactNumber.toJSON(fromDecimalString('7.35')),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward!),
      sessions: ['2026-11-04', '2026-11-05'],
      reviewDate: '2026-11-05',
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: assessed.optionContract!,
        }),
      ],
      effectiveMarks: [
        makeMark({ symbol: 'NVDA', sessionDate: '2026-11-04', price: '150.00' }),
        makeMark({ symbol: 'NVDA261218C00150000', sessionDate: '2026-11-04', price: '7.50' }),
        makeMark({ symbol: 'NVDA', sessionDate: '2026-11-05', price: '139.00' }),
      ],
      acknowledgedUnavailableDates: [],
      reviewActions: [],
      calendar: nyseSessionCalendar,
    });
    const nov5 = replay.sessions[1]!;
    expect(nov5.stopStatus).toBe('Breached');
    expect(nov5.standing).toEqual({ kind: 'PastStop', overrunR: 0 });
  });

  it('handles planConditions missing Stop or Target conditions without crashing in evaluateTrade', () => {
    const assessed = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '7.35',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      exerciseIntent: 'NotAuthorizedInAdvance',
      optionStopPrice: '3.70',
      optionTargetPrice: '14.80',
    });
    if (assessed.status !== 'Accepted') throw new Error('expected Accepted');
    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        intendedEntryPrice: ser('7.35'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: assessed.optionContract!,
        }),
      ],
    });

    // Only Stop condition, zero Target conditions
    const stopsOnly = evaluateTrade({
      derived,
      plan: {
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions.filter((c) => c.role === 'Stop'),
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('150.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-05', price: ser('7.00') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(stopsOnly.availability).toBe('Available');
    if (stopsOnly.availability === 'Available') {
      expect(stopsOnly.targetConditions).toHaveLength(0);
      expect(stopsOnly.stopConditions[0]?.nearest).toBe(true);
    }

    // Only Target condition, zero Stop conditions
    const targetsOnly = evaluateTrade({
      derived,
      plan: {
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions.filter((c) => c.role === 'Target'),
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('150.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-05', price: ser('7.00') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(targetsOnly.availability).toBe('Available');
    if (targetsOnly.availability === 'Available') {
      expect(targetsOnly.stopConditions).toHaveLength(0);
      expect(targetsOnly.targetConditions[0]?.nearest).toBe(true);
    }
  });

  it('preserves Breached and Reached status on Underlying conditions when Option Mark is missing', () => {
    const assessed = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '7.35',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      exerciseIntent: 'NotAuthorizedInAdvance',
      optionStopPrice: '3.70',
      underlyingStopPrice: '140.00',
      optionTargetPrice: '14.80',
      underlyingTargetPrice: '175.00',
    });
    if (assessed.status !== 'Accepted') throw new Error('expected Accepted');

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        intendedEntryPrice: ser('7.35'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: assessed.optionContract!,
        }),
      ],
    });

    const breachedPartial = evaluateTrade({
      derived,
      plan: {
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('139.00') },
      priorMark: null,
      todayOptionMark: null,
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: true,
      calendar: nyseSessionCalendar,
    });
    expect(breachedPartial.availability).toBe('Unavailable');
    if (breachedPartial.availability === 'Unavailable') {
      const uStop = breachedPartial.partial.conditions.find(
        (c) => c.target === 'Underlying' && c.role === 'Stop',
      );
      const uTarget = breachedPartial.partial.conditions.find(
        (c) => c.target === 'Underlying' && c.role === 'Target',
      );
      expect(uStop?.status).toBe('Breached');
      expect(uTarget?.status).toBe('Unavailable');
    }

    const reachedPartial = evaluateTrade({
      derived,
      plan: {
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ExactNumber.toJSON(fromInteger(2)),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-05',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-05', price: ser('176.00') },
      priorMark: null,
      todayOptionMark: null,
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: true,
      calendar: nyseSessionCalendar,
    });
    expect(reachedPartial.availability).toBe('Unavailable');
    if (reachedPartial.availability === 'Unavailable') {
      const uTarget = reachedPartial.partial.conditions.find(
        (c) => c.target === 'Underlying' && c.role === 'Target',
      );
      expect(uTarget?.status).toBe('Reached');
    }
  });

  it('shows selection criteria in plannedEntrySummary for ObjectiveCriteria plans and executed contract in actualEntrySummary', () => {
    const criteriaTrade = makeTradeRow({
      id: 'trd-obj-crit-pva',
      symbol: 'CORV',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      selectionCriteria: { expirationRule: 'Monthly >= 30 DTE', strikeRule: 'ATM Put' },
      plannedQuantity: ser('2'),
      intendedEntryPrice: ser('3.00'),
      stopPrice: ser('1.50'),
      targetPrice: ser('6.00'),
      lifecycleState: 'Closed',
    });
    const filledContract = {
      underlyingSymbol: 'CORV',
      expirationDate: '2026-12-18',
      strike: ser('80'),
      right: 'Put' as const,
      multiplier: 100 as const,
      occKey: 'CORV261218P00080000',
    };
    const pva = buildTradePlanVsActual({
      trade: criteriaTrade,
      sortedExecutions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '3.00',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: filledContract,
        }),
        makeExecution({
          side: 'Sell',
          quantity: '2',
          fillPrice: '6.00',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
          optionContract: filledContract,
        }),
      ],
      symMarks: [],
      optMarks: [],
      entrySessionDate: '2026-11-04',
      closedSessionDate: '2026-11-10',
      realizedPnlDisplay: '+$600.00',
      realizedRDisplay: '+2.00R',
      realizedPnlPositive: true,
      averageEntryPriceDisplay: '$3.00',
      derivedOptionDispositionDisplay: 'Fully disposed before expiration: 2 before expiration, 0 at expiration',
      calendar: nyseSessionCalendar,
    });
    expect(pva.plannedEntrySummary).toBe('2 contracts at $3.00 (Monthly >= 30 DTE; ATM Put)');
    expect(pva.actualEntrySummary).toContain('CORV 18 Dec 2026 $80 Put');
    expect(pva.actualEntrySummary).not.toContain('Monthly >= 30 DTE');

    // Exact plan keeps contract in plannedEntrySummary and also names executed contract in actualEntrySummary
    const exactTrade = makeTradeRow({
      id: 'trd-exact-pva',
      symbol: 'CORV',
      instrumentKind: 'Option',
      positionSide: 'Short',
      multiplier: 100,
      optionContract: filledContract,
      plannedQuantity: ser('2'),
      intendedEntryPrice: ser('3.00'),
      stopPrice: ser('4.50'),
      targetPrice: ser('1.50'),
      lifecycleState: 'Closed',
    });
    const exactPva = buildTradePlanVsActual({
      trade: exactTrade,
      sortedExecutions: [
        makeExecution({
          side: 'Sell',
          quantity: '2',
          fillPrice: '3.00',
          fee: '0',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.50',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
      symMarks: [],
      optMarks: [],
      entrySessionDate: '2026-11-04',
      closedSessionDate: '2026-11-10',
      realizedPnlDisplay: '+$300.00',
      realizedRDisplay: '+1.00R',
      realizedPnlPositive: true,
      averageEntryPriceDisplay: '$3.00',
      derivedOptionDispositionDisplay: 'Fully disposed before expiration: 2 before expiration, 0 at expiration',
      calendar: nyseSessionCalendar,
    });
    expect(exactPva.plannedEntrySummary).toContain('CORV 18 Dec 2026 $80 Put');
    expect(exactPva.actualEntrySummary).toContain('CORV 18 Dec 2026 $80 Put');
  });

  it('uses planned frozen estimate wording for FrozenLossBoundary conditions and reserves "at expiration" for ExpirationIntrinsic', () => {
    const assessed = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'BREN',
      quantity: '1',
      intendedEntryPrice: '4.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '100',
      underlyingStopPrice: '95.00',
      underlyingStopLossDollars: '180.00',
      underlyingTargetPrice: '112.00',
    });
    expect(assessed.status).toBe('Accepted');
    if (assessed.status !== 'Accepted') return;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('4.00'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '1',
          fillPrice: '4.00',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
        }),
      ],
    });

    const ev = evaluateTrade({
      derived,
      plan: {
        symbol: 'BREN',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: assessed.optionContract,
        plannedQuantity: ser('1'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-10',
      todayMark: { sessionDate: '2026-11-12', price: ser('101.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-12', price: ser('4.50') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(ev.availability).toBe('Available');
    if (ev.availability !== 'Available') return;
    expect(ev.stopCondition.explanation).toContain('using the planned frozen estimate if BREN reaches $95.00');
    expect(ev.stopCondition.explanation).not.toContain('at expiration');
    expect(ev.targetCondition.explanation).toContain('if BREN is at $112.00 at expiration');
  });

  it('exposes exact Rational atStopTotalPnl, atTargetTotalPnl, and priorTotalPnl on Option AvailableTradeEvaluation', () => {
    const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
    const ev = evaluateTrade({
      derived,
      plan: {
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-04',
      todayMark: { sessionDate: '2026-11-12', price: ser('145.00') },
      priorMark: { sessionDate: '2026-11-11', price: ser('146.00') },
      todayOptionMark: { sessionDate: '2026-11-12', price: ser('5.50') },
      priorOptionMark: { sessionDate: '2026-11-11', price: ser('6.00') },
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });
    expect(ev.availability).toBe('Available');
    if (ev.availability !== 'Available') return;
    expect(ev.atStopTotalPnl).toEqual(fromDecimalString('-730.00'));
    expect(ev.atTargetTotalPnl).toEqual(fromDecimalString('1490.00'));
    expect(ev.priorTotalPnl).toEqual(fromDecimalString('-270.00'));
  });

  it('keeps ExpirationIntrinsic boundary Unavailable when contract is null even if frozenLossDollars is populated', () => {
    const assessed = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'BREN',
      quantity: '1',
      intendedEntryPrice: '4.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '100',
      underlyingStopPrice: '95.00',
      underlyingTargetPrice: '112.00',
    });
    expect(assessed.status).toBe('Accepted');
    if (assessed.status !== 'Accepted') return;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: null,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('4.00'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '1',
          fillPrice: '4.00',
          fee: '0',
          economicTime: '2026-11-10T15:00:00.000Z',
        }),
      ],
    });

    const ev = evaluateTrade({
      derived,
      plan: {
        symbol: 'BREN',
        instrumentKind: 'Option',
        positionSide: 'Long',
        optionRight: 'Call',
        multiplier: 100,
        optionContract: null,
        plannedQuantity: ser('1'),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-10',
      todayMark: { sessionDate: '2026-11-12', price: ser('101.00') },
      priorMark: null,
      todayOptionMark: { sessionDate: '2026-11-12', price: ser('4.50') },
      priorOptionMark: null,
      todayUnavailableAcknowledged: false,
      todayOptionUnavailableAcknowledged: false,
      calendar: nyseSessionCalendar,
    });

    expect(ev.availability).toBe('Available');
    if (ev.availability !== 'Available') return;
    expect(ev.stopConditions).toEqual([]);
    expect(ev.targetConditions).toEqual([]);

    expect(assessed.conditions.length).toBe(2);
    for (const cond of assessed.conditions) {
      expect(cond.monetaryBasis).toBe('ExpirationIntrinsic');
      expect(Boolean(cond.frozenLossDollars || cond.frozenRewardDollars)).toBe(true);
      expect(
        computeConditionBoundaryTotalPnl({
          cond,
          realizedPnl: fromInteger(0),
          avgEntry: fromDecimalString('4.00'),
          openQty: fromInteger(1),
          plannedQty: fromInteger(1),
          unconsumedFee: fromInteger(0),
          sideMult: fromInteger(100),
          contract: null,
        }),
      ).toBeNull();
    }

    const stopCond = assessed.conditions.find((c) => c.role === 'Stop')!;
    const frozenBoundaryTotal = computeConditionBoundaryTotalPnl({
      cond: {
        ...stopCond,
        monetaryBasis: 'FrozenLossBoundary',
        frozenLossDollars: ser('180.00'),
      },
      realizedPnl: fromInteger(0),
      avgEntry: fromDecimalString('4.00'),
      openQty: fromInteger(1),
      plannedQty: fromInteger(1),
      unconsumedFee: fromInteger(0),
      sideMult: fromInteger(100),
      contract: null,
    });
    expect(frozenBoundaryTotal).toEqual(fromDecimalString('-180.00'));
  });

  it('attributes OCC expiration year out-of-range (1999/2100) to expirationDate without emitting a strike error', () => {
    for (const expirationDate of ['1999-12-17', '2100-01-15']) {
      const res = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '4.00',
        contractMode: 'Exact',
        expirationDate,
        strike: '100',
        optionStopPrice: '2.00',
        optionTargetPrice: '8.00',
      });
      expect(res.status).toBe('Rejected');
      if (res.status === 'Rejected') {
        expect(res.errors).toContainEqual({
          field: 'expirationDate',
          message: 'Expiration year must be between 2000 and 2099 for OCC option contracts.',
        });
        expect(res.errors.some((e) => e.field === 'strike')).toBe(false);
      }
    }
  });

  it('attributes invalid OCC ticker root on Exact option plan strictly to symbol', () => {
    const res = assessTradePlan({
      strategyProductKey: 'long-call',
      symbol: 'BRK/B',
      quantity: '1',
      intendedEntryPrice: '4.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '100',
      optionStopPrice: '2.00',
      optionTargetPrice: '8.00',
    });
    expect(res.status).toBe('Rejected');
    if (res.status === 'Rejected') {
      expect(res.errors).toContainEqual({
        field: 'symbol',
        message: 'Enter a valid stock symbol (e.g., AAPL, NVDA, BRK.B).',
      });
      expect(res.errors.some((e) => e.field === 'strike')).toBe(false);
    }
  });

  it('attributes OCC strike precision/range overflow strictly to strike', () => {
    for (const strike of ['100.1234', '100000']) {
      const res = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '4.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike,
        optionStopPrice: '2.00',
        optionTargetPrice: '8.00',
      });
      expect(res.status).toBe('Rejected');
      if (res.status === 'Rejected') {
        expect(res.errors).toContainEqual({
          field: 'strike',
          message: 'Strike price must be below $100,000 with at most 3 decimal places.',
        });
      }
    }
  });

  describe('D9R-01 Unified per-session valuation & standing parity', () => {
    it('computes identical openPnl, stopOverrun, and PastStop standing across evaluateTrade and replayTrade for breached Long Call', () => {
      const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
      const uMark = { sessionDate: '2026-11-12', price: ser('138.00') };
      const oMark = { sessionDate: '2026-11-12', price: ser('3.10') };
      const ev = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        expectedSessionDate: '2026-11-12',
        entrySessionDate: '2026-11-04',
        todayMark: uMark,
        priorMark: null,
        todayOptionMark: oMark,
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });
      const replay = replayTrade({
        tradeId: 'trd-nvda-overrun',
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plan: {
          strategyProductKey: 'long-call',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          plannedQuantity: ExactNumber.toJSON(assessed.quantity),
          intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward!),
        sessions: ['2026-11-04', '2026-11-12'],
        reviewDate: '2026-11-12',
        executions: [
          makeExecution({
            side: 'Buy',
            quantity: '2',
            fillPrice: '7.35',
            fee: '0',
            economicTime: '2026-11-04T15:00:00.000Z',
          }),
        ],
        effectiveMarks: [makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '138.00' })],
        effectiveOptionMarks: [makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '3.10' })],
        acknowledgedUnavailableDates: [],
        reviewActions: [],
        calendar: nyseSessionCalendar,
      });

      expect(ev.availability).toBe('Available');
      if (ev.availability !== 'Available') return;
      const point = replay.sessions[1]!;
      expect(point.totalPnl).toEqual(ev.combinedPnl);
      expect(point.stopOverrun).toEqual(ev.stopCondition.overrunDollars);
      expect(computeTradeStanding(ev)).toEqual(point.standing);
      expect(point.standing).toEqual({ kind: 'PastStop', overrunR: 0.1644 });
      const sessionAnalysis = analyzeTradeAsOfSession({
        trade: {
          id: 'trd-nvda-past-stop',
          accountId: 'acct-1',
          institutionId: 'inst-1',
          strategyId: 'strat_long_call',
          symbol: 'NVDA',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          lifecycleState: 'Open',
          factRevision: 2,
          createdAt: '2026-11-04T14:00:00.000Z',
          updatedAt: '2026-11-04T15:00:00.000Z',
          plannedQuantity: ExactNumber.toJSON(assessed.quantity),
          intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
          baseline: {
            riskPerShare: ExactNumber.toJSON(assessed.baseline.riskPerShare),
            rewardPerShare: ExactNumber.toJSON(assessed.baseline.rewardPerShare),
            originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
            originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward),
            plannedRewardToRisk: ExactNumber.toJSON(assessed.baseline.plannedRewardToRisk),
            originalPlannedRiskDisplay: assessed.baseline.originalPlannedRiskDisplay,
            originalPlannedRewardDisplay: assessed.baseline.originalPlannedRewardDisplay,
            plannedRewardToRiskDisplay: assessed.baseline.plannedRewardToRiskDisplay,
          },
        },
        strategy: undefined,
        sortedExecutions: [
          makeExecution({
            side: 'Buy',
            quantity: '2',
            fillPrice: '7.35',
            fee: '0',
            economicTime: '2026-11-04T15:00:00.000Z',
          }),
        ],
        asOfSessionDate: '2026-11-12',
        marksBySymbol: new Map([
          ['NVDA', [makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '138.00' })]],
          [contract.occKey, [makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '3.10' })]],
        ]),
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });
      expect(sessionAnalysis.standing).toEqual(point.standing);
    });

    it('computes identical Inside-Toward-Stop pct across computeTradeStanding and replayTrade when openPnl is negative', () => {
      const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
      const ev = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        expectedSessionDate: '2026-11-05',
        entrySessionDate: '2026-11-04',
        todayMark: { sessionDate: '2026-11-05', price: ser('145.00') },
        priorMark: null,
        todayOptionMark: { sessionDate: '2026-11-05', price: ser('5.50') },
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });
      const replay = replayTrade({
        tradeId: 'trd-nvda-inside-stop',
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plan: {
          strategyProductKey: 'long-call',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          plannedQuantity: ExactNumber.toJSON(assessed.quantity),
          intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward!),
        sessions: ['2026-11-04', '2026-11-05'],
        reviewDate: '2026-11-05',
        executions: [
          makeExecution({
            side: 'Buy',
            quantity: '2',
            fillPrice: '7.35',
            fee: '0',
            economicTime: '2026-11-04T15:00:00.000Z',
          }),
        ],
        effectiveMarks: [makeMark({ symbol: 'NVDA', sessionDate: '2026-11-05', price: '145.00' })],
        effectiveOptionMarks: [makeMark({ symbol: contract.occKey, sessionDate: '2026-11-05', price: '5.50' })],
        acknowledgedUnavailableDates: [],
        reviewActions: [],
        calendar: nyseSessionCalendar,
      });

      const standing = computeTradeStanding(ev);
      const point = replay.sessions[1]!;
      expect(standing).toEqual({ kind: 'Inside', towards: 'Stop', pct: 51 });
      expect(point.standing).toEqual(standing);
    });

    it('computes identical Inside-Toward-Target pct across computeTradeStanding and replayTrade when openPnl is positive', () => {
      const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
      const ev = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        expectedSessionDate: '2026-11-05',
        entrySessionDate: '2026-11-04',
        todayMark: { sessionDate: '2026-11-05', price: ser('160.00') },
        priorMark: null,
        todayOptionMark: { sessionDate: '2026-11-05', price: ser('10.00') },
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });
      const replay = replayTrade({
        tradeId: 'trd-nvda-inside-target',
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plan: {
          strategyProductKey: 'long-call',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          plannedQuantity: ExactNumber.toJSON(assessed.quantity),
          intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward!),
        sessions: ['2026-11-04', '2026-11-05'],
        reviewDate: '2026-11-05',
        executions: [
          makeExecution({
            side: 'Buy',
            quantity: '2',
            fillPrice: '7.35',
            fee: '0',
            economicTime: '2026-11-04T15:00:00.000Z',
          }),
        ],
        effectiveMarks: [makeMark({ symbol: 'NVDA', sessionDate: '2026-11-05', price: '160.00' })],
        effectiveOptionMarks: [makeMark({ symbol: contract.occKey, sessionDate: '2026-11-05', price: '10.00' })],
        acknowledgedUnavailableDates: [],
        reviewActions: [],
        calendar: nyseSessionCalendar,
      });

      const standing = computeTradeStanding(ev);
      const point = replay.sessions[1]!;
      expect(standing).toEqual({ kind: 'Inside', towards: 'Target', pct: 36 });
      expect(point.standing).toEqual(standing);
    });

    it('derives AtTarget from OV-04 priorContext fallback when today Option Mark is missing and Unmarked when no prior exists', () => {
      const { assessed, contract, derived } = setupOpenNvdaDualConditionFixture();
      const unavailableWithPrior = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        expectedSessionDate: '2026-11-06',
        entrySessionDate: '2026-11-04',
        todayMark: { sessionDate: '2026-11-06', price: ser('165.00') },
        priorMark: { sessionDate: '2026-11-05', price: ser('180.00') },
        todayOptionMark: null,
        priorOptionMark: { sessionDate: '2026-11-05', price: ser('15.50') },
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });
      const unavailableNoPrior = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        },
        originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
        expectedSessionDate: '2026-11-06',
        entrySessionDate: '2026-11-04',
        todayMark: null,
        priorMark: null,
        todayOptionMark: null,
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });

      expect(computeTradeStanding(unavailableWithPrior).kind).toBe('AtTarget');
      expect(computeTradeStanding(unavailableNoPrior)).toEqual({ kind: 'Unmarked' });
      expect(computeTradeStanding(null)).toEqual({ kind: 'Unmarked' });
    });
  });

  describe('TradeAnalysis calendar independence', () => {
    it('imports zero modules from src/market-data inside src/trade-analysis', () => {
      const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/trade-analysis');
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
        .sort();
      expect(files.length).toBeGreaterThan(0);

      const offending = files.flatMap((file) => {
        const content = fs.readFileSync(path.join(dir, file), 'utf8');
        const matches = content.match(/^import[\s\S]*?from\s+['"][^'"]*(market-data|session-calendar)[^'"]*['"];?/gm);
        return matches ? [`${file}: ${matches.join(' | ')}`] : [];
      });

      expect(offending).toEqual([]);
    });

    it('computes SoldBeforeExpiration OptionDispositionTiming when caller passes precomputed execution session dates', () => {
      const derived = deriveTradePosition({
        storedLifecycleState: 'Closed',
        plan: {
          strategyProductKey: 'long-call',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-06-19',
            right: 'Call',
            strike: ser('130'),
            multiplier: 100,
            occKey: 'NVDA  260619C00130000',
          },
          plannedQuantity: ser('1'),
          intendedEntryPrice: ser('4.00'),
          stopPrice: ser('2.00'),
          targetPrice: ser('8.00'),
        },
        executionSessionDates: new Map([
          ['ex-open', '2026-06-10'],
          ['ex-close', '2026-06-18'],
        ]),
        executions: [
          makeExecution({
            id: 'ex-open',
            side: 'Buy',
            quantity: '1',
            fillPrice: '4.00',
            fee: '0',
            economicTime: '2026-06-10T15:00:00Z',
            recordedSequence: 1,
            plannedLegIntent: 'PlannedLeg',
          }),
          makeExecution({
            id: 'ex-close',
            side: 'Sell',
            quantity: '1',
            fillPrice: '6.00',
            fee: '0',
            // 11:00 ET on 2026-06-19: without precomputed map pointing to 2026-06-18 this would be SettledAtExpiration
            economicTime: '2026-06-19T15:00:00Z',
            recordedSequence: 2,
            plannedLegIntent: 'PlannedLeg',
          }),
        ],
      });

      expect(derived.optionDispositionTiming.status).toBe('FullyDisposedPreExpiration');
    });

    it('preserves exact expirationSessionsLeft and expirationCalendarDaysLeft when passed into evaluateTrade', () => {
      const derived = deriveTradePosition({
        storedLifecycleState: 'Open',
        plan: {
          strategyProductKey: 'long-call',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-06-19',
            right: 'Call',
            strike: ser('130'),
            multiplier: 100,
            occKey: 'NVDA  260619C00130000',
          },
          plannedQuantity: ser('1'),
          intendedEntryPrice: ser('4.00'),
          stopPrice: ser('2.00'),
          targetPrice: ser('8.00'),
        },
        executions: [
          makeExecution({
            id: 'ex-open',
            side: 'Buy',
            quantity: '1',
            fillPrice: '4.00',
            fee: '0',
            economicTime: '2026-06-10T15:00:00Z',
            recordedSequence: 1,
            plannedLegIntent: 'PlannedLeg',
          }),
        ],
      });

      const ev = evaluateTrade({
        derived,
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-06-19',
            right: 'Call',
            strike: ser('130'),
            multiplier: 100,
            occKey: 'NVDA  260619C00130000',
          },
          stopPrice: ser('2.00'),
          targetPrice: ser('8.00'),
        },
        originalPlannedRisk: ser('200'),
        expectedSessionDate: '2026-06-11',
        todayMark: { sessionDate: '2026-06-11', price: ser('135') },
        priorMark: null,
        todayOptionMark: { sessionDate: '2026-06-11', price: ser('5.50') },
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        expirationSessionsLeft: 42,
        expirationCalendarDaysLeft: 61,
      });

      expect(ev.availability).toBe('Available');
      if (ev.availability === 'Available') {
        expect(ev.expirationSessionsLeft).toBe(42);
        expect(ev.expirationCalendarDaysLeft).toBe(61);
      }
    });

    it('formats short dates in PlanVsActual using caller-supplied session metadata', () => {
      const trade = makeTradeRow({
        id: 'tr-pva-cal',
        symbol: 'AAPL',
        lifecycleState: 'Closed',
        terminalDisposition: 'Closed',
        plannedQuantity: ser('10'),
        intendedEntryPrice: ser('100'),
        stopPrice: ser('95'),
        targetPrice: ser('115'),
      });
      const openExec = makeExecution({
        id: 'ex-1',
        tradeId: 'tr-pva-cal',
        side: 'Buy',
        quantity: '10',
        fillPrice: '100',
        fee: '0',
        economicTime: '2026-05-01T15:00:00Z',
        recordedSequence: 1,
        plannedLegIntent: 'PlannedLeg',
      });
      const closeExec = makeExecution({
        id: 'ex-2',
        tradeId: 'tr-pva-cal',
        side: 'Sell',
        quantity: '10',
        fillPrice: '115',
        fee: '0',
        economicTime: '2026-05-05T15:00:00Z',
        recordedSequence: 2,
        plannedLegIntent: 'PlannedLeg',
      });

      const pva = buildTradePlanVsActual({
        trade,
        sortedExecutions: [openExec, closeExec],
        symMarks: [
          makeMark({ symbol: 'AAPL', sessionDate: '2026-05-01', price: '100', effective: true }),
          makeMark({ symbol: 'AAPL', sessionDate: '2026-05-04', price: '94', effective: true }),
          makeMark({ symbol: 'AAPL', sessionDate: '2026-05-05', price: '116', effective: true }),
        ],
        entrySessionDate: '2026-05-01',
        closedSessionDate: '2026-05-05',
        realizedPnlDisplay: '+$150.00',
        realizedRDisplay: '+3.00R',
        realizedPnlPositive: true,
        averageEntryPriceDisplay: '$100.00',
        derivedOptionDispositionDisplay: null,
        calendar: {
          getExchangeDateForInstant: (dt) => dt.toISOString().slice(0, 10),
          formatSessionDateShort: (ymd) => `CAL(${ymd})`,
        },
      });

      expect(pva.actualEntrySummary).toContain('CAL(2026-05-01)');
      expect(pva.exitSummary).toContain('CAL(2026-05-05)');
      expect(pva.stopFirstReachedShort).toBe('CAL(2026-05-04)');
      expect(pva.targetFirstReachedShort).toBe('CAL(2026-05-05)');
    });
  });

  describe('D9R-04 analyzeTradeAsOfSession unified valuation', () => {
    const longPutStrategy = {
      productKey: 'long-put',
      shape: { roles: [{ instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 }] },
    };
    const longCallStrategy = {
      productKey: 'long-call',
      shape: { roles: [{ instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 }] },
    };

    it('preserves optionRight on Long Put plan without executed contract so maxReward is Strike-unavailable instead of Unbounded (fixes drift #1)', () => {
      const trade = makeTradeRow({
        id: 'trd-put-obj',
        symbol: 'CORV',
        strategyId: LONG_PUT_STRATEGY_ID,
        lifecycleState: 'Open',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: null,
        selectionCriteria: { expirationRule: 'Monthly >= 30 DTE', strikeRule: 'ATM Put' },
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('3.00'),
        stopPrice: ser('1.50'),
        targetPrice: ser('6.00'),
        baseline: {
          riskPerShare: ser('1.50'),
          rewardPerShare: ser('3.00'),
          originalPlannedRisk: ser('300.00'),
          originalPlannedReward: ser('600.00'),
          plannedRewardToRisk: ser('2'),
          originalPlannedRiskDisplay: '$300.00',
          originalPlannedRewardDisplay: '$600.00',
          plannedRewardToRiskDisplay: '2.00R',
        },
      });
      const openExec = makeExecution({
        id: 'ex-put-open',
        tradeId: 'trd-put-obj',
        side: 'Buy',
        quantity: '2',
        fillPrice: '3.00',
        fee: '0.00',
        economicTime: '2026-11-04T15:00:00.000Z',
        recordedSequence: 2,
      });

      const marksBySymbol = groupMarksBySymbol([
        makeMark({ symbol: 'CORV', sessionDate: '2026-11-05', price: '85.00', effective: true }),
      ]);
      const res = analyzeTradeAsOfSession({
        trade,
        strategy: longPutStrategy,
        sortedExecutions: [openExec],
        asOfSessionDate: '2026-11-05',
        marksBySymbol,
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });

      expect(res.shape.optionRight).toBe('Put');
      expect(res.evaluation?.availability).toBe('Unavailable');
      if (res.evaluation?.availability === 'Unavailable') {
        expect(res.evaluation.partial.missingInstruments).toEqual(['Option']);
      }
      // Forwarding res.shape.optionRight into evaluateTrade preserves Put bounded-reward semantics when contract is unset
      const directEval = evaluateTrade({
        derived: res.derived,
        plan: {
          symbol: 'CORV',
          instrumentKind: res.shape.instrumentKind,
          positionSide: res.shape.positionSide,
          optionRight: res.shape.optionRight,
          multiplier: res.shape.multiplier,
          optionContract: null,
          plannedQuantity: trade.plannedQuantity,
          stopPrice: trade.stopPrice,
          targetPrice: trade.targetPrice,
        },
        originalPlannedRisk: trade.baseline.originalPlannedRisk,
        expectedSessionDate: '2026-11-05',
        entrySessionDate: res.entrySessionDate,
        todayMark: { sessionDate: '2026-11-05', price: ser('85.00') },
        priorMark: null,
        todayOptionMark: { sessionDate: '2026-11-05', price: ser('3.50') },
        priorOptionMark: null,
        todayUnavailableAcknowledged: false,
        todayOptionUnavailableAcknowledged: false,
        calendar: nyseSessionCalendar,
      });
      expect(directEval.availability).toBe('Available');
      if (directEval.availability === 'Available') {
        expect(directEval.maxReward).toEqual({
          kind: 'Unavailable',
          reason: 'Strike not yet settled on objective criteria.',
        });
      }
    });

    it('forwards baseline.originalPlannedRisk into deriveTradePosition identically across open and review saves (fixes drift #2)', () => {
      const assessed = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '2',
        intendedEntryPrice: '7.35',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '3.70',
        optionTargetPrice: '14.80',
      });
      if (assessed.status !== 'Accepted') throw new Error('expected Accepted');
      const contract = assessed.optionContract!;

      const trade = makeTradeRow({
        id: 'trd-partial-r',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        lifecycleState: 'Open',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ExactNumber.toJSON(assessed.quantity),
        intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
        stopPrice: ExactNumber.toJSON(assessed.stopPrice),
        targetPrice: ExactNumber.toJSON(assessed.targetPrice),
        planConditions: assessed.conditions,
        baseline: {
          riskPerShare: ExactNumber.toJSON(assessed.baseline.riskPerShare),
          rewardPerShare: ExactNumber.toJSON(assessed.baseline.rewardPerShare),
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward),
          plannedRewardToRisk: ExactNumber.toJSON(assessed.baseline.plannedRewardToRisk),
          originalPlannedRiskDisplay: assessed.baseline.originalPlannedRiskDisplay,
          originalPlannedRewardDisplay: assessed.baseline.originalPlannedRewardDisplay,
          plannedRewardToRiskDisplay: assessed.baseline.plannedRewardToRiskDisplay,
        },
      });
      const execs = [
        makeExecution({
          id: 'ex-open',
          tradeId: 'trd-partial-r',
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '0.00',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: contract,
        }),
        makeExecution({
          id: 'ex-part',
          tradeId: 'trd-partial-r',
          side: 'Sell',
          quantity: '1',
          fillPrice: '11.00',
          fee: '0.00',
          economicTime: '2026-11-05T15:00:00.000Z',
          recordedSequence: 3,
          optionContract: contract,
        }),
      ];
      const marksBySymbol = groupMarksBySymbol([
        makeMark({ symbol: 'NVDA', sessionDate: '2026-11-05', price: '155.00', effective: true }),
        makeMark({ symbol: contract.occKey, sessionDate: '2026-11-05', price: '11.00', effective: true }),
      ]);

      const res = analyzeTradeAsOfSession({
        trade,
        strategy: longCallStrategy,
        sortedExecutions: execs,
        asOfSessionDate: '2026-11-05',
        marksBySymbol,
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });

      expect(res.derived.realizedPnl).toEqual(fromDecimalString('365.00'));
      // 1R = $730.00 -> realizedR = 365 / 730 = 0.5R
      expect(res.derived.realizedR).toEqual(fromDecimalString('0.5'));
      expect(res.derived.realizedRDisplay).toBe('+0.50R');
    });

    it('resolves synchronized priorDerived as of priorMark session after partial exit when today Mark is missing (OV-04)', () => {
      const assessed = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '2',
        intendedEntryPrice: '7.35',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '3.70',
        optionTargetPrice: '14.80',
      });
      if (assessed.status !== 'Accepted') throw new Error('expected Accepted');
      const contract = assessed.optionContract!;

      const trade = makeTradeRow({
        id: 'trd-prior-trim',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        lifecycleState: 'Open',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('7.35'),
        stopPrice: ser('3.70'),
        targetPrice: ser('14.80'),
        planConditions: assessed.conditions,
        baseline: {
          riskPerShare: ExactNumber.toJSON(assessed.baseline.riskPerShare),
          rewardPerShare: ExactNumber.toJSON(assessed.baseline.rewardPerShare),
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward),
          plannedRewardToRisk: ExactNumber.toJSON(assessed.baseline.plannedRewardToRisk),
          originalPlannedRiskDisplay: assessed.baseline.originalPlannedRiskDisplay,
          originalPlannedRewardDisplay: assessed.baseline.originalPlannedRewardDisplay,
          plannedRewardToRiskDisplay: assessed.baseline.plannedRewardToRiskDisplay,
        },
      });
      const execs = [
        makeExecution({
          id: 'ex-1',
          tradeId: 'trd-prior-trim',
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '0.00',
          economicTime: '2026-11-04T15:00:00.000Z',
          recordedSequence: 2,
          optionContract: contract,
        }),
        makeExecution({
          id: 'ex-2',
          tradeId: 'trd-prior-trim',
          side: 'Sell',
          quantity: '1',
          fillPrice: '9.35',
          fee: '0.00',
          economicTime: '2026-11-06T15:00:00.000Z',
          recordedSequence: 3,
          optionContract: contract,
        }),
      ];
      const marksBySymbol = groupMarksBySymbol([
        makeMark({ symbol: 'NVDA', sessionDate: '2026-11-05', price: '160.00', effective: true }),
        makeMark({ symbol: contract.occKey, sessionDate: '2026-11-05', price: '15.00', effective: true }),
        // 2026-11-06 has only underlying Mark (no option Mark) -> prior synchronized is 2026-11-05 (2 open contracts!)
        makeMark({ symbol: 'NVDA', sessionDate: '2026-11-06', price: '162.00', effective: true }),
      ]);

      const res = analyzeTradeAsOfSession({
        trade,
        strategy: longCallStrategy,
        sortedExecutions: execs,
        asOfSessionDate: '2026-11-06',
        marksBySymbol,
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });

      expect(res.priorDerived?.openShares).toEqual(fromInteger(2));
      expect(res.evaluation?.availability).toBe('Unavailable');
      if (res.evaluation?.availability === 'Unavailable') {
        expect(res.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-05');
        // 2 contracts @ (15.00 - 7.35) * 100 = +$1,530.00
        expect(res.evaluation.priorContext?.evaluation.openPnl).toEqual(fromDecimalString('1530.00'));
      }
      expect(res.standing.kind).toBe('AtTarget');
    });

    it('returns SettlementDue evaluation when open Option reaches or passes expirationDate', () => {
      const assessed = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '4.00',
        contractMode: 'Exact',
        expirationDate: '2026-11-20',
        strike: '150',
        optionStopPrice: '2.00',
        optionTargetPrice: '8.00',
      });
      if (assessed.status !== 'Accepted') throw new Error('expected Accepted');
      const contract = assessed.optionContract!;

      const trade = makeTradeRow({
        id: 'trd-setdue',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        lifecycleState: 'Open',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('4.00'),
        stopPrice: ser('2.00'),
        targetPrice: ser('8.00'),
        planConditions: assessed.conditions,
      });
      const res = analyzeTradeAsOfSession({
        trade,
        strategy: longCallStrategy,
        sortedExecutions: [
          makeExecution({
            tradeId: 'trd-setdue',
            side: 'Buy',
            quantity: '1',
            fillPrice: '4.00',
            fee: '0.00',
            economicTime: '2026-11-10T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        asOfSessionDate: '2026-11-20',
        marksBySymbol: new Map(),
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });

      expect(res.evaluation?.availability).toBe('SettlementDue');
      expect(res.standing).toEqual({ kind: 'Unmarked' });
    });

    it('returns null evaluation cleanly for Planned or Closed trades while returning derived state', () => {
      const planned = makeTradeRow({ id: 'trd-plan', symbol: 'AXIO', lifecycleState: 'Planned' });
      const closed = makeTradeRow({ id: 'trd-closed', symbol: 'AXIO', lifecycleState: 'Closed' });

      const plannedRes = analyzeTradeAsOfSession({
        trade: planned,
        strategy: null,
        sortedExecutions: [],
        asOfSessionDate: '2026-11-05',
        marksBySymbol: new Map(),
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });
      expect(plannedRes.evaluation).toBeNull();
      expect(plannedRes.standing).toEqual({ kind: 'Unmarked' });
      expect(plannedRes.derived.derivedLifecycleState).toBe('Planned');

      const closedRes = analyzeTradeAsOfSession({
        trade: closed,
        strategy: null,
        sortedExecutions: [
          makeExecution({ id: 'b1', tradeId: 'trd-closed', side: 'Buy', quantity: '100', fillPrice: '50.00' }),
          makeExecution({
            id: 's1',
            tradeId: 'trd-closed',
            side: 'Sell',
            quantity: '100',
            fillPrice: '56.00',
            recordedSequence: 3,
          }),
        ],
        asOfSessionDate: '2026-11-05',
        marksBySymbol: new Map(),
        ackSet: new Set(),
        calendar: nyseSessionCalendar,
      });
      expect(closedRes.evaluation).toBeNull();
      expect(closedRes.standing).toEqual({ kind: 'Unmarked' });
      expect(closedRes.derived.derivedLifecycleState).toBe('Closed');
      expect(closedRes.derived.realizedPnl).toEqual(fromDecimalString('600.00'));
    });
  });

  describe('D9R-05 buildTradeReplayForSession & resolveRequiredMarkTargets', () => {
    const longCallStrategy = {
      productKey: 'long-call',
      shape: { roles: [{ instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 }] },
    };

    it('unions weekend or post-expiration execution dates and caps open Option sessions at expiration unless closed later (fixes drift #3)', () => {
      const assessed = assessTradePlan({
        strategyProductKey: 'long-call',
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '4.00',
        contractMode: 'Exact',
        expirationDate: '2026-11-20',
        strike: '150',
        optionStopPrice: '2.00',
        optionTargetPrice: '8.00',
      });
      if (assessed.status !== 'Accepted') throw new Error('expected Accepted');
      const contract = assessed.optionContract!;

      const openTrade = makeTradeRow({
        id: 'trd-opt-cap',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        lifecycleState: 'Open',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('4.00'),
        stopPrice: ser('2.00'),
        targetPrice: ser('8.00'),
        planConditions: assessed.conditions,
      });
      const openExec = makeExecution({
        id: 'ex-open',
        tradeId: 'trd-opt-cap',
        side: 'Buy',
        quantity: '1',
        fillPrice: '4.00',
        fee: '0.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        recordedSequence: 2,
        optionContract: contract,
      });

      const cappedOpen = buildTradeReplayForSession({
        trade: openTrade,
        strategy: longCallStrategy,
        sortedExecutions: [openExec],
        asOfSessionDate: '2026-11-24',
        effectiveUnderlyingMarks: [],
        effectiveOptionMarks: [],
        acknowledgedUnderlyingDates: [],
        reviewEntries: [],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });
      expect(cappedOpen.status).toBe('Ready');
      if (cappedOpen.status !== 'Ready') return;
      expect(cappedOpen.endSessionDate).toBe('2026-11-20');
      expect(cappedOpen.model.sessions.map((s) => s.sessionDate)).toEqual([
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
      ]);

      // Post-expiration closing execution on Saturday 2026-11-21 extends session list to include 2026-11-21
      const closedTrade = makeTradeRow({
        ...openTrade,
        lifecycleState: 'Closed',
        closedAt: '2026-11-21T15:00:00.000Z',
      });
      const closeSatExec = makeExecution({
        id: 'ex-close-sat',
        tradeId: 'trd-opt-cap',
        side: 'Sell',
        quantity: '1',
        fillPrice: '0.00',
        fee: '0.00',
        economicTime: '2026-11-21T15:00:00.000Z',
        recordedSequence: 3,
        optionContract: contract,
      });
      const closedSat = buildTradeReplayForSession({
        trade: closedTrade,
        strategy: longCallStrategy,
        sortedExecutions: [openExec, closeSatExec],
        asOfSessionDate: '2026-11-24',
        effectiveUnderlyingMarks: [],
        effectiveOptionMarks: [],
        acknowledgedUnderlyingDates: [],
        reviewEntries: [],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });
      expect(closedSat.status).toBe('Ready');
      if (closedSat.status !== 'Ready') return;
      expect(closedSat.endSessionDate).toBe('2026-11-21');
      expect(closedSat.model.sessions[closedSat.model.sessions.length - 1]?.sessionDate).toBe(
        '2026-11-21',
      );
      expect(closedSat.model.isClosed).toBe(true);
    });

    it('produces identical ReplayModel for DailyReview open/closed cards and TradeViews.replayTrade given identical inputs', () => {
      const trade = makeTradeRow({
        id: 'trd-parity-rep',
        symbol: 'AXIO',
        lifecycleState: 'Open',
      });
      const execs = [
        makeExecution({
          id: 'b1',
          tradeId: 'trd-parity-rep',
          side: 'Buy',
          quantity: '100',
          fillPrice: '50.00',
          economicTime: '2026-11-02T15:00:00.000Z',
          recordedSequence: 2,
        }),
      ];
      const marks = [
        { sessionDate: '2026-11-02', price: ser('49.00') },
        { sessionDate: '2026-11-03', price: ser('46.00') },
      ];
      const a = buildTradeReplayForSession({
        trade,
        strategy: null,
        sortedExecutions: execs,
        asOfSessionDate: '2026-11-03',
        effectiveUnderlyingMarks: marks,
        acknowledgedUnderlyingDates: [],
        reviewEntries: [
          makeReviewActionEntry({ tradeId: 'trd-parity-rep', reviewDate: '2026-11-02', action: 'Hold' }),
        ],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });
      const b = buildTradeReplayForSession({
        trade,
        strategy: null,
        sortedExecutions: execs,
        asOfSessionDate: '2026-11-03',
        effectiveUnderlyingMarks: marks,
        acknowledgedUnderlyingDates: [],
        reviewEntries: [
          makeReviewActionEntry({ tradeId: 'trd-parity-rep', reviewDate: '2026-11-02', action: 'Hold' }),
        ],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });
      expect(a).toEqual(b);
    });

    it('groups Option rows under their Underlying and promotes positive Stock fallbackEntry regardless of trade order', () => {
      const callContract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const optTrade = makeTradeRow({
        id: 'trd-nvda-opt',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: callContract,
        intendedEntryPrice: ser('5.00'),
      });
      const stockTrade = makeTradeRow({
        id: 'trd-nvda-stk',
        symbol: 'NVDA',
        instrumentKind: 'Stock',
        positionSide: 'Long',
        multiplier: 1,
        intendedEntryPrice: ser('142.00'),
      });

      const marksBySymbol = groupMarksBySymbol([]);
      const targets = resolveRequiredMarkTargets({
        openTrades: [
          // Put Option first to prove Stock fallbackEntry ($142.00) still promotes onto NVDA!
          {
            trade: optTrade,
            shape: resolveTradeShapeAndContract(optTrade, longCallStrategy, []),
            derived: { averageEntryPrice: fromDecimalString('5.00') },
            entrySessionDate: '2026-11-10',
          },
          {
            trade: stockTrade,
            shape: resolveTradeShapeAndContract(stockTrade, null, []),
            derived: { averageEntryPrice: fromDecimalString('142.00') },
            entrySessionDate: '2026-11-08',
          },
        ],
        asOfSessionDate: '2026-11-12',
        marksBySymbol,
        ackSet: new Set(),
      });

      expect(targets.map((t) => `${t.symbol}:${t.instrumentKind}`)).toEqual([
        'NVDA:Stock',
        'NVDA261218C00150000:Option',
      ]);
      expect(targets[0]?.referencePrice).toEqual(fromDecimalString('142.00'));
      expect(targets[0]?.openTradeCount).toBe(2);
      expect(targets[0]?.earliestEntryDate).toBe('2026-11-08');
      expect(targets[1]?.referencePrice).toEqual(fromDecimalString('5.00'));
    });

    it('omits Option rows past expirationDate while keeping active Underlying rows for multi-trade tickers', () => {
      const expiredContract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-11-20',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261120C00150000',
      };
      const expiredOpt = makeTradeRow({
        id: 'trd-exp-opt',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: expiredContract,
      });
      const activeStock = makeTradeRow({
        id: 'trd-act-stk',
        symbol: 'NVDA',
        instrumentKind: 'Stock',
        positionSide: 'Long',
        multiplier: 1,
        intendedEntryPrice: ser('145.00'),
      });

      const targets = resolveRequiredMarkTargets({
        openTrades: [
          {
            trade: expiredOpt,
            shape: resolveTradeShapeAndContract(expiredOpt, longCallStrategy, []),
            derived: { averageEntryPrice: fromDecimalString('4.00') },
            entrySessionDate: '2026-11-10',
          },
          {
            trade: activeStock,
            shape: resolveTradeShapeAndContract(activeStock, null, []),
            derived: { averageEntryPrice: fromDecimalString('145.00') },
            entrySessionDate: '2026-11-12',
          },
        ],
        asOfSessionDate: '2026-11-20',
        marksBySymbol: new Map(),
        ackSet: new Set(),
      });

      expect(targets.map((t) => t.symbol)).toEqual(['NVDA']);
      expect(targets[0]?.openTradeCount).toBe(1);
    });
  });

  describe('D9R-07 assessExitPlanConformance', () => {
    const cspConditions = [
      {
        id: 'cond-stop',
        role: 'Stop' as const,
        target: 'Option' as const,
        direction: 'AtOrAbove' as const,
        triggerPrice: ser('6.00'),
        monetaryBasis: 'DirectPrice' as const,
      },
      {
        id: 'cond-target',
        role: 'Target' as const,
        target: 'Option' as const,
        direction: 'AtOrBelow' as const,
        triggerPrice: ser('1.50'),
        monetaryBasis: 'DirectPrice' as const,
      },
    ];

    it('reports Follows the Plan at the Target when Cash-Secured Put buy-back price is at or below optionTargetPrice (fixes Short drift)', () => {
      const withExplicit = assessExitPlanConformance({
        instrumentKind: 'Option',
        positionSide: 'Short',
        closingSide: 'Buy',
        quantityRaw: '1',
        fillPriceRaw: '1.25',
        openShares: fromInteger(1),
        openSharesDisplay: '1',
        stopPrice: fromDecimalString('6.00'),
        targetPrice: fromDecimalString('1.50'),
        conditions: cspConditions,
      });
      const withFallback = assessExitPlanConformance({
        instrumentKind: 'Option',
        positionSide: 'Short',
        closingSide: 'Buy',
        quantityRaw: '1',
        fillPriceRaw: '1.50',
        openShares: fromInteger(1),
        openSharesDisplay: '1',
        stopPrice: fromDecimalString('6.00'),
        targetPrice: fromDecimalString('1.50'),
      });

      expect(withExplicit).toEqual({
        isClosingAll: true,
        isPartial: false,
        matchesLine: 'Target',
        followsPlan: true,
        messages: [],
      });
      expect(withFallback).toEqual({
        isClosingAll: true,
        isPartial: false,
        matchesLine: 'Target',
        followsPlan: true,
        messages: [],
      });
    });

    it('reports Follows the Plan at the Stop when Cash-Secured Put buy-back price is at or above optionStopPrice', () => {
      const res = assessExitPlanConformance({
        instrumentKind: 'Option',
        positionSide: 'Short',
        closingSide: 'Buy',
        quantityRaw: '1',
        fillPriceRaw: '6.25',
        openShares: fromInteger(1),
        openSharesDisplay: '1',
        stopPrice: fromDecimalString('6.00'),
        targetPrice: fromDecimalString('1.50'),
        conditions: cspConditions,
      });

      expect(res).toEqual({
        isClosingAll: true,
        isPartial: false,
        matchesLine: 'Stop',
        followsPlan: true,
        messages: [],
      });
    });

    it('reports Leaves the Plan when Cash-Secured Put buy-back price falls strictly between Target and Stop', () => {
      const res = assessExitPlanConformance({
        instrumentKind: 'Option',
        positionSide: 'Short',
        closingSide: 'Buy',
        quantityRaw: '1',
        fillPriceRaw: '3.00',
        openShares: fromInteger(1),
        openSharesDisplay: '1',
        stopPrice: fromDecimalString('6.00'),
        targetPrice: fromDecimalString('1.50'),
        conditions: cspConditions,
      });

      expect(res.matchesLine).toBeNull();
      expect(res.followsPlan).toBe(false);
      expect(res.messages).toEqual([
        'Neither the Option Stop nor the Option Target is reached at this fill price (Underlying triggers depend on closing Mark).',
      ]);
    });

    it('flags partial quantity exit message alongside plan-line status when exiting fewer than openShares', () => {
      const res = assessExitPlanConformance({
        instrumentKind: 'Option',
        positionSide: 'Short',
        closingSide: 'Buy',
        quantityRaw: '1',
        fillPriceRaw: '1.50',
        openShares: fromInteger(2),
        openSharesDisplay: '2',
        stopPrice: fromDecimalString('6.00'),
        targetPrice: fromDecimalString('1.50'),
        conditions: cspConditions,
      });

      expect(res.isClosingAll).toBe(false);
      expect(res.isPartial).toBe(true);
      expect(res.matchesLine).toBe('Target');
      expect(res.followsPlan).toBe(false);
      expect(res.messages).toEqual(["The Plan's exit is all 2 contracts. This buys 1."]);
    });
  });

  describe('D9R-09 Finished read-model presentation contracts', () => {
    it('supplies precomputed adversePointExposureDisplay per ReplaySessionPoint for Stock (1x) and Option (100x)', () => {
      const stockTrade = makeTradeRow({
        id: 'trd-exp-stk',
        symbol: 'AAPL',
        instrumentKind: 'Stock',
        positionSide: 'Long',
        multiplier: 1,
        plannedQuantity: ser('50'),
        intendedEntryPrice: ser('100.00'),
        stopPrice: ser('95.00'),
        targetPrice: ser('115.00'),
        baseline: {
          riskPerShare: ser('5.00'),
          rewardPerShare: ser('15.00'),
          originalPlannedRisk: ser('250.00'),
          originalPlannedReward: ser('750.00'),
          plannedRewardToRisk: ser('3'),
          originalPlannedRiskDisplay: '$250.00',
          originalPlannedRewardDisplay: '$750.00',
          plannedRewardToRiskDisplay: '3.00R',
        },
      });
      const stockReplay = buildTradeReplayForSession({
        trade: stockTrade,
        strategy: null,
        sortedExecutions: [
          makeExecution({
            tradeId: 'trd-exp-stk',
            economicTime: '2026-11-12T15:00:00.000Z',
            side: 'Buy',
            quantity: '50',
            fillPrice: '100.00',
          }),
        ],
        asOfSessionDate: '2026-11-12',
        effectiveUnderlyingMarks: [
          makeMark({ symbol: 'AAPL', sessionDate: '2026-11-12', price: '94.00' }),
        ],
        acknowledgedUnderlyingDates: [],
        reviewEntries: [],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });

      const callContract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const optTrade = makeTradeRow({
        id: 'trd-exp-opt',
        symbol: 'NVDA',
        strategyId: LONG_CALL_STRATEGY_ID,
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: callContract,
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('5.00'),
        stopPrice: ser('2.50'),
        targetPrice: ser('10.00'),
        baseline: {
          riskPerShare: ser('2.50'),
          rewardPerShare: ser('5.00'),
          originalPlannedRisk: ser('500.00'),
          originalPlannedReward: ser('1000.00'),
          plannedRewardToRisk: ser('2'),
          originalPlannedRiskDisplay: '$500.00',
          originalPlannedRewardDisplay: '$1,000.00',
          plannedRewardToRiskDisplay: '2.00R',
        },
      });
      const optReplay = buildTradeReplayForSession({
        trade: optTrade,
        strategy: {
          productKey: 'long-call',
          shape: { roles: [{ instrument: 'Call', side: 'Long', relativeQuantity: 1 }] },
        },
        sortedExecutions: [
          makeExecution({
            tradeId: 'trd-exp-opt',
            economicTime: '2026-11-12T15:00:00.000Z',
            side: 'Buy',
            quantity: '2',
            fillPrice: '5.00',
            optionContract: callContract,
          }),
        ],
        asOfSessionDate: '2026-11-12',
        effectiveUnderlyingMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '145.00' }),
        ],
        effectiveOptionMarks: [
          makeMark({ symbol: 'NVDA261218C00150000', sessionDate: '2026-11-12', price: '2.00' }),
        ],
        acknowledgedUnderlyingDates: [],
        acknowledgedOptionDates: [],
        reviewEntries: [],
        dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        calendar: nyseSessionCalendar,
      });

      expect(stockReplay.status).toBe('Ready');
      expect(optReplay.status).toBe('Ready');
      if (stockReplay.status !== 'Ready' || optReplay.status !== 'Ready') return;
      expect(stockReplay.model.sessions[0]?.adversePointExposureDisplay).toBe('$50.00');
      expect(optReplay.model.sessions[0]?.adversePointExposureDisplay).toBe('$200.00');
    });

    it('imports zero Rational arithmetic functions from exact-number in presentation views', () => {
      const uiRoot = path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../../src/ui',
      );
      const targets = [
        'review/DailyReviewView.tsx',
        'trades/TradeDetailCockpit.tsx',
        'trades/RecordEntryPanel.tsx',
        'trades/RecordExitPanel.tsx',
        'trades/NewPlanView.tsx',
        'replay/ReplayOverlay.tsx',
      ];
      const arithmeticImports = /\b(add|sub|mul|div|cmp|fromInteger|isPositive|isNegative)\b/;
      for (const rel of targets) {
        const src = fs.readFileSync(path.join(uiRoot, rel), 'utf8');
        const exactMatch = /import\s*\{([^}]+)\}\s*from\s*['"][^'"]*exact-number['"]/s.exec(src);
        if (exactMatch) {
          expect(exactMatch[1], `${rel} imported Rational arithmetic`).not.toMatch(
            arithmeticImports,
          );
        }
      }
    });
  });

  describe('D9R-20 Grounded Review Bug Fixes', () => {
    it('returns overrunR = 0 on computeTradeStanding when multi-condition Stop triggers with zero overrunDollars and non-zero impactR', () => {
      const zero = fromInteger(0);
      const standing = computeTradeStanding({
        availability: 'Available',
        sessionDate: '2026-11-12',
        currentMark: fromDecimalString('140.00'),
        currentMarkDisplay: '$140.00',
        priorSessionDate: null,
        priorMark: null,
        priorMarkDisplay: null,
        markChangeDisplay: null,
        currentOptionMark: fromDecimalString('8.00'),
        currentOptionMarkDisplay: '$8.00',
        priorOptionMark: null,
        priorOptionMarkDisplay: null,
        optionMarkChangeDisplay: null,
        openPnl: fromDecimalString('100.00'),
        openPnlDisplay: '+$100.00',
        openPnlR: fromDecimalString('0.20'),
        openPnlRDisplay: '+0.20R',
        realizedPnl: zero,
        realizedPnlDisplay: '$0.00',
        combinedPnl: fromDecimalString('100.00'),
        combinedPnlDisplay: '+$100.00',
        combinedPnlR: fromDecimalString('0.20'),
        combinedPnlRDisplay: '+0.20R',
        dailyChange: null,
        dailyChangeDisplay: null,
        atStopTotalPnl: null,
        atTargetTotalPnl: null,
        priorTotalPnl: null,
        stopCondition: {
          id: 'stop-u',
          role: 'Stop',
          target: 'Underlying',
          direction: 'AtOrBelow',
          status: 'Breached',
          nearest: true,
          triggerPrice: fromDecimalString('142.00'),
          triggerPriceDisplay: '$142.00',
          impactDollars: fromDecimalString('-300.00'),
          impactDisplay: '-$300.00',
          impactR: fromDecimalString('-0.60'),
          impactRDisplay: '-0.60R',
          overrunDollars: zero,
          overrunDisplay: '$0.00',
        },
        targetCondition: {
          id: 'tgt-o',
          role: 'Target',
          target: 'Option',
          direction: 'AtOrAbove',
          status: 'Active',
          nearest: true,
          triggerPrice: fromDecimalString('12.00'),
          triggerPriceDisplay: '$12.00',
          impactDollars: fromDecimalString('400.00'),
          impactDisplay: '+$400.00',
          impactR: fromDecimalString('0.80'),
          impactRDisplay: '+0.80R',
          overrunDollars: null,
          overrunDisplay: null,
        },
        stopConditions: [],
        targetConditions: [],
        worstCaseRisk: fromDecimalString('800.00'),
        worstCaseRiskDisplay: '$800.00',
        worstCaseRiskRDisplay: '1.60R',
        maxReward: { kind: 'Unbounded', display: 'No cap above' },
        expirationPnlAtUnderlying: null,
        expirationPnlAtUnderlyingDisplay: null,
        expirationSessionsLeft: 25,
        expirationCalendarDaysLeft: 36,
      });
      expect(standing).toEqual({ kind: 'PastStop', overrunR: 0 });
    });

    it('keeps stopStatus Unavailable in replayTrade when Option Mark exists without Underlying Mark for an Underlying-only Stop', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const res = replayTrade({
        tradeId: 'trd-u-stop-only',
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        sessions: ['2026-11-12'],
        reviewDate: '2026-11-12',
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          plannedQuantity: ser('1'),
          intendedEntryPrice: ser('5.00'),
          stopPrice: ser('2.50'),
          targetPrice: ser('10.00'),
          planConditions: [
            {
              id: 'stop-u',
              role: 'Stop',
              target: 'Underlying',
              direction: 'AtOrBelow',
              triggerPrice: ser('140.00'),
              monetaryBasis: 'FrozenLossBoundary',
              frozenLossDollars: ser('-250.00'),
            },
            {
              id: 'tgt-o',
              role: 'Target',
              target: 'Option',
              direction: 'AtOrAbove',
              triggerPrice: ser('10.00'),
              monetaryBasis: 'DirectPrice',
            },
          ],
        },
        originalPlannedRisk: ser('250.00'),
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-u-stop-only',
            side: 'Buy',
            quantity: '1',
            fillPrice: '5.00',
            economicTime: '2026-11-12T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [],
        effectiveOptionMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '5.50' }),
        ],
        calendar: nyseSessionCalendar,
      });
      expect(res.sessions[0]?.stopStatus).toBe('Unavailable');
      expect(res.sessions[0]?.targetStatus).toBe('Active');
    });

    it('classifies execution-only Option trade in replayTrade from sorted executions when top-level optionContract fields are omitted', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const res = replayTrade({
        tradeId: 'trd-exec-opt',
        symbol: 'NVDA',
        sessions: ['2026-11-12'],
        reviewDate: '2026-11-12',
        plan: {
          plannedQuantity: ser('2'),
          intendedEntryPrice: ser('5.00'),
          stopPrice: ser('2.50'),
          targetPrice: ser('10.00'),
        },
        originalPlannedRisk: ser('500.00'),
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-exec-opt',
            side: 'Buy',
            quantity: '2',
            fillPrice: '5.00',
            economicTime: '2026-11-12T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '152.00' }),
        ],
        effectiveOptionMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '6.00' }),
        ],
        calendar: nyseSessionCalendar,
      });
      expect(res.strikePrice).toEqual(fromDecimalString('150'));
      // (6.00 - 5.00) * 2 * 100 = +$200.00
      expect(res.sessions[0]?.totalPnl).toEqual(fromDecimalString('200.00'));
    });

    it('counts confirmed PastStop streak in initialSelectedIndex even when partial missingMark is true on Option trade', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const res = replayTrade({
        tradeId: 'trd-partial-streak',
        symbol: 'NVDA',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        sessions: ['2026-11-11', '2026-11-12', '2026-11-13'],
        reviewDate: '2026-11-13',
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: contract,
          plannedQuantity: ser('1'),
          intendedEntryPrice: ser('5.00'),
          stopPrice: ser('2.50'),
          targetPrice: ser('10.00'),
        },
        originalPlannedRisk: ser('250.00'),
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-partial-streak',
            side: 'Buy',
            quantity: '1',
            fillPrice: '5.00',
            economicTime: '2026-11-11T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-11', price: '150.00' }),
          // Missing Underlying Mark on Nov 12 & Nov 13 while Option Mark breaches Stop
        ],
        effectiveOptionMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-11', price: '4.50' }),
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '2.00' }),
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-13', price: '1.80' }),
        ],
        calendar: nyseSessionCalendar,
      });
      expect(res.sessions[1]?.standing).toEqual({ kind: 'PastStop', overrunR: 0.2 });
      expect(res.sessions[2]?.standing).toEqual({ kind: 'PastStop', overrunR: 0.28 });
      expect(res.initialSelectedIndex).toBe(1);
    });

    it('preserves one continuous StopDiscipline episode across missing-Mark Hold and current unactioned days with missing Mark gap label', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const episodesWithGap = reconcileStopDisciplineEpisodes({
        tradeId: 'trd-gap-hold',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        stopPrice: ser('2.50'),
        planConditions: [
          {
            id: 'stop-o',
            role: 'Stop',
            target: 'Option',
            direction: 'AtOrBelow',
            triggerPrice: ser('2.50'),
            monetaryBasis: 'DirectPrice',
          },
        ],
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-gap-hold',
            side: 'Buy',
            quantity: '1',
            fillPrice: '5.00',
            economicTime: '2026-11-11T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-11', price: '145.00' }),
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '146.00' }),
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-13', price: '144.00' }),
        ],
        effectiveOptionMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-11', price: '2.00' }),
          // Nov 12 Option Mark omitted -> missing Mark while Held
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-13', price: '1.90' }),
        ],
        reviewActions: [
          { reviewDate: '2026-11-11', action: 'Hold' },
          { reviewDate: '2026-11-12', action: 'Hold' },
          { reviewDate: '2026-11-13', action: 'Hold' },
        ],
        calendar: nyseSessionCalendar,
      });
      expect(episodesWithGap).toHaveLength(1);
      expect(episodesWithGap[0]).toMatchObject({
        startSessionDate: '2026-11-11',
        endSessionDate: '2026-11-13',
        sessionCount: 2,
        maxOverrunDisplay: '-$60.00',
      });
      expect(episodesWithGap[0]?.message).toBe(
        'Held past Stop across 2 observed sessions (2026-11-11 to 2026-11-13, with missing Mark gap, max overrun -$60.00).',
      );

      // Current day (Nov 12) has Underlying Mark only (Option Mark not yet available) and no Action yet
      const currentMissing = reconcileStopDisciplineEpisodes({
        tradeId: 'trd-gap-current',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        stopPrice: ser('2.50'),
        planConditions: [
          {
            id: 'stop-o',
            role: 'Stop',
            target: 'Option',
            direction: 'AtOrBelow',
            triggerPrice: ser('2.50'),
            monetaryBasis: 'DirectPrice',
          },
        ],
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-gap-current',
            side: 'Buy',
            quantity: '1',
            fillPrice: '5.00',
            economicTime: '2026-11-11T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-11', price: '145.00' }),
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-12', price: '146.00' }),
        ],
        effectiveOptionMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-11', price: '2.00' }),
        ],
        reviewActions: [{ reviewDate: '2026-11-11', action: 'Hold' }],
        calendar: nyseSessionCalendar,
      });
      expect(currentMissing).toHaveLength(1);
      expect(currentMissing[0]).toMatchObject({
        startSessionDate: '2026-11-11',
        endSessionDate: '2026-11-12',
        sessionCount: 1,
        maxOverrunDisplay: '-$50.00',
      });
      expect(currentMissing[0]?.message).toBe(
        'Held past Stop across 1 observed session (2026-11-11 to 2026-11-12, with missing Mark gap, max overrun -$50.00).',
      );
    });

    it('sets StopDiscipline maxOverrunDollars to null when Underlying Stop breaches without Option Mark', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const episodes = reconcileStopDisciplineEpisodes({
        tradeId: 'trd-null-overrun',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        stopPrice: ser('2.50'),
        planConditions: [
          {
            id: 'stop-u',
            role: 'Stop',
            target: 'Underlying',
            direction: 'AtOrBelow',
            triggerPrice: ser('142.00'),
            monetaryBasis: 'FrozenLossBoundary',
            frozenLossDollars: ser('-250.00'),
          },
        ],
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-null-overrun',
            side: 'Buy',
            quantity: '1',
            fillPrice: '5.00',
            economicTime: '2026-11-11T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'NVDA', sessionDate: '2026-11-11', price: '139.00' }),
        ],
        effectiveOptionMarks: [],
        reviewActions: [{ reviewDate: '2026-11-11', action: 'Hold' }],
        calendar: nyseSessionCalendar,
      });
      expect(episodes).toHaveLength(1);
      expect(episodes[0]?.maxOverrunDisplay).toBe('overrun unavailable');
      expect(episodes[0]?.maxOverrunDollars).toBeNull();
    });

    it('excludes inProgressSessionDate marks and actions from stopDisciplineEpisodes in replayTrade', () => {
      const res = replayTrade({
        tradeId: 'trd-inprog-filter',
        symbol: 'AAPL',
        instrumentKind: 'Stock',
        positionSide: 'Long',
        multiplier: 1,
        sessions: ['2026-11-12', '2026-11-13'],
        reviewDate: '2026-11-12',
        inProgressSessionDate: '2026-11-13',
        plan: {
          instrumentKind: 'Stock',
          positionSide: 'Long',
          multiplier: 1,
          plannedQuantity: ser('10'),
          intendedEntryPrice: ser('100.00'),
          stopPrice: ser('95.00'),
          targetPrice: ser('115.00'),
        },
        originalPlannedRisk: ser('50.00'),
        executions: [
          makeExecution({
            id: 'e1',
            tradeId: 'trd-inprog-filter',
            side: 'Buy',
            quantity: '10',
            fillPrice: '100.00',
            economicTime: '2026-11-12T15:00:00.000Z',
            recordedSequence: 2,
          }),
        ],
        effectiveMarks: [
          makeMark({ symbol: 'AAPL', sessionDate: '2026-11-12', price: '99.00' }),
          makeMark({ symbol: 'AAPL', sessionDate: '2026-11-13', price: '90.00' }),
        ],
        reviewActions: [{ reviewDate: '2026-11-13', action: 'Hold' }],
        calendar: nyseSessionCalendar,
      });
      expect(res.stopDisciplineEpisodes).toEqual([]);
    });

    it('sets priorContext expiration countdowns to null instead of reusing expectedSessionDate counts when calendar is omitted', () => {
      const contract = {
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ser('150'),
        right: 'Call' as const,
        multiplier: 100 as const,
        occKey: 'NVDA261218C00150000',
      };
      const plan = {
        instrumentKind: 'Option' as const,
        positionSide: 'Long' as const,
        multiplier: 100 as const,
        optionContract: contract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('5.00'),
        stopPrice: ser('2.50'),
        targetPrice: ser('10.00'),
      };
      const exec = makeExecution({
        id: 'e1',
        tradeId: 'trd-prior-null-cal',
        side: 'Buy',
        quantity: '1',
        fillPrice: '5.00',
        economicTime: '2026-11-11T15:00:00.000Z',
        recordedSequence: 2,
        optionContract: contract,
      });
      const derived = deriveTradePosition({
        storedLifecycleState: 'Open',
        plan,
        originalPlannedRisk: ser('250.00'),
        executions: [exec],
        calendar: nyseSessionCalendar,
      });
      const evalRes = evaluateTrade({
        derived,
        plan,
        originalPlannedRisk: ser('250.00'),
        expectedSessionDate: '2026-11-12',
        entrySessionDate: '2026-11-11',
        todayMark: null,
        priorMark: { sessionDate: '2026-11-11', price: ser('150.00') },
        todayOptionMark: null,
        priorOptionMark: { sessionDate: '2026-11-11', price: ser('5.20') },
        todayUnavailableAcknowledged: false,
        expirationSessionsLeft: 25,
        expirationCalendarDaysLeft: 36,
      });
      expect(evalRes.availability).toBe('Unavailable');
      if (evalRes.availability !== 'Unavailable') return;
      expect(evalRes.priorContext?.asOfSessionDate).toBe('2026-11-11');
      expect(evalRes.priorContext?.evaluation.expirationSessionsLeft).toBeNull();
      expect(evalRes.priorContext?.evaluation.expirationCalendarDaysLeft).toBeNull();
    });

    it('detects Cash-Secured Put Option Stop and Target in buildTradePlanVsActual even when planConditions is empty', () => {
      const contract = {
        underlyingSymbol: 'AAPL',
        expirationDate: '2026-12-18',
        strike: ser('180'),
        right: 'Put' as const,
        multiplier: 100 as const,
        occKey: 'AAPL261218P00180000',
      };
      const trade = makeTradeRow({
        id: 'trd-pva-csp',
        symbol: 'AAPL',
        strategyId: CASH_SECURED_PUT_STRATEGY_ID,
        instrumentKind: 'Option',
        positionSide: 'Short',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('3.00'),
        stopPrice: ser('4.50'),
        targetPrice: ser('1.50'),
        planConditions: [],
        lifecycleState: 'Closed',
        closedAt: '2026-11-13T15:00:00.000Z',
      });
      const pva = buildTradePlanVsActual({
        trade,
        sortedExecutions: [
          makeExecution({
            id: 'e1',
            tradeId: trade.id,
            side: 'Sell',
            quantity: '1',
            fillPrice: '3.00',
            economicTime: '2026-11-11T15:00:00.000Z',
            recordedSequence: 2,
            optionContract: contract,
          }),
          makeExecution({
            id: 'e2',
            tradeId: trade.id,
            side: 'Buy',
            quantity: '1',
            fillPrice: '1.50',
            economicTime: '2026-11-13T15:00:00.000Z',
            recordedSequence: 3,
            optionContract: contract,
          }),
        ],
        symMarks: [
          makeMark({ symbol: 'AAPL', sessionDate: '2026-11-12', price: '175.00' }),
          makeMark({ symbol: 'AAPL', sessionDate: '2026-11-13', price: '185.00' }),
        ],
        optMarks: [
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-12', price: '4.60' }),
          makeMark({ symbol: contract.occKey, sessionDate: '2026-11-13', price: '1.50' }),
        ],
        entrySessionDate: '2026-11-11',
        closedSessionDate: '2026-11-13',
        realizedPnlDisplay: '+$150.00',
        realizedRDisplay: '+1.00R',
        realizedPnlPositive: true,
        averageEntryPriceDisplay: '$3.00',
        derivedOptionDispositionDisplay: 'Fully disposed before expiration: 1 before expiration, 0 at expiration',
        calendar: nyseSessionCalendar,
      });
      expect(pva.stopFirstReachedShort).toBe('Thu, Nov 12');
      expect(pva.targetFirstReachedShort).toBe('Fri, Nov 13');
    });

    it('sets integrityDisagreement false in deriveTradePositionAsOfSession on Closed or unentered historical slices', () => {
      const plan = {
        instrumentKind: 'Stock' as const,
        positionSide: 'Long' as const,
        multiplier: 1 as const,
        plannedQuantity: ser('10'),
        intendedEntryPrice: ser('50.00'),
        stopPrice: ser('47.00'),
        targetPrice: ser('56.00'),
      };
      const execs = [
        makeExecution({
          id: 'e1',
          tradeId: 'trd-hist-slice',
          side: 'Buy',
          quantity: '10',
          fillPrice: '50.00',
          economicTime: '2026-11-12T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'e2',
          tradeId: 'trd-hist-slice',
          side: 'Sell',
          quantity: '10',
          fillPrice: '56.00',
          economicTime: '2026-11-13T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ];
      const preEntrySlice = deriveTradePositionAsOfSession({
        storedLifecycleState: 'Closed',
        plan,
        originalPlannedRisk: ser('30.00'),
        executions: execs,
        asOfSessionDate: '2026-11-11',
        calendar: nyseSessionCalendar,
      });
      const openSliceOfClosed = deriveTradePositionAsOfSession({
        storedLifecycleState: 'Closed',
        plan,
        originalPlannedRisk: ser('30.00'),
        executions: execs,
        asOfSessionDate: '2026-11-12',
        calendar: nyseSessionCalendar,
      });
      expect(preEntrySlice.integrityDisagreement).toBe(false);
      expect(openSliceOfClosed.integrityDisagreement).toBe(false);
      expect(openSliceOfClosed.openShares).toEqual(fromInteger(10));
    });
  });
});
