// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LONG_CALL_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { computeOptionIntrinsicFromUnderlying } from '../../src/market-data/mark-sanity';
import { ExactNumber, fromDecimalString } from '../../src/shared/exact-number';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

describe('DailyReviewView Provider Provenance, Refresh Marks, Diagnostics, & Option A Intrinsic UI (D10-11)', () => {
  it('computes exact Option A intrinsic values per session for Calls and Puts without rounding', () => {
    const callItm = computeOptionIntrinsicFromUnderlying({
      right: 'Call',
      strike: fromDecimalString('100.00'),
      underlyingPriceRaw: '104.35',
    });
    expect(callItm?.value).toEqual(fromDecimalString('4.35'));
    expect(callItm?.display).toBe('$4.35');
    expect(callItm?.raw).toBe('4.35');
    expect(callItm?.isItm).toBe(true);

    const putOtm = computeOptionIntrinsicFromUnderlying({
      right: 'Put',
      strike: fromDecimalString('100.00'),
      underlyingPriceRaw: '104.35',
    });
    expect(putOtm?.value).toEqual(fromDecimalString('0'));
    expect(putOtm?.display).toBe('$0.00');
    expect(putOtm?.raw).toBe('0.00');
    expect(putOtm?.isItm).toBe(false);

    expect(
      computeOptionIntrinsicFromUnderlying({
        right: 'Call',
        strike: fromDecimalString('100'),
        underlyingPriceRaw: '',
      }),
    ).toBeNull();
  });

  async function seedStockAndOption(opts: {
    entryIso?: string;
    reviewIso: string;
    candles: { t: number[]; o: number[]; h: number[]; l: number[]; c: number[] };
    optionResponse:
      | { status: 200; body: unknown }
      | { status: 500; body: unknown };
    strike?: string;
  }) {
    let candleState = opts.candles;
    let optRespState = opts.optionResponse;
    const h = await createTestJournalHarness(opts.reviewIso, {
      pricingFetchImpl: async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/v1/stocks/candles/D/')) {
          return new Response(JSON.stringify({ s: 'ok', ...candleState }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify(optRespState.body), {
          status: optRespState.status,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-ui-key' });

    const entryIso = opts.entryIso ?? opts.reviewIso;
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'AXIO',
      quantity: '2',
      intendedEntryPrice: '3.20',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: opts.strike ?? '50',
      optionStopPrice: '1.50',
      optionTargetPrice: '9.00',
      economicTime: entryIso,
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Momentum setup',
        invalidation: 'Break below support',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: entryIso,
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '3.20', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    return {
      h,
      setCandles(next: typeof candleState) {
        candleState = next;
      },
      setOptionResponse(next: typeof optRespState) {
        optRespState = next;
      },
    };
  }

  it('shows MarketData.app pill, Provider provenance badges, and Refresh Marks button on DailyReviewView', async () => {
    const { h } = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [53],
        l: [49.5],
        c: [52.4],
      },
      optionResponse: {
        status: 200,
        body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [4.1], ask: [4.3], mid: [4.2] },
      },
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    // Since all Marks are resolved (auto-recovered), collapsed Marks summary appears — expand it to inspect table pills
    const editBtn = await screen.findByRole('button', { name: 'Edit' });
    expect(screen.getByText('MarketData.app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh Marks' })).toBeInTheDocument();

    fireEvent.click(editBtn);
    const grid = screen.getByRole('table', { name: 'Closing marks grid' });
    const stockBadge = within(grid).getByTestId('mark-source-AXIO-2026-11-12');
    const optBadge = within(grid).getByTestId('mark-source-AXIO261218C00050000-2026-11-12');
    expect(stockBadge).toHaveTextContent('Provider');
    expect(optBadge).toHaveTextContent('Provider');
  });

  it('overrides a Provider Mark to sticky Manual (intent Override) and preserves it across Refresh Marks', async () => {
    const { h, setCandles, setOptionResponse } = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [53],
        l: [49.5],
        c: [52.4],
      },
      optionResponse: {
        status: 200,
        body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [4.1], ask: [4.3], mid: [4.2] },
      },
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const axioInput = screen.getByLabelText('AXIO closing mark') as HTMLInputElement;
    expect(axioInput.value).toBe('52.40');

    fireEvent.change(axioInput, { target: { value: '52.95' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

    // Edit again and verify AXIO is now Manual while Option refreshes to upstream 4.55 on Refresh Marks
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByTestId('mark-source-AXIO-2026-11-12')).toHaveTextContent('Manual');

    setCandles({
      t: [nyCloseEpochSec('2026-11-12')],
      o: [50],
      h: [53.2],
      l: [49.5],
      c: [51.9],
    });
    setOptionResponse({
      status: 200,
      body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [4.45], ask: [4.65], mid: [4.55] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Refresh Marks' }));

    await waitFor(() => {
      expect(
        (screen.getByLabelText('AXIO261218C00050000 closing mark') as HTMLInputElement).value,
      ).toBe('4.55');
    });
    expect((screen.getByLabelText('AXIO closing mark') as HTMLInputElement).value).toBe('52.95');
    expect(screen.getByTestId('mark-source-AXIO-2026-11-12')).toHaveTextContent('Manual');

    const obs = await h.marketData.inspectObservations({ symbol: 'AXIO', sessionDate: '2026-11-12' });
    const latestMark = obs.marks[obs.marks.length - 1];
    expect(latestMark?.intent).toBe('Override');
    expect(latestMark?.source).toBe('Manual');
  });

  it('shows per-date Option A intrinsic buttons and Fill all N with intrinsic across multi-day no-bid/ask Option cells', async () => {
    // 2 sessions: Nov 11 (AXIO = 54.00 -> Call 50 intrinsic $4.00) and Nov 12 (AXIO = 56.50 -> Call 50 intrinsic $6.50)
    const { h } = await seedStockAndOption({
      entryIso: '2026-11-11T15:00:00.000Z',
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-11'), nyCloseEpochSec('2026-11-12')],
        o: [52, 54],
        h: [54.5, 57],
        l: [51.5, 53.8],
        c: [54.0, 56.5],
      },
      optionResponse: {
        status: 200,
        body: {
          s: 'ok',
          updated: [nyCloseEpochSec('2026-11-12')],
          bid: [0],
          ask: [0],
          last: [99.99],
        },
      },
      strike: '50',
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    // Option input cells remain blank (never auto-saved $0.00 or last $99.99)
    const nov11Input = within(grid).getByLabelText('AXIO261218C00050000 closing mark Wed, Nov 11') as HTMLInputElement;
    const nov12Input = within(grid).getByLabelText('AXIO261218C00050000 closing mark') as HTMLInputElement;
    expect(nov11Input.value).toBe('');
    expect(nov12Input.value).toBe('');

    // Per-date 1-click intrinsic buttons use each exact date's Underlying close
    expect(
      within(grid).getByRole('button', { name: 'Use intrinsic $4.00 for AXIO261218C00050000 Wed, Nov 11' }),
    ).toBeInTheDocument();
    expect(
      within(grid).getByRole('button', { name: 'Use intrinsic $6.50 for AXIO261218C00050000 Thu, Nov 12' }),
    ).toBeInTheDocument();

    const fillAllBtn = within(grid).getByRole('button', { name: 'Fill all 2 with intrinsic' });
    fireEvent.click(fillAllBtn);

    // Wait for saved collapsed summary reflecting exact intrinsic marks
    await waitFor(async () => {
      expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });

    const reopened = await h.dailyReview.open('2026-11-12');
    const optRow = reopened.marks.find((m) => m.symbol === 'AXIO261218C00050000');
    expect(optRow?.priorMarkDisplay).toBe('$4.00');
    expect(optRow?.todayMarkRaw).toBe('6.50');
    expect(optRow?.todayMarkSource).toBe('Manual');

    const nov11Obs = await h.marketData.inspectObservations({
      symbol: 'AXIO261218C00050000',
      sessionDate: '2026-11-11',
    });
    expect(nov11Obs.marks[nov11Obs.marks.length - 1]?.source).toBe('Manual');
    expect(nov11Obs.marks[nov11Obs.marks.length - 1]?.price).toEqual(
      ExactNumber.toJSON(fromDecimalString('4.00')),
    );
  });

  it('shows quiet Use $0.00 link without auto-saving when OTM Option has zero intrinsic and no bid/ask', async () => {
    const { h } = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [53],
        l: [49.5],
        c: [52.0],
      },
      optionResponse: {
        status: 200,
        body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [0], ask: [0] },
      },
      strike: '60', // $60 Call with AXIO @ $52.00 is OTM ($0.00 intrinsic)
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    const preClickObs = await h.marketData.inspectObservations({
      symbol: 'AXIO261218C00060000',
      sessionDate: '2026-11-12',
    });
    expect(preClickObs.marks).toEqual([]);
    expect(preClickObs.acknowledgments).toEqual([]);

    const useZeroBtn = within(grid).getByRole('button', {
      name: 'Use $0.00 for AXIO261218C00060000 Thu, Nov 12',
    });
    expect(
      within(grid).queryByRole('button', { name: /Fill all/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(useZeroBtn);
    await waitFor(async () => {
      expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });

    const reopened = await h.dailyReview.open('2026-11-12');
    const optRow = reopened.marks.find((m) => m.symbol === 'AXIO261218C00060000');
    expect(optRow?.todayMarkRaw).toBe('0.00');
    expect(optRow?.todayMarkSource).toBe('Manual');
  });

  it('displays non-blocking transient providerDiagnostics banner while leaving manual inputs operable (AC-MARK-005)', async () => {
    const seeded = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [52],
        l: [49],
        c: [51.5],
      },
      optionResponse: {
        status: 500,
        body: { s: 'error', errmsg: 'Upstream quote service unavailable' },
      },
    });

    render(
      <DailyReviewView
        dailyReview={seeded.h.dailyReview}
        marketData={seeded.h.marketData}
        workflows={seeded.h.workflows}
        journal={seeded.h.journal}
        clock={seeded.h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    const statuses = screen.getAllByRole('status');
    expect(
      statuses.some((el) => /AXIO261218C00050000|Upstream quote service unavailable/i.test(el.textContent ?? '')),
    ).toBe(true);

    const optInput = within(grid).getByLabelText('AXIO261218C00050000 closing mark') as HTMLInputElement;
    expect(optInput).not.toBeDisabled();
  });

  it('applies saved Mark viewModel without invoking extra dailyReview.open or provider calls, and preserves normal autoRecover on subsequent refreshKey bumps', async () => {
    let fetchCount = 0;
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: async (input) => {
        fetchCount += 1;
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/v1/stocks/candles/D/')) {
          return new Response(
            JSON.stringify({ s: 'ok', t: [nyCloseEpochSec('2026-11-12')], o: [50], h: [53], l: [49.5], c: [52.4] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [0], ask: [0] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-ui-key' });
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'AXIO',
      quantity: '2',
      intendedEntryPrice: '3.20',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '50',
      optionStopPrice: '1.50',
      optionTargetPrice: '9.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Momentum setup',
        invalidation: 'Break below support',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:05:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '3.20', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    const openSpy = vi.spyOn(h.dailyReview, 'open');
    const onReviewMutated = vi.fn();

    function StatefulReviewWrapper({ rk }: { readonly rk: number }) {
      return (
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={rk}
          writable={true}
          onReviewMutated={onReviewMutated}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onDirtyChange={vi.fn()}
        />
      );
    }

    const { rerender } = render(<StatefulReviewWrapper rk={0} />);

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    openSpy.mockClear();
    onReviewMutated.mockClear();
    fetchCount = 0;

    fireEvent.click(
      within(grid).getByRole('button', {
        name: 'Use intrinsic $2.40 for AXIO261218C00050000 Thu, Nov 12',
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });
    expect(onReviewMutated).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy.mock.calls[0]?.[1]).toEqual({ autoRecover: false });
    expect(fetchCount).toBe(0);

    // A later external mutation (e.g. new Trade added on Trades tab) bumps reviewRefreshKey:
    // autoRecover must NOT remain suppressed by the prior in-Review Mark save.
    rerender(<StatefulReviewWrapper rk={1} />);
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(2));
    expect(openSpy.mock.calls[1]?.[1]).toBeUndefined();
  });

  it('resets prior-day mark drafts instead of treating them as dirty when reviewDate advances across sessions', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'AXIO',
      sessionDate: '2026-11-12',
      price: '52.00',
      intent: 'Initial',
    });

    const { rerender } = render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();

    h.clock.setIso('2026-11-13T22:00:00.000Z');
    rerender(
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

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    const nov13Input = within(grid).getByLabelText('AXIO closing mark') as HTMLInputElement;
    await waitFor(() => {
      expect(within(grid).getByRole('columnheader', { name: 'Fri, Nov 13 close' })).toBeInTheDocument();
    });
    expect(nov13Input.value).toBe('');
  });

  it('computes Option intrinsic suggestions solely from saved underlying close rather than unvalidated draft typos', async () => {
    const seeded = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [53],
        l: [49.5],
        c: [52.4],
      },
      optionResponse: {
        status: 200,
        body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [0], ask: [0] },
      },
    });

    render(
      <DailyReviewView
        dailyReview={seeded.h.dailyReview}
        marketData={seeded.h.marketData}
        workflows={seeded.h.workflows}
        journal={seeded.h.journal}
        clock={seeded.h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    const stockInput = within(grid).getByLabelText('AXIO closing mark');
    fireEvent.change(stockInput, { target: { value: '520.00' } });

    expect(
      within(grid).getByRole('button', {
        name: 'Use intrinsic $2.40 for AXIO261218C00050000 Thu, Nov 12',
      }),
    ).toBeInTheDocument();
    expect(
      within(grid).queryByRole('button', {
        name: /470\.00/,
      }),
    ).not.toBeInTheDocument();
  });

  it('disables mark inputs and intrinsic buttons while Refresh Marks is in flight', async () => {
    const seeded = await seedStockAndOption({
      reviewIso: '2026-11-12T22:00:00.000Z',
      candles: {
        t: [nyCloseEpochSec('2026-11-12')],
        o: [50],
        h: [53],
        l: [49.5],
        c: [52.4],
      },
      optionResponse: {
        status: 200,
        body: { s: 'ok', updated: [nyCloseEpochSec('2026-11-12')], bid: [0], ask: [0] },
      },
    });

    render(
      <DailyReviewView
        dailyReview={seeded.h.dailyReview}
        marketData={seeded.h.marketData}
        workflows={seeded.h.workflows}
        journal={seeded.h.journal}
        clock={seeded.h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const grid = await screen.findByRole('table', { name: 'Closing marks grid' });
    const origOpen = seeded.h.dailyReview.open.bind(seeded.h.dailyReview);
    let resolveRefresh: ((v: Awaited<ReturnType<typeof seeded.h.dailyReview.open>>) => void) | null = null;
    seeded.h.dailyReview.open = () =>
      new Promise((resolve) => {
        resolveRefresh = resolve;
      });

    fireEvent.click(screen.getByRole('button', { name: 'Refresh Marks' }));

    expect(await screen.findByRole('button', { name: 'Refreshing…' })).toBeDisabled();
    expect(
      within(grid).getByRole('button', {
        name: 'Use intrinsic $2.40 for AXIO261218C00050000 Thu, Nov 12',
      }),
    ).toBeDisabled();
    expect(within(grid).getByLabelText('AXIO261218C00050000 closing mark')).toBeDisabled();

    resolveRefresh!(await origOpen('2026-11-12', { autoRecover: false }));
    expect(await screen.findByRole('button', { name: 'Refresh Marks' })).not.toBeDisabled();
  });

  it('skips automated recovery HTTP fetches on mount when writable is false (Recovery Only)', async () => {
    let fetchCount = 0;
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({ s: 'no_data' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-ui-key' });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });
    fetchCount = 0;
    const openSpy = vi.spyOn(h.dailyReview, 'open');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={false}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole('table', { name: 'Closing marks grid' })).toBeInTheDocument();
    expect(openSpy).toHaveBeenCalledWith(undefined, { autoRecover: false });
    expect(fetchCount).toBe(0);
  });
});
