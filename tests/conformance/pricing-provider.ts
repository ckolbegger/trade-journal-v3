// The pricing adapter conformance suite (D11 T11.5, decision 14): every adapter must pass these checks of the port's
// contract (src/modules/market-data/provider/port.ts). The suite names no adapter. It takes an adapter module and a
// harness: the adapter's own way to stand up its provider double, which the adapter folder supplies as
// conformance.fixture.ts (found by glob in pricing-provider.test.ts, so a new adapter folder joins the run unchanged).
import { expect } from 'vitest';
import type { ProviderAdapterModule, ProviderDiagnostic, ProviderFetchRequest, ProviderFetchResult, ProviderObservation } from '../../src/modules/market-data/provider/port.ts';

// What the provider double holds. Prices are decimal strings; instants are ISO 8601 strings.
export interface WorldStock {
  readonly key: string;
  readonly bars: readonly { readonly date: string; readonly open: string; readonly high: string; readonly low: string; readonly close: string }[];
  readonly latest?: { readonly date: string; readonly price: string; readonly observedAt: string };
}
export interface WorldOption {
  readonly key: string;
  // The last quote is the latest one.
  readonly quotes: readonly { readonly date: string; readonly price: string; readonly observedAt: string }[];
}
export interface World {
  readonly stocks: readonly WorldStock[];
  readonly options: readonly WorldOption[];
}

export type FailureKind = 'RateLimited' | 'Unauthorized' | 'Unreachable';

// One request as the double saw it: how many Instruments it asked about and how many calendar days its span covers
// (a count of calendar days is at least its count of sessions).
export interface SeenRequest {
  readonly instruments: number;
  readonly days: number;
}

export interface ConformanceDouble {
  readonly baseUrl: string;
  // The key the double requires; a canary, so any leak of it is the adapter's.
  readonly key: string;
  script(world: World): void;
  // The next Closing request about this Instrument fails once this way.
  failNext(instrumentKey: string, kind: FailureKind): void;
  requests(): readonly SeenRequest[];
  // The raw URL of every request, where the double sees them.
  urls(): readonly string[];
  close(): Promise<void>;
}

export interface ConformanceHarness {
  readonly providerId: string;
  readonly start: () => Promise<ConformanceDouble>;
}

export interface ConformanceCheck {
  readonly name: string;
  readonly run: () => Promise<void>;
}

