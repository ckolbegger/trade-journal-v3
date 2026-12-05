import type { RuntimeNotWritable } from '../../delivery/runtime-not-writable.ts';
import type { DueClassification } from '../../domain/journal-debt/index.ts';
import type { Instrument, OptionInstrument } from '../../domain/instrument/index.ts';
import type { Instant } from '../../domain/time/index.ts';
import type { CalculationResult, EntryResolution, ExecutionEffect, ExecutionFact, ExpirationFact, ExpirationPayoffs, ExpirationStandingFigures, IncoherentFacts, IntegrityFinding, LifecycleState, NotApplicableReason, PlanCall, TerminalDisposition, TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import type { TradeSummary } from '../../domain/trade-analysis/index.ts';
import type { Rational } from '../../domain/values/index.ts';
import type { WorkspaceSnapshotBinding } from '../../persistence/index.ts';
import type { StorageFailure } from '../mutation-guard.ts';
import type { AttentionBand, AttentionReason, CalculationFamily, Pressure, MeterReading, PressureResult, PlanExitFacts, SettlementItem } from '../valuation/index.ts';
import type { TradeReplayView } from '../trade-views/index.ts';
import type { AnswerInput, DailyAction, DebtProjection, HistoryAction, DeclineProjection, EntryDefinitionRecord, EntryProjection, JournalIssue, JournalObligationKey, ObligationOutcome, PromptRole } from '../../modules/journal/index.ts';
import type { AcknowledgmentVersion, ExpectedResolutionRevision, MarkFrame, MarketDataConflictedKey, MarketDataIssue, MarketDataPrepareEntry, MarketDataPrepareIssue, MarkResolution, ObservationKey, PreparedMarketDataEntry, RecoverDiagnostic } from '../../modules/market-data/index.ts';

// The request names the date and the as-of instant (Daily Review, "Date, eligibility, and ordering").
// D4 opens LatestCompleted only (P15); an exact date arrives in D15.
export interface OpenDailyReviewRequest {
  readonly date: { readonly kind: 'LatestCompleted' };
  readonly asOf: Instant;
}


// One eligible Trade in the walk.
export interface ReviewTradeItem {
  readonly tradeId: string;
  readonly underlying: string;
  // What the Trade holds, for naming it where it shares an Instrument (decision 67); absent when its facts cannot be replayed.
  readonly summary?: TradeSummary;
  // The latest activity on the Trade (the Plan time before its first Position Change).
  readonly lastActivity: Instant;
  readonly band: AttentionBand;
  readonly reasons: readonly AttentionReason[];
  readonly basis: PressureResult;
  // How far past its Stop the Trade is, in Plan R; present in the StopReached band only.
  readonly stopOverrunR?: Rational;
  // The Trade's most recent Daily Trade Review Action before the Review Date (A305); absent when it has none.
  readonly lastAction?: LastAction;
  // An Exit not carried out (A313): what is still held and what was sold since the Exit's Review Date. Present only when that Action is an Exit and a Position is open.
  readonly exitCarry?: ExitCarry;
}

// What an Exit chosen earlier still holds, unsigned, and what was sold (or bought back, for a short Position) since; `sold` is absent when nothing was.
export interface ExitCarry {
  readonly direction: 'Long' | 'Short';
  readonly held: Rational;
  readonly sold?: Rational;
}

// A saved Action as the page carries it: the Review Date it was saved for, the Action, and the reason when one was saved.
export type LastAction = Pick<HistoryAction, 'reviewDate' | 'action' | 'reason'>;

// A card's panels in work order, as counts and flags (A164). Words are the screen's.
export type PanelProgress =
  | { readonly panel: 'Marks'; readonly done: boolean; readonly resolved: number; readonly needed: number }
  | { readonly panel: 'Reflections'; readonly done: boolean; readonly dueNow: number; readonly later: number }
  // Between Reflections and Action; present only while an option contract's settlement is due (A112, decision 81).
  | { readonly panel: 'Settlement'; readonly done: boolean; readonly needed: boolean }
  | { readonly panel: 'Action'; readonly done: boolean; readonly owed: boolean };

// A `Walked` card has every panel; a `ReflectionsOwed` card (A90) has the Reflections panel alone.
export interface CardProgress {
  readonly kind: 'Walked' | 'ReflectionsOwed';
  readonly panels: readonly PanelProgress[];
  // Every panel is done (A150).
  readonly done: boolean;
}

export interface SliderFigures {
  readonly riskToStop: TradeEvaluation['ongoingRiskToStop'];
  readonly pnl: TradeEvaluation['currentMarkedPnl'];
  readonly rewardRiskNow: TradeEvaluation['rewardRiskNow'];
}

// A Trade of the walk, with its card's progress; an owed reflection never moves its band.
export interface WalkedTrade extends ReviewTradeItem {
  readonly progress: CardProgress;
  // True when an option contract the Trade holds expires on the Review Date (its Settlement Due begins that day, P25); absent otherwise.
  readonly expiresOnReviewDate?: true;
  // The figures the card's slider describes (P39, A150): the same evaluation results `getTrade` returns, unformatted.
  // Absent when the Trade's facts cannot be replayed.
  readonly figures?: SliderFigures;
  // The meter's reading at the Review Date, with the session before as its earlier result (A260). Absent with the figures.
  readonly meter?: MeterReading;
  // The Trade's P&L at the Review Date in dollars and in planned R, with its change since the session before (P178, decision 131). Absent with the figures.
  readonly pnl?: WalkedPnl;
}

export interface WalkedPnl {
  readonly dollars: TradeEvaluation['currentMarkedPnl'];
  readonly planR: TradeEvaluation['currentMarkedPnlInPlanR'];
  readonly change: DayChange;
}

// One Outstanding reflection of a Trade outside the walk: which obligation it answers (the Debt's Entry Type) and how
// `classifyDue` reads its due anchor in this Review (A86).
export interface OwedReflectionItem {
  readonly debtId: string;
  readonly entryTypeKey: string;
  readonly dueAnchor: Instant;
  readonly classification: DueClassification;
}

// A Trade outside the walk with at least one Outstanding reflection, due or not (P20, A89). Its card has the
// Reflections panel alone; `getTrade` returns the card's content (T6.12).
export interface OwedReflectionsTrade {
  readonly tradeId: string;
  readonly underlying: string;
  // The Trade's stored lifecycle: Closed for a Trade closed before the cutoff, Open for one that opened after it.
  readonly lifecycle: LifecycleState;
  // The Trade's Outstanding reflections in due-anchor order.
  readonly owed: readonly OwedReflectionItem[];
  readonly progress: CardProgress;
}

// One Instrument needing the Review-date Mark, with the eligible Trades that hold it. The task is
// Manual while the Mark is Missing; an exact Mark or an acknowledgment resolves it.
export interface MarkRow {
  readonly instrumentKey: string;
  // The Instrument the key names, as the Trades hold it: a screen names a contract by its label, never by parsing the key (K18).
  readonly instrument: Instrument;
  readonly tradingDate: string;
  readonly trades: readonly string[];
  readonly resolution: MarkResolution;
  // The revision the key was read at: the binding a save of its Mark presents.
  readonly resolutionRevision: ExpectedResolutionRevision;
  readonly task: 'Manual' | null;
}

// Sessions before the Review Date without an effective Mark, for one Instrument. They are shown and
// can be filled, but never block the Review (P15, AC-MARK-004).
export interface HistoricalGapGroup {
  readonly instrumentKey: string;
  readonly instrument: Instrument;
  // The eligible Trades that hold the Instrument, in the walk's order, with the first session each is
  // relevant from: a gap before that date is not the Trade's (A153).
  readonly trades: readonly { readonly tradeId: string; readonly from: string }[];
  readonly missing: readonly string[];
  // Sessions the trader acknowledged as unavailable; also listed apart from the Missing ones.
  readonly acknowledged: readonly string[];
  // The resolutionRevision of each listed date, the binding a save of its Mark presents.
  readonly revisions: Readonly<Record<string, ExpectedResolutionRevision>>;
  // The effective acknowledgment of each acknowledged date, for its AcknowledgedUnavailable resolution.
  readonly acknowledgments: Readonly<Record<string, AcknowledgmentVersion>>;
  readonly blocking: false;
}

// One Instrument with exposure before the Review Date and its Available Marks on the previous session and on each session a Trade's gap
// groups list (A288). Missing and acknowledged sessions travel in `earlier`, so `marks` holds Available ones only.
export interface EarlierMarksGroup {
  readonly instrumentKey: string;
  readonly instrument: Instrument;
  // The eligible Trades that hold the Instrument, in the walk's order, with the first session each is relevant from.
  readonly trades: readonly { readonly tradeId: string; readonly from: string }[];
  readonly marks: Readonly<Record<string, EarlierMark>>;
}

export interface EarlierMark {
  readonly resolution: Extract<MarkResolution, { readonly kind: 'Available' }>;
  // The stored record's resolution revision, the binding a Correct of the Mark presents (A290).
  readonly resolutionRevision: number;
}

// Shared with Trade Views, which shows the same item on Trade Detail.
export type { AttentionBand, AttentionReason, CalculationFamily, MeterReading, Pressure, PressureResult, SettlementItem };

// A settlement item as the Review shows it: with the time a sale "before the close" is prefilled with, the minute before the
// settlement instant; absent when the settlement time is not a value (no settlement time, no prefill).
export interface ReviewSettlementItem extends SettlementItem {
  readonly beforeCloseTime?: string;
}

// The task families in their normative order (Daily Review, "Date, eligibility, and ordering").
// D4 has Marks and Trades; Debt and settlement arrive in D5 and D7.
export type ReviewFamily =
  // `previousSession` is the session before the Review Date, absent when there is none; `earlierMarks` lists, per Instrument with
  // exposure before the Review Date, the Available Marks the Marks grid shows beside the gaps (A288). `open` always sets it.
  | { readonly family: 'Marks'; readonly today: readonly MarkRow[]; readonly earlier: readonly HistoricalGapGroup[]; readonly previousSession?: string; readonly earlierMarks: readonly EarlierMarksGroup[] }
  // Between Marks and the walk; present only when a settlement is due, ordered by expiration date then Trade identity.
  | { readonly family: 'Settlement'; readonly items: readonly ReviewSettlementItem[] }
  | { readonly family: 'Trades'; readonly trades: readonly WalkedTrade[] };

// What keeps the Review from being complete, Marks first and then the Trades in the walk's order.
export type IncompleteReason =
  | { readonly code: 'MarkMissing'; readonly instrument: Instrument; readonly tradingDate: string; readonly trades: readonly string[] }
  | { readonly code: 'ActionMissing'; readonly tradeId: string }
  | ({ readonly code: 'SettlementDue' } & SettlementItem)
  // Deferred reflections of the Trade that are due in this Review, in anchor order (P17, AC-REV-006).
  | { readonly code: 'ReflectionDue'; readonly tradeId: string; readonly debtIds: readonly string[] }
  // An Action can be saved, but completion waits until a Trade mutation repairs the disagreement (A59).
  | { readonly code: 'IntegrityDisagreement'; readonly tradeId: string; readonly findings: readonly IntegrityFinding[] }
  | { readonly code: 'IncoherentFacts'; readonly tradeId: string; readonly findings: IncoherentFacts['findings'] };

// What an acknowledged Unavailable Mark leaves uncalculated, as a completed Review discloses it.
export interface UnavailableDisclosure {
  readonly instruments: readonly Instrument[];
  readonly trades: readonly string[];
  readonly families: readonly CalculationFamily[];
}

// Derived from facts each time; nothing about it is stored (Daily Review, "Completion and resumption").
export type ReviewCompletion = { readonly kind: 'Incomplete'; readonly reasons: readonly IncompleteReason[] } | { readonly kind: 'Complete' }
  // Every obligation is resolved, but a required Instrument has only an acknowledgment, never a price.
  | ({ readonly kind: 'CompleteWithUnavailableMarks' } & UnavailableDisclosure)
  // Every obligation is resolved, but the Review Date's Settle Later stands in for an expiration still to record (A316): the trades it
  // names. The Unavailable disclosure rides along when an acknowledged Mark leaves figures uncalculated too.
  | { readonly kind: 'CompleteWithSettlementToRecord'; readonly trades: readonly string[]; readonly unavailable?: UnavailableDisclosure };

// What is still to go on the day, counted from the same facts as the completion's reasons (A300). An expiration to settle owes no Action
// (decision 125), so a Trade with Settlement Due is not counted in `actions`.
// What a Trade still needs, in the order its card works through them (A164).
export type DayNeed = 'Marks' | 'Reflection' | 'SayWhy' | 'Settlement' | 'Action';

export interface DayToGo {
  readonly marks: number;
  readonly actions: number;
  readonly expirations: number;
  // Due reflections that are a Close Review, and the other due reflections.
  readonly closeReviews: number;
  readonly reflections: number;
}

// The day's change in Trade P&L: Unavailable while any Review Date Mark it rests on is Missing or a figure cannot be worked out.
export type DayChange = { readonly kind: 'Value'; readonly dollars: Rational } | { readonly kind: 'Unavailable' };

// The Trades past a line at the Review Date and, for each, the sessions of its current run past it, counted from the replay's start of
// that run through the Review Date (A300, P175).
export interface DayPastLine {
  readonly stop: readonly { readonly tradeId: string; readonly sessions: number }[];
  readonly target: readonly { readonly tradeId: string; readonly sessions: number }[];
}

// What the finished day shows, present only once nothing is to go.
export interface FinishedDay {
  readonly pastLine: DayPastLine;
  // The Action saved for each walked Trade on the Review Date, in the walk's order.
  readonly chosen: readonly { readonly tradeId: string; readonly action: string }[];
  // What comes due next: the Trades whose Action saved for the Review Date is Exit, which the trader still has to record (A313), and each
  // option contract still held that expires after the Review Date, grouped by expiration date, soonest first, in the walk's order within a date.
  // `sessionsLeft` counts the session dates after the Review Date through the expiration; absent where the calendar does not cover them.
  readonly due: {
    readonly sales: readonly string[];
    readonly expirations: readonly { readonly expiration: string; readonly sessionsLeft?: number; readonly contracts: readonly { readonly tradeId: string; readonly instrument: OptionInstrument }[] }[];
  };
}

// The day summary `open` returns beside the walk (A300): every figure comes from the coordinator, the screen only words it.
export interface DaySummary {
  // The Trades in the Review's walk.
  readonly trades: number;
  readonly toGo: DayToGo;
  // The sum over the walk of each Trade's Trade P&L at the Review Date less its figure at the session before (A300).
  readonly change: DayChange;
  // The session after the Review Date, from the calendar alone; absent outside the calendar's coverage.
  readonly nextReviewDate?: string;
  // The sessions with no saved Action of any Trade, from the one after the latest earlier Action (or, with none, the first exposure's date)
  // up to the one before the Review Date. A session the calendar does not cover is left out.
  readonly missed: readonly string[];
  // Present only once nothing is to go (the Review is not Incomplete): on `open`, and on the save that leaves nothing to go (decision 129).
  readonly finished?: FinishedDay;
  // One line per Trade of the walk, in its order, then one for each Trade outside it that owes a due reflection.
  // `marks` is the Trade's count of Review Date Marks still to go (0 for a Trade outside the walk).
  // `closeReview` is true when a reflection the Trade owes now is a Close Review.
  // `action` is the Action saved for the Review Date, when there is one (T95.16 data).
  readonly lines: readonly { readonly tradeId: string; readonly marks: number; readonly closeReview: boolean; readonly needs: readonly DayNeed[]; readonly action?: string }[];
}

// What one Review read represents; getTrade and save compare against it (A46, AC-REV-005).
export interface ReviewBinding {
  readonly workspace: WorkspaceSnapshotBinding;
  readonly catalogRevision: number;
  readonly journalRevision: number;
  readonly marketDataSnapshotId: string;
  // The FactRevision of each eligible Trade and each Trade of the owed-reflection group, by Trade identity.
  readonly factRevisions: Readonly<Record<string, number>>;
  // The Outstanding Debt of each eligible Trade and each Trade of the owed-reflection group that has any, in anchor order: a resolution elsewhere changes a Trade's list (A68).
  readonly outstandingDebts: Readonly<Record<string, readonly string[]>>;
}

export type OpenDailyReviewResult =
  // No Trade is eligible and no reflection is due. Trades with a reflection owed later are still listed, with the
  // binding their cards are opened against (A90).
  | { readonly kind: 'Empty'; readonly reviewDate: string; readonly cutoff: Instant; readonly owed: readonly OwedReflectionsTrade[]; readonly binding: ReviewBinding }
  // `owed` is the group after the walk: due-reflection Trades first, then oldest owed anchor, then Trade identity (A89).
  // `diagnostics` is what recovery reported on the way in (A339), transient and never stored; `open` always sets it, and a screen that builds a Ready view may leave it off.
  | { readonly kind: 'Ready'; readonly reviewDate: string; readonly cutoff: Instant; readonly families: readonly ReviewFamily[]; readonly owed: readonly OwedReflectionsTrade[]; readonly completion: ReviewCompletion; readonly day?: DaySummary; readonly binding: ReviewBinding; readonly diagnostics?: readonly RecoverDiagnostic[] }
  // Writes kept landing between the read phases; nothing incoherent is returned (A46).
  | { readonly kind: 'ChangedDuringAssembly' }
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataIssue[] };

