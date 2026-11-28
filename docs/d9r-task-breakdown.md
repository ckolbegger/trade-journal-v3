# Deliverable D9R — Detailed Task Breakdown (Architecture Deepening & Seam Consolidation)

> **Status:** Completed (`RD-04` in [implementation-plan.md](implementation-plan.md#L348)) — all tasks `D9R-01` through `D9R-21` implemented, reviewed, and verified.
> **Scope:** Implements Architecture Review Improvements **#1–#5** in dependency order **`#5 → #1 → #4 → #3 → #2`** across pure `TradeAnalysis`, Presentation, `MarketData`, and the fact-module seams (`TradeRecord`, `Journal`, `MarketData`).
> **Baseline preserved:** Schema stays **`v8`**, `Installed Capability Manifest` stays **`v9` (`D9`)**, zero durable data formats change, and existing `D9` tests + Playwright E2E flows remain green throughout.

---

## 1. Execution Order & Dependency Rationale (`#5 → #1 → #4 → #3 → #2`)

1. **Why #5 first (Phase A — `in-process`):** Consolidates the lowest-level per-session P&L/overrun/standing arithmetic, strips `session-calendar` imports out of `src/trade-analysis/`, and shrinks the exported `TradeAnalysis` surface (deleting 5 `LongStock*` pass-throughs) *before* Phase B builds deep session entrypoints on top of it.
2. **Why #1 second (Phase B — `in-process`):** Collapses the 5× valuation and 3× replay assembly copies in `trade-views.ts` and `daily-review.ts` into deep `TradeAnalysis` entrypoints, deleting ~450 LOC of duplicate glue and fixing 3 active option drifts before Presentation or fact seams are touched.
3. **Why #4 third (Phase C — `in-process`):** Reuses Phase A/B's deepened `TradeAnalysis` conditions and read-model structures to pull leaked `ExactNumber` math (`RecordExitPanel` Short bug), duplicate OCC checks, and drifted Hold/Exit reason rules out of React Presentation.
4. **Why #3 fourth (Phase D — `local-substitutable`):** Moves `DailyReviewView`'s `N × M` loop of single-Mark writes into one atomic `SaveManualMarkBatch` command inside `MarketData` before Phase E wires `MarketData` cleanly into coordinators.
5. **Why #2 fifth (Phase E — `local-substitutable`):** Once `trade-workflows.ts`, `trade-views.ts`, and `daily-review.ts` are lean choreography (having shed Phases A–D bulk), deepening `TradeRecord`, `Journal`, and `MarketData` in-tx seams and rewiring coordinators becomes surgical and low-conflict.

```mermaid
flowchart LR
  subgraph PA["Phase A: Impr #5 (in-process)"]
    T01["D9R-01: Internal session valuation & standing"]
    T02["D9R-02: Remove session-calendar from TradeAnalysis"]
    T03["D9R-03: Retire 5 LongStock* pass-throughs"]
  end
  subgraph PB["Phase B: Impr #1 (in-process)"]
    T04["D9R-04: Deep shape + analyzeTradeAsOfSession"]
    T05["D9R-05: Deep buildTradeReplayForSession + MarkTargets"]
    T06["D9R-06: Migrate 5 valuation + 3 replay call sites + E2E"]
  end
  subgraph PC["Phase C: Impr #4 (in-process)"]
    T07["D9R-07: Pure assessExitPlanConformance (Short fix)"]
    T08["D9R-08: Shared buildValidatedOptionContractSpec"]
    T09["D9R-09: Finished UI fields & strip ExactNumber from UI"]
  end
  subgraph PD["Phase D: Impr #3 (local-substitutable)"]
    T10["D9R-10: Pure checkMarkBatchSanity"]
    T11["D9R-11: Atomic SaveManualMarkBatch in MarketData"]
    T12["D9R-12: Wire batch save in DailyReviewView + E2E"]
  end
  subgraph PE["Phase E: Impr #2 (local-substitutable)"]
    T13["D9R-13: Deepen TradeRecord in-tx seam"]
    T14["D9R-14: Deepen Journal in-tx seam"]
    T15["D9R-15: Deepen MarketData in-tx seam"]
    T16["D9R-16: Wire runtime & migrate TradeWorkflows"]
    T17["D9R-17: Migrate TradeViews & DailyReview (indexed reads)"]
  end
  subgraph PF["Phase F: Deliverable Gates"]
    T18["D9R-18: Mock-free integration suite"]
    T19["D9R-19: Coverage audit, build, & Playwright E2E"]
    T20["D9R-20: OpenCodeReview (ocr)"]
    T21["D9R-21: Independent Browser Critic"]
  end

  T01 --> T04
  T02 --> T04
  T03 --> T04
  T04 --> T05 --> T06
  T06 --> T07
  T06 --> T08
  T06 --> T09
  T07 --> T12
  T08 --> T12
  T09 --> T12
  T10 --> T11 --> T12
  T12 --> T13
  T12 --> T14
  T12 --> T15
  T13 --> T16
  T14 --> T16
  T15 --> T17
  T16 --> T17
  T17 --> T18 --> T19 --> T20 --> T21
```

---

## 2. 5-Bucket Test Matrix (`AGENTS.md` Rule 5)

Every behavior-bearing task adheres to the **5 assertion rules** and the **"Replace, don't layer" test-pruning policy**:
- **(a)** One contract per `it()` or `it.each` (no multi-scenario mega-tests).
- **(b)** Reuse `tests/helpers/builders.ts`, `tests/helpers/store-snapshot.ts`, and `tests/helpers/workspace-harness.ts`.
- **(c)** Assert exact rejection `field` / reason / `RuntimeNotWritableResult` fields, never just `!ok` or `Rejected`.
- **(d)** Prove non-mutation across all stores via `snapshotAllStores` before vs. after on every mutating rejection / `RuntimeNotWritable`.
- **(e)** Assert exact `Rational` values alongside display strings and ensure guard/property inputs are non-vacuous.
- **Replace, don't layer:** When a module is deepened or a shallow seam/leak is removed, replace tests targeting the deleted/bypassed seam with tests at the new deep interface and **delete obsolete or redundant tests** (retaining every unique edge-case contract). Specifically: prune wrapper-only `LongStock*` assertions in `D9R-03`, pure-logic jsdom UI tests replaced by pure unit tests in `D9R-07`–`D9R-09` & `D9R-12`, and bypassed stub tests in `D9R-13`/`D9R-15`/`D9R-17`.

| Seam | 1. Worked Examples | 2. Lifecycle / Availability | 3. Exact Boundaries & Precision | 4. Anomalies / Gaps / Rollback | 5. Property Invariants (`fast-check`) |
|---|---|---|---|---|---|
| **`TradeAnalysis` (`session-valuation`, `evaluate`, `replay`, `conditions`)** | Long Stock, Long Call, Long Put, CSP `analyzeTradeAsOfSession` & `buildTradeReplayForSession` vs hand math | `Planned`, `Open`, `Closed`, `SettlementDue`, `Unavailable` with `OV-04` `priorContext` & Partial missing Underlying/Option | Exact Stop/Target trigger equality (`cmp == 0`), `pct` clamped `[0, 99]`, `overrun` floored at `0`, `openQty === 0` closed days, Short Put `<=` / `>=` inversion | Missing `priorDerived`, omitted `optionContract` falling back to `optionRight`, execution date outside `getCompletedSessionsBetween` (Saturday / post-expiry) | Parity between `evaluateTrade` and `replayTrade` session P&L/status/overrun/standing across random Long Call / Short Put positions |
| **`RecordExitPanel` & `Instrument` (`assessExitPlanConformance`, `buildValidatedOptionContractSpec`)** | CSP Short Stop `>= $2.00` (`AtOrAbove`) & Target `<= $0.20` (`AtOrBelow`) follow Plan; Long Stock & Long Call exits | Open Option with dual conditions vs Open Stock; partial exit qty < `openShares` vs full exit | Fill price equal to Stop or Target; OCC strike `100.123` valid vs `100.1234` rejected; years `2000` & `2099` valid vs `1999`/`2100` | Mismatched `underlyingSymbol` / wrong `field` errors (`symbol`, `expirationDate`, `strike`, `fillPrice`), non-positive qty | — |
| **`MarketData` (`checkMarkBatchSanity`, `SaveManualMarkBatch`)** | Multi-symbol × multi-skipped-session batch saving 4 Manual Marks atomically with `snapshotId += 1` | Prior session `Pending` → `Saved`, `Can't get a price` stays untouched, `EditableToday` in-place re-save | Exact `+5%` stock & `+100% / -50%` option boundaries; sub-cent rounded decimal slip `[0.4, 2.5]`; skipped-session reference price chaining Day 1 → Day 2 → Today | Outlier/zero-option on item 3 of 3 rejects or awaits confirmation with zero DB writes (`snapshotAllStores` equal); `RuntimeNotWritable` aborts cleanly | Any rejected item in batch guarantees full `snapshotAllStores` invariance |
| **`TradeRecord`, `Journal`, `MarketData` in-tx seams & Coordinators** | Confirm Plan, partial + terminal Close, Daily Review `Hold` / `Exit` / `Close Review` across full runtime wiring | `Planned` / `Open` / `Closed` indexed via `by_lifecycle`; Close Review debt settled / declined / retired | Optimistic `factRevision` mismatch (`expectedFactRevision`), ET/UTC close timestamp `dueSessionDate`, `snapshotId` race detection | Colliding `obligationKey` (`ConstraintError`) rolls back entire trade/exec/lot/journal write atomically; invalid `tradeId` or `Account` yields zero writes | Lot-match fee conservation + authoritative `trades.lifecycleState` agreement with `deriveTradePosition` after every workflow command |

---

## 3. Detailed Task Breakdowns

> **Execution cadence rule (matches D8/D9 workflow):** Run `./node_modules/.bin/vitest run` after **every** task, `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vite build` + Playwright E2E after Phases **B** and **D** and in **Phase F** (`5181`, stopping preview daemon before Playwright and restarting `./node_modules/.bin/vite preview` on `5181` after).

---

### Phase A — Improvement #5: Consolidate Per-Session Valuation Math & Retire Shallow `LongStock*` Modules

#### `D9R-01` — Extract internal `session-valuation` module across `evaluate`, `replay`, and `DailyReview` `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint --max-warnings=0`, 44 test files / 356 tests passing).
- **Blocking edges:** None (entry task for `D9R`). Blocks `D9R-04`, `D9R-05`.
- **Files:**
  - `src/trade-analysis/session-valuation.ts` *(new internal helper, re-export standing helper cleanly for `daily-review.ts`)*
  - `src/trade-analysis/evaluate.ts`
  - `src/trade-analysis/replay.ts`
  - `src/daily-review/daily-review.ts`
  - `tests/unit/trade-analysis-options.test.ts` (and/or `tests/unit/trade-analysis-evaluate.test.ts`, `tests/unit/trade-analysis-options-properties.test.ts`)
- **Confirmed public test seams:** `evaluateTrade` (`src/trade-analysis/evaluate.ts`), `replayTrade` & `reconcileStopDisciplineEpisodes` (`src/trade-analysis/replay.ts`), `DailyReview.open` (`src/daily-review/daily-review.ts`).
- **Exact changes:**
  1. Create `src/trade-analysis/session-valuation.ts` encapsulating:
     - `computeOpenPositionPnl(params: { price, avgEntry, openQty, sideMult, unconsumedFee })`
     - `computeStandingFromEvaluation(evaluation: TradeEvaluation)` & `computeStandingFromCorridorValues(...)` (replacing `daily-review.ts:computeStanding` + `computeStandingForEvaluation` at `L382–429` and `replay.ts` duplicate standing math at `L637–640`, `L1246–1290`).
     - Shared breach/overrun helper consumed by `reconcileStopDisciplineEpisodes` (`L178–220`), `replayTrade` (`L1170–1290`), and `evaluate.ts` (`L528–658`).
  2. Export `computeTradeStanding(evaluation)` from `src/trade-analysis/evaluate.ts` (or attach `standing: TradeStanding` directly onto `evaluateTrade`'s result / helper) so `daily-review.ts` no longer implements its own `computeStanding` / `toFloat` copy.
- **TDD cases (`describe("Unified per-session valuation & standing parity")`) — red then green:**
  - `it("should compute identical openPnl, stopOverrun, and PastStop standing across evaluateTrade and replayTrade for breached Long Call")`
  - `it("should compute identical Inside-Toward-Stop pct across evaluateTrade, DailyReview, and replayTrade when openPnl is negative")`
  - `it("should compute identical Inside-Toward-Target pct across evaluateTrade, DailyReview, and replayTrade when openPnl is positive")`
  - `it("should derive AtTarget and Unmarked standing identically for OV-04 priorContext fallback when today Mark is missing")`
  - *Property test (in `trade-analysis-options-properties.test.ts`):* `it("should preserve exact Rational parity between evaluateTrade openPnl/stopOverrun and replayTrade session figures across randomized Long Call and Short Put inputs")`
- **Verification:** `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vitest run`.

---

#### `D9R-02` — Remove `session-calendar` imports from `src/trade-analysis/` (`overview.md` line 117) `[x]`
- **Status:** Completed & verified (`grep` zero `market-data`/`session-calendar` imports in `src/trade-analysis/`, `tsc --noEmit`, `eslint --max-warnings=0`, 44 test files / 360 tests passing).
- **Blocking edges:** Can run right after `D9R-01`. Blocks `D9R-04`.
- **Files:**
  - `src/trade-analysis/derive.ts` (`L1`: remove `getExchangeDateForInstant` import)
  - `src/trade-analysis/evaluate.ts` (`L1–4`: remove `calendarDaysBetween`, `countTradingSessionsBetween` imports)
  - `src/trade-analysis/replay.ts` (`L1–5`: remove `countTradingSessionsBetween`, `formatSessionDateShort`, `getExchangeDateForInstant` imports)
  - `src/trade-analysis/plan-vs-actual.ts` (`L1–4`: remove `formatSessionDateShort`, `getExchangeDateForInstant` imports)
  - Callers passing precomputed session dates / formatters across the seam: `src/trade-views/trade-views.ts`, `src/daily-review/daily-review.ts`, `src/trade-workflows/trade-workflows.ts`, plus unit test callers in `tests/unit/`.
- **Confirmed public test seams:** `deriveTradePosition`, `evaluateTrade`, `replayTrade`, `buildTradePlanVsActual`.
- **Exact changes:**
  1. Ensure `TradeAnalysis` functions accept pre-resolved session-date inputs / optional injected pure date helpers (e.g., `expirationSessionsLeft`, `expirationCalendarDaysLeft`, `resolveSessionDate: (instant: Date) => string`, `formatSessionDate: (ymd: string) => string`, with defaults or explicit params provided by coordinators `trade-views.ts`, `daily-review.ts`, `trade-workflows.ts`) so **zero files inside `src/trade-analysis/` import from `../market-data/session-calendar`**.
  2. Keep existing behavior 100% deterministic for `execution.economicTime` -> exchange-date mapping and expiration countdowns (`eval.ts:624–632`, `derive.ts:520–560`, `replay.ts:132–150`, `plan-vs-actual.ts:100–225`).
- **TDD cases (`describe("TradeAnalysis calendar independence")`) — red then green:**
  - `it("should import zero modules from src/market-data inside src/trade-analysis")` *(static import/dependency guard test + TypeScript verification)*
  - `it("should compute SoldBeforeExpiration OptionDispositionTiming when caller passes precomputed execution session dates")`
  - `it("should preserve exact expirationSessionsLeft and expirationCalendarDaysLeft when passed into evaluateTrade")`
  - `it("should format short dates in PlanVsActual using caller-supplied session metadata")`
- **Verification:** `grep -rn "market-data" src/trade-analysis/` returns empty, plus `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vitest run`.

---

#### `D9R-03` — Migrate legacy unit tests and delete the 5 shallow `LongStock*` pass-through wrappers `[x]`
- **Status:** Completed & verified (zero matches in `src/` or `tests/`, `tsc --noEmit`, `eslint --max-warnings=0`, 44 test files / 360 tests passing).
- **Blocking edges:** Runs after `D9R-02` (structural cleanup completing Improvement #5). Blocks `D9R-04`.
- **Files:**
  - Production exports removed:
    - `src/trade-analysis/assess-plan.ts`: remove `assessLongStockPlan` (`L670–691`) and `AssessLongStockPlanResult` / `LongStockPlanInput` if unused outside
    - `src/trade-analysis/derive.ts`: remove `deriveLongStockPosition` (`L601–623`)
    - `src/trade-analysis/evaluate.ts`: remove `evaluateLongStockTrade` (`L905–927`)
    - `src/trade-analysis/replay.ts`: remove `assembleLongStockReplayInput` (`L596–600`) and `replayLongStockTrade` (`L1502–1504`)
  - Unit tests migrated to canonical `assessTradePlan`, `deriveTradePosition`, `evaluateTrade`, `assembleTradeReplayInput`, `replayTrade`:
    - `tests/unit/trade-analysis-plan.test.ts`
    - `tests/unit/trade-analysis-derive.test.ts`
    - `tests/unit/trade-analysis-evaluate.test.ts`
    - `tests/unit/trade-analysis-closing.test.ts`
    - `tests/unit/trade-analysis-replay-corridor.test.ts`
    - `tests/unit/trade-analysis-replay-properties.test.ts`
    - `tests/unit/corridor-geometry.test.ts`
    - `tests/unit/close-review-ui.test.tsx`
    - `tests/unit/replay-overlay.test.tsx`
- **Replace, don't layer:** After migrating unique calculation edge cases to the canonical interfaces, prune wrapper-only assertions or duplicate test setup that only existed to validate the deleted `LongStock*` pass-throughs.
- **Structural task verification:** `grep -rn "LongStockPlan\|deriveLongStock\|evaluateLongStock\|assembleLongStockReplay\|replayLongStock" src/ tests/` returns zero matches (unless intentionally keeping domain-neutral type aliases `TradePositionState` / `TradeEvaluation` / `TradeReplayModel`), and `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vitest run` passes all unit/integration tests with zero skipped assertions.

---

### Phase B — Improvement #1: Unify 5× Trade Valuation & 3× Replay Assembly Pipelines

#### `D9R-04` — Create deep `resolveTradeShapeAndContract` and `analyzeTradeAsOfSession` in `TradeAnalysis` `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint --max-warnings=0`, 44 test files / 365 tests passing).
- **Blocking edges:** Blocked by `D9R-01`, `D9R-02`, `D9R-03`. Blocks `D9R-06`.
- **Files:**
  - `src/trade-analysis/analyze-session.ts` *(new module)*
  - `src/trade-analysis/evaluate.ts`
  - `tests/unit/trade-analysis-options.test.ts`
- **Confirmed public test seam:** `analyzeTradeAsOfSession` & `resolveTradeShapeAndContract`.
- **Exact changes:**
  1. Unify `resolveTradeShapeAndContract` (canonical contract resolution across `trade.optionContract`, strategy shape metadata, and sorted opening executions).
  2. Create `analyzeTradeAsOfSession(...)` performing: shape resolution -> full `deriveTradePosition` (always forwarding `trade.baseline.originalPlannedRisk`, fixing **drift #2**) -> `resolveSynchronizedPriorMarks` -> conditional `deriveTradePositionAsOfSession` for `priorDerived` -> `evaluateTrade` (always forwarding `optionRight`, fixing **drift #1**) -> `computeTradeStanding`.
- **TDD cases (`describe("analyzeTradeAsOfSession unified valuation")`) — red then green:**
  - `it("should preserve optionRight on Long Put plan without executed contract so maxReward computes bounds accurately (fixes drift #1)")`
  - `it("should forward baseline.originalPlannedRisk into deriveTradePosition identically across open and review saves (fixes drift #2)")`
  - `it("should resolve synchronized priorDerived as of priorMark session after partial exit when today Mark is missing (OV-04)")`
  - `it("should return SettlementDue evaluation when open Option reaches or passes expirationDate")`
  - `it("should return null evaluation cleanly for Planned or Closed trades while returning derived state")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-05` — Create deep `buildTradeReplayForSession` and shared `resolveRequiredMarkTargets` `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint --max-warnings=0`, 44 test files / 369 tests passing).
- **Blocking edges:** Blocked by `D9R-04`. Blocks `D9R-06`.
- **Files:**
  - `src/trade-analysis/analyze-session.ts` (or `src/trade-analysis/replay.ts`)
  - `src/trade-views/trade-views.ts` (`resolveSymbolFrame`, `groupEffectiveMarksBySymbol`)
  - `tests/unit/trade-analysis-options.test.ts`
- **Confirmed public test seams:** `buildTradeReplayForSession`, `resolveRequiredMarkTargets`.
- **Exact changes:**
  1. Extract `buildTradeReplayForSession(...)` owning closed-end truncation, Option expiration capping (`max(lastExecExchangeDate, expirationDate)` vs today's cutoff), unioning execution exchange dates into `sessions` (fixing **drift #3** where `daily-review.ts` omitted execution dates and expiration capping), review-action mapping, and `replayTrade` invocation.
  2. Extract shared `resolveRequiredMarkTargets(openTrades, asOfSessionDate)` owning deduplicated symbol registration, Stock-first `fallbackEntry` promotion, grouped underlying -> option sorting, and Mark availability frame lookups.
- **TDD cases (`describe("buildTradeReplayForSession & resolveRequiredMarkTargets")`) — red then green:**
  - `it("should union weekend or post-expiration execution dates and cap open Option sessions at expiration unless closed later (fixes drift #3)")`
  - `it("should produce identical ReplayModel for DailyReview open/closed cards and TradeViews.replayTrade given identical inputs")`
  - `it("should group Option rows under their Underlying and promote positive Stock fallbackEntry regardless of trade order")`
  - `it("should omit Option rows past expirationDate while keeping active Underlying rows for multi-trade tickers")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-06` — Migrate all 5 valuation pipelines & 3 replay pipelines in `trade-views.ts` and `daily-review.ts` (+ Milestone E2E) `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint . --max-warnings=0`, 44 test files / 371 tests passing, `vite build`, `./node_modules/.bin/playwright test` 11/11 passing; preview server restarted on port 5181).
- **Blocking edges:** Blocked by `D9R-04`, `D9R-05`. Blocks Phase C (`D9R-07`, `D9R-08`, `D9R-09`).
- **Files:**
  - `src/trade-views/trade-views.ts`: migrate `browseTrades` (L341–467), `getTradeDetail` (L562–693), `priceHistory` open P&L formula (L782–797), `getReviewMarksView` (L956–1175), and `replayTrade` (L1262–1418); delete local `resolveTradeShapeAndContract` & duplicate mark grouping.
  - `src/daily-review/daily-review.ts`: migrate `buildOpenView` (L787–1061), open/closed replay builders (L1185–1233, L1480–1642), and `save` (L1901–2067); delete 3 inline `resolveTradeShapeAndContract` copies, local `computeStanding*`, and duplicate `formatShares`/`formatMarkRaw` (import from `src/shared/exact-number.ts`).
- **Confirmed public test seams:** `TradeViewsAndReporting` (`browseTrades`, `getTradeDetail`, `getReviewMarksView`, `replayTrade`) & `DailyReview` (`open`, `save`).
- **TDD cases (`describe("Coordinator parity via deep TradeAnalysis seams")`) — red then green:**
  - `it("should compute Long Put maxReward consistently in getReviewMarksView and DailyReview.save when optionContract is ObjectiveCriteria")`
  - `it("should pass baseline originalPlannedRisk into derive during DailyReview.save Stop Plan Check")`
  - `it("should include post-expiration closing execution session date in DailyReview closed-card Replay")`
  - `it("should compute identical PriceHistory openPnl via shared session-valuation helper")`
- **Milestone E2E verification:** `tsc --noEmit && eslint . --max-warnings=0 && vitest run && vite build`, kill preview daemon, run `./node_modules/.bin/playwright test` (**11/11 pass**), restart `./node_modules/.bin/vite preview` on `5181`.

---

### Phase C — Improvement #4: Pull Leaked Domain Rules Out of Presentation

#### `D9R-07` — Pure `assessExitPlanConformance` in `TradeAnalysis` & fix `RecordExitPanel.tsx` Short drift `[x]`
- **Status:** Completed & verified (44 test files / 376 tests passing).
- **Blocking edges:** Blocked by `D9R-06`. Blocks `D9R-12`.
- **Files:**
  - `src/trade-analysis/conditions.ts` (add `assessExitPlanConformance`)
  - `src/ui/trades/RecordExitPanel.tsx` (replace L172–237 inline `ExactNumber`/`cmp` trigger checks)
  - `tests/unit/trade-analysis-options.test.ts` & `tests/unit/options-ui.test.tsx` (`// @vitest-environment jsdom`)
- **Confirmed public test seams:** `assessExitPlanConformance`, `RecordExitPanel` UI rendering.
- **Exact changes:** Move Exit Plan-conformance check (using `resolveEffectivePlanConditions` + `isPlanConditionTriggered`, full-vs-partial quantity comparison, and exact messages) into `assessExitPlanConformance` inside `src/trade-analysis/conditions.ts` so Short options (`Cash-Secured Put`: Stop is `AtOrAbove`, Target is `AtOrBelow`) and multi-condition plans evaluate symmetrically.
- **TDD cases (`describe("assessExitPlanConformance")`) — red then green:**
  - `it("should report Follows the Plan at the Target when Cash-Secured Put buy-back price is at or below optionTargetPrice (fixes Short drift)")`
  - `it("should report Follows the Plan at the Stop when Cash-Secured Put buy-back price is at or above optionStopPrice")`
  - `it("should report Leaves the Plan when Cash-Secured Put buy-back price falls strictly between Target and Stop")`
  - `it("should flag partial quantity exit message alongside plan-line status when exiting fewer than openShares")`
  - *UI jsdom test:* `it("should display Follows the Plan (at the Target) in RecordExitPanel for Cash-Secured Put exit at target")`
- **Replace, don't layer:** Prune jsdom tests that only checked duplicated trigger arithmetic inside `RecordExitPanel` once `assessExitPlanConformance` covers those rules in pure Vitest; keep lean UI wiring & display tests.
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-08` — Pure `buildValidatedOptionContractSpec` shared across domain & UI forms `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 380 tests passing).
- **Blocking edges:** Blocked by `D9R-06`. Blocks `D9R-12`.
- **Files:**
  - `src/shared/instrument.ts` (add `buildValidatedOptionContractSpec`)
  - `src/trade-analysis/assess-plan.ts` (replace L315–350 custom exact OCC parsing with `buildValidatedOptionContractSpec`)
  - `src/trade-workflows/trade-workflows.ts` (replace L522–604 execution option contract validation with shared helper)
  - `src/ui/trades/RecordEntryPanel.tsx` (replace L188–223 custom parsing/OCC checks)
  - `src/ui/trades/NewPlanView.tsx` (replace L211–222 inline `occKey` builder)
  - `tests/unit/instrument-occ.test.ts`
- **Confirmed public test seam:** `buildValidatedOptionContractSpec`, `assessTradePlan`, `TradeWorkflows.recordPositionChange`.
- **Exact changes:** Centralize `trim()`, `isValidYmdDate`, OCC year bounds `2000–2099`, `symbolValid`, positive strike check, optional `notExpiredBeforeExchangeDate` check, and `buildOccOptionKey` with structured field error attribution (`symbol`, `expirationDate`, `strike`) in one pure `in-process` function.
- **TDD cases (`describe("buildValidatedOptionContractSpec")`) — red then green:**
  - `it("should return canonical trimmed OptionContractSpec and normalized occKey for BRK.B call")`
  - `it("should attribute out-of-range year (2100-01-15) strictly to expirationDate")`
  - `it("should attribute expired contract before execution exchange date to expirationDate when minDate is supplied")`
  - `it("should attribute invalid root symbol strictly to symbol and >3-decimal strike strictly to strike")`
- **Replace, don't layer:** Simplify/prune jsdom validation cases in `options-ui.test.tsx` that duplicated `assessPlan`/`RecordEntryPanel` OCC parsing once `buildValidatedOptionContractSpec` owns those rules.
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-09` — Deliver finished read-model decision fields & remove raw `ExactNumber` domain math from Presentation `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint . --max-warnings=0`, 44 test files / 384 tests passing, `vite build`).
- **Blocking edges:** Blocked by `D9R-06`. Blocks `D9R-12`.
- **Files:**
  - `src/daily-review/daily-review.ts` + `src/ui/review/DailyReviewView.tsx`: add finished `reasonRequirementByAction: { Hold: string | null; Exit: string | null }` (and exact prompt copy matching server validation, eliminating L848–874 duplicate logic and `'Say what happened and why.'` drift).
  - `src/trade-views/trade-views.ts` + `src/ui/trades/TradeDetailCockpit.tsx`: expose finished `openingSide`, `closingSide`, `defaultEntryQuantityDisplay`, `planVsActual`, and `unitSingular`/`unitPlural` directly on `TradeDetailCockpitViewModel`, removing fake `{ shape: { roles: [...] } }` construction and inline `ExactNumber` `remainingPlanned` arithmetic.
  - `src/trade-analysis/replay.ts` + `src/ui/replay/ReplayOverlay.tsx`: precompute `adversePointExposureDisplay` on `ReplaySessionPoint` / `TradeReplayModel`, removing `mul(session.openShares, fromInteger(100))` in React.
- **Confirmed public test seams:** `DailyReview.open`, `TradeViewsAndReporting.getTradeDetail`, `replayTrade`.
- **TDD cases (`describe("Finished read-model presentation contracts")`) — red then green:**
  - `it("should supply identical reasonRequirementByAction messages on DailyReview.open as DailyReview.save enforces for staleExit Hold vs PastStop Hold vs LeavingPlan Exit")`
  - `it("should supply precomputed remainingPlannedQuantityDisplay, openingSide, and closingSide on TradeDetailCockpitViewModel without UI shape synthesis")`
  - `it("should supply precomputed adversePointExposureDisplay per ReplaySessionPoint for Stock (1x) and Option (100x)")`
  - `it("should import zero Rational arithmetic functions from exact-number in DailyReviewView, TradeDetailCockpit, RecordEntryPanel, RecordExitPanel, NewPlanView, and ReplayOverlay")` *(grep/import audit)*
- **Replace, don't layer:** Prune UI tests that re-tested duplicated Hold/Exit reason rules or exposure arithmetic locally in `DailyReviewView`/`ReplayOverlay` once tested on `DailyReview.open` and `replayTrade`.
- **Verification:** `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . --max-warnings=0 && ./node_modules/.bin/vitest run`.

---

### Phase D — Improvement #3: Atomic Daily Review Mark Batching

#### `D9R-10` — Extract pure `checkMarkBatchSanity` with chronological skipped-session chaining `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 388 tests passing).
- **Blocking edges:** Can start after `D9R-06` (parallelizable inside Phase D). Blocks `D9R-11`.
- **Files:**
  - `src/market-data/market-data.ts`
  - `tests/unit/market-data-options.test.ts`
- **Confirmed public test seam:** `checkMarkBatchSanity` (`src/market-data/market-data.ts`).
- **Exact changes:** Move `DailyReviewView.tsx:L406–498` batch draft sanity checks + `resolveSkippedReferencePrice` / `resolveLatestPriorDraftPrice` chaining across `[...skippedSessions, reviewDate]` into a pure `checkMarkBatchSanity` function in `src/market-data/market-data.ts` that returns either validated normalized entries ready to commit, per-item validation errors (`symbol`, `sessionDate`, `message`), or exact pending outlier/decimal-slip/zero-option confirmation prompts keyed by `${symbol}::${sessionDate}`.
- **TDD cases (`describe("checkMarkBatchSanity")`) — red then green:**
  - `it("should chain accepted skipped-session draft price on Day 1 as referencePrice for Day 2 Stock outlier detection")`
  - `it("should return per-cell ConfirmOutlier (+100% / -50%) and ConfirmZeroOption prompts while allowing pre-confirmed keys")`
  - `it("should reject malformed or <= 0 Stock price at any position with exact symbol, sessionDate, and message")`
  - `it("should accept Option decimal-slip suggestedRaw when explicitly confirmed per cell")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-11` — Implement atomic `SaveManualMarkBatch` on `MarketData.save` `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 392 tests passing).
- **Blocking edges:** Blocked by `D9R-10`. Blocks `D9R-12`.
- **Files:**
  - `src/market-data/market-data.ts` (`MarketDataSaveCommand` union adds `kind: 'SaveManualMarkBatch'`, `MarketDataSaveResult` supports `kind: 'SaveManualMarkBatch'` result returning `{ status: 'Saved', snapshotId, savedMarks }` or `{ status: 'Rejected', failures }` or `RuntimeNotWritableResult`)
  - `tests/unit/market-data-options.test.ts` (or `tests/unit/market-data.test.ts`)
- **Confirmed public test seam:** `MarketData.save` (`src/market-data/market-data.ts`).
- **Exact changes:** Execute all prior-session + today Marks in **one** `persistence.runWriteTransaction(['market_meta', 'market_marks'], ...)`, validating chronological reference prices and unconfirmed outliers/parse errors before writing anything, bumping `market_meta.snapshotId` **once**, superseding prior revisions on existing keys cleanly (`intent: 'Correction'` when today's mark already exists on `reviewDate`, `'Initial'` otherwise), and committing all rows together or rolling back with zero DB writes.
- **TDD cases (`describe("MarketData.save SaveManualMarkBatch")`) — red then green:**
  - `it("should save multiple skipped-session and today Stock+Option Marks atomically in one transaction and increment snapshotId once")`
  - `it("should reject entire batch with zero store mutations via snapshotAllStores when the 3rd of 3 Marks fails validation or lacks outlier confirmation")`
  - `it("should return RuntimeNotWritable and mutate zero stores via snapshotAllStores when gate blocks")`
  - `it("should supersede same-day existing Mark cleanly as Correction revision 2 while preserving unchanged symbols untouched")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-12` — Replace sequential `saveOneMark` loops in `DailyReviewView.tsx` with `SaveManualMarkBatch` (+ Milestone E2E) `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint . --max-warnings=0`, 44 test files / 395 tests passing, `vite build`, `./node_modules/.bin/playwright test` 11/11 passing; preview server restarted on port 5181).
- **Blocking edges:** Blocked by `D9R-07`, `D9R-08`, `D9R-09`, `D9R-11`. Blocks Phase E (`D9R-13`).
- **Files:**
  - `src/ui/review/DailyReviewView.tsx` (rewrite `handleSaveAllMarks` L500–674 to call `checkMarkBatchSanity` + single `marketData.save({ kind: 'SaveManualMarkBatch', ... })` + single `await loadView(); onReviewMutated();`)
  - `tests/unit/close-review-ui.test.tsx` / `tests/unit/options-ui.test.tsx` (`// @vitest-environment jsdom`)
- **Confirmed public test seam:** `DailyReviewView` Marks form + `MarketData.save` + `DailyReview.open`.
- **TDD cases (`describe("DailyReviewView atomic batch Marks save")`) — red then green:**
  - `it("should call marketData.save exactly once and dailyReview.open once on reload when saving skipped + today Stock & Option Marks")`
  - `it("should surface inline outlier confirmation without writing any Mark to MarketData when one cell is >+100%, then commit entire batch once confirmed")`
  - `it("should preserve all unsaved draft inputs if SaveManualMarkBatch returns Rejected or RuntimeNotWritable")`
- **Replace, don't layer:** Replace jsdom test scaffolding/assertions built around the old sequential multi-call `saveOneMark` loop (`DailyReviewView`) with `SaveManualMarkBatch` + pure `checkMarkBatchSanity` coverage, keeping lean UI confirmation/error wiring tests.
- **Milestone E2E verification:** `tsc --noEmit && eslint . --max-warnings=0 && vitest run && vite build`, kill preview daemon, run `./node_modules/.bin/playwright test` (**11/11 pass**), restart `./node_modules/.bin/vite preview` on `5181`.

---

### Phase E — Improvement #2: Deepen Hollow Fact Modules Behind Coordinator Seams

#### `D9R-13` — Deepen `TradeRecord` with in-tx indexed batch readers and write staging helpers `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 397 tests passing).
- **Blocking edges:** Blocked by `D9R-12`. Blocks `D9R-16`, `D9R-17`.
- **Files:**
  - `src/trade-record/trade-record.ts`
  - `tests/unit/trade-record.test.ts`
- **Confirmed public test seam:** `TradeRecord` (`src/trade-record/trade-record.ts`).
- **Exact changes:**
  1. Add indexed batch reads operating inside a caller's `ReadTxHandle` (`loadTradesWithFactsInTx`, `loadOpenTradesBundleInTx`, `loadTradeBundleInTx`) using `trades.by_lifecycle` and `executions`/`trade_facts`/`position_changes`/`lot_matches`/`deviations` `by_trade` indexes instead of coordinator `getAll` scans.
  2. Add in-tx staging helpers owned by `TradeRecord`: `stagePlanConfirmationInTx`, `stagePositionChangeFactsInTx` (checking `factRevision`, assigning `recordedSequence`, diffing active `lot_matches` and deterministic `deviations`, updating authoritative `trades.lifecycleState` + `proj_trade_analysis_input`), and `stageStopDisciplineDeviationsInTx`.
- **TDD cases (`describe("Deep TradeRecord in-tx seam")`) — red then green:**
  - `it("should load only Indexed lifecycleState records via by_lifecycle index without scanning Closed/Abandoned trades")`
  - `it("should reconcile lot_matches, deviations, and proj_trade_analysis_input atomically inside caller transaction")`
  - `it("should reject stale expectedFactRevision with typed conflict and zero writes via snapshotAllStores")`
- **Replace, don't layer:** Replace tests in `tests/unit/trade-record.test.ts` that only tested the old bypassed 51-line stub (`getRecord`/`queryRecords` without production seams) with tests covering the deepened in-tx `TradeRecord` seam.
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-14` — Deepen `Journal` with in-tx readers and Entry / Debt / Decline / Close Review staging `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 400 tests passing).
- **Blocking edges:** Blocked by `D9R-12`. Blocks `D9R-16`, `D9R-17`.
- **Files:**
  - `src/journal/journal.ts`
  - `tests/unit/journal.test.ts`
- **Confirmed public test seam:** `Journal` (`src/journal/journal.ts`).
- **Exact changes:** Move Journal read queries (`loadDefinitionsInTx`, `loadTradeJournalHistoryInTx`, `loadOutstandingDebtInTx`) and write staging (`stagePlanReflectionInTx`, `stagePositionChangeReflectionOrDeclineInTx`, `stageCloseReviewDebtInTx` owning `closeReviewObligationKey`, `stageDailyReviewOutcomeInTx`, `stageDebtResolutionOrDeclineInTx`) inside `src/journal/journal.ts`.
- **TDD cases (`describe("Deep Journal in-tx seam")`) — red then green:**
  - `it("should enforce Close Review obligationKey uniqueness on stageCloseReviewDebtInTx and throw ConstraintError on duplicate")`
  - `it("should compute Close Review debt dueSessionDate from close exchange session date across ET/UTC midnight")`
  - `it("should settle DailyReview Debt atomically with JournalEntry creation and keep Decline separate per ADR 0005")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-15` — Deepen `MarketData` with in-tx indexed `by_symbol`/`by_symbol_date` readers `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, 44 test files / 402 tests passing).
- **Blocking edges:** Blocked by `D9R-12`. Blocks `D9R-17`.
- **Files:**
  - `src/market-data/market-data.ts`
  - `tests/unit/market-data.test.ts`
- **Confirmed public test seam:** `MarketData` (`src/market-data/market-data.ts`).
- **Exact changes:** Expose `resolveFramesInTx(tx, { symbols, expectedSessionDate })`, `loadEffectiveSeriesForSymbolsInTx(tx, symbols)` (using `by_symbol` index instead of full `getAll('market_marks')` / `getAll('market_unavailable_acks')`), and share the exact `resolveEffectiveMark` precedence logic used by standalone `resolveFrames`/`readSeries` and coordinators.
- **TDD cases (`describe("Deep MarketData in-tx seam")`) — red then green:**
  - `it("should query only requested symbols via by_symbol index inside caller read transaction")`
  - `it("should resolve Manual precedence and exact-date acknowledgment consistently between MarketData.resolveFrames and in-tx readers")`
- **Replace, don't layer:** Consolidate/prune redundant dead-path assertions on bypassed `MarketData` readers once coordinators share the canonical in-tx resolution implementation.
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-16` — Wire fact modules into runtime & migrate `TradeWorkflows` to `TradeRecord` + `Journal` seams `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint` on modified modules, all 38 TradeWorkflows tests passing).
- **Blocking edges:** Blocked by `D9R-13`, `D9R-14`. Blocks `D9R-17`.
- **Files:**
  - `src/app/create-app-runtime.ts`
  - `tests/helpers/workspace-harness.ts`
  - `src/trade-workflows/trade-workflows.ts` (L1–1023: inject `tradeRecord`, `journal`, `catalog` optional/required factory deps and replace direct `trades`/`trade_facts`/`executions`/`lot_matches`/`deviations`/`journal_*`/`proj_trade_analysis_input` store logic with calls to `TradeRecord` and `Journal` in-tx helpers while keeping the single `persistence.runWriteTransaction` boundary)
