import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  BOOTSTRAP_DB_NAME,
  CURRENT_SCHEMA_VERSION,
  SCHEMA_VERSION_V1,
  SCHEMA_VERSION_V3,
  SCHEMA_VERSION_V8,
  WORKSPACE_DB_PREFIX,
  createPersistenceSeam,
  ensureWorkspaceV3Stores,
  ensureWorkspaceV8Stores,
} from '../../src/persistence/idb';
import {
  createRuntimeReadinessController,
  type ReadinessProbes,
} from '../../src/runtime/readiness';
import { createReferenceCatalog } from '../../src/catalog/reference-catalog';
import {
  CLOSE_REVIEW_TYPE_ID,
  createJournal,
  DAILY_TRADE_REVIEW_TYPE_ID,
  JOURNAL_SEED_MANIFEST_VERSION,
  PLAN_REFLECTION_TYPE_ID,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
} from '../../src/journal/journal';
import { createWorkspace } from '../../src/workspace/workspace';
import { createManualClock } from '../../src/shared/clock';
import type { StorageProtectionStatus } from '../../src/shared/result';

function createWorkspaceHarness(options: {
  swControlled?: boolean;
  protection?: StorageProtectionStatus;
  persistGrants?: boolean;
} = {}) {
  const clock = createManualClock('2026-11-23T15:00:00.000Z');
  const idb = new IDBFactory();
  let swControlled = options.swControlled ?? true;
  let protection: StorageProtectionStatus = options.protection ?? {
    state: 'BestEffort',
    reason: 'Browser storage is currently best-effort.',
  };
  let persistGrants = options.persistGrants ?? true;

  const gateHolder: { checkWritable: ReturnType<typeof createRuntimeReadinessController>['checkWritable'] } = {
    checkWritable: () => ({
      writable: false,
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    }),
  };
  const persistence = createPersistenceSeam({
    indexedDB: idb,
    writeGate: { checkWritable: () => gateHolder.checkWritable() },
  });

  const probes: ReadinessProbes = {
    runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
    inspectRoot: () => persistence.inspectRoot(),
    estimateCapacity: async () => ({
      supported: true,
      quotaBytes: 500 * 1024 * 1024,
      usageBytes: 5 * 1024 * 1024,
    }),
    checkServiceWorkerControl: async () =>
      swControlled
        ? { controlled: true, releaseId: 'rel-d1-test' }
        : { controlled: false, reason: 'No active service worker controller.' },
    verifyOfflineInventory: async () => ({
      valid: true,
      releaseId: 'rel-d1-test',
      assetCount: 4,
    }),
    checkStorageProtection: async () => protection,
  };

  const readiness = createRuntimeReadinessController({ clock, probes });
  gateHolder.checkWritable = () => readiness.checkWritable();
  const catalog = createReferenceCatalog({ persistence, clock });
  const journal = createJournal({ persistence, clock });
  const workspace = createWorkspace({
    persistence,
    readiness,
    catalog,
    journal,
    clock,
    requestPersistentStorage: async () => {
      if (protection.state === 'Protected') {
        return { state: 'Protected' };
      }
      if (persistGrants) {
        protection = { state: 'Protected' };
        return protection;
      }
      return protection;
    },
  });

  return {
    idb,
    persistence,
    workspace,
    catalog,
    readiness,
    clock,
    setSwControlled: (next: boolean) => {
      swControlled = next;
    },
    setPersistGrants: (next: boolean) => {
      persistGrants = next;
    },
  };
}

