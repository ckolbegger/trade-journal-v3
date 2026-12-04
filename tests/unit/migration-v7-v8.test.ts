import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildCloseReasonSeeds,
  CASH_SECURED_PUT_STRATEGY_ID,
  CATALOG_SEED_MANIFEST_VERSION,
  LONG_CALL_STRATEGY_ID,
  LONG_PUT_STRATEGY_ID,
  LONG_STOCK_STRATEGY_ID,
  createReferenceCatalog,
} from '../../src/catalog/reference-catalog';
import {
  buildCloseReviewDefinitionV1,
  buildPlanReflectionDefinitionV1,
  CLOSE_REVIEW_DEF_ID,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  createJournal,
} from '../../src/journal/journal';
import {
  BOOTSTRAP_DB_NAME,
  CURRENT_SCHEMA_VERSION,
  SCHEMA_VERSION_V7,
  SCHEMA_VERSION_V8,
  createPersistenceSeam,
  ensureWorkspaceV7Stores,
} from '../../src/persistence/idb';
import { migrateWorkspaceV7ToV8 } from '../../src/persistence/migrations';
import { createRuntimeReadinessController, type ReadinessProbes } from '../../src/runtime/readiness';
import { createManualClock } from '../../src/shared/clock';
import { createWorkspace } from '../../src/workspace/workspace';
import { makeTradeRow } from '../helpers/builders';

