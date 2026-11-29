import { readdirSync, readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_SESSION_POLICY } from '../../tests/support/session-policy.ts';
import { dumpAll } from '../../tests/support/stack.ts';
import { withWalkedReflections } from '../../tools/fixture-views.ts';
import { compareSnapshot } from '../../tools/fixtures/snapshot-compare.ts';
import { FIXTURES_DIR, launchOn, loadDump, viewsOf, type WorkspaceDump } from '../../tools/fixtures/workspace-fixture.ts';
import { sequentialIds } from '../../tests/support/workspace.ts';
import { createPersistence, migrationChain, type Persistence, type StoreRecord, type WriteGate } from './index.ts';

// T11.6: schema version 8 and the v7 to v8 transform (D11 A335): every observation record gains empty Daily Bars and
// a null effective Bar, and the nonsecret `providerConfig` store is created empty.

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});

const writable: WriteGate = { current: () => null, recheck: () => Promise.resolve(null) };

function persistence(prefix = 'p'): Persistence {
  let n = 0;
  return createPersistence({
    indexedDB: factory,
    ids: { next: () => `${prefix}-${String(++n).padStart(4, '0')}` },
    writeGate: writable,
    sessionPolicy: TEST_SESSION_POLICY,
  });
}

// Raw IndexedDB access, independent of the code under test.
function rawOpen(name: string, version?: number, upgrade?: (db: IDBDatabase, tx: IDBTransaction) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? factory.open(name) : factory.open(name, version);
    if (upgrade) request.onupgradeneeded = () => upgrade(request.result, request.transaction!);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('open failed'));
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('request failed'));
  });
}

async function rawGetAll(database: string, store: string): Promise<Record<string, unknown>[]> {
  const db = await rawOpen(database);
  try {
    return (await request(db.transaction(store).objectStore(store).getAll())) as Record<string, unknown>[];
  } finally {
    db.close();
  }
}

async function storeNames(database: string): Promise<string[]> {
  const db = await rawOpen(database);
  try {
    return Array.from(db.objectStoreNames).sort();
  } finally {
    db.close();
  }
}

// A Workspace as release D10 left it: schema version 7 (the same stores as schema 6).
const V7_STORES: Readonly<Record<string, string | string[]>> = {
  meta: 'key',
  catalog: 'id',
  journalTypes: 'id',
  journalDefinitions: 'id',
  journalEntries: 'id',
  journalDeclines: 'id',
  journalObligations: 'obligationKey',
  journalDebts: 'debtId',
  trades: 'tradeId',
  observations: ['tradingDate', 'instrumentKey'],
};

async function seedWorkspace(name: string, records: readonly StoreRecord[], schemaVersion = 7): Promise<void> {
  const db = await rawOpen(name, 1, (upgrading, tx) => {
    for (const [store, keyPath] of Object.entries(V7_STORES)) upgrading.createObjectStore(store, { keyPath });
    tx.objectStore('meta').put({ key: 'schema', schemaVersion });
    tx.objectStore('meta').put({ key: 'content', contentRevision: 7 });
    for (const { store, value } of records) tx.objectStore(store).put({ ...value, revision: 7 });
  });
  db.close();
  const root = await rawOpen('tj-root', 1, (upgrading) => {
    upgrading.createObjectStore('pointer', { keyPath: 'key' });
    upgrading.createObjectStore('diagnostics', { keyPath: 'id' });
  });
  await request(root.transaction('pointer', 'readwrite').objectStore('pointer').put({ key: 'current', databaseName: name }));
  root.close();
}

const V7_OBSERVATION = {
  tradingDate: '2026-10-12',
  instrumentKey: 'MSFT',
  resolutionRevision: 3,
  marks: [
    { revisionId: 'mark-1', revisionNumber: 1, price: '410.25', source: 'Manual', intention: 'InitialManual', observedAt: '2026-10-12T21:00:00Z', savedAt: '2026-10-12T21:00:00Z' },
    {
      revisionId: 'mark-2',
      revisionNumber: 2,
      price: '410.50',
      source: 'Manual',
      intention: 'Correction',
      reason: 'Typo',
      supersedes: 'mark-1',
      correctionFootprint: { key: { instrumentKey: 'MSFT', tradingDate: '2026-10-12' }, effectDate: '2026-10-12', savedAt: '2026-10-13T14:00:00Z', domains: ['Valuation'], replayInterval: { from: '2026-10-12', to: '2026-10-13' } },
      observedAt: '2026-10-13T14:00:00Z',
      savedAt: '2026-10-13T14:00:00Z',
    },
  ],
  effectiveMarkId: 'mark-2',
  acknowledgments: [{ versionId: 'ack-1', kind: 'Asserted', savedAt: '2026-10-12T20:00:00Z' }],
  effectiveAcknowledgmentId: 'ack-1',
};

const V7_RECORDS: readonly StoreRecord[] = [
  { store: 'meta', value: { key: 'settings', timeZone: 'America/New_York' } },
  { store: 'catalog', value: { id: 'institution-1', label: 'Broker' } },
  { store: 'observations', value: V7_OBSERVATION },
  { store: 'observations', value: { tradingDate: '2026-10-13', instrumentKey: 'XYZ261120C00055000', resolutionRevision: 1, marks: [], effectiveMarkId: null, acknowledgments: [], effectiveAcknowledgmentId: null } },
];

