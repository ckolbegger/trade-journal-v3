import type { PersistenceSeam, ReadTxHandle, WriteTxHandle } from '../persistence/idb';
import type { Clock } from '../shared/clock';
import type {
  AccountRecord,
  CatalogHistoryEntry,
  CatalogMetaRecord,
  CloseReasonRecord,
  InstitutionRecord,
  StrategyRecord,
} from '../shared/domain-records';
import { generateId } from '../shared/id';
import type { RuntimeNotWritableResult } from '../shared/result';

export const CATALOG_SEED_MANIFEST_VERSION = 5 as const;
export const LONG_STOCK_STRATEGY_ID = 'strat_long_stock' as const;
export const LONG_STOCK_PRODUCT_KEY = 'long-stock' as const;
export const LONG_CALL_STRATEGY_ID = 'strat_long_call' as const;
export const LONG_CALL_PRODUCT_KEY = 'long-call' as const;
export const LONG_PUT_STRATEGY_ID = 'strat_long_put' as const;
export const LONG_PUT_PRODUCT_KEY = 'long-put' as const;
export const CASH_SECURED_PUT_STRATEGY_ID = 'strat_cash_secured_put' as const;
export const CASH_SECURED_PUT_PRODUCT_KEY = 'cash-secured-put' as const;
export const VERTICAL_CALL_DEBIT_STRATEGY_ID = 'strat_vertical_call_debit' as const;
export const VERTICAL_CALL_DEBIT_PRODUCT_KEY = 'vertical-call-debit-spread' as const;
export const VERTICAL_CALL_CREDIT_STRATEGY_ID = 'strat_vertical_call_credit' as const;
export const VERTICAL_CALL_CREDIT_PRODUCT_KEY = 'vertical-call-credit-spread' as const;
export const VERTICAL_PUT_DEBIT_STRATEGY_ID = 'strat_vertical_put_debit' as const;
export const VERTICAL_PUT_DEBIT_PRODUCT_KEY = 'vertical-put-debit-spread' as const;
export const VERTICAL_PUT_CREDIT_STRATEGY_ID = 'strat_vertical_put_credit' as const;
export const VERTICAL_PUT_CREDIT_PRODUCT_KEY = 'vertical-put-credit-spread' as const;

export const CLOSE_REASON_SEEDS = [
  { id: 'cr_target_reached', productKey: 'target-reached', label: 'Target Reached' },
  { id: 'cr_stop_triggered', productKey: 'stop-triggered', label: 'Stop Triggered' },
  { id: 'cr_thesis_invalidated', productKey: 'thesis-invalidated', label: 'Thesis Invalidated' },
  { id: 'cr_time_based_exit', productKey: 'time-based-exit', label: 'Time-Based Exit' },
] as const;

export function buildCloseReasonSeeds(now: string): CloseReasonRecord[] {
  return CLOSE_REASON_SEEDS.map((seed) => ({
    id: seed.id,
    productKey: seed.productKey,
    currentLabel: seed.label,
    normalizedLabel: normalizeLabel(seed.label),
    status: 'Active',
    revision: 1,
    createdAt: now,
    updatedAt: now,
    history: [
      {
        revision: 1,
        action: 'Created',
        label: seed.label,
        status: 'Active',
        recordedAt: now,
      },
    ],
  }));
}

export type CatalogSaveCommand =
  | { readonly kind: 'CreateInstitution'; readonly label: string }
  | {
      readonly kind: 'RenameInstitution';
      readonly id: string;
      readonly label: string;
      readonly expectedRevision: number;
    }
  | {
      readonly kind: 'ArchiveInstitution';
      readonly id: string;
      readonly expectedRevision: number;
    }
  | {
      readonly kind: 'ReactivateInstitution';
      readonly id: string;
      readonly expectedRevision: number;
    }
  | {
      readonly kind: 'CreateAccount';
      readonly institutionId: string;
      readonly label: string;
    }
  | {
      readonly kind: 'RenameAccount';
      readonly id: string;
      readonly label: string;
      readonly expectedRevision: number;
    }
  | {
      readonly kind: 'ArchiveAccount';
      readonly id: string;
      readonly expectedRevision: number;
    }
  | {
      readonly kind: 'ReactivateAccount';
      readonly id: string;
      readonly expectedRevision: number;
    };

export type CatalogRejectionCode =
  | 'EmptyLabel'
  | 'DuplicateLabel'
  | 'NotFound'
  | 'InstitutionNotSelectable'
  | 'InstitutionHasSelectableAccounts'
  | 'InvalidStateTransition';

