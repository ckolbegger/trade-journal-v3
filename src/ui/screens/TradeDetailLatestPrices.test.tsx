// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { facadeDouble } from '../../../tests/support/facade-double.ts';
import { closedDetailOf } from '../../../tests/support/closed-detail-fixtures.ts';
import { openDetailAt, PC1, PC2, X1, X2 } from '../../../tests/support/open-detail-fixtures.ts';
import type { TradeDetailView, TradeReplayView } from '../../app/types.ts';
import { plannedDetail } from '../../../tests/support/views-fixtures.ts';
import { RuntimeContext } from '../runtime.tsx';
import { Rational } from '../../domain/values/index.ts';
import { available } from './trade-detail/test-support.ts';
import { TradeDetail } from './TradeDetail.tsx';

// T11.27: the Trade page's "Get latest prices" and its provisional figures (D11 A341, A346; W157, W173 to W178).

// Thursday 2026-10-15 at 10:00 New York: the session closes 16:00 (20:00Z) and completes at 20:30Z.
const AT_1000 = '2026-10-15T14:00:00Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(AT_1000) });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const BINDING = { workspace: { databaseName: 'tj-ws-1', contentRevision: 7 }, catalogRevision: 1, journalRevision: 2 } as const;
const thursday = () => ({
  ...openDetailAt([PC1, PC2], { instrumentKey: 'XYZ', tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', previousCloseInstant: '2026-10-14T20:00:00Z', resolution: available('53.00') }),
  marksColumns: { today: { date: '2026-10-15', next: false }, yesterday: '2026-10-14' },
}) as unknown as TradeDetailView;

const session = { kind: 'Session', tradingDate: '2026-10-15', openInstant: '2026-10-15T13:30:00Z', closeInstant: '2026-10-15T20:00:00Z' } as const;
const enabled = { state: 'Enabled', revision: 1, providerId: 'p', keySaved: true } as const;
const recovered = (diagnostics: readonly unknown[] = []) => ({ kind: 'Recovered', frames: [], resolutions: [], gaps: [], manualTasks: [], diagnostics, provisional: [] }) as never;

function tradePage(view: TradeDetailView = thursday(), options: { configuration?: unknown; recover?: unknown } = {}) {
  const facade = facadeDouble();
  vi.mocked(facade.TradeViewsAndReporting.getTradeDetail).mockResolvedValue({ kind: 'Ready', view, binding: BINDING } as never);
  vi.mocked(facade.TradeViewsAndReporting.replayTrade).mockResolvedValue({ kind: 'None' } as never);
  vi.mocked(facade.MarketData.getProviderConfiguration).mockResolvedValue((options.configuration ?? enabled) as never);
  vi.mocked(facade.MarketData.recover).mockResolvedValue((options.recover ?? recovered()) as never);
  vi.mocked(facade.MarketData.query).mockResolvedValue(session);
  render(
    <RuntimeContext.Provider value={{ writable: true, timeZone: 'America/New_York', priceDataTo: '/price-data', report: () => undefined }}>
      <MemoryRouter initialEntries={['/trades/trade-1']}>
        <Routes>
          <Route path="/trades/:tradeId" element={<TradeDetail facade={facade} timeZone="America/New_York" />} />
        </Routes>
      </MemoryRouter>
    </RuntimeContext.Provider>,
  );
  return facade;
}

const button = () => screen.getByRole('button', { name: 'Get latest prices' });
const ready = async () => {
  await screen.findByRole('button', { name: 'Get latest prices' });
  await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'));
};

describe('Get latest prices on the Trade page', () => {
  it('should fetch that Trade Instruments and its Underlying on a press of Get latest prices, then re-read the page in place', async () => {
    const facade = tradePage();
    await ready();
    const detail = vi.mocked(facade.TradeViewsAndReporting.getTradeDetail);
    expect(detail).toHaveBeenCalledTimes(1);
    const pressed = button();
    pressed.focus();
    fireEvent.click(pressed);
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    const recover = vi.mocked(facade.MarketData.recover);
    expect(recover).toHaveBeenCalledTimes(1);
    const request = recover.mock.calls[0]![0];
    expect(request.context).toEqual({ kind: 'Current', asOf: AT_1000.replace('Z', '.000Z') });
    expect(request.instruments.map((i) => i.instrumentKey)).toEqual(['XYZ']);
    expect(recover.mock.invocationCallOrder[0]!).toBeLessThan(detail.mock.invocationCallOrder[1]!);
    expect(detail).toHaveBeenLastCalledWith({ tradeId: 'trade-1' });
    await waitFor(() => expect(button().getAttribute('aria-busy')).not.toBe('true'));
    // The page is read in place: no loading screen came between, and focus stayed on the same button.
    expect(screen.queryByText('Loading the Trade…')).toBeNull();
    expect(button()).toBe(pressed);
    expect(document.activeElement).toBe(pressed);
  });
});

// A Detail valued from Provisional Prices (T11.25): its figures are already the provisional ones, with the prices' time.
const PRICES_AT = '2026-10-15T18:15:00Z';
const provisionalDetail = (atMark: readonly string[] = [], expectedMarkDate?: string) => {
  const view = thursday() as unknown as { current: { evaluation: { instruments: readonly object[] } } };
  // Each Instrument's entry names its price: a Provisional Price, or the Mark it is valued from.
  const instruments = atMark.length > 0 ? view.current.evaluation.instruments : view.current.evaluation.instruments.map((entry) => ({ ...entry, price: { kind: 'ProvisionalPrice', price: '57.80', observedAt: PRICES_AT } }));
  return {
    ...view,
    current: { ...view.current, ...(expectedMarkDate && { expectedMarkDate }), evaluation: { ...view.current.evaluation, instruments }, provisionalLabel: { oldestPriceAt: PRICES_AT, someAtMark: atMark.length > 0 }, change: { instruments: atMark.length > 0 ? [] : [{ instrumentKey: 'XYZ', dollars: Rational.of(24n, 5n) }] } },
  } as unknown as TradeDetailView;
};

describe('provisional figures on the Trade page', () => {
  it('should show the provisional line once above the figures, and none when nothing is provisional', async () => {
    tradePage(provisionalDetail());
    await ready();
    const line = screen.getAllByText('Prices at 2:15 PM · provisional');
    expect(line).toHaveLength(1);
    // In the rail: after the page heading and Get latest prices, directly before the P&L card.
    const rail = screen.getByRole('region', { name: 'State of play' });
    const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const pnl = within(rail).getByRole('region', { name: 'Trade P&L' });
    expect(rail.contains(line[0]!)).toBe(true);
    expect(before(screen.getByRole('heading', { level: 1 }), button())).toBe(true);
    expect(before(button(), line[0]!)).toBe(true);
    expect(line[0]!.nextElementSibling).toBe(pnl);
    cleanup();
    tradePage();
    await ready();
    expect(screen.queryByText(/provisional/)).toBeNull();
  });
});

const STOCK = { kind: 'Stock', symbol: 'XYZ' } as const;
// The session in progress is not in the replay: it holds Wednesday's close alone.
const wednesdayReplay = () =>
  ({
    tradeId: 'trade-1',
    instruments: [STOCK],
    sessions: [
      {
        date: '2026-10-14',
        positions: [{ instrument: STOCK, quantity: Rational.of(100n) }],
        heldQuantity: Rational.of(100n),
        realizedPnl: Rational.of(0n),
        positionChangeIds: [],
        journal: [],
        tradePnl: { kind: 'Value', value: Rational.of(250n) },
        change: null,
        marks: [{ instrument: STOCK, resolution: { kind: 'Available', mark: { price: '53.00', revisionNumber: 1, source: 'Manual', savedAt: '2026-10-14T20:30:00Z' } }, change: null }],
      },
    ],
    plan: [],
    pending: null,
  }) as unknown as TradeReplayView;

describe('the Mark each Instrument shows', () => {
  const todayPanel = () => screen.getByRole('tabpanel', { name: 'Today' });
  const todayCell = () => within(screen.getByRole('table', { name: 'Marks' })).getByRole('row', { name: /XYZ Mark/ }).querySelectorAll('td')[0]!;

  it('should show each Instrument Provisional Price in the price form where the page shows its Mark, and the Mark with its date beside one with no current price', async () => {
    const facade = tradePage(provisionalDetail());
    vi.mocked(facade.TradeViewsAndReporting.replayTrade).mockResolvedValue({ kind: 'Ready', view: wednesdayReplay(), binding: BINDING } as never);
    await ready();
    await waitFor(() => expect(todayCell().textContent).toBe('$57.80 at 2:15 PM · provisional'));
    // The price track's "now" marker is the same price.
    expect(within(todayPanel()).getByRole('img', { name: /now \$57.80/ })).toBeTruthy();
    cleanup();

    // An Instrument with no current price is valued from its Mark, which the line names by date (W178).
    const marked = tradePage(provisionalDetail(['XYZ'], '2026-10-14'));
    vi.mocked(marked.TradeViewsAndReporting.replayTrade).mockResolvedValue({ kind: 'Ready', view: wednesdayReplay(), binding: BINDING } as never);
    await ready();
    await waitFor(() => expect(todayCell().textContent).toBe('$53.00 · mark as of Oct 14'));
  });

  it('should show Change against the last Mark while today is a Provisional Price, and a dash beside a Mark', async () => {
    const changeCell = () => todayCell().parentElement!.querySelectorAll('td')[2]!;
    const facade = tradePage(provisionalDetail());
    vi.mocked(facade.TradeViewsAndReporting.replayTrade).mockResolvedValue({ kind: 'Ready', view: wednesdayReplay(), binding: BINDING } as never);
    await ready();
    await waitFor(() => expect(todayCell().textContent).toBe('$57.80 at 2:15 PM · provisional'));
    expect(changeCell().textContent).toBe('+$4.80');
    cleanup();

    const marked = tradePage(provisionalDetail(['XYZ'], '2026-10-14'));
    vi.mocked(marked.TradeViewsAndReporting.replayTrade).mockResolvedValue({ kind: 'Ready', view: wednesdayReplay(), binding: BINDING } as never);
    await ready();
    await waitFor(() => expect(todayCell().textContent).toBe('$53.00 · mark as of Oct 14'));
    expect(changeCell().textContent).toBe('—');
  });
});

describe('the button disabled and its reports', () => {
  const W176 = "Couldn't get prices. Try again later.";
  const W177 = 'Daily limit used up. Resets 9:30 AM.';

  it('should disable the button and report on the Trade page as on the Open list', async () => {
    // After the close the button is off with W174 and a press fetches nothing.
    vi.setSystemTime(new Date('2026-10-15T20:10:00Z'));
    const closed = tradePage();
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
    screen.getByText('Available while the market is open.');
    fireEvent.click(button());
    expect(closed.MarketData.recover).not.toHaveBeenCalled();
    cleanup();
    vi.setSystemTime(new Date(AT_1000));

    // No provider: W175, a link to Price data.
    const none = tradePage(thursday(), { configuration: { ...enabled, state: 'Disabled', providerId: null, keySaved: false } });
    await screen.findByText('Connect Price data first.');
    expect(screen.getByRole('link', { name: 'Connect Price data first.' }).getAttribute('href')).toBe('/price-data');
    fireEvent.click(button());
    expect(none.MarketData.recover).not.toHaveBeenCalled();
    cleanup();

    // Open: a failed press says W176 or W177, with focus still on the button; a press that works clears the words.
    const facade = tradePage();
    await ready();
    const recover = vi.mocked(facade.MarketData.recover);
    const pressed = button();
    pressed.focus();
    for (const [answer, words] of [
      [() => Promise.resolve(recovered([{ kind: 'Unreachable' }])), W176],
      [() => Promise.resolve(recovered([{ kind: 'RateLimited' }])), W177],
    ] as const) {
      recover.mockImplementationOnce(answer);
      fireEvent.click(button());
      expect((await screen.findByText(words)).textContent).toBe(words);
      await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
      expect(document.activeElement).toBe(pressed);
    }
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByText(W177)).toBeNull());

    // While a fetch runs the button is disabled and busy, with no extra words.
    let finish!: (value: unknown) => void;
    recover.mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
    fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('true'));
    expect(button().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button());
    expect(recover).toHaveBeenCalledTimes(4);
    await act(() => Promise.resolve(finish(recovered())));
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
  });
});

