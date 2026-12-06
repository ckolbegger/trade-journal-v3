# D10 prefactor: Trade Analysis and Valuation deepened, task breakdown

Status: **Agreed** by the user on 2026-12-04: plan decision 148, revision 141, tag `claude-opus-5.5-plan-r141`. Drafted 2026-12-04 from the settled design ([D10-prefactor-design.md](D10-prefactor-design.md), plan decision 147, revision 140) as [D10-prefactor-drafting-handoff.md](D10-prefactor-drafting-handoff.md) asks. O1 and O2 are answered (section 1.6) and W186 and W187 approved (section 1.7); revision 141 made the amendment notes of section 8. The implementing session starts from [D10-prefactor-handoff.md](D10-prefactor-handoff.md).

The prefactor runs **after D11 and before D10's breakdown is drafted** (decision 142). It starts from D11's tag, `claude-opus-5.5-d11` (`acc25e5c`). It changes product code, tests, the fixture view snapshots, one lint config and two tooling scripts. No stored data, schema, index or backup changes.

**Why.** D10 brings multi-leg Strategies. Today the code outside Trade Analysis answers "what does this Trade hold?" by reading the Plan's first Leg (76 reads, design record section 8), `evaluate` values a Trade from one "primary" frame chosen three different ways by its callers, and Valuation's "provisional or Marks?" choice, its meter and its Change are each built in several places, two of which disagree on screen (design record sections 2.1 and 2.2). Each of these would have to be patched Leg by Leg in D10.

**Goal.** Trade Analysis answers what a Trade holds (its Planned Legs, its Instrument Positions linked to them, its watched Instruments, its nearest expiration, whether it holds a stock or an option position, and its Trade Summary); `evaluate` takes one observation per required Instrument and reports each Instrument's price and its source; Valuation returns two named evaluations, `current` and `marks`, and builds the meter, the attention inputs and the Change once. Then four changes on screen, each its own task:
1. **The P&L card's since line while provisional, and every Change from the session just before** (Q1, Q19). While "Get latest prices" values a Trade, the line measures from the last Marks ("+$100.00 since Wed Oct 14", where today it repeats the Mark-to-Mark change); when the session just before has no figure, there is no since line and no meter tick, rather than a reach back to an older session.
2. **The Open list ranks by the prices it shows** (Q2). A Stop breached at the latest price moves its row up during the session, while the trader can still act.
3. **Trade Detail shows the meter while a contract is due for settlement** (Q17), as the Open list already does.
4. **The meter holds the expiration session's reading** (Q18, Q25) on Trade Detail, the Open list and the Daily Review card, labelled "at expiration, Fri Nov 20", from the day after expiration until the settlement is recorded.

---

## 1. Decisions and assumptions

### 1.1 What changes and what stays

| Today | After the prefactor |
|---|---|
| 76 reads of the Plan's Legs outside Trade Analysis; about 15 "is this an option Trade?" flags; one expiration per Trade from the Plan's first Leg. | `derive` returns the Planned Legs and the Instrument Positions linked to them, the watched Instruments, the nearest expiration and "holds a stock / an option position", each by lifecycle; every view and save result carries that answer; a lint rule blocks a `legs` read outside Trade Analysis and Trade Record (T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11). |
| `domain/trade-summary.ts` builds the Trade Summary from `legs[0]` and `positions`. | `derive` builds it by lifecycle; the file goes (T10P.4). |
| `evaluate` takes a `frame` and an `underlyingFrame`, with a "foreign Position" branch; it reports one `observation`, one `coverage` and one `staleContext`. | It takes one observation per required Instrument (a Provisional Price is its own kind) and reports each Instrument's price and source (T10P.12, T10P.13, T10P.14). |
| `valueTrade` returns the Mark-based evaluation plus a `ProvisionalValuation`; views and screens choose between them. | `valueTrade` returns `current` and `marks`; views and screens read them by name (T10P.15, T10P.18). |
| Five meter builds; the Change subtracted in UI props. | One meter function and one Change, in Valuation (T10P.16, T10P.17). |
| The four behaviours of section "Goal" as D11 left them. | The four changes on screen (T10P.19, T10P.20, T10P.21, T10P.22). |

**Stays unchanged:**
- **Stored data:** every store, index, record, the schema version and the backup format. Every `dump.json` stays byte-identical.
- **Screens through group 3** (T10P.1, T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11, T10P.12, T10P.13, T10P.14, T10P.15, T10P.16, T10P.17, T10P.18): nothing changes on screen except Restore's repair line, which names a repaired Trade as the lists do from T10P.4 (O2 (a)), and, from T10P.4, the Trade Summary of a Trade whose saved lifecycle disagrees with its facts, which follows the facts (decision 150, A370), and, from T10P.7, an option Execution of a Trade whose facts cannot be replayed, which reads without "to open" or "to close" (decision 151, A371), and, from T10P.12, the Today drawer's "Stale context" line for a held contract past its expiration, which no longer shows (decision 152, A372). Each of today's differences stays where it is until its group 4 task (design record section 7).
- **Facade operations:** names and requests. Result fields are removed or renamed only as section 1.3 lists, under decision 78's rule (A352).
- **Request counts:** every pinned request list passes unchanged, except `tests/integration/d7/query-count.test.ts:57-107`, which T10P.22 changes with the reason (section 1.5, Reads).
- **Mark-only consumers:** the Daily Review, the Plan Call, the Plan Exit check saved with an Action, settlement and a sale's measure never see a Provisional Price (ADR 0007, A346, AC-MARK-007).
- **Kept as D11 left it:** from a session's completion (30 minutes after the close) until its Marks are saved, the figures show "Mark missing" (design record section 6).
- **Glossary and specs:** no change; decision 147 made the 12 agreed spec changes already.
- **Left to D10** (design record section 3.1): one due settlement (`settlement[0]`), one Instrument in the Replay, charts and measures (`positions[0]`, `instruments` picks), and `MarksGrid.tsx:161`'s pick of the Replay's Instruments. (The `optionTrade` flags in `price-history.props.ts:74` and `journal.props.ts:143` go in T10P.10, A368.)

### 1.2 Decisions

Numbering continues from D11's: P189, A348, W186, decision 148.

