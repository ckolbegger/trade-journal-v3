import { Temporal } from 'temporal-polyfill';
import { z } from 'zod';
import { canonicalJson } from '../../backup/format/canonical-json.ts';
import { sha256Hex } from '../../delivery/inventory.ts';
import type { SessionPolicy } from '../../domain/session-policy/index.ts';
import type { RecordSource, SectionRecord } from '../../persistence/index.ts';
import { validateSection, type MarketDataSectionValidation } from './section.ts';

// One artifact record line as the Restore stream hands it over: its line number and parsed JSON.
export interface RestoreLine {
  readonly line: number;
  readonly record: unknown;
}

// A record that does not fit the current schema (D8 A134): the artifact line and the field's path
// in it, joined by dots (a list index is a number: `marks.0.price`).
export interface MalformedRecord {
  readonly code: 'MalformedRecord';
  readonly line: number;
  readonly store: string;
  readonly path: string;
}

export type ParsedRestoreBatch = { readonly kind: 'Parsed'; readonly records: readonly SectionRecord[] } | { readonly kind: 'Rejected'; readonly issues: readonly MalformedRecord[] };

// The counts and digests of one candidate section, as the candidate's `meta` holds them (A132, A135):
// a count and a digest per store, and the section digest over the store digests.
export interface CandidateSectionMeta {
  readonly counts: Readonly<Record<string, number>>;
  readonly storeDigests: Readonly<Record<string, string>>;
  readonly digest: string;
}

export type ApplyPreparedRestoreResult = { readonly kind: 'Accepted' } | { readonly kind: 'CandidateChanged'; readonly store: string };

// The strict schema-7 observation record (P31): an extra or missing field, or a number where a
// decimal string belongs, fails. The per-record `revision` write stamp is not part of the artifact
// (Q3), so it is an extra field.
// Instants are checked with the grammar section validation reads them with (`Temporal.Instant.from`),
// so validation never meets a stored time it cannot read. A price stays a plain string: the section
// validator reports a bad one as InvalidPrice or PriceNegative (A37).
const instant = z.string().refine((text) => {
  try {
    Temporal.Instant.from(text);
    return true;
  } catch {
    return false;
  }
});
const mark = z.strictObject({
  revisionId: z.string(),
  revisionNumber: z.number().int(),
  price: z.string(),
  // A335: a Mark's source is Manual or a provider; section validation pairs it with its intention.
  source: z.union([z.literal('Manual'), z.strictObject({ provider: z.string() })]),
  intention: z.enum(['InitialManual', 'Correction', 'ManualOverride', 'ProviderInitial', 'ProviderRefresh']),
  reason: z.string().optional(),
  supersedes: z.string().optional(),
  correctionFootprint: z
    .strictObject({
      key: z.strictObject({ instrumentKey: z.string(), tradingDate: z.string() }),
      effectDate: z.string(),
      savedAt: instant,
      domains: z.array(z.enum(['Valuation', 'ConditionStatus', 'Replay'])),
      replayInterval: z.strictObject({ from: z.string(), to: z.string() }),
    })
    .optional(),
  observedAt: instant,
  savedAt: instant,
});
const bar = z.strictObject({
  revisionId: z.string(),
  revisionNumber: z.number().int(),
  open: z.string(),
  high: z.string(),
  low: z.string(),
  close: z.string(),
  source: z.strictObject({ provider: z.string() }),
  supersedes: z.string().optional(),
  observedAt: instant,
  savedAt: instant,
});
const acknowledgment = z.strictObject({ versionId: z.string(), kind: z.enum(['Asserted', 'Withdrawn']), reason: z.string().optional(), savedAt: instant });
const observation = z.strictObject({
  instrumentKey: z.string(),
  tradingDate: z.string(),
  resolutionRevision: z.number().int(),
  marks: z.array(mark),
  effectiveMarkId: z.string().nullable(),
  bars: z.array(bar),
  effectiveBarId: z.string().nullable(),
  acknowledgments: z.array(acknowledgment),
  effectiveAcknowledgmentId: z.string().nullable(),
});

// One revision of the provider configuration (A335): no secret is in it or in any backup.
const providerRevision = z.strictObject({ revisionId: z.string(), revisionNumber: z.number().int(), providerId: z.string(), enabled: z.boolean(), savedAt: instant });

