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
  // The Workspace commit reads `current` (ready); the credential store reruns readiness with `recheck`, which refuses once `passes` rechecks have been used: ready at the commit, not at the key write.
  const state = { refusal: null as RuntimeNotWritable | null, passes: Infinity, onRecheck: null as (() => Promise<void>) | null, onSaved: null as (() => void) | null };
  const writeGate: WriteGate = { current: () => state.refusal, recheck: async () => {
      await state.onRecheck?.();
      return state.refusal ?? (state.passes-- > 0 ? null : REFUSAL);
    },
  };
  const persistence = createPersistence({ indexedDB, ids: sequentialIds('ws'), writeGate, sessionPolicy: { ...nyseSessionPolicy.identity } });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const credentials = createCredentialStore({ indexedDB, writeGate });
  const marketData = createMarketData({
    persistence,
    ids: sequentialIds('rev'),
    clock: fixedClock('2026-10-13T16:00:00Z'),
    sessionPolicy: nyseSessionPolicy,
    // `onSaved` tells a test the moment a key save has finished, so it can order two calls without waiting on the clock.
    pricing: { providers: [PROVIDER], credentials: { ...credentials, save: async (providerId, key) => { const saved = await credentials.save(providerId, key); state.onSaved?.(); return saved; } } },
  });
  return { marketData, persistence, credentials, state };
}

async function storedRevisions(persistence: Awaited<ReturnType<typeof setup>>['persistence']) {
  return (await persistence.readSnapshot(['providerConfig'], (tx) => tx.getAll('providerConfig'))).value;
}

// Resolves after `count` event-loop turns, a count that does not depend on how fast the machine is.
async function turns(count: number): Promise<void> {
  for (let i = 0; i < count; i++) await new Promise<void>((resolve) => setImmediate(resolve));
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

  it('should report what was written when readiness refuses between the revision and the key', async () => {
    // Enable: the revision lands, the key save is refused.
    const first = await setup();
    first.state.passes = 0;
    const enabled = await first.marketData.configureProvider(enable());
    expect(enabled).toEqual({
      kind: 'PartlySaved',
      view: { state: 'NeedsSetup', revision: 1, providerId: 'testprov', label: 'Test Provider', keySaved: false },
      notApplied: 'KeySave',
      refusal: REFUSAL,
    });
    expect(await storedRevisions(first.persistence)).toHaveLength(1);

    // Replace: the new revision lands, the old key stays and the result does not report the new key as saved.
    const second = await setup();
    await second.marketData.configureProvider(enable());
    second.state.passes = 0;
    const replaced = await second.marketData.configureProvider(enable('CANARY-second-key-0008', 1));
    expect(replaced).toEqual({
      kind: 'PartlySaved',
      view: { state: 'Enabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: true },
      notApplied: 'KeySave',
      refusal: REFUSAL,
    });
    expect(await second.credentials.readerFor('testprov')()).toBe(CANARY);

    // Disable: the Disabled revision lands, the key removal is refused.
    const third = await setup();
    await third.marketData.configureProvider(enable());
    third.state.passes = 0;
    const disabled = await third.marketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } });
    expect(disabled).toEqual({
      kind: 'PartlySaved',
      view: { state: 'Disabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: true },
      notApplied: 'KeyRemoval',
      refusal: REFUSAL,
    });
    expect(await storedRevisions(third.persistence)).toHaveLength(2);
  });

  it('should remove a key left behind a Disabled revision at the next writable configure call', async () => {
    const { marketData, persistence, credentials, state } = await setup();
    await marketData.configureProvider(enable());
    state.passes = 0;
    await marketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } });
    expect(await credentials.isSaved('testprov')).toBe(true);
    state.passes = Infinity;
    const again = await marketData.configureProvider({ expectedRevision: 2, change: { kind: 'Disable' } });
    expect(again).toEqual({ kind: 'Saved', view: { state: 'Disabled', revision: 2, providerId: 'testprov', label: 'Test Provider', keySaved: false } });
    expect(await credentials.isSaved('testprov')).toBe(false);
    expect(await storedRevisions(persistence)).toHaveLength(2);
  });

  it('should not delete the key of a newer Enable saved between a Disable revision and its key removal', async () => {
    const { marketData, credentials, state } = await setup();
    await marketData.configureProvider(enable());
    // Hold the Disable's key removal at its readiness recheck, after its revision committed.
    let release!: () => void;
    let reached!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const atRemoval = new Promise<void>((resolve) => (reached = resolve));
    state.onRecheck = async () => {
      state.onRecheck = null;
      reached();
      await held;
    };
    const disabling = marketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } });
    await atRemoval;
    let enableSaved!: () => void;
    const enableKeySaved = new Promise<void>((resolve) => (enableSaved = resolve));
    state.onSaved = enableSaved;
    const enabling = marketData.configureProvider(enable('CANARY-newer-key-0008', 2));
    // Hold the Disable until the Enable's key is saved, which only happens if calls do not queue. When they queue the
    // Enable cannot start, so no signal comes: give up after a fixed count of event-loop turns, never an elapsed time.
    await Promise.race([enableKeySaved, turns(500)]);
    release();
    await disabling;
    expect(await enabling).toEqual({ kind: 'Saved', view: { state: 'Enabled', revision: 3, providerId: 'testprov', label: 'Test Provider', keySaved: true } });
    expect(await credentials.readerFor('testprov')()).toBe('CANARY-newer-key-0008');
    expect(await marketData.getProviderConfiguration()).toMatchObject({ state: 'Enabled', revision: 3, keySaved: true });
  });

  it('should reject Enable and save an empty Disable when Market Data has no pricing', async () => {
    const { persistence } = await setup();
    const marketData = createMarketData({ persistence, ids: sequentialIds('rev'), clock: fixedClock('2026-10-13T16:00:00Z'), sessionPolicy: nyseSessionPolicy });
    expect(await marketData.configureProvider(enable())).toEqual({ kind: 'Rejected', issues: [{ field: 'providerId', code: 'UnknownProvider' }] });
    expect(await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Disable' } })).toEqual({
      kind: 'Saved',
      view: { state: 'Disabled', revision: 'None', providerId: null, label: null, keySaved: false },
    });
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
