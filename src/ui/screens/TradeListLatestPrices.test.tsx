// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { facadeDouble } from '../../../tests/support/facade-double.ts';
import { openItem } from '../../../tests/support/views-fixtures.ts';
import type { UiFacade } from '../../app/compose.ts';
import { Rational } from '../../domain/values/index.ts';
import { RuntimeContext } from '../runtime.tsx';
import { openRowsOf, TradeList } from './TradeList.tsx';

// T11.26: the Open list's "Get latest prices" and its provisional figures (D11 A341, A346, A347; W157, W173 to W178).

// Tuesday 2026-10-13: the session closes 16:00 New York (20:00Z) and completes at 20:30Z.
const AT_1000 = '2026-10-13T14:00:00Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(AT_1000) });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const stock = { ...openItem, tradeId: 'trade-abc', underlying: 'ABC' };
const longCall = { kind: 'Option', direction: 'Long', contracts: Rational.of(2n), expiration: '2026-11-20', strike: '55', right: 'Call' } as const;
const call = { ...openItem, tradeId: 'trade-xyz', underlying: 'XYZ', strategy: 'Long Call', summary: longCall };
const CALL_KEY = 'XYZ261120C00055000';

// Market Data names the latest session completed by the end of the exchange date: Tuesday's own session, or Friday's on the weekend.
const sessionAnswer = (request: { readonly context: { readonly asOf: string } }) => {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(request.context.asOf));
  // Tuesday's session is the latest completed one from 20:30Z; before that an earlier one's.
  const tuesdayDone = Date.parse(request.context.asOf) >= Date.parse('2026-10-13T20:30:00Z');
  return Promise.resolve(date === '2026-10-13' && tuesdayDone ? { kind: 'Session', tradingDate: '2026-10-13', openInstant: '2026-10-13T13:30:00Z', closeInstant: '2026-10-13T20:00:00Z' } : { kind: 'Session', tradingDate: '2026-10-09', openInstant: '2026-10-09T13:30:00Z', closeInstant: '2026-10-09T20:00:00Z' });
};
const enabled = { state: 'Enabled', revision: 1, providerId: 'p', keySaved: true } as const;
const recovered = (diagnostics: readonly unknown[] = [], provisional: readonly unknown[] = []) => ({ kind: 'Recovered', frames: [], resolutions: [], gaps: [], manualTasks: [], diagnostics, provisional }) as never;

let saveKey: (generation: number) => void;
// The shell's current key, read at answer time as the shell does (a screen that has gone cannot be asked).
let generationNow = 0;

function openList(items: readonly unknown[], options: { configuration?: unknown; recover?: unknown; writable?: boolean; setKeyRefused?: (refused: boolean) => void; keyGeneration?: number } = {}) {
  const facade = facadeDouble();
  vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue({ kind: 'Ready', view: { items }, binding: {} } as never);
  vi.mocked(facade.MarketData.getProviderConfiguration).mockResolvedValue((options.configuration ?? enabled) as never);
  vi.mocked(facade.MarketData.recover).mockResolvedValue((options.recover ?? recovered()) as never);
  vi.mocked(facade.MarketData.query).mockImplementation(sessionAnswer as never);
  generationNow = options.keyGeneration ?? 0;
  saveKey = (generation) => {
    generationNow = generation;
  };
  mount(facade, options.writable ?? true, options.setKeyRefused);
  return facade;
}

function mount(facade: UiFacade, writable = true, setKeyRefused?: (refused: boolean) => void) {
  return render(
    <RuntimeContext.Provider value={{ writable, timeZone: 'America/New_York', priceDataTo: '/price-data', report: () => undefined, setKeyRefused, keyGenerationNow: () => generationNow }}>
      <MemoryRouter initialEntries={['/']}>
        <TradeList facade={facade} />
      </MemoryRouter>
    </RuntimeContext.Provider>,
  );
}

const button = () => screen.getByRole('button', { name: 'Get latest prices' });
const ready = async () => {
  await screen.findByRole('table', { name: 'Open Trades' });
  await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'));
};

