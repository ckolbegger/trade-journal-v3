// I11.13 Rebuilding derived state with provider Marks and Bars (AC-REBUILD-001), through the real facade with the emulator as the provider: after the
// private indexes are dropped and rebuilt from the stored records, the frames, series, Open list, Trade Details, Review and the provider
// configuration are the same, and the observation records (fetched Marks, Bars, an override and a resolved acknowledgment) are untouched.
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import { rebuildPrivateState } from '../../../src/persistence/index.ts';
import { readIndex } from '../d1/support.ts';
import { liveOf } from '../d8/support.ts';
import { confirmOption, OC_PC1, planStock, record, recordOption, XYZ_CALL } from '../d7/support.ts';
import { candle, closeWorlds, dumpAll, enableProvider, launchWith, observationsOf, seededWorld, track, type World } from './support.ts';

afterEach(closeWorlds);

const CALL = instrumentKey(XYZ_CALL);
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';
// Wednesday noon in New York: Monday's and Tuesday's sessions are completed, and the Review Date is Tuesday.
const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
const CLOSE = { [MONDAY]: '2026-10-12T20:00:00Z', [TUESDAY]: '2026-10-13T20:00:00Z' } as const;
const INSTRUMENTS = ['ABC', 'XYZ', CALL];
const epoch = (instant: string) => Date.parse(instant) / 1000;

// Stock Trades on XYZ and ABC and a Long Call on XYZ, all entered Monday.
const book = () =>
  seededWorld(WEDNESDAY_NOON, async (app) => {
    const xyz = await planStock(app, 'XYZ', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
    await record(app, xyz, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    const abc = await planStock(app, 'ABC', '30.00', '28.00', '36.00', '100', '2026-10-12T13:00:00Z');
    await record(app, abc, { quantity: '100', price: '30.00', economicTime: '2026-10-12T14:00:00Z' });
    const call = (await confirmOption(app, 'O-C')).receipt.tradeId;
    await recordOption(app, call, 'Buy', OC_PC1);
    return { xyz, abc, call };
  });

// What the Workspace holds once the provider has been asked: fetched Marks and Bars on every key, ABC's acknowledgment resolved by the Mark
// that follows it, and XYZ's Monday fetched Mark overridden by hand.
async function fill(w: World): Promise<void> {
  await enableProvider(w.app);
  const acknowledged = await w.app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: 'ABC', tradingDate: TUESDAY, reason: 'No quote seen', expectedResolutionRevision: 'None' });
  if (acknowledged.kind !== 'Saved') throw new Error(`AssertUnavailable: ${acknowledged.kind}`);
  w.emulator.state.setCandles('XYZ', [candle(MONDAY, '52.00', '51.00', '53.50', '50.25'), candle(TUESDAY, '53.00', '52.50', '54.10', '52.20')]);
  w.emulator.state.setCandles('ABC', [candle(MONDAY, '31.00'), candle(TUESDAY, '32.00')]);
  for (const date of [MONDAY, TUESDAY] as const) w.emulator.state.setOptionQuote(CALL, date, { bid: '2.00', ask: '2.20', mid: '2.13', last: '2.05', updated: epoch(CLOSE[date]) });
  const recovered = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: TUESDAY }, instruments: INSTRUMENTS.map((key) => ({ instrumentKey: key, earliestExposure: '2026-10-12T14:00:00Z' })) });
  if (recovered.kind !== 'Recovered' || recovered.diagnostics.length > 0) throw new Error(`recover: ${JSON.stringify(recovered)}`);
  const monday = (await w.app.MarketData.query({ kind: 'ReadSeries', context: { kind: 'Review', reviewDate: TUESDAY }, instrumentKey: 'XYZ', from: MONDAY, to: MONDAY }));
  if (monday.kind !== 'Series' || monday.points[0]?.kind !== 'Available') throw new Error('no fetched Monday Mark');
  const overridden = await w.app.MarketData.save({ intention: 'OverrideManualValuation', instrumentKey: 'XYZ', tradingDate: MONDAY, price: '51.50', expectedResolutionRevision: monday.points[0].resolutionRevision });
  if (overridden.kind !== 'Saved') throw new Error(`OverrideManualValuation: ${JSON.stringify(overridden)}`);
}

// The completed sessions of one Instrument up to the Review Date, Tuesday.
async function seriesTo(app: Application, key: string) {
  const result = await app.MarketData.query({ kind: 'ReadSeries', context: { kind: 'Review', reviewDate: TUESDAY }, instrumentKey: key, from: MONDAY, to: TUESDAY });
  if (result.kind !== 'Series') throw new Error(`ReadSeries: ${result.kind}`);
  return result.points;
}

