import {
  derive,
  holdingsOf,
  type ExpirationPayoffs,
  type AtEntryFigures,
  type CalculationResult,
  type ConditionStatus,
  type DerivedHoldings,
  type DerivedTradeState,
  type EntryQuality,
  type EntryResolution,
  type IncoherentFact,
  type IncoherentHoldings,
  type InstrumentPosition,
  type IntegrityFinding,
  type NotApplicableReason,
  type LifecycleAgreement,
  type LotMatch,
  type LotMatchResult,
  type PositionChangeFact,
  type TradeEvaluation,
  type RecordedDeviation,
  type LifecycleState,
  type PlanBaseline,
  type TradeAnalysisRecord,
} from '../../domain/trade-analysis/index.ts';
import { daysToExpiration, instrumentKey } from '../../domain/instrument/index.ts';
import { Temporal } from 'temporal-polyfill';
import { classifyDue, type SessionCloses } from '../../domain/journal-debt/index.ts';
import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
import type { Clock, Instant } from '../../domain/time/index.ts';
import { parseDecimal, Rational } from '../../domain/values/index.ts';
import type { Journal, NarrativeEntry, NarrativeItem, TradeNarrativeItem } from '../../modules/journal/index.ts';
import type { MarkFrame, MarketData, MarketDataReadSession, MarkResolution, ObservationSource, SeriesPoint } from '../../modules/market-data/index.ts';
import type { ReferenceCatalog } from '../../modules/reference-catalog/index.ts';
import type { BrowseRecord, TradeRecord, TradeSummary as RecordSummary } from '../../modules/trade-record/index.ts';
import type { Persistence, WorkspaceSnapshotBinding } from '../../persistence/index.ts';
import { payoffOf } from '../settlement.ts';
import { assembleReplay } from '../replay/index.ts';
import type { ReplayChange, ReplayNotApplicable, ReplayTradeRequest, ReplayTradeResult, TradeReplayView } from './replay-view.ts';
import type { ReadViewResult, TradeDetailDebt, TradeDetailNarrativeItem, ViewBinding } from './view-types.ts';
import { attentionOf, byAttention, holdsBefore, meterReadingOf, planExitFactsOf, valueTrade, type Attention, type DatedLine, type PlanExitFacts, type MeterReading, type ProvisionalValuation, type SettlementItem } from '../valuation/index.ts';

export interface TradeViewsDeps {
  readonly persistence: Persistence;
  readonly tradeRecord: TradeRecord;
  readonly catalog: ReferenceCatalog;
  readonly journal: Journal;
  readonly marketData: MarketData;
  readonly clock: Clock;
}

export interface TradeBrowseRequest<L extends 'Planned' | 'Open' | 'Closed' = 'Planned' | 'Open'> {
  readonly lifecycle: L;
  readonly cursor?: string;
}

export const BROWSE_PAGE_SIZE = 50;

// Moved to the domain beside plannedLongStockSummary; still reached through this module.
export type { TradeSummary };

// One Planned Trade as the list presents it.
export interface PlannedTradeItem {
  readonly tradeId: string;
  readonly underlying: string;
  readonly strategy: string;
  readonly account: string;
  readonly institution: string;
  readonly planTime: string;
  readonly oneR: Rational;
  readonly originalPlannedReward: Rational;
  readonly rewardRiskRatio: Rational;
  // What derive answers about the Trade (design record 3.6).
  readonly holdings: DerivedHoldings;
  // The planned quantity at the intended entry.
  readonly summary: TradeSummary;
  // Recording an entry arrives in D2 (D1 A16).
  readonly entryReadiness: 'Awaiting entry';
  // Present only when stored and expected records disagree (AC-LIFE-003), so an agreeing item keeps
  // D1's shape exactly.
  readonly integrity?: 'Disagrees';
}

// The Open list item's figures at the Expected Mark Date, each with its own availability (A41).
export interface OpenCurrentFigures {
  // Absent outside session-policy coverage, where there is no Expected Mark Date (decision 54).
  readonly expectedMarkDate?: string;
  readonly markResolution?: MarkResolution;
  readonly remainingOpenPnl: CalculationResult<Rational>;
  readonly currentMarkedPnl: CalculationResult<Rational>;
  readonly currentMarkedPnlInPlanR: CalculationResult<Rational>;
  readonly ongoingRiskToStop: CalculationResult<Rational>;
  readonly ongoingRiskToStopInPlanR: CalculationResult<Rational>;
  readonly worstCaseOngoingRisk: CalculationResult<Rational>;
  readonly worstCaseOngoingRiskInPlanR: CalculationResult<Rational>;
  readonly incrementalRewardToTarget: CalculationResult<Rational>;
  readonly incrementalRewardToTargetInPlanR: CalculationResult<Rational>;
  readonly maximumIncrementalReward: CalculationResult<Rational>;
  // Stop and Target status, each condition its own result.
  readonly conditions: readonly ConditionStatus[];
  // Lots opened after the latest exact Mark's close, measured from their execution prices (P12, A54).
  readonly atEntry: AtEntryFigures | null;
  // The Position held at the last close with an exact Mark, valued with that Mark; absent when none applies.
  readonly datedLine?: DatedLine;
  // Present when the figures above are valued from Provisional Prices (A346); a Trade with none keeps Mark-based figures and no label.
  readonly provisional?: ProvisionalFigures;
}

// What labels a provisional valuation: the Instruments it valued from their latest Mark instead of a price (W178).
export interface ProvisionalFigures {
  readonly markValued: readonly string[];
  readonly prices: readonly { readonly instrumentKey: string; readonly price: string; readonly observedAt: string }[];
  // The oldest of the prices' times.
  readonly pricesAt: string;
  // The Stop-to-Target meter's reading from the prices, with the last close's result as its earlier one; a Detail carries it, a list row has its own meter.
  readonly meter?: MeterReading;
}

// One Open Trade as the list presents it (D2 A32): factual Position and entry figures, with the
// current evaluation at the Expected Mark Date (D4).
export interface OpenTradeItem {
  readonly tradeId: string;
  readonly underlying: string;
  readonly strategy: string;
  readonly account: string;
  readonly institution: string;
  // What derive answers about the Trade (design record 3.6).
  readonly holdings: DerivedHoldings;
  // Shown as "60 of 100".
  readonly openQuantity: Rational;
  readonly plannedQuantity: Rational;
  // Quantity-weighted Open Lot price, fees excluded.
  readonly averageOpenCost: CalculationResult<Rational, never, Extract<NotApplicableReason, { reason: 'NoRemainingPosition' }>>;
  // The open quantity at the average open cost; absent with no open quantity.
  readonly summary?: TradeSummary;
  // Signed cost of the open exposure, opening fees included (Trade Analysis).
  readonly netCost: DerivedTradeState['netCost'];
  readonly incurredFees: Rational;
  readonly entryStatus: 'Entering' | 'Resolved';
  // Active recorded Deviation occurrences.
  readonly deviationCount: number;
  // Whether stored and expected records agree; a disagreement is surfaced, never repaired.
  readonly integrity: 'Agrees' | 'Disagrees';
  readonly lastActivity: string;
  readonly current: OpenCurrentFigures;
  // The option contracts due for settlement, as Detail has them (A111); empty for stock and before the settlement time.
  readonly settlement: readonly SettlementItem[];
  // The Trade's attention band and reasons at the Expected Mark Date, the figures the default order sorts by (A262).
  readonly attention: Attention;
  // The Stop-to-Target meter's reading, with the session before's result when it has one (A260).
  readonly meter: MeterReading;
}

// An Open Trade whose recorded facts cannot be replayed (AC-LIFE-003): its Position and entry figures
// are unavailable rather than shown as numbers, and its records disagree.
export interface IncoherentOpenTradeItem extends Omit<
  OpenTradeItem,
  'holdings' | 'openQuantity' | 'averageOpenCost' | 'summary' | 'netCost' | 'incurredFees' | 'entryStatus' | 'integrity' | 'current' | 'settlement' | 'meter'
