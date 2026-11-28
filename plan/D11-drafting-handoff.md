# D11, automatic closing prices: handoff for drafting its breakdown

Written 2026-11-28 at the user's request, at `dbb6cca9` on `claude-opus-5.5`. D11 is defined in the plan and now runs before D10 (decision 142, revision 131). The provider check passed (revision 132). The D9.5 retrospective's process changes are in (revision 133, decision 143), so D11 is about automated Mark retrieval only. What is left is the breakdown. It is drafted in a fresh session.

**Starting a session.** The user starts with one prompt: *"Read plan/D11-drafting-handoff.md and follow it."* Run the checks in section 2, do the reading in section 3, then start drafting without stopping to report that the reading is done.

## 1. Your goal, and where you stop

**Plan D11; don't implement it.** Your work ends with a proposal to the user. Don't change product code or tests, don't dispatch `tdd-task` subagents, and don't push. Don't edit `specs/` until the user has agreed the exact text of each spec change (section 5).

Deliver:
1. **`plan/D11-pricing-provider.md`**, a draft breakdown written to `.claude/docs/drafting-breakdowns.md`, marked **"Draft, not agreed"** in its status line. Use `plan/D09.5-daily-review-redesign.md` as the format. Write it to disk section by section as you go, so a long session loses nothing.
2. **`plan/D11-spec-changes.md`**, if the agreed rules need spec changes (section 5 says they very likely do): each change as exact text, for the user to agree, in the form of `plan/D09.5-spec-changes.md`.
3. **A report to the user** in your final message (section 8).
4. **One local commit** holding the draft, the spec changes proposal, the spec-map retag and the regenerated reading lists. It is not a plan revision: no tag, and the freeze record and `plan/revisions.md` stay untouched.

## 2. Confirm the location before anything else

