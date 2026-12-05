// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_REVIEW_TYPE_ID } from '../../src/journal/journal';
import { markCellKey } from '../../src/market-data/mark-sanity';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import type { TradeRecordRow } from '../../src/shared/domain-records';
import { replayTrade } from '../../src/trade-analysis/replay';
import type { TradeReplayView } from '../../src/trade-views/trade-views';
import { getKeyMomentId, ReplayOverlay } from '../../src/ui/replay/ReplayOverlay';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import { hasDirtyMarkCells, mergeMarkCellDrafts } from '../../src/ui/review/review-helpers';
import { TradeDetailCockpit } from '../../src/ui/trades/TradeDetailCockpit';
import { makeExecution, makeLongStockPlan, ser } from '../helpers/builders';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

function buildClosedReplayView(opts?: { singleSession?: boolean }): TradeReplayView {
  const single = opts?.singleSession ?? false;
  const sessions = single
    ? ['2026-11-02']
    : ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'];
  const lastDate = sessions[sessions.length - 1]!;
  const replay = replayTrade({
    tradeId: 'trd-cr-ui',
    symbol: 'NVDA',
    sessions,
    reviewDate: lastDate,
    plan: makeLongStockPlan({
      intendedEntryPrice: '100.00',
      stopPrice: '92.00',
      targetPrice: '124.00',
    }),
    originalPlannedRisk: ser('800.00'),
    originalPlannedReward: ser('2400.00'),
    executions: [
      makeExecution({
        id: 'b1',
        tradeId: 'trd-cr-ui',
        quantity: '100',
        fillPrice: '100.00',
        economicTime: '2026-11-02T15:00:00.000Z',
        recordedSequence: 2,
      }),
      makeExecution({
        id: 's1',
        tradeId: 'trd-cr-ui',
        side: 'Sell',
        quantity: '100',
        fillPrice: '124.00',
        economicTime: `${lastDate}T19:00:00.000Z`,
        recordedSequence: 3,
      }),
    ],
    effectiveMarks: single
      ? [{ sessionDate: '2026-11-02', price: ser('124.00') }]
      : [
          { sessionDate: '2026-11-02', price: ser('102.00') },
          { sessionDate: '2026-11-03', price: ser('91.00') },
          { sessionDate: '2026-11-04', price: ser('125.00') },
          { sessionDate: '2026-11-05', price: ser('124.00') },
        ],
    acknowledgedUnavailableDates: [],
    reviewActions: [],
    calendar: nyseSessionCalendar,
  });

  const trade: TradeRecordRow = {
    id: 'trd-cr-ui',
    accountId: 'acct-1',
    institutionId: 'inst-1',
    strategyId: 'strat_long_stock',
    symbol: 'NVDA',
    lifecycleState: 'Closed',
    factRevision: 2,
    createdAt: '2026-11-02T14:00:00.000Z',
    updatedAt: `${lastDate}T19:00:00.000Z`,
    plannedQuantity: ser('100'),
    intendedEntryPrice: ser('100.00'),
    stopPrice: ser('92.00'),
    targetPrice: ser('124.00'),
    baseline: {
      riskPerShare: ser('8.00'),
      rewardPerShare: ser('24.00'),
      originalPlannedRisk: ser('800.00'),
      originalPlannedReward: ser('2400.00'),
      plannedRewardToRisk: ser('3.00'),
      originalPlannedRiskDisplay: '$800.00',
      originalPlannedRewardDisplay: '$2,400.00',
      plannedRewardToRiskDisplay: '3.00R',
    },
    closeReasonId: 'cr_target_reached',
    closedAt: `${lastDate}T19:00:00.000Z`,
    terminalDisposition: 'Closed via sale of 100 shares',
  };

  return {
    trade,
    strategyLabel: 'Long Stock',
    accountLabel: 'Margin',
    institutionLabel: 'Fidelity',
    closeReasonLabel: 'Target reached',
    closedAtShort: single ? 'Mon, Nov 2' : 'Thu, Nov 5',
    terminalDisposition: 'Closed via sale of 100 shares',
    expectedSessionDate: lastDate,
    expectedSessionDateShort: single ? 'Mon, Nov 2' : 'Thu, Nov 5',
    replay,
  };
}

