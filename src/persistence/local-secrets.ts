import { openDatabase, requestToPromise, type RuntimeWriteGate } from './idb';
import type { RuntimeNotWritableResult } from '../shared/result';

export const LOCAL_SECRETS_DB_NAME = 'tjv3_local_secrets';
export const LOCAL_SECRETS_STORE_NAME = 'provider_secrets';

export interface ProviderSecretRecord {
  readonly providerId: string;
  readonly apiKey: string;
  readonly updatedAt: string;
}

export type LocalSecretWriteResult =
  | { readonly status: 'Saved' }
  | { readonly status: 'Rejected'; readonly message: string }
  | RuntimeNotWritableResult;
export type LocalSecretDeleteResult = { readonly status: 'Deleted' } | RuntimeNotWritableResult;

export interface LocalSecretStore {
  hasSecret(providerId: string): Promise<boolean>;
  getSecret(providerId: string): Promise<string | null>;
  setSecret(providerId: string, apiKey: string, updatedAt: string): Promise<LocalSecretWriteResult>;
  deleteSecret(providerId: string): Promise<LocalSecretDeleteResult>;
}

function ensureLocalSecretStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(LOCAL_SECRETS_STORE_NAME)) {
    db.createObjectStore(LOCAL_SECRETS_STORE_NAME, { keyPath: 'providerId' });
  }
}

/**
 * Device-local isolated credential store (`tjv3_local_secrets`).
 * Structurally separate from `tjv3_ws_gen_<N>` so workspace migrations and backups never export API keys.
 */
export function createLocalSecretStore(options: {
  readonly indexedDB: IDBFactory | null | undefined;
  readonly writeGate: RuntimeWriteGate;
}): LocalSecretStore {
  const { indexedDB: idb, writeGate } = options;

  function blockedResult(): RuntimeNotWritableResult | null {
    const decision = writeGate.checkWritable();
    if (decision.writable) return null;
    return {
      status: 'RuntimeNotWritable',
      reason: decision.reason,
      failedChecks: decision.failedChecks,
    };
  }

  function unsupportedResult(): RuntimeNotWritableResult {
    return {
      status: 'RuntimeNotWritable',
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    };
  }

  async function getSecretImpl(providerId: string): Promise<string | null> {
    if (!idb) return null;
    let db: IDBDatabase;
    try {
      db = await openDatabase(idb, LOCAL_SECRETS_DB_NAME, 1, ensureLocalSecretStores);
    } catch {
      return null;
    }
    try {
      const tx = db.transaction(LOCAL_SECRETS_STORE_NAME, 'readonly');
      const rec = (await requestToPromise(
        tx.objectStore(LOCAL_SECRETS_STORE_NAME).get(providerId),
      )) as ProviderSecretRecord | undefined;
      return rec && typeof rec.apiKey === 'string' && rec.apiKey.trim().length > 0
        ? rec.apiKey
        : null;
    } catch {
      return null;
    } finally {
      db.close();
    }
  }

  return {
    async hasSecret(providerId: string): Promise<boolean> {
      const val = await getSecretImpl(providerId);
      return val !== null && val.trim().length > 0;
    },

    getSecret: getSecretImpl,

    async setSecret(
      providerId: string,
      apiKey: string,
      updatedAt: string,
    ): Promise<LocalSecretWriteResult> {
      const preBlocked = blockedResult();
      if (preBlocked) return preBlocked;
      const trimmed = apiKey.trim();
      if (trimmed.length === 0) {
        return {
          status: 'Rejected',
          message: 'API key must not be blank.',
        };
      }
      if (!idb) {
        return unsupportedResult();
      }
      let db: IDBDatabase;
      try {
        db = await openDatabase(idb, LOCAL_SECRETS_DB_NAME, 1, ensureLocalSecretStores);
      } catch {
        return unsupportedResult();
      }
      try {
        const innerBlocked = blockedResult();
        if (innerBlocked) return innerBlocked;
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(LOCAL_SECRETS_STORE_NAME, 'readwrite');
          tx.objectStore(LOCAL_SECRETS_STORE_NAME).put({
            providerId,
            apiKey: trimmed,
            updatedAt,
          } satisfies ProviderSecretRecord);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Secret write transaction failed'));
          tx.onabort = () => reject(tx.error ?? new Error('Secret write transaction aborted'));
        });
        return { status: 'Saved' };
      } catch {
        return unsupportedResult();
      } finally {
        db.close();
      }
    },

    async deleteSecret(providerId: string): Promise<LocalSecretDeleteResult> {
      const preBlocked = blockedResult();
      if (preBlocked) return preBlocked;
      if (!idb) {
        return unsupportedResult();
      }
      let db: IDBDatabase;
      try {
        db = await openDatabase(idb, LOCAL_SECRETS_DB_NAME, 1, ensureLocalSecretStores);
      } catch {
        return unsupportedResult();
      }
      try {
        const innerBlocked = blockedResult();
        if (innerBlocked) return innerBlocked;
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(LOCAL_SECRETS_STORE_NAME, 'readwrite');
          tx.objectStore(LOCAL_SECRETS_STORE_NAME).delete(providerId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Secret delete transaction failed'));
          tx.onabort = () => reject(tx.error ?? new Error('Secret delete transaction aborted'));
        });
        return { status: 'Deleted' };
      } catch {
        return unsupportedResult();
      } finally {
        db.close();
      }
    },
  };
}
