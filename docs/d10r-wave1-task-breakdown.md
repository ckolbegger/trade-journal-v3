# Deliverable D10R Wave 1 — Pure `TradeAnalysis` & Chart Geometry Deepening

> **Scope:** Candidate 6 from the architecture review (`TradeAnalysis` standing/math consolidation, legacy `LongStock*` type & shallow-helper pruning, exact P&L boundaries, pure `gauge-geometry.ts`, spread-ready `price-track-geometry.ts`, shared `chart-tokens.ts`, and `corridor-geometry.ts` hardening).
> **Baseline:** `HEAD = ce29bd3a` (`antigravity-neon`), schema stays **`v9`**, `Installed Capability Manifest` stays **`v10`**, zero durable data format changes.
> **Per-task commit cadence (`AGENTS.md` Rule 6):** Each completed task (`W1-01`–`W1-08`) lands as a green local checkpoint commit (`tsc --noEmit`, `eslint . --max-warnings=0`, `vitest run`) after vertical Red → Green TDD and clean pre-commit OCR review (`ocr review` in a fresh read-only subagent on uncommitted source/test changes). Independent browser-critic sign-off runs at the end of Wave 1 before handing back to plan Wave 2.

---

## 1. Locked User Design Decisions (`Q1`–`Q5`)

| # | Decision | Confirmed Choice |
|---|---|---|
| **Q1** | **Canonical Standing Shape** | Unify on discriminated-union `TradeStanding` (`PastStop` / `AtTarget` / `Inside` / `Unmarked`); delete `CorridorOpenStanding` and loose `standingPct`; define `ReplayStanding` as `TradeStanding \| { kind: 'NotEntered' \| 'Closed' \| 'Oversold' \| 'InProgress' }`. |
| **Q2** | **Pruning Legacy `LongStock*` & Shallow Helpers** | Full prune with zero backwards-compat aliases: rename `DerivedLongStockState` → `DerivedTradeState`, `AvailableLongStockEvaluation` → `AvailableTradeEvaluation`, `UnavailableLongStockEvaluation` → `UnavailableTradeEvaluation`, delete `LongStockEvaluation` / `LongStockReplayInput`, rename `LongStockReplayModel` → `TradeReplayModel`, delete `groupEffectiveMarksBySymbol`, `extractDailyReviewActions`, `formatQty`, and `plan-vs-actual.ts`'s fallback `Option Disposition Timing` recomputation. |
| **Q3 / Q3b** | **Pure Chart Geometry & Spread-Ready `PriceTrack`** | Extract pure `gauge-geometry.ts`, spread-ready `price-track-geometry.ts` (directional `zones` + multi-tick `referenceTicks`, deleting `inverted`), expose exact `Rational` `atStopTotalPnl` / `atTargetTotalPnl` / `priorTotalPnl` on `AvailableTradeEvaluation`, share `chart-tokens.ts`, and fix `corridor-geometry.ts` (`mark !== null && bar !== null` guard + unified `buildRailSegments`). |
| **Q4** | **Strict Replace-Don't-Layer Testing** | Delete obsolete shallow-seam tests as helpers are removed/internalized, migrate every unique edge-case contract to deepened public seams, and document the audit below. |
| **Q5** | **Clean Baseline** | `D10` committed, tagged (`antigravity-neon-d10-complete`), and pushed ahead of Wave 1; Rule 6 committed at `ce29bd3a`. |

---

## 2. 5-Bucket Test Matrix (`AGENTS.md` Rule 5)