describe('Get latest prices', () => {
  it('should fetch every held Instrument and each held option Underlying on a press of Get latest prices, then re-read the list', async () => {
    const facade = openList([stock, call]);
    await ready();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    expect(browse).toHaveBeenCalledTimes(1);
    const pressed = button();
    fireEvent.click(pressed);
    await waitFor(() => expect(browse).toHaveBeenCalledTimes(2));
    const recover = vi.mocked(facade.MarketData.recover);
    expect(recover).toHaveBeenCalledTimes(1);
    const request = recover.mock.calls[0]![0];
    expect(request.context).toEqual({ kind: 'Current', asOf: AT_1000.replace('Z', '.000Z') });
    expect(request.instruments.map((i) => i.instrumentKey).sort()).toEqual(['ABC', CALL_KEY, 'XYZ'].sort());
    // The re-read happens after the fetch, and the same button is still on the page.
    expect(recover.mock.invocationCallOrder[0]!).toBeLessThan(browse.mock.invocationCallOrder[1]!);
    expect(browse).toHaveBeenLastCalledWith({ lifecycle: 'Open' });
    await waitFor(() => expect(button().getAttribute('aria-busy')).not.toBe('true'));
    expect(button()).toBe(pressed);
    expect(within(screen.getByRole('table', { name: 'Open Trades' })).getAllByRole('row')).toHaveLength(3);
  });
});

// A row valued from Provisional Prices (T11.25): its figures are already the provisional ones, with the prices' time.
const provisionalRow = <T extends { readonly underlying: string; readonly current: object }>(item: T, pricesAt: string, pnl: bigint, markValued: readonly string[] = []) => ({
  ...item,
  current: {
    ...item.current,
    currentMarkedPnl: { kind: 'Value', value: Rational.of(pnl, 100n) },
    currentMarkedPnlInPlanR: { kind: 'Unavailable', reason: 'NoPlanR' },
    provisional: { markValued, prices: [{ instrumentKey: item.underlying, price: '52', observedAt: pricesAt }], pricesAt },
  },
});
const rowOf = (underlying: string) => within(screen.getByRole('table', { name: 'Open Trades' })).getByRole('link', { name: underlying }).closest('tr')!;

