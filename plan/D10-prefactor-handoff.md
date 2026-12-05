# Handoff: `claude-opus-5.5`, implement the D10 prefactor (Trade Analysis and Valuation deepened)

> **Read [plan/kickoff.md](kickoff.md) first.** The text in its code block is your governing instruction: treat it as if the user had given it to you as your prompt, and follow all of it. This note adds the location checks, the prefactor's specifics and the working rules. If this note and the kickoff ever disagree, the kickoff wins.

Written 2026-12-04, when the user agreed the prefactor's breakdown. The frozen plan is revision 141 (decision 148: the breakdown agreed), on top of revision 140 (decision 147: the design agreed, with its spec changes made).

This session **implements the D10 prefactor**. It deepens Trade Analysis and Valuation before D10's multi-leg Strategies, so that one place answers what a Trade holds and how each Instrument is priced, and a lint rule keeps the Plan's Legs inside Trade Analysis. Then four changes on screen:
1. While "Get latest prices" values a Trade, the P&L card's since line measures from the last Marks ("+$100.00 since Wed Oct 14"); every Change is measured from the session just before, with no line or tick when that session has no figure.
2. The Open list ranks by the valuation it shows, Provisional Prices included, with the line "In the Review's order, at the latest prices" (W186).
3. Trade Detail shows the meter while a contract is due for settlement.
4. From the day after expiration until the settlement is recorded, the meter holds the expiration session's reading, labelled "at expiration, Fri Nov 20" (W187), with no tick, on Trade Detail, the Open list and the Review card.

One more visible change comes early: from T10P.4, Restore's repair line names a repaired Trade by the summary the lists use. Everything else on screen stays as it is through T10P.18.

The breakdown is [D10-prefactor-trade-analysis-and-valuation.md](D10-prefactor-trade-analysis-and-valuation.md):
- 23 tasks:
  - **Tooling:** T10P.1.
  - **What a Trade holds:** T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.11.
  - **`evaluate`:** T10P.12, T10P.13, T10P.14.
  - **Valuation:** T10P.15, T10P.16, T10P.17, T10P.18.
  - **The four changes on screen:** T10P.19, T10P.20, T10P.21, T10P.22.
  - **The gate:** T10P.23.
- agreed by the user on 2026-12-04 as **decision 148** (revision 141), with both questions answered (O1 (a), O2 (a)) and W186 and W187 approved;
- run **one task at a time**, in the Progress section's order. No lanes, lane worktrees or merges. Pending questions follow **decision 113 as amended by decision 115**: one question at a time, the others queued.

Task status lives in the breakdown's Progress section (section 10).

**Names.** Tasks are `T10P.n`. Evidence is under `evidence/D10P/` (beside `drafting-lookups/`), browser tests under `e2e/d10p/`, integration tests under `tests/integration/d10p/`. **`status.sh D10P` and `progress-sync.sh` find this breakdown only after T10P.1** (P192); until then read and edit the Progress table directly.

Where things stand:
- **D11 closed**, tagged `claude-opus-5.5-d11` (`acc25e5c`), reviewed by the user on 2026-12-03.
- **No prefactor code exists yet.** Since the D11 tag only plan, evidence and `specs/` documents changed.
- **`specs/` already holds the prefactor's rules** (revision 140, [D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md)): Trade Analysis's `DerivedTradeState`, `derive` and `evaluate`; Trade Views' `browseTrades` and `getTradeDetail`; the glossary's Watched Instrument and Trade Summary. The code still follows the earlier text until each task lands.

**Starting a session.** The user starts a session with one prompt: *"Read plan/D10-prefactor-handoff.md and follow it."*
1. Take the session lock (`implementing.md`, "Start-of-deliverable reading").
2. Run the location checks in section 1.
3. Do the reading in section 2.
4. Print the run order (decision 113), then **start the next task at once** as soon as nothing blocks it. Don't stop to report that the reading is done.

Continue through the gate (T10P.23), the benchmark and the `claude-opus-5.5-d10p` tag. Stop only for the conditions in section 5, "Running a whole deliverable".

## 1. Confirm the location before anything else

The repository hosts several independent implementations of the same spec, each in its own git worktree under `worktrees/`. This work belongs **only** to:

| | |
|---|---|
| Worktree path | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| Branch | `claude-opus-5.5` (every task commits here directly; the prefactor has no lanes) |
| Ports | `5175` is this implementation's assigned port; `4175` is the benchmark's, used only for the benchmark after the gate. Never serve on any other port. |
| Frozen plan | tag `claude-opus-5.5-plan-r141` (revision 141; decision 148 is the last decision) |
| Code the prefactor builds on | `claude-opus-5.5-d11` (`acc25e5c`) |

