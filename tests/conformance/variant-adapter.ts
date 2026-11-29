// A small, correct adapter with switches, and its own double, for proving what the conformance suite accepts and what it
// rejects (T11.5-B1). With no switch set it answers every ask right, one request an Instrument, cutting a span by
// sessions. Each switch makes it differ in one way: some ways are valid (it supports one kind, it splits a span), some
// are faults (a price in exponent form, throwing away what arrived before a rate limit). It makes no network call.
import { nyseSessionPolicy } from '../../src/domain/session-policy/index.ts';
import type { PricingProvider, ProviderAdapterModule, ProviderDescriptor, ProviderDiagnostic, ProviderFetchRequest, ProviderInstrumentKind, ProviderObservation } from '../../src/modules/market-data/provider/port.ts';
import type { ConformanceHarness, FailureKind, SeenRequest, SucceededRequest, World } from './pricing-provider.ts';

export interface VariantOptions {
  readonly supports?: readonly ProviderInstrumentKind[];
  readonly maxSessionsPerRequest?: number;
  // A price goes through a float and back, so a small one prints in exponent form.
  readonly exponentPrices?: boolean;
  // A rate limit empties the answer: what was fetched before it is thrown away.
  readonly dropOnRateLimit?: boolean;
  // The most sessions one request spans; a span longer than that is several requests.
  readonly sessionsPerRequest?: number;
  // Every Latest stock price in one request, whatever the descriptor's bound for a Latest request.
  readonly latestInOneRequest?: boolean;
  // The Instrument that will be rate limited is fetched first, whatever its place in the ask (the port fixes no order).
  readonly rateLimitedFirst?: boolean;
  // When one request of a split span fails, what the Instrument's other requests answered is thrown away.
  readonly dropSplitOnFailure?: boolean;
}

// An option's key is an OCC key, longer than any ticker.
const kindOf = (instrumentKey: string): ProviderInstrumentKind => (instrumentKey.length > 6 ? 'Option' : 'Stock');