> {
  readonly holdings: IncoherentHoldings;
  readonly integrity: 'Disagrees';
}

// A Planned Trade whose recorded facts cannot be replayed (AC-LIFE-003): only its stored values are
// listed; 1R, reward, Reward : risk, and entry readiness need a replay, so they are unavailable, and its
// records disagree.
export interface IncoherentPlannedTradeItem extends Omit<
  PlannedTradeItem,
  'holdings' | 'oneR' | 'originalPlannedReward' | 'rewardRiskRatio' | 'summary' | 'entryReadiness' | 'integrity'
> {
  readonly holdings: IncoherentHoldings;
  readonly integrity: 'Disagrees';
}

// A Close Reason as the Catalog labels it now; an identity the Catalog cannot resolve keeps a blank label.
export interface CloseReasonLabel {
  readonly id: string;
  readonly label: string;
}

// One Closed Trade as the list presents it (A95): its final figures from the facts alone, no Market Data.
export interface ClosedTradeItem {
  readonly tradeId: string;
  readonly underlying: string;
  readonly strategy: string;
  readonly account: string;
  readonly institution: string;
  // What derive answers about the Trade (design record 3.6).
  readonly holdings: DerivedHoldings;
  // What was traded: the entered quantity at its average entry price (decision 48); absent without a replay.
  readonly summary?: TradeSummary;
  // Net of every fee (A80), a BigInt rational.
  readonly netRealizedPnl: Rational;
  readonly realizedR: DerivedTradeState['realizedR'];
  // How the exposure ended, never the Close Reason (A84).
  readonly terminalDisposition: DerivedTradeState['terminalDisposition'];
  // How a Closed option Trade's contracts were disposed (A108, A119); absent for stock.
  readonly optionDispositionTiming?: DerivedTradeState['optionDispositionTiming'];
  // Absent when the Trade carries none.
  readonly closeReason?: CloseReasonLabel;
  // The terminal Position Change's Economic Time.
  readonly terminalTime: string;
  // Active recorded Deviation occurrences.
  readonly deviationCount: number;
  // Whether any reflection (an exit's or the Close Review) is an Outstanding Debt.
  readonly reflectionOwed: boolean;
  // Whether stored and expected records agree; a disagreement is surfaced, never repaired.
  readonly integrity: 'Agrees' | 'Disagrees';
}

// A Closed Trade whose recorded facts cannot be replayed (AC-LIFE-003): its realized figures are unavailable
// rather than shown as numbers, and its records disagree.
export interface IncoherentClosedTradeItem extends Omit<ClosedTradeItem, 'holdings' | 'summary' | 'netRealizedPnl' | 'realizedR' | 'terminalDisposition' | 'integrity'> {
  readonly holdings: IncoherentHoldings;
  readonly integrity: 'Disagrees';
}

export type TradeBrowseItem<L extends 'Planned' | 'Open' | 'Closed'> = L extends 'Open'
  ? OpenTradeItem | IncoherentOpenTradeItem
  : L extends 'Closed'
    ? ClosedTradeItem | IncoherentClosedTradeItem
    : PlannedTradeItem | IncoherentPlannedTradeItem;

export interface TradeBrowseView<L extends 'Planned' | 'Open' | 'Closed'> {
  readonly items: readonly TradeBrowseItem<L>[];
  readonly nextCursor?: string;
}

export type { ReadViewResult, TradeDetailDebt, TradeDetailNarrativeItem, ViewBinding };

const ASSEMBLY_ATTEMPTS = 3;

export interface TradeDetailRequest {
  readonly tradeId: string;
}

export interface ContractExpiration {
  readonly status: 'Expires' | 'Expired';
  // The contract's expiration date as stored.
  readonly date: string;
  // Calendar days from the View Moment's exchange-local date to `date` (A208); present only for "Expires", 0 on the date itself.
  readonly days?: number;
}

export interface PlannedTradeDetail {
  readonly tradeId: string;
  readonly factRevision: number;
  readonly plan: {
    readonly underlying: string;
    readonly planTime: string;
    readonly thesis: string;
    readonly invalidation: string;
    // A long option Plan's Exercise Intent (A100); absent for stock and the Cash-Secured Put.
    readonly exerciseIntent?: 'Authorized' | 'NotAuthorized';
    readonly legs: TradeAnalysisRecord['plan']['legs'];
    readonly stops: TradeAnalysisRecord['plan']['stops'];
    readonly targets: TradeAnalysisRecord['plan']['targets'];
  };
  // What derive answers about the Trade (design record 3.6): its Planned Legs with their fulfillment, and its Instrument Positions linked to them.
  readonly holdings: DerivedHoldings;
  // Stored Lifecycle State and its independently derived agreement, shown as separate concepts.
  readonly lifecycle: { readonly stored: LifecycleState; readonly agreement: LifecycleAgreement };
  readonly baseline: PlanBaseline;
  // The Planned and Current Expiration Payoff views, apart from every Mark-dependent figure; NotApplicable for stock (AC-CALC-004).
  readonly payoff: ExpirationPayoffs;
  // The planned quantity at the intended entry (Planned form) or the open Position (Open form).
  readonly summary?: TradeSummary;
  // An option Trade's expiration line (decision 105): absent for stock, and for an Open contract whose Settlement Due panel says so.
  readonly contractExpiration?: ContractExpiration;
  readonly labels: { readonly strategy: string; readonly account: string; readonly institution: string };
  readonly journal: readonly NarrativeEntry[];
}

// The Mark that valued the figures and where it came from (Market Data, "Observation model").
export interface MarkProvenance {
  readonly source: ObservationSource;
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly price: string;
  readonly savedAt: string;
  // The reason given when this revision corrected an earlier one.
  readonly correctionReason?: string;
}

// The Open Detail's valuation at the Expected Mark Date: the evaluation in full, with the Mark's
// provenance and the dated line when the current figures need one (P12, P13).
export interface OpenCurrentEvaluation {
  // Absent outside session-policy coverage, where there is no Expected Mark Date (decision 54).
  readonly expectedMarkDate?: string;
  readonly markResolution?: MarkResolution;
  // Present when an exact Mark valued the figures.
  readonly mark?: MarkProvenance;
  // An option Trade's Underlying Mark, when one is exact (row 23.18).
  readonly underlyingMark?: MarkProvenance;
  // How the Underlying's Mark resolved, as `markResolution` does the contract's: the Today drawer names an acknowledged one (T8R.25-B6).
  readonly underlyingMarkResolution?: MarkResolution;
  // Per Instrument; a Long Stock Trade has one.
  readonly coverage: readonly { readonly instrument: TradeEvaluation['observation']['instrument']; readonly coverage: TradeEvaluation['coverage'] }[];
  readonly evaluation: TradeEvaluation;
  readonly datedLine?: DatedLine;
  // Present when `evaluation` is valued from Provisional Prices (A346); the Mark, its coverage and the rest stay Mark-based.
  readonly provisional?: ProvisionalFigures;
  // The trading date whose close brings the Trade's first Marks: present only while no session's Marks have valued it
  // (no dated line, every Lot at entry, nothing settling) and its figures wait on that close, not on a Mark (revision 90).
  readonly firstMarksDue?: string;
  // Present when the evaluation's at-entry lots are not "bought after earlier Marks": no Marks exist for the figures to follow
  // (a Mark missing with none earlier, or a contract past expiration, which reads none). Plan and Risk leaves out its
  // "Since the last Marks" group then (W23). Additive (A245).
  readonly noLotsAfterMarks?: true;
}

// A derived Lot Match with its Calculation Results (A78, A80): exact rationals, which the display rounds to cents.
export type LotMatchView = LotMatch & Pick<LotMatchResult, 'disposedAt' | 'allocatedOpeningFee' | 'allocatedDisposalFee' | 'realized'>;

