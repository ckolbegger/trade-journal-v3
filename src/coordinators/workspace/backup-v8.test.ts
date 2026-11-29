import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toRuntimeNotWritable } from '../../delivery/write-gate.ts';
import { createMarketData } from '../../modules/market-data/index.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderObservation } from '../../modules/market-data/provider/port.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { dumpAll, testStack } from '../../../tests/support/stack.ts';
import { backupFile, editedArtifact, targetWorkspace, workspaceOf } from './restore-test-support.ts';

// T11.14: Backup and Restore carry Daily Bars and the provider configuration, never a credential (D11 A334, A335; AC-BACK-001, AC-REST-001).

// Tuesday 2026-10-13 12:00 America/New_York: the sessions up to Monday 2026-10-12 are completed.
const TUESDAY_NOON = '2026-10-13T16:00:00Z';
// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-0014';

const descriptor: ProviderDescriptor = {
  providerId: 'testprov',
  label: 'Test Provider',
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: {
    maxInstrumentsPerRequest: 10,
    maxSessionsPerRequest: 10,
    maxRequestsPerRecovery: 10,
  },
  baseUrl: 'https://provider.invalid',
};

const bar = (instrumentKey: string, tradingDate: string): ProviderObservation => ({
  kind: 'DailyBar',
  instrumentKey,
  tradingDate,
  open: '12.5',
  high: '14',
  low: '12',
  close: '13',
});

// An initialized Workspace whose provider returns the observations it is given and counts its fetches.
async function world(observations: readonly ProviderObservation[] = [], overrides: Parameters<typeof workspaceOf>[1] = {}) {
  const factory = new IDBFactory();
  const stack = await testStack(factory, TUESDAY_NOON);
  const workspace = workspaceOf(stack, overrides);
  const initialized = await workspace.initialize({
    timeZone: 'America/New_York',
  });
  if (initialized.kind !== 'Opened') throw new Error(`expected Opened, got ${initialized.kind}`);
  const writeGate = {
    current: () => toRuntimeNotWritable(stack.session.current()),
    recheck: async () => toRuntimeNotWritable(await stack.session.recheck()),
  };
  const { credentials } = stack;
  const calls = { fetches: 0 };
  const adapter: ProviderAdapterModule = {
    descriptor,
    create: () => ({
      descriptor,
      fetchClosingObservations: () => {
        calls.fetches += 1;
        return Promise.resolve({ observations, diagnostics: [] });
      },
    }),
  };
  const marketData = createMarketData({
    persistence: stack.persistence,
    ids: sequentialIds('md'),
    clock: stack.clock,
    sessionPolicy: stack.sessionPolicy,
    pricing: {
      providers: [descriptor],
      adapters: [adapter],
      credentials,
      writeGate,
    },
  });
  return { stack, workspace, marketData, credentials, calls };
}

// The artifact the Workspace exports, as its lines.
async function exportedLines(w: Awaited<ReturnType<typeof world>>): Promise<string[]> {
  const result = await w.workspace.exportBackup({});
  if (result.kind !== 'Downloaded') throw new Error(`expected Downloaded, got ${result.kind}`);
  const bytes = w.stack.testHost.downloads.offered.at(-1)!.bytes;
  return new TextDecoder()
    .decode(gunzipSync(bytes))
    .split('\n')
    .filter((line) => line !== '');
}

const recordsOf = (lines: readonly string[], store: string): Record<string, unknown>[] =>
  lines.filter((line) => line.startsWith('{"r":') && line.endsWith(`"t":"${store}"}`)).map((line) => (JSON.parse(line) as { r: Record<string, unknown> }).r);

// What a failed Restore must leave alone: the live Workspace database and the root's pointer. The credential database (which
// the failure does change) and the prepared candidate with its registry record (which the failure removes) are left out.
const liveOf = (dump: Awaited<ReturnType<typeof dumpAll>>, candidate: string) =>
  Object.fromEntries(
    Object.entries(dump)
      .filter(([name]) => name !== 'tj-credentials' && name !== candidate)
      .map(([name, stores]) => [
        name,
        name === 'tj-root'
          ? {
              ...stores,
              pointer: stores['pointer']!.filter((record) => (record as { key: string }).key !== 'candidates'),
            }
          : stores,
      ]),
  );

// The parts of an observation record the validation test edits.
interface Chains {
  bars: Record<string, string>[];
  marks: Record<string, string>[];
}

const recoverMonday = (marketData: Awaited<ReturnType<typeof world>>['marketData']) =>
  marketData.recover({
    context: { kind: 'Review', reviewDate: '2026-10-12' },
    instruments: [{ instrumentKey: 'MNO', earliestExposure: '2026-10-12T14:00:00Z' }],
  });

