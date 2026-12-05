import type { ClosedTradeDetail, OpenTradeDetail, TradeDetailView } from '../../../app/types.ts';
import { expiredOn, instrumentKey, type Instrument } from '../../../domain/instrument/index.ts';
import { isAcknowledgedUnavailablePrice, text, unavailableWords } from '../../calculation-words.ts';
import { parseDecimal, type Rational } from '../../../domain/values/index.ts';
import { decimalMoney, decimalUnderlyingPrice, money, shortDate, underlyingPrice } from '../../format.ts';
import { toWorkspaceLocal } from '../../../domain/time/index.ts';
import { signed } from '../../figures.ts';
import { conditionDirection } from '../../screens/option-words.ts';
import { entryOf, heldEntryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
import { markAsOf, provisionalAt } from '../../useLatestPrices.ts';
import type { PriceTrackProps } from '../track.types.ts';
import type { TodayDrawerProps } from './today.types.ts';

// The adapter from the Detail view, and the replay when there is one, to the Today drawer's plain props (A216). The replay is absent until
// Trade Detail reads `replayTrade` (T8P.22); without it the drawer leaves the comparison and the earlier markers out.
export interface TodayInput {
  readonly view: TradeDetailView;
  readonly timeZone: string;
  readonly replay?: TodayReplay;
}

// What the drawer reads of `TradeReplayView` (`coordinators/trade-views/replay-view.ts`): the Instruments in row order, and per completed
// session, oldest first, each Instrument's Mark or gap with its change since its previous Mark. The UI reaches the replay only through the
// facade's types (lint:deps `ui-only-through-facade`), and the Trade Views index does not export that type yet, so this is its structural subset:
// a `TradeReplayView` is assignable to it, which T8P.22's wiring relies on.
export interface TodayReplay {
  readonly instruments: readonly Instrument[];
  readonly sessions: readonly Session[];
}

interface Session {
  readonly date: string;
  readonly marks: readonly ReplayedMark[];
}

interface ReplayedMark {
  readonly instrument: Instrument;
  readonly resolution:
    | { readonly kind: 'Available'; readonly mark: { readonly price: string; readonly source: string; readonly savedAt: string; readonly correctionReason?: string } }
    | { readonly kind: 'Missing' | 'AcknowledgedUnavailable' };
  readonly change: { readonly since: string; readonly dollars: Rational } | null;
}

const markOf = (session: Session | undefined, instrument: Instrument): ReplayedMark | undefined =>
  session?.marks.find((m) => instrumentKey(m.instrument) === instrumentKey(instrument));

const hasMarks = (session: Session): boolean => session.marks.some((m) => m.resolution.kind === 'Available');

// The latest session and the latest earlier one with Marks: the price tracks' "earlier" marker (T8R.8 gives the tracks their own design).
function comparisonOf(replay: TodayReplay | undefined): { readonly now: Session; readonly earlier: Session } | undefined {
  const now = replay?.sessions.at(-1);
  const earlier = replay?.sessions.slice(0, -1).findLast(hasMarks);
  return now && earlier ? { now, earlier } : undefined;
}

// "Put Mark" for an option, "MNO Mark" for a stock.
const rowLabel = (instrument: Instrument): string => (instrument.kind === 'Option' ? `${instrument.right} Mark` : `${instrument.symbol} Mark`);

const asNumber = (value: Rational): number => Number(value.numerator) / Number(value.denominator);

// An Underlying's price has no "$" where the Trade watches it only as an option's Underlying (C3); a held stock's and an option's are money.
const priceTextOf = (watched: Watched) => (instrument: Instrument, text: string): string =>
  underlyingOnly(watched, instrument) ? decimalUnderlyingPrice(text) : decimalMoney(text);

// The table's cells are selected, never computed (A233): a Mark comes from the replay session dated the column's date, and a session that has
// not ended (so is not in the replay) or had no Mark reads "—". Change is the replay's, for Today's session, and only against Yesterday's column.
// Outside session-policy coverage the view names no dates (A232): the headings carry none and no cell is selected.
function marksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail): TodayDrawerProps['marks'] {
  const watched = watchedOf(view);
  const columns = view.marksColumns;
  if (!replay) return undefined;
  const sessionOn = (date: string | undefined): Session | undefined => replay.sessions.find((s) => s.date === date);
  const today = sessionOn(columns?.today.date);
  const yesterday = sessionOn(columns?.yesterday);
  const cell = markCellOf(watched);
  // W157's price form, or beside an Instrument valued from its Mark (no current price) that Mark and its date (W178); otherwise the session's Mark.
  const { provisional } = view.current;
  const todayCell = (instrument: Instrument): string => (provisional && provisionalCellOf(view, provisional, instrument, timeZone)) || cell(instrument, today);
  const change = (instrument: Instrument): string => {
    const format = signed(underlyingOnly(watched, instrument) ? underlyingPrice : money);
    // While Today's price is a Provisional Price, Change is against the last Mark (the Yesterday column's), computed from the price shown.
    const price = provisional?.prices.find((p) => p.instrumentKey === instrumentKey(instrument));
    if (price) {
      const last = markOf(yesterday, instrument)?.resolution;
      const now = parseDecimal(price.price);
      const before = last?.kind === 'Available' ? parseDecimal(last.mark.price) : undefined;
      return now.ok && before?.ok ? format(now.value.sub(before.value)) : '—';
    }
    const against = markOf(today, instrument)?.change;
    if (!against || against.since !== columns?.yesterday) return '—';
    return format(against.dollars);
  };
  return {
    columns: [todayHeadingOf(columns), columns ? `Yesterday, ${shortDate(columns.yesterday)}` : 'Yesterday', 'Change'],
    rows: replay.instruments.map((instrument) => ({ label: rowLabel(instrument), today: todayCell(instrument), yesterday: cell(instrument, yesterday), change: change(instrument) })),
  };
}