// How the Trade's fees reconcile (A80). Incurred fees are the plain sum of the Execution fees; each opening fee is
// allocated to Lot Matches in proportion to matched quantity, and the unconsumed remainder stays on the Open Lots;
// each disposal fee is allocated across its Execution's Lot Matches. Nothing is subtracted twice:
// allocatedOpening + unconsumedOpening = incurredOpening, and allocatedDisposal = incurredDisposal.
export interface FeeReconciliation {
  readonly incurred: Rational;
  readonly incurredOpening: Rational;
  readonly incurredDisposal: Rational;
  readonly allocatedOpening: Rational;
  readonly allocatedDisposal: Rational;
  readonly unconsumedOpening: Rational;
}

// The Open form of Trade Detail (D2): the Planned form's Plan, lifecycle, Baseline, and labels, plus
// the derived Position and entry, the recorded Deviations, any integrity findings, and the whole
// narrative with declines. D6 adds the Lot Matches, realized-to-date, and the fee reconciliation; the
// valuation includes realized-to-date (D4, A92).
export interface OpenTradeDetail extends Omit<PlannedTradeDetail, 'journal'> {
  // Signed net quantity and Open Lots per Instrument; each Lot carries its unconsumed opening fee.
  readonly positions: readonly InstrumentPosition[];
  // The sum of the Positions' signed quantities (decision 105), so the UI does not total them.
  readonly heldQuantity: Rational;
  readonly lotMatches: readonly LotMatchView[];
  // The sum of the Lot Matches' realized amounts, independent of any Mark (A92).
  readonly realizedToDate: Rational;
  readonly feeReconciliation: FeeReconciliation;
  readonly fees: DerivedTradeState['fees'];
  readonly netCost: DerivedTradeState['netCost'];
  // The latest activity on the Trade, as its Open list item carries it (it orders that list).
  readonly lastActivity: string;
  // The option contracts still held at or past expiration, each with the settlement time (A111); empty for stock
  // and before the expiration date.
  readonly settlement: readonly SettlementItem[];
  // Position Changes, and the Executions within each, in Fact Order.
  readonly positionChanges: readonly PositionChangeFact[];
  readonly entryStatus: 'Entering' | 'Resolved';
  readonly entryResolution: EntryResolution;
  readonly entryQuality: EntryQuality;
  // The recorded occurrences, authoritative in Trade Record, with every version.
  readonly deviations: readonly RecordedDeviation[];
  // Where stored records disagree with what the facts imply: surfaced, never repaired (AC-LIFE-003).
  readonly findings: readonly IntegrityFinding[];
  readonly journal: readonly TradeDetailNarrativeItem[];
  readonly current: OpenCurrentEvaluation;
  // A232: the Today table's column dates; absent outside session-policy coverage. Closed Details carry it too.
  readonly marksColumns?: { readonly today: { readonly date: string; readonly next: boolean }; readonly yesterday: string };
  // A234: a Settlement Due Detail (an Open Detail with `settlement` items): the Underlying's Marks at the two column dates, and their change.
  readonly settlementUnderlying?: { readonly today?: SeriesPoint; readonly yesterday?: SeriesPoint; readonly change?: ReplayChange };
  // A236: the open lots' average price, on every Open Detail (stock and option); a Closed Detail has none.
  readonly openAverage?: Rational;
  // T95.37, A309: the Plan Exit facts the exit form states and measures a sale with, from the Trade's facts, its latest Marks and its saved Actions.
  readonly planExit?: PlanExitFacts;
}

// The Closed form's valuation: the evaluation and its coverage only. A Closed Trade has no current figures
// (A92), so there is no Expected Mark Date, Mark resolution, Mark, or dated line, and every figure that
// depends on a Mark is NotApplicable(NoRemainingPosition). The evaluation is dated at the terminal time and
// its `coverage` is not meaningful.
export interface ClosedCurrentEvaluation extends Pick<OpenCurrentEvaluation, 'coverage' | 'evaluation'> {
  // Declared so a reader of either form of `current` can name them; a Closed Detail never has them.
  readonly expectedMarkDate?: never;
  readonly markResolution?: never;
  readonly mark?: never;
  readonly datedLine?: never;
}

// The Closed form of Trade Detail (D6): the Open form's Plan, lifecycle, Position Changes, Lot Matches, fee
// reconciliation, entry record, and narrative (the Close Review among it), plus how the exposure ended (Terminal
// Disposition) apart from why the trader closed (Close Reason), the terminal time, and Realized R. Its
// `realizedToDate` is the net realized P&L. It is built from the facts alone and reads no Mark (A92); its
// `positions` holds no Open Lot.
export interface ClosedTradeDetail extends OpenTradeDetail {
  readonly current: ClosedCurrentEvaluation;
  // A236: a Closed Detail has no open average (declared so a reader of either form can name it).
  readonly openAverage?: never;
  readonly terminalDisposition: DerivedTradeState['terminalDisposition'];
  // How a Closed option Trade's contracts were disposed, with both quantities (A108, A119); absent for stock.
  readonly optionDispositionTiming?: DerivedTradeState['optionDispositionTiming'];
  readonly closeReason?: CloseReasonLabel;
  // The terminal Position Change's Economic Time.
  readonly terminalTime: string;
  // T8R.7-B1 (A235): the trading date of the session that holds the final exit (by sale) or of the expiration session (by expiration),
  // whether or not that session has closed. Absent outside session-policy coverage.
  readonly exitSessionDate?: string;
  readonly realizedR: DerivedTradeState['realizedR'];
}

// The Detail of a Trade whose recorded facts cannot be replayed (AC-LIFE-003): its Plan, stored
// lifecycle, labels, recorded Position Changes, recorded Deviations, and narrative, with the findings.
// Nothing is derived, so it has no Baseline, lifecycle agreement, Position, entry, or fulfillment.
export interface IncoherentTradeDetail extends Omit<PlannedTradeDetail, 'journal' | 'lifecycle' | 'baseline' | 'payoff' | 'holdings'> {
  readonly holdings: IncoherentHoldings;
  readonly lifecycle: { readonly stored: LifecycleState };
  // As stored: without a replay there is no Fact Order.
  readonly recordedPositionChanges: readonly PositionChangeFact[];
  readonly deviations: readonly RecordedDeviation[];
  // Each finding describes itself (P69), as `derive` returns it (AC-LIFE-003).
  readonly findings: readonly IncoherentFact[];
  // Debt is listed without a due status: the facts cannot be replayed, so no Expected Mark Date is resolved.
  readonly journal: readonly TradeDetailNarrativeItem[];
}

export type TradeDetailView = PlannedTradeDetail | OpenTradeDetail | ClosedTradeDetail | IncoherentTradeDetail;

export interface TradeViews {
  // Generic in the lifecycle, so each caller receives its lifecycle's item form, and a caller
  // holding either lifecycle (a tab switch) receives the union.
  browseTrades<L extends 'Planned' | 'Open' | 'Closed'>(request: TradeBrowseRequest<L>): Promise<ReadViewResult<TradeBrowseView<L>>>;
  getTradeDetail(request: TradeDetailRequest): Promise<ReadViewResult<TradeDetailView>>;
  // The Trade's lifetime session by session (A212): a Workspace moved since the request's binding gives ChangedDuringAssembly.
  replayTrade(request: ReplayTradeRequest): Promise<ReplayTradeResult>;
}

// A narrative Entry in D1's Detail shape: the item kind is the narrative's discriminator only.
function withoutKind(item: Extract<NarrativeItem, { kind: 'Entry' }>): NarrativeEntry {
  const entry: Record<string, unknown> = { ...item };
  delete entry['kind'];
  return entry as unknown as NarrativeEntry;
}

type Labels = { readonly strategy: string; readonly account: string; readonly institution: string };

function plannedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels): PlannedTradeItem {
  const { baseline } = derived;
  return {
    tradeId: summary.tradeId,
    underlying: summary.underlying,
    ...labels,
    planTime: summary.planTime,
    oneR: baseline.oneR,
    originalPlannedReward: baseline.originalPlannedReward,
    rewardRiskRatio: baseline.rewardRiskRatio,
    holdings: holdingsOf(derived),
    summary: plannedSummaryOf(analysis),
    entryReadiness: 'Awaiting entry',
    ...(derived.findings.length > 0 && { integrity: 'Disagrees' as const }),
  };
}

