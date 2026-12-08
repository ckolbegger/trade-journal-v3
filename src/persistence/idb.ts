import type {
  AccountRecord,
  CatalogMetaRecord,
  CloseReasonRecord,
  DeviationRecord,
  EntryDefinitionRecord,
  ExecutionRecord,
  InstitutionRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
  JournalMetaRecord,
  LotMatchRecord,
  MarketAcknowledgmentRecord,
  MarketBarRecord,
  MarketMarkRecord,
  MarketMetaRecord,
  MarketProviderConfigRecord,
  PositionChangeRecord,
  StrategyRecord,
  TradeAnalysisInputProjection,
  TradeFactRecord,
  TradeRecordRow,
  WorkspaceMetaRecord,
} from '../shared/domain-records';
import type { ReadinessCheckId, RuntimeNotWritableReason } from '../shared/result';
import { migrateWorkspaceForward, type MigrationRuntimeHelpers } from './migrations';

export const SCHEMA_VERSION_V1 = 1 as const;
export const SCHEMA_VERSION_V2 = 2 as const;
export const SCHEMA_VERSION_V3 = 3 as const;
export const SCHEMA_VERSION_V4 = 4 as const;
export const SCHEMA_VERSION_V5 = 5 as const;
export const SCHEMA_VERSION_V6 = 6 as const;
export const SCHEMA_VERSION_V7 = 7 as const;
export const SCHEMA_VERSION_V8 = 8 as const;
export const SCHEMA_VERSION_V9 = 9 as const;
export const SCHEMA_VERSION_V10 = 10 as const;
export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSION_V10;
export const BOOTSTRAP_DB_NAME = 'tjv3_bootstrap';
export const BOOTSTRAP_DB_VERSION = 1;
export const DIAGNOSTICS_DB_NAME = 'tjv3_diagnostics';
export const WORKSPACE_DB_PREFIX = 'tjv3_ws_gen_';

export interface StoreSchemaMap {
  workspace_meta: WorkspaceMetaRecord;
  catalog_meta: CatalogMetaRecord;
  catalog_institutions: InstitutionRecord;
  catalog_accounts: AccountRecord;
  catalog_strategies: StrategyRecord;
  catalog_close_reasons: CloseReasonRecord;
  trades: TradeRecordRow;
  trade_facts: TradeFactRecord;
  position_changes: PositionChangeRecord;
  executions: ExecutionRecord;
  lot_matches: LotMatchRecord;
  deviations: DeviationRecord;
  journal_meta: JournalMetaRecord;
  journal_definitions: EntryDefinitionRecord;
  journal_entries: JournalEntryRecord;
  journal_debt: JournalDebtRecord;
  journal_declines: JournalDeclineRecord;
  proj_trade_analysis_input: TradeAnalysisInputProjection;
  market_meta: MarketMetaRecord;
  market_marks: MarketMarkRecord;
  market_bars: MarketBarRecord;
  market_provider_config: MarketProviderConfigRecord;
  market_acknowledgments: MarketAcknowledgmentRecord;
}

export type StoreName = keyof StoreSchemaMap;

export type WriteGateDecision =
  | { readonly writable: true }
  | {
      readonly writable: false;
      readonly reason: RuntimeNotWritableReason;
      readonly failedChecks: readonly ReadinessCheckId[];
    };

export interface RuntimeWriteGate {
  checkWritable(): WriteGateDecision;
}

export type RootInspectionResult =
  | { readonly status: 'Empty' }
  | {
      readonly status: 'Present';
      readonly activeGeneration: number;
      readonly schemaVersion: number;
      readonly workspaceMeta: WorkspaceMetaRecord;
    }
  | { readonly status: 'IntegrityBlocked'; readonly reason: string };

export interface ReadTxHandle {
  get<S extends StoreName>(store: S, key: string): Promise<StoreSchemaMap[S] | undefined>;
  getAll<S extends StoreName>(store: S): Promise<StoreSchemaMap[S][]>;
  getAllByIndex<S extends StoreName>(
    store: S,
    indexName: string,
    key: IDBValidKey,
  ): Promise<StoreSchemaMap[S][]>;
}

