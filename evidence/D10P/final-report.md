# D10 prefactor: final report

Written 2026-12-05, at the end of the implementing run (agent-done). Every figure below is taken from the evidence under `evidence/D10P/`.

## 1. Result

The D10 prefactor reorganised how the app works out what a Trade holds and what it is worth. The trader sees four changes on screen:
- **The since line and the Changes.** Every Change is measured from one before. While a Trade is valued from the latest prices, the since line under Trade Detail's P&L compares them with the last completed session's Mark-based figure, dated that session (for example "−$150.00 since Mon Oct 12"). A Trade whose session before has no Mark shows no since line and no tick.
- **The Open list's order.** The Open list is ordered by the valuation it shows. While any row is valued from a Provisional Price, the note under "Open Trades" reads "In the Review's order, at the latest prices". Otherwise it still reads "In the Review's order".
- **The meter while settlement is due.** Trade Detail shows the meter beside the Settlement Due panel.
- **The held reading.** After expiration, the meter on Trade Detail, the Open row and the Review card keeps the expiration session's reading, with no tick. Its name ends "At expiration, Fri Nov 20."

**What stayed the same:**
- Stored data is identical to `claude-opus-5.5-d11`: no `dump.json` or `src/persistence` diff in any task.
- Every other screen is unchanged, with the exceptions you decided:
  - O2 (a): Restore's repair line names the Trade as the lists do.
  - A370: the Trade Summary follows the facts when the saved lifecycle disagrees.
  - A371: no "to open" or "to close" when the facts cannot be replayed.
  - A372: no "Stale context" line once a held contract has expired.

**The gate:** closed.
- The full tier passed.
- critic-1 found no defects at 1280, 375 and 320 wide. Its comparison with a D11 build found only the planned differences.
- The benchmark passed.
- Tag `claude-opus-5.5-d10p` is on `35c720db`, local only, not pushed.

## 2. Tasks and commits

"Fix rounds" counts ocr bug-task rounds and suite-failure fixes. No suite run failed in this deliverable.

| Task | Level | Commit(s) | Fix rounds |
|---|---|---|---|
| T10P.1 | Light | `16f388f0` | none (Light: no ocr, no suite run) |
| T10P.2 | Full | `681e7336` | 1 ocr round. A type finding became T10P.2-B1. A test finding was carried out by T10P.2-D1. |
| T10P.2-B1 | Full (bug task) | `69b5ff87` | none |
| T10P.2-D1 | Full (decision 149) | `46987583` | none |
| T10P.2-F1 | Light (tooling: browser-5 stage) | `bbf1e009` | none (added because browser-4 took 8.6 minutes in run `t10p.2`) |
| T10P.3 | Full | `9b9ea031` | none |
| T10P.4 | Full | `7a5bff06` | none |
| T10P.5 | Full | `d2c262b0` | none |
| T10P.6 | Full | `011eb6fe` | none |
| T10P.7 | Full | `f4f13c46` | none (one style finding went to tech debt; Q4 asked) |
| T10P.8 | Full | `fd3d4db5` | none |
| T10P.9 | Full | `7472703d` | none |
| T10P.10 | Full | `0cdeb972` | 1 ocr round (two Valid test findings) → T10P.10-B1 |
| T10P.10-B1 | Full (bug task) | `ac5af615` | none |
| T10P.11 | Light | `17462933` | none (Light) |
| T10P.12 | Full | `e593384c` | none (one finding Doubtful, two dismissed) |
| T10P.13 | Full | `193d7974` | 1 ocr round (Valid; the subagent had reported it too) → T10P.13-B1 |
| T10P.13-B1 | Full (bug task) | `7046fd0f` | none |
| T10P.14 | Full | `71d93ef3` | none from ocr. The main session's ruling added T10P.14-D1 (decision 149). |
| T10P.14-D1 | Full (decision 149) | `147b80cd` | none |
| T10P.15 | Full | `6d67f3fb` | none |
| T10P.16 | Full | `9350c47f` | 1 ocr round (Valid test finding) → T10P.16-B1 |
| T10P.16-B1 | Full (bug task) | `8f50e140` | none |
| T10P.17 | Full | `c3b84a2e` | none |
| T10P.18 | Full | `ed978a50` | none |
| T10P.19 | Full | `2d25cf6f` | none from ocr. The main session's ruling added T10P.19-D1 (decision 149). |
| T10P.19-D1 | Full (decision 149) | `9fbb3895` | none |
| T10P.20 | Full | `ed0fb366` | none |
| T10P.21 | Full | `3dbd1b82` | none (one finding Doubtful) |
| T10P.22 | Full | `58aeae1d` | 1 in-task regression fix (red first) for a crash that T10P.15 and T10P.18 had introduced; 1 ocr round → T10P.22-B1. The first ocr run lost 4 of 17 items to a 504 gateway timeout and was rerun. |
| T10P.22-B1 | Full (bug task) | `c7b00a10` | none |
| T10P.23 | Gate | evidence `c541617c`, `61dd7a32`, `27e4dc96`, `35c720db` | none (audit, full tier, critic-1 with no defects, benchmark) |

