import { describe, expect, it } from 'vitest';
import { VERTICAL_CALL_DEBIT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { fromDecimalString } from '../../src/shared/exact-number';
import { createTestJournalHarness } from '../helpers/workspace-harness';

describe('TradeViewsAndReporting Vertical Spreads (D11-11)', () => {
  it('Bucket 1: populates multi-leg priceHistory legMarks, netSpreadMarkDisplay, and whole-position tradePnlDisplay in getTradeDetail', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '6.50',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '4.00',
      spreadTargetPrice: '9.00',
      economicTime: '2026-11-11T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'AAPL call debit vertical',
        invalidation: 'Spread drops below $4.00',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('Expected Confirmed');
    const { trade } = conf.postCommit;
    const leg1 = trade.plannedLegs![0]!;
    const leg2 = trade.plannedLegs![1]!;
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-11T15:10:00.000Z',
      executions: [
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg1.id,
          optionContract: leg1.optionContract!,
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.50',
          fee: '1.00',
        },
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg2.id,
          optionContract: leg2.optionContract!,
          side: 'Sell',
          quantity: '2',
          fillPrice: '1.00',
          fee: '1.00',
        },
      ],
      reflection: { kind: 'Defer' },
    });

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        // Nov 11: full Marks -> net spread $5.00, open P&L = ((5 - 6.5)*200) - 2.00 = -$302.00
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '105.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '7.00', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
        // Nov 12: 110C missing, acked Unavailable; AAPL $106, 100C $8.00
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '106.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '8.00', intent: 'Initial' },
      ],
    });
    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: occ110,
      sessionDate: '2026-11-12',
    });

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.isMultiLeg).toBe(true);
    expect(detail?.spreadSummaryLabel).toBe('Fri, Dec 18 $100/$110 Call Debit');
    expect(detail?.expirationCountdown?.expirationDate).toBe('2026-12-18');
    expect(detail?.evaluation?.availability).toBe('Unavailable');
    if (detail?.evaluation?.availability === 'Unavailable') {
      // 100C: (8.00 - 7.50)*200 - $1.00 unconsumed leg1 fee = +$99.00
      expect(detail.evaluation.partial.coveredOpenPnl).toEqual(fromDecimalString('99.00'));
    }

    // Price History reversed (Nov 12 newest first, Nov 11 second)
    expect(detail?.priceHistory).toHaveLength(2);
    const nov12 = detail?.priceHistory[0];
    expect(nov12?.sessionDate).toBe('2026-11-12');
    expect(nov12?.markDisplay).toBe('106.00');
    expect(nov12?.legMarks).toEqual([
      {
        occKey: occ100,
        contractLabel: 'Dec 18 $100 Call',
        positionSide: 'Long',
        markDisplay: '$8.00',
        unavailableAcknowledged: false,
      },
      {
        occKey: occ110,
        contractLabel: 'Dec 18 $110 Call',
        positionSide: 'Short',
        markDisplay: null,
        unavailableAcknowledged: true,
      },
    ]);
    expect(nov12?.netSpreadMarkDisplay).toBeNull();
    expect(nov12?.tradePnlDisplay).toBeNull();

    const nov11 = detail?.priceHistory[1];
    expect(nov11?.sessionDate).toBe('2026-11-11');
    expect(nov11?.markDisplay).toBe('105.00');
    expect(nov11?.netSpreadMarkDisplay).toBe('$5.00');
    expect(nov11?.tradePnlDisplay).toBe('-$302.00');
    expect(nov11?.tradePnlPositive).toBe(false);
    expect(nov11?.legMarks).toHaveLength(2);
  });

  it('Bucket 2 & 4: wires replayTrade with multi-leg marks/acks and builds multi-leg planVsActual for closed spreads', async () => {
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '6.50',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '4.00',
      spreadTargetPrice: '9.00',
      economicTime: '2026-11-11T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Replay + planVsActual check',
        invalidation: 'Spread <= $4.00',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('Expected Confirmed');
    const { trade } = conf.postCommit;
    const leg1 = trade.plannedLegs![0]!;
    const leg2 = trade.plannedLegs![1]!;
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-11T15:10:00.000Z',
      executions: [
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg1.id,
          optionContract: leg1.optionContract!,
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.50',
          fee: '0',
        },
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg2.id,
          optionContract: leg2.optionContract!,
          side: 'Sell',
          quantity: '2',
          fillPrice: '1.00',
          fee: '0',
        },
      ],
      reflection: { kind: 'Defer' },
    });

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        // Nov 11: Stop hit ($3.50 <= $4.00)
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '101.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '4.50', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '1.00', intent: 'Initial' },
        // Nov 12: Target hit ($9.20 >= $9.00)
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '112.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '11.20', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-12', price: '2.00', intent: 'Initial' },
      ],
    });

    // Close on Nov 13 for net $9.20
    const closeRes = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-13T15:00:00.000Z',
      executions: [
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg1.id,
          optionContract: leg1.optionContract!,
          side: 'Sell',
          quantity: '2',
          fillPrice: '11.20',
          fee: '0',
        },
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg2.id,
          optionContract: leg2.optionContract!,
          side: 'Buy',
          quantity: '2',
          fillPrice: '2.00',
          fee: '0',
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(closeRes.status).toBe('Recorded');

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.planVsActual?.plannedEntrySummary).toBe('2 spreads at $6.50 net Debit');
    expect(detail?.planVsActual?.actualEntrySummary).toBe(
      'Entered 2 spreads at $6.50 net Debit (Wed, Nov 11)',
    );
    expect(detail?.planVsActual?.stopFirstReachedShort).toBe('Wed, Nov 11');
    expect(detail?.planVsActual?.targetFirstReachedShort).toBe('Thu, Nov 12');

    const replayReady = await h.views.replayTrade(trade.id);
    expect(replayReady.status).toBe('Ready');
    if (replayReady.status === 'Ready') {
      expect(replayReady.view.replay.isMultiLeg).toBe(true);
      expect(replayReady.view.replay.strikeLines).toHaveLength(2);
      expect(replayReady.view.replay.spreadWidthBounds?.widthDollars).toEqual(
        fromDecimalString('2000.00'),
      );
      expect(replayReady.view.replay.sessions[0]?.netSpreadMarkDisplay).toBe('$3.50');
      expect(replayReady.view.replay.sessions[1]?.netSpreadMarkDisplay).toBe('$9.20');
    }
  });
});
