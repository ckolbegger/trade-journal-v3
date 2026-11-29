// The export pipeline and its in-process port (D8 A128, section 6.0). The browser worker (T8.11)
// runs `runExport` against its own IndexedDB connection; Node runs it in process against the
// Persistence's snapshot read. Nothing here touches the root, the write gate, or any store.
import { ArtifactWriter, SECTION_OF_STORE } from '../../backup/format/index.ts';
import { exportSnapshot as exportCatalog, exportWorkspaceSection } from '../../modules/reference-catalog/index.ts';
import { exportSnapshot as exportJournal, seededManifestVersion, type EntryDefinitionRecord } from '../../modules/journal/index.ts';
import { exportSnapshot as exportMarketData } from '../../modules/market-data/index.ts';
import { exportSnapshot as exportTrades } from '../../modules/trade-record/index.ts';
import type { ExportBatch, ExportLayout, ExportReadResult, ExportStart, Persistence, WorkspaceSnapshotBinding } from '../../persistence/index.ts';
import type { FailureDetail, ProgressCallback } from './backup-types.ts';

export const BACKUP_FORMAT_VERSION = 1;

export type ExportKind = 'Normal' | 'BlockedDatabase';

// A Workspace that never configured a provider exports exactly as before schema 8 added the configuration store, so its
// header and manifest name the store only when it holds a revision (a count absent reads as 0 at Restore).
function withoutEmptyConfiguration(counts: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).filter(([store, count]) => store !== 'providerConfig' || count > 0));
}

// What one export needs. Plain data, so a worker can receive it.
export interface ExportJob {
  readonly databaseName: string;
  readonly layout: ExportLayout;
  readonly exportKind: ExportKind;
  readonly createdAt: string;
  readonly releaseId: string;
  // The seed manifests the exported schema was seeded with; `meta` does not store them.
  readonly seedManifestVersions: { readonly catalog: number; readonly journal: number };
  // When set, the Journal seed version is the manifest the snapshot's own definitions hold (the table's when none matches).
  readonly journalSeedFromForms?: boolean;
  // When supplied and different from the binding the snapshot reads, the export is a Conflict.
  readonly expectedBinding?: WorkspaceSnapshotBinding;
  readonly onProgress?: ProgressCallback;
}

export type ExportRun =
  | {
      readonly kind: 'Built';
      readonly blob: Blob;
      readonly sourceBinding: WorkspaceSnapshotBinding;
      readonly fullDigest: string;
      readonly manifestDigest: string;
      readonly counts: Readonly<Record<string, number>>;
      readonly timeZone: string;
    }
  | { readonly kind: 'Conflict'; readonly currentBinding: WorkspaceSnapshotBinding }
  // The snapshot could not be read, or the stored schema version is not the layout's.
  // `detail` is plain data, so a worker can post it: the caught error, or the read result's failing store.
  | { readonly kind: 'Failed'; readonly reason: 'ReadFailed'; readonly detail: FailureDetail };

// Text of a non-Error rejection value; conversion can throw (null prototype, throwing toString), so it falls back to a fixed message.
function textOf(value: unknown): string {
  try {
    return String(value);
  } catch {
    return 'The failure value could not be shown';
  }
}

// The detail of a caught error: its own name, message and stack, never a record body.
export function describeError(stage: string, error: unknown, context?: FailureDetail['context']): FailureDetail {
  const base = error instanceof Error ? { name: error.name, message: error.message, ...(error.stack === undefined ? {} : { stack: error.stack }) } : { name: 'NonError', message: textOf(error) };
  return { stage, ...base, ...(context ? { context } : {}) };
}

// The seam the coordinator runs an export through: a worker in the browser, `runExport` in Node.
export interface ExportPort {
  run(job: ExportJob): Promise<ExportRun>;
}

type ReadSnapshot = (
  database: string,
  layout: ExportLayout,
  onBatch: (batch: ExportBatch) => void,
  onStart: (start: ExportStart) => void,
) => Promise<ExportReadResult>;

interface SectionBatch {
  readonly section: string;
  readonly store: string;
  readonly records: readonly Record<string, unknown>[];
  readonly footprint: readonly string[];
}

// What a manifest's `exclusions` names as never in an artifact (A125, Q3).
const EXCLUSIONS = [
  'root',
  'journalObligations',
  'indexes',
  'trades.exposureStart',
  'trades.terminalTime',
  'trades.activityDesc',
  'trades.terminalDesc',
  'contentRevision',
  'record.revision',
  'credentials',
  'unsavedForms',
  'rawProviderPayloads',
  'diagnostics',
  'reports',
  'replayProjections',
  'cursors',
];

// Every section name the format writes: the Workspace section and the sections its stores map to.
export const KNOWN_SECTIONS: ReadonlySet<string> = new Set(['workspace', ...Object.values(SECTION_OF_STORE)]);

function project(batch: ExportBatch): SectionBatch | undefined {
  return exportCatalog(batch) ?? exportMarketData(batch) ?? exportTrades(batch) ?? exportJournal(batch);
}

