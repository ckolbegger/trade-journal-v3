# D10 prefactor structural evidence

## Reading (session 1, 2026-12-04)

Read in full: the handoff, `plan/kickoff.md`, `AGENTS.md`, `.claude/docs/implementing.md`; the breakdown's sections 1, 2, 4, 5, 6, 7, 8, 9 and 10; the design record's sections 1 to 7; `plan/D10-prefactor-spec-changes.md`. From `plan/implementation-plan.md`: "Rules every deliverable follows" with its cumulative obligations and the benchmark rule, the deliverable summary, every decision's heading line (1 to 148), and decisions 113, 115, 122, 143, 147 and 148 in full. The `specs/` ranges of A348 except the acceptance-contract rows: `glossary.md`, ADRs 0001, 0003 and 0007, `overview.md`, `trade-analysis.md`, `trade-views-and-reporting.md`, `market-data.md`, `daily-review.md`, `trade-workflows.md`, `workspace.md`, `ui-contract.md`, `delivery-contract.md`, `trade-record.md` and `reference-catalog.md`. Earlier breakdowns: D11's A346 and A347, D9's P130, P133, A260, W51 and W52, D08P's A211 and W3, the D7S prefactor's P77.

Read while T10P.1 ran: decisions 48, 69 (its opening), 78, 101, 112 and 144 in full; the acceptance-contract rows of A348 (AC-SET-003, AC-SET-005, AC-REV-002, AC-MARK-007, AC-CALC-002, AC-CALC-003, AC-UI-002, AC-PERF-001); the acceptance matrix's opening sections; the D7S prefactor's T7SP.17; `plan/D07-approved-words.md` C1 to C8; the opening of the freeze record; the breakdown's section 3 opening and T10P.2.

Not read, to keep the main session's context small (decision 45's intent, as D11's session did): the other decisions' full text (only their heading lines), the earlier deliverables' definition sections (D1 to D9.5 and D11), and the plan's tech debt list. The handoff lists these; the final report says so. Each brief names the ranges its subagent reads, and the main session reads a range itself before a brief, an ocr judgement or a pending decision that depends on it.

## Run order (decision 113)

One task at a time, in the Progress section's order; no waves or lanes. Each task is blocked by the tasks the task graph names.

| Task | Level | Blocked by |
|---|---|---|
| T10P.1 | Light | — |
| T10P.2 | Full | T10P.1 |
| T10P.3 | Full | T10P.2 |
| T10P.4 | Full | T10P.3 |
| T10P.5 | Full | T10P.4 |
| T10P.6 | Full | T10P.2 |
| T10P.7 | Full | T10P.3 |
| T10P.8 | Full | T10P.5 |
| T10P.9 | Full | T10P.3 |
| T10P.10 | Full | T10P.5, T10P.7, T10P.9 |
| T10P.11 | Light | T10P.4, T10P.6, T10P.8, T10P.10 |
| T10P.12 | Full | T10P.11 |
| T10P.13 | Full | T10P.12 |
| T10P.14 | Full | T10P.12 |
| T10P.15 | Full | T10P.13, T10P.14 |
| T10P.16 | Full | T10P.15 |
| T10P.17 | Full | T10P.16 |
| T10P.18 | Full | T10P.17 |
| T10P.19 | Full | T10P.18 |
| T10P.20 | Full | T10P.19 |
| T10P.21 | Full | T10P.20 |
| T10P.22 | Full | T10P.21 |
| T10P.23 | Gate | all |

## T10P.1 — Tooling: the prefactor's names (Light)

Light (decision 122): no ocr, no suite run.

