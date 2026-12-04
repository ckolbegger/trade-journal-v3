# The D10 prefactor: design record

Started 2026-12-03 on `claude-opus-5.5` at `8495ebe9` (the design handoff, on top of `acc25e5c`, tag `claude-opus-5.5-d11`). Handoff: [D10-prefactor-design-handoff.md](D10-prefactor-design-handoff.md). This record is written section by section as each point is settled with the user. A section is agreed only when it says "Settled".

**Agreed by the user on 2026-12-04 (Q26): plan decision 147, revision 140, tag `claude-opus-5.5-plan-r140`.** The breakdown is drafted next, from [D10-prefactor-drafting-handoff.md](D10-prefactor-drafting-handoff.md).

## 1. Settled before this session

The user settled these on 2026-12-03 (the handoff's section 4); they are not reopened here.

1. A prefactor runs before D10's breakdown, from tag `claude-opus-5.5-d11`; D10's breakdown is drafted against the new modules.
2. The Trade Record / Trade Analysis split stays (ADR 0001, ADR 0003). Trade Record owns the stored facts and the commits; Positions, and any interpretation of the Plan's Legs, belong to Trade Analysis.
3. One source for reading Legs, no exceptions: after the prefactor nothing outside Trade Analysis reads the raw Plan's Legs, enforced by a lint rule. Writing a Plan is not reading it; this record settles the rule's exact scope.
4. Two deepenings, in order: Trade Analysis (what a Trade holds, then `evaluate` choosing its Instruments), then Valuation (`valueTrade` stops picking frames, then current figures with their source).
5. Shaped for several Legs, built for today's: stock and single-option Trades only. Spread behaviour stays in D10.
6. Each task deletes the code it replaces and that code's tests in the same commit and reports the change in test count; integration and browser tests stay unchanged (a change to one is a stop-and-ask), except as section 3.8 allows for a removed or renamed field; the benchmark runs after the gate; a critic is optional.

## 2. Two possible mismatches on screen

### 2.1 The P&L card's "since" line

**Found (confirmed by a temporary test, deleted).** Trade Detail's P&L card (`src/ui/cockpit/rail/pnl.props.ts`, `openProps`) takes its headline from `view.current.evaluation.currentMarkedPnl`, which `trade-views.ts` (about line 924) fills from the provisional valuation whenever a Provisional Price is held. Its "since" line comes from the Replay's newest completed session (`replay.sessions.at(-1).change`, Mark minus Mark) and never looks at `view.current.provisional`. Example (Trade O-C3): on Marks, "$188.05" over "+$169.35 since Mon Oct 12" agree (Monday $18.70). On Thursday at 10:15 with Provisional Prices, "$250.00" sits over the same "+$169.35 since Mon Oct 12", so the trader reads Monday as $80.65, where the true gain since Monday is $231.30. Neither string says provisional; only the "Prices at … · provisional" line above the card does. The line came from D8P (A211, W3, T8P.22), before Provisional Prices; D11 gave the Marks table's Change the provisional treatment (T11.36-D11) but not this line. `specs/design/ui-contract.md` says a provisional figure "replaces the Mark-based figure rather than standing beside it".

**Settled (the user, 2026-12-03): fix, measuring from the last Mark.** While the card's figures are provisional, the since line compares the provisional Trade P&L with the newest completed session's Mark-based Trade P&L, dated that session: with Marks giving +$200 on Wednesday and a Provisional Price giving +$300 on Thursday, the line reads "+$100.00 since Wed Oct 14". This is T11.36-D11's rule for the Marks table's Change, and the line keeps W3's form; on Marks alone it is unchanged. Rejected: hiding the line while provisional; keeping it. Edges (checked 2026-12-03): the Mark-based figure is `ReplaySession.tradePnl` of the newest completed session (`replay-series.ts:203`); a Trade opened today still shows "Trade P&L once the {date} session ends" (`firstMarksDue`), unchanged. **Settled in section 5.3 (Q19):** when the newest completed session has no Mark-based Trade P&L (a missing Mark), the line is not shown. Today, on Marks alone, the line is not shown when the newest session has no figure; T11.36-D11's per-Instrument Change shows "—" in that case. A refactor changes no behaviour, so this is its own task in the breakdown, after the Valuation deepening returns the Change with its source (section 5), so the rule lives in Valuation and not in `pnl.props.ts`.

### 2.2 The Open list's Needs you order

**Found (confirmed by a temporary test, deleted).** The Open list has no "Needs you" group; the only effect is the row order ("In the Review's order"). `browseTrades` (`trade-views.ts`, about line 1020) builds each row's figures, badges and meter from `valuation.provisional?.evaluation` but passes the Mark-based `valuation.evaluation` to `attentionOf`, and `byAttentionOrder` sorts on that. Example: two Trades, Long 100 @ $50.00, Stop 47.50, Target 56.00; Monday's Marks XYZ 48.00 and ABC 52.00; a Provisional Price puts ABC at 47.00. XYZ's row ("P&L −$201.00 · −0.80R") sits above ABC's ("P&L −$301.00 · −1.20R · provisional Stop breached"). **This is specified:** `specs/design/trade-views-and-reporting.md` ("The Open list keeps its attention order at the current Expected Mark Date"), decision 144 ("the Open list keeps its attention order"), and D11's A347 ("so rows don't move when prices arrive. A row whose Stop or Target is crossed at a Provisional Price shows it, labelled, where it stands"), checked by `provisional.test.ts` ("should keep the Open list attention order from the Mark-based valuation"). Changing it is a spec change amending A347, decision 144's wording and the Trade Views sentence.

**Settled (the user, 2026-12-03): change, order by the latest prices.** "We want to direct the trader's attention based on the most current data we have. If a stop has experienced a large adverse change in the current session, we want that to be presented to the trader while they can still do something about it, rather than only showing them after the session has closed." While the Open list is valued from Provisional Prices, its attention order uses the same evaluation as the row's figures (each Instrument at its Provisional Price, or its latest Mark when it has none), by the same ranking rules; rows move when prices arrive. With Marks alone the order is unchanged. The Daily Review's own order, the Plan Call and everything else ADR 0007 keeps from Provisional Prices stay Mark-only. Consequences: a spec change (the Trade Views sentence "The Open list keeps its attention order at the current Expected Mark Date"; the new plan decision amends decision 144's wording and D11's A347); the note "In the Review's order" needs words for the provisional case, proposed in the breakdown's words for the user's approval; `provisional.test.ts`'s "should keep the Open list attention order from the Mark-based valuation" and D11's A347 checks change in that task, as intended changes. Its own task in the breakdown, after the Valuation deepening returns the attention inputs with their source (section 5). Rejected: keeping D11's Mark-based order.

## 3. Trade Analysis: what a Trade holds

### 3.1 Scope: which single-Leg shortcuts go

**Settled (the user, 2026-12-03, Q3 option (a)).** Besides every read of the Plan's Legs outside Trade Analysis (section 1, point 3), the prefactor removes:
- **"Is this an option Trade?" flags** (about 15 places: `today.props.ts`'s `optionTrade` threaded through six functions, `plan-risk.props.ts`, `LotMatchesTable.tsx`'s `option` prop, `price-history.props.ts`, `journal.props.ts`, `conditions.props.ts`'s `isOption`);
- **one expiration per Trade** (the Review card's `DailyTradeReview.expiration`, Trade Detail's `ContractExpiration` from the Plan's first Leg, `OwedTradeSummary.optionSide`; the `TradeSummary` union keeps decision 48's variants);
- **Valuation's own picks** (`value-trade.ts`'s primary frame and `positions[0]`, `attention.ts`'s `positions[0]` multiplier), through sections 4 and 5.

**Left to D10, listed here as its work:** one due settlement (`settlement[0]` in `daily-review.ts:990`, `TradeList.tsx:380`, `ReviewCard.tsx:268`, `ExpirationForm.tsx:130,161`, `rail/pnl.props.ts:54`, `rail/needs-you.props.ts:80`, `drawers/position.props.ts:26`, `drawers/plan-risk.props.ts:84`); one Instrument in the Replay, the charts and measures (`positions[0]` in `action-words.ts:34`, `replay/session-words.props.ts:50,72`, `replay/readout.props.ts:147`, `replay/day-words.props.ts:20`, `PlanCheck.tsx:52`, `ActionForm.tsx:355`; `instruments` picks in `replay/plot.props.ts`, `replay/since-line.props.ts`, `replay/readout.props.ts:173`, `MarksGrid.tsx:161`, `drawers/price-history.props.ts:74`, `drawers/journal.props.ts:143`; `PositionChangeReceipt.tsx:60`; `trade-workflows/sale-measure.ts:55,65`). These are layouts for several contracts at once; they need D10's screen design and wording, their data are already lists, and no Trade can hold two contracts before D10 to test them. Rejected: all four groups (designs D10's screens before D10, and changes screens in a refactor); only the Plan's Legs (leaves about 20 whole-Trade picks for D10).

### 3.2 The shape: two linked lists

**Settled (the user, 2026-12-03, Q4 option (a)).** The answer keeps the Plan's intent and what is held as two lists, linked:
- **Planned Legs**, the Plan's intent, frozen at confirmation, in the Strategy's role order: Planned Leg id, role (its `StrategyRole`: side and Stock, Call or Put), exact Instrument, side, planned quantity (unsigned), intended entry, and its Planned Leg Fulfillment (today's `legFulfillment`, folded in).
- **Instrument Positions**, what is held, one per Instrument traded (today's `positions`): Instrument, signed quantity, open Lots; they gain the ids of the Planned Legs their Executions served (none for exposure no Planned Leg asked for: assignment stock, D10's `ExplicitlyUnplanned` hedge), and an option Position gains its expiration date and contract status (today's `contractStatuses`, folded in).

Worked examples: a short put today (Planned Leg A, Short Put, XYZ Dec 19 $45 Put, 1 @ $1.50; Position −1 serving A, Live); a Covered Call in D10 (A Long Stock 100 @ $50.00, B Short Call 1 @ $1.20; stock +100 serving A, call −1 serving B); the put assigned (the put at 0 serving A; stock +100 serving no Planned Leg). "1 of 2 contracts open" reads a Planned Leg's planned quantity against the Positions serving it; "what expires when" reads the Positions. Rejected: one list of Legs, each with a planned and a held part, plus a list for unplanned exposure (a held Position does not always belong to exactly one Planned Leg). The names follow the glossary (Planned Leg, Instrument Position); "Actual Leg" is avoided.

### 3.3 Where it lives: on `derive`'s result

**Settled (the user, 2026-12-03, Q5 option (a)).** `DerivedTradeState` carries both lists. `IncoherentFacts` (the other case of `DerivationResult`, facts that can't be replayed) carries the Planned Legs too, since the Plan's intent does not depend on replaying the facts; an incoherent row and Detail keep showing the Plan. Workspace Restore's repair lines take the Planned Legs from the `derive` Restore already runs (`prepareRestore`'s validation), and Daily Review's `reflectionsOf` runs after its `derive`. No operation is added to Trade Analysis's interface. Rejected: a separate operation for the Plan's intent (two calls per caller, and a Plan could be paired with the wrong derivation).

### 3.4 Expirations follow the contracts, by lifecycle

**Settled (the user, 2026-12-03, Q6 option (a)).** Trade Analysis answers a Trade's expirations from its contracts, by lifecycle: a Planned Trade from its Planned Legs' contracts, an Open Trade from the contracts held now, a Closed Trade from the contracts an Expiration disposed of. Each answer gives the date, its contract status (`Live`, `DueToday`, `PastExpiration`) and the contracts expiring that day. The days left (Trade Detail, from the View Moment) and the sessions left (the Review card, from the calendar) stay with the coordinators: Trade Analysis has no clock or calendar. Today's screens are unchanged: a single option is filled only in its planned contract, so planned and held are the same contract; on its expiration day the Settlement Due panel still replaces the line, and a Trade closed only by Executions still has no line. This replaces Trade Detail's `expirationLineOf` (the Plan's first Leg) and the Review card's first held option. Rejected: always the Plan's Legs (shows a contract no longer held after a roll, and has no exact contract for a D10 Planned Leg chosen by criteria).

The user asked (2026-12-03) to consider showing only the nearest expiration rather than all: in a PMCC the date the trader is interested in is the front short call's, not the further-dated long call's. **Settled (the user, 2026-12-03, Q7 option (a)): one answer, the nearest.** Trade Analysis gives each Trade one expiration answer, the one the trader acts on next: a Planned Trade's nearest date among its Planned Legs' contracts; an Open Trade's nearest date among the contracts held now (after the front contract is settled or rolled, the next date); a Closed Trade's last date an Expiration disposed of contracts. The later dates stay visible in each contract's own name (decision 48's summary texts, for example "Long 1 Jan 21 '28 $250 / Short 1 Nov 20 $300 PMCC") and on each option Position (section 3.2), for whatever needs every date (payoff's mixed-expiration rule, the Settlement Due panel). Today's screens are unchanged. Rejected: the full list, nearest first (brings back a first-item pick on every screen); the nearest plus the full list (a list nothing reads).

### 3.5 Per Instrument, not a Trade-wide option flag

**Settled (the user, 2026-12-03, Q8 option (a)).** Trade Analysis gives the Trade's **watched Instruments**: every Instrument it holds or held, plus each option's Underlying. Each says whether it is held (and which Planned Legs it serves) or watched only as an Underlying; an Instrument can be both (a Covered Call's stock). Every row, price or condition a view hands a screen names its Instrument, and the screen words it from that Instrument (the price format: ordinary for a held stock, the Underlying's format for a stock watched only as an Underlying; "contracts" or "shares"; "Opened/Closed" or "Bought/Sold"); plural words ("Marks", "Where the prices sit") come from the count. The same list is what `evaluate` takes a Mark for (section 4). Rejected: a Trade-wide kind (Stock, Option, Stock and option), which formats a Covered Call's held stock as a reference price and leaves D10 a per-row rule beside it.

The user added (2026-12-03): domain answers to "does this Trade hold a stock position" and "does this Trade hold an option position", for presentation decisions. **Settled (the user, 2026-12-03, Q9 option (a)): by lifecycle, the rule of section 3.4.** "Holds a stock position" and "holds an option position" are answered from the Planned Legs for a Planned Trade, from what is held now for an Open Trade, and from what it held over its life for a Closed Trade. A short put: Planned and Open answer option yes, stock no; after assignment (100 shares, no put) stock yes, option no, so the screens present the stock it now is; Closed after the shares are sold, both yes. Rejected: ever planned or held (keeps option wording after assignment); held now only (Planned and Closed Trades learn nothing).

### 3.6 The views pass `derive`'s answer through

**Settled (the user, 2026-12-03, Q10 option (a)).** Every view and every save result carries `derive`'s answer unchanged, in one shape: Planned Legs, Instrument Positions, watched Instruments, the nearest expiration, holds stock / holds option. The raw Legs (`TradeDetailView.plan.legs`, `trade-views.ts:245,865`), the first-Leg copies (`OwedTradeSummary.plan`'s side, Instrument, quantity and intended entry; `optionSide`; `OwedReflection.legs`) and the receipts' reads of `postCommit.trade.plan.legs` go; receipts read `postCommit.derivation`. Each Execution on a view says whether it opened or closed exposure, from `derive`'s Lot matching, so "Buy to open" / "Sell to close" (`execution-line.ts` `executionWhat`) needs no Planned Leg lookup; for today's Trades the words are the same, and D10's unplanned hedge (no Planned Leg, so today's lookup words a bought hedge "Buy to close") reads "Buy to open". Trade Workflows' check that an Execution's Instrument is its served Planned Leg's (`record-position-change.ts:447-454`) reads the Planned Legs from `beforeDerived`, or from `IncoherentFacts` (section 3.3). Rejected: views translating the answer into fields made for each screen (shallow fields D10 would extend view by view).

**Consequence (one source):** the Replay's Plan column (`ReplayPlanTerms.legs`, `ReplayPlanLeg`: Instrument, side, unsigned quantity, entry price) uses the same Planned Leg type rather than a second copy of the Plan's intent.

### 3.7 `derive` builds the Trade Summary

**Settled (the user, 2026-12-03, Q11 option (a)).** The Trade Summary (decision 48) becomes part of `derive`'s answer, built by the lifecycle rule of sections 3.4 and 3.5: Planned, the planned quantity at the intended entry; Open, what is held at the open Lots' average price; Closed, what was traded at its average entry price. `domain/trade-summary.ts` goes (`plannedLongStockSummary`, `plannedTradeSummary`, `closedLongStockSummary`, `openTradeSummary`, `openLongStockSummary`, and Trade Views' `plannedSummaryOf` and `closedSummaryOf`), and its type moves into Trade Analysis. The Strategy label of D10's `Structure` form still comes from the Catalog, added by Trade Views (Trade Analysis owns no labels). Rejected: keeping `trade-summary.ts` fed by `derive`'s answer (a pass-through the deletion test removes).

### 3.8 Tests that read a removed field (found 2026-12-03)

Removing the raw Legs from `TradeDetailView` (section 3.6) and giving the Replay's Plan column the Planned Leg type conflict with section 1, point 6 (integration tests unchanged):
- **Fixture views.** Each of the 18 `tests/fixtures/*/expected-views.json` freezes every Detail's `plan.legs` and the Replay's `planColumn.terms.legs`. `compareSnapshot` (`tools/fixtures/snapshot-compare.ts:9-20`) passes an added field and fails a removed or renamed one, so `verify:fixtures` and `d7s/migration.test.ts:41`, `d8/round-trip.test.ts:113`, `d8r/restore.test.ts:31`, `d8/blocked.test.ts:60` fail until the snapshots are regenerated through the app's own code. No `dump.json` or backup changes.
- **Integration reads.** Picking a Planned Leg id or Instrument for the next command: `d2/query-count.test.ts:32`, `d2/support.ts:121`, `d4/query-count.test.ts:90`, `d5/query-count.test.ts:44,94`, `d5r/query-count.test.ts:47,96`, `support/replay-series-stack.ts:48`, `support/review-fixture.ts:115`, `support/closed-trade-review-fixture.ts:106`. The id used to build an expected value: `d2/scale-in.test.ts:39,45`, `d6/shortfall.test.ts:56,119`, `d7/entry-window.test.ts:98`. Assertions on the Legs: `d1/confirm-plan.test.ts:29`, `d7/lifecycle.test.ts:32,111`, `d9ar/plan-comparison.test.ts:27`, `d9ar/final.test.ts:62`. Test doubles building a Detail view from the record: `support/option-detail-fixtures.ts:85,101,182`, `support/open-detail-fixtures.ts:73`.
- **Browser tests** read no view fields (only rendered text, styles and stored records), so they stay unchanged.
- **Precedent:** the D7 prefactor's A185 and decision 78 (edit only the expected shapes, in the task that changes the producer, every value kept, old and new shapes listed; `expected-views.json` regenerated); decisions 103, 117 and 127 recorded such edits and snapshot diffs in the evidence.

**Settled (the user, 2026-12-03, Q12 option (a)): the D7 prefactor's rule (A185, decision 78), for the whole prefactor.** The task that removes or renames a view or result field edits only the integration tests' reads of that field and their expected shapes, in the same commit; every value and every assertion's meaning stays the same (`d5/query-count.test.ts:44` reads the same Planned Leg id from the Planned Legs, and its sale and checks are unchanged). The affected `expected-views.json` snapshots are regenerated through the app's own code. The evidence lists the old and new shapes and the snapshot diff. Any other change to an integration test is still a stop-and-ask; browser tests stay unchanged. Durable compatibility: none (every `dump.json` and backup byte-identical). Section 1, point 6 is amended accordingly. Rejected: keeping the old fields beside the new answer (layering; the raw Legs stay within the screens' reach); stopping at each edit.

### 3.9 The lint rule

**Settled (the user, 2026-12-03, Q13 option (a)): a name-based rule.** One rule on the project's existing mechanism (`no-restricted-syntax` selectors, as the expiration-comparison rule): outside the allowed places it blocks any read of a property named `legs`: member access (`view.plan.legs[0]`, `trade.plan.legs.find(…)`, `x?.legs`, `x['legs']`), destructuring (`const { legs } = plan`) and indexed types (`Plan['legs'][number]`). Writing stays allowed: an object literal that builds a Plan (`PlanForm`'s `{ legs: [leg] }`), spreading a whole Plan into a command, and a local variable named `legs`. Allowed places: `src/domain/trade-analysis/**` (the one reader), `src/modules/trade-record/**` (the owner: builds the Plan from its facts, checks its shape, backs it up), and tests (`*.test.ts`, `*.test.tsx`, `tests/**`, `e2e/**`), whose command-building reads section 3.8 keeps. `tools/` is not exempt: the fixture and capacity scripts read the Planned Legs from `postCommit.derivation`. Trade Analysis's own fields avoid the bare name (`plannedLegs`). The selectors go into every config entry that sets `no-restricted-syntax` (a later entry replaces an earlier one's options; see the comment in `eslint.config.js`). Rejected: a type-aware rule on the stored Plan's type (the project's first custom ESLint plugin, for a collision that has not happened).

Section 3 is settled.

**Facts gathered for this section (2026-12-03).**
- A `derive` result is already in hand at almost every raw Leg read: every post-commit result carries `postCommit.derivation` beside `postCommit.trade` (Plan confirmation and every Position Change, Exits and Expirations included); `derive` runs for Planned Trades (no facts gives `expectedLifecycle: 'Planned'`); Trade Views and Daily Review hold `derived` or `valuation.state` beside `analysis` at each read. Exceptions: Workspace Restore's repair lines (`restore.ts:617`, the staged document; `prepareRestore` derived each Trade but keeps only findings), Daily Review's `reflectionsOf` (the derive happens just after it), and an incoherent Trade (facts can't be replayed: no `DerivedTradeState`, yet its list item and Detail show the Plan's planned quantity and Legs).
- Decision 48 and `plan/D02-ui-alignment.md` section 2a already fix the Trade-level description: `TradeSummary` is `Stock` (D2) and `Option` (D7) today, and D10 adds `Structure` (shape, quantity per leg, `expirations`, ascending `strikes`, Strategy label) and `Legs` (one `Stock` or `Option` per open leg, after legging out or Unplanned Exposure), with PMCC and Covered Call texts left to D10's breakdown. It is built today by `domain/trade-summary.ts`, outside Trade Analysis, from `legs[0]` and `positions`.

## 4. Trade Analysis: `evaluate` chooses its Instruments

### 4.1 One observation per required Instrument; no primary

**Settled (the user, 2026-12-03, Q14 option (a)).** `TradeEvaluationInput` takes, beside `state` (and `nextSessionDate`), one observation for each Instrument in `state.observationRequirements` (`derive`'s existing "exact observation requirements": every Instrument with open quantity, not past expiration, plus each option's Underlying), each naming its Instrument: a Mark, a missing Mark, an acknowledged unavailability, or outside session-policy coverage. The `frame` / `underlyingFrame` pair goes. Inside `evaluate` each figure follows its own Instrument: a Position's market value and P&L from its own Instrument's observation, a structure-value condition from the contract's, an Underlying-price condition from the Underlying's. There is no primary, and the "foreign Position" branch goes. An Instrument on the list with no observation is a programming error that `evaluate` refuses, as it refuses a frame whose date differs from the valuation date; observations beyond the list are ignored, so the Replay can pass a session's every frame. With nothing held, or only a contract past expiration, the list is empty and no Missing frames are made up (`value-trade.ts`'s synthesized frames and `unreadObservations` go). This removes the three rules of the inventory's "Where the rules disagree": `observationsOf`, `unreadObservations` and the Replay's `evaluationOf` stop choosing; `provisionalOf` and `datedLineOf` pass the same list re-dated. For today's Trades every figure is the same: the primary the callers picked is the only held Instrument. Worked example: a long call with an Underlying-price Stop (XYZ below $48) and an option-price Target ($3.00), Marks call $1.35 and XYZ $52.10: the call's P&L and the Target from the call's Mark, the Stop from XYZ's. A Covered Call's held stock, also the call's Underlying, needs no special case. Rejected: more named slots (held Marks, Underlying Marks), which keeps the callers sorting Instruments into roles.

**Consequence (inside Trade Analysis):** the Replay's Estimates take their contract from the option Position held that session rather than `record.plan.legs[0]`; for today's Trades it is the same contract. Multi-contract Estimates stay D10's (section 3.1).

### 4.2 The evaluation reports each Instrument's price and its source

**Settled (the user, 2026-12-03, Q15 option (a)).** The evaluation returns one entry per Instrument it was given: the Instrument; held (with the Planned Legs it serves) or watched only as an Underlying; and the price it used with its source: a Mark (its session, source and revision), a Provisional Price (its time), or why there is none (a Mark not saved yet, acknowledged unavailable, or outside session-policy coverage), each with the latest older Mark as context when there is one. A Provisional Price becomes its own kind of observation, in the input and in this output, so it is never disguised as a Mark (today's `provisionalOf` sets `revisionId: 'provisional'`). This replaces `TradeEvaluation.observation`, the single `coverage` and `staleContext`; Trade Detail's `mark`, `underlyingMark`, `underlyingMarkResolution` and one-entry `coverage` (built from `TradeValuation.frame` / `.underlyingFrame`); and Daily Review's `figuresOf` choice of frame by the Plan's first Leg. It is what `specs/design/trade-analysis.md` already promises ("dated Mark-to-Market Valuation with per-Instrument coverage", "the observation binding used"). Worked example: the long call on Thursday at 10:15 after "Get latest prices": "Dec 19 $55 Call · held · Provisional Price $1.60 at 10:12" and "XYZ · Underlying · Mark $52.10, Wed Dec 3". Rejected: the single main Mark plus an Underlying Mark beside it (today's two slots).

Section 4 is settled.

## 5. Valuation: current figures with their source

**Facts gathered (2026-12-03).**
- Merges of the provisional and the Mark-based evaluation: `trade-views.ts:924` (Detail's `current.evaluation`), `:925` (Detail's provisional figures and meter), `:928` (`firstMarksDue` dropped when provisional, T11.25-B1), `:1020` (the Open list's meter), `:1022` (the row), `:1023` (attention, Mark-based; section 2.2 changes it); in the UI `conditions.props.ts:105`, `today.props.ts:76,80,240`, `needs-you.props.ts:52`, `TradeList.tsx:346,350,353`. Screens that read `current.evaluation` and so show provisional figures without knowing it: `position.props.ts:49-52`, `payoff.props.ts:55`, `plan-risk.props.ts:78-126`, `needs-you.props.ts:44`, `pnl.props.ts:48`.
- Mark-only on purpose while the screen is provisional: Detail's `planExit` (`:942`, stored with an Action, T11.36-B3), Needs you's "Mark missing" date, `firstMarksDue`, `noLotsAfterMarks`, coverage, settlement (`value-trade.ts:133`), the Marks table's Yesterday column; the Open list's settlement and the meter's before reading; the Plan Call (Review only); a sale's measure (`sale-measure.ts:64`). Daily Review never asks for Provisional Prices.
- The meter, three builds: Detail's `provisionalMeterOf` (`:601`, guards outcomes and standing; before = the Mark-based evaluation at the Expected Mark Date); the Open list inline (`:1020`; the provisional branch has **no** outcomes/standing guard although `meterReadingOf` throws without them, `meter.ts:42`; ruled out in section 5.2, it cannot throw; the Mark branch's before is the session before, one extra date-wide read per page, P133, made even when every row is provisional); the Replay's `meterOf` (`:464-470`; before = `replay.sessions.at(-2).tradePnl`, P&L only, so no previous zone; a second `valueTrade` of the same Trade at the same date, no extra store request per the pinned counts in `d8p/replay-query-count.test.ts:71` and `d9/query-count.test.ts:34`).
- The Change: T11.36-D11's per-Instrument provisional Change is computed in the UI (`today.props.ts:77-89`); the since line and the Mark-based Changes come from the Replay (coordinator); the meter's direction from `meter.ts:48`; the Review's `dayChangeOf` (`daily-review.ts:146,725,802`).
- Bug history (`evidence/D11/structural.md`): T11.25-B1 (Detail hid a Trade opened today's provisional figures, `firstMarksDue` from Marks), T11.36-B2 (Needs you said "Mark is $27.50" for a Provisional Price), T11.36-B3 (Detail's meter at "50% of the way to the Stop" from Marks beside a provisional Stop-breached −$251), T11.36-B5 ("Mark missing" named the open session), T11.36-B6 (the page line took the oldest price time; rows lacked "provisional").

### 5.1 Two named evaluations; Valuation does the choosing

**Settled (the user, 2026-12-03, Q16 option (a)).** `valueTrade` returns two named evaluations and does every "provisional or Marks?" choice itself:
- **`current`**: what the screens show now: from Provisional Prices when the trader has asked for them and the session is open, otherwise from Marks; each Instrument's entry says which price it used (section 4.2).
- **`marks`**: the Marks of the last completed session (the Expected Mark Date). Everything that must never use a Provisional Price reads it by name: the Daily Review, the Plan Call, the Plan Exit check saved with an Action, settlement, a sale's measure; it is also the base of the Change. Without Provisional Prices the two are the same evaluation.
- Built once inside Valuation from these: the meter, the attention order's inputs (`current` on the Open list, section 2.2), and the Change.
- Views and screens only read: no "provisional, else Marks" choice outside Valuation. `ProvisionalValuation` (`evaluation`, `markValued`, `prices`, `pricesAt`) goes; its per-Instrument facts are section 4.2's entries.

Rejected: one evaluation per call with the caller asking for a mode (Detail and the Open list need both and would combine answers again).

### 5.2 The meter, built once

**Facts (checked 2026-12-03 with a temporary test, deleted).**
- The Open list's provisional meter cannot throw: `evaluate` always sets `outcomes` and `standing` (`evaluate.ts:570-597`; optional only in the type, `:210,212`), even for a contract due for settlement (`:532-540`, `:560`). The guards in `provisionalMeterOf` (`trade-views.ts:601-602`) and `meterOf` (`:467`, its outcomes/standing part) are dead, and the comment at `:600` is wrong.
- On Marks alone, Detail's meter and the Open row's meter render the same words: `meterProps` passes only the earlier P&L, its date and the direction (`meter.props.ts:33`; words in `meter.tsx:27,39-41`, "Up from / Down from / Level with {P&L} on {date}."). Only the Review reads the earlier zone (`review-attention.ts:26-27`).
- **A difference:** for a contract due for settlement, Detail has no meter (`trade-views.ts:467` drops it), while the Open row builds one (`:1020`).
- Reads: on Marks alone, Detail's meter is built in `replayTrade` from the Replay's previous session, which carries its full Mark-based evaluation (`replay-series.ts:222,438`), at no extra request. Reading the session before inside `getTradeDetail` would add one `observations.getAll` and one `meta.get`, breaking the pinned counts (`d7/query-count.test.ts:141`, `d8p/replay-query-count.test.ts:18,22`).

**Design (proposed with Q17):** one meter function inside Valuation, from `current` against a "before": while provisional, `marks` (already in hand); on Marks alone, the previous completed session's Mark-based evaluation that the caller already holds (the Open list's session-before valuation, `trade-views.ts:1009`; Detail's Replay `sessions.at(-2)`), so no request is added. The dead guards and the wrong comment go. `conditions.props.ts:105` reads the one meter.

**Settled (the user, 2026-12-03, Q17 option (b)): a meter on both screens while a contract is due for settlement.** "I think I want the meter even after expiration, so the trader learns what meter looks like a trade that will lose." Trade Detail gains the meter beside the Settlement Due panel (today `trade-views.ts:467` drops it); the Open row keeps its meter. A change on screen, so its own task in the breakdown, after the meter is built once. Rejected: no meter once a contract is due (Detail's rule today). Worked example: short 2 MNO Nov 20 $45 Puts at $1.25, Stop MNO $42, Target MNO $50; Friday after the close, Marks put $0.00 and MNO $46.00: "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70." on both screens. From the next day the evaluation's current figures are `Unavailable(SettlementDue)`, and the meter's "now" reads "Settlement Due: MNO Nov 20 $45 Put". **Settled (the user, 2026-12-04, Q18 option (b)): hold the expiration session's reading.** From the day after expiration until the settlement is recorded, the meter shows exactly what it showed for the expiration session, labelled with that date ("at expiration, Fri Nov 20"); in the example the marker stays at +$248.70, past the Target. The P&L figure still reads "Settlement Due". If the expiration session had no Marks, the meter holds that state too (no marker). Detail takes the reading from its Replay at no extra request; the Open list needs the expiration session's Marks for each row past expiration, likely one more read per page when such a row exists. The breakdown confirms the count (a pinned query count that changes is changed by that task, with the reason), and the benchmark measures it. A change on screen, its own task after the meter is built once. Rejected: today's rule (no marker, "Settlement Due: MNO Nov 20 $45 Put").

**The Daily Review card's meter (checked 2026-12-04, code reading).** A fourth build: `daily-review.ts:447-452` values the Trade at the Review Date and at the session before, and `:725` builds `meterReadingOf(valuation.evaluation, before)`, the same function as Trade Views (`meter.ts`), Mark-only. For a contract past expiration and not settled, it is always built: "now" reads "Settlement Due: MNO Nov 20 $45 Put" (`evaluate.ts:314-316,333`, `calculation-words.ts:60-62`) with Stop and Target drawn; the tick is Friday's P&L when the session before is the expiration session (a Monday Review) and absent after that. In the design, the Review card's meter comes from the same meter function in Valuation, from `marks` against the session before. **Settled (the user, 2026-12-04, Q25 option (a)): the Review card holds it too.** From the day after expiration until the settlement is recorded, the Review card's meter holds the expiration session's reading, labelled with that date, as Detail and the Open list do (Q18); the reading is Mark-based, so the Review may use it. The Review needs the expiration session's Marks when the session before is not the expiration session: one more read in that case, confirmed by the breakdown and measured by the benchmark. Part of the Q18 task. Rejected: the Review card as today ("Settlement Due", with a tick only when the session before is the expiration session).

### 5.3 The Change, measured from one "before"

**Facts (checked 2026-12-04, code reading).** Four figures compare now with an earlier reading:
- The P&L card's since line (`pnl.props.ts:49,60`, from `replay-series.ts:188-205`): the newest completed session's Trade P&L minus the latest earlier session that **had a figure**; sessions without one are skipped.
- The Marks table's Change column (`today.props.ts:77-89`, from `replay-series.ts:401-408`): per Instrument, the Today column's price minus the Yesterday column's Mark, "—" otherwise. While provisional, the Provisional Price minus the Yesterday Mark, **subtracted in UI props** (`today.props.ts:83-85`); the "is the previous Mark Yesterday's" check is in UI props too (`:88`). The Settlement Due Underlying row: `trade-views.ts:521-527`.
- The meter's tick at the earlier figure and its hover text "Up from / Down from / Level with {P&L} on {date}." (`meter.ts:44-51`, `meter.tsx:29-44,68`): Detail from the Replay's session before (`sessions.at(-2)`, figure or not); the Open list from a fresh valuation at the calendar's previous session (`trade-views.ts:1002,1009,1018-1020`); while provisional, both from the newest session's Mark-based figure. The Open list shows no other change figure.
- The Daily Review's card meter and `dayChangeOf` (`daily-review.ts:146-160,449-452,725,802`): Mark-only; a Trade with no position at the previous close counts from $0 (`:155`).

They split in three cases: (1) the session before has no figure (a missing Mark): the since line reaches back to an older session, while the meter has no tick and the Marks table shows "—"; (2) nothing was held at the earlier close: Detail's Replay counts the realized P&L as a figure (`replay-series.ts:203`) and shows a tick, the Open list shows none; (3) while provisional: the since line (section 2.1, settled fix).

**Proposed (with Q19).** Valuation returns, beside `current` and `marks`, one "before" for the Trade and for each Instrument, and the Changes measured from it. The since line, the Marks table's Change cells and the meter's tick on Detail and the Open list all read it; no UI props subtract or choose. While provisional the before is `marks` (section 2.1). A session where nothing was held counts at its realized P&L (the Replay's rule), so the Open list and Detail agree in case (2). The Daily Review keeps its own rules. **Settled (the user, 2026-12-04, Q19 option (a)): the before is always the session just before.** On Marks alone, the before is the completed session just before the newest one; while provisional, it is `marks`, the newest completed session. When the before has no figure for the Trade, there is no since line and no meter tick; when it has no Mark for an Instrument, that Instrument's Change is "—". Worked example: 100 MNO bought at $40; Tue Mark $42 (+$200), no Mark Wed, Thu Mark $45 (+$500): on Thursday the P&L card shows "$500.00" with no since line (today "+$300.00 since Tue Oct 13"), no tick, and "—" in the Marks table; all three return the next day. This settles section 2.1's open edge (provisional, newest session without a figure: no since line). No read is added. A change on screen in case (1) and case (2), so its own task in the breakdown, after the Change is built once. Rejected: (b), the last session that had a figure for the P&L card and the meter.

### 5.4 What the screens read (settled by sections 2.2, 4.2, 5.1, 5.2 and 5.3; no question needed)

- The attention order's inputs: the Open list reads `current` (section 2.2); the Daily Review reads `marks` and never asks for Provisional Prices.
- Each price a screen names comes from section 4.2's per-Instrument entry; the `provisional.prices.find(…instrumentKey…)` lookups in `today.props.ts` (twice), `needs-you.props.ts` and `TradeList.tsx` (`markNote`, `provisionalWord`) become reads of that entry. The screens that read `current.evaluation` today (`position.props.ts`, `payoff.props.ts`, `plan-risk.props.ts`, `needs-you.props.ts`, `pnl.props.ts`) read `current` by name and show what they show now.
- The Mark-only consumers listed above read `marks` by name. A Provisional Price is still never recorded, bound or used by a Review (A346, AC-MARK-007).

Section 5 is settled.

## 6. Spec changes

The exact text is in [D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md); nothing is made in `specs/` until it is agreed, and the agreed text is made with plan decision 147.

- **Agreed (the user, 2026-12-04, Q20):** items 1.1 and 1.2 (the Open list's order follows the valuation it shows; 1.2 reworded after the user noted that a row also moves as it nears its Stop or Target, since the order ranks by the share of the planned range travelled), 3.1 (every Change measured from one before; reworded to name the windows: Provisional Prices while the session is in progress, discarded when it completes, then that session's Marks once saved) and 3.2 (the meter while settlement is due and after expiration). ADR 0007: no change.
- **Confirmed fact (2026-12-04):** from the session's completion (30 minutes after the close) until its Marks are saved (fetched when the Daily Review opens, or entered by hand), the figures show "Mark missing" with the older Mark as context (`market-data.ts:731-737`, `policy.ts:53`, `market-data.ts:1410-1411`). D11's behaviour; the prefactor keeps it.
- **Agreed (the user, 2026-12-04, Q21):** items 2.1, 2.2, 2.3, 2.4, 2.5 and 2.6 (Trade Analysis's interface: what `derive` returns, the lifecycle rule, `evaluate`'s one observation per required Instrument, its per-Instrument price and source, a Provisional Price as its own kind of observation, the diagram).
- **Agreed (the user, 2026-12-04, Q22):** items 4.2 and 4.3 (glossary: new rows Watched Instrument and Trade Summary; 4.2's last sentence reworded to "It is held, an Underlying only, or both, as a Covered Call's stock is.").
- **Dropped (the user, 2026-12-04, Q27 option (a)):** item 4.1, the change to the Instrument Position row, agreed with Q22 before the conflict was seen. Decision 69's glossary rule, kept by decision 125, adds rows and never changes one; the row stays true for spreads (one Instrument Position per exact Instrument, tied by the Planned Legs), and the link is stated in Trade Analysis's interface (item 2.1).
- **Agreed (the user, 2026-12-04, Q26):** the design as a whole, with item 3.2 reworded to name the Daily Review card (Q25).

Section 6 is settled.

## 7. Task order and levels

**Settled (the user, 2026-12-04, Q23): this order and these levels.** The drafting session sets the task IDs, sizes and exact verification; this fixes the order and each group's level (decision 122: Full for calculations, data and fixtures; Standard for screens that show values worked out elsewhere; Light for tools, wording and tests only).

1. **Trade Analysis, what a Trade holds (section 3), in this order.**
   - `derive` returns the Planned Legs and the linked Positions (an option Position with its expiration and contract status); `IncoherentFacts` carries the Planned Legs (sections 3.2, 3.3). Full.
   - `derive`'s lifecycle answers: the nearest expiration, holds a stock position, holds an option position, the Watched Instruments (sections 3.4, 3.5). Full.
   - `derive` builds the Trade Summary; `domain/trade-summary.ts` goes (section 3.7). Full.
   - The readers move to `derive`'s answer, one task per area: Trade Views (with `executionWhat` from Lot matching), Daily Review, Journal Debt's owed summaries and reflections, Workspace's restore, Trade Workflows and the receipts, then the UI props (section 3.6). Full for the coordinator tasks, which regenerate the fixture snapshots under section 3.8's rule; Standard for the UI props task.
   - The lint rule, once no read remains (section 3.9). Light.
2. **Trade Analysis, `evaluate` (section 4).**
   - `evaluate` takes one observation per required Instrument, a Provisional Price as its own kind, and reports each Instrument's price and source (sections 4.1, 4.2). Full.
   - Its callers give it those observations: `valueTrade` stops picking frames (the synthesized frames and `unreadObservations` go), the Replay takes its Estimates contract from the held option Position, Daily Review's `figuresOf` goes. Full.
3. **Valuation (section 5).**
   - `valueTrade` returns `current` and `marks`; `ProvisionalValuation` goes; the views read them by name (section 5.1). Full.
   - The meter built once; the dead guards and the wrong comment go (section 5.2). Full.
   - The Change built once, with no subtraction left in UI props (section 5.3). Full.
   - The screens read each price from its per-Instrument entry (section 5.4). Standard.
4. **The changes on screen, each its own task with a failing test first, after the deepening.**
   - The P&L card's since line while provisional, and every Change measured from the session just before (sections 2.1, 5.3; Q1, Q19). Full.
   - The Open list's order follows the valuation it shows (section 2.2; Q2), with `provisional.test.ts` and D11's A347 checks. Full.
   - Trade Detail shows the meter while settlement is due (section 5.2; Q17). Full.
   - The meter holds the expiration session's reading on Trade Detail, the Open list and the Daily Review card (section 5.2; Q18, Q25), with the read counts confirmed. Full.
5. **The gate.** The unused-code audit, then the full tier by `suite-runner`. Then the benchmark against D11's (section 1).

**Group 3 changes nothing on screen.** Each of today's differences stays where it is until its group 4 task, which moves it into Valuation with the settled rule and deletes the old code (section 7.1), so no rule is written only to be deleted: the since line's skip over a session with no figure and its Mark-to-Mark reading while provisional (until the since-line task); the Open list's missing tick when nothing was held at the earlier close (the meter takes each caller's before as today, until the same task); Detail's dropped meter while settlement is due (until the Q17 task); the meter's "Settlement Due" reading after expiration (until the Q18 task).

Size: the drafting guide asks for a split above 25 tasks; this order fits under it. If the drafted graph goes over, the split falls between groups 2 and 3 (Trade Analysis deepened, Valuation not yet), a coherent state with nothing changed on screen.

**Settled (the user, 2026-12-04, Q24 option (a)): the gate has a browser critic,** after the full tier. Its brief names the four changes on screen (group 4) with the times they depend on (during the session, after the completion, the day after expiration, once the settlement is recorded), and asks it to confirm that groups 1, 2 and 3 left every other screen as it was. Rejected: no critic.

### 7.1 Replace, don't layer: each task removes what it replaces (the user, 2026-12-04, with Q23)

"I want to make sure the refactor cleans up old code that is no longer used after the refactor, and also gets rid of the tests for that code." Section 1's "replace, don't layer" made concrete for the breakdown:

- **The old code goes in the same task that replaces it.** Each task deletes the types, fields, functions, files, props and imports its replacement makes unused; no old path stays behind a flag, a fallback, an adapter or a deprecated alias, and no field is kept "for now" for a later task. The known removals, each assigned to its task by the drafting session: `domain/trade-summary.ts`; `TradeDetailView.plan.legs`, `OwedTradeSummary.plan`'s copies and `optionSide`, `OwedReflection.legs`, the receipts' `postCommit.trade.plan.legs`; `DailyTradeReview.expiration`, Detail's `ContractExpiration`, the single-expiration helpers they replace; `executionWhat`'s Leg lookup; the `optionTrade` flag threaded through `today.props.ts`; the evaluation's `observation`, `coverage` and `staleContext`, Detail's `mark`, `underlyingMark`, `underlyingMarkResolution` and `coverage`; the synthesized frames, `unreadObservations` and the `revisionId: 'provisional'` disguise; Daily Review's `figuresOf` choice; `ProvisionalValuation` and every "provisional, else Marks" merge; `provisionalMeterOf`, the Open list's inline meter and `replayTrade`'s second `valueTrade`; the dead guards and the wrong comment (section 5.2); the Change's subtraction and checks in `today.props.ts`; the `provisional.prices.find` lookups (section 5.4).
- **Their tests go with them.** Unit cases of removed code are deleted in the same task (the deepening guide: tests at the deepened interface replace them). Before deleting, the task's evidence lists each removed case against the case at the new interface that covers its behaviour; a behaviour with no covering case first gets one there, which must go red under a mutation. Integration and browser tests cross interfaces that stay and are kept, apart from section 3.8's rule; group 4's tasks change the tests whose behaviour they change (`provisional.test.ts`, D11's A347 checks, and a pinned query count if Q18's read changes it), each change listed in the evidence with the reason.
- **Each task proves its removals.** Its exact verification includes a grep for the names it removes, which prints nothing (as T7SP.7 and T7SP.18 did).
- **The gate's unused-code audit is the final sweep.** Anything it finds that this prefactor made unused, wherever it is, is removed by a follow-on task (Full, deletions only, with its tests) before the gate's full run; it does not go to `tech-debt.md`. This overrides the audit's rule that older code goes to tech debt, because here the old code is what the prefactor replaces. Only code already unused at `claude-opus-5.5-d11` goes to `tech-debt.md`.


## 8. Inventory

Taken by subagents at `8495ebe9` (code identical to `acc25e5c`), before the first design question.

### Leg reads

The scope is `src/`, leaving out `src/domain/trade-analysis/**` and the test files. Test files follow these conventions: `*.test.ts(x)`, the `tests/` and `e2e/` directories, and test support (`*test-support*.ts`, `conformance.fixture.ts`, `tests/support/*-fixtures.ts`, and the Trade Analysis reference and option-trade fixtures). `src/ui/cockpit/replay/view-doubles.props.ts` has no `.test` in its name, but no product file imports it, so it was treated as test support.

The "Plan source" column says where the Legs come from:
- **R**: the raw Plan (`TradeAnalysisRecord.plan.legs`).
- **V**: the raw Legs passed through whole as `TradeDetailView.plan.legs`.
- **T**: Trade Analysis's own replay output (`ReplayPlanTerms.legs`, through `TradeReplayView.planColumn`). This is not the raw Plan, but it still reads `[0]`.
- **C**: a copy of raw Leg fields made by a coordinator (`OwedTradeSummary.plan`, `OwedReflection.legs`).
- **O**: an owner or writer.

#### Reconciliation

- `legs\[0\]`: **38 lines in 18 files**, which matches the earlier count. `rg -o` finds 40 occurrences, because `daily-review.ts:357` and `pnl.props.ts:67` each hold two. Of the 38, **6 are T** (`replay-strip.ts:15`, `PlanBox.tsx:16`, `action-words.ts:15,35,45`, `readout.props.ts:171`), so 32 read the raw Plan or its view pass-through.
- `\.legs\b`: **56 lines in 25 files**, which matches the earlier "every form" count, so that was the regex used. It differs from the true set in three ways:
  - **Two false positives.** These are spreads, not property reads: `bench-generator.ts:1168` (`...legs`, a list of Instruments built from PlannedLeg facts) and `trade-record.ts:601` (`...legs.map`, Trade Record building candidate facts).
  - **8 of the 56 are T** (the 6 above plus `PlanBox.tsx:24` and `readout.props.ts:177`).
  - **It misses reads through a bare identifier or a type index.** These are:
    - `trade-summary.ts:43,44,55-57`
    - `strategy/index.ts:27-28`
    - `record-position-change.ts:449,454`
    - `trade-record.ts:75,85,96,596,598`
    - `execution-line.ts:13`
    - `trade-detail/Position.tsx:48,61,111,130`
    - `daily-review.ts:899`
    - `trade-detail/words.ts:20`
    - `PlanCheck.tsx:9`
    - `plan-risk.props.ts:20`
    - `conditions.props.ts:24`
    - `trade-views.ts:245`
    - `bench-generator.ts:1147,1171,1174`

  A broader sweep (`\.legs\b`, plus `legs` as a bare identifier in an object literal or destructuring) gives 64 lines in 27 files, but it also catches noise (a DOM ref in `NowBox.tsx:61,65,118`). The table below holds 76 rows (some rows span lines). Every line from both regexes is covered; a script checked this.
- **Outside `src/`, not product code** (`tools/`): `fixtures-freeze.ts:199,355,465`, `fixtures/freeze-seed6.ts:128`, `capacity/measure-page.ts:313,546,801,1029`. These read `plan.legs[0]!.factId` to build `ServesPlannedLeg` intents. `tools/fixture-views.test.ts:83-84` is a test. The prototypes under `prototypes/` have their own `t.legs` model and are unrelated.
- **Plans passed whole into Trade Analysis**, which is not a Leg read: `settlement.ts:13` and `trade-workflows.ts:156` (`expirationPayoff({ plan })`), and `trade-workflows.ts:96` (`assessPlan({ plan: command.plan })`).

#### Counts by what the read asks (non-owner rows, primary category)

| asks | rows |
|---|---|
| (a) Plan intent: side, quantity, intended entry, planned contract | 23 |
| (b) what is held | 3 |
| (c) which Instrument a figure follows | 4 |
| (d) an expiration | 1 (plus `bench-generator`, an owner row) |
| (e) wording: side words, "Mark"/"Marks", contracts or shares, Opened/Closed | 31 |
| (f) other: is it an option Trade, pass-through, validation, types | 7 |
| owner or writer rows | 7 |

By source: R 27, V 30, T 8, C 4, O 7. **35 non-owner rows have no existing Trade Analysis answer ("none").**

#### Domain
| `file:line` | snippet | asks | served by | Plan source |
|---|---|---|---|---|
| `domain/trade-summary.ts:43` | `quantity: legs.map((l) => decimal(l.quantity)).reduce(...)` | a | none (intended quantity) | R |
| `domain/trade-summary.ts:44` | `price: decimal(legs[0]!.intendedEntry)` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `domain/trade-summary.ts:55` | `const first = legs[0]!` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `domain/trade-summary.ts:56` | `if (first.instrument.kind !== 'Option') return plannedLongStockSummary(legs)` | f (is this an option Trade) | `ExpirationPayoffs.planned` NotApplicable(`NoOptionExpirationAnchor`) — indirect | R |
| `domain/trade-summary.ts:57` | `optionSummary(first.instrument, first.side, magnitude(sum of legs quantity))` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `domain/strategy/index.ts:27-28` | `legs.length === shape.roles.length && legs.every(...)` | f (shape check) | `assessPlan` (`PlanIssue` `StrategyShapeMismatch`) at confirm; none for a stored Plan | O |

#### Coordinators
| `file:line` | snippet | asks | served by | Plan source |
|---|---|---|---|---|
| `coordinators/trade-views/trade-views.ts:245` | `readonly legs: TradeAnalysisRecord['plan']['legs']` | f (view type re-exposes raw Legs) | n/a | V |
| `coordinators/trade-views/trade-views.ts:474` | `const instrument = analysis.plan.legs[0]!.instrument (optionContractOf)` | d (contract for the "Expires/Expired" line) | `DerivedTradeState.contractStatuses[].instrument.expiration` (held option, needs `valuationDate`); none for a Planned or Closed Trade | R |
| `coordinators/trade-views/trade-views.ts:487` | `plannedTradeSummary(analysis.plan.legs)` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `coordinators/trade-views/trade-views.ts:491` | `openTradeSummary(analysis.plan.legs[0]!.instrument, derived)` | b (held; Plan contract picks option vs stock summary) | `DerivedTradeState.positions` (instrument, signed quantity) | R |
| `coordinators/trade-views/trade-views.ts:497` | `const side = analysis.plan.legs[0]!.side (which fills count as entered)` | a (planned side) | none (`ExtremesWeight` Main only flags a short option) | R |
| `coordinators/trade-views/trade-views.ts:564` | `plannedQuantity: sum(analysis.plan.legs.map(...quantity))` | a | none (`EntryQualityFigures.sizeRatio` is a ratio only) | R |
| `coordinators/trade-views/trade-views.ts:616` | `plannedQuantity: sum(analysis.plan.legs.map(...quantity)) (incoherent item)` | a | none | R |
| `coordinators/trade-views/trade-views.ts:709` | `analysis.plan.legs[0]!.instrument.kind === 'Option' ? { optionDispositionTiming } : {}` | f (is this an option Trade) | `DerivedTradeState.optionDispositionTiming` (NotApplicable `NoOptionExpirationAnchor` for stock-only) | R |
| `coordinators/trade-views/trade-views.ts:865` | `legs: plan.legs (into TradeDetailView.plan)` | f (passes raw Legs to the UI whole) | n/a | V |
| `coordinators/daily-review/daily-review.ts:338` | `openTradeSummary(analysis.plan.legs[0]!.instrument, derivation)` | b | `DerivedTradeState.positions` (instrument, signed quantity) | R |
| `coordinators/daily-review/daily-review.ts:348` | `openTradeSummary(analysis.plan.legs[0]!.instrument, state) (owedSummary Open)` | b | `DerivedTradeState.positions` (instrument, signed quantity) | R |
| `coordinators/daily-review/daily-review.ts:351` | `const leg = analysis.plan.legs[0]! → OwedTradeSummary.plan {side, instrument, quantity, intendedEntry}` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `coordinators/daily-review/daily-review.ts:357` | `legs[0].instrument.kind === 'Option' && { optionSide: legs[0].side }` | e (words a Closed card's disposition: sale vs buyback) | none | R |
| `coordinators/daily-review/daily-review.ts:378` | `const contract = analysis.plan.legs[0]!.instrument (picks stock frame vs underlyingFrame)` | c | `TradeEvaluation.observation.instrument` / `DerivedTradeState.observationRequirements[].instrument` | R |
| `coordinators/daily-review/daily-review.ts:882` | `analysis.plan.legs.map(({ factId, side }) => ...) → OwedReflection.legs` | e ("Buy to open/close") | none (`LegFulfillment` is id + status only) | R |
| `coordinators/daily-review/daily-review.ts:899` | `legs, (OwedReflection.legs)` | e | none | C |
| `coordinators/daily-review/replay-strip.ts:15` | `replay.planColumn?.terms.legs[0]?.side !== 'Short'` | a (planned side) | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `coordinators/trade-workflows/record-position-change.ts:447` | `const legs = prepared.beforeAnalysisInput!.plan.legs` | f (validation) | none | R |
| `coordinators/trade-workflows/record-position-change.ts:449` | `legs.find((l) => l.factId === m.intent.plannedLegId) → instrumentKey` | a (which contract the served Planned Leg names) | none | R |
| `coordinators/trade-workflows/record-position-change.ts:454` | `!legs.some((l) => instrumentKey(l.instrument) === instrumentKey(expirationMember.instrument))` | a (is the expired contract a planned one) | none (`positions` would answer "held", not "planned") | R |
| `coordinators/workspace/restore.ts:617` | `plannedTradeSummary(analysisInputOf(document).plan.legs)` | a (Restore repair line's Trade summary) | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |

#### Modules and app (owners)
| `file:line` | snippet | asks | served by | Plan source |
|---|---|---|---|---|
| `modules/trade-record/section.ts:141` | `matchesShape(record.plan.legs, shape)` | f (stored-shape check) | none for a stored Plan | O |
| `modules/trade-record/trade-record.ts:75,85,96` | `legs.push({ factId, ...effective(fact) }); plan: { ...plan!, legs, ... }` | f (builds TradeAnalysisRecord.plan from facts) | n/a (owner) | O |
| `modules/trade-record/trade-record.ts:596,598,601` | `const { legs, ... } = change.plan; legs.length === 0; ...legs.map(... kind: 'PlannedLeg' ...)` | f (builds candidate facts) | n/a (owner) | O |
| `app/bench-generator.ts:1147` | `doc.facts.flatMap((fact) => fact.kind === 'PlannedLeg' ? [effective(fact).instrument] : [])` | b (counts held contracts by assuming planned = held) | n/a (bench tally over stored documents) | O |
| `app/bench-generator.ts:1168` | `openHeld.push(...legs) (spread; 'legs' is an Instrument list)` | f | n/a | O |
| `app/bench-generator.ts:1171,1174-1175` | `if (leg.kind === 'Option') openContracts.add(...); leg.expiration === reviewDate` | d | n/a | O |

#### UI
| `file:line` | snippet | asks | served by | Plan source |
|---|---|---|---|---|
| `ui/screens/confirmed-detail.ts:22` | `legs: trade.plan.legs (into PlannedTradeDetail)` | f (pass-through) | n/a | V |
| `ui/screens/confirmed-detail.ts:29` | `summary: plannedTradeSummary(trade.plan.legs)` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | R |
| `ui/screens/PositionChangeFormBody.tsx:314` | `const leg = view.plan.legs[0]! (option, side, action words, leg.factId and leg.instrument into the command)` | a (contract and plannedLegId the fill serves) + e | none | V |
| `ui/screens/PositionChangeReceipt.tsx:93` | `executionWhat(e, postCommit.trade.plan.legs, timeZone)` | e | none | R |
| `ui/screens/ExitReceipt.tsx:71` | `const leg = trade.plan.legs[0]; option; optionSide` | e (closedViaOption words) | none | R |
| `ui/screens/ExitReceipt.tsx:88` | `executionWhat(e, trade.plan.legs, timeZone)` | e | none | R |
| `ui/screens/ExpirationReceipt.tsx:34` | `const side = trade.plan.legs[0]!.side → closedViaOption(side, ...)` | e | none | R |
| `ui/screens/ReviewReflections.tsx:86` | `executionWhat(e, reflection.legs ?? [], timeZone)` | e | none | C |
| `ui/screens/execution-line.ts:13` | `legs.find((leg) => leg.factId === execution.intent.plannedLegId)?.side` | e ("Buy to open"/"Sell to close") | none | C |
| `ui/screens/trade-detail/Position.tsx:48,61,111,130` | `legs prop → executionWhat(e, legs, timeZone)` | e | none | V |
| `ui/screens/trade-detail/Banner.tsx:23` | `view.plan.legs[0]?.instrument.kind === 'Option' (contracts vs shares)` | e | none | V |
| `ui/screens/trade-detail/words.ts:20,24` | `type PlannedLeg = ...['plan']['legs'][number]; legText(leg)` | e (a Planned Leg in words) | none | V |
| `ui/screens/PlanCheck.tsx:9,16,20-23` | `type Leg = TradeDetailView['plan']['legs'][number]; noun(), clauseOf() (leg from PositionChangeFormBody:603)` | e | none | V |
| `ui/screens/action-words.ts:15` | `const leg = terms?.legs[0] → conditionClause` | e | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/screens/action-words.ts:35` | `const leg = replay?.planColumn?.terms.legs[0] (count words when no session)` | a | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/screens/action-words.ts:45` | `replay?.planColumn?.terms.legs[0]?.side === 'Short' ("buy back" vs "sell")` | e | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/screens/PlanBox.tsx:16` | `const leg = column?.terms.legs[0] → conditionClause` | e | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/screens/PlanBox.tsx:24` | `column.terms.legs.map((l, i) => Entry rows)` | a | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/cockpit/replay/readout.props.ts:171` | `const leg = plan?.terms.legs[0] → conditionWords` | e | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/cockpit/replay/readout.props.ts:177` | `plan.terms.legs.map((l) => 'Entry: ${legWords(l)} ...')` | a | already Trade Analysis output (`ReplayPlanLeg`) | T |
| `ui/cockpit/rail/identity.props.ts:27` | `const leg = view.plan.legs[0]; contract → "Strike X" line` | c (which contract) | `positions[].instrument` while held; `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | V |
| `ui/cockpit/rail/pnl.props.ts:31` | `const leg = view.plan.legs[0] → "1 of 2 contracts open" / "N of M shares open"` | a (intended quantity) + e | none | V |
| `ui/cockpit/rail/pnl.props.ts:43` | `legs[0]?.instrument.kind === 'Option' ? 'Marks' : 'Mark'` | e | none | V |
| `ui/cockpit/rail/pnl.props.ts:67` | `option ? view.plan.legs[0].side : undefined → closedViaOption` | e | none | V |
| `ui/cockpit/rail/conditions.props.ts:21` | `isOption(plan): plan.legs[0]?.instrument.kind === 'Option' (subject, price format, 'Marks')` | e | none | V |
| `ui/cockpit/rail/conditions.props.ts:24` | `stockDirection(role, side: Plan['legs'][number]['side'])` | e | none | V |
| `ui/cockpit/rail/conditions.props.ts:28` | `const leg = plan.legs[0] → crossing direction from right + side` | e | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | V |
| `ui/cockpit/rail/needs-you.props.ts:42` | `const leg = plan.legs[0]?.instrument → instrumentKey for the Provisional Price lookup` | c | `TradeEvaluation.observation.instrument` / `DerivedTradeState.observationRequirements[].instrument`; `positions` | V |
| `ui/cockpit/rail/needs-you.props.ts:43` | `option = plan.legs[0]?.instrument.kind === 'Option' ("the option's", price format)` | e | none | V |
| `ui/cockpit/drawers/today.props.ts:220` | `const leg = view.plan.legs[0] → track side and option Mark/now marker` | c + e | `DerivedTradeState.positions` (instrument, signed quantity) / `TradeEvaluation.observation.instrument` / `DerivedTradeState.observationRequirements[].instrument` | V |
| `ui/cockpit/drawers/today.props.ts:307` | `optionTrade = view.plan.legs[0]?.instrument.kind === 'Option' (threaded to marksOf, markCellOf, provisionalCellOf, closedMarksOf, tracksOf)` | e (price format, heading) | none | V |
| `ui/cockpit/drawers/position.props.ts:16` | `legs: view.plan.legs → ExecutionsSection` | e | none | V |
| `ui/cockpit/drawers/position.props.ts:64` | `option: view.plan.legs[0]?.instrument.kind === 'Option' (Opened/Closed vs Bought/Sold headings)` | e | none | V |
| `ui/cockpit/drawers/position.props.ts:77` | `legs: view.plan.legs → ExecutionsSection` | e | none | V |
| `ui/cockpit/drawers/plan-risk.props.ts:20` | `type Leg = TradeDetailView['plan']['legs'][number]` | f (type) | n/a | V |
| `ui/cockpit/drawers/plan-risk.props.ts:36` | `const leg = view.plan.legs[0] → Contract, Leg, Intended entry, Stop/Target lines` | a | `ReplayPlanLeg` (`TradeReplayView.planColumn.terms.legs`, from `replay()`) only; none in `DerivedTradeState`/`PlanAssessment`/`PlanBaseline` | V |
| `ui/cockpit/drawers/plan-risk.props.ts:54` | `leg Long option ? 'the call expires worthless' : 'X goes to zero'` | e | `TradeEvaluation.extremes` (partial: Main = short option) | V |
| `ui/cockpit/drawers/plan-risk.props.ts:73` | `option = leg?.instrument.kind === 'Option' (price format, 'Marks', value-at-expiration column)` | e | none | V |
| `ui/cockpit/drawers/plan-risk.props.ts:130` | `optionTrade (New lots: contracts vs shares)` | e | none | V |
| `ui/cockpit/drawers/plan-risk.props.ts:159` | `planned = view.plan.legs[0]?.quantity ("0 of N entered")` | a | none | V |
| `ui/cockpit/drawers/plan-risk.props.ts:194` | `optionLeg (Deviation units)` | e | none | V |
| `ui/cockpit/drawers/plan-risk.props.ts:208` | `view.plan.legs.find((l) => l.factId === f.plannedLegId) → legText label` | a (label for a Planned Leg) | `LegFulfillment.plannedLegId` (id only); label none | V |
| `ui/screens/closed-card.ts:15,39,48` | `summary.plan.{side, instrument} → howEnded, planResultRows` | a + e | copy of the raw Plan's first Leg (OwedTradeSummary.plan) | C |

#### Other single-Leg assumptions (not reads of Plan Legs)

These pick one Position, Instrument or contract from Trade Analysis or Trade Views output, or carry a single `option` flag or a single `expiration`.

- **`positions[0]` / single-position picks**:
  - `coordinators/valuation/attention.ts:92` (multiplier of `positions[0]`)
  - `coordinators/valuation/value-trade.ts:107` (`positions[0]?.instrument`, falling back to the Plan's underlying) and `:69` (`contract ?? required[0] ?? expired`, one primary frame)
  - `daily-review.ts:980` (`positions.find(option && openLots)`, which feeds the card's single `expiration`)
  - `ui/screens/PlanCheck.tsx:52` and `ActionForm.tsx:355` (`planExit.positions[0]`)
  - `action-words.ts:34`
  - `replay/session-words.props.ts:50,72`
  - `replay/readout.props.ts:147`
  - `replay/day-words.props.ts:20`
  - `trade-workflows/sale-measure.ts:55,65` (`first.instrument`: the first member's instrument)
- **`instruments.find/some` picking "the" option**:
  - `replay/plot.props.ts:20-21,47,55`
  - `replay/since-line.props.ts:25,42,46` (`instruments[0]`)
  - `replay/readout.props.ts:173`
  - `MarksGrid.tsx:161`
  - `drawers/price-history.props.ts:74`
  - `drawers/journal.props.ts:143` (sessions' Marks)
  - `PositionChangeReceipt.tsx:60` (`saved.executions[0]`)
- **`settlement[0]` (one due contract)**:
  - `daily-review.ts:990`
  - `TradeList.tsx:380`
  - `ReviewCard.tsx:268`
  - `ExpirationForm.tsx:130,161`
  - `rail/pnl.props.ts:54`
  - `rail/needs-you.props.ts:80`
  - `drawers/position.props.ts:26`
  - `drawers/plan-risk.props.ts:84`
- **`optionTrade`/`option` flags threaded through functions**:
  - `today.props.ts`: `priceTextOf`, `marksOf`, `provisionalCellOf`, `markCellOf`, `closedMarksOf`, `tracksOf`, all from line 307
  - `plan-risk.props.ts:130,194`
  - `LotMatchesTable.tsx:35` (`option` prop, from `position.props.ts:64`)
  - `price-history.props.ts:31,42`
  - `journal.props.ts:144`
  - `conditions.props.ts` `isOption` (lines 36, 45, 57)
- **A single `expiration` on a card or summary**:
  - `DailyTradeReview.expiration` (`daily-review/types.ts:394`, built at `daily-review.ts:980-981,1031`)
  - `ContractExpiration` (`trade-views.ts:257`, `expirationLineOf` at `:479` from the Plan's `legs[0]`, used at `:717,897,935` and `trade-workflows.ts:46-48`)
  - The Option variant of `TradeSummary` (`domain/trade-summary.ts:19`, one contract's `expiration/strike/right`)
  - `OwedTradeSummary.optionSide` (one side)
- **The summary's direction used as the side**: `now-box.props.ts:130` (`summary.kind === 'Option'` → `{ right, side: summary.direction }`).
- **The domain API forces a Leg read at callers**: `openTradeSummary(instrument, derived)` (`trade-summary.ts:73`) takes the Plan's first Instrument only to choose option or stock; the held quantity comes from `positions`.

#### Reader, writer or owner

| site | role | note |
|---|---|---|
| `modules/trade-record/section.ts:141` (`matchesShape(record.plan.legs, shape)`) | **owner** | Trade Record checks the shape of its own stored facts (decision 88) through `domain/strategy` `matchesShape`. The same function is used by `assessPlan` inside Trade Analysis. |
| `modules/trade-record/trade-record.ts:75-96` (`analysisInputOf`) | **owner** | Builds `TradeAnalysisRecord.plan.legs` from PlannedLeg facts. |
| `modules/trade-record/trade-record.ts:596-601` (`prepareChange`) | **owner** (writer of facts) | Turns `ConfirmPlanChange.plan.legs` into candidate `PlannedLeg` facts. |
| `modules/trade-record/restore.ts:66`, `records.ts:15,99` | **owner** | The PlannedLeg schema and its type. |
| `coordinators/trade-workflows/trade-workflows.ts:96-124` (`confirmPlan`) | **writer** | Passes `assessment.plan` (Trade Analysis's normalized `PlanInput`) into the command; reads no Legs itself. |
| `ui/screens/PlanForm.tsx:230` | **writer** | Builds `plan: { legs: [leg] }` for `confirmPlan`. |
| `coordinators/trade-workflows/record-position-change.ts:447-454` | **reader** | Reads the stored Plan's Legs to check that each Execution's instrument is the served Planned Leg's, and that an Expiration names a planned contract (`OtherInstrument` is not installed until D10). |
| `coordinators/workspace/restore.ts:617` (`plannedTradeSummary`) | **reader** | Reads the stored Plan, after `analysisInputOf`, to word a repair line. |
| `ui/screens/PositionChangeReceipt.tsx:93` | **reader** | Passes `postCommit.trade.plan.legs` (a raw `TradeAnalysisRecord`) to `executionWhat`. |
| `ui/screens/ReviewReflections.tsx:86` | **reader of a copy** | `reflection.legs` is `OwedReflection.legs`, which `daily-review.ts:882` copied as `{factId, side}`; it goes to `executionWhat` for "to open/close". |
| `ui/screens/confirmed-detail.ts:22,29` | **reader** | Copies `postCommit.trade.plan.legs` into a `PlannedTradeDetail` and calls `plannedTradeSummary`. |
| `ui/screens/PositionChangeFormBody.tsx:314,397-398` | **reader and writer** | Reads `view.plan.legs[0]`, then puts `leg.factId` (as `plannedLegId`) and `leg.instrument` into the Position Change command. |
| `app/bench-generator.ts:568,593` | **writer** | Builds Plan and PlannedLeg facts directly as a `TradeDocument`, bypassing `confirmPlan`. `TradeBuild.legs` (`:511,593`) is written but never read. |
| `app/bench-generator.ts:1147-1175` | **owner-level reader of facts, not a Plan** | Its "legs" is the Instrument list of a stored document's `PlannedLeg` facts (`effective(fact).instrument`), not a `TradeAnalysisRecord.plan`. `:1168` is a spread of that list. It treats planned contracts as held contracts when it tallies the bench. |
| `tools/fixtures-freeze.ts`, `tools/capacity/measure-page.ts`, `tools/fixtures/freeze-seed6.ts` | **readers (tooling)** | `plan.legs[0]!.factId` gives the `plannedLegId` for scripted commands. |

#### Shapes

- **Planned Leg**:
  - `PlannedLegInput` (`trade-analysis/plan.ts:9`): `{ side: 'Long'|'Short'; instrument: StockInstrument|OptionInstrument; quantity: string; intendedEntry: string }`. A short leg's `quantity` is stored signed (negative), as `PlanForm.tsx:218` and `closed-card.ts:43` show.
  - Stored and read as `TradeAnalysisRecord.plan.legs: (PlannedLegInput & { factId })[]` (`derive.ts:66`).
  - `PlanInput` = `{ underlying, legs, stops, targets, exerciseIntent? }`.
  - `OptionInstrument` = `{ kind:'Option', symbol, root, expiration, strike, right, multiplier }`.
- **`DerivedTradeState`** (`derive.ts:363`): `kind:'Derived', tradeId, factRevision, expectedLifecycle, agreement, facts (Executions + positionChangeId), positions, lotMatches, lotMatchResults, realizedToDate, exposureStart, terminalTime, terminalDisposition, optionDispositionTiming, realizedR, observationRequirements, valuationDate?, contractStatuses, fees {incurredOpening, incurred}, netCost, baseline: PlanBaseline, extremes: 'Main'|'Remote', entryResolution, entryQuality, legFulfillment, deviations, findings, reconciliation?`. It carries no Plan Legs, side, intended quantity or planned contract.
  - `positions[]` = `InstrumentPosition { instrument; quantity: Rational (signed); openLots: OpenLot[] {openingExecutionId, quantity, price, unconsumedOpeningFee} }`, one per Instrument traded.
  - `contractStatuses[]` = `{ instrument: OptionInstrument; status: 'Live'|'DueToday'|'PastExpiration' }`, one per option Position with remaining quantity at `valuationDate`; none without a date.
  - `observationRequirements[]` = `{ instrument; valuationDate; earliestRelevance }`, one per Instrument with remaining quantity.
  - `legFulfillment[]` = `{ plannedLegId; fulfillment: 'Unfilled'|'PartiallyFilled'|'FilledAsPlanned'|'FilledWithDeviation' }`.
  - `extremes`: Main when the Plan holds a short option leg (A268).
  - `optionDispositionTiming`: NotApplicable `NoOptionExpirationAnchor` for a stock-only Trade.
- **`PlanAssessment`** (`plan.ts:92`): either `Rejected { issues: PlanIssue[] }` or `Accepted { baseline: PlanBaseline; plan: PlanInput (normalized, with its legs); plannedPayoff }`. Its only Leg-bearing field is `plan.legs`. It exists only at confirm time and is not stored.
- **`PlanBaseline`** (`plan.ts:53`): `{ originalPlannedRisk, originalPlannedReward, rewardRiskRatio, oneR, stopBasis: ConditionBasis[], targetBasis: ConditionBasis[] }`. It has **no Leg fields**. `ConditionBasis` = `{ condition, distance, valueAtExpiration? }`.
- **Other Trade Analysis outputs that carry Leg facts**:
  - `ReplayPlan.terms: ReplayPlanTerms { legs: ReplayPlanLeg[] {instrument, side, quantity: Rational (unsigned), entryPrice}; conditions: ReplayPlanCondition[] {role, priceOf: 'Underlying'|'Option', price, pnlIfHit} }` (`replay-series.ts:93-129`), through `TradeReplayView.planColumn`.
  - `ExpirationPayoffs.planned`: NotApplicable `NoOptionExpirationAnchor` for a Plan with no option.
  - `TradeEvaluation.settlement[]` `{instrument, quantity, expiration, status}`, plus `observation.instrument` and `extremes?`.
  - `PayoffPlan.legs` is an input type, not an output.
- **`OwedTradeSummary`** (`daily-review/types.ts:443`): either `Open { position?: TradeSummary; entryResolution }` or `Closed { realizedPnl, realizedR, terminalDisposition, optionSide?, closeReason?, closeReviewOutcome?, terminalTime?, plan, fills[], expirations[] }`.
  - `Closed.plan` = `{ side, instrument, quantity, intendedEntry, stops[{kind, price}], targets[{kind, price}], plannedReward, plannedR }`. This is a copy of `legs[0]` plus the conditions and the baseline's `originalPlannedReward`/`rewardRiskRatio`.
  - It is built by `owedSummary()` (`daily-review.ts:346-374`), which reads `legs[0]` at :348, :351 and :357 (twice), and is called at :947.
- **The Open card's `expiration`** (`DailyTradeReview.expiration?: { date: string; sessionsLeft?: number }`, `types.ts:394`): built at `daily-review.ts:980-981,1031`.
  - `contract` = the first `valuation.state.positions` entry that is an option with open lots.
  - `sessionsLeft` = `read.sessionDatesBetween(dayAfter(reviewDate), contract.expiration)` when the calendar covers it and the contract is not due.
  - It is read in `now-box.props.ts:113-118`.
  - It is a different field from Trade Detail's `ContractExpiration { status: 'Expires'|'Expired', date, days? }`, which comes from the Plan's `legs[0]` (`trade-views.ts:474-482`).

### Frame choice

All line numbers are at commit 8495ebe9 (working tree unchanged in `src/`). "Primary" means the Instrument passed as `frame`.

#### Reconciliation of the call count

The earlier count holds: **6 production calls of Trade Analysis's `evaluate(` in 3 files**. `rg "\bevaluate\(" src` (tests excluded) also matches `src/delivery/readiness.ts:206` and `:210`, but that is a local `evaluate()` (readiness polling), not Trade Analysis's. Line numbers match the earlier count:

| # | Call | Enclosing function | Frame source |
|---|---|---|---|
| 1 | `src/coordinators/valuation/value-trade.ts:130` | `valueTrade` (open path) | `observationsOf` (line 63) |
| 2 | `src/coordinators/valuation/value-trade.ts:122` | `valueTrade` (Closed path) | `unreadObservations` (line 106) |
| 3 | `src/coordinators/valuation/value-trade.ts:98` | `provisionalOf` (line 87) | the frames `observationsOf` read |
| 4 | `src/coordinators/valuation/dated-line.ts:55` | `datedLineOf` (line 37), reached only from `datedLineFor` (`value-trade.ts:139`, called at :131) | `read.frame` plus a historical Underlying frame |
| 5 | `src/domain/trade-analysis/replay-series.ts:464` | `evaluationOf` (line 458), stock branch | `frameFor` over the session's frames |
| 6 | `src/domain/trade-analysis/replay-series.ts:465` | `evaluationOf`, option branch | `frameFor` twice |

`datedLineOf` has no other production caller; `evaluationOf` is called only from `replay` (`replay-series.ts:201`).

#### Product paths

`valueTrade` callers (production):

- Trade Detail: `src/coordinators/trade-views/trade-views.ts:853` (`{ provisional: { asOf } }`, dated line on) and `:466` `meterOf` (no options).
- Open list: `trade-views.ts:1003` (`{ provisional: { asOf } }`) and `:1009` for the session before (`{ factsAtClose, skipDatedLine }`).
- Daily Review: `src/coordinators/daily-review/daily-review.ts:448` (open, `{ factsAtClose, skipDatedLine, withGaps }`), `:449` (session before), `:972` (one Trade's card, `{ factsAtClose }`, dated line on), `:1128` (Plan call on save, `{ factsAtClose, skipDatedLine }`).
- Sale measure (recording a sale): `src/coordinators/trade-workflows/sale-measure.ts:64` (no options).

So calls 1 and 2 are reached by all of these; call 3 only by Trade Detail (:853) and Open list (:1003); call 4 by every `valueTrade` call without `skipDatedLine` and with a read frame: Trade Detail :853 and :466, Daily Review :972, sale measure :64.

`replay` (calls 5 and 6) is reached only through `assembleReplay` (`src/coordinators/replay/assemble-replay.ts:179`), whose callers are: Trade Detail's Replay (`trade-views.ts:962`), Trade Detail's held-past check (`trade-views.ts:941`), Daily Review cards (`daily-review.ts:570`, `:935`, `:986`), and the sale measure (`sale-measure.ts:22`).

#### Call 1: `valueTrade` open path, `observationsOf` (value-trade.ts:63 to 82)

Step by step:

1. `required` = `state.observationRequirements.map(r => r.instrument)`. `derive` lists, per Position with non-zero quantity and not PastExpiration, the Instrument and (for an option) its Underlying stock (`derive.ts:677` to 694).
2. `contract` = first `Option` in `required`.
3. `expired` = first `contractStatuses` entry with status `PastExpiration`.
4. `primary = contract ?? required[0] ?? expired`.
5. No primary (no Position with quantity) → `unreadObservations` (see call 2).
6. `underlying` = `{ kind: 'Stock', symbol: primary.symbol }` when primary is an Option, else none.
7. `!session.covered` → `unreadObservations` (checked after step 5, so it applies only when a primary exists).
8. `required.length === 0` (only a PastExpiration contract is held): no read; `frame` and `underlyingFrame` are synthesized `Missing` ObservationFrames at `session.tradingDate` / `session.closeInstant!`. No `read` is returned.
9. Otherwise one `session.frames(...)` read of every required key; `frame` = the primary's MarkFrame, `underlyingFrame` = the Underlying's (both via `observationFrame`); `read` keeps the raw MarkFrames.

Then `evaluate({ state, frame, underlyingFrame?, nextSessionDate? })` (line 130). `valueTrade` spreads `read` into its result, so `TradeValuation.frame` / `.underlyingFrame` are the primary's and Underlying's MarkFrames.

Edge cases:
- No Position: no read; frames come from `unreadObservations` (shape `UncoveredObservation`, even when the session is covered), so `evaluation.coverage` is `NotCovered` and Mark-dependent figures are `NotApplicable(NoRemainingPosition)`.
- Contract past expiration: requirements drop the contract and its Underlying, so primary is the expired contract (step 4), and step 8 gives Missing frames for both without a read; `evaluate` answers `Unavailable(SettlementDue)`. No `read`, so no dated line and no provisional valuation. If the session is not covered, step 7 wins.
- Outside session-policy coverage: `unreadObservations`; everything `SessionPolicyNotCovered`.
- Several Instruments: the first Option in requirement order wins; a stock Position held beside it is not the primary (and is then "foreign" inside `evaluate`, below).
- Provisional Prices: ignored here; the frames' Marks are used. Provisional is call 3.
- `nextSessionDate` is passed only here.

#### Call 2: `valueTrade` Closed path, `unreadObservations` (value-trade.ts:106 to 110, call at :122)

Taken when `storedLifecycle === 'Closed'` and `expectedLifecycle === 'Closed'`; `state` is re-derived at the terminal date (`terminalTime.slice(0,10)`), and no session is read.

Rule: `instrument = state.positions[0]?.instrument ?? { kind: 'Stock', symbol: analysis.plan.underlying }`; `frame = { instrument, date: state.valuationDate }` (an `UncoveredObservation`); when that instrument is an Option, `underlyingFrame = { instrument: Stock(instrument.symbol), date }`.

Edge cases: `positions[0]` is the first Position derived (open or not), not the first held; with no Position at all it falls back to the Plan's Underlying stock even for an option Plan. The same function also serves call 1's "no Position" and "not covered" cases. Coverage is always reported `NotCovered` from these frames.

#### Call 3: `provisionalOf` (value-trade.ts:87 to 102, call at :98)

Only when `options.provisional` is set and call 1 produced a `read`. Frames: the same two MarkFrames call 1 read (`read.frame`, `read.underlyingFrame`), no new choice. Returns undefined when no frame carries `provisional` or `session.exchangeDate` is undefined. State is re-derived at `session.exchangeDate` (no cutoff). Each frame is re-dated: `tradingDate = exchangeDate`, `closeInstant = asOf`, and its resolution replaced by `Available` with `revisionId: 'provisional', revisionNumber: 0, price: provisional.price` when it has a Provisional Price; otherwise it keeps its Mark resolution (`markValued` lists those keys). Not reached for: no Position, outside coverage, past expiration, Closed Trades.

#### Call 4: `datedLineOf` (dated-line.ts:37 to 56; `datedLineFor` value-trade.ts:139 to 146)

Frame: `read.frame` (call 1's primary MarkFrame). `datedLineFor`: when its Instrument is a Stock, no Underlying; when an Option, `datedCloseOf` gives the dated close's date and `session.historicalFrames(date, [contract.symbol])` supplies the Underlying frame; no frame there → no dated line. In `datedLineOf`, the dated close is `evaluation.staleContext`'s close, else the frame's own close when its Mark is Available and `evaluation.atEntry` is set. State is re-derived at that close (`cutoff` = close, `valuationDate` = its date); no Lots open then → none. `datedFrame` = the primary at that close with `Available` from that Mark (stock instrument rebuilt as `{ kind: 'Stock', symbol: frame.instrumentKey }`); Underlying frame re-stamped with `closeInstant: source.closeInstant`; throws if the Underlying frame's date differs.

Edge cases: no `read` (no Position, uncovered, past expiration, Closed) → no dated line; `skipDatedLine` → none; Provisional Prices never used.

#### Calls 5 and 6: Replay `evaluationOf` (replay-series.ts:458 to 467)

Per session (one per completed session, `replay-series.ts:196`), `state = derive({ cutoff: session.closeInstant, valuationDate: session.tradingDate })`, then:

1. `held` = first Position with open Lots.
2. `instrument = held ?? state.positions[0]?.instrument ?? record.plan.legs[0]!.instrument`.
3. `frame = frameFor(instrument, session)`: the session's frame for that key, else a synthesized `Missing` frame at the session's date and close.
4. Stock → `evaluate({ state, frame })` (no Underlying). Option → `underlyingFrame = frameFor({ kind: 'Stock', symbol: record.plan.underlying }, session)`.

Edge cases: no Position held → `held` undefined and the Trade P&L is `realizedToDate` (line 203), though `evaluate` is still called. Past expiration: `derive` at the session date gives `PastExpiration` → `SettlementDue`; the lifetime is cut at the expiration session by `settlementExpirationOf` (assemble-replay.ts:59, 177). Coverage: sessions are the Market Data series' own dates, so no `UncoveredObservation` is ever passed. Provisional Prices: never; frames are series Marks only. `nextSessionDate` is never passed.

#### Where the rules disagree

| Question | Call 1 (open) | Call 2 (Closed / unread) | Replay (5, 6) |
|---|---|---|---|
| Source of the primary | `observationRequirements`: first Option, else first required, else first PastExpiration contract | `positions[0]`, else Plan's Underlying stock | first held Position, else `positions[0]`, else `plan.legs[0]` |
| With an Option and stock both held | the Option | `positions[0]` (order of derive) | first held (order of derive) |
| No Position at all, option Plan | via call 2: Underlying **stock** | Underlying **stock** | `plan.legs[0]` = the **contract** |
| Underlying's symbol | `primary.symbol` | `instrument.symbol` | `record.plan.underlying` |
| Missing frame | synthesized only when nothing is required (past expiration) | never a frame (UncoveredObservation) | synthesized per Instrument when the series has no point |
| Past expiration | expired contract + Missing frames, no read | not applicable | contract frame from series, `SettlementDue` |
| Coverage reported when nothing held | `NotCovered` (from unread observations) | `NotCovered` | from the session frame (Available/Missing/…) |

Calls 3 and 4 make no choice of their own; they reuse call 1's `read.frame`. `dated-line.ts` decides "is there an Underlying" from the frame's Instrument kind; `daily-review.ts:381` and `trade-views.ts:473` decide from `plan.legs[0]`.

#### `TradeEvaluationInput` (evaluate.ts:82 to 89)

| Field | Type | Doc comment |
|---|---|---|
| `state` | `DerivedTradeState` | none |
| `frame` | `ObservationFrame \| UncoveredObservation` | "For an option Trade `frame` is the contract's and `underlyingFrame` is the Underlying's (A110)." |
| `underlyingFrame?` | `ObservationFrame \| UncoveredObservation` | (same comment) |
| `nextSessionDate?` | `string` | "A243: the session after the read session's trading date, when covered; it sets `AwaitingClose.due`." |

`ObservationFrame` (line 19): `instrument`, `tradingDate`, `closeInstant`, `resolution` (`Available{mark: MarkEvidence}` / `Missing{stale?}` / `AcknowledgedUnavailable{stale?}`). `UncoveredObservation` (line 31): `instrument`, `date` only.

#### Inside `evaluate` (evaluate.ts:271 to 613)

From `frame`:
- `date` (= `frame.tradingDate` or `.date`); throws if it differs from `state.valuationDate` (line 278).
- `covered` (whether it has a resolution) → `coverage` (`NotCovered` when uncovered), `SessionPolicyNotCovered` reasons.
- multiplier fallback when no Position (line 285).
- `foreign`: a Position with open Lots whose key differs from `frame.instrument` → its figures are `Unavailable(MarkMissing)` naming that Position's Instrument, coverage `Missing`, and all Lots are at entry.
- `openedAfterClose` (Lots after `frame.closeInstant`) → `AwaitingClose`; `latestExactClose` (this frame's or its stale context's close) → `atEntry`.
- `usableMark` → `marketValue`, `remainingOpenPnl`, `currentMarkedPnl` and `InPlanR`, `worstCaseOngoingRisk`, `maximumIncrementalReward` (Put), stock conditions and option `StructureValue` conditions (evidence `instrument: frame.instrument`), `standing` (via P&L), `observation`, `staleContext`.

From `underlyingFrame` (lines 359 to 387), used only when an Option Position exists (`option` = first Option among `state.positions`):
- `underlyingMark` (only if its key equals `Stock(option.symbol)`, its date equals `date`, and its `closeInstant` equals `frame`'s; else "underlyingForeign" → `MarkMissing` for the Underlying).
- Option `UnderlyingPrice` conditions: `result` needs both the contract's usable Mark and the Underlying's Mark (`markedWithUnderlying`); `underlyingReading` when only the contract's Mark is absent; evidence names the Underlying.
- `expirationValueAtUnderlyingClose`.
- Indirectly: `ongoingRiskToStop`, `incrementalRewardToTarget` (minimum over conditions) and their `InPlanR`, `rewardRiskNow`, `rewardRiskOdds`, `standing`.
- For a stock Trade the Underlying frame is not read.

From neither (facts only): `openQuantity`, `openCost`, `unconsumedOpeningFees`, `realizedToDate`, `incurredFees`, `outcomes`, `planBaseline`, `oneR`, `planOdds`, `entryQuality`, `extremes`, `settlement`.

`contractStatuses`: read by `contractStatusOf` (line 281): `pastExpiration` (first Option among Positions, with Lots, status `PastExpiration`) → every current figure `Unavailable(SettlementDue)`; each `settlement` item is `NotYetDue` when `Live`, else `Due`. `observationRequirements`: **not read inside `evaluate`** (only in `observationsOf` and Daily Review's `observationNeeds`).

#### `TradeEvaluation` (evaluate.ts:154 to 219): which Instrument a figure used

Top-level fields: `kind`, `valuationDate`, `coverage`, `openQuantity`, `openCost`, `unconsumedOpeningFees`, `marketValue`, `remainingOpenPnl`, `realizedToDate`, `currentMarkedPnl`, `currentMarkedPnlInPlanR`, `incurredFees`, `ongoingRiskToStop`, `worstCaseOngoingRisk`, `incrementalRewardToTarget`, `rewardRiskNow`, `conditions`, `expirationValueAtUnderlyingClose`, `settlement`, `observation`, `deviations`, `ongoingRiskToStopInPlanR`, `worstCaseOngoingRiskInPlanR`, `incrementalRewardToTargetInPlanR`, `maximumIncrementalReward`, `maximumIncrementalRewardInPlanR`, `planBaseline`, `oneR`, `entryQuality`, `coveredSubtotal`, `atEntry`, `staleContext?`, `outcomes?`, `standing?`, `rewardRiskOdds?`, `planOdds?`, `extremes?`.

Name an Instrument:
- `observation.instrument` / `.tradingDate` / `.mark`: always `frame.instrument` (the primary as passed, even when foreign); `mark` is the primary's usable Mark or null. Nothing equivalent for the Underlying.
- `conditions[].result.value.evidence` (`instrument`, `date`, `mark`): `frame.instrument` for stock and `StructureValue` conditions, the Underlying for option `UnderlyingPrice` conditions; `conditions[].underlyingReading.evidence` likewise.
- `Unavailable` results carry `instrument` and `date` (`MarkMissing`, `AcknowledgedUnavailable`, `SessionPolicyNotCovered`, `SettlementDue` with `expiration`), naming the primary, the foreign Position, or the Underlying.
- `settlement[].instrument` (from Positions, not frames).

Do not name an Instrument:
- `coverage`: one value, the primary's only (no per-Instrument coverage; `coveredSubtotal` is always `null`).
- `staleContext`: the primary's stale Mark, no Instrument field.
- `expirationValueAtUnderlyingClose`: `underlyingPrice` but no Instrument or revision.
- Every Value figure (`marketValue`, P&L, risk/reward, `standing`, `outcomes`, odds, `atEntry`): no Instrument or Mark evidence.
- No top-level underlying Mark or underlying coverage.

#### Downstream in `trade-views.ts`

Trade Detail, open form (lines 915 to 930), from `valueTrade`'s result:
- `mark` = `markProvenance(valuation.frame)` (line 919; helper at 790: the MarkFrame's Available mark's source, revision, price, savedAt, correctionReason; undefined when no frame or not Available).
- `underlyingMark` = `markProvenance(valuation.underlyingFrame)` (line 920).
- `underlyingMarkResolution` = `valuation.underlyingFrame.resolution` when present (line 921).
- `coverage` = `[{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }]` (line 922): one entry.
- `expectedMarkOf(session, frame)` (line 506): `markResolution` = `frame.resolution` (primary) when covered.
- `evaluation` = `valuation.provisional?.evaluation ?? evaluation`; `mark`, `underlyingMark`, coverage stay Mark-based.
- `closes` for Debt status = `closesOf(frame)`, else a separate Underlying read (line 933).
- Closed form (line 909): coverage from `closedEvaluation.observation.instrument`.

Open list (line 1022): `expectedMarkOf(session, valuation.frame)` and the provisional or Mark-based evaluation; no `mark`/`underlyingMark`.

Daily Review `figuresOf` (`daily-review.ts:377` to 388): `contract = analysis.plan.legs[0]!.instrument`; shows `valuation.frame` for a stock Plan, `valuation.underlyingFrame` for an option Plan; throws if a stock Plan has no frame.

`optionContractOf` (trade-views.ts:473): `analysis.plan.legs[0]!.instrument` when it is an Option, else undefined. Used by `expirationLineOf` (479, the "Expires/Expired" line) and `closedSummaryOf` (494). `openSummaryOf` (490) and line 709 also read `plan.legs[0]!` directly.

#### Replay's needs per session

- Inputs: `ReplaySessionInput` = `tradingDate`, `closeInstant`, `frames: ObservationFrame[]` (one per Instrument; Available, Missing or AcknowledgedUnavailable; never carried forward).
- Instruments: `replayInstruments` (assemble-replay.ts:13): every Instrument any Position Change's Executions or settlements name, plus each option's Underlying stock (Underlyings first). Each is read once as a Market Data series (`session.series`, assemble-replay.ts:176) from the first exposure's date to the read session's date; the first Instrument's series names the sessions; missing points become Missing frames (`replaySessions`, line 75).
- Uses: `marks` = every frame (`markOf`, per-Instrument change since last Available Mark); `evaluationOf` picks the primary as above; figures, `planCall`, `crossings` come from that one evaluation.
- Estimates (`estimableOf` line 239, `estimatesFor` line 261, `replay-estimates.ts`): Instrument is `record.plan.legs[0]` (not the evaluated one), counted only on sessions where it is held. Stock: Share Equivalent = shares (exact), Implied Volatility and Mark Change Split NotApplicable. Option: per session `EstimateSession` = `{ date, days, underlying, mark }` with `underlying` = the Underlying stock's Available Mark (`Stock(instrument.symbol)`) and `mark` = the contract's; Implied Volatility, Share Equivalent and Mark Change Split all need **both** Marks (`marksOf` returns null unless both); the Split also needs the earlier session's both Marks and Implied Volatility, and reports the contract's own Mark change when the Underlying's is missing.

#### `valueTrade` return type (value-trade.ts:30 to 51) and callers

`TradeValuation` =
- `{ kind: 'Valued', state: DerivedTradeState, evaluation: TradeEvaluation, settlement: SettlementItem[] (with settlementTime), gaps: HistoricalGaps[], frame?: MarkFrame, underlyingFrame?: MarkFrame, datedLine?: DatedLine { tradingDate, evaluation }, provisional?: ProvisionalValuation }`
- `| { kind: 'Unavailable', reason: 'FactsIncoherent', findings: IncoherentFact[] }`

`ProvisionalValuation` (line 21): `evaluation: TradeEvaluation`, `markValued: string[]` (Instrument keys valued from their latest Mark), `prices: { instrumentKey, price, observedAt }[]`, `pricesAt: string` (oldest `observedAt`).

Callers: listed under "Product paths" (trade-views.ts:466, :853, :1003, :1009; daily-review.ts:448, :449, :972, :1128; sale-measure.ts:64). Readers of `.frame`/`.underlyingFrame` outside Valuation: `trade-views.ts:915`, `:1022`, `daily-review.ts:381`.
