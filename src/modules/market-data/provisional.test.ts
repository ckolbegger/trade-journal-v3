import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import type { Clock } from '../../domain/time/index.ts';
import { createPersistence } from '../../persistence/index.ts';
import { createCredentialStore } from '../../persistence/credentials.ts';
import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import { countRequests } from '../../../tests/support/request-counter.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createMarketData } from './index.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderFetchRequest, ProviderFetchResult, ProviderObservation } from './provider/port.ts';

// T11.24: Provisional Prices through recover with a Current context (D11 A331, A332; AC-MARK-007).

// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-1124';
// Tuesday 2026-10-13: the session closes 16:00 America/New_York (20:00Z) and completes at 20:30Z.
const MIDDAY = '2026-10-13T15:45:00Z';
const CLOSE = '2026-10-13T20:00:00Z';

const REFUSAL: RuntimeNotWritable = {
  kind: 'RuntimeNotWritable',
  runtimeReadiness: 'RecoveryOnly',
  failedChecks: [{ check: 'control', reason: 'SessionSuperseded' }],
  workspaceStatus: 'RecoveryOnly',
  safeActions: [{ action: 'Reload', explanation: 'Updated in another tab: reload when ready.' }],
};

const entry = (instrumentKey: string) => ({ instrumentKey, earliestExposure: '2026-10-07T14:00:00Z' });
const current = (asOf: string, ...keys: string[]) => ({ context: { kind: 'Current' as const, asOf }, instruments: keys.map(entry) });

const quote = (instrumentKey: string, price: string, observedAt: string, tradingDate = '2026-10-13'): ProviderObservation => ({ kind: 'Quote', instrumentKey, tradingDate, price, observedAt });

async function world(options: { configure?: boolean; now?: string; respond?: (request: ProviderFetchRequest) => ProviderFetchResult | Promise<ProviderFetchResult> } = {}) {
  const indexedDB = new IDBFactory();
  const gate = { refusal: null as RuntimeNotWritable | null };
  const writeGate = { current: () => gate.refusal, recheck: () => Promise.resolve(gate.refusal) };
  const persistence = createPersistence({ indexedDB, ids: sequentialIds('ws'), writeGate, sessionPolicy: { ...nyseSessionPolicy.identity } });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const credentials = createCredentialStore({ indexedDB, writeGate });
  const descriptor: ProviderDescriptor = {
    providerId: 'testprov',
    credentialFields: ['apiKey'],
    supports: ['Stock', 'Option'],
    bounds: { maxInstrumentsPerRequest: 1, maxInstrumentsPerLatestRequest: 100, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 },
    baseUrl: 'https://provider.invalid',
  };
  const calls: ProviderFetchRequest[] = [];
  const adapter: ProviderAdapterModule = {
    descriptor,
    create: ({ readCredential }) => ({
      descriptor,
      fetchClosingObservations: async (request) => {
        calls.push(request);
        await readCredential();
        return (await options.respond?.(request)) ?? { observations: [], diagnostics: [] };
      },
    }),
  };
  const time = { now: options.now ?? MIDDAY };
  const clock: Clock = { now: () => time.now };
  const marketData = createMarketData({ persistence, ids: sequentialIds('rev'), clock, sessionPolicy: nyseSessionPolicy, pricing: { providers: [descriptor], adapters: [adapter], credentials, writeGate } });
  if (options.configure !== false) await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY } });
  return { marketData, persistence, calls, gate, time };
}

