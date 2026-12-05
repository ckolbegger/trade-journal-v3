import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import type { UiFacade } from '../../app/compose.ts';
import type { ClosedTradeItem, IncoherentClosedTradeItem, IncoherentOpenTradeItem, IncoherentPlannedTradeItem, OpenTradeItem, PlannedTradeItem } from '../../app/types.ts';
import { PageTitle } from '../PageTitle.tsx';
import { Badge, type BadgeTone } from '../Badge.tsx';
import { TradeText } from '../TradeText.tsx';
import { isMarkLacking, isMarkMissing } from '../calculation-words.ts';
import { calculation, FACTS_INCOHERENT_FIGURE, FACTS_INCOHERENT_LABEL, pnlText, signed, unavailableLabel } from '../figures.ts';
import { localTime, money, netCost, quantity, ratio, rMultiple, shortDate, tradeSummary } from '../format.ts';
import { Meter } from '../cockpit/meter/meter.tsx';
import { meterProps } from '../cockpit/meter/meter.props.ts';
import { LatestPricesButton } from '../LatestPricesButton.tsx';
import { useRuntime } from '../runtime.tsx';
import { markAsOf, pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';
import { instrumentKey } from '../../domain/instrument/index.ts';
import { closedByExpiration, closedViaOptionShort, timingLabel } from './option-disposition.ts';

export interface TradeListProps {
  readonly facade: UiFacade;
}

// The lifecycles a Trade list can show (A32, A95); Open is the default.
const LIFECYCLES = ['Open', 'Planned', 'Closed'] as const;
type Lifecycle = (typeof LIFECYCLES)[number];

// The Closed list pages by 50 (A95): its Ready state keeps the cursor of the next page and how the last
// "Show more" went. Open and Planned do not page.
type Paging =
  | { readonly kind: 'Loading' }
  | { readonly kind: 'Failed' }
  // `focused`: the Show more button held focus when the page arrived, before it could be removed.
  | { readonly kind: 'Refreshed'; readonly focused: boolean }
  // The index of the first row the last page added.
  | { readonly kind: 'Appended'; readonly from: number; readonly focused: boolean };
// `rereadFailed`: the Open list's re-read after a press of Get latest prices failed, so the rows are the earlier ones.
type ReadyState = { readonly kind: 'Ready'; readonly items: readonly unknown[]; readonly nextCursor?: string; readonly paging?: Paging; readonly rereadFailed?: boolean };
type ListState = { readonly kind: 'Loading' } | ReadyState | { readonly kind: 'Error' };

// The Trades view: lifecycle tabs over one list each, with Loading, Ready, Empty, and Error kept
// distinct: never a false Empty while loading or after a failure. The selected tab lives in the
// URL, so it survives navigation to a Trade and back.
export function TradeList({ facade }: TradeListProps) {
  const [params, setParams] = useSearchParams();
  const requested = params.get('lifecycle');
  const lifecycle: Lifecycle = LIFECYCLES.find((l) => l === requested) ?? 'Open';
  // Every request gets its own key, so a result is shown only for the request that asked for it.
  // A tab switch is a navigation, which carries a fresh location key; Retry counts attempts.
  const navigation = useLocation().key;
  const [attempt, setAttempt] = useState(0);
  const key = `${lifecycle}:${navigation}:${attempt}`;
  const [settled, setSettled] = useState<{ readonly key: string; readonly state: ListState }>();

  useEffect(() => {
    let current = true;
    const settle = (state: ListState) => {
      if (current) setSettled({ key, state });
    };
    facade.TradeViewsAndReporting.browseTrades({ lifecycle }).then(
      (result) => settle(result.kind === 'Ready' ? { kind: 'Ready', items: result.view.items, ...(result.view.nextCursor ? { nextCursor: result.view.nextCursor } : {}) } : { kind: 'Error' }),
      () => settle({ kind: 'Error' }),
    );
    return () => {
      current = false;
    };
  }, [facade, lifecycle, key]);

  // What the page shows now, for a re-read to tell whether the list is there to take its answer.
  const shown = useRef(settled);
  useEffect(() => {
    shown.current = settled;
  });
  const state: ListState = settled?.key === key ? settled.state : { kind: 'Loading' };
  // Closed only. A page is shown only for the request that asked for it: the key changes with a tab
  // switch or a full Retry, so a late page for an earlier key finds nothing to change.
  const showMore = (cursor: string, holdsFocus: () => boolean) => {
    const change = (to: (ready: ReadyState) => ReadyState) => setSettled((now) => (now?.key === key && now.state.kind === 'Ready' ? { key, state: to(now.state) } : now));
    const failed = () => change((ready) => ({ ...ready, paging: { kind: 'Failed' } }));
    change((ready) => ({ ...ready, paging: { kind: 'Loading' } }));
    const browse = facade.TradeViewsAndReporting.browseTrades;
    browse({ lifecycle: 'Closed', cursor })
      .then(async (result) => {
        // A commit since the first page ends its cursors (trade-record): start again from page one.
        const refreshed = result.kind === 'Rejected' && result.reason === 'CursorExpired';
        const page = refreshed ? await browse({ lifecycle: 'Closed' }) : result;
        if (page.kind !== 'Ready') return failed();
        const { items, nextCursor } = page.view;
        // Asked before the update, while the pressed button is still on the page.
        const focused = holdsFocus();
        change((ready) => ({
          kind: 'Ready',
          items: refreshed ? items : [...ready.items, ...items],
          ...(nextCursor ? { nextCursor } : {}),
          paging: refreshed ? { kind: 'Refreshed', focused } : { kind: 'Appended', from: ready.items.length, focused },
        }));
      })
      .catch(failed);
  };
  // Reads the Open list again in place after a press of Get latest prices: the rows and the button stay, and the page changes only for the request that asked.
  // It answers whether the list took the answer: a list still loading (or since changed) takes none.
  const reread = () => {
    const change = (to: (ready: ReadyState) => ReadyState) => {
      const applied = shown.current?.key === key && shown.current.state.kind === 'Ready';
      setSettled((now) => (now?.key === key && now.state.kind === 'Ready' ? { key, state: to(now.state) } : now));
      return applied;
    };
    return facade.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }).then(
      (result) => change((ready) => (result.kind === 'Ready' ? { kind: 'Ready', items: result.view.items } : { ...ready, rereadFailed: true })),
      () => change((ready) => ({ ...ready, rereadFailed: true })),
    );
  };
  // Every switch asks again: a page shown earlier is never presented as current.
  const select = (next: Lifecycle) => setParams(next === 'Open' ? {} : { lifecycle: next }, { replace: true });
  // The tablist pattern: one tab stop, with the arrow, Home, and End keys moving between tabs.
  const moveBetweenTabs = (event: KeyboardEvent) => {
    const at = LIFECYCLES.indexOf(lifecycle);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: LIFECYCLES.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = LIFECYCLES[(to + LIFECYCLES.length) % LIFECYCLES.length]!;
    select(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <section>
      <PageTitle>Trades</PageTitle>
      <div role="tablist" aria-label="Trades by lifecycle" className="tabs" onKeyDown={moveBetweenTabs}>
        {LIFECYCLES.map((l) => (
          <button
            key={l}
            type="button"
            role="tab"
            id={`tab-${l}`}
            aria-selected={l === lifecycle}
            // Only the selected tab's panel is rendered, so only it is referenced.
            aria-controls={l === lifecycle ? `panel-${l}` : undefined}
            tabIndex={l === lifecycle ? 0 : -1}
            onClick={() => select(l)}
          >
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${lifecycle}`} aria-labelledby={`tab-${lifecycle}`}>
        {lifecycle === 'Open' && <OpenList facade={facade} state={state} retry={() => setAttempt((n) => n + 1)} showPlanned={() => select('Planned')} reread={reread} />}
        {lifecycle === 'Planned' && <PlannedList state={state} retry={() => setAttempt((n) => n + 1)} />}
        {lifecycle === 'Closed' && <ClosedList state={state} retry={() => setAttempt((n) => n + 1)} showMore={showMore} />}
      </div>
    </section>
  );
}

interface ListProps {
  readonly state: ListState;
  readonly retry: () => void;
}

// The benchmark (T2.21) times the complete Open list to `tj:open-list-ready`, and a cold start to
// `tj:interactive`: the first complete Open list while the runtime is Writable.
function markOpenListReady(writable: boolean) {
  performance.mark('tj:open-list-ready');
  if (writable && performance.getEntriesByName('tj:interactive', 'mark').length === 0) performance.mark('tj:interactive');
}

// The Open list's table as text: the column headers, then each row's cells as the table shows them (a cell's text with its
// badges, in reading order). The benchmark generator calls this for its expected rows (D8 T8.18-F2), and a test holds the
// rendered table equal to it.
export const OPEN_HEADERS = ['Underlying', 'Trade', 'Net cost', 'P&L', 'Entry', 'Account'] as const;

export function openRowsOf(
  items: readonly (OpenTradeItem | IncoherentOpenTradeItem)[],
  timeZone: string | undefined,
): { readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] } {
  const rows = items.map((item) => {
    const derived = 'openQuantity' in item ? item : undefined;
    const cost = derived && derived.netCost.kind === 'Value' ? netCost(derived.netCost.value) : NOT_AVAILABLE;
    const disagreement = disagreementBadge(item.integrity, derived);
    const pnl = derived ? `${pnlText(markPnlOf(derived.current), derived.current.currentMarkedPnlInPlanR, timeZone)}${derived.current.datedLine ? datedLineText(derived.current.datedLine, timeZone) : ''}${markNote(derived.current)}${provisionalWord(derived.current)}` : undefined;
    const tradeCell =
      (derived?.summary ? tradeSummary(derived.summary, timeZone) : NOT_AVAILABLE) +
      (disagreement ? ` ${disagreement}` : '') +
      ` Net cost ${cost}${pnl === undefined ? '' : ` · P&L ${pnl}`}` +
      (derived ? statusBadgesOf(derived.current, derived.settlement).map((b) => ` ${b.text}`).join('') : '');
    return [
      item.underlying,
      tradeCell.trim(),
      cost,
      pnl ?? NOT_AVAILABLE,
      derived ? `${derived.entryStatus} · ${quantity(derived.openQuantity)} of ${quantity(item.plannedQuantity)}` : NOT_AVAILABLE,
      `${item.institution} — ${item.account}`,
    ];
  });
  return { headers: OPEN_HEADERS, rows };
}

// The Instruments an Open list holds, for a press of Get latest prices: each held Instrument and each held option's Underlying.
// An option's root is its Underlying without dots, as the plan form derives it.
function heldKeys(items: readonly (OpenTradeItem | IncoherentOpenTradeItem)[]): readonly string[] {
  const keys = new Set<string>();
  for (const item of items) {
    const summary = 'summary' in item ? item.summary : undefined;
    if (summary?.kind === 'Stock') keys.add(item.underlying);
    if (summary?.kind === 'Option') {
      keys.add(item.underlying);
      keys.add(instrumentKey({ kind: 'Option', symbol: item.underlying, root: item.underlying.replace(/\./g, ''), expiration: summary.expiration, strike: summary.strike, right: summary.right, multiplier: 100 }));
    }
  }
  return [...keys];
}

function OpenList({
  facade,
  state,
  retry,
  showPlanned,
  reread,
}: ListProps & {
  readonly facade: UiFacade;
  readonly showPlanned: () => void;
  readonly reread: () => Promise<boolean>;
}) {
  const { writable, timeZone } = useRuntime();
  const latest = useLatestPrices(facade, state.kind === 'Ready' ? heldKeys(state.items as readonly (OpenTradeItem | IncoherentOpenTradeItem)[]) : [], reread);
  useEffect(() => {
    if (state.kind === 'Ready') markOpenListReady(writable);
  }, [state, writable]);

  if (state.kind === 'Loading') return <p role="status">Loading open trades…</p>;
  if (state.kind === 'Error') {
    return (
      <section className="card">
        <p>We couldn’t load your open trades. Nothing was changed.</p>
        <button type="button" className="pill secondary" onClick={retry}>
          Retry
        </button>
      </section>
    );
  }
  const items = state.items as readonly (OpenTradeItem | IncoherentOpenTradeItem)[];
  // W157's line carries the latest time of the rows valued from Provisional Prices; a row with none keeps its Mark-based figures and no label (T11.36-B6).
  const latestAt = items.flatMap((item) => ('current' in item && item.current.provisionalLabel ? [item.current.provisionalLabel.oldestPriceAt] : [])).sort().at(-1);
  if (items.length === 0) {
    return (
      <section className="card empty">
        <p>No open trades. Recording an entry on a Planned Trade opens it.</p>
        <button type="button" className="pill primary" onClick={showPlanned}>
          Show Planned Trades
        </button>
      </section>
    );
  }
  return (
    <>
      <LatestPricesButton latest={latest} />
      {state.rereadFailed && <p role="status">Couldn't refresh the list. These are the earlier figures.</p>}
      <p className="list-order">{latestAt ? "In the Review's order, at the latest prices" : "In the Review's order"}</p>
      {latestAt && <p className="provisional-line">{pricesAtLine(latestAt, timeZone)}</p>}
      {/* The columns scroll inside their own focusable region on a narrow screen (Underlying pinned), never the page. */}
    <div className="table-scroll" role="region" aria-label="Open Trades" tabIndex={0}>
      <table className="trades">
        <caption>Open Trades</caption>
        <thead>
          <tr>
            <th scope="col">Underlying</th>
            <th scope="col">Trade</th>
            <th scope="col" className="number wide-only">
              Net cost
            </th>
            <th scope="col" className="number wide-only" aria-label="Current Marked Trade P&L">
              P&amp;L
            </th>
            <th scope="col">Entry</th>
            <th scope="col">Account</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            // Facts that cannot be replayed leave the Position and entry figures unavailable, never a number.
            const derived = 'openQuantity' in item ? item : undefined;
            // The read's finished meter reading (A260); a Trade whose facts cannot be replayed has none, so no meter.
            const meter = derived?.meter && meterProps(derived.meter, 'row', timeZone);
            return (
              <tr key={item.tradeId}>
                <td>
                  <Link to={`/trades/${item.tradeId}`}>{item.underlying}</Link>
                </td>
                <td>
                  <TradeCell
                    disagreement={disagreementBadge(item.integrity, derived)}
                    text={derived?.summary ? tradeSummary(derived.summary, timeZone) : NOT_AVAILABLE}
                    line={
                      <>
                        Net cost {derived && derived.netCost.kind === 'Value' ? netCost(derived.netCost.value) : NOT_AVAILABLE}
                        {derived && (
                          <>
                            {' · P&L '}
                            <Pnl current={derived.current} tradeId={item.tradeId} />
                          </>
                        )}
                      </>
                    }
                    badges={derived && <StatusBadges current={derived.current} settlement={derived.settlement} />}
                    meter={meter && <Meter {...meter} />}
                  />
                </td>
                <td className="number wide-only">{derived && derived.netCost.kind === 'Value' ? netCost(derived.netCost.value) : NOT_AVAILABLE}</td>
                <td className="number wide-only">
                  {derived ? <Pnl current={derived.current} tradeId={item.tradeId} /> : NOT_AVAILABLE}
                  {meter && <Meter {...meter} />}
                </td>
                <td>{derived ? `${derived.entryStatus} · ${quantity(derived.openQuantity)} of ${quantity(item.plannedQuantity)}` : NOT_AVAILABLE}</td>
                <td>{`${item.institution} — ${item.account}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

// A row without derived figures has facts that cannot be replayed: its figures read as FactsIncoherent's figure (A186).
const NOT_AVAILABLE = FACTS_INCOHERENT_FIGURE;

// "Records disagree" labels only an integrity disagreement of a Trade whose facts replay; one whose facts cannot be replayed gets FactsIncoherent's label (P72).
const disagreementBadge = (integrity: 'Agrees' | 'Disagrees' | undefined, derived: unknown): string | undefined =>
  integrity !== 'Disagrees' ? undefined : derived ? 'Records disagree' : FACTS_INCOHERENT_LABEL;

type Current = OpenTradeItem['current'];

// The Instrument lacking an exact Mark; absent when the P&L has its Mark or the reason is another one (a date outside coverage, a close not yet come).
function missingMark(current: Current) {
  const pnl = current.currentMarkedPnl;
  return pnl.kind === 'Unavailable' && isMarkLacking(pnl) ? { instrument: pnl.instrument } : undefined;
}

// The dated line that follows the P&L: " Tue Oct 13 close +$12.00".
const datedLineText = (datedLine: NonNullable<Current['datedLine']>, timeZone: string | undefined) =>
  ` ${shortDate(datedLine.tradingDate)} close ${pnlText(datedLine.evaluation.currentMarkedPnl, datedLine.evaluation.currentMarkedPnlInPlanR, timeZone)}`;

// A Mark missing under provisional figures names the Expected Mark Date, not the open session the provisional valuation is dated (T11.36-B5).
function markPnlOf(current: Current): Current['currentMarkedPnl'] {
  const { currentMarkedPnl: pnl, provisionalLabel, expectedMarkDate } = current;
  return provisionalLabel && expectedMarkDate && pnl.kind === 'Unavailable' && isMarkMissing(pnl) ? { ...pnl, date: expectedMarkDate } : pnl;
}

// W178: a figure valued from provisional prices that has an Instrument with no current price names the Mark it uses instead.
const markNote = (current: Current): string => (current.provisionalLabel?.someAtMark && current.expectedMarkDate ? ` · ${markAsOf(current.expectedMarkDate)}` : '');

// A row valued from Provisional Prices says so beside its figure, so its accessible name does too; a row with no price says nothing (T11.36-B6).
const provisionalWord = (current: Current): string => (current.provisionalLabel ? ' · provisional' : '');

// Current Marked Trade P&L: the figure, or in its place the words for what is missing; the Mark missing
// words link to this Trade's own card in the Review (A161). The dated line's P&L follows, labelled with its date.
function Pnl({ current, tradeId }: { readonly current: Current; readonly tradeId: string }) {
  const { currentMarkedPnlInPlanR: planR, datedLine } = current;
  const pnl = markPnlOf(current);
  const { timeZone } = useRuntime();
  const missing = missingMark(current);
  const text = pnlText(pnl, planR, timeZone);
  return (
    <>
      {missing ? <Link to={`/review?trade=${encodeURIComponent(tradeId)}&instrument=${encodeURIComponent(missing.instrument.symbol)}`}>{text}</Link> : text}
      {datedLine && datedLineText(datedLine, timeZone)}
      {markNote(current)}
      {provisionalWord(current)}
    </>
  );
}

// The Mark status and a crossed Stop or reached Target are said in text, at every width; an active condition says nothing.
// The badges are listed once, for the screen and for the Open rows' text (openRowsOf). A contract is due whenever Detail's
// panel says so, from the expiration date after the settlement time (K4, A113); one badge per role, however many of its
// conditions are crossed (A201).
function statusBadgesOf(current: Current, settlement: OpenTradeItem['settlement']): readonly { readonly tone: BadgeTone; readonly text: string }[] {
  const badges: { tone: BadgeTone; text: string }[] = [];
  if (current.currentMarkedPnl.kind === 'Unavailable' && isMarkMissing(current.currentMarkedPnl)) badges.push({ tone: 'warning', text: unavailableLabel(current.currentMarkedPnl) });
  if (settlement[0]) badges.push({ tone: 'warning', text: unavailableLabel({ reason: 'SettlementDue', instrument: settlement[0].instrument, expiration: settlement[0].expiration }) });
  if (current.conditions.some((c) => c.role === 'Stop' && c.result.kind === 'Value' && c.result.value.status === 'Breached')) badges.push({ tone: 'warning', text: 'Stop breached' });
  if (current.conditions.some((c) => c.role === 'Target' && c.result.kind === 'Value' && c.result.value.status === 'Reached')) badges.push({ tone: 'info', text: 'Target reached' });
  return badges;
}

function StatusBadges({ current, settlement }: { readonly current: Current; readonly settlement: OpenTradeItem['settlement'] }) {
  return (
    <>
      {statusBadgesOf(current, settlement).map((badge) => (
        <Fragment key={badge.text}>
          {' '}
          <Badge tone={badge.tone}>{badge.text}</Badge>
        </Fragment>
      ))}
    </>
  );
}

// The Trade cell: the summary text, then on a narrow screen a second line with the figures whose
// columns are hidden there (plan section 2a). The wide layout hides the line instead.
function TradeCell({
  text,
  disagreement,
  line,
  badges,
  indicators,
  meter,
}: {
  readonly text: string;
  // The badge's words when the row's records disagree or its facts cannot be replayed; absent when they agree.
  readonly disagreement: string | undefined;
  readonly line: ReactNode;
  readonly badges?: ReactNode;
  // Badges that belong to the first line, with the summary text.
  readonly indicators?: ReactNode;
  // The Open row's meter under the figures line; like the line, only a narrow screen shows it (the P&L column has its own).
  readonly meter?: ReactNode;
}) {
  return (
    <>
      <TradeText text={text} />
      {/* Text, not colour alone, carries the meaning; an agreeing row shows nothing. The spaces keep
          the cell's text and accessible name from running the parts together. */}
      {disagreement && (
        <>
          {' '}
          <Badge tone="warning">{disagreement}</Badge>
        </>
      )}
      {indicators}
      {line && (
        <>
          {' '}
          <span className="trade-line">{line}</span>
        </>
      )}
      {badges}
      {meter && <span className="trade-meter">{meter}</span>}
    </>
  );
}

// A Closed row's Disposition cell: "Closed via sale" for stock; for an option the mechanisms by the side it held, then its
// Option Disposition Timing after a middle dot (row 23.14).
function dispositionCell(item: ClosedTradeItem): string {
  const { terminalDisposition: disposition, optionDispositionTiming: timing, summary } = item;
  if (disposition.kind !== 'Value') return NOT_AVAILABLE;
  if (summary?.kind !== 'Option') return 'Closed via sale';
  const via = closedViaOptionShort(summary.direction, disposition.value);
  return timing?.kind === 'Value' ? `${via} · ${timingLabel(timing.value)}` : via;
}

// An Expiration closes a Trade with no Close Reason to give (row 23.15).
const closedByExpirationOf = ({ terminalDisposition: disposition }: ClosedTradeItem): boolean => disposition.kind === 'Value' && closedByExpiration(disposition.value);

const GAIN_LOSS = signed(money);
const R_MULTIPLE = signed(rMultiple);

// The read model pages by 50 (A95): "Show more closed trades" appends the next page while a cursor remains.
function ClosedList({ state, retry, showMore }: ListProps & { readonly showMore: (cursor: string, holdsFocus: () => boolean) => void }) {
  const { timeZone } = useRuntime();
  const rows = useRef<HTMLTableSectionElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const statusLine = useRef<HTMLParagraphElement>(null);
  const emptyMessage = useRef<HTMLParagraphElement>(null);
  const appendedFrom = state.kind === 'Ready' && state.paging?.kind === 'Appended' ? state.paging.from : undefined;
  const refreshed = state.kind === 'Ready' && state.paging?.kind === 'Refreshed';
  // Focus on the page (body) does not prove the button held it, so the page's arrival recorded that.
  const buttonHadFocus = state.kind === 'Ready' && (state.paging?.kind === 'Appended' || state.paging?.kind === 'Refreshed') && state.paging.focused;
  const buttonGone = state.kind === 'Ready' && !state.nextCursor;
  useEffect(() => {
    // Focus moves only when the button that held it was removed; a trader who moved on while the page
    // loaded, or whose focus was never on the button, keeps where they are.
    if (!buttonGone || !buttonHadFocus) return;
    // The button is gone: focus goes to the first new row, not to the page start. After a refresh the
    // old position means nothing, so it goes to the refreshed status line, or to the empty message.
    if (appendedFrom !== undefined) rows.current?.rows[appendedFrom]?.querySelector('a')?.focus();
    else if (refreshed) (statusLine.current ?? emptyMessage.current)?.focus();
  }, [appendedFrom, refreshed, buttonGone, buttonHadFocus]);
  if (state.kind === 'Loading') return <p role="status">Loading closed trades…</p>;
  if (state.kind === 'Error') {
    return (
      <section className="card">
        <p>We couldn’t load your closed trades. Nothing was changed.</p>
        <button type="button" className="pill secondary" onClick={retry}>
          Retry
        </button>
      </section>
    );
  }
  const items = state.items as readonly (ClosedTradeItem | IncoherentClosedTradeItem)[];
  if (items.length === 0) {
    return (
      <section className="card empty">
        <p tabIndex={-1} ref={emptyMessage}>
          No closed trades yet. A Trade appears here once its exit is recorded.
        </p>
      </section>
    );
  }
  const { nextCursor, paging } = state;
  const added = paging?.kind === 'Appended' ? items.length - paging.from : 0;
  const message =
    paging?.kind === 'Failed'
      ? 'We couldn’t load more closed trades. Nothing was changed.'
      : paging?.kind === 'Refreshed'
        ? 'The list was refreshed because your journal changed. Showing from the first page.'
        : paging?.kind === 'Appended'
          ? `${added} more closed ${added === 1 ? 'trade' : 'trades'} shown.`
          : '';
  const loading = paging?.kind === 'Loading';
  const table = (
    // The columns scroll inside their own focusable region on a narrow screen (Underlying pinned), never the page.
    <div className="table-scroll" role="region" aria-label="Closed Trades" tabIndex={0}>
      <table className="trades">
        <caption>Closed Trades</caption>
        <thead>
          <tr>
            <th scope="col">Underlying</th>
            <th scope="col">Trade</th>
            <th scope="col" className="number wide-only">
              Realized P&amp;L
            </th>
            <th scope="col" className="number wide-only">
              Realized R
            </th>
            <th scope="col">Disposition</th>
            <th scope="col">Close Reason</th>
            <th scope="col">Close date</th>
            <th scope="col">Account</th>
          </tr>
        </thead>
        <tbody ref={rows}>
          {items.map((item) => {
            // Facts that cannot be replayed leave the realized figures and disposition unavailable, never a number.
            const derived = 'netRealizedPnl' in item ? item : undefined;
            const pnl = derived ? GAIN_LOSS(derived.netRealizedPnl) : NOT_AVAILABLE;
            const r = derived ? calculation(derived.realizedR, R_MULTIPLE) : NOT_AVAILABLE;
            return (
              <tr key={item.tradeId}>
                <td>
                  <Link to={`/trades/${item.tradeId}`}>{item.underlying}</Link>
                </td>
                <td>
                  <TradeCell
                    disagreement={disagreementBadge(item.integrity, derived)}
                    text={derived?.summary ? tradeSummary(derived.summary, timeZone) : NOT_AVAILABLE}
                    indicators={
                      <>
                        {item.reflectionOwed && (
                          <>
                            {' '}
                            <Badge tone="info">Reflection owed</Badge>
                          </>
                        )}
                        {item.deviationCount > 0 && (
                          <>
                            {' '}
                            <Badge tone="neutral">{`${item.deviationCount} ${item.deviationCount === 1 ? 'Deviation' : 'Deviations'}`}</Badge>
                          </>
                        )}
                      </>
                    }
                    line={`Realized P&L ${pnl} · Realized R ${r}`}
                  />
                </td>
                <td className="number wide-only">{pnl}</td>
                <td className="number wide-only">{r}</td>
                <td>{derived ? dispositionCell(derived) : NOT_AVAILABLE}</td>
                <td>{item.closeReason?.label ?? (derived && closedByExpirationOf(derived) ? 'Not needed' : 'Not recorded')}</td>
                <td>{timeZone ? localTime(item.terminalTime, timeZone).slice(0, 10) : NOT_AVAILABLE}</td>
                <td>{`${item.institution} — ${item.account}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      {table}
      {(nextCursor || message) && (
        <div className="paging">
          <p role="status" tabIndex={-1} ref={statusLine}>
            {message}
          </p>
          {nextCursor && (
            // aria-disabled, not disabled, so the pressed button keeps focus while its page loads.
            <button
              type="button"
              className="pill secondary"
              ref={moreButton}
              aria-busy={loading}
              aria-disabled={loading}
              onClick={() => !loading && showMore(nextCursor, () => moreButton.current === document.activeElement)}
            >
              {loading ? 'Loading more closed trades…' : paging?.kind === 'Failed' ? 'Retry' : 'Show more closed trades'}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function PlannedList({ state, retry }: ListProps) {
  const { timeZone } = useRuntime();
  if (state.kind === 'Loading') return <p role="status">Loading planned trades…</p>;
  if (state.kind === 'Error') {
    return (
      <section className="card">
        <p>We couldn’t load your planned trades. Nothing was changed.</p>
        <button type="button" className="pill secondary" onClick={retry}>
          Retry
        </button>
      </section>
    );
  }
  const items = state.items as readonly (PlannedTradeItem | IncoherentPlannedTradeItem)[];
  if (items.length === 0) {
    return (
      <section className="card empty">
        <p>No planned trades yet. Start by planning one before you enter it.</p>
        <Link className="pill primary" to="/plans/new">
          New Plan
        </Link>
      </section>
    );
  }
  return (
    // The columns scroll inside their own focusable region on a narrow screen (Underlying pinned), never the page.
    <div className="table-scroll" role="region" aria-label="Planned Trades" tabIndex={0}>
      <table className="trades">
        <caption>Planned Trades</caption>
        <thead>
          <tr>
            <th scope="col">Underlying</th>
            <th scope="col">Trade</th>
            <th scope="col" className="number wide-only">
              1R
            </th>
            <th scope="col" className="number wide-only">
              Reward : risk
            </th>
            <th scope="col">Entry</th>
            <th scope="col">Account</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            // Facts that cannot be replayed leave the Baseline figures and entry readiness not available, never a number.
            const derived = 'oneR' in item ? item : undefined;
            return (
              <tr key={item.tradeId}>
                <td>
                  <Link to={`/trades/${item.tradeId}`}>{item.underlying}</Link>
                </td>
                <td>
                  <TradeCell
                    disagreement={disagreementBadge(item.integrity, derived)}
                    text={derived ? tradeSummary(derived.summary, timeZone) : NOT_AVAILABLE}
                    line={`1R ${derived ? money(derived.oneR) : NOT_AVAILABLE} · Reward : risk ${derived ? ratio(derived.rewardRiskRatio) : NOT_AVAILABLE}`}
                  />
                </td>
                <td className="number wide-only">{derived ? money(derived.oneR) : NOT_AVAILABLE}</td>
                <td className="number wide-only">{derived ? ratio(derived.rewardRiskRatio) : NOT_AVAILABLE}</td>
                <td>{derived ? derived.entryReadiness : NOT_AVAILABLE}</td>
                <td>{`${item.institution} — ${item.account}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