export type CatalogSaveResult =
  | {
      readonly status: 'Saved';
      readonly family: 'Institution';
      readonly record: InstitutionRecord;
      readonly historyHead: CatalogHistoryEntry;
      readonly catalogRevision: number;
      readonly hasSelectableAccounts: boolean;
    }
  | {
      readonly status: 'Saved';
      readonly family: 'Account';
      readonly record: AccountRecord;
      readonly historyHead: CatalogHistoryEntry;
      readonly catalogRevision: number;
      readonly hasSelectableAccounts: boolean;
    }
  | {
      readonly status: 'Unchanged';
      readonly family: 'Institution';
      readonly record: InstitutionRecord;
      readonly catalogRevision: number;
    }
  | {
      readonly status: 'Unchanged';
      readonly family: 'Account';
      readonly record: AccountRecord;
      readonly catalogRevision: number;
    }
  | {
      readonly status: 'Conflict';
      readonly currentRevision: number;
      readonly message: string;
    }
  | {
      readonly status: 'Rejected';
      readonly code: CatalogRejectionCode;
      readonly message: string;
    }
  | RuntimeNotWritableResult;

export type CatalogQueryRequest =
  | { readonly family: 'Institution'; readonly includeInactive: boolean }
  | {
      readonly family: 'Account';
      readonly includeInactive: boolean;
      readonly institutionId?: string;
    }
  | { readonly family: 'Strategy'; readonly includeInactive: boolean }
  | { readonly family: 'CloseReason'; readonly includeInactive: boolean };

export type CatalogQueryResult =
  | {
      readonly family: 'Institution';
      readonly items: readonly InstitutionRecord[];
      readonly catalogRevision: number;
    }
  | {
      readonly family: 'Account';
      readonly items: readonly AccountRecord[];
      readonly catalogRevision: number;
    }
  | {
      readonly family: 'Strategy';
      readonly items: readonly StrategyRecord[];
      readonly catalogRevision: number;
    }
  | {
      readonly family: 'CloseReason';
      readonly items: readonly CloseReasonRecord[];
      readonly catalogRevision: number;
    };

export type CatalogFamily = 'Institution' | 'Account' | 'Strategy' | 'CloseReason';

/**
 * In-transaction snapshot of catalog records and precomputed active lookup maps.
 * Accessing metadata fields without `includeMeta: true`, or accessing family collections/maps,
 * `selectableAccountCount`, or `findActive*` helpers for unrequested `families`, throws loudly.
 */
export interface CatalogSnapshotInTx {
  readonly catalogRevision: number;
  readonly seedManifestVersion: number;
  readonly seededAt: string;
  readonly institutions: readonly InstitutionRecord[];
  readonly accounts: readonly AccountRecord[];
  readonly strategies: readonly StrategyRecord[];
  readonly closeReasons: readonly CloseReasonRecord[];
  readonly institutionLabelsById: ReadonlyMap<string, string>;
  readonly accountLabelsById: ReadonlyMap<string, string>;
  readonly strategyLabelsById: ReadonlyMap<string, string>;
  readonly strategiesById: ReadonlyMap<string, StrategyRecord>;
  readonly closeReasonLabelsById: ReadonlyMap<string, string>;
  readonly activeCloseReasons: readonly CloseReasonRecord[];
  readonly selectableAccountCount: number;
  findActiveAccountWithInstitution(accountId: string): {
    readonly account: AccountRecord;
    readonly institution: InstitutionRecord;
  } | null;
  findActiveStrategy(strategyId: string): StrategyRecord | null;
  findActiveCloseReason(closeReasonId: string | undefined): CloseReasonRecord | null;
}

export interface CatalogSeedStageResult {
  readonly catalogRevision: number;
  readonly seedManifestVersion: number;
  readonly additions: readonly string[];
  /** Present only when `includeSelectableAccountsCount: true` is passed. */
  readonly hasSelectableAccounts?: boolean;
}

export type SeedCatalogResult =
  | {
      readonly status: 'Seeded';
      readonly catalogRevision: number;
      readonly seedManifestVersion: number;
      readonly additions: readonly string[];
      readonly hasSelectableAccounts: boolean;
    }
  | RuntimeNotWritableResult;

