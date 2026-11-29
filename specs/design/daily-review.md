# Daily Review

## Contract

Daily Review coordinates the after-close ritual for one exact completed U.S. trading session. It derives eligibility and progress from corrected Trade facts, Market evidence, Journal outcomes, and reference data. It owns no Review Session, stage, completion flag, Action fact, Mark, trading fact, or report.

```text
interface DailyReview
  open(request: OpenDailyReviewRequest) -> OpenDailyReviewResult
  getTrade(request: GetDailyTradeReviewRequest) -> GetDailyTradeReviewResult
  getDebt(request: GetDailyReviewDebtRequest) -> GetDailyReviewDebtResult
  save(command: DailyReviewSaveCommand) -> DailyReviewSaveResult
```

Calling `open` again is refresh. There is no start, finish, progress-save, skip, trade execution, or subscription operation.

## Date, eligibility, and ordering

The request selects `LatestCompleted` or one `ExactCompleted` Review Date plus an as-of instant. Market Data resolves its session cutoff. Eligible Trades are those whose corrected effective facts place stored/verified Lifecycle State at `Open` at that cutoff—not those open today. A later correction may restate past eligibility and completion.

The task-family order is normative:

1. unresolved current-date Missing Marks;
2. due Journal Debt;
3. settlement facts still due;
4. the attention-ranked eligible Trade walk.

A Trade's due Journal Debt and its settlement still due may be presented with that Trade inside the walk, ahead of its Action; the walk then ranks a Trade with settlement due by the bands below (plan decisions 29, 61 and 125).

Acknowledged Unavailable evidence is resolved but disclosed. Historical gaps are separately visible and do not block the current Review.

Attention uses transparent bands: factual/management blocker, an Exit not carried out, settlement due, Stop reached, Target reached, evidence limited, quantified pressure, then routine. An Exit is not carried out when the Trade's most recent Daily Trade Review Action before the Review Date is Exit. Within the Stop-reached band, Trades sort by Stop Overrun in R, deepest first, ahead of the within-band order below. It returns reasons and inputs, not a stored severity or discipline score. Within a Review view, order is stable: saving an Action or resolving Debt does not reorder it. A fresh `open`, or a Marks save that returns a refreshed view, may produce a new order (plan decision 125).

Pressure is the share of its planned range that a Trade has travelled since entry, toward its Stop or toward its Target. Risk uses Monetary Ongoing Risk to Stop when it is a Value, otherwise evaluable Worst-Case Ongoing Risk; reward uses Incremental Reward to Target when it is a Value, otherwise evaluable Maximum Incremental Reward. Each is also evaluated at entry: the same calculation with each open Lot's open cost, without fees, in place of the Mark. The losing share is the risk consumed since entry (risk at entry less current risk) divided by risk at entry; the winning share is the reward consumed since entry divided by reward at entry. Pressure is the larger share that is positive, or 0 at entry. A Trade halfway from entry to its Stop and one halfway from entry to its Target both have pressure 1/2. Unbounded reward at entry makes the winning share Zero. Missing inputs, Unbounded risk at entry, and a risk or reward at entry that is not positive on the side the Trade has moved toward are Not Comparable. Comparable Trades with pressure above 0 are in the quantified-pressure band; Trades with pressure 0, and Not Comparable Trades that are not evidence limited, are routine. Boundary-reached status stays in its higher band even if risk distance has become zero. Within a band, comparable pressure sorts descending, then a Trade on its losing side before one on its winning side, then Last Activity descending, then stable Trade identity; Not Comparable Trades follow the comparable ones. Every reason and selected basis is returned: the side, the share, and the risk or reward at entry and now.

## `open`

Open first resolves the date, then queries Trade Record's correction-aware `StateAtEconomicCutoff(Open)`, derives every returned Trade, aggregates each exact Instrument requirement using the earliest relevant condition date, and calls Market Data recovery in bounded batches. It then assembles one coherent authoritative read of Trade, evidence, Journal outcomes/Debt, and labels.

The only possible open-time write is provider observation recovery through Market Data. Opening never creates a Review, Action, placeholder, Debt, Deviation, or behavioral evidence.

