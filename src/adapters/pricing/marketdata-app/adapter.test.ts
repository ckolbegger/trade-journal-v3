// T11.4 The Marketdata.app adapter, run against the emulator (T11.3) over real HTTP.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startEmulator, type Emulator } from '../../../../tests/support/marketdata-emulator/server.ts';
import { nyseSessionPolicy } from '../../../domain/session-policy/index.ts';
import type { PricingProvider } from '../../../modules/market-data/provider/port.ts';
import * as marketdata from './index.ts';

// A canary: it appears in no real account, so any leak of it is the adapter's.
const CANARY = 'canary-key-7f3a91c2e8d4';

let emulator: Emulator | undefined;
afterEach(async () => {
  await emulator?.close();
  emulator = undefined;
});

async function setup(options: { key?: string | null } = {}): Promise<{ e: Emulator; adapter: PricingProvider }> {
  const e = await startEmulator({ token: CANARY });
  emulator = e;
  const key = options.key === undefined ? CANARY : options.key;
  const adapter = marketdata.create({ readCredential: () => Promise.resolve(key), baseUrl: e.baseUrl });
  return { e, adapter };
}

describe('T11.4 The Marketdata.app adapter', () => {
  it('should ask for a stock Daily Bars over a span with one candles request, with the key in the Authorization Bearer header and nowhere in the URL', async () => {
    const { e, adapter } = await setup();
    e.state.setCandles('AAPL', [
      { date: '2026-11-24', o: '350.1', h: '356', l: '349.5', c: '355.2', v: 100 },
      { date: '2026-11-25', o: '355.2', h: '357', l: '354', c: '355.58', v: 100 },
    ]);
    const result = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'AAPL', span: { kind: 'Closing', from: '2026-11-24', to: '2026-11-25' } }] });
    expect(e.calls).toHaveLength(1);
    expect(e.calls[0]).toMatchObject({ method: 'GET', path: '/v1/stocks/candles/D/AAPL/', query: { from: '2026-11-24', to: '2026-11-25' }, bearer: true });
    expect(JSON.stringify(e.calls)).not.toContain(CANARY);
    expect(e.rawUrls).toHaveLength(1);
    expect(e.rawUrls.join('\n')).not.toContain(CANARY);
    expect(result.diagnostics).toEqual([]);
  });

  it('should fail the key-in-URL check when the key is sent in the query string', async () => {
    const { e } = await setup();
    // A deliberately leaking request: the key in the query string. The call log strips it; the raw URL record must not.
    await fetch(e.baseUrl + '/v1/stocks/candles/D/AAPL/?token=' + CANARY, { headers: { Authorization: 'Bearer ' + CANARY } });
    expect(JSON.stringify(e.calls)).not.toContain(CANARY);
    expect(e.rawUrls.join('\n')).toContain(CANARY);
  });

  it('should return each candle as a Daily Bar for its trading date in the exchange time zone, with open high low and close as exact decimals and no time stamp', async () => {
    const { e, adapter } = await setup();
    // 2026-10-30 is in daylight time and 2026-11-02 in standard time: the provider's midnight differs by an hour.
    e.state.setCandles('AAPL', [
      { date: '2026-10-30', o: '345.4422', h: '350.1', l: '344', c: '349.07', v: 5 },
      { date: '2026-11-02', o: '349.5', h: '352', l: '0.0001', c: '351', v: 5 },
    ]);
    const result = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'AAPL', span: { kind: 'Closing', from: '2026-10-30', to: '2026-11-02' } }] });
    expect(result.observations).toEqual([
      { kind: 'DailyBar', instrumentKey: 'AAPL', tradingDate: '2026-10-30', open: '345.4422', high: '350.1', low: '344', close: '349.07' },
      { kind: 'DailyBar', instrumentKey: 'AAPL', tradingDate: '2026-11-02', open: '349.5', high: '352', low: '0.0001', close: '351' },
    ]);
  });

  it('should spell out a provider number given in exponent form exactly, or refuse it as a diagnostic, never a wrong decimal', async () => {
    const { e, adapter } = await setup();
    e.state.setCandles('AAPL', [{ date: '2026-11-25', o: '1.234e-7', h: '1e-21', l: '1e21', c: '1.5e30', v: 1 }]);
    const result = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'AAPL', span: { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } }] });
    expect(result.observations).toEqual([
      { kind: 'DailyBar', instrumentKey: 'AAPL', tradingDate: '2026-11-25', open: '0.0000001234', high: '0.000000000000000000001', low: '1000000000000000000000', close: '1500000000000000000000000000000' },
    ]);
  });

  it('should treat 203 exactly as 200', async () => {
    const { e, adapter } = await setup();
    e.state.setCandles('AAPL', [{ date: '2026-11-25', o: '355.2', h: '357', l: '354', c: '355.58', v: 100 }]);
    const request = { instruments: [{ instrumentKey: 'AAPL', span: { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const }] };
    e.state.successStatus = 203;
    const cached = await adapter.fetchClosingObservations(request);
    e.state.successStatus = 200;
    const plain = await adapter.fetchClosingObservations(request);
    expect(cached.observations).toHaveLength(1);
    expect(cached).toEqual(plain);
    expect(cached.diagnostics).toEqual([]);
  });

  it('should ask for an option end of day quotes over a span with one quotes request, using the unpadded OCC symbol of the Instrument key', async () => {
    const { e, adapter } = await setup();
    e.state.setOptionQuote('BRKB261120P00412500', '2026-11-25', { bid: '10.25', ask: '11.65', last: '11.15', updated: Date.parse('2026-11-25T21:00:00Z') / 1000 });
    await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'BRKB261120P00412500', span: { kind: 'Closing', from: '2026-11-19', to: '2026-11-27' } }] });
    expect(e.calls).toHaveLength(1);
    expect(e.calls[0]).toMatchObject({ path: '/v1/options/quotes/BRKB261120P00412500/', query: { from: '2026-11-19', to: '2026-11-27' }, bearer: true });
    expect(JSON.stringify(e.calls)).not.toContain(CANARY);
  });

  it('should ask for an option whose root has a digit at the option quotes endpoint, as the domain Instrument key allows', async () => {
    const { e, adapter } = await setup();
    const key = 'AAPL1261231C00355000';
    e.state.setOptionQuote(key, '2026-11-25', { bid: '10.25', ask: '11.65', last: '11.15', updated: Date.parse('2026-11-25T21:00:00Z') / 1000 });
    await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: key, span: { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } }] });
    expect(e.calls.map((c) => c.path)).toEqual([`/v1/options/quotes/${key}/`]);
  });

  it('should return each quote mid as the closing observation, stamped with its updated time', async () => {
    const { e, adapter } = await setup();
    const key = 'AAPL261231C00355000';
    e.state.setOptionQuote(key, '2026-11-25', { bid: '10.25', ask: '11.65', mid: '10.93', last: '11.15', updated: Date.parse('2026-11-25T21:00:00Z') / 1000 });
    // The early close of Black Friday: stamped 13:00 New York, which is 18:00 UTC.
    e.state.setOptionQuote(key, '2026-11-27', { bid: '12.2', ask: '12.35', last: '12.1', updated: Date.parse('2026-11-27T18:00:00Z') / 1000 });
    const result = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: key, span: { kind: 'Closing', from: '2026-11-25', to: '2026-11-27' } }] });
    expect(result.diagnostics).toEqual([]);
    expect(result.observations).toEqual([
      { kind: 'Quote', instrumentKey: key, tradingDate: '2026-11-25', price: '10.93', observedAt: '2026-11-25T21:00:00.000Z' },
      { kind: 'Quote', instrumentKey: key, tradingDate: '2026-11-27', price: '12.28', observedAt: '2026-11-27T18:00:00.000Z' },
    ]);
  });

  it('should return no observation and a NoQuote diagnostic for a quote with no bid or no ask', async () => {
    const { e, adapter } = await setup();
    const noBid = 'AAPL261204C00400000';
    const noAsk = 'AAPL261204C00410000';
    const mixed = 'AAPL261204C00395000';
    const stamp = (iso: string) => Date.parse(iso) / 1000;
    // The provider sends no bid as bid 0 and mid as half the ask (recorded 2026-11-28): the mid is not a Mark.
    e.state.setOptionQuote(noBid, '2026-11-27', { bid: '0', ask: '0.04', last: '0.02', updated: stamp('2026-11-27T18:00:00Z') });
    e.state.setOptionQuote(noAsk, '2026-11-27', { bid: '0.05', ask: '0', mid: '0.03', last: '0.02', updated: stamp('2026-11-27T18:00:00Z') });
    e.state.setOptionQuote(mixed, '2026-11-25', { bid: '0', ask: '0.08', last: '0.02', updated: stamp('2026-11-25T21:00:00Z') });
    e.state.setOptionQuote(mixed, '2026-11-27', { bid: '0.1', ask: '0.2', last: '0.15', updated: stamp('2026-11-27T18:00:00Z') });
    const span = { kind: 'Closing', from: '2026-11-25', to: '2026-11-27' } as const;
    const result = await adapter.fetchClosingObservations({ instruments: [noBid, noAsk, mixed].map((instrumentKey) => ({ instrumentKey, span })) });
    expect(result.observations).toEqual([{ kind: 'Quote', instrumentKey: mixed, tradingDate: '2026-11-27', price: '0.15', observedAt: '2026-11-27T18:00:00.000Z' }]);
    expect(result.diagnostics).toEqual([
      { kind: 'NoQuote', instrumentKey: noBid },
      { kind: 'NoQuote', instrumentKey: noAsk },
      { kind: 'NoQuote', instrumentKey: mixed },
    ]);
  });

  it('should map a 404 no_data to an Unsupported diagnostic for that Instrument and keep the other Instruments observations', async () => {
    const { e, adapter } = await setup();
    e.state.setCandles('AAPL', [{ date: '2026-11-25', o: '355.2', h: '357', l: '354', c: '355.58', v: 100 }]);
    const span = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
    const result = await adapter.fetchClosingObservations({
      instruments: ['ZZZZ', 'AAPL', 'ZZZZ261231C00100000'].map((instrumentKey) => ({ instrumentKey, span })),
    });
    expect(result.observations).toEqual([{ kind: 'DailyBar', instrumentKey: 'AAPL', tradingDate: '2026-11-25', open: '355.2', high: '357', low: '354', close: '355.58' }]);
    expect(result.diagnostics).toEqual([
      { kind: 'Unsupported', instrumentKey: 'ZZZZ' },
      { kind: 'Unsupported', instrumentKey: 'ZZZZ261231C00100000' },
    ]);
  });

  it('should map a 429 to RateLimited, a 401 or 403 to Unauthorized, and a dropped connection or a 5xx to Unreachable, with no observation and no exception', async () => {
    const { e, adapter } = await setup();
    e.state.setCandles('AAPL', [{ date: '2026-11-25', o: '355.2', h: '357', l: '354', c: '355.58', v: 100 }]);
    e.state.setCandles('MSFT', [{ date: '2026-11-25', o: '420', h: '425', l: '419', c: '424', v: 100 }]);
    const span = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
    const both = { instruments: ['AAPL', 'MSFT'].map((instrumentKey) => ({ instrumentKey, span })) };

    // A rate limit or a refused key would fail every later request too: the run stops at the first.
    e.state.failPath('/v1/stocks/candles/', 429);
    expect(await adapter.fetchClosingObservations(both)).toEqual({ observations: [], diagnostics: [{ kind: 'RateLimited' }] });
    expect(e.calls).toHaveLength(1);
    e.state.failPath('/v1/stocks/candles/', 401);
    expect(await adapter.fetchClosingObservations(both)).toEqual({ observations: [], diagnostics: [{ kind: 'Unauthorized' }] });

    // A server error or a dropped connection fails that Instrument only.
    for (const failure of [500, 'drop'] as const) {
      e.state.failPath('/v1/stocks/candles/D/AAPL/', failure);
      const result = await adapter.fetchClosingObservations(both);
      expect(result.diagnostics).toEqual([{ kind: 'Unreachable', instrumentKey: 'AAPL' }]);
      expect(result.observations.map((o) => o.instrumentKey)).toEqual(['MSFT']);
    }

    const forbidden = createServer((_req, res) => {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
    await new Promise<void>((resolve) => forbidden.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = forbidden.address() as AddressInfo;
      const refused = marketdata.create({ readCredential: () => Promise.resolve(CANARY), baseUrl: 'http://127.0.0.1:' + port });
      expect(await refused.fetchClosingObservations(both)).toEqual({ observations: [], diagnostics: [{ kind: 'Unauthorized' }] });
    } finally {
      forbidden.closeAllConnections();
      forbidden.close();
    }
  });

  it('should split a request larger than its descriptor bounds into several and stop at maxRequestsPerRecovery with Partial', async () => {
    const { bounds } = marketdata.descriptor;
    expect(bounds).toEqual({ maxInstrumentsPerRequest: 1, maxInstrumentsPerLatestRequest: 100, maxSessionsPerRequest: 60, maxRequestsPerRecovery: 200 });
    const { e, adapter } = await setup();
    const bar = (date: string) => ({ date, o: '10', h: '11', l: '9', c: '10.5', v: 1 });
    const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86_400_000;

    // One Instrument's long span is cut into spans of at most the bound, side by side, none lost.
    e.state.setCandles('AAPL', [bar('2026-01-02'), bar('2026-03-05'), bar('2026-05-29')]);
    const long = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'AAPL', span: { kind: 'Closing', from: '2026-01-01', to: '2026-05-30' } }] });
    const ranges = e.calls.map((c) => [c.query.from!, c.query.to!] as const);
    // With no session calendar the cut is by weekdays: 108 weekdays make two spans of at most 60.
    const weekdays = (from: string, to: string) => Array.from({ length: day(to) - day(from) + 1 }, (_, i) => (day(from) + i + 4) % 7).filter((d) => d < 5).length;
    expect(ranges).toHaveLength(2);
    expect(ranges[0]![0]).toBe('2026-01-01');
    expect(ranges[1]![1]).toBe('2026-05-30');
    for (const [from, to] of ranges) expect(weekdays(from, to)).toBeLessThanOrEqual(bounds.maxSessionsPerRequest);
    for (let i = 1; i < ranges.length; i += 1) expect(day(ranges[i]![0]) - day(ranges[i - 1]![1])).toBe(1);
    expect(long.observations.map((o) => (o.kind === 'DailyBar' ? o.tradingDate : ''))).toEqual(['2026-01-02', '2026-03-05', '2026-05-29']);

    // One request an Instrument, and a recovery stops at its request limit and names what it left.
    e.calls.length = 0;
    const keys = Array.from({ length: bounds.maxRequestsPerRecovery + 1 }, (_, i) => 'S' + i);
    for (const key of keys) e.state.setCandles(key, [bar('2026-11-25')]);
    const span = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
    const many = await adapter.fetchClosingObservations({ instruments: keys.map((instrumentKey) => ({ instrumentKey, span })) });
    expect(e.calls).toHaveLength(bounds.maxRequestsPerRecovery);
    expect(many.observations).toHaveLength(bounds.maxRequestsPerRecovery);
    expect(many.diagnostics).toEqual([{ kind: 'Partial', instrumentKeys: ['S200'] }]);
  });

  it('should keep every adapter call to one request per Instrument when spans follow the descriptor bound', async () => {
    const { e } = await setup();
    const sessions = nyseSessionPolicy.sessionsBetween('2026-11-02', '2027-02-26');
    if (!sessions.ok) throw new Error('the calendar covers these dates');
    // 60 sessions from 2026-11-02 reach across Thanksgiving, Christmas and New Year's: more than 60 calendar days.
    const dates = sessions.value.slice(0, marketdata.descriptor.bounds.maxSessionsPerRequest).map((s) => s.date);
    const span = { kind: 'Closing', from: dates[0]!, to: dates.at(-1)! } as const;
    const adapter = marketdata.create({
      readCredential: () => Promise.resolve(CANARY),
      baseUrl: e.baseUrl,
      sessionsBetween: (from, to) => {
        const found = nyseSessionPolicy.sessionsBetween(from, to);
        return found.ok ? found.value.map((s) => s.date) : undefined;
      },
    });
    e.state.setCandles('AAPL', dates.map((date) => ({ date, o: '10', h: '11', l: '9', c: '10.5', v: 1 })));
    const result = await adapter.fetchClosingObservations({
      instruments: [
        { instrumentKey: 'AAPL', span },
        { instrumentKey: 'MSFT', span },
      ],
    });
    expect(e.calls.map((c) => c.path)).toEqual(['/v1/stocks/candles/D/AAPL/', '/v1/stocks/candles/D/MSFT/']);
    expect(result.observations.filter((o) => o.instrumentKey === 'AAPL')).toHaveLength(60);
  });

  it('should put nothing of the key or the URL query or the raw body into a diagnostic', async () => {
    // A provider that echoes the key, the query and a body of its own into every failure.
    let status = 500;
    const echoing = createServer((req, res) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ s: status === 404 ? 'no_data' : 'error', errmsg: 'echo ' + req.url + ' ' + req.headers.authorization, raw: 'RAW-BODY-MARKER' }));
    });
    await new Promise<void>((resolve) => echoing.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = echoing.address() as AddressInfo;
      const baseUrl = 'http://127.0.0.1:' + port;
      const adapter = marketdata.create({ readCredential: () => Promise.resolve(CANARY), baseUrl });
      const span = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
      const keys = ['AAPL', 'AAPL261231C00355000'];
      for (const code of [500, 404, 429, 401, 403, 400]) {
        status = code;
        const result = await adapter.fetchClosingObservations({ instruments: keys.map((instrumentKey) => ({ instrumentKey, span })) });
        const text = JSON.stringify(result);
        expect(result.diagnostics.length).toBeGreaterThan(0);
        for (const leak of [CANARY, 'RAW-BODY-MARKER', 'echo', 'from=', '127.0.0.1', 'http', '/v1/']) expect(text).not.toContain(leak);
        for (const diagnostic of result.diagnostics) {
          expect(Object.keys(diagnostic).every((k) => k === 'kind' || k === 'instrumentKey' || k === 'instrumentKeys')).toBe(true);
          if ('instrumentKey' in diagnostic) expect(keys).toContain(diagnostic.instrumentKey);
        }
      }
    } finally {
      echoing.closeAllConnections();
      echoing.close();
    }
  });

  it('should ask for the latest stock quotes in one bulk request and each option latest quote in one request a contract, each with its updated stamp', async () => {
    const { e, adapter } = await setup();
    const stamp = (iso: string) => Date.parse(iso) / 1000;
    // Outside the session the last trade and the mid differ (recorded 2026-11-28): the adapter reports the last trade.
    e.state.setLatestQuote('AAPL', { last: '358.54', bid: '359', ask: '359.52', updated: stamp('2026-11-27T21:59:59Z') });
    e.state.setLatestQuote('MSFT', { last: '424.1', bid: '424', ask: '424.4', updated: stamp('2026-11-28T15:30:00Z') });
    const call = 'AAPL261231C00355000';
    const put = 'MSFT261231P00400000';
    e.state.setOptionQuote(call, '2026-11-27', { bid: '12.2', ask: '12.4', last: '12.1', updated: stamp('2026-11-27T20:15:00Z') });
    e.state.setOptionQuote(put, '2026-11-27', { bid: '3.1', ask: '3.3', last: '3.05', updated: stamp('2026-11-27T20:16:00Z') });
    const latest = { kind: 'Latest' } as const;
    const result = await adapter.fetchClosingObservations({
      instruments: ['AAPL', call, 'MSFT', put, 'ZZZZ'].map((instrumentKey) => ({ instrumentKey, span: latest })),
    });
    expect(e.calls.map((c) => c.path + JSON.stringify(c.query))).toEqual([
      '/v1/stocks/quotes/{"symbols":"AAPL,MSFT,ZZZZ"}',
      '/v1/options/quotes/AAPL261231C00355000/{}',
      '/v1/options/quotes/MSFT261231P00400000/{}',
    ]);
    expect(e.calls.every((c) => c.bearer)).toBe(true);
    expect(result.observations).toEqual([
      { kind: 'Quote', instrumentKey: 'AAPL', tradingDate: '2026-11-27', price: '358.54', observedAt: '2026-11-27T21:59:59.000Z' },
      { kind: 'Quote', instrumentKey: 'MSFT', tradingDate: '2026-11-28', price: '424.1', observedAt: '2026-11-28T15:30:00.000Z' },
      { kind: 'Quote', instrumentKey: call, tradingDate: '2026-11-27', price: '12.3', observedAt: '2026-11-27T20:15:00.000Z' },
      { kind: 'Quote', instrumentKey: put, tradingDate: '2026-11-27', price: '3.2', observedAt: '2026-11-27T20:16:00.000Z' },
    ]);
    expect(result.diagnostics).toEqual([{ kind: 'Unsupported', instrumentKey: 'ZZZZ' }]);
  });

  it('should split a Latest stock request larger than its bound', async () => {
    const { e, adapter } = await setup();
    const bound = marketdata.descriptor.bounds.maxInstrumentsPerLatestRequest!;
    const keys = Array.from({ length: bound + 50 }, (_, i) => 'Q' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
    for (const key of keys) e.state.setLatestQuote(key, { last: '10.5', bid: '10', ask: '11', updated: Date.parse('2026-11-27T21:59:59Z') / 1000 });
    const result = await adapter.fetchClosingObservations({ instruments: keys.map((instrumentKey) => ({ instrumentKey, span: { kind: 'Latest' } as const })) });
    const sizes = e.calls.map((c) => (c.query.symbols ?? '').split(',').length);
    expect(sizes).toEqual([bound, 50]);
    expect(result.observations.map((o) => o.instrumentKey)).toEqual(keys);
    expect(result.diagnostics).toEqual([]);
  });

  it('should report Unreachable for the Instruments of a request whose body can not be read or parsed after a success status', async () => {
    // A provider that sends 200 or 203 headers and then a body that is cut short, or is not JSON.
    let mode: 'truncated' | 'html' = 'truncated';
    let status = 200;
    const broken = createServer((_req, res) => {
      if (mode === 'html') {
        res.writeHead(status, { 'Content-Type': 'text/html' });
        res.end('<html>oops</html>');
        return;
      }
      res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': '500' });
      res.write('{"s":"ok","t":[17');
      setTimeout(() => res.destroy(), 20);
    });
    await new Promise<void>((resolve) => broken.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = broken.address() as AddressInfo;
      const adapter = marketdata.create({ readCredential: () => Promise.resolve(CANARY), baseUrl: 'http://127.0.0.1:' + port });
      const closing = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
      const latest = { kind: 'Latest' } as const;
      for (const m of ['truncated', 'html'] as const) {
        for (const code of [200, 203]) {
          mode = m;
          status = code;
          const candles = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'AAPL', span: closing }] });
          expect(candles).toEqual({ observations: [], diagnostics: [{ kind: 'Unreachable', instrumentKey: 'AAPL' }] });
          const bulk = await adapter.fetchClosingObservations({ instruments: ['AAPL', 'MSFT'].map((instrumentKey) => ({ instrumentKey, span: latest })) });
          expect(bulk).toEqual({
            observations: [],
            diagnostics: [
              { kind: 'Unreachable', instrumentKey: 'AAPL' },
              { kind: 'Unreachable', instrumentKey: 'MSFT' },
            ],
          });
        }
      }
    } finally {
      broken.closeAllConnections();
      broken.close();
    }
  });
  it('should report Unreachable for a request whose body has the wrong shape or an impossible time stamp, and keep the other Instruments observations, with no exception', async () => {
    const stamp = Date.parse('2026-11-25T05:00:00Z') / 1000;
    const good = { s: 'ok', t: [stamp], o: [1.5], h: [2.5], l: [1], c: [2] };
    const bodies: Record<string, unknown>[] = [
      { s: 'ok', t: [1e20], o: [1], h: [1], l: [1], c: [1] },
      { s: 'ok', t: 'x', o: 1, h: 1, l: 1, c: 1 },
      { s: 'ok', t: [stamp, stamp], o: [1], h: [1], l: [1], c: [1] },
      { s: 'ok' },
    ];
    let bad: unknown = bodies[0];
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify((req.url ?? '').includes('/AAPL/') ? good : bad));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const adapter = marketdata.create({ readCredential: () => Promise.resolve(CANARY), baseUrl: 'http://127.0.0.1:' + port });
      const closing = { kind: 'Closing', from: '2026-11-25', to: '2026-11-25' } as const;
      for (bad of bodies) {
        const result = await adapter.fetchClosingObservations({
          instruments: [
            { instrumentKey: 'MSFT', span: closing },
            { instrumentKey: 'AAPL', span: closing },
          ],
        });
        expect(result.observations).toEqual([{ kind: 'DailyBar', instrumentKey: 'AAPL', tradingDate: '2026-11-25', open: '1.5', high: '2.5', low: '1', close: '2' }]);
        expect(result.diagnostics).toEqual([{ kind: 'Unreachable', instrumentKey: 'MSFT' }]);
      }
      // The latest quotes and an option's quotes: an impossible stamp is Unreachable too, and no exception.
      bad = { s: 'ok', symbol: ['MSFT'], last: [1], updated: [1e20] };
      const latest = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: 'MSFT', span: { kind: 'Latest' } }] });
      expect(latest).toEqual({ observations: [], diagnostics: [{ kind: 'Unreachable', instrumentKey: 'MSFT' }] });
      bad = { s: 'ok', mid: [1], bid: [1], ask: [1], updated: [1e20] };
      const option = 'MSFT261231C00400000';
      const quotes = await adapter.fetchClosingObservations({ instruments: [{ instrumentKey: option, span: closing }] });
      expect(quotes).toEqual({ observations: [], diagnostics: [{ kind: 'Unreachable', instrumentKey: option }] });
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