// The Trade to open from an overview: its Review Date and the binding `open` returned.
export interface GetDailyTradeReviewRequest {
  readonly reviewDate: string;
  readonly tradeId: string;
  readonly binding: ReviewBinding;
}

// The Action form: the saved Action, or a new form whose Hold preselection is view state only
// (Daily Review, `getTrade`); nothing is recorded until Save.
export type ActionForm =
  | { readonly kind: 'Saved'; readonly action: DailyAction }
  | { readonly kind: 'New'; readonly viewState: { readonly selectedAction?: 'Hold' } };

// What Save must present: the exact Trade revision, evidence snapshot, obligation, and rendered
// form revision (Daily Review, `save`).
export interface TradeSaveBinding {
  readonly reviewDate: string;
  readonly tradeId: string;
  readonly factRevision: number;
  readonly marketDataSnapshotId: string;
  readonly obligationKey: JournalObligationKey;
  // The revision of the saved Action being edited; absent for a new Action.
  readonly expectedEntryRevision?: number;
  readonly definitionRevision: string;
  // The Workspace database the form was rendered from; a restored or different Workspace is a changed review.
  readonly databaseName: string;
}

// What a resolution of one reflection must present: the Debt revision and the snapshot definition revision it was rendered from.
export interface ReflectionSaveBinding {
  readonly debtId: string;
  readonly debtRevision: string;
  readonly definitionRevision: string;
}

