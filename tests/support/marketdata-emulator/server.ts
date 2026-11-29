// The Marketdata.app emulator (T11.3, A338): a Node HTTP server on an operating-system-assigned port, never 5175 and
// never a fixed port. Disclosed test infrastructure (decision 15); see README.md for what it does and does not copy.
import { createServer, type Server } from 'node:http';
import { EmulatorState, nyMidnightEpoch } from './state.ts';

export interface EmulatorCall {
  readonly method: string;
  readonly path: string;
  // The query without a token parameter: a token is never logged.
  readonly query: Record<string, string>;
  // Whether an Authorization: Bearer header came; its value is never kept.
  readonly bearer: boolean;
}

export interface Emulator {
  readonly baseUrl: string;
  readonly server: Server;
  readonly state: EmulatorState;
  readonly calls: EmulatorCall[];
  // The calls that got past any scripted failure and the token check (an answer, data or none).
  readonly answered: EmulatorCall[];
  // The raw request URL of each call, token included: only for a test to check a key never travels in a URL.
  readonly rawUrls: string[];
  close(): Promise<void>;
}

const num = (s: string) => Number(s);
const round = (x: number, places: number) => Number((x + 1e-9).toFixed(places));

export async function startEmulator(options: { token?: string } = {}): Promise<Emulator> {
  const state = new EmulatorState();
  const calls: EmulatorCall[] = [];
  const answered: EmulatorCall[] = [];
  const rawUrls: string[] = [];

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://emulator');
    const query = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'token'));
    const auth = req.headers.authorization ?? '';
    const bearer = /^Bearer \S+/.test(auth);
    rawUrls.push(req.url ?? '/');
    calls.push({ method: req.method ?? 'GET', path: url.pathname, query, bearer });

    const cors = { 'Access-Control-Allow-Origin': '*' };
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (req.method === 'OPTIONS') {
      const asked = req.headers['access-control-request-headers'];
      res.writeHead(200, {
        ...cors,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': ['authorization', 'content-type', asked].filter(Boolean).join(', '),
        'Access-Control-Max-Age': '3600',
      });
      res.end();
      return;
    }

    const failure = state.takeFailure(url.pathname);
    if (failure === 'drop') {
      req.socket.destroy();
      return;
    }
    if (failure === 429) return send(429, { s: 'error', errmsg: 'Credit limit exceeded for your current plan window.' });
    if (failure === 401) return send(401, { s: 'error', errmsg: 'The token supplied with the request is missing, invalid, or cannot be used.' });
    if (failure === 500) return send(500, { s: 'error', errmsg: 'Internal server error.' });
    if (options.token !== undefined && auth !== 'Bearer ' + options.token) {
      return send(401, { s: 'error', errmsg: 'The token supplied with the request is missing, invalid, or cannot be used.' });
    }

    answered.push(calls[calls.length - 1]!);
    const ok = (body: Record<string, unknown>) => send(state.successStatus, { s: 'ok', ...body });
    const noData = () => send(404, { s: 'no_data', nextTime: null, prevTime: null });
    const inRange = (date: string) => date >= (query.from ?? '0000-01-01') && date <= (query.to ?? '9999-12-31');

    const symbolOf = (encoded: string) => {
      try {
        return decodeURIComponent(encoded);
      } catch {
        return undefined;
      }
    };
    const badSymbol = () => send(400, { s: 'error', errmsg: 'Malformed percent-encoding in the symbol.' });

    const candles = /^\/v1\/stocks\/candles\/D\/([^/]+)\/$/.exec(url.pathname);
    if (candles) {
      const symbol = symbolOf(candles[1]!);
      if (symbol === undefined) return badSymbol();
      const rows = (state.candles.get(symbol) ?? []).filter((r) => inRange(r.date));
      if (rows.length === 0) return noData();
      return ok({
        t: rows.map((r) => nyMidnightEpoch(r.date)),
        o: rows.map((r) => num(r.o)),
        h: rows.map((r) => num(r.h)),
        l: rows.map((r) => num(r.l)),
        c: rows.map((r) => num(r.c)),
        v: rows.map((r) => r.v),
      });
    }

    const optionQuotes = /^\/v1\/options\/quotes\/([^/]+)\/$/.exec(url.pathname);
    if (optionQuotes) {
      const symbol = symbolOf(optionQuotes[1]!);
      if (symbol === undefined) return badSymbol();
      const byDate = [...(state.optionQuotes.get(symbol) ?? [])].sort(([a], [b]) => a.localeCompare(b));
      const ranged = query.from || query.to ? byDate.filter(([d]) => inRange(d)) : byDate.slice(-1);
      const rows = query.date ? byDate.filter(([d]) => d === query.date) : ranged;
      if (rows.length === 0) return noData();
      return ok({
        optionSymbol: rows.map(() => symbol),
        bid: rows.map(([, r]) => num(r.bid)),
        bidSize: rows.map(() => 10),
        mid: rows.map(([, r]) => round(r.mid !== undefined ? num(r.mid) : (num(r.bid) + num(r.ask)) / 2, 2)),
        ask: rows.map(([, r]) => num(r.ask)),
        askSize: rows.map(() => 10),
        last: rows.map(([, r]) => num(r.last)),
        openInterest: rows.map(() => 100),
        volume: rows.map(() => 10),
        updated: rows.map(([, r]) => r.updated),
      });
    }

    if (url.pathname === '/v1/stocks/quotes/') {
      const symbols = (query.symbols ?? '').split(',').filter((s) => state.latestQuotes.has(s));
      if (symbols.length === 0) return noData();
      const rows = symbols.map((s) => state.latestQuotes.get(s)!);
      return ok({
        symbol: symbols,
        ask: rows.map((r) => num(r.ask)),
        askSize: rows.map(() => 1),
        bid: rows.map((r) => num(r.bid)),
        bidSize: rows.map(() => 1),
        mid: rows.map((r) => round(r.mid !== undefined ? num(r.mid) : (num(r.bid) + num(r.ask)) / 2, 4)),
        last: rows.map((r) => num(r.last)),
        change: rows.map(() => 0),
        changepct: rows.map(() => 0),
        volume: rows.map(() => 1000),
        updated: rows.map((r) => r.updated),
      });
    }

    send(404, { s: 'error', errmsg: 'Not found.' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The emulator has no port');
  return {
    baseUrl: 'http://127.0.0.1:' + address.port,
    server,
    state,
    calls,
    answered,
    rawUrls,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