```mermaid
sequenceDiagram
    participant UI
    participant DR as Daily Review
    participant MD as Market Data
    participant TR as Trade Record
    participant TA as Trade Analysis
    participant J as Journal
    participant RC as Reference Catalog
    UI->>DR: open(LatestCompleted or exact completed date)
    DR->>MD: resolve completed session cutoff
    MD-->>DR: Review Date and cutoff
    DR->>TR: queryRecords(Open at cutoff, AnalysisInput batch)
    TR-->>DR: Eligible corrected records
    DR->>TA: derive(records)
    TA-->>DR: Instrument and condition-history requirements
    DR->>MD: recover(aggregated earliest relevance)
    MD-->>DR: Snapshot-bound frames, current resolutions, and historical gaps
    DR->>TA: evaluate and replay each Trade
    DR->>J: query(Action outcomes and due Debt in batches)
    DR->>RC: resolve displayed references
    DR-->>UI: Ready overview, stable order, progress, and next step
```

Provider absence/failure, or a closing observation the provider has not yet published, yields a Ready view with Manual Mark tasks and safe diagnostics. The Review Date is a completed session, so every Mark the Review uses is a saved Mark for that session, never a Provisional Price. Empty means no eligible Trades and no other required task; completed Reviews with eligible Trades remain Ready (plan decision 144).

## `getTrade`

Returns one bound eligible Trade with factual summary, labels, exact Mark frame/Stale context, valuation/risk/payoff results, replay and Deviation comparison, due routes, and Action form state. If the overview binding is no longer coherent it returns `ReviewChanged`, never a hybrid.

For a new Action, the returned view state follows the Plan Call (see "Following the Plan"): Hold is preselected only when the call is `Hold`, and nothing is preselected otherwise. With Hold preselected, the visible Save button creates the one-click unchanged-Hold path. Opening, selecting, or navigating away records nothing. Roll and Adjust require nonblank Intent; Hold and Exit require it as "Following the Plan" states. Saving any Action records intent only. The Review may then present the Trade Workflow's own form in place, or offer navigation to it; the Action itself never executes or infers a Position Change, and a Position Change is recorded only by Trade Workflows (plan decision 125).

## Following the Plan

The Plan Exit is the Plan's own exit: the whole open Position, when a headline Stop or Target is reached. The Plan Call for a Review Date is derived each time from `evaluate` at that date's Marks and is never stored: `Out` when a headline Stop is Breached or a headline Target is Reached; `Hold` when every stated headline condition is evaluable and none is reached; otherwise `Unknown`.

Saving an Action is refused, with a typed no-write result, while a current Mark the Trade requires is Missing. An Unavailable acknowledgment resolves the Mark and leaves the call `Unknown`.

Intent follows the call. Hold requires nonblank Intent when the call is `Out`. Exit requires it unless the call is `Out`. Roll and Adjust always require it. Daily Review enforces this at Save; the Entry Definition requires Intent only for Roll and Adjust. The rule records nothing but the Intent and creates no Deviation (plan decision 125).

## `getDebt`

Pages global due Debt or loads one exact stored form. Due means Outstanding with due time at or before the Review cutoff. It is not restricted to Open Trades. Workflow-bound management Debt sorts before Journal-only Debt, then by oldest due time and stable identity. Missing Daily Trade Review Actions are absence-derived and never converted to Debt.

Journal-only Debt may be answered or declined where policy permits. Debt requiring a Trade Workflow returns the exact route and cannot be settled with prose alone.

## `save`

The command is either `SaveTradeAction` or `ResolveReviewDebt`.

Saving an Action requires the exact Review view, Trade/Fact revision, evidence snapshot, obligation key, and rendered form revision. The coordinator re-reads the Trade, re-resolves the normalized Market evidence, reruns derivation/replay, and compares recorded versus expected Stop-Discipline occurrences. It then atomically stages any narrow Deviation reconciliation and the dated Journal Action.

The Action always has Source Daily Review, a Trade Anchor, and Daily Review origin `(Trade, Review Date)`. Its moment time is the Review cutoff while authored time is the actual Save time. A retry or revision updates the same obligation/Entry identity under expected revision rather than creating a duplicate. For a Trade with Settlement Due, `SaveTradeAction` accepts only Settle Later (see "Settlement Due"), and it accepts Settle Later for no other Trade (plan decision 125).

An accepted `DailyReviewSaveResult` returns the saved Action or Debt outcome, any reconciled Deviation occurrences, the revised progress/completion result, and the next step under the same post-commit facts. The caller continues the Review directly from this response without calling `open` or `getTrade` again.

