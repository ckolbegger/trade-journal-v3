import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nyseSessionPolicy, type SessionPolicy } from '../../domain/session-policy/index.ts';
import type { ExportBatch } from '../../persistence/export-snapshot.ts';
import { recordSourceOf } from '../../../tests/support/record-source.ts';
import { exportSnapshot } from './export.ts';
import { applyPreparedRestore, measureCandidateSection, prepareRestore, type RestoreLine } from './restore.ts';

// W7's stores, as stored.
const dump = JSON.parse(readFileSync('tests/fixtures/workspace-v7/dump.json', 'utf8')) as {
  databases: Record<string, { stores: Record<string, { records: Record<string, unknown>[] }> }>;
};
const stores = dump.databases['tj-ws-fx-0013']!.stores;

// A7's observation records: W7's through T8.2's exporter (A7's committed fixture is T8.17's).
const exported = (): Record<string, unknown>[] => {
  const batch: ExportBatch = { store: 'observations', records: stores['observations']!.records };
  // Restore parses each record after the migration chain, so these carry the schema 8 fields that step adds.
  return (structuredClone(exportSnapshot(batch)!.records) as Record<string, unknown>[]).map((record) => ({ ...record, bars: [], effectiveBarId: null }));
};
const linesOf = (records: readonly unknown[]): RestoreLine[] => records.map((record, i) => ({ line: i + 3, record }));
// Validation is not exercised here (D4's cases prove it), so the policy is a stub.
const preparation = prepareRestore({ policy: {} as SessionPolicy });

describe('record parsing at schema 7 (P31)', () => {
  it('should accept every A7 record of its module and reject an extra field, a missing field, and a price that is a number rather than a decimal string as MalformedRecord naming the line and path', () => {
    const records = exported();
    expect(records.length).toBeGreaterThan(0);
    expect(preparation.parse('observations', linesOf(records))).toEqual({ kind: 'Parsed', records });

    const extra = exported();
    extra[2]!['revision'] = 25;
    expect(preparation.parse('observations', linesOf(extra))).toEqual({ kind: 'Rejected', issues: [{ code: 'MalformedRecord', line: 5, store: 'observations', path: 'revision' }] });

    const missing = exported();
    delete missing[0]!['resolutionRevision'];
    expect(preparation.parse('observations', linesOf(missing))).toEqual({ kind: 'Rejected', issues: [{ code: 'MalformedRecord', line: 3, store: 'observations', path: 'resolutionRevision' }] });

    const priced = exported();
    const at = priced.findIndex((r) => (r['marks'] as unknown[]).length > 0);
    (priced[at]!['marks'] as Record<string, unknown>[])[0]!['price'] = 50.8;
    expect(preparation.parse('observations', linesOf(priced))).toEqual({ kind: 'Rejected', issues: [{ code: 'MalformedRecord', line: at + 3, store: 'observations', path: 'marks.0.price' }] });
  });
});

describe('record parsing of instant formats (T8.6-B3)', () => {
  it('should report a malformed record for a Mark or acknowledgment with an unreadable time', () => {
    const records = exported();
    const markAt = records.findIndex((r) => (r['marks'] as unknown[]).length > 0);
    const mark = (records[markAt]!['marks'] as Record<string, unknown>[])[0]!;
    mark['savedAt'] = 'not-a-time';
    mark['observedAt'] = '2026-13-45';
    mark['correctionFootprint'] = {
      key: { instrumentKey: 'ABC', tradingDate: '2026-01-02' },
      effectDate: '2026-01-02',
      savedAt: 'later',
      domains: ['Valuation'],
      replayInterval: { from: '2026-01-02', to: '2026-01-03' },
    };
    const ackAt = markAt === 0 ? 1 : 0;
    records[ackAt]!['acknowledgments'] = [{ versionId: 'ack-1', kind: 'Asserted', savedAt: 'yesterday' }];
    records[ackAt]!['effectiveAcknowledgmentId'] = 'ack-1';
    const issue = (line: number, path: string) => ({ code: 'MalformedRecord', line, store: 'observations', path });
    const result = preparation.parse('observations', linesOf(records));
    expect(result.kind).toBe('Rejected');
    const issues = result.kind === 'Rejected' ? result.issues : [];
    expect(issues).toHaveLength(4);
    expect(issues).toEqual(
      expect.arrayContaining([
        issue(markAt + 3, 'marks.0.savedAt'),
        issue(markAt + 3, 'marks.0.observedAt'),
        issue(markAt + 3, 'marks.0.correctionFootprint.savedAt'),
        issue(ackAt + 3, 'acknowledgments.0.savedAt'),
      ]),
    );
  });
});

