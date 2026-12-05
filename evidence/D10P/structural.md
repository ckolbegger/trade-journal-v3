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