| Seam | 1. Worked Examples | 2. Lifecycle / Availability | 3. Exact Boundaries & Precision | 4. Anomalies / Gaps / Rollback | 5. Property Invariants (`fast-check`) |
|---|---|---|---|---|---|
| **`TradeAnalysis` (`session-valuation`, `derive`, `evaluate`, `replay`, `plan-vs-actual`, `analyze-session`)** | Long Stock, Long Call, Long Put, Cash-Secured Put `evaluateTrade` & `replayTrade` standing, `Entry Quality`, `PlanVsActual`, and `StopDiscipline` episodes | `NotEntered`, `InProgress`, `Unmarked`, `Inside`, `PastStop`, `AtTarget`, `Closed`, `Oversold` `ReplayStanding`; `SettlementDue` with `priorContext` | Exact trigger equality (`cmp === 0` gives `overrunR = 0`), `pct` clamped `[0, 99]`, `atStopTotalPnl` / `atTargetTotalPnl` / `priorTotalPnl` exact `Rational`s | Missing marks (`Unmarked` / gap in Stop Discipline), extra dates in `effectiveMarks` outside `input.sessions`, `oneR <= 0` omits R displays | `analyzeTradeAsOfSession(...).standing` parity with `replayTrade(...).sessions[i].standing`; `replayTrade(...).stopDisciplineEpisodes` parity with `reconcileStopDisciplineEpisodes(...)` |
| **`gauge-geometry.ts` (`buildGaugeGeometry`)** | Long Stock inside lines, `PastStop` overrun hatch, `AtTarget` overrun hatch, partial exit realized+open split | `evaluation === null` handled cleanly by `GaugeMeter`, `big: true` vs `big: false`, `priorTotalPnl !== null` vs `null` | Exact `Rational` `atStopTotalPnl` / `atTargetTotalPnl` / `priorTotalPnl` (zero `now + stopImpact` drift), same-side arrow stagger, edge label anchor clamping (`< 110`, `> W - 110`) | Zero-span scale (`all values equal` padded safely), zero realized P&L (`hasLotMatches = false`), accessible ARIA `sentence` formatting | Across arbitrary finite evaluations: all coordinates finite, within `[0, width]`, non-negative bar/box widths, valid positive scale span |
| **`price-track-geometry.ts` (`buildPriceTrackGeometry`)** | Long Stock (`Stop` left, `Target` right), Cash-Secured Put (`Target` left, `Stop` right without `inverted`), Long Call Underlying with 1 strike tick, Vertical Spread with 2 strike ticks, Iron Condor with 2 opposite-side Stops | Optional `entry`, optional `prior`, 0/1/2+ `referenceTicks`, 0/1/2+ `zones` | Signed/negative and `$0.00` net spread prices (`span` never divides by zero), `entryBelow` collision threshold (`abs(currentPct - entryPct) < 12`), left-to-right `endLabels` sort | Unordered input `zones` and `referenceTicks` still sort cleanly left-to-right and clamp percentages into `[0, 100]` | Across arbitrary zones/ticks/markers (including negative and identical prices): all percentages in `[0, 100]`, zone widths in `[0, 100]`, finite outputs |
| **`corridor-geometry.ts` (`buildCorridorGeometry`, `buildSparklineGeometry`)** | Stock + Option corridor with OHLC `bar`s and multi-gap `liveGroups` | Pre-entry, open, gap-split, closed end-cap (`plotRight`) | `{ mark: null, bar }` never expands `priceTicks` / Y-axis scale; contiguous `liveGroups` rail step transitions | Single-session replay, zero-height P&L span, all-missing-marks price fallback | Existing `corridor-geometry` & `corridor-geometry-options` invariants preserved identically |

---

## 3. Pruned Code & Deleted-Test Audit Table ("Replace, Don't Layer")

