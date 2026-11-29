# Marketdata.app emulator (T11.3, A338)

Disclosed test infrastructure (decision 15; the planning protocol, Phase 3). A Node HTTP server that speaks the
provider's HTTP so the adapter (T11.4), the integration suite and, through the faults-build hook (P188), the browser
suite never call the real provider. Start it with `startEmulator()` from `server.ts`; it listens on an
operating-system-assigned port (`listen(0)`), never 5175 and never a fixed port, and returns `baseUrl`, `state` (script it),
`calls` (the request log) and `close()`.

## What it emulates, and from what

Sourced from the recorded responses in `evidence/D11/provider-check.md` (2026-11-26 and 2026-11-28) and the public docs.

- CORS preflight (`OPTIONS`): 200, `Access-Control-Allow-Origin: *`, `authorization` among the allowed headers (recorded).
- `GET /v1/stocks/candles/D/{symbol}/?from&to`: keys `s, t, o, h, l, c, v` as column arrays; `t` is the trading date's New York midnight in epoch seconds (recorded).
- `GET /v1/options/quotes/{optionSymbol}/` with `date`, or `from` and `to` (one row per scripted session, stamped with the scripted `updated`), or neither (the latest scripted row). Columns: `optionSymbol, bid, bidSize, mid, ask, askSize, last, openInterest, volume, updated`. `mid` is rounded to two decimals; with bid 0 it is ask / 2 (recorded).
- `GET /v1/stocks/quotes/?symbols=A,B` (bulk): keys `s, symbol, ask, askSize, bid, bidSize, mid, last, change, changepct, volume, updated`, each an array; unknown symbols are left out.
- Success is status 203 (recorded); a test may script 200. Nothing matching: 404 `{s:'no_data', nextTime, prevTime}` (recorded shape; the two times are null here).
- Scripted failures, once each, by path prefix: 429, 401, 500, or a dropped connection. A token, when required (`startEmulator({token})`), must come as `Authorization: Bearer <token>`, else 401.
- Call log: method, path, query (without any `token` parameter) and whether a Bearer header came. The token's value is never logged. `rawUrls` is a separate list of each raw request URL, token included, only so a test can check a key never travels in a URL.

## What it does not emulate, or only guesses

- The 429 and 401 bodies. The public docs name the status and meaning ("Credit limit exceeded for your current plan window", "The token supplied with the request is missing, invalid, or cannot be used") but publish no body. The emulator sends `{s:'error', errmsg:<that meaning>}`, a guess. The adapter must classify by status only.
- The rest of the option quote columns (greeks, underlying, strike, and so on), the chain endpoint, credit counting, plan limits (402 for Free), rate limiting, and the real provider's date logic: it serves exactly what a test scripted.
- A candle fetched during a session (not recorded; A332 refuses it by the clock anyway).
- `nextTime` and `prevTime` carry the neighbouring data's times in the real 404; here they are null.
- Price precision: prices are served as JSON numbers, as the provider does, from decimal strings a test gives.
