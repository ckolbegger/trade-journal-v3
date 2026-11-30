// The mature dataset profile (D1 plan, section 1.3) and the capacity projection over it
// (decision 18): M is the projected on-disk size of a mature Workspace; the requirement is 3 × M.

export const BASIS_FILE = 'src/delivery/capacity-basis.json';

// What `measure:capacity:reset-basis` records for one engine.
export interface EngineMeasurement {
  readonly engine: string;
  readonly version: string;
  readonly plans: number;
  // estimate().usage delta per Trade together with its Plan Reflection Entry.
  readonly bytesPerTradeWithReflection: number;
  // Stored JSON bytes per Trade document plus its Plan Reflection Entry and obligation record.
  readonly jsonBytesPerTradeWithReflection: number;
  // On-disk bytes per JSON byte for this engine's own records.
  readonly overheadRatio: number;
  // Stored JSON bytes per Catalog record (Institution, Account, Strategy).
  readonly jsonBytesPerCatalogRecord: number;
  // The Open phase (D2): Plans opened with Position Changes, their Executions and reflections.
  readonly openTrades: number;
  readonly positionChanges: number;
  readonly executions: number;
  readonly reflectionEntries: number;
  readonly reflectionDeclines: number;
  readonly usageAfterOpen: number;
  // On-disk bytes per JSON byte over the Open phase (estimate().usage delta / JSON delta).
  readonly positionChangeOverheadRatio: number;
  readonly jsonBytesPerPositionChange: number;
  readonly jsonBytesPerExecution: number;
  // A Position Change Reflection settled at capture: its Entry or decline plus its obligation record.
  readonly jsonBytesPerReflectionCompletedAtCapture: number;
  readonly jsonBytesPerReflectionDeclinedAtCapture: number;
  // Each kind's JSON bytes × the Open phase's overhead ratio.
  readonly bytesPerPositionChange: number;
  readonly bytesPerExecution: number;
  readonly bytesPerReflectionCompletedAtCapture: number;
  readonly bytesPerReflectionDeclinedAtCapture: number;
  // The Review phase (D4): Marks (some corrected), acknowledgments, and Daily Trade Review Actions,
  // each stored JSON per record and scaled by the phase's own on-disk overhead.
  readonly marks: number;
  readonly correctedMarks: number;
  readonly acknowledgments: number;
  readonly actions: number;
  // On-disk bytes per JSON byte over the Review phase (estimate().usage delta / JSON delta).
  readonly reviewOverheadRatio: number;
  readonly jsonBytesPerMark: number;
  readonly jsonBytesPerAcknowledgment: number;
  readonly jsonBytesPerAction: number;
  readonly bytesPerMark: number;
  readonly bytesPerAcknowledgment: number;
  readonly bytesPerAction: number;
  // The Bar phase (D11 T11.33-F1): Daily Bars written by Recover through a pricing adapter double, each beside its provider
  // Mark on a stock key. A Bar's JSON is its record's growth in `bars` and `effectiveBarId`, scaled by the phase's own on-disk
  // overhead (usage delta / JSON delta of the whole observation records, the provider Marks included).
  readonly bars: number;
  readonly barOverheadRatio: number;
  readonly jsonBytesPerBar: number;
  readonly bytesPerBar: number;
  // The Debt phase (D5): Position Changes recorded with the Defer disposition, then resolved in Reviews.
  // Each Debt's share is its record with the version chain, its obligation record, and the Entry or
  // decline that settled it, scaled by the phase's own on-disk overhead.
  readonly debtsDeferred: number;
  readonly debtsAnswered: number;
  readonly debtsDeclined: number;
  readonly debtsOutstanding: number;
  readonly debtOverheadRatio: number;
  readonly jsonBytesPerDebtAnswered: number;
  readonly jsonBytesPerDebtDeclined: number;
  readonly jsonBytesPerDebtOutstanding: number;
  readonly bytesPerDebtAnswered: number;
  readonly bytesPerDebtDeclined: number;
  readonly bytesPerDebtOutstanding: number;
  // The Close phase (D6): Trades closed through the facade with 1–3 exit Position Changes each and a Close
  // Reason. The exit Position Change's share is the Trade document's growth beyond its Sell Executions
  // (the Position Change fact, the Close Reason, the Lifecycle State), averaged over every exit. A Close
  // Review outcome's share is its Debt, obligation record and settling outcome, each scaled by the phase's
  // own on-disk overhead (every Close Review is owed at the sale since D9.5, decision 146).
  readonly closedTrades: number;
  readonly exitPositionChanges: number;
  readonly exitExecutions: number;
  readonly closeReviewDebtsAnswered: number;
  readonly closeReviewDebtsDeclined: number;
  readonly closeReviewDebtsOutstanding: number;
  readonly closeOverheadRatio: number;
  readonly jsonBytesPerExitPositionChange: number;
  readonly jsonBytesPerExitExecution: number;
  readonly jsonBytesPerCloseReviewDebtAnswered: number;
  readonly jsonBytesPerCloseReviewDebtDeclined: number;
  readonly jsonBytesPerCloseReviewDebtOutstanding: number;
  readonly bytesPerExitPositionChange: number;
  readonly bytesPerExitExecution: number;
  readonly bytesPerCloseReviewDebtAnswered: number;
  readonly bytesPerCloseReviewDebtDeclined: number;
  readonly bytesPerCloseReviewDebtOutstanding: number;
  // The Option phase (D7 T7.26): option Plans through the facade in section 1.4's mix (Long Call 12%, Long
  // Put 8%, Cash-Secured Put 10% of all Trades, so 6:4:5), 10% of the long-option Plans Authorized; then
  // entries for two thirds of them, a partial exit for 30% of those, and an Expiration of what remains.
  // An option Trade's share is its Plan with its reflection scaled by the Plan sub-phase's own on-disk
  // overhead; an Expiration's is the settlement fact's JSON scaled by the entry-and-expiration sub-phase's.
  readonly optionPlans: number;
  readonly optionLongCalls: number;
  readonly optionLongPuts: number;
  readonly optionCashSecuredPuts: number;
  readonly optionAuthorizedPlans: number;
  readonly optionEntries: number;
  readonly optionPartialExits: number;
  readonly expirations: number;
  readonly optionPlanOverheadRatio: number;
  readonly jsonBytesPerOptionTradeWithReflection: number;
  readonly bytesPerOptionTradeWithReflection: number;
  readonly optionExpirationOverheadRatio: number;
  readonly jsonBytesPerExpiration: number;
  readonly bytesPerExpiration: number;
}

