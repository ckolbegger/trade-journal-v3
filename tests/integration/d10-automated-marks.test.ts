import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { LONG_CALL_STRATEGY_ID, createReferenceCatalog } from '../../src/catalog/reference-catalog';
import { createJournal } from '../../src/journal/journal';
import { createMarketData } from '../../src/market-data/market-data';
import { createMarketDataAppProvider } from '../../src/market-data/marketdata-app-provider';
import {
  BOOTSTRAP_DB_NAME,
  SCHEMA_VERSION_V8,
  createPersistenceSeam,
  ensureWorkspaceV8Stores,
} from '../../src/persistence/idb';
import { createLocalSecretStore } from '../../src/persistence/local-secrets';
import { createRuntimeReadinessController, type ReadinessProbes } from '../../src/runtime/readiness';
import { INSTALLED_CAPABILITY_MANIFEST } from '../../src/shared/capabilities';
import { createManualClock } from '../../src/shared/clock';
import { ExactNumber, fromDecimalString } from '../../src/shared/exact-number';
import { createTradeRecord } from '../../src/trade-record/trade-record';
import { createWorkspace } from '../../src/workspace/workspace';
import { makeTradeRow, ser } from '../helpers/builders';
import {
  startLocalPricingServer,
  type LocalPricingServerHandle,
} from '../helpers/local-pricing-server';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

function stripMarketStores(snap: Awaited<ReturnType<typeof snapshotAllStores>>) {
  const {
    market_meta: _m,
    market_marks: _mk,
    market_bars: _b,
    market_acknowledgments: _a,
    market_provider_config: _c,
    ...rest
  } = snap;
  return rest;
}

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

