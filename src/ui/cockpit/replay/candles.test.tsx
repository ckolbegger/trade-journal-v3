// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { CorridorPlot } from './corridor.tsx';
import { ReplayFrame } from './frame.tsx';
import { replayProps } from './replay.props.ts';
import { BREN_STOCK, fullView, markOf, session, withMarks, type Session } from './view-doubles.props.ts';

afterEach(cleanup);

// T11.29: the Replay draws a Daily Bar as a candle (the Bar is sessions[].marks[].resolution.bar, T11.28), through the real frame and plot.
const BAR = { revisionNumber: 1, open: '57.10', high: '58.40', low: '56.90', close: '57.80', source: 'marketdata-app', savedAt: '2026-11-02T21:30:00Z' };

// The stock's Mark with a Bar whose close differs from the Mark (a Manual Mark leaves the Bar stored, A330).
function withBar(mark: Session['marks'][number], bar = BAR): Session['marks'][number] {
  return { ...mark, resolution: { ...mark.resolution, bar } };
}

// Mon with a Bar and the Mark $56.00, Tue close-only $53.00, Wed a gap, Thu with a Bar and the Mark $55.00.
const SESSIONS = [
  withMarks(session({ date: '2026-11-02', pnl: 10 }), [withBar(markOf(BREN_STOCK, '56.00'))]),
  withMarks(session({ date: '2026-11-03', pnl: 20 }), [markOf(BREN_STOCK, '53.00')]),
  session({ date: '2026-11-04', pnl: null }),
  withMarks(session({ date: '2026-11-05', pnl: 30 }), [withBar(markOf(BREN_STOCK, '55.00'), { ...BAR, open: '54.00', high: '55.50', low: '53.50', close: '55.20' })]),
];
const CLOSE_ONLY = SESSIONS.map((s) => withMarks(s, s.marks.map((m) => ({ ...m, resolution: { ...m.resolution, bar: undefined } }))));

function open(sessions = SESSIONS, initialSession = '2026-11-05') {
  const props = replayProps(fullView(sessions), { Plot: CorridorPlot, initialSession });
  return render(
    <MemoryRouter>
      <ReplayFrame {...props} />
    </MemoryRouter>,
  );
}

const strip = (container: HTMLElement) => container.querySelector('svg.price-strip') as SVGSVGElement;
const candles = (container: HTMLElement) => [...strip(container).querySelectorAll('.candle')];
const points = (container: HTMLElement) => [...strip(container).querySelectorAll('circle.mark')];

const markLineY = (container: HTMLElement) => Number(strip(container).querySelector('path.mark-line')!.getAttribute('d')!.split(' ')[1]!.replace(/L.*/, ''));
const switchOf = () => screen.getByRole('button', { name: 'Candles' });

// T11.29-B1: the heights. With the switch off every point sits on its Mark, so two points give the price scale (y = a + b * price).
async function priceScale(container: HTMLElement, user: ReturnType<typeof userEvent.setup>, markA: number, markB: number) {
  await user.click(switchOf());
  const [a, b] = points(container).map((p) => Number(p.getAttribute('cy')));
  await user.click(switchOf());
  const slope = (b! - a!) / (markB - markA);
  return (price: number) => a! + slope * (price - markA);
}
const num = (el: Element, name: string) => Number(el.getAttribute(name));
const wick = (candle: Element) => candle.querySelector('path.wick')!.getAttribute('d')!.match(/^M(\S+) (\S+)V(\S+)$/)!.slice(1).map(Number) as [number, number, number];
const body = (candle: Element) => candle.querySelector('rect.body')!;

// Mon falls (opens $57.80, closes $57.10), Tue is close-only, Thu is flat (opens and closes $54.80).
const FALLING = BAR_OF('57.80', '58.40', '56.90', '57.10');
const FLAT = BAR_OF('54.80', '55.40', '54.20', '54.80');
function BAR_OF(open: string, high: string, low: string, close: string) {
  return { ...BAR, open, high, low, close };
}
const FALLING_SESSIONS = [
  withMarks(session({ date: '2026-11-02', pnl: 10 }), [withBar(markOf(BREN_STOCK, '56.00'), FALLING)]),
  withMarks(session({ date: '2026-11-03', pnl: 20 }), [markOf(BREN_STOCK, '53.00')]),
  withMarks(session({ date: '2026-11-05', pnl: 30 }), [withBar(markOf(BREN_STOCK, '55.00'), FLAT)]),
];

