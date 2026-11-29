// I11.9 The request pins D11 moves or keeps (plan section 1.6: R1, R2 and R3), counted with the disclosed request counter on the real facade,
// with the emulator as the provider. R1: the Review's open reads the provider configuration once and, with a provider configured, recovers once
// in one snapshot and one commit, nothing per Trade. R2: recover reads one snapshot, plus one configuration read. R3: SaveReviewMarks stays one
// snapshot and one commit with an override entry (AC-PERF-001).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { planStock, record } from '../d7/support.ts';
import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
import { candle, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';

afterEach(closeWorlds);

const book = (symbols: readonly string[]) =>
  seededWorld(TUESDAY_NOON, async (app) => {
    for (const symbol of symbols) {
      const tradeId = await planStock(app, symbol, '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
      await record(app, tradeId, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    }
  });

const openOf = (app: Application) => countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON }), { transactions: true });
const on = (requests: readonly CountedRequest[], store: string, method?: string) => requests.filter((r) => r.store === store && (method === undefined || r.method === method));
const transactions = (requests: readonly CountedRequest[]) => requests.filter((r) => r.on === 'transaction');
const commits = (requests: readonly CountedRequest[]) => transactions(requests).filter((r) => r.method === 'readwrite' && r.store.split(',').includes('observations'));
const CONFIG_READ = { on: 'store', store: 'providerConfig', method: 'getAll' };

// A provider with a candle for every Instrument, so the open recovers and commits.
async function withCandles(symbols: readonly string[]) {
  const w = await book(symbols);
  await enableProvider(w.app);
  for (const symbol of new Set(symbols)) w.emulator.state.setCandles(symbol, [candle(REVIEW_DATE, '52.00')]);
  return w;
}

