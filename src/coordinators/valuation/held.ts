import { Temporal } from 'temporal-polyfill';
import type { ReplayedSession, TradeAnalysisRecord } from '../../domain/trade-analysis/index.ts';
import type { MarketData, MarketDataReadSession } from '../../modules/market-data/index.ts';
import { heldMeter, type MeterReading } from './meter.ts';
import { valueTrade, type TradeValuation } from './value-trade.ts';

type Valued = Extract<TradeValuation, { readonly kind: 'Valued' }>;

// The expiration session a Trade's meter holds the reading of (Q18, Q25): from the day after its contracts' latest expiration, while it holds nothing
// else to value and the settlement is not recorded, the latest session at or before that date, from the calendar alone. None before that day, and none
// when the calendar does not reach it: such a contract keeps its "Settlement Due" meter (A362). `calendar` is any read session.
export function heldDateOf({ state, marks, settlement }: Pick<Valued, 'state' | 'marks' | 'settlement'>, calendar: Pick<MarketDataReadSession, 'sessionDatesBetween'>): string | undefined {
  if (settlement.length === 0 || settlement.some((item) => item.settlementTime.kind !== 'Value') || state.observationRequirements.length > 0) return undefined;
  const expiration = settlement.map((item) => item.expiration).reduce((latest, date) => (date > latest ? date : latest));
  if (expiration >= marks.valuationDate) return undefined;
  // The expiration's own date first: a week before it may fall before the calendar's coverage though the expiration session is covered.
  const own = calendar.sessionDatesBetween(expiration, expiration);
  if (own.kind === 'Sessions' && own.dates.length > 0) return own.dates.at(-1);
  const sessions = calendar.sessionDatesBetween(Temporal.PlainDate.from(expiration).subtract({ days: 7 }).toString(), expiration);
  return sessions.kind === 'Sessions' ? sessions.dates.at(-1) : undefined;
}

// The read session of a date, opened once whatever the number of Trades that hold that date's reading (P194, A360): a session of its own, never a
// `Current` one, so the Review's binding holds only the Review Date's Marks. The sessions the caller already holds answer their own dates.
export type SessionAt = (date: string) => Promise<MarketDataReadSession>;

export function sessionsAt(marketData: Pick<MarketData, 'openReadSession'>, known: readonly (MarketDataReadSession | undefined)[]): SessionAt {
  const opened = new Map(known.flatMap((session) => (session ? [[session.tradingDate, Promise.resolve(session)] as const] : [])));
  return (date) => {
    const found = opened.get(date) ?? marketData.openReadSession({ kind: 'Review', reviewDate: date }, { withoutStale: true });
    opened.set(date, found);
    return found;
  };
}

// The held reading of a Trade past its expiration, valued at the expiration session's Marks, for the callers that hold no replay of it (the Open list and
// the Review): none when the Trade holds none. A date other than the session before is one more date of Marks, however many Trades hold it.
export async function heldMeterOf(valuation: Valued, analysis: TradeAnalysisRecord, calendar: Pick<MarketDataReadSession, 'sessionDatesBetween'>, sessionAt: SessionAt): Promise<MeterReading | undefined> {
  const date = heldDateOf(valuation, calendar);
  if (date === undefined) return undefined;
  const held = await valueTrade(await sessionAt(date), analysis, { factsAtClose: true, skipDatedLine: true });
  return held.kind === 'Valued' ? heldMeter(held.marks, date) : undefined;
}

// The held reading from the expiration session of the Trade's own Replay, which already holds its figures: no read (Detail).
export function replayHeldMeter(session: Pick<ReplayedSession, 'date' | 'tradePnl' | 'realizedPnl' | 'figures'>): MeterReading | undefined {
  const { figures } = session;
  return figures && heldMeter({ currentMarkedPnl: session.tradePnl, outcomes: figures.outcomes, standing: figures.standing, realizedToDate: { kind: 'Value', value: session.realizedPnl } }, session.date);
}