function incoherentPlannedItem(summary: RecordSummary, labels: Labels, holdings: IncoherentHoldings): IncoherentPlannedTradeItem {
  return { tradeId: summary.tradeId, underlying: summary.underlying, ...labels, planTime: summary.planTime, holdings, integrity: 'Disagrees' };
}

function decimal(text: string): Rational {
  const parsed = parseDecimal(text);
  if (!parsed.ok) throw new Error(`not a decimal: ${text}`);
  return parsed.value;
}

const sum = (values: readonly Rational[]) => values.reduce((a, b) => a.add(b), Rational.of(0n));

// Active recorded Deviation occurrences.
const activeDeviations = (analysis: TradeAnalysisRecord) =>
  (analysis.recordedDeviations ?? []).filter((d) => d.versions.at(-1)?.status === 'Active').length;

// Entering until the Entry Resolution Point, then Resolved (D2 A23).
const entryStatusOf = (derived: DerivedTradeState) => (derived.entryResolution.kind === 'Resolved' ? 'Resolved' : 'Entering');

const optional = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : ({ [key]: value } as Record<K, V>));

// P130: the meter's reading of an Open Trade valued at the Expected Mark Date, as the Review's and the Open list's are (A260), with the replay's session
// before its latest as the earlier result. A Closed Trade and a contract due for settlement have none.
async function meterOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, whole: DerivedTradeState, replay: TradeReplayView): Promise<MeterReading | undefined> {
  if (whole.expectedLifecycle === 'Closed') return undefined;
  const valuation = await valueTrade(session, analysis);
  if (valuation.kind !== 'Valued' || valuation.settlement.length > 0 || !valuation.evaluation.outcomes || !valuation.evaluation.standing) return undefined;
  const before = replay.sessions.at(-2);
  return meterReadingOf(valuation.evaluation, before && { tradingDate: before.date, evaluation: { currentMarkedPnl: before.tradePnl } });
}

// What the Trade holds, by the contract its Plan names: Long Stock, or an option's direction and contracts.
const optionContractOf = (analysis: TradeAnalysisRecord) => {
  const instrument = analysis.plan.legs[0]!.instrument;
  return instrument.kind === 'Option' ? instrument : undefined;
};

// An "Expires" line carries the calendar days from the View Moment's exchange-local date (A208); an "Expired" one does not.
export const expirationLineOf = (analysis: TradeAnalysisRecord, status: ContractExpiration['status'], viewMoment?: Instant): ContractExpiration | undefined => {
  const contract = optionContractOf(analysis);
  return contract && { status, date: contract.expiration, ...(status === 'Expires' && viewMoment && { days: daysToExpiration(contract, viewMoment) }) };
};

const closedByExpiration = (derived: DerivedTradeState) =>
  derived.terminalDisposition.kind === 'Value' && derived.terminalDisposition.value.some(({ mechanism }) => mechanism === 'Expiration');

const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);

// The contracts still open, long or short by their sign; none when flat.
const openSummaryOf = (analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined =>
  openTradeSummary(analysis.plan.legs[0]!.instrument, derived);

// The contracts entered by opening Executions, once none is open (decision 48); none without an opening Execution.
function closedSummaryOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined {
  const contract = optionContractOf(analysis);
  if (!contract) return closedLongStockSummary(derived);
  const side = analysis.plan.legs[0]!.side;
  const entered = sum(derived.facts.filter((fact) => fact.action === (side === 'Long' ? 'Buy' : 'Sell')).map((fact) => decimal(fact.quantity)));
  return entered.compare(Rational.of(0n)) === 0 ? undefined : optionSummary(contract, side, entered);
}

// The Expected Mark Date and the resolution of the Mark that values the Trade, as the module read them. None outside
// session-policy coverage (decision 54); no resolution when no frame was read: after expiration or with no Position.
type ExpectedMark = Pick<OpenCurrentFigures, 'expectedMarkDate' | 'markResolution'>;

const expectedMarkOf = (session: MarketDataReadSession, frame: MarkFrame | undefined): ExpectedMark =>
  session.covered ? { expectedMarkDate: session.tradingDate, ...(frame && { markResolution: frame.resolution }) } : {};

// The Today table's column dates (A232). Today is the as-of exchange date when it is a session, else the next session;
// Yesterday is the session just before Today's column. The read session's trading date is the last completed session,
// so Today is it once that session has ended on the exchange date, and the next session otherwise. None outside coverage.
function marksColumnsOf(session: MarketDataReadSession): OpenTradeDetail['marksColumns'] {
  const { tradingDate, exchangeDate, previousSessionDate, nextSessionDate } = session;
  // Outside coverage the session names no previous or next session, so no column dates follow.
  if (exchangeDate === undefined) return undefined;
  if (exchangeDate === tradingDate) return previousSessionDate === undefined ? undefined : { today: { date: tradingDate, next: false }, yesterday: previousSessionDate };
  return nextSessionDate === undefined ? undefined : { today: { date: nextSessionDate, next: nextSessionDate !== exchangeDate }, yesterday: tradingDate };
}

// A Settlement Due Detail's Underlying Marks at the two column dates (A234), one `series` read. A date the series does not
// reach (the next session, not yet completed) has no point. The change is Trade Views' own subtraction, only when both are Available.
async function settlementUnderlyingOf(session: MarketDataReadSession, symbol: string, columns: NonNullable<OpenTradeDetail['marksColumns']>): Promise<OpenTradeDetail['settlementUnderlying']> {
  const points = await session.series(instrumentKey({ kind: 'Stock', symbol }), columns.yesterday, columns.today.date);
  const today = points.find((p) => p.tradingDate === columns.today.date);
  const yesterday = points.find((p) => p.tradingDate === columns.yesterday);
  const change = today?.kind === 'Available' && yesterday?.kind === 'Available' ? { since: yesterday.tradingDate, dollars: decimal(today.price).sub(decimal(yesterday.price)) } : undefined;
  return { ...optional('today', today), ...optional('yesterday', yesterday), ...optional('change', change) };
}

// The session after the Expected Mark Date, which the read session names from the calendar, while the Trade awaits its
// first close: the figures are Unavailable for the close they await (AwaitingClose), no session's Mark has valued any
// Lot, and no contract is settling.
function firstMarksDueOf(session: MarketDataReadSession, evaluation: TradeEvaluation, datedLine: DatedLine | undefined, settlement: readonly SettlementItem[]): string | undefined {
  const { currentMarkedPnl, atEntry } = evaluation;
  const awaitingClose = currentMarkedPnl.kind === 'Unavailable' && currentMarkedPnl.reason === 'AwaitingClose';
  return session.covered && awaitingClose && atEntry !== null && !datedLine && settlement.length === 0 ? session.nextSessionDate : undefined;
}

// At-entry lots are "bought after earlier Marks" only when some Mark exists: the frame's own, or the latest earlier one the
// evaluation discloses. With none, every lot is at entry because nothing has valued any lot (W23).
function noLotsAfterMarksOf(evaluation: TradeEvaluation, datedLine: DatedLine | undefined): true | undefined {
  // Lots opened after the frame's close leave its Mark unused, but the dated line then shows the earlier Marks valued the rest.
  const marksExist = evaluation.observation.mark !== null || evaluation.staleContext !== undefined || datedLine !== undefined;
  return evaluation.atEntry !== null && !marksExist ? true : undefined;
}

// The quantity-weighted Open Lot price, fees excluded; absent with no open quantity. The Trade Summary's price is this value.
function openLotsAverageOf(derived: DerivedTradeState): Rational | undefined {
  const lots = derived.positions.flatMap((p) => p.openLots);
  const openQuantity = sum(lots.map((lot) => lot.quantity));
  return openQuantity.compare(Rational.of(0n)) === 0 ? undefined : sum(lots.map((lot) => lot.quantity.mul(lot.price))).div(openQuantity);
}

function openItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels, expected: ExpectedMark, evaluation: TradeEvaluation, settlement: readonly SettlementItem[], datedLine: DatedLine | undefined, provisional?: ProvisionalFigures): Omit<OpenTradeItem, 'attention' | 'meter'> {
  // The signed open quantity at the quantity-weighted Open Lot price.
  const lots = derived.positions.flatMap((p) => p.openLots);
  const openQuantity = sum(lots.map((lot) => lot.quantity));
  const average = openLotsAverageOf(derived);
  return {
    tradeId: summary.tradeId,
    underlying: summary.underlying,
    ...labels,
    openQuantity,
    plannedQuantity: sum(analysis.plan.legs.map((l) => decimal(l.quantity))),
    averageOpenCost: average ? { kind: 'Value', value: average } : { kind: 'NotApplicable', reason: 'NoRemainingPosition' },
    holdings: holdingsOf(derived),
    ...optional('summary', openSummaryOf(analysis, derived)),
    netCost: derived.netCost,
    incurredFees: derived.fees.incurredOpening,
    entryStatus: entryStatusOf(derived),
    deviationCount: activeDeviations(analysis),
    integrity: derived.findings.length === 0 ? 'Agrees' : 'Disagrees',
    lastActivity: summary.lastActivity ?? summary.planTime,
    current: {
      ...expected,
      remainingOpenPnl: evaluation.remainingOpenPnl,
      currentMarkedPnl: evaluation.currentMarkedPnl,
      currentMarkedPnlInPlanR: evaluation.currentMarkedPnlInPlanR,
      ongoingRiskToStop: evaluation.ongoingRiskToStop,
      ongoingRiskToStopInPlanR: evaluation.ongoingRiskToStopInPlanR,
      worstCaseOngoingRisk: evaluation.worstCaseOngoingRisk,
      worstCaseOngoingRiskInPlanR: evaluation.worstCaseOngoingRiskInPlanR,
      incrementalRewardToTarget: evaluation.incrementalRewardToTarget,
      incrementalRewardToTargetInPlanR: evaluation.incrementalRewardToTargetInPlanR,
      maximumIncrementalReward: evaluation.maximumIncrementalReward,
      conditions: evaluation.conditions,
      atEntry: evaluation.atEntry,
      ...optional('datedLine', datedLine),
      ...optional('provisional', provisional),
    },
    settlement,
  };
}

