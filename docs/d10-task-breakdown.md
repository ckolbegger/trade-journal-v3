# Deliverable D10 — Detailed Task Breakdown & 5-Bucket Test Matrix

> **Scope:** [D10 — Automated Mark Retrieval (MarketData.app) & Underlying OHLC Daily Bars](implementation-plan.md#L378) (`OV-09` in [implementation-plan.md](implementation-plan.md#L32)).
> **CORS Confirmation:** User has verified directly that `https://api.marketdata.app` permits browser CORS requests, so no proxy or live CORS verification spike is required.
> **Durable Changes:** Schema **`v8 → v9`** (`market_bars`, `market_provider_config`, backward-compatible widening of `MarketMarkRecord` for `source` / `providerId` / `observedAt`), isolated non-exported device-local IndexedDB **`tjv3_local_secrets`** (`provider_secrets` store), and `Installed Capability Manifest` **`v10`** (`D10`, adding `MarketData.getProviderConfiguration`, `MarketData.configureProvider`, `MarketData.recover`, and `providerAdapters: ['marketdata_app']`).
> **Acceptance Coverage:** `AC-MARK-002` (**full**), `AC-MARK-003` (**full**), `AC-MARK-004` (**full**), `AC-MARK-005` (**full**), `AC-MARK-006` (**partial** — single-Instrument Stock OHLC Daily Bars persisted & displayed honestly; synchronized multi-Instrument spreads in `D11`, trailing-stop OHLC in `D24`), `AC-DEL-001` (**partial** — offline cold restart with configured provider; Restore in `D12`), plus `AC-RESP-001`, `AC-UI-001`, `AC-UI-002`, and `AC-CAP-001`.

---

## 1. Recorded Design Decisions (`A1`–`A4`)

All four design decisions have been reviewed and confirmed with the user:

| # | Decision | Confirmed Choice | Rationale |
|---|---|---|---|
| **A1** | **Split-Adjusted Only Daily Candles** | Request `adjustsplits=true&adjustdividends=false` on `/v1/stocks/candles/D/{symbol}/`. | Matches TradingView's default configuration (`ADJ` OFF: split-adjusted, unadjusted for cash dividends) so OHLC bars match TradingView without retroactively drifting on future ex-dividend dates. |
| **A2** | **Option Quote Precedence (`OV-09` — Option A)** | On `/v1/options/quotes/{occSymbol}/`, use **`mid` only** when at least one of finite `bid > 0` or `ask > 0` (prefer finite `mid > 0`, otherwise `(bid + ask) / 2`). **Never fall back to `last`** and never auto-save `$0.00` on `0/0` or `null` quotes. | Avoids distorted stale `last` prints on illiquid contracts and avoids falsely marking 30-DTE OTM options `$0.00`. Missing quote cells stay Missing in Review and surface per-date 1-click **`Use $X.XX`** intrinsic buttons (computed from that exact session's Underlying close) + multi-day **`Fill all N with intrinsic`** for ITM contracts, or quiet **`Use $0.00`** / **`Can't get a price`** for OTM contracts. |
| **A3** | **Bounded Gap-Only Auto-Recovery + Manual Refresh** | `DailyReview.open` auto-recovers only completed-session dates with an actual gap (missing Mark, `AcknowledgedUnavailable` Mark, or missing Stock Daily Bar) within each open Instrument's `[earliestRelevanceDate, reviewDate]`. An explicit **"Refresh Marks"** button in `Review` forces a provider refresh for the active window (honoring sticky Manual Marks and identical-price no-op). | Avoids redundant API requests on every `DailyReview.open` while giving the trader an explicit refresh path if late-settling provider EOD quotes stabilize. |
| **A4** | **Isolated Static API Key DB & UI Placement** | Store the single static MarketData.app API key (no OAuth/refresh token) write-only in an isolated IndexedDB database (`tjv3_local_secrets` / store `provider_secrets`) excluded from workspace generation migrations and future D12 backups; keep nonsecret `market_provider_config` inside `tjv3_ws_gen_<N>`. Place the **Pricing Provider** settings card inside the existing **About** view (`AboutView.tsx`) below `Workspace Time Zone`. | Keeps restored workspaces safe (`NeedsSetup` automatically when the local secret is absent without leaking credentials) and avoids crowding the 5-tab mobile bottom navigation (`Trades`, `Review`, `New Plan`, `Accounts`, `About`), preserving existing `e2e/d1-foundation.spec.ts` selectors. |

---

## 2. Execution Order & Dependency Graph

Deliverable `D10` executes in five vertical phases (`D10-01` through `D10-16`):

```mermaid
flowchart LR
  subgraph PA["Phase A: Persistence & Manifest (v8 -> v9)"]
    T01["D10-01: Schema v9, tjv3_local_secrets, migrate v8->v9"]
    T02["D10-02: Capability Manifest v10 (D10)"]
  end
  subgraph PB["Phase B: Provider Port & Test Server"]
    T03["D10-03: PricingProvider + MarketDataAppProvider"]
    T04["D10-04: Local HTTP Test Pricing Server"]
  end
  subgraph PC["Phase C: MarketData Config, Recovery & Bars"]
    T05["D10-05: getProviderConfiguration & configureProvider"]
    T06["D10-06: MarketData.recover (sticky Manual, Bars, Ack)"]
    T07["D10-07: Series/Frames/Save Override provenance"]
  end
  subgraph PD["Phase D: Replay OHLC, Coordinators & UI"]
    T08["D10-08: TradeAnalysis.replay & corridor-geometry OHLC"]
    T09["D10-09: Wire DailyReview.open, TradeViews, Runtime"]
    T10["D10-10: AboutView Pricing Provider Card"]
    T11["D10-11: DailyReviewView Provenance & Refresh"]
    T12["D10-12: CorridorChart & ReplayOverlay Candles"]
  end
  subgraph PE["Phase E: Deliverable Gates"]
    T13["D10-13: Mock-free Vitest Integration Suite"]
    T14["D10-14: Playwright E2E Spec (d10-automated-marks)"]
    T15["D10-15: Coverage, Build, Full Suite, & OCR Review"]
    T16["D10-16: Independent Browser Critic Parity Gate"]
  end

  T01 --> T02
  T01 --> T05
  T03 --> T04
  T03 --> T05
  T03 --> T06
  T05 --> T06 --> T07
  T07 --> T08
  T07 --> T09
  T08 --> T12
  T09 --> T10
  T09 --> T11
  T09 --> T12
  T10 --> T13
  T11 --> T13
  T12 --> T13
  T04 --> T13
  T13 --> T14 --> T15 --> T16
```

---

## 3. 5-Bucket Test Matrix (`AGENTS.md` Rule 5)

Every behavior-bearing task in `D10` follows the 5 assertion rules before implementation:
- **(a)** One contract per `it()` or `it.each` (no multi-scenario mega-tests).
- **(b)** Reuse `tests/helpers/builders.ts`, `tests/helpers/store-snapshot.ts`, `tests/helpers/workspace-harness.ts`, and new `tests/helpers/local-pricing-server.ts`.
- **(c)** Assert exact rejection `field`, error code/status, diagnostics code, and `RuntimeNotWritableResult` fields — never just `!ok` or `Rejected`.
- **(d)** Prove non-mutation across all workspace stores **and** `tjv3_local_secrets` via `snapshotAllStores` before vs. after on every rejected or `RuntimeNotWritable` mutation.
- **(e)** Assert exact `Rational` (`num`/`den`) values alongside formatted display strings and guarantee non-vacuous inputs on guards and `fast-check` properties.

| Seam | 1. Worked Examples | 2. Lifecycle / Availability States | 3. Exact Boundaries & Precision | 4. Anomalies / Gaps / Rollback | 5. Property Invariants (`fast-check`) |
|---|---|---|---|---|---|
| **Persistence `v8 → v9` & `LocalSecretStore`** | Live v8 workspace with trades/marks/acks upgrades to v9 (`schemaVersion: 9`), preserves v8 records, sets default `Disabled` provider config, and stores/deletes isolated secret in `tjv3_local_secrets` | `Empty` vs `v8` live migration; `NeedsSetup` when workspace config is `Enabled` but `tjv3_local_secrets` lacks token; `RuntimeNotWritable` write gate blocks config/secret mutations cleanly | Existing v8 `MarketMarkRecord` (`source: 'Manual'`) reads seamlessly alongside widened v9 `source: 'Provider'` fields; generation pointer CAS preserves v8 on injected copy failure | Mid-flight failure inside `migrateWorkspaceV8ToV9` deletes candidate DB cleanly and leaves v8 generation intact; secret store failure never corrupts workspace stores | Idempotent re-run of `migrateWorkspaceV8ToV9` and `Workspace.initialize`; secret store never leaks plaintext tokens via any workspace read/status snapshot |
| **`MarketDataAppProvider` (`PricingProvider` HTTP Adapter)** | Parses columnar Stock candles (`s: "ok"`, `t`, `o`, `h`, `l`, `c`, `v`) with UNIX seconds in `America/New_York` (`EST`/`EDT`) using `adjustsplits=true&adjustdividends=false` (`A1`), and Option quotes using `mid` when `bid > 0 || ask > 0` (`A2` Option A) across HTTP `200` & `203` | `testConnection` succeeds on HTTP `200`/`203` and returns typed failures for `401`/`403` Unauthorized, `429` RateLimited, `5xx` Upstream, and Offline/Network abort | UNIX timestamps across EST/EDT DST transitions (`2026-11-02` EDT vs `2026-11-09` EST) resolve exact `YYYY-MM-DD`; option `bid = 0, ask = 0.05` (`mid = 0.025`) succeeds while `bid = 0, ask = 0` or `null` quotes emit `NoBidAskQuote` (zero `last` fallback); invalid `high < low` rejected per row | `s: "no_data"` yields empty observations (no error/mark); malformed JSON, non-finite numbers, negative stock close, or partial symbol errors isolate failing symbol without dropping sibling symbols | Arbitrary valid OHLC series preserves `low <= open,close <= high` and exact decimal string conversion through `tryFromDecimalString` |
| **`MarketData` (`configureProvider`, `recover`, `save`, `readSeries`)** | Configures `marketdata_app` with `NeedsSetup → Enabled`; recovers 3-day stock OHLC + option Marks (`snapshotId += 1`, Bar close seeds initial Provider Mark on empty keys) | `Disabled` returns safe `NotConfigured` context (`status: 'Ready'`); `Enabled` missing token self-heals status to `NeedsSetup`; sticky `Manual` Mark blocks Provider Mark overwrite while independent Bar refreshes (`AC-MARK-002`); `AcknowledgedUnavailable` is superseded by arriving Provider Mark (`AC-MARK-003`) | Identical provider price appends **0** new Mark revisions (no-op); changed provider price appends refresh revision (`intent: 'ProviderRefresh'`) with `effective: true`; editing a `Provider` Mark saves `intent: 'Override'` without requiring Correction reason; editing with Correction reason preserves Correction semantics | `401` / network timeout / `s: "error"` returns non-blocking `transientDiagnostics`, writes **0** Marks/Bars for failed symbol, creates **0** Acknowledgments, and commits valid sibling symbols (`AC-MARK-005`); invalid token or `RuntimeNotWritable` writes zero stores/secrets | Across arbitrary recovery sequences of `(Manual, Provider, Ack)` operations, effective `Manual` Mark is never overwritten by subsequent `recover()` runs (`AC-MARK-002`) |
| **`DailyReview` & `TradeViews` Coordinators** | `DailyReview.open` triggers `MarketData.recover` automatically, clears recovered missing-Mark tasks, carries `source: 'Provider' | 'Manual'` per row, and supplies `effectiveBars` to `DailyReview` & `TradeViews.replayTrade` | Provider disabled → works offline/manual seamlessly; Provider enabled & reachable → auto-populates Marks + Bars; Provider offline/partial → returns `Ready` view with transient diagnostics + remaining Manual tasks (`AC-DEL-001`); zero Review Session / Journal evidence written on recovery errors | Bounded gap recovery requests only `[earliestEntryDate, reviewDate]` (excluding future dates or pre-entry dates); `DailyReview.open` preserves `OV-02`/`OV-03` sanity and action preselection using recovered Marks | Partial provider failure surfaces non-blocking alert while still committing valid sibling Marks; stale snapshot mismatch on `DailyReview.save` after recovery forces `ReviewChanged` cleanly | `DailyReview` attention ranking & `TradeAnalysis` P&L remain identical whether matching EOD closing price entered via Manual Mark or Provider Daily Bar close |
| **`TradeAnalysis.replay` & `corridor-geometry` (OHLC)** | Underlying session with Stock Daily Bar sets `bar: { open, high, low, close }` -> emits `PriceCandle`; session with close-only Mark emits `PriceDot` (no `PriceCandle`); missing Mark+Bar emits `MissingMarkBand` (`AC-MARK-004`) | Long Option Underlying reference strip vs Option price strip (`PriceDots` only, no fabricated option OHLC candles); Stock Closed/Open sessions with mixed Bar + close-only Mark + missing-Mark interior gap | Candle high/low extrema expand `priceTicks` domain (`yPrice`) so upper/lower wicks never clip above `priceTop` or below `priceBottom`; Doji (`open === close`) renders distinct horizontal body bar with upper/lower wick | Corrupted/missing Bar leaves close-only Mark as `PriceDot`; Bar without corresponding effective Mark is excluded from fabricated lines and treated honestly (`bar` alone does not fabricate Mark valuation) | Across arbitrary generated mixes of Bar sessions, close-only sessions, and gaps, `priceCandles ∩ missingBands === ∅`, zero candles fabricated on close-only dates, and `high >= Math.max(open, close)` / `low <= Math.min(open, close)` in pixel `y` (`yHigh <= yLow`) |
| **Presentation UI (`AboutView`, `DailyReviewView`, `CorridorChart`, `ReplayOverlay`)** | `AboutView` saves MarketData.app token (`Enabled`, redacted mask, zero secret echo in DOM); `DailyReviewView` displays `Provider` pill badge, `"Refresh Marks"` button, and allows manual `Override`; `CorridorChart` renders green/red/neutral candles + OHLC tooltip/readout/table | `Recovery Only` disables Pricing Provider save/test/disable controls cleanly; `NeedsSetup` prompts re-entering token after Backup/Restore; offline/provider failure renders accessible diagnostic alert without blocking Review | `CorridorChart` responsive widths (`720px` desktop vs `340px` mobile) keep OHLC candles non-overlapping within `slotWidth`; screen-reader `Replay` session table includes `O / H / L / C` values on Bar sessions | Token dirty-state warns before tab navigation (`onDirtyChange(true)`) and clears on Save/Disable; blank token on `Enabled` save shows field validation error and mutates nothing | — |

---

## 4. Detailed Task Breakdown (`D10-01` – `D10-16`)

### Phase A — Persistence, Secret Store, & Migration (`v8 → v9`)

#### `D10-01` — Schema `v9` Stores, `LocalSecretStore`, & Generation Migration `v8 → v9`
- **Targets:** [src/persistence/idb.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/persistence/idb.ts), `src/persistence/local-secrets.ts` *(new)*, [src/persistence/migrations.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/persistence/migrations.ts), [src/workspace/workspace.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/workspace/workspace.ts)
- **Design:**
  - Bump `CURRENT_SCHEMA_VERSION = SCHEMA_VERSION_V9 = 9`.
  - Add object stores in `ensureWorkspaceV9Stores` (extending v8 stores):
    - `market_bars` (keyPath `'id'`, indexes `by_symbol` `['symbol']`, `by_symbol_date` `['symbol', 'sessionDate']`) storing `{ id, symbol, sessionDate, open, high, low, close, volume?, source: 'Provider', providerId: 'marketdata_app', observedAt?, revision, effective, recordedAt }`.
    - `market_provider_config` (keyPath `'key'` = `'singleton'`, `{ key: 'singleton', activeProviderId: 'marketdata_app' | null, enabled: boolean, status: 'Disabled' | 'Enabled' | 'NeedsSetup', revision: number, updatedAt: string }`).
  - Widen `MarketMarkRecord` cleanly (100% backward-compatible with v8 `Manual` records): `source: 'Manual' | 'Provider'`, `providerId?: 'marketdata_app'`, `intent: 'Initial' | 'Override' | 'Correction' | 'ProviderRefresh'`, `observedAt?: string`.
  - Create isolated `tjv3_local_secrets` database via `createLocalSecretStore(indexedDB)` (`provider_secrets` store keyed by `providerId`) with `getSecret`, `setSecret`, `hasSecret`, `deleteSecret` gated on write-gate where mutating.
  - Implement `migrateWorkspaceV8ToV9` using `runCandidateCopyMigration` (copying all v8 stores, initializing default `Disabled` `market_provider_config` singleton, preserving existing `market_marks` / `market_acknowledgments` / trades, and verifying pointer CAS + pre-delete recheck). Register v8→v9 step in `Workspace.initialize`.
- **TDD Tests (`tests/unit/migration-v8-v9.test.ts` & `tests/unit/local-secrets.test.ts`):**
  - *Bucket 1:* Live `v8` workspace with open Option/Stock trades and existing `Manual` Marks upgrades cleanly via `Workspace.initialize` to `v9` preserving all records and seeding `Disabled` provider config.
  - *Bucket 2:* `tjv3_local_secrets` read/write/delete lifecycle and absence when workspace initializes `Empty`.
  - *Bucket 3:* Pre-existing v8 `MarketMarkRecord` (`source: 'Manual'`) deserializes and sorts identically under `v9`.
  - *Bucket 4:* Injected candidate failure rolls back cleanly without modifying `v8` generation; concurrent bootstrap pointer flip aborts without deleting promoted `gen_2`; `RuntimeNotWritable` rejects secret write with zero mutation.
  - *Bucket 5:* Re-running `migrateWorkspaceV8ToV9` is idempotent.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/migration-v8-v9.test.ts tests/unit/local-secrets.test.ts tests/unit/workspace.test.ts`

#### `D10-02` — `Installed Capability Manifest` Bump (`v10` / `D10`)
- **Targets:** [src/shared/capabilities.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/capabilities.ts), `tests/unit/readiness.test.ts`, `e2e/d1-foundation.spec.ts` (update manifest version assertions if pinned to `v9`).
- **Design:**
  - Update `manifestVersion: 10`, `releaseDeliverable: 'D10'`, `schemaVersion: 9`.
  - Append `'MarketData.getProviderConfiguration'`, `'MarketData.configureProvider'`, `'MarketData.recover'` to `operations`, and `'marketdata_app'` to `providerAdapters`.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/readiness.test.ts tests/unit/migration-v8-v9.test.ts`

---

### Phase B — `PricingProvider` Port, `MarketDataAppProvider`, & Local HTTP Test Server

#### `D10-03` — Pure `PricingProvider` Interface & `MarketDataAppProvider` HTTP Adapter (`OV-09`)
- **Targets:** `src/market-data/pricing-provider.ts` *(new)*, `src/market-data/marketdata-app-provider.ts` *(new)*
- **Design:**
  - Define provider-agnostic `PricingProvider` port:
    - `readonly providerId: 'marketdata_app'`
    - `fetchClosingObservations(request: ProviderFetchRequest): Promise<ProviderFetchResult>`
    - `testConnection(token: string, options?: { fetchImpl?: typeof fetch; signal?: AbortSignal }): Promise<ProviderConnectionTestResult>`
  - Request spans per Instrument (`{ symbol, instrumentKind: 'Stock' | 'Option', fromDate, toDate }`), returning normalized per-symbol observations (`bars` for Stock with validated decimal strings `open`, `high`, `low`, `close`, `volume?`, `observedAt`; `marks` for Option with `price`, `observedAt`) and typed per-symbol / global transient diagnostics (`Unauthorized`, `Forbidden`, `RateLimited`, `NetworkOffline`, `UpstreamError`, `InvalidPayload`).
  - `MarketDataAppProvider`:
    - Configurable `baseUrl` (default `'https://api.marketdata.app'`, injectable for local HTTP test server / Vite/Playwright E2E tests).
    - Sends `Authorization: Bearer <token>` header.
    - Stock Daily Bars: `GET /v1/stocks/candles/D/{symbol}/?from={fromDate}&to={toDate}&adjustsplits=true&adjustdividends=false` (`A1`, matching TradingView `ADJ` OFF). Converts UNIX epoch seconds to `YYYY-MM-DD` in `America/New_York` via `getExchangeDateForInstant` cleanly across DST boundaries; filters to requested U.S. trading dates; validates finite numbers, non-negative prices (`> 0` for stocks), and OHLC bounds (`low <= open, close <= high`).
    - Option Quotes: `GET /v1/options/quotes/{occSymbol}/?from={fromDate}&to={toDate}` (or `?date={d}` when `fromDate === toDate`). Accepts HTTP `200` and `203` (`OV-09`). Applies **`A2` Option A**: requires finite `bid > 0 || ask > 0` (`mid > 0` or `(bid + ask) / 2`), **never falls back to `last`**, and emits `NoBidAskQuote` when quotes are `0/0` or `null` so Review offers per-date intrinsic buttons instead.
    - `testConnection`: Lightweight `GET /v1/stocks/candles/D/SPY/?countback=1&adjustsplits=true&adjustdividends=false` check classifying `200`/`203` vs `401`/`403` vs `429` vs network failure without persisting secrets.
- **TDD Tests (`tests/unit/marketdata-app-provider.test.ts`):**
  - *Bucket 1:* Parses Stock columnar candles (`200` & `203`) and Option EOD quotes (`mid` when `bid > 0 || ask > 0`) into exact decimal strings.
  - *Bucket 2:* `testConnection` distinguishes valid `200`/`203`, `401` Unauthorized, `429` RateLimited, and rejected `fetch` offline failure.
  - *Bucket 3:* UNIX timestamps across EDT → EST switchover (`Nov 2` vs `Nov 9`) map exact NYSE dates; `bid = 0, ask = 0.05` yields `0.025` while `bid = 0, ask = 0` with `last = 0.15` emits `NoBidAskQuote` (never using `last`); `adjustsplits=true&adjustdividends=false` query verified.
  - *Bucket 4:* `s: "no_data"` yields empty observations with zero diagnostic errors; invalid OHLC (`high < low`), negative stock close, non-JSON, `404` on single symbol isolates failure to that symbol while sibling symbols succeed.
  - *Bucket 5:* `fast-check` property over generated candle timestamps/OHLC verifying monotonic date mapping and invariant `low <= min(open, close)` & `high >= max(open, close)` acceptance/rejection.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/marketdata-app-provider.test.ts`

#### `D10-04` — Real Local Node HTTP Test-Provider Server
- **Targets:** `tests/helpers/local-pricing-server.ts` *(new)*
- **Design:**
  - Lightweight Node `http.createServer` helper binding `127.0.0.1:0` with CORS headers (`Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Authorization, Content-Type`), configurable Bearer token validation, fixture registry by `(symbol, date)`, HTTP `200`/`203`/`401`/`429`/`500`/`s: "no_data"` response modes, and recorded request URL/auth inspection for mock-free Vitest integration and Playwright E2E tests.
- **Verify:** Covered directly by `D10-06` and `D10-13` / `D10-14` real HTTP runs.

---

### Phase C — `MarketData` Deepening (Config, Recovery, Bars, & Sticky Precedence)

#### `D10-05` — `MarketData.getProviderConfiguration` & `MarketData.configureProvider`
- **Targets:** [src/market-data/market-data.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/market-data/market-data.ts), [src/shared/capabilities.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/capabilities.ts)
- **Design:**
  - Wire optional `localSecrets` and `pricingProviders` map into `createMarketData(...)`.
  - `getProviderConfiguration()` returns `{ providerId: 'marketdata_app' | null, enabled: boolean, status: 'Disabled' | 'Enabled' | 'NeedsSetup', hasSecret: boolean, redactedTokenHint: string | null, revision: number, updatedAt: string }` (checking `localSecrets.hasSecret` when config is `Enabled` so a missing local secret returns `NeedsSetup` without altering stored history).
  - `configureProvider(command)` supports:
    - `{ kind: 'EnableMarketDataApp', apiToken?: string, expectedRevision?: number }` (requires non-empty token unless valid secret already stored in `localSecrets`; validates non-blank trimmed token; enforces `Persistence` write gate -> `RuntimeNotWritable` on `Recovery Only`/`Unsupported`; writes secret to `tjv3_local_secrets` and nonsecret config to `market_provider_config`).
    - `{ kind: 'DisableProvider', clearSecret?: boolean, expectedRevision?: number }` (sets `status: 'Disabled'`, preserves historical Mark/Bar provenance untouched).
    - `{ kind: 'TestConnection', apiToken?: string }` (read-only/non-mutating check using supplied token or saved secret; fails gracefully if `Disabled` or token missing).
  - Strict invariant: API tokens never appear in `ProviderConfigurationView`, `MarketData` errors, logs, or workspace IndexedDB stores.
- **TDD Tests (`tests/unit/market-data-provider.test.ts`):**
  - *Bucket 1:* `Disabled → EnableMarketDataApp → Enabled` persists redacted status + separate `tjv3_local_secrets` token, increments revision cleanly.
  - *Bucket 2:* Missing token when `market_provider_config.enabled === true` (simulating post-restore workspace) surfaces `NeedsSetup` and recovers to `Enabled` once token is re-saved; `DisableProvider` preserves historical provider Marks/Bars.
  - *Bucket 3:* Optimistic `expectedRevision` mismatch returns typed `Conflict` without overwriting config or secret; token trimming preserves exact secret.
  - *Bucket 4:* Blank/whitespace token rejects with `{ field: 'apiToken' }` and zero mutation across workspace stores + `tjv3_local_secrets`; `RuntimeNotWritable` aborts cleanly (`snapshotAllStores` invariant).
- **Verify:** `./node_modules/.bin/vitest run tests/unit/market-data-provider.test.ts`

#### `D10-06` — Bounded Automatic Recovery (`MarketData.recover`)
- **Targets:** [src/market-data/market-data.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/market-data/market-data.ts)
- **Design:**
  - Implement `marketData.recover({ reviewDate, expectedSessionDate, instruments: readonly { symbol, instrumentKind, earliestRelevantDate }[], forceRefresh?: boolean })`:
    1. **Read & Compute Gaps (no IDB tx held across network):** Read current effective Marks, Bars, active Acknowledgments, and provider configuration via `persistence.runReadTransaction`, plus token from `localSecrets`.
       - If provider is `Disabled` / unconfigured / `NeedsSetup`: return immediately with `{ status: 'Completed', recoveredCount: 0, barCount: 0, providerStatus, diagnostics: [] /* or NeedsSetup diagnostic when enabled */, snapshotId, bySymbol, effectiveBarsBySymbol }` (`AC-MARK-005` `NotConfigured` safe context).
       - Enumerate completed NYSE sessions in `[max(earliestRelevantDate), reviewDate]` per Instrument (`A3`: skip dates already having both effective Mark + Bar for Stocks or Mark for Options unless `forceRefresh: true`).
    2. **Bounded Provider Fetch:** Group contiguous missing date intervals per Instrument (`fromDate`, `toDate`) and call `provider.fetchClosingObservations` outside any IndexedDB transaction. Catch all HTTP/network errors as structured transient diagnostics (never creating Marks or Acknowledgments).
    3. **Atomic Write Reconciliation (one write tx, only if eligible observations exist):**
       - Re-read current effective heads inside write tx so concurrent Manual writes are never raced!
       - **Daily Bars (`Stock`):** Validate OHLC (`low <= open, close <= high`, finite positive decimals). If no effective Bar exists, write revision 1 (`effective: true`). If existing effective Bar differs, supersede previous (`effective: false`) and write next revision; if identical OHLC, **no-op**.
       - **Provider Marks (`Stock` close / `Option` quote):**
         - If current effective Mark for `(symbol, sessionDate)` has **`source === 'Manual'`** → **skip Mark** (`AC-MARK-002` sticky Manual precedence — no hidden Provider Mark revision!).
         - If current effective Mark has **`source === 'Provider'`**: if same exact `Rational` price → **no-op** (zero redundant revisions); if different → supersede prior (`effective: false`) and append `intent: 'ProviderRefresh'`, `effective: true`.
         - If no effective Mark exists: if active `AcknowledgedUnavailable` exists, update acknowledgment to `status: 'Superseded'` (`AC-MARK-003` keeping ack history visible) and append `source: 'Provider'`, `intent: 'Initial'`, `effective: true`.
       - Bump `market_meta.snapshotId` only when at least one Mark/Bar/Ack record actually changes.
       - Check runtime writability via `persistence.runWriteTransaction` — if `RuntimeNotWritable` during `DailyReview.open` (e.g. `RecoveryOnly`), skip persistence cleanly and surface safe transient diagnostic without blocking the read view!
- **TDD Tests (`tests/unit/market-data-recovery.test.ts`):**
  - *Bucket 1:* Bounded recovery fetches missing 3-day Stock OHLC Bars (`NVDA`) + Option Marks (`NVDA261218C00150000`), seeds Marks from Bar close on empty keys, sets `source: 'Provider'`, returns updated frames in one call.
  - *Bucket 2:* Provider `Disabled` returns safe empty recovery; `NeedsSetup` emits non-blocking diagnostic; `AcknowledgedUnavailable` key transitions to `Available` when Provider Mark arrives while keeping ack record as `'Superseded'` (`AC-MARK-003`); `Manual` Mark stays sticky when recovery returns a different close while Daily Bar updates independently (`AC-MARK-002`).
  - *Bucket 3:* Identical repeat recovery appends `0` new Mark/Bar revisions and does not bump `snapshotId`; changed Provider close appends `revision + 1` with `intent: 'ProviderRefresh'`.
  - *Bucket 4:* Network error / `401` / `500` / partial symbol failure adds transient diagnostic, commits valid sibling observations cleanly, writes **0** Marks/Bars/Acknowledgments on failed symbol, and leaves workspace unchanged under `Recovery Only` (`RuntimeNotWritable`).
  - *Bucket 5:* `fast-check` over random sequences of `[ManualSave, ProviderRecover, AssertUnavailable]` proving sticky Manual Marks are never overwritten by later `recover()` runs.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/market-data-recovery.test.ts`

#### `D10-07` — Extend `MarketData` Reads (`Bars` + Provenance) & Manual `Override` Intent
- **Targets:** [src/market-data/market-data.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/market-data/market-data.ts)
- **Design:**
  - Extend `MarketSeriesRow` with `bar: MarketBarRecord | null` and extend `loadEffectiveSeriesForSymbolsInTx` / `readSeries` / `inspectObservations` to return `effectiveBarsBySymbol` and full Bar revision chains alongside Marks & Acknowledgments (still sorted deterministically by `sessionDate`, `revision`, `recordedAt`).
  - Ensure `MarketData.save` distinguishes overriding an effective `Provider` Mark (`intent: 'Override'` without requiring a correction reason, `AC-MARK-002`) vs correcting an existing `Manual` Mark (`intent: 'Correction'` when reason supplied or `'Override'`), preserving source `'Manual'` sticky precedence on all manual saves.
- **TDD Tests (`tests/unit/market-data-options.test.ts` & `tests/unit/market-data.test.ts`):**
  - *Bucket 1–4:* `readSeries` returns combined Bar + close-only Mark + explicit gap (`bar: null, mark: null`) cleanly; `inspectObservations` returns Mark + Bar + Acknowledgment revision chains; saving `'Override'` on top of effective `'Provider'` Mark marks `'Manual'` effective (`revision + 1`).
- **Verify:** `./node_modules/.bin/vitest run tests/unit/market-data.test.ts tests/unit/market-data-options.test.ts`

---

### Phase D — Replay OHLC Domain, Coordinators, & Presentation UI

#### `D10-08` — Pure `TradeAnalysis.replay` & `corridor-geometry` OHLC Candlestick Model (`AC-MARK-004`)
- **Targets:** [src/trade-analysis/replay.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/replay.ts), [src/ui/replay/corridor-geometry.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/corridor-geometry.ts)
- **Design:**
  - Add optional `effectiveBars?: readonly { sessionDate, open, high, low, close }[]` to `TradeReplayInput` / `assembleTradeReplayInput`.
  - Add `bar: { open, high, low, close, openDisplay, highDisplay, lowDisplay, closeDisplay, bullish: boolean } | null` onto `ReplaySessionPoint` (Stock / Underlying series only; when `s.mark !== null` and an effective Bar exists on `sessionDate`, attach exact OHLC `Rational`s; when `s.mark === null`, `bar` stays `null` — **zero fabricated candles** from close-only Marks or Bar without Mark!).
  - In `buildCorridorGeometry`:
    - Expand Underlying price domain `priceVals` with `s.bar.high` and `s.bar.low` so candlestick wicks never clip above/below the price strip.
    - Emit `priceCandles: readonly PriceCandle[]` (`sessionIndex, x, bodyX, bodyWidth, bodyY, bodyHeight, wickX, wickY1, wickY2, bullish, neutral, selected`) for sessions carrying `s.bar !== null`.
    - Restrict `priceDots` cleanly to close-only sessions (`s.mark !== null && s.bar === null` for Stocks, or all marked sessions for Option price panel), while keeping `priceRuns` close-line connecting adjacent non-gap points identically to `prototypes/replay/round-2.html` OR keeping line behind OHLC candles/dots cleanly!
- **TDD Tests (`tests/unit/trade-analysis-replay.test.ts`, `tests/unit/corridor-geometry.test.ts`, `tests/unit/trade-analysis-replay-properties.test.ts`):**
  - *Bucket 1:* Mixed 4-session Stock Replay (`Bar` session → `close-only Mark` session → `Missing` gap → `Bearish Bar` session) produces 2 `priceCandles`, 1 `priceDot`, and 1 `missingBand` (`AC-MARK-004`).
  - *Bucket 2:* Option Replay never invents Option OHLC candles on the Option Price panel.
  - *Bucket 3:* Doji Bar (`open === close === 52.00, high = 55.00, low = 49.00`) produces minimum visible body (`height >= 1.5px`) and spans `yHigh <= yLow` within `[priceTop, priceBottom]`; extreme wick (`high = 58` above Target `56`) expands price axis ticks cleanly.
  - *Bucket 4:* Session missing Mark with stray Bar still renders `Missing` gap (`bar === null`), never fabricating valuation or candle.
  - *Bucket 5:* `fast-check` property over arbitrary `(Bar | CloseOnly | Missing)` sequences confirming `candles + closeDots === markedNonGapCount`, `candles ∩ missingBands === ∅`, and exact pixel monotonicity `y(high) <= y(open/close) <= y(low)`.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/trade-analysis-replay.test.ts tests/unit/corridor-geometry.test.ts tests/unit/trade-analysis-replay-properties.test.ts`

#### `D10-09` — Wire `DailyReview`, `TradeViews`, & `AppRuntime` (`createBrowserAppRuntime`)
- **Targets:** [src/app/create-app-runtime.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/app/create-app-runtime.ts), [src/daily-review/daily-review.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/daily-review/daily-review.ts), [src/trade-views/trade-views.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-views/trade-views.ts), [tests/helpers/workspace-harness.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/tests/helpers/workspace-harness.ts)
- **Design:**
  - Instantiate `LocalSecretStore` and `MarketDataAppProvider` inside `createBrowserAppRuntime` and pass them into `createMarketData` (and inject test provider / base URL cleanly in `workspace-harness.ts`).
  - In `DailyReview.open(request)` (and optional `{ reviewDate, forceRefresh?: boolean }` overload):
    - Determine earliest relevance date + Instrument kind across all open mark targets, call `marketData.recover(...)` before assembling frames so recovered Marks & Bars immediately clear Missing Mark rows and populate `DailyReviewViewModel`.
    - Expose `providerStatus` (`'Disabled' | 'Enabled' | 'NeedsSetup'`), `providerDiagnostics`, and Mark provenance (`todayMarkSource: 'Manual' | 'Provider' | null`, `skippedMarkSourcesByDate`) on `DailyReviewViewModel` / `DailyReviewMarkRow`.
    - Pass `effectiveBars` from `marketData.loadEffectiveSeriesForSymbolsInTx` into `assembleTradeReplayInput` for both `DailyReview` closed-trade replays and `TradeViews.replayTrade` / `DailyReview.getTrade` (`AC-MARK-004`).
- **TDD Tests (`tests/unit/daily-review-options.test.ts`, `tests/unit/trade-views-replay.test.ts`):**
  - *Bucket 1:* `DailyReview.open` auto-recovers Missing Stock Bars & Option Marks via configured local HTTP provider, sets `todayMarkSource: 'Provider'`, and threads `effectiveBars` into closed/open `replayTrade` (`ReplaySessionPoint.bar`).
  - *Bucket 2:* Provider `Disabled` or `NeedsSetup` leaves `DailyReview.open` functional with Manual Mark tasks; partial/offline provider surfaces `providerDiagnostics` cleanly on `Ready` view without blocking Review or creating Acknowledgments.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/daily-review.test.ts tests/unit/daily-review-options.test.ts tests/unit/trade-views-replay.test.ts`

#### `D10-10` — `AboutView` Pricing Provider Card (`AC-UI-001`, `AC-UI-002`)
- **Targets:** [src/ui/about/AboutView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/about/AboutView.tsx), [src/App.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/App.tsx)
- **Design:**
  - Add a **Pricing Provider (MarketData.app)** card inside `AboutView` using warm paper/ink tokens (`styles.card`, pills, tabular labels, accessible form fields):
    - Shows current status badge: `Disabled` / `Enabled (Token saved ••••XXXX)` / `Needs Setup`.
    - Write-only password/secret token input (`type="password"`, placeholder when saved, never prefilled with plaintext secret), **Save & Enable**, **Test connection**, and **Disable** buttons.
    - Inline validation error (`alertError` role `alert`) vs success (`alertSuccess` role `status`); `onDirtyChange(true)` when draft token is unsaved and clears on save/disable.
    - Disabled cleanly in `Recovery Only` (`!writable`), explaining why changes are blocked.
- **TDD Tests (`tests/unit/about-provider-ui.test.tsx` *(new)*):**
  - *Bucket 1–4:* Renders `Disabled` → Save token → `Enabled` with redacted status (plaintext token absent from DOM); `Test connection` displays server result without writing config; `Disable` transitions cleanly to `Disabled`; `NeedsSetup` state (missing local secret) prompts re-entry; `!writable` disables mutations; dirty-state hook fires on unsaved token input.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/about-provider-ui.test.tsx tests/unit/app-shell-ui.test.tsx`

#### `D10-11` — `DailyReviewView` Provenance Badges, Refresh Control, & Transient Diagnostics
- **Targets:** [src/ui/review/DailyReviewView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/DailyReviewView.tsx), [src/ui/review/ReviewMarks.module.css](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/ReviewMarks.module.css)
- **Design:**
  - Display subtle `Provider` vs `Manual` provenance badges on today/prior Marks in the Closing Marks grid (`AC-MARK-002`).
  - Add a quiet secondary **"Refresh Marks"** button next to `"Edit"` / inside the Closing Marks card header whenever `providerStatus === 'Enabled'` (triggers `dailyReview.open(reviewDate, { forceRefresh: true })`).
  - Render non-blocking transient `providerDiagnostics` banner (`role="status"` / subtle warning box with warm-paper tokens) listing affected symbols when provider returns partial/offline/unauthorized errors (`AC-MARK-005`), leaving Manual entry / `"Can't get a price"` fully operable.
  - When manually editing an existing `'Provider'` Mark and saving in `DailyReviewView`, pass `intent: 'Override'` (`D10-07`) so `Manual` stickiness is explicitly recorded without requiring a Correction reason.
  - **Per-date intrinsic fallback (`A2` Option A):** For blank Option Mark cells (`today` and `skippedSessions`) where the matching session's Underlying Mark is present, compute exact per-date intrinsic (`max(0, UnderlyingClose - Strike)` for Call, `max(0, Strike - UnderlyingClose)` for Put) cleanly in Review: ITM cells show **`Use $X.XX`** directly below that date's input (plus **`Fill all N with intrinsic`** in `Status & checks` when 2+ ITM dates are blank); OTM cells show a quiet **`Use $0.00`** link without auto-saving `$0.00`.
- **TDD Tests (`tests/unit/options-ui.test.tsx`):**
  - *Bucket 1–4:* Shows `Provider` pill badge on recovered Mark; manually editing and saving sets `intent: 'Override'` and flips badge to `Manual`; `"Refresh Marks"` triggers `forceRefresh: true` without clobbering `Manual` row; per-date **`Use $X.XX`** intrinsic & **`Fill all N with intrinsic`** populate exact session intrinsics as sticky `Manual` Marks; offline/partial diagnostics banner leaves Mark grid inputs enabled.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/options-ui.test.tsx`

#### `D10-12` — `CorridorChart` & `ReplayOverlay` OHLC Candlestick Rendering (`AC-MARK-004`)
- **Targets:** [src/ui/replay/CorridorChart.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/CorridorChart.tsx), [src/ui/replay/ReplayOverlay.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/ReplayOverlay.tsx), [src/ui/replay/Replay.module.css](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/Replay.module.css)
- **Design:**
  - Render `geom.priceCandles` as SVG wicks (`<line>` high–low, `#6d695f` / `#1d6b34` / `#a3261b`) + bodies (`<rect>` open–close, green `#1d6b34` / red `#a3261b` / flat `#55524b` with selected highlight stroke), while close-only sessions continue rendering `geom.priceDots` and missing sessions render `geom.missingBands` (`AC-MARK-004`).
  - Surface exact OHLC strings (`Open`, `High`, `Low`, `Close`) in hover tooltip (`data-testid`), Session Readout aside, and Accessible Session Data Table when `session.bar !== null` (`AC-UI-002` accessible data equivalence).
- **TDD Tests (`tests/unit/replay-overlay.test.tsx`):**
  - *Bucket 1–4:* Renders distinct SVG OHLC candlestick elements (`data-testid="price-candle-<idx>"`) only on Daily Bar sessions, close-only dots on Mark-only sessions, and missing bands on gap sessions; Readout & Accessible Table display `Open`, `High`, `Low`, `Close` accurately for Bar sessions and omit them for close-only sessions.
- **Verify:** `./node_modules/.bin/vitest run tests/unit/replay-overlay.test.tsx`

---

### Phase E — Deliverable Verification Gates

#### `D10-13` — Mock-Free Integration Suite (`tests/integration/d10-automated-marks.test.ts`)
- Real `Workspace` + `MarketData` + `DailyReview` + `TradeViews` + `FakeIndexedDB` wired directly to `local-pricing-server.ts` HTTP server:
  - End-to-end `v8 → v9` upgrade preserving history + setting `NeedsSetup` on restored/missing secret -> configure MarketData.app -> `DailyReview.open` auto-recovers 3 Stock OHLC Bars + Option Mark -> `AC-MARK-002` Manual Override persists across subsequent `forceRefresh` + Bar update -> `AC-MARK-003` Provider supersedes Acknowledgment keeping history -> `AC-MARK-005` partial `404`/`500` leaves sibling symbol valid & writes 0 Acknowledgments -> `replayTrade` exposes exact OHLC Bars (`AC-MARK-004`, `AC-MARK-006`).
- **Verify:** `./node_modules/.bin/vitest run tests/integration/d10-automated-marks.test.ts`

#### `D10-14` — Playwright E2E Spec (`e2e/d10-automated-marks.spec.ts`)
- Full browser E2E against `vite preview` (`http://localhost:5181`) + local HTTP test server (injected via `window.__TJV3_MARKETDATA_BASE_URL__` / Vite preview test hook or `page.route` forwarding cleanly to local HTTP test server — zero mock stubs):
  - Configure MarketData.app token in `About` → verify redacted status & reload persistence → `Daily Review` auto-fetches Stock Bar + Option Mark (`Provider` badges) → override Stock Mark to Manual → `"Refresh Marks"` keeps Manual Mark sticky while updating Bar → toggle offline/server error to confirm non-blocking diagnostic + `AC-DEL-001` cold restart → open `Corridor` Replay to verify OHLC candle, close-only dot, and missing gap → live narrow (`390×844`) & desktop resize + `@axe-core/playwright` WCAG AA pass.
- **Verify:** `./node_modules/.bin/playwright test` (all specs pass).

#### `D10-15` — Coverage Audit, Full Verification Suite, Build, & OpenCodeReview (`ocr`)
- Run `./node_modules/.bin/vitest run --coverage` on `src/market-data/`, `src/persistence/`, `src/daily-review/`, `src/trade-analysis/`, `src/ui/about/`, `src/ui/review/`, and `src/ui/replay/` to verify zero uncovered branches.
- Run `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vitest run && ./node_modules/.bin/vite build && ./node_modules/.bin/playwright test`.
- Run Anthropic Claude Opus 5.5 OpenCodeReview (`ocr`) storing all artifacts strictly under `.ocr/d10/` (`AGENTS.md` Rule 3) and resolve any real `medium` / valid `low` findings test-first.

#### `D10-16` — Independent Browser Critic Gate (`AGENTS.md` Rule 2)
- Independent browser critic verifies visual, token (`#f7f3ea` ground, `#ffffff` cards, `#1c1b19` ink, `#55524b` muted, `#d9d3c5` hairlines), and layout parity against `prototypes/` across desktop and mobile (`390×844`), live `v8 → v9` IndexedDB migration, offline cold restart, and zero console/page errors.

---

## 5. Acceptance-to-Evidence Mapping

| Acceptance ID | Declared Coverage in D10 | Key Verification Evidence |
|---|---|---|
| **`AC-MARK-002`** | **Full** | `D10-06`, `D10-07`, `D10-11`, `D10-13`, `D10-14` (`tests/unit/market-data-recovery.test.ts`, `tests/integration/d10-automated-marks.test.ts`, `e2e/d10-automated-marks.spec.ts`) |
| **`AC-MARK-003`** | **Full** | `D10-06`, `D10-13` (Ack -> Superseded when Mark arrives; provider error never creates Ack) |
| **`AC-MARK-004`** | **Full** | `D10-07`, `D10-08`, `D10-12`, `D10-13`, `D10-14` (Daily Bar candle, close-only dot, interior gap across series & Replay) |
| **`AC-MARK-005`** | **Full** | `D10-03`, `D10-06`, `D10-09`, `D10-11`, `D10-13`, `D10-14` (bounded gaps, sticky Manual, partial failures as transient diagnostics, 0 Journal writes) |
| **`AC-MARK-006`** | **Partial** *(Single-Instrument Bars)* | `D10-01`, `D10-06`, `D10-07`, `D10-13` (single-Instrument Stock OHLC Daily Bars persisted & ordered honestly; spreads `D11`, trailing stops `D24`) |
| **`AC-DEL-001`** | **Partial** *(Provider offline resilience)* | `D10-05`, `D10-06`, `D10-09`, `D10-14` (offline cold restart with configured provider keeps all Manual Review/Mark/Replay flows operational) |
| **`AC-RESP-001`**, **`AC-UI-001`**, **`AC-UI-002`**, **`AC-CAP-001`** | **Expanded to D10** | `D10-02`, `D10-05`, `D10-10`, `D10-11`, `D10-12`, `D10-14`, `D10-16` (`Capabilities v10`, single-call `configureProvider`/`recover`, live resize, WCAG AA, prototype parity) |
