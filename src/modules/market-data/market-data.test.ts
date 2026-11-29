import { describe, expect, it, vi } from 'vitest';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { fixedClock } from '../../domain/time/index.ts';
import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import { createPersistence } from '../../persistence/index.ts';
import { IDBFactory } from 'fake-indexeddb';
import { countRequests } from '../../../tests/support/request-counter.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createMarketData, type MarketDataSaveCommand } from './index.ts';
import type { ObservationRecord } from './records.ts';
import { applyProviderEvidence } from './provider-evidence.ts';

// T4.4: Manual Mark save (D4 P8, P9, P10, A35 to A38).

// Tuesday 2026-10-13 12:00 America/New_York.
const TUESDAY_NOON = '2026-10-13T16:00:00Z';

async function setup(now = TUESDAY_NOON) {
  // The gate reads `gate.refusal` at every write, so a test can turn the session unwritable later.
  const gate: { refusal: RuntimeNotWritable | null } = { refusal: null };
  const persistence = createPersistence({
    indexedDB: new IDBFactory(),
    ids: sequentialIds('ws'),
    writeGate: { current: () => gate.refusal, recheck: () => Promise.resolve(gate.refusal) },
    sessionPolicy: { ...nyseSessionPolicy.identity },
  });
  const created = await persistence.createWorkspace([]);
  if (created.kind !== 'Created') throw new Error('workspace not created');
  const marketData = createMarketData({
    persistence,
    ids: sequentialIds('rev'),
    clock: fixedClock(now),
    sessionPolicy: nyseSessionPolicy,
  });
  return { marketData, persistence, gate };
}

const initial = (overrides: Partial<Extract<MarketDataSaveCommand, { intention: 'RecordInitialManualMark' }>> = {}): MarketDataSaveCommand => ({
  intention: 'RecordInitialManualMark',
  instrumentKey: 'XYZ',
  tradingDate: '2026-10-12',
  price: '52',
  expectedResolutionRevision: 'None',
  ...overrides,
});

async function stored(persistence: Awaited<ReturnType<typeof setup>>['persistence']) {
  const { value } = await persistence.readSnapshot(['meta', 'observations'], async (tx) => ({
    observations: (await tx.getAll('observations')) as unknown as (ObservationRecord & { revision: number })[],
    meta: (await tx.getAll('meta')) as unknown as { key: string; revision?: number }[],
    content: (await tx.get('meta', 'content'))?.['contentRevision'],
  }));
  return value;
}

const correct = (overrides: Partial<Extract<MarketDataSaveCommand, { intention: 'CorrectMark' }>> = {}): MarketDataSaveCommand => ({
  intention: 'CorrectMark',
  instrumentKey: 'XYZ',
  tradingDate: '2026-10-12',
  price: '51.50',
  reason: 'Typo: I read the wrong row',
  expectedResolutionRevision: 1,
  ...overrides,
});

describe('record an initial Manual Mark', () => {
  it('should append revision 1 (Manual, InitialManual, 52.00) for (XYZ, 2026-10-12) and return Saved with resolution Available, the new resolution revision, the saved-intention classification, and the accepted command binding', async () => {
    const { marketData, persistence } = await setup();
    const result = await marketData.save(initial());
    expect(result).toEqual({
      kind: 'Saved',
      key: { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
      resolution: { kind: 'Available', mark: { revisionId: 'rev-0001', revisionNumber: 1, price: '52', source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON } },
      resolutionRevision: 1,
      classification: 'InitialManual',
      revision: {
        revisionId: 'rev-0001',
        revisionNumber: 1,
        price: '52',
        source: 'Manual',
        intention: 'InitialManual',
        observedAt: TUESDAY_NOON,
        savedAt: TUESDAY_NOON,
      },
      binding: { instrumentKey: 'XYZ', tradingDate: '2026-10-12', expectedResolutionRevision: 'None' },
    });
    const { observations } = await stored(persistence);
    expect(observations).toEqual([
      expect.objectContaining({
        instrumentKey: 'XYZ',
        tradingDate: '2026-10-12',
        resolutionRevision: 1,
        effectiveMarkId: 'rev-0001',
        marks: [expect.objectContaining({ revisionNumber: 1, price: '52', source: 'Manual', intention: 'InitialManual' })],
        acknowledgments: [],
        effectiveAcknowledgmentId: null,
      }),
    ]);
  });

  it('should store "52.000" as "52" without changing its exact value', async () => {
    const { marketData, persistence } = await setup();
    const result = await marketData.save(initial({ price: '52.000' }));
    expect(result).toMatchObject({ kind: 'Saved', resolution: { mark: { price: '52' } } });
    const { observations } = await stored(persistence);
    expect(observations[0]?.marks[0]?.price).toBe('52');
    const decimals = await marketData.save(initial({ instrumentKey: 'ABC', price: '0052.500' }));
    expect(decimals).toMatchObject({ revision: { price: '52.5' } });
  });

  it('should commit in one semantic commit that increments the Workspace content revision exactly once and writes only the key observation record', async () => {
    const { marketData, persistence } = await setup();
    const before = await stored(persistence);
    await marketData.save(initial());
    const after = await stored(persistence);
    expect(after.content).toBe((before.content as number) + 1);
    // Every record the commit wrote carries that one content revision: the observation, and no meta record.
    expect(after.observations.map((o) => o.revision)).toEqual([after.content]);
    const unchanged = (m: { key: string }) => m.key !== 'content';
    expect(after.meta.filter(unchanged)).toEqual(before.meta.filter(unchanged));
  });

  it('should return Conflict with the current resolution and write nothing when the key already has a Mark', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial());
    const before = await stored(persistence);
    const result = await marketData.save(initial({ price: '53' }));
    expect(result).toEqual({
      kind: 'Conflict',
      key: { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
      resolution: { kind: 'Available', mark: { revisionId: 'rev-0001', revisionNumber: 1, price: '52', source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON } },
      resolutionRevision: 1,
    });
    expect(await stored(persistence)).toEqual(before);
  });
});

