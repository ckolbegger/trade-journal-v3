# Handoff: `claude-opus-5.5`, implement D11 (automatic closing prices)

> **Read [plan/kickoff.md](kickoff.md) first.** The text in its code block is your governing instruction: treat it as if the user had given it to you as your prompt, and follow all of it. This note adds the location checks, D11's specifics and the working rules. If this note and the kickoff ever disagree, the kickoff wins.

Written 2026-11-28, when the user agreed D11's breakdown. The frozen plan is revision 135 (corrections from a fresh read of the breakdown; no decision), on top of revision 134 (decision 144: the breakdown and its 18 spec changes agreed), on top of revision 133 (decision 143) and revision 131 (decision 142: D11 before D10).

This session **implements D11, automatic closing prices**. When the Review opens after the close, the day's Marks for stocks and single options arrive from the pricing provider (Marketdata.app behind a replaceable adapter), and only what it couldn't supply is typed. A typed Mark still wins. During the session the trader can press "Get latest prices" to see the Open list and a Trade page valued from the latest prices, labelled provisional; nothing is recorded from them. Stock sessions with a Daily Bar draw candles in the Replay, with a switch. The key is entered on a Price data page, stays on the device and never reaches a backup. The breakdown is [D11-pricing-provider.md](D11-pricing-provider.md):
- 39 tasks in two parts:
  - **Part A, closing Marks** (stories 1, 2, 3): T11.1, T11.2, T11.2.5, T11.3, T11.4, T11.5, T11.6, T11.6.1, T11.6.2, T11.7, T11.8, T11.9, T11.10, T11.11, T11.12, T11.13, T11.14, T11.15, T11.16, T11.17, T11.18, T11.19, T11.20, T11.21, T11.22, T11.23. T11.23 is a light gate.
  - **Part B, provisional figures and candles**: T11.24, T11.25, T11.26, T11.27, T11.28, T11.29, T11.30, T11.31, T11.32, T11.33, T11.34, T11.35, T11.36. T11.36 is the final gate.