describe('Replay: candles (T11.29, AC-MARK-004)', () => {
  it('should draw a session with a Bar as a candle, a close-only session as a point, and a gap as a gap', () => {
    const { container } = open();
    // Mon and Thu have a Bar: a candle each; Tue is close-only: a point; Wed has no Mark: a gap, no candle and no point.
    expect(candles(container).map((c) => c.getAttribute('data-slot'))).toEqual(['0', '3']);
    // The points are Tue's, and Thu's ring, which marks the slider's session on its Mark.
    expect(points(container)).toHaveLength(2);
    expect(strip(container).querySelectorAll('rect.no-mark')).toHaveLength(1);
  });

  it("should list each candle's open, high, low and close in the data table", () => {
    const { container } = open();
    const rows = [...container.querySelectorAll('.replay-session-card')].map((card) => ({
      day: card.querySelector('h4')!.textContent,
      bar: card.querySelector('[data-row="BREN Bar"] dd')?.textContent,
    }));
    expect(rows).toEqual([
      { day: 'Thu Nov 5', bar: 'Open $54.00 · High $55.50 · Low $53.50 · Close $55.20' },
      { day: 'Wed Nov 4', bar: undefined },
      { day: 'Tue Nov 3', bar: undefined },
      { day: 'Mon Nov 2', bar: 'Open $57.10 · High $58.40 · Low $56.90 · Close $57.80' },
    ]);
  });

  it('should draw every session as a point on its Mark when the trader turns the candles switch off, and as candles again when it is turned on', async () => {
    const user = userEvent.setup();
    const { container } = open();
    expect(switchOf().getAttribute('aria-pressed')).toBe('true');
    await user.click(switchOf());
    expect(switchOf().getAttribute('aria-pressed')).toBe('false');
    // Focus stays on the switch, which is the same button before and after the press.
    expect(document.activeElement).toBe(switchOf());
    expect(candles(container)).toHaveLength(0);
    // Every session with a Mark is a point: Mon, Tue and Thu; Wed is still a gap.
    expect(points(container)).toHaveLength(3);
    // Mon's point is on its Mark ($56.00, where the line starts), not on its Bar's close ($57.80).
    expect(Number(points(container)[0]!.getAttribute('cy'))).toBeCloseTo(markLineY(container), 1);
    expect(screen.getByRole('button', { name: 'Mon Nov 2' }).hasAttribute('aria-describedby')).toBe(false);
    await user.click(switchOf());
    expect(candles(container)).toHaveLength(2);
    expect(points(container)).toHaveLength(2);
    expect(document.activeElement).toBe(switchOf());
  });

  it('should draw a falling Bar as a filled candle with its wick from high to low and its body from open to close', async () => {
    const user = userEvent.setup();
    const { container } = open(FALLING_SESSIONS);
    const y = await priceScale(container, user, 56, 53);
    const [mon] = candles(container);
    expect(mon!.getAttribute('class')).toBe('candle down');
    const [, wickTop, wickBottom] = wick(mon!);
    expect(wickTop).toBeCloseTo(y(58.4), 0);
    expect(wickBottom).toBeCloseTo(y(56.9), 0);
    // The body runs from the open (top, as it is higher) down to the close.
    expect(num(body(mon!), 'y')).toBeCloseTo(y(57.8), 0);
    expect(num(body(mon!), 'y') + num(body(mon!), 'height')).toBeCloseTo(y(57.1), 0);
  });

  it('should give a flat Bar a visible body', async () => {
    const user = userEvent.setup();
    const { container } = open(FALLING_SESSIONS);
    const y = await priceScale(container, user, 56, 53);
    const thu = candles(container)[1]!;
    expect(num(body(thu), 'height')).toBe(1);
    expect(num(body(thu), 'y')).toBeCloseTo(y(54.8), 0);
    // The wick still spans the day's high and low.
    const [, wickTop, wickBottom] = wick(thu);
    expect(wickTop).toBeCloseTo(y(55.4), 0);
    expect(wickBottom).toBeCloseTo(y(54.2), 0);
  });

  it('should keep every point and candle at the same height when the switch toggles', async () => {
    const user = userEvent.setup();
    // Mon's wick reaches far above every Mark and price line, so a range that followed the switch would move.
    const tall = SESSIONS.map((s, i) => (i === 0 ? withMarks(s, [withBar(markOf(BREN_STOCK, '56.00'), { ...BAR, high: '200.00' })]) : s));
    const { container } = open(tall);
    const snapshot = () => ({
      line: strip(container).querySelector('path.mark-line')!.getAttribute('d'),
      grid: [...strip(container).querySelectorAll('path.grid')].map((g) => g.getAttribute('d')),
      ring: points(container).find((p) => p.classList.contains('current'))!.getAttribute('cy'),
      candles: candles(container).map((c) => [c.querySelector('path.wick')!.getAttribute('d'), body(c).getAttribute('y'), body(c).getAttribute('height')]),
    });
    const on = snapshot();
    await user.click(switchOf());
    const off = snapshot();    expect(off.line).toBe(on.line);
    expect(off.grid).toEqual(on.grid);
    expect(off.ring).toBe(on.ring);
    await user.click(switchOf());
    expect(snapshot()).toEqual(on);
  });

  it('should leave the switch out of a Trade with no Bar session', () => {
    open(CLOSE_ONLY);
    expect(screen.queryByRole('button', { name: 'Candles' })).toBeNull();
  });

  it('should start with candles on each time the Replay opens, and leave the data table open, high, low and close unchanged by the switch', async () => {
    const user = userEvent.setup();
    const first = open();
    const table = () => [...first.container.querySelectorAll('.replay-session-card')].map((card) => card.textContent);
    const before = table();
    expect(before.filter((text) => text?.includes('Open $'))).toHaveLength(2);
    await user.click(switchOf());
    expect(candles(first.container)).toHaveLength(0);
    expect(table()).toEqual(before);
    // Closed while off: the next opening starts with candles on.
    first.unmount();
    const second = open();
    expect(switchOf().getAttribute('aria-pressed')).toBe('true');
    expect(candles(second.container)).toHaveLength(2);
  });

  it('should give each candle an accessible description', () => {
    open();
    const hits = within(screen.getByRole('group', { name: 'Sessions' }));
    // The charts are one image described by the cards; each session's own button says its candle.
    expect(hits.getByRole('button', { name: 'Mon Nov 2', description: 'Candle · Open $57.10 · High $58.40 · Low $56.90 · Close $57.80' })).toBeTruthy();
    expect(hits.getByRole('button', { name: 'Thu Nov 5', description: 'Candle · Open $54.00 · High $55.50 · Low $53.50 · Close $55.20' })).toBeTruthy();
    // A close-only session and a gap are drawn as no candle, so they describe none.
    for (const name of ['Tue Nov 3', 'Wed Nov 4']) expect(hits.getByRole('button', { name }).hasAttribute('aria-describedby')).toBe(false);
  });
});
