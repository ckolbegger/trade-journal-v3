# Deliverable D11 — Vertical Option Spreads Task Breakdown & 5-Bucket Test Matrix

> **Scope:** [D11 — Vertical Option Spreads](implementation-plan.md#L411) (`OV-10` in [implementation-plan.md](implementation-plan.md#L33)).
> **Baseline:** `HEAD = ce83e653` (`antigravity-neon` / tag `antigravity-neon-d10r-complete`), schema **`v9`**, `Installed Capability Manifest` **`v10`**, `CATALOG_SEED_MANIFEST_VERSION = 4`.
> **Durable Changes:** Schema **`v9 → v10`** (no new IDB stores; additive optional `plannedLegs` / `structureCashflow` on `TradeRecordRow` & `PlanVersionFactRecord`, `plannedLegId` on `ExecutionRecord`, `plannedLegId` & `mismatchedFields` on `DeviationRecord`; 100% backward-compatible with stored `v9` Long Stock and Single-Leg Option rows), `CATALOG_SEED_MANIFEST_VERSION` **`4 → 5`** (4 Vertical Spread Strategy seeds queued via `afterCopyStep` in `v9 → v10`), and `Installed Capability Manifest` **`v11`** (`releaseDeliverable: 'D11'`, `schemaVersion: 10`).
> **Acceptance Coverage:** `AC-POS-002` (**full**), `AC-POS-005` (**full** under `OV-10`), `AC-CALC-002` (**full**), plus partial progression on `AC-PLAN-001`, `AC-PLAN-002`, `AC-REV-002`, `AC-MARK-006`, `AC-REF-001` (8 of 11 Strategy seeds), `AC-RESP-001`, `AC-UI-001`, `AC-UI-002`, and `AC-CAP-001`.
> **Per-Task Commit Cadence (`AGENTS.md` Rules 6 & 7):** Organized vertically around **User Story 1** and **User Story 2** after a minimal Schema/Seeds Foundation. Each completed task (`D11-01`–`D11-16`) lands as a green local checkpoint commit (`./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint . --max-warnings=0`, `./node_modules/.bin/vitest run`) after vertical **Red → Green** TDD and clean pre-commit OCR review (`ocr delegate` + `claude -p` in `.ocr/d11-<tag>/`, **max 2 passes per commit**). Only tag and push once the final independent desktop/mobile Browser Critic parity gate is signed off.

---

## 1. Deliverable User Stories (`docs/implementation-plan.md`)

1. **User Story 1 — Plan & Execute Defined-Risk Vertical Spreads (`D11-03`–`D11-08`):**
   > *"As an options trader entering defined-risk spreads, I would like to plan and execute `Vertical Call Debit`, `Vertical Call Credit`, `Vertical Put Debit`, and `Vertical Put Credit` spreads as one grouped decision with one reflection outcome, so that my spread legs stay united under a single Trade with exact spread-width risk bounds."*
2. **User Story 2 — Shared Review Marks, Covered Subtotals, `OV-04`, & Spread Replay (`D11-09`–`D11-13`):**
   > *"As a trader checking spreads across multiple legs and Trades, I would like shared Underlyings and contracts deduplicated in `Review`'s Marks grid (and auto-fetched by MarketData.app) with honest covered subtotals if one leg lacks today's Mark — plus clearly dated prior-session meter context — so that partial data never misleads me."*

Each User Story delivers a complete vertical slice through pure analysis, persistence/coordinators, and UI before moving to the next story.

---

## 2. Locked Design Decisions (`Q1`–`Q5` + `OV-10`)

All five design decisions and `OV-10` are agreed with the user before implementation:

| # | Decision | Confirmed Choice | Rationale |
|---|---|---|---|
| **Q1** | **Net Spread Quote & Condition Target** | Quote net Debit (`long - short`, Stop `AtOrBelow`, Target `AtOrAbove`) and net Credit (`short - long` cost-to-close, Stop `AtOrAbove`, Target `AtOrBelow`) as **positive** per-spread prices with `structureCashflow: 'Debit' \| 'Credit'`. Add `'Spread'` to `ConditionTarget` (`'Underlying' \| 'Option' \| 'Spread'`). Support Underlying-price Stops/Targets, Net Spread-value Stops/Targets, or both under independent **OR** semantics (Underlying option Stops require frozen monetary loss boundaries). | Matches brokerage spread quoting while computing exact leg-signed P&L (`Σ side_i * (mark_i - entry_i) * qty_i * 100 - unconsumedFees`) internally without artificial value clamping. |
| **Q2 / OV-10** | **Exact Contracts Only (`Objective Selection Criteria` Out of Scope)** | **`Objective Selection Criteria` is out of scope** for both D11 Vertical Spreads and D9 Single-Leg Options. Remove the `Objective Criteria` mode toggle from `NewPlanView.tsx` so every option Plan specifies exact contract terms (expiration, strike, right, side). Pre-existing stored `v9` plans with `selectionCriteria` continue to read safely as `NotVerifiable` without error. | Eliminates ungrounded `selectionCriteria` UI complexity (`1R` ambiguity across unknown strikes/widths) while keeping historical read compatibility intact per `OV-10`. |
| **Q3** | **`AC-POS-005` Planned-Leg Fulfillment Precedence** | Compare every served `PlannedLeg` fill against its frozen `PlannedLegRecord`: (1) mismatching contract terms set `FilledWithDeviation` over `PartiallyFilled` and aggregate all mismatched fields for that served leg into **one** `PlannedLegTerms` occurrence; (2) matching terms with `servedQty > plannedQty` keep fulfillment `FilledAsPlanned` alongside a separate `EntrySize` excess deviation (aligned identically for single-leg Options and Vertical Spreads); (3) untouched legs show `Unfilled` while `Open` and transition to `NotEntered` on close; (4) adding a 2nd opening `PositionChange` before any reduction upgrades `PartiallyFilled` → `FilledAsPlanned`. `EntryExitScaling` counts distinct `PositionChange`s (not executions/legs). | Aligns glossary semantics (`PlannedLegTerms` vs. `EntrySize`) cleanly across single-leg and multi-leg trades while allowing incremental scaling into a multi-contract plan before exit. |
| **Q4** | **Unbalanced / Legged-In & Legged-Out Spreads** | Allow legging in, asymmetric scaling, and closing individual legs. Partition FIFO lot queues by `(occKey, side)` so Buy-to-Open and Sell-to-Open legs never match each other. Evaluate `'Spread'`-target Stops and Targets symmetrically against the **balanced spread core** (`matchedSpreadQty = min(openLongQty, openShortQty)`) with an explicit excess-contract disclosure when unbalanced (e.g., `on 2 balanced spreads · 2 excess Long $100C not covered by spread line`), and return `Unavailable` only when `matchedSpreadQty === 0`. Total Open P&L, Underlying conditions, and piecewise-linear expiration `Worst case` / `Max reward` always cover the entire open position (width-capped when 1:1 balanced; honest residual/unbounded risk when legged out). | Lets traders act on spread Stops/Targets for the hedged spread core while handling residual single-leg contracts separately without ever understating naked short risk. |
| **Q5** | **Mark Sanity, Covered Subtotals, & `OV-04`** | Keep `src/market-data/mark-sanity.ts` strictly per-Instrument. Add non-blocking, confirmable spread-level Mark sanity warnings in `DailyReview` when entered same-date leg marks invert (`netSpreadValue < 0`) or exceed strike width (`netSpreadValue > width`). When 1 spread leg lacks today's Mark (`Missing` or `Unavailable` ack), keep realized-to-date as `Value`, expose a labeled **Covered subtotal** (`Covered open P&L (1 of 2 legs)`), return `Unavailable` naming exact missing contract & date for net/risk totals, and show `OV-04` synchronized prior-session context (`At the <prior date> Marks`) using the newest prior session where Underlying + **both** legs have exact Marks. | Prevents accidental leg-swap or wide-quote entry typos without leaking Trade structure into `MarketData`, while honoring `AC-CALC-002` and `OV-04`. |

---

## 3. Schema `v9 → v10`, 4 Strategy Seeds, & User-Story Execution Graph

### Four Vertical Spread Strategy Seeds (`CATALOG_SEED_MANIFEST_VERSION = 5`)

Ascending strike order (`Leg 1 K_1 < Leg 2 K_2`), equal `1:1` relative quantity, same Underlying, same expiration, no embedded defaults, individually retireable:

| ID / `productKey` | Display Name | Lower Strike (`roleIndex: 0`) | Higher Strike (`roleIndex: 1`) | `structureCashflow` |
|---|---|---|---|---|
| `strat_vertical_call_debit` / `vertical-call-debit-spread` | `Vertical Call Debit Spread` | `Long` Call (`Buy`) | `Short` Call (`Sell`) | `'Debit'` |
| `strat_vertical_call_credit` / `vertical-call-credit-spread` | `Vertical Call Credit Spread` | `Short` Call (`Sell`) | `Long` Call (`Buy`) | `'Credit'` |
| `strat_vertical_put_debit` / `vertical-put-debit-spread` | `Vertical Put Debit Spread` | `Short` Put (`Sell`) | `Long` Put (`Buy`) | `'Debit'` |
| `strat_vertical_put_credit` / `vertical-put-credit-spread` | `Vertical Put Credit Spread` | `Long` Put (`Buy`) | `Short` Put (`Sell`) | `'Credit'` |

### Additive `v10` Record Contracts (Zero Rewrite of `v9` Data)

- **New type `PlannedLegRecord`** in [src/shared/domain-records.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/domain-records.ts): `{ id, roleIndex, instrument, side, relativeQuantity, plannedQuantity, optionContract, selectionCriteria, exerciseIntent? }`.
- **`TradeRecordRow` & `PlanVersionFactRecord`:** Optional `readonly plannedLegs?: readonly PlannedLegRecord[]` and `readonly structureCashflow?: 'Debit' | 'Credit'` (`undefined` on `v9` rows falls back cleanly to single-leg fields).
- **`ExecutionRecord`:** Optional `readonly plannedLegId?: string` tying a `PlannedLeg` execution to its served `PlannedLegRecord.id`.
- **`DeviationRecord`:** Optional `readonly plannedLegId?: string` and `readonly mismatchedFields?: readonly PlannedLegMismatchField[]`.
- **`PlanConditionRecord.target`:** Widened from `'Underlying' | 'Option'` to `'Underlying' | 'Option' | 'Spread'`.

### User-Story Dependency Graph (`D11-01`–`D11-16`)

```mermaid
flowchart LR
  subgraph FND["Foundation: Schema v10, Seeds & Manifest v11"]
    D01["D11-01: Domain records, Spread target, 4 Seeds & Migration v9->v10"]
    D02["D11-02: Capability Manifest v11 (D11)"]
  end
  subgraph US1["User Story 1: Plan, Execute, Scale & Close Spreads (Runnable End-to-End)"]
    D03["D11-03: assessPlan & conditions (4 spreads, exact contracts OV-10)"]
    D04["D11-04: deriveTradePosition (per-leg FIFO, AC-POS-005 Q3/Q4, scaling)"]
    D05["D11-05: TradeWorkflows & TradeRecord (confirmPlan & grouped recordPositionChange AC-POS-002)"]
    D06["D11-06: TradeViews US1 + format-labels + NewPlanView (4 spreads + remove Obj Criteria)"]
    D07["D11-07: RecordEntryPanel & RecordExitPanel multi-leg entry/scale/leg-out/close"]
    D08["D11-08: TradeDetailCockpit & TradesView US1 (Rail, Plan/Risk, Position/Fulfillment)"]
  end
  subgraph US2["User Story 2: Shared Marks, Covered Subtotals, OV-04 & Replay"]
    D09["D11-09: evaluate & session-valuation (balanced-core Spread conds, Covered subtotal, OV-04, payoff bounds)"]
    D10["D11-10: replay, analyze-session, plan-vs-actual, resolveRequiredMarkTargets & StopDiscipline"]
    D11["D11-11: DailyReview & review-policy (dedup, Q5 spread warnings) + TradeViews US2 valuation/history"]
    D12["D11-12: TradeDetailCockpit US2 (Today dual PriceTracks w/ 2 strikes, Covered subtotal, Price History)"]
    D13["D11-13: DailyReview UI (MarksGridPanel, Trade cards, OV-04) & Replay UI (CorridorChart, ReplayOverlay)"]
  end
  subgraph GATE["Deliverable Verification Gates"]
    D14["D11-14: Mock-free D11 integration + fast-check property suites"]
    D15["D11-15: Playwright E2E (d11-vertical-spreads desktop+mobile), coverage audit & OCR"]
    D16["D11-16: Independent Browser Critic parity gate & D11 sign-off"]
  end

  D01 --> D02
  D01 --> D03
  D03 --> D04
  D02 --> D05
  D04 --> D05 --> D06 --> D07 --> D08
  D04 --> D09 --> D10
  D05 --> D10
  D10 --> D11
  D08 --> D12
  D11 --> D12
  D11 --> D13
  D08 --> D14
  D12 --> D14
  D13 --> D14
  D14 --> D15 --> D16
```

---

## 4. 5-Bucket Test Matrix (`AGENTS.md` Rule 5)

Every behavior-bearing task enforces the 5 assertion rules:
- **(a)** One contract per `it()` or `it.each` (no multi-scenario mega-tests).
- **(b)** Reuse [tests/helpers/builders.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/tests/helpers/builders.ts), [tests/helpers/store-snapshot.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/tests/helpers/store-snapshot.ts), and [tests/helpers/workspace-harness.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/tests/helpers/workspace-harness.ts).
- **(c)** Assert exact rejection `field` / error code and `RuntimeNotWritableResult` fields.
- **(d)** Prove non-mutation across all IDB stores via `snapshotAllStores` before vs. after on every rejected or `RuntimeNotWritable` path.
- **(e)** Assert exact `Rational` (`num`/`den`) values alongside display strings and guarantee non-vacuous inputs.

| Slice / Seam | 1. Worked Examples | 2. Lifecycle / Availability States | 3. Exact Boundaries & Precision | 4. Anomalies / Gaps / Rollback | 5. Property Invariants (`fast-check`) |
|---|---|---|---|---|---|
| **Foundation: Persistence `v9 → v10`, Seeds, & Manifest `v11`** | Live `v9` workspace with Stock & Single-Leg Option records upgrades cleanly to `v10`, seeding 4 Vertical Spread strategies (`CATALOG_SEED_MANIFEST_VERSION = 5`) | Empty init vs `v9 → v10` live upgrade vs already-at-`v10` idempotent init; `Retired` spread seed stays unselectable on `New Plan` while historical Trades stay readable | `schemaVersion: 10`, `manifestVersion: 11` (`D11`), exact `roleIndex` order (lower strike first, higher strike second, `1:1` ratio) across all 4 seeds | Injected candidate copy/seed failure leaves `v9` intact; pre-existing `v9` records lacking `plannedLegs` read with 100% parity | Idempotent `migrateWorkspace` / `stageSeedDefaultsInTx` leaves `catalogRevision` unchanged on repeat runs |
| **US1 (`D11-03`–`D11-04`): `assessPlan`, `conditions`, & `deriveTradePosition`** | Call Debit/Credit & Put Debit/Credit compute exact `1R`, `Original Planned Reward`, and `plannedLegs`; 2-leg fill in 1 `PositionChange` gives `SingleEntrySingleExit` on close; 1-of-2 then 2-of-2 scale-in before exit upgrades `PartiallyFilled -> FilledAsPlanned` | `Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, `NotEntered` on close, `UnplannedExposure`, and legacy read-only `NotVerifiable`; exact contracts only (`assessPlan` rejects `selectionCriteria` per `OV-10`) | `K_low >= K_high`, `entry <= 0`, `entry >= width`, or `Spread` Stop/Target outside `[0, width]` rejected; 1 aggregated `PlannedLegTerms` deviation per served leg; excess qty keeps `FilledAsPlanned` + `EntrySize`; per-`(occKey, side)` FIFO queues never match Buy-to-Open against Sell-to-Open | Asymmetric close (close Short leg leaving Long leg open); Entry Resolution cutoff before scaling in 2nd contract; missing monetary boundary on Underlying Stop rejected cleanly | Arbitrary valid strike width `W` & `entry in (0, W)` satisfy `Debit MaxReward + Debit MaxLoss = W * qty * 100` before fees; FIFO lot quantities & opening/disposal fees conserve identically across multi-leg sequences |
| **US1 (`D11-05`–`D11-08`): `TradeWorkflows`, `NewPlanView`, Entry/Exit, & US1 `Cockpit`** | `confirmPlan` persists 2 `plannedLegs`; `recordPositionChange` records Buy + Sell fills (`AC-POS-002`) with 1 `PositionChangeReflection`; `NewPlanView` creates all 4 spreads; `RecordEntryPanel` / `RecordExitPanel` submit grouped & partial fills; `Cockpit` renders `Plan and Risk` + `Position` Fulfillment & Open Lots | Single-Leg Option `NewPlanView` omits `Objective Criteria` toggle (`OV-10`); `RuntimeNotWritable` blocks Plan/Entry/Exit with zero store mutation (`snapshotAllStores`); unsaved forms warn on tab navigation (`onDirtyChange`) | Each execution's `$0.00` closing validation checks that leg's own contract expiration; net debit/credit live preview computes exact `Q1` cashflow signs; mobile (`390x844`) `Position` tables scroll without horizontal page overflow | Mismatched `plannedLegId` or missing `CloseReason` on full close returns typed errors with zero IDB writes; legging into 1 leg transitions `Planned -> Open` cleanly | `TradeWorkflows` post-commit views render US1 screens with zero mandatory follow-up reads (`AC-RESP-001`) |
| **US2 (`D11-09`–`D11-10`): `evaluate`, `session-valuation`, `replay`, `analyze-session`, & Shared Mark Targets** | Debit & Credit open P&L, width-capped `Worst case` / `Max reward`, balanced-core `Spread` conditions + Underlying OR conditions; `resolveRequiredMarkTargets` deduplicates shared Underlying & option contracts (`AC-REV-002`); Corridor `Replay` renders dual strike lines, spread bounds, and grouped Entry/Exit Key Moments | `Available`, `Partial` (1 leg marked → realized `Value` + **Covered subtotal** + `Unavailable` naming missing leg & date + `OV-04` synchronized prior-session context), `Unmarked`, `SettlementDue`, and `MissingMarkBand` gaps (`AC-MARK-006`) | Balanced core (`matchedSpreadQty = min(longQty, shortQty)`) evaluates `Spread` Stop/Target when `matchedSpreadQty > 0`; `0` balanced spreads -> `Unavailable`; excess contracts add exact piecewise-linear expiration risk (unbounded when short naked) | Missing 1 leg Mark while Underlying crosses Stop elevates standing honestly while keeping dollar overrun `Unavailable`; `OV-04` ignores unsynchronized dates; single-leg Replay output stays byte-identical | Balanced 1:1 spread satisfies `Ongoing Risk + Ongoing Reward <= width * qty * 100`; `analyzeTradeAsOfSession(...).standing` matches `replayTrade(...).sessions[i].standing` and `StopDiscipline` parity holds on spreads |
| **US2 (`D11-11`–`D11-13`): `DailyReview`, `TradeViews`, & US2 `Cockpit` / `Review` / `Replay` UI** | `DailyReview.open` triggers bounded recovery across all leg contracts and deduplicates Marks once (`AC-REV-002`); `Cockpit` `Today` shows Net Spread + Underlying dual `PriceTrack` with 2 strike ticks & Covered subtotal; `Review` shows spread cards, `OV-04` faded meter, & `ReplayOverlay` renders per-leg Marks + accessible table | Soft confirmable spread-level Mark warnings trigger on inverted legs (`netSpread < 0`) or `netSpread > width` in `MarksGridPanel` without coupling `MarketData`; `OV-04` locks Action form until missing leg Mark is entered or acknowledged Unavailable | `CorridorChart` renders unique React keys across multiple strike lines (`${line.kind}-${line.label}-${idx}`); `Price History` & `Replay` tables keep numeric columns unbroken on mobile (`390x844`) | Missing-mark `DailyReview.save` rejects with exact missing leg identity; confirming spread-level Mark warning saves normally | Same-day `DailyReview.save` returns complete `view` with zero extra `open()` calls (`AC-RESP-001`) |
| **Gates (`D11-14`–`D11-16`): Integration, E2E, & Browser Critic** | Mock-free real-IDB + local `PricingServer` workflow covering `v9 -> v10` upgrade, US1 Plan -> Scale-In -> Partial Exit -> Close, and US2 Shared Dedup -> Provider Recovery -> Covered Subtotal -> `OV-04` -> Replay | Desktop (`1280x800`) & Mobile (`390x844`) Playwright E2E + axe WCAG AA + offline cold-restart IndexedDB reconstruction | Prototype token parity (`#f7f3ea`, `#ffffff`, `#1c1b19`, `#55524b`, `#d9d3c5`, pill controls, `tabular-nums`) and `0` console/page errors | Corrupted/partial provider response in `D11` integration isolates failed contract without losing valid sibling leg Marks | End-to-end invariant: live `v9 → v10` upgrade leaves every pre-existing `D10` Trade evaluation unchanged |

---

## 5. Pruned / Replaced Code Audit ("Replace, Don't Layer")

| Pruned / Replaced Code | Location | Replacement / Updated Contract | Test Migration |
|---|---|---|---|
| `Objective Selection Criteria` toggle, inputs, & validation path in `NewPlanView` (for both Single-Leg Options & Spreads) | [src/ui/trades/NewPlanView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/NewPlanView.tsx) | Exact contract inputs required (`OV-10`); engine retains read-only `NotVerifiable` support in [src/trade-analysis/derive.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/derive.ts) solely for legacy `v9` stored plans | Update `NewPlanView` Objective Criteria UI tests in `tests/unit/options-ui.test.tsx`; keep legacy `selectionCriteria` read test in `trade-analysis-options.test.ts` |
| Overfilled leg classification (`qty > plannedQty` -> `FilledWithDeviation`) | [src/trade-analysis/derive.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/derive.ts#L403-L405) | Aligned to `Q3`: `FilledAsPlanned` (matching terms) + separate `EntrySize` excess deviation for both Single-Leg Options and Vertical Spreads | Update overfill expectation in existing `derive` tests and add explicit `Q3` precedence matrix cases |
| Single `mutableLots` FIFO queue & `openExecCount === 1 && closeExecCount === 1` scaling check | [src/trade-analysis/derive.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/derive.ts#L220-L335), [derive.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/derive.ts#L506-L511) | Per-`(occKey, side)` FIFO queues + distinct `positionChangeId` counting (`SingleEntrySingleExit` when opened & closed in 1 `PositionChange` each) | Covered by multi-leg spread scaling & legged-out unit tests |
| Same-Trade single-contract check & single `openingSide` guard | [src/trade-workflows/trade-workflows.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-workflows/trade-workflows.ts#L486-L546) | Per-leg execution validation supporting `Buy` + `Sell` spread legs in one `PositionChange` (`AC-POS-002`) | Covered by multi-leg `recordPositionChange` workflow tests |
| Single `optionMarks` / `optionContract` signatures across evaluation & replay | [src/trade-analysis/evaluate.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/evaluate.ts), [replay.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/replay.ts), [analyze-session.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/analyze-session.ts) | Multi-leg `optionMarksByOccKey` & `activeOptionContracts` with synchronized `OV-04` resolution and `Covered subtotal` details | All existing Stock & Single-Leg Option suites stay green; extended for Vertical Spreads |
| Singular `key={line.kind}` on Corridor strike lines | [src/ui/replay/CorridorChart.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/CorridorChart.tsx#L174-L196) | Unique line key (`${line.kind}-${line.label}-${idx}`) supporting multiple spread strikes cleanly | Tested via jsdom `replay-overlay.test.tsx` multi-strike assertions |

---

## 6. Detailed Task Breakdown (`D11-01` – `D11-16`)

### Foundation — Schema `v10`, Seeds, & Manifest `v11`

#### `D11-01` — `PlannedLegRecord`, `'Spread'` Target, 4 Seeds (`v5`), & Schema `v9 → v10` Migration
- **Targets:** [src/shared/domain-records.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/domain-records.ts), [src/shared/instrument.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/instrument.ts), [src/persistence/idb.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/persistence/idb.ts), [src/persistence/migrations.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/persistence/migrations.ts), [src/workspace/workspace.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/workspace/workspace.ts), [src/catalog/reference-catalog.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/catalog/reference-catalog.ts)
- **Design:** Add `PlannedLegRecord`, `PlannedLegMismatchField`, optional `plannedLegs?` / `structureCashflow?` / `plannedLegId?` / `mismatchedFields?` fields, and `'Spread'` `ConditionTarget`; extend `getStrategyShapeMeta()` cleanly for 2-leg shapes while keeping single-leg metadata identical for `v9`; bump `SCHEMA_VERSION_V10 = 10` (`CURRENT_SCHEMA_VERSION = 10`), add `ensureWorkspaceV10Stores`, bump `CATALOG_SEED_MANIFEST_VERSION = 5`, add the 4 Vertical Spread seeds to `buildAllStrategySeeds()`, and invoke `catalog.stageSeedDefaultsInTx` in `afterCopyStep`.
- **Tests:** Update `tests/unit/migrations.test.ts`, `tests/unit/reference-catalog.test.ts`, `tests/unit/workspace.test.ts`, `tests/unit/instrument-occ.test.ts`.

#### `D11-02` — `Installed Capability Manifest` Bump (`v11` / `D11`)
- **Targets:** [src/shared/capabilities.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/shared/capabilities.ts), `tests/unit/readiness.test.ts`, `e2e/d1-foundation.spec.ts`
- **Design:** Bump `manifestVersion: 11`, `releaseDeliverable: 'D11'`, `schemaVersion: 10`. Verify readiness & capability manifest tests.

---

### User Story 1 — Plan, Execute, Scale, Leg Out, & Close Vertical Spreads (`D11-03`–`D11-08`)

#### `D11-03` — `assessPlan` & `conditions` for 4 Vertical Spreads (`Q1`, `Q2/OV-10`)
- **Targets:** [src/trade-analysis/assess-plan.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/assess-plan.ts), [src/trade-analysis/conditions.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/conditions.ts)
- **Design:**
  - Reject `selectionCriteria` on new option Plan assessment (`OV-10`) via typed field rejection, validating exact contract terms on every option leg.
  - Validate 2-leg Vertical Spread shape: same underlying, same expiration, strict ascending strike order matching Debit vs Credit call/put strategy roles, `1:1` equal quantity ratio, `entry in (0, width)`, `'Spread'` Stop/Target ordering inside `[0, width]`, and `'Underlying'` Stop/Target net spread expiration intrinsic with required frozen monetary loss boundary on Underlying Stops.
  - Freeze `plannedLegs[]`, `structureCashflow`, `1R`, and `Original Planned Reward`. Extend `computeConditionBoundaryTotalPnl` and `assessExitPlanConformance` for 2-leg spreads.
- **Tests:** New `tests/unit/trade-analysis-spreads-plan.test.ts` + update `tests/unit/trade-analysis-plan.test.ts`.

#### `D11-04` — `deriveTradePosition` Multi-Leg FIFO, Scaling & `AC-POS-005` (`Q3`, `Q4`)
- **Targets:** [src/trade-analysis/derive.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/derive.ts)
- **Design:**
  - Partition FIFO lot queues by `(occKey, side)` so opposite-side spread legs never cross-match; support per-leg Open Lots, Lot Matches, and fees.
  - Compute per-leg `PlannedLegFulfillment` (`Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, `NotEntered` on close, `UnplannedExposure`, and legacy read-only `NotVerifiable`) following locked `Q3` precedence, aggregating all term mismatches on a served leg into **1** `PlannedLegTerms` deviation, and aligning overfill (`FilledAsPlanned` + `EntrySize`) across single-leg and spreads.
  - Derive `legs: DerivedLegState[]`, `matchedSpreadQuantity = min(openLongQty, openShortQty)`, net spread entry basis, `Entry/Exit Scaling` by distinct `positionChangeId` count, and multi-leg `OptionDispositionTiming` / `TerminalDisposition`.
- **Tests:** `tests/unit/trade-analysis-spreads-derive.test.ts` + update `Q3` overfill expectations in `tests/unit/trade-analysis-derive.test.ts` / `trade-analysis-options.test.ts`.

#### `D11-05` — `TradeWorkflows` & `TradeRecord`: Multi-Leg `ConfirmPlan` & Single-Decision `RecordPositionChange` (`AC-POS-002`)
- **Targets:** [src/trade-record/trade-record.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-record/trade-record.ts), [src/trade-workflows/trade-workflows.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-workflows/trade-workflows.ts)
- **Design:**
  - Accept 2-leg `plannedLegs` + `'Spread'`/`'Underlying'` conditions in `ConfirmPlanCommand` (`confirmPlan`); atomically persist Trade + Plan + Planned Legs + 1 Plan Reflection.
  - Remove single-contract / single-side restrictions in `recordPositionChange` (`AC-POS-002`), validate each leg execution independently (including per-contract `$0.00` expiration check and `plannedLegId` resolution), store all executions under one `PositionChange` with **one** `PositionChangeReflection` outcome, and allow incremental scaling & legging in/out.
- **Tests:** `tests/unit/trade-workflows-spreads.test.ts` (including `snapshotAllStores` rollback + `RuntimeNotWritable` tests).

#### `D11-06` — `TradeViews` US1 Fields, Humanized Labels, & `NewPlanView` 4-Spread Form (`OV-10`)
- **Targets:** [src/trade-views/trade-views.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-views/trade-views.ts), [src/ui/format-labels.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/format-labels.ts), [src/ui/trades/NewPlanView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/NewPlanView.tsx)
- **Design:**
  - Add US1 view-model fields for spread plans, legs, fulfillment badges (`Unfilled` / `NotVerifiable` in `format-labels.ts`), and `Plan and Risk` details.
  - Remove `Objective Criteria` toggle and inputs from `NewPlanView.tsx` for Single-Leg Options (`OV-10`).
  - Add 2-leg Vertical Spread fields in `NewPlanView.tsx`: shared Expiration, Lower/Higher Strike inputs auto-labeled from the selected strategy (`Long $K1 Call` / `Short $K2 Call` etc.), spread quantity, Net Debit / Net Credit entry, live OCC previews for both legs, live Spread Width / Max Risk / Max Reward readout, and `'Spread'` + `'Underlying'` OR Stop/Target builders.
- **Tests:** Update `tests/unit/options-ui.test.tsx`, `tests/unit/format-labels.test.ts`; add `tests/unit/spreads-plan-ui.test.tsx` (`// @vitest-environment jsdom`).

#### `D11-07` — `RecordEntryPanel` & `RecordExitPanel` Multi-Leg Execution Forms (`AC-POS-002`)
- **Targets:** [src/ui/trades/RecordEntryPanel.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/RecordEntryPanel.tsx), [src/ui/trades/RecordExitPanel.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/RecordExitPanel.tsx)
- **Design:**
  - `RecordEntryPanel`: Pre-populate rows for open/remaining `PlannedLeg`s (`Buy to open` + `Sell to open` in 1 `PositionChange`), allow per-leg qty/price/fee/contract edits (supporting 1-leg partial entry, second-contract scale-in, or deviating fills + `+ Add unplanned fill`), show live net Debit/Credit preview, and record **one** `PositionChangeReflection`.
  - `RecordExitPanel`: Pre-populate rows for open legs (defaulting to balanced close qty while supporting partial or single-leg legging-out closes), show live net close price + spread plan conformance, and collect Close Reason + Reflection on full closure.
- **Tests:** `tests/unit/spreads-execution-ui.test.tsx` (`// @vitest-environment jsdom`).

#### `D11-08` — `TradeDetailCockpit` & `TradesView` US1 Surfaces *(User Story 1 End-to-End Runnable)*
- **Targets:** [src/ui/trades/TradeDetailCockpit.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/TradeDetailCockpit.tsx), [src/ui/trades/Cockpit.module.css](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/Cockpit.module.css), [src/ui/trades/TradesView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/TradesView.tsx)
- **Design:** Render spread identity, legs summary, and leg-by-leg open quantities in Rail & `TradesView`; extend `Plan and Risk` for spread terms/cashflow; update `Position` drawer with `Planned-Leg Fulfillment` status table and Contract/Side columns across `Open Lots`, `Lot Matches`, and `Executions`. *(US1 plan → entry → scale → exit → close is now runnable end-to-end in the browser.)*
- **Tests:** `tests/unit/spreads-cockpit-ui.test.tsx` (`// @vitest-environment jsdom`).

---

### User Story 2 — Shared Review Marks, Covered Subtotals, `OV-04`, & Spread Replay (`D11-09`–`D11-13`)

#### `D11-09` — Synchronized Spread `evaluate` & `session-valuation` (`Q1`, `Q4`, `Q5`, `AC-CALC-002`, `OV-04`)
- **Targets:** [src/trade-analysis/evaluate.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/evaluate.ts), [src/trade-analysis/session-valuation.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/session-valuation.ts)
- **Design:**
  - Generalize `evaluateTrade` & `resolveSynchronizedPriorMarks` across Underlying + `optionMarksByOccKey`.
  - Implement balanced-core `'Spread'` Stop/Target evaluation (`matchedSpreadQty > 0` required, with explicit excess-contract disclosure when unbalanced) alongside whole-position Open P&L and `'Underlying'` conditions.
  - Compute exact piecewise-linear expiration payoff extremes across all open option lots (width-capped `[0, width]` when 1:1 balanced; honest residual/unbounded bounds when legged out).
  - Emit labeled **Covered subtotal** (`coveredOpenPnl`, `coveredLegs`) and exact missing leg `InstrumentKey` + date in `Partial` availability when 1 spread leg lacks today's Mark (`AC-CALC-002`), plus `OV-04` synchronized `priorContext`.
- **Tests:** `tests/unit/trade-analysis-spreads-evaluate.test.ts` + property invariants (`fast-check`).

#### `D11-10` — Multi-Leg `replay`, `analyze-session`, `plan-vs-actual`, Shared Mark Targets, & `StopDiscipline` (`AC-MARK-006`, `AC-REV-002`)
- **Targets:** [src/trade-analysis/replay.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/replay.ts), [src/trade-analysis/analyze-session.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/analyze-session.ts), [src/trade-analysis/plan-vs-actual.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-analysis/plan-vs-actual.ts), [src/trade-workflows/trade-workflows.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-workflows/trade-workflows.ts) (multi-leg `StopDiscipline` mark loading)
- **Design:**
  - Extend `resolveRequiredMarkTargets` and `analyzeTradeAsOfSession` to collect & deduplicate Underlying + all active option leg OCC keys cleanly (`AC-REV-002`).
  - Generalize `replayTrade` (`ReplaySessionPoint.optionMarksByLeg`, `netSpreadMark`, multiple strike lines, spread bounds) and group executions by `positionChangeId` in `buildReplayKeyMoments()`.
  - Update `plan-vs-actual.ts` and `trade-workflows.ts:diffStopDisciplineDeviationRecords` call site to pass `optionMarksByOccKey`.
- **Tests:** `tests/unit/trade-analysis-spreads-replay.test.ts` + replay parity properties (`fast-check`).

#### `D11-11` — `DailyReview` & `TradeViews` US2 Deduplication, `OV-04`, & `Q5` Spread Mark Warnings
- **Targets:** [src/daily-review/daily-review.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/daily-review/daily-review.ts), [src/daily-review/review-policy.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/daily-review/review-policy.ts), [src/trade-views/trade-views.ts](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/trade-views/trade-views.ts)
- **Design:**
  - Wire shared Underlying/contract deduplication + bounded `MarketData.recover`, multi-leg `staleExit`/`tomorrowItems`, and multi-leg `StopDiscipline` save reconciliation in `DailyReview`.
  - Add pure spread-level sanity warning helper in `review-policy.ts` flagging inverted leg marks (`netSpread < 0`) and `netSpread > width` for review UI confirmation (`Q5`) without coupling `MarketData`.
  - Extend `TradeViews` (`getTradeDetail` & `replayTrade`) with **Covered subtotal** fields, `OV-04` prior-session context, dual Underlying-strike + Net Spread `PriceTrack` specs, and multi-leg `Price History` columns.
- **Tests:** `tests/unit/daily-review-spreads.test.ts` & `tests/unit/trade-views-spreads.test.ts`.

#### `D11-12` — `TradeDetailCockpit` US2 Surfaces (`Today` Dual `PriceTrack`, `Covered Subtotal`, `Price History`)
- **Targets:** [src/ui/trades/TradeDetailCockpit.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/TradeDetailCockpit.tsx), [src/ui/trades/Cockpit.module.css](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/trades/Cockpit.module.css)
- **Design:**
  - Rail: Display finite `Worst case` / `Max reward`, balanced-core disclosure note on Spread conditions, and labeled **Covered subtotal** + exact missing leg/date `Unavailable` disclosure + `OV-04` dated fallback.
  - `Today` drawer: Per-leg Marks comparison + synthesized Net Spread Mark row; Net Spread `PriceTrack` stacked above Underlying `PriceTrack` with both strike reference ticks (`Long $K1`, `Short $K2`).
  - `Price History` drawer: Render per-leg option mark columns + Net Spread Mark column inside scrollable table.
- **Tests:** Extend `tests/unit/spreads-cockpit-ui.test.tsx`.

#### `D11-13` — `DailyReview` & `Corridor` Replay UI *(User Story 2 End-to-End Runnable)*
- **Targets:** [src/ui/review/DailyReviewView.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/DailyReviewView.tsx), [src/ui/review/MarksGridPanel.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/MarksGridPanel.tsx), [src/ui/review/OpenTradeReviewPanel.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/OpenTradeReviewPanel.tsx), [src/ui/review/ClosedTradeReviewPanel.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/review/ClosedTradeReviewPanel.tsx), [src/ui/replay/CorridorChart.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/CorridorChart.tsx), [src/ui/replay/ReplayOverlay.tsx](file:///Users/ckolbegger/src/trade-journal-v3/worktrees/antigravity-neon/src/ui/replay/ReplayOverlay.tsx)
- **Design:**
  - `MarksGridPanel`: Surface non-blocking, confirmable spread-level Mark inversion / `> width` warnings alongside per-Instrument sanity checks; ensure `Enter the Marks` focuses the first missing option leg too.
  - `OpenTradeReviewPanel` / `ClosedTradeReviewPanel`: Render spread header/legs, finite `Worst case` / `Max reward`, balanced-core condition note, **Covered subtotal**, and `OV-04` dated fallback cleanly.
  - `CorridorChart` & `ReplayOverlay`: Unique React keys on multiple strike reference lines, spread-width P&L bounds, Net Spread + per-leg Marks in readout & accessible session table. *(Both US1 and US2 are now complete end-to-end.)*
- **Tests:** Update `tests/unit/replay-overlay.test.tsx` + add `tests/unit/daily-review-spreads-ui.test.tsx`.

---

### Deliverable Gates (`D11-14`–`D11-16`)

#### `D11-14` — Mock-Free Integration & `fast-check` Invariant Suites
- **Targets:** `tests/integration/d11-vertical-spreads.test.ts` *(new)*
- **Design:** End-to-end real-IndexedDB + local HTTP `PricingServer` integration tests covering `v9 → v10` live upgrade alongside existing Stock/Single-Leg Trades; Debit & Credit spread US1 (Plan → grouped `PositionChange` `AC-POS-002` → `PartiallyFilled` → `FilledAsPlanned` → legged-out balanced-core Stop/Target → Close) and US2 (shared Mark deduplication + provider recovery across 2 spreads `AC-REV-002` → 1 missing leg `AC-CALC-002` + `OV-04` → Replay & `AC-POS-005` deviations).

#### `D11-15` — Playwright E2E (`e2e/d11-vertical-spreads.spec.ts`), Coverage Audit, Full Suite & OCR
- **Targets:** `e2e/d11-vertical-spreads.spec.ts` *(new)*, plus verifying all existing `e2e/*.spec.ts` (including updated `d2`/`d9` checks reflecting `OV-10`).
- **Verify:**
  - `./node_modules/.bin/tsc --noEmit` (0 errors)
  - `./node_modules/.bin/eslint . --max-warnings=0` (0 warnings)
  - `./node_modules/.bin/vite build`
  - `./node_modules/.bin/vitest run --coverage` (all unit & integration suites pass, branch coverage gaps closed on all touched D11 modules)
  - `./node_modules/.bin/playwright test` (all E2E specs pass including WCAG AA & offline cold restart)
  - Wave-level pre-commit OCR verification (`ocr delegate` + `claude -p`, max 2 passes).

#### `D11-16` — Independent Browser Critic Gate (Desktop `1280x800` & Mobile `390x844`) & `D11` Sign-Off
- Stage `prototypes/trade-detail/index.html`, `prototypes/review-coach-mockup/index.html`, and `prototypes/replay/round-2.html` for visual/token diff against the built `vite preview` server (`0` console/page errors).
- Explicitly verify US1, US2, `OV-10` cleanup, desktop + mobile (`390x844`, `0` horizontal page overflow), and `MSFT`/`AAPL` regression parity.
- Update checklist & `Verification Summary` in `docs/d11-task-breakdown.md` and present for final `D11` sign-off before tagging (`antigravity-neon-d11-complete`) and pushing.

---

## Verification Summary (D11)

- **Scope Completed:** Foundation (`v9 -> v10`, 4 vertical spread strategies seeded, `OV-10` Objective Selection Criteria removed), User Story 1 (`D11-03`–`D11-08`: spread planning, grouped `AC-POS-002` / sequential `AC-POS-005` executions, `TradesView`, `TradeDetailCockpit` Rail + `Position` + `Plan and Risk`), User Story 2 (`D11-09`–`D11-13`: balanced-core `Q4` evaluation & finite/unbounded expiration payoff, `Covered subtotal` `AC-CALC-002` + `OV-04` dated fallback, shared mark deduplication `AC-REV-002`, non-blocking `Q5` spread sanity warnings, multi-leg `PriceTrack`, `Price History`, & `CorridorChart` / `ReplayOverlay`), and Deliverable Gates (`D11-14`–`D11-16`).
- **Static & Build Gates:**
  - `./node_modules/.bin/tsc --noEmit`: 0 errors.
  - `./node_modules/.bin/eslint . --max-warnings=0`: 0 errors, 0 warnings.
  - `./node_modules/.bin/vite build`: built cleanly (`dist/`).
- **Automated Unit, Property, & Integration Suite:**
  - `./node_modules/.bin/vitest run --coverage`: **69 / 69 test files passed (750 / 750 tests)**, including live `v9 -> v10` IndexedDB migration, mock-free local HTTP pricing integration (`tests/integration/d11-vertical-spreads.test.ts`), `fast-check` property invariants, `D9R-09` Rational UI guard, and `jsdom` UI component suites.
  - **Branch Coverage on D11 Touched Modules:** `src/trade-analysis/` 90.78%, `src/trade-workflows/trade-workflows.ts` 92.74%, `src/trade-views/trade-views.ts` 89.74%, `src/daily-review/` 81.30%, `src/ui/replay/corridor-geometry.ts` 94.48%, `src/ui/review/MarksGridPanel.tsx` 87.79%.
- **Playwright E2E Suite:**
  - `./node_modules/.bin/playwright test`: **13 / 13 E2E specs passed** (`e2e/d11-vertical-spreads.spec.ts`, updated `e2e/d9-single-leg-options.spec.ts` for `OV-10`, plus `d1`–`d8`, `d10`), verifying WCAG AA compliance (`@axe-core/playwright`), `390x844` mobile layout, offline cold restart, and zero console/page errors.
- **Pre-Commit OCR Reviews:** Completed across all implementation, integration, and E2E commits under `.ocr/` (all Valid/Doubtful defects grounded and resolved test-first within the 2-pass cap).
- **Independent Browser Critic (`PASS`):** Audited live `vite preview` (`http://127.0.0.1:4173`) against staged `prototypes/trade-detail/index.html`, `prototypes/review-coach-mockup/index.html`, and `prototypes/replay/round-2.html` across Desktop (`1280x800`) and Mobile (`390x844`), confirming warm paper/ink tokens (`#f7f3ea`, `#ffffff`, `#1c1b19`, `#55524b`, `#d9d3c5`), US1/US2/`OV-10`/`Q5`/`MSFT` flows, zero horizontal mobile overflow, and `0` console / `0` page errors (`final_step_85.png`).
- **Checkpoint:** Ready for user sign-off to create tag `antigravity-neon-d11-complete` and push.
