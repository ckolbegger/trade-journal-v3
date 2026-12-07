import { describe, expect, it, vi } from 'vitest';
import {
  CASH_SECURED_PUT_STRATEGY_ID,
  LONG_CALL_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { fromInteger } from '../../src/shared/exact-number';
import { createTestJournalHarness } from '../helpers/workspace-harness';

async function createPlannedNvdaCallHarness() {
  const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
  const confirmed = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: LONG_CALL_STRATEGY_ID,
    symbol: 'NVDA',
    quantity: '2',
    intendedEntryPrice: '7.35',
    contractMode: 'Exact',
    expirationDate: '2026-11-20',
    strike: '150',
    optionStopPrice: '3.70',
    underlyingStopPrice: '140.00',
    optionTargetPrice: '14.80',
    underlyingTargetPrice: '175.00',
    economicTime: '2026-11-12T15:00:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'Breakout over 150',
      invalidation: 'Below 140',
    },
  });
  if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
  return { h, tradeId: confirmed.postCommit.trade.id };
}

async function createMarkedOpenNvdaCallHarness() {
  const { h, tradeId } = await createPlannedNvdaCallHarness();
  await h.workflows.recordPositionChange({
    tradeId,
    expectedFactRevision: 1,
    economicTime: '2026-11-12T15:30:00.000Z',
    executions: [
      { side: 'Buy', quantity: '2', fillPrice: '7.35', fee: '1.30', plannedLegIntent: 'PlannedLeg' },
    ],
    reflection: { kind: 'Defer' },
  });
  await h.marketData.save({
    kind: 'SaveManualMark',
    symbol: 'NVDA',
    sessionDate: '2026-11-12',
    price: '157.90',
    intent: 'Initial',
  });
  await h.marketData.save({
    kind: 'SaveManualMark',
    symbol: 'NVDA261120C00150000',
    sessionDate: '2026-11-12',
    price: '11.60',
    intent: 'Initial',
  });
  return { h, tradeId };
}

