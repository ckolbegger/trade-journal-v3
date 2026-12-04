import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UiFacade } from '../app/compose.ts';
import { useRuntime } from './runtime.tsx';

// "Get latest prices" (D11 U6, A341): one press asks the pricing provider for the latest price of each Instrument, then the screen reads its figures again.
// The prices are held by Market Data in memory; this keeps only whether a fetch is running and why the button is off.

// Why the button is off, in the order it is said: the provider first (the trader can act on it), then the clock, then the connection.
export type Unavailable = 'Loading' | 'NoProvider' | 'OutsideSession' | 'Offline';

// What the last press did not get: the provider could not be reached (W176), or its day's credits are used up (W177).
export type Failure = 'Unreachable' | 'LimitUsed';

export interface LatestPrices {
  readonly busy: boolean;
  readonly failure: Failure | undefined;
  readonly unavailable: Unavailable | undefined;
  readonly press: () => void;
}

// W157's words after a price or "Prices": the time of the price, in the Workspace time zone as "at 2:15 PM · provisional".
export function provisionalAt(observedAt: string, timeZone: string | undefined): string {
  return `${priceAt(observedAt, timeZone)} · provisional`;
}

// A price's time alone: "at 9:59 AM".
export function priceAt(observedAt: string, timeZone: string | undefined): string {
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: timeZone ?? 'UTC' }).formatToParts(new Date(observedAt));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `at ${part('hour')}:${part('minute')} ${part('dayPeriod')}`;
}

// W157's line: the time of the oldest price.
export const pricesAtLine = (pricesAt: string, timeZone: string | undefined): string => `Prices ${provisionalAt(pricesAt, timeZone)}`;

// W178: the Mark an Instrument without a current price is valued from, by its date as "mark as of Nov 27".
export function markAsOf(date: string): string {
  return `mark as of ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}`;
}

const exchangeDateOf = (at: number): string => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/New_York' }).format(new Date(at));

// The last minute of the exchange date, as an instant: Market Data names the latest session completed by it, which is the date's own session when it has one.
function endOfExchangeDate(at: number): string {
  const offset = /GMT([+-]\d{2}:\d{2})/.exec(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' }).format(new Date(at)))?.[1] ?? '-05:00';
  return new Date(`${exchangeDateOf(at)}T23:59:00${offset}`).toISOString();
}

// The session of the exchange date, when it has one: its date, open and close (the session policy is Market Data's alone, so this asks it).
type Today = { readonly tradingDate: string; readonly openInstant: string; readonly closeInstant: string } | 'None';

// What a recovery's answer says went wrong: the daily limit (W177), or the provider's own failures and a refusal of the request (W176). Its other diagnostics are no failure of the press.
function failureOf(result: Awaited<ReturnType<UiFacade['MarketData']['recover']>>): Failure | undefined {
  if (result.kind === 'Rejected') return 'Unreachable';
  if (result.diagnostics.some((d) => d.kind === 'Unreachable' || d.kind === 'Unauthorized')) return 'Unreachable';
  return result.diagnostics.some((d) => d.kind === 'RateLimited') ? 'LimitUsed' : undefined;
}

// Whether the provider answered and accepted the key. Nothing in the result says a call was made, so a recovery counts only when it holds what an answer alone produces:
// a price it returned, or a diagnostic about its answer. Failing to reach the provider, no setup, and a Workspace that is not Writable prove nothing.
const ANSWERED = ['RateLimited', 'Partial', 'NoQuote', 'Unsupported'];
function providerAccepted(result: Awaited<ReturnType<UiFacade['MarketData']['recover']>>): boolean {
  if (result.kind !== 'Recovered') return false;
  const kinds = result.diagnostics.map((d) => d.kind);
  if (kinds.some((kind) => kind === 'Unreachable' || kind === 'Unauthorized' || kind === 'NotConfigured' || kind === 'NeedsSetup' || kind === 'NotWritable')) return false;
  return (result.provisional?.length ?? 0) > 0 || kinds.some((kind) => ANSWERED.includes(kind));
}

// A regular session is an exchange day's session from its open until its close (as Market Data fetches only then, A332).
const inSession = (today: Today, now: number): boolean => today !== 'None' && today.tradingDate === exchangeDateOf(now) && now >= Date.parse(today.openInstant) && now < Date.parse(today.closeInstant);

function unavailableAt(connected: boolean | undefined, today: Today | undefined, now: number, online: boolean): Unavailable | undefined {
  if (connected === undefined || today === undefined) return 'Loading';
  if (!connected) return 'NoProvider';
  if (!inSession(today, now)) return 'OutsideSession';
  return online ? undefined : 'Offline';
}

// The time the buttons judge the session by; it moves on while a screen stays open.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(tick);
  }, []);
  return now;
}

