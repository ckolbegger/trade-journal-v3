import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { fixedClock } from '../../domain/time/index.ts';
import { createPersistence } from '../../persistence/index.ts';
import { createCredentialStore } from '../../persistence/credentials.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createMarketData } from './index.ts';
import type { ObservationRecord } from './records.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderObservation } from './provider/port.ts';

// T11.12: frames and series carry the Mark's source and observedAt and the session's effective Bar (A335; AC-MARK-004, AC-MARK-006).

// Tuesday 2026-10-13 12:00 America/New_York: the sessions up to Monday 2026-10-12 are completed.
const TUESDAY_NOON = '2026-10-13T16:00:00Z';
const MONDAY_CLOSE = '2026-10-12T20:00:00Z';

const descriptor: ProviderDescriptor = {
  providerId: 'testprov',
  label: 'Test Provider',
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: { maxInstrumentsPerRequest: 10, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 },
  baseUrl: 'https://provider.invalid',
};

const bar = (instrumentKey: string, tradingDate: string): ProviderObservation => ({ kind: 'DailyBar', instrumentKey, tradingDate, open: '12.5', high: '14', low: '12', close: '13' });

// A Workspace whose provider returns the Daily Bars it is given.
async function world(observations: readonly ProviderObservation[], captured?: { persistence?: ReturnType<typeof createPersistence> }) {
  const indexedDB = new IDBFactory();
  const writeGate = { current: () => null, recheck: () => Promise.resolve(null) };
  const persistence = createPersistence({ indexedDB, ids: sequentialIds('ws'), writeGate, sessionPolicy: { ...nyseSessionPolicy.identity } });
  if (captured) captured.persistence = persistence;
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const adapter: ProviderAdapterModule = {
    descriptor,
    create: () => ({ descriptor, fetchClosingObservations: () => Promise.resolve({ observations, diagnostics: [] }) }),
  };
  const marketData = createMarketData({
    persistence,
    ids: sequentialIds('rev'),
    clock: fixedClock(TUESDAY_NOON),
    sessionPolicy: nyseSessionPolicy,
    pricing: { providers: [descriptor], adapters: [adapter], credentials: createCredentialStore({ indexedDB, writeGate }), writeGate },
  });
  await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'testprov', apiKey: 'key-0012' } });
  return marketData;
}
type World = Awaited<ReturnType<typeof world>>;

const recoverFrom = (marketData: World, instrumentKey: string, earliestExposure: string) =>
  marketData.recover({ context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: [{ instrumentKey, earliestExposure }] });

async function frameOf(marketData: World, instrumentKey: string) {
  const result = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: '2026-10-12' }, instruments: [instrumentKey] });
  if (result.kind !== 'Frames') throw new Error(`expected frames, got ${result.kind}`);
  return result.frames[0]!;
}

async function seriesOf(marketData: World, instrumentKey: string, from: string, to: string) {
  const result = await marketData.query({ kind: 'ReadSeries', context: { kind: 'Review', reviewDate: '2026-10-12' }, instrumentKey, from, to });
  if (result.kind !== 'Series') throw new Error(`expected a series, got ${result.kind}`);
  return result.points;
}