describe('schema 8 (A335)', () => {
  it('should migrate a version-7 Workspace to version 8, every observation record gaining empty bars and a null effectiveBarId, with every Mark and acknowledgment unchanged', async () => {
    await seedWorkspace('tj-ws-v7', V7_RECORDS);
    const p = persistence('m');
    expect(await p.inspectRoot()).toEqual({ kind: 'OlderSchema', databaseName: 'tj-ws-v7', schemaVersion: 7 });

    const { databaseName: candidate } = await p.createCandidate();
    await p.copySnapshot('tj-ws-v7', candidate, migrationChain(7));

    const observations = await rawGetAll(candidate, 'observations');
    expect(observations).toHaveLength(2);
    for (const record of V7_RECORDS.filter((r) => r.store === 'observations')) {
      expect(observations).toContainEqual({ ...record.value, bars: [], effectiveBarId: null, revision: 1 });
    }
    expect(await rawGetAll(candidate, 'meta')).toEqual(expect.arrayContaining([{ key: 'schema', schemaVersion: 8 }]));
    expect(await rawGetAll(candidate, 'catalog')).toEqual([{ id: 'institution-1', label: 'Broker', revision: 1 }]);
  });

  it('should create the empty providerConfig store', async () => {
    await seedWorkspace('tj-ws-v7', V7_RECORDS);
    const p = persistence('c');
    const { databaseName: candidate } = await p.createCandidate();
    const { counts } = await p.copySnapshot('tj-ws-v7', candidate, migrationChain(7));

    expect(await storeNames(candidate)).toEqual([...Object.keys(V7_STORES), 'providerConfig'].sort());
    expect(await rawGetAll(candidate, 'providerConfig')).toEqual([]);
    expect(counts).not.toHaveProperty('providerConfig');
  });

  it('should leave a version-7 Workspace intact when the version-8 candidate fails', async () => {
    const dump = structuredClone(JSON.parse(readFileSync('tests/fixtures/workspace-v7/dump.json', 'utf8')) as WorkspaceDump);
    const database = 'tj-ws-fx-0013';
    // A Trade naming an Account the Workspace does not hold fails the candidate's validation.
    (dump.databases[database]!.stores['trades']!.records as Record<string, unknown>[])[0]!['accountId'] = 'fx-unknown';
    const stored = await loadDump(dump);
    // The raw readers below open this device's databases.
    factory = stored;
    const app = await launchOn(stored, dump.asOf, sequentialIds('verify'));
    const before = (await dumpAll(stored))[database];

    expect(await app.Workspace.initialize({})).toEqual(expect.objectContaining({ kind: 'MigrationBlocked', stage: 'Validate', fromVersion: 7, toVersion: 8 }));

    const after = await dumpAll(stored);
    expect(after[database]).toEqual(before);
    expect(Object.keys(after).sort()).toEqual(['tj-root', database]);
    expect(await rawGetAll(database, 'meta')).toEqual(expect.arrayContaining([{ key: 'schema', schemaVersion: 7 }]));
    for (const record of await rawGetAll(database, 'observations')) expect(record).not.toHaveProperty('bars');
  });

  // Every frozen Workspace opens with this release, migrating to schema 8, and presents the views its own release froze
  // (A335 keeps 'Manual' as the string, so no expected view changes).
  const FROZEN = readdirSync(FIXTURES_DIR)
    .filter((name) => /^workspace-v[1-7](-|$)/.test(name))
    .sort();

  it('should open every frozen workspace-v1 to workspace-v7 fixture to equal views at version 8', async () => {
    // The check is not vacuous: every schema from 1 to 7 has a frozen fixture.
    expect(new Set(FROZEN.map((name) => /^workspace-v(\d)/.exec(name)![1]))).toEqual(new Set(['1', '2', '3', '4', '5', '6', '7']));
    for (const name of FROZEN) {
      const dump = JSON.parse(readFileSync(`${FIXTURES_DIR}/${name}/dump.json`, 'utf8')) as WorkspaceDump;
      const expected: unknown = JSON.parse(readFileSync(`${FIXTURES_DIR}/${name}/expected-views.json`, 'utf8'));
      const app = await launchOn(await loadDump(dump), dump.asOf, sequentialIds('verify'));
      const opened = await app.Workspace.initialize({});
      expect(opened, name).toEqual(expect.objectContaining({ kind: 'Opened' }));
      if (opened.kind !== 'Opened') continue;
      expect(opened.receipt.migration, name).toEqual(expect.objectContaining({ fromVersion: dump.schemaVersion, toVersion: 8 }));
      expect(await app.Workspace.getStatus(), name).toEqual(expect.objectContaining({ kind: 'Ready', schemaVersion: 8 }));
      const views = withWalkedReflections(await viewsOf(app, dump.schemaVersion, dump.asOf));
      expect(compareSnapshot(views, expected), name).toEqual([]);
    }
  });
});
