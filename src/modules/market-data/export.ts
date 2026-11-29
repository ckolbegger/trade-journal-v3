import type { ExportBatch } from '../../persistence/export-snapshot.ts';

// One batch of the `marketData` section, ready for the artifact (D8 A125).
export interface MarketDataSectionBatch {
  readonly section: 'marketData';
  readonly store: 'observations' | 'providerConfig';
  readonly records: readonly Record<string, unknown>[];
  // The capability identifiers (A126) the records carry; Workspace unions them across batches.
  readonly footprint: readonly string[];
}

// Projects one batch of `observations`, in the order given, as stored: each record keeps its whole
// Mark and acknowledgment chains, effective heads and `resolutionRevision`. Only the per-record
// `revision` write stamp is left out (Q3).
export function exportSnapshot(batch: ExportBatch): MarketDataSectionBatch | undefined {
  // The configuration's revisions hold no secret (the credential has a database of its own, D11 A334), so they
  // are written as stored, less the write stamp, and name no capability yet.
  if (batch.store === 'providerConfig') return { section: 'marketData', store: 'providerConfig', records: withoutStamp(batch.records), footprint: [] };
  if (batch.store !== 'observations') return undefined;
  const footprint = new Set<string>();
  for (const record of batch.records) {
    if (nonEmpty(record['marks'])) footprint.add('marketData.mark');
    if (nonEmpty(record['acknowledgments'])) footprint.add('marketData.acknowledgment');
  }
  return { section: 'marketData', store: 'observations', records: withoutStamp(batch.records), footprint: [...footprint].sort() };
}

function withoutStamp(records: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return records.map((record) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== 'revision')));
}

function nonEmpty(chain: unknown): boolean {
  return Array.isArray(chain) && chain.length > 0;
}
