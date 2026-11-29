import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { fixedClock } from '../../domain/time/index.ts';
import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import { createPersistence, type WriteGate } from '../../persistence/index.ts';
import { createCredentialStore } from '../../persistence/credentials.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createMarketData } from './index.ts';
import type { ProviderDescriptor } from './provider/port.ts';

// T11.8: configureProvider and getProviderConfiguration (D11 A334, A335).

// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-0008';
const PROVIDER: ProviderDescriptor = {
  providerId: 'testprov',
  label: 'Test Provider',
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: { maxInstrumentsPerRequest: 10, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 },
  baseUrl: 'https://provider.invalid',
};
const REFUSAL: RuntimeNotWritable = {
  kind: 'RuntimeNotWritable',
  runtimeReadiness: 'RecoveryOnly',
  failedChecks: [{ check: 'control', reason: 'SessionSuperseded' }],
  workspaceStatus: 'RecoveryOnly',
  safeActions: [{ action: 'Reload', explanation: 'Updated in another tab: reload when ready.' }],
};

async function setup() {
  const indexedDB = new IDBFactory();
  const state = { refusal: null as RuntimeNotWritable | null };
  const writeGate: WriteGate = { current: () => state.refusal, recheck: () => Promise.resolve(state.refusal) };
  const persistence = createPersistence({ indexedDB, ids: sequentialIds('ws'), writeGate, sessionPolicy: { ...nyseSessionPolicy.identity } });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const credentials = createCredentialStore({ indexedDB, writeGate });
  const marketData = createMarketData({
    persistence,
    ids: sequentialIds('rev'),
    clock: fixedClock('2026-10-13T16:00:00Z'),
    sessionPolicy: nyseSessionPolicy,
    pricing: { providers: [PROVIDER], credentials },
  });
  return { marketData, persistence, credentials, state };
}

async function storedRevisions(persistence: Awaited<ReturnType<typeof setup>>['persistence']) {
  return (await persistence.readSnapshot(['providerConfig'], (tx) => tx.getAll('providerConfig'))).value;
}

const enable = (apiKey = CANARY, expectedRevision: 'None' | number = 'None') => ({ expectedRevision, change: { kind: 'Enable' as const, providerId: 'testprov', apiKey } });

