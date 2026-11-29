import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { Temporal } from 'temporal-polyfill';
import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import type { CalculationResult, UnavailableReason } from '../../domain/calculation-result/index.ts';
import { expiredOn, instrumentOf, type OptionInstrument } from '../../domain/instrument/index.ts';
import type { CoverageRange, Covered, Session, SessionPolicy } from '../../domain/session-policy/index.ts';
import type { Clock, Instant } from '../../domain/time/index.ts';
import { parseDecimal } from '../../domain/values/index.ts';
import { beginSemanticTransaction, requireOpen, type BindingCheck, type IdGenerator, type Persistence, type ReadTransaction, type SemanticTransaction, type WriteGate } from '../../persistence/index.ts';
import {
  barOf,
  resolve,
  type AcknowledgmentVersion,
  type FrameBar,
  type MarkResolution,
  type MarkRevision,
  type ObservationKey,
  type ObservationRecord,
  type ObservationSource,
  type ProviderConfigRevision,
  type StaleMarkContext,
} from './records.ts';
import type { CredentialStore } from '../../persistence/credentials.ts';
import { applyProviderEvidence, type ProviderEvidenceDiagnostic } from './provider-evidence.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderDiagnostic, ProviderFetchResult, ProviderObservation } from './provider/port.ts';
import { classifyDate } from './section.ts';

export interface MarketDataDeps {
  readonly persistence: Persistence;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly sessionPolicy: SessionPolicy;
  // The installed pricing providers and the device's credential store (D11 A334); absent, no provider is installed.
  // `adapters` are the modules `recover` fetches through; `writeGate` is the Workspace's, asked before a fetch (A337).
  readonly pricing?: { readonly providers: readonly ProviderDescriptor[]; readonly adapters?: readonly ProviderAdapterModule[]; readonly credentials: CredentialStore; readonly writeGate?: WriteGate };
}

// The resolution revision a command was prepared against; a key with no record binds as `None`.
export type ExpectedResolutionRevision = 'None' | number;

interface SaveBase extends ObservationKey {
  readonly expectedResolutionRevision: ExpectedResolutionRevision;
}

export type MarketDataSaveCommand =
  | (SaveBase & { readonly intention: 'RecordInitialManualMark'; readonly price: string })
  | (SaveBase & { readonly intention: 'CorrectMark'; readonly price: string; readonly reason: string })
  // A deliberate valuation over a provider Mark: it asks no reason and leaves no Correction Footprint (D11 P183).
  | (SaveBase & { readonly intention: 'OverrideManualValuation'; readonly price: string })
  | (SaveBase & { readonly intention: 'AssertUnavailable'; readonly reason: string })
  | (SaveBase & { readonly intention: 'WithdrawAcknowledgment'; readonly reason?: string });

export type MarketDataIssueCode =
  | 'InvalidInstrument'
  | 'InvalidDate'
  | 'InvalidInstant'
  | 'NotASession'
  | 'AfterExpiration'
  | 'SessionPolicyCoverage'
  | 'SessionNotCompleted'
  | 'InvalidPrice'
  | 'PriceNegative'
  | 'ReasonRequired'
  | 'ReasonTooLong'
  | 'CorrectionUnchanged'
  | 'NothingToCorrect'
  | 'NothingToOverride'
  | 'MarkExists'
  | 'NothingToWithdraw';

export interface MarketDataIssue {
  readonly field: 'instrumentKey' | 'tradingDate' | 'asOf' | 'earliestExposure' | 'price' | 'reason' | 'key';
  readonly code: MarketDataIssueCode;
  // Set when the issue concerns one entry of a multi-Instrument request.
  readonly instrumentKey?: string;
  // Set on a SessionPolicyCoverage issue for an as-of instant: the uncovered exchange date and the coverage.
  readonly date?: string;
  readonly coverage?: CoverageRange;
  // Set on a Historical NotASession issue: the latest session before the date and its close (A111).
  readonly latestSession?: { readonly tradingDate: string; readonly closeInstant: string };
}

export type MarketDataSaveResult =
  | {
      readonly kind: 'Saved';
      readonly key: ObservationKey;
      readonly resolution: MarkResolution;
      readonly resolutionRevision: number;
      readonly classification: 'Asserted' | 'Withdrawn';
      readonly acknowledgment: AcknowledgmentVersion;
      readonly binding: ObservationKey & { readonly expectedResolutionRevision: ExpectedResolutionRevision };
    }
  | {
      readonly kind: 'Saved';
      readonly key: ObservationKey;
      readonly resolution: MarkResolution;
      readonly resolutionRevision: number;
      // The saved-intention classification of the revision just appended.
      readonly classification: 'InitialManual' | 'Correction' | 'ManualOverride';
      readonly revision: MarkRevision;
      // The exact command binding that was accepted.
      readonly binding: ObservationKey & { readonly expectedResolutionRevision: ExpectedResolutionRevision };
    }
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataIssue[] }
  // The key changed since the command was prepared; nothing was written.
  | { readonly kind: 'Conflict'; readonly key: ObservationKey; readonly resolution: MarkResolution; readonly resolutionRevision: ExpectedResolutionRevision }
  | RuntimeNotWritable;

// What one entry of a prepare request asks for: the D4 intentions a single-key `save` accepts, as `{ kind, ...fields }`.
export type MarketDataPrepareIntention =
  | { readonly kind: 'RecordInitialManualMark'; readonly price: string }
  | { readonly kind: 'CorrectMark'; readonly price: string; readonly reason: string }
  | { readonly kind: 'OverrideManualValuation'; readonly price: string }
  | { readonly kind: 'AssertUnavailable'; readonly reason: string }
  | { readonly kind: 'WithdrawAcknowledgment'; readonly reason?: string };

export interface MarketDataPrepareEntry {
  readonly key: ObservationKey;
  readonly expectedRevision: ExpectedResolutionRevision;
  readonly intention: MarketDataPrepareIntention;
}

// 1 to 100 entries with distinct keys (A154).
export interface MarketDataPrepareRequest {
  readonly entries: readonly MarketDataPrepareEntry[];
}

export type MarketDataPrepareIssueCode = MarketDataIssueCode | 'DuplicateKey' | 'TooManyEntries';

// An issue of a prepare request: `entryIndex` names the entry it concerns, and is absent for the request as a whole.
export interface MarketDataPrepareIssue extends Omit<MarketDataIssue, 'code' | 'field'> {
  readonly entryIndex?: number;
  readonly field: MarketDataIssue['field'] | 'entries';
  readonly code: MarketDataPrepareIssueCode;
}

// One key's new record and what the key will report once the record is committed.
export type PreparedMarketDataEntry = {
  readonly key: ObservationKey;
  // The revision the key was read at, which applying rechecks inside the commit.
  readonly expectedRevision: ExpectedResolutionRevision;
  readonly record: ObservationRecord;
  readonly resolution: MarkResolution;
  readonly resolutionRevision: number;
} & (
  | { readonly classification: 'InitialManual' | 'Correction' | 'ManualOverride'; readonly revision: MarkRevision }
  | { readonly classification: 'Asserted' | 'Withdrawn'; readonly acknowledgment: AcknowledgmentVersion }
);

export interface PreparedMarketDataEffect {
  readonly kind: 'Prepared';
  readonly entries: readonly PreparedMarketDataEntry[];
}

// A key whose resolution revision is not the expected one, or an acknowledgment meeting an exact Mark.
export interface MarketDataConflictedKey {
  readonly entryIndex: number;
  readonly key: ObservationKey;
  readonly code: 'StaleRevision' | 'MarkExists';
  readonly resolution: MarkResolution;
  readonly resolutionRevision: ExpectedResolutionRevision;
}

export type MarketDataPrepareResult =
  | PreparedMarketDataEffect
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataPrepareIssue[] }
  // Every conflicted key, each with its current resolution; nothing was written.
  | { readonly kind: 'Conflict'; readonly keys: readonly MarketDataConflictedKey[] };

// A point context (A53): the Expected Mark Date comes from the as-of instant, the Review Date, or the date itself.
export type FrameContext =
  | { readonly kind: 'Current'; readonly asOf: string }
  | { readonly kind: 'Review'; readonly reviewDate: string }
  | { readonly kind: 'Historical'; readonly tradingDate: string };

export interface ResolveFramesQuery {
  readonly kind: 'ResolveFrames';
  readonly context: FrameContext;
  readonly instruments: readonly string[];
  // The snapshot a coordinator prepared against; the query then answers whether it still holds (A45).
  readonly expectedSnapshot?: string;
}

// The session a point context names, with no Instrument: Daily Review resolves its date and cutoff here.
export interface ResolveSessionQuery {
  readonly kind: 'ResolveSession';
  readonly context: FrameContext;
}

// One Instrument's completed sessions from `from` to `to`, ended at the context's session (A210).
export interface ReadSeriesQuery {
  readonly kind: 'ReadSeries';
  readonly context: FrameContext;
  readonly instrumentKey: string;
  readonly from: string;
  readonly to: string;
}

export type MarketDataQuery = ResolveFramesQuery | ResolveSessionQuery | ReadSeriesQuery;

// One completed session of a series: the effective Mark, or an explicit gap. Nothing is carried forward (A210).
export type SeriesPoint =
  | { readonly kind: 'Available'; readonly tradingDate: string; readonly closeInstant: string; readonly price: string; readonly revisionNumber: number; readonly resolutionRevision: number; readonly source: ObservationSource; readonly observedAt: string; readonly savedAt: string; readonly reason?: string; readonly overridden?: true; readonly bar?: FrameBar }
  | { readonly kind: 'Missing'; readonly tradingDate: string; readonly closeInstant: string; readonly bar?: FrameBar }
  | { readonly kind: 'AcknowledgedUnavailable'; readonly tradingDate: string; readonly closeInstant: string; readonly acknowledgment: AcknowledgmentVersion; readonly bar?: FrameBar };

// One point frame: an Instrument at one session, with that session's close and the next session once completed.
export interface MarkFrame {
  readonly instrumentKey: string;
  readonly tradingDate: string;
  readonly closeInstant: string;
  // The close of the session before this date: the Debt due boundary (A75).
  readonly previousCloseInstant: string;
  readonly nextSession?: { readonly tradingDate: string; readonly closeInstant: string };
  readonly resolution: MarkResolution;
  // The session's effective Daily Bar, beside the Mark; absent for a close-only session (T11.12).
  readonly bar?: FrameBar;
  // A Current frame's latest Provisional Price, held in memory (A331); never in the binding or the digest.
  readonly provisional?: ProvisionalPrice;
}

// One bound key: an Instrument's record at a date, at the resolution revision the frames read ('None' for no record).
interface BoundKey {
  readonly instrumentKey: string;
  readonly tradingDate: string;
  readonly resolutionRevision: ExpectedResolutionRevision;
}

export type EvidenceBinding = readonly BoundKey[];

