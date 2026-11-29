import { Temporal } from 'temporal-polyfill';
import { expiredOn, instrumentOf } from '../../domain/instrument/index.ts';
import type { SessionPolicy } from '../../domain/session-policy/index.ts';
import { parseDecimal, type Rational } from '../../domain/values/index.ts';
import type { RecordSource } from '../../persistence/index.ts';
import type { ObservationRecord } from './records.ts';

type Chain = 'marks' | 'acknowledgments' | 'bars';

export type MarketDataSectionIssue =
  // A provider-configuration revision whose number is not its place in the chain (one to n), or whose id repeats (A335, T11.14-B1).
  | { readonly code: 'ConfigurationChainBroken'; readonly revisionId: string; readonly field: 'revisionNumber' | 'revisionId' }
  | ObservationIssue;

type ObservationIssue = { readonly instrumentKey: string; readonly tradingDate: string } & (
  | { readonly code: 'MissingRevisionIdentity'; readonly chain: Chain }
  | { readonly code: 'DuplicateRevisionIdentity'; readonly chain: Chain; readonly id: string }
  | { readonly code: 'NotASession' | 'SessionPolicyCoverage' | 'AfterExpiration' }
  | { readonly code: 'CorrectionReasonMissing'; readonly revisionId: string }
  | { readonly code: 'CorrectionFootprintMissing'; readonly revisionId: string }
  | { readonly code: 'AssertedWhileMarkEffective' | 'WithdrawnWhileMarkEffective' | 'WithdrawalWithoutAssertion'; readonly versionId: string }
  | { readonly code: 'MarkChainBroken' | 'BarChainBroken'; readonly revisionId: string; readonly field: 'supersedes' | 'revisionNumber' }
  | { readonly code: 'PriceNegative' | 'InvalidPrice'; readonly revisionId: string }
  | { readonly code: 'InvalidSource' | 'IntentionSourceMismatch' | 'InvalidObservedAt' | 'BarOutOfOrder'; readonly revisionId: string }
  | { readonly code: 'EffectiveHeadNotLast'; readonly chain: Chain; readonly effectiveId: string | null; readonly lastId: string | null }
);

export interface MarketDataSectionValidation {
  readonly issues: readonly MarketDataSectionIssue[];
  // The Market Data section has no repairable disagreement in D4.
  readonly repairs: readonly never[];
}

const isInstant = (value: unknown): boolean => {
  try {
    Temporal.Instant.from(value as string);
    return true;
  } catch {
    return false;
  }
};

// classify throws on a malformed or impossible calendar date; a stored key may hold one.
export function classifyDate(policy: SessionPolicy, date: string): ReturnType<SessionPolicy['classify']> | 'Invalid' {
  try {
    return policy.classify(date);
  } catch {
    return 'Invalid';
  }
}

