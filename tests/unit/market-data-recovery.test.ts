import fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createMarketData } from '../../src/market-data/market-data';
import { createMarketDataAppProvider } from '../../src/market-data/marketdata-app-provider';
import { CURRENT_SCHEMA_VERSION, createPersistenceSeam } from '../../src/persistence/idb';
import { createLocalSecretStore } from '../../src/persistence/local-secrets';
import { createManualClock } from '../../src/shared/clock';
import { ExactNumber, fromDecimalString } from '../../src/shared/exact-number';
import { startLocalPricingServer, type LocalPricingServerHandle } from '../helpers/local-pricing-server';
import { snapshotAllStores } from '../helpers/store-snapshot';

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

describe('MarketData.recover bounded automated recovery & sticky precedence (D10-06)', () => {
  let server: LocalPricingServerHandle;

  beforeAll(async () => {
    server = await startLocalPricingServer({ expectedApiKey: 'md-rec-key' });
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clearFixtures();
    server.setExpectedApiKey('md-rec-key');
  });

  async function createHarness(options?: { enableProvider?: boolean }) {
    const idb = new IDBFactory();
    let writable = true;
    const writeGate = {
      checkWritable: () =>
        writable
          ? ({ writable: true } as const)
          : ({
              writable: false,
              reason: 'RecoveryOnly',
              failedChecks: ['service_worker_control'],
            } as const),
    };
    const persistence = createPersistenceSeam({ indexedDB: idb, writeGate });
    const localSecrets = createLocalSecretStore({ indexedDB: idb, writeGate });
    const clock = createManualClock('2026-11-30T22:00:00.000Z');
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const marketData = createMarketData({
      persistence,
      clock,
      localSecrets,
      pricingProviders: { marketdata_app: provider },
    });

    await persistence.runWriteTransaction(['workspace_meta'], (tx) => {
      tx.put('workspace_meta', {
        key: 'singleton',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 1,
        initializedAt: '2026-11-20T00:00:00.000Z',
        updatedAt: '2026-11-20T00:00:00.000Z',
      });
    });

    if (options?.enableProvider !== false) {
      await marketData.configureProvider({
        kind: 'EnableMarketDataApp',
        apiKey: 'md-rec-key',
      });
    }

    return {
      persistence,
      localSecrets,
      clock,
      marketData,
      setWritable: (v: boolean) => {
        writable = v;
      },
    };
  }

  it('recovers missing multi-day Stock OHLC Bars and Option Marks, seeding Stock Marks from Bar close in one transaction', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-25'), nyCloseEpochSec('2026-11-27'), nyCloseEpochSec('2026-11-30')],
      o: [143.1, 145.5, 148.0],
      h: [145.9, 147.8, 151.2],
      l: [142.8, 145.0, 147.4],
      c: [144.8, 146.2, 150.4],
    });
    server.setOptionQuotes('NVDA261218C00145000', {
      updated: [nyCloseEpochSec('2026-11-27'), nyCloseEpochSec('2026-11-30')],
      bid: [7.0, 8.2],
      ask: [7.2, 8.5],
      mid: [7.1, 8.35],
    });

    const res = await h.marketData.recover({
      reviewDate: '2026-11-30',
      instruments: [
        { symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-25' },
        {
          symbol: 'NVDA261218C00145000',
          instrumentKind: 'Option',
          earliestRelevantDate: '2026-11-27',
        },
      ],
    });

    expect(res.status).toBe('Recovered');
    expect(res.diagnostics).toEqual([]);
    expect(res.recoveredBarsCount).toBe(3);
    expect(res.recoveredMarksCount).toBe(5);
    expect(res.bySymbol.NVDA?.todayMark?.source).toBe('Provider');
    expect(res.bySymbol.NVDA?.todayMark?.price).toEqual({ num: '752', den: '5' }); // 150.4
    expect(res.bySymbol.NVDA261218C00145000?.todayMark?.price).toEqual({ num: '167', den: '20' }); // 8.35
    expect(res.barsBySymbol.get('NVDA')?.map((b) => b.sessionDate)).toEqual([
      '2026-11-25',
      '2026-11-27',
      '2026-11-30',
    ]);

    // Subsequent gap-only recover makes zero HTTP requests because no gaps remain
    server.requests.length = 0;
    const second = await h.marketData.recover({
      reviewDate: '2026-11-30',
      instruments: [
        { symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-25' },
        {
          symbol: 'NVDA261218C00145000',
          instrumentKind: 'Option',
          earliestRelevantDate: '2026-11-27',
        },
      ],
    });
    expect(server.requests).toHaveLength(0);
    expect(second.recoveredMarksCount).toBe(0);
    expect(second.recoveredBarsCount).toBe(0);
    expect(second.snapshotId).toBe(res.snapshotId);
  });

  it('keeps Manual Marks sticky across subsequent provider refreshes while refreshing Daily Bars independently (AC-MARK-002)', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145.5],
      h: [147.8],
      l: [145.0],
      c: [146.2],
    });

    await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });

    // Trader overrides Provider Mark manually
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-27',
      price: '146.50',
      intent: 'Override',
    });

    // Later refresh returns different close & updated Daily Bar
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145.5],
      h: [149.0],
      l: [145.0],
      c: [146.0],
    });
    const afterRefresh = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
      forceRefresh: true,
    });

    expect(afterRefresh.bySymbol.NVDA?.todayMark?.source).toBe('Manual');
    expect(afterRefresh.bySymbol.NVDA?.todayMark?.price).toEqual({ num: '293', den: '2' }); // 146.50 preserved
    const obs = await h.marketData.inspectObservations({ symbol: 'NVDA', sessionDate: '2026-11-27' });
    // Only rev 1 (Provider) and rev 2 (Manual Override); no rev 3 written
    expect(obs.marks.map((m) => ({ rev: m.revision, source: m.source, eff: m.effective }))).toEqual([
      { rev: 1, source: 'Provider', eff: false },
      { rev: 2, source: 'Manual', eff: true },
    ]);
    // Daily Bar updated independently to rev 2 with high 149.00
    expect(obs.bars.map((b) => ({ rev: b.revision, eff: b.effective, high: b.high }))).toEqual([
      { rev: 1, eff: false, high: { num: '739', den: '5' } },
      { rev: 2, eff: true, high: { num: '149', den: '1' } },
    ]);
  });

  it('supersedes AcknowledgedUnavailable cleanly when provider returns a Mark while preserving ack history (AC-MARK-003)', async () => {
    const h = await createHarness();
    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: 'NVDA',
      sessionDate: '2026-11-27',
      reason: 'Late feed',
    });

    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145],
      h: [147],
      l: [144],
      c: [146.25],
    });
    const res = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });

    expect(res.bySymbol.NVDA?.todayMark?.source).toBe('Provider');
    expect(res.bySymbol.NVDA?.todayAcknowledgment).toBeNull();
    const obs = await h.marketData.inspectObservations({ symbol: 'NVDA', sessionDate: '2026-11-27' });
    expect(obs.acknowledgments[0]?.status).toBe('Superseded');
  });

  it('returns NotConfigured when provider is Disabled and makes zero HTTP requests', async () => {
    const hDisabled = await createHarness({ enableProvider: false });
    const before = await snapshotAllStores(hDisabled.persistence);
    const notConf = await hDisabled.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });
    expect(notConf.status).toBe('NotConfigured');
    expect(server.requests).toHaveLength(0);
    expect(await snapshotAllStores(hDisabled.persistence)).toEqual(before);
  });

  it('returns NeedsSetup with zero HTTP requests when local API key is absent', async () => {
    const hNeeds = await createHarness({ enableProvider: true });
    await hNeeds.localSecrets.deleteSecret('marketdata_app');
    const before = await snapshotAllStores(hNeeds.persistence);
    const needsSetup = await hNeeds.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });
    expect(needsSetup.status).toBe('NeedsSetup');
    expect(server.requests).toHaveLength(0);
    expect(await snapshotAllStores(hNeeds.persistence)).toEqual(before);
  });

  it('emits zero redundant revisions when forceRefresh receives identical upstream data', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145],
      h: [147],
      l: [144],
      c: [146.2],
    });
    const first = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });
    const noop = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
      forceRefresh: true,
    });
    expect(noop.recoveredMarksCount).toBe(0);
    expect(noop.recoveredBarsCount).toBe(0);
    expect(noop.snapshotId).toBe(first.snapshotId);
  });

  it('never auto-saves a $0.00 Option mark and emits NoBidAskQuote when Option quote is 0/0', async () => {
    const h = await createHarness();
    server.setOptionQuotes('NVDA261218C00150000', {
      updated: [nyCloseEpochSec('2026-11-27')],
      bid: [0],
      ask: [0],
      mid: [0],
      last: [1.2],
    });
    const before = await snapshotAllStores(h.persistence);
    const res = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [
        {
          symbol: 'NVDA261218C00150000',
          instrumentKind: 'Option',
          earliestRelevantDate: '2026-11-27',
        },
      ],
    });
    expect(res.status).toBe('Recovered');
    expect(res.recoveredMarksCount).toBe(0);
    expect(res.diagnostics).toMatchObject([
      { symbol: 'NVDA261218C00150000', code: 'NoBidAskQuote' },
    ]);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('never persists a non-positive Option mark emitted by a provider adapter into market_marks', async () => {
    const h = await createHarness();
    const guardMarketData = createMarketData({
      persistence: h.persistence,
      clock: createManualClock('2026-11-30T22:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: {
        marketdata_app: {
          providerId: 'marketdata_app',
          async testConnection() {
            return { ok: true };
          },
          async fetchClosingObservations() {
            return {
              bars: [],
              optionMarks: [
                {
                  symbol: 'NVDA261218C00150000',
                  sessionDate: '2026-11-27',
                  price: '0',
                  observedAt: '2026-11-27T20:30:00.000Z',
                },
              ],
              diagnostics: [],
            };
          },
        },
      },
    });
    const before = await snapshotAllStores(h.persistence);
    const res = await guardMarketData.recover({
      reviewDate: '2026-11-27',
      instruments: [
        {
          symbol: 'NVDA261218C00150000',
          instrumentKind: 'Option',
          earliestRelevantDate: '2026-11-27',
        },
      ],
    });
    expect(res.status).toBe('Recovered');
    expect(res.recoveredMarksCount).toBe(0);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('commits valid sibling symbols on partial failure (AC-MARK-005) without writing failed Acknowledgments', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [145],
      h: [148],
      l: [144],
      c: [146.2],
    });
    server.setStockCandles('AAPL', { statusCode: 500, body: { s: 'error' } });

    const partial = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [
        { symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' },
        { symbol: 'AAPL', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' },
      ],
    });

    expect(partial.status).toBe('Recovered');
    expect(partial.bySymbol.NVDA?.todayMark?.price).toEqual(ExactNumber.toJSON(fromDecimalString('146.2')));
    expect(partial.bySymbol.AAPL?.todayMark).toBeNull();
    expect(partial.diagnostics).toMatchObject([{ code: 'UpstreamError', symbol: 'AAPL' }]);
    const aaplObs = await h.marketData.inspectObservations({ symbol: 'AAPL', sessionDate: '2026-11-27' });
    expect(aaplObs.marks).toEqual([]);
    expect(aaplObs.acknowledgments).toEqual([]);
  });

  it('aborts MarketData.recover cleanly with SkippedReadOnly and zero store writes under RecoveryOnly', async () => {
    const h = await createHarness();
    h.setWritable(false);
    const beforeReadOnly = await snapshotAllStores(h.persistence);
    server.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-27')],
      o: [220],
      h: [222],
      l: [219],
      c: [221],
    });
    const readOnly = await h.marketData.recover({
      reviewDate: '2026-11-27',
      instruments: [{ symbol: 'AAPL', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
    });
    expect(readOnly.status).toBe('SkippedReadOnly');
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeReadOnly);
  });

  it('never overwrites an effective Manual Mark across arbitrary sequences of Manual saves and Provider recoveries (AC-MARK-002)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.oneof(
            fc.record({ op: fc.constant('manual' as const), cents: fc.integer({ min: 1000, max: 30000 }) }),
            fc.record({ op: fc.constant('recover' as const), cents: fc.integer({ min: 1000, max: 30000 }) }),
            fc.record({ op: fc.constant('ack' as const) }),
          ),
          { minLength: 1, maxLength: 8 },
        ),
        async (ops) => {
          server.clearFixtures();
          const h = await createHarness();
          let manualLockedCents: number | null = null;
          for (const step of ops) {
            if (step.op === 'manual') {
              await h.marketData.save({
                kind: 'SaveManualMark',
                symbol: 'NVDA',
                sessionDate: '2026-11-27',
                price: (step.cents / 100).toFixed(2),
                intent: 'Override',
              });
              manualLockedCents = step.cents;
            } else if (step.op === 'ack') {
              await h.marketData.save({
                kind: 'AssertUnavailable',
                symbol: 'NVDA',
                sessionDate: '2026-11-27',
              });
            } else {
              const p = Number((step.cents / 100).toFixed(2));
              server.setStockCandles('NVDA', {
                t: [nyCloseEpochSec('2026-11-27')],
                o: [p],
                h: [p + 1],
                l: [Math.max(0.01, p - 1)],
                c: [p],
              });
              await h.marketData.recover({
                reviewDate: '2026-11-27',
                instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-27' }],
                forceRefresh: true,
              });
            }
          }

          if (manualLockedCents !== null) {
            const frames = await h.marketData.resolveFrames({
              symbols: ['NVDA'],
              expectedSessionDate: '2026-11-27',
            });
            const m = frames.bySymbol.NVDA?.todayMark;
            expect(m?.source).toBe('Manual');
            expect(m?.price).toEqual(
              ExactNumber.toJSON(fromDecimalString((manualLockedCents / 100).toFixed(2))),
            );
          }
        },
      ),
      { numRuns: 10 },
    );
  });

  it('rejects inverted, out-of-range, non-positive, and invalid-date OHLC bars in recover() without writing market_bars or derived market_marks', async () => {
    const h = await createHarness();
    const guardMarketData = createMarketData({
      persistence: h.persistence,
      clock: createManualClock('2026-11-30T22:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: {
        marketdata_app: {
          providerId: 'marketdata_app',
          async testConnection() {
            return { ok: true };
          },
          async fetchClosingObservations() {
            return {
              bars: [
                // Inverted high < low
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-25',
                  open: '140.00',
                  high: '138.00',
                  low: '141.00',
                  close: '139.00',
                },
                // Close above high
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-27',
                  open: '145.00',
                  high: '146.00',
                  low: '144.00',
                  close: '148.00',
                },
                // Invalid weekend date (Saturday)
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-28',
                  open: '145.00',
                  high: '146.00',
                  low: '144.00',
                  close: '145.50',
                },
                // Zero prices on valid trading day (passes ordering check, rejected by isPositive)
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-23',
                  open: '0',
                  high: '0',
                  low: '0',
                  close: '0',
                },
                // Open above high (isolated open > high check)
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-24',
                  open: '147.00',
                  high: '146.00',
                  low: '144.00',
                  close: '145.00',
                },
                // Close below low (isolated close < low check)
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-20',
                  open: '145.00',
                  high: '146.00',
                  low: '144.00',
                  close: '143.00',
                },
                // Malformed non-numeric price string (rejected by tryFromDecimalString)
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-30',
                  open: '150.00',
                  high: '152.00',
                  low: '149.00',
                  close: 'abc',
                },
              ],
              optionMarks: [
                // Weekend sessionDate must be rejected by isUsTradingDay guard on optionMarks
                {
                  symbol: 'NVDA261218C00150000',
                  sessionDate: '2026-11-28',
                  price: '5.00',
                },
              ],
              diagnostics: [],
            };
          },
        },
      },
    });

    const beforeAllInvalid = await snapshotAllStores(h.persistence);
    const resInvalid = await guardMarketData.recover({
      reviewDate: '2026-11-30',
      instruments: [
        { symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-20' },
        {
          symbol: 'NVDA261218C00150000',
          instrumentKind: 'Option',
          earliestRelevantDate: '2026-11-27',
        },
      ],
    });
    expect(resInvalid.status).toBe('Recovered');
    expect(resInvalid.recoveredBarsCount).toBe(0);
    expect(resInvalid.recoveredMarksCount).toBe(0);
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeAllInvalid);

    // Mixed batch: invalid NVDA bar must be skipped while valid MSFT bar writes both Bar and Mark
    const mixedMarketData = createMarketData({
      persistence: h.persistence,
      clock: createManualClock('2026-11-30T22:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: {
        marketdata_app: {
          providerId: 'marketdata_app',
          async testConnection() {
            return { ok: true };
          },
          async fetchClosingObservations() {
            return {
              bars: [
                {
                  symbol: 'NVDA',
                  sessionDate: '2026-11-30',
                  open: '150.00',
                  high: '148.00',
                  low: '149.00',
                  close: '149.50',
                },
                {
                  symbol: 'MSFT',
                  sessionDate: '2026-11-30',
                  open: '420.00',
                  high: '425.00',
                  low: '419.00',
                  close: '423.50',
                },
              ],
              optionMarks: [],
              diagnostics: [],
            };
          },
        },
      },
    });

    const beforeMixed = await snapshotAllStores(h.persistence);
    const resMixed = await mixedMarketData.recover({
      reviewDate: '2026-11-30',
      instruments: [
        { symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' },
        { symbol: 'MSFT', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' },
      ],
    });
    expect(resMixed.status).toBe('Recovered');
    expect(resMixed.recoveredBarsCount).toBe(1);
    expect(resMixed.recoveredMarksCount).toBe(1);
    expect(resMixed.bySymbol.NVDA?.todayMark).toBeNull();
    expect(resMixed.barsBySymbol.get('NVDA') ?? []).toEqual([]);
    expect(resMixed.bySymbol.MSFT?.todayMark?.price).toEqual({ num: '847', den: '2' });

    const afterMixed = await snapshotAllStores(h.persistence);
    expect(afterMixed.market_bars).toHaveLength(beforeMixed.market_bars.length + 1);
    expect(afterMixed.market_marks).toHaveLength(beforeMixed.market_marks.length + 1);
    expect(afterMixed.market_bars.map((b) => b.symbol)).toEqual(['MSFT']);
    expect(afterMixed.market_marks.map((m) => m.symbol)).toEqual(['MSFT']);
  });

  it('skips post-write readSnapshot transaction when includeSnapshot is false while committing identical Market data', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-30')],
      o: [140.0],
      h: [145.0],
      l: [139.0],
      c: [144.0],
    });
    const readTxSpy = vi.spyOn(h.persistence, 'runReadTransaction');
    try {
      const res = await h.marketData.recover({
        reviewDate: '2026-11-30',
        instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' }],
        includeSnapshot: false,
      });

      expect(res.status).toBe('Recovered');
      expect(res.recoveredBarsCount).toBe(1);
      expect(res.recoveredMarksCount).toBe(1);
      expect(res.snapshotId).toBe(1);
      expect(res.bySymbol).toEqual({});
      expect(res.barsBySymbol.size).toBe(0);
      // Only preSeries read tx runs; no post-write readSnapshot tx fires.
      const marketSeriesReads = readTxSpy.mock.calls.filter(([stores]) =>
        stores.includes('market_marks'),
      );
      expect(marketSeriesReads).toHaveLength(1);
    } finally {
      readTxSpy.mockRestore();
    }

    const snap = await snapshotAllStores(h.persistence);
    expect(snap.market_meta[0]?.snapshotId).toBe(1);
    expect(snap.market_bars.map((b) => `${b.symbol}@${b.sessionDate}`)).toEqual(['NVDA@2026-11-30']);
    expect(snap.market_marks.map((m) => `${m.symbol}@${m.sessionDate}`)).toEqual(['NVDA@2026-11-30']);
  });

  it('preserves active todayAcknowledgment in buildSymbolFramesFromSeries when provider returns no observations', async () => {
    const h = await createHarness();
    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: 'MSFT',
      sessionDate: '2026-11-30',
      reason: 'Illiquid after close',
    });

    const ackRes = await h.marketData.recover({
      reviewDate: '2026-11-30',
      instruments: [{ symbol: 'MSFT', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' }],
    });
    expect(ackRes.snapshotId).toBe(1);
    expect(ackRes.bySymbol.MSFT?.todayMark).toBeNull();
    expect(ackRes.bySymbol.MSFT?.priorMark).toBeNull();
    expect(ackRes.bySymbol.MSFT?.todayAcknowledgment).toMatchObject({
      symbol: 'MSFT',
      sessionDate: '2026-11-30',
      status: 'Active',
      reason: 'Illiquid after close',
    });
  });

  it('reuses preSeries on zero-span recovery with includeSnapshot false and 0 network calls', async () => {
    const h = await createHarness();
    server.setStockCandles('NVDA', {
      t: [nyCloseEpochSec('2026-11-30')],
      o: [140.0],
      h: [145.0],
      l: [139.0],
      c: [144.0],
    });
    await h.marketData.recover({
      reviewDate: '2026-11-30',
      instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' }],
    });
    const reqCountBefore = server.requests.length;

    const readTxSpy = vi.spyOn(h.persistence, 'runReadTransaction');
    try {
      const zeroSpanRes = await h.marketData.recover({
        reviewDate: '2026-11-30',
        instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' }],
        includeSnapshot: false,
      });
      expect(zeroSpanRes.status).toBe('Recovered');
      expect(zeroSpanRes.snapshotId).toBe(1);
      expect(zeroSpanRes.bySymbol).toEqual({});
      expect(server.requests.length).toBe(reqCountBefore);
      expect(readTxSpy.mock.calls.filter(([stores]) => stores.includes('market_marks'))).toHaveLength(1);
    } finally {
      readTxSpy.mockRestore();
    }
  });

  it('returns persisted snapshotId on NotConfigured early exit with includeSnapshot false and 0 market_marks reads', async () => {
    const h = await createHarness({ enableProvider: false });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-30',
      price: '140.00',
      intent: 'Initial',
    });

    const readTxSpy = vi.spyOn(h.persistence, 'runReadTransaction');
    try {
      const disabledRes = await h.marketData.recover({
        reviewDate: '2026-11-30',
        instruments: [{ symbol: 'NVDA', instrumentKind: 'Stock', earliestRelevantDate: '2026-11-30' }],
        includeSnapshot: false,
      });
      expect(disabledRes.status).toBe('NotConfigured');
      expect(disabledRes.snapshotId).toBe(1);
      expect(readTxSpy.mock.calls.filter(([stores]) => stores.includes('market_marks'))).toHaveLength(0);
    } finally {
      readTxSpy.mockRestore();
    }
  });
});
