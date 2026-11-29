import { describe, expect, it } from 'vitest';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import { recordSourceOf } from '../../../tests/support/record-source.ts';
import { validateSection } from './index.ts';
import type { AcknowledgmentVersion, BarRevision, MarkRevision, ObservationRecord } from './records.ts';

// T4.13: the Market Data section validator (D4 A36, A37, A38).

const footprint = (instrumentKey: string, tradingDate: string) => ({
  key: { instrumentKey, tradingDate },
  effectDate: tradingDate,
  savedAt: '2026-10-13T16:00:00Z',
  domains: ['Valuation', 'ConditionStatus', 'Replay'] as const,
  replayInterval: { from: tradingDate, to: tradingDate },
});

function mark(revisionId: string, revisionNumber: number, price: string, extra: Partial<MarkRevision> = {}): MarkRevision {
  return { revisionId, revisionNumber, price, source: 'Manual', intention: 'InitialManual', observedAt: '2026-10-12T21:00:00Z', savedAt: '2026-10-12T21:00:00Z', ...extra };
}

function correction(revisionId: string, revisionNumber: number, price: string, supersedes: string, instrumentKey: string, tradingDate: string, extra: Partial<MarkRevision> = {}): MarkRevision {
  return mark(revisionId, revisionNumber, price, { intention: 'Correction', reason: 'Typo', supersedes, correctionFootprint: footprint(instrumentKey, tradingDate), ...extra });
}

function withoutFootprint(revision: MarkRevision): MarkRevision {
  const { correctionFootprint, ...rest } = revision;
  void correctionFootprint;
  return rest;
}

function acknowledgment(versionId: string, kind: 'Asserted' | 'Withdrawn', savedAt = '2026-10-12T21:30:00Z'): AcknowledgmentVersion {
  return { versionId, kind, reason: 'No quote', savedAt };
}

function record(instrumentKey: string, tradingDate: string, parts: Partial<ObservationRecord>): ObservationRecord {
  return { instrumentKey, tradingDate, resolutionRevision: 1, marks: [], effectiveMarkId: null, bars: [], effectiveBarId: null, acknowledgments: [], effectiveAcknowledgmentId: null, ...parts };
}

const sessionPolicyMeta = { key: 'sessionPolicy', policy: nyseSessionPolicy.identity };