describe('record parsing of provider Marks (T11.6-B1, A335)', () => {
  const markLine = (revisionId: string, revisionNumber: number, extra: Record<string, unknown>) => ({
    revisionId,
    revisionNumber,
    price: '52',
    source: 'Manual',
    intention: 'InitialManual',
    observedAt: '2026-10-12T20:00:00Z',
    savedAt: '2026-10-12T20:00:00Z',
    ...extra,
  });
  const observationOf = (instrumentKey: string, marks: unknown[]) => ({
    instrumentKey,
    tradingDate: '2026-10-12',
    resolutionRevision: 1,
    marks,
    effectiveMarkId: (marks.at(-1) as { revisionId: string }).revisionId,
    bars: [],
    effectiveBarId: null,
    acknowledgments: [],
    effectiveAcknowledgmentId: null,
  });

  it('should accept a provider Mark revision and a ManualOverride revision in a restore candidate', () => {
    const records = [
      observationOf('AAA', [
        markLine('a-1', 1, { source: { provider: 'marketdata' }, intention: 'ProviderInitial' }),
        markLine('a-2', 2, { source: { provider: 'marketdata' }, intention: 'ProviderRefresh', supersedes: 'a-1' }),
        markLine('a-3', 3, { intention: 'ManualOverride', supersedes: 'a-2' }),
      ]),
    ];
    expect(preparation.parse('observations', linesOf(records))).toEqual({ kind: 'Parsed', records });
  });

  it('should reject a provider intention with a Manual source in a restore candidate, as section validation does', async () => {
    const records = [observationOf('BAD1', [markLine('b-1', 1, { intention: 'ProviderInitial' })])];
    const parsed = preparation.parse('observations', linesOf(records));
    expect(parsed.kind).toBe('Parsed');
    const candidate = prepareRestore({ policy: nyseSessionPolicy });
    const result = await candidate.validate(recordSourceOf({ meta: [{ key: 'sessionPolicy', policy: nyseSessionPolicy.identity }], observations: records }));
    expect(result.issues).toEqual([{ code: 'IntentionSourceMismatch', instrumentKey: 'BAD1', tradingDate: '2026-10-12', revisionId: 'b-1' }]);
  });
});

describe('configuration revision chain (T11.14-B1)', () => {
  const revision = (revisionId: string, revisionNumber: number) => ({ revisionId, revisionNumber, providerId: 'marketdata', enabled: true, savedAt: '2026-10-12T20:00:00Z' });
  const issuesOf = async (providerConfig: unknown[]) =>
    (await prepareRestore({ policy: nyseSessionPolicy }).validate(recordSourceOf({ meta: [{ key: 'sessionPolicy', policy: nyseSessionPolicy.identity }], observations: [], providerConfig: providerConfig as Record<string, unknown>[] }))).issues;

  it('should reject a candidate whose configuration revisions are not numbered one to n', async () => {
    expect(await issuesOf([revision('c-1', 1), revision('c-2', 2), revision('c-3', 3)])).toEqual([]);
    // A chain not starting at 1: a lone revision numbered 100.
    expect(await issuesOf([revision('c-100', 100)])).toEqual([{ code: 'ConfigurationChainBroken', revisionId: 'c-100', field: 'revisionNumber' }]);
    // A gap and a duplicate number.
    expect(await issuesOf([revision('c-1', 1), revision('c-3', 3)])).toEqual([{ code: 'ConfigurationChainBroken', revisionId: 'c-3', field: 'revisionNumber' }]);
    expect(await issuesOf([revision('c-1', 1), revision('c-2', 1)])).toEqual([{ code: 'ConfigurationChainBroken', revisionId: 'c-2', field: 'revisionNumber' }]);
    // A duplicate revision id.
    expect(await issuesOf([revision('c-1', 1), revision('c-1', 2)])).toEqual([{ code: 'ConfigurationChainBroken', revisionId: 'c-1', field: 'revisionId' }]);
  });
});

describe('applyPreparedRestore recheck (A135)', () => {
  it('should accept a candidate section whose counts and digest equal those recorded in the candidate meta, and return CandidateChanged naming observations when one observation was removed from the candidate after preparation', async () => {
    const candidate = () => ({ observations: exported() });
    const recorded = await measureCandidateSection(recordSourceOf(candidate()));
    expect(recorded.counts).toEqual({ observations: stores['observations']!.records.length, providerConfig: 0 });
    // The same records read in other batch sizes give the same digest.
    expect(await measureCandidateSection(recordSourceOf(candidate(), 3))).toEqual(recorded);
    expect(await applyPreparedRestore(recordSourceOf(candidate()), recorded)).toEqual({ kind: 'Accepted' });

    const removed = candidate();
    removed.observations = removed.observations.slice(1);
    expect(await applyPreparedRestore(recordSourceOf(removed), recorded)).toEqual({ kind: 'CandidateChanged', store: 'observations' });
    // A changed field with the same count is caught by the digest.
    const edited = candidate();
    edited.observations[0]!['resolutionRevision'] = 99;
    expect(await applyPreparedRestore(recordSourceOf(edited), recorded)).toEqual({ kind: 'CandidateChanged', store: 'observations' });
  });
});
