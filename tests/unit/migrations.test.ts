import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildCloseReasonSeeds,
  CATALOG_SEED_MANIFEST_VERSION,
  CASH_SECURED_PUT_STRATEGY_ID,
  createReferenceCatalog,
  LONG_CALL_STRATEGY_ID,
  LONG_PUT_STRATEGY_ID,
  LONG_STOCK_STRATEGY_ID,
  VERTICAL_CALL_CREDIT_STRATEGY_ID,
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
  VERTICAL_PUT_DEBIT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import {
  buildCloseReviewDefinitionV1,
  buildPlanReflectionDefinitionV1,
  buildPositionChangeReflectionDefinitionV1,
  CLOSE_REVIEW_DEF_ID,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  createJournal,
  PLAN_REFLECTION_TYPE_ID,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
} from '../../src/journal/journal';
import {
  BOOTSTRAP_DB_NAME,
  createPersistenceSeam,
  CURRENT_SCHEMA_VERSION,
  ensureWorkspaceV1Stores,
  ensureWorkspaceV3Stores,
  ensureWorkspaceV5Stores,
  ensureWorkspaceV6Stores,
  ensureWorkspaceV7Stores,
  ensureWorkspaceV8Stores,
  ensureWorkspaceV9Stores,
  SCHEMA_VERSION_V1,
  SCHEMA_VERSION_V2,
  SCHEMA_VERSION_V3,
  SCHEMA_VERSION_V4,
  SCHEMA_VERSION_V5,
  SCHEMA_VERSION_V6,
  SCHEMA_VERSION_V7,
  SCHEMA_VERSION_V8,
  SCHEMA_VERSION_V9,
  SCHEMA_VERSION_V10,
  WORKSPACE_DB_PREFIX,
  type SupportedSchemaVersion,
} from '../../src/persistence/idb';
import { createRuntimeReadinessController, type ReadinessProbes } from '../../src/runtime/readiness';
import { createManualClock } from '../../src/shared/clock';
import { createWorkspace } from '../../src/workspace/workspace';
import { makeTradeRow, ser } from '../helpers/builders';

async function seedBootstrapPointer(
  idb: IDBFactory,
  activeGeneration: number,
  schemaVersion: number,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = idb.open(BOOTSTRAP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('pointer')) {
        req.result.createObjectStore('pointer', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('pointer', 'readwrite');
      tx.objectStore('pointer').put({
        key: 'active',
        activeGeneration,
        schemaVersion,
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('pointer seed failed'));
    };
    req.onerror = () => reject(req.error ?? new Error('bootstrap open failed'));
  });
}

async function seedWorkspaceDb(
  idb: IDBFactory,
  generation: number,
  schemaVersion: SupportedSchemaVersion,
  ensureStores: (db: IDBDatabase) => void,
  stores: readonly string[],
  populate: (tx: IDBTransaction) => void,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = idb.open(`${WORKSPACE_DB_PREFIX}${generation}`, schemaVersion);
    req.onupgradeneeded = () => {
      ensureStores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction([...stores], 'readwrite');
      populate(tx);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error(`v${schemaVersion} seed failed`));
    };
    req.onerror = () => reject(req.error ?? new Error(`v${schemaVersion} open failed`));
  });
}

function makeWritablePersistence(idb: IDBFactory) {
  return createPersistenceSeam({
    indexedDB: idb,
    writeGate: { checkWritable: () => ({ writable: true }) },
  });
}

function makeReadinessProbes(
  persistence: ReturnType<typeof createPersistenceSeam>,
  releaseId = 'rel-d10',
): ReadinessProbes {
  return {
    runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
    inspectRoot: () => persistence.inspectRoot(),
    estimateCapacity: async () => ({
      supported: true,
      quotaBytes: 500 * 1024 * 1024,
      usageBytes: 5 * 1024 * 1024,
    }),
    checkServiceWorkerControl: async () => ({ controlled: true, releaseId }),
    verifyOfflineInventory: async () => ({ valid: true, releaseId, assetCount: 6 }),
    checkStorageProtection: async () => ({ state: 'Protected' }),
  };
}

async function seedV1Workspace(idb: IDBFactory) {
  await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V1);
  await seedWorkspaceDb(
    idb,
    1,
    SCHEMA_VERSION_V1,
    ensureWorkspaceV1Stores,
    ['workspace_meta', 'catalog_meta', 'catalog_institutions'],
    (tx) => {
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V1,
        timeZone: 'America/New_York',
        settingsRevision: 2,
        workspaceRevision: 3,
        initializedAt: '2026-11-22T00:00:00.000Z',
        updatedAt: '2026-11-22T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 2,
        seedManifestVersion: 1,
        seededAt: '2026-11-22T00:00:00.000Z',
      });
      tx.objectStore('catalog_institutions').put({
        id: 'inst_1',
        currentLabel: 'Fidelity',
        normalizedLabel: 'fidelity',
        status: 'Active',
        revision: 1,
        createdAt: '2026-11-22T00:00:00.000Z',
        updatedAt: '2026-11-22T00:00:00.000Z',
        history: [],
      });
    },
  );
}

