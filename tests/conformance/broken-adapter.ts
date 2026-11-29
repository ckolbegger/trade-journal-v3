// A deliberately broken adapter and its own double, for proving the conformance suite can fail (T11.5). Every answer is
// right except that a quote has no stamp. It names no real adapter and makes no network call.
import type { PricingProvider, ProviderAdapterModule, ProviderObservation } from '../../src/modules/market-data/provider/port.ts';
import type { ConformanceHarness, SeenRequest, SucceededRequest, World } from './pricing-provider.ts';

const descriptor = {
  providerId: 'broken-fixture',
  label: 'Broken',
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: { maxInstrumentsPerRequest: 1, maxSessionsPerRequest: 60, maxRequestsPerRecovery: 200 },
  baseUrl: 'https://broken.invalid',
} as const;

export function brokenModule(): { module: ProviderAdapterModule; harness: ConformanceHarness } {
  let world: World = { stocks: [], options: [] };
  const seen: SeenRequest[] = [];
  const answered: SucceededRequest[] = [];
  const failures = new Map<string, string>();
  const module: ProviderAdapterModule = {
    descriptor,
    create(): PricingProvider {
      return {
        descriptor,
        fetchClosingObservations(request) {
          const observations: ProviderObservation[] = [];
          const diagnostics: { kind: 'Unreachable' | 'RateLimited' | 'Unauthorized'; instrumentKey: string }[] = [];
          for (const { instrumentKey, span } of request.instruments) {
            seen.push({ instruments: 1, span: span.kind === 'Closing' ? span : null });
            const failure = failures.get(instrumentKey);
            if (failure !== undefined) {
              failures.delete(instrumentKey);
              diagnostics.push({ kind: failure as 'Unreachable', instrumentKey });
              continue;
            }
            if (span.kind === 'Closing') answered.push({ instrumentKey, span });
            const inSpan = (date: string) => span.kind === 'Latest' || (date >= span.from && date <= span.to);
            const stock = world.stocks.find((s) => s.key === instrumentKey);
            const option = world.options.find((o) => o.key === instrumentKey);
            if (span.kind === 'Closing') for (const b of stock?.bars ?? []) if (inSpan(b.date)) observations.push({ kind: 'DailyBar', instrumentKey, tradingDate: b.date, open: b.open, high: b.high, low: b.low, close: b.close });
            if (span.kind === 'Latest' && stock?.latest) observations.push({ kind: 'Quote', instrumentKey, tradingDate: stock.latest.date, price: stock.latest.price } as unknown as ProviderObservation);
            for (const q of option?.quotes ?? []) if (span.kind === 'Closing' && inSpan(q.date)) observations.push({ kind: 'Quote', instrumentKey, tradingDate: q.date, price: q.price } as unknown as ProviderObservation);
          }
          return Promise.resolve({ observations, diagnostics });
        },
      };
    },
  };
  const harness: ConformanceHarness = {
    providerId: descriptor.providerId,
    start: () =>
      Promise.resolve({
        baseUrl: descriptor.baseUrl,
        key: 'broken-canary-key',
        script: (w) => {
          world = w;
        },
        failNext: (key, kind) => void failures.set(key, kind),
        requests: () => seen,
        succeeded: () => answered,
        urls: () => ['https://broken.invalid/x'],
        close: () => Promise.resolve(),
      }),
  };
  return { module, harness };
}