export interface ReferenceCatalog {
  seedDefaults(): Promise<SeedCatalogResult>;
  save(command: CatalogSaveCommand): Promise<CatalogSaveResult>;
  query(request: CatalogQueryRequest): Promise<CatalogQueryResult>;
  loadSnapshotInTx(
    tx: ReadTxHandle,
    options?: {
      readonly families?: readonly CatalogFamily[];
      readonly includeMeta?: boolean;
    },
  ): Promise<CatalogSnapshotInTx>;
  stageSeedDefaultsInTx(
    tx: WriteTxHandle,
    nowIso: string,
    options?: { readonly includeSelectableAccountsCount?: boolean },
  ): Promise<CatalogSeedStageResult>;
}

function cleanLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function normalizeLabel(raw: string): string {
  return cleanLabel(raw).toLowerCase();
}

function sortByLabelThenId<T extends { currentLabel: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const byLabel = a.currentLabel.localeCompare(b.currentLabel, undefined, { sensitivity: 'base' });
    return byLabel !== 0 ? byLabel : a.id.localeCompare(b.id);
  });
}

function computeSelectableAccountCount(
  institutions: readonly InstitutionRecord[],
  accounts: readonly AccountRecord[],
): number {
  const activeInstitutionIds = new Set(
    institutions.filter((inst) => inst.status === 'Active').map((inst) => inst.id),
  );
  let count = 0;
  for (const acct of accounts) {
    if (acct.status === 'Active' && activeInstitutionIds.has(acct.institutionId)) {
      count += 1;
    }
  }
  return count;
}

function computeHasSelectableAccounts(
  institutions: readonly InstitutionRecord[],
  accounts: readonly AccountRecord[],
): boolean {
  return computeSelectableAccountCount(institutions, accounts) > 0;
}

async function loadCatalogSnapshotFromTx(
  tx: ReadTxHandle,
  options?: {
    readonly families?: readonly CatalogFamily[];
    readonly includeMeta?: boolean;
  },
): Promise<CatalogSnapshotInTx> {
  const familySet = new Set<CatalogFamily>(
    options?.families ?? ['Institution', 'Account', 'Strategy', 'CloseReason'],
  );
  const includeMeta = options?.includeMeta === true;

  const [meta, institutions, accounts, strategies, closeReasons] = await Promise.all([
    includeMeta ? tx.get('catalog_meta', 'singleton') : Promise.resolve(undefined),
    familySet.has('Institution') ? tx.getAll('catalog_institutions') : Promise.resolve([]),
    familySet.has('Account') ? tx.getAll('catalog_accounts') : Promise.resolve([]),
    familySet.has('Strategy') ? tx.getAll('catalog_strategies') : Promise.resolve([]),
    familySet.has('CloseReason') ? tx.getAll('catalog_close_reasons') : Promise.resolve([]),
  ]);

  const institutionsById = new Map(institutions.map((i) => [i.id, i]));
  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const strategiesById = new Map(strategies.map((s) => [s.id, s]));
  const closeReasonsById = new Map(closeReasons.map((c) => [c.id, c]));

  const institutionLabelsById = new Map(institutions.map((i) => [i.id, i.currentLabel]));
  const accountLabelsById = new Map(accounts.map((a) => [a.id, a.currentLabel]));
  const strategyLabelsById = new Map(strategies.map((s) => [s.id, s.currentLabel]));
  const closeReasonLabelsById = new Map(closeReasons.map((c) => [c.id, c.currentLabel]));
  const activeCloseReasons = sortByLabelThenId(closeReasons.filter((c) => c.status === 'Active'));
  const selectableAccountCount = computeSelectableAccountCount(institutions, accounts);

  const requireMeta = <T>(field: string, value: T): T => {
    if (!includeMeta) {
      throw new Error(`loadSnapshotInTx requires includeMeta: true before accessing ${field}.`);
    }
    return value;
  };
  const requireFamily = <T>(family: CatalogFamily, field: string, value: T): T => {
    if (!familySet.has(family)) {
      throw new Error(`loadSnapshotInTx requires the ${family} family before accessing ${field}.`);
    }
    return value;
  };
  const requireSelectableScope = <T>(accessor: string, value: T): T => {
    if (!familySet.has('Institution') || !familySet.has('Account')) {
      throw new Error(
        `loadSnapshotInTx requires both Institution and Account families before calling ${accessor}.`,
      );
    }
    return value;
  };

  return {
    get catalogRevision() {
      return requireMeta('catalogRevision', meta?.catalogRevision ?? 0);
    },
    get seedManifestVersion() {
      return requireMeta('seedManifestVersion', meta?.seedManifestVersion ?? 0);
    },
    get seededAt() {
      return requireMeta('seededAt', meta?.seededAt ?? '');
    },
    get institutions() {
      return requireFamily('Institution', 'institutions', institutions);
    },
    get accounts() {
      return requireFamily('Account', 'accounts', accounts);
    },
    get strategies() {
      return requireFamily('Strategy', 'strategies', strategies);
    },
    get closeReasons() {
      return requireFamily('CloseReason', 'closeReasons', closeReasons);
    },
    get institutionLabelsById() {
      return requireFamily('Institution', 'institutionLabelsById', institutionLabelsById);
    },
    get accountLabelsById() {
      return requireFamily('Account', 'accountLabelsById', accountLabelsById);
    },
    get strategyLabelsById() {
      return requireFamily('Strategy', 'strategyLabelsById', strategyLabelsById);
    },
    get strategiesById() {
      return requireFamily('Strategy', 'strategiesById', strategiesById);
    },
    get closeReasonLabelsById() {
      return requireFamily('CloseReason', 'closeReasonLabelsById', closeReasonLabelsById);
    },
    get activeCloseReasons() {
      return requireFamily('CloseReason', 'activeCloseReasons', activeCloseReasons);
    },
    get selectableAccountCount() {
      return requireSelectableScope('selectableAccountCount', selectableAccountCount);
    },
    findActiveAccountWithInstitution(accountId: string) {
      requireSelectableScope('findActiveAccountWithInstitution()', true);
      const account = accountsById.get(accountId);
      if (!account || account.status !== 'Active') {
        return null;
      }
      const institution = institutionsById.get(account.institutionId);
      if (!institution || institution.status !== 'Active') {
        return null;
      }
      return { account, institution };
    },
    findActiveStrategy(strategyId: string) {
      requireFamily('Strategy', 'findActiveStrategy()', true);
      const strategy = strategiesById.get(strategyId);
      return strategy && strategy.status === 'Active' ? strategy : null;
    },
    findActiveCloseReason(closeReasonId: string | undefined) {
      requireFamily('CloseReason', 'findActiveCloseReason()', true);
      if (!closeReasonId) {
        return null;
      }
      const closeReason = closeReasonsById.get(closeReasonId);
      return closeReason && closeReason.status === 'Active' ? closeReason : null;
    },
  };
}

