// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { facadeDouble } from '../../../tests/support/facade-double.ts';
import { openItem, plannedItem } from '../../../tests/support/views-fixtures.ts';
import type { UiFacade } from '../../app/compose.ts';
import type { MeterReading } from '../../app/types.ts';
import { Rational } from '../../domain/values/index.ts';
import { settlementDueFigure } from '../figures.ts';
import { RuntimeContext } from '../runtime.tsx';
import { openRowsOf, TradeList } from './TradeList.tsx';

afterEach(cleanup);

function renderList(facade: UiFacade, entry = '/?lifecycle=Planned') {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <TradeList facade={facade} />
    </MemoryRouter>,
  );
}

const readyPage = (items: readonly unknown[]) => ({ kind: 'Ready', view: { items }, binding: {} }) as never;

describe('lifecycle tabs', () => {
  it('should show Open, Planned, and Closed tabs as a tablist with Open selected by default', async () => {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([]));
    renderList(facade, '/');
    const tablist = screen.getByRole('tablist', {
      name: 'Trades by lifecycle',
    });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Open', 'Planned', 'Closed']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(screen.getByRole('tabpanel', { name: 'Open' })).toBeTruthy();
    expect(vi.mocked(facade.TradeViewsAndReporting.browseTrades)).toHaveBeenCalledWith({ lifecycle: 'Open' });
    await screen.findByText(/no open trades/i);

    // One tab stop; the arrow keys move between the tabs.
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Planned' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Planned' }));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Planned' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Closed' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Closed' }));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Closed' }), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Open' }));
  });

  it('should request a fresh page on every tab switch', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockResolvedValue(readyPage([]));
    renderList(facade, '/');
    await screen.findByText(/no open trades/i);

    fireEvent.click(screen.getByRole('tab', { name: 'Planned' }));
    expect(screen.getByRole('tab', { name: 'Planned' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText(/no planned trades yet/i)).toBeTruthy();

    // Returning to Open asks again rather than showing the earlier page as current.
    browse.mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.click(screen.getByRole('tab', { name: 'Open' }));
    expect(screen.getByRole('status').textContent).toMatch(/loading open trades/i);
    expect(browse.mock.calls.map(([request]) => request)).toEqual([{ lifecycle: 'Open' }, { lifecycle: 'Planned' }, { lifecycle: 'Open' }]);
  });
});

function renderOpen(facade: UiFacade, writable = true) {
  render(
    <RuntimeContext.Provider value={{ writable, report: () => undefined }}>
      <MemoryRouter initialEntries={['/']}>
        <TradeList facade={facade} />
      </MemoryRouter>
    </RuntimeContext.Provider>,
  );
}

const marks = (name: string) => performance.getEntriesByName(name, 'mark').length;

describe('Trades heading', () => {
  it('should show an h1 Trades above the tabs in the Loading, Ready, Empty, and Error states of both tabs', async () => {
    const states = {
      Loading: () => new Promise<never>(() => undefined),
      Ready: (lifecycle: string) => Promise.resolve(readyPage([lifecycle === 'Open' ? openItem : plannedItem])),
      Empty: () => Promise.resolve(readyPage([])),
      Error: () => Promise.reject(new Error('down')),
    };
    for (const lifecycle of ['Open', 'Planned']) {
      for (const [name, respond] of Object.entries(states)) {
        const facade = facadeDouble();
        vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockImplementation(() => respond(lifecycle));
        renderList(facade, `/?lifecycle=${lifecycle}`);
        if (name === 'Ready') await screen.findByRole('table');
        if (name === 'Empty') await screen.findByText(/no (open|planned) trades/i);
        if (name === 'Error') await screen.findByText(/couldn.t load/i);
        const headings = screen.getAllByRole('heading', { level: 1 });
        expect(headings.map((h) => h.textContent), `${lifecycle} ${name}`).toEqual(['Trades']);
        const tablist = screen.getByRole('tablist', { name: 'Trades by lifecycle' });
        expect(headings[0]!.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING, `${lifecycle} ${name} order`).toBeTruthy();
        cleanup();
      }
    }
  });
});

describe('Open list', () => {
  beforeEach(() => performance.clearMarks());

  it('should render distinct Loading, Ready, Empty explaining that recording an entry on a Planned Trade opens it, and Error with Retry states', async () => {
    const loading = facadeDouble();
    vi.mocked(loading.TradeViewsAndReporting.browseTrades).mockReturnValue(new Promise(() => undefined));
    renderOpen(loading);
    expect(screen.getByRole('status').textContent).toMatch(/loading open trades/i);
    expect(screen.queryByText(/no open trades/i)).toBeNull();
    expect(marks('tj:open-list-ready')).toBe(0);
    cleanup();

    const ready = facadeDouble();
    vi.mocked(ready.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([openItem]));
    renderOpen(ready);
    expect(await screen.findByRole('table', { name: 'Open Trades' })).toBeTruthy();
    // The benchmark's marks (T2.21): the Open list is complete, and the first one while Writable is interactive.
    // The marks come from the list's effect, which can run just after the table is visible.
    await waitFor(() => expect(marks('tj:open-list-ready')).toBe(1));
    expect(marks('tj:interactive')).toBe(1);
    cleanup();

    const empty = facadeDouble();
    vi.mocked(empty.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([]));
    renderOpen(empty);
    expect(await screen.findByText(/no open trades/i)).toBeTruthy();
    expect(screen.getByText(/recording an entry on a planned trade opens it/i)).toBeTruthy();
    await waitFor(() => expect(marks('tj:open-list-ready')).toBe(2));
    expect(marks('tj:interactive')).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Show Planned Trades' }));
    expect(screen.getByRole('tab', { name: 'Planned' }).getAttribute('aria-selected')).toBe('true');
    cleanup();

    const failing = facadeDouble();
    vi.mocked(failing.TradeViewsAndReporting.browseTrades)
      .mockResolvedValueOnce({ kind: 'ChangedDuringAssembly' })
      .mockRejectedValueOnce(new Error('storage'))
      .mockResolvedValueOnce(readyPage([]));
    renderOpen(failing);
    expect(await screen.findByText(/couldn’t load your open trades/i)).toBeTruthy();
    expect(screen.queryByText(/no open trades/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/couldn’t load your open trades/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/no open trades/i)).toBeTruthy();
    await waitFor(() => expect(marks('tj:open-list-ready')).toBe(3));
  });
});

