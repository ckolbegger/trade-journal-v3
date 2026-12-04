import fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolveMarketDataBaseUrl } from '../../src/app/create-app-runtime';
import { createMarketDataAppProvider } from '../../src/market-data/marketdata-app-provider';
import { fromDecimalString } from '../../src/shared/exact-number';
import { startLocalPricingServer, type LocalPricingServerHandle } from '../helpers/local-pricing-server';

function nyCloseEpochSec(ymd: string): number {
  // 21:00 UTC is 16:00 EDT or 16:00 EST / safe afternoon NY exchange date
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

describe('MarketDataAppProvider against real local HTTP test server (D10-03 / D10-04)', () => {
  let server: LocalPricingServerHandle;

  beforeAll(async () => {
    server = await startLocalPricingServer({ expectedApiKey: 'md-secret-key-42' });
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clearFixtures();
    server.setExpectedApiKey('md-secret-key-42');
  });

  it('requests split-adjusted / dividend-unadjusted Stock Daily Bars (A1) and Option quotes across HTTP 200 & 203', async () => {
    server.setStockCandles('NVDA', {
      status: 200,
      t: [nyCloseEpochSec('2026-11-25'), nyCloseEpochSec('2026-11-27')],
      o: [143.1, 145.5],
      h: [145.9, 147.8],
      l: [142.8, 145.0],
      c: [144.8, 146.2],
      v: [41000000, 29000000],
    });
    server.setOptionQuotes('NVDA261218C00145000', {
      status: 203,
      updated: [nyCloseEpochSec('2026-11-27')],
      bid: [7.0],
      ask: [7.2],
      mid: [7.1],
      last: [7.05],
    });

    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        {
          symbol: 'NVDA',
          instrumentKind: 'Stock',
          fromDate: '2026-11-25',
          toDate: '2026-11-27',
        },
        {
          symbol: 'NVDA261218C00145000',
          instrumentKind: 'Option',
          fromDate: '2026-11-27',
          toDate: '2026-11-27',
        },
      ],
    });

    expect(res.diagnostics).toEqual([]);
    expect(res.bars).toEqual([
      {
        symbol: 'NVDA',
        sessionDate: '2026-11-25',
        open: '143.1',
        high: '145.9',
        low: '142.8',
        close: '144.8',
        volume: 41000000,
        observedAt: new Date(nyCloseEpochSec('2026-11-25') * 1000).toISOString(),
      },
      {
        symbol: 'NVDA',
        sessionDate: '2026-11-27',
        open: '145.5',
        high: '147.8',
        low: '145',
        close: '146.2',
        volume: 29000000,
        observedAt: new Date(nyCloseEpochSec('2026-11-27') * 1000).toISOString(),
      },
    ]);
    expect(res.optionMarks).toEqual([
      {
        symbol: 'NVDA261218C00145000',
        sessionDate: '2026-11-27',
        price: '7.1',
        observedAt: new Date(nyCloseEpochSec('2026-11-27') * 1000).toISOString(),
      },
    ]);

    const stockReq = server.requests.find((r) => r.pathname.includes('/stocks/candles/D/NVDA/'));
    expect(stockReq?.authorization).toBe('Bearer md-secret-key-42');
    expect(stockReq?.query.adjustsplits).toBe('true');
    expect(stockReq?.query.adjustdividends).toBe('false');
  });

  it('resolves Option mid cleanly on one-sided quote (bid=0, ask=0.05) and refuses last fallback when bid=0 & ask=0 (A2 Option A)', async () => {
    server.setOptionQuotes('NVDA261218C00175000', {
      status: 200,
      updated: [nyCloseEpochSec('2026-11-25'), nyCloseEpochSec('2026-11-27'), nyCloseEpochSec('2026-11-30')],
      bid: [0, 0, null],
      ask: [0.05, 0, null],
      mid: [0.025, 0, null],
      last: [0.05, 0.35, 0.35],
    });

    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        {
          symbol: 'NVDA261218C00175000',
          instrumentKind: 'Option',
          fromDate: '2026-11-25',
          toDate: '2026-11-30',
        },
      ],
    });

    // Only Nov 25 (active ask 0.05 -> mid 0.025) is returned; Nov 27 (0/0) and Nov 30 (null/null) emit NoBidAskQuote and never use stale last 0.35
    expect(res.optionMarks).toHaveLength(1);
    expect(res.optionMarks[0]?.sessionDate).toBe('2026-11-25');
    expect(res.optionMarks[0]?.price).toBe('0.025');
    expect(res.diagnostics.map((d) => ({ code: d.code, date: d.sessionDate }))).toEqual([
      { code: 'NoBidAskQuote', date: '2026-11-27' },
      { code: 'NoBidAskQuote', date: '2026-11-30' },
    ]);
  });

  it('maps UNIX timestamps accurately across EDT to EST DST switchover and excludes non-trading weekends', async () => {
    const edtFri = Math.floor(Date.parse('2026-10-30T20:00:00.000Z') / 1000); // Oct 30 16:00 EDT
    const estMon = Math.floor(Date.parse('2026-11-02T21:00:00.000Z') / 1000); // Nov 2 16:00 EST (after Nov 1 DST fallback)
    const sunday = Math.floor(Date.parse('2026-11-01T17:00:00.000Z') / 1000);

    server.setStockCandles('AAPL', {
      t: [edtFri, sunday, estMon],
      o: [220, 220, 222],
      h: [223, 220, 225],
      l: [219, 220, 221],
      c: [221, 220, 224],
    });

    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'AAPL', instrumentKind: 'Stock', fromDate: '2026-10-30', toDate: '2026-11-02' },
      ],
    });

    expect(res.bars.map((b) => b.sessionDate)).toEqual(['2026-10-30', '2026-11-02']);
  });

  it('isolates per-symbol HTTP/OHLC errors without dropping valid sibling observations or leaking API keys', async () => {
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145],
      h: [148],
      l: [144],
      c: [146.2],
    });
    // Broken candle: high < low on AAPL
    server.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [220],
      h: [215],
      l: [219],
      c: [218],
    });
    // Server 500 on MSFT
    server.setStockCandles('MSFT', { statusCode: 500, body: { s: 'error' } });
    // Option s: "no_data"
    server.setOptionQuotes('NVDA261218C00150000', {
      s: 'no_data',
      updated: [],
      bid: [],
      ask: [],
    });

    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
        { symbol: 'AAPL', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
        { symbol: 'MSFT', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
        {
          symbol: 'NVDA261218C00150000',
          instrumentKind: 'Option',
          fromDate: '2026-11-27',
          toDate: '2026-11-27',
        },
      ],
    });

    expect(res.bars.map((b) => b.symbol)).toEqual(['NVDA']);
    expect(res.diagnostics.map((d) => ({ code: d.code, symbol: d.symbol }))).toEqual([
      { code: 'InvalidPayload', symbol: 'AAPL' },
      { code: 'UpstreamError', symbol: 'MSFT' },
    ]);
    for (const diag of res.diagnostics) {
      expect(diag.message).not.toContain('md-secret-key-42');
    }
  });

  it('classifies Unauthorized (401), RateLimited (429), and NetworkError accurately in testConnection without exposing secrets', async () => {
    server.setStockCandles('SPY', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [595],
      h: [598],
      l: [594],
      c: [597],
    });
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });

    const okRes = await provider.testConnection('md-secret-key-42');
    expect(okRes).toEqual({ ok: true });

    const badAuth = await provider.testConnection('wrong-key');
    expect(badAuth).toMatchObject({ ok: false, code: 'Unauthorized' });

    server.setGlobalFailure(429, { s: 'error' });
    const rateLimited = await provider.testConnection('md-secret-key-42');
    expect(rateLimited).toMatchObject({ ok: false, code: 'RateLimited' });

    const netProvider = createMarketDataAppProvider({
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const offlineRes = await netProvider.testConnection('md-secret-key-42');
    expect(offlineRes).toMatchObject({ ok: false, code: 'NetworkError' });
  });

  it('validates arbitrary OHLC candles cleanly preserving low <= open,close <= high and exact decimals', async () => {
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1000, max: 50000 }),
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: 0, max: 2000 }),
        async (lowCents, dOpen, dClose, dExtraHigh) => {
          const low = lowCents / 100;
          const open = (lowCents + dOpen) / 100;
          const close = (lowCents + dClose) / 100;
          const high = (lowCents + Math.max(dOpen, dClose) + dExtraHigh) / 100;

          server.setStockCandles('NVDA', {
            t: [nyCloseEpochSec('2026-11-27')],
            o: [open],
            h: [high],
            l: [low],
            c: [close],
          });

          const res = await provider.fetchClosingObservations({
            apiKey: 'md-secret-key-42',
            spans: [
              {
                symbol: 'NVDA',
                instrumentKind: 'Stock',
                fromDate: '2026-11-27',
                toDate: '2026-11-27',
              },
            ],
          });
          expect(res.diagnostics).toEqual([]);
          expect(res.bars).toHaveLength(1);
          const b = res.bars[0]!;
          expect(fromDecimalString(b.open)).toEqual(fromDecimalString(open.toFixed(2)));
          expect(fromDecimalString(b.high)).toEqual(fromDecimalString(high.toFixed(2)));
          expect(fromDecimalString(b.low)).toEqual(fromDecimalString(low.toFixed(2)));
          expect(fromDecimalString(b.close)).toEqual(fromDecimalString(close.toFixed(2)));
        },
      ),
      { numRuns: 20 },
    );
  });

  it('rejects crossed (bid > ask) and bid-only (ask = 0) option quotes as NoBidAskQuote, and falls back to exact (bid+ask)/2 when payload mid is out of [bid, ask]', async () => {
    server.setOptionQuotes('NVDA261218C00150000', {
      status: 200,
      updated: [
        nyCloseEpochSec('2026-11-25'),
        nyCloseEpochSec('2026-11-27'),
        nyCloseEpochSec('2026-11-30'),
      ],
      bid: [5.0, 2.0, 3.0],
      ask: [4.5, 0, 3.5],
      mid: [4.75, 1.0, 9.99],
    });

    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        {
          symbol: 'NVDA261218C00150000',
          instrumentKind: 'Option',
          fromDate: '2026-11-25',
          toDate: '2026-11-30',
        },
      ],
    });

    expect(res.optionMarks).toHaveLength(1);
    expect(res.optionMarks[0]?.sessionDate).toBe('2026-11-30');
    expect(res.optionMarks[0]?.price).toBe('3.25');
    expect(res.diagnostics.map((d) => ({ code: d.code, date: d.sessionDate }))).toEqual([
      { code: 'NoBidAskQuote', date: '2026-11-25' },
      { code: 'NoBidAskQuote', date: '2026-11-27' },
    ]);
  });

  it('treats HTTP 404 with non-no_data body as UpstreamError and rejects s=no_data in testConnection', async () => {
    server.setGlobalFailure(404, { s: 'error', errmsg: 'Endpoint not found' });
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });

    const errRes = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(errRes.bars).toEqual([]);
    expect(errRes.diagnostics).toHaveLength(1);
    expect(errRes.diagnostics[0]?.code).toBe('UpstreamError');

    server.setGlobalFailure(null);
    server.setStockCandles('SPY', { s: 'no_data', t: [], o: [], h: [], l: [], c: [] });
    const testRes = await provider.testConnection('md-secret-key-42');
    expect(testRes).toMatchObject({ ok: false, code: 'UpstreamError' });
  });

  it('aborts hung requests cleanly with NetworkError when timeoutMs elapses', async () => {
    const slowProvider = createMarketDataAppProvider({
      baseUrl: server.baseUrl,
      timeoutMs: 25,
      fetchImpl: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    });

    const res = await slowProvider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(res.diagnostics).toHaveLength(1);
    expect(res.diagnostics[0]?.code).toBe('NetworkError');
  });

  it('returns empty observations with zero diagnostics on HTTP 404 no_data', async () => {
    server.setGlobalFailure(404, { s: 'no_data' });
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });

    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(res.bars).toEqual([]);
    expect(res.diagnostics).toEqual([]);
  });

  it('short-circuits remaining spans immediately when Unauthorized or RateLimited occurs', async () => {
    server.setStockCandles('NVDA', { statusCode: 429, body: { s: 'error', errmsg: 'Rate limited' } });
    server.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [220],
      h: [222],
      l: [219],
      c: [221],
    });
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });

    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
        { symbol: 'AAPL', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(server.requests).toHaveLength(1);
    expect(res.bars).toEqual([]);
    expect(res.diagnostics).toMatchObject([{ code: 'RateLimited', symbol: 'NVDA' }]);
  });

  it('aborts hung response.json() body reads cleanly with NetworkError when timeoutMs elapses', async () => {
    const slowBodyProvider = createMarketDataAppProvider({
      baseUrl: server.baseUrl,
      timeoutMs: 25,
      fetchImpl: async (_input, init) =>
        ({
          ok: true,
          status: 200,
          json: () =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Body read aborted.', 'AbortError'));
              });
            }),
        }) as Response,
    });

    const res = await slowBodyProvider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(res.diagnostics).toHaveLength(1);
    expect(res.diagnostics[0]?.code).toBe('NetworkError');
  });

  it('breaks immediately out of fetchClosingObservations without HTTP requests when caller signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(new DOMException('Cancelled by caller', 'AbortError'));
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });

    const res = await provider.fetchClosingObservations({
      apiKey: 'md-secret-key-42',
      signal: controller.signal,
      spans: [
        { symbol: 'NVDA', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
        { symbol: 'AAPL', instrumentKind: 'Stock', fromDate: '2026-11-27', toDate: '2026-11-27' },
      ],
    });
    expect(server.requests).toHaveLength(0);
    expect(res.bars).toEqual([]);
    expect(res.diagnostics).toEqual([]);
  });

  it('ignores __TJV3_MARKETDATA_BASE_URL__ on non-loopback origins and rejects external override URLs', () => {
    expect(resolveMarketDataBaseUrl('http://127.0.0.1:4123', 'localhost')).toBe(
      'http://127.0.0.1:4123',
    );
    expect(resolveMarketDataBaseUrl('http://127.0.0.1:4123', 'app.example.com')).toBeUndefined();
    expect(resolveMarketDataBaseUrl('https://evil.example.com', 'localhost')).toBeUndefined();
    expect(resolveMarketDataBaseUrl('http://127.0.0.1:4123', '')).toBeUndefined();
  });
});
