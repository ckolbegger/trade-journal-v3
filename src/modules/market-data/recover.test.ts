import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createSessionPolicy, nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { NYSE_TABLE } from '../../domain/session-policy/table.ts';
import { fixedClock } from '../../domain/time/index.ts';
import { createPersistence } from '../../persistence/index.ts';
import { countRequests } from '../../../tests/support/request-counter.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createCredentialStore } from '../../persistence/credentials.ts';
import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import { createMarketData, type MarketDataSaveCommand } from './index.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderFetchRequest, ProviderFetchResult, ProviderObservation } from './provider/port.ts';

// T4.7: recover without a provider (D4 A56, A47; P10, P15; AC-MARK-004, AC-MARK-005).

// Tuesday 2026-10-13 12:00 America/New_York: the Review Date 2026-10-12 is completed.
const TUESDAY_NOON = '2026-10-13T16:00:00Z';
// Wednesday 2026-10-07 10:00 and Monday 2026-10-12 10:00 America/New_York.
const MNO_OPENED = '2026-10-07T14:00:00Z';
const XYZ_PC1 = '2026-10-12T14:00:00Z';
// Wednesday 2026-10-14 12:00: the Review Date 2026-10-13 is completed.
const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';

async function setup(now = TUESDAY_NOON, sessionPolicy = nyseSessionPolicy) {
  const persistence = createPersistence({
    indexedDB: new IDBFactory(),
    ids: sequentialIds('ws'),
    writeGate: { current: () => null, recheck: () => Promise.resolve(null) },
    sessionPolicy: { ...nyseSessionPolicy.identity },
  });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const marketData = createMarketData({ persistence, ids: sequentialIds('rev'), clock: fixedClock(now), sessionPolicy });
  return { marketData, persistence };
}

const mark = (instrumentKey: string, tradingDate: string, price = '52'): MarketDataSaveCommand => ({
  intention: 'RecordInitialManualMark',
  instrumentKey,
  tradingDate,
  price,
  expectedResolutionRevision: 'None',
});

const acknowledge = (instrumentKey: string, tradingDate: string): MarketDataSaveCommand => ({
  intention: 'AssertUnavailable',
  instrumentKey,
  tradingDate,
  reason: 'no quote',
  expectedResolutionRevision: 'None',
});

const review = (instruments: { instrumentKey: string; earliestExposure: string }[], reviewDate = '2026-10-12') => ({
  context: { kind: 'Review' as const, reviewDate },
  instruments,
});

const MNO = { instrumentKey: 'MNO', earliestExposure: MNO_OPENED };
const XYZ = { instrumentKey: 'XYZ', earliestExposure: XYZ_PC1 };

async function fixture(now = TUESDAY_NOON) {
  const world = await setup(now);
  await world.marketData.save(mark('MNO', '2026-10-07', '10'));
  await world.marketData.save(mark('MNO', '2026-10-08', '11'));
  return world;
}