Run these checks. Each one must match:

| Command | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | `## claude-opus-5.5...origin/claude-opus-5.5`, possibly followed by `[ahead N]`. No uncommitted changes. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r141` at the first session. Afterwards, a later tag only for a revision approved during the prefactor. |
| `git merge-base --is-ancestor claude-opus-5.5-plan-r141 HEAD && echo ok` | `ok` |
| `git rev-parse --short 'claude-opus-5.5-d11^{commit}'` | `acc25e5c` |
| `git diff --name-only claude-opus-5.5-d11 HEAD -- src e2e tests tools bench package.json .claude .githooks` | Empty at the first session. Afterwards only the prefactor's task commits. |
| `git tag -l 'claude-opus-5.5-d10p'` | Empty until the benchmark passes after the gate. |
| `ls .claude/worktrees 2>/dev/null` | Empty, absent, or only this implementation's old lane worktrees (`d09-br`, `d09-cf`, `d09-cp` and the like). The prefactor creates none. |
| `git rev-parse --git-path hooks` | `.githooks` (the pre-commit typecheck and lint hook; the setup commands are at the top of `.githooks/pre-commit`) |
| `ocr llm test` | Prints `✓ Connection test successful`. If it fails on authentication, ask the user to run `ocr auth login`. If it reports the usage limit, wait as `.claude/agents/ocr-review.md` says. |
| `lsof -nP -iTCP:5175 -iTCP:4175 -iTCP:9341 -iTCP:9342 -sTCP:LISTEN` | Nothing listening. |
| `node --version` | `v26.x`, at or above `v26.12.0` (decision 43) |
| `npm ci && npx vitest run --project unit && npx vitest run tests/integration` | Every test passes. |

Once every check matches, record the exact Node version and the two test counts in `evidence/D10P/provenance.md`.

The prefactor needs no pricing-provider key. **Never open `.env.local`.**

If any check fails, **stop and ask the user**:
- Don't edit files, create branches or `cd` into another worktree to fix things.
- Don't change the machine's Node installation, and don't proceed on another Node version.

**Never look at any other worktree** under `worktrees/`, or another implementation's branch. The implementations are being compared, and reading another one contaminates the comparison. This includes other sessions' scratch, task-output and Playwright directories, and processes you did not start.
- **Tags are shared** across worktrees, which is why every tag here carries the `claude-opus-5.5-` prefix. Push a tag only when asked, by name, never `--tags`.
- **Hooks.** The PreToolUse hooks in `.claude/settings.json`, `filter-test-output.sh` and `guard-shell-writes.sh`, behave as in D11. The guard blocks shell and inline-script writes to project files: change them with the Edit and Write tools.

## 2. Reading

Read [.claude/docs/implementing.md](../.claude/docs/implementing.md) first, all of it, including "Task levels", "Pending decisions", "Unused-code audit" and "Agent-done and user review". Its "Running a swarm deliverable" section does not apply. Then, scoped (decision 45):

**The `specs/` baseline.** The prefactor has no reading-list file and no spec-map tag (P193, as the D7S prefactor did). Read these ranges, which A348 lists (line numbers at `claude-opus-5.5-plan-r140`, unchanged by revision 141): `glossary.md` 41 to 71, 123 to 136, 150 to 185, 198 to 200, 206 to 212 and 237; ADRs 0001, 0003 and 0007 (with both amendments); `overview.md` 9 to 23, 98 to 121, 160 to 171 and 266 to 273; `trade-analysis.md` 1 to 52, 64 to 94, 102 to 110 and 126 to 141; `trade-views-and-reporting.md` 24 to 95 and 165 to 172; `market-data.md` 25 to 52, 87 to 99 and 140 to 142; `daily-review.md` 17 to 80 and 137 to 141; `trade-workflows.md` 84 to 92; `workspace.md` 161 to 167; `ui-contract.md` 47 to 56, 82 to 96 and 123 to 125; `delivery-contract.md` 105 to 122; `acceptance-contract.md` AC-SET-003, AC-SET-005, AC-REV-002, AC-MARK-007, AC-CALC-002, AC-CALC-003, AC-UI-002 and AC-PERF-001; `trade-record.md` 42 to 54 and `reference-catalog.md` 80. Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D10P/structural.md`.

