# The D10 prefactor: handoff for its design session

Written 2026-12-03 at the user's request, on `claude-opus-5.5`, on top of `acc25e5c` (tag `claude-opus-5.5-d11`, D11 reviewed by the user and pushed). An architecture review of the code that changed most since 2026-11-15 found three ways to deepen existing modules so that D10's multi-leg option Strategies change inside two modules instead of dozens of scattered places. The user agreed to a **D10 prefactor**, run before D10's breakdown, as the D7 prefactor (decision 77) and the D7S prefactor (decisions 101 and 105, the last also from an architecture review) were. What is left is its design, with the user, then its breakdown. Both happen in fresh sessions, to keep the context lean.

**Starting a session.** The user starts with one prompt: *"Read plan/D10-prefactor-design-handoff.md and follow it."* Run the checks in section 2, do the reading in section 3, dispatch the inventory subagents in section 7, then start the design session with the user (section 7) without stopping to report that the reading is done.

## 1. Your goal, and where you stop

**Design the prefactor with the user; don't implement it.** Don't change product code or tests, don't dispatch `tdd-task` subagents, and don't push. Don't edit `specs/` until the user has agreed the exact text of each spec change.

Deliver:
1. **`plan/D10-prefactor-design.md`**, the design record, written to disk section by section as each point is settled, so a long session loses nothing. Per deepened module: what its interface answers, what moves behind it, the callers that change, the tests deleted and added, and every decided semantic. It also holds the inventories from section 7.
2. **`plan/D10-prefactor-spec-changes.md`**, if the design changes interface text in `specs/` (very likely: `specs/design/trade-analysis.md` describes `TradeEvaluationInput`, `DerivedTradeState` and the operations). Each change as exact text, in the form of `plan/D11-spec-changes.md`.
3. **Once the user agrees the design:** a plan decision (the next free number, 147 at the time of writing) and a plan revision (140, tagged `claude-opus-5.5-plan-r140`), recorded the usual way: the decision row in `plan/implementation-plan.md`, the freeze record, the top entry of `plan/revisions.md`. Glossary terms, if any, go into `specs/glossary.md` with the user's agreement.
4. **A drafting handoff,** `plan/D10-prefactor-drafting-handoff.md`, for a fresh session that drafts the breakdown (to `.claude/docs/drafting-breakdowns.md`, format `plan/D07S-prefactor-mark-to-market-valuation.md`) with the drafting guide's own reading. Don't draft the breakdown in this session: its reading is deliberately narrower than drafting needs.
5. **Local commits** as you go (subjects start `plan(D10P):`); never push unless asked.

## 2. Confirm the location before anything else