// One Outstanding reflection of the Trade: its snapshot definition as a form, the Position Change it follows, and how it is classified.
export interface OwedReflection {
  readonly debtId: string;
  // The Entry Type's label, as Trade Detail shows it ("Close Review", "Position Change Reflection").
  readonly entryType: string;
  // The Entry Type's key ("entry-type.close-review"), which names the reflection where the label could be renamed; absent on a hand-built card.
  readonly entryTypeKey?: string;
  readonly definition: EntryDefinitionRecord;
  readonly economicTime: Instant;
  readonly executions: readonly ExecutionFact[];
  // Each of those Executions' effect from Trade Analysis's Lot matching, which names an option Execution's role ("Buy to open"); absent when the facts cannot be replayed.
  readonly executionEffects?: Readonly<Record<string, ExecutionEffect>>;
  // The Expiration the Position Change recorded, which is not an Execution (row 21.14); absent when it holds none.
  readonly settlements?: readonly ExpirationFact[];
  readonly classification: DueClassification;
  // The roles the Debt requires an answer to, when it was owed with any: a sale that left the Plan Exit owes its Plan Departure Reason (U14).
  readonly requires?: readonly PromptRole[];
  readonly saveBinding: ReflectionSaveBinding;
}

// One saved Action of the card's last decisions: its Review Date, the Action, the reason when one was saved, and that session's Trade P&L
// from the replay series (absent when the Trade cannot be replayed or has no session that date).
export interface DecisionLine {
  readonly date: string;
  readonly action: string;
  readonly reason?: string;
  readonly tradePnl?: CalculationResult<Rational>;
}