- **Confirmed public test seam:** `TradeWorkflows` (`confirmPlan`, `recordPositionChange`) via `tests/helpers/workspace-harness.ts`.
- **TDD cases (`describe("TradeWorkflows crossing TradeRecord and Journal seams")`) — red then green:**
  - `it("should confirm Long Call plan atomically through TradeRecord and Journal in-tx seams")`
  - `it("should roll back TradeRecord and Journal writes atomically via snapshotAllStores when Close Review Debt triggers ConstraintError")`
  - `it("should produce identical postCommit Trade, Derived, LotMatch, and JournalDebt records as pre-refactor D9 behavior")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

#### `D9R-17` — Migrate `TradeViewsAndReporting` and `DailyReview` to cross `TradeRecord`, `Journal`, and `MarketData` seams `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint . --max-warnings=0`, 44 test files / 408 tests passing, clean `vite build`).
- **Blocking edges:** Blocked by `D9R-15`, `D9R-16`. Blocks Phase F (`D9R-18`).
- **Files:**
  - `src/trade-views/trade-views.ts` (use `TradeRecord`, `Journal`, `MarketData` in-tx readers; eliminate full `getAll('trades')`/`getAll('executions')` scans on `browseTrades({ lifecycleState })` and `getReviewMarksView` via indexed queries)
  - `src/daily-review/daily-review.ts` (use `TradeRecord`, `Journal`, `MarketData` in-tx readers and `Journal`/`TradeRecord` staging helpers in `save`)
- **Confirmed public test seams:** `TradeViewsAndReporting` (`browseTrades`, `getTradeDetail`, `getReviewMarksView`, `replayTrade`), `DailyReview` (`open`, `save`).
- **TDD cases (`describe("Coordinators using indexed TradeRecord, Journal, and MarketData seams")`) — red then green:**
  - `it("should load only matching lifecycleState trades in browseTrades without loading unrelated Closed/Planned execution histories")`
  - `it("should execute DailyReview.save Hold/Exit/CloseReview settlement across TradeRecord & Journal seams inside one transaction")`
  - `it("should fail cleanly with unchanged state when runtime is RuntimeNotWritable during DailyReview.save")`
- **Verification:** `./node_modules/.bin/vitest run`.

---

### Phase F — Deliverable Verification & Sign-Off Gates

#### `D9R-18` — Cumulative mock-free integration suite (`tests/integration/d9r-refactor.test.ts`) `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `tests/integration/d9r-refactor.test.ts` 2/2 passed).
- **Blocking edges:** Blocked by `D9R-17`. Blocks `D9R-19`.
- **Files:** `tests/integration/d9r-refactor.test.ts` *(disclosing `fake-indexeddb` + manual `Clock`)*
- **Structural / Integration verification:** Exercises the complete real stack (`Workspace` -> `TradeWorkflows` -> `TradeRecord` + `Journal` + `MarketData` + `TradeAnalysis` -> `DailyReview` -> `TradeViewsAndReporting`) covering:
  1. End-to-end **Cash-Secured Put** workflow (`confirmPlan` -> `Sell to open` -> multi-day `DailyReview` batch Mark save + `Hold` -> `Buy to close` across ET/UTC midnight -> Close Review replay + completion), proving zero drift across Browse, Detail, Marks Grid, Daily Review Open/Save, and Replay.
  2. Atomic batch-Mark rollback on 3rd-symbol outlier confirmation + `RuntimeNotWritable` mid-workflow non-mutation via `snapshotAllStores`.
