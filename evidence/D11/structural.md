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

## T11.2

ocr of T11.2 (session 701a5ee9): complete, 7 files, 2 findings. `evidence/D11/ocr/T11.2-4a15a3f8.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `eslint.deps.config.js:123` | The adapter-import rule ignores every cockpit file; `lint:deps` loads only the deps config, and the cockpit rule ignores `*.props.ts` and props tests, so they can import an adapter folder unchecked | Valid (`src/ui/cockpit/drawers/*.props.ts` exist) | bug task T11.2-B1 |
| medium | bug | `eslint.deps.config.js:124` | `no-restricted-imports` does not see dynamic `import()`, so a file outside the adapter folder can load an adapter lazily unchecked | Valid (`eslint.estimates.config.js:36` already guards `import()` the same way) | bug task T11.2-B2 |

Commit `4a15a3f8`. Port types in `src/modules/market-data/provider/port.ts` (`ProviderDescriptor`, `ProviderSpan` `Closing{from,to}`|`Latest`, `ProviderObservation` `Quote{tradingDate, price, observedAt}`|`DailyBar{tradingDate, open, high, low, close}`, prices as decimal strings, `ProviderDiagnostic` closed union, `CredentialReader`, `ProviderAdapterModule`); `src/adapters/pricing/registry.ts` (`listAdapters`, `createAdapter`, `adapters` from `import.meta.glob`, empty until T11.4). No first-run passes.
- Subagent notes: case 4's test lives in `tools/adapter-import-rule.test.ts` (under `src/`, `lint:deps` followed its import of `eslint.config.js`); `eslint.cockpit.config.js` and `eslint.config.js` were edited too, because the cockpit rule's `no-restricted-imports` replaces the deps rule's options for cockpit files; `fetchClosingObservations` returns a Promise.

**T11.2-B1.** Finding: `lint:deps` loads only `eslint.deps.config.js`, whose adapter rule ignores `src/ui/cockpit/**`, and the cockpit rule ignores `*.props.ts` and props tests. Defect: a cockpit props file can import an adapter folder with no lint error. Cases: "it should fail the dependency lint when a cockpit props file imports an adapter folder"; "it should fail `lint:deps` (the deps config alone) when a cockpit file imports an adapter folder".
**T11.2-B2.** Finding: `no-restricted-imports` does not see dynamic `import()`. Defect: a file outside `src/adapters/pricing/` can load an adapter folder lazily with no lint error. Case: "it should fail the dependency lint when a file outside the adapters folder imports an adapter folder with a dynamic `import()`".

### T11.2-B1

ocr of T11.2-B1 (session 8bde2de4): complete, 2 files, no findings. `evidence/D11/ocr/T11.2-B1-660b36cf.json`.

### T11.2-B2

ocr of T11.2-B2 (session bf34c30a): complete, 2 files, no findings. `evidence/D11/ocr/T11.2-B2-b7e58c0b.json`.

**Suite run `t11.2-port-registry`** (browser-auto 468b5f01 chose the task tier: no changed path is on the full-tier list; no `e2e/d11` yet), at `b7e58c0b`: unit 270 files / 3302 tests pass; integration 163 / 398 pass; browser `@every-task` 5 pass (13.2 s); checks 14 of 14 exit 0. `run-complete.sh`: run complete.