describe('Planned list', () => {
  it('should render distinct Loading, Ready, Empty (with a New Plan action), and Error (with Retry) states', async () => {
    const loading = facadeDouble();
    vi.mocked(loading.TradeViewsAndReporting.browseTrades).mockReturnValue(new Promise(() => undefined));
    renderList(loading);
    expect(screen.getByRole('status').textContent).toMatch(/loading planned trades/i);
    cleanup();

    const ready = facadeDouble();
    vi.mocked(ready.TradeViewsAndReporting.browseTrades).mockResolvedValue({ kind: 'Ready', view: { items: [plannedItem] }, binding: {} } as never);
    renderList(ready);
    expect(await screen.findByRole('table', { name: 'Planned Trades' })).toBeTruthy();
    cleanup();

    const empty = facadeDouble();
    vi.mocked(empty.TradeViewsAndReporting.browseTrades).mockResolvedValue({ kind: 'Ready', view: { items: [] }, binding: {} } as never);
    renderList(empty);
    expect(await screen.findByText(/no planned trades yet/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New Plan' }).getAttribute('href')).toBe('/plans/new');
    cleanup();

    const failing = facadeDouble();
    vi.mocked(failing.TradeViewsAndReporting.browseTrades)
      .mockResolvedValueOnce({ kind: 'ChangedDuringAssembly' })
      .mockResolvedValueOnce({ kind: 'Ready', view: { items: [] }, binding: {} } as never);
    renderList(failing);
    expect(await screen.findByText(/couldn’t load your planned trades/i)).toBeTruthy();
    screen.getByRole('button', { name: 'Retry' }).click();
    expect(await screen.findByText(/no planned trades yet/i)).toBeTruthy();
  });
});

// T-A as the Closed list shows it: 100 shares at an average $50.18 sold for a net $248.00, closed
// 2026-10-14 02:30 UTC, which is the evening of the 13th in the Workspace zone.
const closedItem = {
  tradeId: 'trade-7',
  underlying: 'XYZ',
  strategy: 'Long Stock',
  account: 'Roth IRA',
  institution: 'Fidelity',
  summary: { kind: 'Stock', direction: 'Long', quantity: Rational.of(100n), price: Rational.of(2509n, 50n) },
  netRealizedPnl: Rational.of(248n),
  realizedR: { kind: 'Value', value: Rational.of(62n, 25n) },
  terminalDisposition: { kind: 'Value', value: [{ mechanism: 'Executions', quantity: Rational.of(100n) }] },
  closeReason: { id: 'cr-1', label: 'Target reached' },
  terminalTime: '2026-10-14T02:30:00Z',
  deviationCount: 0,
  reflectionOwed: false,
  integrity: 'Agrees',
};

// A null zone is a runtime that does not know the Workspace zone.
function renderClosed(facade: UiFacade, timeZone: string | null = 'America/New_York') {
  render(
    <RuntimeContext.Provider value={{ writable: true, ...(timeZone === null ? {} : { timeZone }), report: () => undefined }}>
      <MemoryRouter initialEntries={['/?lifecycle=Closed']}>
        <TradeList facade={facade} />
      </MemoryRouter>
    </RuntimeContext.Provider>,
  );
}

describe('Closed list (A95)', () => {
  it('should render distinct Loading, Ready, Empty, and Error states, and rows with signed realized P&L, Realized R, Closed via sale, Close Reason, close date, and indicators with text, numbers right-aligned in tabular numerals', async () => {
    const loading = facadeDouble();
    vi.mocked(loading.TradeViewsAndReporting.browseTrades).mockReturnValue(new Promise(() => undefined));
    renderClosed(loading);
    expect(screen.getByRole('status').textContent).toMatch(/loading closed trades/i);
    expect(screen.queryByText(/no closed trades/i)).toBeNull();
    expect(vi.mocked(loading.TradeViewsAndReporting.browseTrades)).toHaveBeenCalledWith({ lifecycle: 'Closed' });
    cleanup();

    const loss = {
      ...closedItem,
      tradeId: 'trade-8',
      underlying: 'DEF',
      netRealizedPnl: Rational.of(-25n, 2n),
      realizedR: { kind: 'Value', value: Rational.of(-1n, 20n) },
      closeReason: { id: 'cr-2', label: 'Stop triggered' },
      deviationCount: 2,
      reflectionOwed: true,
    };
    const ready = facadeDouble();
    vi.mocked(ready.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([closedItem, loss]));
    renderClosed(ready);
    const table = await screen.findByRole('table', { name: 'Closed Trades' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Underlying', 'Trade', 'Realized P&L', 'Realized R', 'Disposition', 'Close Reason', 'Close date', 'Account']);
    const [, gain, lost] = within(table).getAllByRole('row');
    const gainCells = within(gain!).getAllByRole('cell');
    expect(gainCells.map((c) => c.textContent)).toEqual([
      'XYZ',
      'Long 100 shares @ $50.18 Realized P&L +$248.00 · Realized R +2.48R',
      '+$248.00',
      '+2.48R',
      'Closed via sale',
      'Target reached',
      '2026-10-13',
      'Fidelity — Roth IRA',
    ]);
    expect(within(gain!).getByRole('link', { name: 'XYZ' }).getAttribute('href')).toBe('/trades/trade-7');
    expect(within(gainCells[1]!).getByText('Realized P&L +$248.00 · Realized R +2.48R').className).toBe('trade-line');
    // An agreeing row with nothing owed and no Deviation shows no indicator.
    expect(within(gain!).queryByText(/disagree|reflection owed|deviation/i)).toBeNull();
    const lostCells = within(lost!).getAllByRole('cell');
    // A loss carries the formats' own minus sign (U+2212).
    expect(lostCells.map((c) => c.textContent).slice(1, 4)).toEqual(['Long 100 shares @ $50.18 Reflection owed 2 Deviations Realized P&L −$12.50 · Realized R −0.05R', '−$12.50', '−0.05R']);
    expect(within(lostCells[1]!).getByText('Reflection owed').className).toBe('badge');
    // The figures are right-aligned tabular numerals, header and cell alike.
    for (const column of [2, 3]) {
      expect(within(table).getAllByRole('columnheader')[column]!.className).toContain('number');
      expect(gainCells[column]!.className).toContain('number');
      expect(lostCells[column]!.className).toContain('number');
    }
    cleanup();

    const empty = facadeDouble();
    vi.mocked(empty.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([]));
    renderClosed(empty);
    expect(await screen.findByText(/no closed trades yet/i)).toBeTruthy();
    expect(screen.getByText(/a trade appears here once its exit is recorded/i)).toBeTruthy();
    cleanup();

    const failing = facadeDouble();
    vi.mocked(failing.TradeViewsAndReporting.browseTrades)
      .mockResolvedValueOnce({ kind: 'ChangedDuringAssembly' })
      .mockRejectedValueOnce(new Error('storage'))
      .mockResolvedValueOnce(readyPage([]));
    renderClosed(failing);
    expect(await screen.findByText(/couldn’t load your closed trades/i)).toBeTruthy();
    expect(screen.queryByText(/no closed trades/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/couldn’t load your closed trades/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/no closed trades yet/i)).toBeTruthy();
  });

  it('should show an incoherent Closed row with Facts cannot be replayed and Not available in place of its realized figures, keeping its Close Reason, close date and account', async () => {
    const { strategy, account, institution, closeReason, terminalTime } = closedItem;
    const incoherent = { tradeId: 'trade-9', underlying: 'GHI', strategy, account, institution, closeReason, terminalTime, deviationCount: 0, reflectionOwed: true, integrity: 'Disagrees' };
    const disagreeing = { ...closedItem, tradeId: 'trade-10', underlying: 'JKL', integrity: 'Disagrees' };
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([incoherent, disagreeing]));
    renderClosed(facade);
    const table = await screen.findByRole('table', { name: 'Closed Trades' });
    const [, broken, flagged] = within(table).getAllByRole('row');
    expect(within(broken!).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      'GHI',
      "Not available Facts can't be replayed Reflection owed Realized P&L Not available · Realized R Not available",
      'Not available',
      'Not available',
      'Not available',
      'Target reached',
      '2026-10-13',
      'Fidelity — Roth IRA',
    ]);
    expect(within(broken!).getByRole('link', { name: 'GHI' }).getAttribute('href')).toBe('/trades/trade-9');
    expect(within(flagged!).getAllByRole('cell')[1]!.textContent).toBe('Long 100 shares @ $50.18 Records disagree Realized P&L +$248.00 · Realized R +2.48R');
    expect(within(flagged!).getByText('Records disagree').getAttribute('data-tone')).toBe('warning');
  });

  it('should show the close date as Not available when the Workspace zone is unknown, rather than a date in some other zone', async () => {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([closedItem]));
    renderClosed(facade, null);
    const table = await screen.findByRole('table', { name: 'Closed Trades' });
    expect(within(within(table).getAllByRole('row')[1]!).getAllByRole('cell')[6]!.textContent).toBe('Not available');
  });
});

describe('Closed list paging (T6.18-B1)', () => {
  const closedAt = (id: string) => ({ ...closedItem, tradeId: id, underlying: id.toUpperCase() });
  const page = (ids: readonly string[], nextCursor?: string) => ({ kind: 'Ready', view: { items: ids.map(closedAt), ...(nextCursor ? { nextCursor } : {}) }, binding: {} }) as never;
  const symbols = () => within(screen.getByRole('table', { name: 'Closed Trades' })).getAllByRole('link').map((l) => l.textContent);
  const deferred = () => {
    let resolve!: (value: never) => void;
    const promise = new Promise<never>((res) => {
      resolve = res;
    });
    return { promise, resolve };
  };

  it('should append the next page in order with Show more closed trades, ask with the cursor, hold the rows and the button busy while it loads, and drop the button when no cursor remains', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    const second = deferred();
    browse.mockResolvedValueOnce(page(['aaa', 'bbb'], 'cursor-1')).mockReturnValueOnce(second.promise);
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    expect(symbols()).toEqual(['AAA', 'BBB']);

    const more = screen.getByRole('button', { name: 'Show more closed trades' });
    more.focus();
    fireEvent.click(more);
    expect(browse.mock.calls.map(([request]) => request)).toEqual([{ lifecycle: 'Closed' }, { lifecycle: 'Closed', cursor: 'cursor-1' }]);
    // The rows stay, the button shows it is busy and cannot be pressed twice.
    expect(symbols()).toEqual(['AAA', 'BBB']);
    const busy = screen.getByRole('button', { name: 'Loading more closed trades…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(busy);
    expect(browse).toHaveBeenCalledTimes(2);

    second.resolve(page(['ccc', 'ddd']));
    expect(await screen.findByText('2 more closed trades shown.')).toBeTruthy();
    expect(symbols()).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    expect(screen.queryByRole('button', { name: /closed trades/i })).toBeNull();
    // With the button gone, focus moves to the first new row.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'CCC' })));
  });

  it('should reload from the first page and say the list was refreshed when the cursor has expired, never the generic error', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse
      .mockResolvedValueOnce(page(['aaa'], 'cursor-1'))
      .mockResolvedValueOnce({ kind: 'Rejected', reason: 'CursorExpired' })
      .mockResolvedValueOnce(page(['new', 'aaa'], 'cursor-2'))
      .mockReturnValueOnce(new Promise(() => undefined));
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    fireEvent.click(screen.getByRole('button', { name: 'Show more closed trades' }));
    expect(await screen.findByText('The list was refreshed because your journal changed. Showing from the first page.')).toBeTruthy();
    expect(browse.mock.calls.map(([request]) => request)).toEqual([{ lifecycle: 'Closed' }, { lifecycle: 'Closed', cursor: 'cursor-1' }, { lifecycle: 'Closed' }]);
    expect(symbols()).toEqual(['NEW', 'AAA']);
    expect(screen.queryByText(/couldn’t load/i)).toBeNull();
    // The new first page's own cursor leads on.
    fireEvent.click(screen.getByRole('button', { name: 'Show more closed trades' }));
    expect(browse).toHaveBeenLastCalledWith({ lifecycle: 'Closed', cursor: 'cursor-2' });
  });

  it('should keep the loaded rows and show the failure beside a Retry when a next page fails, then append it on Retry', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockResolvedValueOnce(page(['aaa'], 'cursor-1')).mockRejectedValueOnce(new Error('storage')).mockResolvedValueOnce(page(['bbb']));
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    fireEvent.click(screen.getByRole('button', { name: 'Show more closed trades' }));
    expect(await screen.findByText('We couldn’t load more closed trades. Nothing was changed.')).toBeTruthy();
    expect(symbols()).toEqual(['AAA']);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('1 more closed trade shown.')).toBeTruthy();
    expect(browse.mock.calls.map(([request]) => request)).toEqual([{ lifecycle: 'Closed' }, { lifecycle: 'Closed', cursor: 'cursor-1' }, { lifecycle: 'Closed', cursor: 'cursor-1' }]);
    expect(symbols()).toEqual(['AAA', 'BBB']);
  });

  it('should discard a late next page after a tab switch, and start again from the first page on return', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    const late = deferred();
    browse
      .mockResolvedValueOnce(page(['aaa'], 'cursor-1'))
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(readyPage([]))
      .mockResolvedValueOnce(page(['aaa'], 'cursor-1'));
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    fireEvent.click(screen.getByRole('button', { name: 'Show more closed trades' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Planned' }));
    await screen.findByText(/no planned trades yet/i);
    fireEvent.click(screen.getByRole('tab', { name: 'Closed' }));
    await screen.findByRole('table', { name: 'Closed Trades' });
    await act(() => {
      late.resolve(page(['zzz']));
      return Promise.resolve();
    });
    expect(symbols()).toEqual(['AAA']);
    expect(browse.mock.calls[3]![0]).toEqual({ lifecycle: 'Closed' });
    expect(screen.getByRole('button', { name: 'Show more closed trades' })).toBeTruthy();
  });

  it('should move focus to the refreshed status line when a cursor-expired reload leaves no Show more button, instead of dropping it to the page', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockResolvedValueOnce(page(['aaa'], 'cursor-1')).mockResolvedValueOnce({ kind: 'Rejected', reason: 'CursorExpired' }).mockResolvedValueOnce(page(['new', 'aaa']));
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    const button = screen.getByRole('button', { name: 'Show more closed trades' });
    button.focus();
    fireEvent.click(button);
    const status = await screen.findByText('The list was refreshed because your journal changed. Showing from the first page.');
    expect(screen.queryByRole('button', { name: /closed trades/i })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(status));
  });

  it('should move focus to the empty message when a cursor-expired reload finds no closed trades', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    browse.mockResolvedValueOnce(page(['aaa'], 'cursor-1')).mockResolvedValueOnce({ kind: 'Rejected', reason: 'CursorExpired' }).mockResolvedValueOnce(page([]));
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    const button = screen.getByRole('button', { name: 'Show more closed trades' });
    button.focus();
    fireEvent.click(button);
    const empty = await screen.findByText(/no closed trades yet/i);
    // Focus moves in an effect after the commit that shows the message, so wait for it.
    await waitFor(() => expect(document.activeElement).toBe(empty));
  });

  it('should leave focus where the trader moved it when the final page arrives late', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    const second = deferred();
    browse.mockResolvedValueOnce(page(['aaa', 'bbb'], 'cursor-1')).mockReturnValueOnce(second.promise);
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    const button = screen.getByRole('button', { name: 'Show more closed trades' });
    button.focus();
    fireEvent.click(button);
    // While the page loads, the trader moves on to another control.
    const planned = screen.getByRole('tab', { name: 'Planned' });
    planned.focus();
    await act(() => {
      second.resolve(page(['ccc', 'ddd']));
      return Promise.resolve();
    });
    expect(await screen.findByText('2 more closed trades shown.')).toBeTruthy();
    expect(symbols()).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    expect(document.activeElement).toBe(planned);
  });

  it('should leave focus on the page when the trader clicked blank space while the final page loaded, since the Show more button no longer held it', async () => {
    const facade = facadeDouble();
    const browse = vi.mocked(facade.TradeViewsAndReporting.browseTrades);
    const second = deferred();
    browse.mockResolvedValueOnce(page(['aaa', 'bbb'], 'cursor-1')).mockReturnValueOnce(second.promise);
    renderClosed(facade);
    await screen.findByRole('table', { name: 'Closed Trades' });
    const button = screen.getByRole('button', { name: 'Show more closed trades' });
    button.focus();
    fireEvent.click(button);
    // A click on blank, non-focusable space leaves focus on the page.
    button.blur();
    expect(document.activeElement).toBe(document.body);
    await act(() => {
      second.resolve(page(['ccc', 'ddd']));
      return Promise.resolve();
    });
    expect(await screen.findByText('2 more closed trades shown.')).toBeTruthy();
    expect(symbols()).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Trades table columns', () => {
  const disagreeing = { ...openItem, tradeId: 'trade-3', underlying: 'DEF', openQuantity: Rational.of(241n, 2n), entryStatus: 'Resolved', integrity: 'Disagrees' };

  async function openTable(items: readonly unknown[]) {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderOpen(facade);
    return screen.findByRole('table', { name: 'Open Trades' });
  }

  async function plannedTable(items: readonly unknown[]) {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderList(facade);
    return screen.findByRole('table', { name: 'Planned Trades' });
  }

  it('should show the Open columns in order Underlying, Trade, Net cost, P&L, Entry, Account, with Underlying a link named by the symbol, and no Fees, Integrity, Deviations or Last activity column', async () => {
    const table = await openTable([openItem]);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Underlying', 'Trade', 'Net cost', 'P&L', 'Entry', 'Account']);
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getAllByRole('cell')).toHaveLength(6);
    expect(within(row).getAllByRole('cell')[0]!.textContent).toBe('ABC');
    expect(within(row).getByRole('link', { name: 'ABC' }).getAttribute('href')).toBe('/trades/trade-2');
  });

  it('should show the Planned columns in order Underlying, Trade, 1R, Reward : risk, Entry, Account, with no Planned reward or Plan time column', async () => {
    const table = await plannedTable([plannedItem]);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Underlying', 'Trade', '1R', 'Reward : risk', 'Entry', 'Account']);
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getAllByRole('cell')).toHaveLength(6);
    expect(within(row).getByRole('link', { name: 'XYZ' }).getAttribute('href')).toBe('/trades/trade-1');
  });

  it('should show the Trade cell summary text and, on a second line, Net cost 3,007.00 for Open or 1R 250.00 and Reward : risk 2.4 for Planned', async () => {
    const open = await openTable([openItem]);
    const openCell = within(within(open).getAllByRole('row')[1]!).getAllByRole('cell')[1]!;
    expect(openCell.textContent).toBe('Long 60 shares @ $50.10 Net cost $3,007.00 · P&L Awaiting the close after Tue Oct 13');
    // T2.62: the "@" and its price sit in one no-wrap span, so the summary text has no break between them.
    expect(within(openCell).getByText('@ $50.10').className).toBe('nowrap');
    expect(within(openCell).getByText('Net cost $3,007.00 · P&L Awaiting the close after Tue Oct 13').className).toBe('trade-line');
    // The Net cost column carries the same figure for the wide layout.
    expect(within(within(open).getAllByRole('row')[1]!).getAllByRole('cell')[2]!.textContent).toBe('$3,007.00');
    cleanup();

    const planned = await plannedTable([plannedItem]);
    const plannedCell = within(within(planned).getAllByRole('row')[1]!).getAllByRole('cell')[1]!;
    expect(plannedCell.textContent).toBe('Long 100 shares @ $50.00 ' + '1R $250.00 · Reward : risk 2.4');
    expect(within(plannedCell).getByText('1R $250.00 · Reward : risk 2.4').className).toBe('trade-line');
  });

  it("should separate the Trade cell's summary, badge and second line with a space", async () => {
    const open = await openTable([openItem, disagreeing]);
    const [, agreeing, coherent] = within(open).getAllByRole('row');
    expect(within(agreeing!).getAllByRole('cell')[1]!.textContent).toBe('Long 60 shares @ $50.10 Net cost $3,007.00 · P&L Awaiting the close after Tue Oct 13');
    expect(within(coherent!).getAllByRole('cell')[1]!.textContent).toBe('Long 60 shares @ $50.10 Records disagree Net cost $3,007.00 · P&L Awaiting the close after Tue Oct 13');
  });

  it('should show Entering · 60 of 100 or Resolved · 120.5 of 100 in the Open Entry cell', async () => {
    const table = await openTable([openItem, disagreeing]);
    const [, entering, resolved] = within(table).getAllByRole('row');
    expect(within(entering!).getAllByRole('cell')[4]!.textContent).toBe('Entering · 60 of 100');
    expect(within(resolved!).getAllByRole('cell')[4]!.textContent).toBe('Resolved · 120.5 of 100');
  });

  describe('badge meanings', () => {
    it('should give a Records disagree badge the warning tone', async () => {
      const open = await openTable([openItem, disagreeing]);
      const [, , flagged] = within(open).getAllByRole('row');
      expect(within(flagged!).getByText('Records disagree').getAttribute('data-tone')).toBe('warning');
    });
  });

  it('should carry the Net cost of an incoherent Open row, Not available, in the second line of its Trade cell', async () => {
    const { strategy, account, institution, plannedQuantity, deviationCount, lastActivity } = openItem;
    const incoherent = { tradeId: 'trade-4', underlying: 'GHI', strategy, account, institution, plannedQuantity, deviationCount, integrity: 'Disagrees', lastActivity };
    const open = await openTable([incoherent]);
    const [, row] = within(open).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(within(cells[1]!).getByText('Net cost Not available').className).toBe('trade-line');
    expect(cells[2]!.textContent).toBe('Not available');
  });

  it('should carry 1R and Reward : risk of an incoherent Planned row, Not available, in the second line of its Trade cell', async () => {
    const { strategy, account, institution, planTime } = plannedItem;
    const incoherent = { tradeId: 'trade-6', underlying: 'JKL', strategy, account, institution, planTime, integrity: 'Disagrees' };
    const planned = await plannedTable([incoherent]);
    const [, row] = within(planned).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(within(cells[1]!).getByText('1R Not available · Reward : risk Not available').className).toBe('trade-line');
    expect(cells[2]!.textContent).toBe('Not available');
    expect(cells[3]!.textContent).toBe('Not available');
  });

  it('should show a Records disagree badge in the Trade cell of a disagreeing row, coherent or incoherent, and none on an agreeing row', async () => {
    const { tradeId, underlying, strategy, account, institution, plannedQuantity, deviationCount, lastActivity } = openItem;
    const incoherent = { tradeId: 'trade-4', underlying: 'GHI', strategy, account, institution, plannedQuantity, deviationCount, integrity: 'Disagrees', lastActivity };
    const open = await openTable([openItem, disagreeing, incoherent]);
    const [, agreeing, coherent, broken] = within(open).getAllByRole('row');
    expect(tradeId).toBe('trade-2');
    expect(underlying).toBe('ABC');
    expect(within(agreeing!).queryByText(/records (dis)?agree/i)).toBeNull();
    const coherentCell = within(coherent!).getAllByRole('cell')[1]!;
    expect(within(coherentCell).getByText('Records disagree').className).toBe('badge');
    expect(coherentCell.textContent).toBe('Long 60 shares @ $50.10 Records disagree Net cost $3,007.00 · P&L Awaiting the close after Tue Oct 13');
    const brokenCells = within(broken!).getAllByRole('cell');
    expect(brokenCells[1]!.textContent).toBe("Not available Facts can't be replayed Net cost Not available");
    expect(within(brokenCells[1]!).getByText("Facts can't be replayed").className).toBe('badge');
    expect(brokenCells.map((c) => c.textContent).slice(2)).toEqual(['Not available', 'Not available', 'Not available', 'Fidelity — Roth IRA']);
    expect(within(broken!).getByRole('link', { name: 'GHI' }).getAttribute('href')).toBe('/trades/trade-4');
    cleanup();

    const disagreeingPlanned = { ...plannedItem, tradeId: 'trade-5', underlying: 'DEF', integrity: 'Disagrees' };
    const { planTime } = plannedItem;
    const incoherentPlanned = { tradeId: 'trade-6', underlying: 'JKL', strategy, account, institution, planTime, integrity: 'Disagrees' };
    const planned = await plannedTable([plannedItem, disagreeingPlanned, incoherentPlanned]);
    const [, ok, flagged, lost] = within(planned).getAllByRole('row');
    expect(within(ok!).queryByText('Records disagree')).toBeNull();
    const flaggedCells = within(flagged!).getAllByRole('cell');
    expect(within(flaggedCells[1]!).getByText('Records disagree').className).toBe('badge');
    expect(flaggedCells[4]!.textContent).toBe('Awaiting entry');
    const lostCells = within(lost!).getAllByRole('cell');
    expect(lostCells.map((c) => c.textContent)).toEqual(['JKL', "Not available Facts can't be replayed 1R Not available · Reward : risk Not available", 'Not available', 'Not available', 'Not available', 'Fidelity — Roth IRA']);
  });
});