async function seedV5Workspace(idb: IDBFactory) {
  await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V5);
  await seedWorkspaceDb(
    idb,
    1,
    SCHEMA_VERSION_V5,
    ensureWorkspaceV5Stores,
    ['workspace_meta', 'catalog_meta', 'trades', 'journal_entries', 'market_marks'],
    (tx) => {
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V5,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 4,
        initializedAt: '2026-11-20T00:00:00.000Z',
        updatedAt: '2026-11-22T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 2,
        seededAt: '2026-11-20T00:00:00.000Z',
      });
      tx.objectStore('trades').put({
        id: 'trd_v5_1',
        symbol: 'AAPL',
        strategyId: 'strat_long_stock',
        accountId: 'acct_1',
        institutionId: 'inst_1',
        lifecycleState: 'Open',
        factRevision: 2,
        createdAt: '2026-11-20T15:00:00.000Z',
        updatedAt: '2026-11-20T15:00:00.000Z',
      });
      tx.objectStore('journal_entries').put({
        id: 'jrn_v5_1',
        tradeId: 'trd_v5_1',
        entryTypeId: 'plan-reflection',
        definitionId: 'def_plan_v1',
        definitionRevision: 1,
        obligationKey: null,
        responses: { thesis: 'Breakout', invalidation: 'Below 190' },
        recordedAt: '2026-11-20T15:00:00.000Z',
      });
      tx.objectStore('market_marks').put({
        id: 'mrk_v5_1',
        symbol: 'AAPL',
        sessionDate: '2026-11-20',
        price: { num: '205', den: '1' },
        source: 'Manual',
        intent: 'Initial',
        revision: 1,
        effective: true,
        recordedAt: '2026-11-20T21:15:00.000Z',
      });
    },
  );
}

async function seedV6Workspace(idb: IDBFactory) {
  const planDef = buildPlanReflectionDefinitionV1('2026-11-18T00:00:00.000Z');
  const pcDef = buildPositionChangeReflectionDefinitionV1('2026-11-18T00:00:00.000Z');

  await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V6);
  await seedWorkspaceDb(
    idb,
    1,
    SCHEMA_VERSION_V6,
    ensureWorkspaceV6Stores,
    [
      'workspace_meta',
      'catalog_meta',
      'trades',
      'lot_matches',
      'journal_entries',
      'journal_debt',
      'journal_declines',
    ],
    (tx) => {
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V6,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 3,
        initializedAt: '2026-11-18T00:00:00.000Z',
        updatedAt: '2026-11-20T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 2,
        seededAt: '2026-11-18T00:00:00.000Z',
      });
      tx.objectStore('trades').put({
        id: 'trd_v6_closed',
        accountId: 'acct_1',
        institutionId: 'inst_1',
        strategyId: 'strat_long_stock',
        symbol: 'AAPL',
        lifecycleState: 'Closed',
        factRevision: 3,
        createdAt: '2026-11-18T15:00:00.000Z',
        updatedAt: '2026-11-19T19:00:00.000Z',
        closedAt: '2026-11-19T19:00:00.000Z',
        closeReasonId: 'cr_target_reached',
        terminalDisposition: 'Closed via sale of 100 shares',
      });
      tx.objectStore('lot_matches').put({
        id: 'lm_v6_1',
        tradeId: 'trd_v6_closed',
        openingExecutionId: 'ex_1',
        disposalExecutionId: 'ex_2',
        matchedQuantity: { num: '100', den: '1' },
        recordedAt: '2026-11-19T19:00:00.000Z',
      });
      tx.objectStore('journal_entries').put({
        id: 'jrn_v6_1',
        tradeId: 'trd_v6_closed',
        entryTypeId: PLAN_REFLECTION_TYPE_ID,
        definitionId: planDef.id,
        definitionRevision: planDef.revision,
        definitionSnapshot: planDef,
        source: 'PlanConfirmation',
        anchor: { kind: 'Trade', tradeId: 'trd_v6_closed' },
        origin: { kind: 'Plan', factId: 'f_v6_1' },
        responses: { thesis: 'Breakout', invalidation: 'Below 190' },
        recordedAt: '2026-11-18T15:00:00.000Z',
      });
      tx.objectStore('journal_debt').put({
        id: 'debt_v6_pcr',
        tradeId: 'trd_v6_closed',
        entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
        definitionSnapshot: pcDef,
        source: 'PositionChange',
        origin: { kind: 'PositionChange', factId: 'pc_v6_1' },
        status: 'Outstanding',
        createdAt: '2026-11-18T16:00:00.000Z',
      });
      tx.objectStore('journal_declines').put({
        id: 'dec_v6_pcr',
        tradeId: 'trd_v6_closed',
        entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
        source: 'PositionChange',
        origin: { kind: 'PositionChange', factId: 'pc_v6_2' },
        reason: 'Routine scale-in',
        recordedAt: '2026-11-19T16:00:00.000Z',
      });
    },
  );
}