// A305: what the Trade's saved Actions before the Review Date say.
export interface LastDecisions {
  // The four most recent, newest first.
  readonly recent: readonly DecisionLine[];
  // How many saved Actions are earlier than those.
  readonly earlier: number;
  // The sessions after the last Action and before the Review Date, which the Trade had no Review for; from its first exposure when it has none.
  readonly sessionsWithoutReview: readonly string[];
  // The line the Trade was past, and the consecutive earlier Review Dates on which Hold was saved while it was; absent with none.
  readonly heldPast?: { readonly line: 'Stop' | 'Target'; readonly sessions: number };
}

export interface DailyTradeReview {
  readonly tradeId: string;
  readonly underlying: string;
  // The Trade's stored lifecycle now, which differs from the cutoff's for a Trade closed after the close (A91).
  readonly lifecycle: LifecycleState;
  readonly summary?: TradeSummary;
  // A254: the Trade's replay to the Review Date, the view `replayTrade` returns, with no Journal items placed; absent when the Trade's facts
  // cannot be replayed. `open` does not read it.
  readonly replay?: TradeReplayView;
  // What the Replay strip says of that replay (T95.56); present with it.
  readonly strip?: ReplayStripFigures;
  // The Trade's band and reasons, as the overview lists them.
  readonly attention: ReviewTradeItem;
  // The Plan Call at the Review Date's Marks and the condition that made it (A306); absent when the Trade's facts cannot be replayed.
  readonly planCall?: PlanCall;
  // The Plan's Thesis and "No longer valid if", the text Trade Detail shows (P177, decision 130).
  // `getTrade` always returns it; optional so a card built by hand needs none (the screen that shows it, T95.16, reads it).
  readonly plan?: { readonly thesis: string; readonly invalidation: string };
  readonly labels: { readonly strategy: string; readonly account: string; readonly institution: string };
  // The Review-date frame, with its Stale context when the Mark is Missing; this and the figures
  // below are absent when the Trade's facts cannot be replayed.
  readonly frame?: MarkFrame;
  // Evaluated at the Review cutoff with the Review-date frame.
  readonly evaluation?: TradeEvaluation;
  // The Position held at the Stale context's close, valued with that session's own exact Mark (P13, A54).
  readonly datedLastClose?: { readonly tradingDate: string; readonly evaluation: TradeEvaluation; readonly meter?: MeterReading };
  // The open option contract's expiration date and the session dates after the Review Date through it (T95.17, decision 131); absent for a Trade
  // that holds no option, and the sessions where the calendar does not cover them or the contract expires on or before the Review Date.
  readonly expiration?: { readonly date: string; readonly sessionsLeft?: number };
  // The option contracts the Trade still holds at or past expiration; empty otherwise. The signed quantity carries the
  // assignment or exercise explanation, the settlement time the Record expiration route (A111, A112, decision 88).
  readonly settlement: readonly ReviewSettlementItem[];
  // Where the contract settlement is due on finished, from the Underlying's Mark for the expiration session (A314); present only with a settlement
  // item and absent when the Trade's facts cannot be replayed. Unavailable when that session has no Mark for the Underlying.
  readonly expirationStanding?: CalculationResult<ExpirationStandingFigures>;
  // The Review Date of the latest Settle Later saved before this one; absent when there is none (A315).
  readonly settledLaterOn?: string;
  // The Planned and Current Expiration Payoff views, kept apart from every Mark-dependent figure (A122).
  // Absent when the Trade's facts cannot be replayed.
  readonly payoff?: ExpirationPayoffs;
  // The Trade's Outstanding reflections, oldest anchor first then Debt identity (A68); they sit above the Action form.
  readonly reflections: readonly OwedReflection[];
  // The card's progress, as `open` lists it on the Trade's walked item (A165).
  readonly progress: CardProgress;
  // The Trade's last decisions before the Review Date (A305).
  // `getTrade` always returns it; optional so a card built by hand needs none (the screen that shows it, T95.19, reads it).
  readonly decisions?: LastDecisions;
  // The Plan Exit facts the exit form states and measures a sale with (T95.37, A309); absent when the facts cannot be replayed.
  readonly planExit?: PlanExitFacts;
  readonly form: ActionForm;
  // The Daily Trade Review definition revision the form was rendered from.
  readonly definitionRevision: string;
  readonly saveBinding: TradeSaveBinding;
}

