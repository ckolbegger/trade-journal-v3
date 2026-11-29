// Scripted state of the Marketdata.app emulator (T11.3, A338). Tests script what the provider holds and how it fails;
// the server reads this and nothing else. Prices are given as decimal strings and served as JSON numbers, as the
// provider does.

export interface CandleRow { readonly date: string; readonly o: string; readonly h: string; readonly l: string; readonly c: string; readonly v: number }

// bid 0 means no bid: the provider then sends mid = ask / 2 (recorded 2026-11-28). A given mid wins over the computed one.
export interface OptionQuoteRow { readonly bid: string; readonly ask: string; readonly mid?: string; readonly last: string; readonly updated: number }

export interface LatestQuoteRow { readonly last: string; readonly bid: string; readonly ask: string; readonly mid?: string; readonly updated: number }

export type Failure = 429 | 401 | 500 | 'drop';

const nyHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

// The trading date's midnight in New York, in epoch seconds: how the provider stamps a daily candle (recorded).
export function nyMidnightEpoch(date: string): number {
  const utcMidnight = Date.parse(date + 'T00:00:00Z');
  for (const offsetHours of [4, 5]) {
    const instant = utcMidnight + offsetHours * 3_600_000;
    if (Number(nyHour.format(new Date(instant))) % 24 === 0) return instant / 1000;
  }
  throw new Error('No New York midnight for ' + date);
}

export class EmulatorState {
  // The recorded success status is 203; a test may script 200.
  successStatus: 200 | 203 = 203;
  readonly candles = new Map<string, CandleRow[]>();
  readonly optionQuotes = new Map<string, Map<string, OptionQuoteRow>>();
  readonly latestQuotes = new Map<string, LatestQuoteRow>();
  private readonly failures: { prefix: string; failure: Failure }[] = [];

  setCandles(symbol: string, rows: readonly CandleRow[]): void {
    this.candles.set(symbol, [...rows].sort((a, b) => a.date.localeCompare(b.date)));
  }
  setOptionQuote(optionSymbol: string, date: string, row: OptionQuoteRow): void {
    const byDate = this.optionQuotes.get(optionSymbol) ?? new Map<string, OptionQuoteRow>();
    byDate.set(date, row);
    this.optionQuotes.set(optionSymbol, byDate);
  }
  setLatestQuote(symbol: string, row: LatestQuoteRow): void {
    this.latestQuotes.set(symbol, row);
  }
  // The next request whose path starts with the prefix fails once with this failure; several are used in order.
  failPath(prefix: string, failure: Failure): void {
    this.failures.push({ prefix, failure });
  }
  takeFailure(path: string): Failure | undefined {
    const at = this.failures.findIndex((f) => path.startsWith(f.prefix));
    return at < 0 ? undefined : this.failures.splice(at, 1)[0]!.failure;
  }
}