// Facts that cannot be replayed make the Trade a Blocker with no mark-based figures to compare (as the Review's walk has it).
function incoherentAttention(findings: readonly IncoherentFact[]): Attention {
  const unavailable = { reason: 'FactsIncoherent', findings } as const;
  return { band: 'Blocker', reasons: [{ code: 'Unavailable', ...unavailable }], basis: { kind: 'Unavailable', ...unavailable } };
}

// The Detail's meter from the prices; a valuation with no outcomes or standing (a contract due for settlement) has none.
const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
  provisional.evaluation.outcomes && provisional.evaluation.standing ? meterReadingOf(provisional.evaluation, { tradingDate, evaluation: markBased }) : undefined;

const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });

// The Open list's default order: the Review's attention order at the current Expected Mark Date (A262).
const byAttentionOrder = <T extends OpenTradeItem | IncoherentOpenTradeItem>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => byAttention({ ...a.attention, lastActivity: a.lastActivity, tradeId: a.tradeId }, { ...b.attention, lastActivity: b.lastActivity, tradeId: b.tradeId }));

function incoherentItem(summary: RecordSummary, analysis: TradeAnalysisRecord, labels: Labels, findings: readonly IncoherentFact[], holdings: IncoherentHoldings): IncoherentOpenTradeItem {
  return {
    attention: incoherentAttention(findings),
    holdings,
    tradeId: summary.tradeId,
    underlying: summary.underlying,
    ...labels,
    plannedQuantity: sum(analysis.plan.legs.map((l) => decimal(l.quantity))),
    deviationCount: activeDeviations(analysis),
    integrity: 'Disagrees',
    lastActivity: summary.lastActivity ?? summary.planTime,
  };
}

// The terminal time of a Closed Trade: derived from its facts, else the stored key the Closed index holds it by.
function terminalTimeOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState | undefined): string {
  const terminalTime = derived?.terminalTime ?? analysis.terminalTime;
  if (terminalTime === undefined || terminalTime === null) throw new Error(`Closed Trade ${analysis.tradeId} has no terminal time`);
  return terminalTime;
}

function closedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels, closeReason: CloseReasonLabel | undefined, reflectionOwed: boolean): ClosedTradeItem {
  return {
    tradeId: summary.tradeId,
    underlying: summary.underlying,
    ...labels,
    holdings: holdingsOf(derived),
    ...optional('summary', closedSummaryOf(analysis, derived)),
    netRealizedPnl: derived.realizedToDate,
    realizedR: derived.realizedR,
    terminalDisposition: derived.terminalDisposition,
    ...optionTimingOf(analysis, derived),
    ...optional('closeReason', closeReason),
    terminalTime: terminalTimeOf(analysis, derived),
    deviationCount: activeDeviations(analysis),
    reflectionOwed,
    integrity: derived.findings.length === 0 ? 'Agrees' : 'Disagrees',
  };
}

function incoherentClosedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, labels: Labels, closeReason: CloseReasonLabel | undefined, reflectionOwed: boolean, holdings: IncoherentHoldings): IncoherentClosedTradeItem {
  return {
    tradeId: summary.tradeId,
    underlying: summary.underlying,
    ...labels,
    holdings,
    ...optional('closeReason', closeReason),
    terminalTime: terminalTimeOf(analysis, undefined),
    deviationCount: activeDeviations(analysis),
    reflectionOwed,
    integrity: 'Disagrees',
  };
}

// Position Changes and their Executions in the Fact Order Trade Analysis replayed them in.
function inFactOrder(analysis: TradeAnalysisRecord, derived: DerivedTradeState): PositionChangeFact[] {
  const rank = new Map(derived.facts.map((fact, i) => [fact.factId, i]));
  const byRank = (a: { factId: string }, b: { factId: string }) => (rank.get(a.factId) ?? 0) - (rank.get(b.factId) ?? 0);
  const first = (pc: PositionChangeFact) => Math.min(...pc.executions.map((e) => rank.get(e.factId) ?? 0));
  return [...analysis.positionChanges]
    .sort((a, b) => first(a) - first(b))
    .map((pc) => ({ ...pc, executions: [...pc.executions].sort(byRank) }));
}

// The closes around the Expected Mark Date, as its frame carries them (A75).
const closesOf = (frame: MarkFrame): SessionCloses => ({ previousClose: frame.previousCloseInstant, close: frame.closeInstant });

// Each Outstanding Debt's due status against the Expected Mark Date E (A69): Due when its anchor is at
// or before the close of the session before E, in the next Review when it is at or before E's close,
// otherwise in the Review after next. Both closes come from the frame (A75). Without closes (outside
// session-policy coverage, or when Market Data has none to give) a Debt carries no status (decision 56).
function withDueStatus(narrative: readonly TradeNarrativeItem[], closes: SessionCloses | undefined): TradeDetailNarrativeItem[] {
  return narrative.map((item): TradeDetailNarrativeItem => {
    if (item.kind !== 'Debt') return item;
    const dueStatus = classifyDue(item.dueAnchor, closes);
    return dueStatus === undefined ? item : { ...item, dueStatus };
  });
}

// Each Lot Match joined to its results, which Trade Analysis returns in the same order (A81).
export const lotMatchViews = (derived: DerivedTradeState): LotMatchView[] =>
  derived.lotMatches.map((match, i) => {
    const { disposedAt, allocatedOpeningFee, allocatedDisposalFee, realized } = derived.lotMatchResults[i]!;
    return { ...match, disposedAt, allocatedOpeningFee, allocatedDisposalFee, realized };
  });

// The allocated fees are Values for every Long Stock Lot Match (A80).
const allocated = (results: readonly CalculationResult<Rational>[]) => sum(results.flatMap((r) => (r.kind === 'Value' ? [r.value] : [])));