describe('correct a believed-wrong Mark', () => {
  it('should append revision 2 (Correction, 51.50, reason, superseding revision 1) with its Correction Footprint (key, effect date 2026-10-12, save time, domains valuation, condition status, and replay, interval 2026-10-12 to 2026-10-12), make it effective, and keep revision 1', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial());
    const result = await marketData.save(correct());
    const revision2 = {
      revisionId: 'rev-0002',
      revisionNumber: 2,
      price: '51.5',
      source: 'Manual',
      intention: 'Correction',
      reason: 'Typo: I read the wrong row',
      supersedes: 'rev-0001',
      correctionFootprint: {
        key: { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
        effectDate: '2026-10-12',
        savedAt: TUESDAY_NOON,
        domains: ['Valuation', 'ConditionStatus', 'Replay'],
        replayInterval: { from: '2026-10-12', to: '2026-10-12' },
      },
      observedAt: TUESDAY_NOON,
      savedAt: TUESDAY_NOON,
    };
    expect(result).toEqual({
      kind: 'Saved',
      key: { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
      resolution: { kind: 'Available', mark: { revisionId: 'rev-0002', revisionNumber: 2, price: '51.5', source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON, correctionReason: 'Typo: I read the wrong row' } },
      resolutionRevision: 2,
      classification: 'Correction',
      revision: revision2,
      binding: { instrumentKey: 'XYZ', tradingDate: '2026-10-12', expectedResolutionRevision: 1 },
    });
    const { observations } = await stored(persistence);
    expect(observations[0]).toEqual(
      expect.objectContaining({
        effectiveMarkId: 'rev-0002',
        resolutionRevision: 2,
        marks: [expect.objectContaining({ revisionId: 'rev-0001', price: '52', intention: 'InitialManual' }), revision2],
      }),
    );
  });

  it('should require a reason of 1 to 500 characters, returning ReasonRequired or ReasonTooLong', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial());
    const before = await stored(persistence);
    for (const reason of ['', '   ']) {
      expect(await marketData.save(correct({ reason }))).toEqual({ kind: 'Rejected', issues: [{ field: 'reason', code: 'ReasonRequired' }] });
    }
    expect(await marketData.save(correct({ reason: 'x'.repeat(501) }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'reason', code: 'ReasonTooLong' }],
    });
    expect(await stored(persistence)).toEqual(before);
    const exact = await marketData.save(correct({ reason: 'x'.repeat(500) }));
    expect(exact).toEqual(expect.objectContaining({ kind: 'Saved' }));
  });

  it('should reject a correction to the effective price with CorrectionUnchanged and a correction for a key with no Mark with NothingToCorrect', async () => {
    const { marketData, persistence } = await setup();
    expect(await marketData.save(correct({ expectedResolutionRevision: 'None' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'price', code: 'NothingToCorrect' }],
    });
    await marketData.save(initial());
    const before = await stored(persistence);
    // "52.000" is the same exact value as the effective "52".
    expect(await marketData.save(correct({ price: '52.000' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'price', code: 'CorrectionUnchanged' }],
    });
    expect(await stored(persistence)).toEqual(before);
  });

  it('should return Conflict and write nothing when the expected resolution revision is stale', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial());
    await marketData.save(correct({ price: '51.50' }));
    const before = await stored(persistence);
    // Prepared against revision 1, but the key is now at revision 2.
    expect(await marketData.save(correct({ price: '50', expectedResolutionRevision: 1 }))).toEqual({
      kind: 'Conflict',
      key: { instrumentKey: 'XYZ', tradingDate: '2026-10-12' },
      resolution: { kind: 'Available', mark: { revisionId: 'rev-0002', revisionNumber: 2, price: '51.5', source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON, correctionReason: 'Typo: I read the wrong row' } },
      resolutionRevision: 2,
    });
    expect(await stored(persistence)).toEqual(before);
    // A key with no record binds as None: a number does not match it.
    expect(await marketData.save(initial({ instrumentKey: 'ABC', expectedResolutionRevision: 3 }))).toEqual(
      expect.objectContaining({ kind: 'Conflict', resolutionRevision: 'None', resolution: { kind: 'Missing' } }),
    );
  });
});

describe('concurrent saves', () => {
  it('should save one of two simultaneous initial Marks for a key and return Conflict for the other', async () => {
    const { marketData, persistence } = await setup();
    const results = await Promise.all([marketData.save(initial({ price: '52' })), marketData.save(initial({ price: '53' }))]);
    expect(results.map((r) => r.kind).sort()).toEqual(['Conflict', 'Saved']);
    const { observations } = await stored(persistence);
    expect(observations).toHaveLength(1);
    expect(observations[0]?.marks).toHaveLength(1);
  });

  it('should save both of two simultaneous initial Marks for different keys', async () => {
    const { marketData, persistence } = await setup();
    const results = await Promise.all([marketData.save(initial({ instrumentKey: 'AAA' })), marketData.save(initial({ instrumentKey: 'BBB' }))]);
    expect(results.map((r) => r.kind)).toEqual(['Saved', 'Saved']);
    const { observations } = await stored(persistence);
    expect(observations).toHaveLength(2);
  });
});

