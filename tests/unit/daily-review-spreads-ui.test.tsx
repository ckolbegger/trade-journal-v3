// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VERTICAL_CALL_DEBIT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

async function seedSpreadForReview(options?: {
  readonly reviewIso?: string;
  readonly openLongQty?: string;
  readonly openShortQty?: string;
  readonly expirationDate?: string;
}) {
  const h = await createTestJournalHarness(options?.reviewIso ?? '2026-11-11T22:00:00.000Z');
  const conf = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
    symbol: 'AAPL',
    quantity: '2',
    intendedEntryPrice: '3.00',
    expirationDate: options?.expirationDate ?? '2026-12-18',
    lowerStrike: '100',
    higherStrike: '110',
    spreadStopPrice: '1.50',
    spreadTargetPrice: '7.00',
    underlyingStopPrice: '98.00',
    underlyingStopLossDollars: '300.00',
    underlyingTargetPrice: '115.00',
    economicTime: '2026-11-10T14:45:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'AAPL vertical call breakout',
      invalidation: 'Spread falls below $1.50',
    },
  });
  if (conf.status !== 'Confirmed') throw new Error('confirm failed');
  const trade = conf.postCommit.trade;
  const c100 = trade.plannedLegs![0]!.optionContract!;
  const c110 = trade.plannedLegs![1]!.optionContract!;

  const opened = await h.workflows.recordPositionChange({
    tradeId: trade.id,
    expectedFactRevision: trade.factRevision,
    economicTime: '2026-11-10T15:15:00.000Z',
    executions: [
      {
        plannedLegId: 'leg-1',
        side: 'Buy',
        quantity: options?.openLongQty ?? '2',
        fillPrice: '5.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        optionContract: c100,
      },
      {
        plannedLegId: 'leg-2',
        side: 'Sell',
        quantity: options?.openShortQty ?? '2',
        fillPrice: '2.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        optionContract: c110,
      },
    ],
    reflection: { kind: 'Defer' },
  });
  if (opened.status !== 'Recorded') throw new Error('open failed');

  return { h, tradeId: trade.id, c100, c110 };
}

function renderDailyReview(h: Awaited<ReturnType<typeof createTestJournalHarness>>) {
  return render(
    <DailyReviewView
      dailyReview={h.dailyReview}
      marketData={h.marketData}
      workflows={h.workflows}
      journal={h.journal}
      clock={h.clock}
      refreshKey={0}
      writable
      onReviewMutated={vi.fn()}
      onInspectTrade={vi.fn()}
      onOpenReplay={vi.fn()}
      onDirtyChange={vi.fn()}
    />,
  );
}