export function feeReconciliationOf(derived: DerivedTradeState): FeeReconciliation {
  return {
    incurred: derived.fees.incurred,
    incurredOpening: derived.fees.incurredOpening,
    incurredDisposal: derived.fees.incurred.sub(derived.fees.incurredOpening),
    allocatedOpening: allocated(derived.lotMatchResults.map((r) => r.allocatedOpeningFee)),
    allocatedDisposal: allocated(derived.lotMatchResults.map((r) => r.allocatedDisposalFee)),
    unconsumedOpening: sum(derived.positions.flatMap((p) => p.openLots.map((lot) => lot.unconsumedOpeningFee))),
  };
}

// Option Disposition Timing belongs to option Trades; a stock Trade carries none.
const optionTimingOf = (analysis: TradeAnalysisRecord, derived: DerivedTradeState) =>
  analysis.plan.legs[0]!.instrument.kind === 'Option' ? { optionDispositionTiming: derived.optionDispositionTiming } : {};

function closedDetail(open: Omit<OpenTradeDetail, 'current' | 'openAverage'>, current:ClosedCurrentEvaluation, analysis: TradeAnalysisRecord, derived: DerivedTradeState, closeReason: CloseReasonLabel | undefined, exitSessionDate: string | undefined): ClosedTradeDetail {
  return {
    ...open,
    // The entered quantity, since no Lot is open (decision 48).
    ...optional('summary', closedSummaryOf(analysis, derived)),
    // Expired only when an Expiration disposed of contracts; a Trade only Executions closed has no line (decision 94, row 23.19).
    ...optional('contractExpiration', closedByExpiration(derived) ? expirationLineOf(analysis, 'Expired') : undefined),
    current,
    terminalDisposition: derived.terminalDisposition,
    ...optionTimingOf(analysis, derived),
    ...optional('closeReason', closeReason),
    terminalTime: terminalTimeOf(analysis, derived),
    ...optional('exitSessionDate', exitSessionDate),
    realizedR: derived.realizedR,
  };
}

// The Open form without its valuation, which the Open and Closed forms each supply.
function detailWithoutValuation(
  planned: Omit<PlannedTradeDetail, 'journal'>,
  analysis: TradeAnalysisRecord,
  derived: DerivedTradeState,
  narrative: readonly TradeDetailNarrativeItem[],
  lastActivity: string,
  settlement: readonly SettlementItem[],
): Omit<OpenTradeDetail, 'current'> {
  return {
    ...planned,
    settlement,
    positions: derived.positions,
    heldQuantity: sum(derived.positions.map((p) => p.quantity)),
    lotMatches: lotMatchViews(derived),
    realizedToDate: derived.realizedToDate,
    feeReconciliation: feeReconciliationOf(derived),
    ...optional('summary', openSummaryOf(analysis, derived)),
    netCost: derived.netCost,
    lastActivity,
    fees: derived.fees,
    positionChanges: inFactOrder(analysis, derived),
    entryStatus: entryStatusOf(derived),
    entryResolution: derived.entryResolution,
    entryQuality: derived.entryQuality,
    deviations: analysis.recordedDeviations ?? [],
    findings: derived.findings,
    journal: narrative,
  };
}