async function stageCatalogSeedDefaultsInTx(
  tx: WriteTxHandle,
  nowIso: string,
  options?: { readonly includeSelectableAccountsCount?: boolean },
): Promise<CatalogSeedStageResult> {
  const includeAccountsCount = options?.includeSelectableAccountsCount === true;
  const families: CatalogFamily[] = includeAccountsCount
    ? ['Institution', 'Account', 'Strategy', 'CloseReason']
    : ['Strategy', 'CloseReason'];
  const snapshot = await loadCatalogSnapshotFromTx(tx, {
    families,
    includeMeta: true,
  });
  const hasSelectableAccounts = includeAccountsCount
    ? snapshot.selectableAccountCount > 0
    : undefined;

  const additions = seedCatalogRecords(
    (record) => tx.put('catalog_strategies', record),
    (record) => tx.put('catalog_close_reasons', record),
    snapshot.strategies,
    snapshot.closeReasons,
    nowIso,
  );

  if (
    snapshot.seedManifestVersion >= CATALOG_SEED_MANIFEST_VERSION &&
    additions.length === 0
  ) {
    return {
      catalogRevision: snapshot.catalogRevision,
      seedManifestVersion: snapshot.seedManifestVersion,
      additions: [],
      hasSelectableAccounts,
    };
  }

  const nextRevision = snapshot.catalogRevision + 1;
  const nextMeta: CatalogMetaRecord = {
    key: 'singleton',
    catalogRevision: nextRevision,
    seedManifestVersion: CATALOG_SEED_MANIFEST_VERSION,
    seededAt: snapshot.seededAt || nowIso,
  };
  tx.put('catalog_meta', nextMeta);

  return {
    catalogRevision: nextRevision,
    seedManifestVersion: CATALOG_SEED_MANIFEST_VERSION,
    additions,
    hasSelectableAccounts,
  };
}

async function readSnapshotFromTx(tx: ReadTxHandle) {
  const snapshot = await loadCatalogSnapshotFromTx(tx, {
    families: ['Institution', 'Account', 'Strategy'],
    includeMeta: true,
  });
  return {
    meta: {
      key: 'singleton' as const,
      catalogRevision: snapshot.catalogRevision,
      seedManifestVersion: snapshot.seedManifestVersion,
      seededAt: snapshot.seededAt,
    },
    institutions: [...snapshot.institutions],
    accounts: [...snapshot.accounts],
    strategies: [...snapshot.strategies],
  };
}

