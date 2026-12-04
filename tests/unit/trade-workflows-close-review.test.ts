import { describe, expect, it } from 'vitest';
import {
  CLOSE_REVIEW_DEF_ID,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
} from '../../src/journal/journal';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { buildTradePlanVsActual } from '../../src/trade-analysis/plan-vs-actual';
import { makeExecution, makeLongStockPlan, makeMark, makeTradeRow, ser } from '../helpers/builders';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

describe('TradeWorkflows.recordPositionChange Close Review obligation & PlanVsActual seam', () => {
  it('atomically creates an Outstanding Close Review obligation due next Review alongside Defer PCR on terminal close', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '164.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });

    const closed = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: factRevision,
      economicTime: '2026-11-18T19:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '164.00', fee: '1.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(closed.status).toBe('Recorded');
    if (closed.status !== 'Recorded') return;

    const crDebt = closed.postCommit.closeReviewDebt;
    expect(crDebt).toBeDefined();
    expect(crDebt?.entryTypeId).toBe(CLOSE_REVIEW_TYPE_ID);
    expect(crDebt?.source).toBe('TradeClose');
    expect(crDebt?.origin).toEqual({
      kind: 'TradeClose',
      tradeId,
      positionChangeId: closed.postCommit.positionChange.id,
    });
    expect(crDebt?.obligationKey).toBe(closeReviewObligationKey(tradeId));
    expect(crDebt?.dueSessionDate).toBe('2026-11-19');
    expect(crDebt?.status).toBe('Outstanding');
    expect(crDebt?.definitionSnapshot.id).toBe(CLOSE_REVIEW_DEF_ID);

    const allDebt = await h.persistence.runReadTransaction(['journal_debt'], (tx) =>
      tx.getAllByIndex('journal_debt', 'by_trade', tradeId),
    );
    expect(allDebt).toHaveLength(2);
    expect(allDebt.map((d) => d.entryTypeId).sort()).toEqual([
      CLOSE_REVIEW_TYPE_ID,
      POSITION_CHANGE_REFLECTION_TYPE_ID,
    ]);
  });

  it('creates separate Close Review debt even when Position Change Reflection is Completed or Declined on close (AC-POS-004)', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const a = await h.openLongStock({
      symbol: 'COMP',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });
    const compRes = await h.workflows.recordPositionChange({
      tradeId: a.tradeId,
      expectedFactRevision: a.factRevision,
      economicTime: '2026-11-18T19:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '56.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: {
        kind: 'Complete',
        definitionId: h.pcDefId,
        definitionRevision: h.pcDefRev,
        decisionMode: 'As Planned',
        primaryEmotion: 'Calm',
        decisionConfidence: 5,
      },
    });
    expect(compRes.status).toBe('Recorded');
    if (compRes.status !== 'Recorded') return;
    expect(compRes.postCommit.journalOutcome.kind).toBe('Entry');
    expect(compRes.postCommit.closeReviewDebt?.obligationKey).toBe(closeReviewObligationKey(a.tradeId));

    const b = await h.openLongStock({
      symbol: 'DECL',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });
    const declRes = await h.workflows.recordPositionChange({
      tradeId: b.tradeId,
      expectedFactRevision: b.factRevision,
      economicTime: '2026-11-18T19:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '47.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.stopTriggered,
      reflection: { kind: 'Decline', reason: 'Quick stop' },
    });
    expect(declRes.status).toBe('Recorded');
    if (declRes.status !== 'Recorded') return;
    expect(declRes.postCommit.journalOutcome.kind).toBe('Decline');
    expect(declRes.postCommit.closeReviewDebt?.status).toBe('Outstanding');
  });

  it('does NOT emit Close Review debt on a partial exit leaving shares open', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'PART',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });

    const partial = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: factRevision,
      economicTime: '2026-11-18T18:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '40', fillPrice: '53.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(partial.status).toBe('Recorded');
    if (partial.status !== 'Recorded') return;
    expect(partial.postCommit.closeReviewDebt).toBeUndefined();

    const crDebt = await h.persistence.runReadTransaction(['journal_debt'], (tx) =>
      tx.getAllByIndex('journal_debt', 'by_obligation_key', closeReviewObligationKey(tradeId)),
    );
    expect(crDebt).toEqual([]);
  });

  it.each([
    {
      label: 'Friday close schedules Monday dueSessionDate',
      closeIso: '2026-11-20T19:00:00.000Z',
      expectedDue: '2026-11-23',
    },
    {
      label: 'Pre-Thanksgiving close skips Thursday holiday to Friday',
      closeIso: '2026-11-25T19:00:00.000Z',
      expectedDue: '2026-11-27',
    },
  ])('computes US trading calendar dueSessionDate across non-trading boundaries: $label', async ({ closeIso, expectedDue }) => {
    const h = await createTestJournalHarness(closeIso);
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'CALN',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: closeIso.replace('19:00:00', '15:00:00'),
    });

    const res = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: factRevision,
      economicTime: closeIso,
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '56.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Decline' },
    });
    expect(res.status).toBe('Recorded');
    if (res.status !== 'Recorded') return;
    expect(res.postCommit.closeReviewDebt?.dueSessionDate).toBe(expectedDue);
  });

  it('rejects closing transition cleanly with zero DB mutations when Close Review definition is absent', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'NDEF',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });

    await h.persistence.runWriteTransaction(['journal_definitions'], (tx) => {
      tx.delete('journal_definitions', CLOSE_REVIEW_DEF_ID);
    });

    const before = await snapshotAllStores(h.persistence);
    const res = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: factRevision,
      economicTime: '2026-11-18T19:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '56.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Decline' },
    });
    expect(res).toEqual({
      status: 'Rejected',
      errors: [
        {
          field: 'closeReview',
          message: 'Close Review form definition is missing; cannot schedule Close Review obligation.',
        },
      ],
    });
    const after = await snapshotAllStores(h.persistence);
    expect(after).toEqual(before);
  });

  it('rolls back trade, execution, lot-match, and reflection writes atomically when Close Review debt write hits unique obligationKey ConstraintError', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'ATOM',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });

    await h.persistence.runWriteTransaction(['journal_debt', 'journal_definitions'], async (tx) => {
      const closeDef = await tx.get('journal_definitions', CLOSE_REVIEW_DEF_ID);
      if (!closeDef) throw new Error('missing Close Review definition');
      tx.put('journal_debt', {
        id: 'debt-preexisting-collision',
        tradeId,
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        definitionSnapshot: closeDef,
        source: 'TradeClose',
        origin: { kind: 'TradeClose', tradeId, positionChangeId: 'pc-collide' },
        obligationKey: closeReviewObligationKey(tradeId),
        dueSessionDate: '2026-11-19',
        status: 'Outstanding',
        createdAt: '2026-11-18T16:00:00.000Z',
      });
    });

    const before = await snapshotAllStores(h.persistence);
    await expect(
      h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: factRevision,
        economicTime: '2026-11-18T19:00:00.000Z',
        executions: [
          { side: 'Sell', quantity: '100', fillPrice: '56.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
        ],
        closeReasonId: h.closeReasonIds.targetReached,
        reflection: { kind: 'Decline' },
      }),
    ).rejects.toThrow();

    const after = await snapshotAllStores(h.persistence);
    expect(after).toEqual(before);
  });

  it('rejects closing mutation with RuntimeNotWritable and zero DB writes when gate blocks', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const { tradeId, factRevision } = await h.openLongStock({
      symbol: 'LOCK',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });

    const before = await snapshotAllStores(h.persistence);
    h.setWritable(false);
    const res = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: factRevision,
      economicTime: '2026-11-18T19:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '100', fillPrice: '56.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(res.status).toBe('RuntimeNotWritable');
    h.setWritable(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('builds deterministic PlanVsActualSummary via shared helper matching stop/target breach dates', () => {
    const plan = makeLongStockPlan({
      intendedEntryPrice: '50.00',
      stopPrice: '47.00',
      targetPrice: '56.00',
      plannedQuantity: '100',
    });
    const trade = makeTradeRow({
      id: 'trd-pva',
      symbol: 'AXIO',
      lifecycleState: 'Closed',
      intendedEntryPrice: plan.intendedEntryPrice,
      stopPrice: plan.stopPrice,
      targetPrice: plan.targetPrice,
      plannedQuantity: plan.plannedQuantity,
      baseline: {
        riskPerShare: ser('3.00'),
        rewardPerShare: ser('6.00'),
        originalPlannedRisk: ser('300.00'),
        originalPlannedReward: ser('600.00'),
        plannedRewardToRisk: ser('2'),
        originalPlannedRiskDisplay: '$300.00',
        originalPlannedRewardDisplay: '$600.00',
        plannedRewardToRiskDisplay: '2.00R',
      },
      terminalDisposition: 'Closed via sale of 100 shares',
    });
    const execs = [
      makeExecution({ id: 'b1', side: 'Buy', quantity: '100', fillPrice: '50.00', economicTime: '2026-11-02T15:00:00.000Z' }),
      makeExecution({ id: 's1', side: 'Sell', quantity: '100', fillPrice: '56.00', economicTime: '2026-11-04T19:00:00.000Z', recordedSequence: 3 }),
    ];
    const marks = [
      makeMark({ symbol: 'AXIO', sessionDate: '2026-11-03', price: '46.50', effective: true }),
      makeMark({ symbol: 'AXIO', sessionDate: '2026-11-04', price: '56.00', effective: true }),
    ];

    const summary = buildTradePlanVsActual({
      trade,
      sortedExecutions: execs,
      symMarks: marks,
      entrySessionDate: '2026-11-02',
      closedSessionDate: '2026-11-04',
      realizedPnlDisplay: '+$600.00',
      realizedRDisplay: '+2.00R',
      realizedPnlPositive: true,
      averageEntryPriceDisplay: '$50.00',
      derivedOptionDispositionDisplay: null,
      calendar: nyseSessionCalendar,
    });

    expect(summary).toEqual({
      plannedEntrySummary: '100 shares at $50.00',
      actualEntrySummary: 'Bought 100 at $50.00 (Mon, Nov 2)',
      plannedStopDisplay: '$47.00',
      plannedTargetDisplay: '$56.00',
      stopFirstReachedShort: 'Tue, Nov 3',
      targetFirstReachedShort: 'Wed, Nov 4',
      exitSummary: 'Sold 100 at $56.00 (Wed, Nov 4)',
      plannedResultSummary: '+$600.00 · +2.00R',
      actualResultSummary: '+$600.00 · +2.00R',
      actualResultPositive: true,
    });
  });
});