| Check | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | No uncommitted changes. One commit ahead of `origin` (this handoff), or level if the user pushed it. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r139` |
| `git log --oneline -2` | This handoff's commit (subject starts `plan(D10P):`), then `acc25e5c`. |

If a check fails, stop and ask the user.

Never look at another worktree or another implementation's branch. Serve only on port 5175 if anything is served at all (nothing should be). Never open `.env.local`. Never use bare `git stash`. When pushing tags, push each by name, never `--tags`.

## 3. Read first, and no more

Keep the main context lean: the code is read by subagents (section 7), not here.

1. `CLAUDE.md` (loads automatically). Load the skills **`codebase-design`** (and its `DEEPENING.md`) for the vocabulary, **`grilling`** for how to run the session, and **`domain-modeling`** when a glossary term comes up. The skills' `GLOSSARY.md` and `docs/adr/` mean `specs/glossary.md` and `specs/adr/`.
2. `plan/implementation-plan.md`: the section **"D10 — Multi-leg option Strategies"** (about lines 1105 to 1148: its stories, capability set and "Introduces"), decision 89 (structure-value Stops and Targets), and decisions 101 and 105 (the D7S prefactor, the closest precedent).
3. `specs/glossary.md`: Strategy, Planned Leg, Position, Position Change, Planned Leg Fulfillment, Instrument, Mark, Provisional Price, and any term they lean on.
4. `specs/design/trade-analysis.md` (whole: its interface, `DerivedTradeState`, "no public formula toolkit"), and from `specs/design/trade-views-and-reporting.md` the parts on Trade Detail's and the Open list's current figures.
5. ADRs 0001 (fact modules, pure analysis, coordinators), 0003 (stored Lifecycle State, everything else derived) and 0007 (observed valuation and Expiration Payoff; mixed-expiration payoff Unavailable; Provisional Prices, revision 134).

Don't do D10's full spec reading (`plan/spec-reading/D10.md`); that belongs to D10's own breakdown.

## 4. Settled by the user (2026-12-03); don't ask again

1. **A prefactor before D10's breakdown,** starting from tag `claude-opus-5.5-d11`. D10's breakdown is drafted after the prefactor is done, against the new modules.
2. **Keep the Trade Record / Trade Analysis split** (ADR 0001, ADR 0003). Trade Record owns the stored facts (the Plan, Planned Legs, Position Changes) and the commits; it "does not calculate Position". Positions, and any interpretation of the Plan's Legs, belong to Trade Analysis. No ADR is reopened.
3. **One source for reading Legs, no exceptions.** After the prefactor, nothing outside Trade Analysis reads the raw Plan's Legs: not the coordinators, not the screens, and not the Plan box or a form's defaults. A lint rule enforces it. (Writing a Plan, as the Plan form builds one into a command, is not reading it; the session settles the rule's exact scope.)
4. **Two deepenings, in this order, one after the other** (they share `trade-views.ts` and the valuation code):
   - **Trade Analysis** (`src/domain/trade-analysis`): first candidate 2 (what a Trade holds), then candidate 1's choice of Instrument inside `evaluate`.
   - **Valuation** (`src/coordinators/valuation`): `valueTrade` stops picking frames, then candidate 3 (current figures with their source).
5. **Shaped for several Legs, built for today's.** The interfaces have room for several Legs; the implementation handles only stock and single-option Trades. Spread behaviour (shapes, structure values, multi-expiration payoff) stays in D10.
6. **How it will run:**
   - each task deletes the code it replaces and that code's tests, in the same commit (replace, don't layer), and reports the change in test count;
   - the integration tests and browser tests stay unchanged as the proof that behaviour didn't move; a change to one is a stop-and-ask;
   - the benchmark runs after the gate (valuation is on the Open list's and the Review's loading paths; the D7S prefactor once made opening the Review about 10 times slower, decision 106);
   - a critic is optional, since no screen should change.

## 5. The three candidates (architecture review, 2026-12-03, at `acc25e5c`)

### Candidate 2: what a Trade holds, as one answer from Trade Analysis

- **Problem:** 45 reads of `legs[0]` outside tests. Each caller decides for itself whether the Trade is an option Trade and which contract it holds, using three different tests (the first Planned Leg, any Instrument, the first contract found). The card's single `expiration` (`{ date, sessionsLeft }`) and the side wording assume one Leg.
- **Two questions hide behind `legs[0]`:** the Plan's intent (its Planned Legs: side, intended quantity, which contract) and what is actually held (Positions, which `derive` already gives in `DerivedTradeState.positions`, with `contractStatuses` and `observationRequirements`). Keep them apart in the design. Wording (side words, "Mark" or "Marks", "Call Mark") is formatting, read from the answer.
- **The reads, by file** (counts of `legs[0]`, outside tests):

| Where | Files (reads) |
|---|---|
| Inside Trade Analysis (may stay) | `plan.ts` (4), `replay-series.ts` (2), `derive.ts` (1) |
| Coordinators | `daily-review/daily-review.ts` (5), `daily-review/replay-strip.ts` (1), `trade-views/trade-views.ts` (4) |
| Domain, outside Trade Analysis | `domain/trade-summary.ts` (2) |
| Cockpit props | `drawers/plan-risk.props.ts` (6), `rail/pnl.props.ts` (3), `drawers/today.props.ts` (2), `rail/conditions.props.ts` (2), `rail/needs-you.props.ts` (2), `drawers/position.props.ts` (1), `replay/readout.props.ts` (1), `rail/identity.props.ts` (1) |
| Screens | `action-words.ts` (3), `ExpirationReceipt.tsx` (1), `ExitReceipt.tsx` (1), `PlanBox.tsx` (1), `PositionChangeFormBody.tsx` (1), `trade-detail/Banner.tsx` (1) |

  38 reads of `legs[0]` in 18 files outside Trade Analysis. **Every form of Leg read** (`.legs` with `[0]`, `.find`, `.map`, `.some`, or passed on whole) is 56 lines in 25 files outside Trade Analysis and tests, at `acc25e5c`. The extra 7 files: Trade Record itself (`section.ts`'s shape check, `trade-record.ts` building candidate facts: the owner reading its own facts), Trade Workflows' `record-position-change.ts`, Workspace's `restore.ts` (`plannedTradeSummary`), `PositionChangeReceipt.tsx` and `ReviewReflections.tsx` (passing Legs to `executionWhat`), `confirmed-detail.ts`, and `app/bench-generator.ts` (a tool; its match may be a local variable). The lint rule's scope decides which of these are readers and which are owners or writers. Other single-Leg assumptions that don't use `legs[0]`: `today.props.ts` threads an `optionTrade` flag through 7 functions; `price-history.props.ts` tests `replay.instruments.some(kind === 'Option')`; `plot.props.ts` and `readout.props.ts` find one contract; Daily Review's `figuresOf` picks a Stock's own frame or the option's Underlying frame, and line 980 picks the first open option Position. `OwedTradeSummary.plan` has one side, Instrument and quantity plus `optionSide`, and `owedSummary` repeats Closed-Trade fields (`realizedR`, `terminalDisposition`, option disposition) that `trade-views.ts` assembles separately.
- **ADR 0007:** a co-expiring structure has one settlement, but mixed expirations (PMCC) need several expiration entries, not one field.

### Candidate 1: `evaluate` takes every required Instrument and chooses

- **Problem:** `TradeEvaluationInput` takes one `frame` plus an optional `underlyingFrame` ("for an option Trade `frame` is the contract's"). Six production calls of `evaluate(…)` in three files (checked at `acc25e5c`), each fed by its own choice of the "primary" Instrument:
  - `coordinators/valuation/value-trade.ts`, `observationsOf` (about line 63; the main call about line 130, for the Detail, the Open list and the Review): the first required Option, then the first required Instrument, then a contract past its expiration; an option's Underlying paired as a Stock of the same symbol;
  - `value-trade.ts`, `unreadObservations` (about line 106; used outside coverage, with no Position, and for a Closed Trade, the call about line 122): `state.positions[0]?.instrument`, else the Plan's Underlying as a Stock;
  - `value-trade.ts`, `provisionalOf` (about line 87; its call about line 98): rebuilds the same pair from the read frames' Provisional Prices;
  - `value-trade.ts`, `datedLineFor` (about line 139), then `coordinators/valuation/dated-line.ts`, `datedLineOf` (its call about line 55): branches on Stock or Option, and reads the Underlying's historical frame for an option;
  - `domain/trade-analysis/replay-series.ts`, `evaluationOf` (about line 458; two calls about lines 464 and 465): the first held Position, then `positions[0]`, then `record.plan.legs[0]!`.
  Downstream the Detail view carries `mark`, `underlyingMark` and `underlyingMarkResolution`, and `trade-views.ts` `optionContractOf` reads `analysis.plan.legs[0]!`.
- **Where the rule goes:** inside `evaluate`. The Replay is in the domain layer and can't go through Valuation, so only Trade Analysis can hold one rule both callers share. Valuation then supplies every frame and stops choosing.
- **ADR 0007:** Mark-to-Market valuation needs exact Marks for everything held.

### Candidate 3: Valuation returns the current figures with their source

- **Problem:** `valueTrade` returns Mark-based figures and a separate `provisional` set (`ProvisionalValuation`), and every caller merges them:
  - `valuation.provisional?.evaluation ?? evaluation` twice in `trade-views.ts` (around lines 554 to 605, 900 to 930 and 1003 to 1025);
  - the meter built three ways: `provisionalMeterOf` (Detail, which checks for outcomes and standing), inline on the Open list (no check), and `replayTrade`'s `meterOf`, which calls `valueTrade` a second time; `conditions.props.ts` then picks `view.current.provisional?.meter ?? replay?.meter`;
  - `provisional.prices.find((p) => p.instrumentKey === …)` repeated in `today.props.ts` (twice), `needs-you.props.ts`, and `TradeList.tsx`'s `markNote` and `provisionalWord`;
  - `today.props.ts` computes the Change against the last Mark on screen (T11.36-D11), against ADR 0001's "the UI does not calculate domain results".
- **Bug history:** T11.25-B1, T11.36-B2, T11.36-B3, T11.36-B5, T11.36-B6.
- **The deepening:** `valueTrade` returns each current figure with its source already chosen (a Provisional Price at a time, or a Mark as of a date), the meter built once, the attention inputs and the Change. Views and props files only read and format. A Provisional Price is still never recorded, bound or used by a Review (A346, AC-MARK-007).

### Not chosen (don't design these)

The review's other candidates stay for a later review: moving the held Review's sequencing out of `ReviewView.tsx`; one Review shape after any save; Market Data answering "can I fetch, is the session done, was the key accepted" (`useLatestPrices.ts`); naming the two reads inside Daily Review's `assemble`; forms reporting straight to the held Review.

## 6. Settle first: two possible mismatches on screen

The review found two places where a screen may disagree with itself. Neither is confirmed. Before the design session, have a subagent confirm or rule out each from the code (a temporary test file in the repo is fine, deleted afterwards; commit nothing), then ask the user, one at a time, whether to fix or keep. A refactor changes no behaviour, so a fix becomes its own task in the breakdown, and "keep" is recorded in the design record as intended.

1. **The P&L card's "since" line.** `rail/pnl.props.ts` shows a provisional Trade P&L beside a "since" line taken from the Replay's last completed session, which compares Marks with Marks.
2. **The Open list's Needs you order.** `browseTrades` passes the Mark-based evaluation to `attentionOf` while the row's figures are provisional. ADR 0007 (revision 134) lets condition status come from Provisional Prices, so the order and the figures shown can disagree.

## 7. How to run the session

**Inventories, by subagent, before the first design question.** Dispatch two `general-purpose` subagents (effort "medium") in one turn; each writes its result into the design record's "Inventory" section and returns only a short summary:
- **Leg reads:** for every read of the Plan's Legs outside Trade Analysis and tests, in any form (section 5: 56 lines in 25 files at `acc25e5c`; sweep again with `rg`, don't rely on that list), and the other single-Leg assumptions listed there (`positions[0]`, `kind === 'Option'` tests on the Plan, one contract found), `file:line`, what it asks (the Plan's intent, what is held, which contract a figure follows, an expiration, or wording), and which existing Trade Analysis answer would serve it (`DerivedTradeState` fields, `PlanAssessment` and `PlanBaseline`) or that none does.
- **Frame choice:** each `evaluate` call site, the rule it uses to choose its frames, what `TradeEvaluationInput` and `TradeEvaluation` hold about which Instrument each figure used, and what `replay-series.ts` needs per session.

**The design session itself:**
- One question at a time, each with a recommended answer and why. Use the `codebase-design` vocabulary exactly (module, interface, implementation, depth, seam, adapter, leverage, locality) and the glossary's domain terms (Mark, Provisional Price, Position, Planned Leg, Strategy). Plain language first, then the technical detail.
- Write each settled point into the design record before asking the next.
- If the user wants to compare alternatives for an interface, use `codebase-design`'s design-it-twice pattern (`DESIGN-IT-TWICE.md`).
- Points to settle, roughly in order:
  1. The two mismatches (section 6).
  2. **Trade Analysis, what a Trade holds:** what the answer holds per Leg (its role in the Strategy, Instrument, side, planned quantity, held quantity, expiration), and how the Plan's intent and what is held stay apart; where it lives (`derive`'s result, the Plan assessment, or another operation, given the spec's "no public formula toolkit"); how a Covered Call (stock and a call) and a PMCC (two expirations) would fit, without building them; how the views carry it to the screens as finished facts; the lint rule's exact scope.
  3. **Trade Analysis, `evaluate`:** the input shape (an observation for every required Instrument), how it chooses, and what the evaluation says about which Instrument each figure used, for the Detail view and the Replay.
  4. **Valuation:** what `valueTrade` returns as current figures with their source, the meter built once, the attention inputs and the Change; what the Review keeps using (Marks only).
  5. The spec changes the above needs (exact text, agreed before `specs/` is edited).
  6. The task order and levels, for the breakdown.

## 8. Your final report

In your last message to the user: what was decided (one line each), the design record's path, the decision and revision numbers, the spec changes agreed or still open, anything left open, and the next step (the breakdown, or its drafting handoff).
