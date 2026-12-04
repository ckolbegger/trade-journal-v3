import {
  BOOTSTRAP_DB_NAME,
  ensureWorkspaceV2Stores,
  ensureWorkspaceV3Stores,
  ensureWorkspaceV4Stores,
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
  WORKSPACE_DB_PREFIX,
} from './idb';
import type { WorkspaceMetaRecord } from '../shared/domain-records';

export type MigrationResult =
  | {
      readonly status: 'Migrated';
      readonly fromGeneration: number;
      readonly toGeneration: number;
      readonly fromSchemaVersion: number;
      readonly toSchemaVersion: number;
    }
  | {
      readonly status: 'MigrationBlocked';
      readonly reason: string;
    };

export interface WorkspaceMigrationOptions {
  readonly indexedDB: IDBFactory;
  readonly fromGeneration: number;
  readonly injectFailureStage?: 'after_copy';
  readonly afterCopyCandidate?: (candidateDb: IDBDatabase) => Promise<void>;
  /** @internal Used when outer coordinator already holds `withWorkspaceMigrationLock`. */
  readonly lockHeld?: boolean;
}

const MIGRATION_LOCK_NAME = 'tjv3_workspace_migration';
let inProcessMigrationChain: Promise<void> = Promise.resolve();

/**
 * Serializes schema migrations across concurrent in-process calls and, when supported
 * by the host runtime, across browser tabs via the Web Locks API.
 */
export async function withWorkspaceMigrationLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = inProcessMigrationChain;
  let releaseInProcess!: () => void;
  inProcessMigrationChain = new Promise<void>((resolve) => {
    releaseInProcess = resolve;
  });
  await prev;
  try {
    const locks =
      typeof globalThis !== 'undefined' &&
      'navigator' in globalThis &&
      globalThis.navigator?.locks &&
      typeof globalThis.navigator.locks.request === 'function'
        ? globalThis.navigator.locks
        : null;
    if (locks) {
      return await locks.request(MIGRATION_LOCK_NAME, () => fn());
    }
    return await fn();
  } finally {
    releaseInProcess();
  }
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB request failed'));
  });
}