describe('key and price validation (P8, P9, P10)', () => {
  it('should reject a well-shaped impossible date such as 2026-02-30 with InvalidDate and write nothing', async () => {
    const { marketData, persistence } = await setup();
    const before = await stored(persistence);
    for (const tradingDate of ['2026-02-30', '2026-13-01', '2026-00-10']) {
      expect(await marketData.save(initial({ tradingDate }))).toEqual({ kind: 'Rejected', issues: [{ field: 'tradingDate', code: 'InvalidDate' }] });
    }
    expect(await stored(persistence)).toEqual(before);
  });

  it('should reject a weekend, holiday, or closure date with NotASession and a date outside coverage with SessionPolicyCoverage', async () => {
    const { marketData, persistence } = await setup();
    const before = await stored(persistence);
    const weekend = '2026-10-10';
    const holiday = '2025-11-27'; // Thanksgiving
    const closure = '2025-01-09'; // National Day of Mourning
    for (const tradingDate of [weekend, holiday, closure]) {
      expect(await marketData.save(initial({ tradingDate }))).toEqual({ kind: 'Rejected', issues: [{ field: 'tradingDate', code: 'NotASession' }] });
    }
    for (const tradingDate of ['2023-12-29', '2029-01-02']) {
      expect(await marketData.save(initial({ tradingDate }))).toEqual({
        kind: 'Rejected',
        issues: [{ field: 'tradingDate', code: 'SessionPolicyCoverage' }],
      });
    }
    expect(await stored(persistence)).toEqual(before);
  });

  it('should reject Tuesday at Tuesday noon and at Tuesday 16:10 (closed but not completed), and any later date, with SessionNotCompleted', async () => {
    const notCompleted = { kind: 'Rejected', issues: [{ field: 'tradingDate', code: 'SessionNotCompleted' }] };
    const noon = await setup(TUESDAY_NOON);
    expect(await noon.marketData.save(initial({ tradingDate: '2026-10-13' }))).toEqual(notCompleted);
    expect(await noon.marketData.save(initial({ tradingDate: '2026-10-14' }))).toEqual(notCompleted);
    expect(await noon.marketData.save(initial({ tradingDate: '2026-11-02' }))).toEqual(notCompleted);
    // 16:10 New York is 20:10Z: the close was at 16:00, the completion is at 16:30.
    const afterClose = await setup('2026-10-13T20:10:00Z');
    expect(await afterClose.marketData.save(initial({ tradingDate: '2026-10-13' }))).toEqual(notCompleted);
    expect((await stored(afterClose.persistence)).observations).toEqual([]);
    // At the completion instant the session becomes a valid key.
    const completed = await setup('2026-10-13T20:30:00Z');
    expect(await completed.marketData.save(initial({ tradingDate: '2026-10-13' }))).toEqual(expect.objectContaining({ kind: 'Saved' }));
  });

  it('should accept a Mark for Tuesday at 16:30:00.500 on Tuesday, a fractional-second instant after the completion', async () => {
    const { marketData } = await setup('2026-10-13T20:30:00.500Z');
    expect(await marketData.save(initial({ tradingDate: '2026-10-13' }))).toEqual(expect.objectContaining({ kind: 'Saved' }));
  });

  it('should accept Friday 2026-10-09, because past completed sessions are valid keys', async () => {
    const { marketData } = await setup();
    const result = await marketData.save(initial({ tradingDate: '2026-10-09' }));
    expect(result).toEqual(expect.objectContaining({ kind: 'Saved', key: { instrumentKey: 'XYZ', tradingDate: '2026-10-09' } }));
  });

  it('should reject a malformed symbol with InvalidInstrument and a negative, non-finite, or over-precise price with InvalidPrice, all at once', async () => {
    const { marketData, persistence } = await setup();
    const before = await stored(persistence);
    // Every issue is reported together, never only the first.
    expect(await marketData.save(initial({ instrumentKey: 'xyz!', price: '1.2345678' }))).toEqual({
      kind: 'Rejected',
      issues: [
        { field: 'instrumentKey', code: 'InvalidInstrument' },
        { field: 'price', code: 'InvalidPrice' },
      ],
    });
    expect(await marketData.save(initial({ instrumentKey: '', tradingDate: '2026-10-10', price: 'NaN' }))).toEqual({
      kind: 'Rejected',
      issues: [
        { field: 'instrumentKey', code: 'InvalidInstrument' },
        { field: 'tradingDate', code: 'NotASession' },
        { field: 'price', code: 'InvalidPrice' },
      ],
    });
    for (const price of ['', 'Infinity', '-Infinity', 'NaN', '1e3', '12,5', ' 5', '0.0000001']) {
      expect(await marketData.save(initial({ price }))).toEqual({ kind: 'Rejected', issues: [{ field: 'price', code: 'InvalidPrice' }] });
    }
    // A negative price is its own failure (A37, amended by D7 P27).
    expect(await marketData.save(initial({ price: '-0.01' }))).toEqual({ kind: 'Rejected', issues: [{ field: 'price', code: 'PriceNegative' }] });
    expect(await marketData.save(initial({ tradingDate: '10/12/2026' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'tradingDate', code: 'InvalidDate' }],
    });
    expect(await stored(persistence)).toEqual(before);
    // A Mark may be exactly 0 (A37).
    expect(await marketData.save(initial({ instrumentKey: 'DEAD', price: '0.00' }))).toMatchObject({ kind: 'Saved', resolution: { mark: { price: '0' } } });
  });

});

// T11.11: the deliberate Manual override of a provider Mark (D11 P183, A335; AC-MARK-002).
const PROVIDER = 'testprov';
const DATE = '2026-10-12';

// A provider-sourced key, stored through the evidence path recover uses: a Daily Bar of XYZ with close 50.
async function seedProviderKey(persistence: Awaited<ReturnType<typeof setup>>['persistence'], close = '50', instrumentKey = 'XYZ') {
  const ids = sequentialIds('prov');
  const key = { instrumentKey, tradingDate: DATE };
  const bar = { kind: 'DailyBar' as const, ...key, open: close, high: close, low: close, close };
  const { record } = applyProviderEvidence({ key, record: undefined, observations: [bar], providerId: PROVIDER, sessionPolicy: nyseSessionPolicy, now: TUESDAY_NOON, newId: () => ids.next() });
  const committed = await persistence.commit({ checks: [], writes: [{ op: 'put', store: 'observations', value: { ...record! } }] });
  if (committed.kind !== 'Committed') throw new Error('provider key not stored');
}

const override = (overrides: Partial<Extract<MarketDataSaveCommand, { intention: 'OverrideManualValuation' }>> = {}): MarketDataSaveCommand => ({
  intention: 'OverrideManualValuation',
  instrumentKey: 'XYZ',
  tradingDate: DATE,
  price: '55.00',
  expectedResolutionRevision: 1,
  ...overrides,
});

