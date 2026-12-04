# D11 final report — Automatic closing prices (Marketdata.app behind an adapter)

**Result: agent-done.** All 39 tasks are Done (Progress in `plan/D11-pricing-provider.md`). The final gate (T11.36) closed on run `t11.36-gate-e` at `4b3072e4`: unit 289 files / 3,527 tests, integration 178 / 455, browser 508 passed (4 skipped), 14 of 14 checks, `acceptance-commands.sh` 23 commands, 0 failed. The benchmark's run of record passed at `99a605cd` (`evidence/D11/bench.md`): cold start p95 254.7 ms (budget 2,500), warm switch p95 140.9 ms (budget 1,500), every capacity limit held. Tag: `claude-opus-5.5-d11`.

## Fix rounds

Bug tasks (B: ocr findings, critic defects and suite failures) and follow-ons (F) per task; tasks not listed had none.

| Task | Bug tasks | Follow-ons |
|---|---|---|
| T11.2 | 2 | 0 |
| T11.3 | 1 | 0 |
| T11.4 | 5 | 0 |
| T11.5 | 3 | 0 |
| T11.6 | 2 | 0 |
| T11.7 | 2 | 0 |
| T11.8 | 5 | 0 |
| T11.9 | 1 | 0 |
| T11.10 | 3 | 0 |
| T11.12 | 1 | 0 |
| T11.13 | 2 | 0 |
| T11.14 | 4 | 0 |
| T11.16 | 4 | 2 |
| T11.17 | 1 | 0 |
| T11.21 | 3 | 0 |
| T11.22 | 3 | 0 |
| T11.23 | 1 | 3 |
| T11.25 | 1 | 0 |
| T11.26 | 5 | 0 |
| T11.27 | 1 | 0 |
| T11.29 | 1 | 0 |
| T11.33 | 0 | 1 |
| T11.34 | 2 | 0 |
| T11.36 | 6 (B1 to B6) plus F2-B1 | 3 (F1, F2, F3) |

Notes:
- T11.26 took two rounds of ocr bug tasks (B1, B2, B3, then B4, B5); no task reached a third.
- T11.36's B1 and B2 came from critic-3, B3 from critic-4 (high; the run stopped, Q6), B4 from the gate run that followed B3 (an integration test B3 left stale), B5 and B6 from critic-5 (Q7). F1 came from the unused-code audit; F2, F3 and F2-B1 fixed the benchmark script (Q8).
- Suite-failure fixes: `t11.36-gate-c` failed one integration test (I11.11's exact equality after B3's meter); fixed as T11.36-B4.

## Flaky tests

- One possible flake: an early unit run, in parallel with an integration run, showed 1 failure that was not captured and did not repeat (`structural.md`, line 87). No other flake in any recorded run.

## Critic costs

| Critic | Gate | Tokens | Tool calls | Duration | Defects |
|---|---|---|---|---|---|
| critic-1 | T11.23 | 177,712 | 155 | 12 min 36 s | 1 moderate, 3 low |
| critic-2 | T11.23 | 161,173 | 199 | 10 min 33 s | none |
| critic-3 | T11.36 | 142,290 | 101 | 9 min 23 s | 2 moderate |
| critic-4 | T11.36 | 153,873 | 163 | 19 min 24 s | 1 high (FAIL) |
| critic-5 | T11.36 | 152,271 | 101 | 22 min 54 s | 2 moderate (fixed at the user's answer, Q7) |
| **Total** | | **787,319** | **719** | **74 min 50 s** | |

## Pending decisions

None open. Q1 to Q8 in `evidence/D11/DECISIONS-PENDING.md` are answered.

## For user review

- **Tech debt:** `evidence/D11/tech-debt.md` (ocr Doubtful and style findings, low critic defects, critic minor observations, the audit's older dead code).
- **New words:** `evidence/D11/new-words.md` (including T11.36-B2's "<subject> price is <figure> at <time> · provisional" and T11.36-B6's " · provisional" on Open list rows) and `word-decisions.md`.
- **Main-session decisions recorded in `structural.md`:** among them T11.33-F1 (Daily Bars measured, decision 18), T11.36-B3's `planExit` kept Mark-based (the plan check is stored with an Action), T11.36-F3's exclusion of Settlement Due cards from the Action-save picks, and the critic briefs for Part B adapted from the Part A brief (`test-results/critic-d11-3/brief.md`).
- **`bench:run` now requires `--out <file>`** (T11.36-F3; it wrote into `evidence/D08/bench.md` before). The plan's benchmark steps (`plan/implementation-plan.md`, "Benchmark once, at the end", step 6) still read `npm run bench:run`; a word-level plan update is owed.
- **Capacity:** the growth baseline was reset once at the user's answer (T11.33): 237,712,380 bytes of artifact 86330674…; M is 949,534,724 bytes at schema 8.

## Open questions from the handoff

- T11.2.5 found that a contract with no bid comes back with bid 0 and a mid of half the ask; under U7 the adapter (T11.4) treats a bid or ask of 0 as none and saves no Mark (decision 145, "Found"). Critic-2 noted that such an option, or a symbol the provider has no data for, leaves an empty cell with no line above the grid (tech debt).

## User review (2026-12-01 to 2026-12-03)

- **Tech debt:** reviewed item by item (`tech-debt.md`, "Review with the user"): 13 fixed (T11.36-D4 to T11.36-D12, with ocr bug tasks T11.36-D7-B1, T11.36-D7-B2, T11.36-D7-B3), the rest kept or dropped.
- **Complete run after the fixes:** `T11.36-D7-B3` at `a8ab474a`, all passed (`structural.md`). No critic, at the user's direction.
- **New words:** all decided (`word-decisions.md`); two changed: the refused key's status and the provisional crossing sentence.
- **Main-session decisions:** all 19 kept; the plan's I11.2 and I11.4 gain a note (revision 139). The benchmark step's `--out` was already in revision 138.
- **Tag:** `claude-opus-5.5-d11` moved to the reviewed commit, at the user's direction.
