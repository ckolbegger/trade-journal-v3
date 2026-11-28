import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildPlanReflectionDefinitionV1,
  buildPositionChangeReflectionDefinitionV1,
  PLAN_REFLECTION_TYPE_ID,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
} from '../../src/journal/journal';
import {
  BOOTSTRAP_DB_NAME,
  createPersistenceSeam,
  ensureWorkspaceV6Stores,
} from '../../src/persistence/idb';
import { migrateWorkspaceV6ToV7 } from '../../src/persistence/migrations';

async function seedSampleV6Workspace(idb: IDBFactory) {
  const planDef = buildPlanReflectionDefinitionV1('2026-11-18T00:00:00.000Z');
  const pcDef = buildPositionChangeReflectionDefinitionV1('2026-11-18T00:00:00.000Z');

  await new Promise<void>((resolve, reject) => {
    const req = idb.open(BOOTSTRAP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('pointer', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('pointer', 'readwrite');
      tx.objectStore('pointer').put({ key: 'active', activeGeneration: 1, schemaVersion: 6 });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });

  await new Promise<void>((resolve, reject) => {
    const req = idb.open('tjv3_ws_gen_1', 6);
    req.onupgradeneeded = () => {
      ensureWorkspaceV6Stores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        [
          'workspace_meta',
          'catalog_meta',
          'trades',
          'lot_matches',
          'journal_entries',
          'journal_debt',
          'journal_declines',
        ],
        'readwrite',
      );
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: 6,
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
      // Pre-D8 closed trade (must be preserved honestly with NO fabricated Close Review debt)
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
      // Legacy PositionChange debts/declines without obligationKey must survive unique index creation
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
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

describe('Generation-isolated migration v6 -> v7 seam', () => {
  it('rolls back cleanly on injected failure leaving v6 pointer and no candidate DB', async () => {
    const idb = new IDBFactory();
    await seedSampleV6Workspace(idb);

    const failed = await migrateWorkspaceV6ToV7({
      indexedDB: idb,
      fromGeneration: 1,
      injectFailureStage: 'after_copy',
    });
    expect(failed.status).toBe('MigrationBlocked');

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
      schemaVersion: 6,
    });
  });

  it('migrates v6 workspace + legacy debts/declines without fabricating Close Review debt', async () => {
    const idb = new IDBFactory();
    await seedSampleV6Workspace(idb);
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    const succeeded = await migrateWorkspaceV6ToV7({
      indexedDB: idb,
      fromGeneration: 1,
    });
    expect(succeeded).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: 6,
      toSchemaVersion: 7,
    });

    const migrated = await persistence.runReadTransaction(
      ['workspace_meta', 'trades', 'lot_matches', 'journal_entries', 'journal_debt', 'journal_declines'],
      async (tx) => ({
        meta: await tx.get('workspace_meta', 'singleton'),
        trades: await tx.getAll('trades'),
        lotMatches: await tx.getAll('lot_matches'),
        entries: await tx.getAll('journal_entries'),
        debt: await tx.getAll('journal_debt'),
        declines: await tx.getAll('journal_declines'),
      }),
    );
    expect(migrated.meta?.schemaVersion).toBe(7);
    expect(migrated.trades[0]?.symbol).toBe('AAPL');
    expect(migrated.trades[0]?.lifecycleState).toBe('Closed');
    expect(migrated.lotMatches).toHaveLength(1);
    expect(migrated.entries).toHaveLength(1);
    expect(migrated.debt.map((d) => d.id)).toEqual(['debt_v6_pcr']);
    expect(migrated.declines.map((d) => d.id)).toEqual(['dec_v6_pcr']);
  });

  it('returns existing v7 migration result idempotently on re-run after pointer flip', async () => {
    const idb = new IDBFactory();
    await seedSampleV6Workspace(idb);
    await migrateWorkspaceV6ToV7({ indexedDB: idb, fromGeneration: 1 });

    const idempotent = await migrateWorkspaceV6ToV7({
      indexedDB: idb,
      fromGeneration: 1,
    });
    expect(idempotent).toEqual({
      status: 'Migrated',
      fromGeneration: 1,
      toGeneration: 2,
      fromSchemaVersion: 6,
      toSchemaVersion: 7,
    });
  });

  it('adds unique by_obligation_key index on journal_debt and journal_declines while allowing legacy keyless rows', async () => {
    const idb = new IDBFactory();
    await seedSampleV6Workspace(idb);

    const res = await migrateWorkspaceV6ToV7({ indexedDB: idb, fromGeneration: 1 });
    expect(res.status).toBe('Migrated');

    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open('tjv3_ws_gen_2', 7);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    const roTx = db.transaction(['journal_debt', 'journal_declines'], 'readonly');
    const debtStore = roTx.objectStore('journal_debt');
    const declinesStore = roTx.objectStore('journal_declines');
    expect(debtStore.indexNames.contains('by_obligation_key')).toBe(true);
    expect(declinesStore.indexNames.contains('by_obligation_key')).toBe(true);
    expect(debtStore.index('by_obligation_key').unique).toBe(true);
    expect(declinesStore.index('by_obligation_key').unique).toBe(true);
    await new Promise<void>((resolve, reject) => {
      roTx.oncomplete = () => resolve();
      roTx.onerror = () => reject(roTx.error);
    });

    // Legacy rows omitting obligationKey must coexist cleanly in both stores
    const keylessTx = db.transaction(['journal_debt', 'journal_declines'], 'readwrite');
    keylessTx.objectStore('journal_debt').put({ id: 'legacy-debt-1', tradeId: 't1', status: 'Outstanding' });
    keylessTx.objectStore('journal_debt').put({ id: 'legacy-debt-2', tradeId: 't2', status: 'Outstanding' });
    keylessTx.objectStore('journal_declines').put({ id: 'legacy-dec-1', tradeId: 't1' });
    keylessTx.objectStore('journal_declines').put({ id: 'legacy-dec-2', tradeId: 't2' });
    await new Promise<void>((resolve, reject) => {
      keylessTx.oncomplete = () => resolve();
      keylessTx.onerror = () => reject(keylessTx.error);
    });

    // Duplicate obligationKey must be rejected with ConstraintError in both stores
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

    db.close();
  });

  it('returns MigrationBlocked when bootstrap pointer mismatches expected generation/version', async () => {
    const idb = new IDBFactory();
    await seedSampleV6Workspace(idb);

    const wrongGen = await migrateWorkspaceV6ToV7({ indexedDB: idb, fromGeneration: 99 });
    expect(wrongGen.status).toBe('MigrationBlocked');
    if (wrongGen.status === 'MigrationBlocked') {
      expect(wrongGen.reason).toContain('Bootstrap pointer changed');
    }
  });
});