// The Open list, every Trade's Detail, the Review, the frames and series of every Instrument, and the provider configuration.
async function views(app: Application, trades: readonly string[]) {
  const list = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  const details = [];
  for (const tradeId of trades) details.push(await app.TradeViewsAndReporting.getTradeDetail({ tradeId }));
  const review = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: WEDNESDAY_NOON });
  const frames = await app.MarketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: TUESDAY }, instruments: INSTRUMENTS });
  const series = [];
  for (const key of INSTRUMENTS) series.push(await seriesTo(app, key));
  // Both sides of the equality must be successful, populated results, or identical failures would pass it.
  if (list.kind !== 'Ready') throw new Error(`browseTrades: ${list.kind}`);
  expect(list.view.items).toHaveLength(trades.length);
  for (const detail of details) expect(detail.kind).toBe('Ready');
  expect(details).toHaveLength(trades.length);
  expect(review.kind).toBe('Ready');
  if (frames.kind !== 'Frames') throw new Error(`ResolveFrames: ${frames.kind}`);
  expect(frames.frames).toHaveLength(INSTRUMENTS.length);
  return { list, details, review, frames, series, configuration: await app.MarketData.getProviderConfiguration() };
}

// Raw damage with no application open: drops the observations store's private index, so a rebuild that does nothing cannot pass.
async function dropObservationIndex(factory: IDBFactory, databaseName: string): Promise<void> {
  const current = await new Promise<number>((resolve, reject) => {
    const open = factory.open(databaseName);
    open.onsuccess = () => {
      const { version } = open.result;
      open.result.close();
      resolve(version);
    };
    open.onerror = () => reject(open.error ?? new Error('open failed'));
  });
  await new Promise<void>((resolve, reject) => {
    const open = factory.open(databaseName, current + 1);
    open.onupgradeneeded = () => open.transaction!.objectStore('observations').deleteIndex('byInstrumentDate');
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
    open.onerror = () => reject(open.error ?? new Error('damage failed'));
  });
}

const indexNames = (factory: IDBFactory, databaseName: string) =>
  new Promise<string[]>((resolve, reject) => {
    const open = factory.open(databaseName);
    open.onsuccess = () => {
      const names = [...open.result.transaction('observations').objectStore('observations').indexNames];
      open.result.close();
      resolve(names);
    };
    open.onerror = () => reject(open.error ?? new Error('open failed'));
  });

describe('I11.13 Rebuild equivalence with provider Marks and Bars', () => {
  it('should give equal frames, series, lists, Details and Review, and equal observation records, after the private indexes are rebuilt', async () => {
    const w = await book();
    await fill(w);
    const trades = Object.values(w.seeded);
    const before = await views(w.app, trades);
    const dumpBefore = await dumpAll(w.d.factory);
    const databaseName = liveOf(dumpBefore);
    const observationsBefore = await observationsOf(w.d.factory);
    const indexBefore = await readIndex(w.d.factory, databaseName, 'observations', 'byInstrumentDate');

    // The Workspace holds what the rebuild must carry: provider Marks with Bars, an override, a resolved acknowledgment, a provider configuration.
    const sources = observationsBefore.flatMap((r) => r.marks.map((m) => (m.source as { kind?: string; provider?: string }).provider ?? (m.source as { kind?: string }).kind));
    expect(sources).toContain('marketdata-app');
    expect(observationsBefore.filter((r) => r.bars.length > 0).length).toBeGreaterThanOrEqual(4);
    expect(observationsBefore.some((r) => r.marks.some((m) => m.intention === 'ManualOverride'))).toBe(true);
    expect(observationsBefore.find((r) => r.instrumentKey === 'ABC' && r.tradingDate === TUESDAY)).toMatchObject({ acknowledgments: [expect.anything()] as unknown, marks: [expect.anything()] as unknown });
    expect(indexBefore).toHaveLength(observationsBefore.length);
    expect(before.configuration).toMatchObject({ state: 'Enabled' });
    expect(before.series.flat().filter((p) => p.kind === 'Available' && p.bar !== undefined).length).toBeGreaterThanOrEqual(4);

    w.app.persistence.close();
    await dropObservationIndex(w.d.factory, databaseName);
    expect(await indexNames(w.d.factory, databaseName)).not.toContain('byInstrumentDate');
    await rebuildPrivateState(w.d.factory, databaseName);
    expect(await indexNames(w.d.factory, databaseName)).toContain('byInstrumentDate');
    const app = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));

    expect(await views(app, trades)).toEqual(before);
    expect(await readIndex(w.d.factory, databaseName, 'observations', 'byInstrumentDate')).toEqual(indexBefore);
    expect(await observationsOf(w.d.factory)).toEqual(observationsBefore);
    const dumpAfter = await dumpAll(w.d.factory);
    expect(dumpAfter[databaseName]!['providerConfig']).toEqual(dumpBefore[databaseName]!['providerConfig']);
    expect(dumpAfter[databaseName]!['providerConfig']!.length).toBeGreaterThan(0);
  }, 120_000);
});
