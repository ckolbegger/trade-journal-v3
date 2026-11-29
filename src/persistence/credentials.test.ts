import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { createPersistence, migrationChain, type StoreRecord, type WriteGate } from './index.ts';
import type { RuntimeNotWritable } from '../delivery/runtime-not-writable.ts';
import { TEST_SESSION_POLICY } from '../../tests/support/session-policy.ts';
import { createCredentialStore } from './credentials.ts';

// T11.7: the credential store, its own database tj-credentials (D11 A334, N2).

// A canary, never a real key.
const CANARY = 'CANARY-credential-value-0001';

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});

const writable: WriteGate = { current: () => null, recheck: () => Promise.resolve(null) };

function store(writeGate: WriteGate = writable) {
  return createCredentialStore({ indexedDB: factory, writeGate });
}

function rawOpen(name: string, version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? factory.open(name) : factory.open(name, version);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('open failed'));
  });
}

async function rawGetAll(database: string, name: string): Promise<unknown[]> {
  const db = await rawOpen(database);
  try {
    return await new Promise((resolve) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('request failed'));
  });
}

// A Workspace as release D10 left it (schema version 7), which the next release migrates to schema 8.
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

async function seedV7Workspace(name: string, records: readonly StoreRecord[]): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = factory.open(name, 1);
    open.onupgradeneeded = () => {
      const tx = open.transaction!;
      for (const [s, keyPath] of Object.entries(V7_STORES)) open.result.createObjectStore(s, { keyPath });
      tx.objectStore('meta').put({ key: 'schema', schemaVersion: 7 });
      tx.objectStore('meta').put({ key: 'content', contentRevision: 7 });
      for (const { store: s, value } of records) tx.objectStore(s).put({ ...value, revision: 7 });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('open failed'));
  });
  db.close();
  const root = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = factory.open('tj-root', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('pointer', { keyPath: 'key' });
      open.result.createObjectStore('diagnostics', { keyPath: 'id' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('open failed'));
  });
  await request(root.transaction('pointer', 'readwrite').objectStore('pointer').put({ key: 'current', databaseName: name }));
  root.close();
}

