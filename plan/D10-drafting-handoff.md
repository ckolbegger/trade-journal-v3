# D10, multi-leg option Strategies: handoff for drafting its breakdown

Written 2026-12-06 at the user's request, at `f2512882` on `claude-opus-5.5`. The D10 prefactor is done and reviewed by the user (tag `claude-opus-5.5-d10p` at `35c720db`; the review's outcomes are in `evidence/D10P/user-review.md`). The full suite now runs in one call (decision 155). What is left before D10's implementing run is its breakdown. It is drafted in a fresh session.

**Starting a session.** The user starts with one prompt: *"Read plan/D10-drafting-handoff.md and follow it."* Run the checks in section 2, do the reading in section 3, then start drafting without stopping to report that the reading is done.

## 1. Your goal, and where you stop

**Plan D10; don't implement it.** Your work ends with a proposal to the user. Don't change product code or tests, don't dispatch `tdd-task` subagents, and don't push. Don't edit `specs/` until the user has agreed the exact text of each spec change (section 5).

Deliver:
1. **`plan/D10-multi-leg-strategies.md`**, a draft breakdown written to `.claude/docs/drafting-breakdowns.md`, marked **"Draft, not agreed"** in its status line. Use `plan/D10-prefactor-trade-analysis-and-valuation.md` and `plan/D11-pricing-provider.md` as the format. Write it to disk section by section as you go, so a long session loses nothing.
2. **`plan/D10-spec-changes.md`**, only if the full read finds that D10's rules need spec changes: each change as exact text, for the user to agree, in the form of `plan/D11-spec-changes.md`.
3. **A report to the user** in your final message (section 8).
4. **One local commit** holding the draft, any spec changes proposal, the spec-map retag and the regenerated reading lists. It is not a plan revision: no tag, and the freeze record and `plan/revisions.md` stay untouched.

## 2. Confirm the location before anything else

