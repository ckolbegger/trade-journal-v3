# Deliverable D10R Wave 2 — Persistence, Fact Seams & Market Data Deepening

> **Scope:** Candidate 5 (`domain-records.ts`, single version-table migration engine behind `PersistenceSeam`, required coordinator deps & dead `getReviewMarksView` pruning, shared `generateId` / `isValidYmdDate`), Candidate 2 (`ReferenceCatalog` in-tx `loadSnapshotInTx` + `stageSeedDefaultsInTx`, deleting `resolve()`), and Candidate 1's OHLC-to-Mark validation guard (`mark-sanity.ts`, `SaveManualMark` internal batch delegation, `configureProvider` credential-sync helper).
> **Baseline:** `HEAD = d875082e` (`antigravity-neon`), schema stays **`v9`**, `Installed Capability Manifest` stays **`v10`** (removing pruned zero-caller operations `'ReferenceCatalog.resolve'` and `'TradeViewsAndReporting.getReviewMarksView'`), zero durable data format changes.
> **Per-task commit cadence (`AGENTS.md` Rule 6):** Each completed task (`W2-01`–`W2-08`) lands as a green local checkpoint commit (`tsc --noEmit`, `eslint . --max-warnings=0`, `vitest run`) after vertical Red → Green TDD and clean pre-commit OCR review (`ocr review` in a fresh read-only subagent on uncommitted source/test changes). Independent browser-critic sign-off runs at the end of Wave 2 before handing back to plan Wave 3.

---

## 1. Locked User Design Decisions (`Q1`–`Q5`)

| # | Decision | Confirmed Choice |
|---|---|---|
| **Q1** | **Pure Domain Records & Utility Consolidation** | Extract pure zero-dependency `src/shared/domain-records.ts` and `src/shared/id.ts`; update `persistence/idb.ts` and all consumers; zero `persistence/idb.ts` imports in `src/ui/` or `src/trade-analysis/`; collapse duplicate `genId`/`generateId` and `isValidYmd`. |
| **Q2** | **Persistence Version-Table Migration Engine** | Hide a single version-table migration engine behind `PersistenceSeam.migrateWorkspace` accepting typed `afterCopyStep` (`WriteTxHandle`), remove raw `indexedDB` from `PersistenceSeam` and raw `IDBDatabase` from `Workspace`, fix unguarded `catch`-block pointer recheck in `migrations.ts`, add `Journal.stageSeedDefaultsInTx`, delete all 8 `migrateWorkspaceV*` functions, and consolidate `migration-v*-v*.test.ts` into `tests/unit/migrations.test.ts`. |
| **Q3** | **Two-Method `ReferenceCatalog` In-Tx Seam** | Add `loadSnapshotInTx(tx, { families?, includeMeta? })` (scoped by family/meta) and `stageSeedDefaultsInTx(tx, now)` to `ReferenceCatalog`, wire all 4 coordinators through it (zero raw `catalog_*` reads outside `reference-catalog.ts`), delete uncalled `ReferenceCatalog.resolve()` (+ manifest entry & replace dead test). |
| **Q4** | **`MarketData` Decomposition & OHLC-to-Mark Guard** | Extract `src/market-data/mark-sanity.ts` (reusing `computeOptionIntrinsic`), fix OHLC-to-Mark validation guard in `recover()`, extract internal credential-sync helper in `configureProvider`, and delegate `SaveManualMark` internally onto the single batch write path. |
| **Q5** | **Required Coordinator Dependencies & Dead Code Pruning** | Make `tradeRecord`, `journal`, `marketData`, `catalog`, `clock` required on coordinators (removing silent fallbacks), and delete dead `TradeViewsAndReporting.getReviewMarksView` (+ manifest entry & migrate all unique edge-case tests onto `DailyReview.open` / `getTradeDetail`). |

---

## 2. 5-Bucket Test Matrix (`AGENTS.md` Rule 5)