describe('provisional figures', () => {
  it('should show the provisional line once above the rows with the latest prices time of the provisional rows and each provisional figure once', async () => {
    const abc = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const xyz = provisionalRow(call, '2026-10-13T19:10:00Z', 6789n);
    const other = { ...stock, tradeId: 'trade-def', underlying: 'DEF' };
    openList([abc, xyz, other]);
    await ready();
    const lines = screen.getAllByText(/^Prices at .* provisional$/);
    expect(lines.map((l) => l.textContent)).toEqual(['Prices at 3:15 PM · provisional']);
    const table = screen.getByRole('table', { name: 'Open Trades' });
    expect(lines[0]!.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Each figure is the row's own: its narrow-screen line and its column, never a second copy.
    expect(within(rowOf('ABC')).getAllByText(/\$123\.45/)).toHaveLength(2);
    expect(within(rowOf('XYZ')).getAllByText(/\$67\.89/)).toHaveLength(2);
    expect(within(table).queryAllByText(/\$123\.45/)).toHaveLength(2);
  });
});

describe('the provisional word of a row', () => {
  it('should add provisional to the figure and the accessible name of each provisional row and to no row without a price', async () => {
    const abc = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const other = { ...stock, tradeId: 'trade-def', underlying: 'DEF' };
    openList([abc, other]);
    await ready();
    expect(within(rowOf('ABC')).getAllByText(/provisional/).length).toBeGreaterThan(0);
    expect(rowOf('ABC').textContent).toMatch(/\$123\.45 · provisional/);
    expect(screen.getByRole('row', { name: /ABC.*provisional/ })).toBe(rowOf('ABC'));
    expect(rowOf('DEF').textContent).not.toMatch(/provisional/);
    expect(openRowsOf([abc, other] as never, 'America/New_York').rows.map((r) => /provisional/.test(r[3]!))).toEqual([true, false]);
  });
});

describe('the button\'s states', () => {
  const reason = (words: string) => screen.getByText(words);

  it('should disable the button with the market-open words outside a regular session, the connect words without a provider, offline words offline, and busy while a fetch runs', async () => {
    // 15:59 is inside the session; 16:10 and 16:40 are after the close; Saturday is no session.
    for (const [now, open] of [['2026-10-13T19:59:00Z', true], ['2026-10-13T20:10:00Z', false], ['2026-10-13T20:40:00Z', false], ['2026-10-17T15:00:00Z', false]] as const) {
      vi.setSystemTime(new Date(now));
      const facade = openList([stock]);
      await screen.findByRole('table', { name: 'Open Trades' });
      if (open) {
        await ready();
        expect(screen.queryByText('Available while the market is open.')).toBeNull();
        expect(facade.MarketData.query).toHaveBeenCalledWith({ kind: 'ResolveSession', context: { kind: 'Current', asOf: '2026-10-14T03:59:00.000Z' } });
      } else {
        await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
        reason('Available while the market is open.');
        fireEvent.click(button());
        expect(facade.MarketData.recover).not.toHaveBeenCalled();
      }
      cleanup();
    }
    vi.setSystemTime(new Date(AT_1000));

    // No provider, or one that needs its key again: the words link to Price data.
    for (const configuration of [{ ...enabled, state: 'Disabled', providerId: null, keySaved: false }, { ...enabled, state: 'NeedsSetup' }]) {
      const facade = openList([stock], { configuration });
      await screen.findByText('Connect Price data first.');
      expect(screen.getByRole('link', { name: 'Connect Price data first.' }).getAttribute('href')).toBe('/price-data');
      expect(button().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(button());
      expect(facade.MarketData.recover).not.toHaveBeenCalled();
      cleanup();
    }

    // Offline: disabled with words of this task's choosing.
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    openList([stock]);
    await waitFor(() => reason('Offline. Prices need a connection.'));
    expect(button().getAttribute('aria-disabled')).toBe('true');
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'));
    expect(screen.queryByText('Offline. Prices need a connection.')).toBeNull();
    online.mockRestore();
    cleanup();

    // A read-only Workspace can still press: nothing is written. While a fetch runs the button is disabled and busy, with no extra words.
    const facade = openList([stock], { writable: false });
    await ready();
    const wordsBefore = document.body.textContent;
    let finish!: (value: unknown) => void;
    vi.mocked(facade.MarketData.recover).mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
    fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('true'));
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(document.body.textContent).toBe(wordsBefore);
    fireEvent.click(button());
    expect(facade.MarketData.recover).toHaveBeenCalledTimes(1);
    await act(() => Promise.resolve(finish(recovered())));
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
    expect(button().getAttribute('aria-disabled')).toBe('false');
  });
});

describe('a list left open overnight', () => {
  it('should enable the button again on the next trading day when the list stays open overnight', async () => {
    // The screen's 10 s tick is the real timer here; capture it and fire it by hand after the clock moves.
    const ticks: Array<() => void> = [];
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 10_000) ticks.push(fn);
      return realSetInterval(fn, ms);
    }) as never);
    const facade = openList([stock]);
    await ready();

    // Past Tuesday's close the button is off; the next morning's session is Wednesday's.
    vi.setSystemTime(new Date('2026-10-13T21:00:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
    vi.mocked(facade.MarketData.query).mockResolvedValue({ kind: 'Session', tradingDate: '2026-10-14', openInstant: '2026-10-14T13:30:00Z', closeInstant: '2026-10-14T20:00:00Z' } as never);
    vi.setSystemTime(new Date('2026-10-14T14:00:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'));
    expect(screen.queryByText('Available while the market is open.')).toBeNull();
    spy.mockRestore();
  });
});

describe('a list left open before the open', () => {
  it('should disable the button with W174 before the open', async () => {
    // The screen's 10 s tick is the real timer here; capture it and fire it by hand after the clock moves.
    const ticks: Array<() => void> = [];
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 10_000) ticks.push(fn);
      return realSetInterval(fn, ms);
    }) as never);
    // 8:00 New York on Tuesday: the session's own date, an hour and a half before the open.
    vi.setSystemTime(new Date('2026-10-13T12:00:00Z'));
    const facade = openList([stock]);
    vi.mocked(facade.MarketData.query).mockResolvedValue({ kind: 'Session', tradingDate: '2026-10-13', openInstant: '2026-10-13T13:30:00Z', closeInstant: '2026-10-13T20:00:00Z' } as never);
    await screen.findByRole('table', { name: 'Open Trades' });
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
    screen.getByText('Available while the market is open.');
    fireEvent.click(button());
    expect(facade.MarketData.recover).not.toHaveBeenCalled();

    // At the open the same screen enables the button.
    vi.setSystemTime(new Date('2026-10-13T13:30:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'));
    expect(screen.queryByText('Available while the market is open.')).toBeNull();
    spy.mockRestore();
  });
});

