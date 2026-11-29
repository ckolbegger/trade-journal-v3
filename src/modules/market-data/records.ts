// Market Data records (D4 A36, A38; D11 A335). One observation record per key holds its whole history.
import type { ProviderId } from './provider/port.ts';

export interface ObservationKey {
  readonly instrumentKey: string;
  readonly tradingDate: string;
}

// The calculation domains a Correction can change; Market Data names them without knowing Trades.
export type CorrectionDomain = 'Valuation' | 'ConditionStatus' | 'Replay';

// What D16, D19, and D24 need to find the work a Correction makes stale (D4 A36).
export interface CorrectionFootprint {
  readonly key: ObservationKey;
  readonly effectDate: string;
  readonly savedAt: string;
  readonly domains: readonly CorrectionDomain[];
  readonly replayInterval: { readonly from: string; readonly to: string };
}

// Where a Mark or Bar came from: the trader, or a Pricing Provider (A335). A Manual Mark keeps the string.
export type ObservationSource = 'Manual' | { readonly provider: ProviderId };

// One immutable Mark revision. For a Manual Mark `observedAt` equals `savedAt` (A36). A provider revision's
// `observedAt` is the provider's stamp, or the session's close instant for a Mark seeded from a Daily Bar (A332).
export interface MarkRevision {
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly price: string;
  readonly source: ObservationSource;
  readonly intention: 'InitialManual' | 'Correction' | 'ProviderInitial' | 'ProviderRefresh' | 'ManualOverride';
  readonly reason?: string;
  readonly supersedes?: string;
  readonly correctionFootprint?: CorrectionFootprint;
  readonly observedAt: string;
  readonly savedAt: string;
}

// One immutable Daily Bar revision (A335). A candle has no time stamp, so `observedAt` is the session's close
// instant (A332). Prices are exact decimal strings.
export interface BarRevision {
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly close: string;
  readonly source: { readonly provider: ProviderId };
  readonly supersedes?: string;
  readonly observedAt: string;
  readonly savedAt: string;
}

// One revision of the provider configuration, with no secret: the credential lives in a database of its own (A334).
export interface ProviderConfigRevision {
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly providerId: ProviderId;
  readonly enabled: boolean;
  readonly savedAt: string;
}

// One immutable acknowledgment version: it carries no price. T4.5 writes them.
export interface AcknowledgmentVersion {
  readonly versionId: string;
  readonly kind: 'Asserted' | 'Withdrawn';
  readonly reason?: string;
  readonly savedAt: string;
}

// The stored record of the `observations` store, keyed [tradingDate, instrumentKey].
export interface ObservationRecord extends ObservationKey {
  // The per-key optimistic binding: incremented by every write to this key. A key with no
  // record binds as `None`.
  readonly resolutionRevision: number;
  readonly marks: readonly MarkRevision[];
  // The effective heads: the revision or version that currently decides the key's status.
  readonly effectiveMarkId: string | null;
  // The Daily Bar chain is independent of the Mark chain (A335).
  readonly bars: readonly BarRevision[];
  readonly effectiveBarId: string | null;
  readonly acknowledgments: readonly AcknowledgmentVersion[];
  readonly effectiveAcknowledgmentId: string | null;
}

// The latest earlier effective Mark of the same Instrument: disclosed context, never a price (A47).
export interface StaleMarkContext {
  readonly tradingDate: string;
  readonly price: string;
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly closeInstant: string;
}

// The effective Mark revision as a frame describes it: its provenance comes from Market Data. `providerId` names the
// provider of a provider Mark and is absent for a Manual one (T11.12).
export type FrameMark = Pick<MarkRevision, 'revisionId' | 'revisionNumber' | 'price' | 'source' | 'observedAt' | 'savedAt'> & { readonly providerId?: ProviderId; readonly correctionReason?: string; readonly overridden?: true };

// The effective Daily Bar as a frame or a series point describes it (T11.12): the session's range evidence, beside its Mark.
export type FrameBar = Pick<BarRevision, 'revisionId' | 'revisionNumber' | 'open' | 'high' | 'low' | 'close' | 'source' | 'observedAt' | 'savedAt'>;

// The session's effective Bar, as `{ bar }` when there is one and `{}` when the session is close-only (AC-MARK-004).
export function barOf(record: ObservationRecord | undefined): { readonly bar?: FrameBar } {
  const effective = record?.bars.find((b) => b.revisionId === record.effectiveBarId);
  if (!effective) return {};
  const { revisionId, revisionNumber, open, high, low, close, source, observedAt, savedAt } = effective;
  return { bar: { revisionId, revisionNumber, open, high, low, close, source, observedAt, savedAt } };
}

export type MarkResolution =
  | { readonly kind: 'Available'; readonly mark: FrameMark }
  | { readonly kind: 'Missing'; readonly stale?: StaleMarkContext }
  | { readonly kind: 'AcknowledgedUnavailable'; readonly acknowledgment: AcknowledgmentVersion; readonly stale?: StaleMarkContext };

// Resolution precedence (market-data contract): an exact Mark is Available whatever the
// acknowledgment history holds; T4.5 adds the acknowledgment branch before Missing.
export function resolve(record: ObservationRecord | undefined, stale?: StaleMarkContext): MarkResolution {
  const effective = record?.marks.find((m) => m.revisionId === record.effectiveMarkId);
  if (!effective) {
    const acknowledgment = record?.acknowledgments.find((a) => a.versionId === record.effectiveAcknowledgmentId);
    if (acknowledgment?.kind === 'Asserted') return { kind: 'AcknowledgedUnavailable', acknowledgment, ...(stale && { stale }) };
    return { kind: 'Missing', ...(stale && { stale }) };
  }
  const { revisionId, revisionNumber, price, source, observedAt, savedAt, intention, reason } = effective;
  return {
    kind: 'Available',
    mark: { revisionId, revisionNumber, price, source, ...(source !== 'Manual' && { providerId: source.provider }), observedAt, savedAt, ...(intention === 'Correction' && reason !== undefined && { correctionReason: reason }), ...(intention === 'ManualOverride' && { overridden: true as const }) },
  };
}