// Every check, for the caller to register as test cases or to run and read.
export function conformanceChecks(module: ProviderAdapterModule, harness: ConformanceHarness): ConformanceCheck[] {
  const { bounds } = module.descriptor;

  async function withDouble<T>(body: (double: ConformanceDouble, fetchFrom: (request: ProviderFetchRequest) => Promise<ProviderFetchResult>) => Promise<T>): Promise<T> {
    const double = await harness.start();
    try {
      const adapter = module.create({ readCredential: () => Promise.resolve(double.key), baseUrl: double.baseUrl });
      return await body(double, (request) => adapter.fetchClosingObservations(request));
    } finally {
      await double.close();
    }
  }

  const asked = (...parts: ProviderFetchRequest['instruments'][number][]): ProviderFetchRequest => ({ instruments: parts });
  const closing = (instrumentKey: string, from: string, to: string) => ({ instrumentKey, span: { kind: 'Closing', from, to } as const });
  const latest = (instrumentKey: string) => ({ instrumentKey, span: { kind: 'Latest' } as const });

  const checks: ConformanceCheck[] = [];
  const check = (name: string, run: () => Promise<void>) => checks.push({ name, run });

  check('returns observations only for the Instruments asked', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(asked(closing(STOCK, '2026-11-23', '2026-11-25'), closing(OPTION, '2026-11-24', '2026-11-25'), latest(STOCK)));
      expect(result.observations.length).toBeGreaterThan(0);
      for (const o of result.observations) expect([STOCK, OPTION]).toContain(o.instrumentKey);
      expect(result.observations.some((o) => o.instrumentKey === OTHER_STOCK || o.instrumentKey === OTHER_OPTION)).toBe(false);
    }),
  );

  check('gives each price as the exact decimal string the provider holds', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(asked(closing(STOCK, '2026-11-23', '2026-11-25'), closing(OPTION, '2026-11-24', '2026-11-25'), latest(STOCK)));
      expect(keyed(result.observations)).toEqual(keyed(expectedOf(WORLD, [STOCK, OPTION], 'both')));
      for (const o of result.observations) for (const price of pricesOf(o)) expect(price).toMatch(/^-?\d+(\.\d+)?$/);
    }),
  );

  check('names a trading date on every observation and an instant stamp on every quote', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(asked(closing(STOCK, '2026-11-23', '2026-11-25'), closing(OPTION, '2026-11-24', '2026-11-25'), latest(STOCK)));
      expect(result.observations.some((o) => o.kind === 'Quote')).toBe(true);
      expect(result.observations.some((o) => o.kind === 'DailyBar')).toBe(true);
      for (const o of result.observations) {
        expect(o.tradingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(Number.isNaN(Date.parse(o.tradingDate))).toBe(false);
        if (o.kind === 'Quote') {
          expect(typeof o.observedAt).toBe('string');
          expect(o.observedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
          expect(Number.isNaN(Date.parse(o.observedAt))).toBe(false);
        } else {
          // A Daily Bar carries its date and no time stamp (A332).
          expect(Object.keys(o)).not.toContain('observedAt');
        }
      }
    }),
  );

  check('carries no key and no URL in any diagnostic, and the key never travels in a URL', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const diagnostics: ProviderDiagnostic[] = [];
      for (const kind of ['RateLimited', 'Unauthorized', 'Unreachable'] as const) {
        double.failNext(OPTION, kind);
        const result = await fetchFrom(asked(closing(OPTION, '2026-11-24', '2026-11-25')));
        expect(result.diagnostics.some((d) => d.kind === kind)).toBe(true);
        diagnostics.push(...result.diagnostics);
      }
      // A request with nothing to find, too: the Instrument the double does not hold.
      diagnostics.push(...(await fetchFrom(asked(closing(UNKNOWN_STOCK, '2026-11-23', '2026-11-25'), latest(UNKNOWN_STOCK)))).diagnostics);
      const text = JSON.stringify(diagnostics);
      expect(text).not.toContain(double.key);
      expect(text).not.toContain(double.baseUrl);
      expect(text).not.toMatch(/https?:\/\//i);
      expect(text).not.toContain('://');
      expect(double.urls().length).toBeGreaterThan(0);
      for (const url of double.urls()) expect(url).not.toContain(double.key);
    }),
  );

  check('keeps what arrived when one request fails', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      double.failNext(OPTION, 'Unreachable');
      const result = await fetchFrom(asked(closing(STOCK, '2026-11-23', '2026-11-25'), closing(OPTION, '2026-11-24', '2026-11-25'), closing(OTHER_STOCK, '2026-11-23', '2026-11-25')));
      expect(result.diagnostics.some((d) => d.kind === 'Unreachable')).toBe(true);
      const expected = expectedOf(WORLD, [STOCK, OTHER_STOCK], 'closing');
      expect(keyed(result.observations.filter((o) => o.instrumentKey !== OPTION))).toEqual(keyed(expected));
      expect(result.observations.some((o) => o.instrumentKey === OPTION)).toBe(false);
    }),
  );

  check('keeps what arrived when the provider stops answering, and every observation is still right', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      double.failNext(OPTION, 'RateLimited');
      const result = await fetchFrom(asked(closing(STOCK, '2026-11-23', '2026-11-25'), closing(OPTION, '2026-11-24', '2026-11-25')));
      expect(result.diagnostics.some((d) => d.kind === 'RateLimited')).toBe(true);
      const right = new Set(keyed(expectedOf(WORLD, [STOCK, OPTION], 'closing')));
      for (const line of keyed(result.observations)) expect(right.has(line)).toBe(true);
    }),
  );

  check('stays within the descriptor bounds: a request count a fetch, and Instruments and span a request', () =>
    withDouble(async (double, fetchFrom) => {
      // More Instruments than one recovery may fetch, each with one session.
      const many = manyStocks(bounds.maxRequestsPerRecovery * bounds.maxInstrumentsPerRequest + 5);
      // And one stock over a span of about three times the session bound.
      const days = bounds.maxSessionsPerRequest * 3 + 7;
      const long = spanStock(days);
      double.script({ stocks: [...many, long], options: [] });
      const manyAsk = asked(...many.map((s) => closing(s.key, '2026-11-25', '2026-11-25')));
      const manyResult = await fetchFrom(manyAsk);
      const manySeen = double.requests().length;
      expect(manySeen).toBeLessThanOrEqual(bounds.maxRequestsPerRecovery);
      expect(manyResult.observations.length).toBeGreaterThan(0);
      // Every Instrument asked is either answered or named by a diagnostic: the bound leaves none silent.
      const answered = new Set(manyResult.observations.map((o) => o.instrumentKey));
      const named = new Set(manyResult.diagnostics.flatMap(keysNamedBy));
      for (const s of many) expect(answered.has(s.key) || named.has(s.key)).toBe(true);
      if (answered.size < many.length) expect(manyResult.diagnostics.some((d) => d.kind === 'Partial')).toBe(true);
      for (const r of double.requests()) expect(r.instruments).toBeLessThanOrEqual(bounds.maxInstrumentsPerRequest);

      const before = double.requests().length;
      const longResult = await fetchFrom(asked(closing(long.key, long.bars[0]!.date, long.bars[long.bars.length - 1]!.date)));
      const seen = double.requests().slice(before);
      expect(seen.length).toBeLessThanOrEqual(bounds.maxRequestsPerRecovery);
      for (const r of seen) {
        expect(r.days).toBeLessThanOrEqual(bounds.maxSessionsPerRequest);
        expect(r.instruments).toBeLessThanOrEqual(bounds.maxInstrumentsPerRequest);
      }
      // Cutting the span loses nothing.
      expect(keyed(longResult.observations)).toEqual(keyed(expectedOf({ stocks: [long], options: [] }, [long.key], 'closing')));
    }),
  );

  return checks;
}