async function setupHarnessWithClosedNvda(opts?: { advanceToDueDay?: boolean }) {
  const h = await createTestJournalHarness('2026-11-18T19:00:00.000Z');
  const { tradeId, factRevision } = await h.openLongStock({
    symbol: 'NVDA',
    entry: '140.00',
    stop: '132.00',
    target: '164.00',
    economicTime: '2026-11-18T15:00:00.000Z',
  });
  await h.marketData.save({
    kind: 'SaveManualMark',
    symbol: 'NVDA',
    sessionDate: '2026-11-18',
    price: '164.00',
    intent: 'Initial',
  });
  await h.closeLongStock({
    tradeId,
    expectedFactRevision: factRevision,
    economicTime: '2026-11-18T19:00:00.000Z',
    fillPrice: '164.00',
    closeReasonId: h.closeReasonIds.targetReached,
  });
  h.clock.setIso(opts?.advanceToDueDay ? '2026-11-19T22:00:00.000Z' : '2026-11-18T22:00:00.000Z');
  return { h, tradeId };
}

describe('D8 Guided Close Review UI components', () => {
  it('locks Close Review form until all Key Moments are viewed, prefixes seen moments, and shifts focus when unlocked', () => {
    const view = buildClosedReplayView();
    const total = view.replay.keyMoments.length;
    expect(total).toBeGreaterThanOrEqual(3);

    render(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-1',
          isDue: true,
          dueSessionDateShort: 'Fri, Nov 6',
          writable: true,
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Close Review, NVDA' });
    const fieldset = dialog.querySelector('fieldset') as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    expect(within(dialog).getByText(`1 of ${total} seen`)).toBeInTheDocument();

    const select = within(dialog).getByLabelText('Key moments') as HTMLSelectElement;
    expect(select.options[total - 1]?.text).toMatch(/^✓ /);

    const nextBtn = within(dialog).getByRole('button', { name: 'Next moment' });
    for (let i = 1; i < total; i += 1) {
      fireEvent.click(nextBtn);
    }

    expect(fieldset.disabled).toBe(false);
    expect(within(dialog).getByText(`All ${total} seen. Now write.`)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Yes, as planned' })).toHaveFocus();
  });

  it('unlocks Close Review immediately for a single-moment Closed Trade', () => {
    const view = buildClosedReplayView({ singleSession: true });
    expect(view.replay.keyMoments).toHaveLength(1);

    render(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-single',
          isDue: true,
          dueSessionDateShort: 'Tue, Nov 3',
          writable: true,
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Close Review, NVDA' });
    const fieldset = dialog.querySelector('fieldset') as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(false);
    expect(within(dialog).getByText('All 1 seen. Now write.')).toBeInTheDocument();
  });

  it('preserves unlocked Close Review state and draft across reopen via initialSeenMoments', () => {
    const multiView = buildClosedReplayView();
    render(
      <ReplayOverlay
        view={multiView}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-reopen',
          isDue: false,
          dueSessionDateShort: 'Fri, Nov 6',
          writable: true,
          initialSeenMoments: multiView.replay.keyMoments.map(getKeyMomentId),
          draft: { takeAgain: 'No', workedAndNot: '', keyLesson: 'Preserved draft lesson' },
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    const reopened = screen.getByRole('dialog', { name: 'Close Review, NVDA' });
    expect((reopened.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(false);
    expect(within(reopened).getByText("Not due until Fri, Nov 6's Review.")).toBeInTheDocument();
    expect(within(reopened).getByLabelText(/What is the key lesson\?/i)).toHaveValue(
      'Preserved draft lesson',
    );
  });

  it('validates required OV-06 fields inline with zero calls to onSave', () => {
    const view = buildClosedReplayView({ singleSession: true });
    const onSave = vi.fn().mockResolvedValue({ ok: true as const });

    render(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-val',
          isDue: true,
          dueSessionDateShort: 'Tue, Nov 3',
          writable: true,
          onSave,
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save Close Review' }));
    expect(screen.getByText('Choose one.')).toBeInTheDocument();
    expect(screen.getByText('Write the lesson.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('displays server rejection error inline and retains user draft text', async () => {
    const view = buildClosedReplayView({ singleSession: true });
    const onSave = vi.fn().mockResolvedValue({ ok: false as const, message: 'Server conflict' });

    render(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-err',
          isDue: true,
          dueSessionDateShort: 'Tue, Nov 3',
          writable: true,
          onSave,
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Yes, with changes' }));
    fireEvent.change(screen.getByLabelText(/What worked, and what did not\?/i), {
      target: { value: 'Entry was clean' },
    });
    fireEvent.change(screen.getByLabelText(/What is the key lesson\?/i), {
      target: { value: 'Wait for confirmation' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Close Review' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Server conflict')).toBeInTheDocument();
    expect(screen.getByLabelText(/What is the key lesson\?/i)).toHaveValue(
      'Wait for confirmation',
    );
  });

  it('supports inline Decline confirmation and disables Save and Decline when writable=false', async () => {
    const view = buildClosedReplayView({ singleSession: true });
    const onDecline = vi.fn().mockResolvedValue({ ok: true as const });

    const { rerender } = render(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-dec',
          isDue: true,
          dueSessionDateShort: 'Tue, Nov 3',
          writable: true,
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline,
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Decline…' }));
    fireEvent.change(screen.getByLabelText(/Why\?/i), {
      target: { value: 'Routine trade' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decline the Close Review' }));
    await waitFor(() => expect(onDecline).toHaveBeenCalledWith('Routine trade'));

    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    rerender(
      <ReplayOverlay
        view={view}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-dec',
          isDue: true,
          dueSessionDateShort: 'Tue, Nov 3',
          writable: false,
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline,
        }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save Close Review' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decline…' })).toBeDisabled();
  });

  it('shows optional same-day Close Review on DailyReviewView without blocking The day, complete', async () => {
    const { h, tradeId } = await setupHarnessWithClosedNvda({ advanceToDueDay: false });
    const onOpenCloseReview = vi.fn();

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={onOpenCloseReview}
        onDirtyChange={vi.fn()}
      />,
    );

    const doneRegion = await screen.findByRole('region', { name: 'The day, complete' });
    expect(
      within(doneRegion).getByText(/NVDA's Close Review is due in the next Review\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Due reflections' })).not.toBeInTheDocument();

    const closedRegion = screen.getByRole('region', { name: 'Closed trades' });
    fireEvent.click(within(closedRegion).getByRole('button', { name: /NVDA/ }));
    expect(within(closedRegion).getByText('Not due until the next Review.')).toBeInTheDocument();
    expect(
      within(closedRegion).getByRole('table', { name: 'Plan vs. What happened' }),
    ).toBeInTheDocument();

    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Write the Close Review' }));
    expect(onOpenCloseReview).toHaveBeenCalledWith(
      expect.objectContaining({ tradeId }),
      expect.any(HTMLElement),
    );
  });

  it('clears dirty decline state when clicking Keep it on DailyReviewView', async () => {
    const { h } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });
    const onDirtyChange = vi.fn();

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );

    const dayRegion = await screen.findByRole('region', { name: 'The day' });
    fireEvent.click(within(dayRegion).getByRole('button', { name: "Next: NVDA's Close Review" }));
    const closedRegion = screen.getByRole('region', { name: 'Closed trades' });

    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
    fireEvent.change(within(closedRegion).getByLabelText(/Why\?/i), {
      target: { value: 'Unsaved decline text' },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Keep it' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('completes due Close Review via Decline on DailyReviewView and renders HistoricalNotTracked cleanly', async () => {
    const { h, tradeId } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const dayRegion = await screen.findByRole('region', { name: 'The day' });
    expect(within(dayRegion).getByText(/1 Close Review to go/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Due reflections' })).not.toBeInTheDocument();

    fireEvent.click(within(dayRegion).getByRole('button', { name: "Next: NVDA's Close Review" }));
    const closedRegion = screen.getByRole('region', { name: 'Closed trades' });
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
    fireEvent.change(within(closedRegion).getByLabelText(/Why\?/i), {
      target: { value: 'Executed exactly to plan' },
    });
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline the Close Review' }));

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'The day, complete' })).toBeInTheDocument(),
    );
    expect(within(closedRegion).getByText(/Close Review declined\./)).toBeInTheDocument();
    expect(within(closedRegion).getByText(/Executed exactly to plan/)).toBeInTheDocument();

    // After closing out all debt and with no open trades, removing the closed trade's decline transitions cleanly
    await h.persistence.runWriteTransaction(['journal_debt', 'journal_declines'], async (tx) => {
      for (const d of await tx.getAllByIndex('journal_debt', 'by_trade', tradeId)) {
        if (d.entryTypeId === CLOSE_REVIEW_TYPE_ID) tx.delete('journal_debt', d.id);
      }
      for (const dec of await tx.getAllByIndex('journal_declines', 'by_trade', tradeId)) {
        if (dec.entryTypeId === CLOSE_REVIEW_TYPE_ID) tx.delete('journal_declines', dec.id);
      }
    });

    h.clock.setIso('2026-11-18T22:00:00.000Z');
    cleanup();
    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={1}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const histClosed = await screen.findByRole('region', { name: 'Closed trades' });
    fireEvent.click(within(histClosed).getByRole('button', { name: /NVDA/ }));
    expect(
      within(histClosed).getByText(/Closed before Close Review tracking began/),
    ).toBeInTheDocument();
  });

  it('displays Close Review owed and overdue copy in Cockpit Needs you and distinguishes Declined label in Journal', async () => {
    const { h, tradeId } = await setupHarnessWithClosedNvda({ advanceToDueDay: false });

    const { rerender } = render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable={true}
        refreshKey={0}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const rail = await screen.findByRole('complementary', { name: 'Trade state of play' });
    expect(
      within(rail).getByText(/Close Review owed, due in Thu, Nov 19's Review/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Journal/ }));
    const journalTab = screen.getByRole('tabpanel', { name: 'Journal' });
    expect(within(journalTab).getByText('Close Review')).toBeInTheDocument();
    expect(within(journalTab).getByText(/Owed · Due Thu, Nov 19/)).toBeInTheDocument();

    // Advance past due date (Fri Nov 20) -> Cockpit surfaces overdue notice
    h.clock.setIso('2026-11-20T22:00:00.000Z');
    rerender(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable={true}
        refreshKey={1}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(
        within(rail).getByText(/Close Review overdue, due since Thu, Nov 19's Review/),
      ).toBeInTheDocument(),
    );

    // Decline Close Review -> Needs you disappears & Journal labels Decline as Close Review
    const nov20 = await h.dailyReview.open('2026-11-20');
    const cr = nov20.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected Owed');
    await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-20',
      mode: 'Decline',
      declineReason: 'Nothing to add',
      expectedSnapshot: nov20.expectedSnapshot,
    });

    rerender(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable={true}
        refreshKey={2}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(within(rail).queryByText(/Close Review/)).not.toBeInTheDocument(),
    );
    const declBadge = within(journalTab).getByText('Declined');
    const decListItem = declBadge.closest('li')!;
    expect(within(decListItem).getByText('Close Review')).toBeInTheDocument();
    expect(within(decListItem).getByText('Reason: Nothing to add')).toBeInTheDocument();
    expect(within(decListItem).queryByText('Position Change Reflection')).not.toBeInTheDocument();
  });

  it('marks closed card header col-7 spacer with theadMeter and avoids double period when workedAndNot ends in a period', async () => {
    const { h } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });
    const snap = await h.dailyReview.open('2026-11-19');
    const cr = snap.closedTrades[0]!.closeReview;
    if (cr.kind !== 'Owed') throw new Error('expected Owed');

    const saveRes = await h.dailyReview.save({
      kind: 'ResolveReviewDebt',
      debtId: cr.debtId,
      reviewDate: '2026-11-19',
      mode: 'CompleteCloseReview',
      takeAgain: 'Yes, as planned',
      workedAndNot: 'Respected the initial stop cleanly.',
      keyLesson: 'Wait for confirmation',
      expectedSnapshot: snap.expectedSnapshot,
    });
    expect(saveRes.status).toBe('Saved');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const closedRegion = await screen.findByRole('region', { name: 'Closed trades' });
    const cardBtn = within(closedRegion).getByRole('button', { name: /NVDA/ });
    const headerCells = Array.from(cardBtn.children);
    expect(headerCells).toHaveLength(8);
    expect(headerCells[6]!.className).toMatch(/theadMeter/);

    fireEvent.click(cardBtn);
    const savedText = within(closedRegion).getByText(/Worked \/ did not:/).textContent ?? '';
    expect(savedText).toContain('Worked / did not: Respected the initial stop cleanly.');
    expect(savedText).not.toContain('..');
  });

  it('calls onSeenMomentsChange immediately when ReplayOverlay opens directly on a Key Moment', async () => {
    const view = buildClosedReplayView();
    const initialSessionIdx = view.replay.keyMoments[0]!.sessionIndex;
    const onSeenMomentsChange = vi.fn();

    render(
      <ReplayOverlay
        view={{
          ...view,
          replay: { ...view.replay, initialSelectedIndex: initialSessionIdx },
        }}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-seen-init',
          isDue: true,
          dueSessionDateShort: 'Fri, Nov 6',
          writable: true,
          initialSeenMoments: [],
          onSeenMomentsChange,
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    await waitFor(() =>
      expect(onSeenMomentsChange).toHaveBeenCalledWith([
        getKeyMomentId(view.replay.keyMoments[0]!),
      ]),
    );
  });

  it('tracks seen Close Review Key Moments by stable identity rather than array index across reorderings', () => {
    const view = buildClosedReplayView();
    expect(view.replay.keyMoments.length).toBeGreaterThanOrEqual(2);
    const secondMoment = view.replay.keyMoments[1]!;
    const reorderedMoments = [
      {
        ...secondMoment,
        sessionDate: '2026-10-30',
        sessionDateShort: 'Fri, Oct 30',
        label: 'Inserted Early Moment',
      },
      ...view.replay.keyMoments,
    ];
    // Mark only the original index-0 moment seen; after inserting a new index-0 moment,
    // the inserted moment at index 0 must NOT inherit seen state.
    const originalFirstId = getKeyMomentId(view.replay.keyMoments[0]!);
    render(
      <ReplayOverlay
        view={{
          ...view,
          replay: {
            ...view.replay,
            keyMoments: reorderedMoments,
            initialSelectedIndex: view.replay.sessions.length - 1,
          },
        }}
        returnLabel="Back to the Review"
        onClose={vi.fn()}
        closeReview={{
          debtId: 'debt-stable-id',
          isDue: true,
          dueSessionDateShort: 'Fri, Nov 6',
          writable: true,
          initialSeenMoments: [originalFirstId],
          onSave: vi.fn().mockResolvedValue({ ok: true as const }),
          onDecline: vi.fn().mockResolvedValue({ ok: true as const }),
        }}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Close Review, NVDA' });
    const select = within(dialog).getByLabelText('Key moments') as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.textContent ?? '');
    const insertedOption = options.find((t) => t.includes('Inserted Early Moment'))!;
    const originalFirstOption = options.find((t) =>
      t.includes(view.replay.keyMoments[0]!.sessionDateShort),
    )!;
    // Inserted moment has NOT been seen yet, while original first HAS ✓
    expect(insertedOption).not.toContain('✓');
    expect(originalFirstOption).toContain('✓');
  });

  it('ignores stale ReviewChanged expectedSnapshot refreshes when Replay sequence has advanced', async () => {
    const { applyCloseReviewRefreshSnapshot } = await import('../../src/App');
    const oldSnap = {
      reviewDate: '2026-11-19',
      marketSnapshotId: 1,
      tradeFactRevisions: { 'trd-1': 1 },
      actionEntryIds: {},
      outstandingDebtIds: ['debt-1'],
      optionalCloseReviewDebtIds: [],
    };
    const newSnap = { ...oldSnap, outstandingDebtIds: ['debt-1', 'debt-2'] };
    const currentTarget = {
      tradeId: 'trd-1',
      returnLabel: 'Back to the Review' as const,
      closeReview: {
        debtId: 'debt-1',
        tradeId: 'trd-1',
        symbol: 'NVDA',
        reviewDate: '2026-11-19',
        isDue: true,
        dueSessionDateShort: 'Thu, Nov 19',
        expectedSnapshot: oldSnap,
      },
    };

    // Stale async response (requestSeq !== currentSeq) leaves state untouched even for same debtId
    expect(
      applyCloseReviewRefreshSnapshot(currentTarget, {
        requestSeq: 4,
        currentSeq: 5,
        debtId: 'debt-1',
        expectedSnapshot: newSnap,
      }),
    ).toBe(currentTarget);

    // Matching sequence updates expectedSnapshot cleanly
    const updated = applyCloseReviewRefreshSnapshot(currentTarget, {
      requestSeq: 5,
      currentSeq: 5,
      debtId: 'debt-1',
      expectedSnapshot: newSnap,
    });
    expect(updated?.closeReview?.expectedSnapshot).toBe(newSnap);

    // If debtId is no longer open in expectedSnapshot, clears closeReview so stale form is not resubmitted
    const closedSnap = { ...oldSnap, outstandingDebtIds: [] };
    const cleared = applyCloseReviewRefreshSnapshot(currentTarget, {
      requestSeq: 5,
      currentSeq: 5,
      debtId: 'debt-1',
      expectedSnapshot: closedSnap,
    });
    expect(cleared?.closeReview).toBeUndefined();
  });

  it('DailyReviewView skips catalog.query and applies save().view directly without an extra open() reload', async () => {
    const { h } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });
    const catalogSpy = vi.spyOn(h.catalog, 'query');
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={1}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const closedRegion = await screen.findByRole('region', { name: 'Closed trades' });
    expect(catalogSpy).not.toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledTimes(1);
    openSpy.mockClear();

    fireEvent.click(within(closedRegion).getByRole('button', { name: /NVDA/ }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline the Close Review' }));

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'The day, complete' })).toBeInTheDocument(),
    );
    expect(within(closedRegion).getByText(/Close Review declined\./)).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();

    catalogSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('DailyReviewView falls back to dailyReview.open(undefined, { autoRecover: false }) when save() omits view', async () => {
    const { h } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });
    const origSave = h.dailyReview.save.bind(h.dailyReview);
    const saveSpy = vi.spyOn(h.dailyReview, 'save').mockImplementation(async (cmd) => {
      const res = await origSave(cmd);
      if (res.status !== 'Saved') return res;
      const { view: _omitted, ...withoutView } = res;
      return { ...withoutView, viewRefreshError: 'Simulated post-commit read failure' };
    });
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={1}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const closedRegion = await screen.findByRole('region', { name: 'Closed trades' });
    openSpy.mockClear();

    fireEvent.click(within(closedRegion).getByRole('button', { name: /NVDA/ }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline the Close Review' }));

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'The day, complete' })).toBeInTheDocument(),
    );
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(undefined, { autoRecover: false });

    saveSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('preserves dirty cell drafts on same reviewDate and resets on date change via mergeMarkCellDrafts / hasDirtyMarkCells', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '390.00',
      target: '420.00',
      economicTime: '2026-11-18T15:00:00.000Z',
    });
    h.clock.setIso('2026-11-18T22:00:00.000Z');
    const nov18 = await h.dailyReview.open('2026-11-18');
    h.clock.setIso('2026-11-19T22:00:00.000Z');
    const nov19 = await h.dailyReview.open('2026-11-19');

    const todayCell = markCellKey('MSFT', '2026-11-19');
    const priorCell = markCellKey('MSFT', '2026-11-18');
    const dirtyDrafts = { [todayCell]: '405.00', [priorCell]: '402.00' };
    expect(hasDirtyMarkCells(nov19, dirtyDrafts)).toBe(true);
    expect(mergeMarkCellDrafts(dirtyDrafts, nov19, nov19)).toEqual(dirtyDrafts);
    // Changing reviewDate discards stale drafts cleanly
    expect(mergeMarkCellDrafts(dirtyDrafts, nov19, nov18)).toEqual({
      [markCellKey('MSFT', '2026-11-18')]: '',
    });
  });

  it('prevents an in-flight dailyReview.open reload from overwriting fresher save().view state', async () => {
    const { h } = await setupHarnessWithClosedNvda({ advanceToDueDay: true });
    const initialSnap = await h.dailyReview.open(undefined, { autoRecover: false });
    let resolveStaleOpen: ((v: typeof initialSnap) => void) | undefined;
    let callCount = 0;
    const origOpen = h.dailyReview.open.bind(h.dailyReview);
    const openSpy = vi.spyOn(h.dailyReview, 'open').mockImplementation(async (d, opts) => {
      callCount += 1;
      if (callCount === 1) return origOpen(d, opts);
      return new Promise<typeof initialSnap>((resolve) => {
        resolveStaleOpen = resolve;
      });
    });

    const { rerender } = render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={1}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const closedRegion = await screen.findByRole('region', { name: 'Closed trades' });

    // Trigger a slow background reload (refreshKey 1 -> 2) before saving
    rerender(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={2}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    await waitFor(() => expect(resolveStaleOpen).toBeDefined());

    fireEvent.click(within(closedRegion).getByRole('button', { name: /NVDA/ }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
    fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline the Close Review' }));

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'The day, complete' })).toBeInTheDocument(),
    );

    // Resolve the stale in-flight reload with pre-decline Owed snapshot and flush microtasks
    resolveStaleOpen!(initialSnap);
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.getByRole('region', { name: 'The day, complete' })).toBeInTheDocument();
    expect(within(closedRegion).getByText(/Close Review declined\./)).toBeInTheDocument();

    openSpy.mockRestore();
  });
});