describe('recover without a provider (A56)', () => {
  it('should return Review-date frames, current resolutions, the MarketDataSnapshotId, and a NotConfigured diagnostic, and write nothing', async () => {
    const { marketData, persistence } = await fixture();
    const before = await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'));
    const { result, requests } = await countRequests(() => marketData.recover(review([MNO, XYZ])));
    const queried = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: ['MNO', 'XYZ'] });
    if (result.kind !== 'Recovered' || queried.kind !== 'Frames') throw new Error('expected a recovery');
    expect(result.frames).toEqual(queried.frames);
    expect(result.frames.map((f) => [f.instrumentKey, f.tradingDate])).toEqual([['MNO', '2026-10-12'], ['XYZ', '2026-10-12']]);
    expect(result.resolutions.map((r) => [r.instrumentKey, r.tradingDate, r.resolution.kind])).toEqual([
      ['MNO', '2026-10-12', 'Missing'],
      ['XYZ', '2026-10-12', 'Missing'],
    ]);
    expect(result.snapshotId).toBe(queried.snapshotId);
    expect(result.evidenceDigest).toBe(queried.evidenceDigest);
    expect(result.diagnostics).toEqual([{ kind: 'NotConfigured' }]);
    expect(requests.filter((r) => ['put', 'add', 'delete', 'clear'].includes(r.method))).toEqual([]);
    const after = await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'));
    expect(after.value).toEqual(before.value);
  });

  it('should list Friday 2026-10-09 as MNO historical gap and no gap for XYZ, whose relevance starts on 2026-10-12', async () => {
    const { marketData } = await fixture();
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.gaps).toMatchObject([
      { instrumentKey: 'MNO', missing: ['2026-10-09'], acknowledged: [] },
      { instrumentKey: 'XYZ', missing: [], acknowledged: [] },
    ]);
  });

  it('should list acknowledged earlier sessions separately from Missing ones', async () => {
    const { marketData } = await fixture(WEDNESDAY_NOON);
    await marketData.save(acknowledge('MNO', '2026-10-09'));
    const result = await marketData.recover(review([MNO], '2026-10-13'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    // 2026-10-12 is a Missing session now historical; 2026-10-09 is acknowledged and stays recoverable.
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: ['2026-10-12'], acknowledged: ['2026-10-09'] }]);
  });

  it('should start relevance at the first session whose close is at or after the earliest exposure, so a first fill at Monday 17:00 starts relevance on Tuesday', async () => {
    const { marketData } = await fixture('2026-10-15T16:00:00Z');
    // Monday 2026-10-12 closes at 16:00; 17:00 is 21:00Z. A fill at 15:00 is before that close.
    const duringSession = { instrumentKey: 'AAA', earliestExposure: '2026-10-12T19:00:00Z' };
    const afterClose = { instrumentKey: 'BBB', earliestExposure: '2026-10-12T21:00:00Z' };
    const atClose = { instrumentKey: 'CCC', earliestExposure: '2026-10-12T20:00:00Z' };
    const result = await marketData.recover(review([duringSession, afterClose, atClose], '2026-10-14'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.gaps).toMatchObject([
      { instrumentKey: 'AAA', missing: ['2026-10-12', '2026-10-13'], acknowledged: [] },
      { instrumentKey: 'BBB', missing: ['2026-10-13'], acknowledged: [] },
      { instrumentKey: 'CCC', missing: ['2026-10-12', '2026-10-13'], acknowledged: [] },
    ]);
  });

  it('should carry each Review-date key resolutionRevision, None for a key without a record', async () => {
    const { marketData } = await fixture();
    await marketData.save(acknowledge('XYZ', '2026-10-12'));
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.resolutions.map((r) => [r.instrumentKey, r.resolutionRevision])).toEqual([['MNO', 'None'], ['XYZ', 1]]);
  });

  it('should carry the resolutionRevision of each listed gap date, None where no record exists', async () => {
    const { marketData } = await fixture(WEDNESDAY_NOON);
    await marketData.save(acknowledge('MNO', '2026-10-09'));
    const result = await marketData.recover(review([MNO], '2026-10-13'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.gaps[0]!.revisions).toEqual({ '2026-10-12': 'None', '2026-10-09': 1 });
  });

  it('should return the session close of each listed historical gap date', async () => {
    const { marketData } = await fixture(WEDNESDAY_NOON);
    await marketData.save(acknowledge('MNO', '2026-10-09'));
    const result = await marketData.recover(review([MNO], '2026-10-13'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    // Missing 2026-10-12 and acknowledged 2026-10-09, each closing at 16:00 America/New_York; 2026-10-07 and 10-08 have marks.
    expect(result.gaps[0]!.closes).toEqual({ '2026-10-12': '2026-10-12T20:00:00Z', '2026-10-09': '2026-10-09T20:00:00Z' });
  });

  it('should carry the effective acknowledgment of each acknowledged gap date', async () => {
    const { marketData } = await fixture(WEDNESDAY_NOON);
    await marketData.save(acknowledge('MNO', '2026-10-09'));
    const result = await marketData.recover(review([MNO], '2026-10-13'));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(Object.keys(result.gaps[0]!.acknowledgments)).toEqual(['2026-10-09']);
    expect(result.gaps[0]!.acknowledgments['2026-10-09']).toMatchObject({ kind: 'Asserted', reason: 'no quote' });
  });

  it('should return the current-date Missing keys of MNO and XYZ on 2026-10-12 as Manual tasks', async () => {
    const { marketData } = await fixture();
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.manualTasks).toEqual([
      { instrumentKey: 'MNO', tradingDate: '2026-10-12' },
      { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
    ]);
    // An Available key and an acknowledged key are not tasks.
    await marketData.save(mark('MNO', '2026-10-12'));
    await marketData.save(acknowledge('XYZ', '2026-10-12'));
    const settled = await marketData.recover(review([MNO, XYZ]));
    if (settled.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(settled.manualTasks).toEqual([]);
  });

  it('should build the frames and the historical gaps from one read transaction, so a Mark saved during recover cannot appear in one and not the other', async () => {
    const { persistence } = await setup();
    const plain = createMarketData({ persistence, ids: sequentialIds('rev'), clock: fixedClock(TUESDAY_NOON), sessionPolicy: nyseSessionPolicy });
    await plain.save(mark('MNO', '2026-10-07', '10'));
    await plain.save(mark('MNO', '2026-10-08', '11'));
    let reads = 0;
    const racing = {
      ...persistence,
      readSnapshot: async (...args: Parameters<typeof persistence.readSnapshot>) => {
        const snapshot = await persistence.readSnapshot(...args);
        reads += 1;
        // A Mark for the historical gap date and one for the Review date land right after the first read resolves.
        if (reads === 1) {
          await plain.save(mark('MNO', '2026-10-09', '12'));
          await plain.save(mark('MNO', '2026-10-12', '13'));
        }
        return snapshot;
      },
    } as typeof persistence;
    const racingData = createMarketData({ persistence: racing, ids: sequentialIds('race'), clock: fixedClock(TUESDAY_NOON), sessionPolicy: nyseSessionPolicy });
    const result = await racingData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(reads).toBe(1);
    // Both parts reflect the same snapshot: before either late Mark.
    expect(result.frames[0]!.resolution.kind).toBe('Missing');
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: ['2026-10-09'], acknowledged: [] }]);
  });

  it('should issue one gap request per Instrument, whatever the history length', async () => {
    const longPolicy = createSessionPolicy({ id: 'nyse', revision: 1, coverage: { first: '2020-01-01', last: '2028-12-31' }, table: NYSE_TABLE });
    const gapRequests = async (sessionsBack: number) => {
      const { marketData, persistence } = await setup(TUESDAY_NOON, longPolicy);
      let from = '2026-10-09';
      for (let n = 1; n < sessionsBack; n++) {
        const previous = longPolicy.previousSession(from);
        if (!previous.ok) throw new Error('coverage');
        from = previous.value.date;
      }
      const dates = longPolicy.sessionsBetween(from, '2026-10-09');
      if (!dates.ok) throw new Error('coverage');
      // Every other session has a Mark, so the gaps are real and the history long.
      const records = dates.value
        .filter((_, i) => i % 2 === 0)
        .flatMap((s) =>
          ['AAA', 'BBB'].map((instrumentKey) => ({
            instrumentKey,
            tradingDate: s.date,
            resolutionRevision: 1,
            marks: [{ revisionId: `m-${instrumentKey}-${s.date}`, revisionNumber: 1, price: '10', source: 'Manual', intention: 'InitialManual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON }],
            effectiveMarkId: `m-${instrumentKey}-${s.date}`,
            bars: [],
            effectiveBarId: null,
            acknowledgments: [],
            effectiveAcknowledgmentId: null,
          })),
        );
      const committed = await persistence.commit({ checks: [], writes: records.map((value) => ({ op: 'put' as const, store: 'observations' as const, value })) });
      if (committed.kind !== 'Committed') throw new Error('seed failed');
      const exposure = `${from}T00:00:00Z`;
      const { result, requests } = await countRequests(() =>
        marketData.recover(review([{ instrumentKey: 'AAA', earliestExposure: exposure }, { instrumentKey: 'BBB', earliestExposure: exposure }])),
      );
      if (result.kind !== 'Recovered') throw new Error('expected a recovery');
      expect(result.gaps[0]!.missing.length).toBeGreaterThan(0);
      return requests.filter((r) => r.store === 'observations' && r.index === 'byInstrumentDate' && r.method === 'getAll');
    };
    const small = await gapRequests(10);
    const large = await gapRequests(1000);
    expect(small).toHaveLength(2);
    expect(large).toEqual(small);
  });
  it('should return one gap record and issue one gap read per Instrument when the request repeats an Instrument', async () => {
    const { marketData } = await setup();
    const { result, requests } = await countRequests(() =>
      marketData.recover(review([{ instrumentKey: 'MNO', earliestExposure: '2026-10-09T14:00:00Z' }, { instrumentKey: 'MNO', earliestExposure: MNO_OPENED }])),
    );
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    // The earliest exposure governs (A56): relevance starts Wednesday 2026-10-07, not Friday.
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: ['2026-10-07', '2026-10-08', '2026-10-09'], acknowledged: [] }]);
    expect(requests.filter((r) => r.store === 'observations' && r.index === 'byInstrumentDate' && r.method === 'getAll')).toHaveLength(1);
  });
});