// Reads one snapshot and writes the artifact as it reads (A128, P29). The header, with the counts,
// is written when the snapshot starts; each batch is projected, hashed and gzipped into the writer
// as it arrives. Held across batches: the compressed chunks, the running section counts and the
// footprint identifiers, never a batch.
export async function runExport(read: ReadSnapshot, job: ExportJob): Promise<ExportRun> {
  const sections = ['workspace', ...new Set(job.layout.stores.map((store) => SECTION_OF_STORE[store]!))];
  const writer = new ArtifactWriter();
  const footprint = new Set<string>();
  let nextSection = 0; // the section being written; earlier ones are closed
  let written: Record<string, number> = {};
  let started = false;
  let total = 0;
  let done = 0;
  let buildError: { readonly error: unknown } | undefined;
  let rejection: FailureDetail | undefined;
  let conflict: WorkspaceSnapshotBinding | undefined;

  const closeSection = () => {
    writer.writeSectionEnd(sections[nextSection]!, written);
    written = {};
    nextSection += 1;
  };
  // Writes one projected batch into its section, closing earlier sections first (stores come in section order).
  const write = (batch: SectionBatch) => {
    while (sections[nextSection] !== batch.section) closeSection();
    for (const record of batch.records) writer.writeRecord(batch.section, batch.store, record);
    written[batch.store] = (written[batch.store] ?? 0) + batch.records.length;
    for (const identifier of batch.footprint) footprint.add(identifier);
    if (batch.section !== 'workspace') {
      done += batch.records.length;
      job.onProgress?.({ done, total });
    }
  };
  // A failure while building must stop the read, so it is remembered as a Build failure and rethrown.
  const guarded =
    <T>(step: (value: T) => void) =>
    (value: T) => {
      try {
        step(value);
      } catch (error) {
        buildError = { error };
        throw error;
      }
    };

  const result = await read(
    job.databaseName,
    job.layout,
    guarded((batch: ExportBatch) => {
      const projected = project(batch);
      if (projected) write(projected);
    }),
    guarded((start: ExportStart) => {
      // A stale binding stops the read before anything is written; the throw is remembered as the Conflict.
      const expected = job.expectedBinding;
      if (expected && (expected.databaseName !== start.binding.databaseName || expected.contentRevision !== start.binding.contentRevision)) {
        conflict = start.binding;
        throw new Error('The expected binding differs from the snapshot binding');
      }
      total = Object.values(start.counts).reduce((sum, count) => sum + count, 0);
      writer.writeHeader({
        formatVersion: BACKUP_FORMAT_VERSION,
        schemaVersion: job.layout.schemaVersion,
        exportKind: job.exportKind,
        createdAt: job.createdAt,
        sourceBinding: start.binding,
        releaseId: job.releaseId,
        sections,
        counts: withoutEmptyConfiguration(start.counts),
      });
      const fromForms = job.journalSeedFromForms && start.journalDefinitions ? seededManifestVersion(start.journalDefinitions as unknown as readonly EntryDefinitionRecord[]) : undefined;
      write(exportWorkspaceSection(start.meta, fromForms === undefined ? job.seedManifestVersions : { ...job.seedManifestVersions, journal: fromForms }));
      started = true;
    }),
  ).catch((error: unknown): ExportReadResult => {
    if (!buildError) rejection = describeError('Read', error);
    return { kind: 'ReadFailed', store: 'meta' };
  });
  if (conflict) return { kind: 'Conflict', currentBinding: conflict };
  if (buildError) return { kind: 'Failed', reason: 'ReadFailed', detail: describeError('Build', buildError.error) };
  if (result.kind !== 'Read') {
    const detail = rejection ?? {
      stage: 'Read',
      name: result.kind,
      message: result.kind === 'ReadFailed' ? `Reading the ${result.store} store failed` : `The snapshot could not be read (${result.kind})`,
      ...(result.kind === 'ReadFailed' ? { context: { store: result.store } } : {}),
    };
    return { kind: 'Failed', reason: 'ReadFailed', detail };
  }
  // A snapshot that was read but cannot be written into an artifact is a failed read, not a rejection.
  try {
    if (!started) throw new Error('The snapshot was read without announcing its start');
    while (nextSection < sections.length) closeSection();
    const timeZone = result.meta.find((record) => record['key'] === 'settings')?.['timeZone'];
    if (typeof timeZone !== 'string') throw new Error('The Workspace has no settings time zone');
    const output = writer.finish({
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: result.schemaVersion,
      exportKind: job.exportKind,
      footprint: [...footprint].sort(),
      counts: withoutEmptyConfiguration(result.counts),
      exclusions: EXCLUSIONS,
    });
    return {
      kind: 'Built',
      blob: new Blob(output.parts as BlobPart[], { type: 'application/octet-stream' }),
      sourceBinding: result.binding,
      fullDigest: output.fullDigest,
      manifestDigest: output.manifestDigest,
      counts: withoutEmptyConfiguration(result.counts),
      timeZone,
    };
  } catch (error) {
    return { kind: 'Failed', reason: 'ReadFailed', detail: describeError('Build', error) };
  }
}

// The Node port: the same pipeline, in process, against the Persistence's own snapshot read.
export function createInProcessExportPort(persistence: Pick<Persistence, 'readExportSnapshot'>): ExportPort {
  return { run: (job) => runExport((database, layout, onBatch, onStart) => persistence.readExportSnapshot(database, layout, onBatch, onStart), job) };
}
