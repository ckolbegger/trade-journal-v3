// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import type { AppRuntime } from '../../src/app/create-app-runtime';
import { fromInteger } from '../../src/shared/exact-number';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import { NewPlanView } from '../../src/ui/trades/NewPlanView';
import { RecordEntryPanel } from '../../src/ui/trades/RecordEntryPanel';
import { RecordExitPanel } from '../../src/ui/trades/RecordExitPanel';
import { TradeDetailCockpit } from '../../src/ui/trades/TradeDetailCockpit';
import { TradesView } from '../../src/ui/trades/TradesView';
import {
  createTestJournalHarness,
  type TestJournalHarness,
} from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

const flushEffects = () => new Promise((resolve) => setTimeout(resolve, 25));

function toAppRuntime(h: TestJournalHarness): AppRuntime {
  return {
    persistence: h.persistence,
    readiness: h.readiness,
    catalog: h.catalog,
    journal: h.journal,
    marketData: h.marketData,
    dailyReview: h.dailyReview,
    tradeRecord: h.tradeRecord,
    workflows: h.workflows,
    views: h.views,
    workspace: h.workspace,
    clock: h.clock,
    registerServiceWorker: async () => {},
  };
}

function buildTradesViewElement(
  h: TestJournalHarness,
  overrides: Partial<ComponentProps<typeof TradesView>> = {},
) {
  return (
    <TradesView
      views={h.views}
      refreshKey={0}
      isActive={false}
      onSelectTrade={vi.fn()}
      onNewPlan={vi.fn()}
      {...overrides}
    />
  );
}

function buildReviewElement(
  h: TestJournalHarness,
  overrides: Partial<ComponentProps<typeof DailyReviewView>> = {},
) {
  return (
    <DailyReviewView
      dailyReview={h.dailyReview}
      marketData={h.marketData}
      workflows={h.workflows}
      journal={h.journal}
      clock={h.clock}
      refreshKey={0}
      isActive={false}
      writable
      onReviewMutated={vi.fn()}
      onInspectTrade={vi.fn()}
      onOpenReplay={vi.fn()}
      onDirtyChange={vi.fn()}
      {...overrides}
    />
  );
}

function buildNewPlanElement(
  h: TestJournalHarness,
  overrides: Partial<ComponentProps<typeof NewPlanView>> = {},
) {
  return (
    <NewPlanView
      accountRefreshKey={0}
      isActive={false}
      catalog={h.catalog}
      journal={h.journal}
      workflows={h.workflows}
      clock={h.clock}
      writable
      onPlanConfirmed={vi.fn()}
      onGoToAccounts={vi.fn()}
      onDirtyChange={vi.fn()}
      {...overrides}
    />
  );
}

function buildCockpitElement(
  h: TestJournalHarness,
  tradeId: string,
  overrides: Partial<ComponentProps<typeof TradeDetailCockpit>> = {},
) {
  return (
    <TradeDetailCockpit
      tradeId={tradeId}
      views={h.views}
      journal={h.journal}
      workflows={h.workflows}
      clock={h.clock}
      writable
      refreshKey={0}
      isActive={false}
      onBack={vi.fn()}
      onGoToReview={vi.fn()}
      onOpenReplay={vi.fn()}
      onTradeMutated={vi.fn()}
      onDirtyChange={vi.fn()}
      {...overrides}
    />
  );
}