describe('Workspace seam', () => {
  it('blocks initialization with RuntimeNotWritable when RuntimeReadiness fails, creating no workspace', async () => {
    const { workspace } = createWorkspaceHarness({ swControlled: false });

    const init = await workspace.initialize({ proposedTimeZone: 'America/New_York' });
    expect(init.status).toBe('RuntimeNotWritable');
    if (init.status === 'RuntimeNotWritable') {
      expect(init.reason).toBe('Unsupported');
    }

    const status = await workspace.getStatus();
    expect(status.status).toBe('Unsupported');
  });

  it('requires a valid IANA time zone on first run and opens in NeedsInstitutionAndAccount state', async () => {
    const { workspace, catalog } = createWorkspaceHarness();

    const missingTz = await workspace.initialize({});
    expect(missingTz.status).toBe('TimeZoneSelectionRequired');

    const badTz = await workspace.initialize({ proposedTimeZone: 'Mars/Olympus_Mons' });
    expect(badTz.status).toBe('Rejected');

    const opened = await workspace.initialize({ proposedTimeZone: 'America/New_York' });
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;
    expect(opened.fresh).toBe(true);
    expect(opened.workspaceStatus.timeZone).toBe('America/New_York');
    expect(opened.workspaceStatus.onboardingState).toBe('NeedsInstitutionAndAccount');

    const freshCloseReasons = await catalog.query({ family: 'CloseReason', includeInactive: false });
    expect(freshCloseReasons.items).toHaveLength(4);
    expect(opened.receipt.seedAdditions).toContain('cr_target_reached');

    // Adding an Institution + Account transitions onboarding to ReadyForTradePlanning.
    const inst = await catalog.save({ kind: 'CreateInstitution', label: 'Fidelity' });
    if (inst.status !== 'Saved' || inst.family !== 'Institution') throw new Error('expected inst');
    await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst.record.id,
      label: 'Individual',
    });

    const afterAccounts = await workspace.getStatus();
    expect(afterAccounts.status).toBe('Ready');
    if (afterAccounts.status === 'Ready') {
      expect(afterAccounts.workspaceStatus.onboardingState).toBe('ReadyForTradePlanning');
      expect(afterAccounts.workspaceStatus.selectableAccountCount).toBe(1);
    }
  });

  it('initializes workspace_meta at schemaVersion 8 and seeds all four Entry Definitions', async () => {
    const { workspace, persistence } = createWorkspaceHarness();
    const opened = await workspace.initialize({ proposedTimeZone: 'America/New_York' });
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;

    const meta = await persistence.runReadTransaction(['workspace_meta', 'journal_meta', 'journal_definitions'], async (tx) => ({
      workspaceMeta: await tx.get('workspace_meta', 'singleton'),
      journalMeta: await tx.get('journal_meta', 'singleton'),
      defs: await tx.getAll('journal_definitions'),
    }));
    expect(meta.workspaceMeta?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(meta.workspaceMeta?.schemaVersion).toBe(opened.workspaceStatus.capabilities.schemaVersion);
    expect(meta.journalMeta?.seedManifestVersion).toBe(JOURNAL_SEED_MANIFEST_VERSION);
    expect(meta.defs.map((d) => d.entryTypeId).sort()).toEqual([
      CLOSE_REVIEW_TYPE_ID,
      DAILY_TRADE_REVIEW_TYPE_ID,
      PLAN_REFLECTION_TYPE_ID,
      POSITION_CHANGE_REFLECTION_TYPE_ID,
    ].sort());
  });

  it('advertises the D11 capability manifest with schemaVersion 10 and required operations', async () => {
    const { workspace } = createWorkspaceHarness();
    const opened = await workspace.initialize({ proposedTimeZone: 'America/New_York' });
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;

    expect(opened.workspaceStatus.capabilities.manifestVersion).toBe(11);
    expect(opened.workspaceStatus.capabilities.releaseDeliverable).toBe('D11');
    expect(opened.workspaceStatus.capabilities.schemaVersion).toBe(10);
    expect(opened.workspaceStatus.capabilities.operations).toEqual(
      expect.arrayContaining([
        'MarketData.getProviderConfiguration',
        'MarketData.configureProvider',
        'MarketData.recover',
        'TradeAnalysis.replay',
        'TradeViewsAndReporting.replayTrade',
        'DailyReview.save',
      ]),
    );
  });

  it('saves time zone with optimistic revision, returns complete post-commit status, and enters RecoveryOnly if readiness later fails', async () => {
    const { workspace, setSwControlled } = createWorkspaceHarness();
    await workspace.initialize({ proposedTimeZone: 'America/New_York' });

    const saved = await workspace.saveSettings({
      timeZone: 'America/Chicago',
      expectedSettingsRevision: 1,
    });
    expect(saved.status).toBe('Saved');
    if (saved.status !== 'Saved') return;
    expect(saved.workspaceStatus.timeZone).toBe('America/Chicago');
    expect(saved.workspaceStatus.settingsRevision).toBe(2);

    const unchanged = await workspace.saveSettings({
      timeZone: 'America/Chicago',
      expectedSettingsRevision: 2,
    });
    expect(unchanged.status).toBe('Unchanged');

    const conflict = await workspace.saveSettings({
      timeZone: 'America/Los_Angeles',
      expectedSettingsRevision: 1,
    });
    expect(conflict).toEqual({
      status: 'Conflict',
      currentTimeZone: 'America/Chicago',
      currentSettingsRevision: 2,
    });

    // Concurrent saves against the same expectedSettingsRevision must allow only one Saved and one Conflict
    const [s1, s2] = await Promise.all([
      workspace.saveSettings({ timeZone: 'America/Denver', expectedSettingsRevision: 2 }),
      workspace.saveSettings({ timeZone: 'America/Los_Angeles', expectedSettingsRevision: 2 }),
    ]);
    expect([s1.status, s2.status].sort()).toEqual(['Conflict', 'Saved']);
    const winnerTz =
      s1.status === 'Saved'
        ? s1.workspaceStatus.timeZone
        : s2.status === 'Saved'
          ? s2.workspaceStatus.timeZone
          : '';

    // Simulate readiness degradation on relaunch: existing workspace becomes RecoveryOnly.
    setSwControlled(false);
    const relaunched = await workspace.initialize({});
    expect(relaunched.status).toBe('RuntimeNotWritable');
    if (relaunched.status === 'RuntimeNotWritable') {
      expect(relaunched.reason).toBe('RecoveryOnly');
    }

    const status = await workspace.getStatus();
    expect(status.status).toBe('RecoveryOnly');
    if (status.status === 'RecoveryOnly') {
      expect(status.workspaceStatus.timeZone).toBe(winnerTz);
    }

    // Writes must fail with RuntimeNotWritable in RecoveryOnly.
    const blockedSave = await workspace.saveSettings({
      timeZone: 'America/Phoenix',
      expectedSettingsRevision: 3,
    });
    expect(blockedSave.status).toBe('RuntimeNotWritable');
  });

  it('handles requestDurability honestly as Improved, AlreadyProtected, or NotImproved', async () => {
    const { workspace, setPersistGrants } = createWorkspaceHarness({ persistGrants: false });
    await workspace.initialize({ proposedTimeZone: 'America/New_York' });

    const denied = await workspace.requestDurability();
    expect(denied.status).toBe('NotImproved');
    expect(denied.currentProtection.state).toBe('BestEffort');

    setPersistGrants(true);
    const granted = await workspace.requestDurability();
    expect(granted.status).toBe('Improved');
    expect(granted.currentProtection.state).toBe('Protected');

    const already = await workspace.requestDurability();
    expect(already.status).toBe('AlreadyProtected');
    expect(already.currentProtection.state).toBe('Protected');
  });

  it('chains a genuine v1 workspace through v1->v6 on Workspace.initialize preserving catalog records and seeding Close Reasons', async () => {
    const { idb, persistence, workspace, catalog } = createWorkspaceHarness();

    await seedBootstrapPointerHelper(idb, 1, SCHEMA_VERSION_V1);

    await new Promise<void>((resolve, reject) => {
      const req = idb.open(`${WORKSPACE_DB_PREFIX}1`, SCHEMA_VERSION_V1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('workspace_meta', { keyPath: 'key' });
        db.createObjectStore('catalog_meta', { keyPath: 'key' });
        db.createObjectStore('catalog_institutions', { keyPath: 'id' });
        db.createObjectStore('catalog_accounts', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(
          ['workspace_meta', 'catalog_institutions', 'catalog_accounts'],
          'readwrite',
        );
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V1,
          timeZone: 'America/Chicago',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.objectStore('catalog_institutions').put({
          id: 'inst-v1-1',
          currentLabel: 'Schwab',
          status: 'Active',
          createdAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.objectStore('catalog_accounts').put({
          id: 'acct-v1-1',
          institutionId: 'inst-v1-1',
          currentLabel: 'IRA',
          status: 'Active',
          createdAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('v1 seed failed'));
      };
      req.onerror = () => reject(req.error ?? new Error('v1 open failed'));
    });

    const opened = await workspace.initialize({});
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;
    expect(opened.workspaceStatus.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.workspaceStatus.timeZone).toBe('America/Chicago');

    const root = await persistence.inspectRoot();
    expect(root.status).toBe('Present');
    if (root.status === 'Present') {
      expect(root.activeGeneration).toBe(10);
      expect(root.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    }

    const insts = await catalog.query({ family: 'Institution', includeInactive: true });
    expect(insts.family).toBe('Institution');
    if (insts.family === 'Institution') {
      expect(insts.items.map((i) => i.currentLabel)).toEqual(['Schwab']);
    }

    const reasons = await catalog.query({ family: 'CloseReason', includeInactive: false });
    expect(reasons.family).toBe('CloseReason');
    if (reasons.family === 'CloseReason') {
      expect(reasons.items.map((r) => r.currentLabel)).toEqual([
        'Stop Triggered',
        'Target Reached',
        'Thesis Invalidated',
        'Time-Based Exit',
      ]);
    }
  });

  it('upgrades a genuine v3 workspace to v8 on Workspace.initialize preserving trades and projections', async () => {
    const { idb, persistence, workspace, catalog } = createWorkspaceHarness();

    await seedBootstrapPointerHelper(idb, 1, SCHEMA_VERSION_V3);

    await new Promise<void>((resolve, reject) => {
      const req = idb.open(`${WORKSPACE_DB_PREFIX}1`, SCHEMA_VERSION_V3);
      req.onupgradeneeded = () => {
        ensureWorkspaceV3Stores(req.result);
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(
          ['workspace_meta', 'trades', 'proj_trade_analysis_input'],
          'readwrite',
        );
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V3,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.objectStore('trades').put({
          id: 'trd-v3-open',
          symbol: 'NVDA',
          lifecycleState: 'Open',
        });
        tx.objectStore('proj_trade_analysis_input').put({
          tradeId: 'trd-v3-open',
          factRevision: 2,
          lifecycleState: 'Open',
          openSharesDisplay: '100',
          executionCount: 1,
          updatedAt: '2026-11-20T15:05:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('v3 seed failed'));
      };
      req.onerror = () => reject(req.error ?? new Error('v3 open failed'));
    });

    const opened = await workspace.initialize({});
    expect(opened.status).toBe('Opened');
    if (opened.status !== 'Opened') return;
    const root = await persistence.inspectRoot();
    expect(root.status).toBe('Present');
    if (root.status === 'Present') {
      expect(root.activeGeneration).toBe(8);
      expect(root.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(root.schemaVersion).toBe(opened.workspaceStatus.capabilities.schemaVersion);
    }

    const { trade, proj, dtrDefs } = await persistence.runReadTransaction(
      ['trades', 'proj_trade_analysis_input', 'journal_definitions'],
      async (tx) => ({
        trade: await tx.get('trades', 'trd-v3-open'),
        proj: await tx.get('proj_trade_analysis_input', 'trd-v3-open'),
        dtrDefs: await tx.getAll('journal_definitions'),
      }),
    );
    expect(trade?.symbol).toBe('NVDA');
    expect(proj?.openSharesDisplay).toBe('100');
    const dtr = dtrDefs.find((d) => d.entryTypeId === 'entry_type_daily_trade_review');
    expect(dtr?.revision).toBe(2);

    const upgradedReasons = await catalog.query({ family: 'CloseReason', includeInactive: false });
    expect(upgradedReasons.family).toBe('CloseReason');
    if (upgradedReasons.family === 'CloseReason') {
      expect(upgradedReasons.items).toHaveLength(4);
    }
    expect(opened.receipt.seedAdditions).toContain('def_plan_reflection_v1');
    expect(opened.receipt.seedAdditions).toContain('def_close_review_v1');
  });

  it('returns MigrationBlocked if post-migration inspectRoot returns IntegrityBlocked', async () => {
    const { idb, clock, readiness, catalog } = createWorkspaceHarness();
    // Seed a valid v3 pointer + v3 gen_1 DB so readiness.evaluate() sees Writable + Present
    await seedBootstrapPointerHelper(idb, 1, SCHEMA_VERSION_V3);
    await new Promise<void>((resolve, reject) => {
      const req = idb.open(`${WORKSPACE_DB_PREFIX}1`, SCHEMA_VERSION_V3);
      req.onupgradeneeded = () => ensureWorkspaceV3Stores(req.result);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('workspace_meta', 'readwrite');
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V3,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('seed v3 gen_1 failed'));
      };
    });

    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    let inspectCalls = 0;
    const origInspect = persistence.inspectRoot.bind(persistence);
    const wrappedPersistence = {
      ...persistence,
      inspectRoot: async () => {
        inspectCalls += 1;
        if (inspectCalls === 1) {
          return { status: 'IntegrityBlocked' as const, reason: 'Concurrent corruption' };
        }
        return origInspect();
      },
    };
    const ws = createWorkspace({
      persistence: wrappedPersistence,
      readiness,
      catalog,
      journal: createJournal({ persistence: wrappedPersistence, clock }),
      clock,
      requestPersistentStorage: async () => ({ state: 'Protected' }),
    });
    const res = await ws.initialize({});
    expect(inspectCalls).toBe(1);
    expect(res.status).toBe('MigrationBlocked');
    if (res.status === 'MigrationBlocked') {
      expect(res.reason).toContain('Post-migration');
    }
  });

  it('refreshes activeMeta and schemaVersion when another caller completes migration right before migrateWorkspace runs', async () => {
    const { idb, clock } = createWorkspaceHarness();
    await seedBootstrapPointerHelper(idb, 1, SCHEMA_VERSION_V8);
    await new Promise<void>((resolve, reject) => {
      const req = idb.open(`${WORKSPACE_DB_PREFIX}1`, SCHEMA_VERSION_V8);
      req.onupgradeneeded = () => ensureWorkspaceV8Stores(req.result);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('workspace_meta', 'readwrite');
        tx.objectStore('workspace_meta').put({
          key: 'singleton',
          schemaVersion: SCHEMA_VERSION_V8,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-11-20T15:00:00.000Z',
          updatedAt: '2026-11-20T15:00:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error('seed v8 gen_1 failed'));
      };
      req.onerror = () => reject(req.error ?? new Error('open v8 gen_1 failed'));
    });

    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    let upgradedBetweenChecks = false;
    const origMigrate = persistence.migrateWorkspace.bind(persistence);
    const wrappedPersistence = {
      ...persistence,
      migrateWorkspace: async (options?: Parameters<typeof origMigrate>[0]) => {
        // Simulate another caller completing v8 -> v9 right before this caller migrates
        const raced = await origMigrate();
        upgradedBetweenChecks =
          raced.status === 'Migrated' && raced.toSchemaVersion === CURRENT_SCHEMA_VERSION;
        return origMigrate(options);
      },
    };
    const localReadiness = createRuntimeReadinessController({
      clock,
      probes: {
        runStorageDiagnostic: () => wrappedPersistence.runDiagnosticProbe(),
        inspectRoot: () => wrappedPersistence.inspectRoot(),
        estimateCapacity: async () => ({ supported: true, quotaBytes: 500 * 1024 * 1024, usageBytes: 1024 }),
        checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-test' }),
        verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-test', assetCount: 4 }),
        checkStorageProtection: async () => ({ state: 'Protected' }),
      },
    });

    const localCatalog = createReferenceCatalog({ persistence: wrappedPersistence, clock });
    const localJournal = createJournal({ persistence: wrappedPersistence, clock });
    const ws = createWorkspace({
      persistence: wrappedPersistence,
      readiness: localReadiness,
      catalog: localCatalog,
      journal: localJournal,
      clock,
      requestPersistentStorage: async () => ({ state: 'Protected' }),
    });
    const opened = await ws.initialize({});
    expect(upgradedBetweenChecks).toBe(true);
    expect(opened.status).toBe('Opened');
    if (opened.status === 'Opened') {
      expect(opened.receipt.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(opened.workspaceStatus.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(opened.workspaceStatus.binding.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    }
  });

  it('preserves existing catalogRevision and seededAt when fresh initialize runs over pre-seeded catalog stores', async () => {
    const { clock, persistence, readiness, catalog, workspace } = createWorkspaceHarness();
    await readiness.evaluate();

    const preSeed = await persistence.runWriteTransaction(
      ['catalog_meta', 'catalog_strategies', 'catalog_close_reasons'],
      (tx) => catalog.stageSeedDefaultsInTx(tx, '2026-10-01T12:00:00.000Z'),
    );
    expect(preSeed.status).toBe('Committed');
    clock.advanceMs(86_400_000);

    const opened = await workspace.initialize({ proposedTimeZone: 'America/New_York' });
    expect(opened.status).toBe('Opened');
    if (opened.status === 'Opened') {
      expect(opened.fresh).toBe(true);
      expect(opened.workspaceStatus.binding.catalogRevision).toBe(1);
    }

    const metaSnap = await persistence.runReadTransaction(
      ['catalog_meta'],
      (tx) => catalog.loadSnapshotInTx(tx, { families: [], includeMeta: true }),
    );
    expect(metaSnap.catalogRevision).toBe(1);
    expect(metaSnap.seededAt).toBe('2026-10-01T12:00:00.000Z');
  });
});

async function seedBootstrapPointerHelper(idb: IDBFactory, gen: number, schemaVersion: number) {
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
      tx.objectStore('pointer').put({ key: 'active', activeGeneration: gen, schemaVersion });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('seed pointer failed'));
    };
    req.onerror = () => reject(req.error ?? new Error('seed bootstrap open failed'));
  });
}
