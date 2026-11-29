import type { IDBPDatabase } from 'idb';
import type { RuntimeNotWritable } from '../delivery/runtime-not-writable.ts';
import { openDatabase } from './idb.ts';
import type { WriteGate } from './persistence.ts';

// The credential lives in a database of its own: no Workspace migration copies it and no backup reads it (D11 A334).
const CREDENTIALS_DATABASE = 'tj-credentials';
const CREDENTIALS_VERSION = 1;
const STORE = 'credentials';

// Structurally the market-data port's CredentialReader (persistence imports no module).
export type CredentialReader = () => Promise<string | null>;

export interface CredentialStoreDeps {
  readonly indexedDB: IDBFactory;
  readonly writeGate: WriteGate;
}

export interface CredentialStore {
  save(providerId: string, key: string): Promise<{ readonly kind: 'Saved' } | RuntimeNotWritable>;
  // Whether a credential is saved, never its value.
  isSaved(providerId: string): Promise<boolean>;
  // The only way the value leaves the store: a reader for one provider, handed to that provider's adapter.
  readerFor(providerId: string): CredentialReader;
  remove(providerId: string): Promise<{ readonly kind: 'Removed' } | RuntimeNotWritable>;
  removeAll(): Promise<{ readonly kind: 'Removed' } | RuntimeNotWritable>;
  // Runs `work` alone, after every earlier exclusive call has finished. A change that spans the credential and another
  // store (an Enable's revision and key, a Restore's clear and switch) holds it so the two cannot interleave.
  exclusive<T>(work: () => Promise<T>): Promise<T>;
}

export function createCredentialStore(deps: CredentialStoreDeps): CredentialStore {
  let connection: Promise<IDBPDatabase> | undefined;
  function open(): Promise<IDBPDatabase> {
    connection ??= openDatabase(deps.indexedDB, CREDENTIALS_DATABASE, CREDENTIALS_VERSION, (db) => {
      db.createObjectStore(STORE, { keyPath: 'providerId' });
    });
    // A failed open is not kept: the next call tries again.
    connection.catch(() => {
      connection = undefined;
    });
    return connection;
  }

  async function read(providerId: string): Promise<string | null> {
    const record = (await (await open()).get(STORE, providerId)) as { readonly key: string } | undefined;
    return record?.key ?? null;
  }

  // Every write asks the session's gate afresh (AC-DEL-004, AC-DEL-006).
  async function gated<T>(write: () => Promise<T>): Promise<T | RuntimeNotWritable> {
    return (await deps.writeGate.recheck()) ?? write();
  }

  // The tail of the queue exclusive calls wait in.
  let turn: Promise<void> = Promise.resolve();

  return {
    exclusive: async (work) => {
      const earlier = turn;
      let done!: () => void;
      turn = new Promise<void>((resolve) => (done = resolve));
      await earlier;
      try {
        return await work();
      } finally {
        done();
      }
    },
    save: (providerId, key) =>
      gated(async () => {
        await (await open()).put(STORE, { providerId, key });
        return { kind: 'Saved' } as const;
      }),
    isSaved: async (providerId) => (await read(providerId)) !== null,
    readerFor: (providerId) => () => read(providerId),
    remove: (providerId) =>
      gated(async () => {
        await (await open()).delete(STORE, providerId);
        return { kind: 'Removed' } as const;
      }),
    removeAll: () =>
      gated(async () => {
        await (await open()).clear(STORE);
        return { kind: 'Removed' } as const;
      }),
  };
}