describe('recover outside session policy coverage (P8)', () => {
  const policyFrom = (first: string) => createSessionPolicy({ id: 'nyse', revision: 1, coverage: { first, last: '2028-12-31' }, table: NYSE_TABLE });

  it('should list gaps from the first covered session and add a SessionPolicyCoverage diagnostic for an Instrument whose relevance starts before coverage', async () => {
    const coverage = { first: '2026-10-09', last: '2028-12-31' };
    const { marketData } = await setup(TUESDAY_NOON, policyFrom(coverage.first));
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.gaps).toMatchObject([
      { instrumentKey: 'MNO', missing: ['2026-10-09'], acknowledged: [] },
      { instrumentKey: 'XYZ', missing: [], acknowledged: [] },
    ]);
    expect(result.diagnostics).toEqual([{ kind: 'NotConfigured' }, { kind: 'SessionPolicyCoverage', instrumentKey: 'MNO', coverage }]);
  });

  it('should list gaps normally, with no diagnostic, for an exposure on the first covered session', async () => {
    const { marketData } = await setup(TUESDAY_NOON, policyFrom('2026-10-07'));
    const result = await marketData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: ['2026-10-07', '2026-10-08', '2026-10-09'], acknowledged: [] }]);
    expect(result.diagnostics).toEqual([{ kind: 'NotConfigured' }]);
  });

  it('should reject a recover request whose earliestExposure is not an ISO instant with an InvalidInstant issue', async () => {
    const { marketData } = await setup();
    const result = await marketData.recover(review([{ instrumentKey: 'MNO', earliestExposure: 'not-a-time' }, XYZ, { instrumentKey: 'ABC', earliestExposure: '2026-10-07' }]));
    expect(result).toEqual({
      kind: 'Rejected',
      issues: [
        { field: 'earliestExposure', code: 'InvalidInstant', instrumentKey: 'MNO' },
        { field: 'earliestExposure', code: 'InvalidInstant', instrumentKey: 'ABC' },
      ],
    });
  });
});