describe('credential store', () => {
  it('should create the tj-credentials database with one empty credentials store on first use, and leave tj-root at version 1', async () => {
    const s = store();
    expect(await s.isSaved('marketdata')).toBe(false);

    const names = (await factory.databases()).map((d) => d.name);
    expect(names).toEqual(['tj-credentials']);
    const db = await rawOpen('tj-credentials');
    expect(db.version).toBe(1);
    expect(Array.from(db.objectStoreNames)).toEqual(['credentials']);
    db.close();
    expect(await rawGetAll('tj-credentials', 'credentials')).toEqual([]);
  });

  it('should save a credential for a providerId and read it back only through the adapter reader', async () => {
    const s = store();
    expect(await s.save('marketdata', CANARY)).toEqual({ kind: 'Saved' });

    expect(await s.readerFor('marketdata')()).toBe(CANARY);
    expect(await s.readerFor('other')()).toBeNull();
    // It survives a new connection, as one record keyed by providerId.
    expect(await rawGetAll('tj-credentials', 'credentials')).toEqual([{ providerId: 'marketdata', key: CANARY }]);
    expect(await store().readerFor('marketdata')()).toBe(CANARY);
  });

  it('should say only whether a credential is saved for a providerId, never its value, to every other caller', async () => {
    const s = store();
    expect(await s.isSaved('marketdata')).toBe(false);
    const saved = await s.save('marketdata', CANARY);

    expect(await s.isSaved('marketdata')).toBe(true);
    expect(await s.isSaved('other')).toBe(false);
    // Nothing a caller can call or receive other than a reader carries the value.
    const results = [saved, await s.isSaved('marketdata'), Object.keys(s)];
    expect(JSON.stringify(results)).not.toContain(CANARY);
    expect(Object.keys(s).sort()).toEqual(['exclusive', 'isSaved', 'readerFor', 'remove', 'removeAll', 'save']);
    expect(typeof (await s.isSaved('marketdata'))).toBe('boolean');
  });

  it('should delete one provider credential, and every credential at once', async () => {
    const s = store();
    await s.save('a', CANARY);
    await s.save('b', CANARY + '-b');
    await s.save('c', CANARY + '-c');

    expect(await s.remove('a')).toEqual({ kind: 'Removed' });
    expect(await s.isSaved('a')).toBe(false);
    expect(await s.isSaved('b')).toBe(true);
    expect(await s.remove('a')).toEqual({ kind: 'Removed' });

    expect(await s.removeAll()).toEqual({ kind: 'Removed' });
    expect(await rawGetAll('tj-credentials', 'credentials')).toEqual([]);
    expect(await s.readerFor('b')()).toBeNull();
  });

  it('should open the credential database again after a failed open', async () => {
    // A database already at a newer version makes the first open fail with VersionError.
    (await rawOpen('tj-credentials', 2)).close();
    const s = store();
    await expect(s.save('marketdata', CANARY)).rejects.toBeDefined();

    await new Promise<void>((resolve, reject) => {
      const del = factory.deleteDatabase('tj-credentials');
      del.onsuccess = () => resolve();
      del.onerror = () => reject(del.error ?? new Error('delete failed'));
    });
    expect(await s.save('marketdata', CANARY)).toEqual({ kind: 'Saved' });
    expect(await s.readerFor('marketdata')()).toBe(CANARY);
  });

  it('should refuse a write when the session is not Writable, with RuntimeNotWritable', async () => {
    const refusal: RuntimeNotWritable = {
      kind: 'RuntimeNotWritable',
      runtimeReadiness: 'RecoveryOnly',
      failedChecks: [{ check: 'inventory', reason: 'InventoryInvalid' }],
      workspaceStatus: 'RecoveryOnly',
      safeActions: [{ action: 'ReadOnly', explanation: 'Read only.' }],
    };
    let blocked: RuntimeNotWritable | null = null;
    const s = store({ current: () => blocked, recheck: () => Promise.resolve(blocked) });
    await s.save('marketdata', CANARY);

    blocked = refusal;
    expect(await s.save('marketdata', 'CANARY-other')).toEqual(refusal);
    expect(await s.remove('marketdata')).toEqual(refusal);
    expect(await s.removeAll()).toEqual(refusal);
    // Reading still works, and nothing changed.
    expect(await s.isSaved('marketdata')).toBe(true);
    expect(await s.readerFor('marketdata')()).toBe(CANARY);
  });

  it('should refuse a write when readiness rerun refuses even if the cached state is Writable', async () => {
    const refusal: RuntimeNotWritable = {
      kind: 'RuntimeNotWritable',
      runtimeReadiness: 'RecoveryOnly',
      failedChecks: [{ check: 'inventory', reason: 'InventoryInvalid' }],
      workspaceStatus: 'RecoveryOnly',
      safeActions: [{ action: 'ReadOnly', explanation: 'Read only.' }],
    };
    let rerun: RuntimeNotWritable | null = null;
    // The cached state always says Writable; only the rerun can refuse.
    const s = store({ current: () => null, recheck: () => Promise.resolve(rerun) });
    await s.save('marketdata', CANARY);

    rerun = refusal;
    expect(await s.save('marketdata', 'CANARY-other')).toEqual(refusal);
    expect(await s.remove('marketdata')).toEqual(refusal);
    expect(await s.removeAll()).toEqual(refusal);
    expect(await s.readerFor('marketdata')()).toBe(CANARY);
  });

  it('should keep the credential through a Workspace schema migration pointer flip', async () => {
    await seedV7Workspace('tj-ws-v7', [{ store: 'catalog', value: { id: 'institution-1', label: 'Broker' } }]);
    const s = store();
    await s.save('marketdata', CANARY);
    const before = await rawGetAll('tj-credentials', 'credentials');

    let n = 0;
    const p = createPersistence({ indexedDB: factory, ids: { next: () => `m-${String(++n).padStart(4, '0')}` }, writeGate: writable, sessionPolicy: TEST_SESSION_POLICY });
    const { databaseName: candidate } = await p.createCandidate();
    await p.copySnapshot('tj-ws-v7', candidate, migrationChain(7));
    expect(await p.activateCandidate(candidate, 'tj-ws-v7')).toEqual({ kind: 'Activated' });
    p.close();

    expect(await p.inspectRoot()).toEqual(expect.objectContaining({ kind: 'KnownWorkspace', databaseName: candidate, schemaVersion: 8 }));
    expect(await rawGetAll('tj-credentials', 'credentials')).toEqual(before);
    expect(await s.readerFor('marketdata')()).toBe(CANARY);
    expect(await store().isSaved('marketdata')).toBe(true);
  });
});