// The Today cell of an Instrument a provisional valuation covers: its Provisional Price with the price's time (W157), or the Mark it was valued from with its date (W178).
function provisionalCellOf(view: OpenTradeDetail, provisional: NonNullable<OpenTradeDetail['current']['provisional']>, instrument: Instrument, timeZone: string): string | undefined {
  const key = instrumentKey(instrument);
  const watched = watchedOf(view);
  const format = priceTextOf(watched);
  const price = provisional.prices.find((p) => p.instrumentKey === key);
  if (price) return `${format(instrument, price.price)} ${provisionalAt(price.observedAt, timeZone)}`;
  // The Mark the Instrument's entry gives: the contract's, or on an option Trade the Underlying's own.
  const mark = markPriceOf(view.current.evaluation, instrument);
  const { expectedMarkDate } = view.current;
  return provisional.markValued.includes(key) && mark !== undefined && expectedMarkDate ? `${format(instrument, mark)} · ${markAsOf(expectedMarkDate)}` : undefined;
}

// The Mark an Instrument's entry gives; none when its entry names a Provisional Price or why there is no price.
function markPriceOf(evaluation: OpenTradeDetail['current']['evaluation'], instrument: Instrument): string | undefined {
  const price = entryOf(evaluation, instrument)?.price;
  return price?.kind === 'Mark' ? price.price : undefined;
}

// "Today, Thu Oct 15", or "Next session, Mon Oct 19" once the day's session has ended; no date outside session-policy coverage (A232).
const todayHeadingOf = (columns: OpenTradeDetail['marksColumns']): string => (columns ? `${columns.today.next ? 'Next session' : 'Today'}, ${shortDate(columns.today.date)}` : 'Today');

// A Mark cell: the replay session's Mark, or "—" for a session that has not ended or had none.
const markCellOf = (watched: Watched) => (instrument: Instrument, session: Session | undefined): string => {
  const mark = markOf(session, instrument);
  return mark?.resolution.kind === 'Available' ? priceTextOf(watched)(instrument, mark.resolution.mark.price) : '—';
};

// An expired option's cell reads "Expired" and a screen reader hears "Expired Fri Nov 20" (W25).
const expiredName = (instrument: Instrument): string => `Expired${instrument.kind === 'Option' ? ` ${shortDate(instrument.expiration)}` : ''}`;