describe('recover rejection of its frames (A75)', () => {
  it('should reject recover with the SessionPolicyCoverage issue when the session before the Review Date is not covered', async () => {
    const { marketData } = await setup(TUESDAY_NOON, createSessionPolicy({ id: 'nyse', revision: 1, coverage: { first: '2026-10-12', last: '2028-12-31' }, table: NYSE_TABLE }));
    const queried = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: ['XYZ'] });
    const result = await marketData.recover(review([XYZ]));
    expect(queried.kind).toBe('Rejected');
    expect(result).toEqual(queried);
    if (result.kind !== 'Rejected') throw new Error('expected a rejection');
    expect(result.issues).toMatchObject([{ field: 'asOf', code: 'SessionPolicyCoverage' }]);
  });
});

describe("previous session's close (A75)", () => {
  it('should return the same field with the Review Date resolved by recover', async () => {
    const { marketData } = await fixture();
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.frames.map((f) => [f.instrumentKey, f.tradingDate, f.previousCloseInstant])).toEqual([
      ['MNO', '2026-10-12', '2026-10-09T20:00:00Z'],
      ['XYZ', '2026-10-12', '2026-10-09T20:00:00Z'],
    ]);
  });
});

// T11.10: recover fetches from the provider (D11 A330 to A333, A336, A337, A339; AC-MARK-005).

// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-0010';
const REFUSAL: RuntimeNotWritable = {
  kind: 'RuntimeNotWritable',
  runtimeReadiness: 'RecoveryOnly',
  failedChecks: [{ check: 'control', reason: 'SessionSuperseded' }],
  workspaceStatus: 'RecoveryOnly',
  safeActions: [{ action: 'Reload', explanation: 'Updated in another tab: reload when ready.' }],
};

type Bounds = ProviderDescriptor['bounds'];
const BOUNDS: Bounds = { maxInstrumentsPerRequest: 10, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 };

async function providerWorld(
  options: {
    bounds?: Bounds;
    configure?: boolean;
    respond?: (request: ProviderFetchRequest) => ProviderFetchResult | Promise<ProviderFetchResult>;
    // Runs right after the n-th read snapshot of the Workspace resolves (counted from the end of the setup), with a Market Data on the unwrapped persistence.
    afterRead?: (n: number, plain: ReturnType<typeof createMarketData>) => Promise<void>;
  } = {},
) {
  const indexedDB = new IDBFactory();
  const gate = { refusal: null as RuntimeNotWritable | null };
  const writeGate = { current: () => gate.refusal, recheck: () => Promise.resolve(gate.refusal) };
  const persistence = createPersistence({ indexedDB, ids: sequentialIds('ws'), writeGate, sessionPolicy: { ...nyseSessionPolicy.identity } });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const store = createCredentialStore({ indexedDB, writeGate });
  // Counts how often the adapter was handed the key.
  const keyReads = { count: 0 };
  const credentials = { ...store, readerFor: (providerId: string) => async () => { keyReads.count += 1; return store.readerFor(providerId)(); } };
  const descriptor: ProviderDescriptor = {
    providerId: 'testprov',
    label: 'Test Provider',
    credentialFields: ['apiKey'],
    supports: ['Stock', 'Option'],
    bounds: options.bounds ?? BOUNDS,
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
  const plain = createMarketData({ persistence, ids: sequentialIds('plain'), clock: fixedClock(TUESDAY_NOON), sessionPolicy: nyseSessionPolicy });
  let reads = Infinity;
  const watched = {
    ...persistence,
    readSnapshot: async (...args: Parameters<typeof persistence.readSnapshot>) => {
      const snapshot = await persistence.readSnapshot(...args);
      reads += 1;
      await options.afterRead?.(reads, plain);
      return snapshot;
    },
  } as typeof persistence;
  const marketData = createMarketData({
    persistence: watched,
    ids: sequentialIds('rev'),
    clock: fixedClock(TUESDAY_NOON),
    sessionPolicy: nyseSessionPolicy,
    pricing: { providers: [descriptor], adapters: [adapter], credentials, writeGate },
  });
  if (options.configure !== false) await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY } });
  keyReads.count = 0;
  reads = 0;
  return { marketData, persistence, store, calls, keyReads, gate };
}

const dailyBar = (instrumentKey: string, tradingDate: string, close: string): ProviderObservation => ({ kind: 'DailyBar', instrumentKey, tradingDate, open: close, high: close, low: close, close });

