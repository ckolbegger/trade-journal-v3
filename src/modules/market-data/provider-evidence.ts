// Provider evidence (D11 T11.9; A330, A332, A335, AC-MARK-002, AC-MARK-003): a pure function from one key's stored record and
// the provider's observations of that key to the next record. No I/O and no clock beyond what is passed in.
import { Temporal } from 'temporal-polyfill';
import type { SessionPolicy } from '../../domain/session-policy/index.ts';
import type { Instant } from '../../domain/time/index.ts';
import { parseDecimal, type Rational } from '../../domain/values/index.ts';
import type { BarRevision, MarkRevision, ObservationKey, ObservationRecord } from './records.ts';
import type { ProviderId, ProviderObservation } from './provider/port.ts';

export interface ProviderEvidenceInput {
  readonly key: ObservationKey;
  readonly record: ObservationRecord | undefined;
  readonly observations: readonly ProviderObservation[];
  readonly providerId: ProviderId;
  readonly sessionPolicy: SessionPolicy;
  // The instant the revisions are saved at, and the clock a candle's completed session is judged by.
  readonly now: Instant;
  readonly newId: () => string;
}

export type ProviderEvidenceDiagnostic = { readonly kind: 'NotPublished' | 'NoQuote'; readonly instrumentKey: string; readonly tradingDate: string };

export interface ProviderEvidenceResult {
  // The record to store; the input record itself when nothing changed.
  readonly record: ObservationRecord | undefined;
  readonly changed: boolean;
  readonly diagnostics: readonly ProviderEvidenceDiagnostic[];
}

const emptyRecord = ({ instrumentKey, tradingDate }: ObservationKey): ObservationRecord => ({
  instrumentKey,
  tradingDate,
  resolutionRevision: 0,
  marks: [],
  effectiveMarkId: null,
  bars: [],
  effectiveBarId: null,
  acknowledgments: [],
  effectiveAcknowledgmentId: null,
});

const sameDecimal = (a: string, b: string): boolean => {
  const x = parseDecimal(a);
  const y = parseDecimal(b);
  return x.ok && y.ok && x.value.compare(y.value) === 0;
};

// An exact, non-negative decimal as its normalized string, or undefined.
const nonNegative = (text: string): { readonly value: Rational; readonly normalized: string } | undefined => {
  const parsed = parseDecimal(text);
  return parsed.ok && !parsed.normalized.startsWith('-') ? parsed : undefined;
};

type Bar = Extract<ProviderObservation, { kind: 'DailyBar' }>;

// A Bar's four prices, normalized, when each is a finite non-negative decimal and the low is at most the open and the
// close, which are at most the high (the section validator's rule); otherwise undefined.
function validBar(bar: Bar): Pick<Bar, 'open' | 'high' | 'low' | 'close'> | undefined {
  const [open, high, low, close] = [bar.open, bar.high, bar.low, bar.close].map(nonNegative);
  if (!open || !high || !low || !close) return undefined;
  if ([open, close].some((p) => p.value.compare(low.value) < 0 || p.value.compare(high.value) > 0)) return undefined;
  return { open: open.normalized, high: high.normalized, low: low.normalized, close: close.normalized };
}

export function applyProviderEvidence(input: ProviderEvidenceInput): ProviderEvidenceResult {
  const { key, providerId, sessionPolicy, now, newId } = input;
  let record = input.record ?? emptyRecord(key);
  let changed = false;
  const diagnostics: ProviderEvidenceDiagnostic[] = [];
  for (const observation of input.observations) {
    const day = sessionPolicy.classify(key.tradingDate);
    if (day.kind !== 'Session') continue;
    const { instrumentKey } = observation;
    // A quote stamped before the close is not a closing observation, and a candle is partial until its session has
    // completed by the clock (A332): neither is saved.
    const published =
      observation.kind === 'DailyBar' ? Temporal.Instant.compare(now, day.completion) >= 0 : Temporal.Instant.compare(observation.observedAt, day.close) >= 0;
    if (!published) {
      diagnostics.push({ kind: 'NotPublished', instrumentKey, tradingDate: key.tradingDate });
      continue;
    }
    const prices = observation.kind === 'DailyBar' ? validBar(observation) : undefined;
    const closing = observation.kind === 'DailyBar' ? prices?.close : nonNegative(observation.price)?.normalized;
    // A value that is not a finite non-negative decimal, or a Bar out of order, saves nothing for this observation.
    if (closing === undefined) {
      diagnostics.push({ kind: 'NoQuote', instrumentKey, tradingDate: key.tradingDate });
      continue;
    }
    const observedAt = observation.kind === 'DailyBar' ? day.close : observation.observedAt;
    if (prices) {
      const head = record.bars.find((b) => b.revisionId === record.effectiveBarId);
      if (!head || !(['open', 'high', 'low', 'close'] as const).every((field) => sameDecimal(head[field], prices[field]))) {
        const barRevision: BarRevision = {
          revisionId: newId(),
          revisionNumber: record.bars.length + 1,
          ...prices,
          source: { provider: providerId },
          ...(head && { supersedes: head.revisionId }),
          observedAt,
          savedAt: now,
        };
        record = { ...record, bars: [...record.bars, barRevision], effectiveBarId: barRevision.revisionId };
        changed = true;
      }
    }
    const effective = record.marks.find((m) => m.revisionId === record.effectiveMarkId);
    // A Manual Mark wins over every provider price (AC-MARK-002); an equal price adds nothing.
    if (effective && (effective.source === 'Manual' || sameDecimal(effective.price, closing))) continue;
    const mark: MarkRevision = {
      revisionId: newId(),
      revisionNumber: record.marks.length + 1,
      price: closing,
      source: { provider: providerId },
      intention: effective ? 'ProviderRefresh' : 'ProviderInitial',
      ...(effective && { supersedes: effective.revisionId }),
      observedAt,
      savedAt: now,
    };
    record = { ...record, marks: [...record.marks, mark], effectiveMarkId: mark.revisionId };
    changed = true;
  }
  if (!changed) return { record: input.record, changed, diagnostics };
  return { record: { ...record, resolutionRevision: record.resolutionRevision + 1 }, changed, diagnostics };
}