describe('Manual override of a provider Mark', () => {
  it('should save an override on a provider-sourced key as a Manual revision with intention ManualOverride and no correction footprint', async () => {
    const { marketData, persistence } = await setup();
    await seedProviderKey(persistence);
    const [before] = (await stored(persistence)).observations;
    const result = await marketData.save(override());
    if (result.kind !== 'Saved' || !('revision' in result)) throw new Error('expected a saved Mark');
    expect(result.classification).toBe('ManualOverride');
    expect(result.resolutionRevision).toBe(2);
    expect(result.revision).toEqual({
      revisionId: 'rev-0001',
      revisionNumber: 2,
      price: '55',
      source: 'Manual',
      intention: 'ManualOverride',
      supersedes: before!.marks[0]!.revisionId,
      observedAt: TUESDAY_NOON,
      savedAt: TUESDAY_NOON,
    });
    expect(result.resolution).toMatchObject({ kind: 'Available', mark: { price: '55', source: 'Manual' } });
    const [after] = (await stored(persistence)).observations;
    expect(after!.marks).toHaveLength(2);
    expect(after!.marks[0]).toEqual(before!.marks[0]);
    expect(after!.effectiveMarkId).toBe('rev-0001');
    expect(after!.bars).toEqual(before!.bars);
  });
});

describe('an overridden Mark says so (T11.18)', () => {
  it('should flag the resolution and the series point of a Manual override as overridden, and leave a provider Mark unflagged', async () => {
    const { marketData, persistence } = await setup();
    await seedProviderKey(persistence);
    const series = async () => {
      const result = await marketData.query({ kind: 'ReadSeries', context: { kind: 'Current', asOf: TUESDAY_NOON }, instrumentKey: 'XYZ', from: DATE, to: DATE });
      if (result.kind !== 'Series') throw new Error(`expected a series, got ${result.kind}`);
      return result.points[0];
    };
    expect(await series()).not.toHaveProperty('overridden');
    const saved = await marketData.save(override());
    expect(saved).toMatchObject({ kind: 'Saved', resolution: { mark: { source: 'Manual', overridden: true } } });
    expect(await series()).toMatchObject({ kind: 'Available', source: 'Manual', price: '55', overridden: true });
  });
});

describe('Manual override against a later provider price', () => {
  // recover asks only for gaps, so it never asks for an overridden key: the faithful seam for AC-MARK-002 is the
  // evidence path recover saves through (applyProviderEvidence), applied to the stored record, then read back.
  it('should keep the override effective when a later recovery returns a different provider price (AC-MARK-002)', async () => {
    const { marketData, persistence } = await setup();
    await seedProviderKey(persistence);
    await marketData.save(override());
    const [overridden] = (await stored(persistence)).observations;
    const key = { instrumentKey: 'XYZ', tradingDate: DATE };
    const laterBar = { kind: 'DailyBar' as const, ...key, open: '60', high: '60', low: '60', close: '60' };
    const ids = sequentialIds('later');
    const { record, changed } = applyProviderEvidence({ key, record: overridden, observations: [laterBar], providerId: PROVIDER, sessionPolicy: nyseSessionPolicy, now: TUESDAY_NOON, newId: () => ids.next() });
    // The Bar refreshes; the Mark does not.
    expect(changed).toBe(true);
    expect(record!.marks).toEqual(overridden!.marks);
    expect(record!.effectiveMarkId).toBe('rev-0001');
    const committed = await persistence.commit({ checks: [], writes: [{ op: 'put', store: 'observations', value: { ...record! } }] });
    expect(committed.kind).toBe('Committed');
    const queried = await marketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: DATE }, instruments: ['XYZ'] });
    if (queried.kind !== 'Frames') throw new Error('expected frames');
    expect(queried.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '55', source: 'Manual' } });
  });
});

describe('refused Manual override', () => {
  it('should refuse an override on a key with no Mark, or a Manual one', async () => {
    const { marketData, persistence } = await setup();
    // No record at all, then an acknowledged key with no Mark.
    expect(await marketData.save(override({ expectedResolutionRevision: 'None' }))).toEqual({ kind: 'Rejected', issues: [{ field: 'key', code: 'NothingToOverride' }] });
    await marketData.save({ intention: 'AssertUnavailable', instrumentKey: 'ACK', tradingDate: DATE, reason: 'no quote', expectedResolutionRevision: 'None' });
    expect(await marketData.save(override({ instrumentKey: 'ACK' }))).toEqual({ kind: 'Rejected', issues: [{ field: 'key', code: 'NothingToOverride' }] });
    // A Manual key: initial, then an override of an override.
    await marketData.save(initial());
    const manual = await stored(persistence);
    expect(await marketData.save(override())).toEqual({ kind: 'Rejected', issues: [{ field: 'key', code: 'NothingToOverride' }] });
    expect(await stored(persistence)).toEqual(manual);
    await seedProviderKey(persistence, '50', 'PRV');
    expect(await marketData.save(override({ instrumentKey: 'PRV' }))).toMatchObject({ kind: 'Saved', classification: 'ManualOverride' });
    expect(await marketData.save(override({ instrumentKey: 'PRV', expectedResolutionRevision: 2, price: '56' }))).toEqual({ kind: 'Rejected', issues: [{ field: 'key', code: 'NothingToOverride' }] });
  });
});

describe('write gate', () => {
  it('should return RuntimeNotWritable and write nothing when the mutation-boundary readiness recheck fails', async () => {
    const { marketData, persistence, gate } = await setup();
    await marketData.save(initial());
    const before = await stored(persistence);
    const refusal: RuntimeNotWritable = {
      kind: 'RuntimeNotWritable',
      runtimeReadiness: 'RecoveryOnly',
      failedChecks: [{ check: 'inventory', reason: 'InventoryInvalid' }],
      workspaceStatus: 'RecoveryOnly',
      safeActions: [{ action: 'Retry', explanation: 'Check again once the problem is fixed.' }],
    };
    gate.refusal = refusal;
    expect(await marketData.save(correct())).toEqual(refusal);
    expect(await marketData.save(initial({ instrumentKey: 'ABC' }))).toEqual(refusal);
    expect(await stored(persistence)).toEqual(before);
  });
});

// T4.5: acknowledgments and resolution precedence (D4 A35, A36, A47; AC-MARK-003).

const FRIDAY_CLOSE = '2026-10-09T20:00:00Z';

const assertUnavailable = (overrides: Partial<Extract<MarketDataSaveCommand, { intention: 'AssertUnavailable' }>> = {}): MarketDataSaveCommand => ({
  intention: 'AssertUnavailable',
  instrumentKey: 'DEF',
  tradingDate: '2026-10-12',
  reason: 'Halted, no close printed',
  expectedResolutionRevision: 'None',
  ...overrides,
});