// Measured kinds and their mature counts (D1 plan, section 1.3). The 200,000 "Executions and
// settlement facts" are 100,000 entry and 97,000 exit Executions plus 3,000 Expirations. The 100,000
// Position Change Reflection outcomes are split as D5 section 1.4 does: 65% completed and 15%
// declined at capture (each priced from its own measured bytes), 18% deferred then answered, 1.6%
// deferred then declined, and 0.4% still Outstanding (measured as Debts). From D6 the 100,000 Position
// Changes and 200,000 Executions are half entries and half exits (D6 section 1.4: 1–3 entries and 1–3
// exits per Closed Trade, averaging 4 Position Changes), the entries priced from the Open phase and the
// exits from the Close phase. The 24,700 Close Review outcomes use the same fractions as the Position
// Change Reflections; 24,700 × 1.6% and × 0.4% are rounded to 395 and 99 so that the five counts sum to 24,700.
// Since D9.5 every Close Review is owed at the sale and then answered, declined or left Outstanding (decision 146),
// so the 16,055 that the fractions complete at the sale are counted answered (4,446 + 16,055 = 20,501) and the
// 3,705 they decline at the sale declined (395 + 3,705 = 4,100); a sale's own reflection is completed at capture.
//
// D7 (section 1.4): 30% of the 25,000 Trades are single-leg options, so 7,500 are priced from the measured
// option Plan; and about 3,000 of the exit Executions are Expirations, priced from the measured
// settlement fact instead of an Execution (the Position Change that holds one is an exit Position Change).
export const MEASURED = {
  tradesWithPlanReflection: 17_500,
  optionTradesWithPlanReflection: 7_500,
  expirations: 3_000,
  catalogRecords: 60,
  positionChangeEntries: 50_000,
  positionChangeExits: 50_000,
  executionEntries: 100_000,
  executionExits: 97_000,
  positionChangeReflectionsCompletedAtCapture: 65_000,
  positionChangeReflectionsDeclinedAtCapture: 15_000,
  debtsAnswered: 18_000,
  debtsDeclined: 1_600,
  debtsOutstanding: 400,
  closeReviewDebtsAnswered: 20_501,
  closeReviewDebtsDeclined: 4_100,
  closeReviewDebtsOutstanding: 99,
  // Replaced the D1 allowances in D4 (T4.28): the Mark count includes corrections. Acknowledgments
  // have no mature count in the profile, so they are measured and recorded but not projected.
  marks: 190_000,
  dailyTradeReviewActions: 126_000,
  // Replaced the D1 allowance in D11 (T11.33-F1): one Bar per provider stock Mark, at the Mark count.
  dailyBars: 190_000,
} as const;

