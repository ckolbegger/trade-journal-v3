// The conformance harness of the Marketdata.app adapter (D11 T11.5): its provider double is the emulator (T11.3). Test
// only: nothing but tests/conformance/pricing-provider.test.ts imports it, by glob.
import { startEmulator } from '../../../../tests/support/marketdata-emulator/server.ts';
import type { ConformanceHarness, World } from '../../../../tests/conformance/pricing-provider.ts';
import { descriptor } from './index.ts';

// A canary: it appears in no real account, so any leak of it is the adapter's.
const KEY = 'canary-key-7f3a91c2e8d4';
const days = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000) + 1;

export const harness: ConformanceHarness = {
  providerId: descriptor.providerId,
  async start() {
    const e = await startEmulator({ token: KEY });
    return {
      baseUrl: e.baseUrl,
      key: KEY,
      script(world: World) {
        for (const s of world.stocks) {
          e.state.setCandles(s.key, s.bars.map((b) => ({ date: b.date, o: b.open, h: b.high, l: b.low, c: b.close, v: 100 })));
          if (s.latest) e.state.setLatestQuote(s.key, { last: s.latest.price, bid: s.latest.price, ask: s.latest.price, updated: Date.parse(s.latest.observedAt) / 1000 });
        }
        for (const o of world.options) {
          for (const q of o.quotes) e.state.setOptionQuote(o.key, q.date, { bid: q.price, ask: q.price, mid: q.price, last: q.price, updated: Date.parse(q.observedAt) / 1000 });
        }
      },
      failNext(instrumentKey, kind) {
        const prefix = (instrumentKey.length > 6 ? '/v1/options/quotes/' : '/v1/stocks/candles/D/') + instrumentKey + '/';
        e.state.failPath(prefix, { RateLimited: 429, Unauthorized: 401, Unreachable: 'drop' }[kind] as 429 | 401 | 'drop');
      },
      requests: () =>
        e.calls.map((c) => ({
          instruments: c.path === '/v1/stocks/quotes/' ? (c.query.symbols ?? '').split(',').length : 1,
          days: c.query.from && c.query.to ? days(c.query.from, c.query.to) : 1,
        })),
      urls: () => e.rawUrls,
      close: () => e.close(),
    };
  },
};
