# D9.5 retrospective: the Daily Review redesign (answered 2026-11-28)

Covers tag `claude-opus-5.5-plan-r115` to tag `claude-opus-5.5-d9.5`. Sources: the breakdown's Progress table (`plan/D09.5-daily-review-redesign.md`, section 14), and `structural.md`, `final-report.md`, `DECISIONS-PENDING.md`, the nine `critic-*.md` reports, `tech-debt.md`, the 168 `ocr/*.json` files, `suite-runs/` and `bench.md` (all under `evidence/D95/`), plus `git log` for the range. *(inference)* marks my reading rather than a recorded fact.

**Terms.**
- **ocr** is the outside code reviewer (another AI model) that reads each task's commit.
- A **critic** is a fresh agent that uses the built app in a browser at 1280 and 375 wide and grades defects high, moderate or low.
- A **gate** ends each part: a full test run, then up to three critics.
- **Task levels** (decision 122):
  - Full: ocr, then the whole suite with the browser tier the change calls for.
  - Standard: ocr, then the suite with the short browser tier.
  - Light: neither.
- **Task suffixes:**
  - **B**: a bug task, fixing what ocr, a critic or a run found.
  - **F**: a follow-on, extra work a task made necessary.
  - **D**: carries out one of your decisions.

## 1. What happened, in numbers