async function seedV7Workspace(idb: IDBFactory) {
  const planDef = buildPlanReflectionDefinitionV1('2026-11-18T00:00:00.000Z');
  const closeReviewDef = buildCloseReviewDefinitionV1('2026-11-18T00:00:00.000Z');

  await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V7);
  await seedWorkspaceDb(
    idb,
    1,
    SCHEMA_VERSION_V7,
    ensureWorkspaceV7Stores,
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
    (tx) => {
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V7,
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
        source: 'TradeClose',
        origin: {
          kind: 'TradeClose',
          tradeId: 'trd_v7_closed_1',
          positionChangeId: 'pc_v7_close_1',
        },
        dueSessionDate: '2026-11-19',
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
        source: 'TradeClose',
        anchor: { kind: 'Trade', tradeId: 'trd_v7_closed_2' },
        origin: {
          kind: 'TradeClose',
          tradeId: 'trd_v7_closed_2',
          positionChangeId: 'pc_v7_close_2',
        },
        obligationKey: closeReviewObligationKey('trd_v7_closed_2'),
        recordedAt: '2026-11-19T22:00:00.000Z',
        responses: {
          takeAgain: 'Yes, as planned',
          workedAndNot: 'Clean follow-through.',
          keyLesson: 'Respect initial stops.',
        },
      });
      tx.objectStore('journal_declines').put({
        id: 'decline_v7_cr',
        tradeId: 'trd_v7_closed_3',
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        source: 'TradeClose',
        origin: {
          kind: 'TradeClose',
          tradeId: 'trd_v7_closed_3',
          positionChangeId: 'pc_v7_close_3',
        },
        obligationKey: closeReviewObligationKey('trd_v7_closed_3'),
        recordedAt: '2026-11-19T22:05:00.000Z',
        reason: 'Routine exit',
      });
    },
  );
}

async function seedV8Workspace(idb: IDBFactory) {
  await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V8);
  await seedWorkspaceDb(
    idb,
    1,
    SCHEMA_VERSION_V8,
    ensureWorkspaceV8Stores,
    ['workspace_meta', 'catalog_meta', 'trades', 'market_meta', 'market_marks', 'market_acknowledgments'],
    (tx) => {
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
    },
  );
}