describe('configureProvider and getProviderConfiguration', () => {
  it('should return Disabled at revision None for a new Workspace', async () => {
    const { marketData } = await setup();
    expect(await marketData.getProviderConfiguration()).toEqual({ state: 'Disabled', revision: 'None', providerId: null, label: null, keySaved: false });
  });

  it('should enable the one installed provider with a key, saving the key in the credential store and a nonsecret revision in providerConfig, and return Enabled with key saved at the new revision', async () => {
    const { marketData, persistence, credentials } = await setup();
    const result = await marketData.configureProvider(enable());
    const view = { state: 'Enabled', revision: 1, providerId: 'testprov', label: 'Test Provider', keySaved: true };
    expect(result).toEqual({ kind: 'Saved', view });
    expect(await credentials.isSaved('testprov')).toBe(true);
    expect(await credentials.readerFor('testprov')()).toBe(CANARY);
    expect(await storedRevisions(persistence)).toMatchObject([{ revisionNumber: 1, providerId: 'testprov', enabled: true }]);
    expect(await marketData.getProviderConfiguration()).toEqual(view);
  });

  it('should return Needs Setup for an enabled configuration with no saved key', async () => {
    const { marketData, credentials } = await setup();
    await marketData.configureProvider(enable());
    await credentials.remove('testprov');
    expect(await marketData.getProviderConfiguration()).toEqual({ state: 'NeedsSetup', revision: 1, providerId: 'testprov', label: 'Test Provider', keySaved: false });
  });

  it('should replace the key, keeping the configuration revision chain', async () => {
    const { marketData, persistence, credentials } = await setup();
    await marketData.configureProvider(enable());
    const replaced = await marketData.configureProvider(enable('CANARY-second-key-0008', 1));
    expect(replaced).toEqual({ kind: 'Saved', view: { state: 'Enabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: true } });
    expect(await credentials.readerFor('testprov')()).toBe('CANARY-second-key-0008');
    const stored = await storedRevisions(persistence);
    expect(stored.map((r) => r['revisionNumber']).sort()).toEqual([1, 2]);
    expect(stored.every((r) => r['enabled'] === true)).toBe(true);
  });

  it('should disable the provider, deleting its key, and keep earlier revisions', async () => {
    const { marketData, persistence, credentials } = await setup();
    await marketData.configureProvider(enable());
    const disabled = await marketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } });
    expect(disabled).toEqual({ kind: 'Saved', view: { state: 'Disabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: false } });
    expect(await credentials.isSaved('testprov')).toBe(false);
    const stored = (await storedRevisions(persistence)).sort((a, b) => (a['revisionNumber'] as number) - (b['revisionNumber'] as number));
    expect(stored.map((r) => [r['revisionNumber'], r['enabled']])).toEqual([[1, true], [2, false]]);
    expect(await marketData.getProviderConfiguration()).toEqual({ state: 'Disabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: false });
  });

  it('should refuse an unknown providerId and an empty key', async () => {
    const { marketData, persistence, credentials } = await setup();
    const unknown = await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'nosuch', apiKey: CANARY } });
    expect(unknown).toEqual({ kind: 'Rejected', issues: [{ field: 'providerId', code: 'UnknownProvider' }] });
    for (const apiKey of ['', '   ']) {
      expect(await marketData.configureProvider(enable(apiKey))).toEqual({ kind: 'Rejected', issues: [{ field: 'apiKey', code: 'KeyRequired' }] });
    }
    expect(await storedRevisions(persistence)).toEqual([]);
    expect(await credentials.isSaved('testprov')).toBe(false);
    expect(await credentials.isSaved('nosuch')).toBe(false);
  });

  it('should return Conflict with the current view for a stale expected revision, and write nothing', async () => {
    const { marketData, persistence, credentials } = await setup();
    await marketData.configureProvider(enable());
    const current = { state: 'Enabled', revision: 1, providerId: 'testprov', label: 'Test Provider', keySaved: true };
    expect(await marketData.configureProvider(enable('CANARY-stale-key-0008', 'None'))).toEqual({ kind: 'Conflict', view: current });
    expect(await marketData.configureProvider({ expectedRevision: 0, change: { kind: 'Disable' } })).toEqual({ kind: 'Conflict', view: current });
    expect(await credentials.readerFor('testprov')()).toBe(CANARY);
    expect(await storedRevisions(persistence)).toHaveLength(1);
  });

  it('should save only one of two configure calls made against the same revision', async () => {
    const { marketData, persistence, credentials } = await setup();
    await marketData.configureProvider(enable());
    const keyA = 'CANARY-race-key-a-0008';
    const keyB = 'CANARY-race-key-b-0008';
    const results = await Promise.all([marketData.configureProvider(enable(keyA, 1)), marketData.configureProvider(enable(keyB, 1))]);
    const saved = results.filter((r) => r.kind === 'Saved');
    const conflicts = results.filter((r) => r.kind === 'Conflict');
    expect(saved).toHaveLength(1);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toEqual({ kind: 'Conflict', view: { state: 'Enabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: true } });
    const numbers = (await storedRevisions(persistence)).map((r) => r['revisionNumber']);
    expect(numbers.sort()).toEqual([1, 2]);
    // The losing call left the key alone: the stored key is the winner's.
    const winnerKey = results[0].kind === 'Saved' ? keyA : keyB;
    expect(await credentials.readerFor('testprov')()).toBe(winnerKey);
  });

  it('should return RuntimeNotWritable and write nothing outside Writable', async () => {
    const { marketData, persistence, credentials, state } = await setup();
    state.refusal = REFUSAL;
    expect(await marketData.configureProvider(enable())).toEqual(REFUSAL);
    expect(await storedRevisions(persistence)).toEqual([]);
    expect(await credentials.isSaved('testprov')).toBe(false);
    state.refusal = null;
    await marketData.configureProvider(enable());
    state.refusal = REFUSAL;
    expect(await marketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } })).toEqual(REFUSAL);
    expect(await storedRevisions(persistence)).toHaveLength(1);
    expect(await credentials.readerFor('testprov')()).toBe(CANARY);
    expect(await marketData.configureProvider(enable('CANARY-refused-key-0008', 1))).toEqual(REFUSAL);
    expect(await storedRevisions(persistence)).toHaveLength(1);
    expect(await credentials.readerFor('testprov')()).toBe(CANARY);
  });

  it('should never return or store the key in the configuration revision or the result', async () => {
    const { marketData, persistence } = await setup();
    const result = await marketData.configureProvider(enable());
    expect(JSON.stringify(result)).not.toContain(CANARY);
    expect(JSON.stringify(await marketData.getProviderConfiguration())).not.toContain(CANARY);
    const stored = await storedRevisions(persistence);
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(CANARY);
    expect(Object.keys(stored[0]!).sort()).toEqual(['enabled', 'providerId', 'revision', 'revisionId', 'revisionNumber', 'savedAt']);
  });
});
