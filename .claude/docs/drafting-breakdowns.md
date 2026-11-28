# Drafting a deliverable's breakdown

- Read `specs/` in full. The scoped reading lists (plan decision 45) are for implementing, not drafting.
- Retag the deliverable's sections in `plan/spec-map.md`, then regenerate the reading lists with `.claude/scripts/spec-reading-lists.py`.
- Until tech debt item 10 is resolved, add no previous-release harness task, no upgrade case from the previous release and no critic update flow, and no gate runs `npm run test:e2e:release-history` (decision 76, replacing decision 71's P56 rule). The `@release-history` cases run at RC, before the first release for real use.
- Build each list of affected code by lookup, never from memory, and put the lookup's output in the breakdown (D7 prefactor retro, finding 2):
  - **Texts:** for every text the deliverable changes, grep `e2e/`, `tests/` and `src/**/*.test.*` for the old string. The list of changing expectations is that grep's output.
  - **Shapes:** for every derived shape that changes, grep `tests/fixtures/` and the `verify:*` tools for its fields.
  - **Checks:** for every new check, run a throwaway version on the current tree, and list each hit with what happens to it.
  - **Reads** (D9 stage C retro): for every change to what an operation reads, grep the tests that pin its request lists (`countRequests` in `tests/integration/*/query-count.test.ts`, `review-query-count.test.ts` and unit tests). List each with the change it gets, or say it stays.
  - **Names** (D8 retro, finding 5): for every command, script or exported name a task renames or repurposes, `grep -rn '<old name>'` over `tools`, `src`, `e2e`, `tests` and `.claude`. The task's file list holds every hit, or says why the hit stays.
- A planned check on source code is a `no-restricted-syntax` rule in an ESLint config, as `eslint.deps.config.js` and `eslint.wording.config.js` do, never a new scanner under `tools/` (D7 prefactor retro, finding 1).
- **Acceptance commands** (D7 retro, finding 3): each acceptance row's command names a test file that the breakdown's integration or browser section plans to create, by the name that section gives it. The structural rows of the integration-suite and browser-suite tasks include `.claude/scripts/acceptance-commands.sh <breakdown>` in their verification. It must exit 0 for the rows those tasks cover, since that's when the files get their names.
- Give each task a level, Full, Standard or Light, in the task graph (decision 122; `.claude/docs/implementing.md`, "Task levels").
- **Unused-code audit** (D9.5 retro, Q3): every gate task, each part's gate or the one gate of a deliverable with no parts, starts with the unused-code audit (`.claude/docs/implementing.md`, "Unused-code audit"), before its full run and critic. Name it first in the gate task's steps.
- End the breakdown with a "Progress" section (decision 100), as in the D7 breakdown's section 11. It has one row per task in run order, each marked "Not started", with an empty Commits column. Follow-up tasks added during implementation get rows of their own under their parent (`.claude/docs/implementing.md`, "After each task", step 5).
- List each task's `it should` cases in an order where every case introduces behavior the earlier cases do not already require, so each one can go red on its own and first-run passes needing a mutation check stay rare.
- **Screen states** (D9.5 retro, Q2 and Q2a): check every screen task against each state below. Its planned cases cover each state that applies, or the task says in one line why it doesn't apply. `tdd-task` writes only the planned cases, so a state left out here is never tested.
  - A save still in progress: the controls hold still and nothing is sent twice.
  - A read-only Workspace: nothing offers to save.
  - A failed re-read after a save.
  - After a closing sale: a sold-out card keeps no open-position figure.
  - The hour before the close and the hour after it.

  Each screen task's browser case also calls the shared checks in `e2e/support/checks.ts`: `expectFocusOnNamed` after each press it makes, and `expectSignedFiguresWhole` at 320 wide wherever the screen shows a signed figure.
- **A source for every figure** (D9.5 retro, Q4): each figure a screen task shows names the field that supplies it, as the operation and its result field (such as `DailyReview.open`, `walkedTrades[].pnl`). A figure with no field yet gets a planned task that adds it, before the screen task, so it never becomes a question during the run.
- **Size check** (D7 retro, finding 8): once the task graph is drafted, propose a split to the user when the breakdown has any of these:
  - more than 25 tasks;
  - a schema change that reaches every layer (domain, persistence, coordinators and UI);
  - five or more open questions left for the user at drafting.

  Propose the split at a seam where the in-between state is coherent, as D7 would have split at expiration (contracts while open, then expiration and settlement). Name what the first part leaves unfinished and why that is acceptable before a release for real use. The first part takes a light gate: the cumulative suites and a browser critic, with no benchmark, capacity or fixture-freeze tasks. The full structural tail runs once, at the end. If the user keeps one breakdown, add a checkpoint critic after the UI tasks, before the structural tail.