describe('I11.9 The request pins of recovery (section 1.6: R1, R2, R3)', () => {
  it('R1 should read the configuration once and recover nothing in an open with no provider configured, whatever the number of Trades', { timeout: 120_000 }, async () => {
    const two = await openOf((await book(['ABC', 'DEF'])).app);
    const four = await openOf((await book(['ABC', 'ABC', 'DEF', 'DEF'])).app);

    if (two.result.kind !== 'Ready' || four.result.kind !== 'Ready') throw new Error('open: not Ready');
    expect(on(two.requests, 'providerConfig')).toEqual([CONFIG_READ]);
    // Nothing is written, and no key is read: no provider, no recovery.
    expect(transactions(two.requests).filter((r) => r.method === 'readwrite')).toEqual([]);
    expect(on(two.requests, 'credentials')).toEqual([]);
    expect(four.requests).toEqual(two.requests);
  });

  it('R1 should recover once in one snapshot and one commit with a provider configured, nothing per Trade and one read per Instrument', { timeout: 120_000 }, async () => {
    const two = await openOf((await withCandles(['ABC', 'DEF'])).app);
    const four = await openOf((await withCandles(['ABC', 'ABC', 'DEF', 'DEF'])).app);
    const three = await openOf((await withCandles(['ABC', 'DEF', 'GHI'])).app);

    for (const opened of [two, four, three]) if (opened.result.kind !== 'Ready') throw new Error('open: not Ready');
    // Nothing per Trade: two Trades on two Instruments and four Trades on the same two issue the same requests.
    expect(four.requests).toEqual(two.requests);
    // One commit, one put an Instrument (the Mark and its Bar are one record), however many Trades hold it.
    expect(commits(two.requests)).toEqual([{ on: 'transaction', store: 'meta,observations', method: 'readwrite' }]);
    expect(on(two.requests, 'observations', 'put')).toHaveLength(2);
    expect(commits(three.requests)).toHaveLength(1);
    expect(on(three.requests, 'observations', 'put')).toHaveLength(3);
    // One range read an Instrument for the Review's own valuation: a third Instrument adds exactly one.
    expect(on(three.requests, 'observations', 'openCursor')).toHaveLength(on(two.requests, 'observations', 'openCursor').length + 1);
    // The configuration is read by the open, by recovery's snapshot and by its reread after the fetch (D11 T11.13's recorded deviation from R1's single read).
    expect(on(two.requests, 'providerConfig')).toEqual([CONFIG_READ, CONFIG_READ, CONFIG_READ]);
    expect(on(three.requests, 'providerConfig')).toHaveLength(3);
  });

  it('R2 should read recover in one snapshot with one configuration read, and write nothing, with no provider', { timeout: 120_000 }, async () => {
    const { app } = await book(['ABC', 'DEF']);
    const instruments = ['ABC', 'DEF'].map((instrumentKey) => ({ instrumentKey, earliestExposure: '2026-10-12T14:00:00Z' }));

    const recovered = await countRequests(() => app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments }), { transactions: true });

    expect(recovered.result).toMatchObject({ kind: 'Recovered', diagnostics: [{ kind: 'NotConfigured' }] });
    expect(transactions(recovered.requests)).toEqual([{ on: 'transaction', store: 'meta,observations,providerConfig', method: 'readonly' }]);
    expect(on(recovered.requests, 'providerConfig')).toEqual([CONFIG_READ]);
  });

  it('R2 should keep recover to one configuration read per snapshot and one commit with a provider configured', { timeout: 120_000 }, async () => {
    const { app } = await withCandles(['ABC', 'DEF']);
    const instruments = ['ABC', 'DEF'].map((instrumentKey) => ({ instrumentKey, earliestExposure: '2026-10-12T14:00:00Z' }));

    const recovered = await countRequests(() => app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments }), { transactions: true });

    expect(recovered.result).toMatchObject({ kind: 'Recovered', diagnostics: [] });
    // The first snapshot and the reread after the fetch each read the configuration once; one commit saves both Instruments.
    expect(on(recovered.requests, 'providerConfig')).toEqual([CONFIG_READ, CONFIG_READ]);
    expect(transactions(recovered.requests).filter((r) => r.store.split(',').includes('providerConfig'))).toHaveLength(2);
    expect(commits(recovered.requests)).toEqual([{ on: 'transaction', store: 'meta,observations', method: 'readwrite' }]);
    expect(on(recovered.requests, 'observations', 'put')).toHaveLength(2);
  });

  it('R3 should save a page of Marks in one snapshot and one commit with an override entry, whatever the number of entries', { timeout: 120_000 }, async () => {
    const save = async (overrides: readonly string[]) => {
      const { app } = await withCandles(['ABC', 'DEF']);
      const opened = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
      if (opened.kind !== 'Ready') throw new Error('open: not Ready');
      const entries = overrides.map((instrumentKey) => ({ key: { instrumentKey, tradingDate: REVIEW_DATE }, expectedRevision: 1, intention: { kind: 'OverrideManualValuation' as const, price: '60.00' } }));
      return countRequests(() => app.DailyReview.save({ kind: 'SaveReviewMarks', reviewDate: opened.reviewDate, binding: opened.binding, entries }), { transactions: true });
    };

    const one = await save(['ABC']);
    const two = await save(['ABC', 'DEF']);

    expect(one.result).toMatchObject({ kind: 'MarksSaved' });
    expect(two.result).toMatchObject({ kind: 'MarksSaved' });
    expect(on(two.requests, 'observations', 'put')).toHaveLength(2);
    expect(on(one.requests, 'observations', 'put')).toHaveLength(1);
    // The transactions are the same for one entry and for two, and exactly one of them writes the observations.
    expect(transactions(two.requests)).toEqual(transactions(one.requests));
    // Absolute: the save's own work is one snapshot of the observations and one commit; only the commit and the open's diagnostics write.
    const all = transactions(two.requests);
    const commit = all.findIndex((r) => r.method === 'readwrite' && r.store.split(',').includes('observations'));
    expect(all.slice(0, commit + 1).filter((r) => r.store.split(',').includes('observations'))).toEqual([
      { on: 'transaction', store: 'meta,observations', method: 'readonly' },
      { on: 'transaction', store: 'meta,observations', method: 'readwrite' },
    ]);
    expect(all.filter((r) => r.method === 'readwrite').map((r) => r.store)).toEqual(['diagnostics', 'meta,observations']);
    expect(commits(two.requests)).toHaveLength(1);
  });
});