| # | Question | Decision | Alternatives and tradeoff |
|---|---|---|---|
| P189 | **Where does a removed view field go, given section 7's order ("readers by area, then the UI props") and section 7.1's rule ("no field kept for now for a later task")?** | **With its last reader, all layers in one task.** A view field a screen reads can't leave the coordinator before the screen stops reading it, so each removal task moves every reader of the field, coordinator and UI alike, and regenerates the snapshots once. Group 1's area tasks are therefore cut by the field they remove: the Trade Summary (T10P.4), the expiration line (T10P.5), the Replay's Plan column (T10P.6), Execution words (T10P.7), the Review card (T10P.8), Trade Workflows and tools (T10P.9), and last the Detail's `plan.legs` with the option flags (T10P.10). | Coordinator tasks first, UI after: the old field would stay on the view between them, which section 7.1 forbids. |
| P190 | **Levels.** | Section 7's levels, raised where a task touches a higher level's paths (decision 122): T10P.10 (UI, but removes view fields and regenerates all 18 snapshots) and T10P.18 (UI, but removes the view's `provisional` figures in `trade-views.ts`) are Full, not Standard. T10P.1 (tooling) and T10P.11 (lint) are Light. Every other task is Full. | Keeping Standard: the snapshot regeneration and coordinator edits would run without the full tier. |
| P191 | **`evaluate`'s change and its callers (group 2).** | **T10P.12 changes `evaluate`'s input and output together, with every reader of the output fields it removes.** There is no primary any more, so `observation` can't survive the input change. In T10P.12 the six callers pass the frames they already read as the observation list; T10P.13 (Valuation) and T10P.14 (the Replay) then change what they read and pass. Nothing stands between them: no adapter, flag or second signature. | Input in one task, output in another: the output would need a made-up primary in between. All of group 2 in one task: too large to review (about 40 files). |
| P192 | **Names against the tooling** (handoff item 5.1). | Tasks `T10P.n`, evidence `evidence/D10P/`, tests `tests/integration/d10p/` and `e2e/d10p/`. `tdd.sh`, `ocr-record.sh`, `full-suite.sh`, `run-complete.sh`, `it-titles.sh`, `acceptance-commands.sh` and the hooks take these names as they are. Two gaps, closed by T10P.1 (Light) as D9.5's T95.1 closed P163's: `status.sh` and `progress-sync.sh` look for `plan/D10P-*.md`, so `D10P` finds nothing and plain `D10` would later pick up this file's Progress table; and no browser stage runs `e2e/d10p`. | Renaming this file `D10P-*.md`: breaks the handoff's agreed name and leaves `D10` matching the prefactor. |
| P193 | **The implementing session's scoped spec reading.** | **As the D7S prefactor did:** no spec-map retag and no reading-list file (`spec-reading-lists.py` reads a tag as a number after "D" and rejects a prefactor). A348 lists the ranges; the implementing handoff repeats them inline. | A `D10P` tag: needs a script change for one deliverable. |
| P194 | **The read for the held expiration reading** (handoff item 5.4). | **The caller's, one per distinct expiration-session date, never per row.** Where the session before is not the expiration session, the Open list and the Review's `assemble` open one more read session per distinct expiration-session date, `{ kind: 'Review', reviewDate }` with `withoutStale` (as the Open list's session-before read at `trade-views.ts:1002`), and value the affected rows at it in the same run. Detail and `getTrade` read nothing more: the Replay holds the expiration session. O1 was answered (a), the marker only, so no date is read for a tick. | Inside `valueTrade`: breaks `value-trade.test.ts:135` (`[]`) and reads per row. `historicalFrames` on the page's session: adds Stale lookups and puts the date into the Review's save binding (`daily-review.ts:604` avoids that). |
| P195 | **Lookups kept.** | The seven lookup outputs (about 1.2 MB, with every command) are saved in `evidence/D10P/drafting-lookups/`; section 1.5 holds their condensed tables. | Only the condensed tables: the commands behind them would be lost with the session's scratch folder. |
| P196 | **The gate** (Q24). | T10P.23: the unused-code audit, then F follow-ons (Full, deletions only, with their tests) for anything this prefactor made unused, then the full tier by `suite-runner`, then a browser critic briefed on the four changes. The benchmark runs after the gate and before the tag (decision 114), with no task row. | — |

### 1.3 Removal ledger (design record section 7.1)

Each name goes in the task that moves its last reader, with that task's tests; nothing waits for a later task. Each grep runs over `src tools tests e2e` unless it names files, and prints nothing once the task is done (exact commands in each task's verification).

| Removed | Last readers moved in the same task | Task |
|---|---|---|
| `DerivedTradeState.contractStatuses`, `ContractStatusEntry` (folded into each option Position) | `evaluate.ts:281-282,314,316`; `value-trade.ts:68`; `daily-review.ts:724,1127` | T10P.2 |
| `DerivedTradeState.legFulfillment` and Detail's `legFulfillment` (folded into each Planned Leg) | `trade-views.ts:753`, `plan-risk.props.ts:207`; `d2/scale-in.test.ts:39,45`, `d6/shortfall.test.ts:56,57,119`; 17 snapshots | T10P.2 |
| `domain/trade-summary.ts` (`plannedLongStockSummary`, `plannedTradeSummary`, `closedLongStockSummary`, `openTradeSummary`, `openLongStockSummary`, `optionSummary`); Trade Views' `plannedSummaryOf`, `closedSummaryOf`, `openSummaryOf`; `trade-views/trade-summary.test.ts` | `trade-views.ts:28,435,487-499,566,635,715,745,897`; `daily-review.ts:338,348,379`; `confirmed-detail.ts:29`; `restore.ts:617` (O2); the type at `backup-types.ts:133`, `app/types.ts:95`, `daily-review/types.ts`; doubles `option-detail-fixtures.ts:9`, `closed-detail-fixtures.ts:6` | T10P.4 |
| `ContractExpiration`, `expirationLineOf`, `optionContractOf`; Detail's and the save results' `contractExpiration` | `trade-views.ts:257,474,717,897,943`; `trade-workflows.ts:28,46,48`; `identity.props.ts:29`; `confirmed-detail.ts:11,30`; `d8p/detail.test.ts` (8 lines), `d7sp/trade-detail-finished.test.ts` (6 lines); doubles `option-detail-fixtures.ts:154,205`; 10 snapshots | T10P.5 |
| Trade Views' other Leg reads (`trade-views.ts:497,564,616,709`) | the same lines | T10P.5 |
| `ReplayPlanLeg`, `ReplayPlanTerms.legs` (renamed `plannedLegs`, the Planned Leg type), `entryPrice` (now `intendedEntry`) | `replay-series.ts:106-112,125,329-339,359,362,392`; `replay-view.ts:73-80,141`; `readout.props.ts:149,152,156,161,171,177`; `PlanBox.tsx:16,24,28,37`; `action-words.ts:15,35,36,45`; `replay-strip.ts:15`; `d9ar/plan-comparison.test.ts:27`, `d9ar/final.test.ts:62`; `support/replay-view-fields.ts:45`; 6 snapshots (44 keys) | T10P.6 |
| `executionWhat`'s Planned Leg lookup; `OwedReflection.legs`; the receipts' `executionWhat(…, plan.legs, …)` | `execution-line.ts:13`; `ExitReceipt.tsx:88`, `PositionChangeReceipt.tsx:93`, `ReviewReflections.tsx:86`, `trade-detail/Position.tsx:48,61,111,130`, `position.props.ts:16,77`; `daily-review.ts:882,899`, `daily-review/types.ts:336`; 12 snapshots | T10P.7 |
| `DailyTradeReview.expiration` (the card's first held option); `OwedTradeSummary.plan`'s copies; `optionSide` | `daily-review.ts:351,357` and the card's expiration pick; `daily-review.ts:378` (`figuresOf`'s contract, from `derive`'s answer until T10P.13 removes `figuresOf`); `daily-review/types.ts:394`; `closed-card.ts:15,39,48`; `now-box.props.ts`, `ReviewCard.tsx` (the expiration line); `d95/now-box.test.ts:29`; 6 snapshots | T10P.8 |
| Trade Workflows' Leg reads; the receipts' side reads; the tools' `postCommit.trade.plan.legs` reads | `record-position-change.ts:447-454`; `ExitReceipt.tsx:71`, `ExpirationReceipt.tsx:34`; `tools/fixtures-freeze.ts:199,355,465`, `tools/fixtures/freeze-seed6.ts:128`, `tools/capacity/measure-page.ts:801` | T10P.9 |
| `TradeDetailView.plan.legs` (and `PlannedTradeDetail`'s); the option flags: `optionTrade` in `today.props.ts`, `plan-risk.props.ts`, `price-history.props.ts` and `journal.props.ts` (A368), `isOption` in `conditions.props.ts`, `optionLeg` in `plan-risk.props.ts` and `Banner.tsx`, `LotMatchesTable`'s `option` prop | `trade-views.ts:245,865`; `confirmed-detail.ts:22`; every UI hit of section 1.5's Checks table not assigned elsewhere; `tools/capacity/measure-page.ts:313,546,1029`; section 3.8's integration reads of the view; doubles `option-detail-fixtures.ts:85,101,102,182`, `open-detail-fixtures.ts:73`; 18 snapshots | T10P.10 |
| `evaluate`'s `frame` / `underlyingFrame` input, `UncoveredObservation`, the foreign-Position branch, `coverageOf`, `underlyingForeign` / `underlyingUnavailable` / `markedWithUnderlying`; `TradeEvaluation.observation`, `.coverage`, `.staleContext`; Detail's `current.coverage` | `evaluate.ts:29-34,82-89,272-387,424,443,452,604,611`; `attention.ts:87,102`; `trade-views.ts:543,909,922`; `dated-line.ts:24`; `today.props.ts:289,295`; `needs-you.props.ts:64`; `now-box.props.ts:185`; section 1.5's integration reads; doubles; 16 snapshots | T10P.12 |
| The synthesized frames and `unreadObservations`; the `revisionId: 'provisional'` disguise; Daily Review's `figuresOf`; Detail's `mark`, `underlyingMark`, `underlyingMarkResolution` and `markProvenance` | `value-trade.ts:63-82,87-110`; `daily-review.ts:377,978`; `trade-views.ts:282,918-921`; `today.props.ts:104,288,294`; `d7/marks.test.ts:27,28`, `d7/missing-mark.test.ts:35,36`, `d4/expected-mark.test.ts:62`; doubles `option-detail-fixtures.ts:110,128,164,165`; 16 snapshots | T10P.13 |
| The Replay's choice of Instrument and its Estimates contract from the Plan | `replay-series.ts:240,460,465` | T10P.14 |
| `ProvisionalValuation` (`evaluation`, `markValued`, `prices`, `pricesAt` inside Valuation) and every "provisional, else Marks" merge | `value-trade.ts:87-102`; `trade-views.ts:924,928,1020,1022`; `today.props.ts:76,80,240`; `needs-you.props.ts:44,52`; `TradeList.tsx:346` | T10P.15 |
| `provisionalMeterOf`; the Open list's inline meter; `replayTrade`'s second `valueTrade` (`meterOf`, kept by decision 153, A373); the dead guards and the wrong comment | `trade-views.ts:462-470,600-602,1017-1020`; `daily-review.ts:386,725` call the one function; `conditions.props.ts:105` | T10P.16 |
| The Change's subtraction and its "is the previous Mark Yesterday's" check in UI props; the Settlement Due Underlying row's own change | `today.props.ts:77-90`; `trade-views.ts:520-528` | T10P.17 |
| The `provisional.prices.find` lookups; the view's `provisional` figures (`markValued`, `prices`, `pricesAt`, `provisionalFiguresOf`) | `today.props.ts:80,98-107`; `needs-you.props.ts`; `TradeList.tsx:242,350,353`; `TradeDetail.tsx`; `useLatestPrices.ts`; `trade-views.ts:604`; `d11/provisional.test.ts` (14 lines) | T10P.18 |
| The since line's read of the Replay's change; the Open list attention's Mark-only input; Detail's drop of the meter while due; the meter's "Settlement Due" reading after expiration | `pnl.props.ts:49`; `trade-views.ts:1023`; the `settlement.length > 0` check left by T10P.16; `TradeList.test.tsx:904-910` | T10P.19, T10P.20, T10P.21, T10P.22 |

Not removed (A356): `coveredSubtotal` (a figure, not a pick); `ReplaySession.change` and the Replay readout's, the journal cards' and the Review "Now" line's "since" (A357).

### 1.4 The answer's shape (indicative; the named task fixes the names)

```text
derive → DerivedTradeState (and IncoherentFacts, Planned Legs only)
  plannedLegs[]   id, role (StrategyRole), instrument, side, plannedQuantity (unsigned), intendedEntry, fulfillment     T10P.2
  positions[]     instrument, quantity (signed), openLots, servesPlannedLegs[], expiration?, contractStatus?              T10P.2
  watched[]       instrument, held, servesPlannedLegs[], underlyingOf (held, an Underlying only, or both)              T10P.3
  nearestExpiration?   date, status (Live | DueToday | PastExpiration), contracts[]   by lifecycle                   T10P.3
  holdsStock, holdsOption   by lifecycle                                                                            T10P.3
  executionEffects   Execution id → Opens | Closes, from Lot matching                                                T10P.3
  summary   TradeSummary (decision 48's Stock and Option variants), by lifecycle                                    T10P.4

evaluate({ state, observations[], nextSessionDate? }) → TradeEvaluation                                              T10P.12
  observations[]   one per state.observationRequirements entry: Mark | Missing | AcknowledgedUnavailable | NotCovered | ProvisionalPrice
  instruments[]    instrument, held (servesPlannedLegs[]) or Underlying only, price: Mark {session, source, revision}
                   | ProvisionalPrice {time} | none {reason, olderMark?}

valueTrade → { state, current, marks, settlement, datedLine? }                                                       T10P.15
meter(current, before?), change(now, before)   Valuation functions the coordinators call with evaluations in hand   T10P.16, T10P.17
```

Every view and save result carries the `derive` answer as one object (design record section 3.6). Save results already carry it as `postCommit.derivation`.

### 1.5 Lookups (drafting guide)

The full outputs, with every command run, are in `evidence/D10P/drafting-lookups/` (P195): `A-names-tooling.md`, `B-shapes.md`, `C-checks-names.md`, `D-valuation-reads.md`, `E-texts-screens.md`, `F-evaluate-derive.md`, `G-specs-sweep.md`, and `legs-rule.config.js.txt`, the throwaway lint config (renamed so the project lint skips it). All were taken at `acc25e5c`; line numbers below are that tree's.

**Checks.** The throwaway rule (design record section 3.9; five `no-restricted-syntax` selectors: `MemberExpression[computed=false][property.name='legs']`, `MemberExpression[computed=true][property.value='legs']`, `ObjectPattern > Property[key.name='legs']`, `ObjectPattern > Property[key.value='legs']`, `TSIndexedAccessType[indexType.literal.value='legs']`; allowed in `src/domain/trade-analysis/**`, `src/modules/trade-record/**` and tests) gave **73 hits**: 65 in 25 `src` files and 8 in 3 `tools` files (63 dot reads, 2 destructurings, 8 indexed types). Each hit and the task that removes it:

| Task | File | Lines |
|---|---|---|
| T10P.2 | `src/ui/cockpit/drawers/plan-risk.props.ts` | 208 |
| T10P.4 | `src/coordinators/daily-review/daily-review.ts` | 338, 348 |
| T10P.4 | `src/coordinators/trade-views/trade-views.ts` | 487, 491 |
| T10P.4 | `src/coordinators/workspace/restore.ts` | 617 |
| T10P.4 | `src/ui/screens/confirmed-detail.ts` | 29 |
| T10P.5 | `src/coordinators/trade-views/trade-views.ts` | 474, 497, 564, 616, 709 |
| T10P.6 | `src/coordinators/daily-review/replay-strip.ts` | 15 |
| T10P.6 | `src/ui/cockpit/replay/readout.props.ts` | 152, 156, 161, 171, 177 |
| T10P.6 | `src/ui/screens/action-words.ts` | 15, 35, 45 |
| T10P.6 | `src/ui/screens/PlanBox.tsx` | 16, 24 |
| T10P.7 | `src/coordinators/daily-review/daily-review.ts` | 882 |
| T10P.7 | `src/ui/cockpit/drawers/position.props.ts` | 16, 77 |
| T10P.7 | `src/ui/screens/ExitReceipt.tsx` | 88 |
| T10P.7 | `src/ui/screens/PositionChangeReceipt.tsx` | 93 |
| T10P.7 | `src/ui/screens/ReviewReflections.tsx` | 86 |
| T10P.7 | `src/ui/screens/trade-detail/Position.tsx` | 48, 111 |
| T10P.8 | `src/coordinators/daily-review/daily-review.ts` | 351, 357, 378 |
| T10P.9 | `src/coordinators/trade-workflows/record-position-change.ts` | 447 |
| T10P.9 | `src/ui/screens/ExitReceipt.tsx` | 71 |
| T10P.9 | `src/ui/screens/ExpirationReceipt.tsx` | 34 |
| T10P.9 | `tools/capacity/measure-page.ts` | 801 |
| T10P.9 | `tools/fixtures-freeze.ts` | 199, 355, 465 |
| T10P.9 | `tools/fixtures/freeze-seed6.ts` | 128 |
| T10P.10 | `src/coordinators/trade-views/trade-views.ts` | 245, 865 |
| T10P.10 | `src/ui/cockpit/drawers/plan-risk.props.ts` | 20, 36, 54, 73, 130, 159, 194 |
| T10P.10 | `src/ui/cockpit/drawers/position.props.ts` | 64 |
| T10P.10 | `src/ui/cockpit/drawers/today.props.ts` | 220, 307 |
| T10P.10 | `src/ui/cockpit/rail/conditions.props.ts` | 21, 24, 28 |
| T10P.10 | `src/ui/cockpit/rail/identity.props.ts` | 27 |
| T10P.10 | `src/ui/cockpit/rail/needs-you.props.ts` | 42, 43 |
| T10P.10 | `src/ui/cockpit/rail/pnl.props.ts` | 31, 43, 67 |
| T10P.10 | `src/ui/screens/confirmed-detail.ts` | 22 |
| T10P.10 | `src/ui/screens/PlanCheck.tsx` | 9 |
| T10P.10 | `src/ui/screens/PositionChangeFormBody.tsx` | 314 |
| T10P.10 | `src/ui/screens/trade-detail/Banner.tsx` | 23 |
| T10P.10 | `src/ui/screens/trade-detail/words.ts` | 20 |
| T10P.10 | `tools/capacity/measure-page.ts` | 313, 546, 1029 |

By task: T10P.2 1, T10P.4 6, T10P.5 5, T10P.6 11, T10P.7 8, T10P.8 4, T10P.9 8, T10P.10 30. Every hit is gone before T10P.11 adds the rule. Notes:
- **11 hits read Trade Analysis's own field**, `ReplayPlanTerms.legs` (`replay-series.ts:125`), not the stored Plan: `replay-strip.ts:15`, `PlanBox.tsx:16,24`, `action-words.ts:15,35,45`, `readout.props.ts:152,156,161,171,177`. T10P.6 renames it `plannedLegs` (design record section 3.9: Trade Analysis's own fields avoid the bare name).
- **The rule's blind spot** is a value that left a `.legs` read and travels on under another name (a parameter, a local, a copy): `trade-summary.ts:43-57`, `record-position-change.ts:449,454`, `execution-line.ts:13`, `Position.tsx:61,130`, `daily-review.ts:899`, `words.ts:24`, `PlanCheck.tsx:16,20-23`, `closed-card.ts:15,39,48`. Each has its `.legs` read caught upstream, and its task removes both.
- **Not hits, and staying:** `PlanForm.tsx:230` (writing a Plan), `bench-generator.ts:511,593,1147-1175` (a build type and a local Instrument list from facts), `NowBox.tsx:61,65,118` (a DOM ref named `legs`), `src/modules/trade-record/*` and `src/domain/strategy/index.ts:27-28` (owner).
- The selectors go into every config entry that sets `no-restricted-syntax`, including `wordingWithExpirationRules` in `eslint.config.js` (a later entry replaces an earlier one's options).

**Names.** `grep -rnF --exclude-dir=worktrees '<name>' tools src e2e tests .claude` for each name the ledger removes (section 1.3). `.claude/` has no hit for any name. Product hits (test hits are in `C-checks-names.md`, Part 2):

| Name | Product hits | Task |
|---|---|---|
| `trade-summary` (import path) | `confirmed-detail.ts`, `restore.ts`, `backup-types.ts`, `daily-review.ts`, `daily-review/types.ts`, `trade-views.ts`; doubles `option-detail-fixtures.ts`, `closed-detail-fixtures.ts` | T10P.4 |
| `plannedTradeSummary` 7, `openTradeSummary` 7, `closedLongStockSummary` 5, `plannedLongStockSummary` 3, `openLongStockSummary` 2, `plannedSummaryOf` 3, `closedSummaryOf` 3, `openSummaryOf` 3 | `trade-views.ts`, `daily-review.ts`, `confirmed-detail.ts`, `restore.ts`, `trade-summary.ts` | T10P.4 |
| `ContractExpiration` 7, `expirationLineOf` 7, `optionContractOf` 3 | `trade-views.ts`, `trade-views/index.ts`, `trade-workflows.ts` | T10P.5 |
| `executionWhat` 9 (its `legs` parameter) | `ExitReceipt.tsx`, `ReviewReflections.tsx`, `Position.tsx`, `execution-line.ts`, `PositionChangeReceipt.tsx` | T10P.7 |
| `OwedReflection` (field `legs`, `types.ts:336`) | `daily-review.ts:882,899`, `ReviewReflections.tsx:86` | T10P.7 |
| `optionSide` 5 | `ExitReceipt.tsx` (2), `daily-review/types.ts`, `daily-review.ts`; test `ReviewOwed.test.tsx` | T10P.8 |
| `sessionsLeft` (proxy for `DailyTradeReview.expiration`) | `now-box.props.ts`, `DayCard.tsx` (the Day card's own `expirations` list, which stays), `daily-review/types.ts`, `daily-review.ts` | T10P.8 |
| `optionTrade` (-w) | `today.props.ts` 22, `plan-risk.props.ts` 2, `price-history.props.ts` 4, `journal.props.ts` 2 (T10P.10, A368); `MarksGrid.tsx` 2 (left to D10, section 1.1); `tools/fixtures-freeze.ts` 6 (a fixture helper of the same name, stays) | T10P.10 |
| `isOption` (-w) | `conditions.props.ts` 4 (T10P.10); `PlanForm.tsx`, `mark-slip.ts`, `bench-generator.ts` (unrelated locals, stay) | T10P.10 |
| `optionLeg` 4 | `plan-risk.props.ts:194`, `Banner.tsx:23` | T10P.10 |
| `LotMatchesTable` `option` prop | `LotMatchesTable.tsx:23,35,50,51`; passed at `position.props.ts:64`, `ExitReceipt.tsx`, `ExpirationReceipt.tsx` | T10P.10 |
| `staleContext` | `evaluate.ts` 2, `dated-line.ts`, `trade-views.ts`, `today.props.ts` (`market-data.ts`'s `staleContextOf` is another function, stays) | T10P.12 |
| `observationsOf`, `unreadObservations` 4, `revisionId: 'provisional'` 1 | `value-trade.ts:63,106-110,127,94` (`bench-generator.ts:684,1260` and the e2e helper of the same name are other functions, stay) | T10P.13 |
| `figuresOf` (-w) | `daily-review.ts:377,978` (`pnl.props.ts:84,87` and `replay-series.ts:222,423` are other functions, stay) | T10P.13 |
| `underlyingMarkResolution`, `markProvenance` 3; Detail's `underlyingMark` (`trade-views.ts:282,920`) | `trade-views.ts`, `today.props.ts` (the Replay plot's `underlyingMark`, `settlement.ts` and `expiration-standing.ts` parameters are other fields, stay) | T10P.13 |
| `ProvisionalValuation` 7, `provisionalOf` (`value-trade.ts`) | `trade-views.ts`, `valuation/index.ts`, `value-trade.ts` (`TradeDetail.tsx`'s `provisionalOf` is a UI helper; T10P.18 checks it) | T10P.15 |
| `provisionalMeterOf` 2, `meterOf` (`trade-views.ts:464,965`; kept by decision 153, A373) | `trade-views.ts` (the test and e2e `meterOf` helpers are unrelated, stay) | T10P.16 |
| `markValued` 18, `pricesAt` (-w) 19, `provisional.prices.find` 1 | `today.props.ts`, `TradeList.tsx`, `TradeDetail.tsx`, `useLatestPrices.ts`, `trade-views.ts`, `value-trade.ts`; `pricesAtLine` (the words) stays | T10P.15 (inside Valuation), T10P.18 (views and screens) |

**Shapes** (`B-shapes.md`, by walking each `tests/fixtures/*/expected-views.json`). `compareSnapshot` (`tools/fixtures/snapshot-compare.ts:9-20`) passes an added field and fails a removed or renamed one, so only removals and renames need a regeneration. No `dump.json` or backup changes.

| Field | Fixture files | Task |
|---|---|---|
| Detail `plan.legs` (always one Leg) | all 18 | T10P.10 |
| Detail `legFulfillment` | 17 | T10P.2 |
| Detail `contractExpiration` | 10 (workspace-v7, v7-seed6, v8, v8-provider; backup-v6-blocked, v7, v7-seed6, v8, v8-provider) | T10P.5 |
| Replay `planColumn.terms.legs` (`entryPrice`, 44 keys) | 6 (workspace-v7-seed6, v8, v8-provider and their backup twins). Section 3.8 of the design record says 18; only these six carry a Review card's `replay` | T10P.6 |
| `OwedReflection.legs` | 12 | T10P.7 |
| `DailyTradeReview.expiration` | 6 | T10P.8 |
| `TradeEvaluation.observation`, `.coverage` (5 paths), `.staleContext` (2 paths); Detail `current.coverage` | 16 (all but v1, v2) | T10P.12 |
| Detail `current.mark`, `underlyingMark`, `underlyingMarkResolution` (6 files) | 16 | T10P.13 |
| Trade Summary (`Stock` and `Option` variants, 7 paths) | all with summaries; **stays equal**: the values follow today's rules | T10P.4 (no regeneration expected) |
| `OwedTradeSummary.plan`, `optionSide`, `provisional` / `markValued` / `prices` / `pricesAt` | none | — |
| `coveredSubtotal` | 17 | stays (A356) |

Snapshot consumers that fail until regenerated (no edit): `verify:fixtures`; `d7s/migration.test.ts:41`, `d8/round-trip.test.ts:113`, `d8r/restore.test.ts:31`, `d8/blocked.test.ts:60` (section 3.8's four), and also `d2/migration.test.ts:75,202`, `d4/migration.test.ts:53`, `d5/migration.test.ts:43`, `d6/migration.test.ts:49`, `d7/migration.test.ts:38`, `d11/migration.test.ts:57,86`, `d11/restore-v8.test.ts:56,71,87`, `src/coordinators/workspace/migration.test.ts:116,370,371`, `src/persistence/schema-v8.test.ts:196`.

Integration reads and test doubles each task edits under decision 78's rule (A352). Section 3.8's list still matches line for line; the lines marked † are missing from it:

| Task | Reads |
|---|---|
| T10P.2 | `d2/scale-in.test.ts:39,45`, `d6/shortfall.test.ts:56,57,119` (Detail `legFulfillment`, now the Planned Leg's); `d2/responses.test.ts`†, `d7/entry-window.test.ts`† (`postCommit.derivation.legFulfillment`) |
| T10P.4 | doubles `option-detail-fixtures.ts:9,102,134,186`†, `closed-detail-fixtures.ts:6,21`† (the summary builders) |
| T10P.5 | `d8p/detail.test.ts:18,29,43,54,55,71,84,85`†, `d7sp/trade-detail-finished.test.ts:21,31,41,53,67,80`†; doubles `option-detail-fixtures.ts:154,205`† |
| T10P.6 | `d9ar/plan-comparison.test.ts:27`, `d9ar/final.test.ts:62`; `support/replay-view-fields.ts:45`† |
| T10P.8 | `d95/now-box.test.ts:29`† |
| T10P.10 | `d1/confirm-plan.test.ts:29` (`view.plan` compared whole), `d7/lifecycle.test.ts:111`, `d2/query-count.test.ts:32`, `d2/support.ts:121`, `d4/query-count.test.ts:90`, `d5/query-count.test.ts:44,94`, `d5r/query-count.test.ts:47,96`, `d2/scale-in.test.ts:39,45` and `d6/shortfall.test.ts:56,119` (the Planned Leg id), `d7/entry-window.test.ts:98`; doubles `option-detail-fixtures.ts:85,101,102†,182`, `open-detail-fixtures.ts:73`. Reads of the stored record (`postCommit.trade.plan.legs` at `d1/confirm-plan.test.ts:29`, `d7/lifecycle.test.ts:32`, `support/replay-series-stack.ts:48`, `support/review-fixture.ts:115`, `support/closed-trade-review-fixture.ts:106`) and of commands a test built stay: tests are allowed places for the lint rule. |
| T10P.12 | `d7/missing-mark.test.ts:83,91`†, `d4/expected-mark.test.ts:63,64`†, `d7sp/review-valuation.test.ts:35,38`†; doubles calling `evaluate`: `open-detail-fixtures.ts:63,103,105,116,118,131,140,143,144`†, `option-detail-fixtures.ts:72,125-128,167,181,206`†, `closed-detail-fixtures.ts:17,20,26`† |
| T10P.13 | `d7/marks.test.ts:27,28`†, `d7/missing-mark.test.ts:35,36`†, `d4/expected-mark.test.ts:62`†; doubles `option-detail-fixtures.ts:110,128,164,165`†; the Review card's `frame`, if `figuresOf` built it: `d11/open-recovery.test.ts:54,55,102`†, `d5r/shared-mark.test.ts:32`† |
| T10P.18 | `d11/provisional.test.ts:93,94,108,111,112,138,139,140,159,182,188,206,211,217`† |

The `tools/` readers (`measure-page.ts:313,546,801,1029`, `fixtures-freeze.ts:199,355,465`, `freeze-seed6.ts:128`) run under no `verify:*` script; `verify-fixtures.ts`, `fixture-views.ts`, `snapshot-compare.ts`, `workspace-fixture.ts` and `fixtures-freeze-backup.ts` read no removed field.

**Reads** (`D-valuation-reads.md`; code reading, each count pinned by a named case when the task runs). Every pinning file was checked: `d2`, `d4`, `d5`, `d5r`, `d6`, `d7` (two files), `d7sp`, `d8p`, `d8r`, `d9`, `d9ar`, `d9r2`, `d11`, `d95` query counts, and the unit counts in `daily-review`, `trade-views` and `valuation`.
- **The Valuation deepening adds no request.** `current` and `marks` come from frames already read (`value-trade.ts:87-102`); the meter, the attention inputs and the Change are built from evaluations in hand; Detail's before is the Replay's session before (`trade-views.ts:468`), and the Open list's is `earlier[i]` (`:1009`). Two conditions: the Open list keeps its session-before read even when every row is provisional (`provisional.test.ts:313` pins equal requests across a press, A361), and `getTradeDetail` never reads the session before (it would add one `meta.get` and one `observations.getAll` and break `d7/query-count.test.ts:141`, `d8p/replay-query-count.test.ts:18,22`, `d8r/query-count.test.ts:19`).
- **Removing `replayTrade`'s second `valueTrade`** (T10P.16) changes no pinned list: in each it is a cache hit. For an option Trade whose figures need a dated line it can make one date read today (`value-trade.ts:131,139-146`), so removing it can only remove requests; no pin covers that case.
- **The held expiration reading** (T10P.22, P194). Detail: none (the Replay ends at the expiration session, `assemble-replay.ts:59-64,177-178`; `sessions.at(-1)` is that session and `at(-2)` the one before). `getTrade`: none (it builds no card meter). Open list and the Review's `assemble` (`open` and each save's re-read): none when the session before is the expiration session (the first session after expiration); otherwise one `meta.get` and one `observations.getAll` per distinct expiration-session date, never per row.

O1 was answered (a), the marker only; the counts below are for that answer.

| Pinned list | Today | With the held marker |
|---|---|---|
| `d7/query-count.test.ts:58-59` `twoTrades`, `fourTrades` (all expiring Fri 11-20; Review open Mon 11-23) | tally `:93`: `meta.get` 14, `observations.getAll` 2 | unchanged (11-20 is the session before) |
| `d7/query-count.test.ts:60` `twoDates` (two expiring 11-20, two 11-13) | equals `twoTrades` (`:104`); `[GET_ALL, GET_ALL]` (`:106`) | +1 `meta.get`, +1 `observations.getAll` (11-13); breaks `:100`, `:104`, `:106` |
| `d7/query-count.test.ts:132-152`, `d8r/query-count.test.ts:56-61` (Detail, due) | — | unchanged |
| `value-trade.test.ts:131-135` (`[]`) | — | unchanged: the read is the caller's |
| Every Open list pin (`d2`, `d4`, `d7/open-list-query-count`, `d9` I9.11, `open-order.test.ts`, `provisional.test.ts`) | — | unchanged: none has a row past expiration, so T10P.22 adds a new count case |

No pinned Open list count has a row past expiration. Unit cases that watch Market Data without a request list stay: `current-evaluation.test.ts:194-222` counts only `Current` sessions (so the new read must not use a `Current` context, A360); `settlement.test.ts:274-306` holds a contract with no expiration session in the calendar (A362).

**Texts** (`E-texts-screens.md`; for each string group 4 changes, the old string grepped in `e2e/`, `tests/` and `src/**/*.test.*`):

| String (where built) | Expectations that change | Expectations that stay |
|---|---|---|
| Since line "+$169.35 since Mon Oct 12" (`pnl.props.ts:60`, W3, `D08P:166`), from `replay.sessions.at(-1).change` (`:49`) | `TradeDetail.test.tsx:167,201,226,883`: their fixture has no Wed 10-14 figure, so under Q19 there is no line; T10P.19 gives the fixture a Wed figure or re-points the four cases at another replay-only text, and records why. New: the line while provisional; no line when the session just before has no figure | `e2e/d8p/cockpit.spec.ts:57`, `e2e/d8r/rail.spec.ts:32`, `pnl.props.test.tsx:47-50,60` (value kept; input reshaped) |
| The Replay's own "since" (readout, W48 since line, journal cards, the Review "Now" line; `replay-series.ts:204`) | none | all stay (A357): `e2e/d9/gaps.spec.ts:18-19`, `d9/gaps.test.ts:41,56`, `d8p/replay.test.ts:55,59`, `e2e/d8p/history.spec.ts:70,74` |
| Marks table Change "+0.50" / "+$0.30" / "—" (`today.props.ts:77-90`, W29) | none in value; new cases at Valuation for the provisional Change before the UI subtraction goes | `e2e/d8r/today.spec.ts:16-17,30-31,39-40,54-55`, `e2e/d4/expected-mark.spec.ts:38`, `e2e/d8p/states.spec.ts:52,83,156`, `e2e/d8r/states.spec.ts:52-53`, `today.props.test.ts:127,195,209,223,237,360,375,438` (inputs reshaped) |
| Meter "Up from +$850.00 on Thu Nov 12." (`meter.tsx:27,39-42`, W51); "Session before {P&L} on {date}." (`meter.tsx:40`, no approved row; unchanged) | the Open row gains a tick when nothing was held at the earlier close (Q19 case 2; no existing case) | `e2e/d9/open-list.spec.ts:10-13`, `e2e/d9/meter-detail.spec.ts:8,18-19,43`, `meter.test.tsx:137,146`, `meter.test.ts:68`, `replay-trade.test.ts:447-461`, `open-order.test.ts:183,225`, `provisional.test.ts:261`, `d11/provisional.test.ts:142`; `d9/meter.test.ts:54` and `open-order.test.ts:186` (Open meter equals the Review's; both fixtures held a position at the earlier close) |
| "In the Review's order" (`TradeList.tsx:257`, W52, `D09:185`) | `provisional.test.ts:222-239` ("should keep the Open list attention order from the Mark-based valuation") becomes the new rule. New: the note's provisional words (W186). D11's "A347 checks" are only comments (`provisional.test.ts:16`, `TradeListLatestPrices.test.tsx:12`) | `TradeList.test.tsx:887-891,930`, `e2e/d9/open-list.spec.ts:35,41`, `e2e/d95/open-list.spec.ts:14`, `open-order.test.ts` (all), `e2e/d11/provisional.spec.ts:33,164` |
| Detail's meter while due: absent (`trade-views.ts:467`) | none pins the absence; new cases | `e2e/d8r/responsive-a11y.spec.ts:122` must pass axe and layout with the added meter; `d9/lifetime.test.ts:54` |
| The meter after expiration: "Settlement Due: MNO Nov 20 $45 Put" (`calculation-words.ts:60-63`, via `meter.props.ts:26`), empty track | `TradeList.test.tsx:904-910` (the row's meter named by the Settlement Due reason) changes; `:894-901` is checked (it stays if a `SettlementDue` "now" still reaches the meter for a contract with no expiration session, A362). New: "at expiration, Fri Nov 20" (W187, no existing expectation) | `e2e/d9/open-list.spec.ts:52-69` (R-DALE-U has no Fri 11-20 Marks, so the held state is the empty track: its assertions stay; its header comment `:8` is reworded); `calculation-words.test.ts:162`, `pnl.props.test.tsx:165,174`, `e2e/d8p/states.spec.ts:58`, `e2e/d7/settlement-due.spec.ts:48,51` (the P&L still reads "Settlement Due") |

### 1.6 Questions left open at drafting

Asked one at a time; each answer is recorded here and in section 9 before the next is asked.

| # | Question | Answer |
|---|---|---|
| O1 | **Does the held expiration reading keep its tick?** The agreed text (item 3.2) says the meter "holds the expiration session's reading, labelled with that date". (a) **The marker only** (recommended): the marker stays where it stood at the expiration session's close and its label replaces the "Up from … on …" sentence; the Open list and the Review read one more date only when the session before is not the expiration session. (b) **The marker and its tick**, exactly as the expiration session showed it: one more date per distinct expiration date on every session after expiration, including the first; `d7/query-count.test.ts` `:93`, `:98`, `:99` change too. | **(a), the marker only** (2026-12-04). |
| O2 | **Restore's repair line** (`restore.ts:617`, `RestorePreview.tsx:74`) names each repaired Trade by its *planned* Trade Summary. With `trade-summary.ts` gone, the Summary comes from `derive` by lifecycle. (a) The repair line takes the lifecycle Trade Summary, as every list does (a visible change, in group 1, for a repaired Open or Closed Trade: for a plan of 100 XYZ at $50.00 with 60 shares held at $50.20, the line names the 60 shares at $50.20 where today it names the planned 100 at $50.00). (b) The repair line keeps the planned Summary: `derive` also answers the Planned Trade Summary for any lifecycle (one more field read by one caller). No test pins the words (`d8/repairs.test.ts:95` maps the line without its summary). | **(a), the lists' description** (2026-12-04). |

### 1.7 New words (approved by the user on 2026-12-04, as written)

| # | Where | Proposed words | Nearest approved row |
|---|---|---|---|
| W186 | The Open list's note under "Open Trades" while any row is valued from Provisional Prices (T10P.20) | "In the Review's order, at the latest prices" | W52 "In the Review's order" (`D09-trade-replay.md:185`) |
| W187 | The meter's label and sentence while it holds the expiration session's reading, on Trade Detail, the Open list and the Review card (T10P.22) | Label "at expiration, Fri Nov 20"; sentence "At expiration, Fri Nov 20." in place of "Up from … on …." | W51 "Up from +$850.00 on Thu Nov 12." (`D09-trade-replay.md:184`); W90 "Fri Nov 20 · expired" (`D09.5-daily-review-redesign.md:256`); W25 "Expired Fri Nov 20" (`D08R-trade-detail-refactor.md:147`) |

No other screen text changes. The since line keeps W3's form while provisional; the card's existing "Prices at … · provisional" line labels it (`ui-contract.md`: a provisional figure replaces the Mark-based one and is labelled), A364.

### 1.8 Working assumptions

| # | Assumption |
|---|---|
| A348 | **Reading** (decision 45, P193): the drafting guide's full `specs/` reading is scoped, as A189 scoped the D7S prefactor's, to: `glossary.md` 41 to 71, 123 to 136, 150 to 185, 198 to 200, 206 to 212 and 237; ADRs 0001, 0003 and 0007 (with both amendments); `overview.md` 9 to 23, 98 to 121, 160 to 171 and 266 to 273; `trade-analysis.md` 1 to 52, 64 to 94, 102 to 110 and 126 to 141; `trade-views-and-reporting.md` 24 to 95 and 165 to 172; `market-data.md` 25 to 52, 87 to 99 and 140 to 142; `daily-review.md` 17 to 80 and 137 to 141; `trade-workflows.md` 84 to 92; `workspace.md` 161 to 167; `ui-contract.md` 47 to 56, 82 to 96 and 123 to 125; `delivery-contract.md` 105 to 122; `acceptance-contract.md` AC-SET-003, AC-SET-005, AC-REV-002, AC-MARK-007, AC-CALC-002, AC-CALC-003, AC-UI-002 and AC-PERF-001; `trade-record.md` 42 to 54 and `reference-catalog.md` 80. The ranges are at `claude-opus-5.5-plan-r140`. |
| A349 | **No spec contradiction** (`G-specs-sweep.md`): the 12 changes of decision 147 agree with every other spec text. Cautions carried into the tasks: the held reading is the expiration session's dated valuation, never Marks carried forward (`market-data.md:50`); reads per date, never per row (`delivery-contract.md`); a provisional figure never enters a replay (ADR 0007); the meter on Detail needs a text equivalent (AC-UI-002); the Trade Summary type is never a bare `Summary` (`trade-record.md:50`, whose `Summary` projection is another thing). |
| A350 | **One entry per Instrument stays.** `positions` keeps one entry per exact Instrument (glossary, Instrument Position). Screens that pick `positions[0]` or `settlement[0]` stay as they are (section 1.1, left to D10). |
| A351 | **A Planned Leg's planned quantity is unsigned, with its side** (design record section 3.2), as the Replay's Plan column and `plannedContracts` already give it (`replay-series.ts:331`, `derive.ts:753-756`). The stored fact keeps its signed quantity (`'-2'`), and the glossary's Planned Leg row ("signed quantity") describes the stored Plan, so it stays (decision 69). |
| A352 | **Decision 78's rule covers the newly found reads.** Section 3.8 of the design record lists the integration reads of the Plan's Legs; the lookups found more reads of removed fields (section 1.5, Shapes, marked †) and more test doubles in `tests/support/`. Each is edited under the same rule, in the task that removes its field: only the read and the expected shape change, every value and every assertion's meaning stays, and the evidence lists old and new. Any other change to an integration test is a stop-and-ask; browser tests stay unchanged except where a group 4 task changes the behaviour they check. |
| A353 | **Unit tests that derive without a valuation date** and pass a frame (`evaluate.test.ts:11-12`, 16 calls in `evaluate-option.test.ts`, `attention.test.ts:30-31`, and the three detail doubles) get a valuation date in T10P.12; without one, `observationRequirements` is empty (`derive.ts:1113`) and their observations would be ignored. Each such rewrite keeps its expected values. |
| A354 | **Nothing required** (a Planned Trade, a flat or Closed Trade, a contract past expiration): `evaluate` takes its date from `state.valuationDate` and reports no Instrument entries; Settlement Due still comes from the option Position's status. Today's made-up `NotCovered` or `Missing` coverage for these Trades goes (`value-trade.test.ts:176`, `current-evaluation.test.ts:401`, `trade-views.ts:909` are rewritten in T10P.12 and T10P.13, listed). No screen reads that coverage (`grep -rn '\.coverage\b' src/ui`: none). |
| A355 | **Detail's `legFulfillment` goes** (T10P.2): each Planned Leg carries its fulfillment, and the Plan and risk drawer reads it there. |
| A356 | **`coveredSubtotal` stays**: a figure of the evaluation, not a pick of one Instrument, and not on section 7.1's list. |
| A357 | **The Replay's own changes stay** (`ReplaySession.change`, `replay-series.ts:188-205`): the readout, the W48 since line, the journal cards and the Review's "Now" line keep reaching back over a session with no figure. Section 5.3 of the design record names four figures (the P&L card's since line, the Marks table's Change, the meter's tick on Detail and on the Open list); only those move. |
| A358 | **Group 3 leaves today's differences in place** (design record section 7): through T10P.18 the since line still reads the Replay's change, the Open row has no tick when nothing was held at the earlier close, Detail drops the meter while due, and the meter reads "Settlement Due" after expiration. Each group 4 task moves its rule into Valuation and deletes the old code. |
| A359 | **An Execution opens or closes, never both.** No Trade can cross through zero before D10 (a sale larger than the holding is rejected), so `executionEffects` has two values. |
| A360 | **The held reading's read** (P194) is a separate read session the caller opens, `{ kind: 'Review', reviewDate }` with `withoutStale`, never a `Current` context and never inside `valueTrade`. |
| A361 | **The Open list keeps its session-before read while provisional**, so a press of "Get latest prices" changes no request list (`provisional.test.ts:290-315`). |
| A362 | **A contract with no expiration session in the calendar** (outside session-policy coverage; `settlement.test.ts:274-306`) has no held reading: its meter reads "Settlement Due", as today. |
| A363 | **`observationRequirements` is not de-duplicated** (`derive.ts:686-693`). No Trade can hold a stock and an option on it before D10, so a duplicate can't arise; `evaluate` keys its observations by Instrument. Noted for D10's breakdown. |
| A364 | **No new provisional label.** The since line, the Change and the meter while provisional sit under the existing "Prices at … · provisional" line (W157); the critic checks each reads as provisional (`ui-contract.md`). |
| A365 | **Detail's meter has two producers and one builder.** A Replay never holds a Provisional Price (ADR 0007), and `getTradeDetail` never reads the session before (Reads). So Valuation's one meter function (not a field of `valueTrade`'s result: its before comes from a second valuation or from the Replay) is called by the coordinators where that before is in hand: `getTradeDetail` while provisional (before = `marks`), `replayTrade` on Marks alone (before = the Replay's session before). The Conditions card shows the Detail view's meter when it has one, else the Replay's: a choice by presence, not a "provisional, else Marks" rule. The Change on Detail follows the same split (T10P.17). |
| A366 | **The Review card's dated-line meter** (`daily-review.ts:385-387`, a fifth build found by the lookups) uses the same function, with no before. |
| A367 | **Fixture snapshots are regenerated** through the app's own code (decision 78) by the task that removes or renames a field, never by hand; the evidence holds the `git diff --stat` and the field list. A value that changes in a regeneration is a defect. |
| A369 | **Cases use only Trades the app can record today** (decision 149, revision 142, the user's answer to the implementing session's Q1, option (a), 2026-12-04). No assignment can be recorded before D20 (decision 10), so the four cases of T10P.2 and T10P.3 that described an assigned O-S are replaced by the same rules on O-S Closed by its Expiration: T10P.2's put Position back at 0 still serves its Planned Leg; T10P.3's holds-answers for a Closed O-S (option yes, stock no) and its watched Instruments (the put held earlier, MNO an Underlying only). The case "both yes for that Trade Closed after the shares are sold" has no substitute. The code states the general rules (a Position lists the Planned Legs its Executions served, none when none; an Instrument can be both held and an Underlying; the lifecycle rule); the branches no Trade can reach yet (a Position serving no Planned Leg, an Instrument both held and an Underlying) are tested when D10 or D20 can build such a Trade (D20's section carries the note). T10P.2 runs its seven other cases and T10P.2-D1 adds its substitute. |
| A370 | **The Trade Summary follows the facts when the saved lifecycle disagrees** (decision 150, revision 143, the user's answer to the implementing session's Q3, option (a), 2026-12-05). Since T10P.4 `derive` builds the Trade Summary from the lifecycle its facts give; the callers it replaced chose by the saved lifecycle. They differ only while a Trade's saved lifecycle disagrees with its facts (the Open list's "Records disagree", AC-LIFE-003, repaired at the Trade's next commit, decision 23, and at Restore). Example: a Trade saved Open whose 100 XYZ bought at $50.25 were all sold: its Open row and Review card showed no summary before T10P.4 and show "Long 100 shares @ $50.25" (what it traded, as the Closed list words it) after. Kept: one rule, `derive`'s, everywhere. No task added. |
| A371 | **No "to open" or "to close" when the facts cannot be replayed** (decision 151, revision 144, the user's answer to the implementing session's Q4, option (a), 2026-12-05). Since T10P.7 `executionWhat` words an Execution's role from `derive`'s Lot matching (its effect, Opens or Closes); the code it replaced read the Plan's Leg side. A Trade whose facts cannot be replayed (`IncoherentFacts`) has no Lot matching, so its option Executions read "Buy 1 XYZ Nov 20 $55 Call" where they read "Buy to open 1 XYZ Nov 20 $55 Call". Kept: the role is a statement about Lots, which such a Trade can't make. Stock Executions never carried it. No task added. |
| A372 | **No "Stale context" line once a contract has expired** (decision 152, revision 145, the user's answer to the implementing session's Q5, option (a), 2026-12-05). Since T10P.12 `evaluate` reports a price entry only for the Instruments a Trade needs priced, and past a contract's expiration it needs none (A354: the settlement decides the outcome). The Today drawer's "Stale context" line came from the old single observation, so it no longer shows for a held contract past its expiration. Example: O-C (2 XYZ Nov 20 $55 Calls), Thu Nov 19's call Mark $1.20, Fri Nov 20's never saved; on Mon Nov 23 at 11:00, Settlement Due and the expiration not yet recorded, after "Get latest prices" (XYZ gets a Provisional Price, the call none) the drawer showed "Stale context: $1.20 from Thu Nov 19 close (stale, not used in any current figure)" before T10P.12 and no such line after. Everything else is unchanged. Kept: the last price before expiry feeds no figure and the settlement is what is owed. No task added. |
| A373 | **Trade Detail's meter keeps its own valuation of the Trade** (decision 153, revision 146, the user's answer to the implementing session's Q6, option (a), 2026-12-05). T10P.16 planned to remove `replayTrade`'s second `valueTrade` (`meterOf`), taking the Replay to hold what the meter needs. It does not in two cases that happen today: before the first completed session, Detail shows the dashed "awaiting first Marks" meter (Stop −$251.00, Target +$599.00; `conditions.props.test.ts`) and the Replay has no session; and after shares bought since the last completed close, the meter's Stop and Target cover everything held now (−$472.00 and +$718.00) where the Replay's newest session gives −$251.00 and +$599.00. Kept: `meterOf` values the Trade itself and builds the meter with the one meter function; no request is added (a cache hit, section 1.5, Reads). T10P.16's removal grep prints `function meterOf`. No task added. |
| A374 | **The details no screen reads yet stay, for D10** (decision 154, revision 147, the user's answer to the implementing session's Q7, option (a), 2026-12-05). The gate's unused-code audit found seven items this prefactor added that nothing outside tests reads: `DerivedHoldings.positions`, `holdsStock`, `InstrumentPosition.expiration`, `PlannedLeg.role`, the Mark price's `session`, `source`, `revisionId` and `revisionNumber` (with the `MarkEvidence.source` type field), and `ProvisionalEvidence.observedAt`. Each is named by a settled design answer (Q9, Q10, Q15, the Planned Leg and Position descriptions) and a planned case. Kept: they are the agreed answers D10 reads; section 5's removal rule does not apply to them, and the gate records them as agreed details, not unused code. The sections of D10 and D20 in `implementation-plan.md` note them, with the cases D10 and D20 first make reachable (A369). No task added. |
| A368 | **A conflict inside the design record, resolved toward Q3.** Section 3.1 lists `price-history.props.ts` and `journal.props.ts` among the "is this an option Trade?" flags the prefactor removes (Q3 (a)), and also lists their lines 74 and 143 among the Replay's Instrument picks left to D10. Those lines are the flags (`replay.instruments.some(… 'Option')`, `replay.sessions.some(…)`). The breakdown follows the settled Q3 (a): T10P.10 removes both flags, formatting each price by its own watched Instrument (held: the ordinary format; an Underlying only: the Underlying's), with the words unchanged. `MarksGrid.tsx:161`, not in the flag list, stays for D10. |

---

## 2. Task graph

| Task | Title | Level | Kind | Size | Depends on | Seam or verification |
|---|---|---|---|---|---|---|
| T10P.1 | Tooling: the prefactor's names | Light | structural | S | — | `status.sh D10P`, `.test.sh` cases, `test:e2e:4` |
| T10P.2 | `derive`: Planned Legs and Instrument Positions, carried by every view | Full | domain + application | M | T10P.1 | `TradeAnalysis.derive`; Detail and list items |
| T10P.3 | `derive`: the lifecycle answers and each Execution's effect | Full | domain | M | T10P.2 | `TradeAnalysis.derive` |
| T10P.4 | `derive` builds the Trade Summary | Full | domain + application | M | T10P.3 | `TradeAnalysis.derive`; `verify:fixtures` unchanged |
| T10P.5 | Trade Views: the expiration line from the nearest expiration | Full | application | M | T10P.4 | `getTradeDetail`, save results |
| T10P.6 | The Replay's Plan column takes the Planned Leg | Full | structural | S | T10P.2 | existing cases; 6 snapshots |
| T10P.7 | Execution words from Lot matching | Full | structural | M | T10P.3 | existing cases; 12 snapshots |
| T10P.8 | The Review card reads `derive`'s answer | Full | structural | S | T10P.5 | existing cases; 6 snapshots |
| T10P.9 | Trade Workflows, the receipts and the tools read the Planned Legs from `derive` | Full | structural | S | T10P.3 | existing cases |
| T10P.10 | Trade Detail reads `derive`'s answer; `plan.legs` and the option flags go | Full | structural | L | T10P.5, T10P.7, T10P.9 | existing cases; 18 snapshots |
| T10P.11 | The `legs` lint rule | Light | structural | S | T10P.4, T10P.6, T10P.8, T10P.10 | the rule, with planted violations |
| T10P.12 | `evaluate`: one observation per required Instrument, each Instrument's price and source | Full | domain | L | T10P.11 | `TradeAnalysis.evaluate` |
| T10P.13 | Valuation gives `evaluate` its observations | Full | application | M | T10P.12 | `valueTrade`; Detail, the Review card |
| T10P.14 | The Replay passes its frames; Estimates from the held contract | Full | domain | S | T10P.12 | `TradeAnalysis.replay` |
| T10P.15 | `valueTrade` returns `current` and `marks` | Full | application | M | T10P.13, T10P.14 | `valueTrade` |
| T10P.16 | The meter, built once | Full | application | M | T10P.15 | the meter function |
| T10P.17 | The Change, built once | Full | application | M | T10P.16 | Valuation's Change |
| T10P.18 | The screens read each price from its Instrument entry | Full | structural | M | T10P.17 | existing cases |
| T10P.19 | The since line while provisional; every Change from the session just before (Q1, Q19) | Full | application + UI | M | T10P.18 | `getTradeDetail`, `replayTrade`, `browseTrades`; `e2e/d10p/since-line.spec.ts` |
| T10P.20 | The Open list ranks by the valuation it shows (Q2) | Full | application + UI | S | T10P.19 | `browseTrades`; `e2e/d10p/open-order.spec.ts` |
| T10P.21 | Trade Detail shows the meter while settlement is due (Q17) | Full | application + UI | S | T10P.20 | `replayTrade`; `e2e/d10p/meter-due.spec.ts` |
| T10P.22 | The meter holds the expiration session's reading (Q18, Q25) | Full | application + UI | M | T10P.21 | `browseTrades`, `DailyReview.open`, `replayTrade`; read counts; `e2e/d10p/held-reading.spec.ts` |
| T10P.23 | Gate | Gate | verification | M | all | audit, F follow-ons, `suite-runner` full tier, browser critic |

**23 tasks** by group: tooling 1 (Light); group 1, what a Trade holds, 10 (T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11: 9 Full, 1 Light); group 2, `evaluate`, 3 Full; group 3, Valuation, 4 Full; group 4, the changes on screen, 4 Full; the gate 1. The tasks run in this order, one at a time, each delegated to `tdd-task` with an ocr review of its commit (`implementing.md`). Full tasks run `browser-auto <base>`; the Light ones run no suite.

**Size check** (drafting guide): 23 tasks (not over 25); no schema change; two open questions (fewer than five). **No split is proposed.** If the user prefers one anyway, the seam is after T10P.14 (design record section 7): Trade Analysis deepened, Valuation not yet, nothing changed on screen; the first part would take a light gate (cumulative suites and a browser critic confirming no screen changed).

---

## 3. Behavioral tasks

Every case runs **red → green** individually. A case that passes on its first run, or fails for a syntax, configuration, fixture or unrelated reason, is not valid red evidence: it is fixed and rerun to a genuine red, or flagged as a first-run pass with a mutation check (an assertion or runtime failure, not a compile error). Cases are ordered so each needs behaviour the earlier ones don't. **Each task's removals** (section 1.3) go in the same commit; before deleting a unit case, the evidence lists it against the case at the new interface that covers its behaviour, and a behaviour with no covering case first gets one, which must go red under a mutation. Each task's verification ends with its removal grep, which prints nothing.

Reference Trades are the existing ones: D2's Long Stock Trade; D7's O-C (Long Call `XYZ261120C00055000`, expiring Fri 2026-11-20), O-C3 (two contracts) and O-S (Cash-Secured Put); D8R's O-S2X (D7's O-S: 2 short MNO Nov 20 $45 Puts since Mon 10-12, Settlement Due from Sat 11-21). The meter cases use the design record's worked example, short 2 MNO Nov 20 $45 Puts at $1.25 with Stop MNO $42 and Target MNO $50 (Fri Marks put $0.00 and MNO $46.00: P&L +$248.70); the task builds that Trade, or uses O-S2X with its own terms and records the figures.

### T10P.2 `derive`: Planned Legs and Instrument Positions, carried by every view

Seam: `TradeAnalysis.derive`, then `getTradeDetail` and `browseTrades`. Design record sections 3.2, 3.3 and 3.6. The answer is one object every view and save result carries (section 1.4); T10P.3 and T10P.4 add to it, so no view changes again for them. Putting the views in this task (rather than in a later Trade Views task) lets Detail's `legFulfillment` go with `derive`'s (P189).

```text
describe("Planned Legs (design 3.2)")
  it should give O-S's Planned Leg its id, its role (Short Put), its exact contract, side Short, planned quantity 1 (unsigned) and intended entry
  it should give each Planned Leg its fulfillment: Unfilled before any Execution, Partially Filled after D2's scale-in, D6's shortfall as today's legFulfillment gives it
  it should carry the Planned Legs on IncoherentFacts, for a Trade whose facts can't be replayed
describe("Instrument Positions linked to the Planned Legs (design 3.2)")
  it should give O-S's short put Position the id of the Planned Leg its sale to open served
  it should give O-S's put Position, back at 0 after its Expiration is recorded, the id of the Planned Leg it served (decision 149: replaces the assigned O-S case; A369)
  it should give an option Position its expiration and its contract status: Live on Thu 11-19, DueToday on Fri 11-20, PastExpiration on Mon 11-23 (T7SP.3's cases, moved to the Position)
describe("the views carry derive's answer (design 3.6)")
  it should give a Planned, an Open and a Closed Detail, and each list item, the answer derive gives at the session's date
  it should give an incoherent Detail and row the Planned Legs from IncoherentFacts
```

Removes `DerivedTradeState.contractStatuses`, `ContractStatusEntry`, `DerivedTradeState.legFulfillment` and Detail's `legFulfillment`, moving their readers (`evaluate.ts:281-282,314,316`, `value-trade.ts:68`, `daily-review.ts:724,1127`, `trade-views.ts:753`, `plan-risk.props.ts:207-208`). `contract-status.test.ts` is rewritten at the Position. Regenerates the 17 snapshots holding `legFulfillment`; edits `d2/scale-in.test.ts:39,45`, `d6/shortfall.test.ts:56,57,119`, and the reads of `postCommit.derivation.legFulfillment` in `d2/responses.test.ts` and `d7/entry-window.test.ts` (A352); the unit cases that read it (`entry.test.ts`, `sell.test.ts`, `shortfall.test.ts`, `record-position-change.test.ts`, `open-views.test.ts`, `closed-views.test.ts`) read the Planned Leg's. Verification adds `grep -rnE 'contractStatuses|ContractStatusEntry|legFulfillment' src tools tests`.

### T10P.3 `derive`: the lifecycle answers and each Execution's effect

Seam: `TradeAnalysis.derive`. Design record sections 3.4, 3.5 and 3.6. Adds; removes nothing.

```text
describe("the nearest expiration, by lifecycle (design 3.4, Q7)")
  it should give a Planned O-C the nearest date among its Planned Legs' contracts, Fri 11-20, status Live on Thu 11-19, with its contract
  it should give an Open O-C the nearest date among the contracts held now, DueToday on Fri 11-20 and PastExpiration on Mon 11-23
  it should give a Closed Trade the last date an Expiration disposed of contracts, and none to a Trade closed only by Executions
  it should give a stock Trade no expiration
describe("holds a stock position, holds an option position (design 3.5, Q9)")
  it should answer option yes and stock no for O-S Planned and Open
  it should answer option yes and stock no for O-S Closed by its Expiration, from what it held over its life (decision 149: replaces the two assigned O-S cases; A369)
describe("the watched Instruments (design 3.5, Q8)")
  it should give O-C its call, held and serving its Planned Leg, and XYZ as an Underlying only
  it should give O-S, Closed by its Expiration, its put (held earlier, serving its Planned Leg) and MNO as an Underlying only (decision 149: replaces the assigned O-S case; A369)
describe("each Execution's effect, from Lot matching (design 3.6)")
  it should say a buy opens and a sale closes on D2's Long Stock Trade, and a sale opens and a buy closes on O-S
```

### T10P.4 `derive` builds the Trade Summary

Seam: `TradeAnalysis.derive`. Design record section 3.7; decision 48's `Stock` and `Option` variants, the type moved into Trade Analysis and named `TradeSummary` (never a bare `Summary`, A349).

```text
describe("the Trade Summary by lifecycle (design 3.7)")
  it should give a Planned Trade its planned quantity at the intended entry (D1's Long Stock plan)
  it should give an Open Trade what it holds at the open Lots' average price (D2's scale-in, part filled)
  it should give a Closed Trade what it traded at its average entry price (D6's closed Long Stock)
  it should give O-C its Option summary (direction, contracts, expiration, strike, right) Planned, Open and Closed
describe("Restore's repair line names the Trade as the lists do (O2 (a))")
  it should name d8's repaired Open Trade fx-0075 (Entry Size deviation missing) by the summary the Open list gives it, not its planned summary
  it should name d8's repaired Closed Trade fx-0145 (lifecycle recorded Open) by the summary the Closed list gives it
```

The repair cases extend `tests/integration/d8/repairs.test.ts` (today's `:95` maps the line without its summary); `RestoreFlow.test.tsx:385,386` feed the preview its summary and stay. On screen the repair sentence's words are unchanged; only the summary inside its brackets changes, for example "XYZ (Long 120 shares @ $50.20): Entry Size deviation missing. It will be added." for a plan of 100 at $50.00 with 120 bought at $50.20.

Removes `src/domain/trade-summary.ts` and Trade Views' `plannedSummaryOf`, `closedSummaryOf` and `openSummaryOf`; every caller reads `derive`'s summary (`trade-views.ts`, `daily-review.ts:338,348,379`, `confirmed-detail.ts:29`, and `restore.ts:617`, whose repair line now names the Trade by its Trade Summary by lifecycle, as the lists do (O2 (a))); the doubles `option-detail-fixtures.ts` and `closed-detail-fixtures.ts` stop importing the builders. `src/coordinators/trade-views/trade-summary.test.ts` (5 mocked cases, `:97,107,122,140,161`) goes, each case listed against its covering `derive` case. `verify:fixtures` passes **with no regeneration**, because the summary keeps its type, its two variants and its seven view paths, and every value is today's (A367). If a path or the shape had to change, the task would regenerate the snapshots and list the change. Verification adds `grep -rnE "domain/trade-summary|plannedLongStockSummary|plannedTradeSummary|closedLongStockSummary|openTradeSummary|openLongStockSummary|plannedSummaryOf|closedSummaryOf|openSummaryOf" src tools tests e2e` and `test ! -e src/domain/trade-summary.ts`.

### T10P.5 Trade Views: the expiration line from the nearest expiration

Seam: `getTradeDetail` and the Plan confirmation's save result. Design record section 3.4: the date, its status and its contracts from `derive`'s nearest expiration; the days left from the View Moment, in the coordinator.

```text
describe("the expiration line from the nearest expiration (design 3.4)")
  it should give a Planned O-C's Detail and its confirmation result the line "Expires" Fri Nov 20 with its days from the View Moment, from derive's nearest expiration
  it should give an Open O-C's Detail the line from the contracts held now, and none while its Settlement Due panel shows (decision 105)
  it should give a Trade closed by an Expiration the "Expired" line with its date, and a Trade closed only by Executions none
```

Each case keeps today's values (today's single option is filled only in its planned contract); the first goes red on the new field. Removes `ContractExpiration`, `expirationLineOf`, `optionContractOf` and the `contractExpiration` field of Detail and of the save results (`trade-workflows.ts:28,46,48`), moving `identity.props.ts:29` and `confirmed-detail.ts:11,30`; moves Trade Views' other Leg reads (`trade-views.ts:497,564,616,709`: the planned side, the planned quantity, "is this an option Trade") to the Planned Legs and "holds an option position". Regenerates the 10 snapshots; edits `d8p/detail.test.ts`, `d7sp/trade-detail-finished.test.ts` and the doubles (section 1.5). Verification adds `grep -rnE 'ContractExpiration|expirationLineOf|optionContractOf|contractExpiration' src tools tests e2e`.

### T10P.12 `evaluate`: one observation per required Instrument, each Instrument's price and source

Seam: `TradeAnalysis.evaluate`. Design record sections 4.1 and 4.2; P191. In this task the six callers (`value-trade.ts:98,122,130`, `dated-line.ts:55`, `replay-series.ts:464,465`) pass the frames they already read as the observation list; T10P.13 and T10P.14 change what they read.

```text
describe("one observation per required Instrument (design 4.1)")
  it should refuse O-C at Thu 11-19 given XYZ's Mark but none for the call
  it should value the call's P&L and its option-price Target from the call's Mark and its Underlying-price Stop from XYZ's (Stop XYZ below $48, Target $3.00; Marks call $1.35, XYZ $52.10)
  it should ignore an observation for an Instrument the Trade does not require
  it should make only the figures that need a missing Instrument Unavailable, naming that Instrument and its date (AC-CALC-002)
  it should take its date from the state's valuation date when nothing is required (Closed; past expiration), report no Instrument, and still report Settlement Due from the Position's status
describe("each Instrument's price and source (design 4.2)")
  it should give one entry per required Instrument: held, with the Planned Legs it serves, or an Underlying only
  it should give a Mark's session, source and revision
  it should give a Provisional Price as its own kind with its time, never as a Mark
  it should give why there is none (not saved yet, acknowledged unavailable, outside coverage) with the latest older Mark as context
```

Removes the `frame` / `underlyingFrame` input, `UncoveredObservation`, the foreign-Position branch, `coverageOf`, `underlyingStock` / `underlyingForeign` / `underlyingUnavailable` / `markedWithUnderlying`, and the output's `observation`, `coverage` and `staleContext` (`evaluate.ts:29-34,82-89,157-162,182-187,207-208,272-387,604,611`), with Detail's `current.coverage` (built only from them, `trade-views.ts:909,922`; no screen reads it). Their readers move to the entries: `attention.ts:87,102`, `trade-views.ts:543`, `dated-line.ts:24`, `today.props.ts:289,295`, `needs-you.props.ts:64`, `now-box.props.ts:185`. Unit cases removed against their covering cases: the foreign branch (`evaluate.test.ts:274-304,442`; `evaluate-option.test.ts:141,145,149`, covered by the third case). The rest of the 305 Trade Analysis cases move to observations with a valuation date (A353), values unchanged. Regenerates the 16 snapshots; edits the integration reads and doubles of section 1.5 (A352). Verification adds `grep -nE 'underlyingFrame|UncoveredObservation|staleContext|foreign' src/domain/trade-analysis/evaluate.ts` and `grep -rnE '\.observation\.|evaluation\.coverage|\.staleContext' src tools tests`.

### T10P.13 Valuation gives `evaluate` its observations

Seam: `valueTrade`, `getTradeDetail`, `DailyReview.open / getTrade`. Design record sections 4.1 and 4.2.

```text
describe("valueTrade gives one observation per required Instrument (design 4.1)")
  it should read and make up no frame for a Planned Trade, a Closed Trade, or a contract past expiration (value-trade.test.ts:135 stays [])
  it should give a Provisional Price as its own kind, so its entry says Provisional Price at its time
  it should give the dated line one observation per requirement at the earlier close
describe("the screens' prices from each Instrument's entry (design 4.2)")
  it should give O-C's Detail the call's and XYZ's Marks, or why there is none, from the entries (today's values)
  it should give the Review card's figures with no frame chosen by the Plan's first Leg
```

Removes the synthesized frames and `unreadObservations` (`value-trade.ts:63-82,106-110`), the `revisionId: 'provisional'` disguise (`:92-97`), Daily Review's `figuresOf` (`daily-review.ts:377,978`; its contract read at `:378` moved to `derive`'s answer in T10P.8), Detail's `mark`, `underlyingMark`, `underlyingMarkResolution` and `markProvenance` (`trade-views.ts:282,918-921`); `today.props.ts:104,288,294` read the entries. Rewrites `value-trade.test.ts:176` and `current-evaluation.test.ts:401` (A354). Regenerates the 16 snapshots; edits the reads of section 1.5, including the Review card's `frame` if `figuresOf` built it. Verification adds `grep -rnE "underlyingFrame|unreadObservations|revisionId: 'provisional'|markProvenance|underlyingMarkResolution" src tools tests`, `grep -rnw figuresOf src/coordinators/daily-review` and `grep -rnE 'current\.(mark|underlyingMark)\b' src tests | grep -v src/ui/cockpit/replay/` (the Replay plot's own `current` session stays).

### T10P.14 The Replay passes its frames; Estimates from the held contract

Seam: `TradeAnalysis.replay`. Design record section 4.1, "Consequence".

```text
describe("the Replay's sessions and Estimates (design 4.1)")
  it should give O-C's Estimates for the contract its session holds
  it should value a session with no point for a required Instrument as a missing Mark for that Instrument
```

The first case keeps today's contract (the planned one is the one held). Removes `evaluationOf`'s pick (`replay-series.ts:458-467`: the `positions[0]` and `plan.legs[0]` fallback at `:460`, the Plan's Underlying at `:465`) and `estimableOf`'s `record.plan.legs[0]` (`:240`). Verification adds `grep -nE 'plan\.legs\[0\]|positions\[0\]' src/domain/trade-analysis/replay-series.ts`. The Plan column's own reads (`termsOf` `:329`, `markersOf` `:349,359`) stay: Trade Analysis is the Plan's one reader.

### T10P.15 `valueTrade` returns `current` and `marks`

Seam: `valueTrade`. Design record section 5.1. Changes nothing on screen (A358).

```text
describe("current and marks (design 5.1)")
  it should give one evaluation as both current and marks with no Provisional Prices (O-C3 on Mon's Marks)
  it should give current from Provisional Prices while the session is open and the trader asked, and marks from the Expected Mark Date's Marks (O-C3 Thu 10:15: $250.00 and $188.05)
  it should give current from Marks once the session completes, even after a press (Tue 16:40)
  it should give settlement, the Plan Exit facts and a sale's measure from marks while current is provisional
```

Removes `ProvisionalValuation` and every "provisional, else Marks" merge (`trade-views.ts:924,928,1022`; `today.props.ts:76,80,240`; `needs-you.props.ts:44,52`; `TradeList.tsx:346`): views and screens read `current` and `marks` by name. The Open list's attention reads `marks` by name until T10P.20. The view's `provisional` figures stay until T10P.18, which replaces them. Verification adds `grep -rnE 'ProvisionalValuation|provisional\?\.evaluation' src tools`.

### T10P.16 The meter, built once

Seam: Valuation's meter function. Design record section 5.2; A365, A366. Changes nothing on screen (A358): Detail's drop while due and the "Settlement Due" reading after expiration stay with the callers until T10P.21 and T10P.22.

```text
describe("the meter, built once (design 5.2)")
  it should read current against marks while provisional (Detail and the Open row give one reading for O-C3 at Thu 10:15)
  it should read current against the caller's session-before evaluation on Marks alone (Detail's Replay and the Open list agree)
  it should give the Review card's meter from marks against the session before, and its dated-line meter with no before
```

Removes `provisionalMeterOf`, the Open list's inline meter (`trade-views.ts:1017-1020`), `replayTrade`'s second `valueTrade` (`meterOf`, `:462-470`; kept by decision 153, A373, so the grep below prints `function meterOf`), the dead outcomes and standing guards (`:467` in part, `:602`) and the wrong comment (`:600`); `daily-review.ts:386,725` call the one function; `conditions.props.ts:105` takes the one meter (A365). Verification adds `grep -nE 'provisionalMeterOf|function meterOf' src/coordinators/trade-views/trade-views.ts`; the evidence lists every remaining call of Valuation's meter function (the Open list, `getTradeDetail`, `replayTrade`, the Review's card and dated line), each passing evaluations already in hand.

### T10P.17 The Change, built once

Seam: Valuation's Change (design record section 5.3). Changes nothing on screen (A358): the since line still reads the Replay's change until T10P.19.

```text
describe("each Instrument's Change, built once (design 5.3)")
  it should give each Instrument's Change on Marks alone against the session before's Mark, and none when it had no Mark then
  it should give each Instrument's Change while provisional as its Provisional Price minus the newest completed session's Mark (T11.36-D11)
  it should give the Settlement Due Underlying row's Change the same way
```

Removes the subtraction and the "is the previous Mark Yesterday's" check from `today.props.ts:77-90` and the row's own change at `trade-views.ts:520-528`; the Marks table shows Valuation's finished cell. Verification adds `grep -nE '\.sub\(|since !== columns|parseDecimal' src/ui/cockpit/drawers/today.props.ts`.

### Group 4: the four changes on screen

Each is its own task, with a failing test first, after the deepening (design record section 7). Each moves its rule into Valuation and deletes the old code. **Screen states** (drafting guide), for all four: a save in progress, a read-only Workspace and a failed re-read after a save don't apply (none adds a control or a save; T10P.22's "once the settlement is recorded" uses the existing Expiration form, unchanged). **After a closing sale** applies: a sold-out Trade is Closed and shows no since line, no Change and no meter, covered by a case in T10P.19 and T10P.22. **The hour before and after the close** applies to each, in the D11 windows: Provisional Prices during the session; after the close and before the completion (16:30), nothing provisional; from the completion until the session's Marks are saved, "Mark missing"; then the session's Marks. Browser cases use D11's helpers (`e2e/d11/support.ts`: the emulator `test` fixture, `launchD11`, `setLatestQuote`, the "Get latest prices" press; `e2e/d4/support.ts`: `launchAt`, `setClock`; `e2e/d9/support.ts`: `closeOf(iso)`). D11's instants are October (EDT); the expiration scenarios are November (EST), so tasks reuse the helpers, not the constants. Each browser case calls `expectFocusOnNamed` after each press and `expectSignedFiguresWhole` at 320 wide.

### T10P.19 The since line while provisional; every Change from the session just before (Q1, Q19)

Seam: Valuation's before and Change (T10P.17), read by `getTradeDetail`, `replayTrade` and `browseTrades`. Design record sections 2.1 and 5.3.

```text
describe("the before is the session just before (Q19)")
  it should measure the since line, while provisional, from the newest completed session's Mark-based P&L: Marks +$200.00 on Wed Oct 14, a Provisional Price giving +$300.00 on Thu: "+$100.00 since Wed Oct 14"
  it should give no since line, no meter tick and "—" Changes when the session just before has no figure: 100 MNO bought at $40; Tue Mark $42 (+$200), no Wed Mark, Thu Mark $45: "$500.00", no line (today "+$300.00 since Tue Oct 13")
  it should give them all again the next session (Fri Mark $46: "+$100.00 since Thu Oct 15")
  it should give no since line while provisional when the newest completed session has no figure
  it should give the line from that session's Marks once they are saved after the completion ("Mark missing" until then)
  it should give the Open row the tick Detail shows when nothing was held at the earlier close, at the realized P&L (case 2)
  it should give a sold-out (Closed) Trade no since line and no Change
```

Browser, `e2e/d10p/since-line.spec.ts`, on D11's `CONNECTED` book (ABC: Mon Mark $29.00, P&L −$101.00; Provisional Price $27.50, −$251.00): at 10:00 Tue, before the press the line is Mark-based; after "Get latest prices" ABC's P&L card reads "−$251.00" over "−$150.00 since Mon Oct 12"; at 16:20 nothing is provisional; at 16:40 the figure reads "Mark missing" with no line; at 375 and 320 wide. The task computes the expected values from the fixture and records them.

Changes `TradeDetail.test.tsx:167,201,226,883` (their fixture has no Wed figure: a Wed figure is added, or the four cases wait on another replay-only text; the reason recorded). Removes the since line's read of `replay.sessions.at(-1).change` (`pnl.props.ts:49`) and the Open list's own before rule. Specs to run: `e2e/d6/exit.spec.ts`, `e2e/d6/responsive-a11y.spec.ts`, `e2e/d7p/layout.spec.ts`, `e2e/d8p/cockpit.spec.ts`, `e2e/d8p/responsive-a11y.spec.ts`, `e2e/d8p/states.spec.ts`, `e2e/d8r/rail.spec.ts`, `e2e/d8r/today.spec.ts`, `e2e/d8r/states.spec.ts`, `e2e/d9/meter-detail.spec.ts`, `e2e/d9/open-list.spec.ts`, `e2e/d11/provisional.spec.ts`.

**Figure sources:** the since line, `getTradeDetail` → `view.current.change` while provisional and `replayTrade` → `view.change` on Marks alone (A365; names fixed by T10P.17); the Marks table's Change cells, the same two fields per Instrument; the meter's tick, `meter.previous` on `getTradeDetail` / `replayTrade` and `browseTrades` → `items[].meter.previous`.

### T10P.20 The Open list ranks by the valuation it shows (Q2)

Seam: `browseTrades`. Design record section 2.2; spec items 1.1 and 1.2.

```text
describe("the Open list's order follows its valuation (Q2)")
  it should rank by the latest prices while provisional: Long 100 @ $50.00, Stop 47.50, Target 56.00; Mon Marks XYZ 48.00 and ABC 52.00; Provisional Price ABC 47.00: ABC ("P&L −$301.00 · −1.20R · provisional", Stop breached) above XYZ ("P&L −$201.00 · −0.80R")
  it should rank by Marks again once the session completes, and by the session's own Marks once they are saved
  it should show W186 under "Open Trades" while a row is valued from a Provisional Price, and W52 otherwise
  it should leave the Daily Review's order Mark-based after a press
```

Changes `provisional.test.ts:222-239` (the Mark-based order while provisional) to the new rule, as the design names; the change and its reason are in the evidence. Browser, `e2e/d10p/open-order.spec.ts`: the same two Trades with D11's helpers; the order and the note before the press, after it, and at 16:40; at 1280, 375 and 320 wide. Removes the attention's Mark-only input (`trade-views.ts:1023`). Specs to run: `e2e/d9/open-list.spec.ts`, `e2e/d9/meter-a11y.spec.ts`, `e2e/d95/open-list.spec.ts`, `e2e/d11/provisional.spec.ts`, `e2e/d11/layout.spec.ts`.

**Figure sources:** the order, `browseTrades` → `items[]`, ranked by `items[].attention` from `current`; the row figures, `items[].current`; the note, whether any `items[].current` entry is a Provisional Price.

### T10P.21 Trade Detail shows the meter while settlement is due (Q17)

Seam: `replayTrade` (Marks) and `getTradeDetail` (provisional), through the one meter function. Design record section 5.2.

```text
describe("the meter on Detail while settlement is due (Q17)")
  it should give the MNO puts' Detail the meter while its settlement is due, valued at Friday's Marks (put $0.00, MNO $46.00): "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70.", the reading the Open row gives
  it should give it the empty track from Friday's completion until Friday's Marks are saved
  it should give it from Provisional Prices during Friday's session, labelled provisional
```

Browser, `e2e/d10p/meter-due.spec.ts`: the MNO puts at the first moment their Settlement Due panel shows (Sat Nov 21 for O-S2X; the task confirms it), with Friday's Marks: the Conditions card shows the meter beside the Settlement Due panel, with its text equivalent, at 1280, 375 and 320 wide, passing axe. Removes the `settlement.length > 0` drop left with `replayTrade`'s meter call by T10P.16. Specs to run: `e2e/d9/meter-detail.spec.ts`, `e2e/d9/meter-a11y.spec.ts`, `e2e/d7/settlement-due.spec.ts`, `e2e/d8p/states.spec.ts`, `e2e/d8r/responsive-a11y.spec.ts` (its Mon 11-23 Settlement Due step meets the meter).

**Figure sources:** `replayTrade` → `view.meter`; while provisional `getTradeDetail` → `view.current.meter` (A365); the P&L beside it, unchanged, `view.current.evaluation`.

### T10P.22 The meter holds the expiration session's reading (Q18, Q25)

Seam: Valuation's meter function, with the held reading; `browseTrades` and `DailyReview.open` (the read, P194); `replayTrade` (no read). Design record section 5.2; spec item 3.2; W187.

```text
describe("the held expiration reading (Q18, Q25)")
  it should give the MNO puts on Mon Nov 23 after the close, unsettled, the Friday reading on Detail, the Open row and the Review card: marker at +$248.70, labelled "at expiration, Fri Nov 20", with no tick (O1 (a)), while the P&L reads "Settlement Due: MNO Nov 20 $45 Put"
  it should give the same on Tue Nov 24, when the session before is no longer the expiration session
  it should hold the empty track, labelled the same, when the expiration session had no Marks (R-DALE-U)
  it should give no meter once the Expiration is recorded (Closed)
  it should keep "Settlement Due" for a contract with no expiration session in the calendar (A362)
describe("the held reading's reads (P194)")
  it should read one more date of Marks per distinct expiration-session date on the Open list and in the Review open, and none per row, when the session before is not the expiration session
  it should read nothing more on the first session after expiration, in getTrade, in getTradeDetail or in replayTrade
```

New file `tests/integration/d10p/held-reading-query-count.test.ts` pins the Open list's and the Review's counts at Tue 11-24 with contracts expiring Fri 11-20 and Fri 11-13. Changes `d7/query-count.test.ts:100,104,106` (`twoDates` gains one `meta.get` and one `observations.getAll`, for 11-13); `TradeList.test.tsx:904-910` goes, listed against the first case; `:894-901` is checked (A362). Browser, `e2e/d10p/held-reading.spec.ts`: Mon Nov 23 at 17:00 and Tue Nov 24, the three places; recording the Expiration from Detail, after which the meter is gone; 1280, 375 and 320 wide. `e2e/d9/open-list.spec.ts:52-69` keeps its assertions; only its header comment changes. Removes the meter's "Settlement Due" reading after expiration. Specs to run: `e2e/d9/open-list.spec.ts`, `e2e/d9/meter-a11y.spec.ts`, `e2e/d9/review.spec.ts`, `e2e/d5r/sliders.spec.ts`, `e2e/d95/card.spec.ts`, `e2e/d95/expiration.spec.ts`, `e2e/d7/review-expiration.spec.ts`, `e2e/d95/settle-later.spec.ts`, `e2e/d8r/responsive-a11y.spec.ts`.

**Figure sources:** Detail, `replayTrade` → `view.meter` (the Replay's expiration session); the Open row, `browseTrades` → `items[].meter`; the Review card, `DailyReview.open` → `trades[].meter`; the label's date, the reading's own date (`meter.held`, indicative). The P&L beside each is unchanged.

---

## 4. Structural tasks

Existing cases pass with their values unchanged; reads and expected shapes change only under A352, each listed in the evidence. Each verification ends with the task's grep, which prints nothing. Snapshots are regenerated through the app's own code (A367); every `dump.json` stays byte-identical (`git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'` prints nothing).

| Task | Verification (exact) | Expected result |
|---|---|---|
| T10P.1 Tooling: the prefactor's names (P192) | `bash .claude/scripts/status.test.sh`, `bash .claude/scripts/progress-sync.test.sh`; `.claude/scripts/status.sh D10P`; `.claude/scripts/status.sh D10`; `npx playwright test e2e/d9 e2e/d11 e2e/d10p --list --grep-invert @release-history` | `status.sh` and `progress-sync.sh` resolve `D10P` to `plan/D10-prefactor-*.md` and plain `D10` skips a `-prefactor-` file; new `.test.sh` cases pin both, and the existing cases (D9.5's fallback among them) pass. `status.sh D10P` prints this file's 23 Progress rows. `test:e2e:4` in `package.json` names `e2e/d10p`; the list command exits 0. No product file changes. |
| T10P.6 The Replay's Plan column takes the Planned Leg | `npm run typecheck`; `npx vitest run src/domain/trade-analysis src/ui src/coordinators/daily-review src/coordinators/trade-views`; `npm run test:integration -- d9`; `npm run verify:fixtures`; `grep -rn 'ReplayPlanLeg\|terms\.legs\|terms?\.legs\|l\.entryPrice\|leg\.entryPrice' src tools tests` | `ReplayPlanTerms.plannedLegs` holds `derive`'s Planned Legs; `entryPrice` reads become `intendedEntry`. The Plan column's words are unchanged (`replay-plan.test.ts`, `PlanBox.test.tsx`, `plan-block.props.test.ts`, `ActionForm.test.tsx`, `ReviewCards.test.tsx`: their leg literals renamed, values kept). The 6 snapshots are regenerated: `entryPrice` renamed in 44 places, the Planned Leg's id, role and fulfillment added. The replay anchors' own `entryPrice` (`replay.types.ts:92`, `plot.props.ts`, `price-strip.tsx`) is another field and stays. |
| T10P.7 Execution words from Lot matching | `npm run typecheck`; `npx vitest run src/ui src/coordinators/daily-review src/coordinators/trade-views`; `npm run test:integration`; `npm run verify:fixtures`; `grep -rn 'executionWhat([^)]*legs' src`; `grep -nw legs src/ui/screens/execution-line.ts src/ui/screens/trade-detail/Position.tsx src/coordinators/daily-review/types.ts`; `grep -n 'ExecutionsSection.*legs' src/ui/cockpit/drawers/position.props.ts` (`:64` is T10P.10's) | `executionWhat(execution, effect, timeZone)` words "Buy to open" / "Sell to close" from `derive`'s effect (T10P.3); Trade Detail's executions, the receipts and the owed reflections carry it; Daily Review's `reflectionsOf` runs after its `derive`. Every word is today's (existing UI and browser cases unchanged). The 12 snapshots lose `OwedReflection.legs` and gain each Execution's effect. |
| T10P.8 The Review card reads `derive`'s answer | `npm run typecheck`; `npx vitest run src/coordinators/daily-review src/ui`; `npm run test:integration`; `npm run verify:fixtures`; `grep -rn --exclude=ExitReceipt.tsx 'optionSide\|summary\.plan\b' src tools tests` (that file's local of the same name is T10P.9's); `grep -n 'readonly expiration' src/coordinators/daily-review/types.ts` | The card's expiration line comes from the nearest expiration (its date, status and contracts) with the sessions left from the calendar; the Closed card's disposition words ("sale" or "buyback") from the Planned Leg's side; the owed summary carries no copy of the Plan. Words unchanged. The 6 snapshots are regenerated; `d95/now-box.test.ts:29` reads the new field (A352). The Day card's own `expirations` list stays. |
| T10P.9 Trade Workflows, the receipts and the tools read the Planned Legs from `derive` | `npm run typecheck`; `npm run lint`; `npx vitest run src/coordinators/trade-workflows src/ui/screens`; `npm run test:integration`; `grep -n 'plan\.legs' src/coordinators/trade-workflows/record-position-change.ts`; `grep -rn 'trade\.plan\.legs' src/ui/screens/ExitReceipt.tsx src/ui/screens/ExpirationReceipt.tsx src/ui/screens/PositionChangeReceipt.tsx tools` (`confirmed-detail.ts:22` is T10P.10's) | The served-Planned-Leg check reads the Planned Legs from `beforeDerived` or `IncoherentFacts` (design record section 3.6); `ExitReceipt` and `ExpirationReceipt` word their side from `postCommit.derivation`; `fixtures-freeze.ts`, `freeze-seed6.ts` and `measure-page.ts:801` take the Planned Leg id from `postCommit.derivation`. Every rejection and receipt case passes unchanged. The freeze scripts are not run (they would rewrite the fixtures); typecheck and lint cover them. |
| T10P.10 Trade Detail reads `derive`'s answer; `plan.legs` and the option flags go | `npm run typecheck`; `npx vitest run src/ui src/coordinators/trade-views`; `npm run test:integration`; `npm run verify:fixtures`; `grep -rn --exclude='*.test.*' "plan\.legs\|plan\['legs'\]" src/ui src/coordinators tools` (unit tests read stored records and commands, an allowed place); `grep -nw optionTrade src/ui/cockpit/drawers/price-history.props.ts src/ui/cockpit/drawers/journal.props.ts` (A368); `grep -nw optionTrade src/ui/cockpit/drawers/today.props.ts src/ui/cockpit/drawers/plan-risk.props.ts`; `grep -nw isOption src/ui/cockpit/rail/conditions.props.ts`; `grep -rnw optionLeg src`; `grep -nE '\boption\??:' src/ui/screens/LotMatchesTable.tsx` | Each screen words each row from its Instrument and "holds a stock / an option position" (design record section 3.5): price formats, "contracts" or "shares", "Opened/Closed" or "Bought/Sold", "Marks" from the count, the contract line from the held or planned contract. Every UI case and browser spec passes with its words unchanged; UI test fixtures take the view's new shape. The 18 snapshots lose `plan.legs`; section 1.5's T10P.10 reads and doubles are edited (A352). `measure-page.ts:313,546,1029` read the Planned Legs from the Detail view's answer. |
| T10P.11 The `legs` lint rule | `npm run lint`; then, in a scratch commit, add `const first = view.plan.legs[0];` to `src/ui/screens/TradeList.tsx` and `const { legs } = trade.plan;` to `tools/fixtures-freeze.ts`, run `npm run lint` again, and drop the commit | The first run passes. The planted run fails at both lines with the rule's message (naming `derive`'s Planned Legs). `PlanForm.tsx:230`'s `{ legs: [leg] }`, `bench-generator.ts` and `src/modules/trade-record/` pass. The rule sits in every `eslint.config.js` entry that sets `no-restricted-syntax`, including `wordingWithExpirationRules`. |
| T10P.18 The screens read each price from its Instrument entry | `npm run typecheck`; `npx vitest run src/ui src/coordinators/trade-views`; `npm run test:integration -- d11`; `npx playwright test e2e/d11/provisional.spec.ts e2e/d11/layout.spec.ts`; `grep -rnw 'markValued\|pricesAt\|provisionalFiguresOf' src tools tests`; `grep -rn 'prices\.find' src` | The Marks table's Today cell, Needs you's price, the Open row's "provisional" word and "mark as of" note, and the page's "Prices at … · provisional" time read the Instrument entries of `current` (design record section 5.4). Every word and time is today's (`TradeDetailLatestPrices.test.tsx`, `TradeListLatestPrices.test.tsx`, `conditions.props.test.ts`, `needs-you.props.test.tsx`, `provisional.test.ts`: inputs reshaped, values kept). `d11/provisional.test.ts`'s 14 reads are edited (A352). `pricesAtLine` (the words) stays. |
| T10P.23 Gate | Section 5 | Section 5 |

---

## 5. Gate (T10P.23)

In this order:
1. **The unused-code audit** (`implementing.md`, "Unused-code audit"), over the files changed since `claude-opus-5.5-d11` and anything they made unused. **Overridden by the user's rule** (design record section 7.1): everything this prefactor made unused, wherever it is, is removed by a follow-on `T10P.23-F<n>` (Full, deletions only, with its tests) before the full run; only code already unused at `claude-opus-5.5-d11` goes to `tech-debt.md`.
2. **The full tier**: `full-suite.sh evidence/D10P t10p-23-full` by `suite-runner`. Unit, integration and browser suites pass, with every static and verify check, and `.claude/scripts/acceptance-commands.sh plan/D10-prefactor-trade-analysis-and-valuation.md` exits 0.
3. **A browser critic**, briefed on the four changes and the times they depend on, at 1280, 375 and 320 wide:
   - the since line and the Changes on D11's book: Tue 10:00 before and after "Get latest prices", 16:20, 16:40 (Mark missing), and once the Marks are saved; and a Trade whose session before has no Mark;
   - the Open list's order and its note through the same times;
   - the MNO puts once their settlement is due, valued at Friday's Marks: Trade Detail's meter beside the Settlement Due panel, matching the Open row;
   - Mon Nov 23 and Tue Nov 24 after the close: the held reading on Trade Detail, the Open list and the Review card, then recording the Expiration, after which the meter is gone;
   - and **that groups 1, 2 and 3 left every other screen as it was**: Trade Detail for a Planned, an Open stock, an Open option, a Closed and an incoherent Trade; the Replay's Plan column; the Position Change, Exit and Expiration receipts; the Review cards (owed reflections' "Buy to open" words, the Closed card's disposition words, the expiration line); and Restore's preview, whose repair line now names the Trade as the lists do (O2 (a)).
4. **Then**, after the gate closes and before the tag: the benchmark (decision 114), alone, results in `evidence/D10P/bench.md` beside `evidence/D11/bench-run.md`. A failed step or a missed budget stops for the user's choice.

The prefactor is complete when T10P.1, T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11, T10P.12, T10P.13, T10P.14, T10P.15, T10P.16, T10P.17, T10P.18, T10P.19, T10P.20, T10P.21, T10P.22 and every follow-on are committed with their ocr findings resolved; the gate's run and critic pass; `git diff claude-opus-5.5-d11 -- src/persistence` is empty and every `dump.json` is unchanged; and the benchmark is recorded. The tag `claude-opus-5.5-d10p` goes on the final commit. **Then:** check D10's section of the plan for references to code this prefactor removed or renamed, and draft D10's breakdown from the tag.

---

## 6. Tests

### 6.1 Unit and integration cases that stay unchanged

Through T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11, T10P.12, T10P.13, T10P.14, T10P.15, T10P.16, T10P.17, T10P.18 every existing case keeps its expected values, and every screen its words. A case that fails is a defect to investigate, not an expectation to change. The exceptions, each listed in its task's evidence: the reads and shapes of A352; the unit cases each task removes, listed against their covering cases (section 3); the Trade Analysis unit tests moved to observations with a valuation date (A353); the coverage rewrites of A354; and the snapshot regenerations of section 1.5. Restore's repair line names a repaired Trade by its Trade Summary by lifecycle from T10P.4 (O2 (a)); no existing case pins that summary. A Trade whose saved lifecycle disagrees with its facts shows the Trade Summary its facts give from T10P.4 (decision 150, A370); no existing case pins it. An option Execution of a Trade whose facts cannot be replayed reads without "to open" or "to close" from T10P.7 (decision 151, A371); no existing case pinned those words. The Today drawer shows no "Stale context" line for a held contract past its expiration from T10P.12 (decision 152, A372); no existing case pinned it. Group 4 changes the expectations it names: `TradeDetail.test.tsx:167,201,226,883` (T10P.19), `provisional.test.ts:222-239` (T10P.20), `d7/query-count.test.ts:100,104,106` and `TradeList.test.tsx:904-910` (T10P.22).

### 6.2 New integration and browser files

| File | Task | Holds |
|---|---|---|
| `tests/integration/d10p/holdings.test.ts` | T10P.2 | every view and save result carries `derive`'s answer |
| `tests/integration/d10p/since-line.test.ts` | T10P.19 | the since line and the Changes, provisional and with a missing Mark |
| `tests/integration/d10p/open-order.test.ts` | T10P.20 | the Open list's order while provisional and after the completion |
| `tests/integration/d10p/meter-due.test.ts` | T10P.21 | Detail's meter on the expiration day |
| `tests/integration/d10p/held-reading.test.ts` | T10P.22 | the held reading on the three screens |
| `tests/integration/d10p/held-reading-query-count.test.ts` | T10P.22 | its reads (P194) |
| `e2e/d10p/since-line.spec.ts` | T10P.19 | |
| `e2e/d10p/open-order.spec.ts` | T10P.20 | |
| `e2e/d10p/meter-due.spec.ts` | T10P.21 | |
| `e2e/d10p/held-reading.spec.ts` | T10P.22 | |

### 6.3 Disclosed test substitutes

The D1 to D11 substitutes still apply (`fake-indexeddb`, `NodeTestHost`, the request counter, fixed clock and identities, the Marketdata emulator, Chromium as the routine engine).

---

## 7. Acceptance matrix rows

No new row, and no row changes status. The full tier runs every row's command; these are the rows the prefactor re-proves, with their existing commands and the new ones.

| Scenario | What re-proves it | Command or procedure |
|---|---|---|
| AC-PERF-001 | Reads per date, never per row; the held reading's count; the benchmark | `npm run test:integration -- d7/query-count`<br>`npm run test:integration -- d10p/held-reading-query-count`<br>`npm run bench:run` |
| AC-MARK-007 | A Provisional Price never recorded; the Open list's order and the since line while provisional | `npm run test:integration -- d11/provisional`<br>`npx playwright test e2e/d11/provisional.spec.ts`<br>`npx playwright test e2e/d10p/open-order.spec.ts` |
| AC-SET-003 | Settlement Due still shown and never inferred, beside the meter | `npm run test:integration -- d7/settlement`<br>`npx playwright test e2e/d95/expiration.spec.ts`<br>`npx playwright test e2e/d10p/held-reading.spec.ts` |
| AC-CALC-002 | Only the figures that need a missing Instrument are Unavailable | `npm run test:integration -- d7/missing-mark` |
| AC-CALC-003 | Each condition from its own Instrument | `npm run test:integration -- d7s/conditions` |
| AC-POS-005 | Planned Leg Fulfillment, now on the Planned Leg | `npm run test:integration -- d2/scale-in`<br>`npm run test:integration -- d6/shortfall` |
| AC-REV-002 | The Review's order stays Mark-only | `npm run test:integration -- d95/open-order` |
| AC-UI-002 | The new meters' text equivalents and layout | `npx playwright test e2e/d10p/meter-due.spec.ts`<br>browser critic (section 5) |

---

## 8. Amendments to other plan documents (decision 148, revision 141)

Applied by plan revision 141 on 2026-12-04, before T10P.1, except the row marked as later. Each is a dated note at the place it changes.

| Document | Where | Amendment |
|---|---|---|
| `implementation-plan.md` | Decisions table | Decision 148: this breakdown (P189 to P196, A348 to A368, W186 and W187), run after D11 and before D10's breakdown. |
| `implementation-plan.md` | Plan record; summary table's "D10 prefactor" row | Revision 141, tag `claude-opus-5.5-plan-r141`; the row points at this breakdown. |
| `implementation-plan.md` | Decision 48 | The Trade Summary is built by `derive`, by lifecycle (T10P.4); its variants are unchanged. Also `D02-ui-alignment.md`, section 2a. |
| `revisions.md` | Top | The revision entry. |
| `D11-pricing-provider.md` | A347 | From T10P.20 the Open list's order follows the valuation it shows (decision 147); "rows don't move when prices arrive" no longer holds. |
| `D11-pricing-provider.md` | The gates' section (T11.36), for its follow-on T11.36-D11 | The provisional Change is built in Valuation (T10P.17), and every Change is measured from the session just before (T10P.19). |
| `D09-trade-replay.md` | P130, P133, A260, W52 | The meter is built once in Valuation (T10P.16); Detail shows it while settlement is due (T10P.21) and it holds the expiration session's reading, with the read of P194 (T10P.22); the Open list's note while provisional is W186. |
| `D08P-trade-detail-cockpit.md` | A211 and W3 | The P&L card's since line reads Valuation's before (T10P.19); the Replay's own change is unchanged. |
| `D07S-prefactor-mark-to-market-valuation.md` | P77 and T7SP.17 | `valueTrade` returns `current` and `marks` (T10P.15); Detail's expiration line comes from `derive`'s nearest expiration (T10P.5). |
| Later, after the gate | D10's section | Only if the check in section 5 finds a stale reference. |

---

## 9. Answers recorded from the user

| Date | Question | Answer |
|---|---|---|
| 2026-12-04 | O1, the held reading's tick | (a), the marker only: the meter holds the expiration session's reading with its label and no tick. Recorded in P194, section 1.5 (Reads) and T10P.22. |
| 2026-12-04 | O2, Restore's repair line | (a), the lists' description: the repair line names a repaired Trade by its Trade Summary by lifecycle, as the Open and Closed lists do. Recorded in section 1.1, T10P.4 and the gate. |
| 2026-12-04 | Agreement | The breakdown agreed, with W186 and W187 as written: decision 148, revision 141. The user asked for the implementation to run in a new session. |
| 2026-12-04 | Q1 of the implementing session (`evidence/D10P/DECISIONS-PENDING.md`), the assigned O-S cases | (a), with the user's rule "You should always implement based only on trades that the app can handle today": decision 149, revision 142, A369. T10P.2's case and T10P.3's cases are replaced; T10P.2-D1 adds T10P.2's. |
| 2026-12-05 | Q3 of the implementing session, the Trade Summary of a Trade whose saved lifecycle disagrees with its facts | (a), keep T10P.4's behaviour: the summary follows the facts. Decision 150, revision 143, A370, section 1.1 and section 6.1. No task added. |
| 2026-12-05 | Q4 of the implementing session, "to open" / "to close" for a Trade whose facts cannot be replayed | (a), keep T10P.7's words: plain "Buy" / "Sell". Decision 151, revision 144, A371, section 1.1 and section 6.1. No task added. |
| 2026-12-05 | Q5 of the implementing session, the Today drawer's "Stale context" line after a contract's expiration | (a), drop it: no line for a held contract past its expiration (T10P.12's behaviour kept). Decision 152, revision 145, A372, section 1.1 and section 6.1. No task added. |
| 2026-12-05 | Q6 of the implementing session, `replayTrade`'s second `valueTrade` for Trade Detail's meter | (a), keep it: `meterOf` values the Trade for the meter; Detail's meter unchanged. Decision 153, revision 146, A373, T10P.16's removals. No task added. |
| 2026-12-05 | Q7 of the implementing session, the gate audit's rows 1 to 7 (details no screen reads yet) | (a), keep them for D10; notes added to D10's and D20's sections of the implementation plan. Decision 154, revision 147, A374. No task added. |

---

## 10. Progress

| Task | Status | Commits |
|---|---|---|
| T10P.1 | Done | `16f388f0` |
| T10P.2 | Done | `681e7336`; B1 `69b5ff87` |
| T10P.2-D1 | Done (carries out decision 149) | `46987583` |
| T10P.2-F1 | Done (browser-5 stage; Light) | `bbf1e009` |
| T10P.3 | Done | `9b9ea031` |
| T10P.4 | Done | `7a5bff06` |
| T10P.5 | Done | `d2c262b0` |
| T10P.6 | Done | `011eb6fe` |
| T10P.7 | Done | `f4f13c46` |
| T10P.8 | Done | `fd3d4db5` |
| T10P.9 | Done | `7472703d` |
| T10P.10 | Done | `0cdeb972`; B1 `ac5af615` |
| T10P.11 | Done (Light) | `17462933` |
| T10P.12 | Done | `e593384c` |
| T10P.13 | Done | `193d7974`; B1 `7046fd0f` |
| T10P.14 | Done | `71d93ef3`; D1 `147b80cd` |
| T10P.15 | Done | `6d67f3fb` |
| T10P.16 | Done (`replayTrade`'s `valueTrade` kept, decision 153) | `9350c47f`; B1 `8f50e140` |
| T10P.17 | Done | `c3b84a2e` |
| T10P.18 | Done | `ed978a50` |
| T10P.19 | Done | `2d25cf6f`; D1 `9fbb3895` |
| T10P.20 | Done | `ed0fb366` |
| T10P.21 | Done | `3dbd1b82` |
| T10P.22 | Done | `58aeae1d`; B1 `c7b00a10` |
| T10P.23 | Done (audit; full tier; critic-1, no defects; benchmark passed) | |