**The frozen plan (scoped):**
- **`plan/D10-prefactor-trade-analysis-and-valuation.md`**: sections 1, 2, 5, 6, 7, 9 and 10 in full at the start. From section 3 (behavioral tasks) and section 4 (structural tasks), read the current task before starting it, and its text again when briefing it. Section 8 is done (revision 141 made those notes). Section 1.5 and `evidence/D10P/drafting-lookups/` hold the lookups the tasks' file lists come from, as of `claude-opus-5.5-d11`.
- **`plan/D10-prefactor-design.md`**: sections 3, 4, 5 and 7 once at the start (what a Trade holds, `evaluate`, Valuation, order and the pruning rule of section 7.1); other sections when a task's seam names them.
- **`plan/D10-prefactor-spec-changes.md`**: the 12 changes now in `specs/`, with the reasons and rejected options; read it once.
- **`plan/implementation-plan.md`:** everything except the `## D10` and `## D12` through `## D28` definition sections. That covers decisions 1 to 148, the rules and cumulative obligations (including "Benchmark once, at the end (decision 114, from D9)"), the definitions through D11, and the tech debt list.
- **`plan/acceptance-matrix.md`:** only the opening sections, and the rows the breakdown's section 7 names.
- **Earlier breakdowns, only the parts named:** `plan/D07S-prefactor-mark-to-market-valuation.md` (P77, T7SP.17, and its structural verifications as the pattern); `plan/D09-trade-replay.md` (P130, P133, A260, W51, W52: the meter); `plan/D11-pricing-provider.md` (A346, A347: the provisional valuation); `plan/D08P-trade-detail-cockpit.md` (A211, W3: the since line).
- **`plan/D07-approved-words.md`:** conventions C1 to C8.

`specs/` and the frozen plan are read-only. A deviation, or a question the specs and plan leave to the user, is a pending decision (decision 113 as amended): ask in an ordinary message, one question at a time, queue any other in `evidence/D10P/DECISIONS-PENDING.md`, and pause only the tasks it blocks. An approved revision is committed and tagged `claude-opus-5.5-plan-r<n>`. The next revision is r146, the next decision 153, and the breakdown's numbering continues at P197, A373 and W188 (revisions 142, 143, 144 and 145, decisions 149, 150, 151 and 152 and A369, A370, A371 and A372 were made during the run: cases use only Trades the app can record today; the Trade Summary follows the facts when the saved lifecycle disagrees; no "to open" or "to close" when the facts cannot be replayed; no "Stale context" line once a held contract has expired). Editing the Progress section alone is not a revision, nor is a word-only decision (decision 122; `implementing.md`, "Plan revisions and evidence").

## 3. The prefactor's specifics

### Evidence

