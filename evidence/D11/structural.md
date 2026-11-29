# D11 structural evidence

## Reading (session 1, 2026-11-28)

Read in full: the handoff, `plan/kickoff.md`, `.claude/docs/implementing.md`, the breakdown's sections 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13 and 14 and section 5's Part A, `plan/D11-spec-changes.md`, `evidence/D11/provider-check.md`, and `specs/design/market-data.md`. From `plan/implementation-plan.md`: the freeze record, "Rules every deliverable follows" with its cumulative obligations, decisions 13, 14, 15, 24, 38, 112, 113, 114, 115, 122, 142, 143 and 144, the D11 definition, and the opening of the tech debt list. From `plan/D07-approved-words.md`: conventions C1 to C8.

Not read up front, to keep the main session's context small (decision 45's intent): the other `plan/spec-reading/D11.md` ranges, the rest of the implementation plan's decisions and definitions, the acceptance matrix, and the named parts of the D4, D8, D9, D9R2 and D9.5 breakdowns. Each brief names the ranges and earlier-breakdown parts its subagent reads, and the main session reads a range itself before a brief, an ocr judgement or a pending decision that depends on it.

## T11.1 — Tooling: status.sh, tdd.sh and full-suite.sh map D11 (Light)

Light (decision 122): no ocr, no suite run. No script changed; every check passed as the plan expects.
- `.claude/scripts/status.sh D11` read `evidence/D11` (folder holds provider-check.md, word-decisions.md, tdd-log.md, provenance.md, structural.md) and printed "Open tasks (D11)" starting T11.1 (In progress), T11.2, T11.2.5, T11.3 and on.
- `tdd.sh red T11.1 src/app/bench-generator.test.ts "zzz-no-such-case"` (probe, 25 skipped) wrote `evidence/D11/tdd-log/T11.1.md`; `tdd.sh red T1.1 …` wrote `evidence/D01/tdd-log/T1.1.md`. So T11.x maps to D11 and T1.x to D01 (never crossed). Both probe folders were deleted.
- `full-suite.sh --current-folder evidence/D11` printed `e2e/d11`; `evidence/D01` printed `e2e/d1`. It has no integration-folder mapping, so nothing for `tests/integration/d11`. Neither `e2e/d11` nor `tests/integration/d11` exists yet.
- Tests: `status.test.sh` all cases passed (exit 0); `it-titles`, `lane-setup`, `ocr-record`, `progress-sync`, `run-complete` and `with-browser-lock` `.test.sh` files all passed. The scripts print "all passed" without counts.