describe('after a press', () => {
  const W176 = "Couldn't get prices. Try again later.";
  const W177 = 'Daily limit used up. Resets 9:30 AM.';

  it('should say the provider could not be reached or the daily limit is used up after a press, and name the mark behind a figure valued from a last Mark', async () => {
    // Unreachable, thrown, rejected and rate limited are each said; a press that works clears the words; focus stays on the button.
    const facade = openList([stock]);
    await ready();
    const recover = vi.mocked(facade.MarketData.recover);
    const pressed = button();
    pressed.focus();
    for (const [answer, words] of [
      [() => Promise.resolve(recovered([{ kind: 'Unreachable' }])), W176],
      [() => Promise.reject(new Error('down')), W176],
      [() => Promise.resolve({ kind: 'Rejected', issues: [] }), W176],
      [() => Promise.resolve(recovered([{ kind: 'RateLimited' }])), W177],
    ] as const) {
      recover.mockImplementationOnce(answer as never);
      fireEvent.click(button());
      expect((await screen.findByText(words)).textContent).toBe(words);
      expect(screen.queryByText(words === W176 ? W177 : W176)).toBeNull();
      await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
      expect(document.activeElement).toBe(pressed);
    }
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByText(W177)).toBeNull());
    cleanup();

    // A row valued from its last Mark says which: beside its P&L, in both of its places; a row valued from a price says nothing.
    const marked = provisionalRow({ ...stock, current: { ...stock.current, expectedMarkDate: '2026-11-27' } }, '2026-10-13T19:15:00Z', 12345n, ['ABC']);
    const priced = provisionalRow({ ...stock, tradeId: 'trade-def', underlying: 'DEF' }, '2026-10-13T19:15:00Z', 500n);
    openList([marked, priced]);
    await ready();
    expect(within(rowOf('ABC')).getAllByText(/mark as of Nov 27/)).toHaveLength(2);
    expect(within(rowOf('DEF')).queryByText(/mark as of/)).toBeNull();
    // The table as text says it too.
    expect(openRowsOf([marked, priced] as never, 'America/New_York').rows[0]![3]).toBe('+$123.45 · mark as of Nov 27 · provisional');
  });
});

describe('a refused key', () => {
  it('should tell the shell the key was refused when a press is answered Unauthorized, keep saying W176, and clear it when a later press works', async () => {
    const setKeyRefused = vi.fn();
    const facade = openList([stock], { setKeyRefused });
    await ready();
    const recover = vi.mocked(facade.MarketData.recover);
    recover.mockImplementationOnce(() => Promise.resolve(recovered([{ kind: 'Unauthorized' }])));
    fireEvent.click(button());
    expect(await screen.findByText("Couldn't get prices. Try again later.")).toBeTruthy();
    expect(setKeyRefused).toHaveBeenLastCalledWith(true);
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
    // The provider answered with a price and no refusal: it accepted the key.
    recover.mockImplementationOnce(() => Promise.resolve(recovered([], [{ instrumentKey: 'ABC', tradingDate: '2026-10-13', price: '1.00', observedAt: AT_1000, providerId: 'p' }])));
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByText("Couldn't get prices. Try again later.")).toBeNull());
    expect(setKeyRefused).toHaveBeenLastCalledWith(false);
  });

  it('should ignore a refusal answered to a press made under an earlier key', async () => {
    const setKeyRefused = vi.fn();
    const facade = openList([stock], { setKeyRefused, keyGeneration: 0 });
    await ready();
    let answer!: (result: never) => void;
    vi.mocked(facade.MarketData.recover).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve as (result: never) => void)));
    fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('true'));
    // A new key is saved while the press is out.
    saveKey(1);
    answer(recovered([{ kind: 'Unauthorized' }]));
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
    expect(setKeyRefused).not.toHaveBeenCalled();
  });

  it('should ignore a refusal answered after the screen was left and a key was saved', async () => {
    const setKeyRefused = vi.fn();
    const facade = openList([stock], { setKeyRefused, keyGeneration: 0 });
    await ready();
    let answer!: (result: never) => void;
    vi.mocked(facade.MarketData.recover).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve as (result: never) => void)));
    fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('true'));
    // The trader goes to Price data (this screen unmounts) and saves a new key; then the old answer arrives.
    cleanup();
    saveKey(1);
    answer(recovered([{ kind: 'Unauthorized' }]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(setKeyRefused).not.toHaveBeenCalled();
  });

  it.each([
    ['the provider could not be reached', [{ kind: 'Unreachable' }]],
    ['the provider is not set up', [{ kind: 'NeedsSetup' }]],
    ['nothing was asked of the provider', []],
  ])('should keep the refusal when a later press got no answer from the provider, as when %s', async (_, diagnostics) => {
    const setKeyRefused = vi.fn();
    const facade = openList([stock], { setKeyRefused });
    await ready();
    vi.mocked(facade.MarketData.recover).mockImplementationOnce(() => Promise.resolve(recovered(diagnostics)));
    fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('true'));
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
    expect(setKeyRefused).not.toHaveBeenCalledWith(false);
  });
});