describe('Market Data section', () => {
  it('should accept observation records with continuous Mark and acknowledgment chains and correct effective heads', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        record('XYZ', '2026-10-12', { marks: [mark('r-1', 1, '52'), correction('r-2', 2, '51.50', 'r-1', 'XYZ', '2026-10-12')], effectiveMarkId: 'r-2' }),
        record('DEF', '2026-10-12', { acknowledgments: [acknowledgment('a-1', 'Asserted')], effectiveAcknowledgmentId: 'a-1' }),
        record('ABC', '2026-10-12', {
          marks: [mark('r-3', 1, '0')],
          effectiveMarkId: 'r-3',
          acknowledgments: [acknowledgment('a-2', 'Asserted', '2026-10-12T20:00:00Z'), acknowledgment('a-3', 'Withdrawn', '2026-10-12T20:30:00Z')],
          effectiveAcknowledgmentId: 'a-3',
        }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([]);
    expect(result.repairs).toEqual([]);
  });

  it('should report a missing or duplicated revision identity, an effective head that is not the chain last entry, a Correction without a reason or footprint, an Asserted acknowledgment while a Mark is effective, a negative or non-finite price, and a key whose date is not a covered session under the stored policy', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // A Mark revision with no identity.
        record('AAA', '2026-10-12', { marks: [mark('', 1, '52')], effectiveMarkId: '' }),
        // Two Mark revisions with one identity.
        record('BBB', '2026-10-12', { marks: [mark('d-1', 1, '52'), correction('d-1', 2, '51', 'd-1', 'BBB', '2026-10-12')], effectiveMarkId: 'd-1' }),
        // An effective head that is the first revision, not the last.
        record('CCC', '2026-10-12', { marks: [mark('h-1', 1, '52'), correction('h-2', 2, '51', 'h-1', 'CCC', '2026-10-12')], effectiveMarkId: 'h-1' }),
        // A Correction with a blank reason.
        record('DDD', '2026-10-12', { marks: [mark('c-1', 1, '52'), correction('c-2', 2, '51', 'c-1', 'DDD', '2026-10-12', { reason: '' })], effectiveMarkId: 'c-2' }),
        // A Correction with no Correction Footprint.
        record('EEE', '2026-10-12', { marks: [mark('f-1', 1, '52'), withoutFootprint(correction('f-2', 2, '51', 'f-1', 'EEE', '2026-10-12'))], effectiveMarkId: 'f-2' }),
        // An Asserted acknowledgment saved after a Mark was already effective.
        record('FFF', '2026-10-12', { marks: [mark('m-1', 1, '52')], effectiveMarkId: 'm-1', acknowledgments: [acknowledgment('s-1', 'Asserted')], effectiveAcknowledgmentId: 's-1' }),
        // A negative price.
        record('GGG', '2026-10-12', { marks: [mark('p-1', 1, '-1')], effectiveMarkId: 'p-1' }),
        // A non-finite price.
        record('HHH', '2026-10-12', { marks: [mark('n-1', 1, 'Infinity')], effectiveMarkId: 'n-1' }),
        // A Saturday, which is not a session.
        record('III', '2026-10-10', { marks: [mark('w-1', 1, '52')], effectiveMarkId: 'w-1' }),
        // A date past the policy's coverage.
        record('JJJ', '2030-01-02', { marks: [mark('v-1', 1, '52')], effectiveMarkId: 'v-1' }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'MissingRevisionIdentity', instrumentKey: 'AAA', tradingDate: '2026-10-12', chain: 'marks' },
      { code: 'DuplicateRevisionIdentity', instrumentKey: 'BBB', tradingDate: '2026-10-12', chain: 'marks', id: 'd-1' },
      { code: 'EffectiveHeadNotLast', instrumentKey: 'CCC', tradingDate: '2026-10-12', chain: 'marks', effectiveId: 'h-1', lastId: 'h-2' },
      { code: 'CorrectionReasonMissing', instrumentKey: 'DDD', tradingDate: '2026-10-12', revisionId: 'c-2' },
      { code: 'CorrectionFootprintMissing', instrumentKey: 'EEE', tradingDate: '2026-10-12', revisionId: 'f-2' },
      { code: 'AssertedWhileMarkEffective', instrumentKey: 'FFF', tradingDate: '2026-10-12', versionId: 's-1' },
      { code: 'PriceNegative', instrumentKey: 'GGG', tradingDate: '2026-10-12', revisionId: 'p-1' },
      { code: 'InvalidPrice', instrumentKey: 'HHH', tradingDate: '2026-10-12', revisionId: 'n-1' },
      { code: 'NotASession', instrumentKey: 'III', tradingDate: '2026-10-10' },
      { code: 'SessionPolicyCoverage', instrumentKey: 'JJJ', tradingDate: '2030-01-02' },
    ]);
    expect(result.repairs).toEqual([]);
  });

  it('should report NotASession for a key whose date is not a valid calendar date', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [record('AAA', '2026-02-30', {}), record('BBB', '2026-2-3', {})],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'NotASession', instrumentKey: 'AAA', tradingDate: '2026-02-30' },
      { code: 'NotASession', instrumentKey: 'BBB', tradingDate: '2026-2-3' },
    ]);
  });

  it('should report a Mark revision whose supersedes link or revision number does not follow the one before it', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // The second revision supersedes a revision that is not the one before it.
        record('AAA', '2026-10-12', { marks: [mark('a-1', 1, '52'), correction('a-2', 2, '51', 'a-9', 'AAA', '2026-10-12')], effectiveMarkId: 'a-2' }),
        // The second revision skips a revision number.
        record('BBB', '2026-10-12', { marks: [mark('b-1', 1, '52'), correction('b-2', 3, '51', 'b-1', 'BBB', '2026-10-12')], effectiveMarkId: 'b-2' }),
        // The first revision supersedes something.
        record('CCC', '2026-10-12', { marks: [mark('c-1', 1, '52', { supersedes: 'c-0' })], effectiveMarkId: 'c-1' }),
        // The first revision does not carry revision number 1.
        record('DDD', '2026-10-12', { marks: [mark('d-1', 2, '52')], effectiveMarkId: 'd-1' }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'MarkChainBroken', instrumentKey: 'AAA', tradingDate: '2026-10-12', revisionId: 'a-2', field: 'supersedes' },
      { code: 'MarkChainBroken', instrumentKey: 'BBB', tradingDate: '2026-10-12', revisionId: 'b-2', field: 'revisionNumber' },
      { code: 'MarkChainBroken', instrumentKey: 'CCC', tradingDate: '2026-10-12', revisionId: 'c-1', field: 'supersedes' },
      { code: 'MarkChainBroken', instrumentKey: 'DDD', tradingDate: '2026-10-12', revisionId: 'd-1', field: 'revisionNumber' },
    ]);
  });

  it('should report a broken Bar chain, a repeated revision number or a missing supersedes link, as it does for Marks', async () => {
    const close = '2026-10-12T20:00:00Z';
    const bar = (revisionId: string, revisionNumber: number, extra: Partial<BarRevision> = {}): BarRevision => ({
      revisionId,
      revisionNumber,
      open: '52',
      high: '54',
      low: '51',
      close: '53',
      source: { provider: 'marketdata' },
      observedAt: close,
      savedAt: '2026-10-13T12:00:00Z',
      ...extra,
    });
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // A repeated revision number.
        record('AAA', '2026-10-12', { bars: [bar('a-1', 1), bar('a-2', 1, { supersedes: 'a-1' })], effectiveBarId: 'a-2' }),
        // A second revision with no supersedes link.
        record('BBB', '2026-10-12', { bars: [bar('b-1', 1), bar('b-2', 2)], effectiveBarId: 'b-2' }),
        // A first revision that supersedes something.
        record('CCC', '2026-10-12', { bars: [bar('c-1', 1, { supersedes: 'c-0' })], effectiveBarId: 'c-1' }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'BarChainBroken', instrumentKey: 'AAA', tradingDate: '2026-10-12', revisionId: 'a-2', field: 'revisionNumber' },
      { code: 'BarChainBroken', instrumentKey: 'BBB', tradingDate: '2026-10-12', revisionId: 'b-2', field: 'supersedes' },
      { code: 'BarChainBroken', instrumentKey: 'CCC', tradingDate: '2026-10-12', revisionId: 'c-1', field: 'supersedes' },
    ]);
  });

  it('should report a Withdrawn acknowledgment version with no effective Asserted version before it', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // The chain starts with a withdrawal.
        record('AAA', '2026-10-12', { acknowledgments: [acknowledgment('a-1', 'Withdrawn')], effectiveAcknowledgmentId: 'a-1' }),
        // A second withdrawal follows a withdrawal, not an assertion.
        record('BBB', '2026-10-12', {
          acknowledgments: [acknowledgment('b-1', 'Asserted'), acknowledgment('b-2', 'Withdrawn'), acknowledgment('b-3', 'Withdrawn')],
          effectiveAcknowledgmentId: 'b-3',
        }),
        // Assert, withdraw, assert, withdraw is the writer's normal history.
        record('CCC', '2026-10-12', {
          acknowledgments: [acknowledgment('c-1', 'Asserted'), acknowledgment('c-2', 'Withdrawn'), acknowledgment('c-3', 'Asserted'), acknowledgment('c-4', 'Withdrawn')],
          effectiveAcknowledgmentId: 'c-4',
        }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'WithdrawalWithoutAssertion', instrumentKey: 'AAA', tradingDate: '2026-10-12', versionId: 'a-1' },
      { code: 'WithdrawalWithoutAssertion', instrumentKey: 'BBB', tradingDate: '2026-10-12', versionId: 'b-3' },
    ]);
  });

  it('should report a Withdrawn acknowledgment version saved after the key first Mark', async () => {
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // Asserted, then a Mark (21:00), then Withdrawn (21:30): the writer rejects the withdrawal once a Mark is effective.
        record('AAA', '2026-10-12', {
          marks: [mark('a-m1', 1, '52')],
          effectiveMarkId: 'a-m1',
          acknowledgments: [acknowledgment('a-1', 'Asserted', '2026-10-12T20:00:00Z'), acknowledgment('a-2', 'Withdrawn', '2026-10-12T21:30:00Z')],
          effectiveAcknowledgmentId: 'a-2',
        }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([{ code: 'WithdrawnWhileMarkEffective', instrumentKey: 'AAA', tradingDate: '2026-10-12', versionId: 'a-2' }]);
  });

  it('should validate a provider Mark revision source, intention and observedAt, and refuse a provider intention with a Manual source', async () => {
    const provider = (revisionId: string, revisionNumber: number, extra: Partial<MarkRevision> = {}): MarkRevision =>
      mark(revisionId, revisionNumber, '52', { source: { provider: 'marketdata' }, intention: 'ProviderInitial', observedAt: '2026-10-12T20:00:00Z', ...extra });
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // A provider seed refreshed by the provider, then overridden by a Manual revision: all accepted.
        record('OK1', '2026-10-12', {
          marks: [provider('o-1', 1), provider('o-2', 2, { price: '53', intention: 'ProviderRefresh', supersedes: 'o-1', observedAt: '2026-10-12T20:05:00Z' }), mark('o-3', 3, '54', { intention: 'ManualOverride', supersedes: 'o-2' })],
          effectiveMarkId: 'o-3',
        }),
        // A provider intention with the Manual source.
        record('BAD1', '2026-10-12', { marks: [provider('b-1', 1, { source: 'Manual' })], effectiveMarkId: 'b-1' }),
        // A Manual intention with a provider source.
        record('BAD2', '2026-10-12', { marks: [provider('c-1', 1, { intention: 'InitialManual' })], effectiveMarkId: 'c-1' }),
        // A provider source with no provider identity.
        record('BAD3', '2026-10-12', { marks: [provider('d-1', 1, { source: { provider: '' } })], effectiveMarkId: 'd-1' }),
        // A provider revision with no valid observation instant.
        record('BAD4', '2026-10-12', { marks: [provider('e-1', 1, { observedAt: 'yesterday' })], effectiveMarkId: 'e-1' }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    expect(result.issues).toEqual([
      { code: 'IntentionSourceMismatch', instrumentKey: 'BAD1', tradingDate: '2026-10-12', revisionId: 'b-1' },
      { code: 'IntentionSourceMismatch', instrumentKey: 'BAD2', tradingDate: '2026-10-12', revisionId: 'c-1' },
      { code: 'InvalidSource', instrumentKey: 'BAD3', tradingDate: '2026-10-12', revisionId: 'd-1' },
      { code: 'InvalidObservedAt', instrumentKey: 'BAD4', tradingDate: '2026-10-12', revisionId: 'e-1' },
    ]);
  });

  it('should validate a Bar OHLC order, finite prices and its date, and refuse a Bar with low above high', async () => {
    // 4 pm Eastern on 2026-10-12, the session's close instant: a candle has no stamp of its own (A332).
    const close = '2026-10-12T20:00:00Z';
    const bar = (revisionId: string, revisionNumber: number, prices: { open: string; high: string; low: string; close: string }, extra: Partial<BarRevision> = {}): BarRevision => ({
      revisionId,
      revisionNumber,
      ...prices,
      source: { provider: 'marketdata' },
      observedAt: close,
      savedAt: '2026-10-13T12:00:00Z',
      ...extra,
    });
    const sound = { open: '52', high: '54', low: '51', close: '53' };
    const source = recordSourceOf({
      meta: [sessionPolicyMeta],
      observations: [
        // A sound Bar, a changed one superseding it, a flat Bar, and a zero Bar are accepted.
        record('OK1', '2026-10-12', { bars: [bar('b-1', 1, sound), bar('b-2', 2, { ...sound, close: '53.5' }, { supersedes: 'b-1' })], effectiveBarId: 'b-2' }),
        record('OK2', '2026-10-12', { bars: [bar('b-3', 1, { open: '52', high: '52', low: '52', close: '52' })], effectiveBarId: 'b-3' }),
        record('OK3', '2026-10-12', { bars: [bar('b-4', 1, { open: '0', high: '0', low: '0', close: '0' })], effectiveBarId: 'b-4' }),
        // Low above high.
        record('BAD1', '2026-10-12', { bars: [bar('c-1', 1, { open: '52', high: '51', low: '53', close: '52' })], effectiveBarId: 'c-1' }),
        // Open below the low; close above the high.
        record('BAD2', '2026-10-12', { bars: [bar('d-1', 1, { ...sound, open: '50' })], effectiveBarId: 'd-1' }),
        record('BAD3', '2026-10-12', { bars: [bar('e-1', 1, { ...sound, close: '55' })], effectiveBarId: 'e-1' }),
        // A negative price; a price that is not finite.
        record('BAD4', '2026-10-12', { bars: [bar('f-1', 1, { ...sound, low: '-1' })], effectiveBarId: 'f-1' }),
        record('BAD5', '2026-10-12', { bars: [bar('g-1', 1, { ...sound, high: 'Infinity' })], effectiveBarId: 'g-1' }),
        // A Bar not stamped at its own session's close; a Bar with no provider.
        record('BAD6', '2026-10-12', { bars: [bar('h-1', 1, sound, { observedAt: '2026-10-12T21:00:00Z' })], effectiveBarId: 'h-1' }),
        record('BAD7', '2026-10-12', { bars: [bar('i-1', 1, sound, { source: { provider: '' } })], effectiveBarId: 'i-1' }),
        // An effective Bar that is not the last in its chain.
        record('BAD8', '2026-10-12', { bars: [bar('j-1', 1, sound), bar('j-2', 2, sound, { supersedes: 'j-1' })], effectiveBarId: 'j-1' }),
      ],
    });

    const result = await validateSection(source, nyseSessionPolicy);

    const at = (instrumentKey: string) => ({ instrumentKey, tradingDate: '2026-10-12' });
    expect(result.issues).toEqual([
      { code: 'BarOutOfOrder', ...at('BAD1'), revisionId: 'c-1' },
      { code: 'BarOutOfOrder', ...at('BAD2'), revisionId: 'd-1' },
      { code: 'BarOutOfOrder', ...at('BAD3'), revisionId: 'e-1' },
      { code: 'PriceNegative', ...at('BAD4'), revisionId: 'f-1' },
      { code: 'InvalidPrice', ...at('BAD5'), revisionId: 'g-1' },
      { code: 'InvalidObservedAt', ...at('BAD6'), revisionId: 'h-1' },
      { code: 'InvalidSource', ...at('BAD7'), revisionId: 'i-1' },
      { code: 'EffectiveHeadNotLast', ...at('BAD8'), chain: 'bars', effectiveId: 'j-1', lastId: 'j-2' },
    ]);
  });
});