async function seedSampleV7Workspace(idb: IDBFactory) {
  const planDef = buildPlanReflectionDefinitionV1('2026-11-18T00:00:00.000Z');
  const closeReviewDef = buildCloseReviewDefinitionV1('2026-11-18T00:00:00.000Z');

  await new Promise<void>((resolve, reject) => {
    const req = idb.open(BOOTSTRAP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('pointer', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('pointer', 'readwrite');
      tx.objectStore('pointer').put({ key: 'active', activeGeneration: 1, schemaVersion: 7 });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });

  await new Promise<void>((resolve, reject) => {
    const req = idb.open('tjv3_ws_gen_1', 7);
    req.onupgradeneeded = () => {
      ensureWorkspaceV7Stores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        [
          'workspace_meta',
          'catalog_meta',
          'catalog_strategies',
          'catalog_close_reasons',
          'trades',
          'journal_definitions',
          'journal_debt',
          'journal_entries',
          'journal_declines',
        ],
        'readwrite',
      );
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: 7,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 4,
        initializedAt: '2026-11-18T00:00:00.000Z',
        updatedAt: '2026-11-20T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 3,
        seededAt: '2026-11-18T00:00:00.000Z',
      });
      for (const reason of buildCloseReasonSeeds('2026-11-18T00:00:00.000Z')) {
        tx.objectStore('catalog_close_reasons').put(reason);
      }
      tx.objectStore('catalog_strategies').put({
        id: 'strat_long_stock',
        productKey: 'long-stock',
        currentLabel: 'Long Stock',
        normalizedLabel: 'long stock',
        status: 'Active',
        revision: 1,
        shape: { roles: [{ instrument: 'Stock', side: 'Long', relativeQuantity: 1 }] },
        createdAt: '2026-11-18T00:00:00.000Z',
        updatedAt: '2026-11-18T00:00:00.000Z',
        history: [
          {
            revision: 1,
            action: 'Created',
            label: 'Long Stock',
            status: 'Active',
            recordedAt: '2026-11-18T00:00:00.000Z',
          },
        ],
      });
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_v7_stock',
          strategyId: 'strat_long_stock',
          symbol: 'AAPL',
          lifecycleState: 'Open',
        }),
      );
      tx.objectStore('journal_definitions').put(planDef);
      tx.objectStore('journal_definitions').put(closeReviewDef);
      tx.objectStore('journal_debt').put({
        id: 'debt_v7_cr_open',
        tradeId: 'trd_v7_closed_1',
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        obligationKey: closeReviewObligationKey('trd_v7_closed_1'),
        source: 'Trade Close',
        triggerId: 'exec_v7_close_1',
        createdAt: '2026-11-19T19:00:00.000Z',
        status: 'Outstanding',
        definitionSnapshot: closeReviewDef,
      });
      tx.objectStore('journal_entries').put({
        id: 'entry_v7_cr_saved',
        tradeId: 'trd_v7_closed_2',
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        definitionId: CLOSE_REVIEW_DEF_ID,
        definitionRevision: closeReviewDef.revision,
        definitionSnapshot: closeReviewDef,
        source: 'Trade Close',
        obligationKey: closeReviewObligationKey('trd_v7_closed_2'),
        recordedAt: '2026-11-19T22:00:00.000Z',
        responses: {
          takeAgain: 'Yes, as planned',
          workedAndNot: 'Clean follow-through.',
          keyLesson: 'Respect initial stops.',
        },
        journalRevision: 1,
      });
      tx.objectStore('journal_declines').put({
        id: 'decline_v7_cr',
        tradeId: 'trd_v7_closed_3',
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        source: 'Trade Close',
        obligationKey: closeReviewObligationKey('trd_v7_closed_3'),
        declinedAt: '2026-11-19T22:05:00.000Z',
        reason: 'Routine exit',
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

describe('Workspace v7 -> v8 migration and Single-Leg Option catalog seeding', () => {
  it('exposes CURRENT_SCHEMA_VERSION >= 8', () => {
    expect(SCHEMA_VERSION_V7).toBe(7);
    expect(SCHEMA_VERSION_V8).toBe(8);
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(8);
  });

  it('rolls back cleanly without modifying v7 generation on injected failure', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);

    const failed = await migrateWorkspaceV7ToV8({
      indexedDB: idb,
      fromGeneration: 1,
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    if (failed.status === 'MigrationBlocked') {
      expect(failed.reason).toContain('Injected v7->v8 migration failure');
    }

    const dbsAfterFail = await idb.databases();
    expect(dbsAfterFail.map((d) => d.name)).not.toContain('tjv3_ws_gen_2');

    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const rootAfterFail = await persistence.inspectRoot();
    expect(rootAfterFail).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: 7,
    });
  });

  it('migrates v7 workspace to v8 while preserving Long Stock trades and returning idempotently on re-run', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    const first = await migrateWorkspaceV7ToV8({ indexedDB: idb, fromGeneration: 1 });
    expect(first).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: 7,
      toSchemaVersion: 8,
    });

    const second = await migrateWorkspaceV7ToV8({ indexedDB: idb, fromGeneration: 1 });
    expect(second).toEqual(first);

    const row = await persistence.runReadTransaction(
      ['workspace_meta', 'trades', 'journal_debt', 'journal_entries', 'journal_declines'],
      async (tx) => ({
        meta: await tx.get('workspace_meta', 'singleton'),
        trades: await tx.getAll('trades'),
        debts: await tx.getAll('journal_debt'),
        entries: await tx.getAll('journal_entries'),
        declines: await tx.getAll('journal_declines'),
      }),
    );
    expect(row.meta?.schemaVersion).toBe(8);
    expect(row.trades).toHaveLength(1);
    expect(row.trades[0]?.symbol).toBe('AAPL');
    expect(row.debts.map((d) => d.obligationKey)).toEqual([
      closeReviewObligationKey('trd_v7_closed_1'),
    ]);
    expect(row.entries[0]?.responses).toMatchObject({ keyLesson: 'Respect initial stops.' });
    expect(row.declines[0]?.obligationKey).toBe(closeReviewObligationKey('trd_v7_closed_3'));
  });

  it('upgrades a live v7 workspace via Workspace.initialize and idempotently seeds Long Call, Long Put, and Cash-Secured Put', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);
    const clock = createManualClock('2026-11-24T15:00:00.000Z');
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
      checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-d9' }),
      verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-d9', assetCount: 6 }),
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

    expect(opened.workspaceStatus.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.workspaceStatus.capabilities.manifestVersion).toBe(10);
    expect(opened.workspaceStatus.capabilities.releaseDeliverable).toBe('D10');
    expect(opened.receipt.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(opened.receipt.seedAdditions).toEqual([
      LONG_CALL_STRATEGY_ID,
      LONG_PUT_STRATEGY_ID,
      CASH_SECURED_PUT_STRATEGY_ID,
      'def_position_change_reflection_v1',
      'def_daily_trade_review_v1',
    ]);

    const strategies = await catalog.query({ family: 'Strategy', includeInactive: true });
    expect(strategies.items.map((s) => s.id).sort()).toEqual([
      CASH_SECURED_PUT_STRATEGY_ID,
      LONG_CALL_STRATEGY_ID,
      LONG_PUT_STRATEGY_ID,
      LONG_STOCK_STRATEGY_ID,
    ]);

    // Second open adds nothing
    const reopened = await workspace.initialize({});
    expect(reopened.status).toBe('Opened');
    if (reopened.status === 'Opened') {
      expect(reopened.receipt.seedAdditions).toEqual([]);
    }
  });

  it('serializes concurrent v7 -> v8 migrations and concurrent Workspace.initialize callers without clobbering the promoted generation', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    const [m1, m2] = await Promise.all([
      migrateWorkspaceV7ToV8({ indexedDB: idb, fromGeneration: 1 }),
      migrateWorkspaceV7ToV8({ indexedDB: idb, fromGeneration: 1 }),
    ]);
    expect(m1.status).toBe('Migrated');
    expect(m2.status).toBe('Migrated');
    expect(m2).toMatchObject({ toGeneration: 2, toSchemaVersion: 8 });

    const clock = createManualClock('2026-11-24T15:00:00.000Z');
    const baseProbes: ReadinessProbes = {
      runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
      inspectRoot: () => persistence.inspectRoot(),
      estimateCapacity: async () => ({
        supported: true,
        quotaBytes: 500 * 1024 * 1024,
        usageBytes: 5 * 1024 * 1024,
      }),
      checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-d9' }),
      verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-d9', assetCount: 6 }),
      checkStorageProtection: async () => ({ state: 'Protected' }),
    };

    // Reset to a fresh v7 workspace and fire two concurrent initialize() calls
    const idb2 = new IDBFactory();
    await seedSampleV7Workspace(idb2);
    const persistence2 = createPersistenceSeam({
      indexedDB: idb2,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const probes2: ReadinessProbes = {
      ...baseProbes,
      runStorageDiagnostic: () => persistence2.runDiagnosticProbe(),
      inspectRoot: () => persistence2.inspectRoot(),
    };
    const makeWs2 = () =>
      createWorkspace({
        persistence: persistence2,
        readiness: createRuntimeReadinessController({ clock, probes: probes2 }),
        catalog: createReferenceCatalog({ persistence: persistence2, clock }),
        journal: createJournal({ persistence: persistence2, clock }),
        clock,
        requestPersistentStorage: async () => ({ state: 'Protected' }),
      });

    const [o1, o2] = await Promise.all([makeWs2().initialize({}), makeWs2().initialize({})]);
    expect(o1.status).toBe('Opened');
    expect(o2.status).toBe('Opened');
    const root = await persistence2.inspectRoot();
    expect(root).toMatchObject({ status: 'Present', activeGeneration: 3, schemaVersion: 9 });
  });

  it('seeds v8 defaults into candidate DB before pointer flip and aborts pointer flip if candidate seeding fails', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);
    const failed = await migrateWorkspaceV7ToV8({
      indexedDB: idb,
      fromGeneration: 1,
      afterCopyCandidate: async () => {
        throw new Error('Candidate seeding failure');
      },
    });
    expect(failed.status).toBe('MigrationBlocked');
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: 7,
    });
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_2');
  });

  it('does not delete promoted candidate DB and returns Migrated if another tab flips the pointer before candidate delete', async () => {
    const idb = new IDBFactory();
    await seedSampleV7Workspace(idb);

    // Seed candidate gen_2 cleanly up front via normal migration, then reset bootstrap pointer back to gen_1
    const first = await migrateWorkspaceV7ToV8({ indexedDB: idb, fromGeneration: 1 });
    expect(first.status).toBe('Migrated');
    // Write a marker record inside gen_2 so we verify it is NOT wiped when another caller races
    await new Promise<void>((resolve, reject) => {
      const req = idb.open('tjv3_ws_gen_2', SCHEMA_VERSION_V8);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('workspace_meta', 'readwrite');
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V8,
          timeZone: 'America/Chicago',
          settingsRevision: 99,
          workspaceRevision: 99,
          initializedAt: '2026-11-18T00:00:00.000Z',
          updatedAt: '2026-11-19T00:00:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('marker write failed'));
      };
      req.onerror = () => reject(req.error ?? new Error('open gen_2 failed'));
    });

    // Simulate pointer temporarily read as v7/gen_1, then flip pointer back to v8/gen_2 via a concurrent request before deleteDb runs
    await new Promise<void>((resolve, reject) => {
      const req = idb.open(BOOTSTRAP_DB_NAME, 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('pointer', 'readwrite');
        tx.objectStore('pointer').put({ key: 'active', activeGeneration: 1, schemaVersion: SCHEMA_VERSION_V7 });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('pointer reset failed'));
      };
    });

    // Wrap indexedDB.deleteDatabase to flip the bootstrap pointer to gen_2/v8 before pre-delete check
    const origDelete = idb.deleteDatabase.bind(idb);
    const racingIdb = Object.assign(Object.create(Object.getPrototypeOf(idb)), idb, {
      open: idb.open.bind(idb),
      databases: idb.databases.bind(idb),
      deleteDatabase: (name: string) => {
        if (name === 'tjv3_ws_gen_2') {
          throw new Error('deleteDatabase should not run once pointer moved to v8/gen_2');
        }
        return origDelete(name);
      },
    }) as IDBFactory;

    // Flip pointer right after migrateWorkspaceV7ToV8 opens source tjv3_ws_gen_1 so bootstrap advances to v8/gen_2 before pre-delete check
    const origOpen = racingIdb.open.bind(racingIdb);
    let readCount = 0;
    racingIdb.open = ((name: string, version?: number) => {
      const req = origOpen(name, version);
      if (name === 'tjv3_ws_gen_1') {
        readCount += 1;
        if (readCount === 1) {
          req.addEventListener('success', () => {
            const pReq = origOpen(BOOTSTRAP_DB_NAME, 1);
            pReq.onsuccess = () => {
              const pDb = pReq.result;
              const tx = pDb.transaction('pointer', 'readwrite');
              tx.objectStore('pointer').put({
                key: 'active',
                activeGeneration: 2,
                schemaVersion: SCHEMA_VERSION_V8,
              });
              tx.oncomplete = () => pDb.close();
            };
          });
        }
      }
      return req;
    }) as IDBFactory['open'];

    const raced = await migrateWorkspaceV7ToV8({ indexedDB: racingIdb, fromGeneration: 1 });
    expect(raced).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V7,
      toSchemaVersion: SCHEMA_VERSION_V8,
    });
  });
});