export type MarketDataQueryResult =
  // The session's trading date, its regular open and its close, which is the Review Cutoff (P9).
  | { readonly kind: 'Session'; readonly tradingDate: string; readonly openInstant: string; readonly closeInstant: string }
  | { readonly kind: 'SnapshotUnchanged'; readonly snapshotId: string; readonly evidenceDigest: string }
  | { readonly kind: 'Series'; readonly instrumentKey: string; readonly points: readonly SeriesPoint[] }
  | {
      readonly kind: 'Frames';
      readonly frames: readonly MarkFrame[];
      // The close of the session before the resolved date, whether or not any frame is asked for (A75).
      readonly previousCloseInstant: string;
      // The resolutionRevision each frame's key was read at, by Instrument: the binding a save of it presents.
      readonly resolutionRevisions: Readonly<Record<string, ExpectedResolutionRevision>>;
      // The keys the frames were read under, opaque to callers: `bindEvidence` stages their recheck (A176).
      readonly evidenceBinding: EvidenceBinding;
      // Opaque token holding the session-policy revision and the evidence digest (A45).
      readonly snapshotId: string;
      readonly evidenceDigest: string;
    }
  // The snapshot a coordinator prepared against no longer holds: the current frames, never a blessing of the old ones.
  | {
      readonly kind: 'SnapshotChanged';
      readonly frames: readonly MarkFrame[];
      readonly previousCloseInstant: string;
      readonly snapshotId: string;
      readonly evidenceDigest: string;
    }
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataIssue[] };

// The latest price of an Instrument during a session that has not closed, held in memory only (D11 A331). It is never a
// Mark, a Bar, a binding or a digest entry, and it is dropped once its session completes.
export interface ProvisionalPrice {
  readonly instrumentKey: string;
  // The session the price belongs to: the as-of exchange date.
  readonly tradingDate: string;
  readonly price: string;
  // The provider's time stamp of the observation.
  readonly observedAt: string;
  readonly providerId: string;
}

// Recovery is asked at a Review Date or an as-of instant, with each Instrument's earliest exposure instant (A56).
export interface RecoverRequest {
  readonly context: Exclude<FrameContext, { kind: 'Historical' }>;
  readonly instruments: readonly { readonly instrumentKey: string; readonly earliestExposure: string }[];
}

export interface ResolvedKey extends ObservationKey {
  readonly resolution: MarkResolution;
  // The revision the key was read at: the optimistic binding a save of it presents.
  readonly resolutionRevision: ExpectedResolutionRevision;
}

// Sessions before the Review Date that lack an effective Mark: Missing and acknowledged ones are kept apart.
export interface HistoricalGaps {
  readonly instrumentKey: string;
  readonly missing: readonly string[];
  readonly acknowledged: readonly string[];
  // The resolutionRevision of each listed date, the binding a save of it presents.
  readonly revisions: Readonly<Record<string, ExpectedResolutionRevision>>;
  // The effective acknowledgment of each acknowledged date, as its resolution carries it.
  readonly acknowledgments: Readonly<Record<string, AcknowledgmentVersion>>;
  // The session close (an instant) of each listed date: only Market Data sees the session policy (decision 62).
  readonly closes: Readonly<Record<string, string>>;
}

// Transient: it is never stored and creates no fact.
export type RecoverDiagnostic =
  | { readonly kind: 'NotConfigured' | 'NeedsSetup' | 'NotWritable' }
  // The provider's own failures and what its observations lacked (A339); none holds a key, a URL or a body.
  | ProviderDiagnostic
  | ProviderEvidenceDiagnostic
  // The Instrument's relevance starts before the session policy's coverage: only covered sessions are listed (P8).
  | { readonly kind: 'SessionPolicyCoverage'; readonly instrumentKey: string; readonly coverage: CoverageRange };

export type RecoverResult =
  | {
      readonly kind: 'Recovered';
      readonly frames: readonly MarkFrame[];
      // The close of the session before the Review Date: the Debt due boundary, independent of the frames (A75).
      readonly previousCloseInstant: string;
      readonly resolutions: readonly ResolvedKey[];
      readonly gaps: readonly HistoricalGaps[];
      // The Review Date's Missing keys: the Marks task asks the trader for each (A56).
      readonly manualTasks: readonly ObservationKey[];
      readonly snapshotId: string;
      readonly evidenceDigest: string;
      readonly diagnostics: readonly RecoverDiagnostic[];
      // With a Current context: the Provisional Prices held for the Instruments asked, in key order (A331).
      readonly provisional?: readonly ProvisionalPrice[];
    }
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataIssue[] };

// One coordinator operation's reads (P78, P79): the date and close resolved once at open.
export interface MarketDataReadSession {
  readonly tradingDate: string;
  readonly closeInstant?: string;
  // The session after `tradingDate`, from the calendar alone; absent outside session-policy coverage (revision 92).
  readonly nextSessionDate?: string;
  // The session just before `tradingDate`, from the calendar alone; absent outside coverage (P110, revision 104).
  readonly previousSessionDate?: string;
  // The as-of exchange date: the as-of instant's date in the exchange's time zone, a session or not (P110, revision 104).
  readonly exchangeDate?: string;
  readonly covered: boolean;
  // The session's date, then an earlier one: a frame per Instrument asked, in the order asked, none outside coverage.
  frames(instruments: readonly string[]): Promise<readonly MarkFrame[]>;
  historicalFrames(date: string, instruments: readonly string[]): Promise<readonly MarkFrame[]>;
  // What `recover` returns for the Instruments at the session's date, without a provider fetch; each Instrument is scanned once.
  gaps(instruments: readonly { readonly instrumentKey: string; readonly earliestExposure: string }[]): Promise<readonly HistoricalGaps[]>;
  // The Instrument's completed sessions from `from` to `to` (ended at the session's date), each an effective Mark or an
  // explicit gap. It shares the gaps scan with `gaps`, so an Instrument's stored Marks are read once (A210).
  series(instrumentKey: string, from: string, to: string): Promise<readonly SeriesPoint[]>;
  // The close of the session an expiration date names, or of the latest session before it: the calendar alone, no stored read (decision 99).
  settlementTime(contract: OptionInstrument): Promise<SettlementTime>;
  // The session dates from `from` to `to`, both ends included: the calendar alone, no stored read (decision 128).
  sessionDatesBetween(from: string, to: string): SessionDates;
  // Every key the frames read, for `bindEvidence`, and one snapshot id per date read. Call it after the reads have resolved.
  binding(): { readonly evidenceBinding: EvidenceBinding; readonly snapshotIds: Readonly<Record<string, string>> };
}

// The session dates of a span, from the calendar alone; NotCovered names the first date the calendar does not reach and the calendar's coverage.
export type SessionDates = { readonly kind: 'Sessions'; readonly dates: readonly string[] } | { readonly kind: 'NotCovered'; readonly date: string; readonly coverage: CoverageRange };

export type SettlementTime = CalculationResult<Instant, Extract<UnavailableReason, { reason: 'SessionPolicyNotCovered' }>, never>;

export interface MarketData {
  save(command: MarketDataSaveCommand): Promise<MarketDataSaveResult>;
  // The read half of `save` for many keys: validates every entry, reads each key once in one snapshot, and builds
  // each new record. It writes nothing (P37).
  prepareEffects(request: MarketDataPrepareRequest): Promise<MarketDataPrepareResult>;
  // The write half: stages, per key, a check that the key is still at the revision prepared against and the new
  // record, in the coordinator's semantic transaction (P37).
  applyPreparedEffects(tx: SemanticTransaction, prepared: PreparedMarketDataEffect): void;
  // Stages, per bound key, a check that its record is still at the revision the Review frames were read at, named
  // `mark:<instrument>@<date>`, in the coordinator's semantic transaction (A176). Internal: not a facade operation.
  bindEvidence(tx: SemanticTransaction, evidenceBinding: EvidenceBinding): void;
  query(query: MarketDataQuery): Promise<MarketDataQueryResult>;
  // `withoutStale` reads each Instrument's date alone, with no earlier-Mark lookup for one missing on it: a Missing frame has no Stale context.
  openReadSession(context: FrameContext, options?: { readonly withoutStale?: boolean }): Promise<MarketDataReadSession>;
  recover(request: RecoverRequest): Promise<RecoverResult>;
  getProviderConfiguration(): Promise<ProviderConfigurationView>;
  configureProvider(command: ConfigureProviderCommand): Promise<ConfigureProviderResult>;
}

// The complete provider configuration at one revision (D11 A335). The credential is never in it: `keySaved` says only
// whether one is saved.
export interface ProviderConfigurationView {
  readonly state: 'Disabled' | 'Enabled' | 'NeedsSetup';
  readonly revision: ExpectedResolutionRevision;
  readonly providerId: string | null;
  readonly keySaved: boolean;
}

// The credential input is write-only: it goes to the credential store and nowhere else (D11 A334).
export interface ConfigureProviderCommand {
  readonly expectedRevision: ExpectedResolutionRevision;
  readonly change: { readonly kind: 'Enable'; readonly providerId: string; readonly apiKey: string } | { readonly kind: 'Disable' };
}

export interface ConfigureProviderIssue {
  readonly field: 'providerId' | 'apiKey';
  readonly code: 'UnknownProvider' | 'KeyRequired';
}

export type ConfigureProviderResult =
  | { readonly kind: 'Saved'; readonly view: ProviderConfigurationView }
  // The revision was saved but readiness refused the key write that follows it: `view` is read back as it now stands, and
  // `notApplied` names the part that did not happen (the key save of an Enable or replace, or the key removal of a Disable).
  | { readonly kind: 'PartlySaved'; readonly view: ProviderConfigurationView; readonly notApplied: 'KeySave' | 'KeyRemoval'; readonly refusal: RuntimeNotWritable }
  | { readonly kind: 'Rejected'; readonly issues: readonly ConfigureProviderIssue[] }
  // The configuration changed since the command was prepared: nothing was written.
  | { readonly kind: 'Conflict'; readonly view: ProviderConfigurationView }
  | RuntimeNotWritable;

const MAX_REASON = 500;
const MAX_ENTRIES = 100;

// The exact decimal text without redundant digits: "52.000" is stored as "52".
function normalizedPrice(price: string): string {
  const parsed = parseDecimal(price);
  return parsed.ok ? parsed.normalized : price;
}

// Drops persistence's write stamp so callers see exactly the stored observation.
function stripRevision(stored: Record<string, unknown> | undefined): ObservationRecord | undefined {
  if (!stored) return undefined;
  const record = { ...stored };
  delete record['revision'];
  return record as unknown as ObservationRecord;
}

const revisionOf = (record: ObservationRecord | undefined): ExpectedResolutionRevision => record?.resolutionRevision ?? 'None';

function conflictOf(key: ObservationKey, record: ObservationRecord | undefined): MarketDataSaveResult {
  return { kind: 'Conflict', key, resolution: resolve(record), resolutionRevision: revisionOf(record) };
}