async function seedPreUpgradeV8Workspace(idb: IDBFactory) {
  await new Promise<void>((resolve, reject) => {
    const req = idb.open(BOOTSTRAP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('pointer', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('pointer', 'readwrite');
      tx.objectStore('pointer').put({
        key: 'active',
        activeGeneration: 1,
        schemaVersion: SCHEMA_VERSION_V8,
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });

  await new Promise<void>((resolve, reject) => {
    const req = idb.open('tjv3_ws_gen_1', SCHEMA_VERSION_V8);
    req.onupgradeneeded = () => {
      ensureWorkspaceV8Stores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        ['workspace_meta', 'catalog_meta', 'trades', 'market_meta', 'market_marks'],
        'readwrite',
      );
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V8,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 3,
        initializedAt: '2026-11-10T00:00:00.000Z',
        updatedAt: '2026-11-12T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 4,
        seededAt: '2026-11-10T00:00:00.000Z',
      });
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_legacy_v8',
          strategyId: 'strat_long_stock',
          symbol: 'AXIO',
          lifecycleState: 'Open',
        }),
      );
      tx.objectStore('market_meta').put({
        key: 'singleton',
        snapshotId: 2,
        sessionPolicyRevision: 'nyse-algorithmic-v1',
        updatedAt: '2026-11-12T21:00:00.000Z',
      });
      tx.objectStore('market_marks').put({
        id: 'mk_legacy_1',
        symbol: 'AXIO',
        sessionDate: '2026-11-12',
        price: ser('50.25'),
        source: 'Manual',
        intent: 'Initial',
        revision: 1,
        effective: true,
        recordedAt: '2026-11-12T21:30:00.000Z',
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

describe('D10 Mock-Free Integration Suite (Local HTTP Server + FakeIndexedDB)', () => {
  let srv: LocalPricingServerHandle;

  beforeAll(async () => {
    srv = await startLocalPricingServer({ expectedApiKey: 'int-secret-key-999' });
  });

  afterAll(async () => {
    await srv.close();
  });

  beforeEach(() => {
    srv.clearFixtures();
    srv.setExpectedApiKey('int-secret-key-999');
  });

  it('migrates live v8 -> v9 preserving prior trade & Mark, handles NeedsSetup -> Enabled, and keeps secret isolated from workspace IDB', async () => {
    const idb = new IDBFactory();
    await seedPreUpgradeV8Workspace(idb);

    const writeGate = { checkWritable: () => ({ writable: true }) as const };
    const clock = createManualClock('2026-11-13T22:00:00.000Z');
    const persistence = createPersistenceSeam({ indexedDB: idb, writeGate });
    const localSecrets = createLocalSecretStore({ indexedDB: idb, writeGate });
    const probes: ReadinessProbes = {
      runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
      inspectRoot: () => persistence.inspectRoot(),
      estimateCapacity: async () => ({
        supported: true,
        quotaBytes: 500 * 1024 * 1024,
        usageBytes: 5 * 1024 * 1024,
      }),
      checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-int' }),
      verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-int', assetCount: 6 }),
      checkStorageProtection: async () => ({ state: 'Protected' }),
    };
    const readiness = createRuntimeReadinessController({ clock, probes });
    const catalog = createReferenceCatalog({ persistence, clock });
    const journal = createJournal({ persistence, clock });
    const workspace = createWorkspace({
      persistence,
      readiness,
      catalog,
      journal,
      clock,
      requestPersistentStorage: async () => ({ state: 'Protected' }),
    });
    const marketData = createMarketData({
      persistence,
      clock,
      localSecrets,
      pricingProviders: { marketdata_app: createMarketDataAppProvider({ baseUrl: srv.baseUrl }) },
    });

    const initRes = await workspace.initialize({});
    expect(initRes.status).toBe('Opened');
    if (initRes.status !== 'Opened') return;
    expect(initRes.workspaceStatus.schemaVersion).toBe(10);
    expect(INSTALLED_CAPABILITY_MANIFEST.manifestVersion).toBe(11);
    expect(INSTALLED_CAPABILITY_MANIFEST.releaseDeliverable).toBe('D11');

    // Legacy v8 trade & mark preserved
    const tradeRecord = createTradeRecord({ persistence });
    const preserved = await persistence.runReadTransaction(
      ['trades', 'trade_facts', 'position_changes', 'executions', 'deviations'],
      (tx) => tradeRecord.loadTradeBundleInTx(tx, 'trd_legacy_v8'),
    );
    expect(preserved?.trade.symbol).toBe('AXIO');
    const series = await marketData.readSeries({
      symbol: 'AXIO',
      fromDate: '2026-11-12',
      toDate: '2026-11-12',
    });
    expect(series.rows[0]?.mark?.price).toEqual(ser('50.25'));

    // Configure -> delete local secret -> NeedsSetup -> re-enter API key -> Enabled
    const cfg = await marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'int-secret-key-999',
    });
    expect(cfg.status).toBe('Configured');
    await localSecrets.deleteSecret('marketdata_app');
    expect((await marketData.getProviderConfiguration()).status).toBe('NeedsSetup');

    const reenabled = await marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'int-secret-key-999',
    });
    expect(reenabled.status).toBe('Configured');
    expect((await marketData.getProviderConfiguration()).status).toBe('Enabled');
    expect(await localSecrets.getSecret('marketdata_app')).toBe('int-secret-key-999');

    // Plaintext secret is NEVER present in workspace IndexedDB stores
    const wsSnap = await snapshotAllStores(persistence);
    expect(JSON.stringify(wsSnap)).not.toContain('int-secret-key-999');
  });

  it('auto-recovers Stock OHLC Bars & Option mid via A1/A2/203 rules on DailyReview.open and threads into views.replayTrade (AC-MARK-004, AC-MARK-006)', async () => {
    srv.setStockCandles('AXIO', {
      status: 200,
      t: [
        nyCloseEpochSec('2026-11-11'),
        nyCloseEpochSec('2026-11-12'),
        nyCloseEpochSec('2026-11-13'),
      ],
      o: [50.0, 51.0, 53.0],
      h: [51.5, 53.4, 54.2],
      l: [49.4, 50.8, 52.1],
      c: [51.0, 53.0, 52.4],
      v: [100000, 110000, 120000],
    });
    // AXIO Call valid mid delivered with cached HTTP 203 on Nov 13
    srv.setOptionQuotes('AXIO261218C00050000', {
      status: 203,
      updated: [nyCloseEpochSec('2026-11-13')],
      bid: [4.2],
      ask: [4.6],
      mid: [4.4],
      last: [3.9],
    });
    // DALE Call returns bid=0, ask=0, last=88.00 -> Option A never saves $0.00 or last
    srv.setOptionQuotes('DALE261218C00060000', {
      status: 200,
      updated: [nyCloseEpochSec('2026-11-13')],
      bid: [0],
      ask: [0],
      last: [88.0],
    });
    srv.setStockCandles('DALE', {
      status: 200,
      t: [nyCloseEpochSec('2026-11-13')],
      o: [61.0],
      h: [62.0],
      l: [60.5],
      c: [61.5],
      v: [50000],
    });

    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'int-secret-key-999' });

    const axioTrade = await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-11T15:00:00.000Z',
      deferReflection: true,
    });
    const axioCall = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'AXIO',
      quantity: '1',
      intendedEntryPrice: '3.20',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '50',
      optionStopPrice: '1.50',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-13T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Call upside',
        invalidation: 'Stop 1.50',
      },
    });
    if (axioCall.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: axioCall.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-13T15:05:00.000Z',
      executions: [{ side: 'Buy', quantity: '1', fillPrice: '3.20', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });

    const daleCall = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'DALE',
      quantity: '1',
      intendedEntryPrice: '2.50',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '60',
      optionStopPrice: '1.00',
      optionTargetPrice: '5.00',
      economicTime: '2026-11-13T15:10:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Dale breakout',
        invalidation: 'Stop 1.00',
      },
    });
    if (daleCall.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: daleCall.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-13T15:15:00.000Z',
      executions: [{ side: 'Buy', quantity: '1', fillPrice: '2.50', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });

    const review = await h.dailyReview.open('2026-11-13');

    // A1 query parameters enforced
    const axioReq = srv.requests.find((r) => r.pathname === '/v1/stocks/candles/D/AXIO/');
    expect(axioReq).toBeDefined();
    expect(axioReq?.query.adjustsplits).toBe('true');
    expect(axioReq?.query.adjustdividends).toBe('false');

    // AXIO Stock & Call marks recovered cleanly with exact Rational prices; DALE 0/0 option remains blank (NoBidAskQuote)
    expect(review.marks.find((m) => m.symbol === 'AXIO')?.todayMarkDisplay).toBe('$52.40');
    const axioObs = await h.marketData.inspectObservations({ symbol: 'AXIO', sessionDate: '2026-11-13' });
    expect(axioObs.marks.find((m) => m.effective)?.source).toBe('Provider');
    expect(axioObs.marks.find((m) => m.effective)?.price).toEqual(
      ExactNumber.toJSON(fromDecimalString('52.4')),
    );

    expect(review.marks.find((m) => m.symbol === 'AXIO261218C00050000')?.todayMarkDisplay).toBe('$4.40');
    const axioOptObs = await h.marketData.inspectObservations({
      symbol: 'AXIO261218C00050000',
      sessionDate: '2026-11-13',
    });
    expect(axioOptObs.marks.find((m) => m.effective)?.source).toBe('Provider');
    expect(axioOptObs.marks.find((m) => m.effective)?.price).toEqual(
      ExactNumber.toJSON(fromDecimalString('4.4')),
    );

    const daleOptRow = review.marks.find((m) => m.symbol === 'DALE261218C00060000');
    expect(daleOptRow).toBeDefined();
    expect(daleOptRow?.todayMarkDisplay).toBeNull();
    expect(daleOptRow?.optionRight).toBe('Call');
    expect(daleOptRow?.optionStrike).toEqual(fromDecimalString('60'));
    expect(review.providerDiagnostics.some((d) => d.symbol === 'DALE261218C00060000' && d.code === 'NoBidAskQuote')).toBe(true);
    const daleOptObs = await h.marketData.inspectObservations({
      symbol: 'DALE261218C00060000',
      sessionDate: '2026-11-13',
    });
    expect(daleOptObs.marks).toEqual([]);
    expect(daleOptObs.acknowledgments).toEqual([]);

    // TradeViews.replayTrade threads all 3 Stock OHLC Bars
    const replay = await h.views.replayTrade(axioTrade.tradeId);
    expect(replay.status).toBe('Ready');
    if (replay.status === 'Ready') {
      expect(replay.view.replay.sessions).toHaveLength(3);
      expect(replay.view.replay.sessions[0]?.bar?.tone).toBe('up');
      expect(replay.view.replay.sessions[0]?.bar?.open).toEqual(fromDecimalString('50'));
      expect(replay.view.replay.sessions[1]?.bar?.high).toEqual(fromDecimalString('53.4'));
      expect(replay.view.replay.sessions[2]?.bar?.tone).toBe('down');
      expect(replay.view.replay.sessions[2]?.bar?.closeDisplay).toBe('$52.40');
    }
  });

  it('keeps Manual Override sticky while updating revised Daily Bar independently across forceRefresh (AC-MARK-002)', async () => {
    const ts = nyCloseEpochSec('2026-11-13');
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.0],
      l: [49.5],
      c: [51.25],
      v: [80000],
    });

    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'int-secret-key-999' });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-13T15:00:00.000Z',
      deferReflection: true,
    });

    await h.dailyReview.open('2026-11-13');
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'AXIO',
      sessionDate: '2026-11-13',
      price: '51.99',
      intent: 'Override',
    });

    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.85],
      l: [49.5],
      c: [52.4],
      v: [95000],
    });

    await h.dailyReview.open('2026-11-13', { forceRefresh: true });
    const obs = await h.marketData.inspectObservations({ symbol: 'AXIO', sessionDate: '2026-11-13' });

    const effectiveMark = obs.marks.find((m) => m.effective);
    expect(effectiveMark?.source).toBe('Manual');
    expect(effectiveMark?.intent).toBe('Override');
    expect(effectiveMark?.price).toEqual(ExactNumber.toJSON(fromDecimalString('51.99')));

    expect(obs.bars).toHaveLength(2);
    const effectiveBar = obs.bars.find((b) => b.effective);
    expect(effectiveBar?.revision).toBe(2);
    expect(effectiveBar?.high).toEqual(ExactNumber.toJSON(fromDecimalString('52.85')));
    expect(effectiveBar?.close).toEqual(ExactNumber.toJSON(fromDecimalString('52.4')));
  });

  it('supersedes an active Acknowledgment when Provider arrives cleanly without writing Journal entries (AC-MARK-003)', async () => {
    const ts = nyCloseEpochSec('2026-11-13');
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-13T15:00:00.000Z',
      deferReflection: true,
    });

    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: 'AXIO',
      sessionDate: '2026-11-13',
      reason: 'Feed temporarily missing',
    });

    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.0],
      l: [49.5],
      c: [51.75],
      v: [45000],
    });

    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'int-secret-key-999' });
    const beforeSnap = await snapshotAllStores(h.persistence);

    const view = await h.dailyReview.open('2026-11-13');
    const afterSnap = await snapshotAllStores(h.persistence);

    expect(view.marks.find((m) => m.symbol === 'AXIO')?.todayMarkDisplay).toBe('$51.75');
    expect(stripMarketStores(afterSnap)).toEqual(stripMarketStores(beforeSnap));

    const axioObs = await h.marketData.inspectObservations({ symbol: 'AXIO', sessionDate: '2026-11-13' });
    expect(axioObs.acknowledgments).toHaveLength(1);
    expect(axioObs.acknowledgments[0]?.status).toBe('Superseded');
    expect(axioObs.marks.find((m) => m.effective)?.source).toBe('Provider');
    expect(axioObs.marks.find((m) => m.effective)?.price).toEqual(
      ExactNumber.toJSON(fromDecimalString('51.75')),
    );
  });

  it('handles partial 500 error cleanly by recovering healthy sibling AXIO while writing zero Marks/Bars/Acknowledgments or Journal debt for failed BREN (AC-MARK-005)', async () => {
    const ts = nyCloseEpochSec('2026-11-13');
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-13T15:00:00.000Z',
      deferReflection: true,
    });
    await h.openLongStock({
      symbol: 'BREN',
      qty: '50',
      entry: '80.00',
      stop: '75.00',
      target: '90.00',
      economicTime: '2026-11-13T15:05:00.000Z',
      deferReflection: true,
    });

    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.0],
      l: [49.5],
      c: [51.75],
      v: [45000],
    });
    srv.setStockCandles('BREN', {
      statusCode: 500,
      body: { s: 'error', errmsg: 'BREN server fault' },
    });

    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'int-secret-key-999' });
    const beforeSnap = await snapshotAllStores(h.persistence);

    const view = await h.dailyReview.open('2026-11-13');
    const afterSnap = await snapshotAllStores(h.persistence);
    expect(stripMarketStores(afterSnap)).toEqual(stripMarketStores(beforeSnap));
    expect(view.marks.find((m) => m.symbol === 'AXIO')?.todayMarkDisplay).toBe('$51.75');
    expect(view.marks.find((m) => m.symbol === 'BREN')?.todayMarkDisplay).toBeNull();
    expect(view.providerDiagnostics).toHaveLength(1);
    expect(view.providerDiagnostics[0]?.symbol).toBe('BREN');
    expect(view.providerDiagnostics[0]?.code).toBe('UpstreamError');
    const brenObs = await h.marketData.inspectObservations({ symbol: 'BREN', sessionDate: '2026-11-13' });
    expect(brenObs.marks).toHaveLength(0);
    expect(brenObs.bars).toHaveLength(0);
    expect(brenObs.acknowledgments).toHaveLength(0);
  });
});
