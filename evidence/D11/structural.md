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

## T11.6 — Schema 8: Daily Bars, provider provenance, the configuration store (Full)

Commits `e30ec6f2` (the task, 55 files) and `9dfc58ac` (follow-up in the same task: `e2e/d8/support.ts`'s R-new header now claims schema 9; a comment). `SCHEMA_VERSION` 8, `migrationChain` step 7, `v7-to-v8.ts`; `ObservationRecord` gains `bars: BarRevision[]` and `effectiveBarId`; `ObservationSource = 'Manual' | { provider }`; intentions gain `ProviderInitial`, `ProviderRefresh`, `ManualOverride`; `providerConfig` store with `ProviderConfigRevision { revisionId, revisionNumber, providerId, enabled, savedAt }` (the subagent's shape, for T11.8); `section.ts` codes `InvalidSource`, `IntentionSourceMismatch`, `InvalidObservedAt`, `BarOutOfOrder`. `tests/fixtures` unchanged (S2: no view shape changed).
- **Known failures carried to T11.6.1 and T11.6.2** (handoff rule): `verify:fixtures` ("no fixture for schema 8", "workspace-v8-seed6: no fixture") and `verify:capacity` ("basis measured at schema version 7, current is 8"). Unit and integration otherwise pass (integration 394 tests).
- **First-run passes:** case 3 (the migration coordinator already discards a failed candidate; mutation: skip `discardCandidate` in `block`, assertion failure) and case 6 (the chain already built it; mutation: `v7ToV8` empties `marks`, assertion failure). Logged in `tdd-log/T11.6.md`.
- **Placement:** cases 3 and 6 run through the app facade (`launchOn`) because `lint:deps` forbids a persistence test importing a coordinator; cases 4 and 5 are in `section.test.ts`.
- **Backup-area changes forced by the bump** (T11.14 owns the rest): `export-layout.ts` row 8 (as 7, without `providerConfig`), `SEED_MANIFEST_VERSIONS[8]`, `market-data/restore.ts` requires `bars` and `effectiveBarId` (Manual source only); `bench-generator.ts` emits empty bars (no version bump; T11.33).
- **Screen file touched:** `MarkEntry.tsx` gains `sourceWords`, printing the raw `ProviderId` for a provider Mark (unreachable today); `ReplayMarkResolution.source` is now a `string`. T11.12 and T11.18 replace both with provider-neutral words.
- **Existing tests rewritten for schema 8 (subagent's list):** a schema-7 backup now previews as a 7-to-8 step with `OlderSchema`; "newer" headers use 9; `schemaVersion` literals 7 to 8 in about 25 files; `seed-6.test.ts` compares stores with `revision`, `bars`, `effectiveBarId` and `providerConfig` set aside and reads saved answers from the fixture; `tests/integration/d8/backup.test.ts` I8.2 migrates first and answers the plan-departure prompt, and I8.3 compares `sectionDigests` instead of `fullDigest`; `d95/seed-6.test.ts` reads the owed debt from the fixture. Main-session note: T11.6.2 and T11.14 should bring these back onto `workspace-v8` and `backup-v8` (brief notes for both).
- **Browser (decision 143):** `e2e/d4/correct-mark`, `d9r2/editor`, `d8r/history` 6 pass; `e2e/d8/restore`, `after-restore`, `offline`, `responsive-a11y`, `d9r2/drafts`, `d4/runtime-failure`, `gaps`, `responsive-a11y`, `d5r/marks`, `durability` 37 of 38, the failure (R-new) fixed by `9dfc58ac` and `e2e/d8/restore.spec.ts` then 6 of 6.
- **Narrowed lookups:** S1 34 files (production readers left for T11.12: `trade-views.ts`, `replay-view.ts`, `assemble-replay.ts`, `market-data.ts`, `daily-review.ts:1267`, `held-review.ts:7`, `MarkEntry.tsx`); S3 27 files; N1 56 files (stale schema-7 comments in the fixture freezers and `verify-fixtures.ts`, for T11.6.2).
- **Suite run:** deferred to after T11.6.2 (main-session decision): the handoff runs nothing between T11.6 and T11.6.2, and a run before then fails the two known checks. One run with `browser-auto 492f956d` after T11.6.2 covers T11.6, T11.6.1 and T11.6.2.

## T11.6

ocr of T11.6 (session 87c2d81d): complete, 56 files, 2 findings. `evidence/D11/ocr/T11.6-9dfc58ac.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| high | bug | `src/modules/market-data/restore.ts:89` | The restore parser's Mark schema still requires `source: 'Manual'` and only `InitialManual` and `Correction`, so a schema-8 backup holding a provider Mark or a `ManualOverride` is rejected as MalformedRecord, while `section.ts` accepts them | Valid (not reachable until T11.9, T11.11 write such Marks, but the parser and the validator disagree in this commit) | bug task T11.6-B1 |
| medium | bug | `src/modules/market-data/section.ts:124` | Bar chains get no revision-number or `supersedes` check, as Marks do (`MarkChainBroken`), so a broken Bar history passes validation | Valid | bug task T11.6-B2 |

**T11.6-B1.** Finding: `market-data/restore.ts`'s strict Mark schema accepts only `source: 'Manual'` and `InitialManual`/`Correction`. Defect: a schema-8 backup with a provider Mark (`source: { provider }`, `ProviderInitial`/`ProviderRefresh`) or a `ManualOverride` revision fails preparation as MalformedRecord. Cases: "it should accept a provider Mark revision and a ManualOverride revision in a restore candidate"; "it should reject a provider intention with a Manual source in a restore candidate, as section validation does". Run after T11.6.1, before T11.6.2 (main-session order: T11.6's own bug tasks, then the fixture freeze).
**T11.6-B2.** Finding: `section.ts` checks Mark chains' revision numbers and `supersedes` links but not Bar chains'. Defect: a Bar chain with two revisions numbered 1, or a broken `supersedes` link, passes section validation. Case: "it should report a broken Bar chain, a repeated revision number or a missing supersedes link, as it does for Marks".
*T11.6-B1 done:* commit `fce0861c`. The restore parser's Mark schema accepts `'Manual' | { provider: string }` and the five intentions; a provider intention with a Manual source parses and is then refused by restore validation with `IntentionSourceMismatch`, as section validation does (one safeguard per risk; the subagent's choice, case 2 asserts the prepared result).

### T11.6-B1

ocr of T11.6-B1 (session fb332014): complete, 2 files, no findings. `evidence/D11/ocr/T11.6-B1-fce0861c.json`.
*T11.6-B2 done:* commit `9bd17043`. New issue code `BarChainBroken` (shape of `MarkChainBroken`); the Mark and Bar chain checks share one loop.

## T11.6.2 ordering (main-session decision)

T11.6.2 runs before T11.6.1, which is paused on Q3. The graph's "T11.6.2 blocked by T11.6.1" is ordering only (section 1.5: both checks fail at schema 8 until each lands); freezing the schema-8 fixtures needs no capacity basis. `verify:capacity` stays a known failure in every run until T11.6.1 lands.

### T11.6-B2

ocr of T11.6-B2 (session 7864e51d): complete, 2 files, no findings. `evidence/D11/ocr/T11.6-B2-9bd17043.json`.

## T11.6.2 — Fixtures frozen for schema 8, Manual content (Full)

Commit `1a5f3d2c`. New `tests/fixtures/workspace-v8/` and `backup-v8/`; new `tools/fixtures/freeze-migrated.ts`; `verify:fixtures` exits 0 at schema 8 (every Workspace fixture from v1 and `workspace-v7-seed6` migrates to equal views; every backup fixture restores with 0 repairs; `backup-v8` equals `workspace-v8`). No existing snapshot changed. Integration 396 pass; unit 3311 pass on a rerun.
- **How `workspace-v8` was made (main-session acceptance, recorded for review):** the from-scratch freezer no longer runs (its Sell is refused: the Journal now asks a Plan Departure Reason, the same D9.5 drift as Q3), so `workspace-v8` is `workspace-v7` opened and migrated by the release's own code. The breakdown asks for it "made by the app's own commands from `workspace-v7`'s content"; the main session takes the migration as meeting that and records it here. The old freezer stays with a header note.
- `verify-fixtures.ts` requires `workspace-v7-seed6` by name at every schema; the two-`StructureValue` snapshot check covers schema 7 and later; `BACKUP_SCHEMAS` is 3 to 8.
- Tests brought back onto the current fixture (`w8Device`, `w8Stack`): `d8/backup.test.ts` I8.2, I8.3 (`fullDigest` against `backup-v8` again, both files scanned), I8.4, I8.5 (`recovery-only.test.ts`); `workspace/backup.test.ts`'s manifest and Not Verified cases. Left on `workspace-v7` because they test the Journal seed 5 to 6 delivery: `seed-6.test.ts`, `d95/seed-6`, `d95/launch-seed`, `restore-seed`, `close-review`; the A7 restore previews stay valid as 7-to-8 Restores (T11.14 may add `backup-v8` ones).
- **Possible flake:** the first unit run, in parallel with the integration run, showed 1 failure that was not captured and did not repeat.

## T11.6.2

ocr of T11.6.2 (session 112648d5): complete, 9 files, no findings. `evidence/D11/ocr/T11.6.2-1a5f3d2c.json`.

**Suite run `t11.6-schema8`** (covers T11.6, T11.6-B1, T11.6-B2, T11.6.2; browser-auto 492f956d chose the full tier: `e2e/d8/support.ts` changed), at `1a5f3d2c`: unit 271 files / 3311 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.7 m), browser-2 79 pass (4.6 m), browser-3 55 pass (3.6 m), browser-4 193 pass, 4 skipped (5.6 m); checks 13 of 14 exit 0, `verify:capacity` the known failure until T11.6.1 (Q3). `run-complete.sh`: run complete.

## T11.3 — The Marketdata.app emulator (Standard)

Commit `1f4dee2b`. `tests/support/marketdata-emulator/` (`server.ts`, `state.ts`, `server.test.ts` 11 cases pass, `README.md` disclosure); `vite.config.ts`'s unit project now includes `tests/support/**/*.test.ts` (one line; the level stays Standard: a test-include change, not a build or delivery change). API: `startEmulator({token?})` → `{baseUrl, server, state, calls, close()}`; `state.setCandles`, `setOptionQuote`, `setLatestQuote`, `failPath(prefix, 429|401|500|'drop')` (once per call), `successStatus`; call log `{method, path, query, bearer}`, no token value. Listens on `listen(0)` only.
- Subagent notes: the docs give no 429 or 401 body, so the emulator sends `{s:'error', errmsg}` (a guess, stated in the README; T11.4 classifies by status only); 404's `nextTime` and `prevTime` are null; a subset of the option quote columns. Structural, written test-first; no mutation check.

## T11.3

ocr of T11.3 (session 6ba57cb6): complete, 4 files, 3 findings. `evidence/D11/ocr/T11.3-1f4dee2b.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `tests/support/marketdata-emulator/server.ts:73` | Bad percent-encoding in a symbol path makes `decodeURIComponent` throw inside the handler (candles and option routes), an uncaught exception | Valid | bug task T11.3-B1 |
| medium | bug | `tests/support/marketdata-emulator/server.ts:128` | The start promise has no path for the server's `error` event | Doubtful: only a bind failure (exhausted sockets, a sandbox) triggers it, which still fails the test loudly; not reachable in the app | tech debt |
| low | bug | `tests/support/marketdata-emulator/server.ts:130` | `listen(0)` could return 5175 if the OS's ephemeral range included it | Doubtful: macOS's range starts at 49152, and the test asserts the port is not 5175 | tech debt |

**T11.3-B1.** Finding: `decodeURIComponent` on a malformed symbol path throws inside the emulator's handler (candles and option-symbol routes). Defect: an uncaught exception that can fail the test worker instead of a reply. Case: "it should answer 400 for a symbol path with malformed percent-encoding, on the candles and the option quotes routes".

### T11.3-B1

ocr of T11.3-B1 (session 3ea2368e): complete, 2 files, no findings. `evidence/D11/ocr/T11.3-B1-3722983a.json`.
*T11.3-B1 done:* commit `3722983a`. A malformed symbol path gets 400 `{s:'error'}`, logged before decoding.

**Suite run `t11.3-emulator`** (browser-task; no `e2e/d11` yet), at `3722983a`: unit 272 files / 3323 tests pass; integration 163 / 396 pass; browser `@every-task` 5 pass (14.7 s); checks 13 of 14 exit 0, `verify:capacity` the known failure (Q3). `run-complete.sh`: run complete.

## T11.4 — The Marketdata.app adapter (Full)

Commit `ad9f7e6e`. `src/adapters/pricing/marketdata-app/` (`index.ts` named exports `descriptor`, `create`; `symbols.ts`, `map.ts`, `adapter.test.ts`, 11 cases against the emulator). First-run passes: case 3 (203 as 200; mutation `status !== 200`, assertion failure) and case 10 (no key, query or body in a diagnostic; mutation puts the URL in a diagnostic, assertion failure), both in `tdd-log/T11.4.md`.
- Subagent choices (implementation level, recorded for review): `maxInstrumentsPerRequest` 1 (candles and option quotes take one symbol), `maxSessionsPerRequest` 60 calendar days (the adapter has no calendar), `maxRequestsPerRecovery` 200; the bulk stock latest request is one request, not split; a stock's latest price is `last` (T11.24 may revisit); a 429, 401 or 403 stops the whole fetch with one diagnostic and no `Partial`; any other non-success status (including 402, the Free-plan refusal) is `Unreachable`; requests run one at a time; an option's `tradingDate` is the New York date of `updated`; kinds told apart by an OCC regex in `symbols.ts`.

## T11.4

ocr of T11.4 (session 7791d628): complete, 4 files, 5 findings. `evidence/D11/ocr/T11.4-ad9f7e6e.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `marketdata-app/index.ts:93` | A failed body read after 200/203 headers is swallowed into `{}`: no observation and no diagnostic; a bulk stock job reports every symbol `Unsupported` | Valid | bug task T11.4-B1 |
| medium | bug | `marketdata-app/index.ts:93` | The decoded body is not validated: JSON `null` or out-of-range timestamps throw in the mapping and abort the whole fetch | Valid (case 8 says no exception) | bug task T11.4-B2 |
| medium | bug | `marketdata-app/symbols.ts:6` | The option-root pattern `[A-Z]{1,6}` differs from the domain's `[A-Z0-9]{1,6}` (`src/domain/instrument/index.ts:37`), so a digit root (an adjusted contract) is sent to the stock endpoints | Valid | bug task T11.4-B3 |
| medium | bug | `marketdata-app/map.ts:11` | `decimalOf` mangles exponent forms (1e-21 → "0", 1e30 → "1e+3") and rounds near 1e-7 | Valid | bug task T11.4-B4 |
| medium | test | `marketdata-app/adapter.test.ts:36` | The "key nowhere in the URL" assertion can't fail on a `?token=` leak, because the emulator strips `token` before logging the call | Valid, test only | bug task T11.4-B5 |

**T11.4-B1.** Finding: `.catch(() => ({}))` turns a failed body read into an empty body. Defect: a dropped or truncated 200/203 response yields no observation and no diagnostic; in the bulk stock job every symbol is reported `Unsupported`. Case: "it should report Unreachable for the Instruments of a request whose body can't be read or parsed after a success status".
**T11.4-B2.** Finding: the decoded body is cast, not checked. Defect: JSON `null`, a body of the wrong shape, or an out-of-range timestamp throws and aborts the whole fetch, losing the other Instruments' results. Case: "it should report Unreachable for a request whose body has the wrong shape or an impossible time stamp, and keep the other Instruments' observations, with no exception".
**T11.4-B3.** Finding: the adapter's OCC root pattern omits digits. Defect: an option on an adjusted root (for example `AAPL1`) is asked for at the stock endpoints. Case: "it should ask for an option whose root has a digit at the option quotes endpoint, as the domain's Instrument key allows".
**T11.4-B4.** Finding: `decimalOf`'s exponent expansion. Defect: a provider number in exponent form becomes a wrong decimal string. Case: "it should spell out a provider number given in exponent form exactly, or refuse it as a diagnostic, never a wrong decimal".
**T11.4-B5.** Finding: case 1's URL assertion relies on the emulator's call log, which strips `token`. Defect: a key leaked into the query string would pass. Case: "it should fail case 1's check when the key is sent in the URL's query" (the log keeps the raw query for the check, or the test reads the raw request URL).

### T11.4-B1

ocr of T11.4-B1 (session 7da32355): complete, 2 files, no findings. `evidence/D11/ocr/T11.4-B1-57ca196f.json`.

### T11.4-B2

ocr of T11.4-B2 (session 1a70210a): complete, 3 files, 1 finding. `evidence/D11/ocr/T11.4-B2-77c2c645.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `marketdata-app/map.ts:25` | A row with a non-numeric time stamp inside well-shaped columns is skipped with no diagnostic; a string `updated` in a bulk answer becomes `Unsupported` | Doubtful: the recorded provider responses carry numeric stamps only; a skipped row leaves its key a gap and a Manual task, so nothing wrong is saved; the bulk label is a small mislabel. Not reachable as a defect today | tech debt |

### T11.4-B3

ocr of T11.4-B3 (session 5444b687): complete, 2 files, no findings. `evidence/D11/ocr/T11.4-B3-61def585.json`.

### T11.4-B4

ocr of T11.4-B4 (session a6246361): complete, 2 files, no findings. `evidence/D11/ocr/T11.4-B4-0f0ad23f.json`.
*T11.4 bug tasks done:* B1 `57ca196f` (an unreadable or non-object body after 200/203 is `Unreachable`); B2 `77c2c645` (`columnsOf` checks the columns; the mapping is in a try/catch that fails only that request `Unreachable`); B3 `61def585` (kind from the domain's `instrumentOf`); B4 `0f0ad23f` (`decimalOf` shifts the decimal point of `String(n)`, never rounds; always spells out, no new diagnostic); B5 `4e002374` (the emulator gains `rawUrls`, raw request URLs for key-leak checks only; case 1 asserts the canary is absent; proven to fail with a leaking URL).

### T11.4-B5

ocr of T11.4-B5 (session 5f0036bf): complete, 2 files, no findings. `evidence/D11/ocr/T11.4-B5-4e002374.json`.

**Suite run `t11.4-adapter`** (browser-auto 16b48cae chose the task tier), at `4e002374`: unit 273 files / 3339 tests pass; integration 163 / 396 pass; browser `@every-task` 5 pass (13.2 s); checks 13 of 14 exit 0, `verify:capacity` the known failure (Q3). `run-complete.sh`: run complete.

## T11.5 — The adapter conformance suite (Full)

Commit `ef853cb1`. `tests/conformance/pricing-provider.ts` (`conformanceChecks(module, harness)`, seven checks), `pricing-provider.test.ts` (runs every registry adapter; 10 pass), `broken-adapter.ts` (quotes with no stamp: the suite's stamp and decimal checks fail against it, proving it can fail); per-adapter harness `src/adapters/pricing/marketdata-app/conformance.fixture.ts` found by glob and paired by `providerId` (a registered adapter without one fails a case); `vite.config.ts` includes `tests/conformance/**/*.test.ts` in the unit project.
- Subagent notes: (1) the Marketdata.app adapter's Latest request for stocks is one bulk request while its descriptor says `maxInstrumentsPerRequest: 1`, so the suite checks the per-request bound only on Closing asks (for T11.24: either the descriptor allows bulk for Latest or the adapter splits); (2) the rate-limit check requires only that returned observations are right, not that earlier ones survive; (3) the bounds check counts calendar days.

## T11.5

ocr of T11.5 (session 29a9e6f3): complete, 5 files, 6 findings. `evidence/D11/ocr/T11.5-ef853cb1.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `pricing-provider.ts:212` | No scripted price needs exponent expansion (`0.0001` prints plainly), so a naive formatter passes the exact-decimals check | Valid | bug task T11.5-B1 |
| medium | bug | `pricing-provider.ts:187` | The bound check compares calendar days to `maxSessionsPerRequest`, which counts sessions, so a valid adapter cutting by sessions fails | Valid | bug task T11.5-B1 |
| medium | test | `pricing-provider.ts:157-158` | The rate-limit check passes an adapter that drops everything fetched before the 429 | Valid | bug task T11.5-B1 |
| medium | test | `pricing-provider.ts:170` | The instrument-bound check covers only Closing asks, hiding the bulk Latest request over `maxInstrumentsPerRequest` | Valid; needs an adapter or descriptor change too | bug task T11.5-B2 |
| medium | test | `pricing-provider.ts:90-91` | The scenarios ignore `descriptor.supports`, so a valid single-kind adapter fails | Valid | bug task T11.5-B1 |
| medium | test | `pricing-provider.ts:147` | The partial-answer check rejects an adapter that splits an option's span into several requests | Valid | bug task T11.5-B1 |

**T11.5-B1** (the round's test-only findings, one bug task). Defects: the exact-decimals check can't catch a naive float formatter; the sessions bound is checked in calendar days; the rate-limit check passes an adapter that drops earlier observations; the scenarios ignore `descriptor.supports`; the partial-answer check rejects an adapter that splits an option span. Cases: "it should fail an adapter that prints a small price in exponent form"; "it should count sessions, not calendar days, against maxSessionsPerRequest"; "it should fail an adapter that drops the observations fetched before a rate limit"; "it should run only the scenarios for the Instrument kinds the descriptor supports"; "it should accept an adapter that splits one Instrument's span into several requests when one of them fails".
**T11.5-B2.** Finding: the per-request Instrument bound is checked only on Closing asks. Defect: Marketdata.app's Latest stock request is one bulk request over its descriptor's `maxInstrumentsPerRequest: 1`, a bound the descriptor states and the adapter breaks. Main-session decision (implementation level, recorded for review): the descriptor's `bounds` gains a Latest bound (`maxInstrumentsPerLatestRequest`, defaulting to `maxInstrumentsPerRequest`); Marketdata.app sets it to a bulk size it supports and splits beyond it, so a routine press stays one request (A341). Cases: "it should check every request's Instruments against the descriptor's bound for its kind of ask, Latest included"; "it should split a Latest stock request larger than its bound".
*T11.5-B1 done:* commit `c6d1bf8c`. `SeenRequest` is `{instruments, span | null}`; sessions counted with the NYSE policy; variant adapters in `tests/conformance/variant-adapter.ts`.
*T11.5-B2 done:* commit `2dc617e2`. `ProviderDescriptor.bounds.maxInstrumentsPerLatestRequest?` (absent: `maxInstrumentsPerRequest`); Marketdata.app sets 100 (an assumption: the docs state no bulk limit) and splits beyond it.

### T11.5-B1

ocr of T11.5-B1 (session 48692650): complete, 5 files, 4 findings. `evidence/D11/ocr/T11.5-B1-c6d1bf8c.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `pricing-provider-variants.test.ts:28` | The exponent-price check needs a Stock: no option price prints in exponent form, so an option-only adapter with a naive formatter passes | Valid | bug task T11.5-B3 |
| medium | test | `pricing-provider.ts:323` | `spanOf`'s `slice(all.length - sessions)` wraps when the asked span exceeds the window's ~730 sessions, so a large `maxSessionsPerRequest` is never split-tested | Valid, latent (Marketdata.app asks 187) | bug task T11.5-B3 |
| medium | test | `pricing-provider.ts:180` | The rate-limit check assumes input-order fetching; the port doesn't require it | Valid | bug task T11.5-B3 |
| medium | test | `pricing-provider.ts:166-167` | The partial-answer check passes a split adapter that discards its successful chunks | Valid | bug task T11.5-B3 |

**T11.5-B3** (T11.5-B1's ocr round, test-only findings, one bug task). Defects: the exponent-price check is Stock-only; `spanOf` wraps silently past the window's sessions; the rate-limit check assumes input-order fetching; the partial-answer check passes a split adapter that drops its successful chunks. Cases: "it should fail an option-only adapter that prints a small price in exponent form"; "it should refuse loudly a bound larger than the scripted window can exercise"; "it should accept an adapter that fetches the rate-limited Instrument first, and fail one that drops what succeeded before the limit"; "it should fail a split adapter that drops the chunks that succeeded".

### T11.5-B2

ocr of T11.5-B2 (session 55ebff6a): complete, 6 files, no findings. `evidence/D11/ocr/T11.5-B2-2dc617e2.json`.
*T11.5-B3 done:* commit `9f6b9477`. Option-only exponent price (10^24: option mids come to cents, and exponent form starts at 1e21); `spanOf` throws past the window; the double records `succeeded()` Closing requests and the checks require those observations; the emulator gains `answered` (calls past scripted failures and the token check). Case 4's first run passed because its assertion was added during case 3; removed for a genuine red, restored (note row in `tdd-log/T11.5-B3.md`).

### T11.5-B3

ocr of T11.5-B3 (session 737b5b96): complete, 6 files, no findings. `evidence/D11/ocr/T11.5-B3-9f6b9477.json`.

**Suite run `t11.5-conformance`** (browser-auto a17f4b99 chose the full tier: `vite.config.ts` changed), at `9f6b9477`: unit 275 files / 3360 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.9 m), browser-2 79 (4.6 m), browser-3 55 (3.2 m), browser-4 193, 4 skipped (5.6 m); checks 13 of 14 exit 0, `verify:capacity` the known failure (Q3). `run-complete.sh`: run complete.

## T11.6.1 — Capacity basis re-measured at schema 8 (Standard)

Decision 146 (the user's answer to Q3, option a). `measure:capacity:reset-basis` rebuilt the basis at schema 8; the growth baseline (`bench/capacity-baseline.json`) was not touched and `measure:capacity:reset-baseline` was never run.

**What changed in the recipe** (`tools/capacity/measure-page.ts`, `profile.ts`; `MEASURED` totals unchanged: 25,000 Trades, 100,000 Position Changes, 200,000 Executions and Expirations, 100,000 reflections, 24,700 Close Reviews):
- Every Close Review is owed at the sale (`closeReview: Defer`, also on an Expiration) and then resolved in the next session's Review: per 500 Trades 415 answered (the 325 once completed at the sale, with their content, and the 90 answered later), 83 declined (75 and 8), 2 left Outstanding. `MEASURED`: `closeReviewDebtsAnswered` 4,446 to 20,501, `closeReviewDebtsDeclined` 395 to 4,100, `closeReviewDebtsOutstanding` 99.
- Every answered Close Review states its key lesson (required since Journal manifest 6; the old recipe omitted it for the ones answered later).
- A sale's Position Change Reflection is completed at capture (before: every exit and partial exit passed a decline, which D9.5 refuses; so did an Expiration). A sale that leaves the Plan owes its Plan Departure Reason, and an Expiration in the money its Expiration Reason: the tool records without it, and when the app answers `PlanDepartureReasonRequired` or `ExpirationReasonRequired` records again with a reason (no rule bypassed). Entries keep their split (the Open phase's 20% declines are entries; the Close and Option phases' entries still decline). `MEASURED`'s 65,000 and 15,000 stay: those kinds are priced from the Open phase's entries.
- A Hold that needs a reason gets one: the Review phase saves the Hold, and on `IntentRequired` saves it again with an intent.
- Removed because the change leaves them unused: `MEASURED.closeReviewsCompletedAtCapture` and `closeReviewsDeclinedAtCapture`, and the engine figures `closeReviewsCompletedAtCapture`, `closeReviewsDeclinedAtCapture`, `jsonBytesPerCloseReviewCompletedAtCapture`, `jsonBytesPerCloseReviewDeclinedAtCapture`, `bytesPerCloseReviewCompletedAtCapture`, `bytesPerCloseReviewDeclinedAtCapture`; the option phase's unused Close Review definition lookup.
- Outside the Files line, forced by the removal: `tools/bench/restore-checks.ts` (the benchmark projection prices the dataset's Close Reviews completed at the sale as answered and declined at the sale as declined, as decision 146 counts them; T11.33 owns the generator's own profile), its test, `tests/support/capacity-close-phase.ts`, and `tests/integration/d6` and `d7/capacity-profile.test.ts` (d6's split and projection cases now assert 20,501 / 4,100 / 99).
- `BYTES_PER_RECORD` for `providerConfig` (T11.14 note): not set. It is Restore's pre-flight quota estimate in `src/coordinators/workspace/restore.ts`, not read by the measurement tooling.

**New per-kind counts** (Close phase, 2,000 Trades): answered 1,660 (was 360 plus 1,300 completed at the sale), declined 332 (was 32 plus 300), Outstanding 8 (8); exits 4,000 Position Changes and 7,500 Executions; option phase 400 Expirations, 120 partial exits. Other phases unchanged: Open 400 Position Changes (320 completed, 80 declined), Review 2,000 Marks and 2,000 Actions, Debt 1,800 answered, 160 declined, 40 Outstanding.

**Figures** (largest engine, chromium):

| | schema 7 (committed basis) | schema 8 |
|---|---|---|
| projected Workspace bytes (M) | 912,516,132 | 956,902,345 (+4.9%) |
| required quota (3 × M) | 2,737,548,396 | 2,870,707,035 |

Moved figures: Mark 619 to 685 bytes, Action 1,922 to 2,047, Debt answered 2,744 to 3,064, exit Position Change 1,142 to 1,004 (Close-phase overhead ratio 1.64 to 1.44), Close Review answered 3,330 to 3,019, declined 2,719 to 2,384, Outstanding 1,494 to 1,313, Expiration 557 to 531, reflection completed at capture 1,404 to 1,501.

**Commands and exit codes**
- `npm run measure:capacity:reset-basis`: exit 0 ("M 956902345 bytes, required quota 2870707035 bytes"). Two earlier runs stopped before writing the basis: the first on a Close Review answer without the key lesson, the second I stopped myself after reading the manifest. The run that wrote the basis predates one pure refactor (the Close Review resolution moved into `closeReviewResolution`, an unused `slot` removed, to satisfy `no-nested-ternary`); the slots and answers are identical.
- `npm run verify:capacity`: exit 0 at schema 8.
- `npm run typecheck`: 0. `npx tsc6 --noEmit`: 0. `npm run lint`: 0 (2 existing warnings). `npm run lint:deps`: 0.
- `npx vitest run tools/` with the d4, d5, d6 and d7 capacity-profile tests: 19 files, 145 tests pass.


**Main-session check of the basis:** the subagent tidied `measure-page.ts` after the measurement, so I ran `measure:capacity:reset-basis` again on the committed code (exit 0): every JSON byte figure identical, only the engine's overhead ratios moved by under 1%, M 956,953,549 against the committed 956,902,345 (0.005%). The committed basis is kept; the rerun's file was discarded.

**ocr** (`ed17aa1b`): one Doubtful finding that can't happen today (a basis reset keeps unrequested engines; only chromium is in the basis) and one style finding, both to tech debt. No bug tasks.

**Suite run `t11.6.1-capacity`** (browser-task), at `ed17aa1b`: unit 284 / 3471 pass; integration 173 / 438 pass; browser `@every-task` 5 and `e2e/d11` 26 pass; checks 14 of 14 exit 0, `verify:capacity` included (the first run of D11 with no known failure). `run-complete.sh`: run complete.

## T11.7 — The credential store (its own database) (Full)

Commit `745ec5dd`. `src/persistence/credentials.ts`: `createCredentialStore({indexedDB, writeGate})` → `save`, `isSaved` (boolean), `readerFor(providerId)` (the only way the value leaves), `remove`, `removeAll`; writes recheck the write gate (`RuntimeNotWritable`), reads ungated. First-run passes: case 3 (mutation: `isSaved` returns the value cast, assertion failure) and case 5 (mutation: `read` returns null after a migration, assertion failure; the test runs the real `createCandidate`, `copySnapshot(migrationChain(7))`, `activateCandidate`). `CredentialReader` declared locally because `lint:deps` keeps persistence from importing the port (same shape).

## T11.7

ocr of T11.7 (session 77a61817): complete, 2 files, 3 findings. `evidence/D11/ocr/T11.7-745ec5dd.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/persistence/credentials.ts:32` | A rejected database-open promise stays cached, so the store never retries until reload | Valid (`persistence.ts:337` caches the same way) | bug task T11.7-B1 |
| medium | test | `src/persistence/credentials.test.ts:156` | The not-Writable test gives `current()` and `recheck()` the same value, so it passes if writes skip the re-run check | Valid, test only | bug task T11.7-B2 |
| medium | test | `src/persistence/credentials.test.ts:182` | The migration test doesn't prove the key isn't copied into the Workspace or the export | Doubtful: `copySnapshot` copies one named Workspace database and never opens `tj-credentials`; the export's exclusion is T11.14's case 3 | tech debt |

**T11.7-B1.** Finding: `connection ??= openDatabase(...)` keeps a rejected open. Defect: one transient open failure disables the credential store until reload. Case: "it should open the credential database again after a failed open".
**T11.7-B2.** Finding: the not-Writable test makes `current()` and `recheck()` agree. Defect: writes that read the cached state instead of rerunning readiness would pass. Case: "it should refuse a write when readiness rerun refuses, even if the cached state is Writable".
*T11.7-B1 done:* commit `a62d2204`. `open()` clears the cached connection when the open rejects.

### T11.7-B1

ocr of T11.7-B1 (session bba672e7): complete, 2 files, no findings. `evidence/D11/ocr/T11.7-B1-a62d2204.json`.
*T11.7-B2 done:* commit `c5933b03` (test only). First-run pass, flagged: `gated()` already called `recheck()`; mutation `writeGate.current() ?? write()` failed by assertion (`expected { kind: 'Saved' } to deeply equal { kind: 'RuntimeNotWritable', … }`); restored, note row in `tdd-log/T11.7-B2.md`.

### T11.7-B2

ocr of T11.7-B2 (session d61254b6): complete, 1 file, no findings. `evidence/D11/ocr/T11.7-B2-c5933b03.json`.

**Suite run `t11.7-credentials`** (browser-auto dcd0b3f8 chose the full tier: `src/persistence/credentials.ts`), at `c5933b03`: unit 276 files / 3368 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.7 m), browser-2 79 (4.6 m), browser-3 55 (3.2 m), browser-4 193, 4 skipped (5.7 m); checks 13 of 14 exit 0, `verify:capacity` the known failure (Q3). `run-complete.sh`: run complete.

## T11.8 — Market Data: configureProvider and getProviderConfiguration (Full)

Commit `5998073e`. `MarketData.configureProvider` (Enable with key, Disable; `Saved`, `Rejected` UnknownProvider/KeyRequired, `Conflict` with view, `RuntimeNotWritable`) and `getProviderConfiguration` (`Disabled`/`Enabled`/`NeedsSetup`, revision, `keySaved`); credential store wired in `compose.ts` from persistence's write gate; providers from `registry.ts`. Write order: Conflict check before any write; Enable commits the revision then saves the key, and Disable removes the key then commits, so a failure in between reads Needs Setup and a key is never left behind a Disabled revision. First-run passes: case 3 (mutation: revision stores `apiKey`, assertion failure) and case 5 (mutation: revision number fixed at 1, assertion failure). Notes: the head check is a read before the commit, not inside it (an in-tab race not covered); key trimmed, whitespace-only rejected; capability manifest rows left for T11.20.

## T11.8

ocr of T11.8 (session 3c88e3b0): complete, 4 files, 5 findings. `evidence/D11/ocr/T11.8-5998073e.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| high | bug | `src/app/compose.ts:18` | Importing `registry.ts` (which runs `import.meta.glob`) from `compose.ts` crashes plain-Node imports, breaking `verify:capabilities` | Valid (reproduced) | bug task T11.8-B1 |
| high | bug | `market-data.ts:524` | The expected-revision check is a read before a commit with `checks: []`; two concurrent calls both append the same revision number | Valid, narrow (double submit or two tabs) | bug task T11.8-B2 |
| high | bug | `market-data.ts:1136` | If the second of the two writes (revision, key) is refused by the rerun gate, the caller gets RuntimeNotWritable though the first write landed | Valid, narrow | bug task T11.8-B3 |
| medium | bug | `market-data.ts:531` | `deps.pricing!` with a config head but no `pricing` would throw | Doubtful: a head is written only with `pricing`, and `compose.ts` always passes it | tech debt |
| medium | bug | `compose.ts:129` | The two new facade operations aren't in `installedCapabilities` or a route | Deferred: the plan gives these rows to T11.20 (Part A) | dismissed (T11.20's scope) |

**T11.8-B1.** Finding: `compose.ts` imports `registry.ts`, whose `import.meta.glob` runs at load. Defect: `verify:capabilities` (plain Node) crashes with "glob is not a function". Case: "it should build the application under plain Node with the installed providers passed in".
**T11.8-B2.** Finding: the expected-revision check runs before a commit with no binding check. Defect: two concurrent configure calls both save the same revision number. Case: "it should save only one of two configure calls made against the same revision".
**T11.8-B3.** Finding: the second write's refusal is reported as RuntimeNotWritable after the first write landed. Defect: the result says nothing was written when the revision chain (or the key) changed. Case: "it should report what was written when readiness refuses between the revision and the key".
*T11.8-B1 done:* commit `10b58428`. `createApplication` takes `pricingAdapters` (default none); `src/main.tsx` imports the registry and passes them. `tools/compose-plain-node.test.ts` runs the verifier under plain Node.
Main-session decision (process, recorded for review): from `5998073e` until T11.20, `verify:capabilities` is a second known failure, exactly the two lines "facade exposes MarketData.configureProvider / getProviderConfiguration, which the manifest does not declare". Declaring them now would fail the verifier's "reachable from a route" check, because the Price data route is T11.20's, and T11.20 also needs `OverrideManualValuation` and `Provider` variants from later tasks. `tools/compose-plain-node.test.ts` pins those two lines as the only output; T11.20 changes it to empty output, exit 0.

### T11.8-B1

ocr of T11.8-B1 (session c4c76f16): complete, 3 files, no findings. `evidence/D11/ocr/T11.8-B1-10b58428.json`.
*T11.8-B2 done:* commit `07fdf0e4`. The revision commit carries a `BindingCheck` on the content revision read with the chain; an unrelated write in between triggers a reread and retry (up to 3) while the head is unchanged, else Conflict. Disable now commits the revision first, then removes the key (a losing Disable leaves the key untouched); the cost, a key left behind a Disabled revision when the removal is refused, goes to T11.8-B3.

### T11.8-B2

ocr of T11.8-B2 (session 264d8975): complete, 2 files, 1 finding. `evidence/D11/ocr/T11.8-B2-07fdf0e4.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `market-data.ts:1142` | Disable commits its revision then removes the key by provider id without rechecking the head, so a newer Enable's key saved in between is deleted | Valid, narrow (second tab or double submit) | bug task T11.8-B4 |

**T11.8-B4.** Finding: Disable's key removal isn't tied to its own revision. Defect: an Enable that commits and saves its key between a Disable's revision and its removal loses its key and reads Needs Setup. Case: "it should not delete the key of a newer Enable saved between a Disable revision and its key removal".
*T11.8-B3 done:* commit `05871748`. New result `PartlySaved {view, notApplied: 'KeySave' | 'KeyRemoval', refusal}`, with the view reread after the revision; `RuntimeNotWritable` only when nothing was written. `configureProvider` first removes a key left behind a Disabled head (`sweepLeftoverKey`). T11.20 and the screen handle `PartlySaved`.

### T11.8-B3

ocr of T11.8-B3 (session 1f17ee5e): complete, 2 files, no findings. `evidence/D11/ocr/T11.8-B3-05871748.json`.
*T11.8-B4 done:* commit `7c39bb4b`. `configureProvider` calls queue through one promise chain (`configureTurn`); the sweep runs inside the turn; Disable rereads the head before removing and skips the removal (returning `Saved` with the reread view) if a newer revision is head. Second tab: not reachable, since only the session holding the lifecycle lock is Writable (ADR 0008) and a non-Writable session's writes are refused.

### T11.8-B4

ocr of T11.8-B4 (session f18d8073): complete, 2 files, 1 finding. `evidence/D11/ocr/T11.8-B4-7c39bb4b.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `configure.test.ts:233` | The race test waits a fixed 50 ms for the Enable to finish, so on a slow machine it can pass without exercising the race | Valid, test only | bug task T11.8-B5 |

**T11.8-B5.** Finding: the race test sleeps 50 ms in place of "the Enable has finished". Defect: on a slow machine the test passes without the race occurring. Case: "it should not delete the key of a newer Enable saved between a Disable revision and its key removal" made deterministic with an explicit ordering hook, no elapsed time.
*T11.8-B5 done:* commit `0319e712` (test only). The 50 ms sleep is replaced by a save-finished hook raced against a fixed count of event-loop turns (the queued case can't signal). First-run pass, flagged: mutation 1 (pre-B4 behaviour) and mutation 2 (queue removed, recheck kept) both fail by assertion; restored, note rows in `tdd-log/T11.8-B5.md`.

### T11.8-B5

ocr of T11.8-B5 (session a6ad50fc): complete, 1 file, 1 finding. `evidence/D11/ocr/T11.8-B5-0319e712.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `configure.test.ts:244` | The 500-turn fallback is still a scheduling budget; an unserialized Enable needing more turns would let the old bug pass | Doubtful: a fixed turn count, the Enable needs a few IndexedDB turns, and both mutations failed by assertion; a correctly queued Enable can't signal, so some fallback is needed | tech debt |

**Suite run `t11.8-configure`** (browser-auto d42e74fc chose the full tier: `src/app/compose.ts`), at `0319e712`: unit 278 files / 3382 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.8 m), browser-2 79 (4.5 m), browser-3 55 (3.3 m), browser-4 193, 4 skipped (5.6 m); checks 12 of 14 exit 0: `verify:capacity` (Q3) and `verify:capabilities` with exactly the two undeclared configure operations (until T11.20), both known. `run-complete.sh`: run complete.

## T11.9 — Market Data: provider evidence, precedence and the closing stamp (Full)

Commit `45c300b3`. Pure `applyProviderEvidence({key, record, observations, providerId, sessionPolicy, now, newId})` → `{record, changed, diagnostics}` in `src/modules/market-data/provider-evidence.ts`. A Bar counts once `now` is at or past its session's completion; a quote counts when stamped at or after the close. Q2 (no bid, no Mark) is applied in the adapter (`map.ts`), so this function trusts the quote's price and checks only that it is a non-negative decimal. Diagnostics: `NotPublished` (before the close or before completion), `NoQuote` reused for a refused value (A339 names no bad-value kind). A non-session key is skipped silently; the caller must group by key (T11.10). First-run pass: case 8 (mutation: the Mark append clears acknowledgments, assertion failure). Every record passes `validateSection` in the tests.

## T11.9

ocr of T11.9 (session e026799f): complete, 2 files, 2 findings. `evidence/D11/ocr/T11.9-45c300b3.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `provider-evidence.test.ts:100` | The Manual-key test checks only a first Bar, not a changed Bar refreshing on a Manual key (case 5's "or refresh") | Valid, test only | bug task T11.9-B1 |
| low | test | `provider-evidence.test.ts:134` | The Bar completion boundary (20:30) is untested, so `>=` → `>` would pass | Valid, test only | bug task T11.9-B1 |

**T11.9-B1** (the round's two test-only findings, one bug task). Defects: a Manual key's Bar refresh is untested; the Bar completion boundary is untested. Cases: "it should refresh a changed Bar on a Manual key and leave its Mark untouched"; "it should accept a Bar exactly at its session completion and refuse it one moment before".
*T11.9-B1 done:* commit `901030f4` (test only). Both cases first-run passes, flagged: mutation 1 (skip the Bar chain on a Manual key) and mutation 2 (`>=` to `>` at completion) fail by assertion; restored, note rows in `tdd-log/T11.9-B1.md`. Two zero-test red rows (names with "it ") were removed from that log and a note row records it. The four `suite-runs/T11.9-*.txt` files are the T11.9 subagent's own `full-suite.sh` run, kept as found; the task's run of record is the main session's.

### T11.9-B1

ocr of T11.9-B1 (session cc76e667): complete, 1 file, no findings. `evidence/D11/ocr/T11.9-B1-901030f4.json`.

**Suite run `t11.9-evidence`** (browser-auto 99138930 chose the task tier: no full-tier path changed), at `901030f4`: unit 279 files / 3400 tests pass; integration 163 / 396 pass; browser `@every-task` 5 pass (14.9 s); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.10 — Market Data: recover fetches from the provider (Full)

Commit `4fc3e163`. `recover` reads `providerConfig` in the observation snapshot (R2; `read-session.test.ts` filters it from its baseline), then: `NotConfigured` (no or disabled head, or adapter not installed), `NeedsSetup`, `NotWritable` (write gate before the fetch, and the commit refuses after); asks the adapter for runs of consecutive completed-session gaps within earliest relevance (never a Manual key), cut by the descriptor bounds, latest sessions first, at most `maxRequestsPerRecovery` calls (a `Partial` diagnostic names the rest); groups observations by asked key into `applyProviderEvidence`; rereads saved keys and commits once with one binding check per changed key, retrying up to 3 times and dropping a key moved by a Manual save (A337); returns frames and gaps reread after the commit. Thrown adapter errors become diagnostics with no key text. Only a `Review` context fetches. `compose.ts` passes `pricing.adapters` and `writeGate` (outside the Files line). First-run pass: case 5 (mutation: drop all observations when any diagnostic, assertion failure).

## T11.10

ocr of T11.10 (session f39d9f9f): complete, 4 files, 5 findings. `evidence/D11/ocr/T11.10-4fc3e163.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| high | bug | `market-data.ts:720` | `maxRequestsPerRecovery` bounds adapter calls, but recover builds 60-session spans while the Marketdata.app adapter cuts 60-calendar-day jobs, so one call can cost two requests | Valid (severity likely lower: needs long gaps across many Instruments) | bug task T11.10-B1 |
| medium | bug | `market-data.ts:1330` | Recovery rereads only when something committed, so a fetch that writes nothing returns stale frames, revision and Manual tasks | Valid | bug task T11.10-B2 |
| medium | bug | `market-data.ts:721` | The write gate is checked once before the fetch loop, so later batches are still requested after the Workspace stops being Writable | Valid (wasted requests only) | bug task T11.10-B3 |
| medium | bug | `market-data.ts:756` | A Manual key still gets Bar revisions from a recovery | Wrong: A330 and T11.9 case 5 store a Manual key's Bar while its Mark stays untouched; A337 drops the Mark observation | dismissed |
| medium | bug | `market-data.ts:730` | The response filter admits keys from spans not sent in that call | Doubtful: they are still real gaps of the same Instrument; a provider answering with other gap dates is not seen | tech debt |

**T11.10-B1.** Finding: recover counts adapter calls against `maxRequestsPerRecovery` and builds spans of `maxSessionsPerRequest` sessions, while the Marketdata.app adapter cuts 60-calendar-day jobs. Defect: one call can cost two HTTP requests, so a recovery can exceed the provider bound. Case: "it should keep every adapter call to one request per Instrument when spans follow the descriptor bound".
**T11.10-B2.** Finding: the reread happens only after a commit. Defect: a recovery that writes nothing (a Manual save meanwhile, or retries exhausted) returns stale frames, revision and Manual tasks. Case: "it should return the current frames when a recovery saves nothing".
**T11.10-B3.** Finding: one write-gate check before the fetch loop. Defect: later batches are still requested after the Workspace stops being Writable. Case: "it should stop fetching once the Workspace stops being Writable".
*T11.10-B1, first attempt:* no commit. The red was genuine (60 sessions from 2026-11-02 across the holidays made 2 requests), but no calendar-day cut satisfies both the conformance suite's per-request session bound and "a span of `maxSessionsPerRequest` sessions is one request", and a session cut inside the adapter breaks `lint:deps`'s `only-market-data-sees-session-policy` (D4 A39). Main-session decision (implementation level, recorded for review): `ProviderAdapterOptions` gains an optional `sessionsBetween` that Market Data passes in from its session policy; the adapter cuts by sessions (weekday fallback past the policy's coverage or when absent). A39 stays intact; the descriptor bound becomes true.
*T11.10-B1 done:* commit `fef8a3d0`. `ProviderAdapterOptions.sessionsBetween?` passed by Market Data's `fetchFromProvider` and by the conformance suite's `create`; the adapter cuts by sessions (weekdays when absent). The older long-span adapter test now expects 2 weekday ranges instead of 3.

### T11.10-B1

ocr of T11.10-B1 (session f7998f83): complete, 5 files, no findings. `evidence/D11/ocr/T11.10-B1-fef8a3d0.json`.
*T11.10-B2 done:* commit `c562df0b`. `recover` rereads frames and gaps after every fetch that ran; this also covers the retries-exhausted path (not separately tested).

### T11.10-B2

ocr of T11.10-B2 (session 6507ca08): complete, 2 files, no findings. `evidence/D11/ocr/T11.10-B2-c562df0b.json`.
*T11.10-B3 done:* commit `64841cf3`. `fetchFromProvider` rechecks the gate before every adapter call after the first and returns `notWritable`; `recover` reports one `NotWritable`.

### T11.10-B3

ocr of T11.10-B3 (session 5219e118): complete, 2 files, no findings. `evidence/D11/ocr/T11.10-B3-64841cf3.json`.

**Suite run `t11.10-recover`** (browser-auto 2eb23a17 chose the full tier: `src/app/compose.ts`), at `64841cf3`: unit 279 files / 3412 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.5 m), browser-2 79 (4.3 m), browser-3 55 (3.1 m), browser-4 193, 4 skipped (5.5 m); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.11 — Market Data: the deliberate Manual override (Full)

Commit `1991e370`. `save`'s `OverrideManualValuation` is now installed (the `VariantNotInstalled` result and its test removed) and `prepareEffects` takes `{kind: 'OverrideManualValuation', price}`: a Manual revision with intention `ManualOverride`, `supersedes` the previous revision, no reason and no correction footprint; classification `ManualOverride`. New issue code `NothingToOverride` for no record, an acknowledged key with no Mark, or a Manual key. No recover change. First-run passes: case 2 (mutation: Manual precedence removed in `provider-evidence.ts`, assertion failure; the test drives `applyProviderEvidence`, the path recover saves through, because recover never asks for a Manual key) and case 4 (mutation: prepared intention `InitialManual`, assertion failure). Case 3's refusal was written during case 1, removed for a genuine red and re-added.

## T11.11

ocr of T11.11 (session a9d770e2): complete, 3 files, no findings. `evidence/D11/ocr/T11.11-1991e370.json`.

**Suite run `t11.11-override`** (browser-auto 858eac98 chose the task tier), at `1991e370`: unit 279 files / 3415 tests pass; integration 163 / 396 pass; browser `@every-task` 5 pass (15.1 s); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.12 — Frames, series and the replay view carry the source and the Bar (Full)

Commit `b91fe5a3` (26 files). `FrameMark` gains `observedAt` and `providerId?`; new `FrameBar` and `barOf(record)`; `MarkFrame` and every `SeriesPoint` gain `bar?` (the Available point also `observedAt`, which `daily-review.ts` needs for its `FrameMark`); `ReplayMarkResolution` gains `bar?: ReplayBar` and keeps `source` a string. Expectations updated in 13 UI and support test files, `market-data.test.ts`, `query.test.ts`, `recover.test.ts` and three integration query-count tests; hand-written v7-shaped records gain `bars: []`, `effectiveBarId: null`. No pinned digests; frozen fixtures untouched. First-run pass: case 3 (mutation: invent a Bar from the close, assertion failure). Browser (decision 143, data change only): `e2e/d8p/history`, `e2e/d8r/history`, `e2e/d9/replay`, `e2e/d95/replay`: 13 pass. Subagent question: `effectiveBarId` is not in the evidence digest or snapshot id.

## T11.12

ocr of T11.12 (session a4bf9eac): complete, 25 files, 1 finding. `evidence/D11/ocr/T11.12-b91fe5a3.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `market-data.ts:893` | The evidence digest and snapshot id don't cover the effective Bar, so a Bar-only refresh returns `SnapshotUnchanged` and the frame's Bar goes stale | Valid (spec line 95 binds frames to the selected evidence revisions) | bug task T11.12-B1 |

**T11.12-B1.** Finding: the digest omits the effective Bar. Defect: a Bar-only refresh (same close, different open, high or low) leaves the snapshot id unchanged, so a query holding it gets `SnapshotUnchanged` and a stale Bar. This also answers the subagent's question. Case: "it should change the snapshot when only the effective Bar changes".
*T11.12-B1 done:* commit `93fea401`. `effectiveBarId` joins the per-frame evidence in the digest (not `resolutionRevision`); a Bar change now counts as changed evidence for Daily Review's `ExpectedSnapshot`. The test seeds the Bar-only refresh through `persistence.commit` in the record shape `applyProviderEvidence` produces, since no public call re-saves a covered key's Bar. No browser spec uses the snapshot path.

### T11.12-B1

ocr of T11.12-B1 (session c69bd631): complete, 2 files, no findings. `evidence/D11/ocr/T11.12-B1-93fea401.json`.

**Suite run `t11.12-frames`** (browser-auto 4b643b76 chose the full tier: `src/ui/screens/trade-detail/test-support.ts`), at `93fea401`: unit 281 files / 3420 tests pass; integration 163 / 396 pass; browser-1 129 pass (5.7 m), browser-2 79 (4.6 m), browser-3 55 (3.2 m), browser-4 193, 4 skipped (5.8 m); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.13 — Daily Review open runs recovery first (Full)

Commit `4c606553`. `open` derives the eligible Trades' requirements (`deriveEligible`), runs `recover` once for the walked Instruments (`recoverForOpen`; skipped and `NotConfigured` synthesized when the configuration is Disabled; skipped with no Instruments), then values through a read session opened after it (`valueEligible`). Ready gains optional `diagnostics` (always set by `open`). A saving recovery moves the Workspace revision, so the coherence check reassembles once; diagnostics are held outside the retry so the provider is asked once. Marks and Action saves don't recover. First-run passes: case 3 (mutation: throw on Disabled or any diagnostic, failure by thrown error), case 4 (mutation: `readAfterSave` recovers, assertion failure), case 5's new test (mutation: Disabled skip removed, assertion failure). Pins: `d9`, `d9ar`, `d9r2`, `d95/pnl` open `meta.get` 14 → 15 plus `providerConfig.getAll: 1`; `d7/query-count` drops those two reads from its baseline. Deviation for review: R1 names the configuration read but not its snapshot's `meta.get` (`readSnapshot` always reads `meta`); a fetching open reads the configuration three times (open, recovery's snapshot, recovery's reread from T11.10-B2). Browser (decision 143): `e2e/d4/review`, `d4/gaps`, `d4/offline`, `d9/review`, `d95/marks-step`, `d7/marks-zero`: 9 pass; no e2e fixture configures a provider, so no spec reaches a network.

## T11.13

ocr of T11.13 (session b2cf8d0e): complete, 8 files, 2 findings. `evidence/D11/ocr/T11.13-4c606553.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `daily-review.ts:591` | Recovery runs once per open; a coherence retry that finds a newly required Instrument never recovers it | Valid, narrow (a Trade added in the same tab during the fetch) | bug task T11.13-B1 |
| medium | test | `tests/integration/d7/query-count.test.ts:76` | The baselines filter every `providerConfig` read, so nothing pins one configuration read for a many-Trade open | Valid, test only | bug task T11.13-B2 |

**T11.13-B1.** Finding: `recovery.diagnostics ??=` skips recovery on every coherence retry. Defect: an Instrument first required on a retry is never asked of the provider and gets a needless Manual task. Case: "it should recover an Instrument first required on a coherence retry, and only that one".
**T11.13-B2.** Finding: the baseline comparisons filter every `providerConfig` read. Defect: a per-Trade configuration read would pass. Case: "it should read the provider configuration once for an open with several Trades".
*T11.13-B1 done:* commit `d9664428`. `open` keeps an `OpenRecovery` holder (diagnostics so far, Instruments recovered); a retry recovers only newly walked Instruments and appends their diagnostics; `NotConfigured` appears once. No pin changed.

### T11.13-B1

ocr of T11.13-B1 (session 072405f4): complete, 2 files, no findings. `evidence/D11/ocr/T11.13-B1-d9664428.json`.
*T11.13-B2 done:* commit `da7db2ad` (test only, in `tests/integration/d7/query-count.test.ts`). First-run pass, flagged: mutation (an extra configuration read per walked Instrument) fails by assertion; restored, note row in `tdd-log/T11.13-B2.md`.

### T11.13-B2

ocr of T11.13-B2 (session 84a6f68b): complete, 1 file, no findings. `evidence/D11/ocr/T11.13-B2-da7db2ad.json`.

**Suite run `t11.13-open`** (browser-auto 1845f582 chose the task tier), at `da7db2ad`: unit 282 files / 3426 tests pass; integration 163 / 397 pass; browser `@every-task` 5 pass (12.7 s); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.14 — Backup and Restore: Bars, the configuration, no credential, version 8 (Full)

Commit `5828073e`. `providerConfig` joins the export layout and the `marketData` section (export, parse, measure, recheck); Restore calls `credentials.removeAll()` after every precondition and recheck, immediately before activation (both branches; a `RuntimeNotWritable` refusal drops the candidate); `providersNeedingSetup` fills `preview.providerNeedsSetup` with provider ids (latest revision only). Already present from T11.6, T11.6.2: Bars in observations, the v7-to-v8 transform, Bar and intention validation. First-run passes: cases 1, 3, 4, 7, 9 (mutations: `bars` dropped; `apiKey` stored; v7-to-v8 adds no `bars`; `removeAll` stubbed; `BarOutOfOrder` never true and the intention check inverted; all fail by assertion), and case 5's zero-request assertion proven separately (`validate` calls `fetch`). Deviations: an empty `providerConfig` count is left out of the header, manifest and result so the frozen `backup-v8` stays equal (Restore reads a missing count as 0); `bench-generator.ts` omits `providerConfig`; files outside the Files line (`export-layout.ts`, `workspace.ts`, `compose.ts`, `tests/support/stack.ts`, `bench-generator.ts`) and seven pins updated for the new store and database; the key stays deleted after a failed Restore (A334); Restore opens `tj-credentials` on every apply; no configuration-chain validation beyond the record schema; `BYTES_PER_RECORD` for `providerConfig` not set (0 in the capacity estimate, a note for T11.6.1).

## T11.14

ocr of T11.14 (session 7ff835a3): complete, 20 files, 2 findings. `evidence/D11/ocr/T11.14-5828073e.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/modules/market-data/restore.ts:97` | Restore checks each configuration revision's shape, not the chain; a restored chain with gaps or a high number breaks the next save's numbering and Disable | Valid (needs a hand-edited or corrupt artifact) | bug task T11.14-B1 |
| medium | bug | `src/coordinators/workspace/restore.ts:762` | `removeAll()` is not serialized with `configureProvider`; an Enable in flight can save its key after the clear | Valid, narrow | bug task T11.14-B2 |

**T11.14-B1.** Finding: no chain validation for restored configuration revisions. Defect: a chain not numbered 1..n makes the next save's number collide or fall below the head, so a Disable can report success while an older Enabled revision stays head. Case: "it should reject a candidate whose configuration revisions are not numbered one to n".
**T11.14-B2.** Finding: Restore's credential clear isn't serialized with `configureProvider`. Defect: an Enable in flight can save its key after the clear, so the restored configuration doesn't read Needs Setup. Case: "it should leave no key saved when an Enable is in flight during a Restore".
*T11.14-B1 done:* commit `a18ac55b`. `validateSection` checks the configuration chain (numbered 1..n after sorting, unique ids) and reports `ConfigurationChainBroken`; the session-policy recheck's one-store source in `workspace.ts` now answers only `observations`.

### T11.14-B1

ocr of T11.14-B1 (session b110814c): complete, 3 files, no findings. `evidence/D11/ocr/T11.14-B1-a18ac55b.json`.
*T11.14-B2 done:* commit `bc7dc0c4`. One queue for `configureProvider` and Restore's clear, kept in the credential store (`CredentialStore.exclusive`); Market Data's `configureTurn` replaced; Restore runs `removeAll` through the pointer switch inside it. The gate didn't refuse during apply (the session stays Writable until the final recheck), so the red was genuine.

### T11.14-B2

ocr of T11.14-B2 (session cddb1ef1): complete, 6 files, 2 findings. `evidence/D11/ocr/T11.14-B2-bc7dc0c4.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `market-data.ts:1281` | `configureProvider` dereferences `deps.pricing!` before validation, so without `pricing` Enable and an empty Disable throw instead of returning Rejected or Saved | Valid, narrow (`compose.ts` always passes `pricing`; a regression of T11.8's documented results) | bug task T11.14-B3 |
| medium | test | `backup-v8.test.ts:366` | The 200 ms fallback can release the held key save before Restore reaches `removeAll`, so a slow run passes without the queue | Valid, test only | bug task T11.14-B4 |

**T11.14-B3.** Finding: `deps.pricing!` is dereferenced before validation. Defect: without `pricing`, Enable throws instead of `Rejected` UnknownProvider and an empty Disable throws instead of `Saved`. Case: "it should reject Enable and save an empty Disable when Market Data has no pricing".
**T11.14-B4.** Finding: the Restore race test's 200 ms fallback. Defect: on a slow run the key save is released before `removeAll`, so the test passes without the queue. Case: the T11.14-B2 case made deterministic (released when Restore enters `credentials.exclusive`).
*T11.14-B3 done:* commit `040f10ae`. `configureProvider` enters `credentials.exclusive` only when `deps.pricing` exists.
*T11.14-B4 done:* commit `73069c91` (test only). The held key save is released when Restore asks for its turn (a spy on `exclusive`), with no timer. First-run pass, flagged: mutation (Restore's clear-and-switch outside `exclusive`) fails by assertion; restored, note row in `tdd-log/T11.14-B4.md`.

### T11.14-B3

ocr of T11.14-B3 (session dbd04a26): complete, 2 files, no findings. `evidence/D11/ocr/T11.14-B3-040f10ae.json`.

### T11.14-B4

ocr of T11.14-B4 (session c7b2a88a): complete, 1 file, no findings. `evidence/D11/ocr/T11.14-B4-73069c91.json`.

**Suite run `t11.14-backup`** (browser-auto 3d20b31d chose the full tier: `src/app/bench-generator.ts`), at `73069c91`: unit 283 files / 3438 tests pass; integration 163 / 397 pass; browser-1 129 pass (5.6 m), browser-2 79 (4.4 m), browser-3 55 (3.2 m), browser-4 193, 4 skipped (5.5 m); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.15 — The Restore preview says the key is needed again (Standard)

Commit `6566ae59`. `RestoreFlow.tsx` shows W168 ("Price data needs your API key again after the Restore.") after `PreviewContents` when `providerNeedsSetup` is non-empty; no provider name. First-run pass: case 2 (mutation: condition `true`, assertion failure). Browser (decision 143): `e2e/d8/restore`, `d8/responsive-a11y`, `d8/recovery-only`, `d8/shell`: 15 pass.

## T11.15

ocr of T11.15 (session 8f83afe0): complete, 2 files, no findings. `evidence/D11/ocr/T11.15-6566ae59.json`.

**Suite run `t11.15-restore-words`** (browser-task), at `6566ae59`: unit 283 files / 3440 tests pass; integration 163 / 397 pass; browser `@every-task` 5 pass (12.4 s); checks 12 of 14 exit 0, `verify:capacity` (Q3) and `verify:capabilities` (the two configure operations, until T11.20) known. `run-complete.sh`: run complete.

## T11.16 — The Price data page (Full)

Commit `4fb0682e`. `src/ui/price-data/PriceDataView.tsx` (W161, W162, W163, W164, W165, W166, W172), route `price-data` (`/price-data`, wide navigation only, read-only allowed, requiring the two configure operations, so hidden until T11.20), About link on narrow screens, `main.tsx` passes descriptors as `providers` (no registry import in `ui`). Cases 1, 2, 5, 6, 7, 8, 9 red then green; extra cases for `PartlySaved` and `Rejected`/`RuntimeNotWritable` (red then green). First-run passes: case 3 (mutation: field not cleared, assertion failure) and case 4 (mutation: W164 shortened, assertion failure). Words not in the plan (conflict, partly saved, rejected) and Disconnect only when Connected: queued as Q4 for the user. `verify:capabilities` now reports four lines until T11.20: the two facade lines and "route price-data requires absent capability" for each configure operation. Browser (decision 143): `e2e/d8/shell`, `d8/responsive-a11y`, `d1/responsive-a11y`, `d1/recovery-only`, `d1/readiness`: 15 pass.

## T11.16

ocr of T11.16 (session 678bc4af): complete, 8 files, 4 findings. `evidence/D11/ocr/T11.16-4fb0682e.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `PriceDataView.tsx:51` | A rejected save or first read isn't caught: no feedback, or "Loading…" for good | Valid | bug task T11.16-B1 |
| medium | bug | `PriceDataView.tsx:97` | Disconnect shows only when Enabled, so a Disabled view with the key still saved offers no retry | Valid | bug task T11.16-B2 |
| medium | bug | `PriceDataView.tsx:56` | W172 shows after any Saved Disable, even when the returned view is Enabled (a newer Enable won) | Valid, narrow | bug task T11.16-B3 |
| low | bug | `PriceDataView.tsx:80` | The heading shows the descriptor's label, the provider's name | Valid: the user's standing rule says screens say "pricing provider", never the provider's name; it overrides case 1's "drawn from the descriptor's label" | bug task T11.16-B4 |

**T11.16-B1.** Finding: a rejected save or first read is uncaught. Defect: no feedback after a failed save; "Loading…" stays after a failed first read. Case: "it should say so when the configuration cannot be read or saved". Words: the app's existing "Your journal couldn't be read. Nothing was changed." (no new words).
**T11.16-B2.** Finding: Disconnect only when Enabled. Defect: a Disabled view with the key still saved (a refused removal) offers no way to retry. Case: "it should offer Disconnect while a key is still saved, whatever the state".
**T11.16-B3.** Finding: W172 follows the change, not the returned view. Defect: after a Disable that lost to a newer Enable, "Disconnected. Key removed." contradicts the status. Case: "it should show the disconnect note only when the returned view is Disabled with no key".
**T11.16-B4.** Finding: the heading renders the descriptor's label. Defect: the provider's name appears on screen, against the user's standing rule (provider-neutral screen words). Main-session decision: the rule overrides case 1's "drawn from the descriptor's label"; the heading uses W161's page title and the status lines, and no label is rendered. Case: "it should show no provider name on the page".
*T11.16-B1 done:* `3e5d4ca3` (alert with the existing words on a failed read or save). *T11.16-B2 done:* `ab3d09c4` (Disconnect whenever `keySaved`). *T11.16-B3 done:* `26628807` (W172 only for a Disabled view with no key). *T11.16-B4 done:* `5dbbd302` (no label rendered; the section loses its accessible name; `PriceDataProvider.label` now unused).

### T11.16-B4

ocr of T11.16-B4 (session ba29803e): complete, 2 files, no findings. `evidence/D11/ocr/T11.16-B4-5dbbd302.json`.
(The ocr record filed under T11.16-B4 covers the range `4fb0682e..5dbbd302`, B1 to B4 together: no findings.)

**Suite run `t11.16-price-data`** (browser-auto 0d5a3a58 chose the full tier: `src/app/routes.ts`), at `5dbbd302`: browser all pass (129, 79, 55, 193 with 4 skipped); checks 12 of 14 (`verify:capacity` and `verify:capabilities`' four lines, known); **new failures**: unit `tools/compose-plain-node.test.ts` (pins the verifier's two lines, now four) and integration `d9/capabilities` I9.7, `d9ar/capabilities` I9AR.3, `d95/capabilities` I95.7 ("install every route requirement": `price-data` requires absent capabilities). Cause: T11.16's route requires the two configure operations, which only T11.20 declares.
Main-session decision (ordering, recorded for review): **T11.16-F1** pulls that part of T11.20 forward: the installed capability manifest declares `MarketData.configureProvider` and `MarketData.getProviderConfiguration` now, so the route is installed and reachable, `verify:capabilities` should exit 0 for these, and `compose-plain-node.test.ts` expects empty output. T11.20 keeps the rest (`OverrideManualValuation` on `save`, `Provider` on `recover`, the adapter list). The Price data page becomes visible in the sidebar and About from this point.
*T11.16-F1 done:* `7f7319fe`. Manifest declares `MarketData.configureProvider` and `MarketData.getProviderConfiguration` (no variants); `compose-plain-node.test.ts` expects empty stderr and exit 0; `verify:capabilities` exits 0 (26 operations, 11 routes). Red/green through I95.7 (manifest lines removed: `expected [ 'price-data' ] to deeply equal []`). The d9, d9ar and d95 capability tests needed no expectation change. Browser: 9 responsive/shell specs, 49 pass; no link-count expectation changed. Known failures from here: `verify:capacity` only.

### T11.16-F1

ocr of T11.16-F1 (session efc6179b): complete, 2 files, no findings. `evidence/D11/ocr/T11.16-F1-7f7319fe.json`.

**Suite run `t11.16-price-data-rerun`** (full tier) at `7f7319fe`: integration 163 / 397 pass; browser all pass (129, 79, 55, 193 with 4 skipped); checks 13 of 14 (`verify:capacity` known; `verify:capabilities` exits 0); **unit: 1 new failure**, `src/coordinators/workspace/workspace.test.ts` "should list exactly the public operations and variants through D8 …" pins the installed manifest, which now has the two configure operations. T11.16-F1 missed this pin.
**T11.16-F2** (main-session follow-on, structural): add `'MarketData.configureProvider': []` and `'MarketData.getProviderConfiguration': []` to that test's expected manifest. Verification: the test passes; the rest of the unit project is unchanged.
*T11.16-F2 done:* `61d32e63` (test expectation only). Full unit project at `61d32e63`: 284 files / 3455 tests pass; typecheck and lint exit 0. With the rerun's integration, browser and checks at `7f7319fe` (F2 changes one unit test only), T11.16 closes with `verify:capacity` as its only failure (known, Q3).

## T11.17 — The Marks step with fetched Marks (Full)

Commit `9045be8e`. Cases 1, 2, 3, 4, 8 red then green (plus a `review-drafts.test.ts` case for the override intention); first-run passes 5, 6, 7, 9, each with a mutation failing by assertion. Outside the Files line: `review-drafts.ts` and `useMarkDrafts.ts` (`saveEntries` picks each entry's intention; a fetched Review Date key now sends `OverrideManualValuation`). Diagnostic line (assumption, accepted by the main session): Unauthorized → W171, RateLimited → W160, Unreachable → W158, NotPublished → W159, one line in that order; Partial, NoQuote and the others show nothing (the missing cells stay to type, and each wording row names only these four). The all-fetched fold shows only in a writable Workspace. W167's time comes from a new `fetchedWords` in `marks-grid.ts` (no existing "Oct 14 4:16 PM" formatter); a note for T11.18. Case 9 reuses the existing out-of-date banner. The 15:30, 16:20 and 16:40 clock case is left to the browser suite (T11.22). Browser (decision 143): 23 Marks-step specs, 68 pass.

## T11.17

ocr of T11.17 (session d68802eb): complete, 8 files, 1 finding. `evidence/D11/ocr/T11.17-9045be8e.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `MarksStep.tsx:397` | A link into the Marks step (an Instrument's cell, the skipped sessions' columns) doesn't open a folded all-fetched step, so it does nothing | Valid: reachable from DayCard's "Add them" when today's Marks are fetched and earlier Marks have a gap | bug task T11.17-B1 |

**T11.17-B1.** Finding: the `go` handler never opens the all-fetched fold. Defect: on a day whose Review Date Marks were all fetched, "Add them" (earlier Marks missing) or a link to an Instrument's cell leaves the step folded and focuses nothing. Case: "it should open a folded all-fetched step when a link goes to a cell or the earlier sessions".
*T11.17-B1 done:* `edbb8bd0` (the `go` handler opens the fold; red seen for the cell link, the "Add them" scenario runs through the same line). Browser: d95 keyboard-day, marks-step; d9r2 grid, drafts, editor, responsive-a11y: 21 pass.

### T11.17-B1

ocr of T11.17-B1 (session 25f0e6e9): complete, 2 files, no findings. `evidence/D11/ocr/T11.17-B1-edbb8bd0.json`.

**Suite run `t11.17-marks-fetched`** (browser-auto db3c1852 chose the full tier: `src/ui/screens/MarksGrid.tsx`), at `edbb8bd0`: unit 284 / 3466 pass; integration 163 / 397 pass; browser all pass (129, 79, 55, 193 with 4 skipped); checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

## T11.18 — A Mark's source in Price History, the Replay and the grid (Standard)

First dispatch stopped before code: the replay view's Mark (`ReplayMarkResolution.mark`, built by `resolutionOf` in `assemble-replay.ts`) drops `observedAt` and `providerId`, and nothing in `SeriesPoint` or `FrameMark` marks a `ManualOverride`. Also: the Replay is given no time zone, and Price History would print "<provider id> · saved …" for a fetched Mark today.
Main-session decision (the plan's figure sources name `observedAt` and `providerId`, and case 3 needs the override visible; a plumbing widening, not a user decision): T11.18 may (1) add optional `observedAt` and `providerId` to `ReplayMarkResolution.mark` and fill them in `resolutionOf`; (2) add `overridden?: true` to Market Data's `FrameMark` and `SeriesPoint`, set in `resolve()` when the effective revision's intention is `ManualOverride`, carried to `ReplayMarkResolution.mark`, and kept out of the evidence digest (the revision number already binds it); (3) pass the Workspace time zone to the Replay through `ReplayDrawer`; (4) move `fetchedWords` to `src/ui/format.ts`. The Replay card's source goes in as a hover title, as in the Marks grid, so pinned row text stays.
Commit `3a93d42d` (19 files). Supporting cases (Market Data's `overridden`; the replay view's `providerId`, `observedAt`, `overridden`) and cases 1, 3, 2 (in that order: case 3 shares case 1's code), all red then green by assertion; no first-run passes. `overridden` stays out of the digest (it hashes revision ids only). The Replay card's source is the row's hover title (Manual rows get none, so the pinned text and snapshot stay). The Close Review walk's Replay also gets the time zone. "Overridden" is in Price History's title and accessible name, not a visible badge; the Replay card shows nothing for it. Left for later: `MarkEntry.tsx`'s `sourceWords` (outside the Files line). Browser (decision 143): 10 specs, 40 pass.

## T11.18

ocr of T11.18 (session 18caf85b): complete, 18 files, no findings. `evidence/D11/ocr/T11.18-3a93d42d.json`.

**Suite run `t11.18-mark-source`** (browser-auto 22bf2645 chose the full tier: `price-history.props.ts`), at `3a93d42d`: unit 284 / 3471 pass; integration 163 / 397 pass; browser all pass (129, 79, 55, 193 with 4 skipped); checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

## T11.19 — The live smoke test (Light)

Commit `553f5905`. `tools/smoke-provider.ts`, `npm run smoke:provider` (`node --env-file-if-exists=.env.local`; the script reads `MARKETDATA_TOKEN` from the environment only). Without the token: "skipped", exit 0. One live run: session 2026-11-27, 2 observations, 0 diagnostics; AAPL Daily Bar and `AAPL261231C00355000` mid 12.27 at 18:00Z (the 13:00 ET early close), matching the T11.2.5 recording. Token count over the output: 0 (an uncommitted checker run the same way); output in `suite-runs/t11.19-smoke.txt`. Named in no suite. Note: the contract expires 2026-12-31; after that the script exits 1 until the constant changes. Light: no ocr, no suite run.

## T11.20 — Capability variants and routes, Part A (Standard)

Commit `0c37e05a`. New `tests/integration/d11/capabilities.test.ts` (I11.8 Part A), red by assertion (`save` lacked `OverrideManualValuation`), then green. Manifest: `save` + `OverrideManualValuation`, `recover` = `['Provider']`, both configure operations (from T11.16-F1), `providerAdapters` = `['marketdata-app']` filled from the installed adapters (`installedCapabilities`' optional third parameter; `WorkspaceDeps.providerAdapters`; `compose.ts` imports no registry). The Review route presents the new `save` and `recover` variants. Outside the Files line: `workspace.ts` and its test pin. `verify-capabilities.ts` unchanged (its app has no adapters; the new test checks the list). Note for T11.31: the Review route's `recover` list will need `Provisional` too.

## T11.20

ocr of T11.20 (session 840fc6ab): complete, 6 files, no findings. `evidence/D11/ocr/T11.20-0c37e05a.json`.

**Suite run `t11.20-capabilities`** (browser-auto 89871a21 chose the full tier: `src/app/compose.ts`), at `0c37e05a`: unit 284 / 3471 pass; integration 164 / 398 pass; browser all pass (129, 79, 55, 193 with 4 skipped); checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

## T11.21 — Integration suite, Part A (Standard)

Commit `ccd9507a`. `tests/integration/d11/`: `support.ts` and I11.1 `recover` (10), I11.2 `manual-sticky` (2), I11.3 `acknowledge` (6), I11.4 `open-recovery` (4), I11.5 `closing-stamp` (3), I11.6 `configure` (7), I11.7 `backup` (1), I11.9 `query-count` (5), I11.10 `migration` (2); with I11.8, 10 files / 41 tests pass. Acceptance tests over existing code, so every case is a first-run pass; mutation checks for I11.1 (two), I11.2, I11.5 and I11.6 each failed by assertion (a removed expected-revision check failed nothing, because the commit's binding check still returns `Conflict`: recorded as not a valid mutation). Part A acceptance rows all show tests.
Main-session decision (plan text in conflict, recorded for review): I11.2's "a later recovery returns a different close and a changed Bar … the Bar refreshes" and I11.4's "a Bar changed by recovery after a form opened" can't happen through the facade, because `recover` asks only for keys with no effective Mark (I11.1, A330's "Manual keys never asked"). I11.1's rule stands; the Bar refresh on a Manual key is proven in `applyProviderEvidence` (T11.9-B1) and the Bar-only `ReviewChanged` at unit level (T11.12-B1). The suites prove the rest: I11.4 recovers an acknowledged key, so a Mark and its Bar arrive together and the save returns `ReviewChanged`. "Has not published" is reachable through the facade only as `NotPublished` for an option quote stamped before the close. A fetching `open` reads `providerConfig` three times (pinned; T11.13's recorded deviation).

## T11.21

ocr of T11.21 (session a9e03af5): complete, 10 files, 3 findings. `evidence/D11/ocr/T11.21-ccd9507a.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `query-count.test.ts:110` | R3 compares 1-entry and 2-entry transaction lists but never pins the absolute list, so "one snapshot" isn't held | Valid | bug task T11.21-B1 |
| medium | test | `closing-stamp.test.ts:13` | Quote fixture omits `mid`; the asserted 2.1 is also the bid/ask midpoint, so provider mid vs recomputed midpoint isn't told apart | Valid | bug task T11.21-B2 |
| medium | bug | `support.ts:79` | `seededWorld` (and `newWorld`) track the emulator and app only after seeding, so a throw leaks a listener and an open app | Valid (failure path only) | bug task T11.21-B3 |

**T11.21-B1.** R3 pins no absolute transaction list. Fix: pin it as R1 and R2 do (one snapshot, one commit).
**T11.21-B2.** The closing-stamp fixture's price equals the bid/ask midpoint. Fix: give the fixture an explicit `mid` different from the midpoint and assert it.
**T11.21-B3.** `seededWorld` and `newWorld` register the emulator and app after seeding. Fix: track each as soon as it exists.
*T11.21-B1 done:* `eafce991` (pins the save's own snapshot and commit and the full set of writes; mutation in the counted run failed by assertion). *T11.21-B2 done:* `80d39ceb` (mid 2.13; mutation `(bid+ask)/2` failed all three cases; the failure text was not read). *T11.21-B3 done:* `af5f7bdb` (`watch` registers the emulator and first app at once; a throwaway throwing-seed check showed the leak, then the fix).

### T11.21-B3

ocr of T11.21-B3 (session a599838f): complete, 3 files, no findings. `evidence/D11/ocr/T11.21-B3-af5f7bdb.json`.
(The ocr record filed under T11.21-B3 covers `ccd9507a..af5f7bdb`, B1 to B3 together: no findings.)

**Suite run `t11.21-integration-a`** (browser-auto 8267fb80 chose the task tier: tests only), at `af5f7bdb`: unit 284 / 3471 pass; integration 173 / 438 pass; browser `@every-task` 5 pass; checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

## T11.22 — Browser suite, Part A (Standard)

Commit `bd87d943`. `e2e/d11/`: `support.ts` (`forBothWidths` at 1280 and 375, the emulator fixture, canary key) and B11.1 `price-data`, B11.2 `review-fetched` (after the close, then 15:30, 16:20, 16:40), B11.3 `review-diagnostics` (W171, W160, W158, W159), B11.4 `override`, B11.5 `restore-key`, B11.6 `offline`: 26 tests pass. P188's hook: `withProviderBase` in `src/delivery/faults.ts` (`window.__tjProviderBase`, faults build only); `verify:no-fault-hooks` finds it in `dist-faults` and not in `dist`. `package.json`: `test:e2e:1` filters `e2e/d1/` (the old `e2e/d1` also matched `e2e/d11`; stage 1 still lists 129), `test:e2e:4` adds `e2e/d11` (about 6.3 min estimated, under 8). Mutation checks for B11.1, B11.4, B11.5 each failed by assertion. Notes: Chromium repeats a dropped GET once (the spec drops twice); offline counts GETs only (the preflight reaches loopback); every test reports as `support.ts:58`.
Gap (not an ocr finding, so tech debt per the standing rule): the Price data page's confirmation (`div.price-data-result`, tabindex -1) has no accessible name, so the shared `expectFocusOnNamed` can't be used; the spec checks focus and text directly. Added to `tech-debt.md`.

## T11.22

ocr of T11.22 (session 7615f147): complete, 11 files, 3 findings. `evidence/D11/ocr/T11.22-bd87d943.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `restore-key.spec.ts:36` | After Restore, Needs Setup and an empty field don't show the stored credential was removed | Valid | bug task T11.22-B1 |
| medium | test | `price-data.spec.ts:65` | Replace key never shows the second key replaced the first | Valid | bug task T11.22-B2 |
| medium | test | `offline.spec.ts:44` | Offline Marks check doesn't tie 29.50 to ABC and 41.50 to DEF | Valid | bug task T11.22-B3 |

**T11.22-B1.** restore-key doesn't prove the stored key was removed. Fix: a read-only probe of `tj-credentials` after the Restore (no key for the provider), before reconnecting.
**T11.22-B2.** price-data's Replace key doesn't prove the new key is used. Fix: after Replace, a fetch through the app whose request the emulator logs with the second key's Authorization (or a read-only probe of the store), before Disconnect.
**T11.22-B3.** offline's Marks check isn't per Instrument. Fix: assert ABC's Mark is 29.50 and DEF's 41.50.
*T11.22-B1 done:* `9705d692` (read-only `probe` of `tj-credentials`: one key before, none after; mutation `removeAll` no-op failed by assertion; counts only, no key printed). *T11.22-B2 done:* `f4905ad7` (store probe: the stored key equals the second key, compared as a boolean; the page makes no fetch for the emulator to log; mutation "Replace keeps the old key" failed). *T11.22-B3 done:* `240b49c7` (ABC `[29.5]`, DEF `[41.5]` from the stored observations by Instrument). `e2e/d11`: 26 pass.

### T11.22-B3

ocr of T11.22-B3 (session bb15b824): complete, 3 files, no findings. `evidence/D11/ocr/T11.22-B3-240b49c7.json`.
(The ocr record filed under T11.22-B3 covers `bd87d943..240b49c7`, B1 to B3 together: no findings.)

**Suite run `t11.22-browser-a`** (browser-task), at `240b49c7`: unit 284 / 3471 pass; integration 173 / 438 pass; browser `@every-task` 5 and `e2e/d11` 26 pass; checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

## T11.23 — Part A gate (light)

Unused-code audit started at `240b49c7` (range `a99e84ac^..240b49c7`).

**Unused-code audit** (fresh general-purpose agent, medium effort; proofs in a scratch clone at `240b49c7`: with all five deleted, typecheck and lint exit 0, unit 284 / 3470 pass, integration 173 / 438 pass). All five are D11 code:
1. The provider label chain: `PriceDataProvider.label` (`PriceDataView.tsx:13`), `ProviderConfigurationView.label` and its lookup (`market-data.ts:365`, `:567`, `:568`, `:572`), `ProviderDescriptor.label` (`port.ts:13`) and its value (`marketdata-app/index.ts:22`); unused since T11.16-B4.
2. `createAdapter` (`src/adapters/pricing/registry.ts:17`), T11.2; the app calls `adapter.create` directly.
3. `FrameMark.providerId` (`records.ts:97`, `:127`; set at `daily-review.ts:90`), T11.12.
4. `MarkFrame.bar` (`market-data.ts:218`, `:890`), T11.12; the digest's `effectiveBarId` stays, so a Bar-only change still changes the snapshot.
5. `ReplaySource.providerId?` (`price-history.props.ts:18`), T11.18.
Left out as Part B's: `SeriesPoint.bar`/`FrameBar` (T11.30), `ReplayMarkResolution.bar`/`ReplayBar` (T11.28, T11.29), the Latest path (T11.24), `Provisional` (T11.24, T11.31). Not counted: `AppShell.tsx:539`'s optional Price data screen (copies Backup's; tech debt); exports used only in their own file (only the keyword is extra).
**T11.23-F1** (Full, deletions only) removes the five with their tests. Main-session note: items 2, 3 and 4 were asked for by T11.2 case 3 and T11.12 cases 1 and 2, but nothing outside tests reaches them; the audit rule removes D11 code nothing reaches, and the plan's remaining text that names `view.label` (T11.16 case 1) is superseded by T11.16-B4.
Also found: `MarkEntry.tsx`'s `sourceWords` is reached (the cell editor for a fetched Mark on an earlier session, or in a read-only Workspace) and prints the raw provider id ("marketdata-app"), against the provider-neutral rule. The plan has T11.12 and T11.18 replace `sourceWords`; neither did (outside their Files lines). **T11.23-F2** (Full) carries that out: `MarkEntry` shows W167 for a fetched Mark through `fetchedWords`.
*T11.23-F1 done:* `12cc3d32` (the audit patch applied cleanly; plus one stale comment in `records.ts` reworded). Typecheck, tsc6, lint, lint:deps, verify:capabilities exit 0; unit 284 / 3470, integration 173 / 438 pass; `e2e/d11/price-data` 4 pass.

### T11.23-F1

ocr of T11.23-F1 (session de2bd9ef): complete, 22 files, no findings. `evidence/D11/ocr/T11.23-F1-12cc3d32.json`.
*T11.23-F2 done:* `5e612ddd`. Red by assertion (`'$50.00 · marketdata-appCorrect'` lacked W167), then green; `MarkEntry`'s status line and cell title use `fetchedWords(observedAt, timeZone)` for a fetched Mark, "Manual" unchanged. Browser: `e2e/d11` override, review-fetched, review-diagnostics, offline; `d4/correct-mark`; `d9r2/editor`: 25 pass.

### T11.23-F2

ocr of T11.23-F2 (session 66ebecca): complete, 2 files, no findings. `evidence/D11/ocr/T11.23-F2-5e612ddd.json`.

**Gate run `t11.23-gate-a`** (browser-full), at `5e612ddd`: unit 284 / 3471 pass; integration 173 / 438 pass; browser-1 129 (5.5 min), browser-2 79 (4.4 min), browser-3 55 (3.1 min), browser-4 219 with 4 skipped (6.0 min, `e2e/d11` included; no stage above 8 minutes, so no browser-5); checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete.

**Critic-1** (`evidence/D11/critic-1.md`, at `cb5e0530`: app code as at `5e612ddd`): all four flows PASS; 1 moderate, 3 low. The critic applied "moderate to tech debt", which is not this deliverable's rule (the handoff and `critic-brief.md`: high and moderate are fixed, then a full run and a fresh critic); its severities stand.
- Defect 1 (moderate): W167's "fetched <time>" shows the session's close instant (`observedAt`, A332), e.g. "fetched Oct 12 4:00 PM" for a Mark fetched Oct 13 at 4:40 PM. The code follows the plan (W167 approved; T11.17 and T11.18 name `observedAt`); a fix changes the words or the figure source, so it is a user decision: queued as Q5 in `DECISIONS-PENDING.md`. T11.23 is paused on it, and every Part B task waits on T11.23.
- Defects 2, 3, 4 (low): to `tech-debt.md`.

### Critic cost

| Critic | Gate | Tokens | Tool calls | Duration | Brief version | Defects |
|---|---|---|---|---|---|---|
| critic-1 | T11.23 | 177,712 | 155 | 12 min 36 s | critic-brief.md (2026-10-24 helpers rule), D11 Part A | 1 moderate, 3 low |
| critic-2 | T11.23 | 161,173 | 199 | 10 min 33 s | critic-brief.md (2026-10-24 helpers rule), D11 Part A | none |
| critic-3 | T11.36 | 142,290 | 101 | 9 min 23 s | critic-brief.md (2026-10-24 helpers rule), D11 Part B (flows, helpers and the not-defects list swapped for Part B; `test-results/critic-d11-3/brief.md`) | 2 moderate |
| critic-4 | T11.36 | 153,873 | 163 | 19 min 24 s | as critic-3 (`test-results/critic-d11-4/brief.md`) | 1 high (FAIL) |
| critic-5 | T11.36 | 152,271 | 101 | 22 min 54 s | as critic-3 (`test-results/critic-d11-5/brief.md`) | 2 moderate |

**T11.23-F3** (main-session decision, after the advisor's check): T11.23-F1 removed `MarkFrame.bar`, but T11.12 case 2 asks for "a `ResolveFrames` frame … the session's effective Bar", and AC-MARK-006's evidence is "input frames" (completed in D12, which reads same-date Bars from frames; the acceptance row "Same-date Bars are in the frames"). The audit's Part B exemption missed this later-deliverable use. F3 restores `MarkFrame.bar` and its tests, exactly as before F1.
*T11.23-F3 done:* `545e727c`. Red by assertion (`expected undefined to match object { revisionNumber: 1, … }` from the restored `frame.bar` assertion), then green; restored `MarkFrame.bar`, its fill, and the assertions F1 removed (including `ReviewChanged`'s `bar: { close: '52' }`). Typecheck, tsc6, lint, lint:deps exit 0; unit 284 / 3471, integration 173 / 438 pass.

### T11.23-F3

ocr of T11.23-F3 (session be3bf1e3): complete, 3 files, no findings. `evidence/D11/ocr/T11.23-F3-545e727c.json`.

**Suite run `t11.23-f3`** (browser-task), at `545e727c`: unit 284 / 3471 pass; integration 173 / 438 pass; browser `@every-task` 5 and `e2e/d11` 26 pass; checks 13 of 14, `verify:capacity` known (Q3). `run-complete.sh`: run complete. T11.23 now waits on Q5 (critic-1's moderate defect); every Part B task waits on T11.23; T11.6.1 waits on Q3. Nothing else is unblocked.

## T11.6.1

ocr of T11.6.1 (session 23095d54): complete, 9 files, 2 findings. `evidence/D11/ocr/T11.6.1-ed17aa1b.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `tools/capacity/profile.ts:176` | A basis reset keeps unrequested engines' measurements; `project` would accept an old-recipe measurement, mixing recipes | Doubtful: the committed basis holds only chromium, re-measured here; only a later one-engine refresh of a multi-engine basis could reach it | tech debt |
| low | maintainability | `tools/capacity/measure-page.ts:670-671` | Nested ternaries for `outcome` and `bucket` | Valid, style only | tech debt |

### T11.23-B1

ocr of T11.23-B1 (session 290598e3): complete, 18 files, no findings. `evidence/D11/ocr/T11.23-B1-890e023c.json`.

**T11.23-B1** (critic-1 defect 1, moderate; the user's answer to Q5, option (b)): commit `890e023c`. W167 now says "Pricing provider · close of <Mon> <D>", the session's date in America/New_York, in the Marks grid's cell title, Price History, the Replay's session card and the Mark editor; `fetchedWords(observedAt, timeZone?)` became `closeOfWords(observedAt)` and the `timeZone` plumbing only it used was removed (Price History keeps `timeZone` for "Manual · saved"). Three cases red then green (case 3 in four places); no first-run passes. Browser (decision 143): `e2e/d11` and `e2e/d8p`, `e2e/d8r` history, 29 pass. ocr: no findings.

**Gate run `t11.23-gate-b`** (browser-full, the one full run after the last fix; no separate quick run since ocr found nothing to fix), at `890e023c`: unit 284 / 3473 pass; integration 173 / 438 pass; browser-1 129 (5.9 min), browser-2 79 (4.5 min), browser-3 55 (3.1 min), browser-4 219 with 4 skipped (6.0 min); checks 14 of 14 exit 0. `run-complete.sh`: run complete.

**Critic-2** (`evidence/D11/critic-2.md`), at `890e023c`: **PASS**, no defects. C11.1, C11.2, C11.3, C11.4 and the narrow layouts pass; W167 now reads "Pricing provider · close of Oct 13" everywhere it shows. Critic-1's low defects 2, 3 and 4 seen again (already tech debt). Its other minor observations go to tech debt for review. **The Part A gate closes** after two critics.

## T11.24 — Market Data: Provisional Prices through recover with a Current context (Full)

Commit `64185682`. Seven cases; red by assertion for cases 1, 3, 4; first-run passes for cases 2, 5, 6, 7, each with a mutation check failing by assertion (a put in `fetchProvisional`; the closed-session guard removed; the error text in the `Unreachable` diagnostic; the Current branch asking the write gate; the price taken for any context). Case 7's first red came from a wrong test (a Current session's frame for its own latest completed date rightly carries the price), corrected to an earlier date. `ProvisionalPrice {instrumentKey, tradingDate, price, observedAt, providerId}`; `MarkFrame.provisional?` on read-session frames only (not `recover`'s or `query`'s frames); `RecoverResult.provisional?` on a Current context. One adapter call with every Instrument as `Latest`, deduplicated (the adapter splits bulk and per-contract). A quote is held only for the as-of exchange date and stamped before the close (A332); replaced unless older; dropped by the injected clock once the session completes. **Deviation:** after the close nothing is fetched and no diagnostic is reported (none of A339's fits); the buttons (T11.26, T11.27) decide from the clock. No capability rows needed (`verify:capabilities` exit 0). Browser: not run (no screen).

## T11.24

ocr of T11.24 (session eff65969): complete, 3 files, 4 findings. `evidence/D11/ocr/T11.24-64185682.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `market-data.ts:757` | `fetchProvisional` gates on the context's `asOf`, not the live clock | Doubtful: no caller yet; a quote stamped after the close is never held (A332) and held prices drop by the clock | tech debt; note for T11.26, T11.27 |
| medium | bug | `market-data.ts:773` | A negative `last` or `mid` could be held | Doubtful: never negative in practice; nothing is saved | tech debt |
| medium | bug | `market-data.ts:1215` | `historicalFrames` can attach a price to a Historical frame | Wrong: only the session's own date takes the Current context | dismissed |
| medium | test | `provisional.test.ts:128` | Completion assertions read frames before `recover`, so recover's own expiry isn't shown | Doubtful, style only: both expire through the same code | tech debt |

**ocr** (`64185682`): one Wrong finding dismissed; three Doubtful findings that can't happen today, to tech debt. No bug tasks.

**Suite run `t11.24-provisional`** (browser-auto 197f07ae chose the task tier), at `64185682`: unit 285 / 3480 pass; integration 173 / 438 pass; browser `@every-task` 5 and `e2e/d11` 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.25 — Trade Views: the provisional valuation of the Open list and Trade Detail (Full)

Commit `e4e320b7`. Eight cases; red by assertion for cases 1, 2, 3, 6; first-run passes for cases 4, 5, 7, 8, each with a mutation check failing by assertion (every frame valued at a fixed 52; `attentionOf` taking the provisional evaluation; an extra `historicalFrames` read; Market Data never dropping prices, a temporary edit restored with no diff). `ValuationOptions.provisional?: {asOf}`; `TradeValuation.provisional?: {state, evaluation, markValued, prices, pricesAt}` beside the Mark-based `state` and `evaluation`; `ProvisionalFigures {markValued, prices, pricesAt}` optional on `OpenCurrentFigures` and `OpenCurrentEvaluation`. Only `browseTrades` and `getTradeDetail` pass the option. A second `derive` runs at the exchange date; every provisional frame takes the as-of instant as its close, so a fill made today is valued, and a fallback Mark is re-dated to today (a Lot bought after Monday's close is valued against Monday's Mark). The synthetic revision (`revisionId 'provisional'`) shows only inside the provisional evaluation, never in `current.mark`.

*Main-session decisions:*
- **Names for T11.26 and T11.27:** the breakdown's `rows[].pricesAt` and `today.provisional[]` are `current.provisional.pricesAt` and `current.provisional.prices[]` (there is no `today` object). W178's date is the row's `expectedMarkDate`. Kept.
- **The meter reads the Provisional Price** on a provisional row, the Mark-based result as its earlier reading (no planned case; the subagent added assertions after a genuine red). Kept: U5 and A346 value the Trade page's risk and reward provisionally, and the meter is one of its figures; T11.27 labels it.

## T11.25

ocr of T11.25 (session 11dd0f47): complete, 4 files, 1 finding. `evidence/D11/ocr/T11.25-e4e320b7.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `trade-views.ts:918` | Trade Detail's `firstMarksDue` comes from the Mark-based evaluation, so a Trade opened today shows no provisional figures on its page while its Open row does | Valid | bug task T11.25-B1 |

**T11.25-B1.** Finding (ocr, Valid): Trade Detail swaps in the provisional evaluation but computes firstMarksDue (firstMarksDueOf, trade-views.ts about lines 531 and 918-921) from the Mark-based evaluation. For a Trade opened today the Mark-based P&L is AwaitingClose, so firstMarksDue stays set and the drawers that read it (pnl.props.ts line 52, conditions.props.ts, needs-you.props.ts, today.props.ts, plan-risk.props.ts) hide the provisional figures, while the same Trade's Open row shows them. provisional.test.ts checks a same-day opening only on the Open list. Case: "it should give Trade Detail of a Trade opened today the provisional figures, with no first Marks due while Provisional Prices value it".

*T11.25-B1 done:* `635bb193`. One case, red by assertion (`firstMarksDue` still present), then green; `firstMarksDue` is absent when `valuation.provisional` is present, otherwise unchanged. `src/coordinators` and `src/ui/cockpit`: 99 files / 1150 tests pass.

### T11.25-B1

ocr of T11.25-B1 (session 7e44631d): complete, 2 files, no findings. `evidence/D11/ocr/T11.25-B1-635bb193.json`.

**ocr:** T11.25 one Valid finding, bug task T11.25-B1; T11.25-B1 no findings.

**Suite run `t11.25-provisional-valuation`** (browser-auto 0f181ef5 chose the task tier), at `635bb193`: unit 286 / 3489 pass; integration 173 / 438 pass; browser `@every-task` 5 and `e2e/d11` 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.26 — The Open list: Get latest prices and provisional figures (Standard)

Commit `ccad2219`. Five planned cases plus one for the failed re-read screen state; red by assertion for cases 1 to 4 and the extra case; case 5 a first-run pass with a mutation check (the re-read kept the old rows; failed by assertion), after an invalid red from a regex typo in the test. New `src/ui/useLatestPrices.ts` (`{busy, failure, unavailable, press}`, `pricesAtLine`, `markAsOf`) and `src/ui/LatestPricesButton.tsx` (outside the Files line, shared with T11.27; `aria-disabled` so focus stays). Offline and failed re-read words in `evidence/D11/new-words.md`. Browser (decision 143): 12 spec files that assert on the Open list, 80 pass.

*Deviations recorded:*
- **Regular session:** `lint:deps` keeps the session policy out of `src/ui`, so the hook asks `MarketData.query({kind: 'ResolveSession'})` for today's close; no open-time check (a `Session` has no open instant), so a press before 9:30 is allowed (Market Data holds only quotes for the as-of date stamped before the close).
- **Precedence:** W175, then W174, then offline.
- **Instrument keys rebuilt in the UI** from the row's underlying and summary (`OpenTradeItem` carries no keys); matches `PlanForm`, the only creation path.
- **Routes:** the Trades route's requirement list doesn't name `MarketData.recover`, `query` or `getProviderConfiguration`; not edited (note for T11.31).
- Unauthorized shows W176; W178 once per row; the button's state ticks every 10 s and the session is resolved once per mount.

## T11.26

ocr of T11.26 (session 1b0f6e3f): complete, 5 files, 3 findings. `evidence/D11/ocr/T11.26-ccad2219.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `useLatestPrices.ts:101-102` | The session is resolved only on mount; a list left open overnight keeps the button off the next day | Valid | bug task T11.26-B1 |
| medium | bug | `TradeList.tsx:212` | Provisional figures never expire while the list stays mounted after the session completes | Valid | bug task T11.26-B2 |
| medium | bug | `useLatestPrices.ts:51` | The button is enabled before the open | Valid | bug task T11.26-B3 |

**T11.26-B1.** Finding (ocr, Valid): useLatestPrices resolves the session only on mount (src/ui/useLatestPrices.ts:101-102): today is set once per facade and never re-resolved, and inSession requires today.tradingDate === exchangeDateOf(now), so an Open list left open overnight keeps yesterday's session and the button stays off with W174 through the next trading day. Case: "it should enable the button again on the next trading day when the list stays open overnight".

**T11.26-B2.** Finding (ocr, Valid): Provisional rows and W157's line never expire while the Open list stays mounted (src/ui/screens/TradeList.tsx:212): useNow only changes the button's state and never re-reads, and the only re-read is a press, disabled after the close. The test for 'once the session completes' (TradeListLatestPrices.test.tsx about line 229) only swaps the mocked response and presses at 10:00, so the real path is untested; the provisional figures stay on screen after the session completes until a navigation or reload. Case: "it should show the Mark-based figures once the session completes while the list stays open".

**T11.26-B3.** Finding (ocr, Valid): inSession checks only the upper bound (src/ui/useLatestPrices.ts:51): the button is enabled before the open (for example 08:00 on a trading day), spending credits on prices not yet in the session. ResolveSession's answer carries only closeInstant, so the fix needs the regular session's open from Market Data. Case: "it should disable the button with W174 before the open". Market Data's `ResolveSession` answer gains the session's open instant (additive), so the screen needs no session policy (`lint:deps`).

*T11.26-B1 done:* `950e2543`. Red by assertion (the button stayed disabled on Wednesday), then green; the hook re-resolves the session when the exchange date changes, and a stale answer can't overwrite the new one. Browser: 4 Open list specs, 12 pass.

*T11.26-B2 done:* `4bb49513`. Red by assertion (the provisional line stayed after completion), then green. The session answer carries only the close, and completion comes 30 minutes later, so after the close the hook asks Market Data on each tick for the latest completed session as of now; when that is today's, it re-reads once (only if it saw the session before completion). The test's session double now names Tuesday's session only from its completion. Browser: 4 Open list specs, 12 pass.

*T11.26-B3 done:* `b94277ab`. Two cases red by assertion then green (the button disabled at 8:00 New York and enabled at the open; the `ResolveSession` answer names the open, 14:30Z on the early-close day 2026-11-27). The domain `Session` gains `open` (9:30 New York, in `createSessionPolicy`); Market Data's Session answer gains `openInstant`; the hook checks open ≤ now < close. Browser: 4 Open list specs, 12 pass.

### T11.26-B1

ocr of T11.26-B1 (session eb9ab839): complete, 2 files, no findings. `evidence/D11/ocr/T11.26-B1-950e2543.json`.

### T11.26-B3

ocr of T11.26-B3 (session a55607ad): complete, 6 files, no findings. `evidence/D11/ocr/T11.26-B3-b94277ab.json`.

### T11.26-B2

ocr of T11.26-B2 (session a2d76f0b): complete, 2 files, 2 findings. `evidence/D11/ocr/T11.26-B2-4bb49513.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `useLatestPrices.ts:123` | A tick on a later exchange date (asleep through completion) skips the completion check; yesterday's provisional figures stay | Valid | bug task T11.26-B4 |
| medium | bug | `useLatestPrices.ts:135` | The completion is marked consumed before a re-read that a loading list drops | Valid | bug task T11.26-B5 |

**T11.26-B4** (second round on T11.26). Finding (ocr of T11.26-B2, Valid): If the next tick falls on a later exchange date (a laptop asleep through the completion, resumed next morning), the completion watch in src/ui/useLatestPrices.ts (about line 123) returns early because today.tradingDate !== exchangeDate, and the session effect then loads the new day's session (or 'None' on a weekend) and overwrites watch.date, so no re-read happens and yesterday's provisional figures stay on screen until a press or reload. Case: "it should show the Mark-based figures when the screen wakes on a later day after the session completed".

**T11.26-B5.** Finding (ocr of T11.26-B2, Valid): The completion is marked consumed (watch.completed = date, src/ui/useLatestPrices.ts about line 135) before the re-read, even when the list is still loading; TradeList's reread applies results only in the Ready state (TradeList.tsx lines 95-98), so the re-read is dropped, and an initial read that straddles the completion can install pre-completion provisional figures that later ticks never refresh. Case: "it should re-read after the completion when the list was still loading at the completion".

*T11.26-B4 done:* `2a330916`. Red by assertion (the provisional line stayed on Wednesday 9:00), then green. The watch keeps the date seen before completion until a re-read follows; while a watched date is earlier than today or today's session has closed, each tick asks Market Data once for the latest completed session and re-reads once it reaches the watched date. Browser: 4 Open list specs, 12 pass.

*T11.26-B5 done:* `b7ba5c39`. Red by assertion (a dropped re-read left the pre-completion line), then green. `reread` now resolves to whether the list took the answer (from a ref of the settled state); the watch clears only after an applied re-read. A failed re-read of a Ready list counts as applied, since its "Couldn't refresh" notice shows (kept: the trader is told the figures are not current). `useLatestPrices`' `reread` is now `() => Promise<boolean>`; T11.27 must pass one that returns true only when its view took the answer. Browser: 4 Open list specs, 12 pass.

### T11.26-B4

ocr of T11.26-B4 (session 8c4e961f): complete, 2 files, no findings. `evidence/D11/ocr/T11.26-B4-2a330916.json`.

### T11.26-B5

ocr of T11.26-B5 (session 48d9345e): complete, 3 files, no findings. `evidence/D11/ocr/T11.26-B5-b7ba5c39.json`.

**ocr:** T11.26 three Valid findings, bug tasks T11.26-B1, T11.26-B2, T11.26-B3; T11.26-B2's review two Valid findings (second round), bug tasks T11.26-B4, T11.26-B5; T11.26-B1, T11.26-B3, T11.26-B4 and T11.26-B5 no findings.

**Suite runs:** `t11.26-open-latest` (browser-task) at `ccad2219`, all pass (unit 287 / 3495; integration 173 / 438; browser 26 and 31; checks 14 of 14), before the bug tasks. **`t11.26-open-latest-b`** (browser-task), at `b7ba5c39`: unit 287 / 3501 pass; integration 173 / 438 pass; browser 26 and 31 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.27 — The Trade page: Get latest prices and provisional figures (Standard)

Commit `18f16656`. Five planned cases plus one for the failed re-read screen state. Red by assertion for cases 1, 2, 3, 5; case 4 a first-run pass (shared button; mutation: the press guard stops checking `unavailable`, failed by assertion). **Flagged:** the extra failed re-read case's code was written with case 1's re-read, ahead of its case; first-run pass with a mutation check (`setRereadFailed(false)`, failed by assertion), logged as such. The hook runs at the top of `TradeDetailOf`; the button and W157's line sit in `TradeDetail.tsx` above `<Cockpit>` (`Cockpit.tsx` outside the Files line); keys from `view.positions` plus the Underlying; the re-read is in place (no Loading, an unsaved reflection stays) and resolves true only when taken. Button on an Open page only, not Settlement Due (no test for that exclusion). W178 reads "$53.00 · mark as of Oct 14". New words "Couldn't refresh the page. These are the earlier figures." in `new-words.md`. Browser (decision 143): 20 spec files over the Trade page and its drawers, 126 pass. Note for T11.31: the Trades and Trade page routes don't name `recover`, `query` or `getProviderConfiguration`.

## T11.27

ocr of T11.27 (session b8aa6c3d): complete, 4 files, 1 finding. `evidence/D11/ocr/T11.27-18f16656.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `TradeDetail.tsx:146` | A press while the first replay is Pending drops its answer; a failed refresh leaves the replay Pending | Valid | bug task T11.27-B1 |

**T11.27-B1.** Finding (ocr, Valid): Pressing Get latest prices while the Trade page's first replay read is still Pending (src/ui/screens/TradeDetail.tsx about line 146) bumps the request counter, so the first read's answer is dropped; reread accepts any Ready page, including one whose replay is Pending, and on failure (Detail not Ready, an exception, or the Moved retries run out) only sets rereadFailed and never replaces the Pending replay, so the Journal and Price History stay Pending with the couldn't-refresh line. Case: "it should finish loading the replay when a refresh pressed during its first read fails".

*T11.27-B1 done:* `78b7357c`. Red by assertion (the Journal drawer still Loading after the failed refresh; an earlier red run was the test's own ambiguous query), then green. When a re-read applied nothing, the page was Pending and the press is still the latest request, the page becomes Ready with no replay, so the drawers show what the Detail holds beside the couldn't-refresh line. Browser: 4 history and states specs, 9 pass.

### T11.27-B1

ocr of T11.27-B1 (session a430b4df): complete, 2 files, no findings. `evidence/D11/ocr/T11.27-B1-78b7357c.json`.

**ocr:** T11.27 one Valid finding, bug task T11.27-B1; T11.27-B1 no findings.

**Suite runs:** `t11.27-trade-latest` (browser-task) at `18f16656`, all pass (unit 288 / 3507; integration 173 / 438; browser 5 and 26; checks 14 of 14), before the bug task. **`t11.27-trade-latest-b`** (browser-task), at `78b7357c`: unit 288 / 3508 pass; integration 173 / 438 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.28 — The replay's sessions carry each Bar (Full)

Commit `520c809e` (tests only; no production change). **All three cases first-run passes**, because T11.12 (with T11.23-F3) already carries the Bar through `assemble-replay.ts`; each with a mutation check failing by assertion (`...bar` removed from the Available resolution; `frameOf` taking the Bar's high; a second series read over another range — a repeat of the same call is cached by the read session and invisible to the store). New `tests/integration/d11/replay-bars.test.ts` (real facade, emulator). The Bar is `sessions[].marks[].resolution.bar` (`ReplayBar {open, high, low, close, revisionNumber, source, savedAt}`), not on the Mark itself; an option's contract has none, its Underlying's marks carry it. Browser: not run (no screen).

## T11.28

ocr of T11.28 (session d3b43114): complete, 1 file, no findings. `evidence/D11/ocr/T11.28-520c809e.json`.

**ocr** (`520c809e`): no findings.

**Suite run `t11.28-replay-bars`** (browser-auto 0d82dd08 chose the task tier), at `520c809e`: unit 288 / 3508 pass; integration 174 / 441 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.29 — Candles in the Replay chart (Standard)

Commit `7da10cb6`. Five planned cases plus one (the switch hidden on a Trade with no Bar session). Red by assertion for cases 1 to 4; case 5 and the extra case first-run passes with mutation checks failing by assertion (the switch state in a module variable; empty card Bar rows; `hasBars: true`). Candles from the stock instrument's `resolution.bar` (the stock, or the option's Underlying, as the chart draws today), only beside an Available Mark; the price range always includes each Bar's high and low, so the switch rescales nothing; the slider's session keeps its ring on the Mark; hollow body when up, filled when down. The description sits on each session's hit button through `aria-describedby`, only while candles are on (the plot is `role="img"`). The switch state lives in `CorridorPlot`, so it resets each time the Replay opens; 32 px high, 44 px on touch. Unlisted words (the card's "BREN Bar" row and the candle description) added to `new-words.md` by the main session. No fixture has a Bar, so no browser spec shows a candle yet (T11.35). Browser (decision 143): 18 Replay spec files, 86 pass.

## T11.29

ocr of T11.29 (session 7f81a013): complete, 7 files, 1 finding. `evidence/D11/ocr/T11.29-7da10cb6.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| low | test | `candles.test.tsx:50` | Falling and flat candles, wick and body placement, and an unchanged scale on toggling are untested | Valid | bug task T11.29-B1 |

**T11.29-B1.** Finding (ocr, Valid, test): Both Bar fixtures in src/ui/cockpit/replay/candles.test.tsx (about line 50) close above their open and the drawing tests only count elements, so price-strip.tsx's down-candle branch (close >= open ? 'up' : 'down'), the 1px minimum body for a flat Bar, the wick and body y-coordinates, and an unchanged scale when the switch toggles are untested; a wrong falling, flat or misplaced candle would pass. Cases: "it should draw a falling Bar as a filled candle with its wick from high to low and its body from open to close"; "it should give a flat Bar a visible body"; "it should keep every point and candle at the same height when the switch toggles".

*T11.29-B1 done:* `5c4d54fc` (tests only). All three cases first-run passes (the drawing was right), each with a mutation check failing by assertion (the class always `'up'`; `Math.max(0, …)` for the body; the range including the Bar only while candles are on, with a Bar high of 200 so the range moves). `src/ui/cockpit`: 38 files / 483 tests pass; `e2e/d9ar/chart` and `e2e/d9/replay`: 20 pass.

### T11.29-B1

ocr of T11.29-B1 (session 9cd61268): complete, 1 file, no findings. `evidence/D11/ocr/T11.29-B1-5c4d54fc.json`.

**ocr:** T11.29 one Valid test finding, bug task T11.29-B1 (tests only); T11.29-B1 no findings.

**Suite run `t11.29-candles`** (browser-task), at `7da10cb6`: unit 289 / 3514 pass; integration 174 / 441 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. T11.29-B1 changes one unit test file only, so no rerun (as T11.16-F2): its subagent ran `src/ui/cockpit` (483 pass), the two Replay chart specs (20 pass), typecheck and lint. `run-complete.sh`: run complete.

## T11.30 — Price History's hover text gains a Bar's high and low (Standard)

Commit `cb8d0fb5`. Two cases red by assertion then green. W179 goes after the source and before an Overridden or Corrected note ("Pricing provider · close of Oct 14. H 58.40 L 56.90"; "Manual · saved … . H $30.50 L $28.50. Overridden"); an overridden Mark in a Bar session carries it too. The range uses the cell's own price form: "$" on a stock Trade's cells, none on an option Trade's Underlying (W179's example). Option guard: `instrument.kind === 'Stock'`. `e2e/d11/override.spec.ts`'s four label and title expectations updated for the range. Browser (decision 143): 4 spec files reading Price History's cells, 13 pass.

## T11.30

ocr of T11.30 (session 5e59f932): complete, 3 files, no findings. `evidence/D11/ocr/T11.30-cb8d0fb5.json`.

**ocr** (`cb8d0fb5`): no findings.

**Suite run `t11.30-history-range`** (browser-task), at `cb8d0fb5`: unit 289 / 3519 pass; integration 174 / 441 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.31 — Capability variants and routes, Part B

Declared: `Provisional` on `MarketData.recover` (now `['Provider', 'Provisional']`) and on `MarketData.query` (now ends `'ReadSeries', 'Provisional'`), in `capabilities.ts`. No new operation.

Routes before and after (`routes.ts`):
- Review: recover `['Provider']` to `['Provider', 'Provisional']`; query list gained `'Provisional'`.
- Trades (Open list): requires `browseTrades` only before; now also `MarketData.recover`, `MarketData.query`, `MarketData.getProviderConfiguration`, with variants recover `['Provisional']`, query `['Current', 'Provisional']`.
- Trade page: requires gained `MarketData.recover` and `MarketData.getProviderConfiguration` (it already required `MarketData.query`); recover `['Provisional']`, query `['ReadSeries']` to `['ReadSeries', 'Current', 'Provisional']`.
- Every other route unchanged. `getProviderConfiguration` has no variants.

Pins changed (the manifest legitimately grew): `tests/integration/d11/capabilities.test.ts` (I11.8: query and recover lists, plus the Trades and Trade page requirements and recover variants; name now says Part A and Part B) and `src/coordinators/workspace/workspace.test.ts` (manifest pin, query and recover lines). `tools/verify-capabilities.ts`, `compose.ts` and `compose-plain-node.test.ts` needed no change.

Commands: `npm run verify:capabilities` exit 0 (26 operations, 13 variant-qualified, 11 routes); `npx vitest run` on tests/integration/d9, d9ar, d95, d11/capabilities.test.ts, src/coordinators/workspace, tools/compose-plain-node.test.ts, src/app: 54 files, 317 tests pass, exit 0 (the two pins failed before being updated); `npm run typecheck` 0; `npx tsc6 --noEmit` 0; `npm run lint` 0; `npm run lint:deps` 0. No browser run.

## T11.31

ocr of T11.31 (session d5f15505): complete, 4 files, no findings. `evidence/D11/ocr/T11.31-8094604b.json`.

**ocr** (`8094604b`): no findings.

**Suite run `t11.31-capabilities-b`** (browser-task), at `8094604b`: unit 289 / 3519 pass; integration 174 / 441 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.32 — Fixtures frozen with provider content (Full)

Structural. New `tests/fixtures/workspace-v8-provider/` (`dump.json`, `expected-views.json`) and `backup-v8-provider/` (`backup.tjbackup`, `downloaded.json`, `expected-views.json`); new `tools/fixtures/freeze-provider.ts`; `tools/fixtures-freeze.ts` gains `--provider`, `tools/fixture-schemas.ts` gains `PROVIDER_FIXTURE`, `tools/fixtures-freeze-backup.ts` lists `backup-v8-provider`, `tools/verify-fixtures.ts` checks the provider content.

**How they were made.** The from-scratch freezer still cannot run (a Sell is refused for a missing Plan Departure Reason), so, as T11.6.2 did, the content starts from the frozen `workspace-v8` (never touched). `freeze-provider.ts` loads its dump, opens it with the real Marketdata.app adapter pointed at the emulator (`startEmulator({token})`, `listen(0)`), and drives the app's own commands at the dump's own instant (Friday 2026-11-20 17:00 New York, a completed Review Date) with ids `fp8-`: `configureProvider` Enable with a canary key; `save` AssertUnavailable on PFE 2026-11-20 and QRS 2026-11-17; `recover` with a Review context for seven instruments (KO, CSCO, QRS, XYZ, MNO, the MNO put, the expiring XYZ call) from Monday 2026-11-16; `save` OverrideManualValuation on KO 2026-11-18's fetched Mark (48.75). 7 emulator requests. Its expected views are read as `verify:fixtures` reads them (a fresh application on the dump, no provider installed). `backup-v8-provider` is `exportBackup` of `workspace-v8-provider` at 2026-11-20 23:00Z, restored again into an empty Workspace with 0 repairs for its views. The canary is `CANARY-key-d11-fixture-9c41e7a2`, a made-up string; `.env.local` was not read.

**What `workspace-v8-provider` holds** (36 observation records): Marks by source and intention, 28 fetched (`marketdata-app`, ProviderInitial: stocks and options), 6 InitialManual, 1 Correction, 1 ManualOverride (the workspace-v8 Manual Marks are kept); 24 Bars; 3 acknowledgments (workspace-v8's PFE 2026-10-16, plus PFE 2026-11-20 which stays, and QRS 2026-11-17 resolved by a fetched Mark with its acknowledgment kept); 1 `providerConfig` revision (Enabled, `marketdata-app`); the credential store `tj-credentials` holds the canary (1 hit in `dump.json`).
**Verification.**
- `npm run fixtures:freeze -- --schema 8 --provider`: exit 0 (two earlier attempts stopped on my own fixture script: a no-bid option quote is no quote, U7; then the override's expected revision; nothing was written).
- `npm run fixtures:freeze-backup`: wrote only `backup-v8-provider` (11321 bytes); the others reported "exists", as designed.
- `npm run verify:fixtures`: exit 0. `workspace-v8-provider: schema 8, opened without migration, views equal`; `backup-v8-provider: schema 8, restored with no repairs, views equal`, equal to `workspace-v8-provider`'s views; every older workspace (v1 to v7, v7-seed6, v8) and backup fixture still passes. New guard: `providerContentViolations` fails the provider fixture if its dump lacks fetched Marks, an override, Bars, an acknowledgment, an enabled configuration or the canary, or its views lack a fetched Mark.
- Canary over `backup-v8-provider`: `grep -ac CANARY backup.tjbackup` count 0 (raw); `gunzip -c backup.tjbackup | grep -ac CANARY` count 0; `grep -c CANARY` on `downloaded.json`, `expected-views.json` (both folders) 0; `gunzip -c … | grep -ac tj-credentials` 0. (grep exits 1 on no match.) The same grep on `workspace-v8-provider/dump.json` finds 1, so the zero is not an empty store.
- `npx vitest run tools/verify-fixtures.test.ts tools/fixture-views.test.ts`: 2 files, 27 tests pass. `npm run test:integration -- d8 d11/backup d11/migration`: 22 files, 56 tests pass (the d8 restore tests and I11.7).
- `npm run typecheck` 0; `npx tsc6 --noEmit` 0; `npm run lint` 0 (2 existing warnings); `npm run lint:deps` 0.
- I11.14 (`restore-v8.test.ts`) is T11.34's file; its fixtures now exist. Browser: not run (tools and fixtures only).

## T11.32

ocr of T11.32 (session 24646254): complete, 4 files, no findings. `evidence/D11/ocr/T11.32-b656dd92.json`.

**ocr** (`b656dd92`): no findings over the four tool files it selected; its rules excluded `tools/fixtures/freeze-provider.ts` (as under `tools/fixtures/`) with the fixture data and evidence. The freezer runs once to make the fixtures; `verify:fixtures` and its new content guard check the result.

**Suite run `t11.32-provider-fixtures`** (browser-auto d738c198 chose the task tier), at `b656dd92`: unit 289 / 3519 pass; integration 174 / 441 pass; browser 5 and 26 pass; checks 14 of 14 exit 0. `run-complete.sh`: run complete.

## T11.33 — Benchmark generator with provider Marks and Bars (Standard)

Generator version 9 to 10 (`BENCH_GENERATOR_VERSION` and the marker `tj-bench-generator-v10` in `src/app/bench.ts`). Files: `src/app/bench.ts`, `src/app/bench-generator.ts`, its test, and a comment in `tools/bench/restore-checks.ts`. `tools/capacity/measure-basis.ts` needed no edit (see below). The benchmark was not run, `bench:generate` was not run (it would rewrite `bench/dataset.json`'s digest), and `measure:capacity:reset-baseline` was never run.

**Provider, Manual and Bar shares chosen** (full profile, counted from the generated records by a scratch run of `generateBenchArtifact`, 21 s, 22.9 MB compressed; `assertFullProfile` passes):
- Marks 106,985 (initial revisions): provider 21,770 (20.3%), Manual 85,215. The provider supplies the stock Marks of the last third of the 726 sessions (`BENCH_PROFILE.providerSessionShare` = 1/3, so from session 484): 21,770 of the 65,000-odd stock Marks (a third), none of the option Marks (A330: an option has no Daily Bar and the provider's history is not fetched for contracts). Why: a trader turns the provider on once, late in a mature journal; the older history stays Manual, and the contracts stay Manual.
- Provider Marks are `source { provider: 'marketdata-app' }`, `ProviderInitial`, observed at the session's close.
- Daily Bars: 21,770, exactly one per provider stock Mark, source the provider, close equal to the Mark's price (A330), `effectiveBarId` set; none on a Manual key and none for an option.
- Revisions after the first: 1,069 (every 100th Mark, the same counter as before): 854 Manual `Correction`s and 215 `ManualOverride`s (1.0% of the provider Marks, "a few"). `markCorrections` counts both; `markOverrides` is new, with `providerMarks` and `bars` (so `tools/bench-setup.ts`'s preview count `marks + markCorrections` stays the stored revisions, and `marks` still means first revisions, now of either source).
- Provider configuration: the layout's `providerConfig` store is no longer filtered out; one enabled record (`marketdata-app`, `enabled: true`, no credential field: the test asserts its exact five keys). The restore test (zero issues, zero repairs) passes with it.

**Decision 146 alignment.** The generator still produced both things the decision removes: Close Reviews completed (16,055) and declined (3,705) at the sale with no Debt (4,940 Close Review Debts of 24,700), and sale reflections declined at capture (the one shuffled split ran over entries and sales alike). Changed:
- `closeDispositionsFor`: a Close Review the split completes at the sale is answered in the next Review, and one it declines at the sale is declined there, so every Close Review has a Debt. Counts: answered 20,501, declined 4,100, outstanding 99, complete 0, declined 0 (the decision's own figures); Close Review Debts 24,700.
- `reflectionDispositionsFor` (new `exit` flag on each Position Change): a sale the split declines at capture is completed at capture instead; entries keep the split. Counts: complete 70,236, declined 7,466 (entries only), answered 17,483, declined later 1,554, outstanding 388, of 97,127 Position Changes. Debts 44,125 (was 24,365).
- `tools/bench/restore-checks.ts` already priced complete as answered and declined as declined; with the generator's zeros it needs no code change, only its comment (which also now says Daily Bars sit in the usage but not the projection).

**Open points for the main session**
- `tools/capacity/measure-basis.ts` unchanged: it only rewrites the basis from `measure-page.ts`, which measures no Bars. The "Daily Bars, 190,000 × 220 bytes, until D11" allowance in `tools/capacity/profile.ts` is still there; replacing it by a measured Bar would be a change to `measure-page.ts` and the basis (a new `reset-basis`), which T11.6.1 did not do. Question: leave the allowance (a conservative stand-in, as now) or measure Bars before the final gate?
- `bench:verify-capacity` exits 1, with the same two lines before and after this task: "the cached projection for the dataset counts 781961664 is not the recomputed 821388754" and "the cached M 912516132 is not the embedded 956902345: rerun npm run measure:capacity". They compare the git-ignored `.cache/bench/capacity.json` (measured at schema 7 on the old dataset) with the T11.6.1 basis. It can pass only after `bench:generate`, `bench:setup`, `measure:capacity` and, because the artifact digest changes with this version, `measure:capacity:reset-baseline` (the benchmark's step, after the gate, by the handoff's rule). `verify:capacity` inside it passes. I did not edit any cache or baseline file or loosen a check.
- The committed `bench/dataset.json` and `bench/expected-open-rows.json` are still version 9 until `bench:generate` regenerates them.

**Tests** (`src/app/bench-generator.test.ts`, 28 cases, all pass): version 10; the Marks case now expects `['ProviderInitial','ManualOverride']` on a provider key and `['InitialManual','Correction']` on a Manual one; new cases for provider Marks, Bars and overrides (exact keys, Bar close equals Mark price, no Bar elsewhere), the provider configuration (one record, five keys), and decision 146 (no Close Review without a Debt, no sale reflection declined at capture, found independently from the Trades' own facts); the Journal case recomputes the split with the two new functions. Mutation check of the new decision 146 case: reverting the sale conversion makes it fail.

**Commands and exit codes**
- `npx vitest run tools/bench src/app/bench-generator.test.ts`: exit 0, 4 files, 57 tests pass.
- `npm run typecheck`: 0. `npx tsc6 --noEmit`: 0. `npm run lint`: 0 (2 existing warnings in `OwedDebtItem.tsx`). `npm run lint:deps`: 0.
- `npm run bench:verify-capacity`: 1, the two pre-existing lines above; unchanged from before the task.

*Main-session decisions on T11.33 (its verification, `bench:verify-capacity`, fails until these land; the row stays open):*
- **T11.33-F1: Daily Bars measured, not allowed for.** `tools/capacity/profile.ts` still prices Daily Bars from the allowance "190,000 × 220 bytes, until D11"; decision 18 says every schema-changing deliverable replaces its allowances with measurements, and T11.6.1 measured no Bars. F1 adds a Bar phase to `measure-page.ts`, removes the allowance row, and runs `measure:capacity:reset-basis` (decision 18; follows an existing decision, no user question). Before any benchmark re-measure, because it changes M.
- **The benchmark dataset is regenerated in T11.33** (the handoff: the benchmark runs "on T11.33's regenerated dataset"): `bench:generate`, `bench:setup`, `measure:capacity` on port 4175, then `bench:verify-capacity`. `bench/capacity-baseline.json` pins the old artifact's digest, so the growth check needs `measure:capacity:reset-baseline`, which the handoff allows only when the user says so: a question for the user with the figures once measured.

## T11.33

ocr of T11.33 (session 64be25b9): complete, 4 files, no findings. `evidence/D11/ocr/T11.33-948c0839.json`.

## T11.33-F1 — Daily Bars measured in the capacity basis (Standard)

Decision 18: every schema-changing deliverable replaces its allowances with measurements. `tools/capacity/profile.ts` priced Daily Bars as an allowance (190,000 × 220 JSON bytes × the Plan phase's overhead ratio, "until D11"); T11.6.1 measured no Bars. `measure:capacity:reset-baseline` was never run; `bench/capacity-baseline.json` is untouched.

**The Bar phase** (`tools/capacity/measure-page.ts`, `measureBarPhase`, last phase, so no earlier phase's figures depend on it): the provider is enabled with a canary key through `MarketData.configureProvider` (before the usage reading), then one `MarketData.recover` (Review context at the last session) fetches the 200 last sessions of 10 stocks that hold no Mark, through a pricing adapter double that stands in for the network: it has the real Marketdata.app descriptor and provider id (so the stored `source` is the real one) and answers each requested span with one Daily Bar per session (deterministic OHLC, two decimals). Recover saves each Bar together with its provider Mark in one record, so each Bar sits beside its provider Mark: 2,000 Bars in 2,000 records, one Mark each (the phase throws otherwise, and on any diagnostic). A Bar's JSON is its record's growth through `bars` and `effectiveBarId` (the record as stored less the same record with them emptied); the overhead ratio is the phase's own (estimate().usage delta over the JSON delta of all observation records, provider Marks included). `profile.ts`: `EngineMeasurement` gains `bars`, `barOverheadRatio`, `jsonBytesPerBar`, `bytesPerBar`; `MEASURED.dailyBars` 190,000 (the Mark count); the Daily Bars allowance row is removed (two remain: Review Notes and Trader Reflections, Correction versions); `project` adds `dailyBars × bytesPerBar`. Every other phase is unchanged.

**Measured** (chromium): 273.8 JSON bytes per Bar, phase overhead ratio 1.005, **275.05 bytes per Bar** on disk against the 220-byte allowance (which the old projection scaled by the Plan phase's ratio 1.46, so it charged 321 bytes per Bar). The Bar line of M: 190,000 × 275.05 = 52.3 MB, was 61.1 MB as an allowance.

| | before (T11.6.1) | after |
|---|---|---|
| projected Workspace bytes (M) | 956,902,345 | 949,534,724 (-0.8%) |
| required quota (3 × M) | 2,870,707,035 | 2,848,604,172 |

The Bar line is -8.8 MB of the -7.4 MB change; the other phases' figures moved by run-to-run variation in the engine's usage estimate (+1.4 MB net; the option Trade with reflection 3,652 to 3,564 bytes, the Position Change 455 to 461, the Debt answered 3,064 to 3,050).

**Outside the Files line**: the four `tests/integration/d4..d7/capacity-profile.test.ts` fixtures gain the four Bar figures (d4's exact projection now counts 190,000 Bars at 2 bytes and 10,300,000 allowance JSON bytes: 52,220,000; d4's and d6's allowance-list cases no longer list Daily Bars; d4 asserts `MEASURED.dailyBars`); a comment in `tools/bench/restore-checks.ts` (its projection still leaves Bars out: the benchmark dataset's 21,770 Bars are not counted there; a follow-on for the benchmark's own re-measure, with `bench:verify-capacity`, which needs the new M).

**Commands and exit codes**
- `.claude/scripts/with-browser-lock.sh npm run measure:capacity:reset-basis`: 0 (about 22 minutes; "OK: M 949534724 bytes, required quota 2848604172 bytes"). Port 5175 free before; the measuring script's later lint-only edit (a non-async double method) does not change what it measures.
- `npm run verify:capacity`: 0 ("required quota 2848604172 = 3 × 949534724, schema 8").
- `npx vitest run tests/integration/d4..d7/capacity-profile.test.ts tools`: 0 (19 files, 145 tests).
- `npm run typecheck`: 0. `npx tsc6 --noEmit`: 0. `npm run lint`: 0 (2 existing warnings). `npm run lint:deps`: 0.

*T11.33-F1 done:* `20f4d422`. A Bar phase (2,000 Bars through `recover` with an adapter double carrying the real descriptor) measures 275.05 bytes per Bar on disk (273.8 JSON × 1.005) against the allowance's ~321; the Daily Bars allowance row is gone and `MEASURED.dailyBars` is 190,000. M 956,902,345 → 949,534,724 (−0.8%), quota 2,848,604,172; `verify:capacity` exit 0. A lint fix in the adapter double after the measurement (`require-await`) changes nothing measured. Note: `projectForDataset` (`tools/bench/restore-checks.ts`) still leaves the benchmark dataset's Bars out of its projection (to tech debt).

### T11.33-F1

ocr of T11.33-F1 (session 32cf9839): complete, 8 files, no findings. `evidence/D11/ocr/T11.33-F1-20f4d422.json`.

## T11.34 — Integration suite, Part B (Standard)

Structural. Four new files in `tests/integration/d11/`, each through the real facade with the Marketdata.app adapter pointed at the emulator (`listen(0)`, canary keys only; `.env.local` not read); no production code, spec or plan edited. Acceptance tests over existing code, so every case is a first-run pass and carries a mutation check (below). 4 files, 14 cases; with Part A and I11.8, `npm run test:integration -- d11`: 15 files, 58 tests pass (exit 0).

**Files and what each proves**
- `provisional.test.ts` (I11.11, AC-MARK-007), 6 cases. (1) Opening the Open list and Trade Detail asks the provider nothing; one press (`recover` with a Current context, as the screens send it) is one bulk and one option request; the Open list and Detail show the fetched prices with their oldest time, the Stop crossed at 47.00 Breached. (2) With the Review open and a backup made, after the press every store (`dumpAll`), the Detail binding, the Review binding, completion and Marks rows, and the backup's section digests and record lines are equal, no Mark of 47 or 2.5 is stored, no Deviation. (3) After a reload the Open list equals the Mark-based list before the press. (4) With a movable clock past the session's completion in the same application the prices are gone, a press asks nothing and returns no price. (5) The next Review (Wednesday) holds a Manual task and a NotPublished diagnostic for the option quote stamped before the close, saves the stock's candle close (48.2) as its Mark, and stores neither fetched price. (6) The same quote re-stamped at the close is saved (2.5, observed 20:00Z) with no diagnostic.
- `series-bars.test.ts` (I11.12, AC-MARK-004 in full, AC-MARK-006's partial row, R5), 4 cases. One range of MNO: a candle (with its own open, high, low), an interior gap (exactly `{kind, tradingDate, closeInstant}`), a close-only Manual Mark (no Bar, the provider's other close not taken), a candle; frames carry the same-date Bar and none for the gap or close-only date; today's Review opens Ready with the gap listed as a non-blocking earlier group and no MarkMissing reason; the series is one `observations` index read per Instrument and the same requests with Bars as without (R5).
- `rebuild.test.ts` (I11.13, AC-REBUILD-001), 1 case. Fetched Marks with Bars, an override, a resolved acknowledgment, an option and an enabled configuration; the `observations.byInstrumentDate` index is dropped raw (visible), `rebuildPrivateState` runs, and the Open list, every Detail, the Review (bindings included), frames, series and configuration view are equal, as are the index, the observation records and the `providerConfig` records.
- `restore-v8.test.ts` (I11.14, AC-BACK-001, AC-REST-001), 3 cases. `backup-v7` restores at version 8 (preview schema 7, no repairs) with its Marks, no Bar and an empty configuration store; `backup-v8` and `backup-v8-provider` restore to views equal to their frozen `expected-views.json` and to their source Workspaces' views; the provider fixture's observation and `providerConfig` records equal its Workspace's record for record (fetched Marks, an override, Bars, acknowledgments), the overridden KO Mark keeps its Bar, the configuration is Needs Setup, no store holds the canary, and the emulator saw no request. **Difference noted:** the frozen views were read with no provider installed; with the emulator installed the restored Review says `NeedsSetup` where the frozen views say `NotConfigured`, so the comparison sets the Review's diagnostics aside after asserting both values.

**Mutation checks** (each a temporary edit with the Edit tool, restored; `git diff -- src` empty after each; first failure line)
| Case | Mutation | First failure |
|---|---|---|
| series: candle | `...bar` removed from the Available series point | `expected { kind: 'Available', …(8) } to match object { price: '11', …(2) }` |
| series: gap invents nothing | the Missing point given a `bar` | `expected { kind: 'Missing', …(3) } to deeply equal { kind: 'Missing', …(2) }` |
| series: frames carry the Bar | `...barOf` removed from the frames | `2026-10-12: expected undefined to deeply equal ObjectContaining{…}` |
| series: gap does not block | the earlier gap group set `blocking: true` | `expected [ { instrumentKey: 'MNO', …(7) } ] to match object [ { instrumentKey: 'MNO', …(2) } ]` |
| series: R5 | a second `byInstrumentDate` read per Instrument | `expected [ { on: 'index', …(3) }, …(1) ] to have a length of 1 but got 2` |
| provisional 1 | an opened read session fetches | `expected 2 to be +0` |
| provisional 1 (crossed Stop, prices) | provisional frames valued at 52 | `expected { id: 'stop-1', role: 'Stop', …(3) } to match object { role: 'Stop', result: { …(2) } }` |
| provisional 2 | a fetched price saved as a Mark | `expected { 'tj-root': { …(2) }, …(2) } to deeply equal { 'tj-root': { …(2) }, …(2) }` |
| provisional 2, each later assertion | the same mutation, the earlier assertions removed one at a time in a throwaway copy | each of the Detail binding, Review binding, completion, Marks rows, backup digests, backup records and the stored-price check failed in turn |
| provisional 3 | held prices in a module-level map (survive a reload) | `expected false to be true` |
| provisional 4 | the completion drop never runs | `expected { markValued: [], …(2) } to be undefined` |
| provisional 5 | a quote stamped before the close counts as published | `expected [] to deeply equal [ { kind: 'NotPublished', …(2) } ]` |
| provisional 6 | no quote counts as published | `expected [ { kind: 'NotPublished', …(2) } ] to deeply equal []` |
| rebuild | no index recreated | `expected [] to include 'byInstrumentDate'` |
| rebuild | rebuild empties every Bar list | `expected { list: { kind: 'Ready', …(2) }, …(5) } to deeply equal { list: { kind: 'Ready', …(2) }, …(5) }` |
| restore: provider | Restore's transform sets the configuration disabled | `expected [ { kind: 'NotConfigured' } ] to deeply equal [ { kind: 'NeedsSetup' } ]` |
| restore: v7, v8, provider | Restore's transform empties the Marks | `prepareRestore: {"kind":"Rejected","issues":[{"code":"ManifestMismatch"}]…}` (a thrown error from the helper, all three cases) |
| restore: provider | Restore's transform empties the Bars | `prepareRestore: {"kind":"Rejected","issues":[{"code":"EffectiveHeadNotLast"…}]}` (the artifact's own validators refuse it, so the case fails by a thrown error, not by its own assertion) |

**Commands and exit codes**
- `npm run test:integration -- d11/series-bars` (4), `d11/provisional` (6), `d11/rebuild` (1), `d11/restore-v8` (3): each pass. `npm run test:integration -- d11`: 15 files, 58 tests, pass.
- `.claude/scripts/acceptance-commands.sh plan/D11-pricing-provider.md`: exit 1, "23 commands checked, 2 failed". The two failures are `npx playwright test e2e/d11/candles.spec.ts` (AC-MARK-004) and `e2e/d11/provisional.spec.ts` (AC-MARK-007): browser files that T11.35 creates ("no tests"). Every Part B integration command lists its tests: series-bars 4 (AC-MARK-004 and AC-MARK-006), provisional 6 (AC-MARK-007), restore-v8 3 (AC-BACK-001, AC-REST-001), rebuild 1 (AC-REBUILD-001).
- `npm run typecheck` 0; `npx tsc6 --noEmit` 0; `npm run lint` 0 (2 existing warnings); `npm run lint:deps` 0.
- Browser: not run (no screen or spec changed). `full-suite.sh` not run, as the brief said.

**Observed, not changed**
- A fetched price is held only for stamps before the close (A332), and a Current press after the close asks nothing: so "none after completion" is shown by a movable clock in one application, the way `useLatestPrices` reaches it.
- `seriesOf` in `support.ts` fixes its context at the Review Date 2026-10-12; `rebuild.test.ts` reads its series with its own Tuesday context.

## T11.34

ocr of T11.34 (session b5d08d79): complete, 4 files, 2 findings. `evidence/D11/ocr/T11.34-e67c446b.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `rebuild.test.ts:65` | The rebuild comparison never checks the views are successful results | Valid | bug task T11.34-B1 |
| medium | test | `provisional.test.ts:112` | The press case never checks the provisional P&L and risk figures or the unchanged Mark-based fields | Valid | bug task T11.34-B2 |

**T11.34-B1.** Finding (ocr, Valid, test): tests/integration/d11/rebuild.test.ts's views() (about line 65) never checks that the Open list, Trade Detail, Review and ResolveFrames results are successful (Ready or Frames) before comparing them, and asserts no counts, so identical failures before and after the rebuild would pass the equality check; only seriesTo throws on a non-success result.

**T11.34-B2.** Finding (ocr, Valid, test): tests/integration/d11/provisional.test.ts's first case (about line 112) asserts the provisional label, the crossed Stop and deviationCount 0, but not the P&L, risk and reward figures the Provisional Prices should value (remainingOpenPnl, currentMarkedPnl, the risk figures, markResolution in OpenCurrentFigures), and doesn't compare the Mark-based fields before and after the press; the comment that the rows' Mark-based fields are unchanged rests only on deviationCount.

*T11.34-B1 done:* `179f4375` (test only). `views()` asserts the Open list Ready with 3 items, each Trade Detail Ready, the Review Ready and ResolveFrames a Frames result with 3 frames, before and after the rebuild; each shown able to fail by a temporary production mutation (restored, `git diff -- src` empty). `d11` integration: 15 files / 58 tests pass.

*User's answer (2026-11-29): "yes, you can reset the baseline".* After `measure:capacity` on the regenerated dataset, `measure:capacity:reset-baseline` runs once, then `bench:verify-capacity`. (T11.34-B1's temporary mutations ran 20:50–20:52 local, while `bench:generate` read the `dist-bench/` built at 20:34; `bench:setup`'s build comes after, so neither is affected. T11.34-B2 waits until the measurement ends.)

*T11.33 benchmark data (main session):* `build:bench` 0; `bench:generate` 0 (generator 10, schema 8, 1,508.7 s; artifact 22,922,271 bytes, digest 5022ceb5…; dataset digest 86330674…); `bench:setup` 0 (port 4175; prepare 99.5 s, apply 6.4 s, no repairs); `measure:capacity` 0: restored usage 237,712,380 = 0.287 × projection 828,188,781 (limit 1.10); second-Restore peak 439,809,055 = 0.463 × M (below 3). `bench:verify-capacity` 1 only on the baseline's old digest; restored usage over the old baseline 186,166,742 would be 1.277 (limit 1.50). `measure:capacity:reset-baseline` 0 (user's answer above): baseline 237,712,380 of artifact 86330674…; its own second-Restore peak 0.504 × M. `bench:verify-capacity` 0 (usage 1.000 × baseline). Cause of the growth (+51.5 MB, +27.7%): 21,770 provider Marks with Bars, 215 overrides, and decision 146's Close Reviews.

*T11.34-B2 done:* `c40d925a` (test only). The press case asserts the provisional figures by hand (stock: remaining open and current marked P&L −301, −301/250 R, ongoing risk to Stop 0 with the Stop crossed, worst case 4,700, reward to Target 900; call: P&L 39.35, worst case 250) and that markResolution, expectedMarkDate, atEntry, datedLine and deviationCount are equal before and after the press; mutations in `trade-views.ts` fail both groups (the Mark resolution one by assertion at `provisional.test.ts:127`), restored. `d11` integration 15 files / 58 tests pass.

*Suite run `t11.33-t11.34-standard` (at `c40d925a`, browser-task; covers T11.33 and T11.34):* unit 289 files / 3,522 tests; integration 178 / 455; browser 5 + 26 = 31 passed; checks 14 of 14 exit 0. `run-complete.sh`: run complete. T11.33 done.

*T11.34 closed on the same run.* `run-complete.sh`: run complete.

## T11.35 — Browser suite, Part B, at desktop and 375 wide (Standard)

Structural task; no production change (`git diff -- src` empty after every mutation below). Base `c905bbd9`.

**Files.** New `e2e/d11/provisional.spec.ts` (B11.7, 5 cases x 2 widths = 10), `e2e/d11/candles.spec.ts` (B11.8, 3 x 2 = 6), `e2e/d11/resize.spec.ts` (B11.9, 2 x 2 = 4). `e2e/d11/support.ts` gains `TUESDAY_1000`, `FRIDAY_1000`, `epochOf` and `buildCandleTrade` (the fixture with every kind of session, built through two Reviews on CONNECTED's ABC: Mon Oct 12 a Bar, Tue Oct 13 close-only with a typed 29.40, Wed Oct 14 a gap, Thu Oct 15 a Bar). `override.spec.ts` needed no change: T11.30 already updated its four H/L expectations and they pass.

**What each proves** (every case runs at 1280 and 375 through `forBothWidths`, same assertions):
- `provisional.spec.ts`: (1) nothing provisional and no quote request until a press; one bulk request for ABC and DEF; W157's line once above the rows; ABC valued from 27.50 (P&L -$251.00, "Stop breached"), DEF without a price keeps its Mark-based figures; focus stays on the button; a reload drops it all; the Trade page is the same, with its own press, W157's price form "$27.50 at 9:40 AM · provisional" and the crossed Stop line. (2) After the close (16:20, 16:40) the button is off with W174 and a press asks for nothing. (3) With no key saved: off, W175 as a link to Price data, which opens. (4) Offline (the context goes offline): off with the offline words, enabled again online; while a fetch is held the button is `aria-busy` and off with no extra words, a second press adds no request. (5) With the list open, the clock passing the completion drops the provisional figures and line, restores the Mark-based figures and turns the button off with W174.
- `candles.spec.ts`: (1) two candles (falling then rising), the typed session a point, the gap a gap with no candle and no point; the table lists each Bar's open, high, low and close and nothing for the close-only session or the gap; each candle's description on its session button, none on the others. (2) The Candles switch off: no candle, three points, no descriptions, table unchanged, focus on the switch; on again: back; left off, it starts on at the next opening of the Replay. (3) Price History's two Bar cells carry "H $30.10 L $28.20" and "H $30.40 L $28.60" in label and title; the typed Mark's cell carries none.
- `resize.spec.ts`: (1) a half-typed key on Price data, its value, focus and page kept through a resize to the other width and back, no sideways scroll; the rest typed and the whole key saved. (2) An open Replay at Tue Oct 13 with Candles off keeps its session, switch, points and hit buttons through the resize both ways; the switch still works after.

**Left out, with why.** W178 ("mark as of ...") is not asserted: a row shows it only when part of its Instruments is priced and part is Mark-valued (an option with a priced Underlying), which needs the option fixture; the unit tests hold it. W176/W177 failure words are not in B11.7's row. "Nothing is stored" is the integration suite's (I11.11): a first version of the case checked it through a later Review, but three production mutations that store the quote (save call from the press, a stored Quote, a stored Daily Bar in `fetchProvisional`) all left that check passing, so it could not be shown able to fail; it was removed, not kept as a guard.

**Mutation checks** (every case passed on its first run over existing code; each mutation was one temporary edit, the spec file run, then restored; `git diff -- src` empty after the last). All failed by assertion:
| Mutation | Failed |
|---|---|
| `useLatestPrices.ts`: outside-session check removed | provisional cases 2 and 5 (`toHaveAttribute` aria-disabled, both widths) |
| `LatestPricesButton.tsx`: the Price data link made a span | case 3 (link not found) |
| `useLatestPrices.ts`: offline answer `undefined` | case 4 (offline words not visible) |
| `LatestPricesButton.tsx`: busy no longer turns the button off | case 4 (aria-disabled "true" expected, "false" received) |
| `TradeList.tsx`: W157 line never rendered | cases 1, 4, 5 (line count 0) |
| `TradeDetail.tsx`: W157 line never rendered | case 1 (line count 0 on the Trade page) |
| `useLatestPrices.ts`: no re-read at completion | case 5 (provisional count 1, expected 0) |
| `TradeList.tsx`: badge "Stop breached" shortened to "Stop" | case 1 (substring not found) |
| `price-strip.tsx`: no session drawn as a candle | candles cases 1, 2 (candle count 0, expected 2) |
| `corridor.tsx`: switch click does nothing | candles case 2 (aria-pressed "true", expected "false") |
| `corridor.tsx`: description attribute dropped | candles cases 1, 2 (description null) |
| `price-history.props.ts`: W179 range dropped | candles case 3 (cell with H/L not found) |
| `cards.props.ts`: Bar row dropped | candles case 1 (row not found) |
| `corridor.tsx`: switch reset to on when the width changes | resize case 2 (aria-pressed "true", expected "false") |
| `PriceDataView.tsx`: typed key cleared on a window resize | resize case 1 (value "" , expected "CANARY-key-d11-") |

**Commands and results.**
- `.claude/scripts/with-browser-lock.sh npm run test:e2e:specs -- e2e/d11` (rebuilds dist, dist-faults, dist-releases, then plays every D11 spec): exit 0, 46 passed (Part A's 26 and Part B's 20), both widths.
- `.claude/scripts/acceptance-commands.sh plan/D11-pricing-provider.md`: exit 0, "23 commands checked, 0 failed"; candles.spec.ts 6 tests, provisional.spec.ts 10, resize.spec.ts with price-data.spec.ts 8, override.spec.ts 2.
- `npm run typecheck` 0; `npx tsc6 --noEmit` 0; `npm run lint` 0 (two existing warnings in `OwedDebtItem.tsx`); `npm run lint:deps` 0.
- Ports 5175, 9341, 9342 had no listener before or after each run. Emulator on port 0, canary key only; `.env.local` not read. `full-suite.sh` not run.

## T11.35

ocr of T11.35 (session 7e2706ae): complete, 4 files, no findings. `evidence/D11/ocr/T11.35-6a0ef54a.json`.

*Suite run `t11.35-standard` (at `6a0ef54a`, browser-task):* unit 289 / 3,522; integration 178 / 455; browser 5 + 46 = 51 passed; checks 14 of 14 exit 0. `run-complete.sh`: run complete. T11.35 done.

## T11.36 (final gate)

Unused-code audit started at `b9e8856b` (range `197f07ae..b9e8856b`, Part B since T11.23's gate closed).

**Unused-code audit** (fresh general-purpose agent, medium effort; proofs in a scratch clone at `b9e8856b`: with all three deleted, typecheck and lint exit 0, unit 289 / 3,522 pass, integration 178 / 455 pass). All three are D11 code:
1. `ProvisionalValuation.state` (`src/coordinators/valuation/value-trade.ts:22`, `:102`), T11.25: returned, never read.
2. The `type ProvisionalPrice` re-export in `src/modules/market-data/index.ts:10`, T11.24: imported nowhere.
3. `dispositionsFor`'s `export` and its `counts` return (`src/app/bench-generator.ts:306`, `:315`), orphaned by T11.33.

Kept, required by the plan: `RecoverResult.provisional` (A331, T11.24 case 1); `ProvisionalPrice.providerId` (T11.24 case 1). Kept (main session): the Review route's `Provisional` variants (T11.31; the capabilities test I11.8 pins them; S5 names the variant for the capability rows). Older code to tech debt: `drawStrip`'s `candles = true` default is used only by `PriceStrip`, dead since T9AR.10.

**T11.36-F1** (Full, deletions only) removes the three.

*T11.36-F1 done:* `22f81dd1` (the patch file was corrupt at its end, so the three deletions were applied by hand to match it). Typecheck, tsc6, lint, lint:deps, verify:capabilities exit 0; unit 289 / 3,522, integration 178 / 455; `e2e/d11/provisional.spec.ts` 10 pass.

### T11.36-F1

ocr of T11.36-F1 (session 134fedf4): complete, 3 files, no findings. `evidence/D11/ocr/T11.36-F1-22f81dd1.json`.

*Gate run `t11.36-gate` (at `22f81dd1`, browser-full):* unit 289 / 3,522; integration 178 / 455; browser 129 + 79 + 55 + 239 = 502 passed (4 skipped); checks 14 of 14 exit 0; `acceptance-commands.sh` exit 0 (23 commands, 0 failed). `run-complete.sh`: run complete.

**Critic-3** (`evidence/D11/critic-3.md`): PASS with two moderate defects, so a fresh critic repeats C11.5 and C11.6 after the fixes.
- **T11.36-B1** (critic-3 defect 1, moderate): at 375 and 320 wide, after a press the Trade page's Marks table overflows and `src/ui/cockpit/drawers/today.tsx:23` scrolls it fully right, hiding the provisional price and the "ABC Mark" row label (only "…AM · provisional" shows).
- **T11.36-B2** (critic-3 defect 2, moderate): the Trade page's "Needs you" line says "Stop breached: ABC's Mark is $27.50, at or below $28.00" for a Provisional Price, with no provisional label; glossary line 132 ("never a Mark") and the UI contract's provisional-label paragraph. The plan's own B11.7 expects that sentence; the specs win, and B11.7 changes with the fix.
- Critic-3's minor observations go to tech debt.

*T11.36-B1 done:* `6c010093`. Red: two browser cases (375, 320) failed by assertion with the price and row label outside the Marks box; green after the Today/Yesterday cells wrap at spaces (the existing `Words` helper, nowrap dropped) and the table's figures are 0.9rem at narrow widths (wrapping alone left 320 4 px over: "provisional" sets the column). Box 301/301 at 375, 246/246 at 320, scrollLeft 0; the scroll-to-end code is unchanged. 69 browser cases (e2e/d11 and every spec touching the Marks table) pass; cockpit and Trade Detail unit 535 pass.

### T11.36-B1

ocr of T11.36-B1 (session b431695a): complete, 3 files, no findings. `evidence/D11/ocr/T11.36-B1-6c010093.json`.

*T11.36-B2 done:* `5657aee8`. Red by assertion (the option sentence still "…Mark is $3.70, at or above $3.60"); green: a condition valued from a Provisional Price reads "<subject> price is <figure> at <time> · provisional", e.g. "Stop breached: ABC's price is $27.50 at 9:59 AM · provisional, at or below $28.00" (new words recorded in new-words.md); the Mark-based sentence is unchanged. The Open list shows only a "Stop breached" badge, no figure: no change. B11.7's expectation updated (the specs win over the plan's B11.7 text). e2e/d11/provisional and d4/expected-mark 13 pass; cockpit unit 486 pass.

### T11.36-B2

ocr of T11.36-B2 (session 6bea9af4): complete, 3 files, no findings. `evidence/D11/ocr/T11.36-B2-5657aee8.json`.

*Gate run `t11.36-gate-b` (at `8f2495a3`, after the last fix, browser-full):* unit 289 / 3,523; integration 178 / 455; browser 129 + 79 + 55 + 241 = 504 passed (4 skipped); checks 14 of 14 exit 0. `run-complete.sh`: run complete. A fresh critic (critic-4) repeats C11.5 and C11.6.

**Critic-4** (`evidence/D11/critic-4.md`): **FAIL**, one high defect; the run stops for the user (the handoff: "A high defect or a FAIL always stops the run"). C11.6 PASS; B1 and B2's fixes confirmed.
- **Defect 1 (high):** after "Get latest prices", the Trade page's Conditions meter stays on the Mark: accessible name "P&L −$101.00, 50% of the way to the Stop…" and the marker at Monday's $29.00, while the Conditions list says "Stop · Breached · $0.50 past", P&L "−$251.00" and "now $27.50" (T11.27 case 2: each figure, Stop and Target status from the provisional valuation). The Open list's meter does follow the price.
- Critic-4's minor observations 1, 2, 3 and 7 go to tech debt; the rest are recorded already.
- The critic disclosed that one of its shell commands tried `cat .env.local`; the permission system blocked it, and the file was not read.

*Q6 answered (user, 2026-11-30): "Please do".* **T11.36-B3** (critic-4 defect 1, high): the Trade page's Conditions meter takes the provisional valuation.

*T11.36-B3 done:* `e63ada2d`. Red by assertion in `conditions.props.test.ts` (the card read the replay's Mark-based reading); green: `getTradeDetail` puts a meter reading on `current.provisional` (valued from the prices, the last close's result as the earlier reading, as the Open list does) and `conditionsProps` uses it when present. The coordinator assertion's first-run pass is flagged with its mutation check. Browser case added to B11.7 (the meter's name before and after a press). Page-wide check: everything else shown already follows the provisional valuation. `planExit` (the exit form's plan check) stays Mark-based. Main session: kept, because the plan check is recorded with an Action, and a Provisional Price never reaches a stored record (AC-MARK-007). e2e/d11/provisional 13, d9 meter and d7s conditions 7 pass; unit 617 pass.

### T11.36-B3

ocr of T11.36-B3 (session 624fef11): complete, 5 files, no findings. `evidence/D11/ocr/T11.36-B3-e63ada2d.json`.

*Gate run `t11.36-gate-c` (at `ee46da7b`, browser-full): FAILED, 1 integration test.* Unit 289 / 3,524; integration 1 failed, 454 passed (`tests/integration/d11/provisional.test.ts` I11.11 press case: "expected { markValued: [], …(3) } to deeply equal { markValued: [], …(2) }": Trade Detail's provisional figures now carry T11.36-B3's `meter`, and the case's exact equality with the list row's figures was not updated; B3 ran no integration tests); browser 129 + 79 + 55 + 242 = 505 passed (4 skipped); checks 14 of 14. `run-complete.sh`: run complete.

**T11.36-B4** (test follow-on to B3): I11.11's press case compares Trade Detail's provisional figures with the list row's apart from the meter, and asserts the Detail's meter itself.

*T11.36-B4 done:* `f71ef4ea` (test only). The Detail's provisional figures are compared with the list row's without `meter`; the meter is asserted (now Value, P&L −301, PastStop; previous P&L 199), and `current.provisional` is undefined before the press. A mutation making `provisionalMeterOf` return undefined fails the new assertion, restored. Integration 178 / 455 pass.

### T11.36-B4

ocr of T11.36-B4 (session d9951f33): complete, 1 file, no findings. `evidence/D11/ocr/T11.36-B4-f71ef4ea.json`.

*Gate run `t11.36-gate-d` (at `0dc90d49`, after the last fix, browser-full):* unit 289 / 3,524; integration 178 / 455; browser 129 + 79 + 55 + 242 = 505 passed (4 skipped); checks 14 of 14 exit 0. `run-complete.sh`: run complete. Critic-5, the third and last for this gate, repeats C11.5 and C11.6.

**Critic-5** (`evidence/D11/critic-5.md`), the third and last critic for this gate: PASS with two moderate defects, so the run stops for the user (the handoff: "If the third still leaves a moderate defect, ask the user"). Critic-4's defect is confirmed fixed (no meter finding).
- **Defect 1 (moderate):** with Monday's Mark missing, after a press the Trade page's "Needs you" says "Mark missing for ABC on Tue Oct 13" (the session still open) instead of Mon Oct 12; its link opens Monday's Review. Likely cause: the provisional frame is dated the as-of exchange date (A346).
- **Defect 2 (moderate):** the Open list's one provisional line uses the oldest time across all rows, so a row valued from a later price sits under an earlier time, and an unpriced Mark-based row sits under the line with nothing telling it apart; rows' accessible names never say "provisional". The plan's T11.26 chose one W157 line above the rows; the specs ask for each figure to be labelled with its prices' time.
- Minor observations: the option Open list at 375 scrolls inside its table region (Entry cut until scrolled); a press on a Trade with no quote gives no feedback (A346 keeps it unlabelled). To tech debt.

*Q7 answered (user, 2026-11-30): "Yes, please go ahead with B5 and B6".* **T11.36-B5** (critic-5 defect 1) and **T11.36-B6** (critic-5 defect 2), then one full run closes the gate (no critic remains).

*T11.36-B5 done:* `66958455`. Red by assertion in two unit cases (Needs you; the Open list's "Mark missing: ABC, Tue Oct 13" for a held Instrument with no price and no Mark), green: Needs you takes its date from `current.expectedMarkDate`, and the Open list re-dates a provisional "Mark missing" figure to the Expected Mark Date (`markPnlOf`, UI side, because `evaluate` requires the frame and valuation dates to match). Browser case added to B11.7 and shown to fail with the fix reverted. Unit 1,813 (src/ui, trade-views) and 25 browser cases pass.

### T11.36-B5

ocr of T11.36-B5 (session 959f2c27): complete, 5 files, no findings. `evidence/D11/ocr/T11.36-B5-66958455.json`.

*T11.36-B6 done:* `e87ef386`. Red by assertion in two unit cases (the line's time; the per-row word), green: the one line takes the latest time of the provisional rows, and each provisional row's P&L cell, and so its accessible name, ends " · provisional" (new words in new-words.md); an unpriced row shows none. Two existing expectations gained the word (partly priced rows, W178). Browser: B11.7 asserts the row word at 1280 and 375 and a new case the latest time; e2e/d11 52 pass; unit 2,367 and d11 integration 58 pass.

### T11.36-B6

ocr of T11.36-B6 (session 4b7fafea): complete, 3 files, no findings. `evidence/D11/ocr/T11.36-B6-e87ef386.json`.

*Gate run `t11.36-gate-e` (at `4b3072e4`, after the last fix, browser-full):* unit 289 / 3,527; integration 178 / 455; browser 129 + 79 + 55 + 245 = 508 passed (4 skipped); checks 14 of 14 exit 0; `acceptance-commands.sh` exit 0 (23 commands, 0 failed; exit confirmed by the main session). `run-complete.sh`: run complete. **The final gate closes** (Q7: no fourth critic). Next: the benchmark (decision 114).

*Q8 answered (user, 2026-11-30): option 1.* **T11.36-F2** (tools only): `tools/bench-run.ts` reads the D9.5 Review page for its due-reflection comparison and Review-open timing; then one more benchmark run.

*T11.36-F2 (partial):* `c93960a9` (tools only). `bench-run.ts` reads the D9.5 Review: the due-reflection check waits on "The day" card, reads its counts line and compares each owing Trade by id, plus the total, the Close Review count and the Review Date; settlement reads the "To do: Settle" lines and opens each card. New parser `dueCountsOf` with a unit test; tools/bench 30 tests pass. Its one `bench:run` (port 4175, alone): exit 1 at the Save Marks timing (`tools/bench-run.ts:471`, the Marks panel button no longer on a card; Marks are entered in the "Marks for …" step). Before it: Open list, Closed page, due reflections (487, 99 Close Reviews, 243 Trades), walk and owed group (200 and 99), settlement (4) all equal; cold start p95 ≤ 262 ms (budget 2,500), warm switch p95 ≤ 152.4 ms (budget 1,500); open the first card 663–711 ms. Main session: the user's Q8 answer (fix the script now) covers the rest of the script's move to the new page, so **T11.36-F3** moves the Save Marks timing onto the Marks step and checks the Action saves; and `bench:run` writes `evidence/D08/bench.md`, an old deliverable's file, so F3 makes it write to a path it is given.

*T11.36-F3 done:* `d99ac0c0` (tools only). Save Marks is timed on the Marks step (type 51.00 in the `<SYM> Mark, <date>` cell, Tab, answer any slip question untimed, time the Save Marks press until it shows saved); `--out <file>` is required (the D08 default is gone; evidence/D08/bench.md unchanged); the Action-card choice leaves out Settlement Due Trades, which have no Action panel (main session: accepted, it changes which cards are timed, not what is timed). Its `bench:run` exit 0: cold start p95 275.3 ms (budget 2,500), warm switch p95 149.8 ms (budget 1,500); every equality check holds.

### T11.36-F3

ocr of T11.36-F3 (session f122c4df): complete, 1 file, no findings. `evidence/D11/ocr/T11.36-F3-d99ac0c0.json`.

### T11.36-F2

ocr of T11.36-F2 (session 2393627e): complete, 3 files, 1 finding. `evidence/D11/ocr/T11.36-F2-c93960a9.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `tools/bench-run.ts:375` | The settlement comparison fails when no contract is due for settlement (the day card omits a zero count) | Valid | bug task T11.36-F2-B1 |

**T11.36-F2-B1.** Finding (ocr, Valid, bug): tools/bench-run.ts's settlement comparison (about line 375) fails on a profile with no Settlement Due contracts: the generator records settlement: [], but the day card (src/ui/screens/DayCard.tsx 65-74) leaves out a zero 'expirations to settle' count, so toSettle is undefined rather than '0', and when nothing else is to go the 'to go' paragraph is absent and .textContent() times out. dueCountsOf already reads an omitted count as 0.

*T11.36-F2-B1 done:* `8f50065c`. Red: `expirationsToSettleOf is not a function`; green: the helper reads "N expiration(s) to settle", 0 when the part or the line is missing; `compareSettlement` reads the "to go" line with `allTextContents()` (no timeout when absent) and compares the count as a number. tools/bench 31 tests pass.

### T11.36-F2-B1

ocr of T11.36-F2-B1 (session 8e53f443): complete, 3 files, no findings. `evidence/D11/ocr/T11.36-F2-B1-8f50065c.json`.

*Benchmark run of record passed* at `99a605cd` (`evidence/D11/bench.md`). T11.36 done.

## After the tag: the user's fixes from manual testing (2026-11-30)

The user, testing the app at 1280-ish width on a Trade page (screenshot), asked for three fixes: **T11.36-D1** the Replay pill's alignment with the panel tabs; **T11.36-D2** the "Available while the market is open." note beside "Get latest prices" wraps under the button: either one line beside it, or entirely beneath it, wrapping only within the column; **T11.36-D3** the Marks panel keeps "Today, Mon Nov 30" on one line, so the Change column is cut off: the headings go on two lines so every column shows without scrolling. The dev server on 5175 was stopped for the tasks' browser runs.

*T11.36-D1, D2, D3 done:* `0c5682de`, `a3b10f06`, `3d79744f`; new `e2e/d11/layout.spec.ts`, red by assertion before each fix. D1: the Replay pill takes the tabs' top line, padding and 44 px height (it was 4 px low and 3 px taller). D2: `.latest-prices` is a wrapping flex row, so the note sits whole beside the button or whole under it (shared with the Open list). D3: the Trade list's `min-width: 11.5rem` on a table's second column no longer applies to the Marks table on desktop, and each heading splits at its first ", " onto two lines above 960 px; at 1068 the overflow went from 38 px to 0. 97 browser cases across 14 spec files pass; static checks exit 0.

### T11.36-D1

ocr of T11.36-D1 (session 7ca72f41): complete, 5 files, 2 findings. `evidence/D11/ocr/T11.36-D1-3d79744f.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | test | `e2e/d11/layout.spec.ts:58` | The note's line count uses getClientRects() on a flex item, which returns one box, so a wrapped note still counts as 1 line | Valid | bug task T11.36-D2-B1 |
| medium | test | `e2e/d11/layout.spec.ts:81` | The Marks-width check can pass before the pressed price and its time are on screen | Valid | bug task T11.36-D3-B1 |

ocr on `0c5682de^..3d79744f` (T11.36-D1, D2, D3, recorded under T11.36-D1): two Valid test findings, production code not flagged.
- **T11.36-D2-B1:** `layout.spec.ts:58` counts the note's lines with `getClientRects()` on a flex item, which returns one box, so the "whole beside the button" check can't see wrapping; count lines per word range, as the heading check does.
- **T11.36-D3-B1:** `layout.spec.ts:81` can measure the Marks width before the pressed price (27.50) and its time arrive, because Change is already visible from the earlier Review; wait for the new price first.
Held while the user tests on the dev server (both need port 5175).

### T11.36-D2-B1

*T11.36-D2-B1 and T11.36-D3-B1 done:* `7b496133`, `be71dacd`, test-only (`e2e/d11/layout.spec.ts`). D2-B1: a `wordLines` helper counts the distinct tops of each word's range; the note check and the heading check share it. Red by assertion under a temporary `.latest-prices > span { max-width: 6rem }` (all 3 note cases failed, 4 lines at 375), reverted, green. D3-B1: the check now waits for "$27.50 at 9:40 AM · provisional" in the Marks panel before measuring. A forced `min-width: 40rem` on the last Marks cell turned the overflow check red (409 px at 1280); the timing race itself can't be reproduced by a mutation, recorded as such. All 8 layout cases pass; typecheck and lint pass in the pre-commit hook. The dev server was stopped for the run and restarted after. ocr reviewed both commits together (recorded under D2-B1).

ocr of T11.36-D2-B1 (session 23fb4bf4): complete, 1 file, no findings. `evidence/D11/ocr/T11.36-D2-B1-be71dacd.json`.

### T11.36-D4

The user's D11 tech debt review (2026-12-01) decided 13 fixes, done as T11.36-D4 onward. The user's direction: no full browser suite and no critic until all of them are done; each task runs only its affected spec files, then ocr; one complete cumulative run after the last. Decisions taken along the way: Price data remembers the provider's refusal only until reload (option 3); a gain uses `signedMoney` ("+"), as the Replay and Payoff do.

*T11.36-D4 done (dead code, the user: "always prune dead code"), Full:* `e6263691` the Backup and Price data screens are required in the app shell, both route-filter checks gone (the "no Backup screen" test deleted; four navigation assertions now see Price data); `f0f42ccd` `PriceStrip` removed, `drawStrip`'s `candles` now required (its only caller passes it); `a45ce6f6` the Review route no longer asks for `Provisional` under `MarketData.query` or `recover`, I11.8's Review expectation updated. Typecheck, tsc6, lint:deps, verify:capabilities (26 operations, 13 variant-qualified, 11 routes) pass; affected unit and integration pass; 9 browser spec files, 56 cases pass. `npm run lint` exits 1 on two existing warnings in `OwedDebtItem.tsx` (untouched). Deletions: no mutation check.

ocr of T11.36-D4 (session 91c987bf): complete, 6 files, no findings. `evidence/D11/ocr/T11.36-D4-a45ce6f6.json`.

### T11.36-D5

*T11.36-D5 and T11.36-D6 done, Standard:* `d8bd417a` a Manual Mark's source reads "Manual · saved Oct 14 5:00 PM" (new `savedAtWords` in `src/ui/format.ts`; no existing formatter gave date and time together). It was built only in Price History's `markCell` (title, accessible name, source line); the Marks grid title and the Replay readout word only fetched Marks, and the Mark editor shows "Manual", so those are unchanged. `d0f80ebe` Price History's Trade P&L shows a gain with "+" (`signedMoney`). Red by assertion, then green; 22 cases in `price-history.props.test.tsx`; 131 unit cases across 10 files; browser: d8p/history, d8r/history, d11/candles, d11/override, d9r2/history, d8p/states pass. typecheck, tsc6, lint, lint:deps exit 0. ocr reviewed both (recorded under D5).

*T11.36-D7 and T11.36-D8 done, Standard:* `930fccee` Price data says "Connected · the pricing provider refused this key" (proposed words, for the user's wording review) while the shell holds a refusal in memory (`RuntimeState.keyRefused`, `AppShell`); set when the Review's recovery or Get latest prices gets `Unauthorized`; cleared by saving or removing a key or a later Get latest prices that works (Get latest prices keeps its own words). The Review never clears it (an empty diagnostics list can also mean nothing was asked); only a `Saved` result clears it on Price data. New `e2e/d11/key-refused.spec.ts` (3 cases, 2 widths). One first-run pass, flagged with its mutation in the tdd-log. `35d1bb8d` W171's "Price data" is a link, through the menu's navigation, so unsaved Marks ask "Leave without saving?" (browser case in `review-diagnostics.spec.ts` passed on first run, after the unit case's code). Browser: 8 d11 spec files, 56 passed; review-diagnostics 10, review-fetched 8. Unit 228 pass; typecheck, tsc6, lint:deps, lint exit 0.

*T11.36-D9 and T11.36-D10 done, Light (decision 122): no ocr, no suite run.* `4ba1a89a` B11.5's `not.toContain(KEY)` over the compressed backup removed (`e2e/d11/restore-key.spec.ts`, 2 cases pass). `03bab9cb` `projectForDataset` counts the dataset's Daily Bars at the measured `bytesPerBar` (red: 20649 vs 23569; `tools/bench` 31 tests pass). The benchmark was not rerun: `bench.md`'s recorded ratio predates this change.

ocr of T11.36-D5 (session fd277a80): complete, 7 files, no findings. `evidence/D11/ocr/T11.36-D5-d0f80ebe.json`.

### T11.36-D11

*T11.36-D11 and T11.36-D12 done, Standard (no coordinator or module computation changed):* `8e891e4b` the Trade page's Marks table shows Change against Yesterday's Mark while today's cell is a Provisional Price (e.g. $57.80 vs $53.00: +$4.80), with the table's own `signed(...)` format; a W178 cell (valued from a Mark) keeps "—". `9d0d2ba5` Get latest prices and the W157 line move into the left column, between the identity card and the P&L card (new `CockpitProps.railNotes`): heading, then Get latest prices, then the line, directly above the P&L card. The "Couldn't refresh the page" line is unmoved. Red by assertion, then green; no first-run passes. Browser: layout, provisional, key-refused, d8p/cockpit, d2/cockpit-layout, 32 passed; unit 1499 in `src/ui/screens` and `src/ui/cockpit`.

ocr of T11.36-D11 (session 7e2cba25): complete, 6 files, no findings. `evidence/D11/ocr/T11.36-D11-9d0d2ba5.json`.

### T11.36-D fixes: complete cumulative run

The user's direction: one run after all the fixes, none per task. ocr on T11.36-D7, D8 and on D11, D12 was waiting on ocr's usage limit when this ran.

| Suite | Result | Output |
|---|---|---|
| Unit | 289 files, 3536 passed | `evidence/D11/suite-runs/T11.36-D-fixes-unit.txt` |
| Node integration | 178 files, 455 passed | `evidence/D11/suite-runs/T11.36-D-fixes-integration.txt` |
| Browser full tier, browser-1 | 129 passed (5.8m) | `evidence/D11/suite-runs/T11.36-D-fixes-browser-1.txt` |
| Browser full tier, browser-2 | 79 passed (4.5m) | `evidence/D11/suite-runs/T11.36-D-fixes-browser-2.txt` |
| Browser full tier, browser-3 | 55 passed (3.3m) | `evidence/D11/suite-runs/T11.36-D-fixes-browser-3.txt` |
| Browser full tier, browser-4 | 261 passed, 4 skipped (7.2m) | `evidence/D11/suite-runs/T11.36-D-fixes-browser-4.txt` |
| Static and verification checks | 14 of 14 exit 0 | `evidence/D11/suite-runs/T11.36-D-fixes-checks.txt` |

Commit `9d0d2ba5`; run complete (`run-complete.sh`). browser-4 at 7.2 minutes is under the 8-minute line, so no browser-5 stage yet.

### T11.36-D7

ocr of T11.36-D7 (session 4f0fa82a): complete, 10 files, 2 findings. `evidence/D11/ocr/T11.36-D7-35d1bb8d.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| medium | bug | `src/ui/useLatestPrices.ts:161` | Any `Recovered` result clears the refused flag, even when nothing checked the key (an `Unreachable` failure, or a recovery that made no provider call) | Valid | bug task T11.36-D7-B1 |
| medium | bug | `src/ui/useLatestPrices.ts:161` | A slow request started with the old key can answer `Unauthorized` after a new key is saved and set the flag against the new key | Valid | bug task T11.36-D7-B2 |

ocr on `d0f80ebe..35d1bb8d` (T11.36-D7 and D8, recorded under D7; nothing on D8's link): two Valid findings, each its own bug task.
- **T11.36-D7-B1:** Get latest prices clears the refusal on any `Recovered` result, so after an `Unauthorized` answer a retry during an outage (`Unreachable`), or a recovery that made no provider call (`NeedsSetup`, `NotWritable`, no open session), shows "Connected · key saved" though nothing checked the key. Cases: it should keep the refusal when the answer is `Unreachable`; it should keep it when no provider call was made; it should clear it when the provider answered without `Unauthorized`.
- **T11.36-D7-B2:** a request started under the old key can answer `Unauthorized` after a new key is saved, setting the refusal against the new key. Cases: it should ignore a refusal from a request started before the key was saved or removed; it should still set it from a request started under the current key.

### T11.36-D7-B1

ocr of T11.36-D7-B1 (session 3937bfba): complete, 8 files, 2 findings. `evidence/D11/ocr/T11.36-D7-B1-ca45deec.json`.

| Severity | Category | Location | Claim | Assessment | Outcome |
|---|---|---|---|---|---|
| high | bug | `src/ui/useLatestPrices.ts:96-99` | The hook's generation ref stops updating once the screen unmounts, so a press pending while the trader goes to Price data and saves a new key still sets the refusal on the new key | Valid | bug task T11.36-D7-B3 |
| medium | bug | `src/ui/screens/ReviewView.tsx:127-130` | The Review's generation ref updates in a passive effect, so an old-key answer between the commit and the effect flush could be accepted | Doubtful, can't happen today: the key changes only on Price data, a separate route, so no Review is mounted then | tech debt (B3's shared generation read also closes it) |

*T11.36-D7-B1 `030a32cf` and T11.36-D7-B2 `ca45deec` done.* B1: Get latest prices clears the refusal only when the answer carries something only a provider answer produces (a held provisional price, or a RateLimited, Partial, NoQuote or Unsupported diagnostic) and none of Unreachable, Unauthorized, NotConfigured, NeedsSetup, NotWritable; an answer with no diagnostics and no price keeps it. B2: the shell holds `keyGeneration` and gives Price data `keyChanged()` (clears the refusal and bumps it on a Saved save or removal); Get latest prices and the Review's open capture it at the start and ignore a refusal or clear from an earlier one (the Review strips the stale `Unauthorized`, so its W171 line doesn't show either). Red then green; 36 browser cases across key-refused, review-diagnostics, price-data, provisional; unit 1704 in `src/ui`.

ocr on B1 and B2 (recorded under B1): one Valid, one Doubtful.
- **T11.36-D7-B3:** `useLatestPrices.ts:96-99` reads the generation from a ref an effect refreshes, which stops once the screen unmounts; a press pending while the trader goes to Price data and saves a new key still passes the check and sets the refusal on the new key. Cases: it should ignore a refusal answered after the screen unmounted and a key was saved; read the current generation from the shell at answer time, not a per-screen copy.
- The Review's passive-effect gap is Doubtful and can't happen today (no Review is mounted while Price data changes the key): to `tech-debt.md`; B3's shared read closes it anyway.

### T11.36-D7-B3

*T11.36-D7-B3 done* `47b4052d`: the shell holds the key generation in a ref; `RuntimeState.keyGenerationNow` (replacing `keyGeneration`) reads it, and Get latest prices and the Review's open compare the generation they started under with it when the answer arrives; the per-screen refs and their effects are gone (which also closes the Doubtful passive-effect gap). Red then green; browser 36 passed across the four d11 files; unit 1705 in `src/ui`; typecheck, tsc6, lint, lint:deps exit 0.

ocr of T11.36-D7-B3 (session 3653b6ad): complete, 6 files, no findings. `evidence/D11/ocr/T11.36-D7-B3-47b4052d.json`.

### T11.36-D fixes and T11.36-D7-B1, B2, B3: complete cumulative run

The user's direction (2026-12-02): a complete run covering B1, B2, B3 after the earlier run; no critic.

| Suite | Result | Output |
|---|---|---|
| Unit | 289 files, 3543 passed | `evidence/D11/suite-runs/T11.36-D7-B3-unit.txt` |
| Node integration | 178 files, 455 passed | `evidence/D11/suite-runs/T11.36-D7-B3-integration.txt` |
| Browser full tier, browser-1 | 129 passed (5.9m) | `evidence/D11/suite-runs/T11.36-D7-B3-browser-1.txt` |
| Browser full tier, browser-2 | 79 passed (4.6m) | `evidence/D11/suite-runs/T11.36-D7-B3-browser-2.txt` |
| Browser full tier, browser-3 | 55 passed (3.4m) | `evidence/D11/suite-runs/T11.36-D7-B3-browser-3.txt` |
| Browser full tier, browser-4 | 261 passed, 4 skipped (7.6m) | `evidence/D11/suite-runs/T11.36-D7-B3-browser-4.txt` |
| Static and verification checks | 14 of 14 exit 0 | `evidence/D11/suite-runs/T11.36-D7-B3-checks.txt` |

Commit `a8ab474a`; run complete (`run-complete.sh evidence/D11 T11.36-D7-B3`). browser-4 at 7.6 minutes is under the 8-minute line, but close to it.