describe('W3-05: Shared entry execution timing & active-tab refresh gating', () => {
  it('RecordEntryPanel constrains execution date max to the current exchange date', async () => {
    const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '380.00',
      target: '440.00',
      qty: '50',
      economicTime: '2026-11-10T21:05:00.000Z',
      fillPrice: '400.00',
    });

    render(
      <RecordEntryPanel
        tradeId={open.tradeId}
        symbol="MSFT"
        expectedFactRevision={open.factRevision}
        defaultQuantity="50"
        defaultPrice="402.00"
        latestExecutionIso="2026-11-10T21:05:00.000Z"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={vi.fn()}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const dateInput = screen.getByLabelText('Execution Date') as HTMLInputElement;
    expect(dateInput.max).toBe('2026-11-12');
  });

  it('RecordEntryPanel orders backdated add strictly after same-day latestExecutionIso', async () => {
    const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '380.00',
      target: '440.00',
      qty: '50',
      economicTime: '2026-11-10T21:05:00.000Z', // 16:05 EST (after 16:00 close), two days before harness date
      fillPrice: '400.00',
    });

    const recordSpy = vi.spyOn(h.workflows, 'recordPositionChange');

    render(
      <RecordEntryPanel
        tradeId={open.tradeId}
        symbol="MSFT"
        expectedFactRevision={open.factRevision}
        defaultQuantity="50"
        defaultPrice="402.00"
        latestExecutionIso="2026-11-10T21:05:00.000Z"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={vi.fn()}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Execution Date'), {
      target: { value: '2026-11-10' },
    });
    const submitBtn = screen.getByRole('button', { name: 'Save Opening Entry' });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(recordSpy).toHaveBeenCalledTimes(1));
    expect(recordSpy.mock.calls[0]?.[0]?.economicTime).toBe('2026-11-10T21:05:01.000Z');
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
  });

  it('RecordEntryPanel supports Complete disposition via shared PositionChangeReflectionFields', async () => {
    const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'META',
      entry: '500.00',
      stop: '480.00',
      target: '540.00',
      qty: '50',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const recordSpy = vi.spyOn(h.workflows, 'recordPositionChange');
    const defsSpy = vi.spyOn(h.journal, 'getDefinitions');

    render(
      <RecordEntryPanel
        tradeId={open.tradeId}
        symbol="META"
        expectedFactRevision={open.factRevision}
        defaultQuantity="25"
        defaultPrice="505.00"
        latestExecutionIso="2026-11-12T15:00:00.000Z"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={vi.fn()}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    await waitFor(() => expect(defsSpy).toHaveBeenCalledTimes(1));
    await defsSpy.mock.results[0]?.value;

    fireEvent.click(screen.getByLabelText('Complete now'));
    fireEvent.change(await screen.findByLabelText('Decision mode'), {
      target: { value: 'Deliberate Adjustment' },
    });
    fireEvent.change(screen.getByLabelText('Note (Optional)'), { target: { value: 'Scale in' } });

    const submitBtn = screen.getByRole('button', { name: 'Save Opening Entry' });
    fireEvent.click(submitBtn);
    await waitFor(() => expect(recordSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    expect(recordSpy.mock.calls[0]?.[0]?.reflection).toMatchObject({
      kind: 'Complete',
      decisionMode: 'Deliberate Adjustment',
      note: 'Scale in',
    });
  });

  it('RecordExitPanel supports Decline disposition via shared PositionChangeReflectionFields', async () => {
    const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'META',
      entry: '500.00',
      stop: '480.00',
      target: '540.00',
      qty: '50',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const recordSpy = vi.spyOn(h.workflows, 'recordPositionChange');
    const catalogReasons = await h.catalog.query({ family: 'CloseReason', includeInactive: false });
    const closeReasons = catalogReasons.family === 'CloseReason' ? catalogReasons.items : [];

    render(
      <RecordExitPanel
        tradeId={open.tradeId}
        symbol="META"
        expectedFactRevision={open.factRevision}
        openSharesDisplay="50"
        openShares={fromInteger(50)}
        closeReasons={closeReasons}
        latestExecutionIso="2026-11-12T15:00:00.000Z"
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        writable
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Shares to Sell/i), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/Fill Price/i), { target: { value: '520.00' } });
    fireEvent.click(screen.getByLabelText('Decline'));
    fireEvent.change(screen.getByLabelText('Reason for declining (Optional)'), {
      target: { value: 'Routine scale out' },
    });

    const exitSubmitBtn = screen.getByRole('button', { name: 'Save Exit' });
    fireEvent.click(exitSubmitBtn);
    await waitFor(() => expect(recordSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(exitSubmitBtn).not.toBeDisabled());
    expect(recordSpy.mock.calls[0]?.[0]?.reflection).toEqual({
      kind: 'Decline',
      reason: 'Routine scale out',
    });
  });

  it('TradesView defers browseTrades while isActive={false} and loads once when activated', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });
    const browseSpy = vi.spyOn(h.views, 'browseTrades');

    const { rerender } = render(buildTradesViewElement(h, { refreshKey: 0, isActive: false }));
    await flushEffects();
    expect(browseSpy).toHaveBeenCalledTimes(0);

    rerender(buildTradesViewElement(h, { refreshKey: 1, isActive: false }));
    await flushEffects();
    expect(browseSpy).toHaveBeenCalledTimes(0);

    rerender(buildTradesViewElement(h, { refreshKey: 1, isActive: true }));
    await screen.findByText('AAPL');
    expect(browseSpy).toHaveBeenCalledTimes(1);
  });

  it('DailyReviewView defers dailyReview.open while inactive, loads once on activation, and preserves unsaved draft across hide/show', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'NVDA',
      entry: '140.00',
      stop: '132.00',
      target: '155.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    const { rerender } = render(buildReviewElement(h, { refreshKey: 0, isActive: false }));
    await flushEffects();
    expect(openSpy).toHaveBeenCalledTimes(0);

    rerender(buildReviewElement(h, { refreshKey: 2, isActive: false }));
    await flushEffects();
    expect(openSpy).toHaveBeenCalledTimes(0);

    rerender(buildReviewElement(h, { refreshKey: 2, isActive: true }));
    const markInput = await screen.findByLabelText(/NVDA closing mark/i);
    expect(openSpy).toHaveBeenCalledTimes(1);

    fireEvent.change(markInput, { target: { value: '145.25' } });

    rerender(buildReviewElement(h, { refreshKey: 2, isActive: false }));
    rerender(buildReviewElement(h, { refreshKey: 2, isActive: true }));
    await flushEffects();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText(/NVDA closing mark/i) as HTMLInputElement).value).toBe('145.25');
  });

  it('NewPlanView gates catalog queries on isActive and preserves symbol draft across hide/show', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const querySpy = vi.spyOn(h.catalog, 'query');

    const { rerender } = render(buildNewPlanElement(h, { accountRefreshKey: 0, isActive: false }));
    await flushEffects();
    expect(querySpy).toHaveBeenCalledTimes(0);

    rerender(buildNewPlanElement(h, { accountRefreshKey: 1, isActive: true }));
    const symbolInput = await screen.findByLabelText(/Symbol/i);
    expect(querySpy).toHaveBeenCalledTimes(3);

    fireEvent.change(symbolInput, { target: { value: 'SHOP' } });

    rerender(buildNewPlanElement(h, { accountRefreshKey: 1, isActive: false }));
    rerender(buildNewPlanElement(h, { accountRefreshKey: 1, isActive: true }));
    await flushEffects();

    expect(querySpy).toHaveBeenCalledTimes(3);
    expect((screen.getByLabelText(/Symbol/i) as HTMLInputElement).value).toBe('SHOP');
  });

  it('TradeDetailCockpit populates close reasons from TradeDetailCockpitViewModel without querying catalog', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const catalogActive = await h.catalog.query({ family: 'CloseReason', includeInactive: false });
    if (catalogActive.family !== 'CloseReason' || catalogActive.items.length === 0) {
      throw new Error('Expected seeded CloseReason items');
    }
    const firstReasonLabel = catalogActive.items[0]!.currentLabel;

    const open = await h.openLongStock({
      symbol: 'AMD',
      entry: '140.00',
      stop: '132.00',
      target: '155.00',
      qty: '50',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const getDetailSpy = vi.spyOn(h.views, 'getTradeDetail');
    const querySpy = vi.spyOn(h.catalog, 'query');

    const { rerender } = render(buildCockpitElement(h, open.tradeId, { isActive: false }));
    await flushEffects();
    expect(getDetailSpy).toHaveBeenCalledTimes(0);

    rerender(buildCockpitElement(h, open.tradeId, { isActive: true }));
    await screen.findByRole('heading', { name: 'AMD' });
    expect(getDetailSpy).toHaveBeenCalledTimes(1);
    expect(querySpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Record exit' }));
    const closeReasonSelect = await screen.findByLabelText(/Close reason/i);
    expect(closeReasonSelect).toHaveTextContent(firstReasonLabel);
  });

  it('App boots on Accounts with zero background dailyReview.open or browseTrades calls', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    const openSpy = vi.spyOn(h.dailyReview, 'open');
    const browseSpy = vi.spyOn(h.views, 'browseTrades');

    render(<App runtime={toAppRuntime(h)} />);

    await screen.findByRole('heading', { name: 'Institutions & Accounts' });
    await flushEffects();

    expect(openSpy).not.toHaveBeenCalled();
    expect(browseSpy).not.toHaveBeenCalled();
  });

  it('App increments catalogRefreshKey when an Account is renamed without changing account count', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    render(<App runtime={toAppRuntime(h)} />);

    await screen.findByRole('heading', { name: 'Institutions & Accounts' });
    const nav = screen.getByRole('complementary', { name: 'Primary navigation' });

    fireEvent.click(within(nav).getByRole('button', { name: 'New Plan' }));
    await screen.findByRole('heading', { name: 'New Trade Plan' });
    const accountSelectBefore = screen.getByLabelText('Account') as HTMLSelectElement;
    expect(accountSelectBefore).toHaveTextContent('Margin');

    fireEvent.click(within(nav).getByRole('button', { name: 'Accounts' }));
    const accountsSection = screen
      .getByRole('heading', { name: 'Institutions & Accounts' })
      .closest('section')!;
    const acctRow = within(accountsSection).getByText('Margin').closest('tr')!;
    fireEvent.click(within(acctRow).getByRole('button', { name: 'Rename' }));
    const editInput = within(acctRow).getByLabelText('Rename account');
    fireEvent.change(editInput, { target: { value: 'Margin Prime' } });
    fireEvent.click(within(acctRow).getByRole('button', { name: 'Save' }));
    await within(accountsSection).findByText('Margin Prime');

    fireEvent.click(within(nav).getByRole('button', { name: 'New Plan' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Account')).toHaveTextContent('Margin Prime'),
    );
  });

  it('App keeps dailyReview.open idle when Trades mutate and loads Review once on tab switch', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    render(<App runtime={toAppRuntime(h)} />);
    await screen.findByRole('heading', { name: 'Institutions & Accounts' });
    const nav = screen.getByRole('complementary', { name: 'Primary navigation' });

    fireEvent.click(within(nav).getByRole('button', { name: 'New Plan' }));
    fireEvent.change(await screen.findByLabelText(/Symbol/i), { target: { value: 'AAPL' } });
    fireEvent.change(screen.getByLabelText(/^Shares$/i), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Intended Entry \(\$\)/i), {
      target: { value: '180.00' },
    });
    fireEvent.change(screen.getByLabelText(/Stop Price \(\$\)/i), { target: { value: '170.00' } });
    fireEvent.change(screen.getByLabelText(/Target Price \(\$\)/i), {
      target: { value: '200.00' },
    });
    fireEvent.change(screen.getByLabelText(/Why this trade, why now/i), {
      target: { value: 'Breakout' },
    });
    fireEvent.change(screen.getByLabelText(/What would invalidate the thesis/i), {
      target: { value: 'Stop hit' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Plan' }));

    await screen.findByRole('heading', { name: 'AAPL' });
    await flushEffects();
    expect(openSpy).toHaveBeenCalledTimes(0);

    fireEvent.click(within(nav).getByRole('button', { name: 'Review' }));
    await screen.findByRole('heading', { name: /Review ·/i });
    expect(openSpy).toHaveBeenCalledTimes(1);
  });

  it('App onReviewMutated refreshes an already-loaded Trades list after Review save without duplicate open', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '380.00',
      target: '440.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    render(<App runtime={toAppRuntime(h)} />);
    await screen.findByRole('heading', { name: 'Institutions & Accounts' });
    const nav = screen.getByRole('complementary', { name: 'Primary navigation' });

    // Visit Trades FIRST so TradesView completes its initial load before Review runs.
    fireEvent.click(within(nav).getByRole('button', { name: 'Trades' }));
    const tradesTableBefore = await screen.findByRole('table', { name: 'Trades list' });
    await within(tradesTableBefore).findByText('MSFT');
    expect(within(tradesTableBefore).queryByText(/1,250\.00/)).not.toBeInTheDocument();

    fireEvent.click(within(nav).getByRole('button', { name: 'Review' }));
    const markInput = await screen.findByLabelText(/MSFT closing mark/i);
    expect(openSpy).toHaveBeenCalledTimes(1);

    openSpy.mockClear();
    fireEvent.change(markInput, { target: { value: '412.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument());
    await flushEffects();
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy.mock.calls[0]?.[1]).toEqual({ autoRecover: false });

    const browseSpy = vi.spyOn(h.views, 'browseTrades');
    fireEvent.click(within(nav).getByRole('button', { name: 'Trades' }));
    const tradesTableAfter = await screen.findByRole('table', { name: 'Trades list' });
    await within(tradesTableAfter).findByText(/1,250\.00/);
    expect(browseSpy).toHaveBeenCalledTimes(1);
  });

  it('App refreshes an already-loaded Trades list after Daily Review auto-recovers Marks on open', async () => {
    const nyCloseSec = Math.floor(Date.parse('2026-11-12T21:00:00.000Z') / 1000);
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: async () =>
        new Response(
          JSON.stringify({
            s: 'ok',
            t: [nyCloseSec],
            o: [405],
            h: [414],
            l: [404],
            c: [412.5],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-key' });
    await h.openLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '380.00',
      target: '440.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    render(<App runtime={toAppRuntime(h)} />);
    await screen.findByRole('heading', { name: 'Institutions & Accounts' });
    const nav = screen.getByRole('complementary', { name: 'Primary navigation' });

    // Visit Trades first (no mark yet -> '—').
    fireEvent.click(within(nav).getByRole('button', { name: 'Trades' }));
    const tradesTableBefore = await screen.findByRole('table', { name: 'Trades list' });
    await within(tradesTableBefore).findByText('MSFT');
    expect(within(tradesTableBefore).queryByText(/1,250\.00/)).not.toBeInTheDocument();

    const browseSpy = vi.spyOn(h.views, 'browseTrades');

    // Open Review -> autoRecover saves MSFT $412.50 without restarting Trades while hidden.
    fireEvent.click(within(nav).getByRole('button', { name: 'Review' }));
    const reviewHeading = await screen.findByRole('heading', { name: /Review ·/i });
    const reviewSection = reviewHeading.closest('section')!;
    await within(reviewSection).findByRole('button', { name: 'Edit' });
    await flushEffects();
    expect(browseSpy).toHaveBeenCalledTimes(0);

    // Return to Trades -> stale tradesRefreshKey triggers reload with updated +$1,250.00 P&L.
    fireEvent.click(within(nav).getByRole('button', { name: 'Trades' }));
    const tradesTableAfter = await screen.findByRole('table', { name: 'Trades list' });
    await within(tradesTableAfter).findByText(/1,250\.00/);
    expect(browseSpy).toHaveBeenCalledTimes(1);
  });
});
