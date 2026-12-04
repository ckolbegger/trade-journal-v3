# The D10 prefactor: handoff for a drafting session

Written 2026-12-04, after the design session with the user (plan decision 147, revision 140, tag `claude-opus-5.5-plan-r140`). The D10 prefactor deepens Trade Analysis and then Valuation before D10's multi-leg Strategies. It starts from D11's tag, `claude-opus-5.5-d11` (`acc25e5c`). The design is settled in [D10-prefactor-design.md](D10-prefactor-design.md); its spec text is agreed and made ([D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md)). What remains is the breakdown.

**Starting a session.** The user starts a session with one prompt: *"Read plan/D10-prefactor-drafting-handoff.md and follow it."* Run the location checks in section 2, do the reading in section 3, then start drafting (section 6) without stopping to report that the reading is done.

## 1. Your goal, and where you stop

**Draft the D10 prefactor's breakdown; don't implement it.** Your work ends with a **proposal to the user**: a draft breakdown and a short report. Don't change product code or tests, don't dispatch `tdd-task` subagents, and don't push.

Deliver:
1. **`plan/D10-prefactor-trade-analysis-and-valuation.md`**, a draft breakdown written to `.claude/docs/drafting-breakdowns.md` in the shape of [D07S-prefactor-mark-to-market-valuation.md](D07S-prefactor-mark-to-market-valuation.md), marked **"Draft, not agreed"** in its status line.
2. **A report to the user** in your final message (section 7).
3. **One local commit** holding the draft, subject starting `plan(D10P):`. It is not a plan revision: don't tag it, and don't touch the freeze record or `plan/revisions.md`.

Once the user agrees the proposal, possibly after changes, record it as **plan revision 141** with **decision 148** (more decisions if needed; check that both numbers are still the next free ones), as decision 101 (revision 72) recorded the D7S prefactor. Then:
- update the freeze record and `plan/revisions.md`;
- point the summary table's "D10 prefactor" row at the breakdown;
- write `plan/D10-prefactor-handoff.md` for the implementing session, from `.claude/docs/implementing.md`, "Writing the next deliverable's handoff";
- commit, and tag `claude-opus-5.5-plan-r141`.

Push only when the user asks; push a tag by name, never with `--tags`.

## 2. Confirm the location before anything else

