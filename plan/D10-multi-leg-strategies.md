# D10 — Multi-leg option Strategies: task breakdown

Definition: `plan/implementation-plan.md`, "D10 — Multi-leg option Strategies" (decisions 48, 89, 124, 142, 147 to 155). Sources: the user's settled points in `plan/D10-drafting-handoff.md` (section 4), the D10 prefactor's breakdown and final report (tag `claude-opus-5.5-d10p`), the user's review of it (`evidence/D10P/user-review.md`, 2026-12-06), and the proposed spec changes (`plan/D10-spec-changes.md`). Drafted on `claude-opus-5.5` at `de5a6138`, after plan revision 148.

Status: **Draft, not agreed.** Section 11's questions are asked one at a time: Q1, Q2, Q3, Q4, Q5, Q5.1, Q6, Q7, Q7.1, Q9, Q9.1 and Q10 are answered; Q8 is settled by the user's scope decision. Awaiting the user's agreement to the whole breakdown. Numbering continues from the D10 prefactor and D11: P197, A375, W188, and decision 156; the next plan revision is 149.

**The user's scope decisions, 2026-12-06** (to be recorded by decision 156; this breakdown is drafted to them):
- **Plans by selection criteria are out of scope** for the product. They were never discussed when the scope was settled and aren't needed; every Planned Leg names its exact contract. Spec change items 1, 2, 3, 9, 10, 11 and 12 remove them, with `Not Verifiable`; story 3's criteria and AC-PLAN-001's "objective selection criteria complete it in D10" leave the plan.
- **Unplanned hedges and the two Deviation kinds (Planned-Leg Terms, Unplanned Exposure) move to a new deliverable, D10.5**, after D10, with story 3's hedge and the rest of AC-POS-005. Entry Size, a Deviation recorded today, stays as it is, and D10 keeps Not Entered (question Q10).
- **D10's parts are re-cut:** A, the verticals and the Iron Condor from Plan to Replay, with the payoff calculation (the Plan's Worst case, Max reward and an Underlying-price 1R need it) and the payoff chart through one expiration date and after it; B (the user's C), spreads whose legs expire on different dates (the PMCC), with the Covered Call beside it, and the pricing-model estimate the PMCC's chart needs. The user first cut the one-date chart as its own part, then folded it into A (Q7): it needs no pricing model, and most of it works once A's payoff calculation is in.

**Checked against all of `specs/`, 2026-12-06.** Read in full by the drafting session: Trade Analysis, Trade Record, Trade Workflows, Trade Views and Reporting, the Reference Catalog, the glossary, Market Data, the UI contract, Daily Review, the overview, the delivery contract, Performance Analysis, the Journal, Workspace, every ADR, and the acceptance scenarios D10 owns. The README, the planning protocol, the traceability index and the kickoff prompt were swept by keyword.

Four results of the read:
- **"Objective selection criteria" are never defined.** Trade Analysis's `assessPlan` validates "exact contracts or complete objective criteria"; the glossary's Planned Leg has "exact contract or complete objective selection criteria"; AC-POS-005 needs "one objective selector whose required observation evidence is absent". No spec names a criterion, its fields, or the evidence it needs. By the user's decision they are out of scope: spec change items 1, 2, 3, 9, 10, 11 and 12 remove them.
- **Some Plans have no Planned payoff that only rises or only falls with the Underlying**, so an Underlying-price Stop can't be measured on it (decision 31 measures one at the expiration payoff). A PMCC has two expirations (its Planned payoff stays Unavailable by ADR 0007; only its Current payoff is estimated, Q5), and an Iron Condor loses on both sides, so one Underlying-price Stop can't say which way. By the user's answer to Q9, an Iron Condor takes one Underlying-price Stop on each side; a PMCC's 1R comes from a structure-value Stop. Spec change item 4.
- **A structure-value condition is "worked from the contract"** (Trade Analysis, `evaluate`). For a structure it is worked from every leg's contract, at one session's Marks (Market Data already says multi-Instrument structures use synchronized same-date Marks). Spec change item 5.
- **Every other rule D10 needs is already in `specs/`**: the shape vocabulary and the seven seeds (Reference Catalog), the Deviation taxonomy and Planned Leg Fulfillment (Trade Analysis), Settlement Due per option (Daily Review).

**One rule changes by the user's choice (Q5).** ADR 0007 makes a payoff with two expirations Unavailable. While a PMCC's legs expire on different dates, its Current payoff becomes a labelled Estimate (Black-Scholes at the volatility read back from the later leg's Mark) that no exact figure reads. Spec change items 6, 7 and 8.

The spec map was retagged when this breakdown was drafted (section 3), and `plan/spec-reading/D10.md` is regenerated from it.

**In the trader's words.**
- **Plan a spread as one Trade.** Pick a vertical spread, an Iron Condor, a PMCC or a Covered Call, fill in each leg's contract and price, and set the Stop and Target on what the spread is worth ("Stop if the spread is worth $1.50"), or, where it makes sense, on the stock's price.
- **Record the order as you placed it.** One Position Change holds every leg you filled together, and asks one reflection. Legging in over two days is two Position Changes on the same Trade.
- **See the spread as a whole.** Risk, reward, P&L, the meter and the payoff chart are for the whole spread. Each leg's Mark is still asked and shown. While a PMCC's legs expire on different dates its payoff chart is an estimate and says so; once the short call's session ends, the chart is exact.
- **Expiration of several contracts at once** is one block on the Review card and one record.
- **The payoff chart through expiration.** On the expiration date the chart stays, with the day's BRIX Mark marked on it; once the Trade is Closed it shows the final result, with each leg's realized result.

---

## 1. Decisions and assumptions

### 1.1 The user's decisions (settled before drafting; not asked again)

| Decision | What it settles | Where it applies |
|---|---|---|
| 142 | D10 runs after D11 and before D12; its legs get fetched Marks from the start. | Every Review and Marks task: a structure's legs are fetched by `recover` like any Instrument (no D10 provider work). |
| 147, 148 | The prefactor's design: `derive`'s Planned Legs and linked Instrument Positions, `evaluate` with one observation per required Instrument, Valuation's `current` and `marks`, the lint rule on `.legs` reads. D10 builds on it and does not redesign it. | Sections 4 to 6. |
| 149 | Every case uses only Trades the app can record once the task that adds them is done. | Section 1.8 names, for each reference Trade, the task from which it is recordable. No case uses a Trade that no D10 task makes recordable. Within a part, the domain tasks that build a capability (T10.2, T10.5, T10.6, T10.7, T10.8 in A; T10.30 in C) test it on the Trades it makes recordable, which become recordable at T10.7 (the Plan) and T10.9 (the fills), and at T10.30 and T10.31. This reading is for the user to confirm with the breakdown. |
| 154 | `PlannedLeg.role`, `InstrumentPosition.expiration`, `holdsStock`, `DerivedHoldings.positions`, and each price's session, source, revision or `observedAt` stay for D10 to read. | T10.12 and T10.36 (`expiration` per contract), T10.31 (`holdsStock`), T10.15 and T10.35 (`positions`, the price line), T10.16 (`role`). |
| Prefactor review, 2026-12-06 | The short-quantity sign is D10's to settle: Trade Views supplies the shown quantity and the UI copy `storedQuantity` goes (ADR 0001). | T10.15 and T10.18; question Q1. |
| Prefactor review, 2026-12-06 | A condition's `evidence` (Instrument and date) stays. | No task. |
| Prefactor review, 2026-12-06 | Tech debt kept, not D10's unless a D10 task changes the line anyway: the nested ternaries in `derive.ts` `contractStatusAt` and `execution-line.ts`, the Open row's repeated figure and "close" for a Mark, tied journal cards' order. | A task that edits one of those lines fixes it and says so in its summary. |
| 155 | A whole run is one call to `full-suite.sh`; D10's browser folder `e2e/d10/` joins `test:e2e`'s folder list in `package.json`; browser workers stay at 8; B2.6 stays skipped. | T10.1. |

### 1.2 Decisions of this breakdown (to be recorded by decision 156)

- **P197. Two parts, as the user cut them** (section 1.5; question Q7). A: the four verticals and the Iron Condor with exact contracts, Plan to Replay, with the payoff calculation, the payoff chart through one expiration date, and a Closed Trade's final result. B: the PMCC and the Covered Call, with the pricing-model estimate of the PMCC's chart, then the full structural tail. The user's Part B is named Part B here, since there are two parts.
- **P198. Part A carries D10's whole durable change.** Schema 9, backup version 9 and Catalog manifest 4 land in T10.3 and T10.4: shape constraints on the Catalog's Strategy records, a Position Change's list of Expirations, and the Entry Size shortfall with nothing entered (A388). Parts B and C change no stored shape. Criteria are out of scope; the `ExplicitlyUnplanned` intent and the Planned-Leg Terms and Unplanned Exposure Deviation records are D10.5's, in its own schema change.
- **P199. All seven seeds in manifest 4; the capability list chooses what is offered.** The Plan form already offers only the Strategies in `capabilities.strategies` (`src/ui/screens/PlanForm.tsx:148`). T10.16 adds the four verticals and the Iron Condor to that list once the form handles them; T10.37 adds the PMCC and the Covered Call.
- **P200. A structure's direction is derived.** Long when the Plan's net intended entry is a debit, Short when a credit (decision 31: derive, don't ask). For every seed this gives D02's map (section 2a): the debit verticals, the PMCC and the Covered Call are Long; the credit verticals and the Iron Condor are Short.
- **P201. One direction rule** (tech debt item 14). Trade Analysis returns the Plan's direction and each condition's side once; `plan.ts` (`bullish`), `evaluate.ts` (`stopBelow`), `derive`, and the UI's `option-words.ts` (`isBullish`, `conditionDirection`) and `plan-issues.ts` read it instead of working it out (T10.5).
- **P202. A structure's value is per share of one unit.** One unit is each leg's role ratio (one contract per option role; 100 shares per contract for a Covered Call's stock). Its value is each leg's Mark times its ratio, per share (a contract's Mark is already per share), signed by the structure's direction (P200): for a Long structure the long legs less the short legs, for a Short structure the short legs less the long legs, so it is always what the structure is worth to its holder as a positive price, as a single short put's `StructureValue` condition is today (D7S). S-BCS at Marks $4.00 and $1.00 is worth $3.00; S-CC at $100.00 and $1.00 is $99.00; S-IC at $0.50, $1.20, $1.30 and $0.60 costs $1.40 to close. For every seed the sign never flips (a lower-strike or later call is always worth at least the other).
- **P203. Synchronized Marks.** A structure value needs every leg's Mark for the same session (Market Data). One Missing Mark makes it Unavailable, naming that Instrument and session; each leg's own figures that have their Mark stay (AC-CALC-002).
- **P204. One record for one expiration day** (question Q2). Several contracts expiring together are one Position Change with one Expiration member per contract; each member must settle all of its contract still open (`ExpirationMustSettleAllOpen`, per contract).
- **P205. One earlier-date read per date** (tech debt item 19). A spread's dated line reads every leg and the Underlying in one read per distinct date (T10.13).
- **P206. AC-CALC-005 covers spreads** (D9 P134, A247). The coverage index maps AC-CALC-005 to D10 but D10's acceptance list leaves it out. This breakdown adds it as partial: each leg's Implied Volatility, Share Equivalent and Mark Change Split in the Replay, with every exact figure unchanged by them (T10.14). The amendment is in section 1.3.
- **P207. Cases first reachable in D10, each with its task.** A Covered Call's stock is both held and the call's Underlying: T10.31. Realized P&L when nothing was held at the earlier close (T10P.19-D1, "D10 or D20"): still not recordable in D10, since a Trade closes when every leg is flat and no D10 fact reopens it (T10P.19's note in `evidence/D10P/structural.md`); it stays D20's. Three go to D10.5 with the hedges, since only its facts make them recordable: an unplanned hedge's Position serving no Planned Leg (A369), the held contract that differs from the planned one (T10P.14, "D10 or D20"), and an Open-form Detail whose facts are still Planned (T10P.10).
- **P208. Exercise Intent is not asked for any multi-leg shape.** `exerciseIntentApplies` already answers only for one long option role; T10.7 keeps it and adds the seven seeds to its cases. Exercising a PMCC's long call is D20's.
- **P210. An Iron Condor may hold one Underlying-price Stop on each side** (question Q9 (b)). It amends decision 107 (D7S P90, "at most one condition of each kind per role") for a Strategy whose Planned payoff falls on both sides: two Underlying-price Stops, one below and one above, beside an optional structure-value Stop; two on one side are `ConditionKindRepeated` as today. An Iron Condor's Targets stay structure-value (its gain is greatest between the short strikes, so no BRIX price is a Target). Stored conditions are already lists (`trade-record/records.ts` `stops`, `targets`), so no stored shape changes. How 1R reads two sides is question Q9.1 (A389).
- **P209. Several reads of one Instrument are one.** A363's duplicate observation requirement first happens with a Covered Call (the stock is held and is the call's Underlying). T10.31 de-duplicates `observationRequirements` by Instrument key, which also closes T10P.12's ocr finding on duplicate observations.

### 1.3 Amendments to other plan sections (made with the agreeing revision)

- D10's section (`plan/implementation-plan.md`):
  - story 3 (line 1125) moves to D10.5 without its criteria;
  - the capability lines lose "*Plans:* objective selection criteria …" (line 1130) and "*Deviations:* Planned-Leg Terms and Unplanned Exposure" (line 1132);
  - "Payoff Unavailable for mixed expirations such as PMCC" (line 1131) and "multi-expiration payoff Unavailable" (line 1138) read "the Planned payoff Unavailable and the Current payoff an Estimate for mixed expirations such as the PMCC (ADR 0007, revision 149)";
  - "objective-criteria conformance, multi-leg Deviations" leaves the operations line (line 1138);
  - durable representation (line 1141) loses "Plan selection criteria and evidence" and "the `ExplicitlyUnplanned` intent", keeps "structure-value conditions on structures", and gains "shape constraints on the Catalog's Strategy records (manifest 4), a Position Change's list of Expirations, and the Entry Size shortfall with nothing entered";
  - acceptance: AC-POS-005 (line 1146) becomes "partial (Not Entered across legs; completed by D10.5)"; AC-CALC-005 is added, "partial (spreads: each leg's Estimates). Completed by D9's single-leg rows and this." (P206).
- Earlier D-sections' "Declared scope" lines: AC-PLAN-001's (lines 352 and 651) say it is completed in D10 with exact contracts, selection criteria being out of scope; AC-POS-005's (lines 395 and 589) name D10 for Not Entered and D10.5 for Planned-Leg Terms and Unplanned Exposure, Not Verifiable being out of scope.
- A new section, **D10.5 — Unplanned hedges and the Planned-Leg Deviations**, after D10: story 3 ("mark an Execution as an unplanned hedge"); the `ExplicitlyUnplanned` and `OtherInstrument` variants; the Planned-Leg Terms and Unplanned Exposure Deviations with their own schema change; AC-POS-005 completed; AC-LIFE-003's disagreement fixture for those two kinds; the held contract that differs from the planned one (T10P.14) and the Open-form Detail whose facts are still Planned (T10P.10). Its breakdown is drafted after D10.
- The coverage index (line 1771): AC-POS-005 names D10 (partial) and D10.5; AC-CALC-005 names D10 as partial.
- Open question 4 (line 1809): Planned-Leg Terms and Unplanned Exposure are D10.5's.
- Decision 107's row (D7S P90): "amended by decision 156: an Iron Condor may hold one Underlying-price Stop on each side (P210)".
- Tech debt items 14, 16, 19 and 29: "fixed in D10 by T10.5, T10.7, T10.13 and T10.39".
- The review-queue items for D10: AC-CALC-002's partial-exit fixture, AC-CALC-003's multi-leg case, Not Entered, decision 31 for structures (line 1845, which also reads "the Current payoff an Estimate" for multiple expirations) and D5R P37, D7 queue item 2, each marked "planned in D10's breakdown" with its task; AC-LIFE-003's disagreement fixture (line 1876) marked D10.5's.
- D20's section: the held-contract-differs case is D10.5's (P207); realized P&L with nothing held at the earlier close stays D20's.

### 1.4 Working assumptions

| ID | Assumption | Task |
|---|---|---|
| A375 | `matchLegs` pairs the Plan's legs with the shape's roles in role order and returns every typed issue at once (`RoleMismatch`, `UnderlyingNotCommon`, `ExpirationsNotEqual`, `ExpirationOrder`, `StrikeOrder`, `QuantityNotInRatio`, `SharesDoNotCover`); `matchesShape` becomes "no issues". | T10.2 |
| A376 | A shape's constraints are a typed list on the stored Strategy record; a record without the list has none, so seeds 1 to 4 still compare equal under `sameShape` and a v8 Workspace migrates by adding nothing to them. | T10.2, T10.3 |
| A377 | A structure's planned unit count is each leg's planned quantity divided by its role ratio, equal for every leg; an unequal one is `QuantityNotInRatio`. | T10.2, T10.7 |
| A378 | Units entered (question Q1) are the smallest, over the Planned Legs, of the quantity entered divided by the role ratio, rounded down: an Iron Condor of 10 with the put side filled at 10 and the call side at 5 is "5 of 10". | T10.15 |
| A379 | An Underlying-price condition is accepted only when the Planned payoff exists (question Q9); its side is the side on which the payoff falls. Where the payoff falls on both sides (the Iron Condor), a Stop may be on either side, at most one per side, and a Target is not accepted (P210). A Plan with two expirations takes none. Otherwise `ConditionKindNotApplicable`, an existing code. | T10.5, T10.7 |
| A381 | One Position Change is one decision. The entry form records every leg filled together; legging in over two sessions is two Position Changes, each with its own reflection. | T10.9, T10.17 |
| A382 | Settle Later is per Trade and covers each of its contracts due that day (Daily Review's Settle Later is one entry for the Trade on the Review Date). | T10.13 |
| A383 | An Execution in another Instrument than its served Planned Leg's, and one marked as an unplanned hedge, stay `VariantNotInstalled` (`OtherInstrument`, `ExplicitlyUnplanned`) in D10; D10.5 installs them. | T10.9 |
| A384 | The Replay's main line for a structure is its value per share (P202), drawn where every leg has that session's Mark; a session missing one leg's Mark has a gap there, named in the readout. | T10.14, T10.22 |
| A385 | A sale's measure against the Plan Exit (D9.5 T95.35) uses the closing Position Change's net price per share of one unit when the Plan Exit is a structure-value condition, and the Underlying's Mark when it is an Underlying-price one. | T10.23 |
| A386 | Once a PMCC's short call has expired or been bought back, the Trade is Open with one leg; its Trade Summary is the `Legs` variant ("Long 1 Jan 21 '28 $80 Call · PMCC"). | T10.33 |
| A387 | The Plan form's legs follow the shape's roles: one row per role, its side and type fixed by the role, contract fields and the intended price per row. | T10.16 |
| A388 | Not Entered is Entry Size's "untouched-leg zero form" (Trade Analysis): an untouched leg of a Trade that ends gets `NotEntered` and an Entry Size shortfall occurrence with nothing entered, stored as today's Shortfall record. T10.3 checks that record holds a zero entered quantity and widens it if not (P198). Question Q10. | T10.3, T10.10 |
| A389 | With an Underlying-price Stop on each side (P210), each side's loss is measured on the Planned payoff at its trigger (decision 31), together with a structure-value Stop if one is set, which applies on both sides; that side's loss is the nearer of its Stops. 1R is the larger of the two sides' losses, and a side with no Stop is refused (question Q9.1, answered (a)). Ongoing Risk reads the two sides the same way. | T10.7, T10.11 |

### 1.5 Size check and the split

The task graph has 47 tasks and holds a schema change that reaches every layer (the Catalog and Trade Record modules, persistence, Trade Analysis, the coordinators and the UI). Both pass the limits (25 tasks; every layer), so it is split in two, as the user cut it (P197, question Q7).

| Part | Stories | Tasks | Ends with |
|---|---|---|---|
| **A. Spreads on one expiration** | 1, 2 (the verticals and the Iron Condor) | T10.1, T10.2, T10.3, T10.3.1, T10.3.2, T10.4, T10.5, T10.6, T10.7, T10.8, T10.9, T10.10, T10.11, T10.12, T10.13, T10.14, T10.15, T10.16, T10.17, T10.18, T10.19, T10.20, T10.21, T10.22, T10.23, T10.24, T10.25, T10.26, T10.27, T10.28, T10.29 (31) | A light gate: the cumulative suites and a browser critic. |
| **B. Two expirations, and stock with a call** | 1, 2 (the PMCC and the Covered Call) | T10.30, T10.30.1, T10.31, T10.32, T10.33, T10.34, T10.35, T10.36, T10.37, T10.38, T10.39, T10.40, T10.41, T10.42, T10.43, T10.44 (16) | The full gate: fixtures frozen, capacity, benchmark, critic. |

**Why these seams.**
- After A, the four verticals and the Iron Condor work end to end: planned with exact contracts, entered in one order or legged in, marked, managed by structure-value or (verticals only) Underlying-price conditions, closed, or settled when every leg expires together, and replayed. Their payoff chart is right through the expiration date, and a Closed Trade's drawer shows its final result (T10.25, for every Trade, single-leg ones too). A has the hard shared work: shapes, the payoff of a structure and the figures read from it (Worst case, Max reward, an Underlying-price 1R), several members per Position Change, several contracts due at once, the screens. No figure in A is projected forward with a pricing model; the Replay's per-leg Estimates (T10.14) read a volatility back from a recorded Mark, as D9's do today.
- B adds what only two Strategies have: legs that expire on different dates (the PMCC: its payoff chart estimated with the pricing model, one contract due while the other stays open, a Review that knows which contract expires) and stock held beside its own call (the Covered Call: one Instrument both held and the Underlying). Then the structural tail.

**What A leaves unfinished, and why that is acceptable before a release for real use.**
- The PMCC and the Covered Call are not offered on the Plan form. A fill in another contract than its leg's, or a fill marked as an unplanned hedge, is refused as not installed, as today (D10.5).
- Nothing recorded in this state is wrong or lost, and nothing recorded in it changes meaning later: the stored shape is final from T10.3 (P198).

**An exception to the light first gate**, as D11's Part A had (T11.6.1, T11.6.2). Two checks in every suite run key on `SCHEMA_VERSION`: `verify:fixtures` wants `workspace-v<SCHEMA_VERSION>` (decision 112) and `verify:capacity` fails at a new schema until the basis is re-measured. So straight after T10.3 moves the schema to 9, T10.3.1 re-measures the capacity basis and T10.3.2 freezes `workspace-v9` and `backup-v9` from the commands that exist then (single-leg Trades). The structures are frozen once more in B's tail as `workspace-v9-structures` and `backup-v9-structures` (T10.40), as D11 froze a second fixture at one schema. The benchmark runs only at the final gate.

**Rejected.**
- One breakdown with a checkpoint critic: 47 tasks before any gate.
- A separate part for the one-date payoff chart (the user's first re-cut): its only new code is the final result, and its gate would cost a full run and a critic for two screen tasks. Folded into A (Q7).
- Parts by Strategy and by rule (verticals and the Iron Condor; then the PMCC and the Covered Call; then Plans by rules, hedges and the Deviations): the first draft, before the user's re-cut and scope decisions.
- Schema 9 growing in each part: two migrations and two fixture freezes at one version number, or two schema versions in one deliverable. Landing the whole stored shape first costs nothing later parts need.

### 1.6 Lookups (drafting guide)

The full outputs, with every command, are in `evidence/D10/drafting-lookups/`: `A-names.md`, `B-shapes.md`, `C-checks.md`, `D-reads.md`, `E-texts.md`. All were taken at `de5a6138`; line numbers below are that tree's.

**Names.**

| Lookup (hits) | What happens to each hit |
|---|---|
| `settlement[0]` (9) | `daily-review.ts:972` T10.13. `TradeList.tsx:380` T10.19. `ReviewCard.tsx:268`, `ExpirationForm.tsx:130`, `ExpirationForm.tsx:161` T10.21. `rail/pnl.props.ts:55`, `rail/needs-you.props.ts:79`, `drawers/position.props.ts:26`, `drawers/plan-risk.props.ts:83` T10.18. (The handoff counted eight sites at the prefactor's tag; `ExpirationForm.tsx` has two.) |
| One Instrument or one Planned Leg picked (58) | **Stay** (lookups by Instrument key, right for any number of legs): `today.props.ts:88`, `marks-grid.ts:86`, `MarksStep.tsx:368`, `MarksStep.tsx:401`, `MarksStep.tsx:537`, `MarksGrid.tsx:119`, `MarksGrid.tsx:139`, `MarksGrid.tsx:161`, `trade-detail/words.ts:40`, `dated-line.ts:24`, `trade-views.ts:541`, `trade-views.ts:602`, `trade-views.ts:609`. **Change:** `plan.ts:241`, `plan.ts:242`, `plan.ts:245`, `plan.ts:273`, `plan.ts:328` T10.7; `trade-summary.ts:58`, `:60`, `:61`, `:64`, `:67` T10.8; `derive.ts:753` T10.10 (Option Disposition Timing's anchor, D7 queue item 2); `derive.ts:915` T10.10; `evaluate.ts:360`, `attention.ts:88`, `attention.ts:94` T10.11; `replay-strip.ts:15` T10.5; `rail/needs-you.props.ts:87`, `trade-detail/words.ts:25`, `trade-detail/words.ts:44` T10.18; `PositionChangeReceipt.tsx:60` T10.17; `closed-card.ts:14`, `closed-card.ts:37`, `PlanBox.tsx:16` T10.20; `ExpirationReceipt.tsx:34` T10.21; `session-words.props.ts:50`, `:72`, `since-line.props.ts:25`, `:42`, `:46`, `readout.props.ts:147`, `:171`, `:173`, `plot.props.ts:20`, `:21`, `:47`, `:55`, `action-words.ts:15`, `:34`, `:35`, `:45` T10.22; `ActionForm.tsx:355`, `PlanCheck.tsx:53`, `ExitReceipt.tsx:71`, `sale-measure.ts:55`, `sale-measure.ts:65` T10.23. |
| `plannedLegOf`, `heldInstrumentOf`, `heldEntryOf` (27) | The three helpers go in T10.18; each reader (`needs-you`, `pnl`, `conditions`, `identity`, `plan-risk`, `today` props, `PositionChangeFormBody.tsx:29`, `:314`) reads the view's list in the same task. `derive.ts:958`, `:989`, `:1210`, `:1225` are Trade Analysis's own and stay. |
| `expiresOnReviewDate` (16) | T10.36 makes it per contract: `daily-review.ts:705`, `types.ts:78`, `MarksStep.tsx:460`, `:461`, `:660`, `review-attention.ts:15`, `:30`, `mark-slip.ts:51`, `:52`, `:60` and their tests. |
| `storedQuantity`, `plannedTotalOf` (6) | Both go (prefactor review): `plannedTotalOf` in T10.15, `storedQuantity` and its reader `plan-risk.props.ts:158` in T10.18. |
| The direction rule's copies (36) | T10.5: `plan.ts:287`, `:289`, `:291`; `evaluate.ts:418`, `:423`; `option-words.ts:23`, `:27`, `:31`; `plan-issues.ts:24`, `:27`, `:46`, `:50`, `:56`; and the readers in `conditions.props.ts`, `session-words.props.ts`, `readout.props.ts`, `plan-risk.props.ts`, `today.props.ts`, `PlanCheck.tsx`, `now-box.props.ts`, `PlanForm.tsx` (lines in `A-names.md`). |
| Strategy shape functions (55) | `matchesShape` becomes "`matchLegs` finds no issue" in T10.2; `sameShape` compares constraints too; `section.ts:143` (`PlanShapeMismatch`) reads `matchLegs` in T10.2; `exerciseIntentApplies` stays (P208). |
| `tradeSummaryOf` and its variants (5) | T10.8 adds `Structure`; T10.33 adds `Legs`. |
| Uninstalled Position Change variants (24) | `MixedActions` and `MixedMembers` installed in T10.9; `OtherInstrument` and `ExplicitlyUnplanned` stay (D10.5's); `MultipleTrades` stays (D10 adds no cross-Trade change). The one screen text (`PriceDataView.tsx:78`) is the provider's and stays. |
| Catalog manifest and installed Strategies (118) | T10.4: the manifest constant, its seeds and the `strategies` capability list; tests that pin the current manifest version move to 4, those pinning an earlier one (migration and Restore of a v3 Catalog) stay. |
| `SCHEMA_VERSION` (87) | T10.3, as D11's T11.6 did: the constant, the migration chain, Restore's range, and every test pinning the current version; tests of earlier versions stay. |
| One Expiration member (14) | T10.12: `record-position-change.ts:417`, `:435`, `:454`, `:495`, `PositionChangeChange.expiration` in `trade-record/records.ts`, the receipt. |
| `observationRequirements` (12) | T10.31 de-duplicates; every reader stays. |
| Second pass over `tools`, `src`, `e2e`, `tests` and `.claude` for each removed or repurposed name (`plannedLegOf`, `heldInstrumentOf`, `heldEntryOf`, `storedQuantity`, `plannedTotalOf`, `isBullish`, `conditionDirection`, `matchesShape`, `expiresOnReviewDate`, `PositionChangeChange`) | No hit outside `src/`. No test names the first eight; `expiresOnReviewDate` is in `MarksStep.test.tsx`, `review-attention.test.ts`, `day.test.ts` and `mark-slip.test.ts` (T10.36); `PositionChangeChange` in `trade-record.ts`, `records.ts`, `index.ts` and four Trade Record tests (T10.12). |

**Shapes.** No fixture holds an Execution intent other than `ServesPlannedLeg`, a Deviation other than Entry Size, or a Trade Summary (expected views carry none) (`B-shapes.md`). Ten `dump.json` fixtures hold Strategy shapes with `roles` only; they stay as frozen, and T10.3's migration test reads each (A376). `verify-fixtures.ts` checks provider content only (`:60`, `:65`) and gains the structure checks in T10.40. Restore's strict schemas (`trade-record/restore.ts:66`, `:79`, `:82`, `:85`, `:137`) widen in T10.3. `section.ts:119`, `:129`, `:143`, `:160` read members and shapes and are checked in T10.2 and T10.12.

**Checks.** No new source check is planned: the `.legs` lint rule (`eslint.config.js`) already keeps the Legs inside Trade Analysis, and every D10 read of the Plan's legs is in Trade Analysis or Trade Record. `C-checks.md` lists the suite checks that key on the schema (`verify:fixtures`, `verify:capacity`; section 1.5's exception) and the scripts T10.1 maps.

**Reads.** 44 files pin request counts (`D-reads.md`). Every pin stays: a single-leg Trade's reads don't change, the Strategy label the Review card needs is already resolved with the card's labels (`daily-review.ts:827`), and Trade Views already resolves it (`trade-views.ts:268`). New pins: T10.13 (a spread's dated line, one read per date) and T10.31 (a Covered Call asks one observation for its stock).

**Texts.** W111's text is quoted only in `MarksStep.test.tsx:334`, `:336`, `:341`; T10.36 changes those. The Open list's Entry cell (`TradeList.tsx:190`, `:312`) is quoted with a negative quantity by no test; T10.19 adds the first. 60 test files quote "Settlement Due" for one contract; they all stay, since one due contract keeps today's words (W189 is for two or more). The expiration block's "Record expiration" (`ReviewSettlement.tsx:166`, `:209`) stays.

### 1.7 Words

Proposed, each to be approved by the user with the breakdown. Existing words are kept wherever they fit (Keep existing figure wording); a figure appears once on a screen.

| ID | Where | Text | Task | Question |
|---|---|---|---|---|
| W188 | Trade Detail's Payoff drawer: the note above an estimated chart, and the Planned view; the Now box's Max reward row | "Estimated: the Jan 21 '28 $80 Call's value on Dec 18 comes from a pricing model, at the 30.0% volatility implied from its Mark."; "No planned payoff chart: the legs expire on different dates."; "Estimated in the payoff chart"; "until you record what happened to the Dec 18 $110 Call" | T10.34 | Q5, Q5.1 |
| W189 | Open list badge, Trade Detail rail heading, for two or more due contracts | "Settlement Due · Fri Dec 18 · 4 contracts" | T10.18, T10.19 | Q2 |
| W190 | The Review card's expiration block heading, two or more contracts (W136 for one) | "Expired Fri Dec 18 · 4 contracts · no Action needed" | T10.21 | Q2 |
| W191 | The block, one line per contract (W137's words, per contract) | "$90 Put: BRIX $96.00, $6.00 out of the money, worth $0.00" | T10.21 | Q2 |
| W192 | Plan form, an Underlying-price field this Strategy can't take (an Iron Condor's Target, a PMCC's Stop and Target) | "Set by the spread's value for this Strategy." | T10.16, T10.33 | Q9 |
| W206 | Plan form, an Iron Condor's two Underlying-price Stop fields (today's field label, one per side) | "Stop (BRIX at or below)"; "Stop (BRIX at or above)" | T10.16 | Q9 |
| W207 | Plan form, an Iron Condor with an Underlying-price Stop on one side only and no spread-value Stop | "Add a Stop for a rise in BRIX, or a Stop on the spread's value." (the side named as it applies) | T10.16 | Q9.1 |
| W193 | Plan form, one row per role | "Buy Call", "Sell Call", "Buy Put", "Sell Put", "Buy shares" | T10.16 | — |
| W194 | Entry form, under the legs | "Net debit $3.00 a share · $300" / "Net credit $1.40 a share · $140" | T10.17 | — |
| W195 | Any spread figure missing one leg's Mark | "Needs the $110 Call's Mark for Fri Dec 11." | T10.18, T10.20 | — |
| W196 | The Replay's main line and readout, for a structure | "Spread value" | T10.22 | Q3 |
| W203 | The Replay of a spread, its switch and the Legs view's line (Q3, answered) | "Show: Spread | Legs"; "Each leg's Mark; BRIX below. The Stop and Target are on the spread's value, so they aren't drawn here." | T10.22 | Q3 |
| W204 | Trade Detail's Payoff drawer, a Closed Trade: the flat line's label, the legend, one line per leg | "Final P&L +$350"; "Final P&L, the same at any BRIX price"; "$100 Call: +$400 realized" | T10.25 | — |
| W197 | Trade Detail and the Review card (Q6 (b)), one line per Instrument whose price a figure uses; the role is "held" for anything held (a Covered Call's BRIX too) and "underlying" for an Underlying not held | "Dec 18 $110 Call · held · Mark $1.20 · Fri Dec 11 · fetched"; "BRIX · underlying · Mark $104.00 · Fri Dec 11 · fetched" | T10.35 | Q6 |
| W205 | Trade Detail's Plan and risk drawer, a Planned Leg never filled when the Trade ends | "Not entered" | T10.18 | Q10 |

W198, W199, W200, W201 and W202 were the criteria, hedge and Deviation words of the first draft; they are not reused. The hedge and Deviation words return with D10.5.

### 1.8 Reference Trades

Every case uses one of these, or a single-leg Trade the app records today. BRIX is a made-up stock at $100.00 on Mon Dec 7 2026; Dec 18 2026 is the third Friday. "Recordable from" is the task after which the facade records it (decision 149); screens follow in the UI tasks.

| Name | Strategy | Legs and intended prices | Net entry | Stop · Target | 1R · reward | Recordable from |
|---|---|---|---|---|---|---|
| S-BCS | Vertical Call Debit Spread | Buy 1 Dec 18 $100 Call at $4.00; Sell 1 Dec 18 $110 Call at $1.00 | Debit $3.00 ($300) | Spread value $1.50 · spread value $6.00 | $150 · $300 | T10.9 |
| S-BCS-U | The same, Underlying-price conditions | As S-BCS | Debit $3.00 | BRIX at or below $97 · BRIX at or above $108 | $300 · $500 (at expiration, decision 31) | T10.9 |
| S-PCS | Vertical Put Credit Spread | Sell 2 Dec 18 $95 Put at $2.00; Buy 2 Dec 18 $90 Put at $0.80 | Credit $1.20 ($240) | BRIX at or below $93 · spread value $0.30 | $160 · $180 | T10.9 |
| S-IC | Iron Condor | Buy 1 Dec 18 $85 Put at $0.50; Sell 1 $90 Put at $1.20; Sell 1 $110 Call at $1.30; Buy 1 $115 Call at $0.60 | Credit $1.40 ($140) | Spread value $2.80 · spread value $0.40 | $140 · $100 | T10.9 |
| S-IC-U | The same, BRIX-price Stops (P210) | As S-IC | Credit $1.40 | BRIX at or below $87 and BRIX at or above $113 · spread value $0.40 | $160 (−$160 at either Stop on the Planned payoff) · $100 | T10.9 |
| S-PMCC | PMCC | Buy 1 Jan 21 '28 $80 Call at $25.00; Sell 1 Dec 18 $110 Call at $1.00 | Debit $24.00 ($2,400) | Spread value $19.00 · spread value $29.00 | $500 · $500 | T10.30 |
| S-CC | Covered Call | Buy 100 BRIX at $100.00; Sell 1 Dec 18 $110 Call at $1.00 | $99.00 a share ($9,900) | BRIX at or below $95 · BRIX at or above $110 | $400 · $1,100 | T10.31 |
| S-NE | S-IC, put side entered and bought back, call side never entered | As S-IC | — | As S-IC | As S-IC | T10.9 (Not Entered derived from T10.10) |

S-TERMS (a fill in another contract) and S-HEDGE (an unplanned hedge) move to D10.5's breakdown.

Marks used by the cases: S-BCS's legs on Fri Dec 11 at $5.50 and $1.20 (spread $4.30), on Mon Dec 14 at $2.00 and $0.60 (spread $1.40, Stop crossed); BRIX on Fri Dec 18 at $96.00 (S-IC's four contracts all expire out of the money; S-PMCC's short call expires worthless and its long call stays).

---

## 2. Boundaries

D10 does not:
- record exercise, assignment or a Roll (D20 and later); an in-the-money expiration keeps D9.5's "record later" (Settle Later);
- record one Position Change across two Trades (`MultipleTrades` stays uninstalled);
- plan a leg by selection criteria (out of the product, decision 156);
- record an unplanned hedge or a fill in another contract than its leg's, or derive the Planned-Leg Terms and Unplanned Exposure Deviations (D10.5);
- seed any Strategy beyond the seven in the Reference Catalog (no calendar, butterfly or ratio spread);
- change the pricing provider, Provisional Prices or the Marks precedence (D11);
- add Journal forms, or Performance Analysis by Strategy;
- add a previous-release harness task, an upgrade case from the previous release or a critic update flow, and no gate runs `npm run test:e2e:release-history` (decision 76).

## 3. Reading

Each task's subagent reads what `.claude/docs/implementing.md` names: `plan/spec-reading/D10.md` (regenerated from the retagged spec map, decision 45), this breakdown's sections 1, 2 and its own task, the reference Trades (section 1.8), and the files its task names. The spec map gained D10 in the late column for the acceptance rows D10 keeps passing (AC-POS-001, AC-SET-003, AC-POS-004, AC-SET-005, AC-REV-002, AC-REV-003, AC-REV-005, AC-REV-006, AC-MARK-003, AC-MARK-004, AC-MARK-006, AC-MARK-007, AC-CALC-001, AC-CALC-005, AC-LIFE-001, AC-LIFE-003), Daily Review's settlement, Marks and card sections, the Journal's Position Change Reflection, Market Data's synchronized Marks, the overview's Strategy scope, the Catalog's seeds, the staged evaluation, `queryRecords`, `browseTrades` and `applyPreparedRestore`.

## 4. Task graph

Levels are decision 122's: Full, Standard, Light. "Outside `src/ui/`" says whether the task changes code a screen does not own. The numbers are the run order; each part's tasks run one at a time (section 9). A Q in the last column names the question in section 11 whose answer shapes the task; the task is drafted to the recommended answer.

### Part A. Spreads on one expiration (the verticals and the Iron Condor)

| Task | What | Level | Outside `src/ui/` | Blocked by | Question |
|---|---|---|---|---|---|
| T10.1 | Tooling: `status.sh`, `tdd.sh` and `full-suite.sh` map D10; `e2e/d10/` joins `test:e2e` | Light | yes (scripts) | — | — |
| T10.2 | Strategy shapes with constraints; `matchLegs` with typed issues | Full | yes | — | — |
| T10.3 | Schema 9 and backup version 9: shape constraints, a list of Expirations, the shortfall with nothing entered | Full | yes | T10.2 | Q10 |
| T10.3.1 | Capacity basis re-measured at schema 9 | Standard | yes (`tools/`) | T10.3 | — |
| T10.3.2 | Fixtures frozen for schema 9 (single-leg content) | Full | yes (`tests/`, `tools/`) | T10.3.1 | — |
| T10.4 | Catalog manifest 4: the seven seeds, delivered to an existing Workspace | Full | yes | T10.3 | — |
| T10.5 | One direction rule: the Plan's direction and each condition's side | Full | yes, and screens | T10.2 | Q9 |
| T10.6 | Expiration payoff of a co-expiring structure | Full | yes | — | — |
| T10.7 | Multi-leg `assessPlan`: legs, 1R, worst case and maximum, conditions by shape | Full | yes | T10.2, T10.5, T10.6 | Q9 |
| T10.8 | Trade Summary's `Structure` variant | Standard | yes | T10.7 | — |
| T10.9 | `recordPositionChange`: several legs bought and sold in one Position Change | Full | yes | T10.7 | — |
| T10.10 | `derive`: each Planned Leg's fulfillment and Entry Size across legs | Full | yes | T10.9 | Q10 |
| T10.11 | `evaluate`: a structure's value, its conditions, risk and reward | Full | yes | T10.10 | — |
| T10.12 | Several contracts expire in one Position Change | Full | yes | T10.10 | Q2 |
| T10.13 | Daily Review: several due contracts, Settle Later for all, the dated line in one read per date | Full | yes | T10.11, T10.12 | Q2 |
| T10.14 | The replay of a structure: its value per session, each leg's Estimates | Full | yes | T10.11 | Q3 |
| T10.15 | Trade Views: units entered, the `Structure` summary with its label, the due list | Full | yes | T10.8, T10.11, T10.12 | Q1, Q2 |
| T10.16 | The Plan form for a spread | Full | no | T10.4, T10.7 | Q9 |
| T10.17 | The entry and exit form for several legs | Full | no | T10.9, T10.16 | — |
| T10.18 | Trade Detail for a spread | Full | no | T10.15 | Q1, Q2, Q10 |
| T10.19 | The Open and Closed lists for a spread | Standard | no | T10.15 | Q1, Q2 |
| T10.20 | The Review card and Marks step for a spread | Full | no | T10.13, T10.15 | — |
| T10.21 | The expiration block for several contracts | Full | no | T10.13, T10.20 | Q2 |
| T10.22 | The Replay for a spread | Full | no | T10.14 | Q3 |
| T10.23 | An exit of a spread: the Plan check, the Action form, the sale's measure | Full | yes, and screens | T10.17, T10.20 | Q3 |
| T10.24 | The Payoff drawer for a spread, through its expiration date | Standard | no | T10.18 | — |
| T10.25 | The Payoff drawer shows a Closed Trade's final result | Standard | no | T10.24 | — |
| T10.26 | Capability variants and routes, Part A | Standard | yes | T10.4, T10.9, T10.12 | — |
| T10.27 | Integration suite, Part A | Standard | yes (`tests/`) | T10.26 | — |
| T10.28 | Browser suite, Part A, at desktop and 375 wide | Standard | no (`e2e/`) | T10.16, T10.17, T10.18, T10.19, T10.20, T10.21, T10.22, T10.23, T10.24, T10.25, T10.26 | — |
| T10.29 | Part A gate (light) | Gate | — | T10.27, T10.28 | — |

### Part B. Two expirations, and stock with a call (the PMCC and the Covered Call)

| Task | What | Level | Outside `src/ui/` | Blocked by | Question |
|---|---|---|---|---|---|
| T10.30 | `assessPlan` and payoff for the PMCC and the Covered Call | Full | yes | T10.29 | Q9 |
| T10.30.1 | Estimated Current payoff while legs expire on different dates | Full | yes | T10.30 | Q5 |
| T10.31 | Stock held beside its own call: Watched both ways, one observation | Full | yes | T10.30 | — |
| T10.32 | A PMCC's short call expires; the Trade stays open | Full | yes | T10.30 | Q2 |
| T10.33 | Trade Summary: two expirations, shares with a call, and the `Legs` variant | Standard | yes | T10.30 | — |
| T10.34 | A PMCC's payoff chart: an estimate while the legs expire on different dates | Full | no | T10.30.1 | Q5 |
| T10.35 | Each Instrument's price line on Trade Detail and the Review card | Standard | no | T10.31 | Q6 |
| T10.36 | Expiration per contract in the Review: the Marks grid and the slip check | Full | yes, and screens | T10.32 | Q4 |
| T10.37 | The Plan form, entry form and Trade Detail for a PMCC and a Covered Call | Full | no | T10.31, T10.32, T10.33 | — |
| T10.38 | Capability variants and routes, Part B | Standard | yes | T10.30, T10.31, T10.32 | — |
| T10.39 | Accessible names read from the accessibility tree (tech debt item 29) | Standard | no (`e2e/`) | T10.37 | — |
| T10.40 | Fixtures frozen with structures (`workspace-v9-structures`, `backup-v9-structures`) | Full | yes (`tests/`, `tools/`) | T10.38 | — |
| T10.41 | Benchmark generator and capacity with structures | Standard | yes (`tools/`) | T10.40 | — |
| T10.42 | Integration suite, Part B | Standard | yes (`tests/`) | T10.38, T10.40 | — |
| T10.43 | Browser suite, Part B, at desktop and 375 wide | Standard | no (`e2e/`) | T10.34, T10.35, T10.36, T10.37, T10.38, T10.39 | — |
| T10.44 | Final gate | Gate | — | T10.40, T10.41, T10.42, T10.43 | — |

## 5. Behavioral tasks

Each task lists its files and its cases in run order, each case new behaviour the earlier ones don't already need (drafting guide). A screen task names the field behind each figure it shows and its screen states (drafting guide): a save in progress, a read-only Workspace, a failed re-read, after a closing sale, the hour before and after the close. Every screen task's browser case calls `expectFocusOnNamed` after each press and `expectSignedFiguresWhole` at 320 wide where a signed figure shows.

### Part A

### T10.2 — Strategy shapes with constraints; `matchLegs` with typed issues (Full)

Files: `src/domain/strategy/index.ts` (`StrategyShape`, `matchesShape`, `sameShape`), new `match-legs.ts` and its test; `src/modules/trade-record/section.ts:143`; the readers in `A-names.md` "Strategy shape functions". A375, A376, A377.
1. it should give a shape an optional list of constraints: common Underlying, equal expirations, an expiration order between two roles, a strike order over roles, shares covering contracts
2. it should match S-BCS's legs to the Vertical Call Debit Spread's roles with no issue
3. it should return `RoleMismatch` for a leg whose side or type differs from its role, naming the role
4. it should return `UnderlyingNotCommon` when two legs name different Underlyings
5. it should return `ExpirationsNotEqual` for S-IC with one leg a week later
6. it should return `StrikeOrder` for S-BCS with its strikes swapped, and for S-IC with its call strikes below its put strikes
7. it should return `QuantityNotInRatio` for S-IC with one leg of 2
8. it should return every issue at once, in role order
9. it should treat a shape with no constraints as before: seeds 1 to 4 match exactly as `matchesShape` did
10. it should compare constraints in `sameShape`, so a PMCC shape and the Vertical Call Debit Spread's differ though their roles are equal
11. it should give `PlanShapeMismatch` in the Trade Record section check from `matchLegs`'s issues

### T10.5 — One direction rule (Full)

Files: `src/domain/trade-analysis/plan.ts:287`, `:289`, `:291`, `evaluate.ts:418`, `:423`, new `direction.ts` and its test, `index.ts`; `src/coordinators/daily-review/replay-strip.ts:15`; `src/ui/screens/option-words.ts:23`, `:27`, `:31`, `plan-issues.ts`, and the readers listed in section 1.6 (the direction rule's copies). P201, A379. Question Q9.
1. it should give a Long Stock or Long Call Plan the direction Long and a Long Put Plan Short exposure to the Underlying (each as today's `bullish`)
2. it should give a structure the direction of its net intended entry: S-BCS Long, S-PCS and S-IC Short (P200)
3. it should give each Underlying-price condition its side from the Planned payoff: S-BCS-U's Stop below, Target above; S-PCS's Stop below
4. it should give each structure-value condition its side from the direction: S-BCS's Stop below its entry, S-IC's Stop above
5. it should give each of S-IC-U's Underlying-price Stops its own side from the payoff, $87 below and $113 above (the payoff falls on both sides), and give a BRIX-price Target on S-IC `ConditionKindNotApplicable` (P210)
6. it should be the only rule: `assessPlan`, `evaluate`, `derive` and the replay strip read it, and the copies in `plan.ts`, `evaluate.ts`, `option-words.ts` and `plan-issues.ts` are gone with their tests
7. it should leave every single-leg screen's words as they are (the existing screen tests pass unchanged)

### T10.6 — Expiration payoff of a co-expiring structure (Full)

Files: `src/domain/trade-analysis/payoff.ts` (`expirationPayoff`, `currentExpirationView`, `expirationValueAt`), their tests.
1. it should give S-BCS's Planned payoff: −$300 at or below $100, zero at $103, +$700 at or above $110
2. it should give S-IC's: −$360 below $85 and above $115, +$140 from $90 to $110, zero at $88.60 and $111.40
3. it should give the zero crossings, signed extrema and attainment ranges of each (AC-CALC-004)
4. it should give a Planned payoff Unavailable (`MultipleExpirations`) for legs with two expiration dates (ADR 0007); the Current one is T10.30.1's
5. it should be Not Applicable for a stock-only Trade, as today
6. it should give the Current payoff of what is still held, with the realized offset: S-BCS after selling the $110 Call back alone
7. it should be Not Applicable when nothing is held (flat), as today

### T10.7 — Multi-leg `assessPlan` (Full)

Files: `src/domain/trade-analysis/plan.ts` (`:241`, `:242`, `:245`, `:273`, `:328`; `boundary`, `frozenBaseline`, `measurementOf`, `headlineBasisOf`), `plan-option.test.ts`, new `plan-structure.test.ts`. Tech debt item 16 (the Long Stock fallback). P208, A377, A379. Question Q9.
1. it should accept S-BCS with 1R $150 and reward $300 from its structure-value Stop and Target
2. it should accept S-BCS-U with 1R $300 and reward $500, each measured on the Planned payoff at expiration (decision 31)
3. it should accept S-PCS with 1R $160 from its Underlying-price Stop and reward $180 from its structure-value Target
4. it should accept S-IC with 1R $140 and reward $100
5. it should give each Plan's Worst case and Max reward from the Planned payoff: S-BCS −$300 and +$700, S-IC −$360 and +$140
6. it should accept S-IC-U with 1R $160 from its two BRIX Stops (−$160 at $87 and at $113 on the Planned payoff) and reward $100 (P210); give 1R $260 when the upper Stop is $114 instead, the larger side's loss (A389, Q9.1); reject two BRIX Stops on one side (`ConditionKindRepeated`), a BRIX Target (`ConditionKindNotApplicable`), and one BRIX Stop alone with no spread-value Stop, naming the side with no Stop (Q9.1)
7. it should reject a Plan whose legs don't match its Strategy with each `matchLegs` issue, and accept no fallback to Long Stock (tech debt item 16)
8. it should reject a structure-value Stop on the wrong side of the net entry (`StopTargetOrder`), and one giving no positive risk (`NoPositiveRisk`)
9. it should reject a leg with a missing contract (`MissingInstrument`) or an expired one (`ContractAlreadyExpired`), naming the leg
10. it should ask no Exercise Intent for any of the seven shapes (P208)
11. it should return each leg's evidence requirement as "exact contract" (none to retain)
12. it should keep every single-leg Plan's result as today (`plan-option.test.ts` unchanged)

### T10.8 — Trade Summary's `Structure` variant (Standard)

Files: `src/domain/trade-analysis/trade-summary.ts:58`, `:60`, `:61`, `:64`, `:67`, its test; `src/ui/format.ts` (the summary's text). D02 section 2a.
1. it should give a Planned S-IC the `Structure` "Short 1 Dec 18 $85/$90/$110/$115 Iron Condor", strikes ascending, with the label it is given
2. it should give S-BCS "Long 1 Dec 18 $100/$110 Vertical Call Debit Spread"
3. it should give the units entered while Entering and the units held once Open (A378)
4. it should keep the Stock and Option variants for single-leg Trades

### T10.9 — `recordPositionChange`: several legs in one Position Change (Full)

Files: `src/coordinators/trade-workflows/record-position-change.ts` (`uninstalledVariants` 219-230, `attemptPositionChange`), its tests; `src/modules/trade-record/records.ts`. AC-POS-002. A381, A383.
1. it should record S-BCS's two fills, a Buy and a Sell, as one Position Change with one reflection (`MixedActions` installed)
2. it should keep the members' submitted order and give each Execution its own identity on the Trade
3. it should record S-IC's four fills in one Position Change
4. it should record S-IC legged in: the put side Monday, the call side Tuesday, two Position Changes with a reflection each
5. it should still refuse a fill in another contract than its leg's as `VariantNotInstalled` (`OtherInstrument`), as today (D10.5 installs it)
6. it should refuse a fill naming no Planned Leg of this Trade with a typed issue, writing nothing
7. it should refuse a Position Change that mixes a fill and an expiration as today (`MixedMembers` stays refused for that mix)
8. it should close S-BCS in one Position Change selling the $100 Call and buying back the $110 Call

### T10.10 — `derive`: each Planned Leg's fulfillment and Entry Size (Full)

Files: `src/domain/trade-analysis/derive.ts` (`:915`, fulfillment, entry resolution, `optionDispositionTimingOf` `:751`-`:753`), its tests. A388; D7 queue item 2.
1. it should give each of S-IC's legs `Unfilled` before any fill
2. it should give the put legs `FilledAsPlanned` and the call legs `Unfilled` after the put side alone
3. it should give a leg filled at 1 of 2 `PartiallyFilled` (S-PCS)
4. it should give Entry Size excess on the leg that exceeds its planned quantity, one occurrence for that leg
5. it should resolve the entry when every leg is filled, or at the first closing fill of any leg
6. it should give Entry Size shortfall at resolution for a leg below its plan
7. it should link each Instrument Position to the Planned Leg it serves (`plannedLegIds`)
8. it should give the Trade Open once any leg is held and Closed when no leg is
9. it should give S-NE's untouched call legs `NotEntered` when the Trade closes, each with an Entry Size shortfall occurrence with nothing entered (A388)
10. it should give Option Disposition Timing over every option Position, not only the first Position

### T10.11 — `evaluate`: a structure's value, conditions, risk and reward (Full)

Files: `src/domain/trade-analysis/evaluate.ts` (`:360`, conditions, headline), `src/coordinators/valuation/attention.ts:88`, `:94`, their tests. AC-CALC-002, AC-CALC-003 (partial). P202, P203.
1. it should value S-BCS at Fri Dec 11's Marks ($5.50, $1.20) at $4.30 a share, P&L +$130
2. it should show S-BCS's structure-value Target not reached and Stop not crossed on Dec 11, and the Stop crossed on Mon Dec 14 (spread $1.40)
3. it should give S-PCS's Underlying-price Stop from BRIX's Mark and its structure-value Target from both legs, each condition on its own (independent OR)
4. it should give one crossed Stop and one reached Target together on one date, each with its own status, and Overrun on the crossed Stop (AC-CALC-003, multi-leg case)
5. it should give Ongoing Risk and Incremental Reward from what is still held
6. it should make the spread's value Unavailable when one leg's Mark is Missing, naming that contract and date, and keep each leg's own figures that have a Mark (AC-CALC-002)
7. it should keep realized-to-date P&L a Value after a partial exit while a remaining leg's Mark is Missing (AC-CALC-002's fixture)
8. it should never put a fill price, a zero or an older Mark in place of a Missing leg Mark
9. it should give the attention inputs from every held Instrument, not the first one
10. it should give the value at expiration at the Underlying's Mark (`expirationValueAtUnderlyingClose`) from every held contract: S-IC +$140 at BRIX $96.00 and +$40 at $89.00 (the Payoff drawer's marker, T10.24)
11. it should give each of S-IC-U's BRIX Stops its own status: with BRIX's Mark at $113.50, the upper Stop crossed and the lower not, and Ongoing Risk read from both sides (A389)

### T10.12 — Several contracts expire in one Position Change (Full)

Files: `record-position-change.ts` (`:417`, `:435`, `:454`, `:495`; `expirationIssues`, `finishedInTheMoney`), `src/modules/trade-record/records.ts` (`PositionChangeChange.expiration` becomes a list), `src/domain/trade-analysis/expiration-standing.ts`, their tests. P204. Question Q2.
1. it should record S-IC's four contracts expiring on Fri Dec 18 as one Position Change with four Expiration members
2. it should refuse it when one contract is left out (`ExpirationMustSettleAllOpen`, naming that contract)
3. it should give each contract its own standing: where BRIX finished against its strike, and what it is worth
4. it should ask for an Expiration Reason when any one contract finished in the money, naming it
5. it should close the Trade with its Terminal Disposition listing each contract's expiration
6. it should keep one contract's expiration exactly as today

### T10.13 — Daily Review: several due contracts, Settle Later for all, one read per date (Full)

Files: `src/coordinators/daily-review/daily-review.ts` (`:972` and the settlement list), `types.ts`, `src/coordinators/valuation/dated-line.ts`, their tests; new pins in `tests/integration/d10/query-count.test.ts`. Tech debt item 19. P205, A382. Question Q2.
1. it should report S-IC as Settlement Due on Dec 18 with all four contracts in its due list, each with its standing
2. it should owe no Action for it, as for one contract
3. it should save one Settle Later for the Trade covering its four contracts (A382)
4. it should report it `CompleteWithSettlementToRecord` once everything else is resolved
5. it should read S-BCS's dated line (both contracts and BRIX) in one read for that date
6. it should read the dated lines of an Open list with S-BCS and S-IC on one date in one read

### T10.14 — The replay of a structure (Full)

Files: `src/domain/trade-analysis/replay-series.ts` and the replay estimates, `src/coordinators/daily-review/replay-strip.ts`, their tests. P206, A384. AC-CALC-005 (partial). Question Q3.
1. it should give each session S-BCS's spread value from both legs' Marks
2. it should leave a session without one leg's Mark with no spread value, naming the missing leg (A384)
3. it should give each leg its own Implied Volatility, Share Equivalent and Mark Change Split, with the split's parts adding to that leg's change
4. it should give the structure's Plan column with every leg and both conditions
5. it should give every exact figure the same with or without the Estimates
6. it should give each key moment (entry, Stop crossed on Dec 14) for the structure

### T10.15 — Trade Views: units entered, the `Structure` summary, the due list (Full)

Files: `src/coordinators/trade-views/trade-views.ts` (`:449` `plannedTotalOf` removed, `openItem`, `:563`, `:623`), `src/app/types.ts`, their tests. A378. Questions Q1, Q2.
1. it should give each Open row the units entered and planned, unsigned: S-PCS short 2 is "2 of 2", a single short put of 2 is "2 of 2" (Q1)
2. it should give S-IC with its put side at 10 and its call side at 5 "5 of 10" (A378)
3. it should give each row its `Structure` summary with the Strategy's label from the Catalog
4. it should give a Settlement Due row every due contract, sharing one expiration date
5. it should give Trade Detail the Planned Legs with their fulfillment and each held position by leg
6. it should give the Planned and Current payoff of a structure to Trade Detail

### T10.16 — The Plan form for a spread (Full)

Files: `src/ui/screens/PlanForm.tsx` (`:148`-`:153`, the legs, the condition fields `:193`-`:250`, `:405`-`:408`), `plan-issues.ts`, `PlanCheck.tsx`, their tests. Figures: only the net line, from the form's own inputs; 1R and the payoff show on Trade Detail after confirming, as today. `capabilities.ts` `strategies`. A387, W192, W193, W206, W207. Questions Q9, Q9.1.
1. it should offer the four verticals and the Iron Condor in the Strategy picker (added to `capabilities.strategies`), and not the PMCC or the Covered Call (P199)
2. it should show one row per role, its side and type fixed ("Buy Call", "Sell Call"), with the contract and intended price fields (W193)
3. it should show the net debit or credit as the rows are filled
4. it should offer a structure-value Stop and Target, and the Underlying-price fields only where the Strategy takes them: S-IC gets two BRIX Stop fields, one each side (W206), and W192 on its BRIX Target field; one BRIX Stop alone with no spread-value Stop shows W207 (Q9.1)
5. it should show each `matchLegs` issue on its row, in words
6. it should confirm S-BCS and open its Trade, whose Detail shows 1R $150 and reward $300
7. it should hold the confirm button while saving and send once; offer no confirm in a read-only Workspace; show the failed re-read's message (screen states; after a closing sale and the hour around the close don't apply to a Plan)
8. it should lay the rows out one per line at 375 wide

### T10.17 — The entry and exit form for several legs (Full)

Files: `src/ui/screens/PositionChangeFormBody.tsx` (`:29`, `:314`, `:500`, `:501`, `:549`, `:550`), `PositionChangeReceipt.tsx:60`, their tests. Figures: each leg's planned quantity and entered quantity from `TradeViews.getTradeDetail`'s `holdings.plannedLegs[]`; the net line from the form's own inputs. A381, W194.
1. it should show one row per Planned Leg, its action set from the leg ("Buy" the $100 Call, "Sell" the $110 Call), with quantity and price
2. it should show the net debit or credit per share and in dollars (W194)
3. it should record the rows filled as one Position Change, leaving out a row left empty (legging in)
4. it should show each leg's entered and planned contracts after a partial entry
5. it should open as an exit with each held leg's closing action
6. it should show the receipt with every member, in order
7. it should hold the save while it runs and send once; offer no save in a read-only Workspace; show a failed re-read (screen states; the hour around the close: a fill time after the close is refused as today)
8. it should stack each row at 375 wide

### T10.18 — Trade Detail for a spread (Full)

Files: `src/ui/screens/trade-detail/words.ts` (`:25`, `:44`, `:50` `storedQuantity` removed), `src/ui/cockpit/rail/needs-you.props.ts` (`:79`, `:87`), `rail/pnl.props.ts` (`:31`-`:34`, `:55`), `rail/conditions.props.ts`, `rail/identity.props.ts`, `drawers/plan-risk.props.ts` (`:83`, `:157`, `:158`), `drawers/position.props.ts:26`, `drawers/today.props.ts`, their tests. Figures: from `TradeViews.getTradeDetail`: `holdings.plannedLegs[]`, `holdings.positions[]`, `current.evaluation`, `settlement[]`, `entry` (T10.15). W189, W195. The Payoff drawer is T10.24's. Questions Q1, Q2.
1. it should head the page with the `Structure` summary
2. it should show each leg in the Position drawer with its contracts held, its Mark and its change
3. it should show the Entry Quality note in units, unsigned ("Entry not yet resolved: 0 of 1 entered") (Q1)
4. it should show the spread's P&L, risk and reward once, and both conditions with their own status
5. it should say W195 where the spread's value needs a missing leg Mark, and keep the legs' own figures
6. it should head the rail "Settlement Due · Fri Dec 18 · 4 contracts" for S-IC (W189)
7. it should keep no open-position figure after S-BCS is sold out (screen state: after a closing sale)
8. it should show the provisional figures for the spread when "Get latest prices" gives every leg a price, and the last Marks' figures when one leg has none (screen state: the hour before the close)
9. it should keep the page as it is in a read-only Workspace (no Record or Edit) and after a failed re-read (screen states)
10. it should lay out the legs at 375 wide
11. it should show S-NE's call legs "Not entered" in the Plan and risk drawer (`drawers/plan-risk.props.ts`, its fulfillment words), each with its Entry Size shortfall under Deviations (W205, Q10)

### T10.19 — The Open and Closed lists for a spread (Standard)

Files: `src/ui/screens/TradeList.tsx` (`:190`, `:312`, `:380`), its tests. Figures: from `TradeViews.browseTrades`: `items[].summary`, `items[].entry`, `items[].settlement[]`, the meter and P&L. W189. Questions Q1, Q2.
1. it should show S-IC's row with its `Structure` summary and its P&L once
2. it should show the Entry cell in units, unsigned: "Resolved · 2 of 2" for S-PCS (Q1)
3. it should show "Settlement Due · Fri Dec 18 · 4 contracts" on S-IC's row (W189), and today's badge for one contract
4. it should show a closed S-BCS on the Closed list with its summary and result
5. Screen states: no save here (in progress, read-only and re-read don't apply); after a closing sale the row moves to Closed (case 4); the hour around the close is the provisional label, unchanged.

### T10.20 — The Review card and Marks step for a spread (Full)

Files: `src/ui/screens/ReviewCard.tsx`, `PlanBox.tsx:16`, `NowBox.tsx`, `now-box.props.ts`, `closed-card.ts:14`, `:37`, `MarksStep.tsx`, their tests. D5R P37. Figures: from `DailyReview.open`: `walkedTrades[].pnl`, `.meter`, `.summary`; the Plan box from `getTrade`'s `planColumn`; the Marks rows from the page's Marks model. W195.
1. it should ask one Marks row per leg and one for BRIX, each Instrument once on the page (as today)
2. it should save every leg's Mark with the page's Save Marks, in one commit (D5R P37)
3. it should show the Plan box with each leg and the spread's Stop and Target in the Plan's terms ("Spread worth $1.50 or less")
4. it should show the Now box's Marks line with each leg's Mark and its change, and the spread value once
5. it should draw the Now bar with the spread's Stop and Target
6. it should show the closed card's Plan and "What happened" for every leg
7. it should say W195 on the card while one leg's Mark is missing, and ask the Mark
8. Screen states: Save Marks in progress, read-only and a failed re-read are the Marks step's existing cases, run with S-BCS; after a closing sale the card has no open-position figure; the hour after the close shows fetched Marks per leg.

### T10.21 — The expiration block for several contracts (Full)

Files: `src/ui/screens/ReviewSettlement.tsx`, `ReviewCard.tsx:268`, `ExpirationForm.tsx:130`, `:161`, `ExpirationReceipt.tsx:34`, their tests. Figures: `DailyReview.getTrade`'s `settlement[]` with each contract's standing (T10.13). W190, W191. Question Q2.
1. it should head S-IC's block "Expired Fri Dec 18 · 4 contracts · no Action needed" (W190)
2. it should give one line per contract: where BRIX finished, in or out of the money and by how much, its worth (W191)
3. it should make "Record expiration" the main button when every contract is out of the money, and record all four at once
4. it should make "Exercised: record later" or "Assigned: record later" the main button when any contract is in the money, naming it
5. it should save Settle Later for the Trade and show the saved line
6. it should show one contract's block exactly as today
7. Screen states: the save holds and sends once; no buttons in a read-only Workspace; a failed re-read keeps the block; the hour around the close doesn't apply (the block shows only after the expiration session).

### T10.22 — The Replay for a spread (Full)

Files: `src/ui/cockpit/replay/plot.props.ts` (`:20`, `:21`, `:47`, `:55`), `readout.props.ts` (`:147`, `:171`, `:173`), `session-words.props.ts` (`:50`, `:72`), `since-line.props.ts` (`:25`, `:42`, `:46`), `day-words.props.ts`, `src/ui/screens/action-words.ts` (`:15`, `:34`, `:35`, `:45`), their tests. Figures: `TradeViews.replayTrade`'s sessions (T10.14). W196. Question Q3.
1. it should draw the spread value as the main line, named "Spread value", with BRIX as the second line (W196)
2. it should leave a gap where a session has no spread value, and say which leg's Mark is missing
3. it should show each leg's Mark, change and Estimates in the readout for the chosen session
4. it should word each session and the since line for the spread ("Spread value up $1.30 since Mon")
5. it should word the Actions for the spread ("Hold 1 spread")
6. it should keep every single-leg Replay as it is, with no "Show" switch
7. it should offer "Show: Spread | Legs" on a spread, starting on Spread (W203)
8. it should draw one line per leg under Legs, with no Stop or Target line and the words saying why, and keep the readout's P&L, conditions and sale measure
9. it should keep the choice when the trader changes Trade or day, for the session only
10. Screen states: the Replay saves nothing (in progress, read-only and re-read don't apply); after a closing sale it ends at the sale; the hour before the close is D11's provisional point, unchanged.

### T10.23 — An exit of a spread: the Plan check, the Action form, the sale's measure (Full)

Files: `src/ui/screens/PlanCheck.tsx:53`, `ActionForm.tsx:355`, `ExitReceipt.tsx:71`, `src/coordinators/trade-workflows/sale-measure.ts:55`, `:65`, their tests. Figures: `planExit.positions[]`, the measure from `recordPositionChange`'s result. A385. Question Q3.
1. it should measure S-BCS's closing Position Change at its net price per share against the structure-value Stop: sold at $1.40 with the Stop at $1.50
2. it should measure S-PCS's close against its Underlying-price Stop with BRIX's Mark
3. it should show the Plan check for every held leg
4. it should word the Exit Action for the spread on the Action form
5. it should show the exit receipt with every leg
6. Screen states: the save holds and sends once; no save in a read-only Workspace; a failed re-read; after the closing sale the card keeps no open figure; the hour before the close uses the provisional measure as today.

### T10.24 — The Payoff drawer for a spread, through its expiration date (Standard)

Files: the Payoff drawer (`drawers/payoff.props.ts`, `payoff.tsx`), their tests. Figures: `plannedPayoff` and `currentPayoff` from `TradeViews.getTradeDetail` (T10.6, T10.15). The user's re-cut, 2026-12-06.
1. it should draw the Planned and Current payoff of S-BCS and S-IC, with BRIX's latest Mark marked on the Current curve and the result it gives there
2. it should draw the Current payoff with the realized offset after S-BCS's $110 Call is bought back alone
3. it should keep S-IC's curves on Fri Dec 18 after the session, while its four contracts are Settlement Due, with BRIX's $96.00 marked: +$140
4. it should keep the curves when a leg ends in the money (BRIX's Mark $89.00, the $90 Put $1.00 in the money) until the outcome is recorded, with $89.00 marked: +$40
5. Screen states: nothing here saves; a read-only Workspace shows the same; once every contract's Expiration is recorded, T10.25's final result takes the curves' place.

The drawer draws whatever curve Trade Analysis gives it, so these cases may pass on their first run once T10.6, T10.11 and T10.15 are done. Each that does gets a mutation check (an assertion or runtime failure, not a compile error) and is flagged in the task's summary.

### T10.25 — The Payoff drawer shows a Closed Trade's final result (Standard)

Files: the Payoff drawer (`drawers/payoff.props.ts`, `payoff.tsx`), their tests. Figures: `current.evaluation.realizedToDate` for the final P&L; each Instrument's Lot Matches for its leg's realized result. W204. The user's request, 2026-12-06 (recorded with Q5).
1. it should draw a Closed Trade's final P&L as a flat line across the Underlying's prices, labelled W204: S-BCS (bought the $100 Call at $5.00, sold the $110 Call at $2.00) sold as one order at $9.00 and $2.50 reads "Final P&L +$350"
2. it should list each leg's realized result under the chart, adding up to the final P&L: the $100 Call +$400, the $110 Call −$50
3. it should do the same for S-IC once all four contracts' Expirations are recorded: "Final P&L +$140", each leg's realized result
4. it should do the same for a single-leg Trade, with one line
5. it should leave Trade Analysis's Current payoff Not Applicable when flat, as today: the drawer draws the realized result, not a payoff
6. Screen states: nothing here saves; a correction that reopens the Trade brings back its Current payoff; the hour before the close doesn't change a final result.

### Part B

### T10.30 — `assessPlan` and payoff for the PMCC and the Covered Call (Full)

Files: `plan.ts`, `payoff.ts`, `direction.ts`, their tests. A379. Question Q9.
1. it should accept S-PMCC with 1R $500 and reward $500 from its structure-value Stop and Target
2. it should give S-PMCC's Planned payoff Unavailable (`MultipleExpirations`) and its Worst case as the net debit, −$2,400 (ADR 0007 as amended: only the Current payoff is estimated, T10.30.1)
3. it should reject an Underlying-price condition on S-PMCC as `ConditionKindNotApplicable` (no Planned payoff)
4. it should reject S-PMCC with its short call expiring after its long call (`ExpirationOrder`)
5. it should accept S-CC with 1R $400 and reward $1,100 from its Underlying-price Stop and Target, measured on the payoff at the call's expiration with the stock at that anchor
6. it should give S-CC's Planned payoff: −$9,900 at zero, zero at $99, +$1,100 from $110 up
7. it should reject S-CC with 50 shares for one contract (`SharesDoNotCover`)

### T10.30.1 — Estimated Current payoff while legs expire on different dates (Full)

Files: `src/domain/trade-analysis/payoff.ts` (`currentExpirationView`), the Implied Volatility read-back the replay uses (decision 117), their tests. Spec change items 6, 7 and 8. Question Q5 (and Q5.1, the in-the-money case).
1. it should give S-PMCC's Current payoff, while both calls are held, as an Estimate at Dec 18: the $110 Call at its exercise value, the $80 Call priced with Black-Scholes at the Implied Volatility read back from its latest Mark, with that session's BRIX Mark, the stated rate and the days from Dec 18 to Jan 21 '28; the test works each point out from those inputs
2. it should give the curve's break-even and greatest gain as Estimates, and its lowest point exactly: −$2,400, every contract worthless
3. it should be Unavailable, with the Implied Volatility's reason, when the $80 Call's latest Mark is missing or no volatility fits it
4. it should leave P&L, risk, reward, condition status and the Plan Baseline the same with or without the Estimate (AC-CALC-005)
5. it should count the $110 Call at zero once Dec 18's session has ended with BRIX's Mark below $110, before its Expiration is recorded, and give the exact curve: −$2,400 at or below $80, zero at $104, no cap
6. it should give the same curve after the Expiration is recorded, with the +$100 as the realized offset
7. it should keep S-PMCC's Planned payoff Unavailable (T10.30)
8. it should keep the Estimate, the $110 Call at its $3.00 exercise value, once Dec 18's session has ended with BRIX's Mark at $113.00, until its Assignment or a buy-back is recorded (Q5.1)

### T10.31 — Stock held beside its own call (Full)

Files: `src/domain/trade-analysis/derive.ts` (Watched Instruments, `holdsStock`), `evaluate.ts` (`observationRequirements`), `src/coordinators/valuation/`, their tests; a pin in `tests/integration/d10/query-count.test.ts`. P209, decision 154 (`holdsStock`).
1. it should watch S-CC's BRIX as held and as the call's Underlying, one Watched Instrument with both standings
2. it should require one observation of BRIX, not two (A363)
3. it should value S-CC from BRIX's Mark and the call's: at $104.00 and $1.80, $102.20 a share, P&L +$320
4. it should measure its Underlying-price conditions from the same BRIX Mark
5. it should answer `holdsStock` and `holdsOption` both true while both are held
6. it should read one BRIX observation for S-CC in the Review and the Open list
7. it should give S-CC's Option Disposition Timing from its call, though its stock is the first Position

### T10.32 — A PMCC's short call expires; the Trade stays open (Full)

Files: `record-position-change.ts`, `derive.ts` (`contractStatusAt`, `nextExpiration`), `daily-review.ts`, their tests. Question Q2.
1. it should report S-PMCC Settlement Due on Dec 18 for the $110 Call only
2. it should record the $110 Call's expiration and leave the Trade Open, holding the Jan 21 '28 Call
3. it should give the Trade's next expiration as Jan 21 '28 after that
4. it should owe a reflection but no Close Review for that expiration (the Trade isn't closed)
5. it should value the remaining leg from its Mark the next session

### T10.33 — Trade Summary: two expirations, shares with a call, the `Legs` variant (Standard)

Files: `trade-summary.ts`, `src/ui/format.ts`, their tests. A386. D02 section 2a.
1. it should give S-PMCC "Long 1 Jan 21 '28 $80 / Short 1 Dec 18 $110 PMCC"
2. it should give S-CC "Long 100 shares + Short 1 Dec 18 $110 Covered Call"
3. it should give S-PMCC after its short call expired the `Legs` variant "Long 1 Jan 21 '28 $80 Call · PMCC" (A386)

### T10.34 — A PMCC's payoff chart on Trade Detail and the Review card (Full)

Files: the Payoff drawer, `now-box.props.ts`, `NowBox.tsx`, their tests. Figures: `plannedPayoff`'s `Unavailable` reason (T10.30); `currentPayoff`, its Estimate and the Estimate's inputs (T10.30.1). W188. Question Q5.
1. it should draw S-PMCC's Current payoff as an Estimate, unlike an exact curve, under W188's note naming the later leg, the date and the volatility used
2. it should show the drawer's break-even and greatest gain as estimates ("about"), and the lowest point, −$2,400, as an exact figure
3. it should show the Now box's Worst case for S-PMCC as −$2,400 and Max reward as W188's words, with no figure
4. it should show W188's planned words in place of the Planned chart
5. it should show the Estimate's Unavailable reason in place of the chart when it can't be worked out
6. it should draw the exact curve, with no estimate note, once the short call's session has ended out of the money
7. it should still draw S-CC's chart
8. it should add W188's in-the-money words to the note while the short call's session has ended in the money and nothing is recorded (Q5.1)
9. Screen states: nothing here saves; after a closing sale the drawer shows the final result (T10.25); a Provisional Price doesn't change the Estimate, which reads Marks only.

### T10.35 — Each Instrument's price line on Trade Detail and the Review card (Standard)

Files: the Position drawer (`drawers/position.props.ts`), `now-box.props.ts`, `NowBox.tsx`, their tests. Figures: `current.evaluation.instruments[]`'s price, source, session and `observedAt` (decision 154). W197. Question Q6.
1. it should list one line per Instrument a figure uses: "Dec 18 $110 Call · held · Mark $1.20 · Fri Dec 11 · fetched" (W197)
2. it should say "typed" for a Manual Mark and give a Provisional Price's time ("Provisional Price $1.60 at 10:12")
3. it should list S-CC's BRIX once, as "held" (it is also the call's Underlying), and S-PMCC's BRIX as "underlying", beside each call's own "held" line (the user, 2026-12-06)
4. it should say W195's words on a line with no price
5. it should show the same lines on the Review card, under the Marks line, from that session's Marks (Q6 (b))
6. it should show only Marks on the Review card: before the Review Date's Marks are saved, the last Marks' lines, never a Provisional Price
7. Screen states: nothing here saves; after a closing sale only the Underlying's line stays while settlement is due, otherwise none; the hour before the close shows Provisional Prices with their time (case 2).

### T10.36 — Expiration per contract in the Review (Full)

Files: `src/coordinators/daily-review/daily-review.ts:705`, `types.ts:78`, `src/ui/screens/MarksStep.tsx` (`:460`, `:461`, `:660`), `review-attention.ts` (`:15`, `:30`), `src/domain/mark-slip/mark-slip.ts` (`:51`, `:52`, `:60`), their tests; `MarksStep.test.tsx:334`, `:336`, `:341`. The plan's "To do in D10" (revision 119). Question Q4.
1. it should mark the expiring contract, not the Trade: S-PMCC's $110 Call on Dec 18, not its Jan 21 '28 Call
2. it should not ask "Worth nothing?" for a $0.00 Mark on the expiring contract, and still ask it on the other
3. it should show "Expired worth nothing: enter 0." under the expiring contract's row only (W111)
4. it should label S-PMCC's card "Expires today · Marks needed" on Dec 18
5. it should keep a single-option Trade's grid as today
6. Screen states: Save Marks in progress, read-only and a failed re-read are the Marks step's existing cases, run with S-PMCC; after a closing sale and the hour after the close are unchanged.

### T10.37 — The Plan form, entry form and Trade Detail for a PMCC and a Covered Call (Full)

Files: `PlanForm.tsx`, `PositionChangeFormBody.tsx`, the Detail drawers, their tests. Figures as T10.16, T10.17 and T10.18.
1. it should offer the PMCC and the Covered Call in the Strategy picker (added to `capabilities.strategies`)
2. it should give the Covered Call a "Buy shares" row in shares and a "Sell Call" row in contracts
3. it should give S-PMCC's rows each their own expiration
4. it should show W192 for S-PMCC's Underlying-price fields
5. it should record S-CC's shares and call in one Position Change
6. it should show S-PMCC's legs on Trade Detail with their two expirations, and its Settlement Due for the short call only
7. Screen states: as T10.16 and T10.17, run with S-CC.

## 6. Structural tasks

### T10.1 — Tooling (Light)

`status.sh D10`, `tdd.sh` and `full-suite.sh` read `evidence/D10/`; `package.json`'s `test:e2e` folder list gains `e2e/d10` (decision 155). Verification: `.claude/scripts/status.sh D10` prints the Progress table; `npm run test:e2e -- --list` lists a placeholder spec in `e2e/d10/`, which T10.28 replaces.

### T10.3 — Schema 9 and backup version 9 (Full)

Files: `src/persistence/schema.ts` (`SCHEMA_VERSION` 9, the v8-to-v9 migration), `src/modules/reference-catalog/records.ts` and `restore.ts` (a Strategy record's `constraints`), `src/modules/trade-record/records.ts` and `restore.ts` (a Position Change's list of Expirations; the Entry Size Shortfall with nothing entered, A388), `src/coordinators/workspace/capabilities.ts` (Restore's range 3 to 9), the hits of "`SCHEMA_VERSION`" in `A-names.md`. P198, A376, A388. Question Q10.
1. it should migrate every frozen Workspace from v1 to v9, leaving each Strategy record's roles and adding no constraints (A376)
2. it should store and read back each new field
3. it should restore every earlier backup (v3 to v8) and a v9 backup with each new field
4. it should refuse a v9 backup with an unknown constraint kind, naming the field
5. it should keep every existing Restore and migration test passing with only the current-version pins moved

### T10.3.1 — Capacity basis at schema 9 (Standard)

Re-measure the basis with `npm run capacity:measure` (as T11.6.1). Verification: `npm run verify:capacity` exits 0; the new basis is recorded in `evidence/D10/structural.md`.

### T10.3.2 — Fixtures frozen for schema 9 (Full)

`workspace-v9` and `backup-v9` from the commands that exist after T10.3 (single-leg Trades, as `workspace-v8`). Verification: `npm run verify:fixtures` exits 0; Restore of `backup-v9` gives its expected views.

### T10.4 — Catalog manifest 4 (Full)

Files: `src/modules/reference-catalog/manifest.ts` (the seven seeds, with roles and constraints as the Reference Catalog lists them), the manifest's delivery to an existing Workspace on launch (as D9.5's T95.28-F2), the hits of the manifest names in `A-names.md`. P199.
1. it should seed the seven Strategies in a new Workspace, each with its roles and constraints
2. it should deliver them to a v8 Workspace on its first launch at v9, once, keeping the trader's own records
3. it should keep seeds 1 to 4 unchanged (`sameShape` equal)
4. it should leave `capabilities.strategies` as it is, so the Plan form offers no new Strategy yet (T10.16 and T10.37 add them)

### T10.26, T10.38 — Capability variants and routes (Standard, Parts A and B)

`src/coordinators/workspace/capabilities.ts`: Part A adds `confirmPlan` variants `VerticalSpread` and `IronCondor`, `recordPositionChange` variants `SeveralLegs` and `SeveralExpirations`; Part B adds `PMCC` and `CoveredCall`. Verification: `npm run verify:capabilities` exits 0, the capability manifest test lists each, and each route's installed check (AC-CAP-001) passes.

### T10.27, T10.42 — Integration suites; T10.28, T10.43 — Browser suites (Standard, Parts A and B)

Section 7's files for the part, each through the facade or the browser at 5175 (desktop and 375 wide). Verification: each file passes; `.claude/scripts/acceptance-commands.sh plan/D10-multi-leg-strategies.md` exits 0 for the rows the part covers.

### T10.39 — Accessible names from the accessibility tree (Standard)

`e2e/d8r/names.spec.ts` reads computed names through Playwright's accessibility snapshot instead of the DOM text (tech debt item 29), and the new D10 controls (legs rows, the expiration block's buttons, the leg chooser) are added to it. Verification: the spec passes; a mutation that empties one control's label fails it.

### T10.40 — Fixtures frozen with structures (Full)

`workspace-v9-structures` and `backup-v9-structures`: S-BCS closed, S-IC expired, S-NE closed with its call legs Not Entered, S-PMCC with its short call expired, S-CC open. `tools/verify-fixtures.ts` gains checks that the fixture holds each (a structure, four Expirations in one Position Change, an Entry Size shortfall with nothing entered). Verification: `npm run verify:fixtures` exits 0; a fixture missing any one fails it.

### T10.41 — Benchmark generator and capacity with structures (Standard)

The benchmark generator and the capacity sample include spreads in the same totals of Trades and Marks (each leg a Mark). Verification: `npm run bench:generate` gives a Workspace with spreads; `npm run verify:capacity` exits 0.

### T10.29 — Light gate; T10.44 — Final gate

Each gate, in order:
1. The unused-code audit (`.claude/docs/implementing.md`, "Unused-code audit") over the part's changes; T10.44 over all of D10.
2. One complete run through `suite-runner` (`full-suite.sh`, full tier).
3. A browser critic on the part's flows (section 8).
4. T10.44 only: the benchmark (`npm run bench:run -- --out evidence/D10/bench-run.md`), and the acceptance matrix rows marked `covered`.

## 7. Integration and browser tests

### 7.1 Node integration (`tests/integration/d10/`)

Mock-free, through the facade on a seeded Workspace.

| ID | File | Part | What it proves |
|---|---|---|---|
| I10.1 | `confirm-structure.test.ts` | A | AC-PLAN-001 for structures: S-BCS, S-PCS, S-IC and S-IC-U confirm atomically with 1R equal to the baseline, the Plan, legs and management frozen, one Plan Reflection. |
| I10.2 | `confirm-rejected.test.ts` | A | AC-PLAN-002: an incoherent shape, a missing contract, no numeric baseline and a missing reflection answer each return every issue and write nothing (Trade Record, Journal and Catalog revisions unchanged). |
| I10.3 | `one-decision.test.ts` | A | AC-POS-002: S-IC's four fills as one Position Change, members in order, one reflection outcome, each Execution its own identity. |
| I10.4 | `structure-valuation.test.ts` | A | AC-CALC-002 and AC-CALC-003 (multi-leg): S-BCS after a partial exit with one leg Missing; one crossed Stop and one reached Target. |
| I10.5 | `payoff.test.ts` | A, B | AC-CALC-004: S-BCS and S-IC curves; flat Not Applicable; current with realized offset (A). S-IC's curves on Fri Dec 18 before its Expirations are recorded (A). S-PMCC's Planned payoff Unavailable and its Current payoff an Estimate, exact once the short call's session ends out of the money (B). |
| I10.6 | `expiration.test.ts` | A, B | S-IC's four contracts expire in one record; S-PMCC's short call expires and the Trade stays open. |
| I10.7 | `query-count.test.ts` | A, B | A spread's dated line in one read per date; S-CC asks one observation for BRIX. |
| I10.8 | `replay.test.ts` | A | AC-CALC-005 (partial): S-BCS's replay with each leg's Estimates and exact figures unchanged by them. |
| I10.9 | `fulfillment.test.ts` | A | AC-POS-005 (partial): S-PCS Partially Filled; S-NE's untouched call legs Not Entered with an Entry Size shortfall each. |
| I10.10 | `restore-v9.test.ts` | B | AC-BACK-001 and AC-REST-001 (cumulative): `backup-v9-structures` restores to its expected views; every earlier backup restores. |

### 7.2 Browser (`e2e/d10/`)

| ID | File | Part | What it proves |
|---|---|---|---|
| B10.1 | `plan-spread.spec.ts` | A | Plan S-BCS, and S-IC-U with a BRIX Stop on each side (W206) and W192 on its BRIX Target field. |
| B10.2 | `enter-spread.spec.ts` | A | Enter S-IC in one order, then S-BCS legged in over two days. |
| B10.3 | `spread-detail.spec.ts` | A | Trade Detail and the Open list for S-BCS and S-IC: summary, units, a missing leg Mark. |
| B10.4 | `review-spread.spec.ts` | A | The Review: Marks per leg, the card, an exit, and S-IC's four contracts expiring. |
| B10.5 | `replay-spread.spec.ts` | A | The Replay for S-BCS. |
| B10.6 | `payoff-spread.spec.ts` | A | S-IC's Payoff drawer on Fri Dec 18 while its contracts are Settlement Due, then its final result once their Expiration is recorded; S-BCS's final result after its sale. |
| B10.7 | `pmcc-covered-call.spec.ts` | B | Plan, enter and review S-PMCC and S-CC; the estimated payoff chart; the price lines; the expiring row's W111. |

## 8. Critic flows

| ID | Part | Flow |
|---|---|---|
| C10.1 | A | Plan, enter, mark and close a Vertical Call Debit Spread across a week, with one leg's Mark missing one day. |
| C10.2 | A | Plan and enter an Iron Condor legged in, then let all four contracts expire in the Review. |
| C10.3 | A | Follow an Iron Condor's payoff chart through its expiration day and after its contracts' Expiration is recorded, and a Vertical Call Debit Spread's after its sale. |
| C10.4 | B | A PMCC through its short call's expiration, and a Covered Call through a Review, at 375 wide and with a screen reader. |

## 9. Process

- One task at a time, in the Progress order. No lanes: the shared pieces (the shape, `assessPlan`, `derive`, the schema) sit on Part A's spine.
- Task levels are section 4's. The Standard and Full screen tasks run the `e2e/` specs that use what they changed (decision 143).
- The screen-state checklist is answered in each screen task's "Screen states" line or cases.
- Ports: 5175 only; the benchmark keeps 4175.

## 10. Follow-ons and tech debt

Tech debt items 14, 16, 19 and 29 are fixed by T10.5, T10.7, T10.13 and T10.39. D10.5 (section 1.3) takes the unplanned hedges, the Planned-Leg Terms and Unplanned Exposure Deviations, the held contract that differs from the planned one, and the Open-form Detail whose facts are still Planned. No other follow-on is planned.

## 11. Open questions for the user

Asked one at a time, each with a worked Trade. The breakdown is drafted to each recommendation; the tasks a question shapes are named. Two of D7's queued questions are drafted as this breakdown's decisions, for the user to confirm with the agreement rather than asked here: a structure's Long or Short comes from its net premium (P200), and no multi-leg shape asks Exercise Intent (P208). So is the reading of decision 149 in section 1.1.

### Q1. How a short quantity is shown

Today the Open list's Entry cell and Trade Detail's Entry Quality note show a short option's quantity as the Plan stores it, negative: a short put of 2 reads "Resolved · -2 of -2" and "Entry not yet resolved: 0 of -2 entered". Two copies of that sign rule exist (`plannedTotalOf` in Trade Views, `storedQuantity` in the UI), against ADR 0001. For a spread the signed total is meaningless: S-IC is +1 −1 −1 +1 = 0, so it would read "0 of 0".

Worked Trade, S-IC (Short 1 Dec 18 $85/$90/$110/$115 Iron Condor), and the same with 10 of each leg:
- Mon: you sell the put side (Buy 10 $85 Put, Sell 10 $90 Put). Tue: you sell 5 of the call side.
- (a) **Unsigned, in units of the Strategy** (recommended): the Entry cell reads "Entering · 5 of 10" (the smallest leg's share, A378); after Wednesday's last 5, "Resolved · 10 of 10". A single short put of 2 reads "Resolved · 2 of 2". The direction is already in the Trade Summary beside it ("Short 10 … Iron Condor", "Short 2 … Put"), so the sign says nothing new. Trade Views supplies the numbers; both copies go.
- (b) Signed, kept as today for single legs, unsigned units for structures: two rules on one column.
- (c) Per leg ("Entering · put side 10 of 10, call side 5 of 10"): exact, but long for a list cell.

**Answered 2026-12-06: (a)**, unsigned, in whole spreads; recorded by decision 156 with the agreement.

Shapes T10.15, T10.18, T10.19.

### Q2. Several contracts due at once

Today a Trade holds one contract, so one due settlement: one badge, one expiration block, one Expiration record.

Worked Trade, S-IC on Fri Dec 18, BRIX's Mark $96.00. All four contracts expire, all out of the money.
- (a) **One block, one record** (recommended): the Open list badge reads "Settlement Due · Fri Dec 18 · 4 contracts" (W189). The Review card's block is headed "Expired Fri Dec 18 · 4 contracts · no Action needed" (W190), one line per contract ("$90 Put: BRIX $96.00, $6.00 out of the money, worth $0.00", W191), and "Record expiration" records all four as one Position Change. Had BRIX finished at $89.00 (the $90 Put in the money), the main button would be "Assigned: record later", naming that contract, as for one contract today. Settle Later covers the Trade's four.
- (b) One block and one record per contract: four blocks on one card, four reflections for one event.
- For one contract nothing changes.

**Answered 2026-12-06: (a)**, one block and one record for every contract due that day; recorded by decision 156 with the agreement.

Shapes T10.12, T10.13, T10.15, T10.18, T10.19, T10.21, T10.32.

### Q3. The Replay, charts and the sale's measure for several Instruments

Today the Replay draws the held contract's Mark and the Underlying's; a sale is measured at its own price against the Plan Exit.

Worked Trade, S-BCS. Mon Dec 7 bought at a $3.00 debit. Marks: Fri Dec 11 $5.50 and $1.20 (spread $4.30); Mon Dec 14 $2.00 and $0.60 (spread $1.40, under the $1.50 Stop). Tue Dec 15 you sell the spread for $1.40.
- (a) **The spread's value is the main line** (recommended), named "Spread value" (W196): $3.00, $4.30, $1.40, with BRIX as the second line. The readout lists each leg's Mark, change and Estimates (one IV per leg). The sale is measured at its net $1.40 a share against the $1.50 Stop (A385). A session missing one leg's Mark is a gap, named.
- (b) One line per leg plus BRIX: three lines whose difference is what matters, left to the eye.

**Answered 2026-12-06: (a)**, the spread's value as the main line, with a "Show: Spread | Legs" switch: Spread is the default, Legs draws one line per leg without the Stop and Target, the readout keeps the P&L, the conditions and the sale's measure either way, the choice lasts for the session only (nothing stored), and the switch is hidden on a single-leg Trade. Mockup: `prototypes/replay/spreads.html`. Recorded by decision 156 with the agreement.

Shapes T10.14, T10.22, T10.23.

### Q4. Expiration per contract in the Review

Today the Review knows "a contract expires today" per Trade: it skips "Worth nothing?" for a $0.00 Mark and shows "Expired worth nothing: enter 0." (W111) under the whole grid.

Worked Trade, S-PMCC on Fri Dec 18: the $110 Call (Dec 18) expires; the $80 Call (Jan 21 '28) does not.
- (a) **Per contract** (recommended): the grid shows W111 under the $110 Call's row only. A $0.00 typed for the $110 Call is taken without a question; a $0.00 typed for the $80 Call still asks "Worth nothing?" (it is worth about $21). The card reads "Expires today · Marks needed".
- (b) Per Trade, as today: a $0.00 for the $80 Call would pass unasked.

**Answered 2026-12-06: (a)**, per contract; recorded by decision 156 with the agreement.

Shapes T10.36.

### Q5. Words and placement when the payoff can't be drawn

ADR 0007: a payoff with two expirations is Unavailable; its value now (Mark-to-Market) still works.

Worked Trade, S-PMCC: bought the Jan 21 '28 $80 Call at $25.00, sold the Dec 18 $110 Call at $1.00 (a $2,400 debit). Its value at Dec 18 depends on what the long call is worth then, which no payoff can know.
- (a) **Say it once, where the chart would be** (recommended): the Payoff drawer reads "No payoff chart: the legs expire on different dates." (W188). The Now box's Worst case reads −$2,400 (all the money in it) and its Max reward row carries the same words, not a number. P&L, risk to the Stop and the meter work from Marks as for any Trade.
- (b) Hide the Payoff drawer for a PMCC: the trader isn't told why it's gone.

**Answered 2026-12-06: the pricing model On, with the chart exact as soon as the short call's session ends** (mockup `prototypes/payoff/diagonal.html`). Recorded by decision 156 with the agreement. ADR 0007 is relaxed for the Current payoff only: spec change items 6, 7 and 8, new task T10.30.1, T10.34 rewritten, W188 reworded.
- While the legs expire on different dates, the Current payoff is an Estimate at the nearest expiration date: the later leg priced with Black-Scholes at the volatility read back from its own latest Mark. It is labelled, drawn unlike an exact curve, and read by no exact figure (P&L, risk, reward, the meter, conditions, Deviations, reports, stored facts).
- Once the short call's session has ended out of the money at BRIX's Mark, the chart counts that call at zero before its Expiration is recorded, and is exact.
- **Added at the user's request, 2026-12-06:** the Payoff drawer no longer shows only the Planned curve and "no open position" once a Trade is Closed (sold out, or every contract's Expiration recorded). It draws the final P&L as a flat line, with each leg's realized result under it (T10.25, W204; mockup date 9). It is drawn from the realized P&L, so Trade Analysis's Current payoff stays Not Applicable when flat and no spec text changes. Left out: the mockup's dashed line of what was held before the sale and the sale's diamond.
- Defaults recorded with the answer, for the user to confirm at the agreement: the Planned payoff stays Unavailable (a Plan's figures are fixed at confirmation, and an unfilled contract has no Mark to read a volatility from), so A379 and T10.30 case 3 stand; Worst case stays exact (every contract worthless, −$2,400); the Now box's Max reward shows words, not an estimate; with no volatility to read (a missing Mark, or none fits), the chart is Unavailable with that reason.

Shapes T10.30.1, T10.34.

### Q5.1. A short call in the money when its session ends

Follows from Q5's answer. Worked Trade, S-PMCC: bought the Jan 21 '28 $80 Call at $25.00, sold the Dec 18 $110 Call at $1.00. Dec 18 ends with BRIX's Mark at $113.00, so the $110 Call is $3.00 in the money. Until the trader records what happened, the app can't know whether the call was assigned (short 100 BRIX at $110, which then moves with BRIX), bought back before the close, or met by exercising the $80 Call.
- (a) **Keep the estimate until the outcome is recorded** (recommended): the chart stays the Estimate, its note adding "until you record what happened to the Dec 18 $110 Call". Recording the Assignment or the buy-back makes it exact.
- (b) Assume assignment: draw the exact curve with short 100 BRIX at $110 beside the long call. Wrong if the call was bought back.
- (c) No chart until the outcome is recorded.

**Answered 2026-12-06: (a)**, keep the estimate until the outcome is recorded; recorded by decision 156 with the agreement. Added to spec change items 6 and 7, T10.30.1 case 8, T10.34 case 9 and W188.

Shapes T10.30.1, T10.34.

### Q6. Where each Instrument's price line goes

The prefactor's design (Q15) gave each price a line such as "Dec 18 $110 Call · held · Provisional Price $1.60 at 10:12", for a Trade with several Instruments.

Worked Trade, S-CC on Fri Dec 11: BRIX's Mark $104.00 (fetched), the $110 Call's $1.80 (typed).
- (a) **Trade Detail's Position drawer, one line per Instrument under the positions** (recommended): "BRIX · held and Underlying · Mark $104.00 · Fri Dec 11 · fetched" and "Dec 18 $110 Call · held · Mark $1.80 · Fri Dec 11 · typed" (W197). The Review card keeps its Marks line (each Mark and its change), with no source.
- (b) Also on the Review card: the grid above it already shows each Mark and where it came from.

**Answered 2026-12-06: (b)**, on Trade Detail and the Review card too (mockup `prototypes/price-lines/index.html`). The role words are the user's: "held" for anything held (a Covered Call's BRIX too), "underlying" for an Underlying not held. Recorded by decision 156 with the agreement.

Shapes T10.35.

### Q7. The split, after the user's re-cut


The user re-cut the parts on 2026-12-06 (section 1.5): A, the verticals and the Iron Condor (29 tasks); B, the payoff chart through one expiration date (4); C, the PMCC and the Covered Call, then the tail (16). One thing found since: the Payoff drawer draws whatever curve Trade Analysis gives it. So once Part A's payoff calculation (T10.6) and Trade Views (T10.15) are in, Trade Detail already shows a spread's chart, with no Part B code.

Worked Trade, S-IC at the end of Part A: Trade Detail's Payoff drawer draws the Planned curve (−$360 below $85 and above $115, +$140 from $90 to $110) and the Current one, with BRIX's latest Mark on it. On Fri Dec 18, with BRIX's Mark at $96.00, it still draws them, $96.00 marked at +$140. Once the four Expirations are recorded, the drawer shows the Planned curve and the Current one Not Applicable ("no open position"), as a Closed single-leg Trade does today.
- (a) **Keep B as its own part** (as drafted): B tests the chart through the expiration date (T10.24, whose cases may pass on their first run, each then checked by mutation) and adds the final result (T10.25), then its own light gate (a full suite run and a browser critic).
- (b) Fold B's two tasks into A, just before A's suites: one gate fewer, and A ends with the chart right through expiration and after. 31 tasks before A's gate.
- (c) Move the chart's tests (T10.24) into A's Trade Detail task and keep only the final result as B.

**Answered 2026-12-06: (b)**, fold the one-date chart into A. The user had meant the separate part for the Black-Scholes work; that is needed only where legs expire on different dates, so it stays with the PMCC in Part B (the user's Part C). Recorded by decision 156 with the agreement. Section 1.5 now has two parts: A (31 tasks) and B (16).

Shapes T10.24, T10.25.

### Q7.1. A one-date spread's chart after its expiration session

Follows from Q5 and Q7. Worked Trade, S-IC on Fri Dec 18: the session ends with BRIX's Mark at $96.00, so all four contracts are out of the money; you haven't recorded the Expiration yet.
- (a) **Keep the curves until the Expirations are recorded** (recommended), as a single option does today: the Planned and Current curves with $96.00 marked at +$140. Recording the Expiration turns the drawer to the final result, "Final P&L +$140". Spec change items 6 and 7 are written this way (the rule that counts an out-of-the-money contract at zero after its session applies only while legs expire on different dates).
- (b) Show the final result as soon as the session ends with every contract out of the money, as the PMCC's chart turns exact then (Q5): "Final P&L +$140" before anything is recorded. Had one contract ended in the money, the curves would stay until its outcome is recorded.

**Answered 2026-12-06: (a)**, keep the curves until the Expirations are recorded; recorded by decision 156 with the agreement. Spec change items 6 and 7 stand as written.

Shapes T10.24, spec change items 6 and 7.

### Q8. What "objective selection criteria" are

**Settled by the user's decision, 2026-12-06:** Plans by selection criteria are out of scope for the product (decision 156; spec change items 1, 2, 3, 9, 10, 11 and 12). The question as first drafted is in git history (commit 9ac7f7df).

### Q9. Which conditions each Strategy takes (spec change item 4)

Decision 31 measures an Underlying-price Stop at the expiration payoff. That works only where the payoff exists and goes one way as the Underlying moves.

Worked Trades:
- S-BCS-U: Stop "BRIX at or below $97". At expiration at $97 the spread is worth $0: 1R $300. Works.
- S-IC: it loses if BRIX falls below $88.60 **or** rises above $111.40. A Stop "BRIX at or below $86" says nothing about the upside.
- S-PMCC: no payoff (Q5), so "BRIX at or below $90" has no measurable loss.
- (a) **One rule** (recommended): an Underlying-price condition is offered only where the Planned payoff exists and only rises, or only falls, with the Underlying: the four verticals and the Covered Call. The Iron Condor and the PMCC use the spread's value ("Stop if the spread is worth $2.80"); the form says "Set by the spread's value for this Strategy." (W192). The side of each condition is derived from the payoff, not asked.
- (b) Allow two Underlying-price Stops on an Iron Condor, one each side: a new condition shape (P90 allows one of each kind per role) and a spec change.
- (c) Allow Underlying-price conditions on a PMCC as triggers only, with 1R from a required spread-value Stop: two Stops of different meaning on one Plan.

**Answered 2026-12-06: (b)**, an Iron Condor may hold one BRIX-price Stop on each side (P210). No new stored shape is needed: a Plan's Stops are already a list, so this amends decision 107's "at most one of each kind" for the Iron Condor. The rest of (a) stands: the verticals and the Covered Call take one-sided BRIX conditions; an Iron Condor's Targets and a PMCC's Stops and Targets are on the spread's value (W192). Recorded by decision 156 with the agreement; spec change item 4.

Shapes T10.5, T10.7, T10.11, T10.16, T10.30.

### Q9.1. 1R with a BRIX Stop on each side

Follows from Q9. Today, when a Plan has two Stops (one on BRIX, one on the option's price), 1R is the nearer one's loss, since the nearer is always crossed first. With one Stop below and one above, either can be crossed first.

Worked Trade, S-IC (Buy $85 Put, Sell $90 Put, Sell $110 Call, Buy $115 Call, Dec 18, $140 credit), Stops "BRIX at or below $87" and "BRIX at or above $114".
- At $87 on Dec 18 the $90 Put is $3.00 in the money: −$300 + $140 = **−$160**.
- At $114 the $110 Call is $4.00 in the money: −$400 + $140 = **−$260**.
- Suppose BRIX rises and you buy the Condor back at the $114 Stop, losing $260, exactly as planned.
- (a) **1R is the larger side's loss, $260** (recommended): following either Stop never loses more than 1R; the upper Stop reads −1.0R, the lower −0.6R. A Plan with a BRIX Stop on one side only must also have a spread-value Stop (which applies on both sides), or the form says "Add a Stop for a rise in BRIX, or a Stop on the spread's value." (W207), since the other side would have no Stop.
- (b) **1R is the nearer side's loss, $160**, today's rule unchanged: the planned exit at $114 reads −1.6R, as if the Stop had been overrun.
- (c) As (a), but a side may have no Stop: its loss is the Condor's worst case there (−$360 at $115 or above), so 1R would be $360 with only the lower Stop.

**Answered 2026-12-06: (a)**, 1R is the larger side's loss and every side needs a Stop (A389, W207); recorded by decision 156 with the agreement. Spec change item 4 says so.

Shapes T10.7, T10.11, T10.16.

### Q10. An untouched leg when the Trade ends (Not Entered)

Entry Size is a Deviation the app records today: a leg filled above its plan is Entry Size excess, and one still below it when the entry window closes is a shortfall. Trade Detail's Plan and risk drawer lists each Planned Leg's fulfillment ("Unfilled", "Partially filled", "Filled as planned") and, under it, each Deviation. A spread adds a leg that was never filled at all. The specs call that leg Not Entered, with an Entry Size shortfall of its whole planned quantity. The user's decision moves the Planned-Leg Terms and Unplanned Exposure Deviations to D10.5; this asks whether Not Entered goes with them.

Worked Trade, S-NE: you plan S-IC (Buy 1 $85 Put, Sell 1 $90 Put, Sell 1 $110 Call, Buy 1 $115 Call, all Dec 18). Mon Dec 7 you sell the put side for $0.70. Wed Dec 9 BRIX has fallen; you buy the put side back for $1.50 and never sell the call side. The Trade is Closed.
- (a) **Keep it in D10** (recommended): the Plan and risk drawer reads "$110 Call: Not entered" and "$115 Call: Not entered" (W205), and lists an Entry Size shortfall of 1 for each under Deviations, as a single leg left short reads today. It needs one small stored change inside schema 9 (a shortfall with nothing entered, A388), T10.10 case 9 and T10.18 case 11.
- (b) Move it to D10.5: until then the drawer reads "$110 Call: Unfilled" on a Closed Trade, with no Deviation, as if the leg were still waiting to be filled.

**Answered 2026-12-06: (a)**, keep Not Entered in D10; recorded by decision 156 with the agreement.

Shapes T10.3, T10.10, T10.18.

## 12. Acceptance matrix rows

Status values: `planned`, `covered`, `intentionally not advertised`. All are `planned` until the tasks run.

| Scenario | Deliverable | Tasks | Integration / browser | Critic | Command or procedure | Expected | Status |
|---|---|---|---|---|---|---|---|
| AC-PLAN-001 (full: structures with exact contracts) | D10 | T10.7 | I10.1; B10.1 | C10.1 | `npm run test:integration -- d10/confirm-structure`<br>`npx playwright test e2e/d10/plan-spread.spec.ts` | One Trade, frozen Plan, legs and management, 1R equal to the baseline, one Plan Reflection | planned |
| AC-PLAN-002 (full) | D10 | T10.7 | I10.2; — | — | `npm run test:integration -- d10/confirm-rejected` | Every issue typed; nothing written; revisions unchanged | planned |
| AC-POS-002 (full) | D10 | T10.9 | I10.3; B10.2 | C10.2 | `npm run test:integration -- d10/one-decision`<br>`npx playwright test e2e/d10/enter-spread.spec.ts` | One Position Change, ordered members, one reflection outcome | planned |
| AC-POS-005 (partial: Not Entered across legs; completed in D10.5) | D10 | T10.10 | I10.9; — | — | `npm run test:integration -- d10/fulfillment` | Partially Filled and Not Entered distinguished; an Entry Size shortfall for each untouched leg | planned |
| AC-CALC-002 (full) | D10 | T10.11 | I10.4; B10.3 | C10.1 | `npm run test:integration -- d10/structure-valuation`<br>`npx playwright test e2e/d10/spread-detail.spec.ts` | Realized stays a Value; affected results Unavailable with Instrument and date; no substitution | planned |
| AC-CALC-003 (partial: multi-leg; completed in D17) | D10 | T10.11 | I10.4; — | — | `npm run test:integration -- d10/structure-valuation` | Each condition its own status; Overrun on the crossed Stop; no Deviation | planned |
| AC-CALC-004 (full) | D10 | T10.6, T10.24, T10.30, T10.30.1 | I10.5; B10.6, B10.7 | C10.3, C10.4 | `npm run test:integration -- d10/payoff`<br>`npx playwright test e2e/d10/payoff-spread.spec.ts` | Independent curves; flat Not Applicable; two expirations: the Planned payoff Unavailable, the Current one a labelled Estimate | planned |
| AC-CALC-005 (partial: each leg's Estimates; P206) | D10 | T10.14 | I10.8; B10.5 | C10.1 | `npm run test:integration -- d10/replay`<br>`npx playwright test e2e/d10/replay-spread.spec.ts` | One IV per leg; exact figures unchanged by Estimates | planned |
| AC-BACK-001, AC-REST-001 (cumulative: schema 9 and structures round-trip) | D10 | T10.3, T10.3.2, T10.40 | I10.10; — | — | `npm run test:integration -- d10/restore-v9`<br>`npm run verify:fixtures` | Every earlier backup restores; v9 structures to their expected views | planned |

## 13. Evidence recording

Under `evidence/D10/` (beside `drafting-lookups/`): `tdd-log.md` and `tdd-log/<task>.md`; `structural.md`, `provenance.md`; `critic-<n>.md`, `suite-runs/`, `ocr/`; `DECISIONS-PENDING.md`, `new-words.md`, `words-changed.md`, `tech-debt.md`, `data-additions.md`.

## 14. Progress

Status, not plan: editing this section is not a plan revision (decision 100, amended by decision 111). The main session alone edits it. The rows are in run order.

| Task | Level | Status | Commits |
|---|---|---|---|
| T10.1 | Light | Not started | |
| T10.2 | Full | Not started | |
| T10.3 | Full | Not started | |
| T10.3.1 | Standard | Not started | |
| T10.3.2 | Full | Not started | |
| T10.4 | Full | Not started | |
| T10.5 | Full | Not started | |
| T10.6 | Full | Not started | |
| T10.7 | Full | Not started | |
| T10.8 | Standard | Not started | |
| T10.9 | Full | Not started | |
| T10.10 | Full | Not started | |
| T10.11 | Full | Not started | |
| T10.12 | Full | Not started | |
| T10.13 | Full | Not started | |
| T10.14 | Full | Not started | |
| T10.15 | Full | Not started | |
| T10.16 | Full | Not started | |
| T10.17 | Full | Not started | |
| T10.18 | Full | Not started | |
| T10.19 | Standard | Not started | |
| T10.20 | Full | Not started | |
| T10.21 | Full | Not started | |
| T10.22 | Full | Not started | |
| T10.23 | Full | Not started | |
| T10.24 | Standard | Not started | |
| T10.25 | Standard | Not started | |
| T10.26 | Standard | Not started | |
| T10.27 | Standard | Not started | |
| T10.28 | Standard | Not started | |
| T10.29 | Gate | Not started | |
| T10.30 | Full | Not started | |
| T10.30.1 | Full | Not started | |
| T10.31 | Full | Not started | |
| T10.32 | Full | Not started | |
| T10.33 | Standard | Not started | |
| T10.34 | Full | Not started | |
| T10.35 | Standard | Not started | |
| T10.36 | Full | Not started | |
| T10.37 | Full | Not started | |
| T10.38 | Standard | Not started | |
| T10.39 | Standard | Not started | |
| T10.40 | Full | Not started | |
| T10.41 | Standard | Not started | |
| T10.42 | Standard | Not started | |
| T10.43 | Standard | Not started | |
| T10.44 | Gate | Not started | |

## Appendix: lookup commands and output

Every command and its whole output is in `evidence/D10/drafting-lookups/` (`A-names.md`, `B-shapes.md`, `C-checks.md`, `D-reads.md`, `E-texts.md`), taken at `de5a6138`. Section 1.6 gives what happens to each hit.
