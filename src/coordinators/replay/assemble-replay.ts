import { Temporal } from 'temporal-polyfill';
import { instrumentKey, settlementDueOn, type Instrument } from '../../domain/instrument/index.ts';
import { keyMoments, replay, terminalPositionChangeOf, type DerivedTradeState, type InstrumentPosition, type ObservationFrame, type ReplayedSession, type ReplaySessionInput, type TradeAnalysisRecord } from '../../domain/trade-analysis/index.ts';
import type { Instant } from '../../domain/time/index.ts';
import type { HistoryAction, Journal, TradeNarrativeItem } from '../../modules/journal/index.ts';
import type { MarketDataReadSession, SeriesPoint } from '../../modules/market-data/index.ts';
import type { ReplayAction, ReplayMarkResolution, ReplayFinal, ReplayNotApplicable, ReplayPlanColumn, TradeReplayView } from '../trade-views/replay-view.ts';

const before = (a: Instant, b: Instant) => Temporal.Instant.compare(a, b) < 0;

// Every Instrument the lifetime exposes, in the order the Mark rows show them: each option's Underlying, then the contracts
// in the order they were first exposed.
export function replayInstruments(analysis: TradeAnalysisRecord): readonly Instrument[] {
  const exposed = analysis.positionChanges.flatMap((pc) => [...pc.executions, ...(pc.settlements ?? [])].map((fact) => fact.instrument));
  const underlyings = exposed.flatMap((instrument): Instrument[] => (instrument.kind === 'Option' ? [{ kind: 'Stock', symbol: instrument.symbol }] : []));
  const byKey = new Map([...underlyings, ...exposed].map((instrument) => [instrumentKey(instrument), instrument]));
  return [...byKey.values()];
}

export const firstExposureOf = (analysis: TradeAnalysisRecord): Instant =>
  analysis.positionChanges.map((pc) => pc.economicTime).reduce((first, time) => (before(time, first) ? time : first));

// A resolution as Trade Analysis reads it. The series carries no revision identity, so the evidence names the revision by its
// Instrument, date and number: the figures use the price alone.
function frameOf(instrument: Instrument, point: SeriesPoint): ObservationFrame {
  const { tradingDate, closeInstant } = point;
  if (point.kind === 'Available') {
    const revisionId = `${instrumentKey(instrument)}@${tradingDate}#${point.revisionNumber}`;
    return { instrument, tradingDate, closeInstant, resolution: { kind: 'Available', mark: { revisionId, revisionNumber: point.revisionNumber, price: point.price } } };
  }
  return { instrument, tradingDate, closeInstant, resolution: { kind: point.kind } };
}

function resolutionOf(point: SeriesPoint | undefined): ReplayMarkResolution {
  const bar = point?.bar && { bar: { revisionNumber: point.bar.revisionNumber, open: point.bar.open, high: point.bar.high, low: point.bar.low, close: point.bar.close, source: point.bar.source.provider, savedAt: point.bar.savedAt } };
  if (point?.kind === 'Available') {
    const { price, revisionNumber, source, savedAt, observedAt, reason, overridden } = point;
    return {
      kind: 'Available',
      mark: {
        price,
        revisionNumber,
        source: source === 'Manual' ? source : source.provider,
        savedAt,
        ...(source !== 'Manual' && { providerId: source.provider, observedAt }),
        ...(overridden && { overridden }),
        ...(reason !== undefined && { correctionReason: reason }),
      },
      ...bar,
    };
  }
  if (point?.kind === 'AcknowledgedUnavailable') return { kind: 'AcknowledgedUnavailable', acknowledgment: point.acknowledgment, ...bar };
  return { kind: 'Missing', ...bar };
}

