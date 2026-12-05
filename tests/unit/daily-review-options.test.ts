import { describe, expect, it, vi } from 'vitest';
import { LONG_CALL_STRATEGY_ID, LONG_PUT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { fromDecimalString } from '../../src/shared/exact-number';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

describe('DailyReview single-leg options (D9)', () => {
  it('groups Option rows under deduplicated Underlying rows, requires both Marks, and exposes expiration countdown', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');

    const c1 = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '3',
      intendedEntryPrice: '2.11',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.05',
      optionTargetPrice: '5.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Breakdown below 80',
        invalidation: 'Put below 1.05',
      },
    });
    if (c1.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: c1.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:10:00.000Z',
      executions: [
        { side: 'Buy', quantity: '3', fillPrice: '2.11', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    // Open a Stock trade on CORV as well to prove Underlying deduplication in grouped Marks grid
    await h.openLongStock({
      symbol: 'CORV',
      qty: '100',
      entry: '80.00',
      stop: '76.00',
      target: '88.00',
      economicTime: '2026-11-12T15:20:00.000Z',
      deferReflection: true,
    });

    const openedBeforeMarks = await h.dailyReview.open('2026-11-12');
    expect(openedBeforeMarks.marks.map((m) => m.symbol)).toEqual(['CORV', 'CORV261120P00080000']);
    expect(openedBeforeMarks.marks[0]?.instrumentKind).toBe('Stock');
    expect(openedBeforeMarks.marks[1]?.instrumentKind).toBe('Option');

    const putItemBefore = openedBeforeMarks.trades.find(
      (t) => t.tradeId === c1.postCommit.trade.id,
    )!;
    expect(putItemBefore.isResolvedForToday).toBe(false);

    // Entering ONLY Underlying Mark leaves Long Put still unresolved (requires both Marks)
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV',
      sessionDate: '2026-11-12',
      price: '76.50',
      intent: 'Initial',
    });
    const partialReview = await h.dailyReview.open('2026-11-12');
    const putItemPartial = partialReview.trades.find((t) => t.tradeId === c1.postCommit.trade.id)!;
    expect(putItemPartial.isResolvedForToday).toBe(false);

    // Entering Option Mark resolves both & calculates intrinsic-at-expiration note
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV261120P00080000',
      sessionDate: '2026-11-12',
      price: '5.20',
      intent: 'Initial',
    });
    const readyReview = await h.dailyReview.open('2026-11-12');
    const putItemReady = readyReview.trades.find((t) => t.tradeId === c1.postCommit.trade.id)!;
    expect(putItemReady.isResolvedForToday).toBe(true);
    expect(putItemReady.standing.kind).toBe('AtTarget');
    expect(putItemReady.evaluation.availability).toBe('Available');
    if (putItemReady.evaluation.availability === 'Available') {
      // At Target $5.00, M_o = $5.20 -> open P&L = (5.20 - 2.11)*300 = +$927.00
      expect(putItemReady.evaluation.combinedPnl).toEqual(fromDecimalString('927.00'));
      expect(putItemReady.evaluation.expirationSessionsLeft).toBe(6);
      // Intrinsic of 80 Put at CORV=$76.50 is $3.50 -> exp P&L = (3.50 - 2.11)*300 = +$417.00
      expect(putItemReady.evaluation.expirationPnlAtUnderlyingDisplay).toBe('+$417.00');
    }
  });

  it('surfaces Settlement Due on expirationDate, keeps completionState Incomplete, and rejects SaveTradeAction with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-19T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '3',
      intendedEntryPrice: '2.11',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.05',
      optionTargetPrice: '5.00',
      economicTime: '2026-11-19T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Breakdown',
        invalidation: 'Stop',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = conf.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-19T15:05:00.000Z',
      executions: [
        { side: 'Buy', quantity: '3', fillPrice: '2.11', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    // Advance to Mon Nov 23 (past Fri Nov 20 expiration)
    h.clock.setIso('2026-11-23T22:00:00.000Z');
    const dueReview = await h.dailyReview.open('2026-11-23');
    expect(dueReview.completionState).toBe('Incomplete');
    expect(dueReview.marks).toEqual([]);
    const item = dueReview.trades.find((t) => t.tradeId === tradeId)!;
    expect(item.evaluation.availability).toBe('SettlementDue');
    expect(item.settlementDue).not.toBeNull();
    expect(item.settlementDue?.expiredPast).toBe(true);

    const beforeSave = await snapshotAllStores(h.persistence);
    const rejected = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      tradeId,
      reviewDate: '2026-11-23',
      action: 'Hold',
      reason: 'Trying to hold past expiration',
      expectedSnapshot: dueReview.expectedSnapshot,
    });
    expect(rejected.status).toBe('Rejected');
    if (rejected.status === 'Rejected') {
      expect(rejected.message).toContain('Settlement Due');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeSave);
  });

  it('preserves PlannedLegTerms deviation and SettlementDue on expirationDate in Daily Review (omitting expired Marks)', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '1',
      intendedEntryPrice: '2.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.00',
      optionTargetPrice: '4.00',
      economicTime: '2026-11-18T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Leg override check',
        invalidation: 'Stop',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = conf.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-18T15:00:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '1',
          fillPrice: '1.50',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'CORV',
            expirationDate: '2026-11-20',
            strike: { num: '75', den: '1' },
            right: 'Put',
            multiplier: 100,
            occKey: 'CORV261120P00075000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });

    h.clock.setIso('2026-11-20T22:00:00.000Z');
    const expDay = await h.dailyReview.open('2026-11-20');
    expect(expDay.marks).toEqual([]);
    const item = expDay.trades.find((t) => t.tradeId === tradeId)!;
    expect(item.evaluation.availability).toBe('SettlementDue');
    expect(item.activeOptionContract?.occKey).toBe('CORV261120P00075000');
    expect(item.derived.deviations.some((d) => d.kind === 'PlannedLegTerms')).toBe(true);
  });

  it('resolves synchronized priorContext in DailyReview.open when an intermediate prior session has only Underlying Mark', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '2.50',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.00',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Sync prior mark check',
        invalidation: 'Stop',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = conf.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:10:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '2.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    // Day 1 (Nov 12): both Marks
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV',
      sessionDate: '2026-11-12',
      price: '78.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV261120P00080000',
      sessionDate: '2026-11-12',
      price: '4.00',
      intent: 'Initial',
    });

    // Day 2 (Nov 13): only Underlying Mark
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV',
      sessionDate: '2026-11-13',
      price: '79.00',
      intent: 'Initial',
    });

    // Day 3 (Nov 16): missing today's Marks -> priorContext matches synchronized Nov 12 pair
    const nov16 = await h.dailyReview.open('2026-11-16');
    const item = nov16.trades.find((t) => t.tradeId === tradeId)!;
    expect(item.evaluation.availability).toBe('Unavailable');
    if (item.evaluation.availability === 'Unavailable') {
      expect(item.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-12');
      expect(item.evaluation.priorContext?.evaluation.combinedPnlDisplay).toBe('+$300.00');
    }
  });

  it('surfaces PastStop standing and enforces OV-02 Stop Plan Check when Underlying crosses Stop while Option Mark is unavailable', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '2.50',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.00',
      underlyingStopPrice: '85.00',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Partial breach OV-02',
        invalidation: 'Stop above 85',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = conf.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:10:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '2.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    // Underlying breaches $85.00 Stop at $86.00; Option Mark is acknowledged unavailable
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV',
      sessionDate: '2026-11-12',
      price: '86.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: 'CORV261120P00080000',
      sessionDate: '2026-11-12',
      reason: 'No bid/ask quote.',
    });

    const opened = await h.dailyReview.open('2026-11-12');
    const item = opened.trades.find((t) => t.tradeId === tradeId)!;
    expect(item.standing.kind).toBe('PastStop');
    expect(item.planCheck.exitFollowsPlan).toBe(true);

    // Trying to Hold without a reason while Stop is breached must be Rejected by OV-02
    const rejected = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-12',
      tradeId,
      action: 'Hold',
      reason: '  ',
      conviction: 3,
      expectedSnapshot: opened.expectedSnapshot,
    });
    expect(rejected.status).toBe('Rejected');
    if (rejected.status === 'Rejected') {
      expect(rejected.message).toBe('Say why you are holding past your Plan line.');
    }
  });

  describe('D9R-06 Coordinator parity via deep TradeAnalysis seams', () => {
    it('includes post-expiration weekend closing execution session date in DailyReview closed-card Replay identically to TradeViews.replayTrade (fixes drift #3)', async () => {
      const h = await createTestJournalHarness('2026-11-23T22:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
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
          thesis: 'Post-expiration weekend settlement replay parity',
          invalidation: 'Stop',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
      const tradeId = conf.postCommit.trade.id;

      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-19T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '1', fillPrice: '3.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 2,
        economicTime: '2026-11-21T15:00:00.000Z', // Saturday settlement after Friday Nov 20 expiry
        executions: [
          { side: 'Sell', quantity: '1', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        closeReasonId: h.closeReasonIds.timeBasedExit,
        reflection: { kind: 'Defer' },
      });

      const [review, viewsReplay] = await Promise.all([
        h.dailyReview.open('2026-11-23'),
        h.views.replayTrade(tradeId),
      ]);
      const closedCard = review.closedTrades.find((c) => c.tradeId === tradeId);
      expect(closedCard?.replay).not.toBeNull();
      expect(viewsReplay.status).toBe('Ready');
      if (closedCard?.replay && viewsReplay.status === 'Ready') {
        expect(closedCard.replay.sessions.map((s) => s.sessionDate)).toContain('2026-11-21');
        expect(closedCard.replay).toEqual(viewsReplay.view.replay);
      }
    });

    it('keeps open-card evaluation and save-time Stop Plan Check consistent across DailyReview.open, DailyReview.save, TradeViews.browseTrades, and TradeViews.getTradeDetail', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '2',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Parity check across coordinators',
          invalidation: 'Stop',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
      const tradeId = conf.postCommit.trade.id;

      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '2', fillPrice: '5.00', fee: '2.00', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-12',
        price: '148.00',
        intent: 'Initial',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA261218C00150000',
        sessionDate: '2026-11-12',
        price: '2.25',
        intent: 'Initial',
      });

      const [review, browse, detail] = await Promise.all([
        h.dailyReview.open('2026-11-12'),
        h.views.browseTrades(),
        h.views.getTradeDetail(tradeId),
      ]);

      const reviewItem = review.trades.find((t) => t.tradeId === tradeId)!;
      const browseItem = browse.items.find((i) => i.id === tradeId)!;

      expect(reviewItem.evaluation).toEqual(browseItem.evaluation);
      expect(detail?.evaluation).toEqual(browseItem.evaluation);

      // Save without reason while PastStop must reject identically to open view's PastStop check
      const rejected = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-12',
        tradeId,
        action: 'Hold',
        reason: '',
        expectedSnapshot: review.expectedSnapshot,
      });
      expect(rejected).toEqual({
        status: 'Rejected',
        message: 'Say why you are holding past your Plan line.',
      });
    });

    it('supplies identical reasonRequirementByAction messages on DailyReview.open as DailyReview.save enforces for staleExit Hold, PastStop Hold, and LeavingPlan Exit', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      // Trade 1: PastStop on Day 1, then staleExit on Day 2
      const t1 = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '2',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'PastStop and staleExit check',
          invalidation: 'Stop',
        },
      });
      // Trade 2: Inside lines on Day 1 (Hold ok without reason, Exit requires leaving-plan reason)
      const t2 = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'AAPL',
        quantity: '1',
        intendedEntryPrice: '4.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '220',
        optionStopPrice: '2.00',
        optionTargetPrice: '8.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Inside check',
          invalidation: 'Stop',
        },
      });
      if (t1.status !== 'Confirmed' || t2.status !== 'Confirmed') {
        throw new Error('expected Confirmed');
      }
      const nvdaId = t1.postCommit.trade.id;
      const aaplId = t2.postCommit.trade.id;

      await h.workflows.recordPositionChange({
        tradeId: nvdaId,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '2', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      await h.workflows.recordPositionChange({
        tradeId: aaplId,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '1', fillPrice: '4.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });

      for (const [symbol, price] of [
        ['NVDA', '145.00'],
        ['NVDA261218C00150000', '2.00'], // PastStop
        ['AAPL', '221.00'],
        ['AAPL261218C00220000', '4.20'], // Inside
      ] as const) {
        await h.marketData.save({
          kind: 'SaveManualMark',
          symbol,
          sessionDate: '2026-11-12',
          price,
          intent: 'Initial',
        });
      }

      const day1Open = await h.dailyReview.open('2026-11-12');
      const nvdaDay1 = day1Open.trades.find((t) => t.tradeId === nvdaId)!;
      const aaplDay1 = day1Open.trades.find((t) => t.tradeId === aaplId)!;

      // PastStop Hold requires exact message; Exit does not
      expect(nvdaDay1.reasonRequirementByAction).toEqual({
        Hold: 'Say why you are holding past your Plan line.',
        Exit: null,
      });
      // Inside Exit requires leaving-plan reason; Hold does not
      expect(aaplDay1.reasonRequirementByAction.Hold).toBeNull();
      expect(aaplDay1.reasonRequirementByAction.Exit).toBe(aaplDay1.planCheck.reasonIfLeaving);

      const rejAaplExit = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-12',
        tradeId: aaplId,
        action: 'Exit',
        reason: '',
        expectedSnapshot: day1Open.expectedSnapshot,
      });
      expect(rejAaplExit).toEqual({
        status: 'Rejected',
        message: aaplDay1.reasonRequirementByAction.Exit,
      });

      // Save Exit on NVDA Day 1 without filling -> Day 2 has staleExit
      const saveNvdaExit = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-12',
        tradeId: nvdaId,
        action: 'Exit',
        reason: '',
        expectedSnapshot: day1Open.expectedSnapshot,
      });
      expect(saveNvdaExit.status).toBe('Saved');

      h.clock.setIso('2026-11-13T22:00:00.000Z');
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-13',
        price: '149.00',
        intent: 'Initial',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA261218C00150000',
        sessionDate: '2026-11-13',
        price: '4.50', // Inside on Day 2, but staleExit from Day 1
        intent: 'Initial',
      });

      const day2Open = await h.dailyReview.open('2026-11-13');
      const nvdaDay2 = day2Open.trades.find((t) => t.tradeId === nvdaId)!;
      expect(nvdaDay2.staleExit).not.toBeNull();
      expect(nvdaDay2.reasonRequirementByAction).toEqual({
        Hold: 'Say what happened and why.',
        Exit: 'Say what happened and why.',
      });

      const rejStaleHold = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-13',
        tradeId: nvdaId,
        action: 'Hold',
        reason: '   ',
        expectedSnapshot: day2Open.expectedSnapshot,
      });
      expect(rejStaleHold).toEqual({
        status: 'Rejected',
        message: 'Say what happened and why.',
      });
    });

    it('D9R-17 executes DailyReview.save Hold/Exit and CloseReview settlement across TradeRecord & Journal seams inside one transaction', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      const dtrStageSpy = vi.spyOn(h.journal, 'stageDailyReviewOutcomeInTx');
      const stopDevSpy = vi.spyOn(h.tradeRecord, 'stageStopDisciplineDeviationsInTx');
      const settleDebtSpy = vi.spyOn(h.journal, 'stageDebtResolutionOrDeclineInTx');

      const openTrade = await h.openLongStock({
        symbol: 'NVDA',
        entry: '140.00',
        stop: '132.00',
        target: '160.00',
        economicTime: '2026-11-12T15:00:00.000Z',
        fillPrice: '140.00',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-12',
        price: '142.00',
        intent: 'Initial',
      });

      const rev12 = await h.dailyReview.open('2026-11-12');
      dtrStageSpy.mockClear();
      stopDevSpy.mockClear();
      const saveAction = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-12',
        tradeId: openTrade.tradeId,
        action: 'Hold',
        expectedSnapshot: rev12.expectedSnapshot,
      });
      expect(saveAction.status).toBe('Saved');
      expect(dtrStageSpy).toHaveBeenCalledTimes(1);
      expect(stopDevSpy).toHaveBeenCalledTimes(1);

      h.clock.setIso('2026-11-13T22:00:00.000Z');
      await h.closeLongStock({
        tradeId: openTrade.tradeId,
        expectedFactRevision: openTrade.factRevision,
        economicTime: '2026-11-13T15:00:00.000Z',
        fillPrice: '160.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });
      h.clock.setIso('2026-11-16T22:00:00.000Z');
      const rev16 = await h.dailyReview.open('2026-11-16');
      const crDebt = rev16.dueDebt.find((d) => d.debt.tradeId === openTrade.tradeId);
      expect(crDebt).toBeDefined();
      settleDebtSpy.mockClear();
      const saveCr = await h.dailyReview.save({
        kind: 'ResolveReviewDebt',
        debtId: crDebt!.debt.id,
        reviewDate: '2026-11-16',
        mode: 'CompleteCloseReview',
        takeAgain: 'Yes, as planned',
        workedAndNot: 'Hit target cleanly',
        keyLesson: 'Let winners reach target.',
        expectedSnapshot: rev16.expectedSnapshot,
      });
      expect(saveCr.status).toBe('Saved');
      expect(settleDebtSpy).toHaveBeenCalledTimes(1);
    });

    it('D9R-17 fails cleanly with RuntimeNotWritable and unchanged state via snapshotAllStores during DailyReview.save', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      const openTrade = await h.openLongStock({
        symbol: 'AAPL',
        entry: '220.00',
        stop: '210.00',
        target: '240.00',
        economicTime: '2026-11-12T15:00:00.000Z',
        fillPrice: '220.00',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'AAPL',
        sessionDate: '2026-11-12',
        price: '222.00',
        intent: 'Initial',
      });

      const rev12 = await h.dailyReview.open('2026-11-12');
      const before = await snapshotAllStores(h.persistence);
      h.setWritable(false);
      const blocked = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-12',
        tradeId: openTrade.tradeId,
        action: 'Hold',
        expectedSnapshot: rev12.expectedSnapshot,
      });

      expect(blocked.status).toBe('RuntimeNotWritable');
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    });

    it('D9R-20 routes DailyReview.save ResolveReviewDebt through Journal.loadDebtByIdInTx and TradeRecord.loadTradeBundleInTx', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      const openTrade = await h.openLongStock({
        symbol: 'AAPL',
        entry: '220.00',
        stop: '210.00',
        target: '240.00',
        economicTime: '2026-11-12T15:00:00.000Z',
        fillPrice: '220.00',
      });
      h.clock.setIso('2026-11-13T22:00:00.000Z');
      await h.closeLongStock({
        tradeId: openTrade.tradeId,
        expectedFactRevision: openTrade.factRevision,
        economicTime: '2026-11-13T15:00:00.000Z',
        fillPrice: '240.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });
      h.clock.setIso('2026-11-16T22:00:00.000Z');
      const rev16 = await h.dailyReview.open('2026-11-16');
      const debtItem = rev16.dueDebt.find((d) => d.debt.tradeId === openTrade.tradeId);
      expect(debtItem).toBeDefined();

      const debtSpy = vi.spyOn(h.journal, 'loadDebtByIdInTx');
      const bundleSpy = vi.spyOn(h.tradeRecord, 'loadTradeBundleInTx');
      try {
        const res = await h.dailyReview.save({
          kind: 'ResolveReviewDebt',
          debtId: debtItem!.debt.id,
          reviewDate: '2026-11-16',
          mode: 'Decline',
          declineReason: 'Verified via open dueDebt',
          expectedSnapshot: rev16.expectedSnapshot,
        });
        expect(res.status).toBe('Saved');
        expect(debtSpy).toHaveBeenCalledTimes(1);
        expect(bundleSpy).toHaveBeenCalledTimes(1);
      } finally {
        debtSpy.mockRestore();
        bundleSpy.mockRestore();
      }
    });

    it('keeps completionState Incomplete when >20 prior trading sessions are missing Marks even if all displayed skippedSessions are resolved', async () => {
      const h = await createTestJournalHarness('2026-11-30T22:00:00.000Z');
      // Open a trade on Oct 15 (more than 20 NYSE trading days before Nov 30)
      const openTrade = await h.openLongStock({
        symbol: 'AAPL',
        entry: '220.00',
        stop: '210.00',
        target: '240.00',
        economicTime: '2026-10-15T15:00:00.000Z',
        fillPrice: '220.00',
      });
      await h.workflows.recordPositionChange({
        tradeId: openTrade.tradeId,
        expectedFactRevision: openTrade.factRevision,
        economicTime: '2026-10-15T16:00:00.000Z',
        executions: [],
        reflection: { kind: 'Decline', reason: 'Init' },
      }).catch(() => undefined);

      const initialView = await h.dailyReview.open('2026-11-30');
      expect(initialView.skippedSessions).toHaveLength(20);

      // Save marks ONLY for the 20 visible skippedSessions + today Nov 30 (leaving older Oct sessions unmarked)
      const entries = [
        ...initialView.skippedSessions.map((sk) => ({
          symbol: 'AAPL',
          sessionDate: sk.date,
          price: '221.00',
          intent: 'Initial' as const,
        })),
        { symbol: 'AAPL', sessionDate: '2026-11-30', price: '222.00', intent: 'Initial' as const },
      ];
      await h.marketData.save({ kind: 'SaveManualMarkBatch', entries });

      const after20View = await h.dailyReview.open('2026-11-30');
      await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-30',
        tradeId: openTrade.tradeId,
        action: 'Hold',
        expectedSnapshot: after20View.expectedSnapshot,
      });

      const finalView = await h.dailyReview.open('2026-11-30');
      expect(finalView.skippedSessions.length).toBeGreaterThan(0);
      expect(finalView.completionState).toBe('Incomplete');
    });

    it('reports CompleteWithUnavailableMarks when >20 prior trading sessions include an older unavailable acknowledgment outside skippedSessions', async () => {
      const h = await createTestJournalHarness('2026-11-30T22:00:00.000Z');
      const openTrade = await h.openLongStock({
        symbol: 'AAPL',
        entry: '220.00',
        stop: '210.00',
        target: '240.00',
        economicTime: '2026-10-15T15:00:00.000Z',
        fillPrice: '220.00',
      });

      const initialView = await h.dailyReview.open('2026-11-30');
      expect(initialView.skippedSessions).toHaveLength(20);
      const windowSet = new Set(initialView.skippedSessions.map((sk) => sk.date));

      // Ack an older Oct session outside the 20-session window
      const ackRes = await h.marketData.save({
        kind: 'AssertUnavailable',
        symbol: 'AAPL',
        sessionDate: '2026-10-15',
      });
      expect(ackRes.status).toBe('Saved');

      // Fill Marks for remaining older sessions and all 20 window sessions + today
      const oldestWindowDate = initialView.skippedSessions[0]!.date;
      const olderMissing = [
        '2026-10-16', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22',
        '2026-10-23', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29',
        '2026-10-30',
      ].filter((d) => !windowSet.has(d) && d < oldestWindowDate);
      const entries = [
        ...olderMissing.map((d) => ({
          symbol: 'AAPL',
          sessionDate: d,
          price: '221.00',
          intent: 'Initial' as const,
        })),
        ...initialView.skippedSessions.map((sk) => ({
          symbol: 'AAPL',
          sessionDate: sk.date,
          price: '221.00',
          intent: 'Initial' as const,
        })),
        { symbol: 'AAPL', sessionDate: '2026-11-30', price: '222.00', intent: 'Initial' as const },
      ];
      await h.marketData.save({ kind: 'SaveManualMarkBatch', entries });

      const readyView = await h.dailyReview.open('2026-11-30');
      await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-30',
        tradeId: openTrade.tradeId,
        action: 'Hold',
        expectedSnapshot: readyView.expectedSnapshot,
      });

      const finalView = await h.dailyReview.open('2026-11-30');
      expect(finalView.skippedSessions).toEqual([]);
      expect(finalView.completionState).toBe('CompleteWithUnavailableMarks');
    });
  });
});