// Kinds that do not exist yet: count × estimated JSON bytes from the planned shape, scaled by the
// measured overhead ratio. Each schema-changing deliverable replaces its allowance.
export const ALLOWANCES = [
  { kind: 'Review Notes and Trader Reflections', count: 5_000, jsonBytes: 1_500, until: 'D13', shape: 'free text' },
  { kind: 'Correction versions', count: 4_000, jsonBytes: 700, until: 'D15', shape: 'superseded fact copy and reason' },
] as const;

export interface Projection {
  readonly projectedWorkspaceBytes: number;
  readonly requiredQuotaBytes: number;
}

export function project(m: EngineMeasurement): Projection {
  const measured =
    MEASURED.tradesWithPlanReflection * m.bytesPerTradeWithReflection +
    MEASURED.optionTradesWithPlanReflection * m.bytesPerOptionTradeWithReflection +
    MEASURED.expirations * m.bytesPerExpiration +
    MEASURED.catalogRecords * m.jsonBytesPerCatalogRecord * m.overheadRatio +
    MEASURED.positionChangeEntries * m.bytesPerPositionChange +
    MEASURED.positionChangeExits * m.bytesPerExitPositionChange +
    MEASURED.executionEntries * m.bytesPerExecution +
    MEASURED.executionExits * m.bytesPerExitExecution +
    MEASURED.positionChangeReflectionsCompletedAtCapture * m.bytesPerReflectionCompletedAtCapture +
    MEASURED.positionChangeReflectionsDeclinedAtCapture * m.bytesPerReflectionDeclinedAtCapture +
    MEASURED.debtsAnswered * m.bytesPerDebtAnswered +
    MEASURED.debtsDeclined * m.bytesPerDebtDeclined +
    MEASURED.debtsOutstanding * m.bytesPerDebtOutstanding +
    MEASURED.closeReviewDebtsAnswered * m.bytesPerCloseReviewDebtAnswered +
    MEASURED.closeReviewDebtsDeclined * m.bytesPerCloseReviewDebtDeclined +
    MEASURED.closeReviewDebtsOutstanding * m.bytesPerCloseReviewDebtOutstanding +
    MEASURED.marks * m.bytesPerMark +
    MEASURED.dailyTradeReviewActions * m.bytesPerAction +
    MEASURED.dailyBars * m.bytesPerBar;
  // A measurement kept from an earlier schema lacks the newer phases' figures and would project NaN.
  if (!Number.isFinite(measured)) {
    throw new Error(`${m.engine} measurement lacks figures the current profile needs (taken at an older schema?); run npm run measure:capacity:reset-basis ${m.engine}`);
  }
  const allowed = ALLOWANCES.reduce((sum, a) => sum + a.count * a.jsonBytes * m.overheadRatio, 0);
  const projectedWorkspaceBytes = Math.ceil(measured + allowed);
  return { projectedWorkspaceBytes, requiredQuotaBytes: 3 * projectedWorkspaceBytes };
}

// When several engines have been measured, the largest projection is used.
export function largestProjection(measurements: readonly EngineMeasurement[]): Projection {
  return measurements.map(project).reduce((a, b) => (b.projectedWorkspaceBytes > a.projectedWorkspaceBytes ? b : a));
}