// The Open item's current evaluation at the Expected Mark Date (T4.18), each figure its own result.
const value = (n: bigint, d = 1n) => ({ kind: 'Value' as const, value: Rational.of(n, d) });
const unavailableMark = { kind: 'Unavailable' as const, reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'ABC' }, date: '2026-10-13' };
const awaitingClose = { kind: 'Unavailable' as const, reason: 'AwaitingClose', after: '2026-10-13' };
const condition = (role: 'Stop' | 'Target', status: 'Active' | 'Breached' | 'Reached') => ({
  id: `${role}-1`,
  role,
  kind: 'UnderlyingPrice',
  boundary: '47.5',
  result: { kind: 'Value', value: { status } },
});
const valued = (over: Record<string, unknown> = {}) => ({
  ...openItem,
  current: {
    expectedMarkDate: '2026-10-13',
    currentMarkedPnl: value(582n),
    currentMarkedPnlInPlanR: value(582n, 250n),
    ongoingRiskToStop: value(400n),
    incrementalRewardToTarget: value(1200n),
    conditions: [],
    atEntry: null,
    ...over,
  },
});

describe('Open list current evaluation', () => {
  async function openTable(items: readonly unknown[]) {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderOpen(facade);
    return screen.findByRole('table', { name: 'Open Trades' });
  }

  it('should show per row the signed Current Marked Trade P&L in dollars and R right-aligned in tabular numerals and Stop breached or Target reached badges with text in the Trade cell, with no Risk to stop or Reward to target column', async () => {
    const stopped = { ...valued({ currentMarkedPnl: value(-320n), currentMarkedPnlInPlanR: value(-32n, 25n), conditions: [condition('Stop', 'Breached'), condition('Target', 'Active')] }), tradeId: 'trade-3', underlying: 'DEF' };
    const target = { ...valued({ conditions: [condition('Stop', 'Active'), condition('Target', 'Reached')] }), tradeId: 'trade-4', underlying: 'GHI' };
    const table = await openTable([valued(), stopped, target]);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Underlying', 'Trade', 'Net cost', 'P&L', 'Entry', 'Account']);
    const [, gain, loss, reached] = within(table).getAllByRole('row');
    const pnl = (row: HTMLElement) => within(row).getAllByRole('cell')[3]!;
    expect(pnl(gain!).textContent).toBe('+$582.00 · +2.33R');
    expect(pnl(loss!).textContent).toBe('−$320.00 · −1.28R');
    expect(pnl(gain!).className).toContain('number');
    // The badges sit in the Trade cell, as text; an active condition shows none.
    const tradeCell = (row: HTMLElement) => within(row).getAllByRole('cell')[1]!;
    expect(within(tradeCell(loss!)).getByText('Stop breached').className).toBe('badge');
    expect(within(tradeCell(reached!)).getByText('Target reached').className).toBe('badge');
    expect(within(tradeCell(gain!)).queryByText(/breached|reached/i)).toBeNull();
    // Risk and reward stay on the Detail and the Review.
    expect(within(table).queryByText(/risk to stop|reward to target/i)).toBeNull();
  });

  it('should show the Review plain label wherever a row showed a band name', async () => {
    const attention = (band: string) => ({ band, reasons: [], basis: { kind: 'Value', value: { side: 'None', share: Rational.of(0n) } } });
    const stopped = { ...valued({ currentMarkedPnl: value(-320n), currentMarkedPnlInPlanR: value(-32n, 25n), conditions: [condition('Stop', 'Breached')] }), attention: attention('StopReached') };
    const reached = { ...valued({ conditions: [condition('Target', 'Reached')] }), attention: attention('TargetReached'), tradeId: 'trade-4', underlying: 'GHI' };
    const table = await openTable([stopped, reached]);
    const [, stop, target] = within(table).getAllByRole('row');
    const tradeCell = (row: HTMLElement) => within(row).getAllByRole('cell')[1]!;
    // The row's own labels stand (A301); no band name, in the old words or as its code, shows on a row.
    expect(within(tradeCell(stop!)).getByText('Stop breached')).toBeTruthy();
    expect(within(tradeCell(target!)).getByText('Target reached')).toBeTruthy();
    expect(table.textContent).not.toMatch(/StopReached|TargetReached|Boundary reached|Evidence limited|Quantified pressure|Blocker|Routine/);
  });

  it('should show Mark missing linking to the Review Marks family in place of the P&L, never a number, plus the dated line P&L labelled with its date when present', async () => {
    const dated = { tradingDate: '2026-10-12', evaluation: { currentMarkedPnl: value(120n), currentMarkedPnlInPlanR: value(120n, 250n) } };
    const missing = valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark, datedLine: dated });
    const bare = { ...valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark }), tradeId: 'trade-3', underlying: 'DEF' };
    const table = await openTable([missing, bare]);
    const [, withDated, without] = within(table).getAllByRole('row');
    const cell = (row: HTMLElement) => within(row).getAllByRole('cell')[3]!;
    const link = within(cell(withDated!)).getByRole('link', { name: 'Mark missing: ABC, Tue Oct 13' });
    expect(link.getAttribute('href')).toBe('/review?trade=trade-2&instrument=ABC');
    expect(cell(withDated!).textContent).toBe('Mark missing: ABC, Tue Oct 13 Mon Oct 12 close +$120.00 · +0.48R');
    // With no dated line the cell holds the words alone: no figure.
    expect(cell(without!).textContent).toBe('Mark missing: ABC, Tue Oct 13');
    // The status is also a text badge in the Trade cell.
    expect(within(within(withDated!).getAllByRole('cell')[1]!).getByText('Mark missing').className).toBe('badge');
  });

  it('should link the Open list Mark missing figure to the Review with its trade id and instrument key', async () => {
    const mine = { ...valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark }), tradeId: 'trade-7' };
    const table = await openTable([valued(), mine]);
    const [, , row] = within(table).getAllByRole('row');
    // Each row's link names its own Trade, so a second Trade on the same Underlying never opens the other card.
    // The figure appears twice, in the P&L cell and in the narrow layout's second line; both link the same way.
    const links = within(row!).getAllByRole('link', { name: 'Mark missing: ABC, Tue Oct 13' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/review?trade=trade-7&instrument=ABC', '/review?trade=trade-7&instrument=ABC']);
  });

  it('should show Awaiting the close after the date in place of the P&L when the evaluation reports AwaitingClose, with no at-entry risk in the list, and the dated line when present', async () => {
    const atEntry = { label: 'AtEntry', quantity: Rational.of(40n), averageEntry: Rational.of(503n, 10n), riskFromEntry: Rational.of(130n), rewardFromEntry: Rational.of(230n) };
    const dated = { tradingDate: '2026-10-12', evaluation: { currentMarkedPnl: value(120n), currentMarkedPnlInPlanR: value(120n, 250n) } };
    const awaiting = valued({ currentMarkedPnl: awaitingClose, currentMarkedPnlInPlanR: awaitingClose, atEntry, datedLine: dated });
    const table = await openTable([awaiting]);
    const [, row] = within(table).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(cells[3]!.textContent).toBe('Awaiting the close after Tue Oct 13 Mon Oct 12 close +$120.00 · +0.48R');
    // Awaiting a close is not a missing Mark: no link, no Mark missing badge.
    expect(within(cells[3]!).queryByRole('link')).toBeNull();
    expect(within(cells[1]!).queryByText('Mark missing')).toBeNull();
    // Risk at entry is a risk figure, which stays on the Detail and the Review.
    expect(within(row!).queryByText(/at entry|\$130\.00/i)).toBeNull();
  });

  it('should give the compact P&L heading its canonical term Current Marked Trade P&L in its accessible name', async () => {
    const table = await openTable([valued()]);
    expect(within(table).getByRole('columnheader', { name: 'Current Marked Trade P&L' }).textContent).toBe('P&L');
  });

  it('should show Outside the market calendar with no Review link and no Mark missing badge when the date lies outside session-policy coverage', async () => {
    const uncovered = { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: { kind: 'Stock', symbol: 'ABC' }, date: '2030-01-02' };
    const outside = { ...openItem, current: { currentMarkedPnl: uncovered, currentMarkedPnlInPlanR: uncovered, conditions: [], atEntry: null } };
    const table = await openTable([outside]);
    const [, row] = within(table).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(cells[3]!.textContent).toBe('Outside the market calendar: Wed Jan 2');
    expect(within(row!).queryByRole('link', { name: /mark missing/i })).toBeNull();
    expect(within(cells[1]!).queryByText('Mark missing')).toBeNull();
  });

  it('should word an Acknowledged Unavailable P&L as the trader acknowledgment, linked to the Review, with no Mark missing badge', async () => {
    const acknowledged = { kind: 'Unavailable', reason: 'AcknowledgedUnavailable', instrument: { kind: 'Stock', symbol: 'ABC' }, date: '2026-10-13' };
    const item = { ...openItem, current: { currentMarkedPnl: acknowledged, currentMarkedPnlInPlanR: acknowledged, conditions: [], atEntry: null } };
    const table = await openTable([item]);
    const [, row] = within(table).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(cells[3]!.textContent).toBe('Acknowledged unavailable: ABC, Tue Oct 13');
    expect(within(cells[3]!).getByRole('link').getAttribute('href')).toBe('/review?trade=trade-2&instrument=ABC');
    expect(within(cells[1]!).queryByText('Mark missing')).toBeNull();
  });

  it('should carry the P&L after Net cost in the second line of the Trade cell, with the Review link for a missing Mark, for the narrow layout', async () => {
    const missing = { ...valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark }), tradeId: 'trade-3', underlying: 'DEF' };
    const table = await openTable([valued(), missing]);
    const [, gain, lost] = within(table).getAllByRole('row');
    const line = (row: HTMLElement) => row.querySelector('.trade-line') as HTMLElement;
    expect(line(gain!).textContent).toBe('Net cost $3,007.00 · P&L +$582.00 · +2.33R');
    expect(line(lost!).textContent).toBe('Net cost $3,007.00 · P&L Mark missing: ABC, Tue Oct 13');
    expect(within(line(lost!)).getByRole('link', { name: 'Mark missing: ABC, Tue Oct 13' }).getAttribute('href')).toBe('/review?trade=trade-3&instrument=ABC');
  });
});