// T95.56, decision 131: what the Replay strip's words say, counted by the coordinator from the replay the card already holds. Dates are
// trading dates. A role is absent when the replay carries no crossings.
export interface ReplayStripRole {
  // The session the line was first crossed.
  readonly first?: string;
  // The start of the unbroken run past the line that holds the Review Date, and the sessions in it through the Review Date.
  readonly since?: string;
  readonly sessions?: number;
}

export interface ReplayStripFigures {
  // The sessions of the Trade's replay, through the Review Date or the Trade's last.
  readonly sessions: number;
  // The worst and best Trade P&L by session (the replay's Low and High key moments); absent with no figure.
  readonly low?: { readonly date: string; readonly value: Rational };
  readonly high?: { readonly date: string; readonly value: Rational };
  readonly stop?: ReplayStripRole;
  readonly target?: ReplayStripRole;
}

// A Trade summary for its lifecycle on an owed-reflection card, derived from all the Trade's facts, with no cutoff (A90).
// Absent when the facts cannot be replayed.
export type OwedTradeSummary =
  | {
      readonly kind: 'Closed';
      readonly realizedPnl: Rational;
      readonly realizedR: CalculationResult<Rational, never, Extract<NotApplicableReason, { reason: 'NotClosed' }>>;
      readonly terminalDisposition: TerminalDisposition;
      // The side of an option Trade's leg, which words its disposition mechanisms (a Long leg's Executions are sales); absent for stock.
      readonly optionSide?: 'Long' | 'Short';
      // The Close Reason the Trade was closed with; absent only when it was closed without one. The label is blank when the
      // Catalog cannot resolve the identity.
      readonly closeReason?: { readonly id: string; readonly label: string };
      // The current outcome of the Trade's Close Review obligation: a completed Entry, a decline, or the Debt still owed.
      readonly closeReviewOutcome?: ObligationOutcome;
      readonly terminalTime?: Instant;
      // The Plan the Trade set out with, for the closed card's Plan column (W150): the leg, its Stop and Target conditions, and the
      // planned result (the Plan Baseline's original reward and its reward-to-risk ratio in R).
      readonly plan: {
        readonly side: 'Long' | 'Short';
        readonly instrument: Instrument;
        readonly quantity: string;
        readonly intendedEntry: string;
        readonly stops: readonly { readonly kind: 'UnderlyingPrice' | 'StructureValue'; readonly price: string }[];
        readonly targets: readonly { readonly kind: 'UnderlyingPrice' | 'StructureValue'; readonly price: string }[];
        readonly plannedReward: Rational;
        readonly plannedR: Rational;
      };
      // What happened: each effective fill in Fact Order and each expiration the Trade recorded, one line each (never summed).
      readonly fills: readonly { readonly action: 'Buy' | 'Sell'; readonly quantity: string; readonly price: string; readonly economicTime: Instant }[];
      readonly expirations: readonly { readonly quantity: string; readonly economicTime: Instant }[];
    }
  | { readonly kind: 'Open'; readonly position?: TradeSummary; readonly entryResolution: EntryResolution };