// A Settlement Due Detail's table (A234): the option's cell is "Expired" for a column dated after its expiration, otherwise its replayed Mark;
// the Underlying's cells are the Detail's own, since the replay ends at the expiration session. Both of its cells and Change are selected, not computed.
function settlementMarksOf(input: TodayInput, view: OpenTradeDetail): TodayDrawerProps['marks'] {
  const { replay } = input;
  const columns = view.marksColumns;
  const base = marksOf(input, view);
  if (!base || !replay) return base;
  const { settlementUnderlying: underlying } = view;
  const pointText = (point: NonNullable<OpenTradeDetail['settlementUnderlying']>['today']): string => (point?.kind === 'Available' ? decimalUnderlyingPrice(point.price) : '—');
  return {
    ...base,
    rows: base.rows.map((row, index) => {
      const instrument = replay.instruments[index]!;
      if (instrument.kind === 'Stock') {
        return { ...row, today: pointText(underlying?.today), yesterday: pointText(underlying?.yesterday), change: underlying?.change ? signed(underlyingPrice)(underlying.change.dollars) : '—' };
      }
      const after = (date: string | undefined): boolean => date !== undefined && expiredOn(instrument, date);
      const name = expiredName(instrument);
      return {
        ...row,
        ...(after(columns?.today.date) && { today: 'Expired', todayName: name, change: '—' }),
        ...(after(columns?.yesterday) && { yesterday: 'Expired', yesterdayName: name }),
      };
    }),
  };
}

// A Closed Detail's table (A235): the second column is the exit session's, headed "Exit Fri Nov 13" (by sale) or "Expired Fri Nov 20" (by
// expiration) by the Detail's exit session. An Instrument's cell is its final exit Execution's price (an option that expired reads "Expired") and the
// Underlying's its Mark at that session, or "—" until that session's Marks exist. Today's column is headed by the view and empty.
function closedMarksOf({ replay }: TodayInput, view: ClosedTradeDetail): TodayDrawerProps['marks'] {
  if (!replay) return undefined;
  const watched = watchedOf(view);
  const byExpiration = view.terminalDisposition.kind === 'Value' && view.terminalDisposition.value.some(({ mechanism }) => mechanism === 'Expiration');
  // The exit session is the Detail's (decision P1); the replay reaches it only once that session has closed, so until then the Underlying's cell is a dash.
  const exitDate = view.exitSessionDate;
  const exitSession = replay.sessions.find((session) => session.date === exitDate);
  const cell = markCellOf(watched);
  const exitPrice = (instrument: Instrument): string => {
    const final = view.positionChanges.flatMap((change) => change.executions).filter((e) => instrumentKey(e.instrument) === instrumentKey(instrument)).at(-1);
    return final ? priceTextOf(watched)(instrument, final.price) : '—';
  };
  // The exit cell: the option's "Expired" by expiration, the Underlying's Mark at the exit session, otherwise the final exit Execution's price.
  const exitCell = (instrument: Instrument, underlying: boolean, expired: boolean): string => {
    if (expired) return 'Expired';
    if (underlying) return cell(instrument, exitSession);
    return exitPrice(instrument);
  };
  return {
    columns: [todayHeadingOf(view.marksColumns), `${byExpiration ? 'Expired' : 'Exit'}${exitDate ? ` ${shortDate(exitDate)}` : ''}`, 'Change'],
    rows: replay.instruments.map((instrument) => {
      const underlying = underlyingOnly(watched, instrument);
      // By expiration the option's cell is "Expired", not a price.
      const expired = byExpiration && !underlying;
      return {
        label: rowLabel(instrument),
        today: '',
        yesterday: exitCell(instrument, underlying, expired),
        ...(expired && { yesterdayName: expiredName(instrument) }),
        change: '—',
      };
    }),
  };
}

// One price track from the conditions it draws (A215): the zones reach the track's ends, which sit a tenth of the span beyond the prices.
function trackOf(
  title: string,
  conditions: readonly { readonly role: 'Stop' | 'Target'; readonly boundary: string; readonly below: boolean }[],
  markers: { readonly entry?: number; readonly earlier?: { readonly label: string; readonly price: number }; readonly now?: number },
  format: (text: string) => string,
  nowText: string | undefined,
  zeroBased: boolean,
  ticks: PriceTrackProps['ticks'] = [],
): PriceTrackProps | undefined {
  const prices = [...conditions.map((c) => Number(c.boundary)), ...ticks.map((t) => t.price), ...[markers.entry, markers.earlier?.price, markers.now].filter((p): p is number => p !== undefined)];
  // A track with nothing to place on it is not drawn.
  if (prices.length === 0) return undefined;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const margin = ((high - low) || high || 1) / 10;
  const min = zeroBased ? 0 : Math.max(0, low - margin);
  const max = high + margin;
  const names = [...conditions.map((c) => `${c.role} ${format(c.boundary)}`), ...(nowText === undefined ? [] : [`now ${format(nowText)}`])];
  return {
    title,
    accessibleName: `${title}: ${names.join(', ')}`,
    min,
    max,
    zones: conditions.map((c) => ({ role: c.role, from: c.below ? min : Number(c.boundary), to: c.below ? Number(c.boundary) : max })),
    markers: [
      ...(markers.entry === undefined ? [] : [{ kind: 'entry' as const, label: 'entry', price: markers.entry }]),
      ...(markers.earlier ? [{ kind: 'earlier' as const, label: markers.earlier.label, price: markers.earlier.price }] : []),
      ...(markers.now === undefined ? [] : [{ kind: 'now' as const, label: 'now', price: markers.now }]),
    ],
    ticks,
  };
}

function tracksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail): readonly PriceTrackProps[] {
  const leg = plannedLegOf(view);
  if (!leg) return [];
  const comparison = comparisonOf(replay);
  const earlierOf = (instrument: Instrument) => {
    const mark = markOf(comparison?.earlier, instrument);
    return comparison && mark?.resolution.kind === 'Available' ? { label: shortDate(comparison.earlier.date), price: Number(mark.resolution.mark.price) } : undefined;
  };
  // The entry dot is the open lots' average (A236) and each open lot has a tick at its price (A237): both are the view's, never recalculated.
  const entryPrice = view.openAverage && asNumber(view.openAverage);
  const executions = view.positionChanges.flatMap((change) => change.executions);
  const ticks = view.positions.flatMap((p) =>
    p.openLots.map((lot) => {
      const opened = executions.find((e) => e.factId === lot.openingExecutionId)?.economicTime ?? '';
      return { label: `${money(lot.price)} · ${openedDate(opened, timeZone)}`, price: asNumber(lot.price) };
    }),
  );
  const { evaluation, provisional } = view.current;
  const symbol = view.plan.underlying;
  // The marker is the Provisional Price when the valuation has one for the Instrument, otherwise its Mark.
  const nowOf = (instrument: Instrument): string | undefined =>
    provisional?.prices.find((p) => p.instrumentKey === instrumentKey(instrument))?.price ?? markPriceOf(evaluation, instrument);
  const below = (condition: (typeof evaluation.conditions)[number]) =>
    leg.instrument.kind === 'Option'
      ? conditionDirection(condition.role, condition.kind, { right: leg.instrument.right, side: leg.side }) === 'below'
      : (leg.side === 'Long') === (condition.role === 'Stop');
  const conditionsOf = (kind: 'UnderlyingPrice' | 'StructureValue') =>
    evaluation.conditions.filter((c) => c.kind === kind).map((c) => ({ role: c.role, boundary: c.boundary, below: below(c) }));
  const earlierMarker = (instrument: Instrument) => {
    const earlier = earlierOf(instrument);
    return earlier && { earlier };
  };
  if (!view.holdings.holdsOption) {
    const stock: Instrument = { kind: 'Stock', symbol };
    const now = nowOf(stock);
    return drawn([trackOf(symbol, conditionsOf('UnderlyingPrice'), { ...(entryPrice !== undefined && { entry: entryPrice }), ...earlierMarker(stock), ...(now !== undefined && { now: Number(now) }) }, decimalMoney, now, false, ticks)]);
  }
  const underlying: Instrument = { kind: 'Stock', symbol };
  const underlyingNow = nowOf(underlying);
  const underlyingTrack = trackOf(symbol, conditionsOf('UnderlyingPrice'), { ...earlierMarker(underlying), ...(underlyingNow !== undefined && { now: Number(underlyingNow) }) }, decimalUnderlyingPrice, underlyingNow, false);
  const optionNow = nowOf(leg.instrument);
  return drawn([
    trackOf('Option price', conditionsOf('StructureValue'), { ...(entryPrice !== undefined && { entry: entryPrice }), ...earlierMarker(leg.instrument), ...(optionNow !== undefined && { now: Number(optionNow) }) }, decimalMoney, optionNow, true, ticks),
    underlyingTrack,
  ]);
}

const drawn = (tracks: readonly (PriceTrackProps | undefined)[]): readonly PriceTrackProps[] => tracks.filter((track): track is PriceTrackProps => track !== undefined);