describe('lists, Detail and receipt words (P72)', () => {
  async function openTable(items: readonly unknown[]) {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderList(facade, '/');
    return screen.findByRole('table', { name: 'Open Trades' });
  }
  const missingItem = { ...valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark }), tradeId: 'trade-3', underlying: 'DEF' };

  it('should show a missing Mark figure text in the Open list P&L cell and the Mark missing badge, from the module', async () => {
    const table = await openTable([missingItem]);
    const [, row] = within(table).getAllByRole('row');
    const cells = within(row!).getAllByRole('cell');
    expect(cells[3]!.textContent).toBe('Mark missing: ABC, Tue Oct 13');
    expect(within(cells[1]!).getByText('Mark missing').className).toBe('badge');
  });

  it('should show Facts cannot be replayed as the badge of a Trade whose facts cannot be replayed, and Records disagree only on a Trade with an integrity disagreement', async () => {
    const { strategy, account, institution, plannedQuantity, deviationCount, lastActivity } = openItem;
    const incoherent = { tradeId: 'trade-4', underlying: 'GHI', strategy, account, institution, plannedQuantity, deviationCount, integrity: 'Disagrees', lastActivity };
    const table = await openTable([{ ...valued(), integrity: 'Disagrees' }, incoherent]);
    const [, coherent, broken] = within(table).getAllByRole('row');
    const coherentCell = within(coherent!).getAllByRole('cell')[1]!;
    expect(within(coherentCell).getByText('Records disagree').className).toBe('badge');
    expect(within(coherentCell).queryByText("Facts can't be replayed")).toBeNull();
    const brokenCell = within(broken!).getAllByRole('cell')[1]!;
    expect(brokenCell.textContent).toBe("Not available Facts can't be replayed Net cost Not available");
    expect(within(brokenCell).getByText("Facts can't be replayed").getAttribute('data-tone')).toBe('warning');
    expect(within(brokenCell).queryByText('Records disagree')).toBeNull();
  });
});