// A card of the group after the walk (A90): the Trade's summary and its Outstanding reflections, due or not, and nothing
// else. It has no Action form, evaluation, or Mark frame, and its progress has the Reflections panel alone.
export interface OwedReflectionsCard {
  readonly tradeId: string;
  readonly underlying: string;
  readonly lifecycle: LifecycleState;
  readonly labels: { readonly strategy: string; readonly account: string; readonly institution: string };
  readonly summary?: OwedTradeSummary;
  // The Trade's replay to the Review Date with no Journal items, and what the Replay strip says of it (decision 136); absent when the facts cannot be replayed.
  readonly replay?: TradeReplayView;
  readonly strip?: ReplayStripFigures;
  // The Trade's Outstanding reflections in due-anchor order, each with its snapshot form and save binding.
  readonly reflections: readonly OwedReflection[];
  readonly progress: CardProgress;
}

export type GetDailyTradeReviewResult =
  // A card of the walk (kind `Walked`).
  | { readonly kind: 'Ready'; readonly reviewDate: string; readonly cutoff: Instant; readonly trade: DailyTradeReview }
  // A card of the owed-reflection group (kind `ReflectionsOwed`).
  | { readonly kind: 'ReflectionsOwed'; readonly reviewDate: string; readonly cutoff: Instant; readonly card: OwedReflectionsCard }
  // The Trade's facts or the Review-date evidence no longer match the overview's binding (A46, AC-REV-005).
  | { readonly kind: 'ReviewChanged' }
  | { readonly kind: 'ChangedDuringAssembly' }
  | { readonly kind: 'Rejected'; readonly issues: readonly MarketDataIssue[] };