export interface WriteTxHandle extends ReadTxHandle {
  put<S extends StoreName>(store: S, value: StoreSchemaMap[S]): void;
  delete<S extends StoreName>(store: S, key: string): void;
}

export type WriteTransactionResult<T> =
  | { readonly status: 'Committed'; readonly value: T }
  | {
      readonly status: 'RuntimeNotWritable';
      readonly reason: RuntimeNotWritableReason;
      readonly failedChecks: readonly ReadinessCheckId[];
    };

export type SupportedSchemaVersion = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type CandidateWriteTxRunner = <T>(
  stores: readonly StoreName[],
  fn: (tx: WriteTxHandle) => T | Promise<T>,
) => Promise<T>;

export type WorkspaceMigrationStepHook = (ctx: {
  readonly toSchemaVersion: SupportedSchemaVersion;
  readonly runCandidateWriteTx: CandidateWriteTxRunner;
}) => Promise<void | { readonly onActivated?: () => void }>;

export interface WorkspaceMigrationOptions {
  readonly targetSchemaVersion?: SupportedSchemaVersion;
  readonly expectedSource?: {
    readonly generation: number;
    readonly schemaVersion: SupportedSchemaVersion;
  };
  readonly injectFailureStage?: 'after_copy';
  readonly afterCopyStep?: WorkspaceMigrationStepHook;
}

/**
 * Outcome of `migrateWorkspace`. On `'Migrated'`, `toGeneration` and `toSchemaVersion`
 * reflect the active promoted pointer (which can exceed a lower requested `targetSchemaVersion`
 * if a concurrent caller promoted further first). On `'MigrationBlocked'`, an earlier step in a
 * multi-step migration may already have promoted the pointer; callers caching `expectedSource`
 * should re-call `inspectRoot()` before retrying.
 */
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

export interface PersistenceSeam {
  runDiagnosticProbe(): Promise<{ ok: true } | { ok: false; error: string }>;
  inspectRoot(): Promise<RootInspectionResult>;
  migrateWorkspace(options?: WorkspaceMigrationOptions): Promise<MigrationResult>;
  runReadTransaction<T>(
    stores: readonly StoreName[],
    fn: (tx: ReadTxHandle) => Promise<T>,
  ): Promise<T>;
  runWriteTransaction<T>(
    stores: readonly StoreName[],
    fn: (tx: WriteTxHandle) => T | Promise<T>,
  ): Promise<WriteTransactionResult<T>>;
}

export function runWriteTxOnDatabase<T>(
  db: IDBDatabase,
  stores: readonly StoreName[],
  fn: (tx: WriteTxHandle) => T | Promise<T>,
  options?: { readonly onPut?: (store: StoreName) => void },
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction([...stores], 'readwrite');
    let result!: T;
    let callbackError: unknown = null;
    let hasCallbackError = false;
    let callbackDone = false;
    let txDone = false;

    const tryResolve = () => {
      if (callbackDone && txDone && !hasCallbackError) {
        resolve(result);
      }
    };

    const handle: WriteTxHandle = {
      get: <S extends StoreName>(store: S, key: string) =>
        requestToPromise(tx.objectStore(store).get(key)) as Promise<
          StoreSchemaMap[S] | undefined
        >,
      getAll: <S extends StoreName>(store: S) =>
        requestToPromise(tx.objectStore(store).getAll()) as Promise<StoreSchemaMap[S][]>,
      getAllByIndex: <S extends StoreName>(store: S, indexName: string, key: IDBValidKey) =>
        requestToPromise(tx.objectStore(store).index(indexName).getAll(key)) as Promise<
          StoreSchemaMap[S][]
        >,
      put: <S extends StoreName>(store: S, record: StoreSchemaMap[S]) => {
        tx.objectStore(store).put(record);
        options?.onPut?.(store);
      },
      delete: <S extends StoreName>(store: S, key: string) => {
        tx.objectStore(store).delete(key);
      },
    };

    tx.oncomplete = () => {
      txDone = true;
      tryResolve();
    };
    tx.onerror = () =>
      reject(hasCallbackError ? callbackError : (tx.error ?? new Error('Write transaction failed')));
    tx.onabort = () =>
      reject(hasCallbackError ? callbackError : (tx.error ?? new Error('Write transaction aborted')));

    Promise.resolve()
      .then(() => fn(handle))
      .then((res) => {
        result = res;
        callbackDone = true;
        tryResolve();
      })
      .catch((err) => {
        callbackError = err;
        hasCallbackError = true;
        try {
          tx.abort();
        } catch {
          reject(err);
        }
      });
  });
}