| Seam | 1. Worked Examples | 2. Lifecycle / Availability | 3. Exact Boundaries & Precision | 4. Anomalies / Gaps / Rollback | 5. Property / Cross-Seam Invariants |
|---|---|---|---|---|---|
| **`PersistenceSeam.migrateWorkspace` & `migrations.ts`** | Chained `v1 -> v9` migration preserving institutions, accounts, trades, facts, entries, marks, acks; `v7 -> v8` option strategies; `v8 -> v9` bars/config | Empty root / missing pointer (`MigrationBlocked`), already at target schema (idempotent `Migrated` / `AlreadyCurrent`), `Workspace.initialize` upgrade | Exact row-count verification across all copied stores, unique `by_obligation_key` index on `journal_debt` & `journal_declines`, `schemaVersion` bump in `workspace_meta` & pointer | Injected `after_copy` failure rollback preserving prior gen; `afterCopyStep` error rollback; catch-block pointer recheck error safely returns `MigrationBlocked`; racing-tab promoted candidate preserved; pointer mismatch blocked | Concurrent `migrateWorkspace` and concurrent `Workspace.initialize` serialization via `withWorkspaceMigrationLock` |
| **`ReferenceCatalog` (`loadSnapshotInTx`, `stageSeedDefaultsInTx`)** | Scoped family reads returning `institutions`, `accounts`, `strategies`, `closeReasons`, label maps, sorted `activeCloseReasons`, `stageSeedDefaultsInTx` seeding 4 strategies + 4 close reasons | `Active` vs `Archived` Institution/Account, `Active` vs `Retired` Strategy, missing IDs returning `null`, `RuntimeNotWritable` write rejection | `selectableAccountCount` counts only Active accounts under Active institutions; idempotent `stageSeedDefaultsInTx` leaves `catalogRevision` unchanged when already seeded | Scoped read (`families`, `includeMeta: false`) never accesses unincluded object stores (verified by non-vacuous single-store IDB tx test) | All 4 coordinators read `catalog_*` stores exclusively through `ReferenceCatalog` (`0` direct `tx.get*('catalog_*')` outside `reference-catalog.ts`) |
| **`mark-sanity.ts` & `MarketData` (`recover`, `save`, `configureProvider`)** | `checkStockMarkSanity`, `checkOptionMarkSanity`, `computeOptionIntrinsicFromUnderlying`, `checkMarkBatchSanity` chained session sanity, `SaveManualMark` single entry | Disabled / `NeedsSetup` / `Enabled` provider, `SkippedReadOnly`, empty/invalid key rejection, Option `$0.00` pre- vs on-expiration | Exact `Rational` thresholds (`5%` stock move, `-50%/+100%` option move, `7x-13x` slip), exact OHLC invariant (`0 < low <= open, close <= high`) | Inverted/non-positive OHLC bars write 0 bars AND 0 marks & leave stores untouched via `snapshotAllStores`; `configureProvider` credential rollback on `throw` / `Conflict` / `RuntimeNotWritable`; `SaveManualMark` rejection & ack superseding | `SaveManualMark` delegates identically onto `SaveManualMarkBatch` single-entry write path; `recover()` valid bars subset succeeds alongside skipped invalid bars |
| **`TradeViews` & `DailyReview` (migrated `getReviewMarksView` coverage)** | Dual-Marks Open Option grouping, multi-trade symbol deduplication, live evaluation, OV-04 fallback, Price History explicit gaps | Pre-expiration Open Option vs `SettlementDue` post-expiration omission from Marks list, `RuntimeNotWritable` safety | Option-before-Stock `fallbackEntry` promotion on same ticker, expiration-day Option mark omission | Corrupted/missing option mark on intermediate day falls back cleanly without breaking Stock symbol evaluation | Unanimous zero `getReviewMarksView` references; zero direct `persistence/idb` imports in UI/`TradeAnalysis` |

---

## 3. Pruned Code & Deleted-Test Audit Table ("Replace, Don't Layer")

| Pruned Production Symbol / Code | Location | Replacement / Where Covered | Deleted or Replaced Test Coverage |
|---|---|---|---|
| Domain record types mixed into `persistence/idb.ts` & duplicate `genId`/`isValidYmd` | `src/persistence/idb.ts`, `catalog`, `market-data`, `trade-workflows`, `daily-review` | `src/shared/domain-records.ts`, `src/shared/id.ts`, `src/shared/instrument.ts:isValidYmdDate` | Existing tests updated to import from `shared/domain-records.ts`; `0` `persistence/idb` imports in UI/`TradeAnalysis` |
| `PersistenceSeam.indexedDB`, raw IDB seeding in `workspace.ts`, `openRaw`/`reqToPromise`, 9-case switch, and `migrateWorkspaceV1ToV2`..`V8ToV9` | `src/persistence/idb.ts`, `src/persistence/migrations.ts`, `src/workspace/workspace.ts`, `src/journal/journal.ts` | Single version-table `migrateWorkspace` behind `PersistenceSeam` using `SCHEMA_ENSURERS`, `Journal.stageSeedDefaultsInTx`, typed `runCandidateWriteTx` | Consolidated 5 redundant files (`migration-v1-v2.test.ts`, `v5-v6`, `v6-v7`, `v7-v8`, `v8-v9`) into `tests/unit/migrations.test.ts` + new catch-block cleanup regression |
| `ReferenceCatalog.resolve` & unused resolve types + raw `catalog_*` reads in coordinators + standalone manifest op | `src/catalog/reference-catalog.ts`, `src/shared/capabilities.ts`, all 4 coordinators | Deep 2-method in-tx seam `loadSnapshotInTx` + `stageSeedDefaultsInTx` | Replaced `catalog.resolve` test in `reference-catalog.test.ts` with `loadSnapshotInTx` / `stageSeedDefaultsInTx` tests while keeping `RuntimeNotWritable` assertion |
| Sanity functions inside `market-data.ts`, duplicated `computeOptionIntrinsic`, duplicate `SaveManualMark` tx path, duplicate secret rollback, unguarded `candidateMarks` | `src/market-data/market-data.ts` | `src/market-data/mark-sanity.ts`, shared `computeOptionIntrinsic`, `parseValidOhlcBar`, `saveManualMarkBatch` delegation, `runProviderConfigWithSecretSync` | Updated imports across tests; added Red -> Green OHLC-to-Mark guard & `configureProvider` rollback tests |
| Optional coordinator fallback deps & dead `TradeViewsAndReporting.getReviewMarksView` | `trade-workflows.ts`, `trade-views.ts`, `daily-review.ts`, `workspace.ts`, `capabilities.ts` | Required constructor deps; callers use `dailyReview.open` / `views.getTradeDetail` | Removed `getReviewMarksView` calls & migrated every unique assertion (dedup, dual-Mark, expiration omission, fallbackEntry, `d9r-refactor` cross-check) onto `dailyReview.open` |

