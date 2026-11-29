import { describe, expect, it } from 'vitest';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { recordSourceOf } from '../../../tests/support/record-source.ts';
import { applyProviderEvidence, type ProviderEvidenceInput } from './provider-evidence.ts';
import { resolve, type ObservationRecord } from './records.ts';
import { validateSection } from './section.ts';
import type { ProviderObservation } from './provider/port.ts';

// T11.9: provider evidence, precedence and the closing stamp (D11 A330, A332, A335; AC-MARK-002, AC-MARK-003).

const PROVIDER = 'marketdata-app';
// Monday 2026-10-12: the close is 16:00 ET (20:00Z) and the session completes 30 minutes later.
const DATE = '2026-10-12';
const CLOSE = '2026-10-12T20:00:00Z';
const AFTER_COMPLETION = '2026-10-12T21:00:00Z';
const OPTION = 'XYZ261120C00055000';

let counter = 0;
const newId = () => `id-${++counter}`;

const bar = (instrumentKey: string, close = '52', extra: Partial<Extract<ProviderObservation, { kind: 'DailyBar' }>> = {}): ProviderObservation => ({
  kind: 'DailyBar',
  instrumentKey,
  tradingDate: DATE,
  open: '50',
  high: '53',
  low: '49',
  close,
  ...extra,
});

const quote = (instrumentKey: string, price: string, observedAt: string): ProviderObservation => ({ kind: 'Quote', instrumentKey, tradingDate: DATE, price, observedAt });

function apply(instrumentKey: string, record: ObservationRecord | undefined, observations: readonly ProviderObservation[], now = AFTER_COMPLETION) {
  const input: ProviderEvidenceInput = { key: { instrumentKey, tradingDate: DATE }, record, observations, providerId: PROVIDER, sessionPolicy: nyseSessionPolicy, now, newId };
  return applyProviderEvidence(input);
}

const sessionPolicyMeta = { key: 'sessionPolicy', policy: nyseSessionPolicy.identity };
async function issuesOf(record: ObservationRecord | undefined) {
  if (!record) return [];
  return (await validateSection(recordSourceOf({ meta: [sessionPolicyMeta], observations: [record] }), nyseSessionPolicy)).issues;
}

