// npm run smoke:provider (D11 T11.19): one live run of the Marketdata.app adapter against the real provider, by hand.
// Named in no suite and no CI: it spends provider credits. It reads MARKETDATA_TOKEN from the environment only
// (the npm script loads .env.local with Node's --env-file-if-exists) and prints statuses, counts, prices and dates,
// each masked as evidence/D11/provider-check.md's recording script does.
import { create, descriptor } from '../src/adapters/pricing/marketdata-app/index.ts';
import { nyseSessionPolicy } from '../src/domain/session-policy/index.ts';

const token = process.env.MARKETDATA_TOKEN?.trim();
const mask = (text: unknown): string => (token ? String(text).split(token).join('<token>') : String(text));
const print = (line: string): void => console.log(mask(line));

if (!token) {
  print('skipped: no MARKETDATA_TOKEN in the environment');
  process.exit(0);
}

// A liquid stock, and a long-dated AAPL call that the 2026-11-28 recording found (the OCC key the adapter takes as it is).
const STOCK = 'AAPL';
const OPTION = 'AAPL261231C00355000';

const latest = nyseSessionPolicy.latestCompleted(new Date().toISOString());
if (!latest.ok) {
  print('skipped: the session calendar does not cover today');
  process.exit(0);
}
const date = latest.value.date;
print(`latest completed session: ${date}`);

const adapter = create({
  readCredential: () => Promise.resolve(token),
  baseUrl: descriptor.baseUrl,
  sessionsBetween: (from, to) => {
    const sessions = nyseSessionPolicy.sessionsBetween(from, to);
    return sessions.ok ? sessions.value.map((session) => session.date) : undefined;
  },
});
const { observations, diagnostics } = await adapter.fetchClosingObservations({
  instruments: [STOCK, OPTION].map((instrumentKey) => ({ instrumentKey, span: { kind: 'Closing' as const, from: date, to: date } })),
});

print(`observations: ${observations.length}, diagnostics: ${diagnostics.length}`);
for (const o of observations) {
  print(
    o.kind === 'DailyBar'
      ? `DailyBar ${o.instrumentKey} ${o.tradingDate} open ${o.open} high ${o.high} low ${o.low} close ${o.close}`
      : `Quote ${o.instrumentKey} ${o.tradingDate} price ${o.price} observedAt ${o.observedAt}`,
  );
}
for (const d of diagnostics) print(`diagnostic ${d.kind}${'instrumentKey' in d ? ' ' + d.instrumentKey : ''}`);
const bar = observations.some((o) => o.kind === 'DailyBar' && o.instrumentKey === STOCK && o.tradingDate === date);
const quote = observations.some((o) => o.kind === 'Quote' && o.instrumentKey === OPTION && o.tradingDate === date);
print(`stock Daily Bar for ${date}: ${bar ? 'yes' : 'no'}; option closing quote for ${date}: ${quote ? 'yes' : 'no'}`);
process.exit(bar && quote ? 0 : 1);