// The Action the trader chose; Hold has an optional Intent, the other three require it.
export type ActionChoice = 'Hold' | 'Exit' | 'Roll' | 'Adjust';

// SaveTradeAction: the exact binding `getTrade` returned, the chosen Action, its Intent, and the definition's optional answers
// (Conviction now, the Anything-considered text, the Note). A blank text is unanswered; an answer left out is not recorded.
export interface SaveTradeActionRequest {
  readonly kind: 'SaveTradeAction';
  readonly binding: TradeSaveBinding;
  readonly action: ActionChoice;
  readonly intent?: string;
  readonly conviction?: number;
  readonly considered?: string;
  readonly note?: string;
}

// ResolveReviewDebt: one Outstanding reflection answered against its snapshot definition (the binding's revision) or declined (A64).
export interface ResolveReviewDebtRequest {
  readonly kind: 'ResolveReviewDebt';
  readonly reviewDate: string;
  readonly binding: ReflectionSaveBinding;
  readonly resolution:
    | { readonly kind: 'Answer'; readonly answers: Readonly<Record<string, AnswerInput>> }
    | { readonly kind: 'Decline'; readonly reason?: string };
}

// SaveReviewMarks: the page's Marks saved in one commit, every Mark or none (P37, A155, A303). No Trade is named:
// entries may name any Instrument and session the page shows, up to 100. `binding` is the overview's. Market Data
// validates and checks every entry. A CorrectMark entry for the Review Date that replaces a typed Mark is saved with
// the reason "Fixed in the same Review", whatever reason it carries.
export interface SaveReviewMarksRequest {
  readonly kind: 'SaveReviewMarks';
  readonly reviewDate: string;
  readonly binding: ReviewBinding;
  readonly entries: readonly MarketDataPrepareEntry[];
}

// SettleLater: the Review Date's Daily Trade Review Entry for a Trade with Settlement Due, holding the protected option and nothing else (A315).
// The binding is the card's. It creates no Trade fact and finishes this Review only; the next Review Date asks again.
export interface SettleLaterRequest {
  readonly kind: 'SettleLater';
  readonly binding: TradeSaveBinding;
}

export type SaveDailyReviewRequest = SaveTradeActionRequest | SettleLaterRequest | ResolveReviewDebtRequest | SaveReviewMarksRequest;

// How many of the eligible Trades have an Action for the Review Date.
export interface ReviewProgress {
  readonly tradesWithAction: number;
  readonly tradesEligible: number;
}

// The first obligation still open, in the normative family order: a Missing Review-date Mark, then
// the first card of the walk that is not done (with the form to answer, as `getTrade` returns it), then
// the first card of the owed-reflection group that is not done, then nothing, and completion says why.
export type ReviewNextStep =
  | { readonly kind: 'Mark'; readonly row: MarkRow }
  | { readonly kind: 'Trade'; readonly trade: DailyTradeReview }
  // After the walk, the first card of the owed-reflection group that is not done (A90).
  | { readonly kind: 'OwedTrade'; readonly card: OwedReflectionsCard }
  | { readonly kind: 'Done' };