// "10:20 am" in the Workspace zone.
const clockTime = (instant: string, timeZone: string): string =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(new Date(instant)).replace(/\s?([AP])M$/, (_, half: string) => ` ${half.toLowerCase()}m`);

// "Fri Oct 9" in the Workspace zone.
const openedDate = (instant: string, timeZone: string): string => shortDate(toWorkspaceLocal(instant, timeZone).split('T')[0] ?? '');

// Before any Marks Trade Views names the session whose close brings them (`firstMarksDue`, revision 90); the drawer infers nothing. The
// opening is the opening Position Change's, in the Workspace zone.
function noMarksTextOf(view: OpenTradeDetail, timeZone: string): string | undefined {
  const { firstMarksDue } = view.current;
  if (firstMarksDue === undefined) return undefined;
  const resolved = view.entryResolution.kind === 'Resolved' ? view.entryResolution.positionChangeId : undefined;
  const opened = view.positionChanges.find((c) => c.factId === resolved) ?? view.positionChanges[0];
  const when = opened ? ` ${openedDate(opened.economicTime, timeZone)} at ${clockTime(opened.economicTime, timeZone)}` : '';
  return `No Marks yet. This Trade opened${when}. Its first Marks, and every figure that needs them, are due once the ${shortDate(firstMarksDue)} session ends.`;
}

// Under the table (W29): an acknowledged Mark as the trader's acknowledgment, not a price, and the older Stale context. Each only where it applies.
function notesOf({ timeZone }: TodayInput, view: OpenTradeDetail): TodayDrawerProps['notes'] {
  const { markResolution, evaluation } = view.current;
  const held = heldEntryOf(evaluation);
  const stale = held?.price.kind === 'None' ? held.price.olderMark : undefined;
  const heldInstrument = heldInstrumentOf(view);
  // The Underlying the Trade watches only as an option's Underlying: a stock Trade's own Instrument is its held one.
  const underlyingStock: Instrument = { kind: 'Stock', symbol: view.plan.underlying };
  const underlying = underlyingOnly(watchedOf(view), underlyingStock) ? underlyingStock : undefined;
  // The same words for each Mark, the Underlying's (the table's first row) before the contract's.
  const acknowledgmentOf = (instrument: Instrument): string =>
    `${text(unavailableWords({ reason: 'AcknowledgedUnavailable', instrument, date: evaluation.valuationDate }, 'sentence', timeZone), timeZone)}: your acknowledgment, not a price`;
  const underlyingPrice = underlying && entryOf(evaluation, underlying)?.price;
  const acknowledged = [
    ...(underlyingPrice && isAcknowledgedUnavailablePrice(underlyingPrice) ? [acknowledgmentOf(underlyingStock)] : []),
    ...(markResolution?.kind === 'AcknowledgedUnavailable' && heldInstrument ? [acknowledgmentOf(heldInstrument)] : []),
  ];
  if (!stale && acknowledged.length === 0) return undefined;
  return {
    ...(acknowledged.length > 0 && { acknowledged }),
    ...(stale && { stale: `Stale context: ${decimalMoney(stale.price)} from ${shortDate(stale.tradingDate)} close (stale, not used in any current figure)` }),
  };
}

export function todayProps(input: TodayInput): TodayDrawerProps {
  const { view } = input;
  if (!('current' in view)) return { tracks: [] };
  if ('terminalDisposition' in view) {
    const closedMarks = closedMarksOf(input, view);
    return { ...(closedMarks && { marks: closedMarks }), stamp: 'Closed', tracks: [] };
  }
  // A Settlement Due Detail has the Marks table and its notes alone (revision 96): no price tracks, dated card or At entry.
  if (view.settlement.length > 0) {
    const settlementMarks = settlementMarksOf(input, view);
    const settlementNotes = notesOf(input, view);
    return { ...(settlementMarks && { marks: settlementMarks }), ...(settlementNotes && { notes: settlementNotes }), tracks: [] };
  }
  const marks = marksOf(input, view);
  const noMarksText = noMarksTextOf(view, input.timeZone);
  const notes = notesOf(input, view);
  return {
    ...(marks && { marks }),
    ...(notes && { notes }),
    ...(noMarksText && { noMarksText }),
    tracksHeading: watchedOf(view).length > 1 ? 'Where the prices sit' : 'Where the price sits',
    tracks: tracksOf(input, view),
  };
}
