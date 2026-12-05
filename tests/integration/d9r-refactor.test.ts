import { describe, expect, it } from 'vitest';
import { CASH_SECURED_PUT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { CLOSE_REVIEW_TYPE_ID } from '../../src/journal/journal';
import { checkMarkBatchSanity, markCellKey } from '../../src/market-data/mark-sanity';
import { ExactNumber, fromDecimalString } from '../../src/shared/exact-number';
import { assessExitPlanConformance } from '../../src/trade-analysis/conditions';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

/**
 * Cumulative D9R mock-free real-stack integration suite.
 *
 * Disclosed test-specific infrastructure replacements:
 * - fake-indexeddb (IDBFactory) replaces browser-owned IndexedDB inside createTestJournalHarness.
 * - Manual Clock controls exchange session progression deterministically across ET/UTC midnight.
 * No application modules (Workspace, TradeWorkflows, TradeRecord, Journal, MarketData,
 * TradeAnalysis, DailyReview, TradeViewsAndReporting) are mocked or stubbed.
 */
describe('D9R cumulative real-stack integration', () => {
  it('runs Cash-Secured Put end-to-end across TradeWorkflows, TradeRecord, Journal, MarketData, TradeAnalysis, DailyReview, and TradeViews with zero drift', async () => {
    const h = await createTestJournalHarness('2026-11-11T22:00:00.000Z');

    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: CASH_SECURED_PUT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '3.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '180',
      optionStopPrice: '4.50',
      underlyingStopPrice: '176.00',
      optionTargetPrice: '2.35',
      underlyingTargetPrice: '183.00',
      economicTime: '2026-11-11T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Hold 180 support on AAPL into December',
        invalidation: 'Option >= $4.50 or AAPL <= $176',
      },
    });
    expect(confirmed.status).toBe('Confirmed');
    if (confirmed.status !== 'Confirmed') return;

    const tradeId = confirmed.postCommit.trade.id;
    const occKey = confirmed.postCommit.trade.optionContract!.occKey;
    expect(occKey).toBe('AAPL261218P00180000');

    // Short Put opens via Sell 2 contracts @ $3.00
    const opened = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: confirmed.postCommit.trade.factRevision,
      economicTime: '2026-11-11T15:30:00.000Z',
      executions: [
        {
          side: 'Sell',
          quantity: '2',
          fillPrice: '3.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;

    // Session 1 (2026-11-11): Mark breaches Short Put Stop ($4.60 >= $4.50) -> PastStop
    const rev11Before = await h.dailyReview.open('2026-11-11');
    const sanity11 = checkMarkBatchSanity({
      reviewDate: '2026-11-11',
      rows: rev11Before.marks,
      skippedSessionDates: [],
      draftsByCell: {
        [markCellKey('AAPL', '2026-11-11')]: '175.00',
        [markCellKey(occKey, '2026-11-11')]: '4.60',
      },
    });
    expect(sanity11.readyToSave).toBe(true);
    const saveBatch11 = await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: sanity11.entries,
    });
    expect(saveBatch11.status).toBe('Saved');

    const [rev11, browse11, detail11] = await Promise.all([
      h.dailyReview.open('2026-11-11'),
      h.views.browseTrades({ lifecycleState: 'Open' }),
      h.views.getTradeDetail(tradeId),
    ]);

    const drItem11 = rev11.trades.find((t) => t.tradeId === tradeId)!;
    const browseItem11 = browse11.items.find((t) => t.id === tradeId)!;

    expect(drItem11.standing.kind).toBe('PastStop');
    expect(detail11?.evaluation?.availability).toBe('Available');
    expect(browseItem11.evaluation).toEqual(detail11?.evaluation);
    expect(drItem11.evaluation).toEqual(detail11?.evaluation);
    expect(drItem11.evaluation.availability).toBe('Available');
    if (drItem11.evaluation.availability === 'Available') {
      // Short 2 @ (3.00 - 4.60) * 100 - $1.30 fee = -$321.30
      expect(drItem11.evaluation.openPnl).toEqual(fromDecimalString('-321.30'));
    }

    const holdDay11 = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-11',
      tradeId,
      action: 'Hold',
      reason: 'Intraday bounce holding 174 support; keeping tight watch',
      expectedSnapshot: rev11.expectedSnapshot,
    });
    expect(holdDay11.status).toBe('Saved');

    // Session 2 (2026-11-12): Mark moves to Short Put Target ($2.35 <= $2.35) -> AtTarget
    h.clock.setIso('2026-11-12T22:00:00.000Z');
    const rev12Before = await h.dailyReview.open('2026-11-12');
    const sanity12 = checkMarkBatchSanity({
      reviewDate: '2026-11-12',
      rows: rev12Before.marks,
      skippedSessionDates: [],
      draftsByCell: {
        [markCellKey('AAPL', '2026-11-12')]: '183.00',
        [markCellKey(occKey, '2026-11-12')]: '2.35',
      },
    });
    expect(sanity12.readyToSave).toBe(true);
    const saveBatch12 = await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: sanity12.entries,
    });
    expect(saveBatch12.status).toBe('Saved');

    const [rev12, detail12] = await Promise.all([
      h.dailyReview.open('2026-11-12'),
      h.views.getTradeDetail(tradeId),
    ]);
    const drItem12 = rev12.trades.find((t) => t.tradeId === tradeId)!;
    expect(drItem12.standing.kind).toBe('AtTarget');
    expect(detail12?.closingSide).toBe('Buy');
    expect(detail12?.unitPlural).toBe('contracts');

    // Short exit conformance matches plan Target (<= $2.35)
    const exitConformance = assessExitPlanConformance({
      instrumentKind: detail12!.instrumentKind,
      positionSide: detail12!.positionSide,
      closingSide: detail12!.closingSide,
      quantityRaw: '2',
      fillPriceRaw: '2.35',
      openShares: detail12!.derived.openShares,
      openSharesDisplay: detail12!.derived.openSharesDisplay,
      stopPrice: ExactNumber.fromJSON(detail12!.trade.stopPrice),
      targetPrice: ExactNumber.fromJSON(detail12!.trade.targetPrice),
      conditions: detail12!.trade.planConditions,
    });
    expect(exitConformance).toEqual({
      isClosingAll: true,
      isPartial: false,
      matchesLine: 'Target',
      followsPlan: true,
      messages: [],
    });

    // Close across ET/UTC midnight: 2026-11-13T01:30:00.000Z === 2026-11-12 20:30 EST
    const closed = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: opened.postCommit.trade.factRevision,
      economicTime: '2026-11-13T01:30:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '2',
          fillPrice: '2.35',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(closed.status).toBe('Recorded');
    if (closed.status !== 'Recorded') return;
    expect(closed.postCommit.trade.lifecycleState).toBe('Closed');
    // (3.00 - 2.35) * 2 * 100 - 1.30 - 1.30 = $127.40
    expect(closed.postCommit.derived.realizedPnl).toEqual(fromDecimalString('127.40'));
    // Closed on 2026-11-12 ET -> Close Review due next trading session 2026-11-13
    expect(closed.postCommit.closeReviewDebt?.dueSessionDate).toBe('2026-11-13');

    // Advance to 2026-11-13: verify Replay parity and settle Close Review debt
    h.clock.setIso('2026-11-13T22:00:00.000Z');
    const [rev13, replay13] = await Promise.all([
      h.dailyReview.open('2026-11-13'),
      h.views.replayTrade(tradeId),
    ]);
    const drClosed13 = rev13.closedTrades.find((c) => c.tradeId === tradeId)!;
    expect(drClosed13.replay).not.toBeNull();
    expect(replay13.status).toBe('Ready');
    if (replay13.status !== 'Ready') return;
    expect(drClosed13.replay!.sessions.map((s) => s.sessionDate)).toEqual(['2026-11-11', '2026-11-12']);
    expect(drClosed13.replay).toEqual(replay13.view.replay);

    const crDebt = rev13.dueDebt.find(
      (d) => d.debt.tradeId === tradeId && d.debt.entryTypeId === CLOSE_REVIEW_TYPE_ID,
    );
    expect(crDebt).toBeDefined();

    const settled = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: crDebt!.debt.id,
      reviewDate: '2026-11-13',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      workedAndNot: 'Respected stop breach note cleanly until reversal hit target',
      keyLesson: 'Verify option support thesis before panicking out below stop.',
      expectedSnapshot: rev13.expectedSnapshot,
    });
    expect(settled.status).toBe('Saved');

    const finalDetail = await h.views.getTradeDetail(tradeId);
    expect(finalDetail?.trade.lifecycleState).toBe('Closed');
    expect(
      finalDetail?.journalEntries.some((e) => e.entryTypeId === CLOSE_REVIEW_TYPE_ID),
    ).toBe(true);
    expect(
      finalDetail?.journalDebt.filter(
        (d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID && d.status === 'Outstanding',
      ),
    ).toEqual([]);
    expect(
      finalDetail?.journalDebt.find((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID)?.status,
    ).toBe('Settled');
  });

  it('flags unconfirmed batch outlier in checkMarkBatchSanity with zero store mutations', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '160.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '140.00',
    });
    await h.openLongStock({
      symbol: 'AAPL',
      entry: '220.00',
      stop: '210.00',
      target: '240.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '220.00',
    });
    await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '385.00',
      target: '430.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '400.00',
    });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'NVDA', sessionDate: '2026-11-12', price: '140.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '220.00', intent: 'Initial' },
        { symbol: 'MSFT', sessionDate: '2026-11-12', price: '400.00', intent: 'Initial' },
      ],
    });

    h.clock.setIso('2026-11-13T22:00:00.000Z');
    const revBefore = await h.dailyReview.open('2026-11-13');
    const beforeOutlier = await snapshotAllStores(h.persistence);

    const unconfirmed = checkMarkBatchSanity({
      reviewDate: '2026-11-13',
      rows: revBefore.marks,
      skippedSessionDates: [],
      draftsByCell: {
        [markCellKey('NVDA', '2026-11-13')]: '142.00',
        [markCellKey('AAPL', '2026-11-13')]: '223.00',
        [markCellKey('MSFT', '2026-11-13')]: '700.00',
      },
    });
    expect(unconfirmed.readyToSave).toBe(false);
    expect(unconfirmed.entries.some((e) => e.symbol === 'MSFT')).toBe(false);
    expect(unconfirmed.pendingConfirmations['MSFT::2026-11-13']?.status).toBe('ConfirmOutlier');
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeOutlier);
  });

  it('rolls back invalid 3rd entry in SaveManualMarkBatch atomically via snapshotAllStores', async () => {
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z');
    const before = await snapshotAllStores(h.persistence);
    const rejectedBatch = await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'NVDA', sessionDate: '2026-11-13', price: '142.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-13', price: '223.00', intent: 'Initial' },
        { symbol: 'MSFT', sessionDate: '2026-11-13', price: '0.00', intent: 'Initial' },
      ],
    });
    expect(rejectedBatch).toEqual({
      status: 'Rejected',
      message: 'Stock Mark price must be greater than $0.00.',
      failures: [
        {
          symbol: 'MSFT',
          sessionDate: '2026-11-13',
          message: 'Stock Mark price must be greater than $0.00.',
        },
      ],
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('commits confirmed multi-symbol SaveManualMarkBatch with one snapshotId increment', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '160.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '140.00',
    });
    await h.openLongStock({
      symbol: 'AAPL',
      entry: '220.00',
      stop: '210.00',
      target: '240.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '220.00',
    });
    await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '385.00',
      target: '430.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      fillPrice: '400.00',
    });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'NVDA', sessionDate: '2026-11-12', price: '140.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '220.00', intent: 'Initial' },
        { symbol: 'MSFT', sessionDate: '2026-11-12', price: '400.00', intent: 'Initial' },
      ],
    });

    h.clock.setIso('2026-11-13T22:00:00.000Z');
    const revBefore = await h.dailyReview.open('2026-11-13');
    const confirmedSanity = checkMarkBatchSanity({
      reviewDate: '2026-11-13',
      rows: revBefore.marks,
      skippedSessionDates: [],
      draftsByCell: {
        [markCellKey('NVDA', '2026-11-13')]: '142.00',
        [markCellKey('AAPL', '2026-11-13')]: '223.00',
        [markCellKey('MSFT', '2026-11-13')]: '700.00',
      },
      confirmedKeys: new Set(['MSFT::2026-11-13']),
    });
    expect(confirmedSanity.readyToSave).toBe(true);
    const savedBatch = await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: confirmedSanity.entries,
    });
    expect(savedBatch.status).toBe('Saved');
    if (savedBatch.status === 'Saved') {
      expect(savedBatch.snapshotId).toBe(revBefore.expectedSnapshot.marketSnapshotId + 1);
      expect(savedBatch.savedMarks).toHaveLength(3);
    }
  });

  it('aborts both DailyReview.save and MarketData.save cleanly with unchanged stores on RuntimeNotWritable', async () => {
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '160.00',
      economicTime: '2026-11-13T15:00:00.000Z',
      fillPrice: '140.00',
    });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [{ symbol: 'NVDA', sessionDate: '2026-11-13', price: '142.00', intent: 'Initial' }],
    });
    const revAfterMarks = await h.dailyReview.open('2026-11-13');
    const beforeReadOnly = await snapshotAllStores(h.persistence);
    h.setWritable(false);

    const blockedReview = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-13',
      tradeId: open.tradeId,
      action: 'Hold',
      expectedSnapshot: revAfterMarks.expectedSnapshot,
    });
    const blockedMarket = await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'NVDA', sessionDate: '2026-11-13', price: '143.00', intent: 'Correction' },
      ],
    });

    expect(blockedReview).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'RecoveryOnly',
      failedChecks: ['service_worker_control'],
    });
    expect(blockedMarket).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'RecoveryOnly',
      failedChecks: ['service_worker_control'],
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeReadOnly);
  });
});