describe('a frame Mark and Bar (T11.12)', () => {
  it('should give a frame Mark its source, its providerId for a provider Mark, and its observedAt', async () => {
    const marketData = await world([bar('MNO', '2026-10-12')]);
    await recoverFrom(marketData, 'MNO', '2026-10-12T14:00:00Z');
    const provider = await frameOf(marketData, 'MNO');
    expect(provider.resolution).toMatchObject({ kind: 'Available', mark: { price: '13', source: { provider: 'testprov' }, providerId: 'testprov', observedAt: MONDAY_CLOSE } });

    await marketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'ABC', tradingDate: '2026-10-12', price: '7', expectedResolutionRevision: 'None' });
    const manual = await frameOf(marketData, 'ABC');
    if (manual.resolution.kind !== 'Available') throw new Error('expected a Mark');
    expect(manual.resolution.mark).toMatchObject({ source: 'Manual', observedAt: TUESDAY_NOON });
    expect(manual.resolution.mark).not.toHaveProperty('providerId');
  });

  it('should give a ResolveFrames frame and a series point the session effective Bar beside its Mark', async () => {
    const marketData = await world([bar('MNO', '2026-10-12'), bar('ABC', '2026-10-12')]);
    await recoverFrom(marketData, 'MNO', '2026-10-12T14:00:00Z');
    await recoverFrom(marketData, 'ABC', '2026-10-12T14:00:00Z');
    await marketData.save({ intention: 'OverrideManualValuation', instrumentKey: 'ABC', tradingDate: '2026-10-12', price: '7', expectedResolutionRevision: 1 });
    const expected = { revisionNumber: 1, open: '12.5', high: '14', low: '12', close: '13', source: { provider: 'testprov' }, observedAt: MONDAY_CLOSE };

    const frame = await frameOf(marketData, 'MNO');
    expect(frame.bar).toMatchObject(expected);
    const [point] = await seriesOf(marketData, 'MNO', '2026-10-12', '2026-10-12');
    expect(point).toMatchObject({ kind: 'Available', price: '13', bar: expected });

    // A Bar beside a Manual Mark leaves the Mark as the trader saved it.
    const manual = await frameOf(marketData, 'ABC');
    expect(manual.bar).toMatchObject(expected);
    expect(manual.resolution).toMatchObject({ kind: 'Available', mark: { price: '7', source: 'Manual' } });
    const [manualPoint] = await seriesOf(marketData, 'ABC', '2026-10-12', '2026-10-12');
    expect(manualPoint).toMatchObject({ kind: 'Available', price: '7', source: 'Manual', bar: expected });
  });

  it('should change the snapshot when only the effective Bar changes', async () => {
    const captured: { persistence?: ReturnType<typeof createPersistence> } = {};
    const marketData = await world([bar('MNO', '2026-10-12')], captured);
    await recoverFrom(marketData, 'MNO', '2026-10-12T14:00:00Z');
    const context = { kind: 'Review', reviewDate: '2026-10-12' } as const;
    const first = await marketData.query({ kind: 'ResolveFrames', context, instruments: ['MNO'] });
    if (first.kind !== 'Frames') throw new Error(`expected frames, got ${first.kind}`);

    // A Bar-only provider refresh: the same close, a different open, high and low; a Bar is appended and the key's revision bumps, with no new Mark.
    const persistence = captured.persistence!;
    const { value: stored } = await persistence.readSnapshot(['observations'], (tx) => tx.get('observations', ['2026-10-12', 'MNO']));
    const record = stored as unknown as ObservationRecord;
    const head = record.bars[0]!;
    const refreshed = { ...record, resolutionRevision: record.resolutionRevision + 1, bars: [...record.bars, { ...head, revisionId: 'bar-2', revisionNumber: 2, open: '12.75', high: '14.5', low: '11.5', supersedes: head.revisionId }], effectiveBarId: 'bar-2' };
    const committed = await persistence.commit({ checks: [], writes: [{ op: 'put', store: 'observations', value: refreshed }] });
    if (committed.kind !== 'Committed') throw new Error('refresh not saved');
    const second = await marketData.query({ kind: 'ResolveFrames', context, instruments: ['MNO'], expectedSnapshot: first.snapshotId });
    if (second.kind !== 'SnapshotChanged') throw new Error(`expected SnapshotChanged, got ${second.kind}`);
    expect(second.snapshotId).not.toBe(first.snapshotId);
    expect(second.frames[0]!.bar).toMatchObject({ revisionNumber: 2, open: '12.75', high: '14.5', low: '11.5', close: '13' });
  });

  it('should leave a close-only session point without a Bar and a gap a gap', async () => {
    const marketData = await world([]);
    await marketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate: '2026-10-07', price: '10', expectedResolutionRevision: 'None' });
    await marketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate: '2026-10-12', price: '11', expectedResolutionRevision: 'None' });
    const points = await seriesOf(marketData, 'XYZ', '2026-10-07', '2026-10-12');
    expect(points.map((point) => [point.tradingDate, point.kind])).toEqual([
      ['2026-10-07', 'Available'],
      ['2026-10-08', 'Missing'],
      ['2026-10-09', 'Missing'],
      ['2026-10-12', 'Available'],
    ]);
    // A Bar is never carried from a neighbour, and a gap gets no price: nothing is invented.
    for (const point of points) expect(point).not.toHaveProperty('bar');
    expect(points[1]).toEqual({ kind: 'Missing', tradingDate: '2026-10-08', closeInstant: '2026-10-08T20:00:00Z' });
    expect(await frameOf(marketData, 'XYZ')).not.toHaveProperty('bar');
  });
});
