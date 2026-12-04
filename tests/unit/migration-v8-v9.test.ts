import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createReferenceCatalog } from '../../src/catalog/reference-catalog';
import { createJournal } from '../../src/journal/journal';
import {
  BOOTSTRAP_DB_NAME,
  CURRENT_SCHEMA_VERSION,
  SCHEMA_VERSION_V8,
  SCHEMA_VERSION_V9,
  createPersistenceSeam,
  ensureWorkspaceV8Stores,
} from '../../src/persistence/idb';
import { migrateWorkspaceV8ToV9 } from '../../src/persistence/migrations';
import { createRuntimeReadinessController, type ReadinessProbes } from '../../src/runtime/readiness';
import { createManualClock } from '../../src/shared/clock';
import { createWorkspace } from '../../src/workspace/workspace';
import { makeTradeRow, ser } from '../helpers/builders';

async function seedSampleV8Workspace(idb: IDBFactory) {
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
        [
          'workspace_meta',
          'catalog_meta',
          'trades',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
        ],
        'readwrite',
      );
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V8,
        timeZone: 'America/New_York',
        settingsRevision: 2,
        workspaceRevision: 5,
        initializedAt: '2026-11-18T00:00:00.000Z',
        updatedAt: '2026-11-26T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 4,
        seededAt: '2026-11-18T00:00:00.000Z',
      });
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_v8_opt',
          strategyId: 'strat_long_call',
          symbol: 'NVDA',
          lifecycleState: 'Open',
        }),
      );
      tx.objectStore('market_meta').put({
        key: 'singleton',
        snapshotId: 3,
        sessionPolicyRevision: 'nyse-algorithmic-v1',
        updatedAt: '2026-11-26T22:00:00.000Z',
      });
      tx.objectStore('market_marks').put({
        id: 'mk_v8_1',
        symbol: 'NVDA',
        sessionDate: '2026-11-25',
        price: ser('146.20'),
        source: 'Manual',
        intent: 'Initial',
        revision: 1,
        effective: true,
        recordedAt: '2026-11-25T22:00:00.000Z',
      });
      tx.objectStore('market_acknowledgments').put({
        id: 'ack_v8_1',
        symbol: 'NVDA261218C00150000',
        sessionDate: '2026-11-25',
        status: 'Active',
        recordedAt: '2026-11-25T22:05:00.000Z',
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

describe('Workspace v8 -> v9 migration and Market Bars / Provider Config stores', () => {
  it('exposes CURRENT_SCHEMA_VERSION = 9', () => {
    expect(SCHEMA_VERSION_V8).toBe(8);
    expect(SCHEMA_VERSION_V9).toBe(9);
    expect(CURRENT_SCHEMA_VERSION).toBe(9);
  });

  it('migrates v8 workspace to v9 preserving v8 trades, Manual Marks, and Acknowledgments while provisioning market_bars and market_provider_config', async () => {
    const idb = new IDBFactory();
    await seedSampleV8Workspace(idb);
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    const first = await migrateWorkspaceV8ToV9({ indexedDB: idb, fromGeneration: 1 });
    expect(first).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V8,
      toSchemaVersion: SCHEMA_VERSION_V9,
    });

    // Idempotent re-run when pointer is already v9
    const second = await migrateWorkspaceV8ToV9({ indexedDB: idb, fromGeneration: 1 });
    expect(second).toEqual(first);

    const row = await persistence.runReadTransaction(
      [
        'workspace_meta',
        'trades',
        'market_meta',
        'market_marks',
        'market_acknowledgments',
        'market_bars',
        'market_provider_config',
      ],
      async (tx) => ({
        meta: await tx.get('workspace_meta', 'singleton'),
        trades: await tx.getAll('trades'),
        marketMeta: await tx.get('market_meta', 'singleton'),
        marks: await tx.getAll('market_marks'),
        acks: await tx.getAll('market_acknowledgments'),
        bars: await tx.getAll('market_bars'),
        providerConfig: await tx.get('market_provider_config', 'singleton'),
      }),
    );

    expect(row.meta?.schemaVersion).toBe(9);
    expect(row.trades).toHaveLength(1);
    expect(row.trades[0]?.symbol).toBe('NVDA');
    expect(row.marketMeta?.snapshotId).toBe(3);
    expect(row.marks[0]).toMatchObject({
      symbol: 'NVDA',
      sessionDate: '2026-11-25',
      source: 'Manual',
      intent: 'Initial',
      effective: true,
    });
    expect(row.acks[0]?.status).toBe('Active');
    expect(row.bars).toEqual([]);
    expect(row.providerConfig).toBeUndefined();
  });

  it('upgrades a live v8 workspace via Workspace.initialize to v9 with D10 manifest v10', async () => {
    const idb = new IDBFactory();
    await seedSampleV8Workspace(idb);
    const clock = createManualClock('2026-11-30T15:00:00.000Z');
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const probes: ReadinessProbes = {
      runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
      inspectRoot: () => persistence.inspectRoot(),
      estimateCapacity: async () => ({
        supported: true,
        quotaBytes: 500 * 1024 * 1024,
        usageBytes: 5 * 1024 * 1024,
      }),
      checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-d10' }),
      verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-d10', assetCount: 6 }),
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

    const opened = await workspace.initialize({});
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;

    expect(opened.workspaceStatus.schemaVersion).toBe(9);
    expect(opened.workspaceStatus.capabilities.manifestVersion).toBe(10);
    expect(opened.workspaceStatus.capabilities.releaseDeliverable).toBe('D10');
    expect(opened.workspaceStatus.capabilities.providerAdapters).toEqual(['marketdata_app']);
  });

  it('rolls back cleanly without modifying v8 generation on injected failure', async () => {
    const idb = new IDBFactory();
    await seedSampleV8Workspace(idb);

    const failed = await migrateWorkspaceV8ToV9({
      indexedDB: idb,
      fromGeneration: 1,
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    if (failed.status === 'MigrationBlocked') {
      expect(failed.reason).toContain('Injected v8->v9 migration failure');
    }

    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const root = await persistence.inspectRoot();
    expect(root.status).toBe('Present');
    if (root.status === 'Present') {
      expect(root.activeGeneration).toBe(1);
      expect(root.schemaVersion).toBe(SCHEMA_VERSION_V8);
    }
  });
});
