import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { VERTICAL_CALL_DEBIT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import {
  analyzeTradeAsOfSession,
  buildPlanAnalysisInput,
  buildTradeReplayForSession,
  resolveRequiredMarkTargets,
  resolveTradeShapeAndContract,
} from '../../src/trade-analysis/analyze-session';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { buildTradePlanVsActual } from '../../src/trade-analysis/plan-vs-actual';
import { computeTradeStanding } from '../../src/trade-analysis/evaluate';
import {
  diffStopDisciplineDeviationRecords,
  reconcileStopDisciplineEpisodes,
} from '../../src/trade-analysis/replay';
import { ExactNumber } from '../../src/shared/exact-number';
import type {
  ExecutionRecord,
  MarketMarkRecord,
  TradeRecordRow,
} from '../../src/shared/domain-records';
import {
  groupMarksBySymbol,
  makeExecution,
  makeMark,
  makeReviewActionEntry,
  makeTradeRow,
  ser,
} from '../helpers/builders';
import { createTestJournalHarness } from '../helpers/workspace-harness';

type VerticalStrategyKey =
  | 'vertical-call-debit-spread'
  | 'vertical-call-credit-spread'
  | 'vertical-put-debit-spread'
  | 'vertical-put-credit-spread';

function buildReplaySpreadFixture(params?: {
  strategyProductKey?: VerticalStrategyKey;
  symbol?: string;
  quantity?: string;
  intendedEntryPrice?: string;
  lowerStrike?: string;
  higherStrike?: string;
  spreadStopPrice?: string;
  spreadTargetPrice?: string;
  underlyingStopPrice?: string;
  underlyingStopLossDollars?: string;
  underlyingTargetPrice?: string;
  expirationDate?: string;
}) {
  const symbol = params?.symbol ?? 'AAPL';
  const strategyProductKey = params?.strategyProductKey ?? 'vertical-call-debit-spread';
  const assessed = assessTradePlan({
    strategyProductKey,
    symbol,
    quantity: params?.quantity ?? '2',
    intendedEntryPrice: params?.intendedEntryPrice ?? '3.00',
    expirationDate: params?.expirationDate ?? '2026-12-18',
    lowerStrike: params?.lowerStrike ?? '100',
    higherStrike: params?.higherStrike ?? '110',
    spreadStopPrice: params?.spreadStopPrice ?? '1.50',
    spreadTargetPrice: params?.spreadTargetPrice ?? '7.00',
    underlyingStopPrice: params?.underlyingStopPrice,
    underlyingStopLossDollars: params?.underlyingStopLossDollars,
    underlyingTargetPrice: params?.underlyingTargetPrice,
  });
  if (assessed.status !== 'Accepted') {
    throw new Error(`Assessed failed: ${JSON.stringify(assessed.errors)}`);
  }

  const leg1 = assessed.plannedLegs![0]!;
  const leg2 = assessed.plannedLegs![1]!;
  const strategy = {
    productKey: strategyProductKey,
    shape: {
      roles: [
        { instrument: leg1.instrument, side: leg1.side, relativeQuantity: 1 },
        { instrument: leg2.instrument, side: leg2.side, relativeQuantity: 1 },
      ],
    },
  };

  const trade: TradeRecordRow = {
    ...makeTradeRow({
      id: 'trd-spread-replay',
      symbol,
      instrumentKind: 'Option',
      positionSide: assessed.positionSide,
      multiplier: 100,
      plannedQuantity: ser(params?.quantity ?? '2'),
      intendedEntryPrice: ser(params?.intendedEntryPrice ?? '3.00'),
      stopPrice: assessed.conditions.find((c) => c.role === 'Stop')!.triggerPrice,
      targetPrice: assessed.conditions.find((c) => c.role === 'Target')!.triggerPrice,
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
    }),
    plannedLegs: assessed.plannedLegs,
    structureCashflow: assessed.structureCashflow,
  };

  const execs: ExecutionRecord[] = [
    makeExecution({
      id: 'ex-open-1',
      tradeId: trade.id,
      positionChangeId: 'pc-open-1',
      side: leg1.side === 'Long' ? 'Buy' : 'Sell',
      quantity: params?.quantity ?? '2',
      fillPrice: '5.00',
      fee: '1.00',
      plannedLegIntent: 'PlannedLeg',
      plannedLegId: leg1.id,
      optionContract: leg1.optionContract!,
      economicTime: '2026-11-10T15:00:00.000Z',
      recordedSequence: 2,
    }),
    makeExecution({
      id: 'ex-open-2',
      tradeId: trade.id,
      positionChangeId: 'pc-open-1',
      side: leg2.side === 'Long' ? 'Buy' : 'Sell',
      quantity: params?.quantity ?? '2',
      fillPrice: '2.00',
      fee: '1.00',
      plannedLegIntent: 'PlannedLeg',
      plannedLegId: leg2.id,
      optionContract: leg2.optionContract!,
      economicTime: '2026-11-10T15:00:00.000Z',
      recordedSequence: 3,
    }),
  ];

  return { assessed, trade, strategy, leg1, leg2, execs };
}

describe('D11-10: Replay, analyzeTradeAsOfSession, resolveRequiredMarkTargets, plan-vs-actual, & StopDiscipline', () => {
  // Bucket 1: Shared Mark deduplication & end-to-end analyzeTradeAsOfSession
  it('resolveRequiredMarkTargets deduplicates shared Underlying and shared Option contracts across overlapping spreads and skips SettlementDue trades (AC-REV-002)', () => {
    const spreadA = buildReplaySpreadFixture({
      symbol: 'AAPL',
      lowerStrike: '100',
      higherStrike: '110',
      expirationDate: '2026-12-18',
    });
    const spreadB = buildReplaySpreadFixture({
      symbol: 'AAPL',
      lowerStrike: '110',
      higherStrike: '120',
      expirationDate: '2026-12-18',
    });
    const expiredSpread = buildReplaySpreadFixture({
      symbol: 'MSFT',
      lowerStrike: '300',
      higherStrike: '310',
      expirationDate: '2026-11-12',
    });

    // Spread B shares the AAPL110C short leg with spread A (same OCC key AAPL261218C00110000).
    const occ100 = spreadA.leg1.optionContract!.occKey;
    const occ110 = spreadA.leg2.optionContract!.occKey;
    const occ120 = spreadB.leg2.optionContract!.occKey;

    const marks = groupMarksBySymbol([
      makeMark({ symbol: 'AAPL', sessionDate: '2026-11-11', price: '105.00' }),
      makeMark({ symbol: occ100, sessionDate: '2026-11-11', price: '7.00' }),
      makeMark({ symbol: occ110, sessionDate: '2026-11-11', price: '2.50' }),
      makeMark({ symbol: occ120, sessionDate: '2026-11-11', price: '0.80' }),
    ]);

    const targets = resolveRequiredMarkTargets({
      openTrades: [spreadA, spreadB, expiredSpread].map((item, idx) => {
        const shape = resolveTradeShapeAndContract(item.trade, item.strategy, item.execs);
        const derived = deriveTradePosition({
          storedLifecycleState: 'Open',
          plan: buildPlanAnalysisInput(item.trade, shape),
          originalPlannedRisk: item.trade.baseline.originalPlannedRisk,
          executions: item.execs,
          calendar: nyseSessionCalendar,
        });
        return {
          trade: { ...item.trade, id: `trd-${idx}` },
          shape,
          derived,
          entrySessionDate: '2026-11-10',
        };
      }),
      asOfSessionDate: '2026-11-12',
      marksBySymbol: marks,
      ackSet: new Set(),
    });

    // MSFT skipped (expired on 2026-11-12); AAPL Underlying counted once for 2 open trades; $110C deduplicated with count 2!
    expect(targets.map((t) => ({ symbol: t.symbol, count: t.openTradeCount, kind: t.instrumentKind }))).toEqual([
      { symbol: 'AAPL', count: 2, kind: 'Stock' },
      { symbol: occ100, count: 1, kind: 'Option' },
      { symbol: occ110, count: 2, kind: 'Option' },
      { symbol: occ120, count: 1, kind: 'Option' },
    ]);
  });

  it('analyzeTradeAsOfSession evaluates Vertical Spreads cleanly including OV-04 priorContext before legging out', () => {
    const { trade, strategy, leg1, leg2, execs } = buildReplaySpreadFixture({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
    });
    const legOutExec = makeExecution({
      id: 'ex-close-leg1',
      tradeId: trade.id,
      positionChangeId: 'pc-close-leg1',
      side: 'Sell',
      quantity: '2',
      fillPrice: '8.00',
      fee: '1.00',
      plannedLegIntent: 'PlannedLeg',
      plannedLegId: leg1.id,
      optionContract: leg1.optionContract!,
      economicTime: '2026-11-12T15:00:00.000Z',
      recordedSequence: 4,
    });
    const allExecs = [...execs, legOutExec];

    const marks = groupMarksBySymbol([
      // Nov 11: fully marked across Underlying + both legs (prior session before leg1 closed on Nov 12!)
      makeMark({ symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00' }),
      makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-11', price: '7.50' }),
      makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-11', price: '2.50' }),
      // Nov 12: leg1 already closed; only leg2 still open, and leg2 mark is missing today -> Unavailable with OV-04!
      makeMark({ symbol: 'AAPL', sessionDate: '2026-11-12', price: '108.00' }),
    ]);

    const analysis = analyzeTradeAsOfSession({
      trade,
      strategy,
      sortedExecutions: allExecs,
      asOfSessionDate: '2026-11-12',
      marksBySymbol: marks,
      ackSet: new Set(),
      calendar: nyseSessionCalendar,
    });

    expect(analysis.evaluation).not.toBeNull();
    expect(analysis.evaluation?.availability).toBe('Unavailable');
    if (analysis.evaluation?.availability !== 'Unavailable') return;
    // Prior session Nov 11 had BOTH legs open: (5.00 - 3.00) * 200 - $2 fees = +$398.00
    expect(analysis.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-11');
    expect(analysis.evaluation.priorContext?.evaluation.openPnl).toEqual({ num: 398n, den: 1n });
    expect(analysis.evaluation.partial.missingLegDetails?.map((d) => d.occKey)).toEqual([
      leg2.optionContract!.occKey,
    ]);
  });

  // Bucket 2 & 3: replayTrade multi-leg Corridor, MissingMarkBand (AC-MARK-006), strikeLines, & grouped KeyMoments
  it('replayTrade builds multi-leg Corridor sessions with netSpreadMark, strikeLines, MissingMarkBand on 1 missing leg, and grouped KeyMoments', () => {
    const { trade, strategy, leg1, leg2, execs } = buildReplaySpreadFixture({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      underlyingStopPrice: '98.00',
      underlyingStopLossDollars: '300.00',
    });

    const scaleExecs = [
      makeExecution({
        id: 'ex-scale-1',
        tradeId: trade.id,
        positionChangeId: 'pc-scale-1',
        side: 'Buy',
        quantity: '1',
        fillPrice: '4.50',
        fee: '0.50',
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg1.id,
        optionContract: leg1.optionContract!,
        economicTime: '2026-11-12T15:00:00.000Z',
        recordedSequence: 4,
      }),
      makeExecution({
        id: 'ex-scale-2',
        tradeId: trade.id,
        positionChangeId: 'pc-scale-1',
        side: 'Sell',
        quantity: '1',
        fillPrice: '1.50',
        fee: '0.50',
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg2.id,
        optionContract: leg2.optionContract!,
        economicTime: '2026-11-12T15:00:00.000Z',
        recordedSequence: 5,
      }),
    ];

    const uMarks = [
      { sessionDate: '2026-11-10', price: ser('103.00') },
      { sessionDate: '2026-11-11', price: ser('105.00') },
      { sessionDate: '2026-11-12', price: ser('107.00') },
    ];
    const optMarksByOccKey = new Map([
      [
        leg1.optionContract!.occKey,
        [
          { sessionDate: '2026-11-10', price: ser('5.50') },
          { sessionDate: '2026-11-11', price: ser('7.00') },
          { sessionDate: '2026-11-12', price: ser('9.00') },
        ],
      ],
      [
        leg2.optionContract!.occKey,
        [
          { sessionDate: '2026-11-10', price: ser('2.00') },
          // Missing Nov 11 -> MissingMarkBand gap!
          { sessionDate: '2026-11-12', price: ser('1.50') },
        ],
      ],
    ]);

    const res = buildTradeReplayForSession({
      trade,
      strategy,
      sortedExecutions: [...execs, ...scaleExecs],
      asOfSessionDate: '2026-11-12',
      effectiveUnderlyingMarks: uMarks,
      effectiveOptionMarksByOccKey: optMarksByOccKey,
      acknowledgedUnderlyingDates: [],
      acknowledgedOptionUnavailableDatesByOccKey: new Map([[leg2.optionContract!.occKey, ['2026-11-11']]]),
      reviewEntries: [
        makeReviewActionEntry({ tradeId: trade.id, reviewDate: '2026-11-10', action: 'Hold' }),
      ],
      dailyReviewEntryTypeId: 'daily-trade-review',
      calendar: nyseSessionCalendar,
    });

    expect(res.status).toBe('Ready');
    if (res.status !== 'Ready') return;

    expect(res.model.isMultiLeg).toBe(true);
    expect(res.model.strikeLines?.map((s) => s.priceDisplay)).toEqual(['$100.00', '$110.00']);
    expect(res.model.spreadWidthBounds?.maxGainDollars).toBeDefined();

    // Nov 10: net spread mark = 5.50 - 2.00 = $3.50; openPnl = (3.50 - 3.00)*200 - $2 = +$98.00
    const s0 = res.model.sessions[0]!;
    expect(s0.netSpreadMarkDisplay).toBe('$3.50');
    expect(s0.optionMarksByLeg).toHaveLength(2);
    expect(s0.totalPnl).toEqual({ num: 98n, den: 1n });

    // Nov 11: leg2 missing -> missingMark true, unavailableAcknowledged true, totalPnl null
    const s1 = res.model.sessions[1]!;
    expect(s1.missingMark).toBe(true);
    expect(s1.unavailableAcknowledged).toBe(true);
    expect(s1.totalPnl).toBeNull();

    // Nov 12: 3 spreads open, net spread mark = 9.00 - 1.50 = $7.50 >= $7.00 Target -> AtTarget!
    const s2 = res.model.sessions[2]!;
    expect(s2.targetStatus).toBe('Reached');
    expect(s2.standing.kind).toBe('AtTarget');

    // Grouped KeyMoments: ONE Entry on Nov 10, ONE Buy scaling on Nov 12 (not two per-leg moments)
    const nov10 = res.model.keyMoments.find((m) => m.sessionDate === '2026-11-10');
    expect(nov10?.kinds).toContain('Entry');
    const nov12 = res.model.keyMoments.find((m) => m.sessionDate === '2026-11-12');
    expect(nov12?.kinds).toContain('Buy');
    expect(nov12?.kinds.filter((k) => k === 'Buy')).toHaveLength(1);
  });

  // Bucket 3 & 4: StopDiscipline reconciliation & buildTradePlanVsActual for Spreads
  it('reconciles continuous StopDiscipline episodes on Spread Stop breaches and diffs records cleanly', () => {
    const { trade, leg1, leg2, execs } = buildReplaySpreadFixture({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });

    const optMarksByOcc = new Map([
      [
        leg1.optionContract!.occKey,
        [
          { sessionDate: '2026-11-10', price: ser('4.00') },
          { sessionDate: '2026-11-11', price: ser('2.50') },
          { sessionDate: '2026-11-12', price: ser('2.00') },
          { sessionDate: '2026-11-13', price: ser('4.50') },
        ],
      ],
      [
        leg2.optionContract!.occKey,
        [
          { sessionDate: '2026-11-10', price: ser('2.00') }, // Net 2.00 -> above 1.50
          { sessionDate: '2026-11-11', price: ser('1.30') }, // Net 1.20 -> overrun $60
          { sessionDate: '2026-11-12', price: ser('1.00') }, // Net 1.00 -> max overrun $100
          { sessionDate: '2026-11-13', price: ser('1.50') }, // Net 3.00 -> recovered
        ],
      ],
    ]);

    const uMarks = [
      { sessionDate: '2026-11-10', price: ser('101.00') },
      { sessionDate: '2026-11-11', price: ser('99.00') },
      { sessionDate: '2026-11-12', price: ser('98.50') },
      { sessionDate: '2026-11-13', price: ser('102.00') },
    ];

    const episodes = reconcileStopDisciplineEpisodes({
      tradeId: trade.id,
      isMultiLeg: true,
      structureCashflow: 'Debit',
      plannedLegs: trade.plannedLegs,
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      plannedQuantity: trade.plannedQuantity,
      stopPrice: trade.stopPrice,
      planConditions: trade.planConditions,
      executions: execs,
      effectiveMarks: uMarks,
      effectiveOptionMarksByOccKey: optMarksByOcc,
      reviewActions: [
        { reviewDate: '2026-11-10', action: 'Hold' },
        { reviewDate: '2026-11-11', action: 'Hold' },
        { reviewDate: '2026-11-12', action: 'Hold' },
        { reviewDate: '2026-11-13', action: 'Hold' },
      ],
      calendar: nyseSessionCalendar,
    });

    expect(episodes).toHaveLength(1);
    expect(episodes[0]).toMatchObject({
      episodeFingerprint: `${trade.id}::stop::2026-11-11`,
      startSessionDate: '2026-11-11',
      endSessionDate: '2026-11-12',
      sessionCount: 2,
      maxOverrunDisplay: '-$100.00',
    });

    const devWrites = diffStopDisciplineDeviationRecords({
      tradeId: trade.id,
      isMultiLeg: true,
      structureCashflow: 'Debit',
      plannedLegs: trade.plannedLegs,
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      plannedQuantity: trade.plannedQuantity,
      stopPrice: trade.stopPrice,
      planConditions: trade.planConditions,
      executions: execs,
      effectiveMarks: uMarks,
      effectiveOptionMarksByOccKey: optMarksByOcc,
      reviewActions: [
        { reviewDate: '2026-11-11', action: 'Hold' },
        { reviewDate: '2026-11-12', action: 'Hold' },
      ],
      existingDeviations: [],
      nowIso: '2026-11-13T21:00:00.000Z',
      generateId: (p) => `${p}-1`,
      calendar: nyseSessionCalendar,
    });
    expect(devWrites).toHaveLength(1);
    expect(devWrites[0]?.kind).toBe('StopDiscipline');
    expect(devWrites[0]?.maxOverrunDisplay).toBe('-$100.00');
  });

  it('buildTradePlanVsActual detects first Spread Stop & Target sessions and formats grouped spread entries', () => {
    const { trade, leg1, leg2, execs } = buildReplaySpreadFixture({
      strategyProductKey: 'vertical-call-debit-spread',
      quantity: '2',
      intendedEntryPrice: '3.00',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });
    const closedTrade: TradeRecordRow = {
      ...trade,
      lifecycleState: 'Closed',
      terminalDisposition: 'Closed across 2 option legs',
    };
    const closeExecs = [
      makeExecution({
        id: 'ex-close-1',
        tradeId: trade.id,
        positionChangeId: 'pc-close-1',
        side: 'Sell',
        quantity: '2',
        fillPrice: '9.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg1.id,
        optionContract: leg1.optionContract!,
        economicTime: '2026-11-12T15:00:00.000Z',
        recordedSequence: 4,
      }),
      makeExecution({
        id: 'ex-close-2',
        tradeId: trade.id,
        positionChangeId: 'pc-close-1',
        side: 'Buy',
        quantity: '2',
        fillPrice: '1.80',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg2.id,
        optionContract: leg2.optionContract!,
        economicTime: '2026-11-12T15:00:00.000Z',
        recordedSequence: 5,
      }),
    ];

    const summary = buildTradePlanVsActual({
      trade: closedTrade,
      sortedExecutions: [...execs, ...closeExecs],
      symMarks: [
        makeMark({ symbol: 'AAPL', sessionDate: '2026-11-10', price: '99.00' }),
        makeMark({ symbol: 'AAPL', sessionDate: '2026-11-11', price: '112.00' }),
        makeMark({ symbol: 'AAPL', sessionDate: '2026-11-12', price: '112.50' }),
      ],
      optMarksByOccKey: new Map<string, readonly MarketMarkRecord[]>([
        [
          leg1.optionContract!.occKey,
          [
            makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-10', price: '2.40' }),
            makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-11', price: '9.00' }),
            makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-12', price: '9.10' }),
          ],
        ],
        [
          leg2.optionContract!.occKey,
          [
            makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-10', price: '1.20' }),
            makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-11', price: '1.80' }),
            makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-12', price: '1.80' }),
          ],
        ],
      ]),
      entrySessionDate: '2026-11-10',
      closedSessionDate: '2026-11-12',
      realizedPnlDisplay: '+$836.00',
      realizedRDisplay: '+2.79R',
      realizedPnlPositive: true,
      averageEntryPriceDisplay: '$3.00',
      derivedOptionDispositionDisplay: 'Closed prior to expiration',
      calendar: nyseSessionCalendar,
    });

    expect(summary.plannedStopDisplay).toContain('Spread ≤ $1.50');
    expect(summary.plannedTargetDisplay).toContain('Spread ≥ $7.00');
    expect(summary.stopFirstReachedShort).toBe('Tue, Nov 10');
    expect(summary.targetFirstReachedShort).toBe('Wed, Nov 11');
    expect(summary.plannedEntrySummary).toContain('2 spreads');
    expect(summary.actualEntrySummary).toContain('2 spreads');
    expect(summary.exitSummary).toContain('Closed');
  });

  // Bucket 4: TradeWorkflows StopDiscipline deviation reconciliation on recordPositionChange
  it('TradeWorkflows stages multi-leg StopDiscipline deviation on Hold past Spread Stop and retains consistency on scale-in', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      economicTime: '2026-11-10T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Bullish breakout on AAPL',
        invalidation: 'Spread falls below $1.50',
      },
    });
    expect(confirmed.status).toBe('Confirmed');
    if (confirmed.status !== 'Confirmed') return;

    const plannedTrade = confirmed.postCommit.trade;
    const leg1 = plannedTrade.plannedLegs![0]!;
    const leg2 = plannedTrade.plannedLegs![1]!;
    const entryRes = await h.workflows.recordPositionChange({
      tradeId: plannedTrade.id,
      expectedFactRevision: plannedTrade.factRevision,
      economicTime: '2026-11-10T15:05:00.000Z',
      reflection: { kind: 'Defer' },
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
        {
          plannedLegId: leg2.id,
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
    });
    expect(entryRes.status).toBe('Recorded');
    if (entryRes.status !== 'Recorded') return;

    // Seed Nov 11 marks where net spread mark = 2.00 - 1.00 = $1.00 <= $1.50 Stop, + Hold review action
    await h.persistence.runWriteTransaction(['market_marks', 'journal_entries'], (tx) => {
      tx.put(
        'market_marks',
        makeMark({ symbol: 'AAPL', sessionDate: '2026-11-11', price: '98.00' }),
      );
      tx.put(
        'market_marks',
        makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-11', price: '2.00' }),
      );
      tx.put(
        'market_marks',
        makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-11', price: '1.00' }),
      );
      tx.put(
        'journal_entries',
        makeReviewActionEntry({
          tradeId: plannedTrade.id,
          reviewDate: '2026-11-11',
          action: 'Hold',
        }),
      );
    });

    h.clock.setIso('2026-11-12T15:00:00.000Z');
    const scaleRes = await h.workflows.recordPositionChange({
      tradeId: plannedTrade.id,
      expectedFactRevision: entryRes.postCommit.trade.factRevision,
      economicTime: '2026-11-12T15:00:00.000Z',
      reflection: { kind: 'Defer' },
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Buy',
          quantity: '1',
          fillPrice: '2.20',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
        {
          plannedLegId: leg2.id,
          side: 'Sell',
          quantity: '1',
          fillPrice: '1.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
    });
    expect(scaleRes.status).toBe('Recorded');

    const detail = await h.views.getTradeDetail(plannedTrade.id);
    const stopDevs = detail?.stopDisciplineDeviations ?? [];
    expect(stopDevs).toHaveLength(1);
    expect(stopDevs[0]?.startSessionDate).toBe('2026-11-11');
    expect(stopDevs[0]?.maxOverrunDisplay).toBe('-$50.00');
  });

  // Bucket 5: Property-based replay vs evaluate parity (fast-check)
  it('property: analyzeTradeAsOfSession standing matches replayTrade standing across every marked and partial open session', () => {
    const sessions = ['2026-11-10', '2026-11-11', '2026-11-12'] as const;
    fc.assert(
      fc.property(
        fc.constantFrom<VerticalStrategyKey>(
          'vertical-call-debit-spread',
          'vertical-put-credit-spread',
        ),
        fc.array(
          fc.record({
            uCents: fc.integer({ min: 9200, max: 11800 }),
            hasL1: fc.boolean(),
            hasL2: fc.boolean(),
            l1DiffCents: fc.integer({ min: 50, max: 900 }),
            l2BaseCents: fc.integer({ min: 20, max: 300 }),
          }),
          { minLength: 3, maxLength: 3 },
        ),
        (strategyKey, markDays) => {
          const { trade, strategy, leg1, leg2, execs } = buildReplaySpreadFixture({
            strategyProductKey: strategyKey,
            quantity: '2',
            intendedEntryPrice: '3.00',
            lowerStrike: '100',
            higherStrike: '110',
            spreadStopPrice: strategyKey.includes('credit') ? '6.00' : '1.50',
            spreadTargetPrice: strategyKey.includes('credit') ? '1.00' : '7.00',
          });

          const allMarks: MarketMarkRecord[] = [];
          const uMarks: { sessionDate: string; price: ReturnType<typeof ser> }[] = [];
          const l1Marks: { sessionDate: string; price: ReturnType<typeof ser> }[] = [];
          const l2Marks: { sessionDate: string; price: ReturnType<typeof ser> }[] = [];

          for (let i = 0; i < sessions.length; i += 1) {
            const d = sessions[i]!;
            const day = markDays[i]!;
            const uStr = (day.uCents / 100).toFixed(2);
            uMarks.push({ sessionDate: d, price: ser(uStr) });
            allMarks.push(makeMark({ symbol: 'AAPL', sessionDate: d, price: uStr }));

            const highStr = ((day.l2BaseCents + day.l1DiffCents) / 100).toFixed(2);
            const lowStr = (day.l2BaseCents / 100).toFixed(2);
            const isCall = strategyKey.includes('call');
            const p1 = isCall ? highStr : lowStr;
            const p2 = isCall ? lowStr : highStr;

            if (day.hasL1) {
              l1Marks.push({ sessionDate: d, price: ser(p1) });
              allMarks.push(makeMark({ symbol: leg1.optionContract!.occKey, sessionDate: d, price: p1 }));
            }
            if (day.hasL2) {
              l2Marks.push({ sessionDate: d, price: ser(p2) });
              allMarks.push(makeMark({ symbol: leg2.optionContract!.occKey, sessionDate: d, price: p2 }));
            }
          }

          const optMarksByOcc = new Map([
            [leg1.optionContract!.occKey, l1Marks],
            [leg2.optionContract!.occKey, l2Marks],
          ]);

          const replayRes = buildTradeReplayForSession({
            trade,
            strategy,
            sortedExecutions: execs,
            asOfSessionDate: sessions[2],
            effectiveUnderlyingMarks: uMarks,
            effectiveOptionMarksByOccKey: optMarksByOcc,
            acknowledgedUnderlyingDates: [],
            reviewEntries: [],
            dailyReviewEntryTypeId: 'daily-trade-review',
            calendar: nyseSessionCalendar,
          });
          expect(replayRes.status).toBe('Ready');
          if (replayRes.status !== 'Ready') return;

          const marksBySymbol = groupMarksBySymbol(allMarks);
          for (let i = 0; i < sessions.length; i += 1) {
            const analysis = analyzeTradeAsOfSession({
              trade,
              strategy,
              sortedExecutions: execs,
              asOfSessionDate: sessions[i]!,
              marksBySymbol,
              ackSet: new Set(),
              calendar: nyseSessionCalendar,
            });
            const replayStanding = replayRes.model.sessions[i]!.standing;
            if (
              analysis.evaluation?.availability === 'Unavailable' &&
              analysis.evaluation.priorContext !== null &&
              replayStanding.kind === 'Unmarked'
            ) {
              expect(analysis.standing).toEqual(
                computeTradeStanding(analysis.evaluation.priorContext.evaluation),
              );
            } else {
              expect(analysis.standing).toEqual(replayStanding);
            }
          }
        },
      ),
    );
  });
});