function openRaw(
  idb: IDBFactory,
  name: string,
  version: number,
  onUpgrade?: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = idb.open(name, version);
    req.onupgradeneeded = () => {
      onUpgrade?.(req.result);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Failed to open ${name}`));
    req.onblocked = () => reject(new Error(`Opening ${name} was blocked`));
  });
}

function deleteDb(idb: IDBFactory, name: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const req = idb.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

/**
 * Shared generation-isolated forward migration helper.
 * Derives copied stores from `sourceDb.objectStoreNames`, copies all rows into a fresh
 * candidate DB (`gen N+1`) initialized with `ensureTargetStores`, verifies exact row counts
 * via `count()`, and atomically flips `tjv3_bootstrap` to `gen N+1`.
 * Any failure before pointer flip deletes the candidate DB and leaves `gen N` untouched.
 */
async function runCandidateCopyMigration(config: {
  readonly indexedDB: IDBFactory;
  readonly fromGeneration: number;
  readonly fromSchemaVersion: number;
  readonly toSchemaVersion: number;
  readonly ensureTargetStores: (db: IDBDatabase) => void;
  readonly injectFailureStage?: 'after_copy';
  readonly afterCopyCandidate?: (candidateDb: IDBDatabase) => Promise<void>;
  readonly lockHeld?: boolean;
}): Promise<MigrationResult> {
  const exec = () => runCandidateCopyMigrationBody(config);
  return config.lockHeld ? exec() : withWorkspaceMigrationLock(exec);
}

async function runCandidateCopyMigrationBody(config: {
  readonly indexedDB: IDBFactory;
  readonly fromGeneration: number;
  readonly fromSchemaVersion: number;
  readonly toSchemaVersion: number;
  readonly ensureTargetStores: (db: IDBDatabase) => void;
  readonly injectFailureStage?: 'after_copy';
  readonly afterCopyCandidate?: (candidateDb: IDBDatabase) => Promise<void>;
}): Promise<MigrationResult> {
  const {
    indexedDB: idb,
    fromGeneration,
    fromSchemaVersion,
    toSchemaVersion,
    ensureTargetStores,
    injectFailureStage,
    afterCopyCandidate,
  } = config;
  const toGeneration = fromGeneration + 1;
  const sourceName = `${WORKSPACE_DB_PREFIX}${fromGeneration}`;
  const candidateName = `${WORKSPACE_DB_PREFIX}${toGeneration}`;

  let sourceDb: IDBDatabase | undefined;
  let candidateDb: IDBDatabase | undefined;
  let bootstrapDb: IDBDatabase | undefined;
  let pointerFlipped = false;

  try {
    bootstrapDb = await openRaw(idb, BOOTSTRAP_DB_NAME, 1);
    const preCheck = (await reqToPromise(
      bootstrapDb.transaction('pointer', 'readonly').objectStore('pointer').get('active'),
    )) as { activeGeneration?: number; schemaVersion?: number } | undefined;
    bootstrapDb.close();
    bootstrapDb = undefined;

    if (
      preCheck &&
      (preCheck.schemaVersion ?? 0) >= toSchemaVersion &&
      (preCheck.activeGeneration ?? 0) >= toGeneration
    ) {
      pointerFlipped = true;
      return {
        status: 'Migrated',
        fromGeneration,
        toGeneration: preCheck.activeGeneration!,
        fromSchemaVersion,
        toSchemaVersion,
      };
    }
    if (
      preCheck?.activeGeneration !== fromGeneration ||
      preCheck?.schemaVersion !== fromSchemaVersion
    ) {
      return {
        status: 'MigrationBlocked',
        reason: `Bootstrap pointer changed before v${fromSchemaVersion}->v${toSchemaVersion} migration started.`,
      };
    }

    sourceDb = await openRaw(idb, sourceName, fromSchemaVersion);
    const sourceStores = Array.from(sourceDb.objectStoreNames);
    if (!sourceStores.includes('workspace_meta')) {
      sourceDb.close();
      sourceDb = undefined;
      return {
        status: 'MigrationBlocked',
        reason: `Source v${fromSchemaVersion} workspace_meta store is missing; cannot migrate.`,
      };
    }

    const readTx = sourceDb.transaction(sourceStores, 'readonly');
    const storeData = new Map<string, unknown[]>();
    await Promise.all(
      sourceStores.map(async (storeName) => {
        const rows = (await reqToPromise(readTx.objectStore(storeName).getAll())) as unknown[];
        storeData.set(storeName, rows);
      }),
    );
    sourceDb.close();
    sourceDb = undefined;

    const metaRows = (storeData.get('workspace_meta') ?? []) as WorkspaceMetaRecord[];
    const workspaceMeta = metaRows.find((r) => r.key === 'singleton');
    if (!workspaceMeta) {
      return {
        status: 'MigrationBlocked',
        reason: `Source v${fromSchemaVersion} workspace_meta singleton is missing; cannot migrate.`,
      };
    }

    // Re-check bootstrap pointer before deleting candidateName so a racing tab without Web Locks
    // cannot delete an already-promoted generation.
    const preDeleteBootstrap = await openRaw(idb, BOOTSTRAP_DB_NAME, 1);
    const preDeletePtr = await new Promise<
      { activeGeneration?: number; schemaVersion?: number } | undefined
    >((resolve, reject) => {
      const tx = preDeleteBootstrap.transaction('pointer', 'readonly');
      const getReq = tx.objectStore('pointer').get('active');
      getReq.onsuccess = () =>
        resolve(getReq.result as { activeGeneration?: number; schemaVersion?: number } | undefined);
      getReq.onerror = () =>
        reject(getReq.error ?? new Error(`Bootstrap pointer v${toSchemaVersion} recheck failed`));
    }).finally(() => {
      preDeleteBootstrap.close();
    });
    if (
      preDeletePtr &&
      (preDeletePtr.schemaVersion ?? 0) >= toSchemaVersion &&
      (preDeletePtr.activeGeneration ?? 0) >= toGeneration
    ) {
      return {
        status: 'Migrated',
        fromGeneration,
        toGeneration: preDeletePtr.activeGeneration!,
        fromSchemaVersion,
        toSchemaVersion,
      };
    }
    if (
      preDeletePtr?.activeGeneration !== fromGeneration ||
      preDeletePtr?.schemaVersion !== fromSchemaVersion
    ) {
      return {
        status: 'MigrationBlocked',
        reason: `Workspace pointer changed from gen ${fromGeneration} v${fromSchemaVersion} to gen ${String(preDeletePtr?.activeGeneration ?? 'none')} v${String(preDeletePtr?.schemaVersion ?? 'none')} before migration.`,
      };
    }

    await deleteDb(idb, candidateName);
    candidateDb = await openRaw(idb, candidateName, toSchemaVersion, ensureTargetStores);

    const missingInTarget = sourceStores.filter((s) => !candidateDb!.objectStoreNames.contains(s));
    if (missingInTarget.length > 0) {
      throw new Error(
        `Candidate v${toSchemaVersion} schema lacks source stores: ${missingInTarget.join(', ')}`,
      );
    }

    await new Promise<void>((resolve, reject) => {
      const tx = candidateDb!.transaction(sourceStores, 'readwrite');
      for (const storeName of sourceStores) {
        const rows = storeData.get(storeName) ?? [];
        const objStore = tx.objectStore(storeName);
        for (const row of rows) {
          if (storeName === 'workspace_meta') {
            objStore.put({ ...(row as WorkspaceMetaRecord), schemaVersion: toSchemaVersion });
          } else {
            objStore.put(row);
          }
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error(`Candidate v${toSchemaVersion} migration write failed`));
      tx.onabort = () =>
        reject(tx.error ?? new Error(`Candidate v${toSchemaVersion} migration write aborted`));
    });

    // Controlled failure hook for rollback verification (AC-REST-004)
    if (injectFailureStage === 'after_copy') {
      throw new Error(
        `Injected v${fromSchemaVersion}->v${toSchemaVersion} migration failure after candidate copy.`,
      );
    }

    // Verify exact row counts across all copied stores before pointer flip
    const verifyTx = candidateDb.transaction(sourceStores, 'readonly');
    const countsOk = await Promise.all(
      sourceStores.map(async (storeName) => {
        const copied = await reqToPromise(verifyTx.objectStore(storeName).count());
        return copied === (storeData.get(storeName)?.length ?? 0);
      }),
    );
    if (countsOk.some((ok) => !ok)) {
      throw new Error(`Candidate v${toSchemaVersion} migration verification count mismatch.`);
    }

    if (afterCopyCandidate) {
      await afterCopyCandidate(candidateDb);
    }

    candidateDb.close();
    candidateDb = undefined;

    bootstrapDb = await openRaw(idb, BOOTSTRAP_DB_NAME, 1);
    let casAbortReason: string | null = null;
    const casOutcome = await new Promise<'Flipped' | number>((resolve, reject) => {
      const tx = bootstrapDb!.transaction('pointer', 'readwrite');
      const store = tx.objectStore('pointer');
      const getReq = store.get('active');
      let outcome: 'Flipped' | number = 'Flipped';
      getReq.onsuccess = () => {
        const current = getReq.result as
          | { activeGeneration?: number; schemaVersion?: number }
          | undefined;
        if (
          current &&
          (current.schemaVersion ?? 0) >= toSchemaVersion &&
          (current.activeGeneration ?? 0) >= toGeneration
        ) {
          pointerFlipped = true;
          outcome = current.activeGeneration!;
          return;
        }
        if (
          current?.activeGeneration !== fromGeneration ||
          current?.schemaVersion !== fromSchemaVersion
        ) {
          casAbortReason = `Bootstrap pointer changed concurrently to gen ${String(current?.activeGeneration ?? 'none')} v${String(current?.schemaVersion ?? 'none')}.`;
          tx.abort();
          return;
        }
        store.put({
          key: 'active',
          activeGeneration: toGeneration,
          schemaVersion: toSchemaVersion,
        });
      };
      getReq.onerror = () =>
        reject(getReq.error ?? new Error(`Bootstrap pointer v${toSchemaVersion} read failed`));
      tx.oncomplete = () => resolve(outcome);
      tx.onerror = () =>
        reject(tx.error ?? new Error(casAbortReason ?? `Bootstrap pointer v${toSchemaVersion} flip failed`));
      tx.onabort = () =>
        reject(tx.error ?? new Error(casAbortReason ?? `Bootstrap pointer v${toSchemaVersion} flip aborted`));
    });
    pointerFlipped = true;
    bootstrapDb.close();
    bootstrapDb = undefined;

    return {
      status: 'Migrated',
      fromGeneration,
      toGeneration: casOutcome === 'Flipped' ? toGeneration : casOutcome,
      fromSchemaVersion,
      toSchemaVersion,
    };
  } catch (error) {
    sourceDb?.close();
    candidateDb?.close();
    bootstrapDb?.close();
    if (!pointerFlipped) {
      // Re-check bootstrap pointer before deleting candidateName so a racing tab without Web Locks
    // cannot delete an already-promoted generation.
    const preDeleteBootstrap = await openRaw(idb, BOOTSTRAP_DB_NAME, 1);
    const preDeletePtr = await new Promise<
      { activeGeneration?: number; schemaVersion?: number } | undefined
    >((resolve, reject) => {
      const tx = preDeleteBootstrap.transaction('pointer', 'readonly');
      const getReq = tx.objectStore('pointer').get('active');
      getReq.onsuccess = () =>
        resolve(getReq.result as { activeGeneration?: number; schemaVersion?: number } | undefined);
      getReq.onerror = () =>
        reject(getReq.error ?? new Error(`Bootstrap pointer v${toSchemaVersion} recheck failed`));
    }).finally(() => {
      preDeleteBootstrap.close();
    });
    if (
      preDeletePtr &&
      (preDeletePtr.schemaVersion ?? 0) >= toSchemaVersion &&
      (preDeletePtr.activeGeneration ?? 0) >= toGeneration
    ) {
      return {
        status: 'Migrated',
        fromGeneration,
        toGeneration: preDeletePtr.activeGeneration!,
        fromSchemaVersion,
        toSchemaVersion,
      };
    }
    if (
      preDeletePtr?.activeGeneration !== fromGeneration ||
      preDeletePtr?.schemaVersion !== fromSchemaVersion
    ) {
      return {
        status: 'MigrationBlocked',
        reason: `Workspace pointer changed from gen ${fromGeneration} v${fromSchemaVersion} to gen ${String(preDeletePtr?.activeGeneration ?? 'none')} v${String(preDeletePtr?.schemaVersion ?? 'none')} before migration.`,
      };
    }

    await deleteDb(idb, candidateName);
    }
    return {
      status: 'MigrationBlocked',
      reason:
        error instanceof Error
          ? error.message
          : `v${fromSchemaVersion}->v${toSchemaVersion} migration failed; prior workspace intact.`,
    };
  }
}

export function migrateWorkspaceV1ToV2(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V1,
    toSchemaVersion: SCHEMA_VERSION_V2,
    ensureTargetStores: ensureWorkspaceV2Stores,
  });
}

export function migrateWorkspaceV2ToV3(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V2,
    toSchemaVersion: SCHEMA_VERSION_V3,
    ensureTargetStores: ensureWorkspaceV3Stores,
  });
}

export function migrateWorkspaceV3ToV4(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V3,
    toSchemaVersion: SCHEMA_VERSION_V4,
    ensureTargetStores: ensureWorkspaceV4Stores,
  });
}

export function migrateWorkspaceV4ToV5(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V4,
    toSchemaVersion: SCHEMA_VERSION_V5,
    ensureTargetStores: ensureWorkspaceV5Stores,
  });
}

export function migrateWorkspaceV5ToV6(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V5,
    toSchemaVersion: SCHEMA_VERSION_V6,
    ensureTargetStores: ensureWorkspaceV6Stores,
  });
}

export function migrateWorkspaceV6ToV7(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V6,
    toSchemaVersion: SCHEMA_VERSION_V7,
    ensureTargetStores: ensureWorkspaceV7Stores,
  });
}

export function migrateWorkspaceV7ToV8(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V7,
    toSchemaVersion: SCHEMA_VERSION_V8,
    ensureTargetStores: ensureWorkspaceV8Stores,
  });
}

export function migrateWorkspaceV8ToV9(
  options: WorkspaceMigrationOptions,
): Promise<MigrationResult> {
  return runCandidateCopyMigration({
    ...options,
    fromSchemaVersion: SCHEMA_VERSION_V8,
    toSchemaVersion: SCHEMA_VERSION_V9,
    ensureTargetStores: ensureWorkspaceV9Stores,
  });
}
