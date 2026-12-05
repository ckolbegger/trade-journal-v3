import type {
  MigrationResult,
  StoreName,
  SupportedSchemaVersion,
  WorkspaceMigrationOptions,
  WorkspaceMigrationStepHook,
  WriteGateDecision,
  WriteTxHandle,
} from './idb';
import type { WorkspaceMetaRecord } from '../shared/domain-records';

export interface MigrationRuntimeHelpers {
  readonly bootstrapDbName: string;
  readonly bootstrapDbVersion: number;
  readonly workspaceDbPrefix: string;
  readonly currentSchemaVersion: SupportedSchemaVersion;
  readonly checkWritable: () => WriteGateDecision;
  readonly ensureBootstrapStores: (db: IDBDatabase) => void;
  readonly openDatabase: (
    idb: IDBFactory,
    name: string,
    version: number,
    onUpgrade: (db: IDBDatabase, oldVersion: number, upgradeTx?: IDBTransaction) => void,
  ) => Promise<IDBDatabase>;
  readonly requestToPromise: <T>(req: IDBRequest<T>) => Promise<T>;
  readonly runWriteTxOnDatabase: <T>(
    db: IDBDatabase,
    stores: readonly StoreName[],
    fn: (tx: WriteTxHandle) => T | Promise<T>,
  ) => Promise<T>;
  readonly schemaEnsurers: Readonly<Record<SupportedSchemaVersion, (db: IDBDatabase) => void>>;
  readonly isSupportedSchemaVersion: (v: unknown) => v is SupportedSchemaVersion;
}

const DELETE_BLOCKED_TIMEOUT_MS = 2000;
const MIGRATION_LOCK_NAME = 'tjv3_workspace_migration';
let inProcessMigrationChain: Promise<void> = Promise.resolve();

interface BootstrapPointerSnapshot {
  readonly activeGeneration?: number;
  readonly schemaVersion?: number;
}

type CasOutcome =
  | { readonly kind: 'Flipped' }
  | {
      readonly kind: 'AlreadyPromoted';
      readonly generation: number;
      readonly schemaVersion: number;
    };

/**
 * Serializes schema migrations across concurrent in-process calls and, when supported
 * by the host runtime, across browser tabs via the Web Locks API.
 */
async function withWorkspaceMigrationLock<T>(fn: () => Promise<T>): Promise<T> {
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

function deleteDb(idb: IDBFactory, name: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let blockedTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (cb: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      if (blockedTimer !== undefined) {
        clearTimeout(blockedTimer);
        blockedTimer = undefined;
      }
      cb();
    };
    const req = idb.deleteDatabase(name);
    req.onsuccess = () => finish(resolve);
    req.onerror = () =>
      finish(() => reject(req.error ?? new Error(`Failed to delete database ${name}.`)));
    req.onblocked = () => {
      // IndexedDB has no cancelDelete API and FIFO-orders any later open behind a queued delete;
      // bound wait so unclosed external/legacy handles release Web Locks rather than deadlocking
      // (seam handles already close cleanly on versionchange).
      console.warn(`Delete blocked on database ${name} while connections are open.`);
      if (blockedTimer === undefined) {
        blockedTimer = setTimeout(() => {
          finish(() =>
            reject(
              new Error(
                `Timed out deleting database ${name} while open connections held it blocked.`,
              ),
            ),
          );
        }, DELETE_BLOCKED_TIMEOUT_MS);
      }
    };
  });
}

async function readBootstrapPointerSnapshot(
  idb: IDBFactory,
  helpers: MigrationRuntimeHelpers,
): Promise<BootstrapPointerSnapshot | undefined> {
  const bootstrapDb = await helpers.openDatabase(
    idb,
    helpers.bootstrapDbName,
    helpers.bootstrapDbVersion,
    helpers.ensureBootstrapStores,
  );
  try {
    const tx = bootstrapDb.transaction('pointer', 'readonly');
    return (await helpers.requestToPromise(tx.objectStore('pointer').get('active'))) as
      | BootstrapPointerSnapshot
      | undefined;
  } finally {
    bootstrapDb.close();
  }
}

function isStepAlreadyPromoted(
  ptr: BootstrapPointerSnapshot | undefined,
  toGeneration: number,
  toSchemaVersion: SupportedSchemaVersion,
): ptr is BootstrapPointerSnapshot & { activeGeneration: number; schemaVersion: number } {
  return (
    ptr !== undefined &&
    (ptr.schemaVersion ?? 0) >= toSchemaVersion &&
    (ptr.activeGeneration ?? 0) >= toGeneration
  );
}

function matchesStepSource(
  ptr: BootstrapPointerSnapshot | undefined,
  fromGeneration: number,
  fromSchemaVersion: SupportedSchemaVersion,
): boolean {
  return ptr?.activeGeneration === fromGeneration && ptr?.schemaVersion === fromSchemaVersion;
}