Under `evidence/D10P/`: `provenance.md`, `tdd-log.md` (create it before the first task), `structural.md` (each structural task's verification output, the removal greps, the snapshot diffs, the critic table), `ocr/`, `suite-runs/`, `tech-debt.md`, `words-changed.md`, `new-words.md`, `DECISIONS-PENDING.md`, and the benchmark's `bench.md` and `bench-run.md`.

### Run order and levels

The Progress order is the run order. Each task's level is in the task graph (decision 122, P190):
- **Full:** T10P.2, T10P.3, T10P.4, T10P.5, T10P.6, T10P.7, T10P.8, T10P.9, T10P.10, T10P.12, T10P.13, T10P.14, T10P.15, T10P.16, T10P.17, T10P.18, T10P.19, T10P.20, T10P.21, T10P.22.
- **Light:** T10P.1, T10P.11.
- **Gate:** T10P.23 (full).

Raise a task's level when its commits touch a higher level's paths; never lower it.

### Rules

- **Replace, don't layer** (design record section 7.1, P189). Each task removes the code it replaces, with its unit tests, and lists each removed case against the case that covers it. A removed view field goes with its last reader in the same task, through Trade Analysis, the coordinator and the screen. Each task's removal grep must print nothing; every grep was run on the tree at drafting, and each hit is assigned to a task (section 1.5).
- **Nothing on screen changes through T10P.18**, except Restore's repair line from T10P.4 (O2 (a)). Through T10P.18 an existing case that fails is a defect to investigate, not an expectation to change; the exceptions are the ones section 6 lists, each recorded in the task's evidence.
- **Decision 78's rule for tests** (A352): a test that reads a removed field changes only its read or its shape, never a value. `expected-views.json` snapshots are regenerated only through the app's own code, with the diff in `structural.md`. Every `dump.json` stays byte-identical, and `git diff claude-opus-5.5-d11 -- src/persistence` stays empty: no schema, store, seed, migration or backup-version change.
- **`verify:fixtures` runs in every task's checks stage** (decision 112).
- **The UI calculates nothing (ADR 0001).** The meter, the attention inputs and the Change are built once in Valuation (T10P.16, T10P.17); `valueTrade` returns `current` and `marks` and makes every "provisional or Marks" choice (T10P.15); the Daily Review reads `marks` only.
- **Request counts (AC-PERF-001).** The deepening adds no request. `getTradeDetail` never reads the session before. The held reading (T10P.22, P194) reads one more date of Marks per distinct expiration-session date on the Open list and in the Review, never per row, and only when the session before is not the expiration session; only `tests/integration/d7/query-count.test.ts:100,104,106` change. A proof that can't keep its list is a pending decision.
- **The lint rule (T10P.11)** lets only Trade Analysis, Trade Record and tests read `.legs`; it must pass on its first run, with planted violations proving it bites.
- **Left to D10:** `settlement[0]` (eight sites), the single Instrument in the Replay, charts and measures, and `MarksGrid.tsx:161`'s Instrument pick (design record sections 3.1 and 8; A368).
- **Phone and desktop.** Every task that changes a screen is proven at 1280 and at a real 375-wide viewport, with the same information, fields and actions at both; T10P.22 also at 320.
- **Words.** W186 and W187 are approved (the breakdown's section 1.7). A price is a **Mark**, never a "close"; the end of a session is "the close". Err toward too concise. A given figure appears once on a screen. Keep the phrases Trade Detail and the Replay already use.
  - **Words no row covers** are not a stop: use the wording you would have recommended, and record each phrase in `evidence/D10P/new-words.md` with the task, the screen and the nearest approved row.
  - **The wording rule (P137), into the brief of every task that puts words on screen, pasted word for word:**
    > Each task that puts words on screen judges whether they should be shorter, and shortens them when it thinks so. The user has approved this in advance. What a task may do: use fewer words for the same meaning; drop a label from the chart; move part of a sentence to the readout, the hover or the session cards. What it may not do: lengthen anything; change a figure or how it is worked out; take a figure off the page altogether (each stays in the readout or the session cards); or change what a planned case tests. When a planned case quotes words that are shortened, the case's quoted words change to match and nothing else in the case does. Every change is recorded with its before and after in `evidence/D09/words-changed.md`, by task, and listed in the stage's final report. Section 1.6 keeps the approved wording as the starting point.

    For the prefactor the record is `evidence/D10P/words-changed.md` and the approved wording is the breakdown's section 1.7 (the pasted rule's "Section 1.6" is D9's numbering).

### The gate

At T10P.23, as the breakdown's section 5 says:
1. **The unused-code audit**, over everything changed since `claude-opus-5.5-d11`. Everything this prefactor made unused is removed by a follow-on `T10P.23-F<n>` (Full, deletions only, with its tests) before the full run; only code already unused at `claude-opus-5.5-d11` goes to `tech-debt.md`.
2. **The complete cumulative run with the full browser tier**, and `.claude/scripts/acceptance-commands.sh plan/D10-prefactor-trade-analysis-and-valuation.md`.
3. **A fresh browser critic** on section 5's flows, at 1280, 375 and 320 wide. The critic gets the brief `implementing.md` gives, by file, never retyped. Copy its cost (tokens, tool calls, time) to `structural.md`'s critic table.

**Critic rules.**
- **High and moderate defects are fixed.** Each is first reproduced by a failing test, then fixed as a bug task (`T10P.23-B<n>`) in a fresh `tdd-task`. After the last fix, one full run.
- **Low defects go to `evidence/D10P/tech-debt.md`**, not to tasks. A critic that finds only low defects closes the gate.
- A fresh critic repeats every flow whenever any high or moderate defect was found.
- At most three critics. If the third still leaves a moderate defect, ask the user. A high defect or a FAIL always stops the run.

**The benchmark** (decision 114). After the gate closes, with no development work left, run it once, alone, on port 4175, in this worktree, by that rule's steps (`npm run bench:run -- --out evidence/D10P/bench-run.md`), compared with `evidence/D11/bench-run.md`. A failure is a pending decision, never a fix made unasked.

## 4. What is in place

- **Trade Analysis:** `src/domain/trade-analysis/derive.ts` (`contractStatuses`, `legFulfillment`), `evaluate.ts` (one `frame` plus an `underlyingFrame`, the "foreign Position" branch), `replay-series.ts`, `option-trade.ts`; the Trade Summary builders in `src/domain/trade-summary.ts`.
- **Valuation:** `src/coordinators/valuation/value-trade.ts` (`valueTrade`, its synthesized frames and `ProvisionalValuation`), `dated-line.ts`, `attention.ts`, `meter.ts`, `settlement.ts`.
- **Trade Views:** `src/coordinators/trade-views/trade-views.ts` (`browseTrades`, `getTradeDetail`, `replayTrade`, the summary and expiration helpers).
- **The Review:** `src/coordinators/daily-review/daily-review.ts` (`assemble`, `figuresOf`) and `types.ts`.
- **Workflows and Restore:** `src/coordinators/trade-workflows/`; `src/coordinators/workspace/restore.ts` (the repair line's summary, `:617`).
- **Screens:** the rail and drawer props under `src/ui/cockpit/`, the receipts and lists under `src/ui/screens/`, `src/ui/backup/RestorePreview.tsx`.
- **Read-count proofs:** `tests/integration/d7/query-count.test.ts` and the other pinned lists of the breakdown's section 1.5 (Reads).

The breakdown's lookups (section 1.5 and `evidence/D10P/drafting-lookups/`) give each task's files and line numbers as of drafting; a task confirms them before it edits.

## 5. Working rules

- **Commits.**
  - Commit each finished task locally.
  - The main session's commits end with the Co-Authored-By line the session's system reminder gives.
  - Subagent briefs say "ending with the trailer your agent instructions specify".
  - **Never push** unless the user asks.
- **Who edits what.** The main session edits only plan, evidence and handoff documents. Every task, bug task and code change goes to a fresh `tdd-task`, working on `claude-opus-5.5` in this worktree, without `isolation`.
- **Runs (decision 122's levels, one task at a time).** After a Full task, one complete cumulative run with `browser-auto <base>`, where `<base>` is the commit in the task's Progress row; after a Light task, none. A Full task's subagent also runs the `e2e/` specs that use the screens it changed (decision 143), and the specs each task's text names. The full tier before every critic. Tell the runner to check ports 9341, 9342 and 5175 inside the lock, to send exactly one report only when complete, to run each stage in its own foreground call, and to use a label without a trailing hyphen. Run `run-complete.sh evidence/D10P <label>` before recording any run. Start a task's run only after its ocr reviews, and its bug tasks' reviews, are clean; don't run ocr and the suite side by side.
- **ocr reviews.** Every Full task's implementation commit, and each of its bug-fix commits, gets an `ocr-review`; Light tasks get none. Record each with `ocr-record.sh` under `evidence/D10P/ocr/`.
  - **Only ocr's own Valid or Doubtful *correctness* findings become bug tasks.**
  - **A style-only finding goes to `evidence/D10P/tech-debt.md`**, not to a task, Valid or not.
  - A Wrong finding is dismissed with its reason, checked against the cited lines.
  - A reviewer's or subagent's own note is recorded in `structural.md`, never made a bug task.
- **Tech debt.** Style-only ocr findings and low critic defects go to `evidence/D10P/tech-debt.md`: source, kind and item, one row each. The list is reviewed with the user after the gate.
- **No "part 2".** Never send a task back for a second part on the strength of reviewer notes. A task is done when its planned cases pass, its removal grep prints nothing and ocr's correctness findings are fixed.
- **Follow-on IDs.**
  - **B** is a bug task, for correctness (`T10P.10-B1`).
  - **F** is a follow-on for maintainability (`T10P.10-F1`), including the gate's removals.
  - **D** (`T10P.10-D1`) is only for carrying out the user's answer to a pending decision.
- **Subagents.** General-purpose subagents run at medium effort. Don't resume an old subagent. Stop one that keeps resending its hand-back.
- **Git.** Never use bare `git stash`. Don't `git add evidence/D10P` as a whole; add the files you mean.
- **Refer to sections in words**, never with the section sign. List each task ID ("T10P.11, T10P.12, T10P.13"), never a range.
- **Asking.** Plain language first, then the context, the options with their tradeoffs, and a recommendation. One question per message; queue the rest (decision 113 as amended). Walk through a concrete Trade: what was bought, each session's Mark, what the screen shows today and what each option changes, in the app's own terms. Name code only after that. Show the question in full each time it is asked again (`implementing.md`, "Pending decisions").
- **After each task:** update the Progress row (`progress-sync.sh` once T10P.1 has mapped D10P; by hand before that) and section 7 of this note, commit, and start the next task.

### Running a whole deliverable

Stop all work and ask the user **only** when:
1. the session lock exists, or a location check in section 1 fails;
2. nothing unblocked remains while a pending decision waits;
3. a fresh critic or a browser can't be provided, or three critics at the gate still leave a FAIL or a high defect (a moderate defect left by the third critic is asked about, section 3, "The gate").

These are pending decisions, asked one at a time while any unblocked task keeps going (decision 113 as amended):
- the work needs a deviation from `specs/` or the frozen plan, or exposes an ambiguity: a breakdown passage the built code can't meet, a removal grep that can't print nothing within the task's scope, a request-count proof that can't keep its list, or any change to stored data, `src/persistence` or a `dump.json`;
- a screen change before T10P.19 other than Restore's repair line;
- a suite failure, critic defect or ocr bug-task fix can't be fixed without such a deviation, or a third ocr round on one task still leaves correctness findings;
- a known flaky case fails twice in a row;
- `acceptance-commands.sh` can't pass every command at the gate without a revision;
- the benchmark fails.

A pending decision parks only its own task: record it, carry on with every task it does not block.

Not pending decisions: a screen text no approved word covers, a text a task shortens under P137, and a style-only or low item sent to tech debt. Each is recorded and reported.

Everything else continues without the user. Make implementation-level decisions with the recommendation you would have offered, and record them. Reproduce and fix suite failures in fresh subagents. Log first-run passes.

### When the gate closes

1. Run the benchmark (section 3, "The gate").
2. Confirm that every command in the breakdown's section 7 passed (no matrix row changes status), and tag **`claude-opus-5.5-d10p`** locally.
3. Check D10's section of `plan/implementation-plan.md` for references to code this prefactor removed or renamed (the breakdown's section 8, "Later" row); a stale reference is a correction for the user to approve as a revision.
4. Write `evidence/D10P/final-report.md` as `implementing.md`, "Final report", says: tasks and commits, each task's fix rounds, flaky tests with the run they flaked in, decisions (answered and pending), critics with their cost, the benchmark's result, the tech debt list, new words awaiting approval, and every text shortened under P137.
5. Commit the final report. The prefactor is then **agent-done** (`implementing.md`, "Agent-done and user review").
6. Remove `.claude/session.lock`. Never push.

**User review follows**, and only the user can finish it: the pending decisions, the tech debt list, the new words and the main-session decisions recorded for review, asked one at a time.

The main session saves the reports itself (`implementing.md`, "Final report"). A subagent that drafts one returns it as text.

## 6. Out of scope

- **Spreads and anything D10 builds** (several Legs, `settlement[0]`, the Replay's single Instrument); interfaces are shaped for several Legs but built only for stock and single options.
- **Any screen change** beyond the four changes and Restore's repair line.
- **Stored data:** schema, stores, seeds, migrations, the backup format.
- **The tech debt items**, and a second browser port.
- **Editing `specs/` or the frozen plan** without an approved revision.
- **Pushing.**

## 7. Progress

### Notes for later tasks

- For every task: the removal greps in sections 3 and 4 were dry-run on the tree at drafting; a hit the breakdown assigns to a later task is expected until that task.
- From T10P.16: `grep -nE 'provisionalMeterOf|function meterOf' src/coordinators/trade-views/trade-views.ts` prints the `function meterOf` line while Q6 is open (`replayTrade` keeps its own `valueTrade` for the meter); an answer of (b) or (c) becomes T10P.16-D1.
- For the gate's critic: T10P.20's browser spec runs on D11's CONNECTED book, not the section's Long 100 @ $50.00 pair; T10P.21 found the Settlement Due panel shows from Friday's completion, not Saturday.

### Open questions

- Q6 (T10P.16), asked 2026-12-05: keep Trade Detail's second valuation of the Trade for the meter (recommended), have the Replay carry today's figures, or build the meter in `getTradeDetail` (`evidence/D10P/DECISIONS-PENDING.md`).
- Q7 (T10P.23), queued behind Q6: keep the agreed details no screen reads yet (audit rows 1 to 7: the Planned Leg's role, a Position's expiration, holds stock, the holdings' copy of the positions, a Mark's session, source and revision, a Provisional Price's time) (recommended), or remove them as T10P.23-F1 before the gate's full run. The gate waits on Q6 and Q7.
