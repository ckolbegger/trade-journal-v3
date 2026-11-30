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