```mermaid
sequenceDiagram
    participant UI
    participant DR as Daily Review
    participant TR as Trade Record
    participant MD as Market Data
    participant TA as Trade Analysis
    participant J as Journal
    participant TX as Transaction
    UI->>DR: save(Hold Action with Review binding)
    DR->>TR: Re-read exact Trade revision
    DR->>MD: Resolve same request with ExpectedSnapshot
    MD-->>DR: SnapshotUnchanged
    DR->>TA: Replay and compare Stop episodes
    TA-->>DR: One new Stop Discipline occurrence
    DR->>TR: prepareChange(narrow Deviation reconciliation)
    DR->>J: prepareEffects(one dated Action Entry)
    DR->>TX: Apply both prepared effects
    TX-->>DR: Atomic commit
    DR-->>UI: Saved Action, occurrence, progress, and next step
```

If a Mark, acknowledgment, Daily Bar, Trade fact, or existing Action changed, Save returns `ReviewChanged` or `Conflict` and writes nothing.

```mermaid
sequenceDiagram
    participant UI
    participant DR as Daily Review
    participant MD as Market Data
    UI->>DR: save(Action against snapshot M7)
    DR->>MD: Validate normalized request at M7
    MD-->>DR: SnapshotChanged with M8
    DR-->>UI: No write and refreshed evidence
```

A Daily Trade Review outcome is unique by Entry Type, Trade, and Review Date. A retry edits the same Entry identity under expected revision rather than duplicating it. Moment time is the Review cutoff; authored time is actual Save time.

Resolving Journal-only Debt creates an Entry and settles Debt together, or records an allowed explicit decline. A workflow-routed Debt returns `NeedsTradeWorkflow` with no write.

## Settlement Due

When an option reaches a factual settlement point without an explicit outcome, Review reports Settlement Due and remains incomplete until the outcome is recorded or the trader saves Settle Later for that Trade and Review Date. Only Trade Workflows may record Expiration, Assignment, Exercise, or cash settlement; the Review may present that workflow's form in place. The calendar never manufactures Expiration.

A Trade with Settlement Due owes no Hold, Exit, Roll, or Adjust for that Review Date. Settle Later is the trader's explicit statement that an Assignment or Exercise will be recorded later. It is available only while the installed release cannot record that outcome. It is saved as that date's Daily Trade Review Entry, creates no settlement fact, and resolves the settlement obligation for that Review Date only: the next Review reports Settlement Due again (plan decision 125).

The Trade Workflow response is sufficient to present the committed settlement. Opening Daily Review afterward is a separate view request that resumes the ritual and rederives its broader task set; it is not a read-back required to complete the settlement command.

```mermaid
sequenceDiagram
    participant UI
    participant DR as Daily Review
    participant TW as Trade Workflows
    UI->>DR: open(review date)
    DR-->>UI: Settlement Due and Incomplete
    UI->>TW: recordPositionChange(explicit settlement outcome)
    TW-->>UI: Post-commit settlement state for every affected Trade
    UI->>DR: open(same review date)
    DR-->>UI: Settlement blocker cleared and eligibility rederived
```

## Completion and resumption

Completion is derived each time:

- `Incomplete` while an eligible Trade that owes an Action lacks a saved one, a required current Mark is Missing, due Debt remains, settlement is due with neither a recorded outcome nor a Settle Later for that date, management is due, a deterministic Deviation awaits reconciliation, or integrity prevents a coherent result;
- `Complete` when every obligation is resolved with exact current Marks and no Settle Later;
- `CompleteWithUnavailableMarks` when all obligations are resolved but at least one required Instrument has only an explicit unavailable acknowledgment. The result lists Instruments, Trades, and affected calculation families;
- `CompleteWithSettlementToRecord` when all obligations are resolved but at least one Trade's settlement is resolved only by Settle Later. The result lists those Trades. When unavailable acknowledgments also apply, the result carries both disclosures (plan decision 125).

An older Mark cannot produce either completed state. Acknowledgment resolves evidence work but cannot make a calculation a Value.

There is no finish gesture. Closing and reopening finds saved Actions and Debt outcomes from facts. Voiding an Action, correcting eligibility, or changing settlement may make a previously complete date incomplete without erasing history.

## Default Action definition

The initial Daily Trade Review Action options are Hold, Exit, Roll, and Adjust, plus the protected option Settle Later, which is saved only as "Settlement Due" states and is never offered among the four. Hold must remain available while the one-click capability is installed. Roll and Adjust require Intent; Hold and Exit require it as "Following the Plan" states. “Watch Closely” is not an Action. Missing Action is never inferred as Hold (plan decision 125).

See [Journal](journal.md), [Market Data](market-data.md), and [Trade Workflows](trade-workflows.md).