describe('assert unavailable (AC-MARK-003)', () => {
  it('should append an Asserted acknowledgment with its reason and time, and no price, for DEF 2026-10-12, returning AcknowledgedUnavailable with Stale context and the new resolution revision', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial({ instrumentKey: 'DEF', tradingDate: '2026-10-09', price: '51.20' }));
    const result = await marketData.save(assertUnavailable());
    const version = { versionId: 'rev-0002', kind: 'Asserted', reason: 'Halted, no close printed', savedAt: TUESDAY_NOON };
    expect(result).toEqual({
      kind: 'Saved',
      key: { instrumentKey: 'DEF', tradingDate: '2026-10-12' },
      resolution: {
        kind: 'AcknowledgedUnavailable',
        acknowledgment: version,
        stale: { tradingDate: '2026-10-09', price: '51.2', revisionId: 'rev-0001', revisionNumber: 1, closeInstant: FRIDAY_CLOSE },
      },
      resolutionRevision: 1,
      classification: 'Asserted',
      acknowledgment: version,
      binding: { instrumentKey: 'DEF', tradingDate: '2026-10-12', expectedResolutionRevision: 'None' },
    });
    const { observations } = await stored(persistence);
    const record = observations.find((o) => o.tradingDate === '2026-10-12')!;
    expect(record.marks).toEqual([]);
    expect(record.acknowledgments).toEqual([version]);
    expect(record.effectiveAcknowledgmentId).toBe('rev-0002');
  });
});

describe('assert rejections', () => {
  it('should reject assert on a key with an effective Mark with MarkExists, and a blank or over-long reason', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial({ instrumentKey: 'DEF' }));
    const before = await stored(persistence);
    expect(await marketData.save(assertUnavailable({ expectedResolutionRevision: 1 }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'key', code: 'MarkExists' }],
    });
    expect(await marketData.save(assertUnavailable({ instrumentKey: 'ABC', reason: '   ' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'reason', code: 'ReasonRequired' }],
    });
    expect(await marketData.save(assertUnavailable({ instrumentKey: 'ABC', reason: 'x'.repeat(501) }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'reason', code: 'ReasonTooLong' }],
    });
    expect(await stored(persistence)).toEqual(before);
  });
});

describe('assert for a past session', () => {
  it('should accept assert for a past session, so a skipped day can be acknowledged', async () => {
    const { marketData, persistence } = await setup();
    const result = await marketData.save(assertUnavailable({ tradingDate: '2026-10-09' }));
    expect(result).toMatchObject({
      kind: 'Saved',
      key: { instrumentKey: 'DEF', tradingDate: '2026-10-09' },
      resolution: { kind: 'AcknowledgedUnavailable' },
      resolutionRevision: 1,
    });
    const { observations } = await stored(persistence);
    expect(observations).toEqual([expect.objectContaining({ tradingDate: '2026-10-09', effectiveAcknowledgmentId: 'rev-0001' })]);
  });
});

const withdraw = (overrides: Partial<Extract<MarketDataSaveCommand, { intention: 'WithdrawAcknowledgment' }>> = {}): MarketDataSaveCommand => ({
  intention: 'WithdrawAcknowledgment',
  instrumentKey: 'DEF',
  tradingDate: '2026-10-12',
  expectedResolutionRevision: 1,
  ...overrides,
});

describe('withdraw', () => {
  it('should append a Withdrawn version, return Missing, and keep the assertion in history', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial({ instrumentKey: 'DEF', tradingDate: '2026-10-09', price: '51.20' }));
    await marketData.save(assertUnavailable());
    const result = await marketData.save(withdraw({ reason: 'Close was printed after all' }));
    const withdrawn = { versionId: 'rev-0003', kind: 'Withdrawn', reason: 'Close was printed after all', savedAt: TUESDAY_NOON };
    expect(result).toEqual({
      kind: 'Saved',
      key: { instrumentKey: 'DEF', tradingDate: '2026-10-12' },
      resolution: {
        kind: 'Missing',
        stale: { tradingDate: '2026-10-09', price: '51.2', revisionId: 'rev-0001', revisionNumber: 1, closeInstant: FRIDAY_CLOSE },
      },
      resolutionRevision: 2,
      classification: 'Withdrawn',
      acknowledgment: withdrawn,
      binding: { instrumentKey: 'DEF', tradingDate: '2026-10-12', expectedResolutionRevision: 1 },
    });
    const { observations } = await stored(persistence);
    const record = observations.find((o) => o.tradingDate === '2026-10-12')!;
    expect(record.acknowledgments.map((a) => [a.versionId, a.kind])).toEqual([['rev-0002', 'Asserted'], ['rev-0003', 'Withdrawn']]);
    expect(record.effectiveAcknowledgmentId).toBe('rev-0003');
  });
});

describe('withdraw rejections', () => {
  it('should reject withdraw when no assertion is effective with NothingToWithdraw', async () => {
    const { marketData, persistence } = await setup();
    const nothing = { kind: 'Rejected', issues: [{ field: 'key', code: 'NothingToWithdraw' }] };
    // No record at all.
    expect(await marketData.save(withdraw({ expectedResolutionRevision: 'None' }))).toEqual(nothing);
    // An assertion that was already withdrawn.
    await marketData.save(assertUnavailable());
    await marketData.save(withdraw());
    const before = await stored(persistence);
    expect(await marketData.save(withdraw({ expectedResolutionRevision: 2 }))).toEqual(nothing);
    // A key with an effective Mark and no assertion.
    await marketData.save(initial({ instrumentKey: 'ABC' }));
    expect(await marketData.save(withdraw({ instrumentKey: 'ABC', expectedResolutionRevision: 1 }))).toEqual(nothing);
    expect((await stored(persistence)).observations).toHaveLength(before.observations.length + 1);
  });
});