const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

export function useLatestPrices(facade: UiFacade, keys: readonly string[], reread: () => Promise<boolean>): LatestPrices {
  // An answer to a press made under an earlier key says nothing of the key the shell is on now.
  const { setKeyRefused, keyGenerationNow } = useRuntime();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | undefined>();
  const [connected, setConnected] = useState<boolean | undefined>();
  const [today, setToday] = useState<Today | undefined>();
  const now = useNow();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const running = useRef(false);
  useEffect(() => {
    // A configuration that cannot be read leaves the provider unknown, which reads as not connected.
    void (async () => {
      try {
        setConnected((await facade.MarketData.getProviderConfiguration()).state === 'Enabled');
      } catch {
        setConnected(false);
      }
    })();
  }, [facade]);
  // The session is read again when the exchange date changes, so a screen left open overnight judges the next day by its own session.
  const exchangeDate = exchangeDateOf(now);
  useEffect(() => {
    let current = true;
    // A session that cannot be read leaves the button off, as outside a session.
    void (async () => {
      try {
        const found = await facade.MarketData.query({ kind: 'ResolveSession', context: { kind: 'Current', asOf: endOfExchangeDate(Date.now()) } });
        if (current) setToday(found.kind === 'Session' ? { tradingDate: found.tradingDate, openInstant: found.openInstant, closeInstant: found.closeInstant } : 'None');
      } catch {
        if (current) setToday('None');
      }
    })();
    return () => {
      current = false;
    };
  }, [facade, exchangeDate]);
  // When the session of the exchange date completes while the screen stays open, the screen reads its figures once more: Market Data has dropped its prices by then, so they are Mark-based again.
  // Market Data names the completion itself (a Current session answer names the session once it has completed), so the screen holds no session policy.
  const rereadNow = useRef(reread);
  useEffect(() => {
    rereadNow.current = reread;
  });
  // `date` is the session the screen saw before its completion, so its figures may be provisional; it stays until a re-read that was applied follows that session's completion, which may come on a later day (a laptop asleep through it).
  const watching = useRef<{ date?: string; probing: boolean }>({ probing: false });
  useEffect(() => {
    const watch = watching.current;
    const inToday = today !== undefined && today !== 'None' && today.tradingDate === exchangeDate;
    // Watching from before the completion: a screen that opens after it already reads Mark-based figures.
    if (inToday && watch.date === undefined && now < Date.parse(today.closeInstant)) watch.date = today.tradingDate;
    const date = watch.date;
    if (date === undefined || watch.probing) return;
    // Nothing to ask while the watched session is still today's and has not closed.
    if (date === exchangeDate && !(inToday && now >= Date.parse(today.closeInstant))) return;
    watch.probing = true;
    facade.MarketData.query({ kind: 'ResolveSession', context: { kind: 'Current', asOf: new Date(now).toISOString() } })
      .then((found) => {
        if (found.kind !== 'Session' || found.tradingDate < date || watch.date !== date) return;
        // The completion counts as read only once the list applied the re-read: one dropped while the list was loading is tried again on a later tick.
        return rereadNow.current().then((applied) => {
          if (applied && watch.date === date) watch.date = undefined;
        });
      })
      .catch(() => undefined)
      .finally(() => {
        watch.probing = false;
      });
  }, [facade, today, now, exchangeDate]);
  const unavailable = unavailableAt(connected, today, now, online);
  const press = () => {
    if (running.current || unavailable !== undefined) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    const asOf = new Date().toISOString();
    const startedUnder = keyGenerationNow?.();
    void facade.MarketData.recover({ context: { kind: 'Current', asOf }, instruments: keys.map((instrumentKey) => ({ instrumentKey, earliestExposure: asOf })) })
      .then(
        (result) => {
          // Price data shows a refusal until the page is reloaded: an Unauthorized answer sets it, and only an answer that accepted the key clears it.
          if (keyGenerationNow?.() !== startedUnder) return failureOf(result);
          if (result.kind === 'Recovered' && result.diagnostics.some((d) => d.kind === 'Unauthorized')) setKeyRefused?.(true);
          else if (providerAccepted(result)) setKeyRefused?.(false);
          return failureOf(result);
        },
        (): Failure => 'Unreachable',
      )
      .then((found) => {
        setFailure(found);
        return reread();
      })
      .finally(() => {
        running.current = false;
        setBusy(false);
      });
  };
  return { busy, failure, unavailable, press };
}