- **Command:** `./node_modules/.bin/vitest run tests/integration/d9r-refactor.test.ts`.

---

#### `D9R-19` — Coverage audit, static checks, build, & full Playwright E2E suite `[x]`
- **Status:** Completed & verified (`tsc --noEmit`, `eslint . --max-warnings=0`, `vitest run --coverage` 45/45 files 410/410 tests, dead-test sweep 0 matches, `vite build`, and `./node_modules/.bin/playwright test` 11/11 passed).
- **Blocking edges:** Blocked by `D9R-18`. Blocks `D9R-20`.
- **Commands:**
  1. `./node_modules/.bin/tsc --noEmit` (0 errors)
  2. `./node_modules/.bin/eslint . --max-warnings=0` (0 warnings, 0 errors)
  3. `./node_modules/.bin/vitest run --coverage` (branch coverage gap check on all touched files under `src/trade-analysis/`, `src/trade-record/`, `src/journal/`, `src/market-data/`, `src/daily-review/`, `src/trade-views/`, `src/trade-workflows/`, `src/ui/`)
  4. Dead-test / duplicate-test sweep: confirm zero tests remain for retired `LongStock*` wrappers, bypassed `TradeRecord` stubs, or sequential UI Mark loops.
  5. `./node_modules/.bin/vite build`
  6. Stop active `vite preview` daemon on `5181`, run `./node_modules/.bin/playwright test` (**11/11 passed** including `@axe-core/playwright` WCAG AA), restart `./node_modules/.bin/vite preview` on `http://localhost:5181/`.