describe('precedence', () => {
  it('should resolve Available when an exact Mark is saved after an acknowledgment, keeping the acknowledgment history', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(assertUnavailable({ instrumentKey: 'XYZ' }));
    const result = await marketData.save(initial({ expectedResolutionRevision: 1 }));
    expect(result).toMatchObject({
      kind: 'Saved',
      classification: 'InitialManual',
      resolution: { kind: 'Available', mark: { revisionId: 'rev-0002', price: '52' } },
      resolutionRevision: 2,
    });
    const { observations } = await stored(persistence);
    expect(observations[0]!.acknowledgments).toEqual([
      { versionId: 'rev-0001', kind: 'Asserted', reason: 'Halted, no close printed', savedAt: TUESDAY_NOON },
    ]);
    expect(observations[0]!.effectiveAcknowledgmentId).toBe('rev-0001');
  });
});

describe('no price for an acknowledged key', () => {
  it('should never return a price for an acknowledged key', async () => {
    const { marketData, persistence } = await setup();
    await marketData.save(initial({ instrumentKey: 'DEF', tradingDate: '2026-10-09', price: '51.20' }));
    const result = await marketData.save(assertUnavailable());
    if (result.kind !== 'Saved' || !('acknowledgment' in result)) throw new Error('not an acknowledgment save');
    expect(result.resolution.kind).toBe('AcknowledgedUnavailable');
    expect(result.resolution).not.toHaveProperty('mark');
    expect(result.resolution).not.toHaveProperty('price');
    expect(result.acknowledgment).not.toHaveProperty('price');
    const { observations } = await stored(persistence);
    const record = observations.find((o) => o.tradingDate === '2026-10-12')!;
    expect(record.marks).toEqual([]);
    expect(record.effectiveMarkId).toBeNull();
  });
});

describe('acknowledgment saves keep the shared save guarantees', () => {
  it('should return Conflict for an acknowledgment prepared against an old resolution revision, and RuntimeNotWritable when the gate refuses, writing nothing', async () => {
    const { marketData, persistence, gate } = await setup();
    await marketData.save(assertUnavailable());
    const before = await stored(persistence);
    expect(await marketData.save(assertUnavailable({ expectedResolutionRevision: 'None' }))).toMatchObject({
      kind: 'Conflict',
      resolutionRevision: 1,
      resolution: { kind: 'AcknowledgedUnavailable' },
    });
    expect(await marketData.save(withdraw({ expectedResolutionRevision: 7 }))).toMatchObject({ kind: 'Conflict', resolutionRevision: 1 });
    const refusal: RuntimeNotWritable = {
      kind: 'RuntimeNotWritable',
      runtimeReadiness: 'RecoveryOnly',
      failedChecks: [{ check: 'inventory', reason: 'InventoryInvalid' }],
      workspaceStatus: 'RecoveryOnly',
      safeActions: [{ action: 'Retry', explanation: 'Check again once the problem is fixed.' }],
    };
    gate.refusal = refusal;
    expect(await marketData.save(withdraw({ expectedResolutionRevision: 1 }))).toEqual(refusal);
    expect(await stored(persistence)).toEqual(before);
  });

  it('should reject an acknowledgment for a malformed symbol, a weekend, and a session not yet completed, as a Mark does', async () => {
    const { marketData, persistence } = await setup();
    const result = await marketData.save(assertUnavailable({ instrumentKey: 'bad key', tradingDate: '2026-10-10' }));
    expect(result).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'instrumentKey', code: 'InvalidInstrument' }, { field: 'tradingDate', code: 'NotASession' }],
    });
    expect(await marketData.save(assertUnavailable({ tradingDate: '2026-10-13' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'tradingDate', code: 'SessionNotCompleted' }],
    });
    expect((await stored(persistence)).observations).toEqual([]);
  });
});

describe('Stale context lookup bound (T4.5-B1)', () => {
  it('should look up Stale context within the Instrument own byInstrumentDate range, visiting no other Instrument records, when the Instrument has no earlier Mark', async () => {
    const { marketData, persistence } = await setup();
    for (const tradingDate of ['2026-10-07', '2026-10-08', '2026-10-09']) {
      await marketData.save(initial({ instrumentKey: 'AAA', tradingDate }));
    }
    const visited: unknown[] = [];
    const spying: typeof persistence = {
      ...persistence,
      readSnapshot: (stores, read) =>
        persistence.readSnapshot(stores, (tx) =>
          read({
            ...tx,
            findLastFromIndex: (store, index, range, accept) =>
              tx.findLastFromIndex(store, index, range, (r) => {
                visited.push(r['instrumentKey']);
                return accept(r);
              }),
          }),
        ),
    };
    const watched = createMarketData({ persistence: spying, ids: sequentialIds('spy'), clock: fixedClock(TUESDAY_NOON), sessionPolicy: nyseSessionPolicy });
    const result = await watched.save(assertUnavailable());
    expect(result.kind).toBe('Saved');
    expect(visited.filter((k) => k !== 'DEF')).toEqual([]);
  });
});

// T7.8: option contract keys and Marks (D7 P27, A115, A99 as amended by decision 77).
describe('option Marks (P27, A115)', () => {
  const AFTER_EXPIRY_NOON = '2026-11-24T16:00:00Z';
  const CONTRACT = 'XYZ261120C00055000';

  it('should record initial Manual Marks of 0 for XYZ261120C00055000 and for XYZ stock on 2026-11-20 and resolve both Available, and reject -0.01 with PriceNegative', async () => {
    const { marketData } = await setup(AFTER_EXPIRY_NOON);
    for (const instrumentKey of [CONTRACT, 'XYZ']) {
      expect(await marketData.save(initial({ instrumentKey, tradingDate: '2026-11-20', price: '0' }))).toMatchObject({
        kind: 'Saved',
        resolution: { kind: 'Available', mark: { price: '0' } },
      });
    }
    expect(await marketData.save(initial({ instrumentKey: CONTRACT, tradingDate: '2026-11-19', price: '-0.01' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'price', code: 'PriceNegative' }],
    });
  });

  it('should reject a Mark for that contract dated 2026-11-23 with AfterExpiration', async () => {
    const { marketData, persistence } = await setup(AFTER_EXPIRY_NOON);
    const before = await stored(persistence);
    expect(await marketData.save(initial({ instrumentKey: CONTRACT, tradingDate: '2026-11-23', price: '0' }))).toEqual({
      kind: 'Rejected',
      issues: [{ field: 'tradingDate', code: 'AfterExpiration' }],
    });
    expect(await stored(persistence)).toEqual(before);
  });
});