export function createTradeViews(deps: TradeViewsDeps): TradeViews {
  // The current Workspace binding with the Catalog and Journal revisions, from one snapshot.
  async function currentBinding(): Promise<ViewBinding> {
    const { value, binding } = await deps.persistence.readSnapshot(['meta'], async (tx) => ({
      catalog: (await tx.get('meta', 'catalog')) as { catalogRevision: number } | undefined,
      journal: (await tx.get('meta', 'journal')) as { journalRevision: number } | undefined,
    }));
    return {
      workspace: binding,
      catalogRevision: value.catalog?.catalogRevision ?? 0,
      journalRevision: value.journal?.journalRevision ?? 0,
    };
  }

  // One read session at the current instant per operation; its snapshot id for its own date, once its reads have resolved.
  const openSession = (asOf: Instant = deps.clock.now()) => deps.marketData.openReadSession({ kind: 'Current', asOf });
  const snapshotIdOf = (session: MarketDataReadSession): string | undefined => session.binding().snapshotIds[session.tradingDate];

  // The closes around the Expected Mark Date, for the due status of a Closed Trade's Debt. Market Data gives them
  // on the Instrument's frame; the frame's Mark is not read. Anything but frames, coverage rejections included,
  // leaves no closes, and the Debt carries no status (decision 56): a Closed Detail does not depend on Market Data.
  // `asOf` is the instant the caller's own session was opened at, so that the closes are those of its session. The
  // closes cannot come from the read session, which gives the close of its own session but not the one before it.
  async function sessionCloses(symbol: string, asOf: Instant): Promise<SessionCloses | undefined> {
    const result = await deps.marketData.query({ kind: 'ResolveFrames', context: { kind: 'Current', asOf }, instruments: [symbol] });
    const frame = result.kind === 'Frames' ? result.frames[0] : undefined;
    return frame && closesOf(frame);
  }

  // The effective Mark revision's provenance, as Market Data describes it on the frame.
  function markProvenance(frame: MarkFrame | undefined): MarkProvenance | undefined {
    if (!frame || frame.resolution.kind !== 'Available') return undefined;
    const { source, revisionId, revisionNumber, price, savedAt, correctionReason } = frame.resolution.mark;
    return { source, revisionId, revisionNumber, price, savedAt, ...(correctionReason !== undefined && { correctionReason }) };
  }

  // The Close Reason labels of the given Trades, each resolved in its own call so that an identity the Catalog
  // cannot resolve blanks no other label (T6.12-B1).
  async function closeReasonOf(id: string): Promise<CloseReasonLabel> {
    const found = await deps.catalog.resolve([{ name: 'closeReason', kind: 'CloseReason', id, mode: 'DisplayOnly' }]);
    return { id, label: found.kind === 'Resolved' ? (found.resolved['closeReason']?.label ?? '') : '' };
  }

  async function closeReasonsOf(analyses: readonly TradeAnalysisRecord[]): Promise<Map<string, CloseReasonLabel>> {
    const ids = [...new Set(analyses.flatMap((a) => (a.closeReason ? [a.closeReason.closeReasonId] : [])))];
    return new Map(await Promise.all(ids.map(async (id): Promise<[string, CloseReasonLabel]> => [id, await closeReasonOf(id)])));
  }

  // The Trades with any Outstanding Debt, from one read of the Debt index.
  async function tradesWithOutstandingDebt(): Promise<Set<string>> {
    const { debts } = await deps.journal.query({ scope: 'OutstandingDebt' });
    return new Set(debts.map((debt) => debt.anchor.tradeId));
  }

  // Module reads are separate transactions, so a view is accepted only if the Workspace binding
  // is unchanged across its assembly; otherwise it is retried, a bounded number of times.
  async function coherent<T>(
    assemble: () => Promise<{ view: T; binding: WorkspaceSnapshotBinding; marketDataSnapshotId?: string } | { rejected: 'CursorExpired' } | { notFound: true } | { changed: true }>,
  ): Promise<ReadViewResult<T>> {
    for (let attempt = 0; attempt < ASSEMBLY_ATTEMPTS; attempt++) {
      const assembled = await assemble();
      if ('changed' in assembled) return { kind: 'ChangedDuringAssembly' };
      if ('rejected' in assembled) return { kind: 'Rejected', reason: assembled.rejected };
      if ('notFound' in assembled) return { kind: 'NotFound' };
      const { view, binding, marketDataSnapshotId } = assembled;
      const after = await currentBinding();
      if (after.workspace.databaseName === binding.databaseName && after.workspace.contentRevision === binding.contentRevision) {
        return { kind: 'Ready', view, binding: { ...after, ...optional('marketDataSnapshotId', marketDataSnapshotId) } };
      }
    }
    return { kind: 'ChangedDuringAssembly' };
  }

  return {
    getTradeDetail(request) {
      return coherent<TradeDetailView>(async () => {
        // The binding is taken before any part is read, so a racing commit is always noticed.
        const { binding } = await deps.persistence.readSnapshot(['meta'], () => Promise.resolve(null));
        const summary = await deps.tradeRecord.getRecord({ tradeId: request.tradeId, projection: 'Summary' });
        const record = await deps.tradeRecord.getRecord({ tradeId: request.tradeId, projection: 'AnalysisInput' });
        if (summary.kind === 'NotFound' || record.kind === 'NotFound') return { notFound: true as const };
        const s = (summary as { projection: RecordSummary }).projection;
        const analysis = (record as { projection: TradeAnalysisRecord }).projection;
        const labels = await deps.catalog.resolve([
          { name: 'account', kind: 'Account', id: s.accountId, mode: 'DisplayOnly' },
          { name: 'strategy', kind: 'Strategy', id: s.strategyId, mode: 'DisplayOnly' },
        ]);
        const page = await deps.journal.query({ scope: 'TradeNarrative', tradeId: request.tradeId });
        const narrative = page.items;
        const actions = page.actions;
        // Valued once through the module, at the session's date, and its state reused for every figure in the view.
        const asOf = deps.clock.now();
        const session = await openSession(asOf);
        const valuation = await valueTrade(session, analysis, { provisional: { asOf } });
        const resolved = labels.kind === 'Resolved' ? labels.resolved : {};
        const { plan } = analysis;
        const stored: Omit<IncoherentTradeDetail, 'holdings' | 'lifecycle' | 'recordedPositionChanges' | 'deviations' | 'findings' | 'journal'> = {
          tradeId: analysis.tradeId,
          factRevision: analysis.factRevision,
          plan: {
            underlying: plan.underlying,
            planTime: plan.economicTime,
            thesis: plan.thesis,
            invalidation: plan.invalidation,
            ...optional('exerciseIntent', plan.exerciseIntent),
            legs: plan.legs,
            stops: plan.stops,
            targets: plan.targets,
          },
          labels: {
            strategy: resolved['strategy']?.label ?? '',
            account: resolved['account']?.label ?? '',
            institution: resolved['account']?.institution?.label ?? '',
          },
        };
        // Facts that cannot be replayed are surfaced with their findings, never repaired or computed.
        if (valuation.kind === 'Unavailable') {
          const view: IncoherentTradeDetail = {
            ...stored,
            holdings: holdingsOf(valuation),
            lifecycle: { stored: analysis.storedLifecycle },
            recordedPositionChanges: analysis.positionChanges,
            deviations: analysis.recordedDeviations ?? [],
            findings: valuation.findings,
            journal: narrative,
          };
          return { binding, view };
        }
        const derived = valuation.state;
        const planned: Omit<PlannedTradeDetail, 'journal'> = {
          ...stored,
          holdings: holdingsOf(derived),
          lifecycle: { stored: analysis.storedLifecycle, agreement: derived.agreement },
          baseline: derived.baseline,
          payoff: payoffOf(analysis, derived),
        };
        // A Trade that is Planned by both its stored lifecycle and its facts keeps D1's Detail, whose
        // narrative holds Entries only, without the item kind; any other Trade gets the Open form.
        if (analysis.storedLifecycle === 'Planned' && derived.expectedLifecycle === 'Planned') {
          const view: TradeDetailView = { ...planned, summary: plannedSummaryOf(analysis), ...optional('contractExpiration', expirationLineOf(analysis, 'Expires', asOf)), journal: narrative.flatMap((item) => (item.kind === 'Entry' ? [withoutKind(item)] : [])) };
          return { binding, view };
        }
        const lastActivity = s.lastActivity ?? s.planTime;
        // A Trade that is Closed by both its stored lifecycle and its facts takes the Closed form before any frame
        // is read: its figures come from the facts alone and no Mark is required (A92). As with Planned, a
        // disagreement gets the Open form, which carries the LifecycleDisagreement (A96).
        if (analysis.storedLifecycle === 'Closed' && derived.expectedLifecycle === 'Closed') {
          const closeReason = analysis.closeReason && (await closeReasonOf(analysis.closeReason.closeReasonId));
          const closes = narrative.some((item) => item.kind === 'Debt') ? await sessionCloses(analysis.plan.underlying, asOf) : undefined;
          // A Closed Trade holds nothing, so no contract is awaiting settlement. Its evaluation is at its terminal date, with no read (A92).
          const closedEvaluation = valuation.evaluation;
          const current: ClosedCurrentEvaluation = { coverage: [{ instrument: closedEvaluation.observation.instrument, coverage: closedEvaluation.coverage }], evaluation: closedEvaluation };
          // The exit session is the Today column's date of a read taken at the terminal time (the session in progress, or the next one): the calendar alone, no stored read.
          const exitSessionDate = marksColumnsOf(await openSession(terminalTimeOf(analysis, derived)))?.today.date;
          const view = closedDetail({ ...detailWithoutValuation(planned, analysis, derived, withDueStatus(narrative, closes), lastActivity, []), ...optional('marksColumns', marksColumnsOf(session)) }, current, analysis, derived, closeReason, exitSessionDate);
          return { binding, view };
        }
        const { evaluation, settlement, frame, underlyingFrame, datedLine } = valuation;
        const current: OpenCurrentEvaluation = {
          // After its expiration date an option requires no Mark, so the module reads none and Detail reports none missing (A110, as the Review does).
          ...expectedMarkOf(session, frame),
          ...optional('mark', markProvenance(frame)),
          ...optional('underlyingMark', markProvenance(underlyingFrame)),
          ...optional('underlyingMarkResolution', underlyingFrame && 'resolution' in underlyingFrame ? underlyingFrame.resolution : undefined),
          coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
          // The figures are the provisional valuation's when Market Data holds a price for the Trade; the Mark, its coverage and the rest stay Mark-based.
          evaluation: valuation.provisional?.evaluation ?? evaluation,
          ...optional('provisional', valuation.provisional && { ...provisionalFiguresOf(valuation.provisional), ...optional('meter', provisionalMeterOf(valuation.provisional, session.tradingDate, evaluation)) }),
          ...optional('datedLine', datedLine),
          // Provisional Prices value the Trade now, so no first Marks are awaited.
          ...optional('firstMarksDue', valuation.provisional ? undefined : firstMarksDueOf(session, evaluation, datedLine, settlement)),
          ...optional('noLotsAfterMarks', noLotsAfterMarksOf(evaluation, datedLine)),
        };
        // The closes behind a Debt's due status come from the frame read; with none (after expiration, or no Position), from Market Data's frame for the Underlying.
        const hasDebt = narrative.some((item) => item.kind === 'Debt');
        const closes = !hasDebt ? undefined : frame ? closesOf(frame) : session.covered ? await sessionCloses(analysis.plan.underlying, asOf) : undefined;
        // A contract due for settlement has its panel, which says so, so it has no line (decision 105).
        const expiration = settlement.length === 0 ? expirationLineOf(analysis, 'Expires', asOf) : undefined;
        const columns = marksColumnsOf(session);
        const settlementUnderlying = settlement.length > 0 && columns ? await settlementUnderlyingOf(session, analysis.plan.underlying, columns) : undefined;
        // The open lots' average is the Trade Summary's price, for the tracks; a Settlement Due Detail has no tracks (A236).
        const openAverage = settlement.length === 0 ? openLotsAverageOf(derived) : undefined;
        // A309: the Plan Exit facts. The Trade's replay is read only when a saved Hold counts (decision 133): the Holds saved past a line are read from it.
        const replayed = holdsBefore(actions, session.tradingDate).length > 0 ? await assembleReplay(deps, analysis, derived, session, { withJournal: false }) : undefined;
        const planExit = planExitFactsOf({ state: derived, evaluation, sessions: replayed && !('kind' in replayed) ? replayed.sessions : undefined, history: actions, before: session.tradingDate });
        const view: OpenTradeDetail = { ...detailWithoutValuation(planned, analysis, derived, withDueStatus(narrative, closes), lastActivity, settlement), planExit, ...optional('contractExpiration', expiration), ...optional('marksColumns', columns), ...optional('settlementUnderlying', settlementUnderlying), ...optional('openAverage', openAverage), current };
        return { binding, view, ...optional('marketDataSnapshotId', snapshotIdOf(session)) };
      });
    },

    async replayTrade(request) {
      const result = await coherent<TradeReplayView | ReplayNotApplicable>(async () => {
        const { binding } = await deps.persistence.readSnapshot(['meta'], () => Promise.resolve(null));
        // A Workspace moved since the Detail this replay sits beside was bound is not read (A212).
        const bound = request.binding.workspace;
        if (binding.databaseName !== bound.databaseName || binding.contentRevision !== bound.contentRevision) return { changed: true as const };
        const record = await deps.tradeRecord.getRecord({ tradeId: request.tradeId, projection: 'AnalysisInput' });
        if (record.kind === 'NotFound') return { notFound: true as const };
        const analysis = (record as { projection: TradeAnalysisRecord }).projection;
        // A Trade never exposed, or whose facts cannot be replayed, reads no Market Data.
        const whole = derive({ record: analysis });
        if (whole.kind !== 'Derived') return { binding, view: { kind: 'NotApplicable' as const, reason: 'FactsIncoherent' as const, findings: whole.findings } };
        if (analysis.positionChanges.length === 0) return { binding, view: { kind: 'NotApplicable' as const, reason: 'NeverExposed' as const } };
        const session = await openSession();
        const view = await assembleReplay(deps, analysis, whole, session);
        if ('kind' in view) return { binding, view };
        // P130: an Open Trade's meter reading at its latest session; the session before is that session's neighbour in this replay (no extra read).
        const meter = await meterOf(session, analysis, whole, view);
        return { binding, view: { ...view, ...optional('meter', meter) } };
      });
      return result.kind === 'Ready' && 'kind' in result.view ? result.view : (result as ReadViewResult<TradeReplayView>);
    },

    browseTrades<L extends 'Planned' | 'Open' | 'Closed'>(request: TradeBrowseRequest<L>) {
      return coherent<TradeBrowseView<L>>(async () => {
        const page = await deps.tradeRecord.queryRecords({
          lifecycle: request.lifecycle,
          projection: 'Browse',
          // Planned and Closed keep pages of 50; Trade Record pages the Open book by its maximum of 200 (D2 A32).
          ...(request.lifecycle !== 'Open' && { pageSize: BROWSE_PAGE_SIZE }),
          cursor: request.cursor,
        });
        // A cursor is valid only until the next commit.
        if (page.kind === 'CursorExpired') return { rejected: 'CursorExpired' as const };
        const records = page.items as BrowseRecord[];
        const labels = await deps.catalog.resolve(
          [...new Set(records.flatMap((r) => [r.summary.accountId, r.summary.strategyId]))].map((id) => ({
            name: id,
            kind: records.some((r) => r.summary.accountId === id) ? 'Account' : 'Strategy',
            id,
            mode: 'DisplayOnly',
          })),
        );
        const label = (id: string) => (labels.kind === 'Resolved' ? labels.resolved[id] : undefined);
        const labelsOf = (summary: RecordSummary) => ({
          strategy: label(summary.strategyId)?.label ?? '',
          account: label(summary.accountId)?.label ?? '',
          institution: label(summary.accountId)?.institution?.label ?? '',
        });
        // The Open page values each Trade through the module in one read session, which reads each date and Instrument once
        // for every Trade on the page (A191); the Planned and Closed pages derive each Trade once and read no Market Data.
        const asOf = deps.clock.now();
        const session = request.lifecycle === 'Open' ? await openSession(asOf) : undefined;
        // The session before is read as a session of its own, with one date-wide read for the whole page and no earlier-Mark lookup (P133).
        const beforeSession = session?.previousSessionDate ? await deps.marketData.openReadSession({ kind: 'Review', reviewDate: session.previousSessionDate }, { withoutStale: true }) : undefined;
        const valuations = session ? await Promise.all(records.map(({ analysis }) => valueTrade(session, analysis, { provisional: { asOf } }))) : [];
        // The Review's own read of the saved Actions (P168, A301): one range read through the existing index, whatever the number of Trades,
        // from the earliest Plan time on (never later than a first exposure) to the day before the Expected Mark Date. An Exit not carried out is placed first.
        const earliestPlan = records.map((r) => r.summary.planTime).reduce<string | undefined>((a, b) => (a === undefined || Temporal.Instant.compare(b, a) < 0 ? b : a), undefined);
        const history = session && earliestPlan ? await deps.journal.queryActions({ reviewDate: session.tradingDate, since: Temporal.Instant.from(earliestPlan).toZonedDateTimeISO('UTC').toPlainDate().toString(), earlierOnly: true }) : undefined;
        const lastActions = new Map((history?.earlier ?? []).map((action) => [action.tradeId, action] as const));
        const earlier = beforeSession ? await Promise.all(records.map(async ({ analysis }, i) => (valuations[i]?.kind === 'Valued' ? valueTrade(beforeSession, analysis, { factsAtClose: true, skipDatedLine: true }) : undefined))) : [];
        // A Closed page reads no Market Data: Close Reason labels, and the Trades with an Outstanding reflection.
        const closeReasons = request.lifecycle === 'Closed' ? await closeReasonsOf(records.map((r) => r.analysis)) : new Map<string, CloseReasonLabel>();
        const owed = request.lifecycle === 'Closed' ? await tradesWithOutstandingDebt() : new Set<string>();
        const items = records.map(({ summary, analysis }, i) => {
          const valuation = valuations[i];
          if (session && valuation) {
            if (valuation.kind !== 'Valued') return incoherentItem(summary, analysis, labelsOf(summary), valuation.findings, holdingsOf(valuation));
            const earlierValuation = earlier[i];
            const before = beforeSession && earlierValuation?.kind === 'Valued' ? { tradingDate: beforeSession.tradingDate, evaluation: earlierValuation.evaluation } : undefined;
            // A provisional row's meter reads the price, with the last close (the Expected Mark Date's Mark-based result) as its earlier reading.
            const meter = valuation.provisional ? meterReadingOf(valuation.provisional.evaluation, { tradingDate: session.tradingDate, evaluation: valuation.evaluation }) : meterReadingOf(valuation.evaluation, before);
            return {
              ...openItem(summary, analysis, valuation.state, labelsOf(summary), expectedMarkOf(session, valuation.frame), valuation.provisional?.evaluation ?? valuation.evaluation, valuation.settlement, valuation.datedLine, valuation.provisional && provisionalFiguresOf(valuation.provisional)),
              attention: attentionOf(valuation.state, valuation.evaluation, valuation.state.findings, lastActions.get(summary.tradeId)),
              meter,
            };
          }
          const derived = derive({ record: analysis });
          if (request.lifecycle === 'Closed') {
            const closeReason = analysis.closeReason && closeReasons.get(analysis.closeReason.closeReasonId);
            return derived.kind === 'Derived'
              ? closedItem(summary, analysis, derived, labelsOf(summary), closeReason, owed.has(summary.tradeId))
              : incoherentClosedItem(summary, analysis, labelsOf(summary), closeReason, owed.has(summary.tradeId), holdingsOf(derived));
          }
          // A Planned item's Baseline needs a replay; facts that cannot be replayed are surfaced, never repaired.
          return derived.kind === 'Derived' ? plannedItem(summary, analysis, derived, labelsOf(summary)) : incoherentPlannedItem(summary, labelsOf(summary), holdingsOf(derived));
        }) as TradeBrowseItem<L>[];
        // The Open page's default order, one step after the page is selected and valued (A262); Planned and Closed keep Trade Record's orders.
        const ordered = request.lifecycle === 'Open' ? byAttentionOrder(items as readonly (OpenTradeItem | IncoherentOpenTradeItem)[]) as TradeBrowseItem<L>[] : items;
        return { view: { items: ordered, ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}) }, binding: page.binding, ...optional('marketDataSnapshotId', session && snapshotIdOf(session)) };
      });
    },
  };
}
