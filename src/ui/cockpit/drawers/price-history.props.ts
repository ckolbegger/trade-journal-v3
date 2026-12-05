import { instrumentKey, type Instrument } from '../../../domain/instrument/index.ts';
import type { Rational } from '../../../domain/values/index.ts';
import { signedMoney } from '../../screens/payoff-text.ts';
import { acknowledgedUnavailableStatusLabel } from '../../calculation-words.ts';
import type { TradeDetailView } from '../../../app/types.ts';
import { underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
import { decimalMoney, closeOfWords, decimalUnderlyingPrice, savedAtWords, shortDate } from '../../format.ts';
import type { PriceHistoryProps } from './price-history.types.ts';

// What this adapter reads of `TradeReplayView` (coordinators/trade-views/replay-view.ts). The UI reaches views only through the
// facade (`ui-only-through-facade`), and the Trade Views index does not export that type yet, so the needed slice is declared here;
// the real view is assignable to it.
export interface ReplaySource {
  readonly instruments: readonly Instrument[];
  readonly sessions: readonly {
    readonly date: string;
    // The Position held at the session's Mark: signed quantity per Instrument. Nothing held means no Mark was due.
    readonly positions: readonly { readonly quantity: Rational }[];
    readonly marks: readonly {
      readonly instrument: Instrument;
      readonly resolution: { readonly kind: 'Available'; readonly mark: { readonly price: string; readonly source: string; readonly savedAt: string; readonly observedAt?: string; readonly overridden?: true; readonly correctionReason?: string }; readonly bar?: { readonly high: string; readonly low: string } } | { readonly kind: 'Missing' | 'AcknowledgedUnavailable' };
    }[];
    readonly tradePnl: { readonly kind: 'Value'; readonly value: Rational } | { readonly kind: 'Unbounded' | 'NotApplicable' | 'Unavailable' };
  }[];
}
type TradeReplayView = ReplaySource;
type Session = TradeReplayView['sessions'][number];
type Cell = PriceHistoryProps['columns'][number]['cells'][number];

const rowLabel = (instrument: Instrument): string => (instrument.kind === 'Stock' ? `${instrument.symbol} Mark` : `${instrument.right} Mark`);

// An Instrument's Mark in a session, or null for a gap (a gap is never filled, A210).
function markCell(session: Session, instrument: Instrument, watched: Watched, timeZone: string): Cell {
  const mark = session.marks.find((m) => instrumentKey(m.instrument) === instrumentKey(instrument));
  if (mark?.resolution.kind !== 'Available') {
    // Nothing held at the close: no Mark was due, so the cell is not a gap (plain "—", not "No Mark").
    if (heldNothing(session)) return { text: '—' };
    // An acknowledged Mark is neither a price nor a gap (W78).
    return mark?.resolution.kind === 'AcknowledgedUnavailable' ? { text: acknowledgedUnavailableStatusLabel() } : null;
  }
  const { price, source, savedAt, observedAt, overridden, correctionReason } = mark.resolution.mark;
  const { bar } = mark.resolution;
  // An Underlying's price has no "$" where the Trade watches it only as an option's Underlying (C3); a held stock's Mark is money (C1), as in Today and the Journal.
  const format = underlyingOnly(watched, instrument) ? decimalUnderlyingPrice : decimalMoney;
  const text = format(price);
  // A fetched Mark names the pricing provider and the session it closed (W167); a typed one, Manual and when it was saved (W33).
  const saved = source !== 'Manual' && observedAt !== undefined ? closeOfWords(observedAt) : `${source} · saved ${savedAtWords(savedAt, timeZone)}`;
  const note = correctionReason !== undefined ? `Corrected: ${correctionReason}` : overridden && 'Overridden';
  // W179: a Bar session's range after the source, in the cell's own price form.
  const range = bar !== undefined && instrument.kind === 'Stock' && `H ${format(bar.high)} L ${format(bar.low)}`;
  const provenance = [saved, range, note].filter(Boolean).join('. ');
  return { text, provenance, label: `${text}. ${provenance}`, ...(correctionReason !== undefined && { corrected: true as const }) };
}

function pnlCell(session: Session): Cell {
  if (session.tradePnl.kind !== 'Value') return null;
  const { value } = session.tradePnl;
  return { text: signedMoney(value), ...(value.numerator !== 0n && { tone: value.numerator > 0n ? ('gain' as const) : ('loss' as const) }) };
}

// A session whose close held no Position (a Closed Trade's final session) was owed no Mark (A211's Position held).
const heldNothing = (session: Session): boolean => session.positions.every((p) => p.quantity.numerator === 0n);
// Still owed: a Missing Mark. An acknowledged one is not owed (T9R2.2).
const lacksMarks = (session: Session): boolean => !heldNothing(session) && session.marks.some((m) => m.resolution.kind === 'Missing');
// Acknowledged, with nothing else still owed: a session with a Missing Mark counts as Missing only.
const acknowledgedSession = (session: Session): boolean => !heldNothing(session) && !lacksMarks(session) && session.marks.some((m) => m.resolution.kind === 'AcknowledgedUnavailable');

// The Instruments the Detail watches; the shell hands the drawer its view as `unknown` (ShellProps), since a component may not name `app/types`.
export const watchedOfView = (view: unknown): Watched => (view === undefined ? [] : watchedOf(view as TradeDetailView));

// W1: the Price History tab's count, the sessions without Marks (Missing only) (T8P.22 shows it on the tab).
export function priceHistoryTabCount(replay: TradeReplayView): number {
  return replay.sessions.filter(lacksMarks).length;
}

// W9's table: newest session first, one row per Instrument's Mark, then Trade P&L.
export function priceHistoryProps(replay: TradeReplayView, onOpenReview: () => void, timeZone: string, watched: Watched): PriceHistoryProps {
  const sessions = [...replay.sessions].reverse();
  return {
    rowLabels: [...replay.instruments.map(rowLabel), 'Trade P&L'],
    columns: sessions.map((session) => {
      const [weekday = '', ...date] = shortDate(session.date).split(' ');
      return { session: session.date, weekday, date: date.join(' '), cells: [...replay.instruments.map((i) => markCell(session, i, watched, timeZone)), pnlCell(session)] };
    }),
    missingCount: priceHistoryTabCount(replay),
    acknowledgedCount: replay.sessions.filter(acknowledgedSession).length,
    onOpenReview,
  };
}