// The expiration date a Settlement Due Trade's lifetime ends with: the latest expiration, when every Position still held is an
// option contract at or past its expiration date on `date`. Any stock lot or live contract means no cut; null then, and when
// nothing is held.
export function settlementExpirationOf(positions: readonly InstrumentPosition[], date: string): string | null {
  const held = positions.filter(({ openLots }) => openLots.length > 0);
  const expirations = held.flatMap(({ instrument }) => (instrument.kind === 'Option' && settlementDueOn(instrument, date) ? [instrument.expiration] : []));
  if (expirations.length === 0 || expirations.length !== held.length) return null;
  return expirations.reduce((latest, expiration) => (expiration > latest ? expiration : latest));
}

export interface ReplaySessions {
  readonly inputs: readonly ReplaySessionInput[];
  // Each session's series point per Instrument, in the Instruments' order.
  readonly points: readonly (readonly (SeriesPoint | undefined)[])[];
}

// The completed sessions of the lifetime, from the first session that closes at or after the first exposure. The sessions are
// Market Data's: the first Instrument's series names them, and every Instrument's point is read by date. A Trade closed by its
// facts ends at the first session closing at or after its terminal Position Change.
export function replaySessions(instruments: readonly Instrument[], series: readonly (readonly SeriesPoint[])[], firstExposure: Instant, terminalTime: Instant | null, expiration: string | null = null): ReplaySessions {
  const lifetime = (series[0] ?? []).filter((point) => !before(point.closeInstant, firstExposure));
  const end = terminalTime === null ? -1 : lifetime.findIndex((point) => !before(point.closeInstant, terminalTime));
  const closed = end < 0 ? lifetime : lifetime.slice(0, end + 1);
  // Revision 98 (A212): a Settlement Due Trade ends with its contract's expiration session, the last session it traded.
  const sessions = expiration === null ? closed : closed.filter((point) => point.tradingDate <= expiration);
  const points = sessions.map((session) => series.map((own) => own.find((point) => point.tradingDate === session.tradingDate)));
  const inputs = sessions.map(({ tradingDate, closeInstant }, i) => ({
    tradingDate,
    closeInstant,
    frames: instruments.map((instrument, j): ObservationFrame => {
      const point = points[i]![j];
      return point ? frameOf(instrument, point) : { instrument, tradingDate, closeInstant, resolution: { kind: 'Missing' } };
    }),
  }));
  return { inputs, points };
}

export interface PlacedJournal {
  readonly plan: readonly TradeNarrativeItem[];
  readonly sessions: readonly (readonly TradeNarrativeItem[])[];
  readonly pending: readonly TradeNarrativeItem[];
}

// A213: an item before the first exposure is the Plan's; a Daily Trade Review Action belongs to its Review Date's session; any
// other item to the first session closing at or after its moment time. After the newest completed session an item belongs to
// the session not yet ended, or, for a Trade that has ended, to its final session.
export function placeJournal(narrative: readonly TradeNarrativeItem[], sessions: readonly ReplaySessionInput[], firstExposure: Instant, ended: boolean): PlacedJournal {
  const plan: TradeNarrativeItem[] = [];
  const pending: TradeNarrativeItem[] = [];
  const perSession = sessions.map((): TradeNarrativeItem[] => []);
  const after = ended ? (perSession.at(-1) ?? pending) : pending;
  for (const item of narrative) {
    const reviewDate = item.kind === 'Entry' ? item.reviewDate : undefined;
    if (reviewDate !== undefined) {
      const index = sessions.findIndex((session) => session.tradingDate === reviewDate);
      const last = sessions.at(-1);
      const beyond = last === undefined || reviewDate > last.tradingDate;
      const own = beyond ? after : plan;
      (index >= 0 ? perSession[index]! : own).push(item);
      continue;
    }
    if (before(item.momentTime, firstExposure)) {
      plan.push(item);
      continue;
    }
    const index = sessions.findIndex((session) => !before(session.closeInstant, item.momentTime));
    (index >= 0 ? perSession[index]! : after).push(item);
  }
  return { plan, sessions: perSession, pending };
}