// The stores of the Market Data section, in the order the artifact writes them.
const STORES = ['observations', 'providerConfig'] as const;
type MarketDataStore = (typeof STORES)[number];
const SHAPES: Readonly<Record<MarketDataStore, z.ZodType>> = { observations: observation, providerConfig: providerRevision };

export interface MarketDataRestorePreparation {
  // Parses one batch of artifact lines at the current schema; any malformed record rejects the batch.
  parse(store: MarketDataStore, lines: readonly RestoreLine[]): ParsedRestoreBatch;
  // Validates the restored observations against the session policy (A132 steps 7-8).
  validate(source: RecordSource): Promise<MarketDataSectionValidation>;
}

function malformedOf(store: string, line: number, error: z.ZodError): MalformedRecord[] {
  return error.issues.flatMap((issue) => {
    const keys = issue.code === 'unrecognized_keys' ? issue.keys : [undefined];
    return keys.map((key) => ({ code: 'MalformedRecord' as const, line, store, path: [...issue.path, ...(key === undefined ? [] : [key])].join('.') }));
  });
}

// `policy` is the session policy this release ships; when the artifact's policy identity differs,
// Workspace revalidates observation keys through `validate` (D4 A40).
export function prepareRestore(context: { readonly policy: SessionPolicy }): MarketDataRestorePreparation {
  return {
    parse(store, lines) {
      const issues = lines.flatMap(({ line, record }) => {
        const result = SHAPES[store].safeParse(record);
        return result.success ? [] : malformedOf(store, line, result.error);
      });
      return issues.length > 0 ? { kind: 'Rejected', issues } : { kind: 'Parsed', records: lines.map((l) => l.record as SectionRecord) };
    },
    validate: (source) => validateSection(source, context.policy),
  };
}

// Record lines are folded into the digest in chunks of about this many characters, so a mature
// store is hashed in bounded memory and the digest does not depend on the batch size (A140).
const FOLD_AT = 1 << 20;

// The counts and digests of the section as the candidate holds it: per store, SHA-256 chained over every
// record's canonical JSON and LF in key order. Workspace records it in the candidate's `meta` when
// preparation finishes (A132 step 11) and `applyPreparedRestore` recomputes it.
export async function measureCandidateSection(source: RecordSource): Promise<CandidateSectionMeta> {
  const counts: Record<string, number> = {};
  const storeDigests: Record<string, string> = {};
  let sectionText = '';
  for (const store of STORES) {
    let count = 0;
    let digest = '';
    let pending = '';
    for await (const batch of source.batches(store)) {
      count += batch.length;
      for (const record of batch) {
        pending += `${canonicalJson(record)}\n`;
        if (pending.length >= FOLD_AT) {
          digest = await sha256Hex(digest + pending);
          pending = '';
        }
      }
    }
    counts[store] = count;
    storeDigests[store] = await sha256Hex(digest + pending);
    sectionText += `${store} ${storeDigests[store]}\n`;
  }
  return { counts, storeDigests, digest: await sha256Hex(sectionText) };
}

// A135 step 4: the candidate section still holds exactly what preparation recorded.
export async function applyPreparedRestore(source: RecordSource, recorded: CandidateSectionMeta): Promise<ApplyPreparedRestoreResult> {
  const now = await measureCandidateSection(source);
  const changed = STORES.find((store) => now.counts[store] !== recorded.counts[store] || now.storeDigests[store] !== recorded.storeDigests[store]);
  return changed === undefined ? { kind: 'Accepted' } : { kind: 'CandidateChanged', store: changed };
}

// The providers whose configuration the candidate holds enabled (its latest revision), which have no key after a
// Restore: the key is never in a backup and is deleted before the replacement (A334). Reads no provider.
export async function providersNeedingSetup(source: RecordSource): Promise<string[]> {
  let head: { readonly revisionNumber: number; readonly providerId: string; readonly enabled: boolean } | undefined;
  for await (const batch of source.batches('providerConfig')) {
    for (const revision of batch as unknown as readonly NonNullable<typeof head>[]) if (head === undefined || revision.revisionNumber > head.revisionNumber) head = revision;
  }
  return head?.enabled ? [head.providerId] : [];
}