| Measure | Value | Note |
|---|---|---|
| Tasks | 67 planned, plus T95.66.5 (decision 141); 83 Progress rows at the end | Levels: 1 Light, 41 Standard, 38 Full, 3 gates |
| Planned tasks with bug tasks | **46** from git (43 tasks and the 3 gates); **52** counting F and D work | The final report says 45. The Progress table leaves the Commits cells of T95.10, T95.11, T95.12, T95.13 and T95.14 empty and omits T95.15-B1 and T95.20-B1, so `status.sh` undercounts |
| Bug tasks | 125 IDs in commit subjects (the table names 120) | Found by ocr 108, critics 14, test runs 3 (T95.7-B1, T95.15-B1, T95.20-B1) |
| Follow-ons | 21 F, 12 D, and T95.66.5 | From commit subjects |
| ocr reviews | 168 files: 164 complete, 2 partial, 2 failed; 95 with no comment | 80 of them review bug-task commits, often several at once (`T95.16-B1-B5`, `T95.46-B5-B9`). Reviewer's own elapsed time sums to 2.0 h; 34.0 M tokens on its account |
| ocr verdicts | about 93 Valid, 29 Doubtful, 5 Wrong | Word counts in `structural.md`, so approximate |
| Complete test runs | 89: 43 with the full browser tier, 46 with the short tier | `structural.md` |
| Run wall time | Recorded: 23 full runs, 468 min (18.7 to 26.5 min each); 26 short runs, 85 min (about 3 min each) | Timing files stop at the T95.46 runs. All full runs together come to about 14 h *(estimate: 20 unrecorded at about 19 min)* |
| Critics | 9, three at each gate; every gate used all three | 16 moderate defects, no high. Critic C2 returned FAIL (C95.10, the Replay's focus) |
| Critic cost | Recorded for six critics: 1,658,354 tokens. Gate A 88.0 min; gate C 111.0 min | Gate B: 77 min from the report headers, tokens **not recorded** (the final report's "see structural.md" points at nothing) |
| Your answers | 18 recorded questions (pending decisions 1 to 18) plus at least 4 answers given on Nov 24 outside `DECISIONS-PENDING.md` (decisions 132, 133, 134, 135) and 5 smaller answers on Nov 23 | 15 plan decisions (127 to 141, revisions 116 to 130). The final report lists 11, and revisions 122, 123 and 124 have no revision-log entry or tag (`structural.md`, T95.64) |
| Commits | 866: 490 evidence, 116 plan, about 255 code and test | The test clean-up side work (the TD and ST commits of Nov 23) is not counted as D9.5 tasks |
| Elapsed | Nov 22 13:16 to Nov 26 22:28 by git time; the report and pending decisions 17 and 18 are dated Nov 27 | Long stretches: about 7 h of test clean-up (Nov 23); 6 h during the ocr usage limit (Nov 24 to 25); 17.5 h on Nov 25 with no recorded cause |
| Benchmark | Capacity passed every limit; `bench:run` failed | `bench.md`, pending decision 18 |

## 2. Questions for you

### Q1. Why did so many tasks need fix rounds?

**What the evidence shows.** All 125 bug tasks, grouped by me from the ocr verdict column and the commit subjects. The grouping is a judgement call, but each task is counted once.

| Cause | Count | Examples |
|---|---|---|
| Real product defects the first pass missed | 64 (ocr 51, critic 12, run 1) | T95.6-B1: Save Marks switched the open card and lost drafts. T95.27-B1, T95.27-B2, T95.27-B3: seed-revision rules. A large family *(inference: about 15)* is screen state during a pending save, a read-only Workspace or a failed re-read (T95.34-B1, T95.40-B1, T95.52-B1, T95.59-B1, T95.59-B2) |
| A defect left or made by the previous fix | 19 | T95.12 took three ocr rounds (T95.12-B1-B1, T95.12-B2-B1, T95.12-B2-B2). In T95.40-B2 and T95.40-B3, each fix left a residual case. Also T95.67-B6-B1 |
| Weak or wrong tests | 22 | T95.45-B1 read a store that doesn't exist. T95.14-B1 used an unanchored price pattern. T95.16-B4 changed a frozen release's expectation. T95.48-B1 missed a case its helper rule should have covered |
| ocr marginal: Doubtful, latent or narrow | 16 | T95.4-B1 and T95.4-B2 need dates before the calendar starts. T95.5-B2 needs a fractional limit, which no setting uses. T95.35-B1 and T95.35-B2 were "bug tasks under the rule" |
| Redesign unsettled or a spec gap | 3 | T95.26-B3 (which percent a label shows), T95.67-B3 (W141's figure), T95.7-B1 (the new Marks-first rule broke older browser setups) |
| Flaky test | 1 | T95.15-B1: row order depended on random IDs |
| Thin brief or missing context | not established | The briefs are not kept in the evidence |

**Outside the bug tasks:**
- **Spec gaps also drove the D and F work.** There were 12 D tasks. First attempts stopped for a question in T95.4, T95.10, T95.11, T95.12, T95.16 (twice), T95.37, T95.56 and T95.64. Five questions had one cause: a screen needed a figure the Review doesn't return (pending decisions 5, 8, 9, 10, 14).
- **Most F follow-ons fixed older tests a new rule broke.** Examples: T95.20-F1, T95.28-F1, T95.31-F1, T95.32-F1, T95.49-F1, T95.62-F1. Each was found by a run and then needed a rerun. The reruns were `t95.17-now-box-2`, `t95.23-capabilities-2`, `t95.28-seed-6-2`, `t95.31-plan-call-page-2`, `t95.32-reason-rule-2`, `t95.56-f1-replay-strip`, `t95.58-f1-closed-card`, `t95.59-f1-close-review-walk` and `t95.62-f1-capabilities`. Recorded: 78 min for the first five. All nine come to about 2 h *(estimate)*.
- **Timing.** Git timestamps put a bug-task commit a median 4 min after the code commit before it. Summed over gaps under 2 h, that is about 16 h in all, a rough upper bound on fix-round time.

**My reading.**
- ocr is rarely wrong: only 5 Wrong verdicts. Most bug tasks fixed real, if narrow, defects.
- Two groups are cheap to cut:
  - the 16 marginal findings;
  - the chains in which each fix earns another ocr round. Batching already happens (T95.16-B1, T95.16-B2, T95.16-B3, T95.16-B4, T95.16-B5 went out as one review), but not by rule.

**Options.**
1. The main session checks whether a Doubtful finding can happen today, as it does for Wrong ones. One that can't goes to tech debt. Test-only findings of one round become one bug task. This changes `implementing.md` step 2 ("each Valid or Doubtful finding becomes a bug task").
2. Option 1, plus the screen-state checklist in Q2.
3. Leave as is.

**Recommendation:** 2. The risk is a real edge-case defect waiting in tech debt, and the tech-debt review at each gate is the existing safeguard.

**Your answer (2026-11-27):** option 2: a Doubtful finding that cannot happen today goes to tech debt; a test-only finding of one round is one bug task; Standard and Full screen briefs carry the screen-state checklist. Also folded in: **one evidence commit per task**, made when the task finishes (with its bug tasks and its Progress row), committed by path; replaces the commit after each step.

### Q2. Which critic findings could cheaper tests have caught earlier?

**What the evidence shows.** Each critic bug task was fixed by writing a failing test first. `structural.md` records where:

| Moderate finding | Failing test written in | Cheapest layer |
|---|---|---|
| T95.26-B1: past the Stop on the Underlying, option Mark unavailable, ranked "No price today" | coordinator unit test and integration test | unit |
| T95.26-B2, T95.26-B4: "−" and "$2,016.00" split at 320 wide | browser at 320 | browser |
| T95.26-B3: label percent from the meter, not Pressure | unit and browser | unit, after a spec reading |
| T95.26-B5, critic-3's meter defect | not tasked; moved to tech debt by you | spec decision |
| T95.46-B1: "Say why." stays after the Action changes | unit (ActionForm) | unit |
| T95.46-B2, T95.46-B3: a sold-out card keeps open-position figures | unit and browser | unit |
| T95.46-B4: receipt says "next Review" for a sale after the close | coordinator unit test | unit |
| T95.67-B1: closed card says "Never reached" for a sale through the Stop | unit (`replayStripOf`) | unit. `structural.md` cites T95.56 case 10 as already requiring it (not checked against the case text) |
| T95.67-B2: "100% to Target" instead of "At Target" after an Exit not carried out | unit | unit |
| T95.67-B3: W141 named the wrong figure | unit; later undone by your wording | word review |
| T95.67-B4: "Sold before the close" filled in 17:00 | "cases 1 and 2" (layer not recorded) | unit *(inference)* |
| T95.67-B5: focus falls to the page after 8 controls | 6 unit cases, 1 browser case | shared focus check |
| T95.67-B6: the Replay's step buttons drop focus at the ends | unit, then browser | shared focus check |

**My reading.** The 16 moderates were real, so the critics earned their cost. Eight of them fall into four classes a cheaper check could have caught before the gate:
- focus: T95.67-B5, T95.67-B6;
- signed figures wrapping at 320: T95.26-B2, T95.26-B4;
- a sold-out card's state: T95.46-B2, T95.46-B3;
- time-of-day boundaries: T95.46-B4, T95.67-B4.

**Options.**
1. **Two shared checks**, for classes that span every screen:
   - a focus check: after any button press, focus is on a named element, not the page;
   - a 320-wide check that no signed figure wraps.
2. **A screen-state checklist in each Standard or Full screen brief**, for classes that need a case per task: pending save, read-only Workspace, failed re-read, after a closing sale, the hour before and after the close. Each is answered with a unit case.
3. **Leave both to the critics.**

**Recommendation:** 1 and 2. They cover different classes, so neither duplicates the other, and neither is a second critic check.

**Your answer (2026-11-27):** 1 and 2: a shared focus check and a 320-wide signed-figure check, and the screen-state checklist in Standard and Full screen briefs.

### Q3. Was one 67-task deliverable too big?

**What the evidence shows.**
- **Each part already had its own gate, and each used all three critics:**
  - A: 4 gate runs, 88 critic minutes;
  - B: 4 gate runs, 77 minutes;
  - C: 2 runs, 111 minutes.
- **Rework that crossed parts was small, and all of it surfaced at the end:**
  - the benchmark script broke at T95.10 (Part A) and was found only after the last gate (pending decision 18);
  - T95.66.5 removed Part A leftovers (the Session grid's editable parts, a card's own Marks);
  - the last critic found two Part A defects (T95.67-B2, and the grid's "No price" focus inside T95.67-B5).
- **Reversals stayed inside a part.** Pending decision 12 put the expired contract's standing on Review open (T95.62-D1). Pending decision 15 took it off again (T95.66.5), both in Part C. The Nov 24 answers on T95.37 and T95.40 were about Part B's own tasks.

**My reading *(inference)*.** Size was not the main cost. The cost was per task: a subagent, ocr, evidence and a run, paid 68 times plus the bug tasks. Splitting would add tags, benchmarks and final reports without cutting that. What a split would have bought is the end-only checks running per part.

**Options.**
1. Keep parts and gates. Add the unused-code audit to each part's gate. For the benchmark, see Q4.
2. Split future redesigns into deliverables of about 20 to 25 tasks, each with its own tag and benchmark. This reverses the handoff's "no benchmark at a part gate" and multiplies decision 114 (7)'s run.
3. Leave as is.

**Recommendation:** 1.

**Your answer (2026-11-28):** 1. Keep parts and gates; each part's gate adds an unused-code audit.

### Q4. What should D11's plan do differently?

**What the evidence shows.**
- **Missing data.** 5 questions and the D tasks T95.4-D1, T95.16-D1 and T95.16-D2 came from screens needing figures the Review doesn't return.
- **Words.** The per-part word review worked: Part A's words were approved on Nov 24, mid-run. But a bug task changed an approved figure (T95.67-B3, then pending decision 17).
- **Benchmark.** `tools/bench-run.ts` reads the removed "Review status" block (lines 282, 346, 429). No per-task or gate check runs it, because decision 114 (7) runs the benchmark only at the end.

**Options.**
1. **A source for every figure.** When drafting, each figure a screen shows names the field that supplies it. A missing field becomes a planned task, not a mid-run question.
2. **A benchmark that follows the page.** `tools/bench-run.ts` finds the page through the same `e2e` support helpers the browser tests use, as T95.9 did for Mark entry. A page change that updates the helpers then updates the benchmark, with no added run. Not checked: whether the script can import those helpers. It loads Playwright directly, and the helpers bring in the test runner's fixtures.
3. **Approved figures.** A bug task that changes an approved word row's figure stops and asks first.
4. **Recorded answers.** Every answer, including ones given in passing like the Nov 24 four, goes into `DECISIONS-PENDING.md`, and every revision gets its log entry and tag.

**Recommendation:** all four. Option 2 is the only guard on that script, so it is not a second safeguard.

**Your answer (2026-11-28):** 1 and 4: every figure a screen shows names its source field when drafting; every answer goes into `DECISIONS-PENDING.md` and every revision gets its log entry and tag. Not 2 (the benchmark through the e2e helpers) or 3 (approved figures stop a bug task).

### Q5. Tooling or process changes to move faster without lowering quality

**What the evidence shows.**
- **Bookkeeping dominates the commit log.** 490 of 866 commits are evidence and 116 are plan; `structural.md` is 280,000 characters. `implementing.md` step 2 has the main session copy each ocr file and write its table, and step 5 has it write each Progress cell by hand. The table still ended with five empty cells.
- **ocr is quick.** The reviewer's own time averages about 44 s. The cost is the subagent and the bookkeeping around each round.
- **The test clean-up worked.** A full run dropped from about 26 min to about 19 min (`t95.15-grid-keys` 26:07, `t95.16-card-header` 19:00).
- **Critic repeats were worth it.** A full repeat found new defects three times (critic-2's T95.26-B3, critic B2's T95.46-B4, critic C2's T95.67-B6), so narrowing repeat critics has a real cost.
- **Reviewing owed commits as one diff worked** (your choice, Nov 25). It found T95.46-B5, T95.46-B6, T95.46-B7, T95.46-B8 and T95.46-B9.

**Proposed changes.**

| # | Change | Expected saving | Quality risk |
|---|---|---|---|
| 1 | Two scripts. `ocr-record.sh <task> <json>` copies the raw file and writes the findings table. `progress-sync.sh` fills each Progress Commits cell from the task IDs in git subjects. Then one evidence commit per task | Most of the 490 evidence commits and the context they take. It also closes the gap `status.sh` reads | Low; give both a test like `status.test.sh` |
| 2 | Q1's option 1: Doubtful findings that can't happen today go to tech debt; one bug task per round for test-only findings | Up to 16 bug tasks, and fewer separate test-only rounds | Low; the gate's tech-debt review |
| 3 | A Standard or Full task's subagent also runs the e2e specs that use the screens it changed, found by grep over the support helpers, not only the specs it edited | The browser-spec reruns (T95.20-F1, T95.28-F1, T95.32-F1, T95.56-F1). It would not catch T95.23-F1, T95.31-F1 or T95.62-F1 (manifest and frozen-view tests) | None. It costs subagent time and narrows decision 122's accepted trade-off |
| 4 | Q2's shared checks and checklist | Up to 8 critic findings, and some ocr rounds *(inference)* | None; it adds checks earlier |
| 5 | When the ocr provider is out, the suite run goes ahead and the owed commits are reviewed as one diff on its return. This relaxes `implementing.md` step 3 ("run only after ocr is clean") for outages only | Waiting time per outage; the minutes are not established | Low; it worked on Nov 25 |
| 6 | Record every critic's cost from its hand-back | None in time; it fills this table's gap | None |

**Not proposed:**
- Running ocr beside the suite: ocr is too quick for the gain to matter.
- Overlapping the next task with a run: you ended that trial on Nov 22 because of load failures and work piling up unconfirmed.
- Running browser stages in parallel: the same load reason.

**Recommendation:** 1, 2, 3 and 6 now; 4 with Q2; 5 if you want it standing.

**Your answer (2026-11-28):** 1 (the two scripts and one evidence commit per task), 3 (the subagent runs the e2e specs that use the screens it changed) and 6 (record every critic's cost) now; 2 and 4 already chosen in Q1 and Q2; 5 (suite runs during an ocr outage) deferred, decided per outage.

### Q2a. Is there a gap in the tdd-task agent that omits classes of tests? (the user's follow-on to Q2)

**What the evidence shows.** `tdd-task` writes exactly the breakdown's planned cases ("Take the cases in the breakdown's order"; stop rather than depart from the case wording; only an assertion may be added at refactor). `.claude/docs/drafting-breakdowns.md` has no checklist of screen states (a pending save, a read-only Workspace, a failed re-read, after a closing sale, the hour before and after the close, focus, 320 wide). So a state the drafting missed never gets a test, and ocr caught most of them afterwards: 51 of the 64 real defects the first pass missed came from ocr, including the family of about 15 pending-save and read-only defects.

**Options.** 1. Add the screen-state checklist to `drafting-breakdowns.md`: each screen task's planned cases cover every state that applies, or say why not. 2. Let `tdd-task` add a case, marked "added", for a checklist state the plan missed. 3. A stronger model for Full tasks (does not close the gap).

**Recommendation:** 1; add 2 only if ocr still finds many state defects in D11.

**Your answer (2026-11-28):** option 1. The Q1 and Q2 screen-state checklist moves into drafting (`drafting-breakdowns.md`), so the planned cases carry it.

## 3. What went well (keep these)

- **Every gate closed with no high defect.** The final run was clean (unit 3,295; integration 394; browser 454; 14 of 14 checks), with 43 of 43 acceptance commands. Capacity was well inside every limit.
- **Faster runs.** Pausing for the duplicate-test clean-up cut a full run by about 7 minutes. T95.26-F2 cut the unit stage from 53.8 s to 25 s.
- **Standing approvals saved questions.** These covered snapshot updates where no number changes (pending decision 2), prototype data (pending decision 9) and word-only answers (decision 122).
- **The unused-code audit (T95.66.5)** removed about 670 lines, and 5 stored reads per Settlement Due Trade on each Review open.
- **Careful verification.** First-run passes were mutation-checked and flagged. Wrong ocr findings were checked against the cited lines before dismissal (T95.67-B5-B1).