Change (P192): `status.sh` and `progress-sync.sh` resolve `D10P` (a name of the form D<digits>P) to `plan/D10-prefactor-*.md`, and every other name skips a file with `-prefactor-` in its name; handoff files stay skipped, the evidence-folder fallbacks (hyphen, D9.5 dot) are untouched. `package.json` `test:e2e:4` names `e2e/d10p` beside `e2e/d9 e2e/d11`. New cases: status.test.sh case 18 and progress-sync.test.sh case 8 (D99P finds the `-prefactor-` file; D99 alone finds nothing from it; D99 with its own breakdown beside it uses its own and D99P still uses the prefactor's).

| Command | Result |
|---|---|
| `bash .claude/scripts/status.test.sh` | exit 0, "all requested cases passed" (18 cases) |
| `bash .claude/scripts/progress-sync.test.sh` | exit 0, "all requested cases passed" (8 cases) |
| `.claude/scripts/status.sh D10P` | exit 0, prints the 23 Progress rows (T10P.1 to T10P.23); T10P.1 "In progress from `9ef4904c`"; "23 open task(s), 0 open question(s)" (no decisions file yet) |
| `.claude/scripts/status.sh D10` | exit 1, "no breakdown plan/D10-*.md" (D10's own breakdown does not exist yet, and the prefactor's file is no longer picked up) |
| `npx playwright test e2e/d9 e2e/d11 e2e/d10p --list --grep-invert @release-history` | exit 0, "Total: 265 tests in 52 files" (e2e/d10p absent yet) |
| `it-titles.test.sh`, `lane-setup.test.sh`, `ocr-record.test.sh`, `run-complete.test.sh`, `with-browser-lock.test.sh` | each exit 0, all passed |

## T10P.2 — `derive`: Planned Legs and Instrument Positions, carried by every view (Full)

Commit `681e7336` (51 files). Base `d0698658`. Seven of the eight cases built; the fifth (the assigned O-S) waited for Q1 and is now T10P.2-D1 (decision 149). A first subagent stopped before any edit to raise Q1; a fresh one built the task.

Public types (`src/domain/trade-analysis/derive.ts`): `PlannedLeg` {plannedLegId, role {side, instrument: Stock|Call|Put}, instrument, side, plannedQuantity (unsigned Rational), intendedEntry}; `FulfilledPlannedLeg` (+ fulfillment: Unfilled | PartiallyFilled | FilledAsPlanned | FilledWithDeviation); `InstrumentPosition` gains `servesPlannedLegs`, `expiration?`, `contractStatus?` (set only with nonzero quantity and a valuation date); `DerivedTradeState.plannedLegs`; `IncoherentFacts.plannedLegs`; the views' `holdings: Holdings` (`DerivedHoldings` {kind 'Derived', plannedLegs, positions} | `IncoherentHoldings` {kind 'IncoherentFacts', plannedLegs}), built by `holdingsOf`, on Planned/Open/Closed Detail and list items and on ConfirmPlan's `postCommit`. Removed: `contractStatuses`, `ContractStatusEntry`, `legFulfillment` (state and Detail), `LegFulfillment`. Removal grep prints nothing.

Counts: unit 289 files / 3543 tests → 290 / 3548; no unit case removed (readers rewritten, expected values kept). Snapshots: 17 `expected-views.json`, 870 deletions, 0 insertions, only `legFulfillment` keys dropped, no value changed (regenerated through the app's view code, pruned to keys the app still produces); `dump.json` and `src/persistence` diffs empty. Integration reads edited under A352 are listed in `tdd-log/T10P.2.md`.

Subagent notes and the main session's rulings (for the final report):
- `tests/integration/d2/integrity-incoherent.test.ts:124` compares the incoherent Planned item with `toStrictEqual`, so the added `holdings` field had to enter its expected shape (`{ kind: 'IncoherentFacts', plannedLegs: expect.any(Array) }`). Ruled within A352 (only the expected shape changes, no value), not a pending decision.
- ConfirmPlan's `postCommit` carries `holdings` beside `derivation`, because `confirmed-detail.ts` (UI) may not import Trade Analysis. Implementation-level; recorded for review.
- Case 1 uses the unit builder's O-S (stored `-2`, planned quantity 2) where the case text says 1; case 6 runs O-S on Fri 11-20 after the close (DueToday while held). Values come from the fixtures; recorded.
- The subagent reported the integration run at 179 files / 457 tests (`npm run test:integration`) against provenance's 178 / 459 (`npx vitest run tests/integration`); it added one file and two cases and deleted none (`git show --stat` confirms no integration case removed). Checked against the suite run below.
- Browser (decision 143): 25 spec files using the Plan and risk drawer, all passed (54, 19 and 45 in three batches); per-file counts kept only for the third batch; ports not checked after the second batch.
- For T10P.3: the Planned and Closed lists derive without a date, so their Positions carry no contract status. For T10P.6: `PlannedLeg` is exported from `domain/trade-analysis/index.ts`, not `app/types.ts`. For T10P.4: `confirmed-detail.ts` reads `postCommit.holdings`.

## T10P.2

ocr of T10P.2 (session 79840899): complete, 33 files, 3 findings. `evidence/D10P/ocr/T10P.2-681e7336.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/domain/trade-analysis/derive.ts:466` | The second `holdingsOf` overload takes `Pick<IncoherentFacts,'plannedLegs'>`, so an un-narrowed `DerivationResult` also matches it and is typed `IncoherentHoldings` even when it is `Derived` | Valid (latent: no caller passes the union today; T10P.3 and T10P.4 add callers) | bug task T10P.2-B1 |
| medium | test | `tests/integration/d10p/holdings.test.ts:54` | The Closed Trade's Position asserts `servesPlannedLegs: expect.any(Array)`, so losing the Planned Leg id once the Position is back at 0 would pass | Valid | carried out by T10P.2-D1, whose case (decision 149) is exactly this: the put Position back at 0 keeps its Planned Leg's id; no separate bug task |
| low | style | `src/domain/trade-analysis/derive.ts:714` | `contractStatusOf` nests a ternary | Style only | tech-debt.md |

**T10P.2-B1.** Finding: `holdingsOf`'s second overload takes `Pick<IncoherentFacts, 'plannedLegs'>`, which every `DerivationResult` satisfies. Defect: a caller passing an un-narrowed `DerivationResult` (a Derived one included) gets `IncoherentHoldings` as its static type, so its reads of `positions` are refused or, after a cast, wrong; T10P.3 and T10P.4 add callers. Case: "it should type holdingsOf's result as Holdings for an un-narrowed DerivationResult, DerivedHoldings for a Derived one and IncoherentHoldings for IncoherentFacts". The defect is in the types alone, so its red is a type assertion failing `npm run typecheck` (an exception to the red rule's "not a type error", because the type is the behaviour under test; recorded for review).

### T10P.2-B1

Commit `69b5ff87`. `holdingsOf<T extends DerivationResult | Pick<IncoherentFacts, 'plannedLegs'>>(answer: T): HoldingsOf<T>`, with `HoldingsOf<T> = T extends DerivedTradeState ? DerivedHoldings : IncoherentHoldings` distributing over the union (overloads could not separate `IncoherentFacts` from the union). Runtime unchanged; one internal cast. Red: `npm run typecheck` exit 1, TS2344 on the `expectTypeOf` assertion (hand-written red row, a type failure by design); measured on the first form (`derived as DerivationResult`), then the line became `derive({ record: osRecord() })` to satisfy lint, which is typed `DerivationResult` too, so the same overload would have failed it. Green: typecheck exit 0, `tdd.sh green` pass. Checks all exit 0; `src/domain/trade-analysis src/coordinators` 92 files / 987 tests pass.

ocr of T10P.2-B1 (session 3c5aa290): complete, 2 files, no findings. `evidence/D10P/ocr/T10P.2-B1-69b5ff87.json`.

### T10P.2-D1 (decision 149)

Commit `46987583`. The decision-149 case at `derive` ("should give O-S put Position, back at 0 after its Expiration is recorded, the id of the Planned Leg it served", with quantity 0) and, at the view, `tests/integration/d10p/holdings.test.ts`'s Closed O-S Position now asserts `servesPlannedLegs: [plannedLeg.plannedLegId]` (the ocr test finding on T10P.2). **Both passed on their first run, flagged:** T10P.2's `servedPlannedLegsOf` already gives the id at quantity 0. Mutation: `servesPlannedLegs` set to `[]` at quantity 0 (one line in `derive.ts`); unit run failed `expected [ [] ] to deeply equal [ [ 'leg-os' ] ]`, the d10p integration run failed on the Derived holdings; restored, `git diff -- src` empty. No production change. Checks all exit 0.

### T10P.2-D1

ocr of T10P.2-D1 (session 33fbe188): complete, 2 files, no findings. `evidence/D10P/ocr/T10P.2-D1-46987583.json`.

**Suite run `t10p.2`** (after T10P.2, T10P.2-B1 and T10P.2-D1, at `46987583`; browser-auto `d0698658` chose the full tier: "first matching path since d0698658: src/app/types.ts"): unit 290 files / 3550 tests pass; integration 179 / 457 pass; browser-1 129 pass (6.2 m), browser-2 79 pass (5.3 m), browser-3 55 pass (3.9 m), browser-4 261 pass, 4 skipped (8.6 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete. One run covers the task, its bug task and its follow-on (each reviewed clean first), recorded as a main-session choice.
- Integration count: D11's last recorded run (`evidence/D11/suite-runs/T11.36-D7-B3-integration.txt`) lists 178 files / 455 tests; this run lists every one of those names plus T10P.2's two new cases (457). The 459 in `provenance.md` came from the session-start run through the output filter; no case was lost.
- browser-4 took 8.6 minutes, over the 8-minute line of `implementing.md` ("add a `browser-5` stage for the newest folders"): follow-on T10P.2-F1 (Light, tooling) adds it before T10P.3.

## T10P.2-F1 — Tooling: a browser-5 stage (Light)

Light (decision 122): no ocr, no suite run.

Why: browser-4 took 8.6 minutes in the complete run after T10P.2 (`evidence/D10P/suite-runs/t10p.2-browser-4.txt`), over the 8-minute limit in `.claude/docs/implementing.md`, "After each task", step 3.

Change:
- `package.json`: `test:e2e:4` keeps `e2e/d9` (which also matches d9ar, d95, d9r2); new `test:e2e:5` names `e2e/d11 e2e/d10p`; `test:e2e` also runs `:5`.
- `.claude/scripts/full-suite.sh`: stage `browser-5` (usage, header, stage list, the `browser-full` and `browser-auto` next-step messages, the removed-`browser` message), `browser-task` reads `test:e2e:5` too. Its `--current-folder` mapping is derived from the evidence name (`D10P` gives `e2e/d10p`, `D11` gives `e2e/d11`), so it needed no change; browser-auto's path rule (`choose_tier`) is untouched.
- `.claude/scripts/run-complete.sh`: a full-tier run needs eight files (browser-5 added); any of browser-1 to browser-5 marks the full tier.
- `.claude/scripts/acceptance-commands.sh`: accepts `npm run test:e2e:5` and counts it in `npm run test:e2e`.
- `.claude/agents/suite-runner.md` and `.claude/docs/implementing.md`: five stages, eight files, new deliverables join browser-5, a browser-6 stage is the next split.
- `run-complete.test.sh`: the full-tier case now has browser-5; new cases pin "four-stage run missing browser-5 is INCOMPLETE" and "browser-5 alone names browser-1 and browser-4". All earlier cases kept.

Verification:
- `bash .claude/scripts/run-complete.test.sh`: PASS, exit 0. `bash .claude/scripts/status.test.sh` and `progress-sync.test.sh`: all cases passed, exit 0. `full-suite.sh` and `acceptance-commands.sh` have no .test.sh; `bash -n` on both: exit 0; `full-suite.sh --current-folder evidence/D10P` prints `e2e/d10p`.
- `npx playwright test e2e/d9 --list --grep-invert @release-history`: exit 0, Total: 197 tests in 49 files.
- `npx playwright test e2e/d11 e2e/d10p --list --grep-invert @release-history`: exit 0, Total: 68 tests in 3 files. 197 + 68 = 265, T10P.1's combined count.
- `.claude/scripts/run-complete.sh evidence/D10P t10p.2` (an old four-browser-stage run): prints `browser-5: missing` and `run INCOMPLETE`, exit 1. Old four-stage runs no longer read as complete; this is deliberate (as decision 119's browser-4 did), so a new full-tier run cannot skip browser-5. A five-stage run (browser-1 to browser-5) is accepted, pinned by the updated run-complete.test.sh. Only the next full-tier run needs browser-5; recorded runs of earlier labels are not rechecked.
- Plan text naming `test:e2e:4` (grep over plan/ and specs/, read-only): plan/D10-prefactor-trade-analysis-and-valuation.md lines 294 and 574 (the line 574 command lists `e2e/d9 e2e/d11 e2e/d10p` directly, so it still covers all three); plan/D09.5-daily-review-redesign.md lines 154 and 2111 and plan/D09R2-review-marks-grid.md line 365 concern e2e/d95 and e2e/d9r2, which stay in `test:e2e:4` by the `e2e/d9` prefix. No line would stop covering e2e/d11 or e2e/d10p, except that the T10P.1 note at line 294 and structural.md line 45 above name `test:e2e:4` as holding d11 and d10p historically; they are history, not commands.

Main session's note on T10P.2-F1: `run-complete.sh` now requires browser-5 for the full tier, so the earlier four-stage run `t10p.2`, checked complete before the change, would now print INCOMPLETE; it stands as recorded.

## T10P.3 — `derive`: the lifecycle answers and each Execution's effect (Full)

Commit `9b9ea031`. Base `5cc9f1de`. Nine cases (two reworded by decision 149): eight valid reds; **one first-run pass, flagged**: "should give a stock Trade no expiration" (the earlier code left the field absent); mutation: `nextExpirationOf` returned `{ date: '1970-01-01', contracts: [] }` with no option, which failed `expected { kind: 'Derived', …(30) } to not have property "nearestExpiration"` (the field's name at that run); restored.

Public types (`derive.ts`): `NextExpiration` {date, status?, contracts}; `WatchedInstrument` {instrument, standing: Held | UnderlyingOnly | HeldAndUnderlying, servesPlannedLegs}; `ExecutionEffect` = Opens | Closes; `DerivedTradeState` gains `nextExpiration?`, `holdsStock`, `holdsOption`, `watched`, `executionEffects` (by Execution id); `DerivedHoldings` gains `watched`, `nextExpiration?`, `holdsStock`, `holdsOption`. Nothing removed; no snapshot regeneration (added fields); stored-data diffs empty; removal grep empty. Unit +9 cases.

Subagent notes and the main session's rulings (for the final report):
- The field is `nextExpiration`, not section 1.4's indicative `nearestExpiration`: `tests/integration/d8r/detail.test.ts:34,45,55` assert the Detail JSON never holds the text "nearest" (D8R's P111). Names are indicative; accepted. T10P.5 and T10P.8 read `nextExpiration`.
- A dateless derive (the Planned and Closed lists, ConfirmPlan's `postCommit.holdings`) gives `nextExpiration` with no `status`; `tests/integration/d10p/holdings.test.ts` (T10P.3's own file) compares those items with the Detail's answer minus `status`, values kept. For T10P.5: the confirmation result's line may need a dated derive.
- A Closed Trade's `nextExpiration.status` is worked from the date like any other (a Closed Trade derived on its expiration day reads DueToday). Accepted as implementation-level; T10P.5's "Expired" line reads the date, not the status. Recorded for review.
- `watched` comes from the Positions, so a Planned Trade has none ("held now or before", glossary). `executionEffects` is on `DerivedTradeState` only (T10P.7 decides the views).
- A352 shape edits: `tests/support/views-fixtures.ts`, `open-views.test.ts:129` and `d10p/holdings.test.ts` gained the new fields; no other integration test changed.

## T10P.3

ocr of T10P.3 (session 2684ce29): complete, 5 files, no findings. `evidence/D10P/ocr/T10P.3-9b9ea031.json`.

**Suite run `t10p.3`** (at `9b9ea031`; browser-auto `5cc9f1de` chose the task tier: "no changed path since 5cc9f1de is on the full-tier list"): unit 291 files / 3559 tests pass; integration 179 / 457 pass; browser `@every-task` 5 pass (18.1 s; no `e2e/d10p` folder yet); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.4 — `derive` builds the Trade Summary (Full)

Commit `7a5bff06` (24 files). Base `d689d49f`. Six cases: four at `derive` (`src/domain/trade-analysis/trade-summary.test.ts`), two in `tests/integration/d8/repairs.test.ts`. **One first-run pass, flagged:** the fx-0145 repair case (built by the fx-0075 case's green); mutation: drop the summary from `agreementOf` in `section.ts`, failed `expected undefined to deeply equal {Stock…}`; restored. Two covering cases added at the views for the five deleted `trade-summary.test.ts` cases (list in `tdd-log/T10P.4.md`), each mutation-checked; unit count net 0. `src/domain/trade-summary.ts` gone; the builder is `src/domain/trade-analysis/trade-summary.ts` (`tradeSummaryOf`, internal; it takes structural inputs because a Trade Analysis file importing `derive.ts` can't be imported by it under `lint:deps`). `TradeSummary` exported from `domain/trade-analysis`; `DerivedTradeState.summary?`, `DerivedHoldings.summary?`; `TradeSectionRepair.summary?` from Restore's own derive (`section.ts`). `verify:fixtures` passed with no regeneration; stored-data diffs empty; removal greps empty.

Subagent notes and the main session's rulings (for the final report):
- `src/coordinators/workspace/restore.test.ts:567-571` pinned the repair line's old planned summary (section 6.1 said no case did). Its expected values became the lifecycle summaries (KO fx-0075 120 @ 3019/60, GIS fx-0145 100 @ 251/5): the change O2 (a) itself makes. Accepted.
- `derive` keys the summary on the expected lifecycle; the old callers chose by the stored lifecycle or the list. They differ only for a Trade whose stored lifecycle disagrees with its facts: a stored-Open Trade whose facts are Closed now shows its Closed summary on the Open row and the Review card, where it showed none. Asked as Q3 (a screen change before T10P.19).
- Each view carries `summary` and `holdings.summary`; only `confirmed-detail.ts` reads `holdings.summary`. Noted for the gate's unused-code audit.
- Browser (decision 143): 15 spec files chosen from the greps for Restore's repair line and summary texts, 96 tests, all pass (the subagent ran a relevant subset of the grep hits, not every hit).

## T10P.4

ocr of T10P.4 (session 6db646b9): complete, 21 files, no findings. `evidence/D10P/ocr/T10P.4-7a5bff06.json`.

**Suite run `t10p.4`** (at `7a5bff06`; browser-auto `d689d49f` chose the full tier: "first matching path since d689d49f: src/ui/screens/confirmed-detail.ts"): unit 291 files / 3559 tests pass; integration 179 / 459 pass (T10P.4's two repair cases); browser-1 129 pass (6.0 m), browser-2 79 pass (4.6 m), browser-3 55 pass (3.2 m), browser-4 193 pass, 4 skipped (5.8 m), browser-5 68 pass (1.7 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.5 — Trade Views: the expiration line from the next expiration (Full)

Commit `d2c262b0`. Base `c3c3f0de`. Three cases, all valid reds (`tests/integration/d10p/expiration-line.test.ts`); no first-run passes. Detail (every form) and the Plan confirmation's `postCommit` carry `expirationLine?: ExpirationLine` {status Expires | Expired, date, days?}, the removed `ContractExpiration`'s shape, built by `expirationLineFor(nextExpiration, status, viewMoment?)` in `trade-views.ts` (the days counted there from the View Moment; the confirmation's from `deps.clock.now()`, its derive left dateless). Removed: `ContractExpiration`, `expirationLineOf`, `optionContractOf`, `closedByExpiration`, `contractExpiration`. Closed's "Expired" gate is now the presence of the next expiration (none for a Trade closed only by Executions, T10P.3). Other Leg reads: the planned quantity sums the Planned Legs; `optionTimingOf` reads `holdsOption`; the planned-side read at :497 had gone with T10P.4; `trade-views.ts` keeps only T10P.10's `plan.legs` reads. Unit count unchanged; integration 459 to 462. Stored-data diffs and the three removal greps empty.

Subagent notes and the main session's rulings (for the final report):
- Value trap caught by existing cases: the Plan stores a short option's quantity signed (A100), so the Open list shows "-2 of -2" (fx-0223), while derive's `plannedQuantity` is unsigned. `plannedTotalOf` in `trade-views.ts` negates a short option's sum to keep today's value. Noted for group 4 (whether the screen should show it unsigned is not this prefactor's question).
- Snapshots: 9 files held the key (section 1.5 counts 10). The key was renamed in place (28 keys) after a scratch script built on the app's own code asserted that the app produces each committed value under the new key and no longer produces the old one: equivalent to regeneration pruned to the snapshot's keys; no value differs. The app also gives `days` on two lines (details[0], details[12]) whose snapshot never held it; the old rule gave days there too (both functions give days for "Expires" with a View Moment), so nothing new. Accepted.
- Browser (decision 143): 8 spec files (`d8p/cockpit`, `d8p/planned`, `d8p/states`, `d7/plan-open`, `d7/confirm-option-plan`, `d7/short-put`, `d7s/plan`, `d1/plan`), 15 tests pass; per-file counts not given. The other "Expires"/"Expired" hits (Review, Replay, chart) don't read this field.

## T10P.5

ocr of T10P.5 (session cd226144): complete, 11 files, no findings. `evidence/D10P/ocr/T10P.5-d2c262b0.json`.

**Suite run `t10p.5`** (at `d2c262b0`; browser-auto `c3c3f0de` chose the full tier: "first matching path since c3c3f0de: src/ui/cockpit/rail/identity.props.ts"): unit 291 files / 3559 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.5 m), browser-2 79 pass (4.3 m), browser-3 55 pass (3.1 m), browser-4 193 pass, 4 skipped (5.4 m), browser-5 68 pass (1.6 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.6 — The Replay's Plan column takes the Planned Leg (Full)

`ReplayPlanTerms.legs` is now `plannedLegs`, holding `PlannedLeg` (derive's type; `ReplayPlanLeg` is gone); `entryPrice` reads of those legs are `intendedEntry`, `quantity` is `plannedQuantity` (unsigned, as before). Readers: replay-series.ts (markers find a leg by `plannedLegId`), readout.props.ts, PlanBox.tsx, action-words.ts, replay-strip.ts. **Deviation:** the legs carry no `fulfillment` (the breakdown said the snapshots gain it): with it, the existing case "should leave the Plan column unchanged after a second lot" fails, since the fulfillment changes as the Trade fills. See `tdd-log/T10P.6.md`.

| Command | Result |
|---|---|
| `npm run typecheck`; `npx tsc6 --noEmit`; `npm run lint` (2 pre-existing warnings in OwedDebtItem.tsx); `npm run lint:deps` | each exit 0 |
| `npx vitest run src/domain/trade-analysis src/ui src/coordinators/daily-review src/coordinators/trade-views` | 175 files / 2419 tests pass |
| `npm run test:unit` | before 291 / 3559, after 291 / 3559 |
| `npm run test:integration -- d9` | 40 files / 128 tests pass |
| `npm run test:integration` | before 180 / 462, after 180 / 462 |
| `npm run verify:fixtures` | OK, all 10 workspace fixtures and 6 backup fixtures views equal |
| `git diff --stat tests/fixtures` | 6 files, 352 insertions, 132 deletions (expected-views.json only) |
| `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'`; `git diff claude-opus-5.5-d11 -- src/persistence` | both print nothing |
| `grep -rn 'ReplayPlanLeg\|terms\.legs\|terms?\.legs\|l\.entryPrice\|leg\.entryPrice' src tools tests` | prints nothing |
| the three earlier removal greps (contractStatuses etc.; trade-summary names; ContractExpiration etc.) | each prints nothing |
| Browser: 15 spec files (grep of e2e for plan-box, "The Plan's exit", "Holding leaves the Plan", "Entry: ", "The Plan says", plan-block, "Reward to risk", replay-strip): d7/plan-open, d7sp/review-dated-line, d9/gaps, d9/replay, d9/review, d95/action-form, d95/action, d95/card, d95/replay-strip, d95/replay, d95/sale, d9ar/cards, d9ar/readout, d9ar/responsive-a11y, d9ar/states | 83 passed, 0 failed (one run; per-file counts not kept); ports 5175, 9341, 9342 free before and after |

Main session's rulings on T10P.6 (for the final report):
- The Replay's Planned Legs carry the Planned Leg's own fields (`PlannedLeg`: id, role, instrument, side, quantity, intended entry), not `fulfillment`; section 4's expected result said the snapshots gain "id, role and fulfillment". Passing derive's `FulfilledPlannedLeg` through failed the existing case "should leave the Plan column unchanged after a second lot" (`replay-series.test.ts`), since fulfillment changes as the Trade fills while the Plan column shows the Plan as it stood. The existing case keeps its values (section 8: a failing case is a defect to investigate, not an expectation to change); the snapshots gain `plannedLegId` and `role` only. Accepted as a correction of the breakdown's wording; no screen change.
- Browser (decision 143): 15 spec files from the grep, 83 tests pass; per-file counts not given.

## T10P.6

ocr of T10P.6 (session 2518e394): complete, 15 files, no findings. `evidence/D10P/ocr/T10P.6-011eb6fe.json`.

**Suite run `t10p.6`** (at `011eb6fe`; browser-auto `56b6c09a` chose the full tier: "first matching path since 56b6c09a: src/ui/cockpit/replay/readout.props.ts"): unit 291 files / 3559 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.6 m), browser-2 79 pass (4.4 m), browser-3 55 pass (3.2 m), browser-4 193 pass, 4 skipped (5.4 m), browser-5 68 pass (1.9 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.


## T10P.7 — Execution words from Lot matching (Full)

`executionWhat(execution, effect, timeZone)` words "Buy to open" / "Sell to close" from derive's `ExecutionEffect` (T10P.3), not from a Planned Leg lookup. Home of the effect: `DerivedHoldings.executionEffects` (Detail, list items, ConfirmPlan's postCommit); the receipts read `postCommit.derivation.executionEffects`; `OwedReflection.legs` is replaced by `OwedReflection.executionEffects` (that reflection's Executions only), Daily Review's `reflectionsOf` taking the derivation (the owed card derives first; the walked card passes `found.integrity`). **Deviation:** facts that cannot be replayed have no effect, so their option Executions are worded without "to open/close" (before: from the stored Plan's Leg side). See `tdd-log/T10P.7.md`.

| Command | Result |
|---|---|
| `npm run typecheck`; `npx tsc6 --noEmit`; `npm run lint` (2 pre-existing warnings in OwedDebtItem.tsx); `npm run lint:deps` | each exit 0 |
| `npx vitest run src/ui src/coordinators/daily-review src/coordinators/trade-views` | pass |
| `npx vitest run src/domain/trade-analysis src/coordinators` | pass |
| `npm run test:unit` | before 291 files / 3559 tests, after 291 / 3560 (one new case). Under full-suite load the eslint-spawning cases tools/estimate-rules.test.ts, tools/wording-rules.test.ts and src/app/bench-generator.test.ts time out (a different pair each run); the three pass alone (74 tests) |
| `npm run test:integration` | before 180 / 462, after 180 / 462 pass |
| `npm run verify:fixtures` | OK, all 10 workspace fixtures and 8 backup fixtures views equal |
| `git diff --stat tests/fixtures` | 12 files changed, 72 insertions, 144 deletions (expected-views.json only) |
| `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'`; `git diff claude-opus-5.5-d11 -- src/persistence` | both print nothing |
| `grep -rn 'executionWhat([^)]*legs' src`; `grep -nw legs src/ui/screens/execution-line.ts src/ui/screens/trade-detail/Position.tsx src/coordinators/daily-review/types.ts`; `grep -n 'ExecutionsSection.*legs' src/ui/cockpit/drawers/position.props.ts` | each prints nothing |
| the four earlier removal greps (contractStatuses etc.; trade-summary names; ContractExpiration etc.; ReplayPlanLeg etc.) | each prints nothing |
| Browser (decision 143): 33 spec files, 124 passed, 0 failed, one run (grep of e2e for "to open", "to close", execution-what, "Executions (", execution-toggle, "Entry recorded", "Exit recorded", "'Reflections'", "Reflect on"): d2/after-save 1, d2/migration 2, d2/no-save 2, d2/open-position 3, d2/responsive-a11y 4, d2/ui-alignment 43, d5/detail-debt 3, d5/due-timing 2, d5/faults 2, d5/kill-offline 2, d5/no-save 1, d5/responsive 2, d5/review-debt 2, d5r/responsive-a11y 3, d5r/review 2, d6/close-review 1, d6/exit-action 1, d6/exit-requirements 2, d6/exit 1, d6/kill 1, d6/offline 1, d6/responsive-a11y 4, d6/runtime-failure 2, d7/settlement-due 1, d7/short-put 1, d7p/layout 4, d8p/journal-final-session 2, d8p/lot-matches-fit 2, d8p/states 3, d8r/names 1, d95/card 8, d95/exit-banner 7, d95/sale 8 | 124 passed; ports 5175, 9341, 9342 free before and after |

Main session's notes on T10P.7 (for the final report):
- Commit `f4f13c46` (33 files). The effect's home is `DerivedHoldings.executionEffects` (on every view and save result); `OwedReflection.legs` became `executionEffects?` (that reflection's Executions only). 12 snapshots: `OwedReflection.legs` removed (24), `OwedReflection.executionEffects` added (24), each effect checked equal to what the old side-and-action rule gave; no value differs. One new case (an incoherent Detail's option Execution), a first-run pass with its mutation recorded; each caller and the open/close mapping were also mutation-checked against existing cases.
- **Screen change found, asked as Q4 (queued behind Q3):** a Trade whose facts cannot be replayed (`IncoherentFacts`) has no Lot matching, so its option Executions now read "Buy 1 XYZ Nov 20 $55 Call" where today they read "Buy to open 1 XYZ Nov 20 $55 Call" (the old words came from the stored Plan's Leg side). No existing case pinned them. T10P.8 goes on; an answer that keeps today's words becomes T10P.7-D1.
- The subagent saw three eslint-spawning unit files (`tools/estimate-rules.test.ts`, `tools/wording-rules.test.ts`, `src/app/bench-generator.test.ts`) time out under full-suite load in its own runs, a different pair each time; each passes alone. Watched in the suite run.
- Browser (decision 143): 33 spec files, 124 tests pass, per-file counts given in the subagent's report (`tdd-log/T10P.7.md`).

## T10P.7

ocr of T10P.7 (session ec7e0936): complete, 19 files, 1 finding. `evidence/D10P/ocr/T10P.7-f4f13c46.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| low | style | `src/ui/screens/execution-line.ts:13` | The role is built with a nested ternary (no effect, then Opens or Closes) | Style only; same words either way | tech-debt.md |

Q4 answered (a) on 2026-12-05: decision 151, revision 144, A371; no follow-on.

**Suite run `t10p.7`** (started at `f4f13c46`; browser-auto `98efca80` chose the full tier: "first matching path since 98efca80: src/app/types.ts"): unit 291 files / 3560 tests pass (no eslint-spawning timeouts); integration 180 / 462 pass; browser-1 129 pass (6.5 m), browser-2 79 pass (5.2 m), browser-3 55 pass (3.6 m), browser-4 193 pass, 4 skipped (5.8 m), browser-5 68 pass (2.4 m); checks 14 of 14 exit 0. HEAD moved during the run by two plan-only commits (revisions 143 and 144, `a2d58eca`, `d841f16e`; no source change), so browser-2 and browser-3 ran at `a2d58eca` and browser-4, browser-5 and the checks at `d841f16e`, on the same code. Ports free before and after. `run-complete.sh`: run complete.

## T10P.8 — The Review card reads derive's answer (Full)

The Review card's expiration line (`DailyTradeReview.nextExpiration`, replacing `expiration`) comes from derive's next expiration (date, status, contracts), the sessions left counted from the calendar while the contract is Live; `figuresOf` chooses its frame from derive's `holdsOption` (its removal is T10P.13's); the Closed card's sale or buyback words and Entry cell come from the Planned Leg (`OwedTradeSummary` Closed: `plannedLegs`, `stops`, `targets`, `plannedReward`, `plannedR`; `plan` and `optionSide` gone). Words unchanged. See `tdd-log/T10P.8.md`.

| Command | Result |
|---|---|
| `npm run typecheck`; `npx tsc6 --noEmit`; `npm run lint` (2 pre-existing warnings in OwedDebtItem.tsx); `npm run lint:deps` | each exit 0 |
| `npx vitest run src/coordinators/daily-review src/ui` | 131 files / 1976 tests pass |
| `npx vitest run src/domain/trade-analysis src/coordinators` | 93 files / 997 tests pass |
| `npm run test:unit` | before 291 files / 3560 tests, after 291 / 3560 |
| `npm run test:integration` | before 180 / 462, after 180 / 462 pass (first run after the source change failed 4 backup-v8 view comparisons until the snapshots were regenerated) |
| `npm run verify:fixtures` | OK, all 10 workspace fixtures and 8 backup fixtures views equal |
| `git diff --stat tests/fixtures` | 6 files changed, 162 insertions, 18 deletions (expected-views.json only) |
| `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'`; `git diff claude-opus-5.5-d11 -- src/persistence` | both print nothing |
| `grep -rn --exclude=ExitReceipt.tsx 'optionSide\|summary\.plan\b' src tools tests` | prints nothing |
| `grep -n 'readonly expiration' src/coordinators/daily-review/types.ts` | as written prints 4 lines, all the fields that stay (`expirations` :216, :242, :465; `expirationStanding` :401); the tightened `grep -n 'readonly expiration?' ...` prints nothing |
| the earlier removal greps (contractStatuses etc.; trade-summary names; ContractExpiration etc.; ReplayPlanLeg etc.; T10P.7's three) | each prints nothing |
| Browser (decision 143): grep of e2e specs for "now-box", "NowBox", "How it ended", "Plan and what happened", "sold all", "bought back", "'Expiration'", "Expires", "Expired", "sessions left", "Close Review", "Settle Later", "owed" gave 44 spec files; three runs under with-browser-lock.sh | 155 passed, 0 failed: first 15 files 37 (d2/migration, d2/narrow, d4/responsive-a11y, d4/review, d5/due-timing, d5/faults, d5/responsive, d5/review-debt, d5r/review, d5r/sliders, d6/close-review, d6/exit-requirements, d6/kill, d6/responsive-a11y, d6/runtime-failure); next 15 files 28 (d7/kill 1, d7/no-save 1, d7/offline 1, d7/plan-open 3, d7/responsive-a11y 4, d7/review-expiration 1, d7/runtime-failure 2, d7/settlement-due 1, d7s/responsive-a11y 2, d7sp/review-dated-line 1, d8p/cockpit 1, d8p/history 2, d8p/planned 2, d8p/states 3, d8r/states 3 (the batch's counts, from its output)); last 14 files 90 (d95/action 5, d95/card 8, d95/close-review 6, d95/closed-card 1, d95/exit-banner 7, d95/expiration 10, d95/replay 5, d95/sale 8, d95/settle-later 2, d95/upgrade 1, d9ar/chart 15, d9ar/readout 13, d9ar/review 5, d9ar/states 4). Ports 5175, 9341, 9342 free before and after |

Main session's rulings on T10P.8 (for the final report):
- Section 4's grep `grep -n 'readonly expiration' src/coordinators/daily-review/types.ts` also matches the Day card's `readonly expirations` list and `expirationStanding`, which stay; the tightened `grep -n 'readonly expiration?'` prints nothing. Accepted: the breakdown's grep was looser than its intent.
- The Closed owed summary loses `plan` and `optionSide`; its `stops`, `targets`, `plannedReward` and `plannedR` move to the summary's top level (design record section 3.6 names only the Leg copies). Accepted.
- `closed-card.test.ts`'s two short-sign cases now pass the Planned Leg's unsigned quantity (the stored Plan's signed one no longer reaches the card); their expected words are unchanged, and the sign-stripping is covered at `derive` (`planned-legs.test.ts`). A352 (shape), recorded for review.
- The mutation check found the `sessionsLeft` gate unpinned by any case (only `verify:fixtures` caught it); a due-day assertion was added to `settlement.test.ts`. Unit count unchanged (3560).
- Browser (decision 143): 44 spec files, 155 tests pass; per-file counts given for two of the three batches.

## T10P.8

ocr of T10P.8 (session 2d780f3c): complete, 12 files, no findings. `evidence/D10P/ocr/T10P.8-fd3d4db5.json`.

**Suite run `t10p.8`** (at `fd3d4db5`; browser-auto `25b999d0` chose the full tier: "first matching path since 25b999d0: src/app/types.ts"): unit 291 files / 3560 tests pass; integration 180 / 462 pass; browser-1 129 pass (6.5 m), browser-2 79 pass (4.7 m), browser-3 55 pass (3.6 m), browser-4 193 pass, 4 skipped (6.3 m), browser-5 68 pass (2.1 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.9 — Trade Workflows, the receipts and the tools read the Planned Legs from derive (Full)

Changes: `record-position-change.ts` reads the served Planned Legs from `beforeDerived.plannedLegs` (Derived or IncoherentFacts; `plannedLegId` replaces the Plan Leg's `factId`); `ExpirationReceipt` and `ExitReceipt` take the Leg's side from `postCommit.derivation.plannedLegs[0]` (ExitReceipt's local `optionSide` is gone; its Instrument test and side read the same Planned Leg); `tools/fixtures-freeze.ts` (3 places), `tools/fixtures/freeze-seed6.ts` and `tools/capacity/measure-page.ts` take `confirmed.postCommit.derivation.plannedLegs[0]!.plannedLegId`. The freeze scripts were not run. `measure-page.ts` is not on `verify:capacity`'s path (that tool only reads the basis file); `verify:capacity` was run anyway and passes.

| Command | Result |
|---|---|
| `npm run typecheck`; `npx tsc6 --noEmit`; `npm run lint` (2 pre-existing warnings); `npm run lint:deps` | each exit 0 |
| `npx vitest run src/coordinators/trade-workflows src/ui/screens` | 60 files / 1106 tests pass |
| `npx vitest run src/domain/trade-analysis src/coordinators src/ui` | 198 files / 2703 tests pass |
| `npm run test:unit` | before 291 / 3560, after 291 / 3560 |
| `npm run test:integration` | before 180 / 462, after 180 / 462 pass |
| `npm run verify:fixtures`; `npm run verify:capacity` | OK |
| `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'`; `git diff claude-opus-5.5-d11 -- src/persistence` | both print nothing |
| section 4's two greps (`plan\.legs` in record-position-change.ts; `trade\.plan\.legs` in the three receipts and tools) | print nothing |
| all earlier removal greps, T10P.8's, and `grep -rn 'optionSide' src tools tests` | each prints nothing (`grep -n 'readonly expiration'` prints the same 4 stay-fields as in T10P.8) |
| Browser (decision 143): 27 spec files from a grep of e2e/ for "Exit recorded", "Expiration recorded", receipt ids and side words (d6 close-review, exit-action, exit-requirements, exit, kill, offline, responsive-a11y, runtime-failure; d7 kill, offline, responsive-a11y, review-expiration, runtime-failure, settlement-due, short-put; d7p layout; d8p journal-final-session, lot-matches-fit, states; d8r names; d95 card, exit-banner, expiration, sale, settle-later; d9ar responsive-a11y, states), three runs under with-browser-lock.sh | 7 + 21 + 65 = 93 passed, 0 failed; ports 5175, 9341, 9342 clear after |

## T10P.9

ocr of T10P.9 (session 22dc2599): complete, 5 files, no findings. `evidence/D10P/ocr/T10P.9-7472703d.json`.

Main session's note on T10P.9's ocr: ocr's default path rule skipped `tools/fixtures/freeze-seed6.ts` (one line: the Execution's `plannedLegId` now comes from `confirmed.postCommit.derivation.plannedLegs[0]!.plannedLegId` instead of `planned.plan.legs[0]!.factId`). Read by the main session: the same id, from the confirmation's derive answer, which every derive form carries (`IncoherentFacts` too); typecheck and lint cover it. Browser (decision 143): 27 spec files, 93 tests pass; per-file counts not given.

**Suite run `t10p.9`** (at `7472703d`; browser-auto `665b68d2` chose the full tier: "first matching path since 665b68d2: src/ui/screens/ExitReceipt.tsx"): unit 291 files / 3560 tests pass; integration 180 / 462 pass; browser-1 129 pass (6.0 m), browser-2 79 pass (4.7 m), browser-3 55 pass (3.4 m), browser-4 193 pass, 4 skipped (6.1 m), browser-5 68 pass (1.8 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.


## T10P.10 — Trade Detail reads derive's answer; plan.legs and the option flags go (Full)

Changes: `TradeDetailView.plan.legs` (and `PlannedTradeDetail`'s) is gone from `trade-views.ts` and `confirmed-detail.ts`; every screen reads the Planned Leg from the view's `holdings.plannedLegs` (`plannedLegOf`, `src/ui/screens/trade-detail/words.ts`) and words each price, Mark and count from its Instrument: `underlyingOnly(watched, instrument)` (a watched Instrument with standing `UnderlyingOnly` takes the Underlying's price format and the Underlying's Mark), `marksWord(watched)` and the heading "Where the price(s) sit" by the count of watched Instruments, `holdings.holdsOption` for contracts or shares, the option tracks and the Entry Size unit. `optionTrade` (today, plan-risk, price-history, journal), `isOption`, `optionLeg` and `LotMatchesTable`'s `option` prop are gone: the table is headed "Opened / Closed" when a row's opening Execution is an option's, else "Bought / Sold". The Price History drawer takes the Detail's watched Instruments (`priceHistoryProps(replay, onOpenReview, timeZone, watched)`, A368). A short option's planned quantity keeps its negative sign where the Plan stored it and the screen printed it (`storedQuantity`, Entry Quality's "of -2 entered"). `tools/capacity/measure-page.ts` reads `detail.view.holdings.plannedLegs[0]!.plannedLegId` (3 places). Words on screen unchanged.

| Command | Result |
|---|---|
| `npm run typecheck`; `npx tsc6 --noEmit`; `npm run lint` (2 pre-existing warnings); `npm run lint:deps` | each exit 0 |
| `npx vitest run src/ui src/coordinators/trade-views` | 117 files / 1825 tests pass |
| `npx vitest run src/domain/trade-analysis src/coordinators` | 93 files / 997 tests pass |
| `npm run test:unit` | before 291 files / 3560 tests, after 291 / 3560 pass (no unit case removed or added) |
| `npm run test:integration` | before 180 / 462, after 180 / 462 pass |
| `npm run verify:fixtures` | OK (the 18 regenerated snapshots) |
| Snapshots | 18 `expected-views.json`: `git diff --stat` 18 files, 3190 deletions, 0 insertions; removed `details[i].plan.legs` (245 keys); added none; the app's views equal every pruned snapshot (`compareSnapshot` empty) |
| `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'`; `git diff claude-opus-5.5-d11 -- src/persistence` | both print nothing |
| `grep -rn --exclude='*.test.*' "plan\.legs\|plan\['legs'\]" src/ui src/coordinators tools` | prints nothing |
| `grep -nw optionTrade` on price-history.props.ts and journal.props.ts; on today.props.ts and plan-risk.props.ts; `grep -nw isOption src/ui/cockpit/rail/conditions.props.ts`; `grep -rnw optionLeg src`; `grep -nE '\boption\??:' src/ui/screens/LotMatchesTable.tsx` | each prints nothing |
| every earlier removal grep (T10P.2 to T10P.9, section 4's list) | each prints nothing |
| `grep -rn --exclude='*.test.*' '\.legs\b' src tools` outside `src/domain/trade-analysis` and `src/modules/trade-record` | one line: `src/app/bench-generator.ts:1168` `openHeld.push(...legs)`, a spread of the generator's own local Instrument list built from facts (section 1.5 "Not hits, and staying"), not a read of a Plan's Legs |
| Browser (decision 143): the first selection was 93 spec files from a grep of e2e/ for the Trade Detail panels, the position-change form and receipts (labels "Plan and Risk", "Price History", "Needs you", "Record entry", "Record exit", "Lot Matches", "Exit recorded", "Expiration recorded", "Trade P&L", "Entry Quality", "Planned-Leg Fulfillment", "Intended entry", "Conditions", "Journal", "Today", route `/trades/`); a second grep of the e2e support helpers that reach those screens (direct strings: `/trades/`, "Record entry", "Record exit", "Plan and Risk", "Price History", "Lot Matches", drawer and cockpit names, and the helpers that call them, such as `confirmReference`, `openTradeFromOpenList`, `openExitForm`, `recordExpiration`) found 74 more of the other 75 spec files (only one spec file of the 168 reaches none). Both batches ran under `with-browser-lock.sh npm run test:e2e:specs`: batch 1, 93 files: 334 passed, 0 failed (17.5 minutes; the d11 candles, override and restore-key specs are counted under `d11/support.ts`, 22); batch 2, 74 files: 181 passed, 4 skipped, 0 failed (7.7 minutes). Ports 5175, 9341 and 9342 free before and after each. Production code did not change between the batches; only tests and evidence did. |

Edits to tests under A352 and the snapshot regeneration are listed in `tdd-log/T10P.10.md`.

Deviations and notes for review:
- `storedQuantity` (`words.ts`) shows a short option's planned quantity negative, as the Plan stored it and Entry Quality's "0 of -2 entered" printed it, so no value changes (decision "keep today's values wherever a sign is read"). It repeats the sign rule of `plannedTotalOf` in `trade-views.ts` on the UI side. No existing case pins "of -2 entered" (searched src, e2e, tests); a later task (group 4) may drop the sign.
- `derive`'s `watched` is built from Positions, so it is empty while derive's lifecycle is Planned. A Detail of the Open form whose facts have no Execution yet (stored Open, facts Planned: a lifecycle disagreement) therefore words an option Trade's rows with the ordinary price format, "Mark" and "Where the price sits", where the `plan.legs` flag gave the plural and Underlying forms. A wording difference on a broken record only; no case or fixture reaches it.
- `d7/lifecycle.test.ts:32` is listed in section 1.5 among the stored-record reads that stay; its other half read `planned.plan.legs` (the view), so that half moved to `planned.holdings.plannedLegs`.
- `LotMatchesTable`'s header reads each row's opening Execution (an option's: "Opened / Closed"); a table with no rows reads "Bought / Sold". No receipt or drawer renders it empty.

Main session's rulings on T10P.10 (for the final report):
- Deviation "an Open-form Detail of an option Trade with no Execution words its rows as a stock": asked back, the subagent traced it from the code. Only a Trade saved Open whose facts are Planned reaches it: the Today drawer's heading would read "Where the price sits" for "Where the prices sit", and an Underlying condition's distance might show "$3.00 away" for "3.00 away". An option Trade whose facts cannot be replayed uses the Incoherent form, which reads none of these helpers; a Planned Trade's Detail reads none either. Today's app cannot produce that record (an Open lifecycle is committed with its first Execution, and Restore repairs a lifecycle that disagrees with the facts), so under the standing rule (implement only for Trades the app handles today) it is accepted without a question; noted for D10, whose Trades may legitimately hold nothing while Open (legged out).
- `storedQuantity` in `trade-detail/words.ts` turns a short option's unsigned planned quantity back into the Plan's signed one for "0 of -2 entered", repeating on the UI side the A100 sign rule T10P.5 put in `trade-views.ts` (`plannedTotalOf`). Words unchanged. A sign flip in the UI sits against ADR 0001 (the UI calculates nothing); listed for the gate's review with `plannedTotalOf`, both to go when group 4 or D10 settles how a short quantity is shown.
- `tests/integration/d7/lifecycle.test.ts:32`: its stored-record half stays; its view half now reads `holdings.plannedLegs`, every field kept (A352).
- Browser (decision 143): 167 spec files in two batches, 515 tests pass, 4 skipped; per-file counts in the subagent's run logs.

## T10P.10

ocr of T10P.10 (session 896f09bc): complete, 45 files, 2 findings. `evidence/D10P/ocr/T10P.10-0cdeb972.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `tests/integration/d2/scale-in.test.ts:39` (and the fingerprint at :45) | The expected `plannedLegId` is read from the `holdings.plannedLegs` row being asserted, so a wrong or missing id would still pass | Valid: the old test compared with `view.plan.legs[0].factId`, an independent source; an independent id is at hand in `postCommit.trade.plan.legs[0].factId` (a stored-record read, allowed in tests) | bug task T10P.10-B1 |
| low | test | `tests/integration/d7/entry-window.test.ts:98` | The same self-comparison after the restart | Valid, same defect | bug task T10P.10-B1 (with the row above) |

### T10P.10-B1

From ocr of T10P.10 (two Valid findings, one defect): `tests/integration/d2/scale-in.test.ts:39,45` and `tests/integration/d7/entry-window.test.ts:98` take the expected Planned Leg id from the very `holdings.plannedLegs` row they assert, so the identity check is gone (the A352 edit of T10P.10 lost the independent source). Each expected id comes again from an independent source (the stored record's Planned Leg id, `postCommit.trade.plan.legs[0].factId`, or the confirmation before the restart), values unchanged; a mutation (a wrong Planned Leg id in the view) shows each assertion fails.

Done: four self-comparisons fixed, not three (the two Shortfall cases in `d6/shortfall.test.ts` read the same way); each expected id is the stored Plan's Planned Leg id from the recording result held in the case (`postCommit.trade.plan.legs[0]!.factId`). Weakness shown by a temporary mutation of the view (wrong id on the first read after a restart): unfixed, the Planned Leg assertions passed; fixed, all four cases fail with `expected [ { plannedLegId: 'wrong', ... } ] to deeply equal [ { plannedLegId: 'id-0018', ... } ]`; mutation removed, they pass. Checks: typecheck, tsc6, lint (2 pre-existing warnings), lint:deps exit 0; `npm run test:integration` 180 files / 462 tests; `npm run verify:fixtures` OK; the removal greps print nothing; dump.json and src/persistence diffs empty; `git diff --stat -- src` empty. Log: `evidence/D10P/tdd-log/T10P.10-B1.md`.

ocr of T10P.10-B1 (session 6a3cecd9): complete, 3 files, no findings. `evidence/D10P/ocr/T10P.10-B1-ac5af615.json`.

**Suite run `t10p.10`** (covers T10P.10 and T10P.10-B1, at `ac5af615`; browser-auto `a0ec85ad` chose the full tier: "first matching path since a0ec85ad: src/ui/cockpit/drawers/journal.props.ts"): unit 291 files / 3560 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.9 m), browser-2 79 pass (4.6 m), browser-3 55 pass (3.3 m), browser-4 193 pass, 4 skipped (5.7 m), browser-5 68 pass (1.7 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.11 — The legs lint rule (Light)

Light (decision 122): no ocr, no suite run. The rule is `legsReadSelectors` in `eslint.deps.config.js` (four selectors: `x.legs` and `x?.legs`, `x['legs']`, a destructured `legs` key, and an indexed type `Plan['legs']`), on the `no-restricted-syntax` mechanism. It sits in every entry that sets the rule for non-exempt files: `noIdentityRules`, `domainPurityRules`, the `src/domain/instrument/` entry and, in `eslint.config.js`, `wordingWithExpirationRules`. The allowed places repeat their entry's old options without it (`legsReadExemptRules`, placed after the entries it replaces and also in the default export that `npm run lint:deps` reads): `src/domain/trade-analysis/**`, `src/modules/trade-record/**`; tests were already exempt (src tests by `expirationExemptRules`; `tests/**` and `e2e/**` are outside every entry). `tools/**` (non-test) gets its own entry with only the legs selectors, so it is not exempt.

| Command | Result |
|---|---|
| `npm run lint` | exit 0, 0 errors; the 2 existing react-hooks warnings in OwedDebtItem.tsx. `PlanForm.tsx`'s `{ legs: [leg] }`, `src/app/bench-generator.ts` (`openHeld.push(...legs)`), `src/modules/trade-record/` and `src/domain/trade-analysis/` pass. |
| planted, uncommitted: `const first = view.plan.legs[0];` in `src/ui/screens/TradeList.tsx` (line 6), `const { legs } = trade.plan;` in `tools/fixtures-freeze.ts` (line 1); `npm run lint` | fails at both lines with the rule's message: `src/ui/screens/TradeList.tsx` `6:15  error  legs-read: Read the Planned Legs from derive's answer (holdings.plannedLegs / derivation.plannedLegs); only Trade Analysis and Trade Record read a Plan's legs  no-restricted-syntax`; `tools/fixtures-freeze.ts` `1:9  error  legs-read: Read the Planned Legs from derive's answer (holdings.plannedLegs / derivation.plannedLegs); only Trade Analysis and Trade Record read a Plan's legs  no-restricted-syntax` (the other errors on those lines come from the names not type-checking). |
| `git restore src/ui/screens/TradeList.tsx tools/fixtures-freeze.ts`; `git status --short` | both files clean. |
| an untracked scratch file in `tools/` (removed after) holding `x?.legs`, `x?.['legs']`, `P['legs'][number]`, `({ legs }: P) => legs`, a local `const legs` and `[...legs, { legs: [1] }]` | the first four report legs-read (lines 3, 4, 5, 6); the local variable, the spread and the object literal pass. |
| `npm run typecheck`; `npx tsc6 --noEmit` | exit 0; exit 0 |
| `npm run lint:deps` | exit 0: no dependency violations, `lint:deps OK (src)`. (First run without `legsReadExemptRules` in the default export flagged the allowed folders; fixed.) |

Note: the first planted run also reported a wording-rule error at `TradeList.tsx:342:39` ("A price is a Mark, never a close") that a clean `npx eslint` of the restored file does not; it came with the planted line and was not investigated (not this task's rule).

Main session's note on T10P.11: the planted run's extra wording-rule error (`TradeList.tsx:342:39`, "A price is a Mark, never a close") came from the planted file only (a line inserted at the top of a module, where `view` is not in scope); the restored file lints clean, and the full lint passes. `eslint.deps.config.js` also carries the exemption, since `lint:deps` reads only its default export.

Main session's rulings on T10P.12 (for the final report):
- Commit `e593384c` (61 files). Nine cases: six valid reds; **three first-run passes, flagged** (cases 2, 3 and 4, built by case 1's green, which replaced the input outright), each with its mutation recorded in `tdd-log/T10P.12.md` (an assertion or runtime failure, restored). Two reader guards added after the subagent's own review (the rail's "Mark missing for …" item, the drawer's acknowledgment note), each red then green. Nine unit cases removed against covering cases; unit 3560 to 3562; integration 462 unchanged. 16 snapshots: 826 keys removed (`coverage`, `observation`, `staleContext` paths only), none added, no value changed. Stale `no-nested-ternary` suppression for `evaluate.ts` removed from `eslint-suppressions.json` (the ternary went). `evaluate` now throws for a state derived without a valuation date (no caller does).
- The removed "different cutoff" rule (`evaluate-option.test.ts:149`: an Underlying frame whose close differs from the contract frame's counted as foreign, the Underlying's figures Unavailable): no caller of today's app passes two different closes (`valueTrade` reads one session; `provisionalOf` re-dates both; `datedLineOf` re-stamps; the Replay passes one session), so nothing on screen differs. Design record section 4.1 ("each figure follows its own Instrument's observation") and the breakdown's removal of `underlyingForeign` take it away; T10P.13 mixes a Provisional Price with a Mark by design. Accepted; the breakdown's "covered by the third case" does not cover this one check, noted.
- **Screen change found, asked as Q5:** the Today drawer's "Stale context" line disappears for an option Trade past its expiration (Settlement Due) valued provisionally with the contract's last session Mark missing (A354: nothing required past expiration, so no entry). Reachable: Trade Detail's Get latest prices asks for each held Instrument and its Underlying (`heldKeys`), and the contract is held until the settlement is recorded. Group 4 does not touch that line.
- Two unit test names still say "coverage NotCovered" while asserting the entry's `OutsideCoverage`: tech-debt.md.
- Browser (decision 143): 59 spec files, 248 tests pass; per-file counts for five of six batches; 18 files rerun after the subagent's own changes, 55 pass.

## T10P.12

ocr of T10P.12 (session baa3e161): complete, 44 files, 3 findings. `evidence/D10P/ocr/T10P.12-e593384c.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/domain/trade-analysis/evaluate.ts:347` | `evaluate` takes the first observation for a required Instrument and doesn't reject duplicates | Doubtful: no caller can pass two observations for one Instrument (`observationsOf`, `provisionalOf`, the Replay's `evaluationOf` each pass distinct Instruments); hardening only | no bug task: a Doubtful finding becomes one only when it can happen in the app today |
| medium | bug | `src/coordinators/valuation/value-trade.ts:97` | The provisional valuation still passes Provisional Prices as Marks with `revisionId: 'provisional'` | Wrong for this task: P191 leaves the callers' reads to T10P.13, which removes the disguise | dismissed (T10P.13's) |
| medium | bug | `src/coordinators/trade-views/trade-views.ts:534` | `noLotsAfterMarksOf` infers a Mark from `marketValue.kind === 'Value'`, wrong when every Lot opened after the Mark's close | Wrong: the old `observation.mark` came from `usableMark`, already null when the Lots opened after the close, so the result is today's; `option-views.test.ts` covers it | dismissed |

**Suite run `t10p.12`** (at `e593384c`; browser-auto `4d696a85` chose the full tier: "first matching path since 4d696a85: src/ui/cockpit/drawers/today.props.ts"): unit 292 files / 3562 tests pass; integration 180 / 462 pass; browser-1 129 pass (6.0 m), browser-2 79 pass (4.6 m), browser-3 55 pass (3.4 m), browser-4 193 pass, 4 skipped (5.6 m), browser-5 68 pass (1.7 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.13 — Valuation gives `evaluate` its observations (Full)

Commit `193d7974` (38 files). Base `5a86e122`. Five cases: three valid reds; **two first-run passes, flagged** (built by T10P.12's `evaluate`, which ignores observations for Instruments not required): "no frame for a Planned, Closed or expired-contract Trade" (mutation: `observationsOf` reads the held Positions' frames when nothing is required; failed `expected [ { on: 'store', …(2) }, …(2) ] to deeply equal []`) and "the dated line gets one observation per requirement" (mutation: `datedLineOf` passes only the contract's; failed `Error: evaluate: no observation was given for the required Instrument XYZ`), both restored. Unit 2705 to 2710 in the scoped run (five added, none removed); integration 462. 16 snapshots: 158 keys removed (`details[].current.mark` 42, `underlyingMark` 12, `underlyingMarkResolution` 12, `reviewTrades[].frame` 92), none added, no value changed. Stored-data diffs and removal greps empty.

Main session's rulings (for the final report):
- `reviewTrades[].frame` (92 keys) is the Review card's `frame` that section 1.5 line 209 names "if `figuresOf` built it"; line 191 did not count it. Accepted.
- A352 reads: `d11/open-recovery.test.ts:55,102` now read the Bar from the card's replay Mark for the Review Date (`:102` gained a `toBeDefined()`); `daily-review.test.ts`'s `closeInstant` check on the removed `frame` has no entry equivalent (its `valuationDate` is still asserted); `savedAt` and `correctionReason` are read from `markResolution.mark`. Accepted, recorded for review.
- `TradeValuation.frame` stays until T10P.15, now the held Instrument's frame (the first Position with open Lots, `evaluate`'s rule).
- **Screen change found, carried out as bug task T10P.13-B1** (ocr reported it too, Valid; the plan's "nothing changes on screen" is the requirement; no user decision): the Today drawer's "acknowledged unavailable" note ("your acknowledgment, not a price") no longer shows when the Underlying was acknowledged unavailable for the Expected Mark Date and also has a Provisional Price, since the note now reads the provisional evaluation's entry. Reachable (acknowledge yesterday's Mark, then Get latest prices during today's session); no case or spec pinned it. B1 pins it with a case and restores it.
- Browser (decision 143): 40 spec files, 192 tests pass; per-file counts partly given.

### T10P.13-B1

From ocr of T10P.13 (Valid) and the subagent's own report. Restore the Today drawer's "acknowledged unavailable" note for an Underlying acknowledged unavailable for the Expected Mark Date that also has a Provisional Price, as at `5a86e122`, with a case that pins it (red first). Words unchanged.

Done. The view now carries `current.underlyingAcknowledged` (true only when the Mark-based evaluation's Underlying-only entry is acknowledged unavailable), and the Today drawer's note reads it alone, in place of the current price's kind. Red: provisional.test.ts "should keep the Underlying's Mark acknowledged unavailable on Trade Detail" (expected undefined to be true); green after. Checks: typecheck, tsc6, lint, lint:deps exit 0; vitest trade-analysis, coordinators, ui 2712 passed; test:integration 462 passed; verify:fixtures OK (no regeneration); dump.json and src/persistence diffs empty; T10P.13's three greps print nothing. Browser: 14 spec files that check or make an acknowledgment, 45 passed.

ocr of T10P.13-B1 (session 8f9732c9): complete, 5 files, no findings. `evidence/D10P/ocr/T10P.13-B1-7046fd0f.json`.

## T10P.13

ocr of T10P.13 (session 15f6657d): complete, 21 files, 1 finding. `evidence/D10P/ocr/T10P.13-193d7974.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/ui/cockpit/drawers/today.props.ts:310` | The Today drawer's "acknowledged unavailable" note for the Underlying is lost when that Underlying also has a Provisional Price: Detail shows the provisional evaluation, whose Underlying entry is a Provisional Price | Valid (the subagent had reported the same); reachable; the held contract's note is unaffected | bug task T10P.13-B1 (replaces the follow-on the main session had defined for it) |

**Suite run `t10p.13`** (covers T10P.13 and T10P.13-B1, at `7046fd0f`; browser-auto `5a86e122` chose the full tier: "first matching path since 5a86e122: src/ui/cockpit/drawers/today.props.ts"): unit 292 files / 3569 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.8 m), browser-2 79 pass (4.6 m), browser-3 55 pass (3.2 m), browser-4 193 pass, 4 skipped (5.9 m), browser-5 68 pass (1.7 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.14 — The Replay passes its frames; Estimates from the held contract (Full)

Commit `71d93ef3` (3 files). Base `2c52be18`. Two cases. Case 1 valid red. **Case 2 a first-run pass, flagged** (`frameFor` already made up a missing Mark, and T10P.12's per-Instrument observations did the rest); mutation: `evaluationOf` passes only the session's own frames, with no made-up Missing frame; failed `Error: evaluate: no observation was given for the required Instrument XYZ261218C00055000`; restored. Removed `estimableOf` and `Estimable`; `evaluationOf(state, session)` passes `state.observationRequirements.map((r) => frameFor(r.instrument, session))`; the Estimates use the first Position held at the session's close. No public type changed; no snapshot changed (the Replay is not in `expected-views.json`); unit +2; integration 462. Browser (decision 143): 25 spec files, 123 pass, 4 skipped; per-file counts not given.

Main session's ruling: **case 1 is built on a Trade the app cannot record** (the Plan names the $60 call while the Executions bought the $55 one; `record-position-change.ts:455` refuses an Execution whose Instrument is not its Planned Leg's). That breaks decision 149 (the user's rule: implement and test only on Trades the app can handle today). Follow-on **T10P.14-D1** carries the rule out: case 1 runs on O-C3 as recorded (the planned contract is the one held, as the breakdown's case says: "The first case keeps today's contract"), a first-run pass with a mutation check; the branch where the held contract differs from the planned one waits for D10 or D20, which can build such a Trade (as A369 did for the assigned O-S).

### T10P.14-D1 (decision 149)

Case 1 of T10P.14 on a recordable Trade (O-C3, the planned contract held); first-run pass with its mutation recorded.

Done. Case 1 now runs on O-C3 as recorded and checks the first session's implied volatility, share equivalent and days against `volatilityOf` and `optionShareEquivalent` on the held $55 call's inputs; a comment says the held-differs-from-planned branch waits for D10 or D20. First-run pass, flagged; mutation: the option's Mark read the Underlying's price in `estimateSessionsOf`; failed `AssertionError: expected 'Unavailable' to be 'Estimate'`; restored. No product code changed (`git diff --stat HEAD -- src ':!*.test.ts'` empty). Unit case count unchanged; replay-series.test.ts and src/domain/trade-analysis green (327); typecheck, tsc6, lint, lint:deps, verify:fixtures pass; stored data and src/persistence unchanged.

## T10P.14

ocr of T10P.14 (session 127f13aa): complete, 2 files, no findings. `evidence/D10P/ocr/T10P.14-71d93ef3.json`.

### T10P.14-D1

ocr of T10P.14-D1 (session 22ab31d0): complete, 1 file, no findings. `evidence/D10P/ocr/T10P.14-D1-147b80cd.json`.

**Suite run `t10p.14`** (covers T10P.14 and T10P.14-D1, at `147b80cd`; browser-auto `2c52be18` chose the task tier: "no changed path since 2c52be18 is on the full-tier list"): unit 292 files / 3571 tests pass; integration 180 / 462 pass; browser `@every-task` 5 pass (14.5 s; no `e2e/d10p` folder); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.15 — `valueTrade` returns `current` and `marks` (Full)

Commit `6d67f3fb` (8 files). Base `da8908ab`. Four cases, four valid reds (one earlier red row was a fixture error, noted in the log, and rerun). No first-run passes. Unit 3403 to 3407 in the scoped run (none removed); integration 462. No snapshot changed. `TradeValuation` Valued is `{ state, current, marks, settlement, gaps, frame?, datedLine? }`; with no Provisional Prices `current` is `marks` (the same object); `ProvisionalValuation` is gone; settlement, the Plan Exit facts and the sale's measure read `marks`. Browser (decision 143): 32 spec files, 108 tests pass.

Main session's rulings (for the final report):
- **The UI lines T10P.15 lists as merges** (`today.props.ts:76,80,240`, `needs-you.props.ts:44,52`, `TradeList.tsx:346`) were already at `claude-opus-5.5-d11` reads of the view's `current.provisional` figures and its `provisional.prices.find` lookups, which section 1.5 (line 77) and T10P.18 assign to T10P.18. The merges between two evaluations, in Trade Views, are gone. Left for T10P.18, accepted.
- **Case 2's figures**: the file's Long Call (2 contracts; current +$98.70 from a Provisional Price, marks +$38.70) instead of O-C3's "$250.00 and $188.05", which came from the design's deleted temporary test. Same rule, a recordable Trade. Accepted. Case 1's name still says "O-C3"; to tech debt.
- **Case 4 drops "a sale's measure"**: `measureSale` asks `valueTrade` for no Provisional Prices, so its `current` and `marks` are one evaluation; it now reads `marks` by name, and no case could fail on it. Accepted.
- **`frame` and `gaps` stay** on `TradeValuation` (the interface line at section 1.3 line 99 omits them, but no removal assigns them; `frame` feeds the Open list's `expectedMarkOf`). Accepted; the gate's unused-code audit checks them.
- `provisionalMeterOf` and the Open list's inline meter remain for T10P.16.

## T10P.15

ocr of T10P.15 (session e8bccdd6): complete, 7 files, no findings. `evidence/D10P/ocr/T10P.15-6d67f3fb.json`.

**Suite run `t10p.15`** (at `6d67f3fb`; browser-auto `da8908ab` chose the task tier: "no changed path since da8908ab is on the full-tier list"): unit 292 files / 3575 tests pass; integration 180 / 462 pass; browser `@every-task` 5 pass (13.7 s); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.16 — The meter, built once (Full)

Commit `9350c47f` (7 files). Base `43fb9160`. Three cases in `provisional.test.ts`. Case 2 a valid red: `replayTrade`'s meter passed only the earlier P&L, so its `previous` had no zone while the Open row's had one; fixed by passing the Replay session's standing too (screen words unchanged: `meterProps` passes only the earlier P&L, its date and the direction). **Cases 1 and 3 first-run passes, flagged**; mutations: Detail's provisional meter called without its before (failed on the missing `previous.tradingDate`); the dated-line meter given a before (failed on `not.toHaveProperty('previous')`); the Review card's meter without its before (failed on equality with the Open row); each restored (the log records "1 failed" without the first assertion line). `meterReadingOf` is renamed `meter(current, before?)`; `provisionalMeterOf`, the Open list's inline meter and the dead guards are gone; clashing locals renamed `replayMeter` and `rowMeter`. Unit +3 (none removed); integration 462, request-count pins unchanged; no snapshot changed. Calls of `meter`: the Open list (current against marks while provisional, else against the session before), `getTradeDetail` (current against marks), `replayTrade` (the exception below), the Review card (marks against the session before), the Review's dated line (no before).

Main session's rulings (for the final report):
- **Stop before any edit, then resumed.** The subagent found that removing `replayTrade`'s second `valueTrade` (`meterOf`) changes Detail's meter in two cases that happen today (no completed session yet: the dashed "awaiting first Marks" meter; shares bought after the last completed close: Stop and Target over all shares held now). Removing it is a plan deviation, so it is the user's question **Q6** (queued behind Q5). Ruling meanwhile: T10P.16 runs with the call kept (today's behaviour, deciding nothing), its `settlement.length > 0` drop left for T10P.21 as the breakdown already expects; `grep -nE 'provisionalMeterOf|function meterOf'` prints the `function meterOf` line until Q6 is answered. Listed for the gate's unused-code audit and the final report.
- `daily-review.ts`'s dated-line guard (~:956) is not in the removal list; left.
- `conditions.props.ts:105` already reads Detail's meter, else the Replay's (A365); unchanged.
- Browser (decision 143): 6 of the 26 spec files that mention the meter, 33 tests pass, no per-file counts. The other 20 are run with the suite run `t10p.16`.

## T10P.16

ocr of T10P.16 (session 98d5afd7): complete, 6 files, 1 finding. `evidence/D10P/ocr/T10P.16-9350c47f.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| low | test | `src/coordinators/trade-views/provisional.test.ts:487` | Case 2's `toEqual` between the Replay's meter and the Open row's meter passes when both are `undefined`; case 3's card-versus-row comparison has the same gap | Valid: only case 1 asserts the meter is defined and its `previous.tradingDate`; if both coordinators dropped their meters, case 2 would still pass | bug task T10P.16-B1 |

### T10P.16-B1

From ocr of T10P.16 (Valid). Cases 2 and 3 of "the meter, built once" also assert that each meter they compare is defined and that its `previous.tradingDate` is the expected session (none for the dated line), so dropping both meters fails them. Test only.

Strengthened in `provisional.test.ts`: case 2 asserts the Replay's meter is defined with `previous.tradingDate` 2026-11-13 (the session before Mon Nov 16); case 3 asserts the card's meter likewise and the dated-line meter is defined (its no-`previous` assertion kept). Mutation: the Replay's `meterOf`, the Open row's `meter` and the Review card's `meter` all made undefined; cases 2 and 3 failed on `AssertionError: expected undefined to be defined`, then restored (`git diff --stat -- src ':!*.test.ts'` empty). Runs in `tdd-log/T10P.16-B1.md`.

ocr of T10P.16-B1 (session a7eb50ca): complete, 1 file, no findings. `evidence/D10P/ocr/T10P.16-B1-8f50e140.json`.

**Suite run `t10p.16`** (covers T10P.16 and T10P.16-B1, at `8f50e140`; browser-auto `43fb9160` chose the task tier: "no changed path since 43fb9160 is on the full-tier list"): unit 292 files / 3578 tests pass; integration 180 / 462 pass; browser `@every-task` 5 pass (14.0 s); the 15 other spec files that mention the meter (`t10p.16-browser-meter.txt`) 97 pass (4.8 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.17 — The Change, built once (Full)

Commit `c3b84a2e` (16 files). Base `dcd54b63`. Three cases in `provisional.test.ts`, three valid reds, no first-run passes. New `src/coordinators/valuation/change.ts` (`change`, `changesOf`, `provisionalChangesOf`, `InstrumentChange`); `OpenTradeDetail.current.change` (present only while provisional) and `TradeReplayView.change` (on Marks alone) carry each Instrument's Change for T10P.19; the Today drawer's Marks table shows them, its subtraction and "is the previous Mark Yesterday's" check gone; the Settlement Due Underlying row's change is built the same way. Unit 2721 to 2724 in the scoped run (none removed); integration 462. Browser (decision 143): 21 spec files, 71 pass, per-file counts given.

Main session's rulings (for the final report):
- `settlementUnderlying.change` is now a plain amount (its `since` had no reader); `option-views.test.ts` and `tests/integration/d8r/settlement.test.ts` change only their expected shape (A352). The two provider snapshots regenerated through the app's code: `details[9].settlementUnderlying.change` reshaped, value unchanged ("1/2"). Accepted.
- On Marks alone `replayTrade` gives `change` only for an Open Trade whose newest session is the Today column's, keeping today's dashes before the session ends (the old UI check, now in the coordinator). T10P.19 changes the before rule. Accepted.
- `ReplayMark.change` and `ReplaySession.change` stay: the Replay's own since figures read them (A357).
- Case titles drop apostrophes and parentheses for `-t` filtering (as T10P.14 and T10P.15 did). Recorded; no tool checks titles against the breakdown.

## T10P.17

ocr of T10P.17 (session 51fdf73f): complete, 11 files, no findings. `evidence/D10P/ocr/T10P.17-c3b84a2e.json`.

**Suite run `t10p.17`** (at `c3b84a2e`; browser-auto `dcd54b63` chose the full tier: "first matching path since dcd54b63: src/ui/cockpit/drawers/today.props.ts"): unit 292 files / 3581 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.8 m), browser-2 79 pass (4.5 m), browser-3 55 pass (3.3 m), browser-4 193 pass, 4 skipped (5.7 m), browser-5 68 pass (1.7 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.18 — The screens read each price from its Instrument entry (Full, structural)

Base `82f7c91d`. The Marks table's Today cell, Needs you's price and the Detail's meter marker read each Instrument's entry in `current.evaluation.instruments` (a Provisional Price with its time, a Mark, or none). The view's `provisional` figures (`markValued`, `prices`, `pricesAt`, `provisionalFiguresOf`, `ProvisionalFigures`) and every `provisional.prices.find` lookup are gone.

New view fields (the facts one screen needs from several entries, handed over by the view, ADR 0001):
- `OpenTradeItem.current.provisionalLabel?: ProvisionalLabel` and `OpenCurrentEvaluation.provisionalLabel?`, `ProvisionalLabel = { oldestPriceAt: string; someAtMark: boolean }`: present while the figures are valued from Provisional Prices; the oldest of the Provisional Prices' times (what `pricesAt` was) and whether an Instrument has no price and is valued from its Mark (what `markValued.length > 0` was). Readers: the Open row's "provisional" word and "mark as of" note, the page lines of the Open list (the newest of the rows' times, as before) and of Trade Detail, the Marks table's "is it provisional" gate.
- `OpenCurrentEvaluation.meter?: MeterReading`: the provisional meter, moved from `provisional.meter` (T10P.16's reading); `conditions.props.ts` reads it.
- Reader moves: today.props.ts's Today cell and its marker read `entryOf(...).price`; needs-you.props.ts reads the entry of the Instrument the condition names; `TradeDetail.tsx`'s `provisionalOf` was a UI helper over the removed figures, rewritten as `provisionalLabelOf` over `provisionalLabel`; `markPriceOf` (today.props.ts) became `currentPriceOf` (a Mark or a Provisional Price). `pricesAtLine` (the words) stays; its parameter is renamed `at`.

Verification (all exit 0 / expected):
- `npm run typecheck`, `npx tsc6 --noEmit`, `npm run lint` (0 errors, 2 existing warnings in OwedDebtItem.tsx), `npm run lint:deps`: pass.
- `npx vitest run src/ui src/coordinators/trade-views`: 117 files / 1841 tests pass. `npm run test:integration -- d11`: 15 files / 58 pass.
- `npx vitest run src/domain/trade-analysis src/coordinators src/ui`: 199 files, 2724 tests (2724 before). `npm run test:integration`: 180 files, 462 tests (462 before). `npm run verify:fixtures`: OK. No snapshot changed (no `expected-views.json` holds `provisional`; `git status --short tests/fixtures` prints nothing).
- Removal greps: `grep -rnw 'markValued\|pricesAt\|provisionalFiguresOf' src tools tests` and `grep -rn 'prices\.find' src` print nothing; so do T10P.17's today.props.ts grep, T10P.15's, T10P.13's, `figuresOf`, `current.(mark|underlyingMark)`, T10P.12's two, and the earlier greps; T10P.16's prints only `function meterOf` (Q6 open, left alone).
- Stored data: `git diff --stat claude-opus-5.5-d11 -- 'tests/fixtures/*/dump.json'` and `git diff claude-opus-5.5-d11 -- src/persistence` print nothing.
- Browser (decision 143): spec files found by `grep -rlE "Get latest prices|provisional|Prices at|mark as of|as of |Open Trades|Needs you|Today drawer|Marks table|aria-label=.Open Trades" e2e/` (39 spec files): batch 1 e2e/d11 (key-refused, layout, provisional, restore-key) 32 pass; batch 2 (d2 narrow, responsive-a11y, runtime-failure, ui-alignment; d4 expected-mark, hold, no-save, responsive-a11y, runtime-failure, update; d5 detail-debt, due-timing) 71 pass; batch 3 (d5 no-save, update; d5r responsive-a11y, sliders; d6 no-save, responsive-a11y, runtime-failure; d7 no-save, runtime-failure; d7p layout; d7s conditions; d8 restore; d8p first-marks-pending) 30 pass; batch 4 (d8p history, states, today-narrow; d8r responsive-a11y, today; d9 meter-a11y, open-list; d95 keyboard-day, open-list, upgrade) 21 pass. 154 pass, 0 fail, browser tests unchanged. Ports 5175, 9341, 9342 clear before and after.

Main session's rulings on T10P.18 (for the final report):
- The view hands over `provisionalLabel` (`{ oldestPriceAt, someAtMark }`) on the Open row and Detail, since a Trade's several entries reduce to one time and one flag (ADR 0001), and Detail's provisional meter moves to `OpenCurrentEvaluation.meter`; `conditions.props.ts` reads `view.current.meter ?? replay?.meter` (A365's choice by presence). Accepted.
- The Open list's page line still takes the newest of the rows' times with `.sort().at(-1)` in `TradeList.tsx`, as at `claude-opus-5.5-d11`: a selection by rule in the UI that this task didn't add. Listed for the gate's review; no task now.
- `d11/provisional.test.ts`'s 14 reads edited under A352, the row's prices now read from Detail's Instrument entries through a helper; values unchanged.
- No first-run passes (structural); three mutations on existing cases each failed and were restored.
- Browser (decision 143): 39 spec files in four batches, 154 pass; per-file counts not broken out.

## T10P.18

ocr of T10P.18 (session 64e5a991): complete, 13 files, no findings. `evidence/D10P/ocr/T10P.18-ed978a50.json`.

**Suite run `t10p.18`** (at `ed978a50`; browser-auto `82f7c91d` chose the full tier: "first matching path since 82f7c91d: src/ui/cockpit/drawers/today.props.ts"): unit 292 files / 3581 tests pass; integration 180 / 462 pass; browser-1 129 pass (5.9 m), browser-2 79 pass (5.0 m), browser-3 55 pass (3.3 m), browser-4 193 pass, 4 skipped (5.8 m), browser-5 68 pass (1.8 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.19 — The since line while provisional; every Change from the session just before (Full)

Commit `2d25cf6f` (16 files). Base `0220197a`. Seven planned cases in `tests/integration/d10p/since-line.test.ts` plus a UI case (`pnl.props.test.tsx`) and two Valuation unit cases (`change.test.ts`). Valid reds: cases 1, 3, 5, the UI case and the first unit case. **First-run passes, flagged:** cases 2 and 4 (mutation: `tradeChangeOf` counts a before with no figure as zero; failed `expected { since: '2026-10-14', …(1) } to be undefined`), case 6 (the Open row's before dropped; failed `expected undefined to deeply equal { tradingDate: '2026-10-13', …(3) }`), case 7 (the Closed guard removed from `replayChangeOf`; failed `expected { trade: { …(2) }, instruments: [] } to be undefined`); each restored. **Process note:** the subagent wrote the Replay path ahead of case 1, so the first reds of cases 2 to 7 were invalid; it reverted that function and cases 3 and 5 then went genuinely red. Unit 2724 to 2727; integration 462 to 469 (181 files); no pinned request count changed; no snapshot changed. `OpenCurrentEvaluation.change` and `TradeReplayView.change` become `Change { trade?, instruments }` (T10P.17's names, reshaped so the since line has the Trade's amount and date); `pnl.props.ts` reads `(view.current.change ?? replay?.change)?.trade`; the `sessions.at(-1)` read and the Open list's inline before are gone. `TradeDetail.test.tsx:167,201,226` now wait on the Price History tab's "2" and `:883` on the Marks table (the double has no Wed figure); `:217` asserts both absent while the replay is pending. On-screen words unchanged; nothing shortened under P137. Browser: `e2e/d10p/since-line.spec.ts` 2 pass (375, 320 wide); the specs-to-run list 44 pass (per-file counts given); 20 more spec files from the decision 143 grep, 89 pass.

Main session's rulings (for the final report):
- **Case 6 cannot be built on a recordable Trade** ("the Open row the tick Detail shows when nothing was held at the earlier close, at the realized P&L"): no coherent Open Trade has nothing held at a close after its exposure began (a full sale closes the Trade; a later purchase makes the facts incoherent, `FlatBeforeLaterFacts`; a purchase after a close starts the Replay at the next session). The case runs as "the Open row's tick equals Detail's" on a recordable Trade. Under decision 149 (the user's rule: implement only on Trades the app can handle today) the realized-P&L rule waits for the deliverable that can build such a Trade (D10 or D20), as A369 did: follow-on **T10P.19-D1** removes `beforeOfClose`'s nothing-held branch and its unit case ("should count the realized P&L as the figure when nothing was held at the earlier close") and notes the wait in a comment. The Replay's own rule for such a session is unchanged (A357).
- **"Before the press the line is Mark-based"** (the browser case): ABC's only session is Monday, when it was bought, so the session just before has no figure and no line shows; the spec asserts no line. Accepted; for the gate's critic to see.
- The full-file `write()` on `TradeDetail.test.tsx` (against the subagent's edit rule) gave the intended edits. Recorded.

### T10P.19-D1 (decision 149)

Remove `beforeOfClose`'s nothing-held branch (the realized P&L as the figure at a close after exposure began with nothing held) and its unit case; the state can't be recorded today. A comment says the rule waits for D10 or D20.

Done (commit named in the return). `beforeOfClose` now gives `{ tradingDate, evaluation: marks }` once exposure has begun and undefined before; its `Pick` is `'exposureStart'` alone (`positions` and `realizedToDate` were read only by the branch). The unit case "should count the realized P&L as the figure when nothing was held at the earlier close, as the Replay does" is removed; the other keeps its held and before-exposure assertions (its `as never` casts and the `flat` fixture went). No red (code for an unrecordable state). Every existing case passes: valuation 37; trade-analysis, coordinators and ui 2726 (200 files); integration 469 (181 files, since-line.test.ts included); typecheck, tsc6, lint (0 errors), lint:deps, verify:fixtures all exit 0. Dump and persistence diffs against `claude-opus-5.5-d11` print nothing; no snapshot regenerated. Browser: `e2e/d10p/since-line.spec.ts` 2 pass; `e2e/d9/open-list.spec.ts` 2 pass.

## T10P.19

ocr of T10P.19 (session 8b4c408a): complete, 15 files, no findings. `evidence/D10P/ocr/T10P.19-2d25cf6f.json`.

### T10P.19-D1

ocr of T10P.19-D1 (session b16c82b9): complete, 2 files, no findings. `evidence/D10P/ocr/T10P.19-D1-9fbb3895.json`.

**Suite run `t10p.19`** (covers T10P.19 and T10P.19-D1, at `9fbb3895`; browser-auto `0220197a` chose the full tier: "first matching path since 0220197a: e2e/d10p/since-line.spec.ts"): unit 293 files / 3583 tests pass; integration 181 / 469 pass; browser-1 129 pass (6.2 m), browser-2 79 pass (4.7 m), browser-3 55 pass (3.3 m), browser-4 193 pass, 4 skipped (5.9 m), browser-5 70 pass (1.9 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.20 — The Open list ranks by the valuation it shows (Full)

Commit `ed0fb366` (7 files). Base `e03c8d3b`. Four cases: case 1 (rank by the latest prices while provisional, `tests/integration/d10p/open-order.test.ts`) and case 3 (W186 under "Open Trades", `TradeList.test.tsx`) valid reds. **First-run passes, flagged:** case 2 (Marks again once the session completes and once saved; mutation `attentionOf` back to `valuation.marks` failed at the first read after the press; the failure line was not captured, and the mutation exercises only the provisional step) and case 4 (the Daily Review's order stays Mark-based; mutation: the Review's `valueTrade` asks for Provisional Prices, its attention reads `current`, and Market Data lets its read carry them; failed `expected ['ABC','XYZ'] to deeply equal ['XYZ','ABC']`); restored. `provisional.test.ts:222-239` changed to the new rule as the section names ("should rank the Open list by the Provisional Prices its rows show, the Trade a price crosses the Stop of first"; Q2, decision 147). The attention's Mark-only input is gone (`attentionOf(valuation.state, valuation.current, …)`); the Review still passes `marks`. Unit 2726 to 2727; integration 469 to 472; no snapshot changed; no public type changed. On screen: under "Open Trades", "In the Review's order, at the latest prices" (W186) while any row is valued from a Provisional Price, else "In the Review's order" (W52); nothing shortened under P137. Browser: `e2e/d10p/open-order.spec.ts` 3 pass (1280, 375, 320); the specs-to-run list 30 pass (per-file counts not noted); two more grep hits 8 pass.

Main session's rulings (for the final report):
- **The browser spec uses D11's CONNECTED book** (ABC leads on Monday's Marks; a price of $37.50 for DEF moves DEF above it; the note changes to W186; at 16:40 W52 and no row provisional), not "the same two Trades" (Long 100 @ $50.00, Stop 47.50, Target 56.00) the section names; the integration case keeps those. The brief's "reuse the helpers, not the constants" was read as allowing it. The behaviour pinned is the same. Accepted; the gate's critic checks the order on the book it is given.
- Case 2's mutation is weak (only the provisional step); `valueTrade`'s completion rule is pinned by T10P.15's case 3. Accepted, flagged.

## T10P.20

ocr of T10P.20 (session c3392ac8): complete, 6 files, no findings. `evidence/D10P/ocr/T10P.20-ed0fb366.json`.

**Suite run `t10p.20`** (at `ed0fb366`; browser-auto `e03c8d3b` chose the full tier: "first matching path since e03c8d3b: e2e/d10p/open-order.spec.ts"): unit 293 files / 3584 tests pass; integration 182 / 472 pass; browser-1 129 pass (6.5 m), browser-2 79 pass (5.0 m), browser-3 55 pass (3.7 m), browser-4 193 pass, 4 skipped (6.1 m), browser-5 73 pass (2.0 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.21 — Trade Detail shows the meter while settlement is due (Full)

Commit `3dbd1b82` (6 files). Base `a4084fcc`. Three integration cases (`tests/integration/d10p/meter-due.test.ts`) and one UI case (`conditions.props.test.ts`). Valid reds: integration case 1 (`expected undefined to be defined`, the Replay's meter dropped while due) and the UI case (no meter image). **First-run passes, flagged:** case 2 (the empty track from Friday's completion; mutation: the drop put back in `meterOf`; failed 1 of 3) and case 3 (from Provisional Prices during Friday's session; mutation: `current.meter` undefined while provisional; failed 1 of 3); first failure lines not captured; restored. Three invalid reds from the subagent's own setup are marked in the log. The `settlement.length > 0` drop in `meterOf` is gone (its own `valueTrade` stays, Q6); the Conditions card's own drop while due (`openProps`) is gone too, so the meter shows with the "no longer measured" note. Unit 2727 to 2728; integration 472 to 475; no snapshot, view field or type changed. On screen: Trade Detail now shows the meter beside the Settlement Due panel (its sentence, for example "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70."); no words changed; nothing shortened under P137. Browser: `e2e/d10p/meter-due.spec.ts` 4 pass (1280, 375, 320 with axe via `expectAccessible`, and the provisional case); with the five specs-to-run files and three grep hits, 21 pass in all (per-file counts partly given).

Main session's rulings (for the final report):
- **The Settlement Due panel first shows at Friday's completion (16:30), not "Sat Nov 21"** as section T10P.21 guessed ("the task confirms it"): settlement is read from the Expected Mark Date's Marks, and D7's spec shows the panel on Friday at 17:00. The spec checks the empty track at Fri 16:40 and the provisional meter during Friday's session (not yet due, no panel). Accepted.
- **A second drop lived in the UI** (`conditions.props.ts`, `openProps`); removing it is part of the planned change (Q17 (b)). Accepted.
- The browser grep's other hits (`e2e/d4/expected-mark`, `e2e/d11/provisional`, `e2e/d7s/responsive-a11y`, `e2e/d8p/responsive-a11y`) run in the suite run `t10p.21`.

## T10P.21

ocr of T10P.21 (session d63fe587): complete, 5 files, 1 finding. `evidence/D10P/ocr/T10P.21-3dbd1b82.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| low | test | `tests/integration/d10p/meter-due.test.ts:100-101` | The provisional-session case should also assert the row has no settlement, so it fails if Settlement Due appeared before Friday's completion | Doubtful: the planned case asks only for the provisional meter; the 16:40 case pins the boundary (`row.settlement` length 1); this commit doesn't change settlement timing; hardening only | no bug task: a Doubtful finding becomes one only when its defect can happen in the app today |

### Process deviations noted by the main session (for the final report)

- For T10P.14-D1, T10P.16-B1 and T10P.19-D1 the main session ran the follow-on's ocr review and the suite run side by side, against the handoff's rule ("start a task's run only after its ocr reviews ... are clean; don't run ocr and the suite side by side"). Each of those reviews came back clean, so no run had to be repeated. From T10P.21 on, the order is kept.
- T10P.16's stopped subagent was resumed with the ruling (SendMessage) instead of a fresh `tdd-task`, against "don't resume an old subagent". Its work is recorded above as T10P.16.

**Suite run `t10p.21`** (at `3dbd1b82`; browser-auto `a4084fcc` chose the full tier: "first matching path since a4084fcc: e2e/d10p/meter-due.spec.ts"): unit 293 files / 3585 tests pass; integration 183 / 475 pass; browser-1 129 pass (6.8 m), browser-2 79 pass (4.9 m), browser-3 55 pass (3.9 m), browser-4 193 pass, 4 skipped (6.2 m), browser-5 77 pass (2.3 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.22 — The meter holds the expiration session's reading (Full)

Commit `58aeae1d` (18 files). Base `124911dc`. New `src/coordinators/valuation/held.ts` (`heldMeter`, `heldDateOf`, `heldMeterOf`, `replayHeldMeter`, `sessionsAt`); `MeterReading.held?: { tradingDate }`; the meter's name and hover end "At expiration, Fri Nov 20." in place of "Up from … on …." (W187, O1 (a)), with no tick. Valid reds: the Mon Nov 23 case on the three screens; the A362 case (`held.test.ts`, `heldDateOf`); the meter label case (`meter.test.tsx`); the Tue Nov 24 case after the subagent mutated code it had written ahead of the case (a process note), giving a genuine red. **First-run passes, flagged:** the held empty track (`heldMeter` omits `held` when "now" isn't a figure; failed 1 of 4), no meter once the Expiration is recorded (the Closed return removed; failed 1 of 4), "one more date of Marks" (`sessionsAt` opens a session on every call; failed 1 of 2), "nothing more" (`sessionsAt` ignores the open session before; failed 1 of 2; request tallies measured with the held reading off and on), the TradeList held row (`meterProps` drops `held`; failed 1 of 44); restored. `d7/query-count.test.ts:100,104,106` changed as planned (`twoDates` gains one `meta.get` and one `observations.getAll`, for Fri 11-13); `TradeList.test.tsx:904-910` replaced by the held-row case, `:894-901` unchanged (A362); `e2e/d9/open-list.spec.ts` header comment only. Unit 2728 to 2730; integration 475 to 482; no snapshot changed. On screen: the held meter's name and hover, "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70. At expiration, Fri Nov 20."; nothing shortened under P137. Browser: `e2e/d10p/held-reading.spec.ts` 3 pass (1280, 375, 320); the planned specs-to-run list 34 pass and six more grep hits 15 pass (per-file counts given); `d10p/meter-due` 4 and `d11/provisional` 4 rerun after the fix below.

Main session's rulings (for the final report):
- **A regression from T10P.15 and T10P.18, found and fixed here, red first:** on Mon 11:00 after "Get latest prices", a Trade holding an unsettled contract that expired the Friday before made `getTradeDetail` and `browseTrades` throw (`TypeError: Reduce of empty array` in `provisionalLabelOf`): `provisionalOf` derived at Monday, where nothing is left to price, and still gave a `current` apart from `marks`. Fix: `provisionalOf` gives none when nothing is left to price, so Monday's session reads Friday's Marks with nothing provisional, as on Saturday (consistent with Q5's answer). No earlier case or spec reached this state. Accepted; listed in the final report as a fix round.
- **W187's label**: the meter shows no visible words (W51), and O1 (a) says the label "replaces the 'Up from … on …' sentence", so the held reading is named in the meter's name and hover. Accepted as the plan's reading; the lower-case label form has no place on screen.
- **The open Review card's Now box** ("Now · Mon Nov 23") draws the held meter (Friday's marker at +$248.70, named "… At expiration, Fri Nov 20."), where it drew the empty track: the Review card's meter holds the reading as Q25 (a) says. Accepted; the gate's critic judges whether the box's heading misleads.
- The A362 case sits in `held.test.ts` (on `heldDateOf`), not in the section's describe block. Accepted.

## T10P.22

ocr of T10P.22 (session 499bd5a1): complete, 17 files, 1 finding. `evidence/D10P/ocr/T10P.22-58aeae1d.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/coordinators/valuation/held.ts:16-17` | `heldDateOf` looks back seven days from the expiration; `sessionDatesBetween` rejects the whole span when any date is outside the calendar's coverage, so a contract expiring in the first week of coverage (2024-01-01 to 2024-01-07) gets no held reading and keeps "Settlement Due" | Valid: `sessionsBetween` (`src/domain/session-policy/policy.ts`) returns NotCovered at the first uncovered day; coverage starts 2024-01-01 | bug task T10P.22-B1 (if such a Trade can be recorded today, decision 149) |

T10P.22's review: the first ocr run (session f76129da) lost 4 of 17 items to a 504 gateway timeout (`ocr-usage-wait.sh` exited 0 on its first probe, so not usage); the rerun (session 499bd5a1, gpt-6.1-sol) completed and found the same single comment, recorded above. It is Valid: bug task T10P.22-B1.

### T10P.22-B1 — the held reading in the calendar's first week (Full, bug task)

Commit `c7b00a10` (3 files). The app records the Trade (decision 149): a Plan and an entry on Tue 2024-01-02 for a short put expiring Fri 2024-01-05, through `confirmPlan` and `recordPositionChange`, read Mon 2024-01-08 at 17:00. Valid red: `AssertionError: detail: expected undefined to deeply equal { tradingDate: '2024-01-05' }`; green. The case (`tests/integration/d10p/held-reading.test.ts`) checks the P&L still reads Settlement Due and the meter holds 2024-01-05 on Detail, the Open row and the Review card; A362's case in `held.test.ts` stays green. Fix: `heldDateOf` asks the calendar for the expiration's own date first and falls back to the seven-day look-back; no type changed, no words changed. No first-run passes. Integration 482 to 483; coordinators and session-policy 712 unchanged; checks, `verify:fixtures`, both stored-data diffs and the Q6 grep (only `function meterOf`) as expected. Browser: not run (no spec covers an early-2024 expiration).

Subagent's note (recorded, not a task): an expiration that is itself a non-session inside the calendar's first week would still fall back to the look-back; no option contract expires on 2024-01-01.

### T10P.22-B1

ocr of T10P.22-B1 (session 5184f74b): complete, 2 files, no findings. `evidence/D10P/ocr/T10P.22-B1-c7b00a10.json`.

**Suite run `t10p.22`** (at `c7b00a10`, after T10P.22 and T10P.22-B1; browser-auto `124911dc` chose the full tier: "first matching path since 124911dc: e2e/d10p/held-reading.spec.ts"): unit 294 files / 3587 tests pass; integration 185 / 483 pass; browser-1 129 pass (6.0 m), browser-2 79 pass (4.5 m), browser-3 55 pass (3.5 m), browser-4 193 pass, 4 skipped (5.8 m), browser-5 80 pass (2.3 m); checks 14 of 14 exit 0. Ports free before and after. `run-complete.sh`: run complete.

## T10P.23 — Gate

### Unused-code audit

A fresh `general-purpose` agent at medium effort, over the files changed since `claude-opus-5.5-d11` at HEAD `0cc15d32`, each item proved by deletion in a scratch clone. All 15 items, removed together in one batch with the tests and saved views that only checked them, left typecheck (exit 0), lint (0 errors; the 2 known warnings in `OwedDebtItem.tsx`), unit (294 files / 3587 tests), integration (185 / 483) and `verify:fixtures` passing. Clone diff: 49 files, 72 insertions, 4141 deletions (16 `expected-views.json` files 4,016 lines; no `dump.json`). Cost: 312,350 tokens, 2,763 tool calls, 36 min 4 s.

| # | file:line | item | class |
|---|---|---|---|
| 1 | `derive.ts:487` | `DerivedHoldings.positions` | added by this prefactor (Q10's shape; `d10p/holdings.test.ts`) |
| 2 | `derive.ts:416, 491, 518, 1269` | `holdsStock` | added by this prefactor (Q9, Q10; planned describe "holds a stock position, holds an option position") |
| 3 | `derive.ts:173-174, 1230` | `InstrumentPosition.expiration` | added by this prefactor (design 3.2; planned case "an option Position its expiration and its contract status") |
| 4 | `derive.ts:230, 953`; `replay-series.ts:320` | `PlannedLeg.role` | added by this prefactor (design 3.2; planned case "its role (Short Put)") |
| 5 | `evaluate.ts:185-188, 324-325` | the Mark price's `session`, `source`, `revisionId`, `revisionNumber` | added by this prefactor (Q15; planned case "a Mark's session, source and revision") |
| 6 | `evaluate.ts:15-16` | `MarkEvidence.source` (type) | added by this prefactor (follows row 5) |
| 7 | `evaluate.ts:22, 324` | `ProvisionalEvidence.observedAt` | added by this prefactor (Q15; planned cases "a Provisional Price as its own kind with its time") |
| 8 | `evaluate.ts:85` (+445, 464, 473) | condition `evidence.instrument`, `evidence.date` | unused at `claude-opus-5.5-d11`: tech debt |
| 9 | `value-trade.ts:41` (+88, 91) | Unavailable `reason: 'FactsIncoherent'` | unused at the tag: tech debt |
| 10 | `trade-detail/words.ts:72` | `export type Evaluation` | unused at the tag: tech debt |
| 11 | `app/types.ts:60-64, 115` | `MigrationBlockedStatus`, `IntegrityBlockedStatus`, `IntegrityBlockedReason`, `TradeLifecycle` | unused at the tag: tech debt |

Main session's rulings:
- **Rows 1 to 7 are the agreed interface, so the user decides (Q7, queued behind Q6).** Each is named by a settled design answer or a planned case. Removing them would undo those answers; keeping them departs from the letter of the gate rule ("everything this prefactor made unused … is removed"). They are not removed until the user answers. An answer of (b) becomes T10P.23-F1, a removal only.
- **Rows 8 to 11 go to `tech-debt.md`.** Row 8 carries the auditor's caveat: about 4,100 snapshot lines, and the evidence-date checks it would take away.
- **`replayTrade`'s `meterOf` (`trade-views.ts`) keeps its own `valueTrade` while Q6 is open.** The audit left it alone, as briefed; it is reached.
- **Not proved, recorded as notes only.** `MarkEvidence.revisionId` and `revisionNumber`: no reader found, deletion not run (`assemble-replay.ts:29` writes them). Already unused at the tag, outside the changed files: `settlementTimeOf` (`valuation/settlement.ts:22`, only a re-export), `BenchAsOf`, `PnlChart`, `CardMarkRows`, the backup-format line types, `readinessWriteGate` and `resetDrafts`. Out of this audit's scope; for the tech debt review to look at.
- **Checked and reached:** `openRowsOf` (bench tooling), `markResolution`, `TradeChange.since`, `InstrumentChange.instrumentKey`, the Replay view's `change`, the holdings' `nextExpiration`.
- The auditor's attempt to download knip was refused by the permission check; it used the TypeScript language service instead.

**The gate waits** on Q6 (an answer of (b) or (c) adds T10P.16-D1) and on Q7 (an answer of (b) adds T10P.23-F1). Both come before the gate's full run and the critic.

Q6 answered (a) on 2026-12-05: decision 153, revision 146, A373; no task. The gate now waits on Q7 only.

Q7 answered (a) on 2026-12-05: decision 154, revision 147, A374; audit rows 1 to 7 stay as agreed details for D10, noted in D10's and D20's sections; no T10P.23-F follow-on. The audit leaves nothing to remove before the gate's full run.

### Full tier before critic-1

**Suite run `t10p-23-full`** (at `14fe58b7`, full tier): unit 294 files / 3587 tests pass; integration 185 / 483 pass; browser-1 129 pass (6.0 m), browser-2 79 pass (4.7 m), browser-3 55 pass (3.5 m), browser-4 193 pass, 4 skipped (6.1 m), browser-5 80 pass (2.4 m); checks 14 of 14 exit 0; `acceptance-commands.sh plan/D10-prefactor-trade-analysis-and-valuation.md` exit 0 ("15 commands checked, 0 failed, 0 rows are procedures, not checked"). No flaky retries. Ports free before and after. `run-complete.sh`: run complete.

### Browser critics

Brief: `critic-brief.md` (2026-10-24 helpers rule) with D10P's flows (section 5, item 3), helpers and not-defects list, saved as `test-results/critic-d10p-<n>/brief.md`.

A first critic-1 start found no brief: it had been written under `test-results/`, which the full run's Playwright cleared. It did no review (29,927 tokens, 8 tool calls, 13 s) and is not counted as a critic. Briefs are kept in the session scratchpad from here on; the critic's own scratch files stay under `test-results/critic-d10p-<n>/`.

| Critic | Gate | Tokens | Tool calls | Duration | Brief version | Defects |
|---|---|---|---|---|---|---|
| critic-1 | T10P.23 | 274,038 | 243 | 25 min 9 s | critic-brief.md (2026-10-24 helpers rule), D10P (section 5's flows, helpers and not-defects list; the session scratchpad's `critic-d10p-1-brief.md`) | none |

**Critic-1** (`evidence/D10P/critic-1.md`, at `61dd7a32`): every flow PASS at 1280, 375 and 320 wide, no defects. It also compared the screens of flow 5 with a build of `claude-opus-5.5-d11` (served on 5175 under the lock): every difference is one of the four planned changes, O2 (a) or A370. **The gate closes on critic-1** (`critic-brief.md`: a critic with no defects closes the gate; the full run before it stands).

Its minor observations (not defects), with the main session's reading:
1. The acknowledged-unavailable note under the Marks table names the valuation date (Wed Oct 14) where the acknowledgment was for Tue Oct 13. Same at `claude-opus-5.5-d11`: tech debt.
2. DEF's Open row at Wed 10:00 provisional repeats its figure ("+$99.00 · +0.50R Mon Oct 12 close +$99.00 · +0.50R · provisional"), with "close" for a Mark. Same at the tag: tech debt.
3. Two journal cards at the same time (a closing sale's Position Change Reflection and its owed Close Review, both 11:00) swap order between runs. Same at the tag: tech debt.
4. The Settlement Due panel beside the P&L figure "$248.70" on Fri 16:40 after Friday's Marks are saved: T10P.21's planned change (valued at Friday's Marks), not a defect.
5. The Open list's "Prices at" line shows the latest of the rows' times: D11's rule (T11.36-B6), unchanged (`TradeList.tsx`, the `.sort().at(-1)` listed at T10P.18).
6. Not run by the critic: T10P.19's case for an Open row that held nothing at the earlier close (no such Trade can be recorded today, decision 149; `since-line.test.ts:141`), and axe on the since-line and Open-order screens (the D10P specs for those screens don't run axe; AC-UI-002 names the meter screens).

### Benchmark

Passed at `27e4dc96` (`evidence/D10P/bench.md`, `bench-run.md`). Section 7's commands: `acceptance-commands.sh` exit 0 in the full run `t10p-23-full` (15 commands, 0 failed); `bench:run` (AC-PERF-001) passed here; the browser critic (AC-UI-002) passed. No matrix row changes status.

### After the gate

- Section 7's commands passed (above); tag `claude-opus-5.5-d10p` placed locally on `35c720db` (not pushed).
- D10's section of `plan/implementation-plan.md` checked for references to code this prefactor removed or renamed: none stale. `derive`, `evaluate`, `ExplicitlyUnplanned`, `WalkedTrade.expiresOnReviewDate` and the details of A374 exist; `settlement[0]` is at the eight sites the section names (`ReviewCard.tsx:268`, `TradeList.tsx:380`, `ExpirationForm.tsx:130,161`, `daily-review.ts:972`, `position.props.ts:26`, `plan-risk.props.ts:83`, `pnl.props.ts:55`, `needs-you.props.ts:79`); `Structure` is the Trade Summary variant D10 adds. No revision needed.