| Pruned Production Symbol / Code | Location | Replacement / Where Covered | Deleted or Replaced Test Coverage |
|---|---|---|---|
| `CorridorOpenStanding` & `standingPct: number \| null` | `src/trade-analysis/session-valuation.ts`, `src/trade-analysis/replay.ts` | Unified discriminated-union `TradeStanding` / `ReplayStanding` | Updated assertions in `trade-analysis-replay-corridor.test.ts`, `trade-analysis-options.test.ts`, `replay-overlay.test.tsx`, `close-review-ui.test.tsx` + new parity test |
| Duplicate Option `Entry Quality` condition math & `formatQty` | `src/trade-analysis/derive.ts` | `computeConditionBoundaryTotalPnl` (`conditions.ts`) & `formatQuantityString` (`exact-number.ts`) | Verified by existing + new `deriveTradePosition` `Entry Quality` exact-`Rational` tests in `trade-analysis-derive.test.ts` / `trade-analysis-options.test.ts` |
| Duplicate `deriveTradePosition` loop in `reconcileStopDisciplineEpisodes` when called from `replayTrade` | `src/trade-analysis/replay.ts` | Shared `foldStopDisciplineEpisodes` fed directly from `replayTrade`'s primary pass | Verified by unit + property parity test against `reconcileStopDisciplineEpisodes` |
| `extractDailyReviewActions` 4-line pass-through | `src/trade-analysis/replay.ts` | Direct calls to `extractReplayReviewActions` | Covered by `replayTrade` and `trade-workflows` / `daily-review` Stop Discipline tests |
| Duplicated `Option Disposition Timing` fallback in `buildTradePlanVsActual` | `src/trade-analysis/plan-vs-actual.ts` | Required `derivedOptionDispositionDisplay` from `deriveTradePosition` | Callers in `trade-views`, `daily-review`, and tests pass `derived.optionDispositionDisplay ?? null` |
| `groupEffectiveMarksBySymbol` (0 production callers) & 5× inline `plan` adapter blocks | `src/trade-analysis/analyze-session.ts` | Internal `buildPlanAnalysisInput`; test helper `groupMarksBySymbol` moved to `tests/helpers/builders.ts` | Deleted production export + updated `trade-analysis-options.test.ts` to use `tests/helpers/builders.ts` |
| Legacy `LongStock*` type aliases (`DerivedLongStockState`, `AvailableLongStockEvaluation`, `UnavailableLongStockEvaluation`, `LongStockEvaluation`, `LongStockReplayModel`, `LongStockReplayInput`) | `src/trade-analysis/*`, `src/ui/*`, `tests/*` | Canonical `DerivedTradeState`, `AvailableTradeEvaluation`, `UnavailableTradeEvaluation`, `TradeEvaluation`, `TradeReplayModel`, `TradeReplayInput` | `tsc --noEmit` + zero grep matches across `src/` and `tests/` |
| `GaugeMeter.tsx` inline float math & `PriceTrack.tsx` inline math + `inverted` flag | `src/ui/review/GaugeMeter.tsx`, `src/ui/trades/PriceTrack.tsx`, `src/ui/trades/TradeDetailCockpit.tsx` | Pure `gauge-geometry.ts` + `price-track-geometry.ts` + `CHART_COLORS` (`src/ui/charts/chart-tokens.ts`) | Replaced by `tests/unit/gauge-geometry.test.ts` & `tests/unit/price-track-geometry.test.ts` + existing UI/E2E checks |
| Duplicated `ExecutionRecord` literals in unit tests | `tests/unit/trade-analysis-evaluate.test.ts`, `tests/unit/trade-analysis-replay.test.ts` | `makeExecution` / `makeLongStockPlan` from `tests/helpers/builders.ts` | Preserves every test contract with shared helper setup |

---

## 4. Ordered Tasks

- [x] `W1-01` (`b789eb48`) Write Wave 1 task breakdown, 5-bucket test matrix, and pruning audit (`docs/d10r-wave1-task-breakdown.md`)
- [x] `W1-02` (`50d310f6`) Unify `TradeStanding` / `ReplayStanding` and delete `CorridorOpenStanding` & `standingPct`
- [x] `W1-03` (`c3d95602`) Deduplicate `Entry Quality` math, single-pass replay `Stop Discipline`, and prune shallow helpers
- [x] `W1-04` (`9c32b99b`) Rename legacy `LongStock*` types to canonical `Trade*` names (zero aliases left)
- [x] `W1-05` (`f2078b6f`) Expose exact `AvailableTradeEvaluation` P&L boundaries, shared `chart-tokens.ts`, and pure `gauge-geometry.ts`
- [x] `W1-06` (`40eafcf1`) Extract spread-ready `price-track-geometry.ts` and harden `corridor-geometry.ts`
- [x] `W1-07` (`d2ffff31`) Wave 1 coverage audit, full static/build/Playwright E2E, and Wave-level OCR audit
- [x] `W1-08` (`b5f32e54`) Independent Browser Critic gate for Wave 1 and hand back to plan Wave 2

## 5. Verification Summary

Verified after final source/test commit (`b5f32e54`):

- `./node_modules/.bin/tsc --noEmit` — exit 0
- `./node_modules/.bin/eslint . --max-warnings=0` — exit 0
- `./node_modules/.bin/vite build` — exit 0
- `./node_modules/.bin/vitest run` — `56 passed (56)` test files, `567 passed (567)` tests
- `./node_modules/.bin/playwright test` — `12 passed`
- Pre-commit `ocr review` — clean on every Wave 1 source/test commit (`.ocr/d10r-w1-catchup`, `.ocr/d10r-w1-04/ocr3.json`, `.ocr/d10r-w1-05/ocr5.json`, `.ocr/d10r-w1-06/ocr4.json`, `.ocr/d10r-w1-07/ocr2.json`, `.ocr/d10r-w1-08/ocr.json`)
- Independent Browser Critic — PASS on desktop (`1440x900`) and mobile (`390x844`), `0px` collision across all `PriceTrack`s, `0px` horizontal overflow, zero console/page errors, prototype token parity verified.