function buildStrategySeed(params: {
  readonly id: string;
  readonly productKey: string;
  readonly label: string;
  readonly roles: StrategyRecord['shape']['roles'];
  readonly now: string;
}): StrategyRecord {
  const { id, productKey, label, roles, now } = params;
  return {
    id,
    productKey,
    currentLabel: label,
    normalizedLabel: label.toLowerCase(),
    status: 'Active',
    revision: 1,
    shape: { roles },
    createdAt: now,
    updatedAt: now,
    history: [
      {
        revision: 1,
        action: 'Created',
        label,
        status: 'Active',
        recordedAt: now,
      },
    ],
  };
}

export function buildLongStockStrategySeed(now: string): StrategyRecord {
  return buildStrategySeed({
    id: LONG_STOCK_STRATEGY_ID,
    productKey: LONG_STOCK_PRODUCT_KEY,
    label: 'Long Stock',
    roles: [{ instrument: 'Stock', side: 'Long', relativeQuantity: 1 }],
    now,
  });
}

export function buildAllStrategySeeds(now: string): StrategyRecord[] {
  return [
    buildLongStockStrategySeed(now),
    buildStrategySeed({
      id: LONG_CALL_STRATEGY_ID,
      productKey: LONG_CALL_PRODUCT_KEY,
      label: 'Long Call',
      roles: [{ instrument: 'Call', side: 'Long', relativeQuantity: 1 }],
      now,
    }),
    buildStrategySeed({
      id: LONG_PUT_STRATEGY_ID,
      productKey: LONG_PUT_PRODUCT_KEY,
      label: 'Long Put',
      roles: [{ instrument: 'Put', side: 'Long', relativeQuantity: 1 }],
      now,
    }),
    buildStrategySeed({
      id: CASH_SECURED_PUT_STRATEGY_ID,
      productKey: CASH_SECURED_PUT_PRODUCT_KEY,
      label: 'Cash-Secured Put',
      roles: [{ instrument: 'Put', side: 'Short', relativeQuantity: 1 }],
      now,
    }),
    buildStrategySeed({
      id: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      productKey: VERTICAL_CALL_DEBIT_PRODUCT_KEY,
      label: 'Vertical Call Debit Spread',
      roles: [
        { instrument: 'Call', side: 'Long', relativeQuantity: 1 },
        { instrument: 'Call', side: 'Short', relativeQuantity: 1 },
      ],
      now,
    }),
    buildStrategySeed({
      id: VERTICAL_CALL_CREDIT_STRATEGY_ID,
      productKey: VERTICAL_CALL_CREDIT_PRODUCT_KEY,
      label: 'Vertical Call Credit Spread',
      roles: [
        { instrument: 'Call', side: 'Short', relativeQuantity: 1 },
        { instrument: 'Call', side: 'Long', relativeQuantity: 1 },
      ],
      now,
    }),
    buildStrategySeed({
      id: VERTICAL_PUT_DEBIT_STRATEGY_ID,
      productKey: VERTICAL_PUT_DEBIT_PRODUCT_KEY,
      label: 'Vertical Put Debit Spread',
      roles: [
        { instrument: 'Put', side: 'Short', relativeQuantity: 1 },
        { instrument: 'Put', side: 'Long', relativeQuantity: 1 },
      ],
      now,
    }),
    buildStrategySeed({
      id: VERTICAL_PUT_CREDIT_STRATEGY_ID,
      productKey: VERTICAL_PUT_CREDIT_PRODUCT_KEY,
      label: 'Vertical Put Credit Spread',
      roles: [
        { instrument: 'Put', side: 'Long', relativeQuantity: 1 },
        { instrument: 'Put', side: 'Short', relativeQuantity: 1 },
      ],
      now,
    }),
  ];
}

/**
 * Seeds default active strategies and close reasons in a write transaction.
 * Shared between `catalog.seedDefaults()` and `workspace.initialize()`.
 */
export function seedCatalogRecords(
  putStrategy: (record: StrategyRecord) => void,
  putCloseReason: (record: CloseReasonRecord) => void,
  existingStrategies: readonly StrategyRecord[],
  existingCloseReasons: readonly CloseReasonRecord[],
  now: string,
): string[] {
  const additions: string[] = [];
  for (const seedRecord of buildAllStrategySeeds(now)) {
    if (!existingStrategies.some((s) => s.productKey === seedRecord.productKey)) {
      putStrategy(seedRecord);
      additions.push(seedRecord.id);
    }
  }
  for (const seedRecord of buildCloseReasonSeeds(now)) {
    if (!existingCloseReasons.some((c) => c.productKey === seedRecord.productKey)) {
      putCloseReason(seedRecord);
      additions.push(seedRecord.id);
    }
  }
  return additions;
}