describe('D11-13: DailyReview Vertical Spread UI', () => {
  it('shows non-blocking Q5 spread mark sanity warning with Keep marks and allows saving inverted leg marks', async () => {
    const { h, c100, c110 } = await seedSpreadForReview({ reviewIso: '2026-11-11T22:00:00.000Z' });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '4.00', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '2.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '105.00', intent: 'Initial' },
      ],
    });

    renderDailyReview(h);
    const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
    const longInput = within(marksTable).getByLabelText(`${c100.occKey} closing mark`);
    const shortInput = within(marksTable).getByLabelText(`${c110.occKey} closing mark`);

    // Within single-leg option sanity bounds (-25% / +75%), but net spread 3.00 - 3.50 = -$0.50 (< $0.00)
    fireEvent.change(longInput, { target: { value: '3.00' } });
    fireEvent.change(shortInput, { target: { value: '3.50' } });

    const banner = await screen.findByRole('status');
    expect(banner).toHaveTextContent(/inversion/i);
    const keepBtn = within(banner).getByRole('button', { name: 'Keep marks' });

    const saveBtn = screen.getByRole('button', { name: 'Save Marks' });
    expect(saveBtn).toBeEnabled();

    fireEvent.click(keepBtn);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByText(/1 · Marks saved/i)).toBeInTheDocument();
    });
  });

  it('displays spread header label, Spread condition targets, per-leg + Net Spread Marks, and balanced-core + Worst case / Max reward in OpenTradeReviewPanel', async () => {
    const { h, c100, c110 } = await seedSpreadForReview({
      reviewIso: '2026-11-11T22:00:00.000Z',
      openLongQty: '2',
      openShortQty: '1',
    });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
      ],
    });

    renderDailyReview(h);
    const openRegion = await screen.findByRole('region', { name: 'Open trades to review' });
    const tradeHeader = within(openRegion).getByRole('button', { name: /AAPL/ });
    expect(tradeHeader).toHaveTextContent(/\$100\/\$110 Call Debit/);
    fireEvent.click(tradeHeader);

    await waitFor(() => {
      expect(within(openRegion).getByText('Structure')).toBeInTheDocument();
    });
    expect(within(openRegion).getByText(/Spread ≤ \$1\.50/)).toBeInTheDocument();
    expect(within(openRegion).getByText(/Spread ≥ \$7\.00/)).toBeInTheDocument();
    expect(within(openRegion).getByText(/Net Spread/i)).toBeInTheDocument();
    expect(within(openRegion).getByText(/\$5\.50/)).toBeInTheDocument();
    expect(within(openRegion).getAllByText(/1 balanced spread/i).length).toBeGreaterThanOrEqual(2);
    expect(within(openRegion).getByText(/no cap/i)).toBeInTheDocument();
  });

  it('displays Unbounded Worst case when excess Short contracts exist on a spread in OpenTradeReviewPanel', async () => {
    const { h, c100, c110 } = await seedSpreadForReview({
      reviewIso: '2026-11-11T22:00:00.000Z',
      openLongQty: '1',
      openShortQty: '2',
    });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
      ],
    });

    renderDailyReview(h);
    const openRegion = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openRegion).getByRole('button', { name: /AAPL/ }));

    await waitFor(() => {
      expect(within(openRegion).getByText('Unbounded')).toBeInTheDocument();
    });
  });

  it('renders Covered subtotal, missing leg contract + date without OV-04 text, and focuses missing leg on Enter it click', async () => {
    const { h, c100, c110 } = await seedSpreadForReview({ reviewIso: '2026-11-11T22:00:00.000Z' });
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.00', intent: 'Initial' },
      ],
    });

    renderDailyReview(h);
    const openRegion = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openRegion).getByRole('button', { name: /AAPL/ }));

    await waitFor(() => {
      expect(
        within(openRegion).getByText(/Covered open P&L \(1 of 2 legs\): \+\$399\.00/i),
      ).toBeInTheDocument();
    });
    expect(
      within(openRegion).getByText('Missing: AAPL 18 Dec 2026 $110 Call on Wed, Nov 11'),
    ).toBeInTheDocument();
    expect(openRegion).not.toHaveTextContent(/OV-04/);

    const enterItBtn = within(openRegion).getByRole('button', { name: 'Enter it' });
    fireEvent.click(enterItBtn);
    const missingInput = screen.getByLabelText(`${c110.occKey} closing mark`);
    expect(document.activeElement).toBe(missingInput);
  });

  it('opens multi-leg RecordExitPanel inline when clicking Record exit / settlement on Settlement Due spread', async () => {
    const { h } = await seedSpreadForReview({
      reviewIso: '2026-12-21T22:00:00.000Z',
      expirationDate: '2026-12-18',
    });

    renderDailyReview(h);
    const openRegion = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openRegion).getByRole('button', { name: /AAPL/ }));

    const settleBtn = await within(openRegion).findByRole('button', {
      name: 'Record exit / settlement',
    });
    fireEvent.click(settleBtn);

    expect(
      await within(openRegion).findByRole('heading', { name: /balanced spreads open/i }),
    ).toBeInTheDocument();
    expect(
      within(openRegion).getByRole('group', { name: /Sell to Close — .*\$100 Call \(2 open\)/i }),
    ).toBeInTheDocument();
    expect(
      within(openRegion).getByRole('group', { name: /Buy to Close — .*\$110 Call \(2 open\)/i }),
    ).toBeInTheDocument();
  });
});
