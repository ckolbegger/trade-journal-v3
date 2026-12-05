# D10 prefactor structural evidence

## Reading (session 1, 2026-12-04)

Read in full: the handoff, `plan/kickoff.md`, `AGENTS.md`, `.claude/docs/implementing.md`; the breakdown's sections 1, 2, 4, 5, 6, 7, 8, 9 and 10; the design record's sections 1 to 7; `plan/D10-prefactor-spec-changes.md`. From `plan/implementation-plan.md`: "Rules every deliverable follows" with its cumulative obligations and the benchmark rule, the deliverable summary, every decision's heading line (1 to 148), and decisions 113, 115, 122, 143, 147 and 148 in full. The `specs/` ranges of A348 except the acceptance-contract rows: `glossary.md`, ADRs 0001, 0003 and 0007, `overview.md`, `trade-analysis.md`, `trade-views-and-reporting.md`, `market-data.md`, `daily-review.md`, `trade-workflows.md`, `workspace.md`, `ui-contract.md`, `delivery-contract.md`, `trade-record.md` and `reference-catalog.md`. Earlier breakdowns: D11's A346 and A347, D9's P130, P133, A260, W51 and W52, D08P's A211 and W3, the D7S prefactor's P77.

Read while T10P.1 ran: decisions 48, 69 (its opening), 78, 101, 112 and 144 in full; the acceptance-contract rows of A348 (AC-SET-003, AC-SET-005, AC-REV-002, AC-MARK-007, AC-CALC-002, AC-CALC-003, AC-UI-002, AC-PERF-001); the acceptance matrix's opening sections; the D7S prefactor's T7SP.17; `plan/D07-approved-words.md` C1 to C8; the opening of the freeze record; the breakdown's section 3 opening and T10P.2.

Not read, to keep the main session's context small (decision 45's intent, as D11's session did): the other decisions' full text (only their heading lines), the earlier deliverables' definition sections (D1 to D9.5 and D11), and the plan's tech debt list. The handoff lists these; the final report says so. Each brief names the ranges its subagent reads, and the main session reads a range itself before a brief, an ocr judgement or a pending decision that depends on it.

## Run order (decision 113)

One task at a time, in the Progress section's order; no waves or lanes. Each task is blocked by the tasks the task graph names.

| Task | Level | Blocked by |
|---|---|---|
| T10P.1 | Light | — |
| T10P.2 | Full | T10P.1 |
| T10P.3 | Full | T10P.2 |
| T10P.4 | Full | T10P.3 |
| T10P.5 | Full | T10P.4 |
| T10P.6 | Full | T10P.2 |
| T10P.7 | Full | T10P.3 |
| T10P.8 | Full | T10P.5 |
| T10P.9 | Full | T10P.3 |
| T10P.10 | Full | T10P.5, T10P.7, T10P.9 |
| T10P.11 | Light | T10P.4, T10P.6, T10P.8, T10P.10 |
| T10P.12 | Full | T10P.11 |
| T10P.13 | Full | T10P.12 |
| T10P.14 | Full | T10P.12 |
| T10P.15 | Full | T10P.13, T10P.14 |
| T10P.16 | Full | T10P.15 |
| T10P.17 | Full | T10P.16 |
| T10P.18 | Full | T10P.17 |
| T10P.19 | Full | T10P.18 |
| T10P.20 | Full | T10P.19 |
| T10P.21 | Full | T10P.20 |
| T10P.22 | Full | T10P.21 |
| T10P.23 | Gate | all |

## T10P.1 — Tooling: the prefactor's names (Light)

Light (decision 122): no ocr, no suite run.

Change (P192): `status.sh` and `progress-sync.sh` resolve `D10P` (a name of the form D<digits>P) to `plan/D10-prefactor-*.md`, and every other name skips a file with `-prefactor-` in its name; handoff files stay skipped, the evidence-folder fallbacks (hyphen, D9.5 dot) are untouched. `package.json` `test:e2e:4` names `e2e/d10p` beside `e2e/d9 e2e/d11`. New cases: status.test.sh case 18 and progress-sync.test.sh case 8 (D99P finds the `-prefactor-` file; D99 alone finds nothing from it; D99 with its own breakdown beside it uses its own and D99P still uses the prefactor's).

| Command | Result |
|---|---|
| `bash .claude/scripts/status.test.sh` | exit 0, "all requested cases passed" (18 cases) |
| `bash .claude/scripts/progress-sync.test.sh` | exit 0, "all requested cases passed" (8 cases) |
| `.claude/scripts/status.sh D10P` | exit 0, prints the 23 Progress rows (T10P.1 to T10P.23); T10P.1 "In progress from `9ef4904c`"; "23 open task(s), 0 open question(s)" (no decisions file yet) |
| `.claude/scripts/status.sh D10` | exit 1, "no breakdown plan/D10-*.md" (D10's own breakdown does not exist yet, and the prefactor's file is no longer picked up) |
| `npx playwright test e2e/d9 e2e/d11 e2e/d10p --list --grep-invert @release-history` | exit 0, "Total: 265 tests in 52 files" (e2e/d10p absent yet) |
| `it-titles.test.sh`, `lane-setup.test.sh`, `ocr-record.test.sh`, `run-complete.test.sh`, `with-browser-lock.test.sh` | each exit 0, all passed |