export function createReferenceCatalog(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
}): ReferenceCatalog {
  const { persistence, clock } = options;

  return {
    async seedDefaults(): Promise<SeedCatalogResult> {
      const txResult = await persistence.runWriteTransaction(
        [
          'catalog_meta',
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'catalog_close_reasons',
        ],
        async (tx): Promise<Exclude<SeedCatalogResult, RuntimeNotWritableResult>> => {
          const staged = await stageCatalogSeedDefaultsInTx(tx, clock.nowIso(), {
            includeSelectableAccountsCount: true,
          });
          if (staged.hasSelectableAccounts === undefined) {
            throw new Error('Expected hasSelectableAccounts when includeSelectableAccountsCount is true.');
          }
          return {
            status: 'Seeded',
            catalogRevision: staged.catalogRevision,
            seedManifestVersion: staged.seedManifestVersion,
            additions: staged.additions,
            hasSelectableAccounts: staged.hasSelectableAccounts,
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },

    loadSnapshotInTx: loadCatalogSnapshotFromTx,
    stageSeedDefaultsInTx: stageCatalogSeedDefaultsInTx,

    async save(command: CatalogSaveCommand): Promise<CatalogSaveResult> {
      const txResult = await persistence.runWriteTransaction(
        ['catalog_meta', 'catalog_institutions', 'catalog_accounts', 'catalog_strategies'],
        async (tx): Promise<Exclude<CatalogSaveResult, RuntimeNotWritableResult>> => {
          const snapshot = await readSnapshotFromTx(tx);
          const now = clock.nowIso();
          const nextCatalogRevision = snapshot.meta.catalogRevision + 1;
          const nextMeta: CatalogMetaRecord = {
            key: 'singleton',
            catalogRevision: nextCatalogRevision,
            seedManifestVersion: snapshot.meta.seedManifestVersion,
            seededAt: snapshot.meta.seededAt,
          };

          switch (command.kind) {
            case 'CreateInstitution': {
              const label = cleanLabel(command.label);
              if (!label) {
                return {
                  status: 'Rejected',
                  code: 'EmptyLabel',
                  message: 'Institution name is required.',
                };
              }
              const normalized = normalizeLabel(label);
              if (snapshot.institutions.some((inst) => inst.normalizedLabel === normalized)) {
                return {
                  status: 'Rejected',
                  code: 'DuplicateLabel',
                  message: `An institution named "${label}" already exists.`,
                };
              }

              const historyHead: CatalogHistoryEntry = {
                revision: 1,
                action: 'Created',
                label,
                status: 'Active',
                recordedAt: now,
              };
              const record: InstitutionRecord = {
                id: generateId('inst'),
                currentLabel: label,
                normalizedLabel: normalized,
                status: 'Active',
                revision: 1,
                createdAt: now,
                updatedAt: now,
                history: [historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_institutions', record);

              return {
                status: 'Saved',
                family: 'Institution',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  [...snapshot.institutions, record],
                  snapshot.accounts,
                ),
              };
            }

            case 'RenameInstitution': {
              const existing = snapshot.institutions.find((inst) => inst.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Institution not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Institution was modified since it was loaded.',
                };
              }
              const label = cleanLabel(command.label);
              if (!label) {
                return {
                  status: 'Rejected',
                  code: 'EmptyLabel',
                  message: 'Institution name is required.',
                };
              }
              if (label === existing.currentLabel) {
                return {
                  status: 'Unchanged',
                  family: 'Institution',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }
              const normalized = normalizeLabel(label);
              if (
                snapshot.institutions.some(
                  (inst) => inst.id !== existing.id && inst.normalizedLabel === normalized,
                )
              ) {
                return {
                  status: 'Rejected',
                  code: 'DuplicateLabel',
                  message: `An institution named "${label}" already exists.`,
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Renamed',
                label,
                status: existing.status,
                recordedAt: now,
              };
              const record: InstitutionRecord = {
                ...existing,
                currentLabel: label,
                normalizedLabel: normalized,
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_institutions', record);

              return {
                status: 'Saved',
                family: 'Institution',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions.map((i) => (i.id === record.id ? record : i)),
                  snapshot.accounts,
                ),
              };
            }

            case 'ArchiveInstitution': {
              const existing = snapshot.institutions.find((inst) => inst.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Institution not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Institution was modified since it was loaded.',
                };
              }
              if (existing.status === 'Archived') {
                return {
                  status: 'Unchanged',
                  family: 'Institution',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }
              const hasActiveAccounts = snapshot.accounts.some(
                (acct) => acct.institutionId === existing.id && acct.status === 'Active',
              );
              if (hasActiveAccounts) {
                return {
                  status: 'Rejected',
                  code: 'InstitutionHasSelectableAccounts',
                  message:
                    'Archive all active accounts under this institution before archiving the institution.',
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Archived',
                label: existing.currentLabel,
                status: 'Archived',
                recordedAt: now,
              };
              const record: InstitutionRecord = {
                ...existing,
                status: 'Archived',
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_institutions', record);

              return {
                status: 'Saved',
                family: 'Institution',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions.map((i) => (i.id === record.id ? record : i)),
                  snapshot.accounts,
                ),
              };
            }

            case 'ReactivateInstitution': {
              const existing = snapshot.institutions.find((inst) => inst.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Institution not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Institution was modified since it was loaded.',
                };
              }
              if (existing.status === 'Active') {
                return {
                  status: 'Unchanged',
                  family: 'Institution',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Reactivated',
                label: existing.currentLabel,
                status: 'Active',
                recordedAt: now,
              };
              const record: InstitutionRecord = {
                ...existing,
                status: 'Active',
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_institutions', record);

              return {
                status: 'Saved',
                family: 'Institution',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions.map((i) => (i.id === record.id ? record : i)),
                  snapshot.accounts,
                ),
              };
            }

            case 'CreateAccount': {
              const institution = snapshot.institutions.find(
                (inst) => inst.id === command.institutionId,
              );
              if (!institution || institution.status !== 'Active') {
                return {
                  status: 'Rejected',
                  code: 'InstitutionNotSelectable',
                  message: 'Accounts can only be created under an active institution.',
                };
              }
              const label = cleanLabel(command.label);
              if (!label) {
                return {
                  status: 'Rejected',
                  code: 'EmptyLabel',
                  message: 'Account name is required.',
                };
              }
              const normalized = normalizeLabel(label);
              if (
                snapshot.accounts.some(
                  (acct) =>
                    acct.institutionId === institution.id && acct.normalizedLabel === normalized,
                )
              ) {
                return {
                  status: 'Rejected',
                  code: 'DuplicateLabel',
                  message: `An account named "${label}" already exists under ${institution.currentLabel}.`,
                };
              }

              const historyHead: CatalogHistoryEntry = {
                revision: 1,
                action: 'Created',
                label,
                status: 'Active',
                recordedAt: now,
              };
              const record: AccountRecord = {
                id: generateId('acct'),
                institutionId: institution.id,
                currentLabel: label,
                normalizedLabel: normalized,
                status: 'Active',
                revision: 1,
                createdAt: now,
                updatedAt: now,
                history: [historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_accounts', record);

              return {
                status: 'Saved',
                family: 'Account',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions,
                  [...snapshot.accounts, record],
                ),
              };
            }

            case 'RenameAccount': {
              const existing = snapshot.accounts.find((acct) => acct.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Account not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Account was modified since it was loaded.',
                };
              }
              const label = cleanLabel(command.label);
              if (!label) {
                return {
                  status: 'Rejected',
                  code: 'EmptyLabel',
                  message: 'Account name is required.',
                };
              }
              if (label === existing.currentLabel) {
                return {
                  status: 'Unchanged',
                  family: 'Account',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }
              const normalized = normalizeLabel(label);
              if (
                snapshot.accounts.some(
                  (acct) =>
                    acct.id !== existing.id &&
                    acct.institutionId === existing.institutionId &&
                    acct.normalizedLabel === normalized,
                )
              ) {
                return {
                  status: 'Rejected',
                  code: 'DuplicateLabel',
                  message: `An account named "${label}" already exists under this institution.`,
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Renamed',
                label,
                status: existing.status,
                recordedAt: now,
              };
              const record: AccountRecord = {
                ...existing,
                currentLabel: label,
                normalizedLabel: normalized,
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_accounts', record);

              return {
                status: 'Saved',
                family: 'Account',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions,
                  snapshot.accounts.map((a) => (a.id === record.id ? record : a)),
                ),
              };
            }

            case 'ArchiveAccount': {
              const existing = snapshot.accounts.find((acct) => acct.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Account not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Account was modified since it was loaded.',
                };
              }
              if (existing.status === 'Archived') {
                return {
                  status: 'Unchanged',
                  family: 'Account',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Archived',
                label: existing.currentLabel,
                status: 'Archived',
                recordedAt: now,
              };
              const record: AccountRecord = {
                ...existing,
                status: 'Archived',
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_accounts', record);

              return {
                status: 'Saved',
                family: 'Account',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions,
                  snapshot.accounts.map((a) => (a.id === record.id ? record : a)),
                ),
              };
            }

            case 'ReactivateAccount': {
              const existing = snapshot.accounts.find((acct) => acct.id === command.id);
              if (!existing) {
                return { status: 'Rejected', code: 'NotFound', message: 'Account not found.' };
              }
              if (existing.revision !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentRevision: existing.revision,
                  message: 'Account was modified since it was loaded.',
                };
              }
              if (existing.status === 'Active') {
                return {
                  status: 'Unchanged',
                  family: 'Account',
                  record: existing,
                  catalogRevision: snapshot.meta.catalogRevision,
                };
              }
              const parent = snapshot.institutions.find(
                (inst) => inst.id === existing.institutionId,
              );
              if (!parent || parent.status !== 'Active') {
                return {
                  status: 'Rejected',
                  code: 'InstitutionNotSelectable',
                  message: 'Reactivate the parent institution before reactivating this account.',
                };
              }

              const nextRevision = existing.revision + 1;
              const historyHead: CatalogHistoryEntry = {
                revision: nextRevision,
                action: 'Reactivated',
                label: existing.currentLabel,
                status: 'Active',
                recordedAt: now,
              };
              const record: AccountRecord = {
                ...existing,
                status: 'Active',
                revision: nextRevision,
                updatedAt: now,
                history: [...existing.history, historyHead],
              };

              tx.put('catalog_meta', nextMeta);
              tx.put('catalog_accounts', record);

              return {
                status: 'Saved',
                family: 'Account',
                record,
                historyHead,
                catalogRevision: nextCatalogRevision,
                hasSelectableAccounts: computeHasSelectableAccounts(
                  snapshot.institutions,
                  snapshot.accounts.map((a) => (a.id === record.id ? record : a)),
                ),
              };
            }
          }
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },

    async query(request: CatalogQueryRequest): Promise<CatalogQueryResult> {
      if (request.family === 'CloseReason') {
        const { meta, closeReasons } = await persistence.runReadTransaction(
          ['catalog_meta', 'catalog_close_reasons'],
          async (tx) => ({
            meta: await tx.get('catalog_meta', 'singleton'),
            closeReasons: await tx.getAll('catalog_close_reasons'),
          }),
        );
        const filtered = request.includeInactive
          ? closeReasons
          : closeReasons.filter((c) => c.status === 'Active');
        return {
          family: 'CloseReason',
          items: sortByLabelThenId(filtered),
          catalogRevision: meta?.catalogRevision ?? 0,
        };
      }

      const snapshot = await persistence.runReadTransaction(
        ['catalog_meta', 'catalog_institutions', 'catalog_accounts', 'catalog_strategies'],
        readSnapshotFromTx,
      );
      if (request.family === 'Strategy') {
        const filtered = request.includeInactive
          ? snapshot.strategies
          : snapshot.strategies.filter((s) => s.status === 'Active');
        return {
          family: 'Strategy',
          items: sortByLabelThenId(filtered),
          catalogRevision: snapshot.meta.catalogRevision,
        };
      }
      if (request.family === 'Institution') {
        const filtered = request.includeInactive
          ? snapshot.institutions
          : snapshot.institutions.filter((inst) => inst.status === 'Active');
        return {
          family: 'Institution',
          items: sortByLabelThenId(filtered),
          catalogRevision: snapshot.meta.catalogRevision,
        };
      }

      const activeInstIds = new Set(
        snapshot.institutions.filter((i) => i.status === 'Active').map((i) => i.id),
      );
      let filtered = snapshot.accounts;
      if (request.institutionId) {
        filtered = filtered.filter((acct) => acct.institutionId === request.institutionId);
      }
      if (!request.includeInactive) {
        filtered = filtered.filter(
          (acct) => acct.status === 'Active' && activeInstIds.has(acct.institutionId),
        );
      }
      return {
        family: 'Account',
        items: sortByLabelThenId(filtered),
        catalogRevision: snapshot.meta.catalogRevision,
      };
    },
  };
}
