// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router';
import type { Instrument } from '../../../domain/instrument/index.ts';
import { Rational } from '../../../domain/values/index.ts';
import { priceHistoryProps, priceHistoryTabCount, type ReplaySource } from './price-history.props.ts';
import { PriceHistory, PriceHistoryTable } from './price-history.tsx';

// The double is the slice of `TradeReplayView` the adapter reads (see ReplaySource); the Trade Views index does not export the view yet.
type ReplaySession = ReplaySource['sessions'][number];
type TradeReplayView = ReplaySource;

const STOCK: Instrument = { kind: 'Stock', symbol: 'XYZ' };
const CALL: Instrument = { kind: 'Option', symbol: 'XYZ   261218C00055000', root: 'XYZ', expiration: '2026-12-18', strike: '55', right: 'Call', multiplier: 100 };
const ZONE = 'America/New_York';
// What the Detail's holdings watch: an option held with its Underlying behind it, or a stock held.
const OPTION_WATCHED = [
  { instrument: CALL, standing: 'Held' },
  { instrument: STOCK, standing: 'UnderlyingOnly' },
];
const STOCK_WATCHED = [{ instrument: STOCK, standing: 'Held' }];
const OPTION_VIEW = { holdings: { watched: OPTION_WATCHED } };
// Each Mark was saved at 17:00 New York (21:00 UTC) on 2026-10-14; `correctionReason` marks a corrected revision (W33).
const available = (instrument: Instrument, price: string, correctionReason?: string): ReplaySession['marks'][number] => ({
  instrument,
  resolution: { kind: 'Available', mark: { price, source: 'Manual', savedAt: '2026-10-14T21:00:00.000Z', ...(correctionReason !== undefined && { correctionReason }) } },
});
const missing = (instrument: Instrument): ReplaySession['marks'][number] => ({ instrument, resolution: { kind: 'Missing' } });
const acknowledged = (instrument: Instrument): ReplaySession['marks'][number] => ({ instrument, resolution: { kind: 'AcknowledgedUnavailable' } });
const cents = (n: number) => Rational.of(BigInt(n), 100n);

// O-C3's sessions (plan section 5): the date, XYZ and call Marks (null for a gap), and the Trade P&L in cents (null when unavailable).
const session = (date: string, xyz: string | null, call: string | null, pnl: number | null): ReplaySession => ({
  date,
  tradePnl: pnl === null ? { kind: 'Unavailable' } : { kind: 'Value', value: cents(pnl) },
  positions: [{ quantity: Rational.of(100n) }],
  marks: [xyz === null ? missing(STOCK) : available(STOCK, xyz), call === null ? missing(CALL) : available(CALL, call)],
});
const replay = (sessions: readonly ReplaySession[]): TradeReplayView => ({ instruments: [STOCK, CALL], sessions });

const MON = session('2026-10-12', '56.00', '2.10', 1870);
const TUE = session('2026-10-13', null, null, null);
const WED = session('2026-10-14', '57.40', '2.90', 18805);
const THU = session('2026-10-15', '57.90', '3.20', 21805);