describe('a Mark missing under provisional figures', () => {
  it('should name the Expected Mark Date, not the open session, in the Mark missing words of a provisional row', () => {
    // The contract has no price and no Monday Mark: the provisional valuation says it is missing "today", while the Mark missing is Monday's.
    const unavailable = { kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'ABC' }, date: '2026-10-13' };
    const row = provisionalRow({ ...stock, current: { ...stock.current, expectedMarkDate: '2026-10-12', currentMarkedPnl: unavailable } }, '2026-10-13T19:15:00Z', 0n, ['ABC']);
    const provisional = { ...row, current: { ...row.current, currentMarkedPnl: unavailable } };
    expect(openRowsOf([provisional] as never, 'America/New_York').rows[0]![3]).toBe('Mark missing: ABC, Mon Oct 12 · mark as of Oct 12 · provisional');
  });
});

describe('after a reload or the session completes', () => {
  it('should show the Mark-based figures again after a reload and once the session completes', async () => {
    const priced = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n, ['ABC']);
    const facade = openList([{ ...priced, current: { ...priced.current, expectedMarkDate: '2026-10-12' } }]);
    await ready();
    expect(screen.getByText('Prices at 3:15 PM · provisional')).toBeTruthy();
    expect(within(rowOf('ABC')).getAllByText(/\+\$123\.45 · mark as of Oct 12/)).toHaveLength(2);

    // The session completes: Market Data has dropped its prices, so the next read has only the Mark-based figures.
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue({ kind: 'Ready', view: { items: [stock] }, binding: {} } as never);
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByText(/provisional/)).toBeNull());
    expect(screen.queryByText(/mark as of/)).toBeNull();
    expect(within(rowOf('ABC')).queryByText(/\$123\.45/)).toBeNull();
    cleanup();

    // A reload holds no price: a new page reads the Mark-based figures.
    openList([stock]);
    await ready();
    expect(screen.queryByText(/provisional/)).toBeNull();
    expect(screen.queryByText(/mark as of/)).toBeNull();
  });
});