// Rechecked inside the commit: the key is still at the revision the save read.
function keyUnchanged(key: ObservationKey, expected: ExpectedResolutionRevision): BindingCheck {
  return {
    name: `observation@${key.tradingDate}/${key.instrumentKey}`,
    store: 'observations',
    key: [key.tradingDate, key.instrumentKey],
    verify: (current) => (current === undefined ? 'None' : (current['resolutionRevision'] as number)) === expected,
  };
}

function canonicalContextOf(context: FrameContext): FrameContext {
  switch (context.kind) {
    case 'Current':
      return { kind: context.kind, asOf: context.asOf };
    case 'Review':
      return { kind: context.kind, reviewDate: context.reviewDate };
    case 'Historical':
      return { kind: context.kind, tradingDate: context.tradingDate };
  }
}

const SYMBOL = /^[A-Z][A-Z0-9.]{0,9}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// A well-shaped date must also be a real calendar day (2026-02-30 is not).
function isRealDate(text: string): boolean {
  const [y, m, d] = text.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// The Stale-context source with the resolutionRevision of its record: the revision the evidence binding holds (A176).
interface StaleSource {
  readonly context: StaleMarkContext;
  readonly resolutionRevision: number;
}

async function staleContextOf(tx: ReadTransaction, policy: SessionPolicy, key: ObservationKey): Promise<StaleMarkContext | undefined> {
  return (await staleSourceOf(tx, policy, key))?.context;
}

// The latest earlier date with an effective Mark for the instrument, by one reverse cursor request (A47).
async function staleSourceOf(tx: ReadTransaction, policy: SessionPolicy, key: ObservationKey): Promise<StaleSource | undefined> {
  const found = await tx.findLastFromIndex(
    'observations',
    'byInstrumentDate',
    IDBKeyRange.bound([key.instrumentKey], [key.instrumentKey, key.tradingDate], false, true),
    // A key the policy no longer counts as a session stays stored but is never selected (A40).
    (r) => {
      if (r['instrumentKey'] !== key.instrumentKey || (r['effectiveMarkId'] as string | null) === null) return false;
      const day = classifyDate(policy, r['tradingDate'] as string);
      return day !== 'Invalid' && day.kind === 'Session';
    },
  );
  const earlier = stripRevision(found);
  const mark = earlier?.marks.find((m) => m.revisionId === earlier.effectiveMarkId);
  const day = earlier && policy.classify(earlier.tradingDate);
  if (!earlier || !mark || day?.kind !== 'Session') return undefined;
  return {
    context: { tradingDate: earlier.tradingDate, price: mark.price, revisionId: mark.revisionId, revisionNumber: mark.revisionNumber, closeInstant: day.close },
    resolutionRevision: earlier.resolutionRevision,
  };
}

// An as-of instant must be a full ISO instant with an offset; a date-only or free-text value is not one.
function isInstant(value: string): boolean {
  try {
    Temporal.Instant.from(value);
    return true;
  } catch {
    return false;
  }
}

export function createMarketData(deps: MarketDataDeps): MarketData {
  // The key checks of P8, P9, and P10 (any well-formed Instrument on a completed covered
  // session), the price check of A37, and the reason check of A35, all reported together.
  // A date must be a real, covered, completed session.
  function validateDate(tradingDate: string): MarketDataIssue[] {
    if (!DATE.test(tradingDate) || !isRealDate(tradingDate)) return [{ field: 'tradingDate', code: 'InvalidDate' }];
    const day = deps.sessionPolicy.classify(tradingDate);
    if (day.kind === 'NotCovered') return [{ field: 'tradingDate', code: 'SessionPolicyCoverage' }];
    if (day.kind !== 'Session') return [{ field: 'tradingDate', code: 'NotASession' }];
    if (Temporal.Instant.compare(Temporal.Instant.from(deps.clock.now()), Temporal.Instant.from(day.completion)) < 0) return [{ field: 'tradingDate', code: 'SessionNotCompleted' }];
    return [];
  }

  function validateKey(command: ObservationKey): MarketDataIssue[] {
    const issues: MarketDataIssue[] = [];
    // A stock symbol or an unpadded OCC option key with a real expiration date (A99, decision 77).
    const instrument = instrumentOf(command.instrumentKey);
    const wellFormed = instrument.kind === 'Option' ? isRealDate(instrument.expiration) : SYMBOL.test(command.instrumentKey);
    if (!wellFormed) issues.push({ field: 'instrumentKey', code: 'InvalidInstrument' });
    issues.push(...validateDate(command.tradingDate));
    // A contract has no Mark after it expires (A115).
    if (wellFormed && instrument.kind === 'Option' && DATE.test(command.tradingDate) && expiredOn(instrument, command.tradingDate)) {
      issues.push({ field: 'tradingDate', code: 'AfterExpiration' });
    }
    return issues;
  }

  // The key, price, and reason checks of one prepare entry (A35, A37), all reported together.
  function validateEntry({ key, intention }: MarketDataPrepareEntry): MarketDataIssue[] {
    const issues = validateKey(key);
    if (intention.kind === 'RecordInitialManualMark' || intention.kind === 'CorrectMark' || intention.kind === 'OverrideManualValuation') {
      const price = parseDecimal(intention.price);
      if (!price.ok) issues.push({ field: 'price', code: 'InvalidPrice' });
      else if (price.normalized.startsWith('-')) issues.push({ field: 'price', code: 'PriceNegative' });
    }
    if (intention.kind === 'RecordInitialManualMark' || intention.kind === 'OverrideManualValuation') return issues;
    const reason = (intention.reason ?? '').trim();
    if (intention.kind !== 'WithdrawAcknowledgment' && reason === '') issues.push({ field: 'reason', code: 'ReasonRequired' });
    else if (reason.length > MAX_REASON) issues.push({ field: 'reason', code: 'ReasonTooLong' });
    return issues;
  }

  async function readConfigurationChain(): Promise<readonly ProviderConfigRevision[]> {
    return (await readConfigurationSnapshot()).chain;
  }

  // The chain with the content revision it was read at, which appending rechecks inside the commit.
  async function readConfigurationSnapshot() {
    const { value, binding } = await deps.persistence.readSnapshot(['providerConfig'], (tx) => tx.getAll('providerConfig'));
    const chain = (value as unknown as ProviderConfigRevision[]).sort((a, b) => a.revisionNumber - b.revisionNumber);
    return { chain, contentRevision: binding.contentRevision };
  }

  // The next revision of the chain, which only ever grows. The chain is keyed by revision id, so no record's
  // revision can bind its head; the commit instead refuses when the Workspace's content moved since the read.
  // A move that left the head alone (any other write) is retried, a moved head is the caller's Conflict.
  async function appendRevision(expectedRevision: 'None' | number, providerId: string, enabled: boolean) {
    for (let attempt = 0; ; attempt++) {
      const { chain, contentRevision } = await readConfigurationSnapshot();
      if (expectedRevision !== (chain.at(-1)?.revisionNumber ?? 'None')) return { kind: 'Conflict' as const };
      const revision: ProviderConfigRevision = { revisionId: deps.ids.next(), revisionNumber: chain.length + 1, providerId, enabled, savedAt: deps.clock.now() };
      const committed = await deps.persistence.commit({
        checks: [{ name: `providerConfig@${contentRevision}`, store: 'meta', key: 'content', verify: (current) => current?.['contentRevision'] === contentRevision }],
        writes: [{ op: 'add', store: 'providerConfig', value: { ...revision } }],
      });
      if (committed.kind === 'ConstraintViolation' || committed.kind === 'EarlyAutoCommitGuard') throw new Error(`provider configuration commit refused: ${committed.kind}`);
      if (committed.kind !== 'Conflict') return committed;
      if (attempt === 2) return { kind: 'Conflict' as const };
    }
  }

  // Removes the key of a provider whose head revision is Disabled; the refusal when readiness refuses, with nothing written.
  async function sweepLeftoverKey(providerId: string): Promise<RuntimeNotWritable | undefined> {
    if (!(await deps.pricing!.credentials.isSaved(providerId))) return undefined;
    const removed = await deps.pricing!.credentials.remove(providerId);
    return removed.kind === 'RuntimeNotWritable' ? removed : undefined;
  }

  async function readProviderConfiguration(): Promise<ProviderConfigurationView> {
    const head = (await readConfigurationChain()).at(-1);
    if (!head) return { state: 'Disabled', revision: 'None', providerId: null, keySaved: false };
    const keySaved = await deps.pricing!.credentials.isSaved(head.providerId);
    let state: ProviderConfigurationView['state'] = 'Disabled';
    if (head.enabled) state = keySaved ? 'Enabled' : 'NeedsSetup';
    return { state, revision: head.revisionNumber, providerId: head.providerId, keySaved };
  }

  async function latestRecord(key: ObservationKey): Promise<ObservationRecord | undefined> {
    const latest = await deps.persistence.readSnapshot(['observations'], async (tx) =>
      stripRevision(await tx.get('observations', [key.tradingDate, key.instrumentKey])),
    );
    return latest.value;
  }

  // The prepare entry intention a single-key save command asks for.
  function intentionOf(command: MarketDataSaveCommand): MarketDataPrepareIntention {
    switch (command.intention) {
      case 'RecordInitialManualMark':
      case 'OverrideManualValuation':
        return { kind: command.intention, price: command.price };
      case 'CorrectMark':
        return { kind: command.intention, price: command.price, reason: command.reason };
      case 'AssertUnavailable':
        return { kind: command.intention, reason: command.reason };
      case 'WithdrawAcknowledgment':
        return { kind: command.intention, ...(command.reason !== undefined && { reason: command.reason }) };
    }
  }

  // The sessions up to `lastHistorical` that an exposure makes relevant, and whether it precedes coverage.
  function relevantSessions(earliestExposure: string, lastHistorical: string) {
    const exposure = Temporal.Instant.from(earliestExposure);
    const exposureDate = exposure.toZonedDateTimeISO('UTC').toPlainDate().toString();
    const { coverage } = deps.sessionPolicy.identity;
    // Outside coverage there is a diagnostic, never a guessed session (P8): enumeration starts at the first covered date.
    const beforeCoverage = exposureDate < coverage.first;
    const from = beforeCoverage ? coverage.first : exposureDate;
    const sessions = deps.sessionPolicy.sessionsBetween(from, lastHistorical);
    // Relevance starts at the first session whose close is at or after the exposure.
    const relevant = sessions.ok ? sessions.value.filter((s) => Temporal.Instant.compare(Temporal.Instant.from(s.close), exposure) >= 0) : [];
    return { relevant, beforeCoverage };
  }

  // A session's resolution as a series point: the effective Mark, or an explicit gap with no price (A210).
  // An Available point carries the stored record's resolutionRevision, the binding a Correct of it presents (A290).
  // The session's effective Bar rides beside it, when the key has one (T11.12).
  function seriesPoint(tradingDate: string, closeInstant: string, resolution: MarkResolution, resolutionRevision: number, record: ObservationRecord | undefined): SeriesPoint {
    const bar = barOf(record);
    if (resolution.kind === 'Available') {
      const { price, revisionNumber, source, observedAt, savedAt, correctionReason, overridden } = resolution.mark;
      return { kind: 'Available', tradingDate, closeInstant, price, revisionNumber, resolutionRevision, source, observedAt, savedAt, ...(correctionReason !== undefined && { reason: correctionReason }), ...(overridden && { overridden }), ...bar };
    }
    if (resolution.kind === 'AcknowledgedUnavailable') return { kind: 'AcknowledgedUnavailable', tradingDate, closeInstant, acknowledgment: resolution.acknowledgment, ...bar };
    return { kind: 'Missing', tradingDate, closeInstant, ...bar };
  }

  // Per Instrument, the sessions before the Review Date without an effective Mark, from its relevance start (A56).
  // One bounded range read per Instrument, whatever the history length (A47).
  async function historicalGaps(tx: ReadTransaction, instruments: RecoverRequest['instruments'], reviewDate: string): Promise<{ gaps: HistoricalGaps[]; points: SeriesPoint[][]; diagnostics: RecoverDiagnostic[] }> {
    const lastHistorical = Temporal.PlainDate.from(reviewDate).subtract({ days: 1 }).toString();
    const { coverage } = deps.sessionPolicy.identity;
    // One request entry per Instrument: a Trade's earliest exposure governs (A56).
    const earliest = new Map<string, string>();
    for (const { instrumentKey, earliestExposure } of instruments) {
      const known = earliest.get(instrumentKey);
      if (known === undefined || Temporal.Instant.compare(Temporal.Instant.from(earliestExposure), Temporal.Instant.from(known)) < 0) earliest.set(instrumentKey, earliestExposure);
    }
    const value = await Promise.all(
        [...earliest]
          .map(([instrumentKey, earliestExposure]) => ({ instrumentKey, earliestExposure }))
          .sort((a, b) => (a.instrumentKey < b.instrumentKey ? -1 : 1))
          .map(async ({ instrumentKey, earliestExposure }) => {
            const { relevant, beforeCoverage } = relevantSessions(earliestExposure, lastHistorical);
            const stored = relevant.length === 0 ? [] : await tx.getAllFromIndex('observations', 'byInstrumentDate', IDBKeyRange.bound([instrumentKey, relevant[0]!.date], [instrumentKey, relevant[relevant.length - 1]!.date]));
            const storedOn = new Map(stored.map((r) => [r['tradingDate'] as string, r]));
            const resolutionOf = new Map([...storedOn].map(([date, r]) => [date, resolve(stripRevision(r))]));
            const kinds = relevant.map((s) => ({ date: s.date, kind: resolutionOf.get(s.date)?.kind ?? 'Missing' }));
            const gaps: HistoricalGaps = {
              instrumentKey,
              missing: kinds.filter((k) => k.kind === 'Missing').map((k) => k.date),
              acknowledged: kinds.filter((k) => k.kind === 'AcknowledgedUnavailable').map((k) => k.date),
              revisions: Object.fromEntries(
                kinds.filter((k) => k.kind !== 'Available').map((k) => [k.date, revisionOf(stripRevision(storedOn.get(k.date)))]),
              ),
              acknowledgments: Object.fromEntries(
                kinds.flatMap((k) => {
                  const resolution = resolutionOf.get(k.date);
                  return resolution?.kind === 'AcknowledgedUnavailable' ? [[k.date, resolution.acknowledgment]] : [];
                }),
              ),
              closes: Object.fromEntries(relevant.filter((s) => resolutionOf.get(s.date)?.kind !== 'Available').map((s) => [s.date, s.close])),
            };
            // The same read, as a series: every relevant session, an Available one with its effective Mark (A210).
            const points = relevant.map((s) => seriesPoint(s.date, s.close, resolutionOf.get(s.date) ?? { kind: 'Missing' }, storedOn.get(s.date)?.['resolutionRevision'] as number, stripRevision(storedOn.get(s.date))));
            return { gaps, beforeCoverage, points };
          }),
    );
    return {
      points: value.map((v) => v.points),
      gaps: value.map((v) => v.gaps),
      diagnostics: value.filter((v) => v.beforeCoverage).map((v): RecoverDiagnostic => ({ kind: 'SessionPolicyCoverage', instrumentKey: v.gaps.instrumentKey, coverage })),
    };
  }

  // Frames and gaps are read in one transaction, so a Mark saved meanwhile cannot show in one and not the other (A47).
  // The provider configuration is read in the same snapshot.
  async function readRecovery(request: RecoverRequest, day: Session) {
    const instruments = request.instruments.map((i) => i.instrumentKey);
    const sorted = [...new Set(instruments)].sort();
    const { value: read } = await deps.persistence.readSnapshot(['observations', 'providerConfig'], async (tx) => ({
      evidence: await frameEvidence(tx, day.date, sorted),
      historical: await historicalGaps(tx, request.instruments, day.date),
      configuration: (await tx.getAll('providerConfig')) as unknown as ProviderConfigRevision[],
    }));
    const queried = frameResult({ kind: 'ResolveFrames', context: request.context, instruments }, day, sorted, read.evidence);
    if (queried.kind !== 'Frames') return { kind: 'Rejected' as const, issues: queried.kind === 'Rejected' ? queried.issues : [] };
    const head = [...read.configuration].sort((a, b) => a.revisionNumber - b.revisionNumber).at(-1);
    return { kind: 'Read' as const, read, queried, head };
  }

  // The runs of consecutive sessions a provider is asked for, each of at most `maxSessions` sessions: a date that is no gap splits a run.
  function spansOf(dates: readonly string[], maxSessions: number): { from: string; to: string }[] {
    const sessions = deps.sessionPolicy.sessionsBetween(dates[0]!, dates.at(-1)!);
    const index = new Map((sessions.ok ? sessions.value : []).map((s, i) => [s.date, i]));
    const spans: { from: string; to: string; last: number; count: number }[] = [];
    for (const date of dates) {
      const i = index.get(date)!;
      const span = spans.at(-1);
      if (span && i === span.last + 1 && span.count < maxSessions) Object.assign(span, { to: date, last: i, count: span.count + 1 });
      else spans.push({ from: date, to: date, last: i, count: 1 });
    }
    return spans.map(({ from, to }) => ({ from, to }));
  }

  function providerOf(adapter: ProviderAdapterModule) {
    const { descriptor } = adapter;
    return adapter.create({ readCredential: deps.pricing!.credentials.readerFor(descriptor.providerId), baseUrl: descriptor.baseUrl,
      // The adapter cuts a span by sessions with the policy's calendar, so one adapter call is one request (A336).
      sessionsBetween: (from, to) => {
        const found = deps.sessionPolicy.sessionsBetween(from, to);
        return found.ok ? found.value.map((s) => s.date) : undefined;
      },
    });
  }

  // The Provisional Prices held, by Instrument (A331): memory only, so a reload drops them.
  const provisionalHeld = new Map<string, ProvisionalPrice>();

  // Every held price whose session has completed by the clock is dropped (A331).
  function dropCompleted() {
    const now = Temporal.Instant.from(deps.clock.now());
    for (const [key, held] of provisionalHeld) {
      const day = deps.sessionPolicy.classify(held.tradingDate);
      if (day.kind === 'Session' && Temporal.Instant.compare(now, Temporal.Instant.from(day.completion)) >= 0) provisionalHeld.delete(key);
    }
  }

  const exchangeDateOf = (asOf: string) => Temporal.Instant.from(asOf).toZonedDateTimeISO('America/New_York').toPlainDate().toString();

  // The Provisional Price held for an Instrument at an as-of instant: the one of the as-of exchange date's session.
  function provisionalAt(asOf: string, instrumentKey: string): ProvisionalPrice | undefined {
    dropCompleted();
    const held = provisionalHeld.get(instrumentKey);
    return held?.tradingDate === exchangeDateOf(asOf) ? held : undefined;
  }

  // The session of the as-of exchange date, when it has not closed at the as-of instant: the only one a price is fetched for.
  function openSessionAt(asOf: string): Session | undefined {
    const date = exchangeDateOf(asOf);
    const day = deps.sessionPolicy.classify(date);
    return day.kind === 'Session' && Temporal.Instant.compare(Temporal.Instant.from(asOf), Temporal.Instant.from(day.close)) < 0 ? day : undefined;
  }

  // Asks the provider for the latest price of each Instrument, and holds those stamped inside the session (A331, A332). No gap is asked and nothing is saved.
  async function fetchProvisional(adapter: ProviderAdapterModule, request: RecoverRequest, asOf: string): Promise<ProviderDiagnostic[]> {
    const session = openSessionAt(asOf);
    if (!session) return [];
    const keys = [...new Set(request.instruments.map((i) => i.instrumentKey))].sort();
    let answer: ProviderFetchResult;
    try {
      answer = await providerOf(adapter).fetchClosingObservations({ instruments: keys.map((instrumentKey) => ({ instrumentKey, span: { kind: 'Latest' as const } })) });
    } catch {
      // What an adapter threw is never shown: it could hold a URL or a key (A339).
      return [{ kind: 'Unreachable' }];
    }
    for (const o of answer.observations) {
      // A quote of another session, or stamped at or after the close, is no Provisional Price (A332).
      if (o.kind !== 'Quote' || !keys.includes(o.instrumentKey) || o.tradingDate !== session.date || Temporal.Instant.compare(Temporal.Instant.from(o.observedAt), Temporal.Instant.from(session.close)) >= 0) continue;
      // An older stamp than the one held does not replace it.
      const held = provisionalHeld.get(o.instrumentKey);
      if (held && held.tradingDate === o.tradingDate && Temporal.Instant.compare(Temporal.Instant.from(o.observedAt), Temporal.Instant.from(held.observedAt)) < 0) continue;
      provisionalHeld.set(o.instrumentKey, { instrumentKey: o.instrumentKey, tradingDate: o.tradingDate, price: o.price, observedAt: o.observedAt, providerId: adapter.descriptor.providerId });
    }
    return [...answer.diagnostics];
  }

  // Asks the provider for the Instruments' gaps (A336): Missing and acknowledged keys and the Review date's own key, never
  // a key with a Mark. A Review date is always a completed session (validateDate), so every date asked has completed.
  async function fetchFromProvider(adapter: ProviderAdapterModule, gaps: readonly HistoricalGaps[], frames: readonly MarkFrame[], request: RecoverRequest, day: Session) {
    const { descriptor } = adapter;
    const requested = new Set<string>();
    const entries = gaps.flatMap((gap) => {
      const exposure = request.instruments.filter((i) => i.instrumentKey === gap.instrumentKey).map((i) => i.earliestExposure).sort((a, b) => Temporal.Instant.compare(a, b))[0]!;
      const frame = frames.find((f) => f.instrumentKey === gap.instrumentKey);
      const reviewKey = frame && frame.resolution.kind !== 'Available' && relevantSessions(exposure, day.date).relevant.some((s) => s.date === day.date);
      const dates = [...gap.missing, ...gap.acknowledged, ...(reviewKey ? [day.date] : [])].sort();
      for (const date of dates) requested.add(`${date}|${gap.instrumentKey}`);
      return dates.length === 0 ? [] : spansOf(dates, descriptor.bounds.maxSessionsPerRequest).map((span) => ({ instrumentKey: gap.instrumentKey, span: { kind: 'Closing' as const, ...span } }));
    });
    // The latest sessions first, so a bound that leaves some unasked leaves the oldest.
    entries.sort((a, b) => {
      if (a.span.to !== b.span.to) return a.span.to < b.span.to ? 1 : -1;
      return a.instrumentKey < b.instrumentKey ? -1 : 1;
    });
    const provider = providerOf(adapter);
    const observations: ProviderObservation[] = [];
    const diagnostics: ProviderDiagnostic[] = [];
    let notWritable = false;
    // One recovery makes at most maxRequestsPerRecovery requests; what is left stays a gap (A336).
    const { maxInstrumentsPerRequest: perRequest, maxRequestsPerRecovery } = descriptor.bounds;
    const asked = Math.min(entries.length, perRequest * maxRequestsPerRecovery);
    for (let at = 0; at < asked; at += perRequest) {
      // Each request rechecks the gate: once the Workspace is not Writable nothing could be saved, so no more is asked (A337).
      if (at > 0 && (await deps.pricing!.writeGate?.recheck())) {
        notWritable = true;
        break;
      }
      let answer: ProviderFetchResult;
      try {
        answer = await provider.fetchClosingObservations({ instruments: entries.slice(at, Math.min(at + perRequest, asked)) });
      } catch {
        // What an adapter threw is never shown: it could hold a URL or a key (A339).
        diagnostics.push({ kind: 'Unreachable' });
        break;
      }
      observations.push(...answer.observations.filter((o) => requested.has(`${o.tradingDate}|${o.instrumentKey}`)));
      diagnostics.push(...answer.diagnostics);
      // A rate limit or a refused key would refuse the next request too.
      if (answer.diagnostics.some((d) => d.kind === 'RateLimited' || d.kind === 'Unauthorized')) break;
    }
    const left = [...new Set(entries.slice(asked).map((e) => e.instrumentKey))].sort();
    if (left.length > 0) diagnostics.push({ kind: 'Partial', instrumentKeys: left });
    return { observations, diagnostics, notWritable };
  }

  // Saves each key's provider evidence in one commit, each key bound to the revision it was read at (A337).
  async function saveProviderEvidence(providerId: string, observations: readonly ProviderObservation[]) {
    const byKey = new Map<string, { key: ObservationKey; observations: ProviderObservation[] }>();
    for (const o of observations) {
      const entry = byKey.get(`${o.tradingDate}|${o.instrumentKey}`) ?? { key: { instrumentKey: o.instrumentKey, tradingDate: o.tradingDate }, observations: [] };
      entry.observations.push(o);
      byKey.set(`${o.tradingDate}|${o.instrumentKey}`, entry);
    }
    const entries = [...byKey.values()];
    // A key that moved since it was read (a Manual Mark saved meanwhile) fails the commit whole: read and judge again, so
    // that key's provider evidence is dropped and the rest saved. Only another write in the same instant can keep this going.
    for (let attempt = 0; ; attempt++) {
      const { value: stored } = await deps.persistence.readSnapshot(['observations'], (tx) => Promise.all(entries.map(({ key }) => tx.get('observations', [key.tradingDate, key.instrumentKey]))));
      const now = deps.clock.now();
      const applied = entries.map(({ key, observations: own }, i) => {
        const record = stripRevision(stored[i]);
        return { key, record, result: applyProviderEvidence({ key, record, observations: own, providerId, sessionPolicy: deps.sessionPolicy, now, newId: () => deps.ids.next() }) };
      });
      const diagnostics: RecoverDiagnostic[] = applied.flatMap(({ result }) => result.diagnostics);
      const changed = applied.filter(({ result }) => result.changed);
      if (changed.length === 0) return { committed: false, diagnostics };
      const committed = await deps.persistence.commit({
        checks: changed.map(({ key, record }) => keyUnchanged(key, revisionOf(record))),
        writes: changed.map(({ result }) => ({ op: 'put' as const, store: 'observations' as const, value: { ...result.record! } })),
      });
      if (committed.kind === 'Conflict' && attempt < 2) continue;
      if (committed.kind === 'RuntimeNotWritable') diagnostics.push({ kind: 'NotWritable' });
      return { committed: committed.kind === 'Committed', diagnostics };
    }
  }

  // The day a frame context names, or why it names none.
  function resolveDay(context: ResolveFramesQuery['context']): { kind: 'Day'; day: Session } | { kind: 'Rejected'; issues: MarketDataIssue[] } {
  let day: Covered<Session>;
  if (context.kind === 'Current') {
    if (!isInstant(context.asOf)) return { kind: 'Rejected', issues: [{ field: 'asOf', code: 'InvalidInstant' }] };
    day = deps.sessionPolicy.latestCompleted(context.asOf);
  }
  else {
    const date = context.kind === 'Review' ? context.reviewDate : context.tradingDate;
    const issues = validateDate(date);
    if (issues.length > 0) {
      // A Historical NotASession carries the latest session before the date with its close (A111, extends A53).
      const latest = context.kind === 'Historical' && issues[0]?.code === 'NotASession' ? deps.sessionPolicy.previousSession(date) : undefined;
      if (latest?.ok) return { kind: 'Rejected', issues: [{ ...issues[0]!, latestSession: { tradingDate: latest.value.date, closeInstant: latest.value.close } }] };
      return { kind: 'Rejected', issues };
    }
    day = { ok: true, value: deps.sessionPolicy.classify(date) as Session };
  }
  if (!day.ok) return { kind: 'Rejected', issues: [{ field: 'asOf', code: 'SessionPolicyCoverage', date: day.diagnostic.date, coverage: day.diagnostic.coverage }] };
  return { kind: 'Day', day: day.value };
  }

  // The close of the session an expiration date names, or of the latest session before it; the calendar alone (decision 99).
  function calendarSettlementTime(contract: OptionInstrument): SettlementTime {
    const uncovered: SettlementTime = { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: contract, date: contract.expiration };
    const expiry = deps.sessionPolicy.classify(contract.expiration);
    if (expiry.kind === 'NotCovered') return uncovered;
    if (expiry.kind === 'Session') return { kind: 'Value', value: expiry.close };
    const latest = deps.sessionPolicy.previousSession(contract.expiration);
    return latest.ok ? { kind: 'Value', value: latest.value.close } : uncovered;
  }

  // The session dates of a span, from the calendar alone (decision 128).
  function calendarSessionDates(from: string, to: string): SessionDates {
    const found = deps.sessionPolicy.sessionsBetween(from, to);
    return found.ok ? { kind: 'Sessions', dates: found.value.map((session) => session.date) } : { kind: 'NotCovered', date: found.diagnostic.date, coverage: found.diagnostic.coverage };
  }

  // The read half of a frame query, inside the caller's read transaction.
  // One range read of the valuation date, then one reverse-cursor request per Missing Instrument (A47).
  function observationsOn(tx: ReadTransaction, date: string) {
    return tx.getAllInRange('observations', IDBKeyRange.bound([date], [date, []]));
  }

  // One Instrument's evidence at a date from the date's observations; the Stale context is a read only when it has no effective Mark.
  async function instrumentEvidence(tx: ReadTransaction, date: string, onDate: Awaited<ReturnType<typeof observationsOn>>, instrumentKey: string, withoutStale = false) {
    const record = recordOf(onDate, instrumentKey);
    return evidenceOf(date, instrumentKey, record, record?.effectiveMarkId || withoutStale ? undefined : await staleSourceOf(tx, deps.sessionPolicy, { instrumentKey, tradingDate: date }));
  }

  const recordOf = (onDate: Awaited<ReturnType<typeof observationsOn>>, instrumentKey: string) => stripRevision(onDate.find((r) => r['instrumentKey'] === instrumentKey));

  function evidenceOf(date: string, instrumentKey: string, record: ObservationRecord | undefined, source: StaleSource | undefined) {
    const bound: BoundKey[] = [{ instrumentKey, tradingDate: date, resolutionRevision: revisionOf(record) }];
    if (source) bound.push({ instrumentKey, tradingDate: source.context.tradingDate, resolutionRevision: source.resolutionRevision });
    return { record, stale: source?.context, bound };
  }

  async function frameEvidence(tx: ReadTransaction, date: string, instruments: readonly string[]) {
    const onDate = await observationsOn(tx, date);
    return Promise.all(instruments.map((instrumentKey) => instrumentEvidence(tx, date, onDate, instrumentKey)));
  }

  // The frames, digest, and snapshot id from evidence already read; computed after the read transaction closes (A45).
  function frameResult(query: ResolveFramesQuery, day: Session, instruments: readonly string[], evidence: Awaited<ReturnType<typeof frameEvidence>>): MarketDataQueryResult {
  // The next session is disclosed once it is completed at the as-of instant (the clock for a date context).
  const at = Temporal.Instant.from(query.context.kind === 'Current' ? query.context.asOf : deps.clock.now());
  const next = deps.sessionPolicy.nextSession(day.date);
  const nextSession =
    next.ok && Temporal.Instant.compare(at, Temporal.Instant.from(next.value.completion)) >= 0
      ? { tradingDate: next.value.date, closeInstant: next.value.close }
      : undefined;
  const previous = deps.sessionPolicy.previousSession(day.date);
  if (!previous.ok) return { kind: 'Rejected', issues: [{ field: 'asOf', code: 'SessionPolicyCoverage', date: previous.diagnostic.date, coverage: previous.diagnostic.coverage }] };
  const previousCloseInstant = previous.value.close;
  // The context is serialized from its known fields so the caller's property order and extra properties cannot change the digest.
  const canonicalContext = canonicalContextOf(query.context);
  // The digest is computed after the read transaction closes (A45). It carries the as-of instant's material effect: the completed next session.
  const evidenceDigest = bytesToHex(
    sha256(
      utf8ToBytes(
        JSON.stringify({
          request: { context: canonicalContext, date: day.date, instruments },
          policy: { id: deps.sessionPolicy.identity.id, revision: deps.sessionPolicy.identity.revision, digest: deps.sessionPolicy.identity.digest },
          nextSession: nextSession?.tradingDate ?? null,
          evidence: evidence.map(({ record, stale }) => [record?.effectiveMarkId ?? null, record?.effectiveAcknowledgmentId ?? null, stale?.revisionId ?? null, record?.effectiveBarId ?? null]),
        }),
      ),
    ),
  );
  const snapshotId = `mds1:${deps.sessionPolicy.identity.revision}:${evidenceDigest}`;
  if (query.expectedSnapshot === snapshotId) return { kind: 'SnapshotUnchanged', snapshotId, evidenceDigest };
  return {
    kind: query.expectedSnapshot === undefined ? 'Frames' : 'SnapshotChanged',
    previousCloseInstant,
    frames: instruments.map((instrumentKey, i) => ({
      instrumentKey,
      tradingDate: day.date,
      closeInstant: day.close,
      previousCloseInstant,
      ...(nextSession && { nextSession }),
      resolution: resolve(evidence[i]!.record, evidence[i]!.stale),
      ...barOf(evidence[i]!.record),
    })),
    resolutionRevisions: Object.fromEntries(instruments.map((instrumentKey, i) => [instrumentKey, revisionOf(evidence[i]!.record)])),
    evidenceBinding: evidence.flatMap(({ bound }) => bound),
    snapshotId,
    evidenceDigest,
  };
  }

  const marketData: MarketData = {
    async prepareEffects({ entries }) {
      if (entries.length > MAX_ENTRIES) return { kind: 'Rejected', issues: [{ field: 'entries', code: 'TooManyEntries' }] };
      const seen = new Set<string>();
      const issues = entries.flatMap((entry, entryIndex): MarketDataPrepareIssue[] => {
        const id = JSON.stringify([entry.key.tradingDate, entry.key.instrumentKey]);
        const duplicate = seen.has(id);
        seen.add(id);
        return [...validateEntry(entry), ...(duplicate ? [{ field: 'key', code: 'DuplicateKey' } as const] : [])].map((issue) => ({ ...issue, entryIndex }));
      });
      if (issues.length > 0) return { kind: 'Rejected', issues };
      const { value: read } = await deps.persistence.readSnapshot(['observations'], (tx) =>
        Promise.all(
          entries.map(async ({ key, intention }) => ({
            record: stripRevision(await tx.get('observations', [key.tradingDate, key.instrumentKey])),
            // An acknowledgment's resolution discloses the latest earlier Mark (A47).
            stale: intention.kind === 'AssertUnavailable' || intention.kind === 'WithdrawAcknowledgment' ? await staleContextOf(tx, deps.sessionPolicy, key) : undefined,
          })),
        ),
      );
      const conflicts = entries.flatMap(({ key, expectedRevision, intention }, entryIndex): MarketDataConflictedKey[] => {
        const { record } = read[entryIndex]!;
        // A first Mark over an exact Mark is as stale as a moved revision: the trader saw no Mark.
        const stale = revisionOf(record) !== expectedRevision || (intention.kind === 'RecordInitialManualMark' && record?.effectiveMarkId);
        const code = stale ? 'StaleRevision' : intention.kind === 'AssertUnavailable' && record?.effectiveMarkId ? 'MarkExists' : undefined;
        return code ? [{ entryIndex, key, code, resolution: resolve(record), resolutionRevision: revisionOf(record) }] : [];
      });
      if (conflicts.length > 0) return { kind: 'Conflict', keys: conflicts };
      const rejectionOf = (intention: MarketDataPrepareIntention,record: ObservationRecord | undefined): MarketDataIssue | undefined => {
        if (intention.kind === 'CorrectMark') {
          const effective = record?.marks.find((m) => m.revisionId === record.effectiveMarkId);
          if (!effective) return { field: 'price', code: 'NothingToCorrect' };
          if (effective.price === normalizedPrice(intention.price)) return { field: 'price', code: 'CorrectionUnchanged' };
          return undefined;
        }
        if (intention.kind === 'OverrideManualValuation') {
          const effective = record?.marks.find((m) => m.revisionId === record.effectiveMarkId);
          // Only a provider Mark is overridden: a Manual one is corrected, and a key with no Mark has nothing to override.
          return !effective || effective.source === 'Manual' ? { field: 'key', code: 'NothingToOverride' } : undefined;
        }
        if (intention.kind === 'WithdrawAcknowledgment' && resolve(record).kind !== 'AcknowledgedUnavailable') return { field: 'key', code: 'NothingToWithdraw' };
        return undefined;
      };
      const rejections = entries.flatMap(({ intention }, entryIndex): MarketDataPrepareIssue[] => {
        const issue = rejectionOf(intention, read[entryIndex]!.record);
        return issue ? [{ ...issue, entryIndex }] : [];
      });
      if (rejections.length > 0) return { kind: 'Rejected', issues: rejections };
      const prepared = entries.map((entry, i): PreparedMarketDataEntry => {
        const { key, intention } = entry;
        const { record: current, stale } = read[i]!;
        const savedAt = deps.clock.now();
        if (intention.kind === 'AssertUnavailable' || intention.kind === 'WithdrawAcknowledgment') {
          const reason = (intention.reason ?? '').trim();
          const asserting = intention.kind === 'AssertUnavailable';
          const acknowledgment: AcknowledgmentVersion = { versionId: deps.ids.next(), kind: asserting ? 'Asserted' : 'Withdrawn', ...(reason !== '' && { reason }), savedAt };
          const resolutionRevision = (current?.resolutionRevision ?? 0) + 1;
          const record: ObservationRecord = {
            ...key,
            resolutionRevision,
            marks: current?.marks ?? [],
            effectiveMarkId: current?.effectiveMarkId ?? null,
            bars: current?.bars ?? [],
            effectiveBarId: current?.effectiveBarId ?? null,
            acknowledgments: [...(current?.acknowledgments ?? []), acknowledgment],
            effectiveAcknowledgmentId: acknowledgment.versionId,
          };
          return { key, expectedRevision: entry.expectedRevision, record, resolution: resolve(record, stale), resolutionRevision, classification: acknowledgment.kind, acknowledgment };
        }
        const effective = current?.marks.find((m) => m.revisionId === current.effectiveMarkId);
        const base = { revisionId: deps.ids.next(), price: normalizedPrice(intention.price), source: 'Manual', observedAt: savedAt, savedAt } as const;
        const revision: MarkRevision & { readonly intention: 'InitialManual' | 'Correction' | 'ManualOverride' } = (() => {
          if (intention.kind === 'RecordInitialManualMark') return { ...base, revisionNumber: 1, intention: 'InitialManual' };
          const next = { ...base, revisionNumber: effective!.revisionNumber + 1, supersedes: effective!.revisionId };
          // A deliberate override asks no reason and leaves no Correction Footprint (D11 P183).
          if (intention.kind === 'OverrideManualValuation') return { ...next, intention: 'ManualOverride' };
          return {
            ...next,
            intention: 'Correction',
            reason: intention.reason.trim(),
            correctionFootprint: {
              key,
              effectDate: key.tradingDate,
              savedAt,
              domains: ['Valuation', 'ConditionStatus', 'Replay'],
              replayInterval: { from: key.tradingDate, to: key.tradingDate },
            },
          };
        })();
        const resolutionRevision = (current?.resolutionRevision ?? 0) + 1;
        const record: ObservationRecord = {
          ...key,
          resolutionRevision,
          marks: [...(current?.marks ?? []), revision],
          effectiveMarkId: revision.revisionId,
          bars: current?.bars ?? [],
          effectiveBarId: current?.effectiveBarId ?? null,
          acknowledgments: current?.acknowledgments ?? [],
          effectiveAcknowledgmentId: current?.effectiveAcknowledgmentId ?? null,
        };
        return { key, expectedRevision: entry.expectedRevision, record, resolution: resolve(record), resolutionRevision, classification: revision.intention, revision };
      });
      // A Mark prepared in this batch for an earlier date is the Stale context query will report once committed (A47, A154).
      const entriesWithStale = prepared.map((entry, i): PreparedMarketDataEntry => {
        if (!('acknowledgment' in entry)) return entry;
        let stale = read[i]!.stale;
        for (const other of prepared) {
          if (!('revision' in other) || other.key.instrumentKey !== entry.key.instrumentKey) continue;
          if (other.key.tradingDate >= entry.key.tradingDate || (stale && other.key.tradingDate < stale.tradingDate)) continue;
          const day = deps.sessionPolicy.classify(other.key.tradingDate);
          if (day.kind !== 'Session') continue;
          const { revisionId, revisionNumber, price } = other.revision;
          stale = { tradingDate: other.key.tradingDate, price, revisionId, revisionNumber, closeInstant: day.close };
        }
        return { ...entry, resolution: resolve(entry.record, stale) };
      });
      return { kind: 'Prepared', entries: entriesWithStale };
    },
    applyPreparedEffects(tx, prepared) {
      requireOpen(tx);
      for (const { key, expectedRevision, record } of prepared.entries) {
        tx.require(keyUnchanged(key, expectedRevision));
        tx.stage({ op: 'put', store: 'observations', value: { ...record } });
      }
    },
    bindEvidence(tx, evidenceBinding) {
      requireOpen(tx);
      for (const { instrumentKey, tradingDate, resolutionRevision } of evidenceBinding) {
        tx.require({
          name: `mark:${instrumentKey}@${tradingDate}`,
          store: 'observations',
          key: [tradingDate, instrumentKey],
          verify: (current) => (current?.['resolutionRevision'] ?? 'None') === resolutionRevision,
        });
      }
    },
    async query(query) {
      const resolved = resolveDay(query.context);
      if (resolved.kind === 'Rejected') return resolved;
      if (query.kind === 'ResolveSession') return { kind: 'Session', tradingDate: resolved.day.date, openInstant: resolved.day.open, closeInstant: resolved.day.close };
      if (query.kind === 'ReadSeries') {
        const session = await marketData.openReadSession(query.context);
        return { kind: 'Series', instrumentKey: query.instrumentKey, points: await session.series(query.instrumentKey, query.from, query.to) };
      }
      const instruments = [...new Set(query.instruments)].sort();
      const { value: evidence } = await deps.persistence.readSnapshot(['observations'], (tx) => frameEvidence(tx, resolved.day.date, instruments));
      return frameResult(query, resolved.day, instruments, evidence);
    },
    openReadSession(context, options) {
      // Opening reads nothing, so a context that names no day is a rejected promise rather than a throw.
      return Promise.resolve().then((): MarketDataReadSession => {
      const resolved = resolveDay(context);
      if (resolved.kind === 'Rejected') {
        // Outside coverage the session still opens, at the as-of exchange date; any other rejection names no day to read.
        if (!resolved.issues.some((issue) => issue.code === 'SessionPolicyCoverage')) throw new Error(`no read session for ${JSON.stringify(context)}`);
        const tradingDate =
          context.kind === 'Current' ? Temporal.Instant.from(context.asOf).toZonedDateTimeISO('America/New_York').toPlainDate().toString() : context.kind === 'Review' ? context.reviewDate : context.tradingDate;
        return { tradingDate, ...(context.kind === 'Current' && { exchangeDate: tradingDate }), covered: false, frames: () => Promise.resolve([]), historicalFrames: () => Promise.resolve([]), gaps: () => Promise.resolve([]), series: () => Promise.resolve([]), settlementTime: (contract) => Promise.resolve(calendarSettlementTime(contract)), sessionDatesBetween: calendarSessionDates, binding: () => ({ evidenceBinding: [], snapshotIds: {} }) };
      }
      const { day } = resolved;
      // The reads asked of a date in one synchronous run share one read snapshot, as `recover` reads a date's frames, Stale
      // contexts and gaps in one (A193); a later run is a second snapshot, opened only when it has something left to read.
      type Evidence = ReturnType<typeof evidenceOf>;
      type Waiting<T> = { readonly resolve: (value: T) => void; readonly reject: (reason: unknown) => void; readonly promise: Promise<T> };
      const waiting = <T,>(): Waiting<T> => {
        let settle!: Pick<Waiting<T>, 'resolve' | 'reject'>;
        const promise = new Promise<T>((resolve, reject) => { settle = { resolve, reject }; });
        return { ...settle, promise };
      };
      // A scan's exposure is the earliest any call in its batch asked.
      // One scan's one read: the gaps `gaps` answers and the series `series` answers.
      type Scanned = HistoricalGaps & { readonly points: readonly SeriesPoint[] };
      interface Scan { exposure: string; readonly asked: Waiting<Scanned> }
      interface Batch { readonly evidence: Map<string, Waiting<Evidence>>; readonly scans: Map<string, Scan> }
      const observed = new Map<string, Awaited<ReturnType<typeof observationsOn>>>();
      const collecting = new Map<string, Batch>();
      const running = new Map<string, Promise<void>>();
      async function readBatch(date: string, batch: Batch) {
        const keys = [...batch.evidence.keys()].sort();
        const scanned = [...batch.scans.keys()].sort();
        const known = observed.get(date);
        // With the date's observations in hand, a snapshot is needed only for a Stale lookup or a scan.
        const staleNeeded = !options?.withoutStale && known !== undefined && keys.some((key) => !recordOf(known, key)?.effectiveMarkId);
        if (known !== undefined && !staleNeeded && scanned.length === 0) {
          keys.forEach((key) => batch.evidence.get(key)!.resolve(evidenceOf(date, key, recordOf(known, key), undefined)));
          return;
        }
        const { value } = await deps.persistence.readSnapshot(['observations'], async (tx) => {
          // A scan alone reads no frame, so it reads none of the date's observations.
          const onDate = known ?? (keys.length > 0 ? await observationsOn(tx, date) : undefined);
          const evidence = onDate ? await Promise.all(keys.map((key) => instrumentEvidence(tx, date, onDate, key, options?.withoutStale))) : [];
          const gaps = await Promise.all(scanned.map((instrumentKey) => historicalGaps(tx, [{ instrumentKey, earliestExposure: batch.scans.get(instrumentKey)!.exposure }], date).then(({ gaps, points }): Scanned => ({ ...gaps[0]!, points: points[0]! }))));
          return { onDate, evidence, gaps };
        });
        if (value.onDate) observed.set(date, value.onDate);
        keys.forEach((key, i) => batch.evidence.get(key)!.resolve(value.evidence[i]!));
        scanned.forEach((key, i) => batch.scans.get(key)!.asked.resolve(value.gaps[i]!));
      }
      // The batch collecting a date's reads is read in a microtask, after the run that asked has asked everything it will.
      function batchOf(date: string): Batch {
        let batch = collecting.get(date);
        if (!batch) {
          const made: Batch = { evidence: new Map(), scans: new Map() };
          batch = made;
          collecting.set(date, made);
          void Promise.resolve().then(() => {
            collecting.delete(date);
            // A date's batches are read one after another, so a later one sees what the earlier read.
            const read = (running.get(date) ?? Promise.resolve()).then(() => readBatch(date, made)).catch((error: unknown) => {
              for (const asked of [...made.evidence.values(), ...[...made.scans.values()].map((scan) => scan.asked)]) asked.reject(error);
            });
            running.set(date, read);
          });
        }
        return batch;
      }
      // Each Instrument's evidence at a date, with its Stale context looked up at most once.
      const evidence = new Map<string, Promise<Evidence>>();
      const evidenceAt = (date: string, instrumentKey: string) => {
        const id = JSON.stringify([date, instrumentKey]);
        let read = evidence.get(id);
        if (!read) {
          const asked = waiting<Evidence>();
          batchOf(date).evidence.set(instrumentKey, asked);
          read = asked.promise;
          evidence.set(id, read);
        }
        return read;
      };
      // What the session has read, per date, for its binding.
      const readOn = new Map<string, { context: FrameContext; day: Session; evidence: Map<string, ReturnType<typeof evidenceOf>> }>();
      // Each Instrument's frame is the one `ResolveFrames` gives it alone, in the order asked.
      // The evidence a date's reads give, recorded for the binding; a frame needs a previous session, the evidence does not.
      const evidenceFor = async (at: FrameContext, atDay: Session, instruments: readonly string[]) => {
        const read = await Promise.all(instruments.map((instrumentKey) => evidenceAt(atDay.date, instrumentKey)));
        const scope = readOn.get(atDay.date) ?? { context: at, day: atDay, evidence: new Map() };
        readOn.set(atDay.date, scope);
        instruments.forEach((instrumentKey, i) => scope.evidence.set(instrumentKey, read[i]!));
        return read;
      };
      const framesAt = async (at: FrameContext, atDay: Session, instruments: readonly string[]) => {
        const read = await evidenceFor(at, atDay, instruments);
        return instruments.flatMap((instrumentKey, i) => {
          const framed = frameResult({ kind: 'ResolveFrames', context: at, instruments: [instrumentKey] }, atDay, [instrumentKey], [read[i]!]);
          if (framed.kind !== 'Frames') return [];
          // A Provisional Price rides on a Current frame beside the evidence: it is in no binding and no digest (A331).
          const provisional = at.kind === 'Current' ? provisionalAt(at.asOf, instrumentKey) : undefined;
          return provisional ? framed.frames.map((frame) => ({ ...frame, provisional })) : framed.frames;
        });
      };
      // Each Instrument's scan starts at the earliest exposure asked of it in its batch. A call whose first relevant session is
      // at or after the cached scan's reuses it, narrowed to its own; a call that starts at an earlier session than a read scan's
      // scans again and replaces it. Exposures within one session read the same sessions, so they share a scan, as `series` and `gaps` do.
      const lastHistorical = Temporal.PlainDate.from(day.date).subtract({ days: 1 }).toString();
      const firstSessionOf = (exposure: string) => relevantSessions(exposure, lastHistorical).relevant[0]?.date ?? '';
      const scans = new Map<string, { readonly batch: Batch; readonly scan: Scan }>();
      const scanOf = (instrumentKey: string, exposure: string) => {
        const cached = scans.get(instrumentKey);
        const earlier = cached !== undefined && firstSessionOf(exposure) < firstSessionOf(cached.scan.exposure);
        if (cached && !earlier) return cached.scan.asked.promise;
        const batch = batchOf(day.date);
        // A scan still collecting in this batch is lowered to the earlier exposure, so the batch reads once.
        if (cached && cached.batch === batch) {
          cached.scan.exposure = exposure;
          return cached.scan.asked.promise;
        }
        const scan: Scan = { exposure, asked: waiting<Scanned>() };
        batch.scans.set(instrumentKey, scan);
        scans.set(instrumentKey, { batch, scan });
        return scan.asked.promise;
      };
      // The keys the answered gap lookups listed, each once.
      const gapKeys = new Map<string, BoundKey>();
      // The calendar alone: unlike a frame's `nextSession`, it is named before that session completes.
      const next = deps.sessionPolicy.nextSession(day.date);
      const previous = deps.sessionPolicy.previousSession(day.date);
      return {
        tradingDate: day.date,
        closeInstant: day.close,
        ...(next.ok && { nextSessionDate: next.value.date }),
        ...(previous.ok && { previousSessionDate: previous.value.date }),
        ...(context.kind === 'Current' && { exchangeDate: Temporal.Instant.from(context.asOf).toZonedDateTimeISO('America/New_York').toPlainDate().toString() }),
        covered: true,
        frames: (instruments) => framesAt(context, day, instruments),
        // Keys and snapshot ids as one `ResolveFrames` per date over every Instrument read on it gives them.
        binding() {
          const scopes = [...readOn.values()].map(({ context: at, day: atDay, evidence: read }) => {
            const instruments = [...read.keys()].sort();
            const evidence = instruments.map((instrumentKey) => read.get(instrumentKey)!);
            const framed = frameResult({ kind: 'ResolveFrames', context: at, instruments }, atDay, instruments, evidence);
            return { date: atDay.date, evidence, snapshotId: framed.kind === 'Frames' ? framed.snapshotId : undefined };
          });
          return {
            evidenceBinding: [...scopes.flatMap(({ evidence }) => evidence.flatMap(({ bound }) => bound)), ...gapKeys.values()],
            snapshotIds: Object.fromEntries(scopes.flatMap(({ date, snapshotId }) => (snapshotId === undefined ? [] : [[date, snapshotId]]))),
          };
        },
        settlementTime: (contract) => Promise.resolve(calendarSettlementTime(contract)),
        sessionDatesBetween: calendarSessionDates,
        async series(instrumentKey, from, to) {
          // The series ends at the session's own date, the last completed session.
          const end = to < day.date ? to : day.date;
          if (from > end) return [];
          // The scan starts at the first session on or after `from`, so a scan another call made from an exposure within it is reused.
          const first = relevantSessions(`${from}T00:00:00Z`, lastHistorical).relevant[0];
          // Both reads are asked in this one run, so they share one read snapshot.
          const scanning = first === undefined ? undefined : scanOf(instrumentKey, first.close);
          const reading = end < day.date ? undefined : evidenceFor(context, day, [instrumentKey]);
          // Awaited together: when the batch's read fails, both reject, and neither is left unobserved.
          const [scan, evidence] = await Promise.all([scanning, reading]);
          const scanned = scan === undefined ? [] : scan.points.filter((p) => p.tradingDate >= from && p.tradingDate <= end);
          const [read] = evidence ?? [];
          return read === undefined ? scanned : [...scanned, seriesPoint(day.date, day.close, resolve(read.record, read.stale), read.record?.resolutionRevision ?? 0, read.record)];
        },
        gaps(instruments) {
          const earliest = new Map<string, string>();
          for (const { instrumentKey, earliestExposure } of instruments) {
            const known = earliest.get(instrumentKey);
            if (known === undefined || Temporal.Instant.compare(Temporal.Instant.from(earliestExposure), Temporal.Instant.from(known)) < 0) earliest.set(instrumentKey, earliestExposure);
          }
          return Promise.all(
            [...earliest]
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(async ([instrumentKey, earliestExposure]) => {
                // An exposure with no relevant session reads nothing, as recover does.
                const none = relevantSessions(earliestExposure, lastHistorical).relevant.length === 0;
                const gaps: Scanned = none ? { instrumentKey, missing: [], acknowledged: [], revisions: {}, acknowledgments: {}, closes: {}, points: [] } : await scanOf(instrumentKey, earliestExposure);
                const exposure = Temporal.Instant.from(earliestExposure);
                const relevant = (date: string) => Temporal.Instant.compare(Temporal.Instant.from(gaps.closes[date]!), exposure) >= 0;
                const only = <T,>(byDate: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(byDate).filter(([date]) => relevant(date)));
                const answer = {
                  instrumentKey,
                  missing: gaps.missing.filter(relevant),
                  acknowledged: gaps.acknowledged.filter(relevant),
                  revisions: only(gaps.revisions),
                  acknowledgments: only(gaps.acknowledgments),
                  closes: only(gaps.closes),
                };
                // What each answer lists is bound, as a save of recover's gaps binds them.
                for (const [tradingDate, resolutionRevision] of Object.entries(answer.revisions)) gapKeys.set(`${instrumentKey}@${tradingDate}`, { instrumentKey, tradingDate, resolutionRevision });
                return answer;
              }),
          );
        },
        historicalFrames(date, instruments) {
          if (date === day.date) return framesAt(context, day, instruments);
          // A date after the session's own would let a valuation read evidence from after it, covered or not.
          if (date > day.date) return Promise.reject(new Error(`no frames for ${date}, after the session's ${day.date}`));
          const historical: FrameContext = { kind: 'Historical', tradingDate: date };
          const dated = resolveDay(historical);
          if (dated.kind === 'Day') return framesAt(historical, dated.day, instruments);
          // Outside coverage a date has no frames, as Trade Views absorbs it today; any other rejection is a caller error.
          if (dated.issues.some((issue) => issue.code === 'SessionPolicyCoverage')) return Promise.resolve([]);
          return Promise.reject(new Error(`no frames for ${date}`));
        },
      };
      });
    },
    async save(command) {
      const key: ObservationKey = { instrumentKey: command.instrumentKey, tradingDate: command.tradingDate };
      const binding = { ...key, expectedResolutionRevision: command.expectedResolutionRevision };
      const prepared = await marketData.prepareEffects({ entries: [{ key, expectedRevision: command.expectedResolutionRevision, intention: intentionOf(command) }] });
      // One entry cannot produce a request-level or duplicate issue, so every issue here is one `save` already reported.
      if (prepared.kind === 'Rejected') return { kind: 'Rejected', issues: prepared.issues.map(({ field, code }) => ({ field, code }) as MarketDataIssue) };
      if (prepared.kind === 'Conflict') {
        const [conflict] = prepared.keys;
        if (conflict!.code === 'MarkExists') return { kind: 'Rejected', issues: [{ field: 'key', code: 'MarkExists' }] };
        return { kind: 'Conflict', key, resolution: conflict!.resolution, resolutionRevision: conflict!.resolutionRevision };
      }
      const tx = beginSemanticTransaction();
      marketData.applyPreparedEffects(tx, prepared);
      const { checks, writes } = tx.close();
      const committed = await deps.persistence.commit({ checks, writes });
      if (committed.kind === 'RuntimeNotWritable') return committed;
      if (committed.kind !== 'Committed') return conflictOf(key, await latestRecord(key));
      const [entry] = prepared.entries;
      const { resolution, resolutionRevision } = entry!;
      if ('revision' in entry!) return { kind: 'Saved', key, resolution, resolutionRevision, classification: entry.classification, revision: entry.revision, binding };
      return { kind: 'Saved', key, resolution, resolutionRevision, classification: entry!.classification, acknowledgment: entry!.acknowledgment, binding };
    },
    getProviderConfiguration: readProviderConfiguration,
    // Calls run one at a time in this module, so a newer Enable's revision and key cannot land between a Disable's
    // revision and its key removal (the credential store is a separate database, so no one transaction covers both).
    // Another tab is not covered; the head recheck before the removal narrows that window.
    // The turn is the credential store's, so a Restore's credential clear and switch wait in the same queue.
    // Without pricing there is no credential store, so nothing to queue behind and no provider to enable.
    configureProvider: (command) => (deps.pricing ? deps.pricing.credentials.exclusive.bind(deps.pricing.credentials) : (work: () => Promise<ConfigureProviderResult>) => work())(async () => {
        const chain = await readConfigurationChain();
        if (command.expectedRevision !== (chain.at(-1)?.revisionNumber ?? 'None')) return { kind: 'Conflict', view: await readProviderConfiguration() };
        if (command.change.kind === 'Disable') {
          const head = chain.at(-1);
          if (!head) return { kind: 'Saved', view: await readProviderConfiguration() };
          // A Disabled head with a key still saved is a removal an earlier call was refused: finish it now.
          if (!head.enabled) return (await sweepLeftoverKey(head.providerId)) ?? { kind: 'Saved', view: await readProviderConfiguration() };
          // The revision first, since its commit can be refused by the head check and a refused Disable must not delete the key.
          const committed = await appendRevision(command.expectedRevision, head.providerId, false);
          if (committed.kind === 'Conflict') return { kind: 'Conflict', view: await readProviderConfiguration() };
          if (committed.kind !== 'Committed') return committed;
          // A newer revision from another tab means the key is no longer this Disable's to remove.
        if ((await readConfigurationChain()).at(-1)?.revisionNumber !== head.revisionNumber + 1) return { kind: 'Saved', view: await readProviderConfiguration() };
        const removed = await deps.pricing!.credentials.remove(head.providerId);
          if (removed.kind === 'RuntimeNotWritable') return { kind: 'PartlySaved', view: await readProviderConfiguration(), notApplied: 'KeyRemoval', refusal: removed };
          return { kind: 'Saved', view: await readProviderConfiguration() };
        }
        const { providerId } = command.change;
        const apiKey = command.change.apiKey.trim();
        const issues: ConfigureProviderIssue[] = [];
        if (!deps.pricing?.providers.some((p) => p.providerId === providerId)) issues.push({ field: 'providerId', code: 'UnknownProvider' });
        if (apiKey === '') issues.push({ field: 'apiKey', code: 'KeyRequired' });
        if (issues.length > 0) return { kind: 'Rejected', issues };
        // A key an earlier refused Disable left behind a Disabled revision goes before anything is written.
        const head = chain.at(-1);
        if (head && !head.enabled) {
          const refused = await sweepLeftoverKey(head.providerId);
          if (refused) return refused;
        }
        // The revision first, then the key: a failure between them leaves an enabled provider with no key, which reads Needs Setup.
        const committed = await appendRevision(command.expectedRevision, providerId, true);
        if (committed.kind === 'Conflict') return { kind: 'Conflict', view: await readProviderConfiguration() };
        if (committed.kind !== 'Committed') return committed;
        const saved = await deps.pricing!.credentials.save(providerId, apiKey);
        if (saved.kind === 'RuntimeNotWritable') return { kind: 'PartlySaved', view: await readProviderConfiguration(), notApplied: 'KeySave', refusal: saved };
        return { kind: 'Saved', view: await readProviderConfiguration() };
    }),
    async recover(request) {
      const invalid = request.instruments.filter((i) => !isInstant(i.earliestExposure));
      if (invalid.length > 0) {
        return { kind: 'Rejected', issues: invalid.map((i) => ({ field: 'earliestExposure', code: 'InvalidInstant', instrumentKey: i.instrumentKey })) };
      }
      const resolved = resolveDay(request.context);
      if (resolved.kind === 'Rejected') return resolved;
      let current = await readRecovery(request, resolved.day);
      if (current.kind === 'Rejected') return current;
      const { head } = current;
      const adapter = head?.enabled ? deps.pricing?.adapters?.find((a) => a.descriptor.providerId === head.providerId) : undefined;
      // An enabled head whose adapter is not installed is as good as none.
      const keySaved = adapter ? await deps.pricing!.credentials.isSaved(adapter.descriptor.providerId) : false;
      const configDiagnostics: RecoverDiagnostic[] = [];
      if (!adapter) configDiagnostics.push({ kind: 'NotConfigured' });
      else if (!keySaved) configDiagnostics.push({ kind: 'NeedsSetup' });
      const providerDiagnostics: RecoverDiagnostic[] = [];
      // Only a Review's gaps are fetched: a Current context has the Provisional Price path (A331).
      if (adapter && keySaved && request.context.kind === 'Review') {
        // Outside Writable nothing is fetched: it could not be saved (A337).
        if (await deps.pricing!.writeGate?.recheck()) providerDiagnostics.push({ kind: 'NotWritable' });
        else {
          const fetched = await fetchFromProvider(adapter, current.read.historical.gaps, current.queried.frames, request, resolved.day);
          providerDiagnostics.push(...fetched.diagnostics);
          if (fetched.notWritable) providerDiagnostics.push({ kind: 'NotWritable' });
          const saved = await saveProviderEvidence(adapter.descriptor.providerId, fetched.observations);
          // The fetch may already have reported NotWritable for the same loss.
          providerDiagnostics.push(...saved.diagnostics.filter((d) => d.kind !== 'NotWritable' || !fetched.notWritable));
          // The Workspace is read again whether or not this recovery saved: the result shows the saved Marks, or a Manual Mark saved meanwhile, not the ones before the fetch.
          const reread = await readRecovery(request, resolved.day);
          if (reread.kind === 'Rejected') return reread;
          current = reread;
        }
      }
      const asOf = request.context.kind === 'Current' ? request.context.asOf : undefined;
      if (adapter && keySaved && asOf !== undefined) providerDiagnostics.push(...(await fetchProvisional(adapter, request, asOf)));
      const { read, queried } = current;
      return {
        kind: 'Recovered',
        frames: queried.frames,
        previousCloseInstant: queried.previousCloseInstant,
        resolutions: queried.frames.map(({ instrumentKey, tradingDate, resolution }, i) => ({ instrumentKey, tradingDate, resolution, resolutionRevision: revisionOf(read.evidence[i]!.record) })),
        gaps: read.historical.gaps,
        manualTasks: queried.frames.filter((f) => f.resolution.kind === 'Missing').map(({ instrumentKey, tradingDate }) => ({ instrumentKey, tradingDate })),
        snapshotId: queried.snapshotId,
        evidenceDigest: queried.evidenceDigest,
        diagnostics: [...configDiagnostics, ...read.historical.diagnostics, ...providerDiagnostics],
        ...(asOf !== undefined && { provisional: [...new Set(request.instruments.map((i) => i.instrumentKey))].sort().flatMap((key) => provisionalAt(asOf, key) ?? []) }),
      };
    },
  };
  return marketData;
}