describe('Price History (W9, P99)', () => {
  it('should show sessions as columns, newest on the left, with rows for each Instrument\'s Mark and Trade P&L', () => {
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, WED, THU]), () => undefined, ZONE, OPTION_WATCHED)} />);
    const table = container.querySelector('table') as HTMLElement;
    const rows = within(table).getAllByRole('row').map((row) => Array.from(row.children).map((c) => c.textContent));
    expect(rows).toEqual([
      ['Session', 'ThuOct 15', 'WedOct 14', 'MonOct 12'],
      ['XYZ Mark', '57.90', '57.40', '56.00'],
      ['Call Mark', '$3.20', '$2.90', '$2.10'],
      ['Trade P&L', '+$218.05', '+$188.05', '+$18.70'],
    ]);
  });

  // T8P.23-B12 (critic-2 defect 6): W9, W10, C1.
  it('should give a stock Trade\'s Mark a dollar sign and an option Trade\'s Underlying Mark none', () => {
    const stockSession = (date: string, price: string): ReplaySession => ({
      date,
      tradePnl: { kind: 'Unavailable' },
      positions: [{ quantity: Rational.of(100n) }],
      marks: [available(STOCK, price)],
    });
    const stockTrade: TradeReplayView = { instruments: [STOCK], sessions: [stockSession('2026-10-14', '51.00'), stockSession('2026-10-15', '51.50')] };
    const stockTable = render(<PriceHistoryTable {...priceHistoryProps(stockTrade, () => undefined, ZONE, STOCK_WATCHED)} />).container.querySelector('table') as HTMLElement;
    const stockRows = within(stockTable).getAllByRole('row').map((row) => Array.from(row.children).map((c) => c.textContent));
    expect(stockRows[1]).toEqual(['XYZ Mark', '$51.50', '$51.00']);

    const optionTable = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, WED]), () => undefined, ZONE, OPTION_WATCHED)} />).container.querySelector('table') as HTMLElement;
    const optionRows = within(optionTable).getAllByRole('row').map((row) => Array.from(row.children).map((c) => c.textContent));
    expect(optionRows[1]).toEqual(['XYZ Mark', '57.40', '56.00']);
    expect(optionRows[2]).toEqual(['Call Mark', '$2.90', '$2.10']);
  });

  // T8P.20-B1 (ocr on c0df748c).
  it('should open the Review from Enter Marks in the Review', () => {
    const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
    const { getByTestId } = render(
      <MemoryRouter initialEntries={['/trades/t1']}>
        <PriceHistory view={OPTION_VIEW} replay={replay([MON, TUE])} timeZone="America/New_York" />
        <Where />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Enter Marks in the Review' });
    expect(link.getAttribute('href')).toBe('/review');
    fireEvent.click(link);
    expect(getByTestId('where').textContent).toBe('/review');
  });

  // T8P.20-B2.
  it('should scroll a long history inside the drawer, not the page', () => {
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, WED, THU]), () => undefined, ZONE, OPTION_WATCHED)} />);
    const region = within(container).getByRole('region', { name: 'Price History' });
    expect(region.classList.contains('table-scroll')).toBe(true);
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.querySelector('table.price-history')).not.toBeNull();
    expect(container.querySelectorAll('table')).toHaveLength(1);
  });

  // T8P.20-B3. CSS only: jsdom loads no stylesheet, so this reads the rule's text.
  it('should keep the pinned row labels opaque over scrolled values', () => {
    const css = readFileSync('src/ui/cockpit/styles/history.css', 'utf8');
    const rule = /\.price-history th:first-child\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('position: sticky');
    expect(rule).toMatch(/background:\s*var\(--card\)/);
  });

  // Not a planned case: the shell's wiring (T8P.5's ShellProps) until T8P.22 gives the Detail its replay.
  it('should show the replay the shell passes, and nothing without one', () => {
    const shown = render(<MemoryRouter><PriceHistory view={OPTION_VIEW} replay={replay([MON, WED])} timeZone="America/New_York" /></MemoryRouter>);
    expect(shown.container.querySelectorAll('thead th')).toHaveLength(3);
    const none = render(<MemoryRouter><PriceHistory view={OPTION_VIEW} timeZone="America/New_York" /></MemoryRouter>);
    expect(none.container.innerHTML).toBe('');
  });

  it('should render a 500-session history in one table', () => {
    const day = (i: number) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    const sessions = Array.from({ length: 500 }, (_, i) => session(day(i), '56.00', '2.10', 1870));
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay(sessions), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(container.querySelectorAll('table')).toHaveLength(1);
    expect(container.querySelectorAll('thead th')).toHaveLength(501);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(container.querySelectorAll('tbody tr:first-child td')).toHaveLength(500);
    expect(container.querySelector('thead th:nth-child(2)')?.textContent).toBe('FriMay 15');
    expect(container.querySelector('thead th:last-child')?.textContent).toBe('WedJan 1');
  });

  it('should say "No sessions yet" before the first session ends', () => {
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([]), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(container.textContent).toBe("No sessions yet: the first ends once the Trade's first session ends.");
    expect(container.querySelector('table')).toBeNull();
    expect(priceHistoryTabCount(replay([]))).toBe(0);
  });

  it('should show a gap as "—" named "No Mark", count sessions without Marks on the tab, and link to the Review', () => {
    const gappy = replay([MON, TUE, WED, THU, session('2026-10-16', null, null, null)]);
    let opened = 0;
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(gappy, () => (opened += 1), ZONE, OPTION_WATCHED)} />);
    const table = container.querySelector('table') as HTMLElement;
    const gaps = within(table).getAllByRole('img', { name: 'No Mark' });
    expect(gaps).toHaveLength(6);
    expect(gaps.every((gap) => gap.textContent === '—')).toBe(true);
    expect(priceHistoryTabCount(gappy)).toBe(2);
    expect(container.textContent).toContain('2 sessions without Marks.');
    fireEvent.click(within(container).getByRole('link', { name: 'Enter Marks in the Review' }));
    expect(opened).toBe(1);
    const whole = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, WED, THU]), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(whole.container.textContent).not.toContain('without Marks');
    expect(within(whole.container).queryByRole('link', { hidden: true })).toBeNull();
    expect(priceHistoryTabCount(replay([MON, WED, THU]))).toBe(0);
  });

  // T9R2.2 (W78, W81): an acknowledged session is neither a price nor a gap, and it is not still owed.
  const ACK: ReplaySession = { ...session('2026-10-16', null, null, 100), marks: [acknowledged(STOCK), acknowledged(CALL)] };

  it('should show an acknowledged session\'s cell as "Acknowledged Unavailable", not "—" named "No Mark" (W78)', () => {
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, ACK]), () => undefined, ZONE, OPTION_WATCHED)} />);
    const newest = within(container.querySelector('tbody') as HTMLElement).getAllByRole('row').map((row) => (row.children[1] as HTMLElement).textContent);
    expect(newest).toEqual(['Acknowledged Unavailable', 'Acknowledged Unavailable', '+$1.00']);
    expect(within(container).queryAllByRole('img', { name: 'No Mark', hidden: true })).toHaveLength(0);
  });

  it('should count only Missing sessions in the line under the table when another session is acknowledged', () => {
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, TUE, ACK]), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(container.querySelector('.price-history-gaps')?.textContent).toContain('1 session without Marks.');
  });

  it('should count only Missing sessions on the Price History tab', () => {
    expect(priceHistoryTabCount(replay([MON, TUE, ACK]))).toBe(1);
    expect(priceHistoryTabCount(replay([MON, ACK]))).toBe(0);
  });

  it('should say how many sessions are acknowledged under the table, without the link when none is Missing (W81)', () => {
    const both = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, TUE, ACK]), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(both.container.querySelector('.price-history-gaps')?.textContent).toBe('1 session without Marks. 1 session acknowledged unavailable. Enter Marks in the Review');
    const ackOnly = render(<PriceHistoryTable {...priceHistoryProps(replay([MON, ACK, { ...ACK, date: '2026-10-19' }]), () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(ackOnly.container.querySelector('.price-history-gaps')?.textContent).toBe('2 sessions acknowledged unavailable.');
    expect(within(ackOnly.container).queryByRole('link', { hidden: true })).toBeNull();
  });

  // T8P.23-B11 (critic-2 defect 5): a session that closed flat was owed no Mark, so it is no gap.
  it('should not count the final session of a Closed Trade, flat at its close, as a session without Marks', () => {
    const flat: ReplaySession = { ...session('2026-10-13', null, null, 19800), positions: [{ quantity: Rational.of(0n) }] };
    const closed = replay([session('2026-10-12', '51.00', '2.10', 100), flat]);
    const { container } = render(<PriceHistoryTable {...priceHistoryProps(closed, () => undefined, ZONE, OPTION_WATCHED)} />);
    expect(priceHistoryTabCount(closed)).toBe(0);
    expect(container.querySelector('.price-history-gaps')).toBeNull();
    expect(container.textContent).not.toContain('without Marks');
    expect(within(container).queryByRole('link', { name: 'Enter Marks in the Review', hidden: true })).toBeNull();
    const tuesday = within(container.querySelector('tbody') as HTMLElement).getAllByRole('row').map((row) => (row.children[1] as HTMLElement).textContent);
    expect(tuesday).toEqual(['—', '—', '+$198.00']);
    expect(within(container).queryAllByRole('img', { name: 'No Mark', hidden: true })).toHaveLength(0);
    // A real gap before the final session still counts, and only that one.
    const gappy = replay([session('2026-10-12', '51.00', '2.10', 100), TUE, flat]);
    expect(priceHistoryTabCount(gappy)).toBe(1);
    expect(render(<PriceHistoryTable {...priceHistoryProps(gappy, () => undefined, ZONE, OPTION_WATCHED)} />).container.textContent).toContain('1 session without Marks.');
  });

  describe('Price History: Mark provenance (W33)', () => {
    const cells = (container: HTMLElement) => container.querySelectorAll('tbody td');

    it('should give each Mark cell "Manual · saved Oct 14 5:00 PM" as hover text and in its accessible name', () => {
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([WED]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM');
      expect(xyz?.getAttribute('aria-label')).toBe('57.40. Manual · saved Oct 14 5:00 PM');
      expect(within(container).getByRole('cell', { name: '57.40. Manual · saved Oct 14 5:00 PM' })).toBe(xyz);
      expect(xyz?.hasAttribute('tabindex')).toBe(false);
    });

    // T11.18, X1: a fetched Mark says W167; a typed one keeps W33.
    it('should say W167 for a fetched Mark and Manual saved for a typed one, in Price History', () => {
      const fetched = (instrument: Instrument, price: string): ReplaySession['marks'][number] => ({
        instrument,
        resolution: { kind: 'Available', mark: { price, source: 'testprov', observedAt: '2026-10-14T20:16:00.000Z', savedAt: '2026-10-14T21:00:00.000Z' } },
      });
      const mixed: ReplaySession = { ...WED, marks: [fetched(STOCK, '57.40'), available(CALL, '2.90')] };
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([mixed]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz, call] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Pricing provider · close of Oct 14');
      expect(xyz?.getAttribute('aria-label')).toBe('57.40. Pricing provider · close of Oct 14');
      expect(call?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM');
    });

    // T11.30: W179 after the source, in the cell's own price form (no dollar sign on an option Trade's Underlying).
    it('should add W179 to a Bar session hover text and screen-reader label, after the source', () => {
      const barred: ReplaySession['marks'][number] = {
        instrument: STOCK,
        resolution: {
          kind: 'Available',
          mark: { price: '57.40', source: 'testprov', observedAt: '2026-10-14T20:16:00.000Z', savedAt: '2026-10-14T21:00:00.000Z' },
          bar: { high: '58.40', low: '56.90' },
        },
      };
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([{ ...WED, marks: [barred, available(CALL, '2.90')] }]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Pricing provider · close of Oct 14. H 58.40 L 56.90');
      expect(xyz?.getAttribute('aria-label')).toBe('57.40. Pricing provider · close of Oct 14. H 58.40 L 56.90');
      expect(xyz?.textContent).toBe('57.40');
    });

    it('should add nothing for a close-only session or an option', () => {
      const bar = { revisionNumber: 1, open: '2.00', high: '3.50', low: '1.90', close: '2.90', source: 'testprov', savedAt: '2026-10-14T21:00:00.000Z' };
      const fetchedOption: ReplaySession['marks'][number] = {
        instrument: CALL,
        resolution: { kind: 'Available', mark: { price: '2.90', source: 'testprov', observedAt: '2026-10-14T20:16:00.000Z', savedAt: '2026-10-14T21:00:00.000Z' }, bar },
      };
      const closeOnly: ReplaySession['marks'][number] = {
        instrument: STOCK,
        resolution: { kind: 'Available', mark: { price: '57.40', source: 'testprov', observedAt: '2026-10-14T20:16:00.000Z', savedAt: '2026-10-14T21:00:00.000Z' } },
      };
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([{ ...WED, marks: [closeOnly, fetchedOption] }]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz, call] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Pricing provider · close of Oct 14');
      expect(call?.getAttribute('title')).toBe('Pricing provider · close of Oct 14');
      expect(call?.getAttribute('aria-label')).toBe('$2.90. Pricing provider · close of Oct 14');
    });

    it('should say Overridden beside a Manual override source and Corrected with its reason for a correction, as today', () => {
      const overridden: ReplaySession['marks'][number] = {
        instrument: STOCK,
        resolution: { kind: 'Available', mark: { price: '57.40', source: 'Manual', savedAt: '2026-10-14T21:00:00.000Z', overridden: true } },
      };
      const corrected = available(CALL, '2.90', 'Typo in the first entry');
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([{ ...WED, marks: [overridden, corrected] }]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz, call] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM. Overridden');
      expect(xyz?.getAttribute('aria-label')).toBe('57.40. Manual · saved Oct 14 5:00 PM. Overridden');
      expect(call?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM. Corrected: Typo in the first entry');
    });

    it('should add Corrected and its reason after the saved time on a corrected Mark', () => {
      const corrected: ReplaySession = { ...WED, marks: [available(STOCK, '57.40', 'Typo in the first entry'), available(CALL, '2.90')] };
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([corrected]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz, call] = cells(container);
      expect(xyz?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM. Corrected: Typo in the first entry');
      expect(xyz?.getAttribute('aria-label')).toBe('57.40. Manual · saved Oct 14 5:00 PM. Corrected: Typo in the first entry');
      expect(call?.getAttribute('title')).toBe('Manual · saved Oct 14 5:00 PM');
    });

    it('should show a visible Corrected marker in a corrected Mark cell, and none in an uncorrected one', () => {
      const corrected: ReplaySession = { ...WED, marks: [available(STOCK, '57.40', 'Typo in the first entry'), available(CALL, '2.90')] };
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([corrected]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz, call] = cells(container);
      expect(xyz?.textContent).toBe('57.40Corrected');
      const marker = xyz?.querySelector('[aria-hidden="true"]');
      expect(marker?.textContent).toBe('Corrected');
      expect(call?.textContent).toBe('$2.90');
      expect(call?.querySelector('[aria-hidden="true"]')).toBeNull();
    });

    it('should give a gap no provenance', () => {
      const { container } = render(<PriceHistoryTable {...priceHistoryProps(replay([TUE]), () => undefined, ZONE, OPTION_WATCHED)} />);
      const [xyz] = cells(container);
      expect(xyz?.hasAttribute('title')).toBe(false);
      expect(xyz?.hasAttribute('aria-label')).toBe(false);
      expect(within(xyz as HTMLElement).getByRole('img', { name: 'No Mark' }).textContent).toBe('—');
    });
  });
});
