// Marketdata.app payloads to port observations (D11 T11.4). Pure: no network, no key, and nothing of a payload is kept
// beyond the observations it yields.
import type { ProviderDiagnostic, ProviderObservation } from '../../../modules/market-data/provider/port.ts';

// The provider sends prices as JSON numbers. The shortest decimal that reads back as the same number is what the
// provider wrote; no arithmetic is done on it, and an exponent form is spelled out.
export function decimalOf(value: unknown): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const text = String(value);
  const parts = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (parts === null) return text;
  // Shift the decimal point of the mantissa by the exponent: digits are only moved, never rounded.
  const [, sign, whole, fraction = '', exponent] = parts as unknown as [string, string, string, string | undefined, string];
  const digits = whole + fraction;
  const point = whole.length + Number(exponent);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

const newYorkDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

// The trading date an instant falls on in the exchange's time zone.
export function tradingDateOf(epochSeconds: number): string {
  return newYorkDate.format(new Date(epochSeconds * 1000));
}

// The named columns of an answer: each an array and all of one length, or the answer is of the wrong shape and this throws,
// for the caller to treat as no answer.
function columnsOf(body: Record<string, unknown>, names: readonly string[]): (readonly unknown[])[] {
  const columns = names.map((name) => body[name]);
  if (!columns.every((c): c is unknown[] => Array.isArray(c)) || columns.some((c) => c.length !== columns[0]!.length)) throw new TypeError('answer of the wrong shape');
  return columns;
}

// A positive price: a bid or ask of 0 (the provider's way to say none, recorded 2026-11-28) or an absent one is not.
const isPositive = (value: unknown): boolean => typeof value === 'number' && value > 0;

// An option's quotes, a row each: the provider's own `mid` stamped with the row's `updated` instant (A329). A row with
// no bid or no ask gives no observation, whatever its `mid` says (U7, Q2), and the Instrument one `NoQuote`.
export function quotesOf(instrumentKey: string, body: Record<string, unknown>): { observations: ProviderObservation[]; diagnostics: ProviderDiagnostic[] } {
  const [mid, bid, ask, updated] = columnsOf(body, ['mid', 'bid', 'ask', 'updated']);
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
  const [t, o, h, l, c] = columnsOf(body, ['t', 'o', 'h', 'l', 'c']);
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
  const [symbol, last, updated] = columnsOf(body, ['symbol', 'last', 'updated']);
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
