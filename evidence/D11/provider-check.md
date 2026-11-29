# D11 provider check (decision 15)

Run 2026-11-26 (evening, ET) by the main session at the user's request, before D11's breakdown. Headless Chromium (Playwright 1.63.0) on a page served at `http://localhost:5175`; the token was read from `.env.local` (`MARKETDATA_TOKEN`, git-ignored) and never printed or stored elsewhere. The script is under "Script" below (run from a scratch folder; it reads the repository's `.env.local`).

**Result: pass, on the Starter plan.** Marketdata.app is callable straight from the browser with its token in the `Authorization: Bearer` header, and it gives end-of-day option closes for the session just ended and stock Daily Bars.

| Check | Result |
|---|---|
| CORS preflight (`Origin: http://localhost:5175`, header `authorization`) | 200; `Access-Control-Allow-Origin: *`; allowed headers include `authorization` |
| Stock quote from the browser, token in the header | 203, `s: ok` |
| Stock quote, token in the query string | 203, `s: ok` (not needed) |
| Stock Daily Bars, AAPL, 2026-11-18 to 2026-11-25 (`/v1/stocks/candles/D/`) | 203, six sessions with open, high, low, close; Nov 25 close 355.58 |
| Option chain (`/v1/options/chain/`) | 203, `s: ok` |
| Option end of day, AAPL Dec 24 2026 $355 call, 2026-11-25 (`/v1/options/quotes/…?date=`) | 203: bid 10.25, ask 11.65, mid 10.95, last 11.15; `updated` 2026-11-25 16:00 ET |

**Plan matters.** On the Free plan the same option request for 2026-11-25 was refused (402, "Your plan can only access fully-closed sessions; the latest available is 2026-11-24."): Free's option data rolls to a session only at 9:30 ET the next trading day, and it allows 100 requests a day. The user bought the Starter plan on 2026-11-26 (options 15 minutes delayed, 10,000 requests a day), and the request then succeeded.

**For D11's breakdown:**
- Treat status 203 (cached or delayed) as success.
- With Starter's 15-minute delay, the session's option close should be available from about 16:15 ET (an inference from the plan's wording, not stated by the provider).
- Which option figure becomes the Mark (mid or last) is a D11 decision; a thinly traded contract's last trade can be stale.
- Real-time data is for non-professional subscribers only; the plan's terms for professionals were not checked.

## Script

```js
import http from 'node:http';
import fs from 'node:fs';
import { chromium } from '../../node_modules/playwright/index.mjs';
const env = fs.readFileSync('./.env.local','utf8');
const token = (env.match(/^MARKETDATA_TOKEN=(.*)$/m)||[])[1]?.trim().replace(/^['"]|['"]$/g,'');
if (!token) { console.log(JSON.stringify({error:'no MARKETDATA_TOKEN in .env.local'})); process.exit(0); }
const mask = s => String(s).split(token).join('<token>');
const srv = http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end('<!doctype html><title>cors</title>');}).listen(5175,'127.0.0.1');
const out = {};
// Raw preflight (no token), as the browser would send it
try {
  const pf = await fetch('https://api.marketdata.app/v1/stocks/quotes/AAPL/', {method:'OPTIONS', headers:{Origin:'http://localhost:5175','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}});
  out.preflight = {status: pf.status, allowOrigin: pf.headers.get('access-control-allow-origin'), allowHeaders: pf.headers.get('access-control-allow-headers'), allowMethods: pf.headers.get('access-control-allow-methods')};
} catch(e) { out.preflight = {error: String(e)}; }
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:5175/');
const res = await page.evaluate(async (token) => {
  const B = 'https://api.marketdata.app/v1';
  const call = async (path, mode) => {
    const url = B + path + (mode==='query' ? (path.includes('?')?'&':'?') + 'token=' + encodeURIComponent(token) : '');
    try {
      const r = await fetch(url, mode==='header' ? {headers:{Authorization:'Bearer '+token}} : {});
      const body = await r.json().catch(()=>null);
      return {ok:true, status:r.status, body};
    } catch(e) { return {ok:false, error:String(e)}; }
  };
  const o = {};
  o.quoteHeader = await call('/stocks/quotes/AAPL/', 'header');
  o.quoteQuery = await call('/stocks/quotes/AAPL/', 'query');
  const mode = o.quoteHeader.ok && o.quoteHeader.status < 300 ? 'header' : 'query';
  o.mode = mode;
  o.candles = await call('/stocks/candles/D/AAPL/?from=2026-11-18&to=2026-11-25', mode);
  o.chain = await call('/options/chain/AAPL/?dte=30&strikeLimit=2&side=call', mode);
  const sym = o.chain.body?.optionSymbol?.[0];
  o.optionSymbol = sym;
  if (sym) o.optionEod = await call('/options/quotes/' + sym + '/?date=2026-11-25', mode);
  return o;
}, token);
await browser.close(); srv.close();
const brief = r => !r ? null : r.ok ? {status:r.status, s:r.body?.s, errmsg:r.body?.errmsg, keys: r.body? Object.keys(r.body):null} : {blocked:r.error};
out.quoteWithHeader = brief(res.quoteHeader);
out.quoteWithQueryToken = brief(res.quoteQuery);
out.modeUsed = res.mode;
out.candles = {...brief(res.candles), days: res.candles.body?.t?.map(t=>new Date(t*1000).toISOString().slice(0,10)), close: res.candles.body?.c, high: res.candles.body?.h, low: res.candles.body?.l};
out.chain = {...brief(res.chain), count: res.chain.body?.optionSymbol?.length};
out.optionSymbol = res.optionSymbol;
out.optionEod = res.optionEod && {...brief(res.optionEod), last: res.optionEod.body?.last, bid: res.optionEod.body?.bid, ask: res.optionEod.body?.ask, mid: res.optionEod.body?.mid, updated: res.optionEod.body?.updated?.map(t=>new Date(t*1000).toISOString())};
out.stockQuote = res.quoteHeader.body && {last: res.quoteHeader.body.last, updated: res.quoteHeader.body.updated?.map(t=>new Date(t*1000).toISOString())};
console.log(mask(JSON.stringify(out, null, 1)));
```

## Recording of 2026-11-28 (T11.2.5)

Run 2026-11-28, 20:49 to 20:50 ET (a Saturday; the latest session was Friday 2026-11-27, an early close at 13:00 ET), by the main session, at the user's decision (decision 145): the recording runs at once from completed sessions, and the timed fetches at 16:20 and 16:35 are dropped. Plain Node `fetch` from a scratch script (no browser, no port), token from `.env.local` in the `Authorization: Bearer` header, masked in all output; the script is under "Recording script" below. Every success was status 203.

| A345 point | Request | What came back | Answer |
|---|---|---|---|
| 1. `/v1/options/quotes/` with `from` and `to` returns one row a session | `AAPL261231C00355000`, `from=2026-11-19&to=2026-11-27` | 6 rows, one per session (Nov 19, 20, 23, 24, 25, 27; none for Thanksgiving, Nov 26). Column arrays as in the chain: `updated`, `bid`, `ask`, `mid`, `last`, and the rest. `updated` is the session's close: 16:00 ET each day, 13:00 ET on the early close. Mids 9.3, 7.85, 9.23, 10.93, 11.95, 12.27 | **Holds.** A ranged request gives one closing row a session, stamped at the close (an early close's own time). The ranged `mid` is rounded to two decimals (12.27 where the chain shows 12.275) |
| 2. The session's option quotes are in by 16:30 ET | not recorded | — | **Dropped** by decision 145: the Review asks again for any missing Mark each time it opens (W159), so the time the quotes arrive changes nothing built |
| 3. What `updated` and `mid` show for a contract with no quote at the bell | `AAPL261204C00400000` (Dec 4 $400 call, volume 0), `?date=2026-11-27`; and the Dec 4 call chain | bid **0**, ask 0.04, mid **0.02**, last 0.02, `updated` 13:00 ET (the close). In the Dec 4 chain every far out-of-the-money call ($390 to $410 and up) has bid 0 and a mid of half the ask | **Differs in form from A329's wording, not in outcome.** The provider never omits `mid`: with no bid it sends bid 0 and mid = ask / 2. Under U7 ("with no bid or no ask, no Mark is saved"), the adapter treats a bid or ask of 0 (or absent) as no bid or no ask, returns no observation and a `NoQuote` diagnostic, whatever `mid` says |
| 4. How a daily candle fetched during the session looks | not recorded (no session open) | — | **Optional** by decision 145: A332 already refuses a candle until its session has completed by the clock, whatever it looks like. A fetch during any session may be added here later; it blocks nothing |

Other shapes the emulator follows:
- **Daily candles** (`/v1/stocks/candles/D/AAPL/?from=2026-11-19&to=2026-11-27`): keys `s, t, o, h, l, c, v`; `t` is the trading date's midnight in New York as epoch seconds (2026-11-27T05:00:00Z), no time of day. Six sessions, Nov 27's bar o 358.21, h 359.5, l 355.64, c 358.54. Prices can carry four decimals (l 345.4422 on Nov 23).
- **Bulk stock quote** (`/v1/stocks/quotes/?symbols=AAPL`): keys `s, symbol, ask, askSize, bid, bidSize, mid, last, change, changepct, volume, updated`, each an array. On the weekend: last 358.54 (Friday's close), mid 359.26, `updated` 16:59:59 ET Friday (after hours). For a Provisional Price, T11.24 picks `last` or `mid`; they differ outside the session.
- **No data** (an option chain filtered to a strike that doesn't exist): status 404, body keys `s` (`no_data`), `nextTime`, `prevTime`.
- **Chain** (`/v1/options/chain/AAPL/`): same columns as the quote, `updated` 13:00 ET Friday for every contract.

### Recording script

```js
// T11.2.5: live recording of Marketdata.app responses (A345). Reads MARKETDATA_TOKEN from the
// repository's .env.local itself and masks it in everything it prints. Plain Node fetch, no port.
// Usage: node record.mjs <repo> <step> [args]   steps: week | quote-at | candle-today | thin
import fs from 'node:fs';
const [repo, step, ...args] = process.argv.slice(2);
const env = fs.readFileSync(repo + '/.env.local', 'utf8');
const token = (env.match(/^MARKETDATA_TOKEN=(.*)$/m) || [])[1]?.trim().replace(/^['"]|['"]$/g, '');
if (!token) { console.log(JSON.stringify({ error: 'no MARKETDATA_TOKEN in .env.local' })); process.exit(0); }
const mask = (s) => String(s).split(token).join('<token>');
const B = 'https://api.marketdata.app/v1';
const iso = (t) => (t == null ? t : new Date(t * 1000).toISOString());
const et = (t) => (t == null ? t : new Date(t * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', hour12: false }));
async function call(path) {
  try {
    const r = await fetch(B + path, { headers: { Authorization: 'Bearer ' + token } });
    const text = await r.text();
    let body = null; try { body = JSON.parse(text); } catch {}
    return { status: r.status, body, rawLen: text.length };
  } catch (e) { return { error: String(e.message || e) }; }
}
const shape = (r) => r.body ? { status: r.status, s: r.body.s, errmsg: r.body.errmsg, keys: Object.keys(r.body) } : r;
const out = { step, at: new Date().toISOString(), atET: new Date().toLocaleString('en-US', { timeZone: 'America/New_York', hour12: false }) };
if (step === 'week') {
  const [stock, option, from, to] = args;
  const c = await call(`/stocks/candles/D/${stock}/?from=${from}&to=${to}`);
  out.candles = { ...shape(c), t: c.body?.t?.map(iso), tET: c.body?.t?.map(et), o: c.body?.o, h: c.body?.h, l: c.body?.l, c: c.body?.c, v: c.body?.v };
  const q = await call(`/options/quotes/${option}/?from=${from}&to=${to}`);
  out.optionRange = { ...shape(q), rows: q.body?.updated?.length, updated: q.body?.updated?.map(iso), updatedET: q.body?.updated?.map(et), bid: q.body?.bid, ask: q.body?.ask, mid: q.body?.mid, last: q.body?.last };
} else if (step === 'quote-at') {
  const [option, date] = args;
  const q = await call(`/options/quotes/${option}/${date ? '?date=' + date : ''}`);
  out.quote = { ...shape(q), updated: q.body?.updated?.map(iso), updatedET: q.body?.updated?.map(et), bid: q.body?.bid, ask: q.body?.ask, mid: q.body?.mid, last: q.body?.last };
} else if (step === 'candle-today') {
  const [stock, from, to] = args;
  const c = await call(`/stocks/candles/D/${stock}/?from=${from}&to=${to}`);
  out.candles = { ...shape(c), t: c.body?.t?.map(iso), tET: c.body?.t?.map(et), o: c.body?.o, h: c.body?.h, l: c.body?.l, c: c.body?.c };
  const sq = await call(`/stocks/quotes/?symbols=${stock}`);
  out.bulkQuote = { ...shape(sq), symbol: sq.body?.symbol, last: sq.body?.last, mid: sq.body?.mid, updated: sq.body?.updated?.map(iso), updatedET: sq.body?.updated?.map(et) };
} else if (step === 'chain') {
  const [underlying, extra] = args;
  const c = await call(`/options/chain/${underlying}/?${extra || 'dte=30&strikeLimit=2&side=call'}`);
  out.chain = { ...shape(c), optionSymbol: c.body?.optionSymbol, bid: c.body?.bid, ask: c.body?.ask, mid: c.body?.mid, volume: c.body?.volume, openInterest: c.body?.openInterest, updated: c.body?.updated?.map(et) };
}
console.log(mask(JSON.stringify(out, null, 1)));
```

Run as `node record.mjs <repo> chain AAPL '<query>'`, `… week AAPL AAPL261231C00355000 2026-11-19 2026-11-27`, `… quote-at AAPL261204C00400000 2026-11-27` and `… candle-today AAPL 2026-11-27 2026-11-28`.