| Check | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | No uncommitted changes. The branch may be ahead of `origin`. |
| `git rev-parse --short 'claude-opus-5.5-d11^{commit}'` | `acc25e5c` |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r140` |
| `git diff --stat claude-opus-5.5-d11 -- src tests e2e tools` | Empty: no code has changed since D11, so the design record's line numbers hold. |

If any check fails, stop and ask the user.

**Never look at any other worktree** under `worktrees/`, or another implementation's branch. Drafting needs no server; if one is ever needed, port 5175 only (the benchmark alone uses 4175). Never open `.env.local`. Never use bare `git stash`. Commit locally; never push unless asked.

## 3. Read first

Keep the main context lean: subagents (`general-purpose`, effort "medium") read the code and run the lookups, and return short results.

1. `CLAUDE.md`, which loads automatically, and **`.claude/docs/drafting-breakdowns.md`**. Follow it in full: all of `specs/`, the spec-map retag, the lookups put into the breakdown, task levels, the unused-code audit first in the gate, the screen states, a source for every figure, the Progress section and the size check.
2. **[D10-prefactor-design.md](D10-prefactor-design.md), all of it.** Sections 1 to 7 are the settled design; section 8 holds the inventories ("Leg reads", 76 rows; "Frame choice"), taken at `acc25e5c`. They are where the lookups start; rerun each as the guide asks.
3. **[D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md)**: the 12 spec changes made with decision 147 (item 4.1 dropped).
4. **[D10-prefactor-design-handoff.md](D10-prefactor-design-handoff.md)**, section 5 (the three candidates of the architecture review), for background only.
5. **[D07S-prefactor-mark-to-market-valuation.md](D07S-prefactor-mark-to-market-valuation.md)**: the format to follow, and its structural verifications (a grep that prints nothing, the query-count proofs, the fixture views, the lint rule with a planted violation, the latency harness, the trimmed cases listed against their covering ones). [D07SP-handoff.md](D07SP-handoff.md) shows how its scoped reading was named.
6. **`plan/implementation-plan.md`:** the rules and cumulative obligations; decisions 69 (the glossary rule), 78 (snapshot regeneration), 100, 101, 113, 114 (the benchmark), 122 (task levels), 142, 143, 144 and 147; D10's section.
7. **[D11-pricing-provider.md](D11-pricing-provider.md)**: A346, A347, T11.25 and T11.36, with T11.36-D11 and the bugs T11.25-B1, T11.36-B2, T11.36-B3, T11.36-B5 and T11.36-B6: what the Valuation deepening and the four changes on screen touch.
8. **`.claude/docs/implementing.md`**: "Task levels", "Unused-code audit" and "Benchmark", so the breakdown fits how it will be run.
9. The code, by subagent: `src/domain/trade-analysis/` (`derive.ts`, `evaluate.ts`), `src/coordinators/valuation/` (`value-trade.ts`, `meter.ts`), `src/coordinators/trade-views/trade-views.ts`, `src/coordinators/daily-review/daily-review.ts`, `replay-series.ts`, and the UI props the design record names.

Don't read D10's full spec reading list (`plan/spec-reading/D10.md`) for D10 itself; D10's breakdown comes later.

## 4. Already decided by the user

Don't ask these again. The design record has each answer, its worked example and what was rejected.

- **The design, Q1 to Q27** (design record, sections 1 to 7): two linked lists on `derive`'s result; expirations by lifecycle, one answer, the nearest; per-Instrument answers and "holds a stock / an option position"; the views pass `derive`'s answer through; `derive` builds the Trade Summary; decision 78's rule for tests that read a removed field; the name-based lint rule and its scope; one observation per required Instrument, a Provisional Price as its own kind, each Instrument's price and source reported; `current` and `marks` from `valueTrade`; the meter, the attention inputs and the Change built once in Valuation.
- **Four changes on screen**, each its own task after the deepening (group 4): the since line while provisional and every Change from the session just before (Q1, Q19); the Open list ordered by the valuation it shows (Q2); a meter on Trade Detail while settlement is due (Q17); the expiration session's reading held on Trade Detail, the Open list and the Daily Review card until the settlement is recorded (Q18, Q25).
- **Kept as D11 left it:** from a session's completion (30 minutes after the close) until its Marks are saved, the figures show "Mark missing" (design record, section 6).
- **Order and levels** (section 7, Q23): Trade Analysis's holdings, then `evaluate`, then Valuation, then the four changes, then the gate. **Group 3 changes nothing on screen**: each of today's differences stays where it is until its group 4 task, which moves it into Valuation with the settled rule and deletes the old code.
- **Replace, don't layer** (section 7.1, the user's requirement with Q23): each task removes the code it replaces and its unit tests in the same task, lists each removed case against the case that covers it, and proves its removals with a grep that prints nothing. **This overrides the unused-code audit's rule** that older code goes to `tech-debt.md`: anything the audit finds that this prefactor made unused is removed by a follow-on task (Full, deletions only, with its tests) before the gate's full run. Only code already unused at `claude-opus-5.5-d11` goes to tech debt.
- **The gate** (Q24): the unused-code audit, the full tier, then a **browser critic**, briefed on the four changes with the times they depend on (during the session, after the completion, the day after expiration, once the settlement is recorded), and asked to confirm groups 1, 2 and 3 left every other screen as it was. Then the benchmark, against D11's.
- **The split seam**, if the graph passes 25 tasks: between groups 2 and 3 (Trade Analysis deepened, Valuation not yet, nothing changed on screen).
- **Standing rules:** a price is a Mark, never a "close" ("the close" is the session's end); err toward too concise on screen; list each task ID, never a range ("B5, B6, B7"); refer to sections in words, never with the section sign; `-D<n>` only for carrying out a user's decision; commit, never push.

## 5. What the breakdown has to work out

1. **Names.** Tasks `T10P.n`, evidence under `evidence/D10P/`, tests under `tests/integration/d10p/` and `e2e/d10p/`. Check that `.claude/scripts/` (status, ocr-record, full-suite, acceptance-commands) parse these names, as D9.5 had to (its P163). Decide how the implementing session's scoped spec reading is named (the reading-list script reads a tag as a number after "D"), following the D7S prefactor's precedent.
2. **The lookups** (the guide's five kinds), each output put into the breakdown:
   - **Texts:** the strings group 4 changes (the since line's cases, the held meter's "at expiration, Fri Nov 20", the Open list's "In the Review's order" while provisional).
   - **Shapes:** every view field removed or renamed (design record, sections 3.6, 4.2 and 5.4) against `tests/fixtures/` and the `verify:*` tools; the integration files and lines section 3.8 lists.
   - **Checks:** a throwaway version of the lint rule (section 3.9) on the current tree, each hit with its task.
   - **Reads:** the read the held expiration reading adds on the Open list and in the Review (Q18, Q25) against every pinned request list (`d7/query-count`, `d7/open-list-query-count`, `d8p/replay-query-count`, `d9/query-count`, `review-query-count`); and confirm the Valuation deepening adds none.
   - **Names:** every export, type and file section 7.1 removes.
3. **Assign each removal** in section 7.1's list to the task that replaces it, with its grep.
4. **Two items left to the breakdown:** the words that replace "In the Review's order" while the Open list is provisional; the exact read for the held expiration reading and its count. New words go to one approval batch, each with its nearest approved row.
5. **Group 4's cases** against the guide's screen states, above all the hour before and after the close: Provisional Prices during the session, discarded at the completion, the session's Marks once saved; the day after expiration; a missing Mark in the session before.
6. **A source for every figure** each group 4 task shows (operation and result field).
7. **Amendment notes** on the earlier plan items the prefactor changes: D11's A347 (the Open list's order) and T11.36-D11 (the provisional Change, moved into Valuation); the meter's three builds (D9 and D11); decision 48's Trade Summary built by `derive`; any D7S prefactor assumption about Valuation's result shape.
8. **Acceptance:** no scenario changes status; AC-PERF-001 is re-proven by the benchmark. Say which acceptance rows' commands the prefactor runs.
9. **The size check and split** (section 4 above).

## 6. Drafting

1. Draft in the D7S prefactor's shape: decisions and assumptions (what changes and what stays), the lookups, the task graph with levels and blocking, behavioral tasks with their `it should` cases, structural tasks with exact verification and expected results, the gate, tests (unchanged suites, new files), browser-critic flows, open questions, evidence recording, and Progress.
2. **For each task, give its level** (decision 122) and say what it removes (section 7.1).
3. **Questions for the user:** ask them one at a time, with plain words first, then a concrete Trade spelled out step by step (what was bought, each session's Mark, what the screen shows), the options with their tradeoffs and a recommendation. Put the question last in the message. Record each question and its answer in the breakdown before asking the next.

## 7. Your report

Lead with what the prefactor gives the trader (the four changes on screen, in the trader's words) and what it gives D10. Then give:
- the number of tasks by group, with their levels;
- the removals and their tasks, in brief;
- the read count change, if any;
- the new words for approval;
- the questions still open;
- the commit hash.

Keep it short; the breakdown holds the detail.