describe('TradeViewsAndReporting single-leg options (D9)', () => {
  it('exposes expirationCountdown and Option instrument metadata on Planned trade detail', async () => {
    const { h, tradeId } = await createPlannedNvdaCallHarness();
    const plannedDetail = await h.views.getTradeDetail(tradeId);
    expect(plannedDetail?.trade.instrumentKind).toBe('Option');
    expect(plannedDetail?.expirationCountdown?.expirationDate).toBe('2026-11-20');
    expect(plannedDetail?.expirationCountdown?.sessionsLeft).toBe(6);
  });

  it('populates dual-Marks evaluation, PriceHistory, and grouped ReviewMarksView on open Option trade', async () => {
    const { h, tradeId } = await createMarkedOpenNvdaCallHarness();
    const openDetail = await h.views.getTradeDetail(tradeId);
    expect(openDetail?.evaluation?.availability).toBe('Available');
    if (openDetail?.evaluation?.availability === 'Available') {
      // (11.60 - 7.35)*200 - 1.30 = $848.70
      expect(openDetail.evaluation.combinedPnlDisplay).toBe('+$848.70');
      expect(openDetail.evaluation.stopConditions).toHaveLength(2);
      expect(openDetail.evaluation.targetConditions).toHaveLength(2);
    }
    expect(openDetail?.priceHistory[0]?.markDisplay).toBe('157.90');
    expect(openDetail?.priceHistory[0]?.optionMarkDisplay).toBe('$11.60');

    // Grouped review Marks view lists NVDA first, then NVDA261120C00150000
    const reviewMarks = await h.dailyReview.open('2026-11-12');
    expect(reviewMarks.marks.map((r) => r.symbol)).toEqual(['NVDA', 'NVDA261120C00150000']);
    expect(reviewMarks.marks[1]?.instrumentKind).toBe('Option');
  });

  it('builds OV-08 Option replay model with Strike price and option Marks in replayTrade', async () => {
    const { h, tradeId } = await createMarkedOpenNvdaCallHarness();
    const replayRes = await h.views.replayTrade(tradeId);
    expect(replayRes.status).toBe('Ready');
    if (replayRes.status === 'Ready') {
      expect(replayRes.view.replay.instrumentKind).toBe('Option');
      expect(replayRes.view.replay.strikePriceDisplay).toBe('$150.00');
      expect(replayRes.view.replay.sessions[0]?.optionMarkDisplay).toBe('$11.60');
    }
  });

  it('transitions open Option past expiration to SettlementDue and omits expired Option from DailyReview marks', async () => {
    const { h, tradeId } = await createMarkedOpenNvdaCallHarness();
    h.clock.setIso('2026-11-23T22:00:00.000Z');
    const dueDetail = await h.views.getTradeDetail(tradeId);
    expect(dueDetail?.evaluation?.availability).toBe('SettlementDue');
    expect(dueDetail?.optionRight).toBe('Call');
    const postExpReview = await h.dailyReview.open('2026-11-23');
    expect(postExpReview.marks.map((r) => r.symbol)).toEqual([]);
  });

  it('extends Closed PriceHistory through post-expiration settlement date and computes prior P&L from Option Mark alone', async () => {
    const { h, tradeId } = await createMarkedOpenNvdaCallHarness();
    h.clock.setIso('2026-11-23T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA261120C00150000',
      sessionDate: '2026-11-13',
      price: '9.50',
      intent: 'Initial',
    });
    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '2', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.timeBasedExit,
      reflection: { kind: 'Defer' },
    });
    const settledDetail = await h.views.getTradeDetail(tradeId);
    const nov13Row = settledDetail?.priceHistory.find((r) => r.sessionDate === '2026-11-13');
    expect(nov13Row?.markDisplay).toBeNull();
    expect(nov13Row?.optionMarkDisplay).toBe('$9.50');
    expect(nov13Row?.tradePnlDisplay).toBe('+$428.70');
    const nov23Row = settledDetail?.priceHistory.find((r) => r.sessionDate === '2026-11-23');
    expect(nov23Row).toBeDefined();
  });

  it('promotes positive Stock fallbackEntry when an Option trade and Stock trade share the same ticker', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    await h.openLongStock({
      symbol: 'NVDA',
      qty: '10',
      entry: '140.00',
      stop: '130.00',
      target: '160.00',
      economicTime: '2026-11-10T15:00:00.000Z',
    });

    // Create Option trade after Stock trade on the same ticker, then verify DailyReview promotes Stock fallbackEntry
    h.clock.setIso('2026-11-10T15:10:00.000Z');
    const optPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-10T15:10:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Option second by createdAt (evaluated first)',
        invalidation: 'Stop',
      },
    });
    if (optPlan.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: optPlan.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [{ side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });

    const review = await h.dailyReview.open('2026-11-10');
    expect(review.trades.map((t) => t.instrumentKind).sort()).toEqual(['Option', 'Stock']);
    const nvdaStockRow = review.marks.find((r) => r.symbol === 'NVDA');
    expect(nvdaStockRow?.referencePrice).toEqual(fromInteger(140));
  });

  it('preserves PlannedLegTerms deviation across views/replay and omits option Marks on expirationDate', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const exactPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '4.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.00',
      optionTargetPrice: '8.00',
      economicTime: '2026-11-18T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Test leg override preservation',
        invalidation: 'Stop',
      },
    });
    if (exactPlan.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = exactPlan.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-18T15:00:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '1',
          fillPrice: '3.50',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-11-20',
            strike: { num: '155', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261120C00155000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });

    const detail = await h.views.getTradeDetail(tradeId);
    expect(detail?.derived.deviations.some((d) => d.kind === 'PlannedLegTerms')).toBe(true);
    expect(detail?.activeOptionContract?.occKey).toBe('NVDA261120C00155000');

    const replayRes = await h.views.replayTrade(tradeId);
    expect(replayRes.status).toBe('Ready');
    if (replayRes.status === 'Ready') {
      expect(replayRes.view.replay.strikePriceDisplay).toBe('$155.00');
    }

    h.clock.setIso('2026-11-20T22:00:00.000Z');
    const expDayReview = await h.dailyReview.open('2026-11-20');
    expect(expDayReview.marks).toEqual([]);
  });

  it('resolves synchronized priorContext session in getTradeDetail when a newer intermediate session has only Underlying Mark', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '7.35',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '3.70',
      underlyingStopPrice: '140.00',
      optionTargetPrice: '14.80',
      underlyingTargetPrice: '175.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Synchronized OV-04 priorContext',
        invalidation: 'Below 140',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = confirmed.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:30:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '7.35', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    // Day 1 (Nov 12): both Underlying and Option Marks present
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-12',
      price: '156.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA261120C00150000',
      sessionDate: '2026-11-12',
      price: '10.00',
      intent: 'Initial',
    });

    // Day 2 (Nov 13): ONLY Underlying Mark entered (Option Mark omitted)
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-13',
      price: '158.00',
      intent: 'Initial',
    });

    // Day 3 (Nov 16): neither Mark entered -> OV-04 priorContext must synchronize on Nov 12, not return null
    h.clock.setIso('2026-11-16T22:00:00.000Z');
    const detail = await h.views.getTradeDetail(tradeId);
    expect(detail?.evaluation?.availability).toBe('Unavailable');
    if (detail?.evaluation?.availability === 'Unavailable') {
      expect(detail.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-12');
      expect(detail.evaluation.priorContext?.evaluation.combinedPnlDisplay).toBe('+$530.00');
    }
  });

  it('uses priorDerived (executions <= priorSessionDate) for OV-04 priorContext after a subsequent partial trim', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '4',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'PriorDerived cutoff check',
        invalidation: 'Stop',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = confirmed.postCommit.trade.id;

    // Day 1 (Nov 12): buy 4 @ $5.00, mark $7.00 -> Day 1 open P&L = (7.00 - 5.00)*4*100 = +$800.00
    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:30:00.000Z',
      executions: [
        { side: 'Buy', quantity: '4', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-12',
      price: '155.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA261120C00150000',
      sessionDate: '2026-11-12',
      price: '7.00',
      intent: 'Initial',
    });

    // Day 2 (Nov 13): trim 2 @ $8.00 (no Nov 13 Marks entered)
    h.clock.setIso('2026-11-13T22:00:00.000Z');
    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-13T16:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '2', fillPrice: '8.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    const detail = await h.views.getTradeDetail(tradeId);
    expect(detail?.evaluation?.availability).toBe('Unavailable');
    if (detail?.evaluation?.availability === 'Unavailable') {
      // OV-04 priorContext reflects Day 1 (4 contracts open, 0 realized), NOT Day 2's trimmed 2 contracts + $600 realized
      expect(detail.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-12');
      expect(detail.evaluation.priorContext?.evaluation.openPnlDisplay).toBe('+$800.00');
      expect(detail.evaluation.priorContext?.evaluation.realizedPnlDisplay).toBe('$0.00');
      expect(detail.evaluation.priorContext?.evaluation.combinedPnlDisplay).toBe('+$800.00');
    }
  });

  it('displays realized P&L on closed Price History rows even when no closing-day Mark exists', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Closed Price History P&L without closing Mark',
        invalidation: 'Stop',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = confirmed.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:30:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    h.clock.setIso('2026-11-13T22:00:00.000Z');
    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-13T15:30:00.000Z',
      executions: [
        { side: 'Sell', quantity: '2', fillPrice: '8.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });

    const closedDetail = await h.views.getTradeDetail(tradeId);
    const nov13Row = closedDetail?.priceHistory.find((r) => r.sessionDate === '2026-11-13');
    expect(nov13Row?.optionMarkDisplay).toBeNull();
    expect(nov13Row?.tradePnlDisplay).toBe('+$700.00');
    expect(nov13Row?.tradePnlPositive).toBe(true);
  });

  it('includes weekend execution dates and post-expiration open partial fills in replayTrade', async () => {
    const h = await createTestJournalHarness('2026-11-24T22:00:00.000Z');
    const c1 = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-19T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Post-exp partial fill replay',
        invalidation: 'Stop',
      },
    });
    if (c1.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: c1.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-19T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    // Partial exit recorded on Mon Nov 23 (past Nov 20 expiration), 1 contract still open on Tue Nov 24
    await h.workflows.recordPositionChange({
      tradeId: c1.postCommit.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '1', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    const partialReplay = await h.views.replayTrade(c1.postCommit.trade.id);
    expect(partialReplay.status).toBe('Ready');
    if (partialReplay.status === 'Ready') {
      expect(partialReplay.view.replay.sessions.some((s) => s.sessionDate === '2026-11-23')).toBe(
        true,
      );
      expect(partialReplay.view.replay.sessions.at(-1)?.openSharesDisplay).toBe('1');
    }

    // Second trade closed on a Saturday (2026-11-21) must include Saturday session in replay
    const c2 = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '1',
      intendedEntryPrice: '3.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '200',
      optionStopPrice: '1.50',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-19T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Weekend settlement replay',
        invalidation: 'Stop',
      },
    });
    if (c2.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: c2.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-19T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '3.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    await h.workflows.recordPositionChange({
      tradeId: c2.postCommit.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-21T15:00:00.000Z', // Saturday
      executions: [
        { side: 'Sell', quantity: '1', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.timeBasedExit,
      reflection: { kind: 'Defer' },
    });

    const weekendReplay = await h.views.replayTrade(c2.postCommit.trade.id);
    expect(weekendReplay.status).toBe('Ready');
    if (weekendReplay.status === 'Ready') {
      const sat = weekendReplay.view.replay.sessions.find((s) => s.sessionDate === '2026-11-21');
      expect(sat).toBeDefined();
      expect(sat?.isClosed).toBe(true);
    }
  });

  it('D9R-09 supplies precomputed defaultEntryQuantityDisplay, defaultEntryPriceNumeric, openingSide, closingSide, and unit labels on TradeDetailCockpitViewModel', async () => {
    const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
    const stockPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: h.strategyId,
      symbol: 'MSFT',
      quantity: '100',
      intendedEntryPrice: '420.5',
      stopPrice: '405',
      targetPrice: '450',
      economicTime: '2026-11-12T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Partial scale in test',
        invalidation: 'Stop',
      },
    });
    const cspPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: CASH_SECURED_PUT_STRATEGY_ID,
      symbol: 'AMD',
      quantity: '2',
      intendedEntryPrice: '3.25',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '140',
      optionStopPrice: '6.50',
      optionTargetPrice: '1.00',
      economicTime: '2026-11-12T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Short option detail labels',
        invalidation: 'Stop',
      },
    });
    if (stockPlan.status !== 'Confirmed' || cspPlan.status !== 'Confirmed') {
      throw new Error('expected Confirmed');
    }

    await h.workflows.recordPositionChange({
      tradeId: stockPlan.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '60', fillPrice: '420.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    const [stockDetail, cspDetail] = await Promise.all([
      h.views.getTradeDetail(stockPlan.postCommit.trade.id),
      h.views.getTradeDetail(cspPlan.postCommit.trade.id),
    ]);

    expect(stockDetail?.openingSide).toBe('Buy');
    expect(stockDetail?.closingSide).toBe('Sell');
    expect(stockDetail?.unitSingular).toBe('share');
    expect(stockDetail?.unitPlural).toBe('shares');
    expect(stockDetail?.defaultEntryQuantityDisplay).toBe('40');
    expect(stockDetail?.defaultEntryPriceNumeric).toBe('420.50');

    expect(cspDetail?.openingSide).toBe('Sell');
    expect(cspDetail?.closingSide).toBe('Buy');
    expect(cspDetail?.unitSingular).toBe('contract');
    expect(cspDetail?.unitPlural).toBe('contracts');
    expect(cspDetail?.defaultEntryQuantityDisplay).toBe('2');
    expect(cspDetail?.defaultEntryPriceNumeric).toBe('3.25');
  });

  it('D9R-17 loads only matching lifecycleState trades in browseTrades via indexed TradeRecord and MarketData seams without scanning unrelated Closed/Planned histories', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.createPlannedLongStock({
      symbol: 'PLND',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T14:30:00.000Z',
    });
    const open = await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '160.00',
      economicTime: '2026-11-12T14:35:00.000Z',
      fillPrice: '140.00',
    });
    const toClose = await h.openLongStock({
      symbol: 'CLSD',
      entry: '80.00',
      stop: '75.00',
      target: '90.00',
      economicTime: '2026-11-12T14:35:00.000Z',
      fillPrice: '80.00',
    });
    await h.closeLongStock({
      tradeId: toClose.tradeId,
      expectedFactRevision: toClose.factRevision,
      economicTime: '2026-11-12T15:30:00.000Z',
      fillPrice: '90.00',
      closeReasonId: h.closeReasonIds.targetReached,
    });

    const loadBatchSpy = vi.spyOn(h.tradeRecord, 'loadTradesWithExecutionsInTx');
    const marketSpy = vi.spyOn(h.marketData, 'loadEffectiveSeriesForSymbolsInTx');

    const res = await h.views.browseTrades({ lifecycleState: 'Open' });
    expect(res.items.map((i) => i.id)).toEqual([open.tradeId]);
    expect(loadBatchSpy).toHaveBeenCalledTimes(1);
    expect(loadBatchSpy).toHaveBeenCalledWith(expect.anything(), {
      lifecycleState: 'Open',
      includeProjections: true,
    });
    expect(marketSpy).toHaveBeenCalledTimes(1);
    const loadedSymbols = marketSpy.mock.calls[0]?.[1] ?? [];
    expect(loadedSymbols).toEqual(['NVDA']);
  });

  it('computes defaultEntryQuantityDisplay from total opened quantity after a partial trim and returns Unknown Strategy + NotEnteredAsOf accurately', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '160.00',
      qty: '100',
      economicTime: '2026-11-11T15:00:00.000Z',
      fillPrice: '140.00',
    });
    await h.workflows.recordPositionChange({
      tradeId: open.tradeId,
      expectedFactRevision: open.factRevision,
      economicTime: '2026-11-12T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '40', fillPrice: '150.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    const detail = await h.views.getTradeDetail(open.tradeId);
    // All 100 planned shares were opened before trimming 40 -> remaining open entry to record must be ''
    expect(detail?.defaultEntryQuantityDisplay).toBe('');

    const notEnteredAsOf = await h.views.replayTrade(open.tradeId, {
      asOfSessionDate: '2026-11-10',
    });
    expect(notEnteredAsOf).toEqual({
      status: 'NotApplicable',
      tradeId: open.tradeId,
      reason: 'NotEnteredAsOf',
    });
  });

  it('W3-05 embeds activeCloseReasons directly in TradeDetailCockpitViewModel matching active CloseReason catalog records', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const detail = await h.views.getTradeDetail(open.tradeId);
    const catalogActive = await h.catalog.query({ family: 'CloseReason', includeInactive: false });
    if (catalogActive.family !== 'CloseReason') {
      throw new Error('Expected CloseReason query result');
    }

    expect(catalogActive.items.length).toBeGreaterThan(0);
    expect(detail?.activeCloseReasons).toEqual(catalogActive.items);
  });
});

