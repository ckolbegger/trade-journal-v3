// The Marketdata.app pricing adapter (D11 T11.4, A333). Implements the port and nothing else; nothing outside this folder
// and the registry knows it exists (decision 14). The key goes only in the Authorization header, and no diagnostic
// holds a key, a URL or a body (A339).
import type {
  PricingProvider,
  ProviderAdapterOptions,
  ProviderDescriptor,
  ProviderDiagnostic,
  ProviderFetchRequest,
  ProviderFetchResult,
  ProviderObservation,
} from '../../../modules/market-data/provider/port.ts';
import { barsOf, latestStocksOf, quotesOf } from './map.ts';
import { providerSymbolOf } from './symbols.ts';

// One symbol a candles request and one contract a quotes request; a span of at most 60 calendar days, which holds at
// most 60 sessions and so keeps a response small (the docs charge 1 credit per 1,000 candles, so cost is not the limit);
// a bulk stock quote of at most 100 symbols (the docs state no limit, so this is an assumption that keeps the URL short and
// a response small, and still holds a routine press of a typical portfolio in one request, A341); 200 requests a recovery, about 2 percent of Starter's 10,000 credits a day (A336).
export const descriptor: ProviderDescriptor = {
  providerId: 'marketdata-app',
  label: 'Marketdata.app',
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: { maxInstrumentsPerRequest: 1, maxInstrumentsPerLatestRequest: 100, maxSessionsPerRequest: 60, maxRequestsPerRecovery: 200 },
  baseUrl: 'https://api.marketdata.app',
};

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// A span cut into spans of at most `days` calendar days, side by side.
function cut(from: string, to: string, days: number): { from: string; to: string }[] {
  const spans: { from: string; to: string }[] = [];
  const last = Date.parse(to + 'T00:00:00Z');
  for (let start = Date.parse(from + 'T00:00:00Z'); start <= last; start += days * DAY) {
    spans.push({ from: isoDay(start), to: isoDay(Math.min(start + (days - 1) * DAY, last)) });
  }
  return spans.length > 0 ? spans : [{ from, to }];
}

// One request, and the Instruments its answer is about: a candles or quotes request has one, the bulk stock quote many.
interface Job {
  readonly kind: 'Candles' | 'Quotes' | 'Bulk';
  readonly instrumentKeys: readonly string[];
  readonly path: string;
  readonly query: Record<string, string>;
}

export function create(options: ProviderAdapterOptions): PricingProvider {
  const { bounds } = descriptor;

  function jobsOf(request: ProviderFetchRequest): Job[] {
    const jobs: Job[] = [];
    // The latest price of every stock is one bulk request (A341).
    const stocks = request.instruments.filter((i) => i.span.kind === 'Latest' && providerSymbolOf(i.instrumentKey).kind === 'Stock').map((i) => i.instrumentKey);
    const bulk = bounds.maxInstrumentsPerLatestRequest ?? bounds.maxInstrumentsPerRequest;
    for (let i = 0; i < stocks.length; i += bulk) {
      const part = stocks.slice(i, i + bulk);
      jobs.push({ kind: 'Bulk', instrumentKeys: part, path: '/v1/stocks/quotes/', query: { symbols: part.join(',') } });
    }
    for (const { instrumentKey, span } of request.instruments) {
      const { kind, symbol } = providerSymbolOf(instrumentKey);
      const quotes = `/v1/options/quotes/${encodeURIComponent(symbol)}/`;
      if (span.kind === 'Latest') {
        if (kind === 'Option') jobs.push({ kind: 'Quotes', instrumentKeys: [instrumentKey], path: quotes, query: {} });
        continue;
      }
      for (const part of cut(span.from, span.to, bounds.maxSessionsPerRequest)) {
        if (kind === 'Stock') jobs.push({ kind: 'Candles', instrumentKeys: [instrumentKey], path: `/v1/stocks/candles/D/${encodeURIComponent(symbol)}/`, query: part });
        else jobs.push({ kind: 'Quotes', instrumentKeys: [instrumentKey], path: quotes, query: part });
      }
    }
    return jobs;
  }

  async function fetchClosingObservations(request: ProviderFetchRequest): Promise<ProviderFetchResult> {
    const key = await options.readCredential();
    const observations: ProviderObservation[] = [];
    const diagnostics: ProviderDiagnostic[] = [];
    const jobs = jobsOf(request);
    const done = Math.min(jobs.length, bounds.maxRequestsPerRecovery);
    const failed = (job: Job, kind: 'Unreachable' | 'Unsupported') => diagnostics.push(...job.instrumentKeys.map((instrumentKey) => ({ kind, instrumentKey })));
    for (const job of jobs.slice(0, done)) {
      const { path, query } = job;
      const url = new URL(path, options.baseUrl);
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
      let response: Response;
      try {
        response = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
      } catch {
        failed(job, 'Unreachable');
        continue;
      }
      // Only the status classifies a failure: the provider publishes no body for 429 or 401.
      if (response.status === 429) return { observations, diagnostics: [...diagnostics, { kind: 'RateLimited' }] };
      if (response.status === 401 || response.status === 403) return { observations, diagnostics: [...diagnostics, { kind: 'Unauthorized' }] };
      // A body that cannot be read or parsed is no answer: the Instruments are Unreachable, never silently empty.
      const parsed: unknown = await response.json().catch(() => undefined);
      const body = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
      if (response.status === 404 && body?.s === 'no_data') {
        failed(job, 'Unsupported');
        continue;
      }
      if ((response.status !== 200 && response.status !== 203) || body === undefined) {
        failed(job, 'Unreachable');
        continue;
      }
      const [instrumentKey] = job.instrumentKeys as [string];
      // A body of the wrong shape, or with a time stamp no date can hold, is no answer: that request's Instruments are
      // Unreachable and the other requests carry on.
      try {
        if (job.kind === 'Candles') {
          observations.push(...barsOf(instrumentKey, body));
          continue;
        }
        const mapped = job.kind === 'Bulk' ? latestStocksOf(job.instrumentKeys, body) : quotesOf(instrumentKey, body);
        observations.push(...mapped.observations);
        diagnostics.push(...mapped.diagnostics);
      } catch {
        failed(job, 'Unreachable');
      }
    }
    const left = [...new Set(jobs.slice(done).flatMap((job) => job.instrumentKeys))];
    if (left.length > 0) diagnostics.push({ kind: 'Partial', instrumentKeys: left });
    return { observations, diagnostics };
  }

  return { descriptor, fetchClosingObservations };
}