Each task also has an evidence commit: `d0698658`, `5d3727d3`, `5cc9f1de`, `d689d49f`, `c3c3f0de`, `56b6c09a`, `98efca80`, `25b999d0`, `665b68d2`, `a0ec85ad`, `41ee875e`, `4d696a85`, `5a86e122`, `2c52be18`, `da8908ab`, `43fb9160`, `dcd54b63`, `82f7c91d`, `0220197a`, `e03c8d3b`, `a4084fcc`, `124911dc`, `0cc15d32`.

Plan revisions during the run: r142 `1483ffe4`, r143 `a2d58eca`, r144 `d841f16e`, r145 `25e071f8`, r146 `edaf504e`, r147 `38b2603a`.

## 3. First-run passes (flagged)

Each of these tests passed the first time it ran, so a deliberate break in the code (a mutation) was used to prove it can fail. Every mutation was undone afterwards.

| Task | Case | Mutation that made it fail |
|---|---|---|
| T10P.2-D1 | The derive case "should give O-S put Position, back at 0 after its Expiration is recorded, the id of the Planned Leg it served", and the view assertion in `d10p/holdings.test.ts` | `servesPlannedLegs` set to `[]` at quantity 0 (`derive.ts`). Failed `expected [ [] ] to deeply equal [ [ 'leg-os' ] ]`; the integration run also failed. |
| T10P.3 | "should give a stock Trade no expiration" | `nextExpirationOf` returned `{ date: '1970-01-01', contracts: [] }`. Failed `… to not have property "nearestExpiration"` (the field's name at that run). |
| T10P.4 | The fx-0145 repair case (`d8/repairs.test.ts`) | Summary dropped from `agreementOf` (`section.ts`). Failed `expected undefined to deeply equal {Stock…}`. |
| T10P.4 | "should give the Open Detail an open average equal to the price of its Trade Summary (A236)" (a covering case) | derive's open price divided by quantity plus one (`trade-summary.ts`). 1 failed. |
| T10P.7 | "should word an option Execution on an incoherent Detail without to open or to close …" | An undefined effect worded as " to close" (`execution-line.ts`). Failed, expected `'Buy 1 XYZ Nov 20 $55 Call'`. |
| T10P.12 | "should value the call P&amp;L and its option-price Target from the call Mark and its Underlying-price Stop from the XYZ Mark …" | The Underlying condition read the call's Mark (`markedWithUnderlying`). Failed `expected 'Breached' to be 'Active'`. |
| T10P.12 | "should ignore an observation for an Instrument the Trade does not require" | Entries built from every given observation. Failed with a `TypeError: Cannot destructure property 'instrument' …`. |
| T10P.12 | "should make only the figures that need a missing Instrument Unavailable, naming that Instrument and its date, per AC-CALC-002" | The Unavailable result named the held call, not XYZ. Failed on deep equality. |
| T10P.13 | "no frame for a Planned, Closed or expired-contract Trade" | `observationsOf` read the held Positions' frames when nothing is required. Failed `expected [ … ] to deeply equal []`. |
| T10P.13 | "the dated line gets one observation per requirement" | `datedLineOf` passed only the contract's observation. Failed `evaluate: no observation was given for the required Instrument XYZ`. |
| T10P.14 | Case 2 (the Estimates' made-up Missing frame) | `evaluationOf` passed only the session's own frames. Failed `no observation was given for the required Instrument XYZ261218C00055000`. |
| T10P.14-D1 | Case 1 on O-C3 as recorded | The option's Mark read the Underlying's price in `estimateSessionsOf`. Failed `expected 'Unavailable' to be 'Estimate'`. |
| T10P.16 | Case 1 (Detail's meter, current against marks) | Detail's provisional meter called without its before. Failed on the missing `previous.tradingDate`. |
| T10P.16 | Case 3 (the Review card and its dated line) | The dated-line meter given a before (failed `not.toHaveProperty('previous')`); separately, the card's meter given no before (failed equality with the Open row). |
| T10P.19 | Cases 2 and 4 | `tradeChangeOf` counted a before with no figure as zero. Failed `expected { since: '2026-10-14', … } to be undefined`. |
| T10P.19 | Case 6 (as rebuilt: "the Open row's tick equals Detail's") | The Open row's before dropped. Failed `expected undefined to deeply equal { tradingDate: '2026-10-13', … }`. |
| T10P.19 | Case 7 | The Closed guard removed from `replayChangeOf`. Failed `expected { trade: …, instruments: [] } to be undefined`. |
| T10P.20 | Case 2 (Marks again once the session completes and once saved) | `attentionOf` back to `valuation.marks`. Failed at the first read after the press; the failure line was not captured. This is a weak check: it covers the provisional step only, and T10P.15's case 3 pins the completion rule. |
| T10P.20 | Case 4 (the Daily Review's order stays Mark-based) | The Review's `valueTrade` asked for Provisional Prices. Failed `expected ['ABC','XYZ'] to deeply equal ['XYZ','ABC']`. |
| T10P.21 | Case 2 (the empty track from Friday's completion) | The drop put back in `meterOf`. 1 of 3 failed; the line was not captured. |
| T10P.21 | Case 3 (from Provisional Prices during Friday's session) | `current.meter` made undefined while provisional. 1 of 3 failed; the line was not captured. |
| T10P.22 | The held empty track | `heldMeter` omitted `held` when "now" is not a figure. 1 of 4 failed. |
| T10P.22 | No meter once the Expiration is recorded | The Closed return removed. 1 of 4 failed. |
| T10P.22 | "One more date of Marks" | `sessionsAt` opened a session on every call. 1 of 2 failed. |
| T10P.22 | "Nothing more" | `sessionsAt` ignored the open session before. 1 of 2 failed. |
| T10P.22 | The TradeList held row | `meterProps` dropped `held`. 1 of 44 failed. |

T10P.10-B1 and T10P.16-B1 only made existing tests stricter. Each showed the old weakness by a mutation: with the old assertions the mutation passed, with the new ones it fails.

## 4. Main-session rulings recorded for your review

**T10P.2**
- `d2/integrity-incoherent.test.ts:124` uses `toStrictEqual`, so `holdings` entered its expected shape. Ruled to be within A352 (only the shape changes).
- ConfirmPlan's `postCommit` carries `holdings`, because `confirmed-detail.ts` (UI) may not import Trade Analysis.
- Case 1 uses the builder's O-S (quantity 2, not the case's 1). Case 6 runs on Fri 11-20 after the close.
- The integration count 179 / 457 was reconciled against provenance's 459: no case was lost.
- The browser counts per file were partly unrecorded.

**T10P.2-B1**
- Its red was a type error (TS2344 on `expectTypeOf`). That is an exception to the "not a type error" rule, because the type is the behaviour under test.

**T10P.2-F1**
- Old four-stage runs now print INCOMPLETE under `run-complete.sh`. Run `t10p.2` stands as recorded.

**T10P.3**
- The field is named `nextExpiration`, not `nearestExpiration`, because D8R's P111 forbids "nearest" in the Detail JSON.
- A dateless derive gives `nextExpiration` with no status.
- A Closed Trade's status is worked from the date like any other.
- `watched` comes from the Positions, so a Planned Trade has none.

**T10P.4**
- `restore.test.ts:567-571` takes the lifecycle summaries, which is O2 (a) itself.
- derive keys the summary on the expected lifecycle. This was asked as Q3.
- `summary` and `holdings.summary` both sit on each view and only one is read; flagged for the audit.
- Browser runs used a subset of the grep hits.

**T10P.5**
- `plannedTotalOf` negates a short option's planned quantity to keep "-2 of -2" (A100).
- Snapshot keys were renamed in place (28 keys) after checking them against the app's own output. That counts as regeneration; no value differs.

**T10P.6**
- The Replay's Planned Legs carry no `fulfillment`, against the breakdown's wording. Adding it failed "should leave the Plan column unchanged after a second lot". Treated as a correction of the breakdown's wording.

**T10P.7**
- The effects live in `DerivedHoldings.executionEffects`. `OwedReflection.legs` became `executionEffects?`.
- The screen change on incoherent Trades was asked as Q4.

**T10P.8**
- The breakdown's grep `readonly expiration` was looser than its intent; the tightened grep `readonly expiration?` prints nothing.
- The Closed owed summary's `stops`, `targets`, `plannedReward` and `plannedR` moved to the top level.
- Two short-sign cases in `closed-card.test.ts` now pass the unsigned quantity (A352).
- A due-day assertion was added after a mutation found the `sessionsLeft` gate unpinned.

**T10P.9**
- ocr's path rule skipped `tools/fixtures/freeze-seed6.ts`; the main session read that one line itself.

**T10P.10**
- An Open-form Detail whose facts are still Planned words an option Trade like a stock. Today's app cannot produce that record, so it was accepted under decision 149; noted for D10.
- `storedQuantity` (UI) repeats `plannedTotalOf`'s sign rule, which sits against ADR 0001. Both should go when group 4 or D10 settles how a short quantity is shown.
- `d7/lifecycle.test.ts:32`: its view half now reads `holdings.plannedLegs`.
- `LotMatchesTable` with no rows reads "Bought / Sold".

**T10P.11**
- The planted test run showed an extra wording-rule error. It came from the planted line only, and the restored file lints clean.
- `eslint.deps.config.js` also carries the exemption.

**T10P.12**
- The "different cutoff" check was removed with no successor. No caller passes two closes, and design record section 4.1 removes it.
- The "Stale context" change was asked as Q5.
- Two test names still say "coverage NotCovered": tech debt.
- `evaluate` now throws for a state derived with no valuation date. No caller does that.

**T10P.13**
- `reviewTrades[].frame` (92 keys) was counted as a removal, although section 1.5 had not counted it.
- `TradeValuation.frame` now belongs to the held Instrument.
- The acknowledged-unavailable note regression went to T10P.13-B1 rather than a decision, since "nothing changes on screen" is the requirement.

**T10P.14**
- Case 1 was built on a Trade the app cannot record, so T10P.14-D1 rebuilt it on O-C3.
- The branch where the held contract differs from the planned one waits for D10 or D20.

**T10P.15**
- The UI merge lines were left for T10P.18.
- Case 2 uses the file's Long Call figures, not O-C3's. Case 1's name still says "O-C3": tech debt.
- Case 4 drops "a sale's measure", which no case could fail.
- `frame` and `gaps` stay on `TradeValuation`.

**T10P.16**
- The subagent stopped before any edit and raised Q6. Meanwhile the task ran with `replayTrade`'s own `valueTrade` kept.
- `daily-review.ts`'s dated-line guard is not in the removal list, so it was left.

**T10P.17**
- `settlementUnderlying.change` is now a plain amount; its shape changed in two provider snapshots.
- On Marks alone the Replay gives a `change` only for the Today column's session.
- `ReplayMark.change` and `ReplaySession.change` stay (A357).
- Case titles drop apostrophes so they can be selected by `-t`.

**T10P.18**
- The view hands over `provisionalLabel` `{ oldestPriceAt, someAtMark }`, and the meter moves to `OpenCurrentEvaluation.meter`.
- The Open list's page line still selects a time in the UI with `.sort().at(-1)`, as at the D11 tag.
- 14 reads in `d11/provisional.test.ts` were edited under A352.

**T10P.19**
- Case 6's rule (count the realized P&amp;L when nothing was held at the earlier close) cannot be built on a recordable Trade. T10P.19-D1 removed that branch until D10 or D20.
- Before the press the browser case shows no since line (ABC's only session has no figure before it).
- A full-file `write()` was used on `TradeDetail.test.tsx`, against the subagent's edit rule.

**T10P.20**
- The browser spec uses D11's CONNECTED book, not the section's Long 100 @ $50.00 pair.
- Case 2's mutation was weak.

**T10P.21**
- The Settlement Due panel first shows at Friday's completion, not Sat Nov 21.
- A second meter drop lived in the UI (`conditions.props.ts`, `openProps`); it was removed as part of Q17 (b).

**T10P.22**
- The Monday crash (`Reduce of empty array` in `provisionalLabelOf`) was fixed: `provisionalOf` now gives nothing when nothing is left to price.
- W187 is carried in the meter's name and hover, since the meter shows no visible words.
- The open Review card's Now box ("Now · Mon Nov 23") draws the held meter. critic-1 did not flag this.
- The A362 case sits in `held.test.ts`.

**T10P.22-B1**
- `heldDateOf` asks for the expiration's own date first.
- The subagent noted (not a task) that an expiration on a non-session day in the calendar's first week would still fall back to the look-back.

**T10P.23**
- Audit rows 1 to 7 were asked as Q7. Rows 8 to 11 went to tech debt.
- `meterOf` was kept (Q6).
- Items not proved unused (recorded as notes only): `MarkEvidence.revisionId` and `revisionNumber`.
- Already unused at the D11 tag and outside this audit's scope: `settlementTimeOf`, `BenchAsOf`, `PnlChart`, `CardMarkRows`, the backup-format line types, `readinessWriteGate` and `resetDrafts`.
- The critic's brief was moved to the session scratchpad after a first start found its brief cleared by Playwright.

**Process deviations**
- For T10P.14-D1, T10P.16-B1 and T10P.19-D1, ocr and the suite run went side by side, against the handoff. All three reviews were clean, so nothing was repeated. The order was kept from T10P.21 on.
- T10P.16's stopped subagent was resumed with SendMessage instead of starting a fresh `tdd-task`.
- Code written ahead of its red:
  - In T10P.19 the Replay path was written ahead of case 1. It was reverted, and cases 3 and 5 then went red for real.
  - In T10P.22 code was written ahead of the Tue Nov 24 case; a mutation gave a genuine red.
  - T10P.21 logged three invalid reds caused by the subagent's own setup.
  - T10P.15 logged one red row that was a fixture error.
- Reading: other decisions' full text, the earlier deliverables' definition sections and the plan's tech debt list were not read (decision 45's intent).
- Run `t10p.7`: HEAD moved by two plan-only commits during the run. The code was the same throughout.

## 5. Decisions

| Q | Subject | Answer | Decision | Revision | A-row |
|---|---|---|---|---|---|
| Q1 | The assigned Cash-Secured Put cases can't be built yet | (a) use Trades the app can record today (standing rule) | 149 | r142 | A369 |
| Q2 | ocr reviews run on ChatGPT | your direction (no plan change) | — | — | — |
| Q3 | The summary follows the facts when the saved status disagrees | (a) | 150 | r143 | A370 |
| Q4 | No "to open" / "to close" on Trades that can't be replayed | (a) | 151 | r144 | A371 |
| Q5 | No "Stale context" line past expiration | (a) | 152 | r145 | A372 |
| Q6 | Trade Detail's meter keeps its own valuation | (a) | 153 | r146 | A373 |
| Q7 | Keep the details no screen reads yet, for D10 (notes added in D10's and D20's sections) | (a) | 154 | r147 | A374 |

Pending decisions: none.

## 6. Flaky tests

None seen. Every suite run recorded passing with no retries:
- `t10p.2`, `t10p.3`, `t10p.4`, `t10p.5`, `t10p.6`, `t10p.7`, `t10p.8`, `t10p.9`, `t10p.10`, `t10p.12`, `t10p.13`, `t10p.14`, `t10p.15`, `t10p.16`, `t10p.17`, `t10p.18`, `t10p.19`, `t10p.20`, `t10p.21`, `t10p.22`
- the gate's full tier `t10p-23-full`

No run output reports a flaky test.

One thing to watch, from outside any recorded run: during T10P.7, the subagent's own unit runs saw three test files that start eslint time out under load, a different two each time: `tools/estimate-rules.test.ts`, `tools/wording-rules.test.ts` and `src/app/bench-generator.test.ts`. Each passes alone, and run `t10p.7` had none.

## 7. Critics

| Critic | Gate | Tokens | Tool calls | Duration | Brief version | Defects |
|---|---|---|---|---|---|---|
| critic-1 | T10P.23 | 274,038 | 243 | 25 min 9 s | critic-brief.md (2026-10-24 helpers rule), D10P flows, helpers and not-defects list | none |
| **Total** | | **274,038** | **243** | **25 min 9 s** | | **0** |

- **Not counted:** a first critic-1 start found its brief deleted, because Playwright had cleared `test-results/`. It did no review (29,927 tokens, 8 tool calls, 13 s).
- **For context:** the gate's unused-code audit agent cost 312,350 tokens, 2,763 tool calls and 36 min 4 s.

**critic-1's verdict:** PASS.
- Flows 1, 1b, 2, 3, 4 and 5 all passed at 1280, 375 and 320 wide.
- Every difference from the `claude-opus-5.5-d11` build is one of the four planned changes, O2 (a) or A370.

**Minor observations:**
- Three look the same at the D11 tag and went to tech debt: the note's date, the Open row's repeated figure with "close" for a Mark, and the order of tied journal cards.
- One is a planned change: the Settlement Due panel beside "$248.70" (T10P.21).
- One is D11's rule: the "Prices at" line shows the latest of the rows' times.
- Not run by the critic:
  - T10P.19's case for an Open row that held nothing at the earlier close (no such Trade can be recorded).
  - axe on the since-line and Open-order screens.

## 8. Benchmark

**Passed** at `27e4dc96`: one run on port 4175, on the cached dataset (generator 10, schema 8). All six steps exited 0 and every budget and limit held.

| Measure | D10P | D11 (`99a605cd`) |
|---|---|---|
| Cold start p95 (budget 2,500 ms) | 254.4 ms | 254.7 ms |
| Warm switch p95 (budget 1,500 ms) | 143.8 ms | 140.9 ms |
| Open the first card, median | 658.1 ms | 668.3 ms |
| Save Marks, median | 438.0 ms | 420.7 ms |
| Restored usage / projection | 0.299 | 0.291 |
| Usage / baseline (limit 1.50) | 1.048 | 1.015 |

- Every equality check holds: Open list 200 rows, first Closed page 50, 487 due reflections with 99 Close Reviews, walk 200, owed group 99.
- The first attempt never ran (the script had ended before the shell call) and measured nothing.

## 9. Tech debt list

1. `src/domain/trade-analysis/derive.ts:714`: `contractStatusOf` nests a ternary (ocr of T10P.2, style).
2. `src/ui/screens/execution-line.ts:13`: the role nests a ternary (ocr of T10P.7, style).
3. Two unit test names in `src/domain/trade-analysis` still say "coverage NotCovered" while they assert `OutsideCoverage`; rename them (T10P.12).
4. `src/coordinators/trade-views/provisional.test.ts`: drop "O-C3" from the case name "should give one evaluation as both current and marks with no Provisional Prices (O-C3 on Mon Marks)" (T10P.15).
5. Dead code, already unused at the D11 tag: `evaluate.ts:85` (also lines 445, 464 and 473), a condition's `evidence.instrument` and `evidence.date`. Before removing: it takes about 4,100 lines from 16 saved snapshots, and three test files use the evidence date as proof of which date a condition was read at.
6. Dead code: `value-trade.ts:41` (also lines 88 and 91), the Unavailable valuation's `reason: 'FactsIncoherent'`.
7. Dead code: `trade-detail/words.ts:72`, `export type Evaluation`.
8. Dead code: `app/types.ts:60-64, 115` (and the import at line 3): `MigrationBlockedStatus`, `IntegrityBlockedStatus`, `IntegrityBlockedReason`, `TradeLifecycle`.
9. Wording (critic-1; same at the D11 tag): the Marks table's acknowledged-unavailable note names the valuation date (Wed Oct 14), not the acknowledged session's (Tue Oct 13).
10. Wording (critic-1; same at the tag): the Open row repeats its figure while provisional, "+$99.00 · +0.50R Mon Oct 12 close +$99.00 · +0.50R · provisional", and uses "close" for a Mark.
11. Order (critic-1; same at the tag): the Replay's journal cards with the same time swap order between runs.

The audit also found items it did not prove unused (notes only, not tech-debt rows): `MarkEvidence.revisionId` and `revisionNumber`. Separately, `settlementTimeOf`, `BenchAsOf`, `PnlChart`, `CardMarkRows`, the backup-format line types, `readinessWriteGate` and `resetDrafts` were already unused at the tag but outside this audit's scope.

## 10. New words awaiting approval, and texts shortened under P137

- **New words awaiting approval: none.** The only new screen texts are W186 ("In the Review's order, at the latest prices") and W187 ("At expiration, Fri Nov 20."). Both were approved at drafting. W187 is carried in the meter's name and hover, not as visible text (ruling under T10P.22). No `word-decisions.md` was written.
- **Texts shortened under P137: none.** T10P.19, T10P.20, T10P.21 and T10P.22 each record "nothing shortened under P137", and no other task changed on-screen words.

## 11. Open questions for the user review

User review covers, one question at a time:
1. **Pending decisions:** none.
2. **The tech debt list** above, 11 items. Under standing direction, dead code (items 5 to 8) is removed. Item 5 carries the snapshot and evidence-date caveat.
3. **New words:** none.
4. **The main-session rulings** in the rulings section above. These especially need your view:
   - The UI-side sign rule (`storedQuantity` with `plannedTotalOf`), which sits against ADR 0001. It is to go when group 4 or D10 decides how a short quantity is shown.
   - The Open list's `.sort().at(-1)` selection, which stays in the UI.
   - Two Doubtful ocr findings that did not become tasks: duplicate observations for one Instrument in `evaluate` (T10P.12), and a settlement assertion during the provisional session (T10P.21).
   - axe was not run on the since-line and Open-order screens; AC-UI-002 names only the meter screens.
   - The process deviations: ocr and the suite run side by side for three follow-ons, the resumed subagent, and code written ahead of its red in T10P.19 and T10P.22.
5. **The handoff's open questions:** none. Q6 and Q7 are answered.

The relevant files are all under `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/evidence/D10P/`: `structural.md`, `DECISIONS-PENDING.md`, `tech-debt.md`, `critic-1.md`, `bench.md`, the `tdd-log/` and `ocr/` folders.