// The Review under the facts the save left: derived like `open`, with a binding for the next reads.
export type PostSaveReview =
  | {
      readonly kind: 'Ready';
      readonly progress: ReviewProgress;
      readonly completion: ReviewCompletion;
      readonly nextStep: ReviewNextStep;
      readonly binding: ReviewBinding;
      // The day summary of the Review under these facts, equal to a fresh `open`'s (decision 129); absent when nothing is walked.
      readonly day?: DaySummary;
      // The progress of the Trade the save resolved, when it is walked (A165).
      readonly cards: readonly { readonly tradeId: string; readonly progress: CardProgress }[];
    }
  // The Action is saved; writes kept landing while the Review was read again. Open it afresh.
  | { readonly kind: 'ChangedDuringAssembly' };

// What each saved key now reports, equal to the record the commit wrote (AC-RESP-001).
export interface SavedMark {
  readonly key: ObservationKey;
  readonly resolution: MarkResolution;
  readonly resolutionRevision: number;
  readonly classification: PreparedMarketDataEntry['classification'];
}

// The step after a Marks save: a Missing Review-date Mark first (P36), shown on the card of the first walked
// Trade that holds the Instrument; otherwise as after an Action save.
export type MarksNextStep =
  | { readonly kind: 'Mark'; readonly row: MarkRow; readonly trade: DailyTradeReview }
  | { readonly kind: 'Trade'; readonly trade: DailyTradeReview }
  | { readonly kind: 'OwedTrade'; readonly card: OwedReflectionsCard }
  | { readonly kind: 'Done' };

// The Review under the Marks a save left, rendered by the screen with no further read (P38, A157).
export type PostMarksReview =
  | {
      readonly kind: 'Ready';
      readonly progress: ReviewProgress;
      readonly completion: ReviewCompletion;
      readonly binding: ReviewBinding;
      // The day summary of the Review under these Marks, equal to a fresh `open`'s (decision 129).
      readonly day?: DaySummary;
      // Every walked Trade in attention order, with its revised band, reasons and meter reading.
      readonly trades: readonly WalkedTrade[];
      // The card of the first Trade in the new order, evaluated with the Marks.
      readonly trade: DailyTradeReview;
      readonly nextStep: MarksNextStep;
    }
  // The Marks are saved; writes kept landing while the Review was read again. Refresh with `open` and `getTrade`.
  | { readonly kind: 'ChangedDuringAssembly' };

// The Review-date evidence as it is now, so the trader sees what changed.
export interface RefreshedEvidence {
  readonly marketDataSnapshotId: string;
  readonly frames: readonly MarkFrame[];
  // The Trade's current FactRevision; absent when the Review no longer finds the Trade eligible.
  readonly factRevision?: number;
}

// Daily Review's own issues (P166). The Action is not saved until each Instrument its figures require has its Review Date Mark saved or acknowledged Unavailable.
export type DailyReviewIssue = { readonly code: 'ReviewMarksUnresolved'; readonly instruments: readonly Instrument[] } | { readonly code: 'IntentRequired' }
  // A Trade with Settlement Due owes no Action (A315); Settle Later is for that Trade alone.
  | { readonly code: 'ActionNotOwed' }
  | { readonly code: 'SettleLaterNotApplicable' };

export type SaveDailyReviewResult =
  | { readonly kind: 'Saved'; readonly action: DailyAction; readonly review: PostSaveReview }
  // A reflection resolved: its Entry or decline, the Debt's transition, and the Review under the facts it left (A67).
  | { readonly kind: 'DebtResolved'; readonly entry?: EntryProjection; readonly decline?: DeclineProjection; readonly debt: DebtProjection; readonly review: PostSaveReview }
  // Marks saved in one commit: each key's report and the Review under them (P37, P38).
  | { readonly kind: 'MarksSaved'; readonly marks: readonly SavedMark[]; readonly review: PostMarksReview }
  // A Mark, an acknowledgment, or the Trade's facts changed since the binding; nothing was written.
  | { readonly kind: 'ReviewChanged'; readonly evidence: RefreshedEvidence }
  // Another Action was saved for the Trade and date since the binding, or the Debt was resolved elsewhere (with the obligation's current outcome); nothing was written.
  // For Marks, `keys` names every key that moved or already has an exact Mark, as Market Data reports them; never retried.
  | { readonly kind: 'Conflict'; readonly currentOutcome?: ObligationOutcome; readonly keys?: readonly MarketDataConflictedKey[] }
  | { readonly kind: 'NotFound' }
  | { readonly kind: 'Rejected'; readonly issues: readonly (JournalIssue | MarketDataIssue | MarketDataPrepareIssue | DailyReviewIssue)[] }
  | { readonly kind: 'ChangedDuringAssembly' }
  | RuntimeNotWritable
  | StorageFailure;

// A Marks save can also be refused because its binding names another Workspace: nothing was written, and there is no Trade to refresh evidence for.
export type SaveReviewMarksResult = SaveDailyReviewResult | { readonly kind: 'ReviewChanged'; readonly evidence?: undefined };