describe('a list left open past the session', () => {
  it('should show the Mark-based figures once the session completes while the list stays open', async () => {
    // The screen's 10 s tick is the real timer here; capture it and fire it by hand after the clock moves.
    const ticks: Array<() => void> = [];
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 10_000) ticks.push(fn);
      return realSetInterval(fn, ms);
    }) as never);
    const priced = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const facade = openList([priced]);
    await ready();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    expect(screen.getByText('Prices at 3:15 PM · provisional')).toBeTruthy();
    browse.mockResolvedValue({ kind: 'Ready', view: { items: [stock] }, binding: {} } as never);

    // After the close and before the completion Market Data still holds the prices: nothing is read again.
    vi.setSystemTime(new Date('2026-10-13T20:10:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
    expect(browse).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Prices at 3:15 PM · provisional')).toBeTruthy();

    // Once the session completes the list is read once, with no press.
    vi.setSystemTime(new Date('2026-10-13T20:31:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(screen.queryByText(/provisional/)).toBeNull());
    expect(within(rowOf('ABC')).queryByText(/\$123\.45/)).toBeNull();
    expect(browse).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-10-13T20:32:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await act(() => Promise.resolve());
    expect(browse).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe('a list left open past a night', () => {
  it('should show the Mark-based figures when the screen wakes on a later day after the session completed', async () => {
    // The screen's 10 s tick is the real timer here; capture it and fire it by hand after the clock moves.
    const ticks: Array<() => void> = [];
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 10_000) ticks.push(fn);
      return realSetInterval(fn, ms);
    }) as never);
    const priced = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const facade = openList([priced]);
    await ready();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    expect(screen.getByText('Prices at 3:15 PM · provisional')).toBeTruthy();
    browse.mockResolvedValue({ kind: 'Ready', view: { items: [stock] }, binding: {} } as never);

    // The laptop sleeps through the completion and wakes at 9:00 New York on Wednesday: that day's session is not complete, Tuesday's is the latest completed one.
    const tuesday = { kind: 'Session', tradingDate: '2026-10-13', openInstant: '2026-10-13T13:30:00Z', closeInstant: '2026-10-13T20:00:00Z' };
    const wednesday = { kind: 'Session', tradingDate: '2026-10-14', openInstant: '2026-10-14T13:30:00Z', closeInstant: '2026-10-14T20:00:00Z' };
    vi.mocked(facade.MarketData.query).mockImplementation(((request: { context: { asOf: string } }) => Promise.resolve(Date.parse(request.context.asOf) < Date.parse('2026-10-14T20:30:00Z') && request.context.asOf.startsWith('2026-10-14T13') ? tuesday : wednesday)) as never);
    vi.setSystemTime(new Date('2026-10-14T13:00:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(screen.queryByText(/provisional/)).toBeNull());
    expect(within(rowOf('ABC')).queryByText(/\$123\.45/)).toBeNull();
    expect(browse).toHaveBeenCalledTimes(2);

    // Read once: later ticks of the same day read nothing more.
    vi.setSystemTime(new Date('2026-10-14T13:01:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await act(() => Promise.resolve());
    expect(browse).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe('a list still loading at the completion', () => {
  it('should re-read after the completion when the list was still loading at the completion', async () => {
    const ticks: Array<() => void> = [];
    const realSetInterval = globalThis.setInterval;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === 10_000) ticks.push(fn);
      return realSetInterval(fn, ms);
    }) as never);
    const priced = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const facade = facadeDouble();
    // The first read straddles the completion: it is still pending when the session completes, and answers with the provisional figures.
    let answerFirst: (value: never) => void = () => undefined;
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve as never)) as never);
    browse.mockResolvedValue({ kind: 'Ready', view: { items: [stock] }, binding: {} } as never);
    vi.mocked(facade.MarketData.getProviderConfiguration).mockResolvedValue(enabled);
    vi.mocked(facade.MarketData.query).mockImplementation(sessionAnswer as never);
    mount(facade);
    await waitFor(() => expect(facade.MarketData.query).toHaveBeenCalled());
    await act(() => Promise.resolve());

    vi.setSystemTime(new Date('2026-10-13T20:31:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(browse).toHaveBeenCalledTimes(2));
    // The list was loading, so that re-read found nothing to change; the first read now lands.
    await act(async () => {
      answerFirst({ kind: 'Ready', view: { items: [priced] }, binding: {} } as never);
      await Promise.resolve();
    });
    await screen.findByText('Prices at 3:15 PM · provisional');

    // A later tick reads again, now that the list is there to show it.
    vi.setSystemTime(new Date('2026-10-13T20:32:00Z'));
    act(() => ticks.forEach((tick) => tick()));
    await waitFor(() => expect(screen.queryByText(/provisional/)).toBeNull());
    expect(browse).toHaveBeenCalledTimes(3);
    spy.mockRestore();
  });
});

describe('a failed re-read', () => {
  it('should keep the last figures and say so when the re-read after a press fails', async () => {
    const priced = provisionalRow(stock, '2026-10-13T19:15:00Z', 12345n);
    const facade = openList([priced]);
    await ready();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(button());
    const words = await screen.findByText("Couldn't refresh the list. These are the earlier figures.");
    expect(words.getAttribute('role')).toBe('status');
    expect(screen.getByText('Prices at 3:15 PM · provisional')).toBeTruthy();
    expect(within(rowOf('ABC')).getAllByText(/\$123\.45/)).toHaveLength(2);
    await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));

    // The next press that reads the list again clears the words.
    fireEvent.click(button());
    await waitFor(() => expect(screen.queryByText(/Couldn't refresh/)).toBeNull());
  });
});