---

## 4. Ordered Tasks

- [x] `W2-01` (`a375f5b4`) Write Wave 2 task breakdown, 5-bucket test matrix, and pruning audit (`docs/d10r-wave2-task-breakdown.md`)
- [x] `W2-02` (`6f233620`) Extract `src/shared/domain-records.ts` & `src/shared/id.ts`, decouple `persistence/idb.ts`, and deduplicate `genId` / `isValidYmd`
- [x] `W2-03` (`2a46e8c9`) Unify version-table migration engine behind `PersistenceSeam`, add `Journal.stageSeedDefaultsInTx`, fix catch rollback bug, and consolidate `tests/unit/migrations.test.ts`
- [x] `W2-04` (`cac17f0c`) Deepen `ReferenceCatalog` (`loadSnapshotInTx` + `stageSeedDefaultsInTx`), wire all 4 coordinators, and delete `ReferenceCatalog.resolve()`
- [x] `W2-05` (`b774a605`) Extract `src/market-data/mark-sanity.ts`, fix `recover()` OHLC-to-Mark guard, delegate `SaveManualMark`, and extract credential-sync helper
- [x] `W2-06` (`e9a56b5e`) Require coordinator dependencies and prune dead `getReviewMarksView` (+ migrate unique test assertions)
- [x] `W2-07` (`d4ca50ec`) Wave 2 branch coverage audit, full static/build/Vitest/Playwright E2E verification
- [x] `W2-08` Independent Browser Critic gate for Wave 2, update doc checklist, and hand back to plan Wave 3

---

## 5. Verification Summary

- **TypeScript (`./node_modules/.bin/tsc --noEmit`):** 0 errors
- **ESLint (`./node_modules/.bin/eslint . --max-warnings=0`):** 0 errors, 0 warnings
- **Production Build (`./node_modules/.bin/vite build`):** Passed cleanly (`dist/` built with service worker & asset chunks)
- **Vitest (`./node_modules/.bin/vitest run`):** `54 / 54` test files passed, `579 / 579` tests passed
- **Playwright E2E (`./node_modules/.bin/playwright test`):** `12 / 12` specs passed (clean WCAG AA, offline cold restart, Replay, Options, IntegrityBlocked)
- **Pre-Commit OCR Reviews (`ocr review` via `anthropic/claude-opus-5-5`):** Clean (`0` unresolved findings) across `W2-03`, `W2-04`, `W2-05`, `W2-06` (`ocr2.json`), and `W2-07`
- **Independent Browser Critic (`http://localhost:5183`, verified via `BROWSER_HOST_FACTS`):**
  - **Verdict:** **PASS** (`0` console errors, `0` uncaught page errors)
  - Verified desktop (`1440x900`) & mobile (`390x844`, zero horizontal overflow) across Onboarding & Accounts, New Plan -> Entry -> Trade Detail Cockpit, Daily Review Marks sanity check (`"$405.00 or $40.50?"`) & Save, About readiness/provider config (`Schema v9`, `Manifest v10 · D10`), reload persistence, and warm paper/ink prototype token parity (`#f7f3ea`, `#ffffff`, `#1c1b19`, `#55524b`, `#d9d3c5`, pill controls, `tabular-nums`).
  - **Pre-Existing UI Polish Items Logged for Wave 3 Presentation & UI Planning:**
    1. Cockpit `Today` PriceTrack `Avg` and prior-close markers collide beneath the horizontal track vs `prototypes/trade-detail/index.html` (`Avg` above, `prev` below).
    2. Cockpit `Position` Lots table cells wrap `$200.00` / `$400.00` mid-number at `1440px` (`white-space: nowrap` in prototype).
    3. Same-day `Today` drawer shows `"Marks needed"` while Daily Review states eligible after close.
    4. Raw enum/ISO labels in UI (`PlannedLeg`, `FilledAsPlanned`, `PlanConfirmation`, `DailyReview`, raw ISO date in Conditions).
    5. Minor spacing/copy polish (`Accounts` input placeholder truncation, mobile `"New Plan"` tab wrap, repeated `"Open"`/`"Needs you"` labels, Review step chip color on 0 eligible trades).