describe('Open rows as text', () => {
  it('should return from openRowsOf the headers and rows the Open list renders', async () => {
    const { strategy, account, institution, plannedQuantity, deviationCount, lastActivity } = openItem;
    const incoherent = { tradeId: 'trade-4', underlying: 'GHI', strategy, account, institution, plannedQuantity, deviationCount, integrity: 'Disagrees', lastActivity };
    const disagreeing = { ...openItem, tradeId: 'trade-3', underlying: 'DEF', integrity: 'Disagrees' };
    const dated = { tradingDate: '2026-10-12', evaluation: { currentMarkedPnl: value(120n), currentMarkedPnlInPlanR: value(120n, 250n) } };
    const missing = { ...valued({ currentMarkedPnl: unavailableMark, currentMarkedPnlInPlanR: unavailableMark, datedLine: dated }), tradeId: 'trade-5', underlying: 'JKL' };
    const stopped = {
      ...valued({ conditions: [condition('Stop', 'Breached'), condition('Target', 'Reached')] }),
      tradeId: 'trade-6',
      underlying: 'MNO',
      settlement: [{ instrument: { kind: 'Stock', symbol: 'MNO' }, expiration: '2026-10-09' }],
    };
    const items = [openItem, disagreeing, incoherent, missing, stopped];
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderOpen(facade);
    const table = await screen.findByRole('table', { name: 'Open Trades' });
    const rendered = {
      headers: within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent.trim()),
      rows: within(table)
        .getAllByRole('row')
        .slice(1)
        .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent.trim())),
    };
    const { headers, rows } = openRowsOf(items as never, undefined);
    expect({ headers, rows }).toEqual(rendered);
    expect(rows).toHaveLength(5);
  });
});

