import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { add, div, fromDecimalString, fromInteger, toDecimalString } from '../../src/shared/exact-number';

export interface RecordedPricingRequest {
  readonly method: string;
  readonly url: string;
  readonly pathname: string;
  readonly query: Record<string, string>;
  readonly authorization: string | null;
}

export interface LocalStockCandleFixture {
  readonly t: readonly number[];
  readonly o: readonly number[];
  readonly h: readonly number[];
  readonly l: readonly number[];
  readonly c: readonly number[];
  readonly v?: readonly number[];
  readonly status?: 200 | 203;
  readonly s?: 'ok' | 'no_data' | 'error';
}

export interface LocalOptionQuoteFixture {
  readonly updated: readonly number[];
  readonly bid: readonly (number | null)[];
  readonly ask: readonly (number | null)[];
  readonly mid?: readonly (number | null)[];
  readonly last?: readonly (number | null)[];
  readonly status?: 200 | 203;
  readonly s?: 'ok' | 'no_data' | 'error';
}

export interface LocalPricingServerHandle {
  readonly baseUrl: string;
  readonly requests: RecordedPricingRequest[];
  setExpectedApiKey(apiKey: string | null): void;
  setStockCandles(symbol: string, fixture: LocalStockCandleFixture | { statusCode: number; body?: unknown }): void;
  setOptionQuotes(occSymbol: string, fixture: LocalOptionQuoteFixture | { statusCode: number; body?: unknown }): void;
  setGlobalFailure(statusCode: number | null, body?: unknown): void;
  clearFixtures(): void;
  close(): Promise<void>;
}

/**
 * Real local Node HTTP server modeling MarketData.app v1 Stock Candles & Option Quotes
 * endpoints (including HTTP 203 cached responses and CORS headers) for mock-free Vitest & Playwright tests.
 */
export async function startLocalPricingServer(options?: {
  readonly expectedApiKey?: string | null;
}): Promise<LocalPricingServerHandle> {
  let expectedApiKey: string | null = options?.expectedApiKey ?? null;
  let globalFailure: { statusCode: number; body?: unknown } | null = null;
  const stockFixtures = new Map<
    string,
    LocalStockCandleFixture | { statusCode: number; body?: unknown }
  >();
  const optionFixtures = new Map<
    string,
    LocalOptionQuoteFixture | { statusCode: number; body?: unknown }
  >();
  const requests: RecordedPricingRequest[] = [];

  function writeJson(res: ServerResponse, statusCode: number, body: unknown): void {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  }

  function handleRequest(req: IncomingMessage, res: ServerResponse): void {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      });
      res.end();
      return;
    }

    const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
    const query: Record<string, string> = {};
    parsed.searchParams.forEach((v, k) => {
      query[k] = v;
    });
    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization : null;
    requests.push({
      method: req.method ?? 'GET',
      url: req.url ?? '/',
      pathname: parsed.pathname,
      query,
      authorization: authHeader,
    });

    if (expectedApiKey !== null && authHeader !== `Bearer ${expectedApiKey}`) {
      writeJson(res, 401, { s: 'error', errmsg: 'Invalid or missing API token.' });
      return;
    }

    if (globalFailure) {
      writeJson(res, globalFailure.statusCode, globalFailure.body ?? { s: 'error', errmsg: 'Server fault' });
      return;
    }

    const stockMatch = parsed.pathname.match(/^\/v1\/stocks\/candles\/D\/([^/]+)\/?$/);
    if (stockMatch) {
      const sym = decodeURIComponent(stockMatch[1]!).toUpperCase();
      const fixture = stockFixtures.get(sym);
      if (!fixture) {
        writeJson(res, 200, { s: 'no_data' });
        return;
      }
      if ('statusCode' in fixture) {
        writeJson(res, fixture.statusCode, fixture.body ?? { s: 'error' });
        return;
      }
      if (fixture.s === 'no_data') {
        writeJson(res, fixture.status ?? 200, { s: 'no_data' });
        return;
      }
      if (fixture.s === 'error') {
        writeJson(res, fixture.status ?? 200, { s: 'error', errmsg: 'Symbol error' });
        return;
      }
      writeJson(res, fixture.status ?? 200, {
        s: 'ok',
        t: fixture.t,
        o: fixture.o,
        h: fixture.h,
        l: fixture.l,
        c: fixture.c,
        ...(fixture.v ? { v: fixture.v } : {}),
      });
      return;
    }

    const optMatch = parsed.pathname.match(/^\/v1\/options\/quotes\/([^/]+)\/?$/);
    if (optMatch) {
      const occ = decodeURIComponent(optMatch[1]!).toUpperCase();
      const fixture = optionFixtures.get(occ);
      if (!fixture) {
        writeJson(res, 200, { s: 'no_data' });
        return;
      }
      if ('statusCode' in fixture) {
        writeJson(res, fixture.statusCode, fixture.body ?? { s: 'error' });
        return;
      }
      if (fixture.s === 'no_data') {
        writeJson(res, fixture.status ?? 200, { s: 'no_data' });
        return;
      }
      if (fixture.s === 'error') {
        writeJson(res, fixture.status ?? 200, { s: 'error', errmsg: 'Option error' });
        return;
      }
      const computedMid =
        fixture.mid ??
        fixture.bid.map((b, i) => {
          const a = fixture.ask[i];
          if (b === null || b === undefined || a === null || a === undefined) return null;
          return Number(
            toDecimalString(
              div(add(fromDecimalString(String(b)), fromDecimalString(String(a))), fromInteger(2)),
              6,
            ),
          );
        });
      writeJson(res, fixture.status ?? 200, {
        s: 'ok',
        updated: fixture.updated,
        bid: fixture.bid,
        ask: fixture.ask,
        mid: computedMid,
        ...(fixture.last ? { last: fixture.last } : {}),
      });
      return;
    }

    writeJson(res, 404, { s: 'error', errmsg: 'Unknown endpoint' });
  }

  const server = http.createServer(handleRequest);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Local pricing server failed to bind ephemeral port.');
  }

  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    setExpectedApiKey(apiKey) {
      expectedApiKey = apiKey;
    },
    setStockCandles(symbol, fixture) {
      stockFixtures.set(symbol.trim().toUpperCase(), fixture);
    },
    setOptionQuotes(occSymbol, fixture) {
      optionFixtures.set(occSymbol.trim().toUpperCase(), fixture);
    },
    setGlobalFailure(statusCode, body) {
      globalFailure = statusCode === null ? null : { statusCode, body };
    },
    clearFixtures() {
      stockFixtures.clear();
      optionFixtures.clear();
      globalFailure = null;
      requests.length = 0;
    },
    async close() {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
