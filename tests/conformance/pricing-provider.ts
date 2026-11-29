// The pricing adapter conformance suite (D11 T11.5, decision 14): every adapter must pass these checks of the port's
// contract (src/modules/market-data/provider/port.ts). The suite names no adapter. It takes an adapter module and a
// harness: the adapter's own way to stand up its provider double, which the adapter folder supplies as
// conformance.fixture.ts (found by glob in pricing-provider.test.ts, so a new adapter folder joins the run unchanged).
import { expect } from 'vitest';
import { nyseSessionPolicy } from '../../src/domain/session-policy/index.ts';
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

// One request as the double saw it: how many Instruments it asked about and the span of dates it covered (null for a
// request with no span, a Latest price). The suite counts the span's sessions itself.
export interface SeenRequest {
  readonly instruments: number;
  readonly span: { readonly from: string; readonly to: string } | null;
}

// A Closing request the double answered (it did not fail it): the Instrument and the span of dates it covered.
export interface SucceededRequest {
  readonly instrumentKey: string;
  readonly span: { readonly from: string; readonly to: string };
}

export interface ConformanceDouble {
  readonly baseUrl: string;
  // The key the double requires; a canary, so any leak of it is the adapter's.
  readonly key: string;
  script(world: World): void;
  // The next Closing request about this Instrument fails once this way.
  failNext(instrumentKey: string, kind: FailureKind): void;
  requests(): readonly SeenRequest[];
  // The Closing requests it answered, so a check can require what came of each.
  succeeded(): readonly SucceededRequest[];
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
      const adapter = module.create({
        readCredential: () => Promise.resolve(double.key),
        baseUrl: double.baseUrl,
        sessionsBetween: (from, to) => {
          const found = nyseSessionPolicy.sessionsBetween(from, to);
          return found.ok ? found.value.map((s) => s.date) : undefined;
        },
      });
      return await body(double, (request) => adapter.fetchClosingObservations(request));
    } finally {
      await double.close();
    }
  }

  const asked = (...parts: ProviderFetchRequest['instruments'][number][]): ProviderFetchRequest => ({ instruments: parts });
  const closing = (instrumentKey: string, from: string, to: string) => ({ instrumentKey, span: { kind: 'Closing', from, to } as const });
  const latest = (instrumentKey: string) => ({ instrumentKey, span: { kind: 'Latest' } as const });

  // The scenarios cover only the kinds of Instrument the descriptor says the adapter supports.
  const supportsStock = module.descriptor.supports.includes('Stock');
  const supportsOption = module.descriptor.supports.includes('Option');
  const kinds = supportsStock ? 'Stock' : 'Option';
  // An option's key is an OCC key, longer than any ticker; its quotes are over 2026-11-24 to 2026-11-25, a stock's bars over 2026-11-23 to 2026-11-25.
  const closingOf = (key: string) => (key.length > 6 ? closing(key, '2026-11-24', '2026-11-25') : closing(key, '2026-11-23', '2026-11-25'));

  // The ask of the checks that read answers: the stock's bars and latest quote, the option's quotes.
  const mainKeys = [...(supportsStock ? [STOCK] : []), ...(supportsOption ? [OPTION] : [])];
  const mainAsk = (): ProviderFetchRequest => asked(...mainKeys.map(closingOf), ...(supportsStock ? [latest(STOCK)] : []));
  const mainExpected = () => expectedOf(WORLD, mainKeys, 'both');

  // The checks where one request fails: an Instrument fetched before the one that fails, and one fetched after it when a second kind gives a third.
  const lineup = lineupOf(supportsStock, supportsOption);
  const unknownKey = supportsStock ? UNKNOWN_STOCK : UNKNOWN_OPTION;

  const checks: ConformanceCheck[] = [];
  const check = (name: string, run: () => Promise<void>) => checks.push({ name, run });

  check('returns observations only for the Instruments asked', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(mainAsk());
      expect(result.observations.length).toBeGreaterThan(0);
      for (const o of result.observations) expect(mainKeys).toContain(o.instrumentKey);
      expect(result.observations.some((o) => o.instrumentKey === OTHER_STOCK || o.instrumentKey === OTHER_OPTION)).toBe(false);
    }),
  );

  check('gives each price as the exact decimal string the provider holds', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(mainAsk());
      expect(keyed(result.observations)).toEqual(keyed(mainExpected()));
      for (const o of result.observations) for (const price of pricesOf(o)) expect(price).toMatch(/^-?\d+(\.\d+)?$/);
    }),
  );

  check('names a trading date on every observation and an instant stamp on every quote', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      const result = await fetchFrom(mainAsk());
      expect(result.observations.some((o) => o.kind === 'Quote')).toBe(true);
      // Only a stock has Daily Bars.
      expect(result.observations.some((o) => o.kind === 'DailyBar')).toBe(supportsStock);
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
        double.failNext(lineup.failing, kind);
        const result = await fetchFrom(asked(closingOf(lineup.failing)));
        expect(result.diagnostics.some((d) => d.kind === kind)).toBe(true);
        diagnostics.push(...result.diagnostics);
      }
      // A request with nothing to find, too: the Instrument the double does not hold.
      diagnostics.push(...(await fetchFrom(asked(closingOf(unknownKey), ...(supportsStock ? [latest(unknownKey)] : [])))).diagnostics);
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
      double.failNext(lineup.failing, 'Unreachable');
      const result = await fetchFrom(asked(...[lineup.before, lineup.failing, ...lineup.after].map(closingOf)));
      expect(result.diagnostics.some((d) => d.kind === 'Unreachable')).toBe(true);
      const kept = [lineup.before, ...lineup.after];
      expect(keyed(result.observations.filter((o) => o.instrumentKey !== lineup.failing))).toEqual(keyed(expectedOf(WORLD, kept, 'closing')));
      // An adapter may split the failing Instrument's span into several requests, one of which fails: what comes of the rest is right,
      // and holds what the requests the double answered gave.
      const right = new Set(keyed(expectedOf(WORLD, [lineup.failing], 'closing')));
      for (const line of keyed(result.observations.filter((o) => o.instrumentKey === lineup.failing))) expect(right.has(line)).toBe(true);
      expectAnsweredKept(double, result);
    }),
  );

  check('keeps what arrived when the provider stops answering, and every observation is still right', () =>
    withDouble(async (double, fetchFrom) => {
      double.script(WORLD);
      double.failNext(lineup.failing, 'RateLimited');
      const result = await fetchFrom(asked(closingOf(lineup.before), closingOf(lineup.failing)));
      expect(result.diagnostics.some((d) => d.kind === 'RateLimited')).toBe(true);
      const right = new Set(keyed(expectedOf(WORLD, [lineup.before, lineup.failing], 'closing')));
      for (const line of keyed(result.observations)) expect(right.has(line)).toBe(true);
      // What the double answered before the limit is kept, in whatever order the adapter fetched.
      expectAnsweredKept(double, result);
    }),
  );

  check('stays within the descriptor bounds: a request count a fetch, and Instruments and span a request', () =>
    withDouble(async (double, fetchFrom) => {
      // More Instruments than one recovery may fetch, each with one session.
      const many = manyOf(kinds, bounds.maxRequestsPerRecovery * bounds.maxInstrumentsPerRequest + 5);
      // And one Instrument over a span of about three times the session bound.
      const long = spanOf(kinds, bounds.maxSessionsPerRequest * 3 + 7);
      double.script({ stocks: [...many.stocks, ...long.stocks], options: [...many.options, ...long.options] });
      const manyKeys = [...many.stocks, ...many.options].map((s) => s.key);
      const manyResult = await fetchFrom(asked(...manyKeys.map((key) => closing(key, '2026-11-25', '2026-11-25'))));
      const manySeen = double.requests().length;
      expect(manySeen).toBeLessThanOrEqual(bounds.maxRequestsPerRecovery);
      expect(manyResult.observations.length).toBeGreaterThan(0);
      // Every Instrument asked is either answered or named by a diagnostic: the bound leaves none silent.
      const answered = new Set(manyResult.observations.map((o) => o.instrumentKey));
      const named = new Set(manyResult.diagnostics.flatMap(keysNamedBy));
      for (const key of manyKeys) expect(answered.has(key) || named.has(key)).toBe(true);
      if (answered.size < manyKeys.length) expect(manyResult.diagnostics.some((d) => d.kind === 'Partial')).toBe(true);
      for (const r of double.requests()) expect(r.instruments).toBeLessThanOrEqual(bounds.maxInstrumentsPerRequest);

      // The same bound, by the Latest ask's own limit: more Instruments than two requests hold.
      const latestBound = bounds.maxInstrumentsPerLatestRequest ?? bounds.maxInstrumentsPerRequest;
      const latestWorld = manyOf(kinds, latestBound * 2 + 1);
      double.script(latestWorld);
      const latestBefore = double.requests().length;
      await fetchFrom(asked(...[...latestWorld.stocks, ...latestWorld.options].map((s) => latest(s.key))));
      const latestSeen = double.requests().slice(latestBefore);
      expect(latestSeen.length).toBeGreaterThan(0);
      expect(latestSeen.length).toBeLessThanOrEqual(bounds.maxRequestsPerRecovery);
      for (const r of latestSeen) expect(r.instruments).toBeLessThanOrEqual(latestBound);

      double.script({ stocks: [...many.stocks, ...long.stocks], options: [...many.options, ...long.options] });
      const before = double.requests().length;
      const longResult = await fetchFrom(asked(closing(long.key, long.dates[0]!, long.dates[long.dates.length - 1]!)));
      const seen = double.requests().slice(before);
      expect(seen.length).toBeLessThanOrEqual(bounds.maxRequestsPerRecovery);
      for (const r of seen) {
        expect(sessionsIn(r.span)).toBeLessThanOrEqual(bounds.maxSessionsPerRequest);
        expect(r.instruments).toBeLessThanOrEqual(bounds.maxInstrumentsPerRequest);
      }
      // Cutting the span loses nothing.
      expect(keyed(longResult.observations)).toEqual(keyed(expectedOf(long, [long.key], 'closing')));
    }),
  );

  return checks;
}