| Check | Expected |
|---|---|
| `ls .claude/session.lock` | Absent. If it exists, another session may be working here: stop and show the user its contents. |
| `git rev-parse --show-toplevel` | `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5` |
| `git branch --show-current` | `claude-opus-5.5` |
| `git status -sb` | No uncommitted changes. The branch may be ahead of `origin`. |
| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r133` |
| `git log --oneline -2` | This handoff's commit (subject starts `plan(D11):`), then `dbb6cca9`. |

If a check fails, stop and ask the user.

Never look at another worktree or another implementation's branch. Serve only on the assigned port, 5175; never invent one. The Marketdata.app token is `MARKETDATA_TOKEN` in `.env.local` (git-ignored). Never print it, log it, or copy it anywhere else; a live call, if one is needed, reads it the way the provider check's script does. Commit locally; never push unless asked. When pushing tags, push each by name, never `--tags` (that published other implementations' tags once).

## 3. Read first

1. `CLAUDE.md` (loads automatically) and **`.claude/docs/drafting-breakdowns.md`**. Follow it in full: all of `specs/`, the spec-map retag, the lookups put into the breakdown, task levels, the screen-state checklist and the shared checks, a source field for every figure a screen shows, the unused-code audit at each gate, the Progress section and the size check.
2. **`plan/implementation-plan.md`**: the section "D11 — Automatic closing prices (Pricing Provider)"; decisions 13, 14, 15, 24, 38, 124 (its "Later deliverables this touches" table in the D9.5 section), 142 and 143; item 5 of the conditions (Marketdata.app's browser callability); the rules and cumulative obligations at the top; the acceptance lines that name D11 (AC-MARK-002 through AC-MARK-006, AC-REV-005, AC-BACK-001, AC-REST-001).
3. **`evidence/D11/provider-check.md`**: what was verified on 2026-11-26, the Starter plan's limits, and the script.
4. **`specs/design/market-data.md`** (`recover`, precedence, Daily Bars, provider configuration and the Pricing Provider port), `specs/design/daily-review.md` (`open` and the completed-session cutoff), `specs/design/overview.md`, `specs/design/delivery-contract.md`, ADR 0007 and the glossary. These are in the full read; they are where D11's rules live.
5. **Earlier breakdowns D11 builds on:** `plan/D04-daily-review.md` (Manual Marks, the session policy), `plan/D09R2-review-marks-grid.md` (the Marks grid), `plan/D09.5-daily-review-redesign.md` (the Marks step and the slip check), `plan/D08-backup-and-restore.md` (the backup sections the credential must stay out of), `plan/D09-trade-replay.md` (the series and the Replay that get candles).
6. **`.claude/docs/implementing.md`**, so the breakdown fits how it will be run.
7. The code the lookups need: `src/modules/market-data/`, `src/coordinators/daily-review/`, `src/domain/session-policy/`, `src/domain/mark-slip/`, `src/coordinators/replay/`, `src/backup/`, `src/persistence/`, the Marks grid in `src/ui/screens/`, and `e2e/` and `tests/` for the texts that change.

## 4. Settled by the user

Record these in the breakdown as the user's decisions; don't ask them again.

1. **Order and scope (decision 142).** D11 runs after D9.5 and before D10. It fetches Marks for stock and single options. D10's legs are single option Instruments, so they get fetched Marks from D10's start.
2. **The provider (decisions 13, 14, 15).** Marketdata.app, behind a replaceable adapter. Direct browser calls with the token in an `Authorization: Bearer` header work (CORS allows any origin). The user bought the **Starter plan** on 2026-11-26: options 15 minutes delayed, 10,000 requests a day. Status 203 (cached or delayed) counts as success. Integration tests use a disclosed local HTTP emulator, plus an optional live smoke test with the real key.
3. **Intraday Marks, agreed 2026-11-27** (to become D11's first decision):
   - The session's Mark is the latest price fetched. It is refreshed during the session and is **provisional** until a quote stamped at the close; then it is **final**.
   - **A provisional Mark is never final.** Any Mark entered or fetched during the session is provisional and is overwritten until the session ends. The final Mark is then recorded, from the automatic fetch after the close or from a manual override in the Review.
   - Screens may show provisional Marks. Anything that records history, counts sessions or completes a Review uses final Marks only. The Review for a session opens only once its Marks are final.
4. **D11 is automated Mark retrieval only.** The D9.5 retrospective's process changes were made beforehand (revision 133) so no process work rides along.

## 5. Spec changes the agreed rules very likely need

`specs/` describes closing observations for **completed sessions** only: Market Data's `recover` "enumerates completed sessions", Daily Review's `open` resolves a completed-session cutoff, and nothing in `specs/` names a provisional Mark or a refresh during the session. The rule in section 4, point 3, is therefore very likely a spec change. Confirm this in the full read. Then draft each change as exact text in `plan/D11-spec-changes.md` (Market Data, Daily Review, the UI contract's availability and provenance words, the glossary, and any acceptance scenario it touches) and agree it with the user before the breakdown is agreed, as D9.5 did with decision 125.

Points to settle in that text: whether a provisional Mark is stored or held only in memory, and if stored, how it differs from a Mark revision (it must never enter a Mark's history, a backup's facts, a session count or a Review's completion); how Manual stickiness (a Manual Mark always wins) works against an intraday Manual entry that the rule says is overwritten; and how a fetched final Mark that differs from a provisional one appears (an overwrite, not a refresh revision).

## 6. Questions for the user

Anything that touches a spec rule or one of the user's decisions is asked, never assumed. Ask one question at a time, each with a recommendation and the options you would reject.

Known going in:
1. **When provisional Marks refresh** during the session: on opening the Review only, on a timer while a screen is open, or on a press. Mind the Starter plan's 10,000 requests a day.
2. **The provisional label's words**: what a screen says beside a provisional Mark. Follow the concise-screen-text and existing-figure-wording rules.
3. **An option's Mark: mid or last.** The provider gives bid, ask, mid and last. A thinly traded contract's last trade can be stale.
4. **Is a fetched Mark slip-checked?** D9.5 left this to D11 (decision 124's table). D9.5's slip limits are fixed (5% for a stock or an Underlying; 100% up or 50% down for an option).
5. **Daily Bars and candles**: how they appear in the Replay and Price History, and whether the Review shows them.
6. **The credential**: where it is entered (the plan's provider configuration: Disabled, Enabled with redacted status, Needs Setup), that it never appears in a backup, an export or diagnostics, and that a restore never contacts the provider (AC-BACK-001, AC-REST-001, decision 38). Which screen holds the configuration is open, since the Settings page is D23's.
7. **When the final fetch runs**: from about 16:15 ET (the Starter plan's 15-minute delay; an inference, not stated by the provider), and what the Review shows if the trader opens it before the final Marks are in (it does not open for that session, by the agreed rule).

The new screen words have not been through the approved-words step. Number them from W157, decisions from 144, plan points from P180 and assumptions from A329; check each is still the next free number.

## 7. Drafting notes

- **Size check.** Three stories plus an adapter, recovery and precedence, a schema change, a backup version bump, candles and a configuration screen will likely pass 25 tasks. Have a split ready at a seam where the app is coherent in between. The plan's "Parallelism" note gives the tracks: the adapter, Market Data recovery and precedence, and the provider configuration UI, once the port types and the adapter descriptor are fixed.
- **Durable representation.** The plan names a schema change (Daily Bar revision chains, provider-configuration revisions without secrets, provider provenance on Marks, a separate credential store) and a backup artifact version bump. Plan the fixtures, `verify:fixtures`, and Restore's accepted schemas for it (decisions 112 and 114).
- **Screen states.** Add D11's to the checklist: no provider configured, Needs Setup, the provider failing or rate-limited, a partial response, provisional Marks during the session, the minutes between the close and the final fetch, and a Manual override of a fetched Mark.
- **The emulator.** Integration tests run against a local HTTP emulator of the endpoints the provider check used (`/v1/stocks/candles/D/`, `/v1/options/quotes/…?date=`, and quotes for the intraday price). Say where it lives, which port it uses (not 5175 if the app server needs it; check the test servers' ports), and that it is disclosed test infrastructure.
- **Spec map.** Tag D11's sections, then run `python3 .claude/scripts/spec-reading-lists.py` to regenerate `plan/spec-reading/D11.md`.

## 8. Your report, and what follows agreement

**The report** (your final message): the breakdown's path; the task count and the split if you propose one; the user's decisions as recorded; the proposed spec changes; each open question, one at a time, with your recommendation; and the words to approve.

**Once the user agrees**, possibly after changes, record it as **plan revision 134** with its decisions from **144** (check both are still the next free numbers):
- make the agreed spec changes in `specs/` and regenerate the spec map and reading lists;
- add the decision rows and replace the freeze record's "Immutable revision" cell; add the entry at the top of `plan/revisions.md`;
- write the amendments into the plan's D11 section, and change its summary row;
- update `plan/acceptance-matrix.md`;
- write `plan/D11-handoff.md` for the implementing session, from `.claude/docs/implementing.md`, "Writing the next deliverable's handoff";
- commit as `plan(r134): decision 144, …`, tag `claude-opus-5.5-plan-r134`, and check the tag points at that commit.

Push only when the user asks.