/**
 * Shared generation-isolated single-step forward migration helper.
 * Copies all source stores into a fresh candidate DB (`gen N+1`) initialized via `schemaEnsurers`,
 * verifies exact row counts via `count()`, runs optional `afterCopyStep` inside typed `WriteTxHandle`,
 * and atomically flips `tjv3_bootstrap` to `gen N+1`.
 */
async function runSingleStepCopyMigration(config: {
  readonly idb: IDBFactory;
  readonly helpers: MigrationRuntimeHelpers;
  readonly fromGeneration: number;
  readonly fromSchemaVersion: SupportedSchemaVersion;
  readonly toSchemaVersion: SupportedSchemaVersion;
  readonly injectFailureStage?: 'after_copy';
  readonly afterCopyStep?: WorkspaceMigrationStepHook;
}): Promise<MigrationResult> {
  const {
    idb,
    helpers,
    fromGeneration,
    fromSchemaVersion,
    toSchemaVersion,
    injectFailureStage,
    afterCopyStep,
  } = config;
  const toGeneration = fromGeneration + 1;
  const sourceName = `${helpers.workspaceDbPrefix}${fromGeneration}`;
  const candidateName = `${helpers.workspaceDbPrefix}${toGeneration}`;

  let sourceDb: IDBDatabase | undefined;
  let candidateDb: IDBDatabase | undefined;
  let bootstrapDb: IDBDatabase | undefined;
  let candidateCreated = false;
  let pointerFlipped = false;

  const checkAlreadyPromotedOrMismatch = (
    ptr: BootstrapPointerSnapshot | undefined,
    mismatchReason?: string,
  ): MigrationResult | null => {
    if (isStepAlreadyPromoted(ptr, toGeneration, toSchemaVersion)) {
      return {
        status: 'Migrated',
        fromGeneration,
        toGeneration: ptr.activeGeneration,
        fromSchemaVersion,
        toSchemaVersion: ptr.schemaVersion,
      };
    }
    if (!matchesStepSource(ptr, fromGeneration, fromSchemaVersion)) {
      return {
        status: 'MigrationBlocked',
        reason:
          mismatchReason ??
          `Workspace pointer changed from gen ${fromGeneration} v${fromSchemaVersion} to gen ${String(ptr?.activeGeneration ?? 'none')} v${String(ptr?.schemaVersion ?? 'none')} before migration.`,
      };
    }
    return null;
  };

  try {
    const preCheckGuard = checkAlreadyPromotedOrMismatch(
      await readBootstrapPointerSnapshot(idb, helpers),
      `Bootstrap pointer changed before v${fromSchemaVersion}->v${toSchemaVersion} migration started.`,
    );
    if (preCheckGuard) {
      return preCheckGuard;
    }

    const sourceOpenAbort: { autoCreated: boolean; reason: string | null } = {
      autoCreated: false,
      reason: null,
    };
    try {
      sourceDb = await helpers.openDatabase(
        idb,
        sourceName,
        fromSchemaVersion,
        (_db, oldVersion, upgradeTx) => {
          if (oldVersion === 0) {
            sourceOpenAbort.autoCreated = true;
            sourceOpenAbort.reason = `Source v${fromSchemaVersion} database ${sourceName} is missing; cannot migrate.`;
          } else {
            sourceOpenAbort.reason = `Source database ${sourceName} is at v${oldVersion}, expected v${fromSchemaVersion}; cannot migrate.`;
          }
          upgradeTx?.abort();
        },
      );
    } catch (openErr) {
      if (sourceOpenAbort.autoCreated) {
        try {
          await deleteDb(idb, sourceName);
        } catch {
          // Best-effort cleanup of an auto-created empty source handle; preserve primary reason below.
        }
      }
      throw new Error(
        sourceOpenAbort.reason ??
          (openErr instanceof Error ? openErr.message : `Unable to open ${sourceName}.`),
      );
    }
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
        const rows = (await helpers.requestToPromise(readTx.objectStore(storeName).getAll())) as unknown[];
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

    // Re-check writability and bootstrap pointer before deleting/creating candidateName
    const preDeleteGate = helpers.checkWritable();
    if (!preDeleteGate.writable) {
      return {
        status: 'MigrationBlocked',
        reason: `Workspace is read-only (${preDeleteGate.reason}); migration aborted.`,
      };
    }
    const preDeleteGuard = checkAlreadyPromotedOrMismatch(
      await readBootstrapPointerSnapshot(idb, helpers),
    );
    if (preDeleteGuard) {
      return preDeleteGuard;
    }

    await deleteDb(idb, candidateName);
    candidateCreated = true;
    candidateDb = await helpers.openDatabase(
      idb,
      candidateName,
      toSchemaVersion,
      helpers.schemaEnsurers[toSchemaVersion],
    );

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

    if (injectFailureStage === 'after_copy') {
      throw new Error(
        `Injected v${fromSchemaVersion}->v${toSchemaVersion} migration failure after candidate copy.`,
      );
    }

    const verifyTx = candidateDb.transaction(sourceStores, 'readonly');
    const countsOk = await Promise.all(
      sourceStores.map(async (storeName) => {
        const copied = await helpers.requestToPromise(verifyTx.objectStore(storeName).count());
        return copied === (storeData.get(storeName)?.length ?? 0);
      }),
    );
    if (countsOk.some((ok) => !ok)) {
      throw new Error(`Candidate v${toSchemaVersion} migration verification count mismatch.`);
    }

    let stepHookResult: void | { readonly onActivated?: () => void } = undefined;
    if (afterCopyStep) {
      const activeCandidateDb = candidateDb;
      stepHookResult = await afterCopyStep({
        toSchemaVersion,
        runCandidateWriteTx: <T>(stores: readonly StoreName[], fn: (tx: WriteTxHandle) => T | Promise<T>) =>
          helpers.runWriteTxOnDatabase(activeCandidateDb, stores, fn),
      });
    }

    candidateDb.close();
    candidateDb = undefined;

    const latestGate = helpers.checkWritable();
    if (!latestGate.writable) {
      throw new Error(`Workspace is read-only (${latestGate.reason}); migration aborted before activation.`);
    }

    bootstrapDb = await helpers.openDatabase(
      idb,
      helpers.bootstrapDbName,
      helpers.bootstrapDbVersion,
      helpers.ensureBootstrapStores,
    );
    let casAbortReason: string | null = null;
    const casOutcome = await new Promise<CasOutcome>((resolve, reject) => {
      const tx = bootstrapDb!.transaction('pointer', 'readwrite');
      const store = tx.objectStore('pointer');
      const getReq = store.get('active');
      let outcome: CasOutcome = { kind: 'Flipped' };
      getReq.onsuccess = () => {
        const current = getReq.result as BootstrapPointerSnapshot | undefined;
        if (isStepAlreadyPromoted(current, toGeneration, toSchemaVersion)) {
          pointerFlipped = true;
          outcome = {
            kind: 'AlreadyPromoted',
            generation: current.activeGeneration,
            schemaVersion: current.schemaVersion,
          };
          return;
        }
        if (!matchesStepSource(current, fromGeneration, fromSchemaVersion)) {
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
    if (casOutcome.kind === 'Flipped') {
      try {
        stepHookResult?.onActivated?.();
      } catch (hookError) {
        // Post-activation callbacks must never mark an already-committed promotion as blocked.
        console.warn('Migration post-activation hook failed:', hookError);
      }
    }

    return {
      status: 'Migrated',
      fromGeneration,
      toGeneration: casOutcome.kind === 'Flipped' ? toGeneration : casOutcome.generation,
      fromSchemaVersion,
      toSchemaVersion: casOutcome.kind === 'Flipped' ? toSchemaVersion : casOutcome.schemaVersion,
    };
  } catch (error) {
    sourceDb?.close();
    candidateDb?.close();
    bootstrapDb?.close();
    if (!pointerFlipped) {
      try {
        const latestPtr = await readBootstrapPointerSnapshot(idb, helpers);
        const cleanupGuard = checkAlreadyPromotedOrMismatch(latestPtr);
        if (cleanupGuard?.status === 'Migrated') {
          return cleanupGuard;
        }
        if (candidateCreated && latestPtr?.activeGeneration !== toGeneration) {
          await deleteDb(idb, candidateName);
        }
      } catch {
        // Best-effort rollback cleanup: preserve MigrationBlocked outcome with primary failure reason.
      }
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

/**
 * Serialized version-table migration engine used exclusively behind `PersistenceSeam.migrateWorkspace`.
 */
export async function migrateWorkspaceForward(
  idb: IDBFactory | null | undefined,
  helpers: MigrationRuntimeHelpers,
  options: WorkspaceMigrationOptions = {},
): Promise<MigrationResult> {
  if (!idb) {
    return {
      status: 'MigrationBlocked',
      reason: 'IndexedDB factory is unavailable for workspace migration.',
    };
  }
  const initialGate = helpers.checkWritable();
  if (!initialGate.writable) {
    return {
      status: 'MigrationBlocked',
      reason: `Workspace is read-only (${initialGate.reason}); migration skipped.`,
    };
  }

  const targetSchemaVersion = options.targetSchemaVersion ?? helpers.currentSchemaVersion;
  if (!helpers.isSupportedSchemaVersion(targetSchemaVersion)) {
    return {
      status: 'MigrationBlocked',
      reason: `Unsupported target schema version v${String(targetSchemaVersion)}.`,
    };
  }

  return withWorkspaceMigrationLock(async (): Promise<MigrationResult> => {
    const lockedGate = helpers.checkWritable();
    if (!lockedGate.writable) {
      return {
        status: 'MigrationBlocked',
        reason: `Workspace is read-only (${lockedGate.reason}); migration skipped.`,
      };
    }
    let ptr: BootstrapPointerSnapshot | undefined;
    try {
      ptr = await readBootstrapPointerSnapshot(idb, helpers);
    } catch (error) {
      return {
        status: 'MigrationBlocked',
        reason:
          error instanceof Error
            ? error.message
            : 'Bootstrap workspace pointer became unreadable before migration.',
      };
    }

    if (
      !ptr ||
      typeof ptr.activeGeneration !== 'number' ||
      !Number.isInteger(ptr.activeGeneration) ||
      ptr.activeGeneration < 1 ||
      typeof ptr.schemaVersion !== 'number' ||
      !Number.isInteger(ptr.schemaVersion) ||
      ptr.schemaVersion < 1
    ) {
      return {
        status: 'MigrationBlocked',
        reason: 'Bootstrap pointer changed or is missing before migration started.',
      };
    }

    if (!helpers.isSupportedSchemaVersion(ptr.schemaVersion)) {
      return {
        status: 'MigrationBlocked',
        reason: `Unsupported workspace schema version v${ptr.schemaVersion}.`,
      };
    }

    if (options.expectedSource) {
      const { generation: expGen, schemaVersion: expSchema } = options.expectedSource;
      if (
        ptr.schemaVersion >= targetSchemaVersion &&
        ptr.schemaVersion > expSchema &&
        ptr.activeGeneration - expGen === ptr.schemaVersion - expSchema
      ) {
        return {
          status: 'Migrated',
          fromGeneration: expGen,
          toGeneration: ptr.activeGeneration,
          fromSchemaVersion: expSchema,
          toSchemaVersion: ptr.schemaVersion,
        };
      }
      if (ptr.activeGeneration !== expGen) {
        return {
          status: 'MigrationBlocked',
          reason: `Bootstrap pointer changed from gen ${expGen} to gen ${ptr.activeGeneration} before migration started.`,
        };
      }
      if (ptr.schemaVersion !== expSchema) {
        return {
          status: 'MigrationBlocked',
          reason: `Bootstrap pointer schema changed from v${expSchema} to v${ptr.schemaVersion} before migration started.`,
        };
      }
    }

    if (ptr.schemaVersion >= targetSchemaVersion) {
      return {
        status: 'Migrated',
        fromGeneration: ptr.activeGeneration,
        toGeneration: ptr.activeGeneration,
        fromSchemaVersion: ptr.schemaVersion,
        toSchemaVersion: ptr.schemaVersion,
      };
    }

    const initialGeneration = ptr.activeGeneration;
    const initialSchemaVersion = ptr.schemaVersion;
    let curGen = initialGeneration;
    let curSchema: SupportedSchemaVersion = initialSchemaVersion;

    while (curSchema < targetSchemaVersion) {
      const nextSchema = (curSchema + 1) as SupportedSchemaVersion;
      const stepRes = await runSingleStepCopyMigration({
        idb,
        helpers,
        fromGeneration: curGen,
        fromSchemaVersion: curSchema,
        toSchemaVersion: nextSchema,
        injectFailureStage: options.injectFailureStage,
        afterCopyStep: options.afterCopyStep,
      });
      if (stepRes.status === 'MigrationBlocked') {
        return curSchema > initialSchemaVersion
          ? {
              status: 'MigrationBlocked',
              reason: `Progressed to v${curSchema} (gen ${curGen}) before failure: ${stepRes.reason}`,
            }
          : stepRes;
      }
      if (stepRes.toSchemaVersion >= targetSchemaVersion) {
        return {
          status: 'Migrated',
          fromGeneration: options.expectedSource?.generation ?? initialGeneration,
          toGeneration: stepRes.toGeneration,
          fromSchemaVersion: options.expectedSource?.schemaVersion ?? initialSchemaVersion,
          toSchemaVersion: stepRes.toSchemaVersion,
        };
      }
      if (!helpers.isSupportedSchemaVersion(stepRes.toSchemaVersion)) {
        return {
          status: 'MigrationBlocked',
          reason: `Unsupported intermediate schema version v${stepRes.toSchemaVersion} after migration step.`,
        };
      }
      curGen = stepRes.toGeneration;
      curSchema = stepRes.toSchemaVersion;
    }

    return {
      status: 'Migrated',
      fromGeneration: options.expectedSource?.generation ?? initialGeneration,
      toGeneration: curGen,
      fromSchemaVersion: options.expectedSource?.schemaVersion ?? initialSchemaVersion,
      toSchemaVersion: curSchema,
    };
  });
}