describe('provider evidence', () => {
  it('should seed an empty key provider Mark from a Bar close, with intention ProviderInitial and the session close instant as observedAt', async () => {
    const { record, changed, diagnostics } = apply('XYZ', undefined, [bar('XYZ', '52.50')]);
    expect(changed).toBe(true);
    expect(diagnostics).toEqual([]);
    expect(record?.marks).toHaveLength(1);
    expect(record?.marks[0]).toMatchObject({ revisionNumber: 1, price: '52.5', source: { provider: PROVIDER }, intention: 'ProviderInitial', observedAt: CLOSE, savedAt: AFTER_COMPLETION });
    expect(record?.effectiveMarkId).toBe(record?.marks[0]?.revisionId);
    expect(record?.resolutionRevision).toBe(1);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should seed an empty option key from its closing quote, with the quote updated stamp as observedAt', async () => {
    const stamp = '2026-10-12T20:04:30Z';
    const { record, changed } = apply(OPTION, undefined, [quote(OPTION, '1.250', stamp)]);
    expect(changed).toBe(true);
    expect(record?.marks).toHaveLength(1);
    expect(record?.marks[0]).toMatchObject({ revisionNumber: 1, price: '1.25', source: { provider: PROVIDER }, intention: 'ProviderInitial', observedAt: stamp });
    expect(record?.bars).toEqual([]);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should append nothing for an identical provider price', () => {
    const first = apply('XYZ', undefined, [bar('XYZ', '52.5')]).record;
    const again = apply('XYZ', first, [bar('XYZ', '52.500')], '2026-10-13T14:00:00Z');
    expect(again.changed).toBe(false);
    expect(again.record).toBe(first);
    expect(again.record?.marks).toHaveLength(1);
  });

  it('should append a ProviderRefresh revision for a changed provider price on a provider-sourced key', async () => {
    const first = apply('XYZ', undefined, [bar('XYZ', '52')]).record;
    const later = '2026-10-13T14:00:00Z';
    const { record, changed } = apply('XYZ', first, [bar('XYZ', '52.75')], later);
    expect(changed).toBe(true);
    expect(record?.marks).toHaveLength(2);
    expect(record?.marks[0]).toEqual(first?.marks[0]);
    expect(record?.marks[1]).toMatchObject({ revisionNumber: 2, price: '52.75', source: { provider: PROVIDER }, intention: 'ProviderRefresh', supersedes: first?.marks[0]?.revisionId, observedAt: CLOSE, savedAt: later });
    expect(record?.effectiveMarkId).toBe(record?.marks[1]?.revisionId);
    expect(record?.resolutionRevision).toBe(2);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should leave a Manual key Mark untouched and still store or refresh its Bar', async () => {
    const manual: ObservationRecord = {
      instrumentKey: 'XYZ',
      tradingDate: DATE,
      resolutionRevision: 1,
      marks: [{ revisionId: 'm-1', revisionNumber: 1, price: '51', source: 'Manual', intention: 'InitialManual', observedAt: '2026-10-12T20:40:00Z', savedAt: '2026-10-12T20:40:00Z' }],
      effectiveMarkId: 'm-1',
      bars: [],
      effectiveBarId: null,
      acknowledgments: [],
      effectiveAcknowledgmentId: null,
    };
    const { record, changed } = apply('XYZ', manual, [bar('XYZ', '52')]);
    expect(changed).toBe(true);
    expect(record?.marks).toEqual(manual.marks);
    expect(record?.effectiveMarkId).toBe('m-1');
    expect(record?.bars).toHaveLength(1);
    expect(record?.bars[0]).toMatchObject({ revisionNumber: 1, open: '50', high: '53', low: '49', close: '52', source: { provider: PROVIDER }, observedAt: CLOSE, savedAt: AFTER_COMPLETION });
    expect(record?.effectiveBarId).toBe(record?.bars[0]?.revisionId);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should refresh a changed Bar on a Manual key and leave its Mark untouched', async () => {
    const manual: ObservationRecord = {
      instrumentKey: 'XYZ',
      tradingDate: DATE,
      resolutionRevision: 2,
      marks: [{ revisionId: 'm-1', revisionNumber: 1, price: '51', source: 'Manual', intention: 'InitialManual', observedAt: '2026-10-12T20:40:00Z', savedAt: '2026-10-12T20:40:00Z' }],
      effectiveMarkId: 'm-1',
      bars: [{ revisionId: 'b-1', revisionNumber: 1, open: '50', high: '53', low: '49', close: '52', source: { provider: PROVIDER }, observedAt: CLOSE, savedAt: AFTER_COMPLETION }],
      effectiveBarId: 'b-1',
      acknowledgments: [],
      effectiveAcknowledgmentId: null,
    };
    const later = '2026-10-13T15:00:00Z';
    const { record, changed } = apply('XYZ', manual, [bar('XYZ', '52.75', { high: '54' })], later);
    expect(changed).toBe(true);
    expect(record?.marks).toEqual(manual.marks);
    expect(record?.effectiveMarkId).toBe('m-1');
    expect(record?.bars).toHaveLength(2);
    expect(record?.bars[0]).toEqual(manual.bars[0]);
    expect(record?.bars[1]).toMatchObject({ revisionNumber: 2, high: '54', close: '52.75', supersedes: 'b-1', observedAt: CLOSE, savedAt: later });
    expect(record?.effectiveBarId).toBe(record?.bars[1]?.revisionId);
    expect(record?.resolutionRevision).toBe(3);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should store a Bar as its own chain, an unchanged Bar adding nothing and a changed one appending', async () => {
    const first = apply('XYZ', undefined, [bar('XYZ', '52')]).record;
    const same = apply('XYZ', first, [bar('XYZ', '52.0', { high: '53.00' })], '2026-10-13T14:00:00Z');
    expect(same.changed).toBe(false);
    expect(same.record).toBe(first);
    // Only the high changed: the Bar chain appends and the Mark chain, whose price is the close, stays.
    const later = '2026-10-13T15:00:00Z';
    const { record, changed } = apply('XYZ', first, [bar('XYZ', '52', { high: '54' })], later);
    expect(changed).toBe(true);
    expect(record?.marks).toEqual(first?.marks);
    expect(record?.bars).toHaveLength(2);
    expect(record?.bars[0]).toEqual(first?.bars[0]);
    expect(record?.bars[1]).toMatchObject({ revisionNumber: 2, high: '54', supersedes: first?.bars[0]?.revisionId, observedAt: CLOSE, savedAt: later });
    expect(record?.effectiveBarId).toBe(record?.bars[1]?.revisionId);
    expect(record?.resolutionRevision).toBe(2);
    expect(await issuesOf(record)).toEqual([]);
  });

  it('should save nothing for an observation stamped before its session close', () => {
    const early = apply(OPTION, undefined, [quote(OPTION, '1.25', '2026-10-12T19:59:59Z')]);
    expect(early.changed).toBe(false);
    expect(early.record).toBeUndefined();
    expect(early.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: OPTION, tradingDate: DATE }]);
    // A candle fetched before its session completed (close plus the 30 minute buffer) is partial: nothing is saved.
    const partial = apply('XYZ', undefined, [bar('XYZ', '52')], '2026-10-12T20:10:00Z');
    expect(partial.changed).toBe(false);
    expect(partial.record).toBeUndefined();
    expect(partial.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: 'XYZ', tradingDate: DATE }]);
    // A quote stamped exactly at the close counts.
    expect(apply(OPTION, undefined, [quote(OPTION, '1.25', CLOSE)]).changed).toBe(true);
  });

  it('should accept a Bar exactly at its session completion and refuse it one moment before', () => {
    const before = apply('XYZ', undefined, [bar('XYZ', '52')], '2026-10-12T20:29:59Z');
    expect(before.changed).toBe(false);
    expect(before.record).toBeUndefined();
    expect(before.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: 'XYZ', tradingDate: DATE }]);
    const exact = apply('XYZ', undefined, [bar('XYZ', '52')], '2026-10-12T20:30:00Z');
    expect(exact.changed).toBe(true);
    expect(exact.diagnostics).toEqual([]);
    expect(exact.record?.bars).toHaveLength(1);
    expect(exact.record?.marks[0]).toMatchObject({ price: '52', savedAt: '2026-10-12T20:30:00Z' });
  });

  it('should save a provider Mark on an acknowledged key, which then resolves Available with the acknowledgment kept in history', async () => {
    const acknowledged: ObservationRecord = {
      instrumentKey: 'XYZ',
      tradingDate: DATE,
      resolutionRevision: 1,
      marks: [],
      effectiveMarkId: null,
      bars: [],
      effectiveBarId: null,
      acknowledgments: [{ versionId: 'a-1', kind: 'Asserted', reason: 'no quote', savedAt: '2026-10-12T20:40:00Z' }],
      effectiveAcknowledgmentId: 'a-1',
    };
    expect(resolve(acknowledged).kind).toBe('AcknowledgedUnavailable');
    const { record, changed } = apply('XYZ', acknowledged, [bar('XYZ', '52')]);
    expect(changed).toBe(true);
    expect(resolve(record)).toMatchObject({ kind: 'Available', mark: { price: '52', source: { provider: PROVIDER } } });
    expect(record?.acknowledgments).toEqual(acknowledged.acknowledgments);
    expect(record?.effectiveAcknowledgmentId).toBe('a-1');
    expect(await issuesOf(record)).toEqual([]);
  });

  it.each([
    ['a negative Bar close', bar('XYZ', '-1')],
    ['a Bar close that is not finite', bar('XYZ', 'Infinity')],
    ['a Bar with its low above its high', bar('XYZ', '52', { low: '54', high: '53' })],
    ['a Bar with its close above its high', bar('XYZ', '55')],
    ['a Bar with its open below its low', bar('XYZ', '52', { open: '48' })],
    ['a negative quote price', quote('XYZ', '-0.5', CLOSE)],
    ['a quote price that is not a number', quote('XYZ', 'NaN', CLOSE)],
  ])('should refuse %s as a diagnostic, with nothing saved', (_name, observation) => {
    const result = apply('XYZ', undefined, [observation]);
    expect(result.changed).toBe(false);
    expect(result.record).toBeUndefined();
    expect(result.diagnostics).toEqual([{ kind: 'NoQuote', instrumentKey: 'XYZ', tradingDate: DATE }]);
  });

  it('should save a valid observation beside a refused one, storing Bar prices as normalized decimals', async () => {
    const { record, diagnostics } = apply('XYZ', undefined, [bar('XYZ', '-1'), bar('XYZ', '52.50', { open: '50.0', high: '53.00', low: '49.000' })]);
    expect(diagnostics).toHaveLength(1);
    expect(record?.bars[0]).toMatchObject({ open: '50', high: '53', low: '49', close: '52.5' });
    expect(record?.marks[0]?.price).toBe('52.5');
    expect(await issuesOf(record)).toEqual([]);
  });
});