afterEach(() => vi.unstubAllGlobals());

describe('what a version 8 backup holds (T11.14)', () => {
  it('should export each observation Bar chain and effective Bar', async () => {
    const w = await world([bar('MNO', '2026-10-12')]);
    await w.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await recoverMonday(w.marketData);
    const observations = recordsOf(await exportedLines(w), 'observations');
    const record = observations.find((r) => r['instrumentKey'] === 'MNO')!;
    const bars = record['bars'] as {
      revisionId: string;
      open: string;
      close: string;
      source: unknown;
    }[];
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({
      open: '12.5',
      close: '13',
      source: { provider: 'testprov' },
    });
    expect(record['effectiveBarId']).toBe(bars[0]!.revisionId);
  });

  it('should leave every credential out of the artifact, and a credential canary saved through configureProvider appears in no line', async () => {
    const w = await world([bar('MNO', '2026-10-12')]);
    const saved = await w.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    expect(saved).toMatchObject({
      kind: 'Saved',
      view: { state: 'Enabled', keySaved: true },
    });
    await recoverMonday(w.marketData);
    // The key is saved, so a leak is possible: the credential store holds it.
    expect(await w.credentials.readerFor('testprov')()).toBe(CANARY);
    const lines = await exportedLines(w);
    expect(lines.filter((line) => line.includes(CANARY))).toEqual([]);
    expect(lines.join('\n')).not.toContain(CANARY);
    // The manifest names credentials as never exported.
    const manifest = JSON.parse(lines.at(-1)!) as { exclusions: string[] };
    expect(manifest.exclusions).toContain('credentials');
  });

  it('should write backup content version 8, and restore a version-7 artifact through the v7 to v8 transform', async () => {
    const w = await world();
    const header = JSON.parse((await exportedLines(w))[0]!) as {
      schemaVersion: number;
    };
    expect(header.schemaVersion).toBe(8);

    const target = await targetWorkspace();
    const prepared = await target.workspace.prepareRestore({
      file: backupFile(readFileSync('tests/fixtures/backup-v7/backup.tjbackup')),
    });
    expect(prepared.kind).toBe('Prepared');
    if (prepared.kind !== 'Prepared') return;
    expect(prepared.preview.source.schemaVersion).toBe(7);
    expect(prepared.preview.migrations.steps).toEqual([{ from: 7, to: 8 }]);
    const restored = await target.workspace.applyPreparedRestore({
      token: prepared.token,
      confirmation: { kind: 'ReplaceEntireWorkspace' },
      safety: { kind: 'DeclinedAfterWarning' },
    });
    expect(restored.kind).toBe('Restored');
    const { value } = await target.persistence.readSnapshot(['observations', 'providerConfig'], async (tx) => ({
      observations: await tx.getAll('observations'),
      configuration: await tx.getAll('providerConfig'),
    }));
    expect(value.observations.length).toBeGreaterThan(0);
    for (const observation of value.observations) expect(observation).toMatchObject({ bars: [], effectiveBarId: null });
    expect(value.configuration).toEqual([]);
    // What the restored Workspace writes next is at version 8 too.
    await target.workspace.exportBackup({});
    const lines = new TextDecoder().decode(gunzipSync(target.testHost.downloads.offered.at(-1)!.bytes)).split('\n');
    expect((JSON.parse(lines[0]!) as { schemaVersion: number }).schemaVersion).toBe(8);
  });

  it('should prepare a Restore with a provider configured and make no provider request', async () => {
    const source = await world([bar('MNO', '2026-10-12')]);
    await source.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await recoverMonday(source.marketData);
    const artifact = (await exportedLines(source), source.stack.testHost.downloads.offered.at(-1)!.bytes);

    // The target has a provider configured and its key saved, so a request is possible.
    const target = await world([bar('MNO', '2026-10-12')]);
    await target.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    const requests = vi.fn(() => Promise.reject(new Error('no request expected')));
    vi.stubGlobal('fetch', requests);
    source.calls.fetches = 0;
    target.calls.fetches = 0;
    const prepared = await target.workspace.prepareRestore({
      file: backupFile(artifact),
    });
    expect(prepared.kind).toBe('Prepared');
    expect(requests).not.toHaveBeenCalled();
    expect(source.calls.fetches + target.calls.fetches).toBe(0);
  });

  it('should delete every credential before a Restore replacement transaction, so a restored enabled configuration reads Needs Setup', async () => {
    const source = await world();
    await source.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await exportedLines(source);
    const artifact = source.stack.testHost.downloads.offered.at(-1)!.bytes;

    const order: string[] = [];
    const target = await world([], {
      restoreHooks: { activating: () => void order.push('activating') },
    });
    await target.marketData.configureProvider({
      expectedRevision: 'None',
      change: {
        kind: 'Enable',
        providerId: 'testprov',
        apiKey: 'CANARY-target-key-0014',
      },
    });
    const original = target.credentials.removeAll.bind(target.credentials);
    vi.spyOn(target.credentials, 'removeAll').mockImplementation(async () => {
      order.push('removeAll');
      return original();
    });
    expect(await target.credentials.isSaved('testprov')).toBe(true);

    const prepared = await target.workspace.prepareRestore({
      file: backupFile(artifact),
    });
    if (prepared.kind !== 'Prepared') throw new Error(`expected Prepared, got ${prepared.kind}`);
    const restored = await target.workspace.applyPreparedRestore({
      token: prepared.token,
      confirmation: { kind: 'ReplaceEntireWorkspace' },
      safety: { kind: 'DeclinedAfterWarning' },
    });
    expect(restored.kind).toBe('Restored');

    // The key goes before the pointer switches, so the order is the proof of "before".
    expect(order).toEqual(['removeAll', 'activating']);
    expect(await target.credentials.isSaved('testprov')).toBe(false);
    expect(await target.marketData.getProviderConfiguration()).toMatchObject({
      state: 'NeedsSetup',
      providerId: 'testprov',
      keySaved: false,
    });
  });

  it('should leave the Workspace unchanged and Price data in Needs Setup when the Restore fails after the key was deleted', async () => {
    const source = await world();
    await source.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await exportedLines(source);
    const artifact = source.stack.testHost.downloads.offered.at(-1)!.bytes;

    // The failure comes inside the root transaction that switches the pointer: after the key went, before the replacement.
    const target = await world([], {
      restoreHooks: {
        activating: () => {
          throw new Error('the switch failed');
        },
      },
    });
    await target.marketData.configureProvider({
      expectedRevision: 'None',
      change: {
        kind: 'Enable',
        providerId: 'testprov',
        apiKey: 'CANARY-target-key-0014',
      },
    });
    expect(await target.marketData.getProviderConfiguration()).toMatchObject({
      state: 'Enabled',
      keySaved: true,
    });
    const prepared = await target.workspace.prepareRestore({
      file: backupFile(artifact),
    });
    if (prepared.kind !== 'Prepared') throw new Error(`expected Prepared, got ${prepared.kind}`);
    const before = liveOf(await dumpAll(target.stack.factory), prepared.token.candidateId);

    await expect(
      target.workspace.applyPreparedRestore({
        token: prepared.token,
        confirmation: { kind: 'ReplaceEntireWorkspace' },
        safety: { kind: 'DeclinedAfterWarning' },
      }),
    ).rejects.toThrow();

    expect(liveOf(await dumpAll(target.stack.factory), prepared.token.candidateId)).toEqual(before);
    expect(await target.credentials.isSaved('testprov')).toBe(false);
    expect(await target.marketData.getProviderConfiguration()).toMatchObject({
      state: 'NeedsSetup',
      providerId: 'testprov',
      keySaved: false,
    });
  });

  it('should leave no key saved when an Enable is in flight during a Restore', async () => {
    const source = await world();
    await exportedLines(source);
    const artifact = source.stack.testHost.downloads.offered.at(-1)!.bytes;
    const target = await world();

    // The Enable's key save is held until the Restore asks for its turn in the credential queue (it then waits for the Enable),
    // or, if the Restore skips the queue, until it has cleared the credentials. No elapsed time decides either.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let saving!: () => void;
    const saveReached = new Promise<void>((resolve) => (saving = resolve));
    const save = target.credentials.save.bind(target.credentials);
    vi.spyOn(target.credentials, 'save').mockImplementation(async (providerId, key) => {
      saving();
      await held;
      return save(providerId, key);
    });
    const exclusive = target.credentials.exclusive.bind(target.credentials);
    let turnsAsked = 0;
    vi.spyOn(target.credentials, 'exclusive').mockImplementation((work) => {
      // The first turn is the Enable's; the next one is the Restore's, entered before it waits.
      if (++turnsAsked > 1) release();
      return exclusive(work);
    });
    const removeAll = target.credentials.removeAll.bind(target.credentials);
    vi.spyOn(target.credentials, 'removeAll').mockImplementation(async () => {
      const removed = await removeAll();
      release();
      return removed;
    });

    const enabling = target.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await saveReached;
    const prepared = await target.workspace.prepareRestore({ file: backupFile(artifact) });
    if (prepared.kind !== 'Prepared') throw new Error(`expected Prepared, got ${prepared.kind}`);
    const restored = await target.workspace.applyPreparedRestore({
      token: prepared.token,
      confirmation: { kind: 'ReplaceEntireWorkspace' },
      safety: { kind: 'DeclinedAfterWarning' },
    });
    await enabling;

    expect(restored.kind).toBe('Restored');
    expect(await target.credentials.isSaved('testprov')).toBe(false);
  });

  it('should list Needs Setup for an enabled configuration in the preparation result', async () => {
    const prepareOver = async (change: (w: Awaited<ReturnType<typeof world>>) => Promise<void>) => {
      const source = await world();
      await change(source);
      await exportedLines(source);
      const target = await world();
      const prepared = await target.workspace.prepareRestore({
        file: backupFile(source.stack.testHost.downloads.offered.at(-1)!.bytes),
      });
      if (prepared.kind !== 'Prepared') throw new Error(`expected Prepared, got ${prepared.kind}`);
      return prepared.preview.providerNeedsSetup;
    };
    const enable = (w: Awaited<ReturnType<typeof world>>) =>
      w.marketData.configureProvider({
        expectedRevision: 'None',
        change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
      });
    expect(await prepareOver(async (w) => void (await enable(w)))).toEqual(['testprov']);
    // Only the configuration's latest revision counts: disabled again, or never configured, lists nothing.
    expect(
      await prepareOver(async (w) => {
        await enable(w);
        await w.marketData.configureProvider({
          expectedRevision: 1,
          change: { kind: 'Disable' },
        });
      }),
    ).toEqual([]);
    expect(await prepareOver(() => Promise.resolve())).toEqual([]);
  });

  it('should reject a Bar out of OHLC order or a provider intention with a Manual source in a candidate', async () => {
    const source = await world([bar('MNO', '2026-10-12')]);
    await source.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await recoverMonday(source.marketData);
    const saved = await source.marketData.save({
      intention: 'RecordInitialManualMark',
      instrumentKey: 'XYZ',
      tradingDate: '2026-10-12',
      price: '52',
      expectedResolutionRevision: 'None',
    });
    expect(saved.kind).toBe('Saved');
    await exportedLines(source);
    const artifact = source.stack.testHost.downloads.offered.at(-1)!.bytes;

    // Each edit changes one record of the observations and leaves every digest and count consistent, so only validation can object.
    const edited = (change: (record: Chains) => void) =>
      editedArtifact(artifact, ({ lines }) => {
        lines.forEach((line, index) => {
          if (!line.endsWith('"t":"observations"}')) return;
          const envelope = JSON.parse(line) as { r: Chains };
          change(envelope.r);
          lines[index] = JSON.stringify(envelope);
        });
      });
    const target = await world();
    const issuesOf = async (bytes: Uint8Array) => {
      const prepared = await target.workspace.prepareRestore({
        file: backupFile(bytes),
      });
      return prepared.kind === 'Rejected' ? prepared.issues : prepared.kind;
    };
    // A low above the high.
    expect(await issuesOf(edited((record) => record.bars.forEach((b) => (b['low'] = '99'))))).toEqual([
      { code: 'BarOutOfOrder', section: 'marketData' },
    ]);
    // A provider intention on a Manual Mark.
    expect(await issuesOf(edited((record) => record.marks.forEach((m) => (m['intention'] = 'ProviderInitial'))))).toEqual([
      { code: 'IntentionSourceMismatch', section: 'marketData' },
    ]);
  });

  it('should export the configuration nonsecret revisions in the marketData section', async () => {
    const w = await world();
    await w.marketData.configureProvider({
      expectedRevision: 'None',
      change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY },
    });
    await w.marketData.configureProvider({
      expectedRevision: 1,
      change: { kind: 'Disable' },
    });
    const lines = await exportedLines(w);
    const configuration = recordsOf(lines, 'providerConfig');
    expect(configuration).toEqual([
      {
        revisionId: expect.any(String) as string,
        revisionNumber: 1,
        providerId: 'testprov',
        enabled: true,
        savedAt: TUESDAY_NOON,
      },
      {
        revisionId: expect.any(String) as string,
        revisionNumber: 2,
        providerId: 'testprov',
        enabled: false,
        savedAt: TUESDAY_NOON,
      },
    ]);
    // They sit in the marketData section, whose end line counts them.
    const end = lines.map((line) => JSON.parse(line) as Record<string, unknown>).find((line) => line['kind'] === 'sectionEnd' && line['section'] === 'marketData')!;
    expect(end['counts']).toMatchObject({ providerConfig: 2 });
    expect(lines.filter((line) => line.endsWith('"t":"providerConfig"}')).every((line) => line.includes('"s":"marketData"'))).toBe(true);
  });
});