// ---- the world the checks script, and what it should come back as ----

const STOCK = 'AAPL';
const OTHER_STOCK = 'MSFT';
const UNKNOWN_STOCK = 'QQQZ';
const UNKNOWN_OPTION = 'QQQZ261231C00100000';
const OPTION = 'AAPL261231C00355000';
const OTHER_OPTION = 'MSFT261231C00500000';

// Prices with digits a float would smear, and one of a stock (a ten-millionth) and one of an option (10 to the 24th power) that a float prints in exponent form, as 1e-7 and 1e+24. An option's price is large because a provider may give an option price only to cents (Marketdata.app's mid), so no small one could reach the adapter.
const WORLD: World = {
  stocks: [
    {
      key: STOCK,
      bars: [
        { date: '2026-11-23', open: '345.4422', high: '350.1', low: '0.0000001', close: '349.07' },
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
        { date: '2026-11-24', price: '1000000000000000000000000', observedAt: '2026-11-24T21:00:00.000Z' },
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

// The result holds, right, every observation of each Closing request the double answered.
function expectAnsweredKept(double: ConformanceDouble, result: ProviderFetchResult): void {
  const got = new Set(keyed(result.observations));
  for (const { instrumentKey, span } of double.succeeded()) {
    const wanted = expectedOf(WORLD, [instrumentKey], 'closing').filter((o) => o.tradingDate >= span.from && o.tradingDate <= span.to);
    for (const line of keyed(wanted)) expect(got.has(line)).toBe(true);
  }
}

// The Instruments a diagnostic names.
function keysNamedBy(d: ProviderDiagnostic): readonly string[] {
  if ('instrumentKeys' in d) return d.instrumentKeys;
  return 'instrumentKey' in d && d.instrumentKey !== undefined ? [d.instrumentKey] : [];
}

const pricesOf = (o: ProviderObservation): string[] => (o.kind === 'Quote' ? [o.price] : [o.open, o.high, o.low, o.close]);

function lineupOf(supportsStock: boolean, supportsOption: boolean): { before: string; failing: string; after: string[] } {
  if (supportsStock && supportsOption) return { before: STOCK, failing: OPTION, after: [OTHER_STOCK] };
  if (supportsStock) return { before: STOCK, failing: OTHER_STOCK, after: [] };
  return { before: OPTION, failing: OTHER_OPTION, after: [] };
}

// The sessions of the app's own calendar between two dates.
function sessionsBetween(from: string, to: string): readonly { readonly date: string }[] {
  const sessions = nyseSessionPolicy.sessionsBetween(from, to);
  if (!sessions.ok) throw new Error('the suite needs dates its session calendar covers');
  return sessions.value;
}

// How many sessions a request's span covers; a request with no span covers none.
const sessionsIn = (span: SeenRequest['span']): number => (span === null ? 0 : sessionsBetween(span.from, span.to).length);

// Instruments of one kind, with one session each: three-letter tickers, or options on them.
function manyOf(kind: 'Stock' | 'Option', count: number): World {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const roots = Array.from({ length: count }, (_, i) => 'Q' + letters[Math.floor(i / 26) % 26] + letters[i % 26]);
  return kind === 'Stock'
    ? { stocks: roots.map((key) => ({ key, bars: [{ date: '2026-11-25', open: '10.5', high: '11', low: '10.25', close: '10.75' }] })), options: [] }
    : { stocks: [], options: roots.map((root) => ({ key: root + '261231C00100000', quotes: [{ date: '2026-11-25', price: '1.5', observedAt: '2026-11-25T21:00:00.000Z' }] })) };
}

// One Instrument of the kind with a price on each of the last `sessions` sessions up to 2026-11-25; its key and dates too.
function spanOf(kind: 'Stock' | 'Option', sessions: number): World & { readonly key: string; readonly dates: readonly string[] } {
  const all = sessionsBetween('2024-01-02', '2026-11-25');
  // A span longer than the window would wrap and come back short, so a bound that large is never really split-tested.
  if (sessions > all.length) throw new Error(`the scripted window holds ${all.length} sessions, fewer than the ${sessions} the bound needs: widen the window`);
  const dates = all.slice(all.length - sessions).map((s) => s.date);
  return kind === 'Stock'
    ? { key: 'SPAN', dates, stocks: [{ key: 'SPAN', bars: dates.map((date) => ({ date, open: '20.5', high: '21', low: '20.25', close: '20.75' })) }], options: [] }
    : { key: 'SPAN261231C00100000', dates, stocks: [], options: [{ key: 'SPAN261231C00100000', quotes: dates.map((date) => ({ date, price: '2.5', observedAt: date + 'T21:00:00.000Z' })) }] };
}