// ---- the world the checks script, and what it should come back as ----

const STOCK = 'AAPL';
const OTHER_STOCK = 'MSFT';
const UNKNOWN_STOCK = 'QQQZ';
const OPTION = 'AAPL261231C00355000';
const OTHER_OPTION = 'MSFT261231C00500000';

// Prices with digits a float would smear, and one a float would print in exponent form.
const WORLD: World = {
  stocks: [
    {
      key: STOCK,
      bars: [
        { date: '2026-11-23', open: '345.4422', high: '350.1', low: '0.0001', close: '349.07' },
        { date: '2026-11-24', open: '349.5', high: '352', low: '344.3', close: '351' },
        { date: '2026-11-25', open: '351', high: '1234567.891', low: '350.25', close: '355.58' },
      ],
      latest: { date: '2026-11-27', price: '356.12', observedAt: '2026-11-27T16:30:00.000Z' },
    },
    {
      key: OTHER_STOCK,
      bars: [
        { date: '2026-11-23', open: '410.3', high: '412', low: '409.9', close: '411.45' },
        { date: '2026-11-24', open: '411.45', high: '415', low: '410', close: '414.3' },
        { date: '2026-11-25', open: '414.3', high: '416', low: '413.2', close: '415.01' },
      ],
      latest: { date: '2026-11-27', price: '415.5', observedAt: '2026-11-27T16:31:00.000Z' },
    },
  ],
  options: [
    {
      key: OPTION,
      quotes: [
        { date: '2026-11-24', price: '11.15', observedAt: '2026-11-24T21:00:00.000Z' },
        { date: '2026-11-25', price: '12.3', observedAt: '2026-11-25T21:00:00.000Z' },
      ],
    },
    { key: OTHER_OPTION, quotes: [{ date: '2026-11-25', price: '7.05', observedAt: '2026-11-25T21:00:00.000Z' }] },
  ],
};

// 'closing' covers the Closing asks of the checks (the stock's bars over 2026-11-23 to 2026-11-25, the option's quotes over
// 2026-11-24 to 2026-11-25); 'both' adds the stock's latest quote.
function expectedOf(world: World, keys: readonly string[], which: 'closing' | 'both'): ProviderObservation[] {
  const out: ProviderObservation[] = [];
  for (const s of world.stocks.filter((x) => keys.includes(x.key))) {
    for (const b of s.bars) out.push({ kind: 'DailyBar', instrumentKey: s.key, tradingDate: b.date, open: b.open, high: b.high, low: b.low, close: b.close });
    if (which === 'both' && s.latest) out.push({ kind: 'Quote', instrumentKey: s.key, tradingDate: s.latest.date, price: s.latest.price, observedAt: s.latest.observedAt });
  }
  for (const o of world.options.filter((x) => keys.includes(x.key))) {
    for (const q of o.quotes) out.push({ kind: 'Quote', instrumentKey: o.key, tradingDate: q.date, price: q.price, observedAt: q.observedAt });
  }
  return out;
}

// One comparable line each, order-free; an instant is compared as an instant.
function keyed(observations: readonly ProviderObservation[]): string[] {
  return observations
    .map((o) =>
      o.kind === 'Quote'
        ? `Quote|${o.instrumentKey}|${o.tradingDate}|${o.price}|${Date.parse(o.observedAt)}`
        : `DailyBar|${o.instrumentKey}|${o.tradingDate}|${o.open}|${o.high}|${o.low}|${o.close}`,
    )
    .sort();
}

// The Instruments a diagnostic names.
function keysNamedBy(d: ProviderDiagnostic): readonly string[] {
  if ('instrumentKeys' in d) return d.instrumentKeys;
  return 'instrumentKey' in d && d.instrumentKey !== undefined ? [d.instrumentKey] : [];
}

const pricesOf = (o: ProviderObservation): string[] => (o.kind === 'Quote' ? [o.price] : [o.open, o.high, o.low, o.close]);

// Three-letter tickers, one session each.
function manyStocks(count: number): WorldStock[] {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return Array.from({ length: count }, (_, i) => ({
    key: 'Q' + letters[Math.floor(i / 26) % 26] + letters[i % 26],
    bars: [{ date: '2026-11-25', open: '10.5', high: '11', low: '10.25', close: '10.75' }],
  }));
}

// One bar for each weekday over the span, ending 2026-11-25.
function spanStock(days: number): WorldStock {
  const end = Date.parse('2026-11-25T00:00:00Z');
  const bars: WorldStock['bars'][number][] = [];
  for (let d = days - 1; d >= 0; d -= 1) {
    const at = new Date(end - d * 86_400_000);
    if (at.getUTCDay() === 0 || at.getUTCDay() === 6) continue;
    bars.push({ date: at.toISOString().slice(0, 10), open: '20.5', high: '21', low: '20.25', close: '20.75' });
  }
  return { key: 'SPAN', bars };
}