---

#### `D9R-20` — OpenCodeReview (`ocr`) & Standards/Spec Review `[x]`
- **Status:** Completed & verified (ChatGPT OCR Pass 1 + Standards + Spec reviews grounded; all 8 Valid OCR defects + Spec/Standards fixes resolved test-first and verified via `tsc`, `eslint`, `vitest run` 45/45 files / 422/422 tests, `vite build`, and `playwright test` 11/11; confirming OCR pass hit upstream HTTP 429 `rate_limited`).
- **Blocking edges:** Blocked by `D9R-19`. Blocks `D9R-21`.
- **Verification:** Run OpenCodeReview (`ocr`) saving artifacts under `.ocr/d9r/` (never `/tmp`), ground every finding against the code, fix any Valid/Doubtful defects test-first, and re-run `tsc`, `eslint`, `vitest`, and `playwright test`.

---

#### `D9R-21` — Fresh Independent Browser Critic Verification Gate `[x]`
- **Status:** Completed & verified (**PASS** across Flow 1 Marks Grid Save + Outlier gate, Flow 2 CSP `RecordExitPanel` Short Conformance + Close Review + Replay, Flow 3 Option Cockpit / `Settlement Due` / cold reload, Desktop `1280×800` & Mobile `390×844` zero overflow, prototype token/layout parity, and `0` console/page errors across 87 live browser steps).
- **Blocking edges:** Blocked by `D9R-20`. Final release boundary for `D9R`.
- **Critic flows verified on desktop (`1280×800`+) & mobile (`390×844`) viewports against `prototypes/`:**
  1. Unified Daily Review Marks Grid multi-session + multi-symbol **Save All** with outlier confirmation prompt & zero partial saves before confirm.
  2. **Cash-Secured Put** `RecordExitPanel` verifying Short-side `"Follows the Plan: ... at the Target"` feedback & clean terminal close -> Close Review replay flow.
  3. Complete `D9` Option Cockpit (`Today`, `Price History`, `Settlement Due`, `1. Corridor` Replay) + offline PWA cold restart + prototype token/layout parity + zero console/page errors.