describe('a Trade with no held Instrument', () => {
  it('should show nothing provisional and no button on a Closed or Abandoned Trade page', async () => {
    for (const [view, heading] of [[closedDetailOf([PC1, PC2, X1, X2]), 'Closed'], [plannedDetail, 'Planned']] as const) {
      const facade = tradePage(view);
      await screen.findByRole('region', { name: 'State of play' });
      // Let the hook read the provider and the session, so a button that was going to appear has appeared.
      await waitFor(() => expect(facade.MarketData.query).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: 'Get latest prices' }), heading).toBeNull();
      expect(screen.queryByText(/provisional|Available while the market is open|Connect Price data first/), heading).toBeNull();
      expect(facade.MarketData.recover).not.toHaveBeenCalled();
      cleanup();
    }
  });
});

describe('a press whose re-read fails', () => {
  it('should keep the earlier figures and say so when the page cannot be read again after a press', async () => {
    const facade = tradePage(provisionalDetail());
    await ready();
    expect(screen.getAllByText('Prices at 2:15 PM · provisional')).toHaveLength(1);
    vi.mocked(facade.TradeViewsAndReporting.getTradeDetail).mockRejectedValue(new Error('unreadable'));
    fireEvent.click(button());
    await screen.findByText("Couldn't refresh the page. These are the earlier figures.");
    expect(screen.getAllByText('Prices at 2:15 PM · provisional')).toHaveLength(1);
    expect(screen.queryByText('Loading the Trade…')).toBeNull();
    expect(screen.queryByText(/couldn.t load this trade/i)).toBeNull();
  });

  it('should finish loading the replay when a refresh pressed during its first read fails', async () => {
    const facade = tradePage(provisionalDetail());
    // The first replay read never answers: the page is Ready with its replay Pending.
    vi.mocked(facade.TradeViewsAndReporting.replayTrade).mockReturnValue(new Promise(() => undefined) as never);
    await ready();
    fireEvent.click(screen.getByRole('tab', { name: /Journal/ }));
    const panel = () => screen.getByRole('tabpanel');
    expect(within(panel()).getByText('Loading the Trade…')).toBeTruthy();
    vi.mocked(facade.TradeViewsAndReporting.getTradeDetail).mockRejectedValue(new Error('unreadable'));
    fireEvent.click(button());
    await screen.findByText("Couldn't refresh the page. These are the earlier figures.");
    expect(within(panel()).queryByText('Loading the Trade…')).toBeNull();
  });
});
