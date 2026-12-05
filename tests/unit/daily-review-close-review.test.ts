import { describe, expect, it } from 'vitest';
import {
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
} from '../../src/journal/journal';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

async function setupClosedTrade(opts: { closeIso?: string; symbol?: string; fillPrice?: string } = {}) {
  const closeIso = opts.closeIso ?? '2026-11-18T19:00:00.000Z';
  const entryIso = closeIso.replace('19:00:00', '15:00:00');
  const h = await createTestJournalHarness(closeIso);
  const { tradeId, factRevision } = await h.openLongStock({
    symbol: opts.symbol ?? 'NVDA',
    entry: '140.00',
    stop: '132.00',
    target: '164.00',
    economicTime: entryIso,
  });
  await h.marketData.save({
    kind: 'SaveManualMark',
    symbol: opts.symbol ?? 'NVDA',
    sessionDate: closeIso.slice(0, 10),
    price: opts.fillPrice ?? '164.00',
    intent: 'Initial',
  });
  await h.closeLongStock({
    tradeId,
    expectedFactRevision: factRevision,
    economicTime: closeIso,
    fillPrice: opts.fillPrice ?? '164.00',
    closeReasonId: h.closeReasonIds.targetReached,
  });
  return { h, tradeId };
}

describe('DailyReview D8 Guided Close Review lifecycle seam', () => {
  it('keeps same-day Close Review optional (isDue: false, review Complete) while scheduling dueSessionDate on next trading day', async () => {
    const { h, tradeId } = await setupClosedTrade();
    const nov18 = await h.dailyReview.open('2026-11-18');

    expect(nov18.completionState).toBe('Complete');
    expect(nov18.dueDebt).toHaveLength(0);
    expect(nov18.closedTrades).toHaveLength(1);
    const closed = nov18.closedTrades[0]!;
    expect(closed.tradeId).toBe(tradeId);
    expect(closed.closeReview.kind).toBe('Owed');
    if (closed.closeReview.kind !== 'Owed') return;
    expect(closed.closeReview.isDue).toBe(false);
    expect(closed.closeReview.dueSessionDate).toBe('2026-11-19');
    expect(nov18.expectedSnapshot.optionalCloseReviewDebtIds).toEqual([closed.closeReview.debtId]);
    expect(nov18.daySummary.tomorrowItems).toContain(
      "NVDA's Close Review is due in the next Review.",
    );
    expect(closed.planVsActual?.actualResultSummary).toBe('+$2,400.00 · +3.00R');
  });

  it('schedules Friday closure dueSessionDate on Monday and blocks completion only on Monday', async () => {
    const { h } = await setupClosedTrade({ closeIso: '2026-11-20T19:00:00.000Z' });
    const fri = await h.dailyReview.open('2026-11-20');
    expect(fri.completionState).toBe('Complete');
    expect(fri.closedTrades[0]?.closeReview).toMatchObject({
      kind: 'Owed',
      isDue: false,
      dueSessionDate: '2026-11-23',
    });

    h.clock.setIso('2026-11-23T22:00:00.000Z');
    const mon = await h.dailyReview.open('2026-11-23');
    expect(mon.completionState).toBe('Incomplete');
    expect(mon.closedTrades[0]?.closeReview).toMatchObject({
      kind: 'Owed',
      isDue: true,
      dueSessionDate: '2026-11-23',
    });
  });

  it('blocks Review completion on dueSessionDate (isDue: true) until Close Review is Saved, then becomes Complete', async () => {
    const { h, tradeId } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19Before = await h.dailyReview.open('2026-11-19');

    expect(nov19Before.completionState).toBe('Incomplete');
    expect(nov19Before.dueDebt).toHaveLength(1);
    expect(nov19Before.dueDebt[0]?.debt.entryTypeId).toBe(CLOSE_REVIEW_TYPE_ID);
    expect(nov19Before.dueDebt[0]?.symbol).toBe('NVDA');
    const closedBefore = nov19Before.closedTrades[0]!;
    expect(closedBefore.closeReview.kind).toBe('Owed');
    if (closedBefore.closeReview.kind !== 'Owed') return;
    expect(closedBefore.closeReview.isDue).toBe(true);

    const saved = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: closedBefore.closeReview.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      workedAndNot: 'Base breakout held cleanly.',
      keyLesson: 'Let winners reach full 3R target.',
      expectedSnapshot: nov19Before.expectedSnapshot,
    });
    expect(saved.status).toBe('Saved');

    const nov19After = await h.dailyReview.open('2026-11-19');
    expect(nov19After.completionState).toBe('Complete');
    expect(nov19After.dueDebt).toHaveLength(0);
    expect(nov19After.closedTrades[0]?.closeReview).toMatchObject({
      kind: 'Saved',
      takeAgain: 'Yes, as planned',
      workedAndNot: 'Base breakout held cleanly.',
      keyLesson: 'Let winners reach full 3R target.',
    });

    const entries = await h.journal.query({ tradeId, entryTypeId: CLOSE_REVIEW_TYPE_ID });
    expect(entries.items).toHaveLength(1);
    expect(entries.items[0]?.source).toBe('TradeClose');
    expect(entries.items[0]?.obligationKey).toBe(closeReviewObligationKey(tradeId));
  });

  it('allows resolving or declining a Close Review early on closedSessionDate via optionalCloseReviewDebtIds', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-18T22:00:00.000Z');
    const nov18 = await h.dailyReview.open('2026-11-18');
    expect(nov18.dueDebt).toHaveLength(0);
    const cr = nov18.closedTrades[0]?.closeReview;
    if (cr?.kind !== 'Owed') throw new Error('expected owed Close Review');
    expect(nov18.expectedSnapshot.optionalCloseReviewDebtIds).toContain(cr.debtId);

    const declined = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-18',
      mode: 'Decline',
      declineReason: 'Textbook routine exit; no additional insight.',
      expectedSnapshot: nov18.expectedSnapshot,
    });
    expect(declined.status).toBe('Saved');
    if (declined.status === 'Saved') {
      expect(declined.view?.closedTrades[0]?.closeReview).toMatchObject({
        kind: 'Declined',
        reason: 'Textbook routine exit; no additional insight.',
      });
      expect(declined.view).toEqual(
        await h.dailyReview.open('2026-11-18', { autoRecover: false }),
      );
    }

    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    expect(nov19.completionState).toBe('Complete');
    expect(nov19.closedTrades).toEqual([]);
    expect(nov19.omittedClosedCount).toBe(1);

    const declines = await h.persistence.runReadTransaction(['journal_declines'], (tx) =>
      tx.getAllByIndex(
        'journal_declines',
        'by_obligation_key',
        closeReviewObligationKey(nov18.closedTrades[0]!.tradeId),
      ),
    );
    expect(declines).toHaveLength(1);
    expect(declines[0]?.source).toBe('TradeClose');
  });

  it('surfaces pre-D8 Closed Trades without Close Review debt on close session as HistoricalNotTracked and omits on later sessions without blocking Review', async () => {
    const { h, tradeId } = await setupClosedTrade();
    await h.persistence.runWriteTransaction(['journal_debt'], async (tx) => {
      const debt = await tx.getAllByIndex('journal_debt', 'by_trade', tradeId);
      for (const d of debt) {
        if (d.entryTypeId === CLOSE_REVIEW_TYPE_ID) {
          tx.delete('journal_debt', d.id);
        }
      }
    });

    const nov18 = await h.dailyReview.open('2026-11-18');
    expect(nov18.completionState).toBe('Complete');
    expect(nov18.closedTrades[0]?.closeReview.kind).toBe('HistoricalNotTracked');

    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    expect(nov19.completionState).toBe('Complete');
    expect(nov19.closedTrades).toEqual([]);
    expect(nov19.omittedClosedCount).toBe(1);
  });

  it('does not include a non-due Position Change Reflection debt in DailyReview.open dueDebt on an earlier date', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const tradeId = await h.createPlannedLongStock({
      symbol: 'AAPL',
      entry: '150.00',
      stop: '145.00',
      target: '165.00',
      economicTime: '2026-11-18T14:30:00.000Z',
    });
    const entry = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-18T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '100', fillPrice: '150.00', fee: '0.00', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    if (entry.status !== 'Recorded' || entry.postCommit.journalOutcome.kind !== 'Debt') {
      throw new Error('expected PCR debt');
    }
    const pcrDebtId = entry.postCommit.journalOutcome.debt.id;
    // Opening Nov 17 Review does NOT include the Nov 18 PCR debt, while Nov 18 includes it
    const nov17 = await h.dailyReview.open('2026-11-17');
    expect(nov17.dueDebt.find((d) => d.debt.id === pcrDebtId)).toBeUndefined();
    const nov18 = await h.dailyReview.open('2026-11-18');
    expect(nov18.dueDebt.map((d) => d.debt.id)).toContain(pcrDebtId);
  });

  it('rejects blank required keyLesson with Write the lesson. and zero DB mutations', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    const cr = nov19.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');
    const before = await snapshotAllStores(h.persistence);

    const blankLesson = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      keyLesson: '   ',
      expectedSnapshot: nov19.expectedSnapshot,
    });
    expect(blankLesson).toEqual({ status: 'Rejected', message: 'Write the lesson.' });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('rejects wrong mode Complete on a Close Review debt with zero DB mutations', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    const cr = nov19.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');
    const before = await snapshotAllStores(h.persistence);

    const wrongMode = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'Complete',
      decisionMode: 'As Planned',
      primaryEmotion: 'Calm',
      confidence: 4,
      expectedSnapshot: nov19.expectedSnapshot,
    });
    expect(wrongMode).toEqual({
      status: 'Rejected',
      message: 'Close Review debt must be completed with Close Review answers or declined.',
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('returns ReviewChanged on stale expectedSnapshot with zero DB mutations', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    const cr = nov19.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');
    const before = await snapshotAllStores(h.persistence);

    const stale = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'No',
      keyLesson: 'Respect volume divergence.',
      expectedSnapshot: { ...nov19.expectedSnapshot, outstandingDebtIds: [] },
    });
    expect(stale.status).toBe('ReviewChanged');
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('blocks saving Close Review under RuntimeNotWritable with zero DB mutations', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    const cr = nov19.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');
    const before = await snapshotAllStores(h.persistence);

    h.setWritable(false);
    const blocked = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'No',
      keyLesson: 'Respect volume divergence.',
      expectedSnapshot: nov19.expectedSnapshot,
    });
    expect(blocked.status).toBe('RuntimeNotWritable');
    h.setWritable(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('returns Conflict on duplicate Close Review resolution enforcing AC-JOUR-005 uniqueness', async () => {
    const { h } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');
    const cr = nov19.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');

    const firstSave = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'No',
      keyLesson: 'Avoid late chasing.',
      expectedSnapshot: nov19.expectedSnapshot,
    });
    expect(firstSave.status).toBe('Saved');

    const dupSave = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'Decline',
      expectedSnapshot: nov19.expectedSnapshot,
    });
    expect(dupSave.status).toBe('Conflict');
  });

  it('completes a Close Review early on closedSessionDate via CompleteCloseReview and transitions state to Saved', async () => {
    const { h, tradeId } = await setupClosedTrade();
    h.clock.setIso('2026-11-18T22:00:00.000Z');
    const nov18 = await h.dailyReview.open('2026-11-18');
    const cr = nov18.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');

    const saved = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-18',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      keyLesson: 'Same-day review captured while fresh.',
      expectedSnapshot: nov18.expectedSnapshot,
    });
    expect(saved.status).toBe('Saved');

    const reopened = await h.dailyReview.open('2026-11-18');
    expect(reopened.closedTrades[0]?.closeReview).toMatchObject({
      kind: 'Saved',
      takeAgain: 'Yes, as planned',
      keyLesson: 'Same-day review captured while fresh.',
    });
    const entries = await h.journal.query({ tradeId, entryTypeId: CLOSE_REVIEW_TYPE_ID });
    expect(entries.items).toHaveLength(1);
  });

  it('rejects via Conflict with zero mutations when Close Review entry already exists while debt is still Outstanding (alreadySettled guard)', async () => {
    const { h, tradeId } = await setupClosedTrade();
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19Before = await h.dailyReview.open('2026-11-19');
    const cr = nov19Before.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected owed');

    const defs = await h.journal.getDefinitions();
    const crDef = defs.definitions.find((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID)!;
    // Inject an existing Close Review entry while leaving journal_debt row Outstanding
    await h.persistence.runWriteTransaction(['journal_entries'], (tx) => {
      tx.put('journal_entries', {
        id: 'jrn_existing_cr',
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        definitionId: crDef.id,
        definitionRevision: crDef.revision,
        definitionSnapshot: crDef,
        source: 'TradeClose',
        anchor: { kind: 'Trade', tradeId },
        tradeId,
        origin: { kind: 'TradeClose', tradeId, positionChangeId: 'pc_seeded' },
        obligationKey: closeReviewObligationKey(tradeId),
        responses: { takeAgain: 'No', keyLesson: 'Existing lesson.' },
        recordedAt: '2026-11-19T20:00:00.000Z',
      });
    });

    const before = await snapshotAllStores(h.persistence);
    const conflict = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      keyLesson: 'Duplicate attempt.',
      expectedSnapshot: nov19Before.expectedSnapshot,
    });
    expect(conflict).toEqual({
      status: 'Conflict',
      reason: 'A Close Review outcome has already been recorded for this Trade.',
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });
});