export async function validateSection(source: RecordSource, policy: SessionPolicy): Promise<MarketDataSectionValidation> {
  const issues: MarketDataSectionIssue[] = [];
  // Revision and version identities seen so far, kept between batches.
  const seen = new Set<string>();
  for await (const batch of source.batches('observations')) {
    for (const record of batch as unknown as readonly ObservationRecord[]) {
      const { instrumentKey, tradingDate } = record;
      const day = classifyDate(policy, tradingDate);
      if (day === 'Invalid') issues.push({ code: 'NotASession', instrumentKey, tradingDate });
      else if (day.kind === 'NotCovered') issues.push({ code: 'SessionPolicyCoverage', instrumentKey, tradingDate });
      else if (day.kind !== 'Session') issues.push({ code: 'NotASession', instrumentKey, tradingDate });
      // A contract has no observation after it expires (A115); the key is an OCC key, never an unknown stock symbol.
      const instrument = instrumentOf(instrumentKey);
      if (instrument.kind === 'Option' && expiredOn(instrument, tradingDate)) issues.push({ code: 'AfterExpiration', instrumentKey, tradingDate });
      const chains: readonly (readonly [Chain, readonly (string | undefined)[], string | null])[] = [
        ['marks', record.marks.map((m) => m.revisionId), record.effectiveMarkId],
        ['acknowledgments', record.acknowledgments.map((a) => a.versionId), record.effectiveAcknowledgmentId],
        ['bars', record.bars.map((b) => b.revisionId), record.effectiveBarId],
      ];
      for (const [chain, ids, effectiveId] of chains) {
        for (const id of ids) {
          if (id === undefined || id === '') issues.push({ code: 'MissingRevisionIdentity', instrumentKey, tradingDate, chain });
          else if (seen.has(id)) issues.push({ code: 'DuplicateRevisionIdentity', instrumentKey, tradingDate, chain, id });
          else seen.add(id);
        }
        // The effective head is the chain's last entry, or null for an empty chain.
        const lastId = ids.at(-1) ?? null;
        if (effectiveId !== lastId) issues.push({ code: 'EffectiveHeadNotLast', instrumentKey, tradingDate, chain, effectiveId, lastId });
      }
      // A Mark is never withdrawn, so an acknowledgment version saved after the first Mark was saved
      // contradicts it: the writer takes an Asserted version only while nothing is effective and
      // rejects a withdrawal once a Mark is. An Asserted version that came first and was followed by
      // a Mark is the normal history, which the resolution rule reads as Available.
      const firstMarkAt = record.marks[0]?.savedAt;
      for (const ack of record.acknowledgments) {
        if (firstMarkAt === undefined || Temporal.Instant.compare(ack.savedAt, firstMarkAt) <= 0) continue;
        const code = ack.kind === 'Asserted' ? 'AssertedWhileMarkEffective' : 'WithdrawnWhileMarkEffective';
        issues.push({ code, instrumentKey, tradingDate, versionId: ack.versionId });
      }
      // The writer withdraws only an effective Asserted version, so a Withdrawn version must follow one.
      record.acknowledgments.forEach((ack, index) => {
        if (ack.kind === 'Withdrawn' && record.acknowledgments[index - 1]?.kind !== 'Asserted') {
          issues.push({ code: 'WithdrawalWithoutAssertion', instrumentKey, tradingDate, versionId: ack.versionId });
        }
      });
      const revisionChains = [['MarkChainBroken', record.marks], ['BarChainBroken', record.bars]] as const;
      for (const [code, revisions] of revisionChains) {
        revisions.forEach((revision, index) => {
          // The first revision is numbered 1 and supersedes nothing; every later one follows the revision before it.
          const previous = revisions[index - 1];
          const expectedNumber = previous === undefined ? 1 : previous.revisionNumber + 1;
          const expectedSupersedes = previous?.revisionId;
          if (revision.revisionNumber !== expectedNumber) {
            issues.push({ code, instrumentKey, tradingDate, revisionId: revision.revisionId, field: 'revisionNumber' });
          }
          if (revision.supersedes !== expectedSupersedes) {
            issues.push({ code, instrumentKey, tradingDate, revisionId: revision.revisionId, field: 'supersedes' });
          }
        });
      }
      for (const mark of record.marks) {
        // A source is 'Manual' or a named provider. A provider intention needs a provider source and a Manual one a
        // Manual source; a provider revision's observation instant is its stamp, so it must be an instant (A335).
        const { source } = mark;
        const named = typeof source === 'object' && source !== null && typeof source.provider === 'string' && source.provider.trim() !== '';
        if (source !== 'Manual' && !named) issues.push({ code: 'InvalidSource', instrumentKey, tradingDate, revisionId: mark.revisionId });
        else {
          if ((mark.intention === 'ProviderInitial' || mark.intention === 'ProviderRefresh') !== (source !== 'Manual')) {
            issues.push({ code: 'IntentionSourceMismatch', instrumentKey, tradingDate, revisionId: mark.revisionId });
          }
          if (source !== 'Manual' && !isInstant(mark.observedAt)) issues.push({ code: 'InvalidObservedAt', instrumentKey, tradingDate, revisionId: mark.revisionId });
        }
        // A price is a finite decimal with at most 6 fractional digits (A37); zero is valid.
        const price = parseDecimal(mark.price);
        if (!price.ok) issues.push({ code: 'InvalidPrice', instrumentKey, tradingDate, revisionId: mark.revisionId });
        else if (price.normalized.startsWith('-')) issues.push({ code: 'PriceNegative', instrumentKey, tradingDate, revisionId: mark.revisionId });
        if (mark.intention !== 'Correction') continue;
        if ((mark.reason ?? '').trim() === '') issues.push({ code: 'CorrectionReasonMissing', instrumentKey, tradingDate, revisionId: mark.revisionId });
        if (mark.correctionFootprint === undefined) issues.push({ code: 'CorrectionFootprintMissing', instrumentKey, tradingDate, revisionId: mark.revisionId });
      }
      for (const bar of record.bars) {
        const { revisionId } = bar;
        const issue = (code: 'InvalidSource' | 'InvalidObservedAt' | 'InvalidPrice' | 'PriceNegative' | 'BarOutOfOrder') => issues.push({ code, instrumentKey, tradingDate, revisionId });
        if (typeof bar.source?.provider !== 'string' || bar.source.provider.trim() === '') issue('InvalidSource');
        // A candle has no stamp: its observation instant is its own session's close (A332).
        if (!isInstant(bar.observedAt) || (day !== 'Invalid' && day.kind === 'Session' && !Temporal.Instant.from(bar.observedAt).equals(Temporal.Instant.from(day.close)))) issue('InvalidObservedAt');
        // Each price is a finite decimal, never negative; a Bar's low is at most its open, close and high, which are at most its high.
        const prices = [bar.open, bar.high, bar.low, bar.close].map((p) => parseDecimal(p));
        if (prices.some((p) => !p.ok)) issue('InvalidPrice');
        else if (prices.some((p) => p.ok && p.normalized.startsWith('-'))) issue('PriceNegative');
        else {
          const [open, high, low, last] = prices.map((p) => (p.ok ? p.value : undefined)) as [Rational, Rational, Rational, Rational];
          if (low.compare(open) > 0 || low.compare(last) > 0 || low.compare(high) > 0 || open.compare(high) > 0 || last.compare(high) > 0) issue('BarOutOfOrder');
        }
      }
    }
  }
  // The configuration chain is numbered one to n, whatever order the store reads in: the next save is numbered one past the
  // chain's length while reads take the highest number, so a gap or a high number would leave an older revision the head.
  const configuration: { revisionId: string; revisionNumber: number }[] = [];
  for await (const batch of source.batches('providerConfig')) configuration.push(...(batch as unknown as typeof configuration));
  const ids = new Set<string>();
  configuration
    .sort((a, b) => a.revisionNumber - b.revisionNumber)
    .forEach(({ revisionId, revisionNumber }, index) => {
      if (ids.has(revisionId)) issues.push({ code: 'ConfigurationChainBroken', revisionId, field: 'revisionId' });
      ids.add(revisionId);
      if (revisionNumber !== index + 1) issues.push({ code: 'ConfigurationChainBroken', revisionId, field: 'revisionNumber' });
    });
  return { issues, repairs: [] };
}