describe('TradeDetailCockpitViewModel Wave 3 fields (W3-06)', () => {
  it('sets openedAfterCutoffDateShort to null for an Open trade entered on or before expectedSessionDate', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const priorDayOpen = await h.openLongStock({
      symbol: 'PRIOR',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const detail = await h.views.getTradeDetail(priorDayOpen.tradeId);
    expect(detail?.openedAfterCutoffDateShort).toBeNull();
    expect(detail?.expectedSessionDateShort).toBe('Thu, Nov 12');
  });

  it('sets openedAfterCutoffDateShort to the formatted entry session date for an Open trade entered after expectedSessionDate', async () => {
    const h = await createTestJournalHarness('2026-11-13T16:00:00.000Z');
    const sameDayOpen = await h.openLongStock({
      symbol: 'SAME',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-13T15:00:00.000Z',
    });

    const detail = await h.views.getTradeDetail(sameDayOpen.tradeId);
    expect(detail?.openedAfterCutoffDateShort).toBe('Fri, Nov 13');
    expect(detail?.expectedSessionDateShort).toBe('Thu, Nov 12');
  });

  it('keeps openedAfterCutoffDateShort null when a same-day trade was already Closed after cutoff', async () => {
    const h = await createTestJournalHarness('2026-11-13T16:00:00.000Z');
    const opened = await h.openLongStock({
      symbol: 'QUICK',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-13T15:00:00.000Z',
    });
    await h.closeLongStock({
      tradeId: opened.tradeId,
      expectedFactRevision: opened.factRevision,
      economicTime: '2026-11-13T15:45:00.000Z',
      fillPrice: '105.00',
    });

    const detail = await h.views.getTradeDetail(opened.tradeId);
    expect(detail?.trade.lifecycleState).toBe('Closed');
    expect(detail?.openedAfterCutoffDateShort).toBeNull();
  });
});
