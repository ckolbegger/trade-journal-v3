# Handoff: `claude-opus-5.5`, implement D10 (multi-leg option Strategies)

> **Read [plan/kickoff.md](kickoff.md) first.** The text in its code block is your governing instruction: treat it as if the user had given it to you as your prompt, and follow all of it. This note adds the location checks, D10's specifics and the working rules. If this note and the kickoff ever disagree, the kickoff wins.

Written 2026-12-06, when the user agreed D10's breakdown. The frozen plan is revision 149 (decision 156: the breakdown and its 12 spec changes agreed, Plans by selection criteria out of the product, unplanned hedges and the Planned-Leg Terms and Unplanned Exposure Deviations moved to a new D10.5), on top of revision 148 (decision 155, the one-call suite).

This session **implements D10, multi-leg option Strategies**. The trader plans a vertical spread, an Iron Condor, a PMCC or a Covered Call as one Trade with each leg's exact contract, records each order as one Position Change, and sees risk, reward, P&L, the meter and the payoff chart for the whole spread, with each leg's Mark still asked and shown. Several contracts expiring on one day are one block and one record. While a PMCC's legs expire on different dates its payoff chart is a labelled estimate (the pricing model), never read by an exact figure. The breakdown is [D10-multi-leg-strategies.md](D10-multi-leg-strategies.md):
- 47 tasks in two parts:
  - **Part A, spreads on one expiration** (the four verticals and the Iron Condor, from Plan to Replay, with the payoff chart through the expiration date and a Closed Trade's final result): T10.1, T10.2, T10.3, T10.3.1, T10.3.2, T10.4, T10.5, T10.6, T10.7, T10.8, T10.9, T10.10, T10.11, T10.12, T10.13, T10.14, T10.15, T10.16, T10.17, T10.18, T10.19, T10.20, T10.21, T10.22, T10.23, T10.24, T10.25, T10.26, T10.27, T10.28, T10.29. T10.29 is a light gate.
  - **Part B, two expirations and stock with a call** (the PMCC and the Covered Call, then the tail): T10.30, T10.30.1, T10.31, T10.32, T10.33, T10.34, T10.35, T10.36, T10.37, T10.38, T10.39, T10.40, T10.41, T10.42, T10.43, T10.44. T10.44 is the final gate.
- agreed by the user on 2026-12-06 as **decision 156** (revision 149), with every question answered (the breakdown's section 11: Q1, Q2, Q3, Q4, Q5, Q5.1, Q6, Q7, Q7.1, Q9, Q9.1, Q10; Q8 settled by the scope decision) and the words W188 through W197 and W203 through W207 approved (W198 through W202 are retired);
- run **one task at a time**, in the Progress section's order. No lanes, lane worktrees or merges. Pending questions follow **decision 113 as amended by decision 115**: one question at a time, the others queued.

Task status lives in the breakdown's Progress section (section 14).

**Names.** Tasks are `T10.n` (and `T10.3.1`, `T10.3.2`, `T10.30.1`), integration cases `I10.n`, browser cases `B10.n`, critic flows `C10.n`. Evidence is under `evidence/D10/` (beside `drafting-lookups/`), browser tests under `e2e/d10/`, integration tests under `tests/integration/d10/`. `status.sh D10` works only after T10.1 maps D10.

Where things stand:
- **The D10 prefactor closed**, tagged `claude-opus-5.5-d10p` (`35c720db`), and the user reviewed it (`evidence/D10P/user-review.md`). The `test-speed` branch was merged after it (`6f978096`): one-call suite runs (decision 155).
- **No D10 code exists yet.** The code D10 builds on is the commit tagged `claude-opus-5.5-plan-r149`.
- **`specs/` already holds D10's rules** (revision 149): exact contracts only, no `Not Verifiable`; the Plan Baseline's rule for Underlying-price conditions (an Iron Condor's two sides); a structure's value from every leg at one session; ADR 0007's Current payoff Estimate; AC-CALC-004, AC-PLAN-001 and AC-POS-005 as amended. The code still follows the earlier text until each task lands.

**Starting a session.** The user starts a session with one prompt: *"Read plan/D10-handoff.md and follow it."*
1. Take the session lock (`implementing.md`, "Start-of-deliverable reading").
2. Run the location checks in section 1.
3. Do the reading in section 2.
4. Print the run order (decision 113), then **start the next task at once** as soon as nothing blocks it. Don't stop to report that the reading is done.

Continue through both gates (T10.29, T10.44), the benchmark and the `claude-opus-5.5-d10` tag. Stop only for the conditions in section 5, "Running a whole deliverable".

## 1. Confirm the location before anything else

The repository hosts several independent implementations of the same spec, each in its own git worktree under `worktrees/`. This work belongs **only** to:

| | |
|---|---|
| Worktree path | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| Branch | `claude-opus-5.5` (every task commits here directly; D10 has no lanes) |
| Ports | `5175` is this implementation's assigned port; `4175` is the benchmark's, used only for the benchmark after the final gate. The pricing-provider emulator takes a port the operating system assigns, never a fixed one. Never serve on any other port. |
| Frozen plan | tag `claude-opus-5.5-plan-r149` (revision 149; decision 156 is the last decision) |
| Code D10 builds on | the commit tagged `claude-opus-5.5-plan-r149` (the D10 prefactor, `claude-opus-5.5-d10p`, plus the `test-speed` merge) |

Run these checks. Each one must match:

| Command | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | `## claude-opus-5.5...origin/claude-opus-5.5`, possibly followed by `[ahead N]`. No uncommitted changes. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r149` at the first session. Afterwards, a later tag only for a revision approved in D10. |
| `git merge-base --is-ancestor claude-opus-5.5-plan-r149 HEAD && echo ok` | `ok` |
| `git rev-parse --short 'claude-opus-5.5-d10p^{commit}'` | `35c720db` |
| `git diff --name-only claude-opus-5.5-plan-r149 HEAD -- src e2e tests tools bench package.json .claude/scripts .claude/agents` | Empty at the first session. Afterwards only D10's task commits. |
| `git tag -l 'claude-opus-5.5-d10'` | Empty until the benchmark passes after the final gate. |
| `ls .claude/worktrees 2>/dev/null` | Empty, absent, or only this implementation's old lane worktrees. D10 creates none. |
| `git rev-parse --git-path hooks` | `.githooks` (the pre-commit typecheck and lint hook; the setup commands are at the top of `.githooks/pre-commit`) |
| `ocr llm test` | Prints `✓ Connection test successful`. If it fails on authentication, ask the user to run `ocr auth login`. It tests only ocr's default provider; reviews run on ChatGPT (`gpt-6.1-sol`), so also run `.claude/scripts/ocr-usage-wait.sh` once and expect exit 0, waiting as `.claude/agents/ocr-review.md` says if it reports the usage limit. |
| `lsof -nP -iTCP:5175 -iTCP:4175 -iTCP:9341 -iTCP:9342 -sTCP:LISTEN` | Nothing listening. |
| `node --version` | `v26.x`, at or above `v26.12.0` (decision 43) |
| `npm ci && npx vitest run --project unit && npx vitest run tests/integration` | Every test passes. |

Once every check matches, record the exact Node version and the two test counts in `evidence/D10/provenance.md`.

**The pricing provider's token** is `MARKETDATA_TOKEN` in `.env.local` (git-ignored). D10 needs no real provider: its legs get fetched Marks through `recover` like any Instrument (decision 142), and tests use the emulator and a canary. Don't open, print, log or copy `.env.local` or the token.

If any check fails, **stop and ask the user**:
- Don't edit files, create branches or `cd` into another worktree to fix things.
- Don't change the machine's Node installation, and don't proceed on another Node version.

**Never look at any other worktree** under `worktrees/`, or another implementation's branch. The implementations are being compared, and reading another one contaminates the comparison. This includes other sessions' scratch, task-output and Playwright directories, and processes you did not start.
- **Tags are shared** across worktrees, which is why every tag here carries the `claude-opus-5.5-` prefix. Push a tag only when asked, by name, never `--tags`.
- **Hooks.** The PreToolUse hooks in `.claude/settings.json`, `filter-test-output.sh` and `guard-shell-writes.sh`, behave as in D11. The guard blocks shell and inline-script writes to project files: change them with the Edit and Write tools.

## 2. Reading

Read [.claude/docs/implementing.md](../.claude/docs/implementing.md) first, all of it, including "Task levels", "Pending decisions" and "Agent-done and user review". Its "Running a swarm deliverable" section does not apply. Then, scoped (decision 45):

**The `specs/` baseline.** Read **`plan/spec-reading/D10.md`** as `implementing.md` says. It holds the core entries and the entries tagged D10: Trade Analysis in full, the Reference Catalog's Strategy shapes and seeds, Trade Record's content and `queryRecords`, Trade Workflows' `confirmPlan` and `recordPositionChange`, Trade Views' `browseTrades`, `getTradeDetail` and `replayTrade`, Daily Review's settlement, Marks and card sections, Market Data's synchronized Marks, ADR 0007, the glossary's planning facts and Deviation taxonomy, and the scenarios the breakdown's section 12 names. Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D10/structural.md`.

**The frozen plan (scoped):**
- **`plan/D10-multi-leg-strategies.md`**: sections 1, 2, 3, 4, 6, 8, 9, 10, 12, 13 and 14 in full at the start. From section 5 (behavioral tasks) and section 7 (integration and browser cases), read the current part before starting it, and each task's text again when briefing it. Section 11 records the answered questions; read the answer of each question a task names. The appendix points to the lookup output the tasks' file lists come from (`evidence/D10/drafting-lookups/`).
- **`plan/D10-spec-changes.md`**: the 12 changes now in `specs/`, with the reasons; read it once.
- **`plan/implementation-plan.md`:** everything except the `## D10.5` and `## D12` through `## D28` definition sections. That covers decisions 1 to 156, the rules and cumulative obligations (including "Benchmark once, at the end (decision 114, from D9)"), the definitions through D11, and the tech debt list. In D10's section, the breakdown holds where they differ.
- **`plan/acceptance-matrix.md`:** only the opening sections, and the rows the breakdown's section 12 names.
- **The mockups the user approved:** `prototypes/replay/spreads.html` (Q3, the Spread and Legs switch), `prototypes/payoff/diagonal.html` (Q5, Q5.1, the PMCC's chart through its lifecycle and a Closed Trade's final result), `prototypes/price-lines/index.html` (Q6, option (b)). They are illustrations; the breakdown's cases and words win.
- **Earlier breakdowns, only the parts named:** `plan/D10-prefactor-trade-analysis-and-valuation.md` and `plan/D10-prefactor-design.md` (what `derive` and `evaluate` return now; the design record's sections 3 and 8); `plan/D07-single-leg-options-happy-path.md` (option Plans, Settlement Due, the Expiration record); `plan/D07S-option-price-stops-and-targets.md` (P90 through P93: conditions per kind, the Plan form's two fields per role); `plan/D09-trade-replay.md` (the Estimates and the Replay chart); `plan/D09.5-daily-review-redesign.md` (the Plan check, the expiration block, the sale's measure); `plan/D09R2-review-marks-grid.md` (the Marks grid); `plan/D11-pricing-provider.md` (fetched Marks and Provisional Prices).
- **`plan/D07-approved-words.md`:** conventions C1 to C8.

`specs/` and the frozen plan are read-only. A deviation, or a question the specs and plan leave to the user, is a pending decision (decision 113 as amended): ask in an ordinary message, one question at a time, queue any other in `evidence/D10/DECISIONS-PENDING.md`, and pause only the tasks it blocks. An approved revision is committed and tagged `claude-opus-5.5-plan-r<n>`. The next revision is r150, the next decision 157, and the breakdown's numbering continues at P211, A390 and W208. Editing the Progress section alone is not a revision, nor is a word-only decision (decision 122; `implementing.md`, "Plan revisions and evidence").

## 3. D10 specifics

### Evidence

Under `evidence/D10/`, as the breakdown's section 13 lists. T10.1 maps `T10.n` in `status.sh`, `tdd.sh` and `full-suite.sh` (to `e2e/d10` and `tests/integration/d10`), adds `e2e/d10` to `test:e2e`'s folder list (decision 155) and records the folders they chose. Create `tdd-log.md` before the first task.

### Run order and levels

The Progress order is the run order. Each task's level is in the task graph (decision 122):
- **Full:** T10.2, T10.3, T10.3.2, T10.4, T10.5, T10.6, T10.7, T10.9, T10.10, T10.11, T10.12, T10.13, T10.14, T10.15, T10.16, T10.17, T10.18, T10.20, T10.21, T10.22, T10.23, T10.30, T10.30.1, T10.31, T10.32, T10.34, T10.36, T10.37, T10.40.
- **Standard:** T10.3.1, T10.8, T10.19, T10.24, T10.25, T10.26, T10.27, T10.28, T10.33, T10.35, T10.38, T10.39, T10.41, T10.42, T10.43.
- **Light:** T10.1.
- **Gates:** T10.29 (light), T10.44 (full).

Raise a task's level when its commits touch a higher level's paths; never lower it.

### Rules

- **Schema 9 is followed at once by T10.3.1 and T10.3.2.** `verify:capacity` and `verify:fixtures` both key on `SCHEMA_VERSION`, so T10.3 carries their known failure and nothing else runs between T10.3 and T10.3.2 (the breakdown's section 1.5). Schema 9 holds only what P198 lists: shape constraints, a Position Change's list of Expirations, the Entry Size shortfall with nothing entered. No criteria, no `ExplicitlyUnplanned` intent, no Planned-Leg Terms or Unplanned Exposure record: those are D10.5's or out of the product.
- **Only Trades the app can record** (decision 149): every case uses a reference Trade from the breakdown's section 1.8, from the task that makes it recordable, or a single-leg Trade the app records today.
- **Out of D10:** a Planned Leg by selection criteria (out of the product), an unplanned hedge, a fill in another contract than its leg's, the Planned-Leg Terms and Unplanned Exposure Deviations (D10.5). `OtherInstrument` and `ExplicitlyUnplanned` stay `VariantNotInstalled` (A383). Any design inside a task that would install them is a defect.
- **The payoff Estimate is never an exact figure** (Q5, spec change items 6 and 7, revision 106's rules). While a Trade's open legs expire on different dates, the Current payoff is a labelled Estimate: P&L, risk, reward, the meter, conditions, Deviations, reports and stored facts never read it. The Planned payoff of such a Plan stays Unavailable. A one-date spread keeps its exact curves after its session until the Expirations are recorded (Q7.1); a Closed Trade's drawer shows its final result (T10.25).
- **Conditions by Strategy** (Q9, Q9.1, P210, A379, A389): one-sided Underlying-price conditions for the four verticals and the Covered Call; an Iron Condor may hold one BRIX-price Stop on each side, no BRIX-price Target, 1R the larger side's loss, and every side needs a Stop; a PMCC's conditions are on the spread's value.
- **The UI calculates nothing (ADR 0001).** Units entered, the shown quantity (unsigned, in whole spreads, Q1) and every figure come from Trade Views and Trade Analysis.
- **Request counts.** Every existing pin stays; the new pins are the breakdown's section 1.6, "Reads". A proof that can't keep its list is a pending decision.
- **`verify:fixtures` runs in every task's checks stage** (decision 112).
- **Phone and desktop.** Every UI task is proven at 1280 and at a real 375-wide viewport, with the same information, fields and actions at both.
- **Words.** W188 through W197 and W203 through W207 are approved (the breakdown's section 1.7). A price is a **Mark**, never a "close"; the end of a session is "the close". Screens say "pricing provider", never the provider's name. Err toward too concise. A given figure appears once on a screen. Keep the phrases Trade Detail and the Replay already use.
  - **Words no row covers** are not a stop: use the wording you would have recommended, and record each phrase in `evidence/D10/new-words.md` with the task, the screen and the nearest approved row.
  - **The wording rule (P137), into the brief of every task that puts words on screen, pasted word for word:**
    > Each task that puts words on screen judges whether they should be shorter, and shortens them when it thinks so. The user has approved this in advance. What a task may do: use fewer words for the same meaning; drop a label from the chart; move part of a sentence to the readout, the hover or the session cards. What it may not do: lengthen anything; change a figure or how it is worked out; take a figure off the page altogether (each stays in the readout or the session cards); or change what a planned case tests. When a planned case quotes words that are shortened, the case's quoted words change to match and nothing else in the case does. Every change is recorded with its before and after in `evidence/D09/words-changed.md`, by task, and listed in the stage's final report. Section 1.6 keeps the approved wording as the starting point.

    For D10 the record is `evidence/D10/words-changed.md` and the approved wording is the breakdown's section 1.7 (the pasted rule's "Section 1.6" is D9's numbering).

### The gates

At T10.29 (light) and T10.44 (full), as the breakdown's sections 6 and 8 say: the unused-code audit, then the complete cumulative run with the full browser tier, then a fresh browser critic on the gate's flows (Part A's C10.1, C10.2, C10.3 at T10.29; Part B's C10.4 at T10.44). The final gate also runs `acceptance-commands.sh`. The critic gets the brief `implementing.md` gives, by file, never retyped, kept in the scratchpad (Playwright clears `test-results/` each run). Copy its cost (tokens, tool calls, time) to `structural.md`'s critic table.

**Critic rules.**
- **High and moderate defects are fixed.** Each is first reproduced by a failing test, then fixed as a bug task (`T10.29-B<n>`, `T10.44-B<n>`) in a fresh `tdd-task`. After the last fix, one full run.
- **Low defects go to `evidence/D10/tech-debt.md`**, not to tasks. A critic that finds only low defects closes the gate.
- A fresh critic repeats every flow of that gate whenever any high or moderate defect was found.
- At most three critics per gate. A moderate defect left by the third is asked about; a FAIL or a high defect left by it stops the run (section 5).

**The benchmark** runs once per deliverable (decision 114). After the final gate closes, with no development work left, run it once, alone, on port 4175, in this worktree, by that rule's steps, on T10.41's regenerated dataset. A failure is a pending decision, never a fix made unasked.

## 4. What is in place

- **Trade Analysis:** `src/domain/trade-analysis/` (`plan.ts`'s `assessPlan`, `boundary`, `frozenBaseline`, `headlineBasisOf`; `derive.ts` with Planned Legs, linked Instrument Positions, fulfillment and Entry Size; `evaluate.ts` with one observation per required Instrument and `expirationValueAtUnderlyingClose`; `payoff.ts`; `replay-series.ts`), from the D10 prefactor.
- **The Reference Catalog:** `src/modules/reference-catalog/` (`manifest.ts`, the Strategy shape functions `matchesShape`, `sameShape`, `exerciseIntentApplies`).
- **Trade Record and Workflows:** `src/modules/trade-record/records.ts` (`stops` and `targets` are already lists), `src/coordinators/trade-workflows/record-position-change.ts` (`uninstalledVariants`).
- **Valuation, Trade Views and the Review:** `src/coordinators/valuation/`, `src/coordinators/trade-views/trade-views.ts`, `src/coordinators/daily-review/daily-review.ts`.
- **Screens:** `src/ui/screens/PlanForm.tsx`, `PositionChangeFormBody.tsx`, `TradeList.tsx`, `ReviewCard.tsx`, `ExpirationForm.tsx`, `MarksStep.tsx`; Trade Detail's cockpit under `src/ui/cockpit/` (the rail, the drawers, `drawers/payoff.props.ts`, which draws whatever curve it is given); the Replay under `src/ui/cockpit/replay/`.
- **Persistence and backup:** `src/persistence/schema.ts` (`SCHEMA_VERSION = 8`), the migration chain, `src/backup/`, `src/coordinators/workspace/` (`capabilities.ts`, `restore.ts`).
- **Browser support to reuse:** `e2e/support/checks.ts` (`expectFocusOnNamed`, `expectSignedFiguresWhole`), `e2e/d7/support.ts`, `e2e/d95/` and `e2e/d11/` helpers.

The breakdown's lookups (section 1.6 and `evidence/D10/drafting-lookups/`) give each task's files and line numbers as of drafting, at `de5a6138`; a task confirms them before it edits.

## 5. Working rules

- **Commits.**
  - Commit each finished task locally.
  - The main session's commits end with the Co-Authored-By line the session's system reminder gives.
  - Subagent briefs say "ending with the trailer your agent instructions specify".
  - **Never push** unless the user asks.
- **Who edits what.** The main session edits only plan, evidence and handoff documents. Every task, bug task and code change goes to a fresh `tdd-task`, working on `claude-opus-5.5` in this worktree, without `isolation`.
- **Runs (decision 122's levels, one task at a time).** After a Full task, one complete cumulative run with `browser-auto <base>`, where `<base>` is the commit in the task's Progress row; after a Standard task, the same run with `browser-task`; after a Light task, none. A Standard or Full task's subagent also runs the `e2e/` specs that use the screens it changed (decision 143). The full tier before every critic. A whole run is one call to `full-suite.sh` through `suite-runner` (decision 155). Tell the runner to check ports 9341, 9342 and 5175 inside the lock, to send exactly one report only when complete, and to use a label without a trailing hyphen. Run `run-complete.sh evidence/D10 <label>` before recording any run. Start a task's run only after its ocr reviews, and its bug tasks' reviews, are clean; don't run ocr and the suite side by side.
- **ocr reviews.** Every Full and Standard task's implementation commit, and each of its bug-fix commits, gets an `ocr-review`; Light tasks get none. Record each with `ocr-record.sh` under `evidence/D10/ocr/`.
  - **Only ocr's own Valid or Doubtful *correctness* findings become bug tasks.**
  - **A style-only finding goes to `evidence/D10/tech-debt.md`**, not to a task, Valid or not.
  - A Wrong finding is dismissed with its reason, checked against the cited lines.
  - A reviewer's or subagent's own note is recorded in `structural.md`, never made a bug task.
- **Tech debt.** Style-only ocr findings and low critic defects go to `evidence/D10/tech-debt.md`: source, kind and item, one row each. The list is reviewed with the user after the final gate.
- **No "part 2".** Never send a task back for a second part on the strength of reviewer notes. A task is done when its planned cases pass and ocr's correctness findings are fixed.
- **First-run passes.** Never code ahead of red. A case that passes on its first run (T10.24's may, since the Payoff drawer draws whatever curve it is given) gets a mutation check that fails it by an assertion or a runtime error, not a compile error, and is flagged in the task's summary.
- **Follow-on IDs.**
  - **B** is a bug task, for correctness (`T10.10-B1`).
  - **F** is a follow-on for maintainability (`T10.10-F1`).
  - **D** (`T10.10-D1`) is only for carrying out the user's answer to a pending decision.
- **Subagents.** General-purpose subagents run at medium effort. Don't resume an old subagent. Stop one that keeps resending its hand-back.
- **Git.** Never use bare `git stash`. Don't `git add evidence/D10` as a whole; add the files you mean.
- **Refer to sections in words**, never with the section sign. List each task ID ("T10.11, T10.12, T10.13"), never a range.
- **Asking.** Plain language first, then the context, the options with their tradeoffs, and a recommendation. One question per message; queue the rest (decision 113 as amended). Write each question as the trader meets it: a concrete Trade step by step, what was bought, each day's Mark, what the screen does today, then what each option changes on screen, in the app's own terms. Name code only after that. Show the question in full each time it is asked again (`implementing.md`, "Pending decisions").
- **After each task:** update the Progress row (`progress-sync.sh`) and section 7 of this note, commit, and start the next task.

### Running a whole deliverable

Stop all work and ask the user **only** when:
1. the session lock exists, or a location check in section 1 fails;
2. nothing unblocked remains while a pending decision waits;
3. a fresh critic or a browser can't be provided, or three critics at a gate still leave a FAIL or a high defect (a moderate defect left by the third critic is asked about, section 3, "The gates").

These are pending decisions, asked one at a time while any unblocked task keeps going (decision 113 as amended):
- the work needs a deviation from `specs/` or the frozen plan, or exposes an ambiguity: a breakdown passage the built code can't meet, a request-count proof that can't keep its list, or a stored shape beyond the breakdown's schema 9;
- a suite failure, critic defect or ocr bug-task fix can't be fixed without such a deviation, or a third ocr round on one task still leaves correctness findings;
- a known flaky case fails twice in a row;
- `acceptance-commands.sh` can't pass every command at the final gate without a revision;
- the benchmark fails.

A pending decision parks only its own task: record it, carry on with every task it does not block.

Not pending decisions: a screen text no approved word covers, a text a task shortens under P137, and a style-only or low item sent to tech debt. Each is recorded and reported.

Everything else continues without the user. Make implementation-level decisions with the recommendation you would have offered, and record them. Reproduce and fix suite failures in fresh subagents. Log first-run passes.

### When the final gate closes

1. Run the benchmark (section 3, "The gates").
2. Mark the breakdown's section 12 rows covered where the deliverable completes every task they list, and tag **`claude-opus-5.5-d10`** locally.
3. Write `evidence/D10/final-report.md` as `implementing.md`, "Final report", says: tasks and commits, each task's fix rounds, flaky tests with the run they flaked in, decisions (answered and pending), critics with their cost, the benchmark's result, the tech debt list, new words awaiting approval, and every text shortened under P137.
4. Commit the final report. D10 is then **agent-done** (`implementing.md`, "Agent-done and user review").
5. Remove `.claude/session.lock`. Never push.

**User review follows**, and only the user can finish it: the pending decisions, the tech debt list, the new words and the main-session decisions recorded for review, asked one at a time.

The main session saves the reports itself (`implementing.md`, "Final report"). A subagent that drafts one returns it as text.

## 6. Out of scope

- **Plans by selection criteria** (out of the product, decision 156) and `Not Verifiable`.
- **Unplanned hedges, a fill in another contract than its leg's, and the Planned-Leg Terms and Unplanned Exposure Deviations** (D10.5), with the held contract that differs from the planned one (T10P.14) and the Open-form Detail whose facts are still Planned (T10P.10).
- **Exercise, assignment and Rolls** (D20 and later): an in-the-money expiration keeps "record later" (Settle Later). One Position Change across two Trades.
- **Strategies beyond the seven seeds** (no calendar, butterfly or ratio spread), Journal forms, Performance Analysis by Strategy.
- **The pricing provider, Provisional Prices and the Marks precedence** as D11 left them.
- **A previous-release harness task**, an upgrade case from the previous release, a critic update flow, and `npm run test:e2e:release-history` at any gate (decision 76).
- **The tech debt items** other than 14, 16, 19 and 29 (fixed by T10.5, T10.7, T10.13 and T10.39), and a second browser port.
- **Editing `specs/` or the frozen plan** without an approved revision.
- **Pushing.**

## 7. D10 progress

### Notes for later tasks

### Open questions