interface BootstrapPointerRecord {
  readonly key: 'active';
  readonly activeGeneration: number;
  readonly schemaVersion: number;
}

export function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export function openDatabase(
  idb: IDBFactory,
  name: string,
  version: number,
  onUpgrade: (db: IDBDatabase, oldVersion: number, upgradeTx?: IDBTransaction) => void,
): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const req = idb.open(name, version);
    req.onupgradeneeded = (event) => {
      onUpgrade(req.result, event.oldVersion, req.transaction ?? undefined);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
      };
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new Error(`Failed to open database ${name}`));
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error(`Opening database ${name} was blocked`));
    };
  });
}

export function ensureBootstrapStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('pointer')) {
    db.createObjectStore('pointer', { keyPath: 'key' });
  }
}

function ensureDiagnosticsStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('probe')) {
    db.createObjectStore('probe', { keyPath: 'id' });
  }
}

export function ensureWorkspaceV1Stores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('workspace_meta')) {
    db.createObjectStore('workspace_meta', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('catalog_meta')) {
    db.createObjectStore('catalog_meta', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('catalog_institutions')) {
    const instStore = db.createObjectStore('catalog_institutions', { keyPath: 'id' });
    instStore.createIndex('by_normalized_label', 'normalizedLabel', { unique: false });
  }
  if (!db.objectStoreNames.contains('catalog_accounts')) {
    const accStore = db.createObjectStore('catalog_accounts', { keyPath: 'id' });
    accStore.createIndex('by_institution', 'institutionId', { unique: false });
  }
}

export function ensureWorkspaceV2Stores(db: IDBDatabase): void {
  ensureWorkspaceV1Stores(db);
  if (!db.objectStoreNames.contains('catalog_strategies')) {
    db.createObjectStore('catalog_strategies', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('trades')) {
    const trades = db.createObjectStore('trades', { keyPath: 'id' });
    trades.createIndex('by_lifecycle', 'lifecycleState', { unique: false });
    trades.createIndex('by_created', 'createdAt', { unique: false });
  }
  if (!db.objectStoreNames.contains('trade_facts')) {
    const facts = db.createObjectStore('trade_facts', { keyPath: 'id' });
    facts.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('journal_meta')) {
    db.createObjectStore('journal_meta', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('journal_definitions')) {
    db.createObjectStore('journal_definitions', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('journal_entries')) {
    const entries = db.createObjectStore('journal_entries', { keyPath: 'id' });
    entries.createIndex('by_trade', 'tradeId', { unique: false });
  }
}

export function ensureWorkspaceV3Stores(db: IDBDatabase): void {
  ensureWorkspaceV2Stores(db);
  if (!db.objectStoreNames.contains('position_changes')) {
    const pc = db.createObjectStore('position_changes', { keyPath: 'id' });
    pc.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('executions')) {
    const execs = db.createObjectStore('executions', { keyPath: 'id' });
    execs.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('deviations')) {
    const devs = db.createObjectStore('deviations', { keyPath: 'id' });
    devs.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('journal_debt')) {
    const debt = db.createObjectStore('journal_debt', { keyPath: 'id' });
    debt.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('journal_declines')) {
    const dec = db.createObjectStore('journal_declines', { keyPath: 'id' });
    dec.createIndex('by_trade', 'tradeId', { unique: false });
  }
  if (!db.objectStoreNames.contains('proj_trade_analysis_input')) {
    db.createObjectStore('proj_trade_analysis_input', { keyPath: 'tradeId' });
  }
}

export function ensureWorkspaceV4Stores(db: IDBDatabase): void {
  ensureWorkspaceV3Stores(db);
  if (!db.objectStoreNames.contains('market_meta')) {
    db.createObjectStore('market_meta', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('market_marks')) {
    const marks = db.createObjectStore('market_marks', { keyPath: 'id' });
    marks.createIndex('by_symbol', 'symbol', { unique: false });
    marks.createIndex('by_symbol_date', ['symbol', 'sessionDate'], { unique: false });
  }
  if (!db.objectStoreNames.contains('market_acknowledgments')) {
    const acks = db.createObjectStore('market_acknowledgments', { keyPath: 'id' });
    acks.createIndex('by_symbol', 'symbol', { unique: false });
    acks.createIndex('by_symbol_date', ['symbol', 'sessionDate'], { unique: false });
  }
}

export function ensureWorkspaceV5Stores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('journal_entries')) {
    const entries = db.createObjectStore('journal_entries', { keyPath: 'id' });
    entries.createIndex('by_trade', 'tradeId', { unique: false });
    entries.createIndex('by_obligation_key', 'obligationKey', { unique: true });
  }
  ensureWorkspaceV4Stores(db);
}

export function ensureWorkspaceV6Stores(db: IDBDatabase): void {
  ensureWorkspaceV5Stores(db);
  if (!db.objectStoreNames.contains('catalog_close_reasons')) {
    db.createObjectStore('catalog_close_reasons', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('lot_matches')) {
    const lm = db.createObjectStore('lot_matches', { keyPath: 'id' });
    lm.createIndex('by_trade', 'tradeId', { unique: false });
  }
}

/**
 * Must create `journal_debt` and `journal_declines` before delegating to
 * `ensureWorkspaceV6Stores` (which invokes V3 store creation without `by_obligation_key`),
 * guaranteeing the unique `by_obligation_key` index exists on fresh v7 candidates.
 */
export function ensureWorkspaceV7Stores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('journal_debt')) {
    const debt = db.createObjectStore('journal_debt', { keyPath: 'id' });
    debt.createIndex('by_trade', 'tradeId', { unique: false });
    debt.createIndex('by_obligation_key', 'obligationKey', { unique: true });
  }
  if (!db.objectStoreNames.contains('journal_declines')) {
    const dec = db.createObjectStore('journal_declines', { keyPath: 'id' });
    dec.createIndex('by_trade', 'tradeId', { unique: false });
    dec.createIndex('by_obligation_key', 'obligationKey', { unique: true });
  }
  ensureWorkspaceV6Stores(db);
}

export function ensureWorkspaceV8Stores(db: IDBDatabase): void {
  ensureWorkspaceV7Stores(db);
}

export function ensureWorkspaceV9Stores(db: IDBDatabase): void {
  ensureWorkspaceV8Stores(db);
  if (!db.objectStoreNames.contains('market_bars')) {
    const bars = db.createObjectStore('market_bars', { keyPath: 'id' });
    bars.createIndex('by_symbol', 'symbol', { unique: false });
    bars.createIndex('by_symbol_date', ['symbol', 'sessionDate'], { unique: false });
  }
  if (!db.objectStoreNames.contains('market_provider_config')) {
    db.createObjectStore('market_provider_config', { keyPath: 'key' });
  }
}

export function ensureWorkspaceV10Stores(db: IDBDatabase): void {
  ensureWorkspaceV9Stores(db);
}

export const SCHEMA_ENSURERS: Readonly<Record<SupportedSchemaVersion, (db: IDBDatabase) => void>> = {
  1: ensureWorkspaceV1Stores,
  2: ensureWorkspaceV2Stores,
  3: ensureWorkspaceV3Stores,
  4: ensureWorkspaceV4Stores,
  5: ensureWorkspaceV5Stores,
  6: ensureWorkspaceV6Stores,
  7: ensureWorkspaceV7Stores,
  8: ensureWorkspaceV8Stores,
  9: ensureWorkspaceV9Stores,
  10: ensureWorkspaceV10Stores,
};

function isSupportedSchemaVersion(v: unknown): v is SupportedSchemaVersion {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    Object.hasOwn(SCHEMA_ENSURERS, v)
  );
}

function isValidPointer(raw: unknown): raw is BootstrapPointerRecord {
  if (typeof raw !== 'object' || raw === null) {
    return false;
  }
  const rec = raw as Record<string, unknown>;
  return (
    rec.key === 'active' &&
    typeof rec.activeGeneration === 'number' &&
    Number.isInteger(rec.activeGeneration) &&
    rec.activeGeneration >= 1 &&
    isSupportedSchemaVersion(rec.schemaVersion)
  );
}

function isValidWorkspaceMeta(raw: unknown): raw is WorkspaceMetaRecord {
  if (typeof raw !== 'object' || raw === null) {
    return false;
  }
  const rec = raw as Record<string, unknown>;
  return (
    rec.key === 'singleton' &&
    isSupportedSchemaVersion(rec.schemaVersion) &&
    typeof rec.timeZone === 'string' &&
    rec.timeZone.length > 0 &&
    typeof rec.settingsRevision === 'number' &&
    Number.isInteger(rec.settingsRevision) &&
    rec.settingsRevision >= 1 &&
    typeof rec.workspaceRevision === 'number' &&
    Number.isInteger(rec.workspaceRevision) &&
    rec.workspaceRevision >= 1 &&
    typeof rec.initializedAt === 'string' &&
    typeof rec.updatedAt === 'string'
  );
}

export function createPersistenceSeam(options: {
  readonly indexedDB: IDBFactory | null | undefined;
  readonly writeGate: RuntimeWriteGate;
}): PersistenceSeam {
  const { indexedDB: idb, writeGate } = options;

  async function readBootstrapPointer(): Promise<
    | { status: 'Unavailable' }
    | { status: 'Missing' }
    | { status: 'Valid'; pointer: BootstrapPointerRecord }
    | { status: 'Corrupt'; reason: string }
  > {
    if (!idb) {
      return { status: 'Unavailable' };
    }
    let db: IDBDatabase | undefined;
    try {
      db = await openDatabase(idb, BOOTSTRAP_DB_NAME, BOOTSTRAP_DB_VERSION, ensureBootstrapStores);
      const tx = db.transaction('pointer', 'readonly');
      const raw = await requestToPromise(tx.objectStore('pointer').get('active'));
      if (raw === undefined) {
        return { status: 'Missing' };
      }
      if (!isValidPointer(raw)) {
        return {
          status: 'Corrupt',
          reason: 'Bootstrap pointer record failed schema/generation validation.',
        };
      }
      return { status: 'Valid', pointer: raw };
    } catch (error) {
      return {
        status: 'Corrupt',
        reason: error instanceof Error ? error.message : 'Unable to read bootstrap database.',
      };
    } finally {
      db?.close();
    }
  }

  async function writeBootstrapPointer(pointer: BootstrapPointerRecord): Promise<void> {
    if (!idb) {
      throw new Error('IndexedDB is unavailable.');
    }
    const db = await openDatabase(idb, BOOTSTRAP_DB_NAME, BOOTSTRAP_DB_VERSION, ensureBootstrapStores);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('pointer', 'readwrite');
        tx.objectStore('pointer').put(pointer);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Bootstrap pointer write failed'));
        tx.onabort = () => reject(tx.error ?? new Error('Bootstrap pointer write aborted'));
      });
    } finally {
      db.close();
    }
  }

  async function openActiveWorkspaceDb(generation: number, schemaVersion: number): Promise<IDBDatabase> {
    if (!idb) {
      throw new Error('IndexedDB is unavailable.');
    }
    if (!isSupportedSchemaVersion(schemaVersion)) {
      throw new Error(`Unsupported workspace schema version: ${schemaVersion}`);
    }
    return openDatabase(
      idb,
      `${WORKSPACE_DB_PREFIX}${generation}`,
      schemaVersion,
      SCHEMA_ENSURERS[schemaVersion],
    );
  }

  const migrationHelpers: MigrationRuntimeHelpers = {
    bootstrapDbName: BOOTSTRAP_DB_NAME,
    bootstrapDbVersion: BOOTSTRAP_DB_VERSION,
    workspaceDbPrefix: WORKSPACE_DB_PREFIX,
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    checkWritable: () => writeGate.checkWritable(),
    ensureBootstrapStores,
    openDatabase,
    requestToPromise,
    runWriteTxOnDatabase,
    schemaEnsurers: SCHEMA_ENSURERS,
    isSupportedSchemaVersion,
  };

  return {
    async migrateWorkspace(options?: WorkspaceMigrationOptions): Promise<MigrationResult> {
      return migrateWorkspaceForward(idb, migrationHelpers, options);
    },

    async runDiagnosticProbe() {
      if (!idb) {
        return { ok: false, error: 'IndexedDB API is not available in this browser context.' };
      }
      let db: IDBDatabase | undefined;
      try {
        db = await openDatabase(idb, DIAGNOSTICS_DB_NAME, 1, ensureDiagnosticsStores);
        const probeId = `probe-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await new Promise<void>((resolve, reject) => {
          const tx = db!.transaction('probe', 'readwrite');
          const store = tx.objectStore('probe');
          store.put({ id: probeId, ts: Date.now() });
          store.delete(probeId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Diagnostic transaction failed'));
          tx.onabort = () => reject(tx.error ?? new Error('Diagnostic transaction aborted'));
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Diagnostic storage probe failed',
        };
      } finally {
        db?.close();
      }
    },

    async inspectRoot(): Promise<RootInspectionResult> {
      const pointerResult = await readBootstrapPointer();
      if (pointerResult.status === 'Unavailable' || pointerResult.status === 'Missing') {
        return { status: 'Empty' };
      }
      if (pointerResult.status === 'Corrupt') {
        return { status: 'IntegrityBlocked', reason: pointerResult.reason };
      }

      const { activeGeneration, schemaVersion } = pointerResult.pointer;
      let db: IDBDatabase | undefined;
      try {
        db = await openActiveWorkspaceDb(activeGeneration, schemaVersion);
        const tx = db.transaction('workspace_meta', 'readonly');
        const meta = await requestToPromise(tx.objectStore('workspace_meta').get('singleton'));
        if (!isValidWorkspaceMeta(meta) || meta.schemaVersion !== schemaVersion) {
          return {
            status: 'IntegrityBlocked',
            reason: 'Active workspace metadata is missing or failed schema integrity validation.',
          };
        }
        return {
          status: 'Present',
          activeGeneration,
          schemaVersion,
          workspaceMeta: meta,
        };
      } catch (error) {
        return {
          status: 'IntegrityBlocked',
          reason: error instanceof Error ? error.message : 'Unable to read active workspace store.',
        };
      } finally {
        db?.close();
      }
    },

    async runReadTransaction<T>(
      stores: readonly StoreName[],
      fn: (tx: ReadTxHandle) => Promise<T>,
    ): Promise<T> {
      const pointerResult = await readBootstrapPointer();
      if (pointerResult.status === 'Unavailable') {
        throw new Error('IndexedDB is unavailable.');
      }
      if (pointerResult.status === 'Corrupt') {
        throw new Error(`Workspace root integrity blocked: ${pointerResult.reason}`);
      }
      if (pointerResult.status === 'Missing') {
        const emptyHandle: ReadTxHandle = {
          get: async () => undefined,
          getAll: async () => [],
          getAllByIndex: async () => [],
        };
        return await fn(emptyHandle);
      }

      const db = await openActiveWorkspaceDb(
        pointerResult.pointer.activeGeneration,
        pointerResult.pointer.schemaVersion,
      );
      try {
        const availableStores = stores.filter((s) => db.objectStoreNames.contains(s));
        if (availableStores.length === 0) {
          const emptyHandle: ReadTxHandle = {
            get: async (store) => {
              if (db.objectStoreNames.contains(store)) {
                throw new DOMException(
                  `Store '${store}' was not included in read transaction scope.`,
                  'NotFoundError',
                );
              }
              return undefined;
            },
            getAll: async (store) => {
              if (db.objectStoreNames.contains(store)) {
                throw new DOMException(
                  `Store '${store}' was not included in read transaction scope.`,
                  'NotFoundError',
                );
              }
              return [];
            },
            getAllByIndex: async (store) => {
              if (db.objectStoreNames.contains(store)) {
                throw new DOMException(
                  `Store '${store}' was not included in read transaction scope.`,
                  'NotFoundError',
                );
              }
              return [];
            },
          };
          return await fn(emptyHandle);
        }
        const tx = db.transaction(availableStores, 'readonly');
        const handle: ReadTxHandle = {
          get: <S extends StoreName>(store: S, key: string) =>
            db.objectStoreNames.contains(store)
              ? (requestToPromise(tx.objectStore(store).get(key)) as Promise<
                  StoreSchemaMap[S] | undefined
                >)
              : Promise.resolve(undefined),
          getAll: <S extends StoreName>(store: S) =>
            db.objectStoreNames.contains(store)
              ? (requestToPromise(tx.objectStore(store).getAll()) as Promise<StoreSchemaMap[S][]>)
              : Promise.resolve([]),
          getAllByIndex: <S extends StoreName>(store: S, indexName: string, key: IDBValidKey) =>
            db.objectStoreNames.contains(store)
              ? (requestToPromise(tx.objectStore(store).index(indexName).getAll(key)) as Promise<
                  StoreSchemaMap[S][]
                >)
              : Promise.resolve([]),
        };
        return await fn(handle);
      } finally {
        db.close();
      }
    },

    async runWriteTransaction<T>(
      stores: readonly StoreName[],
      fn: (tx: WriteTxHandle) => T | Promise<T>,
    ): Promise<WriteTransactionResult<T>> {
      const initialDecision = writeGate.checkWritable();
      if (!initialDecision.writable) {
        return {
          status: 'RuntimeNotWritable',
          reason: initialDecision.reason,
          failedChecks: initialDecision.failedChecks,
        };
      }

      const pointerResult = await readBootstrapPointer();
      if (pointerResult.status === 'Unavailable') {
        return {
          status: 'RuntimeNotWritable',
          reason: 'Unsupported',
          failedChecks: ['storage_diagnostic'],
        };
      }
      if (pointerResult.status === 'Corrupt') {
        return {
          status: 'RuntimeNotWritable',
          reason: 'IntegrityBlocked',
          failedChecks: ['storage_diagnostic'],
        };
      }

      const needsPointer = pointerResult.status === 'Missing';
      const generation = pointerResult.status === 'Valid' ? pointerResult.pointer.activeGeneration : 1;
      const schemaVersion =
        pointerResult.status === 'Valid'
          ? pointerResult.pointer.schemaVersion
          : CURRENT_SCHEMA_VERSION;
      const db = await openActiveWorkspaceDb(generation, schemaVersion);
      try {
        const latestDecision = writeGate.checkWritable();
        if (!latestDecision.writable) {
          return {
            status: 'RuntimeNotWritable',
            reason: latestDecision.reason,
            failedChecks: latestDecision.failedChecks,
          };
        }

        let wroteWorkspaceMeta = false;

        const value = await runWriteTxOnDatabase(db, stores, fn, {
          onPut: (store) => {
            if (store === 'workspace_meta') {
              wroteWorkspaceMeta = true;
            }
          },
        });

        if (needsPointer && wroteWorkspaceMeta) {
          await writeBootstrapPointer({
            key: 'active',
            activeGeneration: generation,
            schemaVersion,
          });
        }

        return { status: 'Committed', value };
      } finally {
        db.close();
      }
    },
  };
}