// A253: how a Closed Trade ended: by the Expiration of a contract, or by a sale. Nothing for a Trade not closed by its facts.
function finalOf(analysis: TradeAnalysisRecord, terminalTime: Instant | null): ReplayFinal | undefined {
  if (terminalTime === null) return undefined;
  const terminal = terminalPositionChangeOf(analysis.positionChanges);
  const contract = (terminal?.settlements ?? []).map((s) => s.instrument).findLast((instrument) => instrument.kind === 'Option');
  return contract?.kind === 'Option' ? { kind: 'Expired', contract } : { kind: 'Sold' };
}

// A317: a session carries the Action saved for its Review Date, with the reason when one was given.
function actionOn(actions: readonly HistoryAction[], date: string): { readonly action?: ReplayAction } {
  const saved = actions.find((candidate) => candidate.reviewDate === date);
  return saved ? { action: { action: saved.action, ...(saved.reason !== undefined && { intent: saved.reason }) } } : {};
}

export function replayView(
  tradeId: string,
  instruments: readonly Instrument[],
  replayed: { readonly sessions: readonly ReplayedSession[]; readonly plan?: ReplayPlanColumn },
  sessions: ReplaySessions,
  journal: PlacedJournal,
  pendingDate: string | undefined,
  ended: boolean,
  final: ReplayFinal | undefined,
  actions: readonly HistoryAction[] = [],
): TradeReplayView {
  return {
    tradeId,
    instruments,
    sessions: replayed.sessions.map((session, i) => ({
      ...session,
      marks: session.marks.map((mark, j) => ({ ...mark, resolution: resolutionOf(sessions.points[i]![j]) })),
      journal: journal.sessions[i]!,
      ...actionOn(actions, session.date),
      ...(final && i === replayed.sessions.length - 1 && { final }),
    })),
    plan: journal.plan,
    pending: ended || pendingDate === undefined ? null : { date: pendingDate, journal: journal.pending },
    ...(replayed.plan && { planColumn: replayed.plan }),
    keyMoments: keyMoments(replayed.sessions),
  };
}

// The lifetime, the series reads and the call to `replay`, shared by the Trade Detail's replay and the Review card's (P127). The
// facts are already known to derive (`whole`) and to include a Position Change. One read session: each Instrument's series is
// one read, whatever the number of sessions replayed.
export async function assembleReplay(deps: { readonly journal: Journal }, analysis: TradeAnalysisRecord, whole: DerivedTradeState, session: MarketDataReadSession, options: { readonly withJournal?: boolean; readonly actions?: readonly HistoryAction[] } = {}): Promise<TradeReplayView | ReplayNotApplicable> {
  const { terminalTime } = whole;
  const instruments = replayInstruments(analysis);
  const firstExposure = firstExposureOf(analysis);
  const series = await Promise.all(instruments.map((instrument) => session.series(instrumentKey(instrument), firstExposure.slice(0, 10), session.tradingDate)));
  const expiration = settlementExpirationOf(whole.positions, session.tradingDate);
  const sessions = replaySessions(instruments, series, firstExposure, terminalTime, expiration);
  const replayed = replay({ record: analysis, sessions: sessions.inputs });
  if (replayed.kind === 'NotApplicable') return replayed;
  // The Review card places no Journal items (`withJournal: false`), so it skips the narrative read; it passes the Trade's saved Actions from its own read (P171).
  const page = options.withJournal === false ? undefined : await deps.journal.query({ scope: 'TradeNarrative', tradeId: analysis.tradeId });
  const items = page?.items ?? [];
  const actions = options.actions ?? page?.actions ?? [];
  // A253: only a session closing at or after the terminal fill is final; a Trade closed after the last completed session has not
  // ended yet there (no final, a pending column, and no later Journal item on the last session).
  const last = sessions.inputs.at(-1);
  const closedLater = last !== undefined && terminalTime !== null && before(last.closeInstant, terminalTime);
  const ended = (terminalTime !== null && !closedLater) || expiration !== null;
  const journal = placeJournal(items, sessions.inputs, firstExposure, ended);
  const final = closedLater ? undefined : finalOf(analysis, terminalTime);
  return replayView(analysis.tradeId, instruments, replayed, sessions, journal, session.nextSessionDate, ended, final, actions);
}