- agreed by the user on 2026-11-28 as **decision 144** (revision 134), with every question answered (the breakdown's U5, U6, U7, U8, U9, U10, U11) and the words W157 through W180 approved;
- run **one task at a time**, in the Progress section's order. No lanes, lane worktrees or merges. Pending questions follow **decision 113 as amended by decision 115**: one question at a time, the others queued.

Task status lives in the breakdown's Progress section (section 14).

**Names.** Tasks are `T11.n` (and `T11.2.5`, `T11.6.1`, `T11.6.2`), integration cases `I11.n`, browser cases `B11.n`, critic flows `C11.n`. Evidence is under `evidence/D11/` (beside `provider-check.md`), browser tests under `e2e/d11/`, integration tests under `tests/integration/d11/`. `status.sh D11` works only after T11.1 maps D11.

Where things stand:
- **D9.5 closed**, tagged `claude-opus-5.5-d9.5` (`2069ab9d`). Its final report is `evidence/D95/final-report.md`.
- **No D11 code exists yet.** Since the D9.5 tag, outside plan, evidence and spec documents, only the D9.5 retrospective's tooling changed (listed in the location checks).
- **`specs/` already holds D11's rules** (revision 134): the Provisional Price, recovery's closing rule, the credential, AC-MARK-007 and the candles switch. The code still follows the earlier text until each task lands.

**Starting a session.** The user starts a session with one prompt: *"Read plan/D11-handoff.md and follow it."*
1. Take the session lock (`implementing.md`, "Start-of-deliverable reading").
2. Run the location checks in section 1.
3. Do the reading in section 2.
4. Print the run order (decision 113), then **start the next task at once** as soon as nothing blocks it. Don't stop to report that the reading is done.

Continue through both gates (T11.23, T11.36), the benchmark and the `claude-opus-5.5-d11` tag. Stop only for the conditions in section 5, "Running a whole deliverable".

## 1. Confirm the location before anything else

The repository hosts several independent implementations of the same spec, each in its own git worktree under `worktrees/`. This work belongs **only** to:

| | |
|---|---|
| Worktree path | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| Branch | `claude-opus-5.5` (every task commits here directly; D11 has no lanes) |
| Ports | `5175` is this implementation's assigned port; `4175` is the benchmark's, used only for the benchmark after the final gate. The Marketdata.app emulator takes a port the operating system assigns (the breakdown's A338), never a fixed one. Never serve on any other port. |
| Frozen plan | tag `claude-opus-5.5-plan-r135` (revision 135; decision 144 is the last decision) |
| Code D11 builds on | `claude-opus-5.5-d9.5` (`2069ab9d`) |

Run these checks. Each one must match:

| Command | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | `## claude-opus-5.5...origin/claude-opus-5.5`, possibly followed by `[ahead N]`. No uncommitted changes. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r135` at the first session. Afterwards, a later tag only for a revision approved in D11. |
| `git merge-base --is-ancestor claude-opus-5.5-plan-r135 HEAD && echo ok` | `ok` |
| `git rev-parse --short 'claude-opus-5.5-d9.5^{commit}'` | `2069ab9d` |
| `git diff --name-only claude-opus-5.5-d9.5 HEAD -- src e2e tests tools bench` | At the first session: `e2e/d95/card.spec.ts`, `e2e/d95/last-decisions.spec.ts`, `e2e/support/checks.spec.ts`, `e2e/support/checks.ts` only (the retrospective). Afterwards also D11's task commits. |
| `git diff --name-only claude-opus-5.5-d9.5 HEAD -- package.json .claude/scripts .claude/agents` | At the first session: `.claude/agents/ocr-review.md`, `.claude/agents/tdd-task.md`, `.claude/scripts/full-suite.sh`, `.claude/scripts/ocr-record.sh`, `.claude/scripts/ocr-record.test.sh`, `.claude/scripts/progress-sync.sh`, `.claude/scripts/progress-sync.test.sh` only. Afterwards also T11.1's script changes. |
| `git tag -l 'claude-opus-5.5-d11'` | Empty until the benchmark passes after the final gate. |
| `ls .claude/worktrees 2>/dev/null` | Empty, absent, or only this implementation's old lane worktrees. D11 creates none. |
| `git rev-parse --git-path hooks` | `.githooks` (the pre-commit typecheck and lint hook; the setup commands are at the top of `.githooks/pre-commit`) |
| `ocr llm test` | Prints `✓ Connection test successful`. If it fails on authentication, ask the user to run `ocr auth login`. If it reports the usage limit, wait as `.claude/agents/ocr-review.md` says. |
| `lsof -nP -iTCP:5175 -iTCP:4175 -iTCP:9341 -iTCP:9342 -sTCP:LISTEN` | Nothing listening. |
| `node --version` | `v26.x`, at or above `v26.12.0` (decision 43) |
| `npm ci && npx vitest run --project unit && npx vitest run tests/integration` | Every test passes. |

Once every check matches, record the exact Node version and the two test counts in `evidence/D11/provenance.md`.

**The Marketdata.app token** is `MARKETDATA_TOKEN` in `.env.local` (git-ignored). Don't open, print, log or copy `.env.local` or the token. Only T11.2.5's recording and T11.19's smoke test use the real key, and their scripts read it themselves, as `evidence/D11/provider-check.md`'s script does, masking it in everything they print or store. Every other test uses a canary string.

If any check fails, **stop and ask the user**:
- Don't edit files, create branches or `cd` into another worktree to fix things.
- Don't change the machine's Node installation, and don't proceed on another Node version.

**Never look at any other worktree** under `worktrees/`, or another implementation's branch. The implementations are being compared, and reading another one contaminates the comparison. This includes other sessions' scratch, task-output and Playwright directories, and processes you did not start.
- **Tags are shared** across worktrees, which is why every tag here carries the `claude-opus-5.5-` prefix. Push a tag only when asked, by name, never `--tags`.
- **Hooks.** The PreToolUse hooks in `.claude/settings.json`, `filter-test-output.sh` and `guard-shell-writes.sh`, behave as in D9.5. The guard blocks shell and inline-script writes to project files: change them with the Edit and Write tools.

## 2. Reading

Read [.claude/docs/implementing.md](../.claude/docs/implementing.md) first, all of it, including "Task levels", "Pending decisions" and "Agent-done and user review". Its "Running a swarm deliverable" section does not apply. Then, scoped (decision 45):

**The `specs/` baseline.** Read **`plan/spec-reading/D11.md`** as `implementing.md` says. It holds the core entries and the entries tagged D11: Market Data in full (with the new "Provisional prices", S265), Daily Review's contract, `open`, `save` and completion, Trade Analysis's `evaluate`, Trade Views' `browseTrades`, `getTradeDetail` and `replayTrade`, Restore's `applyPreparedRestore`, the UI contract's corrections, ADR 0007, the glossary's market observations, and the scenarios the breakdown's section 12 names (AC-MARK-007 is S266). Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D11/structural.md`.

**The frozen plan (scoped):**
- **`plan/D11-pricing-provider.md`**: sections 1, 2, 3, 4, 6, 8, 9, 10, 12, 13 and 14 in full at the start. From section 5 (behavioral tasks) and section 7 (integration and browser cases), read the current part before starting it, and each task's text again when briefing it. Section 11 records the answered questions. The appendix holds the lookup output the tasks' file lists come from.
- **`plan/D11-spec-changes.md`**: the 18 changes now in `specs/`, with the reasons and rejected options; read it once.
- **`plan/implementation-plan.md`:** everything except the `## D10` and `## D12` through `## D28` definition sections. That covers decisions 1 to 144, the rules and cumulative obligations (including "Benchmark once, at the end (decision 114, from D9)"), the definitions through D11, and the tech debt list. In D11's section, the breakdown holds where they differ.
- **`plan/acceptance-matrix.md`:** only the opening sections, and the rows the breakdown's section 12 names.
- **`evidence/D11/provider-check.md`**: what was verified on 2026-11-26, the Starter plan's limits, and the script T11.2.5 and T11.19 follow.
- **Earlier breakdowns, only the parts named:** `plan/D04-daily-review.md` (Manual Marks and the session policy: its section 1 decisions on Market Data); `plan/D09R2-review-marks-grid.md` (P156, P157, P160, P161: the grid and Save Marks); `plan/D09.5-daily-review-redesign.md` (the Marks step and the slip check: its section 1.2 rows on Marks); `plan/D08-backup-and-restore.md` (the backup sections and secrets exclusion: I8.3); `plan/D09-trade-replay.md` (the series and the Replay chart).
- **`plan/D07-approved-words.md`:** conventions C1 to C8.

`specs/` and the frozen plan are read-only. A deviation, or a question the specs and plan leave to the user, is a pending decision (decision 113 as amended): ask in an ordinary message, one question at a time, queue any other in `evidence/D11/DECISIONS-PENDING.md`, and pause only the tasks it blocks. An approved revision is committed and tagged `claude-opus-5.5-plan-r<n>`. The next revision is r137, the next decision 146 (decision 145, revision 136, moved T11.2.5 to at once), and the breakdown's numbering continues at P189, A348 and W181. Editing the Progress section alone is not a revision, nor is a word-only decision (decision 122; `implementing.md`, "Plan revisions and evidence").

## 3. D11 specifics

### Evidence

Under `evidence/D11/`, as the breakdown's section 13 lists. T11.1 maps `T11.n` in `status.sh`, `tdd.sh` and `full-suite.sh` (to `e2e/d11` and `tests/integration/d11`) and records the folders they chose. Create `tdd-log.md` before the first task.

### Run order and levels

The Progress order is the run order. Each task's level is in the task graph (decision 122):
- **Full:** T11.2, T11.4, T11.5, T11.6, T11.6.2, T11.7, T11.8, T11.9, T11.10, T11.11, T11.12, T11.13, T11.14, T11.16, T11.17, T11.24, T11.25, T11.28, T11.32.
- **Standard:** T11.3, T11.6.1, T11.15, T11.18, T11.20, T11.21, T11.22, T11.26, T11.27, T11.29, T11.30, T11.31, T11.33, T11.34, T11.35.
- **Light:** T11.1, T11.2.5, T11.19.
- **Gates:** T11.23 (light), T11.36 (full).

Raise a task's level when its commits touch a higher level's paths; never lower it.

### Rules

- **T11.2.5 is done** (decision 145, revision 136: recorded 2026-11-28 from completed sessions, timed fetches dropped). The text below is how it read before. **T11.2.5 waits for a trading day.** It runs after 16:30 ET on a trading day (the first is Monday 2026-11-30), before T11.3, and records the four provider points of A345. If a point differs from A329, A332 or A345, it is a pending decision before T11.3 starts; every task that does not depend on T11.3 goes on (for example T11.6, T11.6.1, T11.6.2, T11.7, T11.8, T11.9, T11.11, T11.12 and T11.14 need no provider).
- **Schema 8 is followed at once by T11.6.1 and T11.6.2.** `verify:capacity` and `verify:fixtures` both key on `SCHEMA_VERSION`, so T11.6 carries their known failure and nothing else runs between T11.6 and T11.6.2 (the breakdown's section 1.5, as D7S did).
- **Only a closing observation becomes a Mark** (spec item 3, A332): its session has completed and any time it carries is at or after the close. A typed Mark always wins (ADR 0011 binding, A337). A fetched Mark is not slip-checked (U8). An option's Mark is the provider's `mid`; no bid or no ask means no Mark (U7).
- **A Provisional Price is never recorded** (AC-MARK-007, U5, U6). It is fetched only when the trader presses "Get latest prices", held in memory, and dropped when the session completes. It values only the Open list and Open Trade Detail, labelled provisional; an Instrument without one keeps its latest Mark ("mark as of Nov 27"). Any design inside a task that would store it, bind it as evidence, record a Deviation from it, or show it in the Review, the Replay, Price History or a report is a defect.
- **The key** lives in its own `tj-credentials` database (A334), is never returned by the facade, never in a backup, diagnostics or log, and is deleted before a Restore's replacement transaction. Tests use a canary; the secrets-exclusion check greps every backup for it.
- **Screen words name no provider** ("pricing provider"). Only the Price data page's provider choice shows an adapter's display name, from its descriptor.
- **The UI calculates nothing (ADR 0001).** The provisional valuation is `valueTrade`'s `provisional` option in the coordinators (A346); Trade Analysis's code is not changed.
- **Request counts (R1, R4).** `open` gains only recovery's reads (P182's three steps); `browseTrades` and `getTradeDetail` gain no stored read. A proof that can't keep its list is a pending decision.
- **`verify:fixtures` runs in every task's checks stage** (decision 112). Older fixtures' expected views change only where a Mark's `source` shape changes, with each diff recorded.
- **Phone and desktop.** Every UI task is proven at 1280 and at a real 375-wide viewport, with the same information, fields and actions at both.
- **Words.** W157 through W180 are approved (the breakdown's section 1.7). A price is a **Mark**, never a "close"; the end of a session is "the close". Err toward too concise. A given figure appears once on a screen. Keep the phrases Trade Detail and the Replay already use.
  - **Words no row covers** are not a stop: use the wording you would have recommended, and record each phrase in `evidence/D11/new-words.md` with the task, the screen and the nearest approved row.
  - **The wording rule (P137), into the brief of every task that puts words on screen, pasted word for word:**
    > Each task that puts words on screen judges whether they should be shorter, and shortens them when it thinks so. The user has approved this in advance. What a task may do: use fewer words for the same meaning; drop a label from the chart; move part of a sentence to the readout, the hover or the session cards. What it may not do: lengthen anything; change a figure or how it is worked out; take a figure off the page altogether (each stays in the readout or the session cards); or change what a planned case tests. When a planned case quotes words that are shortened, the case's quoted words change to match and nothing else in the case does. Every change is recorded with its before and after in `evidence/D09/words-changed.md`, by task, and listed in the stage's final report. Section 1.6 keeps the approved wording as the starting point.

    For D11 the record is `evidence/D11/words-changed.md` and the approved wording is the breakdown's section 1.7 (the pasted rule's "Section 1.6" is D9's numbering).

### The gates

At T11.23 (light) and T11.36 (full), as the breakdown's sections 6 and 8 say: the unused-code audit, then the complete cumulative run with the full browser tier, then a fresh browser critic on the gate's flows (Part A's C11.1, C11.2, C11.3, C11.4 at T11.23; Part B's C11.5, C11.6 at T11.36). The final gate also runs `acceptance-commands.sh`. The critic gets the brief `implementing.md` gives, by file, never retyped. Copy its cost (tokens, tool calls, time) to `structural.md`'s critic table.

**Critic rules.**
- **High and moderate defects are fixed.** Each is first reproduced by a failing test, then fixed as a bug task (`T11.23-B<n>`, `T11.36-B<n>`) in a fresh `tdd-task`. After the last fix, one full run.
- **Low defects go to `evidence/D11/tech-debt.md`**, not to tasks. A critic that finds only low defects closes the gate.
- A fresh critic repeats every flow of that gate whenever any high or moderate defect was found.
- At most three critics a gate. If the third still leaves a moderate defect, ask the user. A high defect or a FAIL always stops the run.

**The benchmark** (decision 114). After the final gate closes, with no development work left, run it once, alone, on port 4175, in this worktree, by that rule's steps, on T11.33's regenerated dataset. A failure is a pending decision, never a fix made unasked.

## 4. What is in place

- **Market Data:** `src/modules/market-data/market-data.ts` (`recover` returning `NotConfigured`, `OverrideManualValuation` returning `VariantNotInstalled`, `SessionNotCompleted` for an early Manual Mark, `MarketDataReadSession`), its records (`ObservationRecord`, `MarkRevision`).
- **The session policy:** `src/domain/session-policy/rules.ts` (`BUFFER_MINUTES = 30`).
- **The Review:** `src/coordinators/daily-review/daily-review.ts` (`assemble`, `eligibleTrades`, `reviewFrames`, `saveReviewMarks`); `recover` is wired only into the facade (`src/app/compose.ts`).
- **Valuation:** `src/coordinators/valuation/value-trade.ts` (`valueTrade`), shared by the Review and Trade Views (`src/coordinators/trade-views/trade-views.ts`).
- **The slip check:** `src/domain/mark-slip/mark-slip.ts`.
- **The Replay and Price History:** `src/coordinators/replay/`, `src/ui/cockpit/replay/`, `src/ui/cockpit/drawers/price-history*.ts(x)` (the cell's hover text is `provenance`), `src/ui/cockpit/session-grid.tsx`.
- **Persistence and backup:** `src/persistence/schema.ts` (`SCHEMA_VERSION = 7`, `ROOT_VERSION = 1`), the migration chain, `src/backup/` and `src/coordinators/workspace/backup.ts` (`SECTION_OF_STORE`).
- **Capabilities:** `src/coordinators/workspace/capabilities.ts`, `src/app/routes.ts`.
- **Browser support to reuse:** `e2e/support/checks.ts`, `e2e/d4/support.ts`, `e2e/d9r2/support.ts`, `e2e/d95/` helpers.

The breakdown's lookups (section 1.6 and the appendix) give each task's files and line numbers as of drafting; a task confirms them before it edits.

## 5. Working rules

- **Commits.**
  - Commit each finished task locally.
  - The main session's commits end with the Co-Authored-By line the session's system reminder gives.
  - Subagent briefs say "ending with the trailer your agent instructions specify".
  - **Never push** unless the user asks.
- **Who edits what.** The main session edits only plan, evidence and handoff documents, and runs T11.2.5's recording. Every task, bug task and code change goes to a fresh `tdd-task`, working on `claude-opus-5.5` in this worktree, without `isolation`.
- **Runs (decision 122's levels, one task at a time).** After a Full task, one complete cumulative run with `browser-auto <base>`, where `<base>` is the commit in the task's Progress row; after a Standard task, the same run with `browser-task`; after a Light task, none. A Standard or Full task's subagent also runs the `e2e/` specs that use the screens it changed (decision 143). The full tier before every critic. Tell the runner to check ports 9341, 9342 and 5175 inside the lock, to send exactly one report only when complete, to run each stage in its own foreground call, and to use a label without a trailing hyphen. Run `run-complete.sh evidence/D11 <label>` before recording any run. Start a task's run only after its ocr reviews, and its bug tasks' reviews, are clean; don't run ocr and the suite side by side.
- **ocr reviews.** Every Full and Standard task's implementation commit, and each of its bug-fix commits, gets an `ocr-review`; Light tasks get none. Record each with `ocr-record.sh` under `evidence/D11/ocr/`.
  - **Only ocr's own Valid or Doubtful *correctness* findings become bug tasks.**
  - **A style-only finding goes to `evidence/D11/tech-debt.md`**, not to a task, Valid or not.
  - A Wrong finding is dismissed with its reason, checked against the cited lines.
  - A reviewer's or subagent's own note is recorded in `structural.md`, never made a bug task.
- **Tech debt.** Style-only ocr findings and low critic defects go to `evidence/D11/tech-debt.md`: source, kind and item, one row each. The list is reviewed with the user after the final gate.
- **No "part 2".** Never send a task back for a second part on the strength of reviewer notes. A task is done when its planned cases pass and ocr's correctness findings are fixed.
- **Follow-on IDs.**
  - **B** is a bug task, for correctness (`T11.10-B1`).
  - **F** is a follow-on for maintainability (`T11.10-F1`).
  - **D** (`T11.10-D1`) is only for carrying out the user's answer to a pending decision.
- **Subagents.** General-purpose subagents run at medium effort. Don't resume an old subagent. Stop one that keeps resending its hand-back.
- **Git.** Never use bare `git stash`. Don't `git add evidence/D11` as a whole; add the files you mean.
- **Refer to sections in words**, never with the section sign. List each task ID ("T11.11, T11.12, T11.13"), never a range.
- **Asking.** Plain language first, then the context, the options with their tradeoffs, and a recommendation. One question per message; queue the rest (decision 113 as amended). Write each question as the trader meets it: what the screen does today, then what each option changes on screen, in the app's own terms. Name code only after that. Show the question in full each time it is asked again (`implementing.md`, "Pending decisions").
- **After each task:** update the Progress row (`progress-sync.sh`) and section 7 of this note, commit, and start the next task.

### Running a whole deliverable

Stop all work and ask the user **only** when:
1. the session lock exists, or a location check in section 1 fails;
2. nothing unblocked remains while a pending decision waits;
3. a fresh critic or a browser can't be provided, or three critics at a gate still leave a FAIL or a high defect (a moderate defect left by the third critic is asked about, section 3, "The gates").

These are pending decisions, asked one at a time while any unblocked task keeps going (decision 113 as amended):
- the work needs a deviation from `specs/` or the frozen plan, or exposes an ambiguity: a breakdown passage the built code can't meet, a request-count proof that can't keep its list, or a stored shape beyond the breakdown's schema 8;
- T11.2.5 finds the provider behaving otherwise than A329, A332 or A345;
- a suite failure, critic defect or ocr bug-task fix can't be fixed without such a deviation, or a third ocr round on one task still leaves correctness findings;
- a known flaky case fails twice in a row;
- `acceptance-commands.sh` can't pass every command at the final gate without a revision;
- the benchmark fails.

A pending decision parks only its own task: record it, carry on with every task it does not block.

Not pending decisions: a screen text no approved word covers, a text a task shortens under P137, and a style-only or low item sent to tech debt. Each is recorded and reported.

Everything else continues without the user. Make implementation-level decisions with the recommendation you would have offered, and record them. Reproduce and fix suite failures in fresh subagents. Log first-run passes.

### When the final gate closes

1. Run the benchmark (section 3, "The gates").
2. Mark the breakdown's section 12 rows covered where the deliverable completes every task they list, and tag **`claude-opus-5.5-d11`** locally.
3. Write `evidence/D11/final-report.md` as `implementing.md`, "Final report", says: tasks and commits, each task's fix rounds, flaky tests with the run they flaked in, decisions (answered and pending), critics with their cost, the benchmark's result, the tech debt list, new words awaiting approval, and every text shortened under P137.
4. Commit the final report. D11 is then **agent-done** (`implementing.md`, "Agent-done and user review").
5. Remove `.claude/session.lock`. Never push.

**User review follows**, and only the user can finish it: the pending decisions, the tech debt list, the new words and the main-session decisions recorded for review, asked one at a time.

The main session saves the reports itself (`implementing.md`, "Final report"). A subagent that drafts one returns it as text.

## 6. Out of scope

- **Spreads** (D10; its legs get fetched Marks from its start), **Stop Discipline from Daily Bars** (D12), **correcting an earlier Mark with its effect shown** (D19), **the Settings page** (D23; the candles switch is not remembered until then).
- **Provisional figures anywhere but the Open list and the Trade page**, and any timer refresh.
- **A second adapter** and a server-side proxy (decision 15).
- **The tech debt items**, and a second browser port.
- **Editing `specs/` or the frozen plan** without an approved revision.
- **Pushing.**

## 7. D11 progress

### Notes for later tasks

- For T11.20: `verify:capabilities` fails on the two undeclared configure operations from T11.8 on; `tools/compose-plain-node.test.ts` pins those lines and must change to empty output with exit 0. `createApplication` takes `pricingAdapters` (T11.8-B1); only `src/main.tsx` imports the registry.
- For T11.24: `ProviderDescriptor.bounds.maxInstrumentsPerLatestRequest` (Marketdata.app 100, an assumption: the docs state no bulk limit) bounds a Latest stock request; the conformance suite (`tests/conformance/`) checks it, and a new adapter folder needs a `conformance.fixture.ts` (T11.5, T11.5-B2).
- For T11.10, T11.24: the Marketdata.app adapter (T11.4) runs requests one at a time; a 429, 401 or 403 stops the whole fetch with one diagnostic and no `Partial`; `maxSessionsPerRequest` is 60 calendar days; a stock's latest price is `last`; the bulk stock latest request is one request, not split.
- For T11.8: `ProviderConfigRevision { revisionId, revisionNumber, providerId, enabled, savedAt }` with key path `revisionId` is T11.6's assumed shape of the `providerConfig` store (`src/modules/market-data/records.ts`); adjust it if the configuration needs more (no secret ever).
- For T11.12, T11.18: T11.6 left `MarkEntry.tsx`'s `sourceWords` printing the raw `ProviderId` for a provider Mark, and `ReplayMarkResolution.source` as a `string`; replace both with the shaped source and provider-neutral words (W167).
- For T11.14: the restore parser already accepts provider sources and the new intentions (T11.6-B1); `export-layout.ts` row 8 omits `providerConfig`; the A7 restore previews in `restore.test.ts` and the `d8` prepare, blocked and `restore-apply` cases still use `backup-v7` (now a 7-to-8 Restore); add `backup-v8` equivalents where they belong. `e2e/d8/support.ts`'s `FIXTURE_BACKUP` still points at `backup-v7`.
- For T11.32: the from-scratch fixture freezer no longer runs (its Sell is refused for a missing Plan Departure Reason); T11.6.2 froze `workspace-v8` by migrating `workspace-v7` (`tools/fixtures/freeze-migrated.ts`).
- For T11.33: `bench-generator.ts` emits `bars: []` and `effectiveBarId: null` with no version bump.
- For T11.24: the recorded shapes are in `evidence/D11/provider-check.md`, "Recording of 2026-11-28": candles' `t` is the trading date's New York midnight; a ranged option request gives one row a session stamped at the close (13:00 on an early close); no bid is bid 0 with mid = ask / 2 (treat as no quote, U7; the user confirmed 2026-11-28, DECISIONS-PENDING Q2); 404 `no_data` carries `nextTime` and `prevTime`; the bulk stock quote's `last` and `mid` differ outside the session.
- For T11.20, T11.24: an adapter folder's `index.ts` exports `ProviderAdapterModule` (`{descriptor, create(options)}`, `src/modules/market-data/provider/port.ts`); the registry's `createAdapter` returns only `descriptor` and `fetchClosingObservations`. The lint rule `pricing-adapter/no-dynamic-import` and `no-restricted-imports` keep other folders from importing an adapter folder (T11.2, T11.2-B1, T11.2-B2).
- For T11.9, T11.10, T11.24: `tdd.sh` filters on the test name from "should", and a colon in the name breaks `-t` filtering (T11.2-B1's note).

### Open questions

- For the final report: T11.2.5 found that a contract with no bid comes back with bid 0 and a mid of half the ask; under U7 the adapter (T11.4) treats a bid or ask of 0 as none and saves no Mark (decision 145, "Found").
