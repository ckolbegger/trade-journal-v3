// T11.3 The Marketdata.app emulator: drives it over real HTTP, as the adapter and the browser will.
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startEmulator, type Emulator } from './server.ts';
import { nyMidnightEpoch } from './state.ts';

let emulator: Emulator | undefined;
afterEach(async () => {
  await emulator?.close();
  emulator = undefined;
});

const AAPL_CALL = 'AAPL261231C00355000';
const bearer = { Authorization: 'Bearer secret-token-value' };

async function start() {
  emulator = await startEmulator();
  return emulator;
}
async function get(e: Emulator, path: string, headers: Record<string, string> = bearer) {
  const res = await fetch(e.baseUrl + path, { headers });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
const epoch = (iso: string) => Date.parse(iso) / 1000;

describe('T11.3 The Marketdata.app emulator', () => {
  it('should listen on an operating-system-assigned port and never on 5175', async () => {
    const e = await start();
    const address = e.server.address() as AddressInfo;
    expect(address.port).toBeGreaterThan(0);
    expect(address.port).not.toBe(5175);
    expect(e.baseUrl).toBe('http://127.0.0.1:' + address.port);
    const other = await startEmulator();
    expect((other.server.address() as AddressInfo).port).not.toBe(address.port);
    await other.close();
  });

  it('should answer the CORS preflight with any origin and authorization among the allowed headers', async () => {
    const e = await start();
    const res = await fetch(e.baseUrl + '/v1/stocks/quotes/?symbols=AAPL', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5175', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('authorization');
    const ok = await fetch(e.baseUrl + '/v1/stocks/quotes/?symbols=AAPL', { headers: { Origin: 'http://localhost:5175' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('should serve daily candles as column arrays with t at New York midnight, status 203', async () => {
    const e = await start();
    e.state.setCandles('AAPL', [
      { date: '2026-11-25', o: '354.1', h: '356', l: '353.9', c: '355.58', v: 100 },
      { date: '2026-11-27', o: '358.21', h: '359.5', l: '355.64', c: '358.54', v: 200 },
      { date: '2026-11-23', o: '350', h: '351', l: '345.4422', c: '350.5', v: 50 },
    ]);
    const { status, body } = await get(e, '/v1/stocks/candles/D/AAPL/?from=2026-11-24&to=2026-11-27');
    expect(status).toBe(203);
    expect(body).toEqual({
      s: 'ok',
      t: [epoch('2026-11-25T05:00:00Z'), epoch('2026-11-27T05:00:00Z')],
      o: [354.1, 358.21],
      h: [356, 359.5],
      l: [353.9, 355.64],
      c: [355.58, 358.54],
      v: [100, 200],
    });
    expect(nyMidnightEpoch('2026-07-01')).toBe(epoch('2026-07-01T04:00:00Z'));
    const all = await get(e, '/v1/stocks/candles/D/AAPL/?from=2026-11-01&to=2026-11-30');
    expect((all.body.l as number[])[0]).toBe(345.4422);
  });

  it('should answer 200 instead of 203 when scripted so', async () => {
    const e = await start();
    e.state.successStatus = 200;
    e.state.setCandles('AAPL', [{ date: '2026-11-27', o: '1', h: '2', l: '1', c: '2', v: 1 }]);
    expect((await get(e, '/v1/stocks/candles/D/AAPL/?from=2026-11-27&to=2026-11-27')).status).toBe(200);
  });

  it('should answer 404 no_data with nextTime and prevTime when nothing matches', async () => {
    const e = await start();
    e.state.setCandles('AAPL', [{ date: '2026-11-27', o: '1', h: '2', l: '1', c: '2', v: 1 }]);
    const none = await get(e, '/v1/stocks/candles/D/AAPL/?from=2026-01-05&to=2026-01-09');
    expect(none.status).toBe(404);
    expect(Object.keys(none.body).sort()).toEqual(['nextTime', 'prevTime', 's']);
    expect(none.body.s).toBe('no_data');
    expect((await get(e, '/v1/stocks/candles/D/ZZZZ/?from=2026-11-27&to=2026-11-27')).status).toBe(404);
    expect((await get(e, '/v1/options/quotes/' + AAPL_CALL + '/?date=2026-11-27')).body.s).toBe('no_data');
    expect((await get(e, '/v1/stocks/quotes/?symbols=ZZZZ')).status).toBe(404);
  });

  it('should serve a ranged option quote as one row a session stamped at the close, with mid rounded to cents', async () => {
    const e = await start();
    const close = epoch('2026-11-25T21:00:00Z');
    const early = epoch('2026-11-27T18:00:00Z');
    e.state.setOptionQuote(AAPL_CALL, '2026-11-25', { bid: '10.9', ask: '11.65', last: '11.95', updated: close });
    e.state.setOptionQuote(AAPL_CALL, '2026-11-27', { bid: '12.25', ask: '12.3', mid: '12.275', last: '12.2', updated: early });
    const ranged = await get(e, '/v1/options/quotes/' + AAPL_CALL + '/?from=2026-11-19&to=2026-11-27');
    expect(ranged.status).toBe(203);
    expect(ranged.body).toMatchObject({ s: 'ok', optionSymbol: [AAPL_CALL, AAPL_CALL], updated: [close, early], bid: [10.9, 12.25], ask: [11.65, 12.3], mid: [11.28, 12.28], last: [11.95, 12.2] });
    const one = await get(e, '/v1/options/quotes/' + AAPL_CALL + '/?date=2026-11-27');
    expect(one.body).toMatchObject({ s: 'ok', updated: [early], bid: [12.25] });
  });

  it('should send no bid as bid 0 with mid half the ask', async () => {
    const e = await start();
    const sym = 'AAPL261204C00400000';
    e.state.setOptionQuote(sym, '2026-11-27', { bid: '0', ask: '0.04', last: '0.02', updated: epoch('2026-11-27T18:00:00Z') });
    const { body } = await get(e, '/v1/options/quotes/' + sym + '/?date=2026-11-27');
    expect(body).toMatchObject({ bid: [0], ask: [0.04], mid: [0.02] });
  });

  it('should serve the bulk stock quote with its recorded keys, each an array, for the known symbols', async () => {
    const e = await start();
    const updated = epoch('2026-11-27T21:59:59Z');
    e.state.setLatestQuote('AAPL', { last: '358.54', bid: '359.1', ask: '359.42', updated });
    e.state.setLatestQuote('MSFT', { last: '400', bid: '399', ask: '401', updated });
    const { status, body } = await get(e, '/v1/stocks/quotes/?symbols=AAPL,MSFT,ZZZZ');
    expect(status).toBe(203);
    expect(Object.keys(body).sort()).toEqual(['ask', 'askSize', 'bid', 'bidSize', 'change', 'changepct', 'last', 'mid', 's', 'symbol', 'updated', 'volume']);
    expect(body).toMatchObject({ s: 'ok', symbol: ['AAPL', 'MSFT'], last: [358.54, 400], mid: [359.26, 400], updated: [updated, updated] });
  });

  it('should answer 429 with the docs message, 401 and a dropped connection, once each when scripted', async () => {
    const e = await start();
    e.state.setCandles('AAPL', [{ date: '2026-11-27', o: '1', h: '2', l: '1', c: '2', v: 1 }]);
    const path = '/v1/stocks/candles/D/AAPL/?from=2026-11-27&to=2026-11-27';
    e.state.failPath('/v1/stocks/candles', 429);
    e.state.failPath('/v1/stocks/candles', 401);
    e.state.failPath('/v1/stocks/candles', 'drop');
    const limited = await get(e, path);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ s: 'error', errmsg: 'Credit limit exceeded for your current plan window.' });
    const denied = await get(e, path);
    expect(denied.status).toBe(401);
    expect(denied.body.s).toBe('error');
    await expect(fetch(e.baseUrl + path, { headers: bearer })).rejects.toThrow();
    expect((await get(e, path)).status).toBe(203);
  });

  it('should answer 401 for a missing or wrong token when a token is required', async () => {
    emulator = await startEmulator({ token: 'right' });
    const path = '/v1/stocks/quotes/?symbols=AAPL';
    expect((await get(emulator, path, {})).status).toBe(401);
    expect((await get(emulator, path, { Authorization: 'Bearer wrong' })).status).toBe(401);
    emulator.state.setLatestQuote('AAPL', { last: '1', bid: '1', ask: '1', updated: 1 });
    expect((await get(emulator, path, { Authorization: 'Bearer right' })).status).toBe(203);
  });

  it('should log each request with its path, query and whether a bearer header came, never the token', async () => {
    const e = await start();
    await get(e, '/v1/stocks/candles/D/AAPL/?from=2026-11-24&to=2026-11-27');
    await get(e, '/v1/stocks/quotes/?symbols=AAPL&token=query-secret', {});
    expect(e.calls).toEqual([
      { method: 'GET', path: '/v1/stocks/candles/D/AAPL/', query: { from: '2026-11-24', to: '2026-11-27' }, bearer: true },
      { method: 'GET', path: '/v1/stocks/quotes/', query: { symbols: 'AAPL' }, bearer: false },
    ]);
    expect(JSON.stringify(e.calls)).not.toContain('secret');
  });

  it('should answer 400 for a symbol path with malformed percent-encoding, on the candles and the option quotes routes', async () => {
    const e = await start();
    for (const path of ['/v1/stocks/candles/D/%ZZ/', '/v1/options/quotes/%ZZ/']) {
      const { status, body } = await get(e, path);
      expect(status).toBe(400);
      expect(body.s).toBe('error');
    }
    expect(e.calls.map((c) => c.path)).toEqual(['/v1/stocks/candles/D/%ZZ/', '/v1/options/quotes/%ZZ/']);
  });
});