describe('recover from the provider (T11.10)', () => {
  it('should fetch nothing and report NotConfigured with no provider, reading only the configuration (R2)', async () => {
    const { marketData, calls, keyReads } = await providerWorld({ configure: false });
    const { result, requests } = await countRequests(() => marketData.recover(review([MNO])));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.diagnostics).toEqual([{ kind: 'NotConfigured' }]);
    expect(calls).toEqual([]);
    expect(keyReads.count).toBe(0);
    expect(requests.filter((r) => r.store === 'providerConfig').map((r) => r.method)).toEqual(['getAll']);
    expect(requests.filter((r) => r.store === 'credentials')).toEqual([]);
  });

  it('should report NeedsSetup and fetch nothing for an enabled provider with no key', async () => {
    const { marketData, store, calls, keyReads } = await providerWorld();
    await store.remove('testprov');
    const result = await marketData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.diagnostics).toEqual([{ kind: 'NeedsSetup' }]);
    expect(calls).toEqual([]);
    expect(keyReads.count).toBe(0);
  });

  it('should ask the provider only for the gaps of completed sessions within each Instrument earliest relevance, and never for a Manual key', async () => {
    const asked = (calls: readonly ProviderFetchRequest[]) =>
      calls.flatMap((c) => c.instruments).map((i) => (i.span.kind === 'Closing' ? `${i.instrumentKey} ${i.span.from}..${i.span.to}` : `${i.instrumentKey} latest`)).sort();
    const { marketData, calls } = await providerWorld();
    await marketData.save(mark('MNO', '2026-10-07'));
    await marketData.save(mark('MNO', '2026-10-08'));
    await marketData.save(mark('AAA', '2026-10-08'));
    await marketData.save(mark('XYZ', '2026-10-12'));
    await marketData.save(acknowledge('BBB', '2026-10-12'));
    const open = (key: string, earliestExposure: string) => ({ instrumentKey: key, earliestExposure });
    await marketData.recover(review([MNO, open('AAA', MNO_OPENED), open('XYZ', XYZ_PC1), open('BBB', XYZ_PC1)]));
    // A Manual date splits a run of gaps; an acknowledged key is still asked; a Manual key never is.
    expect(asked(calls)).toEqual(['AAA 2026-10-07..2026-10-07', 'AAA 2026-10-09..2026-10-12', 'BBB 2026-10-12..2026-10-12', 'MNO 2026-10-09..2026-10-12']);

    // The descriptor's bounds cut the spans and the calls.
    const bounded = await providerWorld({ bounds: { maxInstrumentsPerRequest: 2, maxSessionsPerRequest: 2, maxRequestsPerRecovery: 10 } });
    await bounded.marketData.recover(review([MNO, open('AAA', MNO_OPENED)]));
    expect(bounded.calls.map((c) => c.instruments.length)).toEqual([2, 2]);
    expect(asked(bounded.calls)).toEqual(['AAA 2026-10-07..2026-10-08', 'AAA 2026-10-09..2026-10-12', 'MNO 2026-10-07..2026-10-08', 'MNO 2026-10-09..2026-10-12']);
  });

  it('should save what the provider returns in one commit and return the re-resolved frames, resolutions and gaps', async () => {
    const bars = [dailyBar('MNO', '2026-10-07', '10'), dailyBar('MNO', '2026-10-08', '11'), dailyBar('MNO', '2026-10-09', '12'), dailyBar('MNO', '2026-10-12', '13'), dailyBar('XYZ', '2026-10-12', '52')];
    const { marketData, persistence } = await providerWorld({ respond: () => ({ observations: bars, diagnostics: [] }) });
    const { result, requests } = await countRequests(() => marketData.recover(review([MNO, XYZ])), { transactions: true });
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(requests.filter((r) => r.on === 'transaction' && r.method === 'readwrite')).toHaveLength(1);
    expect((await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'))).value).toHaveLength(5);
    expect(result.resolutions.map((r) => [r.instrumentKey, r.resolution.kind, r.resolution.kind === 'Available' ? r.resolution.mark.price : undefined, r.resolutionRevision])).toEqual([
      ['MNO', 'Available', '13', 1],
      ['XYZ', 'Available', '52', 1],
    ]);
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: [], acknowledged: [] }, { instrumentKey: 'XYZ', missing: [], acknowledged: [] }]);
    expect(result.manualTasks).toEqual([]);
    expect(result.diagnostics).toEqual([]);
    const queried = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: ['MNO', 'XYZ'] });
    if (queried.kind !== 'Frames') throw new Error('expected frames');
    expect(result.frames).toEqual(queried.frames);
    expect(result.snapshotId).toBe(queried.snapshotId);
    expect(result.evidenceDigest).toBe(queried.evidenceDigest);
  });

  it('should drop a key observation when a Manual Mark was saved meanwhile, and save the others', async () => {
    const bars = [dailyBar('MNO', '2026-10-12', '13'), dailyBar('XYZ', '2026-10-12', '52')];
    // The Manual Mark lands after recover has read the stored records it saves against, before its commit.
    const { marketData, persistence } = await providerWorld({
      respond: () => ({ observations: bars, diagnostics: [] }),
      afterRead: async (n, plain) => {
        if (n === 2) await plain.save(mark('MNO', '2026-10-12', '99'));
      },
    });
    const result = await marketData.recover(review([MNO, XYZ]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    const priceOf = (instrumentKey: string) => {
      const found = result.resolutions.find((r) => r.instrumentKey === instrumentKey)?.resolution;
      return found?.kind === 'Available' ? [found.mark.price, found.mark.source] : undefined;
    };
    expect(priceOf('MNO')).toEqual(['99', 'Manual']);
    expect(priceOf('XYZ')).toEqual(['52', { provider: 'testprov' }]);
    const stored = (await persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'))).value;
    expect(stored.find((r) => r['instrumentKey'] === 'MNO')?.['marks']).toHaveLength(1);
  });

  it('should return the current frames when a recovery saves nothing', async () => {
    const quote: ProviderObservation = { kind: 'Quote', instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '13', observedAt: TUESDAY_NOON };
    const { marketData } = await providerWorld({
      respond: () => ({ observations: [quote], diagnostics: [] }),
      afterRead: async (n, plain) => {
        if (n === 2) await plain.save(mark('MNO', '2026-10-12', '99'));
      },
    });
    const result = await marketData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    const found = result.resolutions[0]!;
    expect(found.resolution.kind === 'Available' ? [found.resolution.mark.price, found.resolution.mark.source] : found.resolution.kind).toEqual(['99', 'Manual']);
    expect(found.resolutionRevision).toBe(1);
    expect(result.manualTasks).toEqual([]);
  });

  it('should report each provider diagnostic and create no Mark, acknowledgment or Journal fact from it', async () => {
    const diagnostics: ProviderFetchResult['diagnostics'] = [
      { kind: 'Unreachable', instrumentKey: 'MNO' },
      { kind: 'Unsupported', instrumentKey: 'AAA' },
      { kind: 'NoQuote', instrumentKey: 'BBB' },
      { kind: 'Partial', instrumentKeys: ['CCC'] },
    ];
    const everything = (persistence: Awaited<ReturnType<typeof providerWorld>>['persistence']) =>
      persistence.readSnapshot(['meta', 'journalEntries', 'journalDeclines', 'journalObligations', 'journalDebts', 'trades', 'observations'], async (tx) =>
        Promise.all((['meta', 'journalEntries', 'journalDeclines', 'journalObligations', 'journalDebts', 'trades', 'observations'] as const).map((store) => tx.getAll(store))),
      );
    const failing = await providerWorld({ respond: () => ({ observations: [], diagnostics }) });
    const before = await everything(failing.persistence);
    const result = await failing.marketData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.diagnostics).toEqual(diagnostics);
    expect(result.resolutions.map((r) => r.resolution.kind)).toEqual(['Missing']);
    expect(await everything(failing.persistence)).toEqual(before);

    // An adapter that throws is Unreachable, and what it threw is shown nowhere.
    const throwing = await providerWorld({ respond: () => { throw new Error(`request failed with ${CANARY}`); } });
    const thrown = await throwing.marketData.recover(review([MNO]));
    if (thrown.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(thrown.diagnostics).toEqual([{ kind: 'Unreachable' }]);
    expect(JSON.stringify(thrown)).not.toContain(CANARY);

    // A rate limit or a refused key ends the recovery: the next request would be refused too.
    const limited = await providerWorld({ bounds: { ...BOUNDS, maxInstrumentsPerRequest: 1 }, respond: () => ({ observations: [], diagnostics: [{ kind: 'RateLimited' }] }) });
    const stopped = await limited.marketData.recover(review([MNO, XYZ]));
    if (stopped.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(limited.calls).toHaveLength(1);
    expect(stopped.diagnostics).toEqual([{ kind: 'RateLimited' }]);
  });

  it('should fetch nothing and report NotWritable outside Writable', async () => {
    const bars = [dailyBar('MNO', '2026-10-12', '13')];
    const refused = await providerWorld({ respond: () => ({ observations: bars, diagnostics: [] }) });
    refused.gate.refusal = REFUSAL;
    const result = await refused.marketData.recover(review([MNO]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.diagnostics).toEqual([{ kind: 'NotWritable' }]);
    expect(result.frames).toHaveLength(1);
    expect(refused.calls).toEqual([]);
    expect(refused.keyReads.count).toBe(0);

    // Not Writable by the time the fetch is done: nothing is saved, and it is reported the same.
    const lost: { gate?: { refusal: RuntimeNotWritable | null } } = {};
    const late = await providerWorld({ respond: () => { lost.gate!.refusal = REFUSAL; return { observations: bars, diagnostics: [] }; } });
    lost.gate = late.gate;
    const after = await late.marketData.recover(review([MNO]));
    if (after.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(after.diagnostics).toEqual([{ kind: 'NotWritable' }]);
    expect(after.resolutions.map((r) => r.resolution.kind)).toEqual(['Missing']);
    expect(late.calls).toHaveLength(1);
    late.gate.refusal = null;
    expect((await late.persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'))).value).toEqual([]);
  });

  it('should stop fetching once the Workspace stops being Writable', async () => {
    // The gate refuses after the first adapter call: the second batch is never requested.
    const lost: { gate?: { refusal: RuntimeNotWritable | null } } = {};
    const world = await providerWorld({
      bounds: { maxInstrumentsPerRequest: 1, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 5 },
      respond: (request) => { lost.gate!.refusal = REFUSAL; return { observations: request.instruments.map((i) => dailyBar(i.instrumentKey, '2026-10-12', '13')), diagnostics: [] }; },
    });
    lost.gate = world.gate;
    const open = (instrumentKey: string) => ({ instrumentKey, earliestExposure: XYZ_PC1 });
    const result = await world.marketData.recover(review([open('AAA'), open('BBB')]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(world.calls).toHaveLength(1);
    expect(result.diagnostics).toEqual([{ kind: 'NotWritable' }]);
    world.gate.refusal = null;
    expect((await world.persistence.readSnapshot(['observations'], (tx) => tx.getAll('observations'))).value).toEqual([]);
  });

  it('should stay within maxRequestsPerRecovery across all Instruments, leaving the rest as gaps with a Partial diagnostic', async () => {
    const { marketData, calls } = await providerWorld({
      bounds: { maxInstrumentsPerRequest: 1, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 2 },
      respond: (request) => ({ observations: request.instruments.map((i) => dailyBar(i.instrumentKey, '2026-10-12', '13')), diagnostics: [] }),
    });
    const open = (instrumentKey: string) => ({ instrumentKey, earliestExposure: XYZ_PC1 });
    const result = await marketData.recover(review([open('CCC'), open('AAA'), open('BBB')]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.instruments[0]!.instrumentKey)).toEqual(['AAA', 'BBB']);
    expect(result.diagnostics).toEqual([{ kind: 'Partial', instrumentKeys: ['CCC'] }]);
    // What was left unasked stays a Manual task.
    expect(result.manualTasks).toEqual([{ instrumentKey: 'CCC', tradingDate: '2026-10-12' }]);
  });

  it('should keep the other keys observations when the response is partial, and list the rest as gaps and Manual tasks', async () => {
    const partial: ProviderFetchResult = {
      observations: [dailyBar('MNO', '2026-10-09', '12'), dailyBar('MNO', '2026-10-12', '13')],
      diagnostics: [{ kind: 'Partial', instrumentKeys: ['AAA'] }],
    };
    const { marketData } = await providerWorld({ respond: () => partial });
    const result = await marketData.recover(review([MNO, { instrumentKey: 'AAA', earliestExposure: MNO_OPENED }]));
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    expect(result.resolutions.map((r) => [r.instrumentKey, r.resolution.kind])).toEqual([['AAA', 'Missing'], ['MNO', 'Available']]);
    expect(result.gaps).toMatchObject([
      { instrumentKey: 'AAA', missing: ['2026-10-07', '2026-10-08', '2026-10-09'], acknowledged: [] },
      { instrumentKey: 'MNO', missing: ['2026-10-07', '2026-10-08'], acknowledged: [] },
    ]);
    expect(result.manualTasks).toEqual([{ instrumentKey: 'AAA', tradingDate: '2026-10-12' }]);
    expect(result.diagnostics).toEqual([{ kind: 'Partial', instrumentKeys: ['AAA'] }]);
  });
});