export function variantModule(options: VariantOptions = {}): { module: ProviderAdapterModule; harness: ConformanceHarness } {
  const descriptor: ProviderDescriptor = {
    providerId: 'variant-fixture',
    label: 'Variant',
    credentialFields: ['apiKey'],
    supports: options.supports ?? ['Stock', 'Option'],
    bounds: { maxInstrumentsPerRequest: 1, maxSessionsPerRequest: options.maxSessionsPerRequest ?? 5, maxRequestsPerRecovery: 30 },
    baseUrl: 'https://variant.invalid',
  };
  const perRequest = options.sessionsPerRequest ?? descriptor.bounds.maxSessionsPerRequest;
  const price = (p: string) => (options.exponentPrices === true ? String(Number(p)) : p);

  // The double's state; each start of the harness begins afresh.
  let world: World = { stocks: [], options: [] };
  let seen: SeenRequest[] = [];
  let failures = new Map<string, FailureKind>();
  let answered: SucceededRequest[] = [];

  function observationsOf(instrumentKey: string, span: { from: string; to: string } | null): ProviderObservation[] {
    const out: ProviderObservation[] = [];
    const inSpan = (date: string) => span === null || (date >= span.from && date <= span.to);
    const stock = world.stocks.find((s) => s.key === instrumentKey);
    const option = world.options.find((o) => o.key === instrumentKey);
    if (span !== null) for (const b of stock?.bars ?? []) if (inSpan(b.date)) out.push({ kind: 'DailyBar', instrumentKey, tradingDate: b.date, open: price(b.open), high: price(b.high), low: price(b.low), close: price(b.close) });
    if (span === null && stock?.latest) out.push({ kind: 'Quote', instrumentKey, tradingDate: stock.latest.date, price: price(stock.latest.price), observedAt: stock.latest.observedAt });
    if (span !== null) for (const q of option?.quotes ?? []) if (inSpan(q.date)) out.push({ kind: 'Quote', instrumentKey, tradingDate: q.date, price: price(q.price), observedAt: q.observedAt });
    return out;
  }

  // A Closing span cut into parts of at most perRequest sessions.
  function partsOf(from: string, to: string): { from: string; to: string }[] {
    const sessions = nyseSessionPolicy.sessionsBetween(from, to);
    if (!sessions.ok) throw new Error('the variant adapter needs a covered span');
    const parts: { from: string; to: string }[] = [];
    for (let i = 0; i < sessions.value.length; i += perRequest) {
      const chunk = sessions.value.slice(i, i + perRequest);
      parts.push({ from: chunk[0]!.date, to: chunk[chunk.length - 1]!.date });
    }
    return parts;
  }

  function create(): PricingProvider {
    return {
      descriptor,
      fetchClosingObservations(request: ProviderFetchRequest) {
        const observations: ProviderObservation[] = [];
        const diagnostics: ProviderDiagnostic[] = [];
        const left: string[] = [];
        let requests = 0;
        const bulk = options.latestInOneRequest === true ? request.instruments.filter((i) => i.span.kind === 'Latest' && kindOf(i.instrumentKey) === 'Stock') : [];
        if (bulk.length > 0) {
          requests += 1;
          seen.push({ instruments: bulk.length, span: null });
          for (const { instrumentKey } of bulk) observations.push(...observationsOf(instrumentKey, null));
        }
        const ordered = options.rateLimitedFirst === true ? [...request.instruments].sort((a, b) => Number(failures.get(b.instrumentKey) === 'RateLimited') - Number(failures.get(a.instrumentKey) === 'RateLimited')) : request.instruments;
        const discarded = new Set<string>();
        for (const { instrumentKey, span } of ordered) {
          if (bulk.some((i) => i.instrumentKey === instrumentKey)) continue;
          if (!descriptor.supports.includes(kindOf(instrumentKey))) {
            diagnostics.push({ kind: 'Unsupported', instrumentKey });
            continue;
          }
          const parts = span.kind === 'Closing' ? partsOf(span.from, span.to) : [null];
          for (const part of parts) {
            if (requests >= descriptor.bounds.maxRequestsPerRecovery) {
              if (!left.includes(instrumentKey)) left.push(instrumentKey);
              continue;
            }
            requests += 1;
            seen.push({ instruments: 1, span: part });
            const failure = failures.get(instrumentKey);
            if (failure !== undefined) {
              failures.delete(instrumentKey);
              diagnostics.push({ kind: failure, instrumentKey });
              if (options.dropSplitOnFailure === true) {
                discarded.add(instrumentKey);
                for (let i = observations.length - 1; i >= 0; i--) if (observations[i]!.instrumentKey === instrumentKey) observations.splice(i, 1);
              }
              if (failure === 'RateLimited') {
                if (options.dropOnRateLimit === true) observations.length = 0;
                return Promise.resolve({ observations, diagnostics });
              }
              continue;
            }
            if (part !== null) answered.push({ instrumentKey, span: part });
            if (!discarded.has(instrumentKey)) observations.push(...observationsOf(instrumentKey, part));
          }
        }
        if (left.length > 0) diagnostics.push({ kind: 'Partial', instrumentKeys: left });
        return Promise.resolve({ observations, diagnostics });
      },
    };
  }

  const harness: ConformanceHarness = {
    providerId: descriptor.providerId,
    start() {
      world = { stocks: [], options: [] };
      seen = [];
      failures = new Map();
      answered = [];
      return Promise.resolve({
        baseUrl: descriptor.baseUrl,
        key: 'variant-canary-key',
        script: (w: World) => {
          world = w;
        },
        failNext: (instrumentKey: string, kind: FailureKind) => void failures.set(instrumentKey, kind),
        requests: () => seen,
        succeeded: () => answered,
        urls: () => ['https://variant.invalid/x'],
        close: () => Promise.resolve(),
      });
    },
  };
  return { module: { descriptor, create }, harness };
}
