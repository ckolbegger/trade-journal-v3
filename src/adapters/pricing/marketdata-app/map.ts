// Marketdata.app payloads to port observations (D11 T11.4). Pure: no network, no key, and nothing of a payload is kept
// beyond the observations it yields.
import type { ProviderDiagnostic, ProviderObservation } from '../../../modules/market-data/provider/port.ts';

// The provider sends prices as JSON numbers. The shortest decimal that reads back as the same number is what the
// provider wrote; no arithmetic is done on it, and an exponent form is spelled out.
export function decimalOf(value: unknown): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const text = String(value);
  if (!/e/i.test(text)) return text;
  return value.toFixed(20).replace(/\.?0+$/, '');
}

const newYorkDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

// The trading date an instant falls on in the exchange's time zone.
export function tradingDateOf(epochSeconds: number): string {
  return newYorkDate.format(new Date(epochSeconds * 1000));
}

const column = (body: Record<string, unknown>, name: string): readonly unknown[] => (Array.isArray(body[name]) ? (body[name] as unknown[]) : []);

// A positive price: a bid or ask of 0 (the provider's way to say none, recorded 2026-11-28) or an absent one is not.
const isPositive = (value: unknown): boolean => typeof value === 'number' && value > 0;

// An option's quotes, a row each: the provider's own `mid` stamped with the row's `updated` instant (A329). A row with
// no bid or no ask gives no observation, whatever its `mid` says (U7, Q2), and the Instrument one `NoQuote`.
export function quotesOf(instrumentKey: string, body: Record<string, unknown>): { observations: ProviderObservation[]; diagnostics: ProviderDiagnostic[] } {
  const [mid, bid, ask, updated] = ['mid', 'bid', 'ask', 'updated'].map((name) => column(body, name));
  const observations: ProviderObservation[] = [];
  const diagnostics: ProviderDiagnostic[] = [];
  for (let i = 0; i < updated!.length; i += 1) {
    const stamp = updated![i];
    const price = decimalOf(mid![i]);
    if (!isPositive(bid![i]) || !isPositive(ask![i])) {
      if (diagnostics.length === 0) diagnostics.push({ kind: 'NoQuote', instrumentKey });
      continue;
    }
    if (typeof stamp !== 'number' || price === undefined) continue;
    observations.push({ kind: 'Quote', instrumentKey, tradingDate: tradingDateOf(stamp), price, observedAt: new Date(stamp * 1000).toISOString() });
  }
  return { observations, diagnostics };
}

// A daily candle's `t` is the trading date's midnight in New York (recorded 2026-11-28): it names the date and holds no time.
export function barsOf(instrumentKey: string, body: Record<string, unknown>): ProviderObservation[] {
  const [t, o, h, l, c] = ['t', 'o', 'h', 'l', 'c'].map((name) => column(body, name));
  const bars: ProviderObservation[] = [];
  for (let i = 0; i < t!.length; i += 1) {
    const stamp = t![i];
    const [open, high, low, close] = [o![i], h![i], l![i], c![i]].map(decimalOf);
    if (typeof stamp !== 'number' || open === undefined || high === undefined || low === undefined || close === undefined) continue;
    bars.push({ kind: 'DailyBar', instrumentKey, tradingDate: tradingDateOf(stamp), open, high, low, close });
  }
  return bars;
}

// The latest quote of each requested stock from one bulk answer, as its last traded price stamped with the quote's
// `updated` instant. A stock the answer leaves out is one the provider does not carry.
export function latestStocksOf(instrumentKeys: readonly string[], body: Record<string, unknown>): { observations: ProviderObservation[]; diagnostics: ProviderDiagnostic[] } {
  const [symbol, last, updated] = ['symbol', 'last', 'updated'].map((name) => column(body, name));
  const observations: ProviderObservation[] = [];
  const diagnostics: ProviderDiagnostic[] = [];
  for (const instrumentKey of instrumentKeys) {
    const i = symbol!.indexOf(instrumentKey);
    const stamp = updated![i];
    const price = decimalOf(last![i]);
    if (i < 0 || typeof stamp !== 'number' || price === undefined) diagnostics.push({ kind: 'Unsupported', instrumentKey });
    else observations.push({ kind: 'Quote', instrumentKey, tradingDate: tradingDateOf(stamp), price, observedAt: new Date(stamp * 1000).toISOString() });
  }
  return { observations, diagnostics };
}