| Check | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | No uncommitted changes. The branch may be ahead of `origin`. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r148` |
| `git log --oneline -2` | This handoff's commit (subject starts `plan(D10):`), then `f2512882`. |
| `git worktree list` | Only the checkouts under `worktrees/` and the main repository; nothing under `.claude/worktrees/`. |

If a check fails, stop and ask the user.

Never look at another worktree or another implementation's branch. Serve only on the assigned port, 5175; never invent one (4175 is the benchmark's alone). Never open `.env.local`. Commit locally; never push unless asked. When pushing tags, push each by name, never `--tags`.

## 3. Read first

1. `CLAUDE.md` (loads automatically) and **`.claude/docs/drafting-breakdowns.md`**. Follow it in full: all of `specs/`, the spec-map retag, the lookups put into the breakdown, task levels, the screen-state checklist and the shared checks, a source field for every figure a screen shows, the unused-code audit at each gate, the Progress section and the size check.
2. **`plan/implementation-plan.md`**: the section "D10 — Multi-leg option Strategies" in full (stories, capability set, the acceptance lines, "Touched by decision 124", "To do in D10" and "Left to D10 by the D10 prefactor"); decisions 48, 89, 124 (its "Later deliverables this touches" table in the D9.5 section), 142, 147 to 155; the rules and cumulative obligations at the top; the acceptance lines D10 owns (AC-POS-002, AC-POS-005, AC-PLAN-001, AC-PLAN-002, AC-CALC-002, AC-CALC-003, AC-CALC-004).
3. **The D10 prefactor:** `plan/D10-prefactor-design.md` (what it gives D10, and section 8's inventory, including the eight `settlement[0]` sites and the single Instrument in the Replay, charts and measures that it leaves to D10), `plan/D10-prefactor-trade-analysis-and-valuation.md` (the breakdown, its section 9 and A369 to A374), `evidence/D10P/final-report.md` (section 4's rulings marked "for D10" or "D10 or D20") and `evidence/D10P/user-review.md`.
4. **`specs/`, in full** (the drafting doc requires it); D10's rules live mostly in `specs/design/trade-analysis.md`, `trade-record.md`, `trade-workflows.md`, `trade-views-and-reporting.md`, `reference-catalog.md`, `market-data.md`, `ui-contract.md`, the glossary and the ADRs. `plan/spec-reading/D10.md` lists D10's tagged sections today (153 entries); retag after the read.
5. **Earlier breakdowns D10 builds on:** `plan/D02-ui-alignment.md` (section 2a, the Trade Summary's `Structure` and `Legs` variants), `plan/D07S-option-price-stops-and-targets.md` (single-leg structure-value conditions, decision 89), `plan/D09-trade-replay.md`, `plan/D09.5-daily-review-redesign.md` (the Plan check, "Now", the Marks grid and expiration choices for single options), `plan/D11-pricing-provider.md` (fetched Marks, which D10's legs get from the start).
6. **`.claude/docs/implementing.md`**, so the breakdown fits how it will be run, including the one-call suite (`.claude/docs/full-suite-run.svg`).
7. The code the lookups need: `src/domain/trade-analysis/`, `src/domain/instrument/`, `src/modules/trade-record/`, `src/modules/reference-catalog/`, `src/coordinators/` (trade-views, valuation, daily-review, replay), `src/persistence/`, `src/ui/`, and `e2e/` and `tests/` for the texts that change.

## 4. Settled by the user

Record these in the breakdown as the user's decisions; don't ask them again.

1. **Order (decision 142).** D10 runs after D11 and before D12. Its legs get fetched Marks from the start.
2. **The prefactor's design (decisions 147 and 148).** One source for what a Trade plans and holds (`derive`), an `evaluate` that takes one observation per required Instrument, a Valuation that returns current figures with their source, and a lint rule that keeps the Legs inside Trade Analysis. Build on them; don't redesign them.
3. **Cases use only Trades the app can record (decision 149).** Each D10 case must be recordable once the D10 task that adds it is done; cases that need later capabilities (for example D20's assignment) wait for that deliverable.
4. **Details kept for D10 (decision 154).** `PlannedLeg.role`, `InstrumentPosition.expiration`, `holdsStock`, `DerivedHoldings.positions`, and each price's session, source, revision or `observedAt`. D10 reads them; the plan's D10 section names the screen uses.
5. **From the D10 prefactor's user review (2026-12-06):**
   - **The short-quantity sign is D10's to settle.** `storedQuantity` (`src/ui/screens/trade-detail/words.ts`) repeats `plannedTotalOf`'s sign rule (`src/coordinators/trade-views/trade-views.ts`), against ADR 0001. D10 decides how a short quantity is shown, has Trade Views supply it, and removes the UI copy.
   - **A condition's `evidence` (instrument and date) stays**, on purpose: tests use it to prove which date a condition was read at.
   - Tech debt kept: two nested ternaries (`derive.ts` `contractStatusAt`, `execution-line.ts`), the Open row's repeated figure and "close" for a Mark, tied journal cards' order. Not D10's unless a D10 task touches the line anyway.
6. **The test suite (decision 155).** A whole run is one call to `full-suite.sh`, about 5 minutes. D10's new browser folder must be added to the `test:e2e` script's folder list in `package.json`. Browser workers stay at 8 (the user's choice, 2026-12-06). B2.6 is skipped at the user's direction.

## 5. Spec changes

`specs/` was written for the whole product, so multi-leg Strategies, objective selection criteria, Unplanned Exposure and payoff Unavailable are very likely described already. Confirm this in the full read. Where a rule D10 needs is missing or conflicts with the prefactor's design, draft the change as exact text in `plan/D10-spec-changes.md` and agree it with the user before the breakdown is agreed.

## 6. Questions for the user

Anything that touches a spec rule or one of the user's decisions is asked, never assumed. Ask one question at a time, each with a recommendation and the options you would reject. Walk through a concrete Trade step by step: what was bought, each day's Mark, what the screen shows.

Known going in:
1. **How a short quantity is shown** (section 4, point 5): "−2" beside a held "−2", "Short 2", or both, across the Plan, Positions and the Review. Settle it once for every screen.
2. **One due settlement becomes several.** The eight `settlement[0]` sites (the prefactor's design, section 8) assume one contract due. An iron condor or a PMCC can have two or more; decide how the Settlement Due panel, the Review card and the expiration form show them.
3. **The Replay, charts and measures for several Instruments.** They show one Instrument today. Decide what a spread's Replay plots (the structure's value, each leg, or both), within the concise-screen-text rule.
4. **Per-contract expiration in the Review** ("To do in D10", plan revision 119): the slip check's "Worth nothing?" skip and the "Expired worth nothing: enter 0." line (W111) on the expiring contract's row only.
5. **Payoff Unavailable for mixed expirations (PMCC):** the words, and where they show.
6. **The per-contract price line** of the prefactor's design (Q15, for example "Dec 19 $55 Call · held · Provisional Price $1.60 at 10:12"): where it appears.
7. **The split.** Three stories, seven Catalog seeds, a schema change, multi-leg entry UI and structure valuation will likely pass 25 tasks; propose a seam (section 7).

New screen words go through the approved-words step. Number them from **W188**, plan points from **P197**, assumptions from **A375** and decisions from **156**; the next plan revision is **149**. Check each is still the next free number.

## 7. Drafting notes

- **Size check.** Have a split ready at a seam where the app is coherent in between. The plan's "Parallelism" note gives the tracks: shape validation and conformance, structure valuation, and the multi-leg entry UI, once the Plan and Position Change shapes are fixed.
- **Durable representation.** The plan names a schema change: Plan selection criteria and evidence, structure-value conditions on structures (D7S's schema 7 adds the single-leg kind), and the `ExplicitlyUnplanned` intent. Plan the fixtures, `verify:fixtures`, and Restore's accepted schemas for it (decisions 112 and 114).
- **Seeds.** Seven Catalog Strategies: four verticals, PMCC, Iron Condor, Covered Call.
- **Screen states.** Add D10's to the checklist: a Plan with legs partly filled, an unplanned hedge, legs with different expirations (one expired, one live), a Covered Call's stock and call, a structure's Stop or Target breached, payoff Unavailable, and several contracts settling at once.
- **Cases the prefactor could not build** (they become reachable in D10): an unplanned hedge's Position serves no Planned Leg (A369); a Covered Call's stock is both held and the call's Underlying; the branch where the held contract differs from the planned one (T10P.14, "D10 or D20"); counting realized P&L when nothing was held at the earlier close (T10P.19-D1, "D10 or D20"); an Open-form Detail whose facts are still Planned wording an option Trade like a stock (T10P.10). Say which D10 tasks own each, or that it waits for D20.
- **Spec map.** Tag D10's sections, then run `python3 .claude/scripts/spec-reading-lists.py` to regenerate `plan/spec-reading/D10.md`.

## 8. Your report, and what follows agreement

**The report** (your final message): the breakdown's path; the task count and the split if you propose one; the user's decisions as recorded; any proposed spec changes; each open question, one at a time, with your recommendation; and the words to approve.

**Once the user agrees**, possibly after changes, record it as **plan revision 149** with its decisions from **156** (check both are still the next free numbers):
- make any agreed spec changes in `specs/` and regenerate the spec map and reading lists;
- add the decision rows and replace the freeze record's "Immutable revision" cell; add the entry at the top of `plan/revisions.md`;
- write the amendments into the plan's D10 section, and change its summary row;
- update `plan/acceptance-matrix.md`;
- write `plan/D10-handoff.md` for the implementing session, from `.claude/docs/implementing.md`, "Writing the next deliverable's handoff";
- commit as `plan(r149): decision 156, …`, tag `claude-opus-5.5-plan-r149`, and check the tag points at that commit.

Push only when the user asks.