// The meter on each Open row (T9.34, W51, W52): the read's finished reading, drawn under the P&L figure.
describe('Open list: the meter (W51, W52)', () => {
  const rail = (n: bigint) => ({ kind: 'Value' as const, value: Rational.of(n) });
  const within62: MeterReading = {
    stop: rail(-600n),
    target: rail(1600n),
    banked: rail(400n),
    now: { kind: 'Value', value: { pnl: Rational.of(990n), zone: 'Between', share: { fraction: Rational.of(31n, 50n), percent: Rational.of(62n), toward: 'Target' } } },
    previous: { tradingDate: '2026-10-09', pnl: Rational.of(850n), direction: 'Up' },
  };
  const noMark: MeterReading = {
    stop: rail(-600n),
    target: rail(1600n),
    banked: rail(0n),
    now: { kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'ABC' }, date: '2026-10-13' },
  };
  const withMeter = (tradeId: string, underlying: string, meter: MeterReading | undefined) => ({ ...valued(), tradeId, underlying, meter });

  async function openTable(items: readonly unknown[]) {
    const facade = facadeDouble();
    vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage(items));
    renderOpen(facade);
    return screen.findByRole('table', { name: 'Open Trades' });
  }

  it('should show each Open row meter under its P&L figure, with no new column', async () => {
    const table = await openTable([withMeter('t1', 'AAA', within62)]);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Underlying', 'Trade', 'Net cost', 'P&L', 'Entry', 'Account']);
    const [, row] = within(table).getAllByRole('row');
    const pnlCell = within(row!).getAllByRole('cell')[3]!;
    const meter = within(pnlCell).getByRole('img');
    expect(meter.getAttribute('data-size')).toBe('row');
    expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
    // The figure comes first, the meter after it.
    expect(pnlCell.firstChild?.textContent).toBe('+$582.00 · +2.33R');
    expect(within(pnlCell).getAllByRole('img')).toHaveLength(1);
  });

  it('should show each Open row meter under the figures line when the P&L column is hidden on a narrow screen', async () => {
    const table = await openTable([withMeter('t1', 'AAA', within62)]);
    const [, row] = within(table).getAllByRole('row');
    // The Trade cell's figures line is the one a narrow screen shows; the meter sits under it.
    const line = row!.querySelector('.trade-line')!;
    const meter = within(line.parentElement as HTMLElement).getByRole('img');
    expect(meter.getAttribute('data-size')).toBe('row');
    expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
    expect(line.compareDocumentPosition(meter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The wide cell's copy is the other one; CSS shows exactly one at any width.
    expect(within(row!).getAllByRole('img')).toHaveLength(2);
  });

  it('should show the rows in the order the read returns them, under In the Review order', async () => {
    const table = await openTable([withMeter('t1', 'ZZZ', noMark), withMeter('t2', 'AAA', within62), withMeter('t3', 'MMM', within62)]);
    // The screen never sorts: the read's default order stands, whatever the Underlyings or the P&L.
    expect(within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['ZZZ', 'AAA', 'MMM']);
    expect(screen.getByText("In the Review's order")).toBeTruthy();
  });

  it('should show W186 under Open Trades while a row is valued from a Provisional Price, and W52 otherwise', async () => {
    const plain = withMeter('t1', 'AAA', within62);
    await openTable([plain, { ...withMeter('t2', 'BBB', within62), current: { ...plain.current, provisionalLabel: { oldestPriceAt: '2026-10-13T15:20:00Z', someAtMark: false } } }]);
    expect(screen.getByText("In the Review's order, at the latest prices")).toBeTruthy();
    expect(screen.queryByText("In the Review's order")).toBeNull();
    cleanup();

    await openTable([plain]);
    expect(screen.getByText("In the Review's order")).toBeTruthy();
    expect(screen.queryByText("In the Review's order, at the latest prices")).toBeNull();
  });

  it('should show the dashed track on a row with no Mark or a Settlement Due contract', async () => {
    const table = await openTable([withMeter('t1', 'AAA', noMark), withMeter('t2', 'BBB', { ...noMark, now: { kind: 'Unavailable', reason: 'SettlementDue', instrument: { kind: 'Stock', symbol: 'BBB' }, date: '2026-10-13' } as never })]);
    const [, first, second] = within(table).getAllByRole('row');
    const meter = (row: HTMLElement) => within(within(row).getAllByRole('cell')[3]!).getByRole('img');
    expect(meter(first!).getAttribute('data-state')).toBe('empty');
    expect(meter(first!).getAttribute('aria-label')).toMatch(/^Mark missing: ABC.*Stop −\$600\.00, Target \+\$1,600\.00\.$/);
    expect(meter(second!).getAttribute('data-state')).toBe('empty');
    expect(within(second!).queryAllByTestId('meter-open')).toHaveLength(0);
  });

  it('should show the dashed track named by the Settlement Due reason on a Settlement Due contract row', async () => {
    const put = { kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-10-13', strike: '45', right: 'Put', multiplier: 100 } as const;
    const due: MeterReading = { ...noMark, now: { kind: 'Unavailable', reason: 'SettlementDue', instrument: put, expiration: '2026-10-13' } };
    const table = await openTable([withMeter('t1', 'MNO', due)]);
    const [, row] = within(table).getAllByRole('row');
    const meter = within(within(row!).getAllByRole('cell')[3]!).getByRole('img');
    expect(meter.getAttribute('data-state')).toBe('empty');
    const name = meter.getAttribute('aria-label')!;
    expect(name.startsWith(settlementDueFigure({ instrument: put, expiration: '2026-10-13' }, 'America/New_York'))).toBe(true);
    expect(name.endsWith('Stop −$600.00, Target +$1,600.00.')).toBe(true);
    expect(within(row!).queryAllByTestId('meter-open')).toHaveLength(0);
  });

  it('should show no meter on the Planned and Closed lists', async () => {
    for (const [lifecycle, item] of [['Planned', { ...plannedItem, meter: within62 }], ['Closed', { ...closedItem, meter: within62 }]] as const) {
      const facade = facadeDouble();
      vi.mocked(facade.TradeViewsAndReporting.browseTrades).mockResolvedValue(readyPage([item]));
      render(
        <RuntimeContext.Provider value={{ writable: true, timeZone: 'America/New_York', report: () => undefined }}>
          <MemoryRouter initialEntries={[`/?lifecycle=${lifecycle}`]}>
            <TradeList facade={facade} />
          </MemoryRouter>
        </RuntimeContext.Provider>,
      );
      await screen.findByRole('table', { name: new RegExp(lifecycle) });
      expect(screen.queryAllByRole('img')).toHaveLength(0);
      expect(screen.queryByText("In the Review's order")).toBeNull();
      cleanup();
    }
  });
});