// T8P.8: ReadSeries (D08P A210, AC-MARK-004). Tuesday noon: the last completed session is Monday 2026-10-12.
describe('ReadSeries (A210, AC-MARK-004)', () => {
  const current = { kind: 'Current' as const, asOf: TUESDAY_NOON };
  const seriesOf = async (marketData: Awaited<ReturnType<typeof setup>>['marketData'], from: string, to: string, instrumentKey = 'MNO') => {
    const result = await marketData.query({ kind: 'ReadSeries', context: current, instrumentKey, from, to });
    if (result.kind !== 'Series') throw new Error(`expected a series, got ${result.kind}`);
    return result.points;
  };

  it('should return each completed session from the earliest exposure to the end date with the Available Mark, a Missing gap or an Acknowledged gap', async () => {
    const { marketData } = await setup();
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-07', price: '10.50' }));
    await marketData.save({ intention: 'AssertUnavailable', instrumentKey: 'MNO', tradingDate: '2026-10-09', reason: 'no quote', expectedResolutionRevision: 'None' });
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11' }));
    const points = await seriesOf(marketData, '2026-10-07', '2026-10-12');
    expect(points.map((p) => [p.tradingDate, p.kind])).toEqual([
      ['2026-10-07', 'Available'],
      ['2026-10-08', 'Missing'],
      ['2026-10-09', 'AcknowledgedUnavailable'],
      ['2026-10-12', 'Available'],
    ]);
    expect(points[0]).toEqual({ kind: 'Available', tradingDate: '2026-10-07', closeInstant: '2026-10-07T20:00:00Z', price: '10.5', revisionNumber: 1, resolutionRevision: 1, source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON });
    expect(points[1]).toEqual({ kind: 'Missing', tradingDate: '2026-10-08', closeInstant: '2026-10-08T20:00:00Z' });
    expect(points[2]).toMatchObject({ kind: 'AcknowledgedUnavailable', acknowledgment: { kind: 'Asserted', reason: 'no quote' } });
    expect(points[3]).toMatchObject({ kind: 'Available', price: '11', closeInstant: '2026-10-12T20:00:00Z' });
    const session = await marketData.openReadSession(current);
    expect(await session.series('MNO', '2026-10-07', '2026-10-12')).toEqual(points);
  });

  it('should end at the last completed session, return nothing after the end date, and never carry a value forward', async () => {
    const { marketData } = await setup();
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-08', price: '10' }));
    // Tuesday's session is not completed at noon: asking through Friday 2026-10-16 still ends Monday.
    const through = await seriesOf(marketData, '2026-10-08', '2026-10-16');
    expect(through.map((p) => [p.tradingDate, p.kind])).toEqual([
      ['2026-10-08', 'Available'],
      ['2026-10-09', 'Missing'],
      ['2026-10-12', 'Missing'],
    ]);
    // The gaps after an Available Mark carry no price and no revision.
    expect(through.slice(1).every((p) => !('price' in p) && !('revisionNumber' in p))).toBe(true);
    // An end date before the last session ends there; a range wholly after it, or reversed, is empty.
    expect((await seriesOf(marketData, '2026-10-08', '2026-10-09')).map((p) => p.tradingDate)).toEqual(['2026-10-08', '2026-10-09']);
    expect(await seriesOf(marketData, '2026-10-13', '2026-10-16')).toEqual([]);
    expect(await seriesOf(marketData, '2026-10-09', '2026-10-08')).toEqual([]);
    // From a weekend the first session after it starts the series.
    expect((await seriesOf(marketData, '2026-10-10', '2026-10-12')).map((p) => p.tradingDate)).toEqual(['2026-10-12']);
  });

  it("should give a corrected Mark's effective revision only", async () => {
    const { marketData } = await setup();
    // 2026-10-08 is a scanned session; 2026-10-12 is the session's own date, read as a frame.
    for (const tradingDate of ['2026-10-08', '2026-10-12']) {
      await marketData.save(initial({ instrumentKey: 'MNO', tradingDate, price: '10' }));
      await marketData.save(correct({ instrumentKey: 'MNO', tradingDate, price: '10.25', expectedResolutionRevision: 1 }));
      await marketData.save(correct({ instrumentKey: 'MNO', tradingDate, price: '10.75', reason: 'Typo again', expectedResolutionRevision: 2 }));
    }
    const points = await seriesOf(marketData, '2026-10-08', '2026-10-12');
    expect(points.map((p) => [p.tradingDate, p.kind])).toEqual([
      ['2026-10-08', 'Available'],
      ['2026-10-09', 'Missing'],
      ['2026-10-12', 'Available'],
    ]);
    expect(points[0]).toMatchObject({ price: '10.75', revisionNumber: 3 });
    expect(points[2]).toMatchObject({ price: '10.75', revisionNumber: 3 });
    // One point per session: the superseded revisions never appear.
    expect(points).toHaveLength(3);
  });

  it("should give an Available series point the stored record's resolution revision", async () => {
    const { marketData } = await setup();
    // 2026-10-08 is a scanned session; 2026-10-12 is the session's own date, read as a frame.
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-08', price: '10' }));
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11' }));
    await marketData.save(correct({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11.5', expectedResolutionRevision: 1 }));
    const points = await seriesOf(marketData, '2026-10-08', '2026-10-12');
    expect(points[0]).toMatchObject({ kind: 'Available', resolutionRevision: 1 });
    expect(points[2]).toMatchObject({ kind: 'Available', resolutionRevision: 2 });
  });

  it('should give a Mark saved over an acknowledgment its resolution revision (2), not its revision number (1)', async () => {
    const { marketData } = await setup();
    for (const tradingDate of ['2026-10-08', '2026-10-12']) {
      await marketData.save({ intention: 'AssertUnavailable', instrumentKey: 'MNO', tradingDate, reason: 'no quote', expectedResolutionRevision: 'None' });
      await marketData.save(initial({ instrumentKey: 'MNO', tradingDate, price: '10', expectedResolutionRevision: 1 }));
    }
    const points = await seriesOf(marketData, '2026-10-08', '2026-10-12');
    expect(points[0]).toMatchObject({ kind: 'Available', revisionNumber: 1, resolutionRevision: 2 });
    expect(points[2]).toMatchObject({ kind: 'Available', revisionNumber: 1, resolutionRevision: 2 });
  });

  it('should give the series on the first covered session without a previous session', async () => {
    const { marketData } = await setup();
    // 2024-01-02 is the first covered session: it has no previous session, so no frame is framed for it.
    const first = { kind: 'Historical' as const, tradingDate: '2024-01-02' };
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2024-01-02', price: '9' }));
    const session = await marketData.openReadSession(first);
    expect(await session.series('MNO', '2024-01-02', '2024-01-05')).toEqual([{ kind: 'Available', tradingDate: '2024-01-02', closeInstant: '2024-01-02T21:00:00Z', price: '9', revisionNumber: 1, resolutionRevision: 1, source: 'Manual', observedAt: TUESDAY_NOON, savedAt: TUESDAY_NOON }]);
    const missing = await marketData.openReadSession(first);
    expect(await missing.series('NONE', '2024-01-02', '2024-01-02')).toEqual([{ kind: 'Missing', tradingDate: '2024-01-02', closeInstant: '2024-01-02T21:00:00Z' }]);
  });

  it("should read a series's history and its final point in one snapshot", async () => {
    const { marketData } = await setup();
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-07', price: '10' }));
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11' }));
    const session = await marketData.openReadSession(current);
    const { result, requests } = await countRequests(() => session.series('MNO', '2026-10-07', '2026-10-12'), { transactions: true });
    expect(result.map((p) => p.kind)).toEqual(['Available', 'Missing', 'Missing', 'Available']);
    // The scan of the history and the read of the session's date are asked in one run, so they are one read snapshot.
    expect(requests.filter((r) => r.on === 'transaction')).toHaveLength(1);
  });

  it("should reject a series once, with no unhandled rejection, when its snapshot read fails", async () => {
    const { marketData, persistence } = await setup();
    const session = await marketData.openReadSession(current);
    const unhandled: unknown[] = [];
    const listen = (reason: unknown) => void unhandled.push(reason);
    process.on('unhandledRejection', listen);
    const failure = new Error('snapshot read failed');
    const read = vi.spyOn(persistence, 'readSnapshot').mockRejectedValue(failure);
    try {
      // Both of the series's reads come from the one batch that fails.
      await expect(session.series('MNO', '2026-10-07', '2026-10-12')).rejects.toBe(failure);
      // An unhandled rejection is reported after the microtasks and a macrotask have run.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);
    } finally {
      read.mockRestore();
      process.off('unhandledRejection', listen);
    }
  });

  it("should read an Instrument's stored Marks once per read session, sharing the gaps scan with the Detail's frames", async () => {
    const { marketData } = await setup();
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-07', price: '10' }));
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11' }));
    const opened = { instrumentKey: 'MNO', earliestExposure: '2026-10-07T14:00:00Z' };
    // A scan is one range read of an Instrument's history; a date's frames are one range read of the date.
    const scans = (all: { on: string; method: string }[]) => all.filter((r) => r.on === 'index' && r.method === 'getAll');
    const dayReads = (all: { on: string; store: string; method: string }[]) => all.filter((r) => r.on === 'store' && r.store === 'observations' && r.method === 'getAll');
    const detail = await marketData.openReadSession(current);
    const baseline = await countRequests(async () => [await detail.frames(['MNO']), await detail.gaps([opened])]);
    expect(scans(baseline.requests)).toHaveLength(1);
    expect(dayReads(baseline.requests)).toHaveLength(1);

    const session = await marketData.openReadSession(current);
    const { result, requests } = await countRequests(async () => [
      await session.frames(['MNO']),
      await session.gaps([opened]),
      await session.series('MNO', '2026-10-07', '2026-10-12'),
      await session.series('MNO', '2026-10-08', '2026-10-12'),
    ]);
    // The same requests as the Detail's frames and gaps alone: the series added none.
    expect(requests).toEqual(baseline.requests);
    expect(result[2]).toHaveLength(4);
    expect(result[3]).toHaveLength(3);
    // A series asked first is scanned once too, and the gaps that follow reuse its scan.
    const first = await marketData.openReadSession(current);
    const reversed = await countRequests(async () => [await first.series('MNO', '2026-10-07', '2026-10-12'), await first.gaps([opened])]);
    expect(scans(reversed.requests)).toHaveLength(1);
    expect(reversed.result[1]).toEqual([{ instrumentKey: 'MNO', missing: ['2026-10-08', '2026-10-09'], acknowledged: [], revisions: { '2026-10-08': 'None', '2026-10-09': 'None' }, acknowledgments: {}, closes: { '2026-10-08': '2026-10-08T20:00:00Z', '2026-10-09': '2026-10-09T20:00:00Z' } }]);
  });
});

// Revision 93: a series point carries the effective revision's provenance, read with the point and no more.
describe('ReadSeries: Mark provenance (revision 93)', () => {
  it("should give each Available point its Mark's source, saved time and correction reason", async () => {
    const { marketData } = await setup();
    const current = { kind: 'Current' as const, asOf: TUESDAY_NOON };
    // 2026-10-08 keeps its first Mark; 2026-10-12 (the session's own date, read as a frame) is corrected.
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-08', price: '10' }));
    await marketData.save(initial({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11' }));
    await marketData.save(correct({ instrumentKey: 'MNO', tradingDate: '2026-10-12', price: '11.25', reason: 'Typo', expectedResolutionRevision: 1 }));
    const result = await marketData.query({ kind: 'ReadSeries', context: current, instrumentKey: 'MNO', from: '2026-10-08', to: '2026-10-12' });
    if (result.kind !== 'Series') throw new Error(`expected a series, got ${result.kind}`);
    const [scanned, gap, frame] = result.points;
    expect(scanned).toMatchObject({ kind: 'Available', source: 'Manual', savedAt: expect.stringMatching(/^20/) as unknown });
    expect(scanned).not.toHaveProperty('reason');
    expect(frame).toMatchObject({ kind: 'Available', revisionNumber: 2, source: 'Manual', savedAt: expect.stringMatching(/^20/) as unknown, reason: 'Typo' });
    // A gap carries no provenance.
    expect(gap).not.toHaveProperty('source');
  });
});
