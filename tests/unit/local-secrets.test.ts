import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  CURRENT_SCHEMA_VERSION,
  createPersistenceSeam,
} from '../../src/persistence/idb';
import {
  LOCAL_SECRETS_DB_NAME,
  createLocalSecretStore,
} from '../../src/persistence/local-secrets';
import { snapshotAllStores } from '../helpers/store-snapshot';

describe('LocalSecretStore (isolated tjv3_local_secrets DB)', () => {
  it('stores, checks, reads, and deletes a static API key without touching workspace stores', async () => {
    const idb = new IDBFactory();
    const persistence = createPersistenceSeam({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    await persistence.runWriteTransaction(['workspace_meta'], (tx) => {
      tx.put('workspace_meta', {
        key: 'singleton',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 1,
        initializedAt: '2026-11-30T00:00:00.000Z',
        updatedAt: '2026-11-30T00:00:00.000Z',
      });
    });
    const beforeWorkspace = await snapshotAllStores(persistence);

    const secrets = createLocalSecretStore({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    expect(LOCAL_SECRETS_DB_NAME).toBe('tjv3_local_secrets');
    expect(await secrets.hasSecret('marketdata_app')).toBe(false);
    expect(await secrets.getSecret('marketdata_app')).toBeNull();

    const saved = await secrets.setSecret(
      'marketdata_app',
      'md-test-api-key-9999',
      '2026-11-30T15:00:00.000Z',
    );
    expect(saved).toEqual({ status: 'Saved' });
    expect(await secrets.hasSecret('marketdata_app')).toBe(true);
    expect(await secrets.getSecret('marketdata_app')).toBe('md-test-api-key-9999');

    // Workspace stores must remain completely untouched by secret writes
    expect(await snapshotAllStores(persistence)).toEqual(beforeWorkspace);

    const deleted = await secrets.deleteSecret('marketdata_app');
    expect(deleted).toEqual({ status: 'Deleted' });
    expect(await secrets.hasSecret('marketdata_app')).toBe(false);
    expect(await secrets.getSecret('marketdata_app')).toBeNull();
    expect(await snapshotAllStores(persistence)).toEqual(beforeWorkspace);
  });

  it('rejects setSecret and deleteSecret with RuntimeNotWritable and preserves existing key when writeGate denies writes', async () => {
    const idb = new IDBFactory();
    let writable = true;
    const secrets = createLocalSecretStore({
      indexedDB: idb,
      writeGate: {
        checkWritable: () =>
          writable
            ? { writable: true }
            : {
                writable: false,
                reason: 'RecoveryOnly',
                failedChecks: ['service_worker_control'],
              },
      },
    });

    await secrets.setSecret('marketdata_app', 'md-key-1234', '2026-11-30T15:00:00.000Z');
    writable = false;

    const blockedSet = await secrets.setSecret(
      'marketdata_app',
      'md-key-overwrite',
      '2026-11-30T16:00:00.000Z',
    );
    expect(blockedSet).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'RecoveryOnly',
      failedChecks: ['service_worker_control'],
    });
    expect(await secrets.getSecret('marketdata_app')).toBe('md-key-1234');

    const blockedDelete = await secrets.deleteSecret('marketdata_app');
    expect(blockedDelete).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'RecoveryOnly',
      failedChecks: ['service_worker_control'],
    });
    expect(await secrets.getSecret('marketdata_app')).toBe('md-key-1234');
  });

  it('works when destructured, trims untrimmed keys, and rejects whitespace-only keys', async () => {
    const idb = new IDBFactory();
    const secrets = createLocalSecretStore({
      indexedDB: idb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const { hasSecret, getSecret, setSecret } = secrets;

    const blankRes = await setSecret('marketdata_app', '   ', '2026-11-30T16:00:00.000Z');
    expect(blankRes).toEqual({
      status: 'Rejected',
      message: 'API key must not be blank.',
    });
    expect(await hasSecret('marketdata_app')).toBe(false);

    const saved = await setSecret('marketdata_app', '  md-trimmed-key  ', '2026-11-30T16:01:00.000Z');
    expect(saved).toEqual({ status: 'Saved' });
    expect(await hasSecret('marketdata_app')).toBe(true);
    expect(await getSecret('marketdata_app')).toBe('md-trimmed-key');
  });

  it('degrades gracefully on IDB open failure without crashing reads or writes', async () => {
    const failingIdb = {
      open: () => {
        const req = {
          result: null,
          error: new DOMException('Blocked', 'SecurityError'),
          onsuccess: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onupgradeneeded: null as (() => void) | null,
        };
        queueMicrotask(() => req.onerror?.());
        return req as unknown as IDBOpenDBRequest;
      },
    } as unknown as IDBFactory;

    const secrets = createLocalSecretStore({
      indexedDB: failingIdb,
      writeGate: { checkWritable: () => ({ writable: true }) },
    });

    expect(await secrets.getSecret('marketdata_app')).toBeNull();
    expect(await secrets.hasSecret('marketdata_app')).toBe(false);
    expect(await secrets.setSecret('marketdata_app', 'k1', '2026-11-30T16:00:00.000Z')).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    });
    expect(await secrets.deleteSecret('marketdata_app')).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    });
  });
});