describe('Provisional Prices through recover (T11.24)', () => {
  it('should fetch only the latest price of each Instrument given during a session that has not closed, asking for no gap, and return each as provisional with its price, time and providerId', async () => {
    const { marketData, calls } = await world({
      respond: () => ({
        observations: [
          quote('MNO', '52.1', '2026-10-13T15:40:00Z'),
          // The previous session's quote, and one stamped at the close: neither is a Provisional Price (A332).
          quote('XYZ', '30', '2026-10-12T19:59:00Z', '2026-10-12'),
          quote('ABC', '7', CLOSE),
        ],
        diagnostics: [],
      }),
    });
    const result = await marketData.recover(current(MIDDAY, 'MNO', 'XYZ', 'ABC', 'MNO'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(calls).toEqual([{ instruments: [{ instrumentKey: 'ABC', span: { kind: 'Latest' } }, { instrumentKey: 'MNO', span: { kind: 'Latest' } }, { instrumentKey: 'XYZ', span: { kind: 'Latest' } }] }]);
    expect(result.provisional).toEqual([{ instrumentKey: 'MNO', tradingDate: '2026-10-13', price: '52.1', observedAt: '2026-10-13T15:40:00Z', providerId: 'testprov' }]);
  });

  it('should carry the latest Provisional Price on a Current read session frames, outside the evidence binding and the digest', async () => {
    const { marketData } = await world({ respond: () => ({ observations: [quote('MNO', '52.1', '2026-10-13T15:40:00Z')], diagnostics: [] }) });
    const before = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Current', asOf: MIDDAY }, instruments: ['MNO', 'XYZ'] });
    const sessionBefore = await marketData.openReadSession({ kind: 'Current', asOf: MIDDAY });
    await sessionBefore.frames(['MNO', 'XYZ']);
    const bindingBefore = sessionBefore.binding();
    await marketData.recover(current(MIDDAY, 'MNO', 'XYZ'));
    const session = await marketData.openReadSession({ kind: 'Current', asOf: MIDDAY });
    const frames = await session.frames(['MNO', 'XYZ']);
    expect(frames.map((f) => [f.instrumentKey, f.provisional?.price])).toEqual([['MNO', '52.1'], ['XYZ', undefined]]);
    expect(frames[0]!.provisional).toEqual({ instrumentKey: 'MNO', tradingDate: '2026-10-13', price: '52.1', observedAt: '2026-10-13T15:40:00Z', providerId: 'testprov' });
    expect(session.binding()).toEqual(bindingBefore);
    const after = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Current', asOf: MIDDAY }, instruments: ['MNO', 'XYZ'] });
    if (before.kind !== 'Frames' || after.kind !== 'Frames') throw new Error('expected frames');
    expect(after.evidenceDigest).toBe(before.evidenceDigest);
    expect(after.snapshotId).toBe(before.snapshotId);
  });

  it('should replace a Provisional Price with a newer one, keep it after the close, and drop every one once the session completes', async () => {
    const answers: ProviderObservation[][] = [
      [quote('MNO', '50', '2026-10-13T14:30:00Z'), quote('XYZ', '30', '2026-10-13T14:31:00Z')],
      [quote('MNO', '52.1', '2026-10-13T15:40:00Z')],
      // An older stamp than the one held does not replace it.
      [quote('MNO', '49', '2026-10-13T15:00:00Z')],
    ];
    const { marketData, time } = await world({ respond: () => ({ observations: answers.shift() ?? [], diagnostics: [] }) });
    const prices = async (asOf: string) => {
      const result = await marketData.recover(current(asOf, 'MNO', 'XYZ'));
      if (result.kind !== 'Recovered') throw new Error('expected a recovery');
      return result.provisional?.map((p) => [p.instrumentKey, p.price]);
    };
    expect(await prices(MIDDAY)).toEqual([['MNO', '50'], ['XYZ', '30']]);
    expect(await prices(MIDDAY)).toEqual([['MNO', '52.1'], ['XYZ', '30']]);
    expect(await prices(MIDDAY)).toEqual([['MNO', '52.1'], ['XYZ', '30']]);
    // Between the close and the completion (20:30Z) the prices stay.
    time.now = '2026-10-13T20:29:00Z';
    const framesAt = async (asOf: string) => (await (await marketData.openReadSession({ kind: 'Current', asOf })).frames(['MNO', 'XYZ'])).map((f) => f.provisional?.price);
    expect(await framesAt('2026-10-13T20:29:00Z')).toEqual(['52.1', '30']);
    expect(await prices('2026-10-13T20:29:00Z')).toEqual([['MNO', '52.1'], ['XYZ', '30']]);
    // Once the session completes every one is dropped, whatever the as-of instant a later read names.
    time.now = '2026-10-13T20:30:00Z';
    expect(await framesAt('2026-10-13T20:30:00Z')).toEqual([undefined, undefined]);
    expect(await framesAt(MIDDAY)).toEqual([undefined, undefined]);
    expect(await prices(MIDDAY)).toEqual([]);
  });

  it('should fetch nothing after the close, offline, or with no provider, and report the diagnostic', async () => {
    // After the close: no fetch, and nothing to report.
    const closed = await world({ now: '2026-10-13T20:10:00Z', respond: () => ({ observations: [quote('MNO', '52.1', '2026-10-13T15:40:00Z')], diagnostics: [] }) });
    const afterClose = await closed.marketData.recover(current('2026-10-13T20:10:00Z', 'MNO'));
    if (afterClose.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(closed.calls).toEqual([]);
    expect(afterClose.provisional).toEqual([]);
    expect(afterClose.diagnostics).toEqual([]);

    // With no provider.
    const none = await world({ configure: false });
    const unconfigured = await none.marketData.recover(current(MIDDAY, 'MNO'));
    if (unconfigured.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(none.calls).toEqual([]);
    expect(unconfigured.provisional).toEqual([]);
    expect(unconfigured.diagnostics).toEqual([{ kind: 'NotConfigured' }]);

    // Offline: the adapter fails, and what it threw is never shown.
    const offline = await world({ respond: () => { throw new Error(`getaddrinfo ENOTFOUND provider.invalid ${CANARY}`); } });
    const failed = await offline.marketData.recover(current(MIDDAY, 'MNO'));
    if (failed.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(offline.calls).toHaveLength(1);
    expect(failed.provisional).toEqual([]);
    expect(failed.diagnostics).toEqual([{ kind: 'Unreachable' }]);
    expect(JSON.stringify(failed)).not.toContain(CANARY);
  });

  it('should fetch in a read-only Workspace, since it writes nothing', async () => {
    const { marketData, gate } = await world({ respond: () => ({ observations: [quote('MNO', '52.1', '2026-10-13T15:40:00Z')], diagnostics: [] }) });
    gate.refusal = REFUSAL;
    const result = await marketData.recover(current(MIDDAY, 'MNO'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.provisional?.map((p) => p.price)).toEqual(['52.1']);
    expect(result.diagnostics).toEqual([]);
  });

  it('should never give a Review or Historical frame a Provisional Price', async () => {
    const { marketData } = await world({ respond: () => ({ observations: [quote('MNO', '52.1', '2026-10-13T15:40:00Z')], diagnostics: [] }) });
    await marketData.recover(current(MIDDAY, 'MNO'));
    const review = await (await marketData.openReadSession({ kind: 'Review', reviewDate: '2026-10-12' })).frames(['MNO']);
    const historical = await (await marketData.openReadSession({ kind: 'Historical', tradingDate: '2026-10-12' })).frames(['MNO']);
    const earlier = await (await marketData.openReadSession({ kind: 'Current', asOf: MIDDAY })).historicalFrames('2026-10-09', ['MNO']);
    const queried = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: ['MNO'] });
    if (queried.kind !== 'Frames') throw new Error('expected frames');
    for (const frames of [review, historical, earlier, queried.frames]) {
      expect(frames).toHaveLength(1);
      expect(frames[0]).not.toHaveProperty('provisional');
    }
  });

  it('should save nothing with no record, revision or Bar changes', async () => {
    const { marketData, persistence } = await world({ respond: () => ({ observations: [quote('MNO', '52.1', '2026-10-13T15:40:00Z')], diagnostics: [] }) });
    const before = await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'));
    const { result, requests } = await countRequests(() => marketData.recover(current(MIDDAY, 'MNO')));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.provisional).toHaveLength(1);
    expect(requests.filter((r) => ['put', 'add', 'delete', 'clear'].includes(r.method))).toEqual([]);
    const after = await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'));
    expect(after.value).toEqual(before.value);
    expect(after.value).toEqual([]);
  });
});