describe('PersistenceSeam version-table migration engine', () => {
  it('exposes CURRENT_SCHEMA_VERSION = 10 and ordered schema constants', () => {
    expect(SCHEMA_VERSION_V1).toBe(1);
    expect(SCHEMA_VERSION_V2).toBe(2);
    expect(SCHEMA_VERSION_V3).toBe(3);
    expect(SCHEMA_VERSION_V4).toBe(4);
    expect(SCHEMA_VERSION_V5).toBe(5);
    expect(SCHEMA_VERSION_V6).toBe(6);
    expect(SCHEMA_VERSION_V7).toBe(7);
    expect(SCHEMA_VERSION_V8).toBe(8);
    expect(SCHEMA_VERSION_V9).toBe(9);
    expect(SCHEMA_VERSION_V10).toBe(10);
    expect(CURRENT_SCHEMA_VERSION).toBe(10);
  });

  it('migrates v1 -> v2 atomically and rolls back cleanly on injected failure', async () => {
    const idb = new IDBFactory();
    await seedV1Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const failed = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V2,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V1 },
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: SCHEMA_VERSION_V1,
    });

    const succeeded = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V2,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V1 },
    });
    expect(succeeded).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V1,
      toSchemaVersion: SCHEMA_VERSION_V2,
    });
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 2,
      schemaVersion: SCHEMA_VERSION_V2,
    });

    const institutions = await persistence.runReadTransaction(['catalog_institutions'], (tx) =>
      tx.getAll('catalog_institutions'),
    );
    expect(institutions.map((i) => i.currentLabel)).toEqual(['Fidelity']);
  });

  it('upgrades a v1 workspace through every version table entry to v10 while preserving v1 records', async () => {
    const idb = new IDBFactory();
    await seedV1Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const migrated = await persistence.migrateWorkspace();
    expect(migrated).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 10,
      fromSchemaVersion: SCHEMA_VERSION_V1,
      toSchemaVersion: SCHEMA_VERSION_V10,
    });

    const root = await persistence.inspectRoot();
    expect(root).toMatchObject({
      status: 'Present',
      activeGeneration: 10,
      schemaVersion: SCHEMA_VERSION_V10,
    });

    const institutions = await persistence.runReadTransaction(['catalog_institutions'], (tx) =>
      tx.getAll('catalog_institutions'),
    );
    expect(institutions.map((i) => i.currentLabel)).toEqual(['Fidelity']);
  });

  it('migrates v3 -> v4 preserving Open trades & projections and rolling back on injected failure', async () => {
    const idb = new IDBFactory();
    await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V3);
    await seedWorkspaceDb(
      idb,
      1,
      SCHEMA_VERSION_V3,
      ensureWorkspaceV3Stores,
      ['workspace_meta', 'trades', 'proj_trade_analysis_input'],
      (tx) => {
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V3,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2025-11-18T15:00:00.000Z',
          updatedAt: '2025-11-18T15:00:00.000Z',
        });
        tx.objectStore('trades').put({
          id: 'trd-v3-1',
          symbol: 'NVDA',
          lifecycleState: 'Open',
        });
        tx.objectStore('proj_trade_analysis_input').put({
          tradeId: 'trd-v3-1',
          factRevision: 2,
          lifecycleState: 'Open',
          openSharesDisplay: '100',
          executionCount: 1,
          updatedAt: '2025-11-18T15:05:00.000Z',
        });
      },
    );
    const persistence = makeWritablePersistence(idb);

    const failed = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V4,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V3 },
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: SCHEMA_VERSION_V3,
    });

    const ok = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V4,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V3 },
    });
    expect(ok).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V3,
      toSchemaVersion: SCHEMA_VERSION_V4,
    });
    const data = await persistence.runReadTransaction(
      ['trades', 'proj_trade_analysis_input', 'market_marks'],
      async (tx) => ({
        trade: await tx.get('trades', 'trd-v3-1'),
        proj: await tx.get('proj_trade_analysis_input', 'trd-v3-1'),
        marks: await tx.getAll('market_marks'),
      }),
    );
    expect(data.trade?.symbol).toBe('NVDA');
    expect(data.proj?.factRevision).toBe(2);
    expect(data.marks).toEqual([]);
  });

  it('migrates v5 -> v6 creating catalog_close_reasons & lot_matches after rollback', async () => {
    const idb = new IDBFactory();
    await seedV5Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const failed = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V6,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V5 },
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_2');

    const succeeded = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V6,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V5 },
    });
    expect(succeeded).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V5,
      toSchemaVersion: SCHEMA_VERSION_V6,
    });

    const writeNew = await persistence.runWriteTransaction(
      ['lot_matches', 'catalog_close_reasons'],
      async (tx) => {
        tx.put('lot_matches', {
          id: 'lm_post_mig',
          tradeId: 'trd_v5_1',
          openingExecutionId: 'ex_1',
          disposalExecutionId: 'ex_2',
          matchedQuantity: { num: '10', den: '1' },
          recordedAt: '2026-11-23T15:00:00.000Z',
        });
        return tx.getAll('catalog_close_reasons');
      },
    );
    expect(writeNew.status).toBe('Committed');
    if (writeNew.status === 'Committed') {
      expect(writeNew.value).toEqual([]);
    }
  });

  it('migrates v6 -> v7 preserving legacy rows without Fabricating Close Review debt and adding unique by_obligation_key indexes', async () => {
    const idb = new IDBFactory();
    await seedV6Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const migrated = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V7,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V6 },
    });
    expect(migrated).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V6,
      toSchemaVersion: SCHEMA_VERSION_V7,
    });

    const idempotent = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V7,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V6 },
    });
    expect(idempotent).toEqual(migrated);

    const check = await persistence.runReadTransaction(
      ['journal_debt', 'journal_declines', 'trades'],
      async (tx) => ({
        debt: await tx.getAll('journal_debt'),
        declines: await tx.getAll('journal_declines'),
        trades: await tx.getAll('trades'),
      }),
    );
    expect(check.trades[0]?.symbol).toBe('AAPL');
    expect(check.debt.map((d) => d.id)).toEqual(['debt_v6_pcr']);
    expect(check.declines.map((d) => d.id)).toEqual(['dec_v6_pcr']);

    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open('tjv3_ws_gen_2', 7);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      const keylessTx = db.transaction(['journal_debt', 'journal_declines'], 'readwrite');
      keylessTx.objectStore('journal_debt').put({ id: 'legacy-debt-1', tradeId: 't1', status: 'Outstanding' });
      keylessTx.objectStore('journal_debt').put({ id: 'legacy-debt-2', tradeId: 't2', status: 'Outstanding' });
      keylessTx.objectStore('journal_declines').put({ id: 'legacy-dec-1', tradeId: 't1' });
      keylessTx.objectStore('journal_declines').put({ id: 'legacy-dec-2', tradeId: 't2' });
      await new Promise<void>((resolve, reject) => {
        keylessTx.oncomplete = () => resolve();
        keylessTx.onerror = () => reject(keylessTx.error);
      });

      for (const storeName of ['journal_debt', 'journal_declines'] as const) {
        const firstTx = db.transaction(storeName, 'readwrite');
        firstTx.objectStore(storeName).put({ id: `${storeName}-1`, obligationKey: 'close_review::dup' });
        await new Promise<void>((resolve, reject) => {
          firstTx.oncomplete = () => resolve();
          firstTx.onerror = () => reject(firstTx.error);
        });

        const dupError = await new Promise<string | null>((resolve) => {
          const dupTx = db.transaction(storeName, 'readwrite');
          const putReq = dupTx.objectStore(storeName).put({
            id: `${storeName}-2`,
            obligationKey: 'close_review::dup',
          });
          putReq.onsuccess = () => resolve(null);
          putReq.onerror = () => resolve(putReq.error?.name ?? 'UnknownError');
          dupTx.onerror = () => resolve(dupTx.error?.name ?? 'UnknownError');
        });
        expect(dupError).toBe('ConstraintError');
      }
    } finally {
      db.close();
    }
  });

  it('upgrades a live v7 workspace via Workspace.initialize to v10, seeds Option & Spread strategies, and stays idempotent', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);
    const clock = createManualClock('2026-11-24T15:00:00.000Z');
    const persistence = makeWritablePersistence(idb);
    const readiness = createRuntimeReadinessController({
      clock,
      probes: makeReadinessProbes(persistence, 'rel-d9'),
    });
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
    expect(opened.workspaceStatus.capabilities.manifestVersion).toBe(11);
    expect(opened.receipt.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(opened.receipt.seedAdditions).toEqual([
      LONG_CALL_STRATEGY_ID,
      LONG_PUT_STRATEGY_ID,
      CASH_SECURED_PUT_STRATEGY_ID,
      VERTICAL_CALL_DEBIT_STRATEGY_ID,
      VERTICAL_CALL_CREDIT_STRATEGY_ID,
      VERTICAL_PUT_DEBIT_STRATEGY_ID,
      VERTICAL_PUT_CREDIT_STRATEGY_ID,
      'def_position_change_reflection_v1',
      'def_daily_trade_review_v1',
    ]);

    const strategies = await catalog.query({ family: 'Strategy', includeInactive: true });
    expect(strategies.items.map((s) => s.id).sort()).toEqual([
      CASH_SECURED_PUT_STRATEGY_ID,
      LONG_CALL_STRATEGY_ID,
      LONG_PUT_STRATEGY_ID,
      LONG_STOCK_STRATEGY_ID,
      VERTICAL_CALL_CREDIT_STRATEGY_ID,
      VERTICAL_CALL_DEBIT_STRATEGY_ID,
      VERTICAL_PUT_CREDIT_STRATEGY_ID,
      VERTICAL_PUT_DEBIT_STRATEGY_ID,
    ]);

    const reopened = await workspace.initialize({});
    expect(reopened.status).toBe('Opened');
    if (reopened.status === 'Opened') {
      expect(reopened.receipt.seedAdditions).toEqual([]);
    }
  });

  it('migrates v8 -> v9 preserving Manual Marks and Acks while provisioning Market Bars / Provider Config', async () => {
    const idb = new IDBFactory();
    await seedV8Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const first = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V9,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V8 },
    });
    expect(first).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V8,
      toSchemaVersion: SCHEMA_VERSION_V9,
    });

    const row = await persistence.runReadTransaction(
      ['workspace_meta', 'trades', 'market_meta', 'market_marks', 'market_acknowledgments', 'market_bars', 'market_provider_config'],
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
    expect(row.meta?.schemaVersion).toBe(SCHEMA_VERSION_V9);
    expect(row.trades[0]?.symbol).toBe('NVDA');
    expect(row.marketMeta?.snapshotId).toBe(3);
    expect(row.marks[0]).toMatchObject({ symbol: 'NVDA', source: 'Manual', effective: true });
    expect(row.acks[0]?.status).toBe('Active');
    expect(row.bars).toEqual([]);
    expect(row.providerConfig).toBeUndefined();
  });

  it('serializes concurrent migrateWorkspace and concurrent Workspace.initialize callers safely', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const [m1, m2] = await Promise.all([
      persistence.migrateWorkspace({
        targetSchemaVersion: SCHEMA_VERSION_V8,
        expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V7 },
      }),
      persistence.migrateWorkspace({
        targetSchemaVersion: SCHEMA_VERSION_V8,
        expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V7 },
      }),
    ]);
    expect(m1.status).toBe('Migrated');
    expect(m2).toMatchObject({ status: 'Migrated', toGeneration: 2, toSchemaVersion: SCHEMA_VERSION_V8 });

    const idb2 = new IDBFactory();
    await seedV7Workspace(idb2);
    const persistence2 = makeWritablePersistence(idb2);
    const clock = createManualClock('2026-11-24T15:00:00.000Z');
    const makeWs = () =>
      createWorkspace({
        persistence: persistence2,
        readiness: createRuntimeReadinessController({
          clock,
          probes: makeReadinessProbes(persistence2),
        }),
        catalog: createReferenceCatalog({ persistence: persistence2, clock }),
        journal: createJournal({ persistence: persistence2, clock }),
        clock,
        requestPersistentStorage: async () => ({ state: 'Protected' }),
      });

    const [o1, o2] = await Promise.all([makeWs().initialize({}), makeWs().initialize({})]);
    expect(o1.status).toBe('Opened');
    expect(o2.status).toBe('Opened');
    expect(await persistence2.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 4,
      schemaVersion: SCHEMA_VERSION_V10,
    });
  });

  it('aborts pointer flip and deletes candidate DB when afterCopyStep throws', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const failed = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V8,
      afterCopyStep: async () => {
        throw new Error('Candidate seeding failure');
      },
    });
    expect(failed.status).toBe('MigrationBlocked');
    if (failed.status === 'MigrationBlocked') {
      expect(failed.reason).toContain('Candidate seeding failure');
    }
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: SCHEMA_VERSION_V7,
    });
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_2');
  });

  it('returns MigrationBlocked when bootstrap pointer mismatches expected generation or schema version', async () => {
    const idb = new IDBFactory();
    await seedV6Workspace(idb);
    const persistence = makeWritablePersistence(idb);

    const wrongGen = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V7,
      expectedSource: { generation: 99, schemaVersion: SCHEMA_VERSION_V6 },
    });
    expect(wrongGen.status).toBe('MigrationBlocked');
    if (wrongGen.status === 'MigrationBlocked') {
      expect(wrongGen.reason).toContain('Bootstrap pointer changed');
    }

    const wrongSchema = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V7,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V5 },
    });
    expect(wrongSchema.status).toBe('MigrationBlocked');
    if (wrongSchema.status === 'MigrationBlocked') {
      expect(wrongSchema.reason).toContain('Bootstrap pointer schema changed');
    }

    const sameGenAlreadyHigher = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V6,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V5 },
    });
    expect(sameGenAlreadyHigher.status).toBe('MigrationBlocked');
    if (sameGenAlreadyHigher.status === 'MigrationBlocked') {
      expect(sameGenAlreadyHigher.reason).toContain('Bootstrap pointer schema changed');
    }

    const implausibleStepJump = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V6,
      expectedSource: { generation: 0, schemaVersion: SCHEMA_VERSION_V6 },
    });
    expect(implausibleStepJump.status).toBe('MigrationBlocked');
    if (implausibleStepJump.status === 'MigrationBlocked') {
      expect(implausibleStepJump.reason).toContain('Bootstrap pointer changed');
    }
  });

  it('preserves promoted candidate DB and returns Migrated when another caller flips the pointer mid-migration', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);
    const basePersistence = makeWritablePersistence(idb);

    const first = await basePersistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V8,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V7 },
    });
    expect(first.status).toBe('Migrated');

    // Reset pointer back to v7/gen_1 while leaving gen_2 intact, then simulate a racing tab promoting gen_2 mid-read
    await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V7);

    const origDelete = idb.deleteDatabase.bind(idb);
    let gen2DeleteAttempted = false;
    const racingIdb = Object.assign(Object.create(Object.getPrototypeOf(idb)), idb, {
      open: idb.open.bind(idb),
      databases: idb.databases.bind(idb),
      deleteDatabase: (name: string) => {
        if (name === 'tjv3_ws_gen_2') {
          gen2DeleteAttempted = true;
          throw new Error('deleteDatabase should not run once pointer moved to v8/gen_2');
        }
        return origDelete(name);
      },
    }) as IDBFactory;

    const origOpen = racingIdb.open.bind(racingIdb);
    let sourceReadCount = 0;
    racingIdb.open = ((name: string, version?: number) => {
      const req = origOpen(name, version);
      if (name === 'tjv3_ws_gen_1') {
        sourceReadCount += 1;
        if (sourceReadCount === 1) {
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

    const racingPersistence = makeWritablePersistence(racingIdb);
    const raced = await racingPersistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V8,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V7 },
    });
    expect(gen2DeleteAttempted).toBe(false);
    expect(raced).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: SCHEMA_VERSION_V7,
      toSchemaVersion: SCHEMA_VERSION_V8,
    });
  });

  it('returns MigrationBlocked cleanly (instead of rejecting) if bootstrap pointer recheck throws during rollback cleanup', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);

    const origOpen = idb.open.bind(idb);
    let armBootstrapThrow = false;
    let cleanupFaultTriggered = false;
    const flakyIdb = Object.assign(Object.create(Object.getPrototypeOf(idb)), idb, {
      databases: idb.databases.bind(idb),
      deleteDatabase: idb.deleteDatabase.bind(idb),
      open: (name: string, version?: number) => {
        if (name === BOOTSTRAP_DB_NAME && armBootstrapThrow) {
          cleanupFaultTriggered = true;
          throw new Error('Simulated bootstrap read failure during rollback cleanup');
        }
        return origOpen(name, version);
      },
    }) as IDBFactory;

    const persistence = makeWritablePersistence(flakyIdb);
    const res = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V8,
      afterCopyStep: async () => {
        armBootstrapThrow = true;
        throw new Error('Simulated v7->v8 hook failure after candidate copy.');
      },
    });
    expect(cleanupFaultTriggered).toBe(true);
    expect(res.status).toBe('MigrationBlocked');
    if (res.status === 'MigrationBlocked') {
      expect(res.reason).toContain('Simulated v7->v8 hook failure after candidate copy');
    }
  });

  it('completes multi-step migration cleanly when another caller promotes all the way to v9 during the first step', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);

    const origOpen = idb.open.bind(idb);
    let gen1Opens = 0;
    const racingIdb = Object.assign(Object.create(Object.getPrototypeOf(idb)), idb, {
      databases: idb.databases.bind(idb),
      deleteDatabase: idb.deleteDatabase.bind(idb),
      open: (name: string, version?: number) => {
        const req = origOpen(name, version);
        if (name === 'tjv3_ws_gen_1') {
          gen1Opens += 1;
          if (gen1Opens === 1) {
            req.addEventListener('success', () => {
              const pReq = origOpen(BOOTSTRAP_DB_NAME, 1);
              pReq.onsuccess = () => {
                const pDb = pReq.result;
                const tx = pDb.transaction('pointer', 'readwrite');
                tx.objectStore('pointer').put({
                  key: 'active',
                  activeGeneration: 3,
                  schemaVersion: SCHEMA_VERSION_V9,
                });
                tx.oncomplete = () => pDb.close();
              };
            });
          }
        }
        return req;
      },
    }) as IDBFactory;

    const persistence = makeWritablePersistence(racingIdb);
    const res = await persistence.migrateWorkspace({ targetSchemaVersion: SCHEMA_VERSION_V9 });
    expect(res).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 3,
      fromSchemaVersion: SCHEMA_VERSION_V7,
      toSchemaVersion: SCHEMA_VERSION_V9,
    });
  });

  it('preserves the primary migration failure reason in catch even when pointer also diverged', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);

    let pointerMutated = false;
    const persistence = makeWritablePersistence(idb);
    const res = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V8,
      afterCopyStep: async () => {
        await new Promise<void>((resolve, reject) => {
          const pReq = idb.open(BOOTSTRAP_DB_NAME, 1);
          pReq.onsuccess = () => {
            const pDb = pReq.result;
            const tx = pDb.transaction('pointer', 'readwrite');
            tx.objectStore('pointer').put({
              key: 'active',
              activeGeneration: 99,
              schemaVersion: SCHEMA_VERSION_V7,
            });
            tx.oncomplete = () => {
              pointerMutated = true;
              pDb.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error ?? new Error('Pointer mutation failed'));
          };
          pReq.onerror = () => reject(pReq.error ?? new Error('Bootstrap open failed'));
        });
        throw new Error('Simulated v7->v8 hook failure after candidate copy.');
      },
    });
    expect(pointerMutated).toBe(true);
    expect(res.status).toBe('MigrationBlocked');
    if (res.status === 'MigrationBlocked') {
      expect(res.reason).toContain('Simulated v7->v8 hook failure after candidate copy');
    }
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_2');
  });

  it('rejects newer unsupported schema versions with a clear unsupported-schema message', async () => {
    const idb = new IDBFactory();
    await seedBootstrapPointer(idb, 1, 99);
    const persistence = makeWritablePersistence(idb);

    const res = await persistence.migrateWorkspace();
    expect(res.status).toBe('MigrationBlocked');
    if (res.status === 'MigrationBlocked') {
      expect(res.reason).toContain('Unsupported workspace schema version v99');
    }

    const unsupportedTarget = await persistence.migrateWorkspace({
      targetSchemaVersion: 999 as SupportedSchemaVersion,
    });
    expect(unsupportedTarget.status).toBe('MigrationBlocked');
    if (unsupportedTarget.status === 'MigrationBlocked') {
      expect(unsupportedTarget.reason).toContain('Unsupported target schema version');
    }
  });

  it('refuses migrateWorkspace with MigrationBlocked when RuntimeWriteGate is not writable', async () => {
    const idb = new IDBFactory();
    await seedV7Workspace(idb);
    const readOnlyPersistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: {
        checkWritable: () => ({
          writable: false,
          reason: 'RecoveryOnly',
          failedChecks: ['service_worker_control'],
        }),
      },
    });

    const res = await readOnlyPersistence.migrateWorkspace();
    expect(res.status).toBe('MigrationBlocked');
    if (res.status === 'MigrationBlocked') {
      expect(res.reason).toContain('read-only');
    }
    expect(await readOnlyPersistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: SCHEMA_VERSION_V7,
    });
  });

  it('aborts migration without mutating or creating source DB when source DB is missing or version-mismatched', async () => {
    const idb = new IDBFactory();
    await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V7);
    const persistence = makeWritablePersistence(idb);

    const missingRes = await persistence.migrateWorkspace();
    expect(missingRes.status).toBe('MigrationBlocked');
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_1');

    // Now seed pointer at v7 while gen_1 actually sits at v5 (0 < oldVersion < fromSchemaVersion)
    const idbMismatch = new IDBFactory();
    await seedV5Workspace(idbMismatch);
    await seedBootstrapPointer(idbMismatch, 1, SCHEMA_VERSION_V7);
    const mismatchPersistence = makeWritablePersistence(idbMismatch);

    const mismatchRes = await mismatchPersistence.migrateWorkspace();
    expect(mismatchRes.status).toBe('MigrationBlocked');
    const dbMeta = (await idbMismatch.databases()).find((d) => d.name === 'tjv3_ws_gen_1');
    expect(dbMeta?.version).toBe(SCHEMA_VERSION_V5);
  });

  it('upgrades a live v9 workspace via Workspace.initialize to v10, seeds 4 Vertical Spread strategies, and stays idempotent', async () => {
    const idb = new IDBFactory();
    await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V9);
    await seedWorkspaceDb(
      idb,
      1,
      SCHEMA_VERSION_V9,
      ensureWorkspaceV9Stores,
      ['workspace_meta', 'catalog_meta', 'catalog_strategies', 'trades', 'market_provider_config'],
      (tx) => {
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V9,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        });
        tx.objectStore('catalog_meta').put({
          key: 'singleton',
          catalogRevision: 1,
          seedManifestVersion: 4,
          seededAt: '2026-12-01T00:00:00.000Z',
        });
        tx.objectStore('catalog_strategies').put({
          id: LONG_STOCK_STRATEGY_ID,
          productKey: 'long-stock',
          currentLabel: 'Long Stock',
          shape: { roles: [{ instrument: 'Stock', side: 'Long', relativeQuantity: 1 }] },
          policy: { allowsAdjustment: false, allowsRoll: false },
          status: 'Active',
          revision: 1,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        });
        tx.objectStore('trades').put(
          makeTradeRow({
            id: 'trd_v9_single',
            strategyId: LONG_CALL_STRATEGY_ID,
            symbol: 'AAPL',
            lifecycleState: 'Open',
          }),
        );
        tx.objectStore('market_provider_config').put({
          key: 'singleton',
          activeProviderId: null,
          enabled: false,
          status: 'Disabled',
          revision: 1,
          updatedAt: '2026-12-01T00:00:00.000Z',
        });
      },
    );

    const clock = createManualClock('2026-12-07T15:00:00.000Z');
    const persistence = makeWritablePersistence(idb);
    const readiness = createRuntimeReadinessController({
      clock,
      probes: makeReadinessProbes(persistence, 'rel-d11'),
    });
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

    expect(opened.workspaceStatus.schemaVersion).toBe(SCHEMA_VERSION_V10);
    expect(opened.receipt.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(opened.receipt.seedAdditions).toEqual(
      expect.arrayContaining([
        VERTICAL_CALL_DEBIT_STRATEGY_ID,
        VERTICAL_CALL_CREDIT_STRATEGY_ID,
        VERTICAL_PUT_DEBIT_STRATEGY_ID,
        VERTICAL_PUT_CREDIT_STRATEGY_ID,
      ]),
    );

    const tradesAfter = await persistence.runReadTransaction(['trades'], (tx) => tx.getAll('trades'));
    expect(tradesAfter).toHaveLength(1);
    expect(tradesAfter[0]?.symbol).toBe('AAPL');
    expect(tradesAfter[0]?.plannedLegs).toBeUndefined();

    const reopened = await workspace.initialize({});
    expect(reopened.status).toBe('Opened');
    if (reopened.status === 'Opened') {
      expect(reopened.receipt.seedAdditions).toEqual([]);
    }
  });

  it('rolls back v9 -> v10 migration cleanly on injected failure without leaving candidate DB', async () => {
    const idb = new IDBFactory();
    await seedBootstrapPointer(idb, 1, SCHEMA_VERSION_V9);
    await seedWorkspaceDb(
      idb,
      1,
      SCHEMA_VERSION_V9,
      ensureWorkspaceV9Stores,
      ['workspace_meta', 'trades'],
      (tx) => {
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V9,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        });
        tx.objectStore('trades').put(
          makeTradeRow({
            id: 'trd_v9_rb',
            strategyId: LONG_CALL_STRATEGY_ID,
            symbol: 'NVDA',
            lifecycleState: 'Open',
          }),
        );
      },
    );
    const persistence = makeWritablePersistence(idb);
    const failed = await persistence.migrateWorkspace({
      targetSchemaVersion: SCHEMA_VERSION_V10,
      expectedSource: { generation: 1, schemaVersion: SCHEMA_VERSION_V9 },
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');
    expect(await persistence.inspectRoot()).toMatchObject({
      status: 'Present',
      activeGeneration: 1,
      schemaVersion: SCHEMA_VERSION_V9,
    });
    expect((await idb.databases()).map((d) => d.name)).not.toContain('tjv3_ws_gen_2');
  });
});
