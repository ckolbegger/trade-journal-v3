# F: evaluate / derive lookups for the D10 prefactor breakdown

Worktree: /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5 (branch claude-opus-5.5). All line numbers are at the current HEAD (no src/ change since tag claude-opus-5.5-d11). The design record's own line numbers (section 8, "at commit 8495ebe9") still match for evaluate.ts, value-trade.ts, dated-line.ts and replay-series.ts. Counts are lexical (grep), so a count of `.coverage` can include a view's `coverage` field.

## 1. derive: types, where the lists are built, public exports, importers

### Types today
- `DerivedTradeState`: src/domain/trade-analysis/derive.ts:363-410. Fields of interest: `positions` :371, `observationRequirements` :389, `valuationDate?` :391, `contractStatuses` :393, `legFulfillment` :405.
- `IncoherentFacts`: derive.ts:426-429 (`kind`, `findings` only; no Plan data). `DerivationResult = DerivedTradeState | IncoherentFacts`: derive.ts:431.
- `InstrumentPosition` derive.ts:170-174 (instrument, signed quantity, openLots). `ObservationRequirement` :98-102. `ContractStatus` / `ContractStatusEntry` :106-110 (NOT exported from index.ts). `LegFulfillment` :200-203 (plannedLegId, fulfillment). `TradeAnalysisRecord` :47-75 (plan.legs :58 = `PlannedLegInput & {factId}`).
- `PlannedLegInput` plan.ts:9-14: side, instrument, quantity (string, **signed**: a short leg is stored `'-2'`, e.g. option-trade.ts:80, :122), intendedEntry (string).

### Where each list is built
| List | Built by | Assembled in `derive` |
|---|---|---|
| positions | `replayOf` derive.ts:539-606; the return at :595-602 makes **exactly one** `InstrumentPosition`, keyed by `steps[0]!.fact.instrument` (:598); zero when no steps (:592) | :1075, :1103 |
| contractStatuses | `contractStatusesOf` derive.ts:665-675 (exported from derive.ts, not from index.ts) | :1085 (empty without valuationDate), :1115 |
| observationRequirements | `observationRequirementsOf` derive.ts:677-694 (per Position with quantity, not PastExpiration; option adds Stock(symbol) Underlying; **no de-duplication**) | :1113 (empty without valuationDate) |
| legFulfillment | `legFulfillmentOf` derive.ts:819-840 (one per plan leg; reads `plannedContracts` :753-756 = magnitude) | :1125 |

Also first-Position reads inside derive: `optionDispositionTimingOf` :654 (`positions[0]?.instrument.kind`); `extremes` :1122 reads plan.legs; entry window :776 `plan.legs[0]!`.

**Finding:** today `positions` has at most one element (single-Instrument replay). "One Instrument Position per Instrument traded" (design 3.2) is a change to `replayOf`, not just a re-shape.

### Public exports (index.ts, 100 lines)
- plan.ts (index.ts:1-13), payoff.ts (:14-26), derive.ts (:27-66: `derive`, `terminalPositionChangeOf` + 37 types incl. DerivationResult, DerivedTradeState, IncoherentFact(s), InstrumentPosition, LegFulfillment, ObservationRequirement, OpenLot, TradeAnalysisRecord, TradeDerivationInput), calculation-result types (:67), replay-series.ts (:68-76: `replay`, ReplayChange, ReplayInput, ReplayMark, ReplayResult, ReplaySessionInput, ReplayedSession; **ReplayPlanLeg/ReplayPlanTerms are not exported**), expiration-standing.ts (:77-82), key-moments.ts (:83), plan-call.ts (:84), evaluate.ts (:85-100: `evaluate` + ExtremesWeight, RewardRiskOdds, AtEntryFigures, ConditionReading, ConditionStatus, ExpirationValueAtClose, Measure, SettlementItem, MarkEvidence, ObservationFrame, StaleContext, TradeEvaluation, TradeEvaluationInput). **UncoveredObservation is not exported from index.ts** (only attention.test.ts imports it, directly from evaluate.ts:3).
- Direct imports that bypass index.ts (outside the module): `evaluate.ts` from src/coordinators/valuation/attention.test.ts:3, meter.test.ts:4, meter.ts:2 (TradeStandingReading), tests/support/replay-view-fields.ts:6 (oddsOf); fixtures option-trade.ts / reference-trade.ts / payoff.ts from many tests (see command log).

### Importers of derive/evaluate names outside the module (per import statement; D = derive.ts names, E = evaluate.ts names)
| File:line | #D | derive names | #E | evaluate names |
|---|---|---|---|---|
| src/app/bench-generator.ts:15 | 2 | derive, LifecycleState | 0 |  |
| src/coordinators/daily-review/card-kinds.test.ts:2 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/daily-review/daily-review.ts:6 | 5 | derive, DerivedTradeState, IncoherentFacts, LifecycleState, TradeAnalysisRecord | 1 | TradeEvaluation |
| src/coordinators/daily-review/exit-carry.ts:3 | 1 | DerivedTradeState | 0 |  |
| src/coordinators/daily-review/types.ts:5 | 7 | EntryResolution, ExecutionFact, ExpirationFact, IncoherentFacts, IntegrityFinding, LifecycleState, TerminalDisposition | 1 | TradeEvaluation |
| src/coordinators/replay/assemble-replay.ts:3 | 4 | terminalPositionChangeOf, DerivedTradeState, InstrumentPosition, TradeAnalysisRecord | 1 | ObservationFrame |
| src/coordinators/settlement.ts:2 | 2 | DerivedTradeState, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-views/closed-views.test.ts:2 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-views/current-evaluation.test.ts:4 | 1 | derive | 1 | evaluate |
| src/coordinators/trade-views/open-views.test.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-views/replay-trade.test.ts:11 | 1 | InstrumentPosition | 0 |  |
| src/coordinators/trade-views/replay-view.ts:2 | 1 | IncoherentFact | 0 |  |
| src/coordinators/trade-views/trade-summary.test.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-views/trade-views.ts:1 | 15 | derive, DerivedTradeState, EntryQuality, EntryResolution, IncoherentFact, InstrumentPosition, IntegrityFinding, LegFulfillment, LifecycleAgreement, LotMatch, LotMatchResult, PositionChangeFact, RecordedDeviation, LifecycleState, TradeAnalysisRecord | 3 | AtEntryFigures, ConditionStatus, TradeEvaluation |
| src/coordinators/trade-workflows/record-position-change-options.test.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-workflows/record-position-change.test.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-workflows/record-position-change.ts:7 | 10 | derive, DerivedTradeState, CloseRequirement, DeviationAction, EntryQuality, IncoherentFacts, IntegrityFinding, LotMatch, RecordedDeviation, RecordedDeviationVersion | 0 |  |
| src/coordinators/trade-workflows/sale-measure.ts:4 | 2 | DerivedTradeState, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-workflows/trade-workflows.ts:4 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/coordinators/trade-workflows/types.ts:3 | 3 | DerivedTradeState, LifecycleState, TradeAnalysisRecord | 0 |  |
| src/coordinators/valuation/attention.test.ts:2 | 2 | derive, DerivedTradeState | 0 |  |
| src/coordinators/valuation/attention.test.ts:3 | 0 |  | 3 | evaluate, ObservationFrame, UncoveredObservation |
| src/coordinators/valuation/attention.ts:3 | 2 | DerivedTradeState, IntegrityFinding | 1 | TradeEvaluation |
| src/coordinators/valuation/dated-line.ts:2 | 2 | derive, TradeAnalysisRecord | 3 | evaluate, ObservationFrame, TradeEvaluation |
| src/coordinators/valuation/meter.test.ts:3 | 1 | derive | 0 |  |
| src/coordinators/valuation/meter.test.ts:4 | 0 |  | 3 | evaluate, ObservationFrame, TradeEvaluation |
| src/coordinators/valuation/meter.ts:1 | 0 |  | 1 | TradeEvaluation |
| src/coordinators/valuation/meter.ts:2 | 0 |  | 1 | TradeStandingReading |
| src/coordinators/valuation/plan-exit-facts.ts:3 | 1 | DerivedTradeState | 1 | TradeEvaluation |
| src/coordinators/valuation/value-trade.test.ts:4 | 1 | TradeAnalysisRecord | 0 |  |
| src/coordinators/valuation/value-trade.ts:4 | 4 | derive, DerivedTradeState, IncoherentFact, TradeAnalysisRecord | 3 | evaluate, TradeEvaluation, TradeEvaluationInput |
| src/coordinators/workspace/restore.ts:8 | 1 | IntegrityFinding | 0 |  |
| src/domain/trade-summary.ts:2 | 1 | DerivedTradeState | 0 |  |
| src/modules/trade-record/close.test.ts:3 | 1 | TradeAnalysisRecord | 0 |  |
| src/modules/trade-record/option-record.test.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| src/modules/trade-record/position-change.test.ts:3 | 5 | DeviationAction, ExcessFingerprint, IntegrityFinding, RecordedDeviation, TradeAnalysisRecord | 0 |  |
| src/modules/trade-record/records.ts:1 | 4 | ExecutionFact, ExpirationFact, LifecycleState, RecordedDeviation | 0 |  |
| src/modules/trade-record/section.test.ts:2 | 2 | ExpectedDeviation, RecordedDeviation | 0 |  |
| src/modules/trade-record/section.ts:3 | 8 | derive, DerivationResult, TradeAnalysisRecord, DerivedTradeState, DeviationAction, IncoherentFacts, IntegrityFinding, LifecycleState | 0 |  |
| src/modules/trade-record/trade-record.ts:3 | 11 | DerivedTradeReconciliation, DeviationAction, DeviationFingerprint, ExecutionFact, ExpectedDeviation, ExpirationFact, IntegrityFinding, RecordedDeviation, RecordedDeviationVersion, LifecycleState, TradeAnalysisRecord | 0 |  |
| src/persistence/rebuild.ts:2 | 1 | terminalPositionChangeOf | 0 |  |
| tests/support/closed-detail-fixtures.ts:4 | 1 | derive | 1 | evaluate |
| tests/support/closed-trade-review-fixture.ts:22 | 1 | TradeAnalysisRecord | 0 |  |
| tests/support/exit-result-fixtures.ts:3 | 2 | derive, TradeAnalysisRecord | 0 |  |
| tests/support/open-detail-fixtures.ts:13 | 2 | derive, TradeAnalysisRecord | 1 | evaluate |
| tests/support/option-detail-fixtures.ts:7 | 2 | derive, TradeAnalysisRecord | 1 | evaluate |
| tests/support/option-trade-fixtures.ts:2 | 1 | derive | 0 |  |
| tests/support/replay-view-fields.ts:6 | 0 |  | 1 | oddsOf |
| tests/support/review-fixture.ts:8 | 1 | TradeAnalysisRecord | 0 |  |

Production files (non-test) among these: 23 (bench-generator, daily-review.ts, exit-carry.ts, daily-review/types.ts, assemble-replay.ts, settlement.ts, replay-view.ts, trade-views.ts, record-position-change.ts, sale-measure.ts, trade-workflows.ts, trade-workflows/types.ts, attention.ts, dated-line.ts, meter.ts, plan-exit-facts.ts, value-trade.ts, workspace/restore.ts, domain/trade-summary.ts, trade-record/records.ts, section.ts, trade-record.ts, persistence/rebuild.ts).

Production reads of the four fields outside Trade Analysis (grep 1.f in the log): `.positions` in 30 places (UI cockpit/screens read *view* `positions` that trade-views.ts:740 copies from derive; coordinators: settlement.ts:6, sale-measure.ts:55, daily-review.ts:189, :980, exit-carry.ts:13, trade-views.ts:549, :556, :703, :740-741, plan-exit-facts.ts:56, assemble-replay.ts:177, value-trade.ts:107, attention.ts:88, :92, dated-line.ts:48, trade-summary.ts:74, :82); `.contractStatuses` daily-review.ts:724, :1127, value-trade.ts:68; `.legFulfillment` trade-views.ts:753 -> plan-risk.props.ts:207; `.observationRequirements` daily-review.ts:123, value-trade.ts:64, :128.

## 2. Unit tests and fixtures

Columns: it/test cases; lines with `frame:`/`underlyingFrame:`; lines calling `evaluate(` (catches shorthand `{ state, frame }`); lines reading `.observation/.coverage/.staleContext`; lines reading `.positions/.contractStatuses/.legFulfillment`; lines calling `derive(`; lines calling `replay(`.

| File | it | frame: | evaluate( | obs/cov/stale | pos/cs/lf | derive( | replay( |
|---|---|---|---|---|---|---|---|
| src/domain/trade-analysis/closed.test.ts | 6 | 0 | 0 | 0 | 0 | 6 | 0 |
| src/domain/trade-analysis/contract-status.test.ts | 6 | 0 | 0 | 0 | 8 | 1 | 0 |
| src/domain/trade-analysis/cutoff.test.ts | 4 | 0 | 0 | 0 | 2 | 1 | 0 |
| src/domain/trade-analysis/deviations.test.ts | 11 | 0 | 0 | 0 | 0 | 4 | 0 |
| src/domain/trade-analysis/entry.test.ts | 16 | 0 | 0 | 0 | 1 | 1 | 0 |
| src/domain/trade-analysis/evaluate-conditions.test.ts | 11 | 6 | 6 | 0 | 0 | 1 | 0 |
| src/domain/trade-analysis/evaluate-option.test.ts | 16 | 23 | 21 | 0 | 0 | 3 | 0 |
| src/domain/trade-analysis/evaluate-status.test.ts | 3 | 4 | 3 | 0 | 0 | 1 | 0 |
| src/domain/trade-analysis/evaluate-trigger.test.ts | 4 | 3 | 3 | 0 | 0 | 1 | 0 |
| src/domain/trade-analysis/evaluate.test.ts | 39 | 48 | 49 | 12 | 0 | 1 | 0 |
| src/domain/trade-analysis/expiration-standing.test.ts | 7 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/expiration.test.ts | 6 | 0 | 0 | 0 | 0 | 5 | 0 |
| src/domain/trade-analysis/findings.test.ts | 4 | 0 | 0 | 0 | 0 | 6 | 0 |
| src/domain/trade-analysis/key-moments.test.ts | 9 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/net-cost.test.ts | 5 | 0 | 0 | 0 | 0 | 1 | 0 |
| src/domain/trade-analysis/odds.test.ts | 7 | 3 | 2 | 0 | 1 | 1 | 0 |
| src/domain/trade-analysis/option.test.ts | 5 | 0 | 0 | 0 | 3 | 6 | 0 |
| src/domain/trade-analysis/outcomes.test.ts | 19 | 5 | 3 | 0 | 2 | 2 | 0 |
| src/domain/trade-analysis/payoff.test.ts | 8 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/plan-call.test.ts | 9 | 2 | 1 | 0 | 0 | 1 | 1 |
| src/domain/trade-analysis/plan-option.test.ts | 14 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/replay-crossings.test.ts | 8 | 0 | 0 | 0 | 0 | 0 | 3 |
| src/domain/trade-analysis/replay-estimates.test.ts | 15 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/replay-plan.test.ts | 8 | 0 | 0 | 0 | 0 | 0 | 2 |
| src/domain/trade-analysis/replay-series.test.ts | 30 | 4 | 2 | 0 | 0 | 1 | 12 |
| src/domain/trade-analysis/replay.test.ts | 11 | 0 | 0 | 0 | 1 | 6 | 0 |
| src/domain/trade-analysis/sell.test.ts | 7 | 0 | 0 | 0 | 7 | 2 | 0 |
| src/domain/trade-analysis/shortfall.test.ts | 4 | 0 | 0 | 0 | 1 | 3 | 0 |
| src/domain/trade-analysis/trade-analysis.test.ts | 13 | 0 | 0 | 0 | 1 | 2 | 0 |
| src/domain/trade-analysis/option-trade.ts | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/domain/trade-analysis/reference-trade.ts | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/coordinators/valuation/attention.test.ts | 5 | 1 | 1 | 0 | 0 | 1 | 0 |
| src/coordinators/valuation/meter.test.ts | 8 | 2 | 1 | 0 | 1 | 1 | 0 |
| src/coordinators/trade-views/current-evaluation.test.ts | 9 | 0 | 0 | 1 | 0 | 0 | 0 |
| src/coordinators/trade-views/trade-summary.test.ts | 5 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/coordinators/valuation/value-trade.test.ts | 16 | 0 | 0 | 1 | 0 | 0 | 0 |
| tests/support/closed-detail-fixtures.ts | 0 | 1 | 1 | 1 | 0 | 1 | 0 |
| tests/support/open-detail-fixtures.ts | 0 | 4 | 3 | 2 | 4 | 3 | 0 |
| tests/support/option-detail-fixtures.ts | 0 | 3 | 2 | 2 | 7 | 1 | 0 |
| tests/support/option-trade-fixtures.ts | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| tests/support/exit-result-fixtures.ts | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| src/adapters/pricing/marketdata-app/conformance.fixture.ts | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/coordinators/workspace/restore-test-support.ts | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| src/ui/screens/trade-detail/test-support.ts | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Totals for the 29 test files in src/domain/trade-analysis/: 305 cases, 98 `frame:` lines, 90 `evaluate(` lines, 12 observation/coverage/staleContext reads (all in evaluate.test.ts: :37, :122, :123, :144, :150, :298, :300, :301, :433, :435, :451, :456), 27 positions/contractStatuses/legFulfillment reads.

Other src/domain/ tests (instrument, journal-debt, mark-slip, option-pricing, plan-exit, session-policy, time, values) do not touch derive/evaluate. `conformance.fixture.ts` (src/adapters/pricing/marketdata-app/) and the three `*test-support*.ts` files touch neither (all zeros).

Reads outside the unit tests (integration):
- `.observation`: tests/integration/d7/missing-mark.test.ts:83, :91; d4/expected-mark.test.ts:63; d7sp/review-valuation.test.ts:38. `.staleContext`: d7sp/review-valuation.test.ts:35.
- Test doubles that call `evaluate` with frame/underlyingFrame and read `.observation.instrument`/`.coverage`: tests/support/open-detail-fixtures.ts:103, :118, :131, :143, :144; option-detail-fixtures.ts:125-128, :167, :181, :206; closed-detail-fixtures.ts:20, :26.

**trade-summary tests:** there is no unit test of src/domain/trade-summary.ts. It is covered through Trade Views: src/coordinators/trade-views/trade-summary.test.ts, 5 cases (:97, :107, :122, :140, :161), which `vi.mock`s the trade-analysis index (:15-16). Test support calls the builders directly: option-detail-fixtures.ts:9 (`optionSummary` at :102, :134, :186), closed-detail-fixtures.ts:6 (`closedLongStockSummary` at :21).

**Hazard for 4.1 (state without a valuation date):** `observationRequirements` is `[]` when `derive` gets no `valuationDate` (derive.ts:1113). These tests and doubles derive with no valuation date and then pass a frame, so under "one observation per required Instrument, extras ignored" their frames would be ignored:
- evaluate.test.ts:11-12 (`derivedState`, no valuationDate) behind all 49 of its evaluate( lines;
- evaluate-option.test.ts:15-16 (optional date), 16 calls with no date (:45, :50, :59, :73, :86, :94, :119, :133, :154, :203, :209, :211, :219, :229, :248, :273);
- attention.test.ts:30-31; open-detail-fixtures.ts:63, :116, :140; closed-detail-fixtures.ts:17; option-detail-fixtures.ts:72-73 (optional).
Those that already pass a date: evaluate-status :12-13, evaluate-conditions :19-20, evaluate-trigger :12-13, outcomes :22, :86, odds :22, plan-call :19, meter.test :23, replay-series.test :136-137.

Tests of the branches 4.1 removes: evaluate.test.ts describe "A frame for a different Instrument" :274 (cases :275, :294, :304) and :442 ("bind no Mark when the frame is for a different Instrument"); evaluate-option.test.ts :141, :145, :149 (Underlying frame for another symbol / date / cutoff).

## 3. Production callers

### `evaluate(` (6 calls, 3 files; `src/delivery/readiness.ts:206,:210` is a local function, and tools/ hits are Playwright `page.evaluate`)
| # | file:line | enclosing |
|---|---|---|
| 1 | src/coordinators/valuation/value-trade.ts:130 | `valueTrade` open path (frames from `observationsOf` :63-82) |
| 2 | src/coordinators/valuation/value-trade.ts:122 | `valueTrade` Closed path (`unreadObservations` :106-110) |
| 3 | src/coordinators/valuation/value-trade.ts:98 | `provisionalOf` :87-102 |
| 4 | src/coordinators/valuation/dated-line.ts:55 | `datedLineOf` :37-56 (via `datedLineFor` value-trade.ts:139-146) |
| 5 | src/domain/trade-analysis/replay-series.ts:464 | `evaluationOf` stock branch |
| 6 | src/domain/trade-analysis/replay-series.ts:465 | `evaluationOf` option branch |

### `derive(` (production, 19 calls)
trade-workflows.ts:121, :140; record-position-change.ts:444, :500, :503, :546, :550; daily-review.ts:427 (two calls), :929; trade-views.ts:958, :1027; value-trade.ts:90, :115, :118; dated-line.ts:46; app/bench-generator.ts:652; modules/trade-record/section.ts:91; inside the module: derive.ts:1086 (candidate's before), replay-series.ts:184, :198.

### trade-summary functions (production)
- `plannedTradeSummary`: ui/screens/confirmed-detail.ts:1, :29; coordinators/workspace/restore.ts:9, :617; trade-views.ts:487 (`plannedSummaryOf`, used :435, :897).
- `openTradeSummary`: daily-review.ts:4, :338, :348, :379; trade-views.ts:490-491 (`openSummaryOf`, used :566, :745).
- `closedLongStockSummary` and `optionSummary`: trade-views.ts:494-499 (`closedSummaryOf`, used :635, :715; reads `optionContractOf` :473 = plan.legs[0]).
- `plannedLongStockSummary`, `openLongStockSummary`: only from inside trade-summary.ts (:56, :73).
- `TradeSummary` type: trade-views.ts:28, :59 (re-export), :73, :130, :182, :255; daily-review/types.ts:6, :28, :371, :473; workspace/backup-types.ts:5, :133 (in a backup type: `tradeSummary.summary`); app/types.ts:95. (modules/trade-record's `TradeSummary` is a different type, trade-record.ts:222.)

## 4. evaluate.ts internals that section 4.1 removes

| Item | evaluate.ts lines |
|---|---|
| `UncoveredObservation` type | :29-34 |
| `TradeEvaluationInput` frame / underlyingFrame (+ A110 comment) | :82-89 (fields :84-86) |
| primary frame destructured, `covered`, `date` from frame, date check | :272, :274-280 |
| multiplier fallback to `frame.instrument` | :284-285 |
| `option` = first Option among Positions | :290 |
| `foreign` Position branch | :298-302 (decl); uses :304-311 (`atEntryLots`), :318-320 (MarkMissing naming the foreign Position), :333 (`usableMark`), :345 (coverage Missing), :432 (`contractMarkAbsent`), :611 (staleContext suppressed) |
| `unavailableResult` naming `frame.instrument` | :315-331 (:317, :327) |
| `coverageOf` (single coverage) | :343-351 |
| `underlyingFrame` / `underlyingStock` / `underlyingForeign` | :359-371 (underlyingForeign :366-370) |
| `underlyingUnavailable` | :372-381 |
| `markedWithUnderlying` | :382-387 |
| condition evidence `instrument: frame.instrument` | :424 |
| option Underlying condition evidence | :443, :452 |
| `observation` output (primary) | :604 (type :182-187) |
| `staleContext` output (primary) | :611 (type :207-208) |
| `coverage` type | :157-162 |

Replay and Estimates reading `record.plan.legs[0]`:
- `evaluationOf` replay-series.ts:458-467; `plan.legs[0]!.instrument` fallback at :460; Underlying from `record.plan.underlying` at :465; Missing synthesized by `frameFor` :445-454.
- Estimates: `estimableOf` replay-series.ts:239-257, `record.plan.legs[0]?.instrument` at :240; `estimatesFor` :261-275 matches it against the session's held positions (:262). replay-estimates.ts itself takes `OptionInstrument` + `EstimateSession` (:9-14) and never reads the Plan.
- Other `plan.legs` reads in replay-series.ts: `termsOf` :329, `markersOf` :349, :359.

## 5. What makes "one observation per required Instrument" hard

1. **Requirements are empty without a valuation date** (derive.ts:1113): every caller that evaluates must derive with `valuationDate`. Production callers all do (value-trade.ts:90, :115, :118; dated-line.ts:46; replay-series.ts:198). Many tests do not (section 2 hazard list).
2. **No de-duplication in `observationRequirementsOf`** (derive.ts:686-693): a stock Position plus an option on the same symbol would list Stock(XYZ) twice; value-trade.ts:78 de-dupes with a Set before reading. Not reachable today (one Position), reachable in D10 (Covered Call).
3. **UncoveredObservation callers** (outside session-policy coverage / nothing held): `unreadObservations` value-trade.ts:106-110, reached from :71 (no primary), :73 (`!session.covered`), :121 (Closed path). Tests: attention.test.ts:39, :43; open-detail-fixtures.ts:143; option-detail-fixtures.ts:181; closed-detail-fixtures.ts:20. Assertions on the resulting `NotCovered`: value-trade.test.ts:176; current-evaluation.test.ts:401.
4. **Closed path**: re-derived at the terminal date (value-trade.ts:118); all quantities zero, so requirements are `[]`; today a frame for `positions[0]` (quantity 0) or the Plan's Underlying stock is still passed (:107), giving `coverage: NotCovered` and `observation.instrument`. Trade Detail's Closed form reads `closedEvaluation.observation.instrument` (trade-views.ts:909 per the design record). With no observations, `evaluate` needs `date` from `state.valuationDate` (today from the frame, :276) and a coverage answer for "nothing required".
5. **Past expiration**: requirements drop the expired contract and its Underlying (derive.ts:685-688), so the list is empty; value-trade.ts:74-77 synthesizes Missing frames today, which makes `coverage` `Missing` (evaluate.ts:350). The SettlementDue answer itself comes from `contractStatuses` (evaluate.ts:281-282, :314, :316), not the frame, so it survives an empty list; the reported `coverage` changes (Missing -> whatever "nothing required" reports). Test: evaluate-status.test.ts (3 cases), contract-status.test.ts.
6. **No Position at all** (Planned, or flat): requirements empty; today `unreadObservations` gives `NotCovered`; the multiplier falls back to `frame.instrument` (evaluate.ts:285), harmless when no Lots but needs a new fallback.
7. **`nextSessionDate`**: passed only by call 1 (value-trade.ts:130); read only in `unavailableResult` (evaluate.ts:322). Independent of the observation list; unaffected.
8. **`dated-line.ts`**: decides "is there an Underlying" from the frame's Instrument kind (dated-line.ts:40-45); builds a stock frame as `{kind:'Stock', symbol: frame.instrumentKey}` (:50); throws when the Underlying's date differs (:43); re-stamps the Underlying's `closeInstant` to the source's (:44) so `underlyingForeign` (evaluate.ts:370) does not fire. `datedLineFor` (value-trade.ts:139-146) reads the Underlying via `session.historicalFrames(date, [contract.symbol])` (:144). Under 4.1 it must pass one observation per requirement of `atClose` (derived at :46 with valuationDate), which already includes the Underlying.
9. **`provisionalOf`** re-dates frames with `closeInstant: asOf` and disguises a Provisional Price as `revisionId: 'provisional'` (value-trade.ts:92-97); state derived with `valuationDate: session.exchangeDate` (:90), so requirements exist.
10. **Replay**: sessions carry only the series' frames (replay-series.ts:15-19); a required Instrument with no point needs a synthesized Missing (today `frameFor` :445-454), else `evaluate` would refuse it. Past expiration in a replay session: requirements empty, SettlementDue from `contractStatuses`. Replay never passes UncoveredObservation or nextSessionDate. Replay does not read `coverage`/`observation`/`staleContext` (grep 5.a empty).
11. **Daily Review** computes `observationNeeds` from `state.observationRequirements` (daily-review.ts:123), separately from value-trade.

## 6. ReplayPlanLeg and the Planned Leg type

- Type: replay-series.ts:106-112 (`instrument`, `side`, `quantity: Rational` unsigned, `entryPrice: Rational`); built by `termsOf` :328-340 (magnitude of the stored signed decimal, `decimal(leg.intendedEntry)`); used inside by `markersOf` :359, :362 (`leg.entryPrice`) and `againstConditions` :392. Not exported from index.ts; reaches views as `ReplayPlanColumn.terms` (src/coordinators/trade-views/replay-view.ts:73-80, :141).
- UI and coordinator readers (via `planColumn.terms.legs`):
  - src/ui/cockpit/replay/readout.props.ts:149 (PlanTerms type), :152 `legWords` (side, quantity, instrument), :156-164 `conditionWords`/`conditionClause` (instrument, side), :171, :177 (`entryPrice`);
  - src/ui/screens/PlanBox.tsx:16, :24, :28 (`entryPrice`), :37;
  - src/ui/screens/action-words.ts:35-36 (quantity, instrument), :45 (side);
  - src/coordinators/daily-review/replay-strip.ts:15 (side).
  - Tests: replay-plan.test.ts:22, :30 (all four fields); tests/integration/d9ar/plan-comparison.test.ts:27 (all four fields).
  - Snapshots: `"entryPrice"` appears 44 times in 6 of the tests/fixtures/*/expected-views.json files.
- If it became the Planned Leg type: `quantity` stays unsigned only if the Planned Leg's planned quantity is unsigned (design 3.2 says unsigned; stored `PlannedLegInput.quantity` is signed, e.g. `'-2'`, and both `termsOf` :331 and `plannedContracts` derive.ts:753-756 take the magnitude today); `entryPrice` -> `intendedEntry` is a rename (Rational vs today's stored string) touching readout.props.ts:177, PlanBox.tsx:28, replay-series.ts:362, replay-plan.test.ts:22, :30, plan-comparison.test.ts:27 and the 44 snapshot keys; the Planned Leg adds id, role and fulfillment, which `compareSnapshot` accepts as added fields. `legWords`/`conditionClause`/`action-words`/`replay-strip` read only instrument, side and quantity, so they are unchanged if those names stay.

## Command log (verbatim, with output)

Commands ran as `cd <worktree> && <cmd>`. The first attempts with an unquoted `--include=*.ts` failed under zsh ("no matches found") and were re-run quoted.

### 1

```sh
ls src/domain/trade-analysis/ src/domain/ && wc -l src/domain/trade-analysis/*.ts src/domain/trade-summary*.ts
```

```
src/domain/:
calculation-result
daily-trade-review-prompts.ts
instrument
journal-debt
mark-slip
option-pricing
plan-exit
reason-rule.ts
session-policy
strategy
time
trade-analysis
trade-summary.ts
values

src/domain/trade-analysis/:
closed.test.ts
contract-status.test.ts
cutoff.test.ts
derive.ts
deviations.test.ts
entry.test.ts
estimate.ts
evaluate-conditions.test.ts
evaluate-option.test.ts
evaluate-status.test.ts
evaluate-trigger.test.ts
evaluate.test.ts
evaluate.ts
expiration-standing.test.ts
expiration-standing.ts
expiration.test.ts
findings.test.ts
index.ts
key-moments.test.ts
key-moments.ts
net-cost.test.ts
odds.test.ts
option-trade.ts
option.test.ts
outcomes.test.ts
payoff.test.ts
payoff.ts
plan-call.test.ts
plan-call.ts
plan-option.test.ts
plan.ts
reference-trade.ts
replay-crossings.test.ts
replay-estimates.test.ts
replay-estimates.ts
replay-plan.test.ts
replay-series.test.ts
replay-series.ts
replay.test.ts
sell.test.ts
shortfall.test.ts
trade-analysis.test.ts
     100 src/domain/trade-analysis/closed.test.ts
      57 src/domain/trade-analysis/contract-status.test.ts
      59 src/domain/trade-analysis/cutoff.test.ts
    1143 src/domain/trade-analysis/derive.ts
     271 src/domain/trade-analysis/deviations.test.ts
     153 src/domain/trade-analysis/entry.test.ts
      37 src/domain/trade-analysis/estimate.ts
     164 src/domain/trade-analysis/evaluate-conditions.test.ts
     276 src/domain/trade-analysis/evaluate-option.test.ts
      57 src/domain/trade-analysis/evaluate-status.test.ts
      59 src/domain/trade-analysis/evaluate-trigger.test.ts
     510 src/domain/trade-analysis/evaluate.test.ts
     613 src/domain/trade-analysis/evaluate.ts
      90 src/domain/trade-analysis/expiration-standing.test.ts
      59 src/domain/trade-analysis/expiration-standing.ts
     109 src/domain/trade-analysis/expiration.test.ts
      66 src/domain/trade-analysis/findings.test.ts
     100 src/domain/trade-analysis/index.ts
     108 src/domain/trade-analysis/key-moments.test.ts
      40 src/domain/trade-analysis/key-moments.ts
      40 src/domain/trade-analysis/net-cost.test.ts
      92 src/domain/trade-analysis/odds.test.ts
     309 src/domain/trade-analysis/option-trade.ts
      90 src/domain/trade-analysis/option.test.ts
     179 src/domain/trade-analysis/outcomes.test.ts
     178 src/domain/trade-analysis/payoff.test.ts
     209 src/domain/trade-analysis/payoff.ts
     111 src/domain/trade-analysis/plan-call.test.ts
      39 src/domain/trade-analysis/plan-call.ts
     298 src/domain/trade-analysis/plan-option.test.ts
     336 src/domain/trade-analysis/plan.ts
     146 src/domain/trade-analysis/reference-trade.ts
     137 src/domain/trade-analysis/replay-crossings.test.ts
     114 src/domain/trade-analysis/replay-estimates.test.ts
      81 src/domain/trade-analysis/replay-estimates.ts
     109 src/domain/trade-analysis/replay-plan.test.ts
     396 src/domain/trade-analysis/replay-series.test.ts
     467 src/domain/trade-analysis/replay-series.ts
     147 src/domain/trade-analysis/replay.test.ts
     122 src/domain/trade-analysis/sell.test.ts
     131 src/domain/trade-analysis/shortfall.test.ts
     207 src/domain/trade-analysis/trade-analysis.test.ts
      86 src/domain/trade-summary.ts
    8095 total
```

### 2

```sh
grep -n '^#' plan/D10-prefactor-design.md
```

```
1:# The D10 prefactor: design record
7:## 1. Settled before this session
18:## 2. Two possible mismatches on screen
20:### 2.1 The P&L card's "since" line
26:### 2.2 The Open list's Needs you order
32:## 3. Trade Analysis: what a Trade holds
34:### 3.1 Scope: which single-Leg shortcuts go
43:### 3.2 The shape: two linked lists
51:### 3.3 Where it lives: on `derive`'s result
55:### 3.4 Expirations follow the contracts, by lifecycle
61:### 3.5 Per Instrument, not a Trade-wide option flag
67:### 3.6 The views pass `derive`'s answer through
73:### 3.7 `derive` builds the Trade Summary
77:### 3.8 Tests that read a removed field (found 2026-12-03)
87:### 3.9 The lint rule
97:## 4. Trade Analysis: `evaluate` chooses its Instruments
99:### 4.1 One observation per required Instrument; no primary
105:### 4.2 The evaluation reports each Instrument's price and its source
111:## 5. Valuation: current figures with their source
120:### 5.1 Two named evaluations; Valuation does the choosing
130:### 5.2 The meter, built once
144:### 5.3 The Change, measured from one "before"
156:### 5.4 What the screens read (settled by sections 2.2, 4.2, 5.1, 5.2 and 5.3; no question needed)
164:## 6. Spec changes
177:## 7. Task order and levels
208:### 7.1 Replace, don't layer: each task removes what it replaces (the user, 2026-12-04, with Q23)
218:## 8. Inventory
222:### Leg reads
233:#### Reconciliation
258:#### Counts by what the read asks (non-owner rows, primary category)
272:#### Domain
282:#### Coordinators
307:#### Modules and app (owners)
317:#### UI
364:#### Other single-Leg assumptions (not reads of Plan Legs)
410:#### Reader, writer or owner
430:#### Shapes
460:### Frame choice
464:#### Reconciliation of the call count
479:#### Product paths
492:#### Call 1: `valueTrade` open path, `observationsOf` (value-trade.ts:63 to 82)
516:#### Call 2: `valueTrade` Closed path, `unreadObservations` (value-trade.ts:106 to 110, call at :122)
524:#### Call 3: `provisionalOf` (value-trade.ts:87 to 102, call at :98)
528:#### Call 4: `datedLineOf` (dated-line.ts:37 to 56; `datedLineFor` value-trade.ts:139 to 146)
534:#### Calls 5 and 6: Replay `evaluationOf` (replay-series.ts:458 to 467)
545:#### Where the rules disagree
559:#### `TradeEvaluationInput` (evaluate.ts:82 to 89)
570:#### Inside `evaluate` (evaluate.ts:271 to 613)
591:#### `TradeEvaluation` (evaluate.ts:154 to 219): which Instrument a figure used
608:#### Downstream in `trade-views.ts`
626:#### Replay's needs per session
633:#### `valueTrade` return type (value-trade.ts:30 to 51) and callers
```

### 3

```sh
cat -n src/domain/trade-analysis/index.ts
```

```
     1	export {
     2	  assessPlan,
     3	  headlineBasisOf,
     4	  measurementOf,
     5	  type ConditionBasis,
     6	  type ConditionInput,
     7	  type PlanAssessment,
     8	  type PlanAssessmentInput,
     9	  type PlanBaseline,
    10	  type PlanIssue,
    11	  type PlanInput,
    12	  type PlannedLegInput,
    13	} from './plan.ts';
    14	export {
    15	  expirationPayoff,
    16	  type Attainment,
    17	  type CurrentExposure,
    18	  type ExpirationPayoffInput,
    19	  type ExpirationPayoffs,
    20	  type ExpirationPayoffView,
    21	  type PayoffExtremum,
    22	  type PayoffLot,
    23	  type PayoffPlan,
    24	  type PayoffSegment,
    25	  type PayoffZero,
    26	} from './payoff.ts';
    27	export {
    28	  derive,
    29	  terminalPositionChangeOf,
    30	  type TerminalCandidate,
    31	  type CandidateBinding,
    32	  type ChangeEffect,
    33	  type CloseRequirement,
    34	  type DerivationResult,
    35	  type DerivedTradeReconciliation,
    36	  type DerivedTradeState,
    37	  type DeviationAction,
    38	  type DeviationFingerprint,
    39	  type DispositionMechanism,
    40	  type EntryFlag,
    41	  type EntryQuality,
    42	  type EntryQualityFigures,
    43	  type EntryResolution,
    44	  type ExcessFingerprint,
    45	  type ExecutionFact,
    46	  type ExpectedDeviation,
    47	  type ExpirationFact,
    48	  type IncoherentFact,
    49	  type IncoherentFacts,
    50	  type InstrumentPosition,
    51	  type IntegrityFinding,
    52	  type LegFulfillment,
    53	  type ObservationRequirement,
    54	  type OpenLot,
    55	  type PositionChangeFact,
    56	  type RecordedDeviation,
    57	  type RecordedDeviationVersion,
    58	  type ShortfallFingerprint,
    59	  type LifecycleAgreement,
    60	  type LifecycleState,
    61	  type LotMatch,
    62	  type LotMatchResult,
    63	  type TerminalDisposition,
    64	  type TradeAnalysisRecord,
    65	  type TradeDerivationInput,
    66	} from './derive.ts';
    67	export type { CalculationResult, NotApplicableReason, UnavailableReason } from '../calculation-result/index.ts';
    68	export {
    69	  replay,
    70	  type ReplayChange,
    71	  type ReplayInput,
    72	  type ReplayMark,
    73	  type ReplayResult,
    74	  type ReplaySessionInput,
    75	  type ReplayedSession,
    76	} from './replay-series.ts';
    77	export {
    78	  expirationStanding,
    79	  type ExpirationStandingFigures,
    80	  type ExpirationStandingInput,
    81	  type TradeResultAt,
    82	} from './expiration-standing.ts';
    83	export { keyMoments, type KeyMoment, type KeyMomentKind } from './key-moments.ts';
    84	export { headlineConditionsOf, planCall, type PlanCall, type PlanCallCondition } from './plan-call.ts';
    85	export {
    86	  evaluate,
    87	  type ExtremesWeight,
    88	  type RewardRiskOdds,
    89	  type AtEntryFigures,
    90	  type ConditionReading,
    91	  type ConditionStatus,
    92	  type ExpirationValueAtClose,
    93	  type Measure,
    94	  type SettlementItem,
    95	  type MarkEvidence,
    96	  type ObservationFrame,
    97	  type StaleContext,
    98	  type TradeEvaluation,
    99	  type TradeEvaluationInput,
   100	} from './evaluate.ts';
```

### 4

```sh
grep -nE "^export (type|interface|function|const)|^(type|interface) " src/domain/trade-analysis/derive.ts src/domain/trade-analysis/evaluate.ts src/domain/trade-analysis/replay-series.ts src/domain/trade-analysis/replay-estimates.ts src/domain/trade-analysis/plan.ts src/domain/trade-summary.ts
```

```
src/domain/trade-analysis/replay-estimates.ts:9:export interface EstimateSession {
src/domain/trade-analysis/replay-estimates.ts:24:export function volatilityOf(option: OptionInstrument, session: EstimateSession): Estimate {
src/domain/trade-analysis/replay-estimates.ts:33:export function stockShareEquivalent(shares: Rational): Estimate {
src/domain/trade-analysis/replay-estimates.ts:38:export function rateAndDays(session: EstimateSession): { readonly rate: number; readonly days: number } {
src/domain/trade-analysis/replay-estimates.ts:42:export function optionShareEquivalent(option: OptionInstrument, session: EstimateSession, contracts: Rational): Estimate {
src/domain/trade-analysis/replay-estimates.ts:52:export function markChangeSplit(option: OptionInstrument, earlier: readonly EstimateSession[], later: EstimateSession): EstimateSplit {
src/domain/trade-analysis/replay-series.ts:15:export interface ReplaySessionInput {
src/domain/trade-analysis/replay-series.ts:21:export interface ReplayInput {
src/domain/trade-analysis/replay-series.ts:28:export interface ReplayChange {
src/domain/trade-analysis/replay-series.ts:33:export interface ReplayMark {
src/domain/trade-analysis/replay-series.ts:42:export type ReplayFigures = {
src/domain/trade-analysis/replay-series.ts:66:export interface ReplayMarkerFill {
src/domain/trade-analysis/replay-series.ts:83:export interface ReplayMarker {
src/domain/trade-analysis/replay-series.ts:93:export interface ReplayPlan {
src/domain/trade-analysis/replay-series.ts:104:export type ReplayPriceOf = 'Underlying' | 'Option';
src/domain/trade-analysis/replay-series.ts:107:export interface ReplayPlanLeg {
src/domain/trade-analysis/replay-series.ts:116:export interface ReplayPlanCondition {
src/domain/trade-analysis/replay-series.ts:124:export interface ReplayPlanTerms {
src/domain/trade-analysis/replay-series.ts:131:export interface ReplayCrossingDate {
src/domain/trade-analysis/replay-series.ts:138:export interface ReplayCrossingDates {
src/domain/trade-analysis/replay-series.ts:144:export interface ReplayRoleCrossings extends ReplayCrossingDates {
src/domain/trade-analysis/replay-series.ts:148:export interface ReplayCrossings {
src/domain/trade-analysis/replay-series.ts:153:export interface ReplayedSession {
src/domain/trade-analysis/replay-series.ts:174:export type ReplayResult =
src/domain/trade-analysis/replay-series.ts:183:export function replay(input: ReplayInput): ReplayResult {
src/domain/trade-analysis/replay-series.ts:237:type Estimable = { readonly instrument: Instrument; readonly option?: { readonly contract: OptionInstrument; readonly sessions: readonly EstimateSession[] } };
src/domain/trade-analysis/replay-series.ts:279:interface CrossingState {
src/domain/trade-analysis/replay-series.ts:291:interface RoleCrossingState extends CrossingState {
src/domain/trade-analysis/evaluate.ts:11:export interface MarkEvidence {
src/domain/trade-analysis/evaluate.ts:19:export interface ObservationFrame {
src/domain/trade-analysis/evaluate.ts:31:export interface UncoveredObservation {
src/domain/trade-analysis/evaluate.ts:37:export interface StaleContext {
src/domain/trade-analysis/evaluate.ts:46:export interface Measure {
src/domain/trade-analysis/evaluate.ts:52:export interface ConditionReading {
src/domain/trade-analysis/evaluate.ts:67:export interface ConditionStatus {
src/domain/trade-analysis/evaluate.ts:82:export interface TradeEvaluationInput {
src/domain/trade-analysis/evaluate.ts:91:export interface AtEntryFigures {
src/domain/trade-analysis/evaluate.ts:103:export interface ExpirationValueAtClose {
src/domain/trade-analysis/evaluate.ts:108:export interface SettlementItem {
src/domain/trade-analysis/evaluate.ts:119:export interface TradeOutcomes {
src/domain/trade-analysis/evaluate.ts:127:export interface TradeStandingReading {
src/domain/trade-analysis/evaluate.ts:145:export interface RewardRiskOdds {
src/domain/trade-analysis/evaluate.ts:152:export type ExtremesWeight = 'Main' | 'Remote';
src/domain/trade-analysis/evaluate.ts:154:export interface TradeEvaluation {
src/domain/trade-analysis/evaluate.ts:232:export function oddsOf(risk: Rational, reward: Rational): RewardRiskOdds {
src/domain/trade-analysis/evaluate.ts:271:export function evaluate(input: TradeEvaluationInput): TradeEvaluation {
src/domain/trade-analysis/derive.ts:8:export type LifecycleState = 'Planned' | 'Open' | 'Closed' | 'Abandoned';
src/domain/trade-analysis/derive.ts:12:export interface ExecutionFact {
src/domain/trade-analysis/derive.ts:27:export interface ExpirationFact {
src/domain/trade-analysis/derive.ts:37:export interface PositionChangeFact {
src/domain/trade-analysis/derive.ts:47:export interface TradeAnalysisRecord {
src/domain/trade-analysis/derive.ts:80:export interface CandidateBinding {
src/domain/trade-analysis/derive.ts:85:export interface TradeDerivationInput {
src/domain/trade-analysis/derive.ts:98:export interface ObservationRequirement {
src/domain/trade-analysis/derive.ts:106:export type ContractStatus = 'Live' | 'DueToday' | 'PastExpiration';
src/domain/trade-analysis/derive.ts:107:export interface ContractStatusEntry {
src/domain/trade-analysis/derive.ts:113:export type LifecycleAgreement =
src/domain/trade-analysis/derive.ts:118:export interface OpenLot {
src/domain/trade-analysis/derive.ts:127:export interface LotMatch {
src/domain/trade-analysis/derive.ts:136:export interface LotMatchResult {
src/domain/trade-analysis/derive.ts:149:export interface DispositionMechanism {
src/domain/trade-analysis/derive.ts:154:export type TerminalDisposition = CalculationResult<readonly DispositionMechanism[], never, Extract<NotApplicableReason, { reason: 'NotClosed' }>>;
src/domain/trade-analysis/derive.ts:157:export interface OptionDispositionTiming {
src/domain/trade-analysis/derive.ts:163:export type OptionDispositionTimingResult = CalculationResult<
src/domain/trade-analysis/derive.ts:170:export interface InstrumentPosition {
src/domain/trade-analysis/derive.ts:177:export type EntryResolution = { readonly kind: 'Unresolved' } | { readonly kind: 'Resolved'; readonly positionChangeId: string };
src/domain/trade-analysis/derive.ts:180:export interface EntryQualityFigures {
src/domain/trade-analysis/derive.ts:195:export type EntryFlag = 'EntryAtOrBeyondStop' | 'EntryAtOrBeyondTarget';
src/domain/trade-analysis/derive.ts:197:export type EntryQuality = CalculationResult<EntryQualityFigures, never, Extract<NotApplicableReason, { reason: 'EntryNotResolved' }>>;
src/domain/trade-analysis/derive.ts:200:export interface LegFulfillment {
src/domain/trade-analysis/derive.ts:209:export interface ExcessFingerprint {
src/domain/trade-analysis/derive.ts:218:export interface ShortfallFingerprint {
src/domain/trade-analysis/derive.ts:225:export type DeviationFingerprint = ExcessFingerprint | ShortfallFingerprint;
src/domain/trade-analysis/derive.ts:228:export type ExpectedDeviation =
src/domain/trade-analysis/derive.ts:252:export type IntegrityFinding =
src/domain/trade-analysis/derive.ts:273:export type RecordedDeviationVersion = (
src/domain/trade-analysis/derive.ts:296:export interface RecordedDeviation {
src/domain/trade-analysis/derive.ts:302:export type DeviationAction =
src/domain/trade-analysis/derive.ts:322:export type CloseRequirement = 'TerminalWithAgency' | 'TerminalWithoutAgency' | 'NotTerminal';
src/domain/trade-analysis/derive.ts:325:export type DerivedTradeReconciliation = ReconciliationBase &
src/domain/trade-analysis/derive.ts:335:interface ReconciliationBase {
src/domain/trade-analysis/derive.ts:350:export type ChangeEffect =
src/domain/trade-analysis/derive.ts:363:export interface DerivedTradeState {
src/domain/trade-analysis/derive.ts:416:export type { ExecutionDescription, ExpirationDescription, IncoherentFact };
src/domain/trade-analysis/derive.ts:426:export interface IncoherentFacts {
src/domain/trade-analysis/derive.ts:431:export type DerivationResult = DerivedTradeState | IncoherentFacts;
src/domain/trade-analysis/derive.ts:476:type Step =
src/domain/trade-analysis/derive.ts:480:type Disposal = Pick<ExecutionFact, 'factId' | 'economicTime' | 'quantity' | 'price' | 'fee' | 'instrument'>;
src/domain/trade-analysis/derive.ts:484:type Opens = (e: ExecutionFact) => boolean;
src/domain/trade-analysis/derive.ts:640:interface Disposed {
src/domain/trade-analysis/derive.ts:665:export function contractStatusesOf(positions: readonly InstrumentPosition[], valuationDate: string): ContractStatusEntry[] {
src/domain/trade-analysis/derive.ts:697:type Ordered = Pick<ExecutionFact, 'economicTime' | 'recordedSequence'>;
src/domain/trade-analysis/derive.ts:704:export interface TerminalCandidate {
src/domain/trade-analysis/derive.ts:714:export function terminalPositionChangeOf<C extends TerminalCandidate>(changes: readonly C[]): C | undefined {
src/domain/trade-analysis/derive.ts:1056:export function derive(input: TradeDerivationInput): DerivationResult {
src/domain/trade-summary.ts:7:export type TradeSummary =
src/domain/trade-summary.ts:24:export function optionSummary(instrument: OptionInstrument, direction: 'Long' | 'Short', contracts: Rational): TradeSummary {
src/domain/trade-summary.ts:37:export function plannedLongStockSummary(
src/domain/trade-summary.ts:52:export function plannedTradeSummary(
src/domain/trade-summary.ts:62:export function closedLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
src/domain/trade-summary.ts:72:export function openTradeSummary(instrument: Instrument, derived: DerivedTradeState): TradeSummary | undefined {
src/domain/trade-summary.ts:80:export function openLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
src/domain/trade-analysis/plan.ts:9:export interface PlannedLegInput {
src/domain/trade-analysis/plan.ts:18:export type ConditionInput = { readonly kind: 'UnderlyingPrice' | 'StructureValue'; readonly price: string };
src/domain/trade-analysis/plan.ts:20:export interface PlanInput {
src/domain/trade-analysis/plan.ts:29:export interface PlanAssessmentInput {
src/domain/trade-analysis/plan.ts:36:export interface ConditionBasis {
src/domain/trade-analysis/plan.ts:47:export function measurementOf(basis: ConditionBasis): Rational {
src/domain/trade-analysis/plan.ts:53:export interface PlanBaseline {
src/domain/trade-analysis/plan.ts:62:export interface PlanIssue {
src/domain/trade-analysis/plan.ts:92:export type PlanAssessment =
src/domain/trade-analysis/plan.ts:138:export function headlineBasisOf(basis: readonly ConditionBasis[]): ConditionBasis {
src/domain/trade-analysis/plan.ts:145:export function measurementAheadOf(basis: readonly ConditionBasis[], fill: Rational, role: 'Stop' | 'Target', direction: 1 | -1): Rational {
src/domain/trade-analysis/plan.ts:226:export function assessPlan(input: PlanAssessmentInput): PlanAssessment {
src/domain/trade-analysis/plan.ts:327:export function frozenBaseline(plan: PlanInput): PlanBaseline {
```

### 5

```sh
grep -nE "positions|contractStatuses|legFulfillment|observationRequirements" src/domain/trade-analysis/derive.ts
```

```
371:  readonly positions: readonly InstrumentPosition[];
389:  readonly observationRequirements: readonly ObservationRequirement[];
393:  readonly contractStatuses: readonly ContractStatusEntry[];
405:  readonly legFulfillment: readonly LegFulfillment[];
524:function netCostOf(positions: readonly InstrumentPosition[]): DerivedTradeState['netCost'] {
525:  const lots = positions.flatMap((p) => {
540:  positions: InstrumentPosition[];
592:  if (steps.length === 0) return { positions: [], lotMatches, lotMatchResults };
596:    positions: [
608:function lifecycleOf(facts: readonly ExecutionFact[], positions: readonly InstrumentPosition[]): LifecycleState {
610:  return positions.some((p) => p.quantity.compare(Rational.of(0n)) !== 0) ? 'Open' : 'Closed';
652:function optionDispositionTimingOf(lifecycle: LifecycleState, positions: readonly InstrumentPosition[], disposed: Disposed): OptionDispositionTimingResult {
654:  if (positions[0]?.instrument.kind !== 'Option') return { kind: 'NotApplicable', reason: 'NoOptionExpirationAnchor' };
665:export function contractStatusesOf(positions: readonly InstrumentPosition[], valuationDate: string): ContractStatusEntry[] {
666:  return positions.flatMap((p) => {
677:function observationRequirementsOf(
678:  positions: readonly InstrumentPosition[],
686:  return positions
819:function legFulfillmentOf(
1075:  const { positions, lotMatches, lotMatchResults } = replayOf(steps, opens);
1081:  const expectedLifecycle: LifecycleState = lifecycleOf(facts, positions);
1085:  const contractStatuses = input.valuationDate === undefined ? [] : contractStatusesOf(positions, input.valuationDate);
1103:    positions,
1110:    optionDispositionTiming: optionDispositionTimingOf(expectedLifecycle, positions, disposed),
1113:    observationRequirements: input.valuationDate === undefined ? [] : observationRequirementsOf(positions, facts, input.valuationDate, contractStatuses),
1115:    contractStatuses,
1120:    netCost: netCostOf(positions),
1125:    legFulfillment: legFulfillmentOf(record.plan, facts, deviations, opens),
```

### 6

```sh
sed -n '360,432p' src/domain/trade-analysis/derive.ts | nl -ba -v 360
```

```
   360	      readonly to: Rational | null;
   361	    };
   362	
   363	export interface DerivedTradeState {
   364	  readonly kind: 'Derived';
   365	  readonly tradeId: string;
   366	  readonly factRevision: number;
   367	  readonly expectedLifecycle: LifecycleState;
   368	  readonly agreement: LifecycleAgreement;
   369	  // Effective Executions in Fact Order, each with its Position Change.
   370	  readonly facts: readonly (ExecutionFact & { readonly positionChangeId: string })[];
   371	  readonly positions: readonly InstrumentPosition[];
   372	  // Expected FIFO Lot Matches in disposing Fact Order, oldest Lot first within one Execution (A79).
   373	  readonly lotMatches: readonly LotMatch[];
   374	  // One result per Lot Match, in the same order, keyed by the match's identity (A78, A80, A81).
   375	  readonly lotMatchResults: readonly LotMatchResult[];
   376	  // The sum of the realized amounts of the Lot Matches among the effective facts, so at the cutoff
   377	  // when one is given (A81).
   378	  readonly realizedToDate: Rational;
   379	  // The Economic Time of the first effective opening Execution; null while the Trade is Planned.
   380	  readonly exposureStart: Instant | null;
   381	  // The terminal Position Change's Economic Time; null unless the expected lifecycle is Closed (A87).
   382	  readonly terminalTime: Instant | null;
   383	  // How the exposure ended; NotApplicable(NotClosed) unless the expected lifecycle is Closed (A84).
   384	  readonly terminalDisposition: TerminalDisposition;
   385	  // NotApplicable(NotClosed) unless Closed; NotApplicable(NoOptionExpirationAnchor) for a stock-only Trade (A108).
   386	  readonly optionDispositionTiming: OptionDispositionTimingResult;
   387	  // Net realized P&L over 1R; NotApplicable(NotClosed) unless the expected lifecycle is Closed (A81).
   388	  readonly realizedR: CalculationResult<Rational, never, Extract<NotApplicableReason, { reason: 'NotClosed' }>>;  // One per Instrument with remaining quantity; none for a Planned Trade.
   389	  readonly observationRequirements: readonly ObservationRequirement[];
   390	  // The date the statuses and requirements are for; absent when derive had none (A192).
   391	  readonly valuationDate?: string;
   392	  // One per option position with remaining quantity at the valuation date (P81); none without a date.
   393	  readonly contractStatuses: readonly ContractStatusEntry[];
   394	  // Actual fees, each Execution's counted once: the opening Executions' alone, and every Execution's
   395	  // (A80). Neither is ever subtracted from realized P&L again.
   396	  readonly fees: { readonly incurredOpening: Rational; readonly incurred: Rational };
   397	  // Signed cost of the remaining open exposure: quantity x price over the Open Lots plus their unconsumed
   398	  // opening fees (D4's C + F). Stock only until options add a multiplier.
   399	  readonly netCost: CalculationResult<Rational, never, Extract<NotApplicableReason, { reason: 'NoRemainingPosition' }>>;
   400	  readonly baseline: PlanBaseline;
   401	  // A268: from the Plan, fixed for the Trade's life: Main when it holds a short option leg, else Remote.
   402	  readonly extremes: 'Main' | 'Remote';
   403	  readonly entryResolution: EntryResolution;
   404	  readonly entryQuality: EntryQuality;
   405	  readonly legFulfillment: readonly LegFulfillment[];
   406	  readonly deviations: readonly ExpectedDeviation[];
   407	  readonly findings: readonly IntegrityFinding[];
   408	  // Present when a candidate binding was supplied.
   409	  readonly reconciliation?: DerivedTradeReconciliation;
   410	}
   411	
   412	// Facts that cannot be replayed are a typed rejection naming each fact, never a number.
   413	// Each finding describes itself (P69). An Execution's quantity is the recorded decimal text, since a
   414	// nonpositive one is itself a finding; Economic Time is the fact's Instant.
   415	// The types live in calculation-result, since an Unavailable result carries them; re-exported here.
   416	export type { ExecutionDescription, ExpirationDescription, IncoherentFact };
   417	
   418	function described(e: ExecutionFact): ExecutionDescription {
   419	  return { factId: e.factId, kind: 'Execution', instrument: { ...e.instrument }, economicTime: e.economicTime, side: e.action, quantity: e.quantity };
   420	}
   421	
   422	function describedExpiration(s: ExpirationFact): ExpirationDescription {
   423	  return { factId: s.factId, kind: 'Expiration', instrument: { ...s.instrument }, economicTime: s.economicTime, quantity: s.quantity };
   424	}
   425	
   426	export interface IncoherentFacts {
   427	  readonly kind: 'IncoherentFacts';
   428	  readonly findings: readonly IncoherentFact[];
   429	}
   430	
   431	export type DerivationResult = DerivedTradeState | IncoherentFacts;
   432
```

### 7

```sh
sed -n '520,700p' src/domain/trade-analysis/derive.ts | nl -ba -v 520
```

```
   520	  if (!parsed.ok) throw new Error(`Invalid stored decimal: ${text}`);
   521	  return parsed.value;
   522	}
   523	
   524	function netCostOf(positions: readonly InstrumentPosition[]): DerivedTradeState['netCost'] {
   525	  const lots = positions.flatMap((p) => {
   526	    const multiplier = Rational.of(BigInt(multiplierOf(p.instrument)));
   527	    return p.openLots.map((lot) => ({ lot, multiplier }));
   528	  });
   529	  if (lots.length === 0) return { kind: 'NotApplicable', reason: 'NoRemainingPosition' };
   530	  const total = lots.reduce((sum, { lot: l, multiplier }) => sum.add(l.quantity.mul(l.price).mul(multiplier)).add(l.unconsumedOpeningFee), Rational.of(0n));
   531	  return { kind: 'Value', value: total };
   532	}
   533	
   534	// Replays the facts in Fact Order. Each opening Execution creates one Open Lot holding its whole fee
   535	// (D2 A22), signed negative for a short role; each closing one consumes the oldest Lots first (A79,
   536	// A104), one Lot Match per Lot it touches. An Expiration disposes the Lots the same way at price 0 with no
   537	// fee (A106), so a long Lot realizes -q x 100 x basis less its opening fee and a short Lot the reverse sign.
   538	// Nothing is stored (P23).
   539	function replayOf(steps: readonly Step[], opens: Opens): {
   540	  positions: InstrumentPosition[];
   541	  lotMatches: LotMatch[];
   542	  lotMatchResults: LotMatchResult[];
   543	} {
   544	  const lots: OpenLot[] = [];
   545	  const originals = new Map<string, { quantity: Rational; price: Rational; fee: Rational; direction: 1 | -1 }>();
   546	  const lotMatches: LotMatch[] = [];
   547	  const lotMatchResults: LotMatchResult[] = [];
   548	  for (const step of steps) {
   549	    const e: Disposal = step.kind === 'Execution' ? step.fact : { ...step.fact, price: '0', fee: '0' };
   550	    if (step.kind === 'Execution' && opens(step.fact)) {
   551	      const lot = { quantity: decimal(e.quantity), price: decimal(e.price), fee: decimal(e.fee), direction: step.fact.action === 'Buy' ? (1 as const) : (-1 as const) };
   552	      originals.set(e.factId, lot);
   553	      lots.push({ openingExecutionId: e.factId, quantity: lot.quantity, price: lot.price, unconsumedOpeningFee: lot.fee });
   554	      continue;
   555	    }
   556	    const sold = decimal(e.quantity);
   557	    const multiplier = Rational.of(BigInt(multiplierOf(e.instrument)));
   558	    let remaining = sold;
   559	    while (remaining.compare(Rational.of(0n)) > 0 && lots.length > 0) {
   560	      const lot = lots[0]!;
   561	      const matched = lot.quantity.compare(remaining) < 0 ? lot.quantity : remaining;
   562	      const original = originals.get(lot.openingExecutionId)!;
   563	      // A Lot's opening fee is allocated in proportion to matched quantity over its original quantity (A80).
   564	      const allocatedOpeningFee = original.fee.mul(matched).div(original.quantity);
   565	      lotMatches.push({ openingExecutionId: lot.openingExecutionId, disposingExecutionId: e.factId, quantity: matched, policy: 'FIFO' });
   566	      // A Sell's fee is allocated across its Lot Matches in proportion to matched quantity (A80).
   567	      const allocatedDisposalFee = decimal(e.fee).mul(matched).div(sold);
   568	      lotMatchResults.push({
   569	        openingExecutionId: lot.openingExecutionId,
   570	        disposingExecutionId: e.factId,
   571	        policy: 'FIFO',
   572	        disposedAt: e.economicTime,
   573	        allocatedOpeningFee: value(allocatedOpeningFee),
   574	        allocatedDisposalFee: value(allocatedDisposalFee),
   575	        // q x multiplier x (sell price - buy price) less both allocated fees (A80); a short Lot's
   576	        // direction reverses the price difference (A104).
   577	        realized: value(
   578	          matched
   579	            .mul(multiplier)
   580	            .mul(decimal(e.price).sub(original.price))
   581	            .mul(Rational.of(BigInt(original.direction)))
   582	            .sub(allocatedOpeningFee)
   583	            .sub(allocatedDisposalFee),
   584	        ),
   585	      });
   586	      remaining = remaining.sub(matched);
   587	      const left = { ...lot, unconsumedOpeningFee: lot.unconsumedOpeningFee.sub(allocatedOpeningFee) };
   588	      if (lot.quantity.compare(matched) === 0) lots.shift();
   589	      else lots[0] = { ...left, quantity: lot.quantity.sub(matched) };
   590	    }
   591	  }
   592	  if (steps.length === 0) return { positions: [], lotMatches, lotMatchResults };
   593	  // A short Lot reads back signed negative, so the Position's quantity is signed too.
   594	  const signed = lots.map((l) => ({ ...l, quantity: l.quantity.mul(Rational.of(BigInt(originals.get(l.openingExecutionId)!.direction))) }));
   595	  return {
   596	    positions: [
   597	      {
   598	        instrument: steps[0]!.fact.instrument,
   599	        quantity: signed.reduce((sum, l) => sum.add(l.quantity), Rational.of(0n)),
   600	        openLots: signed,
   601	      },
   602	    ],
   603	    lotMatches,
   604	    lotMatchResults,
   605	  };
   606	}
   607	
   608	function lifecycleOf(facts: readonly ExecutionFact[], positions: readonly InstrumentPosition[]): LifecycleState {
   609	  if (facts.length === 0) return 'Planned';
   610	  return positions.some((p) => p.quantity.compare(Rational.of(0n)) !== 0) ? 'Open' : 'Closed';
   611	}
   612	
   613	// Whether the candidate's new (latest-recorded) Position Change closes the Trade. Every
   614	// Execution, Buy or Sell, carries trader agency (A77); an Expiration carries none (A107).
   615	function closeRequirementOf(
   616	  record: TradeAnalysisRecord,
   617	  steps: readonly Step[],
   618	  closed: boolean,
   619	): CloseRequirement {
   620	  if (!closed) return 'NotTerminal';
   621	  const newest = record.positionChanges.reduce((a, b) => (b.recordedSequence > a.recordedSequence ? b : a));
   622	  // Decision 96: the commit that makes the Trade Closed is the closing one, even when it is dated
   623	  // before the last fill. An Expiration is always the last fact, so it is never the earlier-dated one.
   624	  return steps.some((s) => s.positionChangeId === newest.factId && s.kind === 'Expiration') ? 'TerminalWithoutAgency' : 'TerminalWithAgency';
   625	}
   626	
   627	// How a Closed Trade's exposure ended (A84, ADR 0003): derived from the disposing facts, never
   628	// stored. Each mechanism that disposed a quantity is listed with it: Executions, then Expiration (A108).
   629	function terminalDispositionOf(lifecycle: LifecycleState, disposed: Disposed): TerminalDisposition {
   630	  if (lifecycle !== 'Closed') return { kind: 'NotApplicable', reason: 'NotClosed' };
   631	  const zero = Rational.of(0n);
   632	  const mechanisms: DispositionMechanism[] = [
   633	    { mechanism: 'Executions', quantity: disposed.byExecutions },
   634	    { mechanism: 'Expiration', quantity: disposed.bySettlement },
   635	  ];
   636	  return { kind: 'Value', value: mechanisms.filter((m) => m.quantity.compare(zero) > 0) };
   637	}
   638	
   639	// The quantities Lot Matches disposed by Executions and by settlement (a Lot Match whose disposing fact is an Expiration).
   640	interface Disposed {
   641	  readonly byExecutions: Rational;
   642	  readonly bySettlement: Rational;
   643	}
   644	function disposedOf(lotMatches: readonly LotMatch[], steps: readonly Step[]): Disposed {
   645	  const settlements = new Set(steps.filter((s) => s.kind === 'Expiration').map((s) => s.fact.factId));
   646	  const sum = (settled: boolean) =>
   647	    lotMatches.filter((m) => settlements.has(m.disposingExecutionId) === settled).reduce((total, m) => total.add(m.quantity), Rational.of(0n));
   648	  return { byExecutions: sum(false), bySettlement: sum(true) };
   649	}
   650	
   651	// A108: for a Closed option Trade, the opened contracts' disposal by Executions and by settlement.
   652	function optionDispositionTimingOf(lifecycle: LifecycleState, positions: readonly InstrumentPosition[], disposed: Disposed): OptionDispositionTimingResult {
   653	  if (lifecycle !== 'Closed') return { kind: 'NotApplicable', reason: 'NotClosed' };
   654	  if (positions[0]?.instrument.kind !== 'Option') return { kind: 'NotApplicable', reason: 'NoOptionExpirationAnchor' };
   655	  const zero = Rational.of(0n);
   656	  const timing =
   657	    disposed.bySettlement.compare(zero) === 0
   658	      ? 'FullyDisposedPreExpiration'
   659	      : disposed.byExecutions.compare(zero) === 0
   660	        ? 'FullyHeldToExpirationSettlement'
   661	        : 'Mixed';
   662	  return { kind: 'Value', value: { timing, disposedByExecutions: disposed.byExecutions, disposedBySettlement: disposed.bySettlement } };
   663	}
   664	
   665	export function contractStatusesOf(positions: readonly InstrumentPosition[], valuationDate: string): ContractStatusEntry[] {
   666	  return positions.flatMap((p) => {
   667	    if (p.instrument.kind !== 'Option' || p.quantity.compare(Rational.of(0n)) === 0) return [];
   668	    const status: ContractStatus = expiredOn(p.instrument, valuationDate)
   669	      ? 'PastExpiration'
   670	      : settlementDueOn(p.instrument, valuationDate)
   671	        ? 'DueToday'
   672	        : 'Live';
   673	    return [{ instrument: p.instrument, status }];
   674	  });
   675	}
   676	
   677	function observationRequirementsOf(
   678	  positions: readonly InstrumentPosition[],
   679	  facts: readonly ExecutionFact[],
   680	  valuationDate: string,
   681	  statuses: readonly ContractStatusEntry[],
   682	): ObservationRequirement[] {
   683	  // An option needs the contract's Mark and its Underlying's (A110) while Live or DueToday.
   684	  // Once PastExpiration a contract needs no Mark and neither does its Underlying: it is Settlement Due (P25).
   685	  const pastExpiration = new Set(statuses.filter((s) => s.status === 'PastExpiration').map((s) => instrumentKey(s.instrument)));
   686	  return positions
   687	    .filter((p) => p.quantity.compare(Rational.of(0n)) !== 0)
   688	    .filter((p) => !pastExpiration.has(instrumentKey(p.instrument)))
   689	    .flatMap((p) => {
   690	      const earliestRelevance = facts.find((e) => e.instrument.symbol === p.instrument.symbol)!.economicTime;
   691	      const underlying: StockInstrument[] = p.instrument.kind === 'Option' ? [{ kind: 'Stock', symbol: p.instrument.symbol }] : [];
   692	      return [p.instrument, ...underlying].map((instrument) => ({ instrument, valuationDate, earliestRelevance }));
   693	    });
   694	}
   695	
   696	// FactOrder: Economic Time, then the stable Recorded Sequence for ties.
   697	type Ordered = Pick<ExecutionFact, 'economicTime' | 'recordedSequence'>;
   698	function factOrder(a: Ordered, b: Ordered): number {
   699	  return Temporal.Instant.compare(a.economicTime, b.economicTime) || a.recordedSequence - b.recordedSequence;
   700	}
```

### 8

```sh
sed -n '815,850p' src/domain/trade-analysis/derive.ts | nl -ba -v 815
```

```
   815	    },
   816	  };
   817	}
   818	
   819	function legFulfillmentOf(
   820	  plan: TradeAnalysisRecord['plan'],
   821	  facts: readonly ExecutionFact[],
   822	  deviations: readonly ExpectedDeviation[],
   823	  opens: Opens,
   824	): LegFulfillment[] {
   825	  return plan.legs.map((leg) => {
   826	    const entered = total(
   827	      facts.filter((e) => opens(e) && e.intent.plannedLegId === leg.factId),
   828	      (e) => decimal(e.quantity),
   829	    );
   830	    // Any active Entry Size occurrence on the leg is a Deviation (A25).
   831	    const fulfillment: LegFulfillment['fulfillment'] = deviations.some((d) => d.fingerprint.plannedLegId === leg.factId)
   832	      ? 'FilledWithDeviation'
   833	      : entered.compare(Rational.of(0n)) === 0
   834	        ? 'Unfilled'
   835	        : entered.compare(plannedContracts(leg)) < 0
   836	          ? 'PartiallyFilled'
   837	          : 'FilledAsPlanned';
   838	    return { plannedLegId: leg.factId, fulfillment };
   839	  });
   840	}
   841	
   842	// Entry Size excess (P4): one occurrence per Position Change that raises a Planned Leg's open
   843	// quantity above its planned quantity, carrying the quantity it added above plan.
   844	function deviationsOf(record: TradeAnalysisRecord, opens: Opens): ExpectedDeviation[] {
   845	  return record.plan.legs.flatMap((leg) => {
   846	    const planned = plannedContracts(leg);
   847	    let entered = Rational.of(0n);
   848	    return [...record.positionChanges].sort(factOrder).flatMap((pc): ExpectedDeviation[] => {
   849	      const before = entered;
   850	      for (const e of pc.executions) if (opens(e) && e.intent.plannedLegId === leg.factId) entered = entered.add(decimal(e.quantity));
```

### 9

```sh
sed -n '1056,1143p' src/domain/trade-analysis/derive.ts | nl -ba -v 1056
```

```
  1056	export function derive(input: TradeDerivationInput): DerivationResult {
  1057	  const record = atCutoff(input.record, input.cutoff);
  1058	  const findings = incoherence(record);
  1059	  if (findings.length > 0) return { kind: 'IncoherentFacts', findings };
  1060	  const facts = record.positionChanges
  1061	    // Nested values are copied so the inert output never aliases the caller's input.
  1062	    .flatMap((pc) =>
  1063	      pc.executions.map((e) => ({ ...e, instrument: { ...e.instrument }, intent: { ...e.intent }, positionChangeId: pc.factId })),
  1064	    )
  1065	    .sort(factOrder);
  1066	  const steps: Step[] = [
  1067	    ...facts.map((fact): Step => ({ kind: 'Execution', fact, positionChangeId: fact.positionChangeId })),
  1068	    ...record.positionChanges.flatMap((pc) =>
  1069	      (pc.settlements ?? []).map((fact): Step => ({ kind: 'Expiration', fact: { ...fact, instrument: { ...fact.instrument } }, positionChangeId: pc.factId })),
  1070	    ),
  1071	  ].sort((a, b) => factOrder(a.fact, b.fact));
  1072	  const opens = opensOf(record.plan.legs);
  1073	  const pathFindings = positionPathFindings(steps, opens);
  1074	  if (pathFindings.length > 0) return { kind: 'IncoherentFacts', findings: pathFindings };
  1075	  const { positions, lotMatches, lotMatchResults } = replayOf(steps, opens);
  1076	  const disposed = disposedOf(lotMatches, steps);
  1077	  const entry = entryWindowOf(record, opens);
  1078	  const baseline = frozenBaseline(record.plan);
  1079	  // Nonzero exposure makes the Trade Open; exposure that existed and is gone makes it Closed (the
  1080	  // path checks make that flat point the last fact); no effective fact leaves it Planned.
  1081	  const expectedLifecycle: LifecycleState = lifecycleOf(facts, positions);
  1082	  const closed = expectedLifecycle === 'Closed';
  1083	  const realizedToDate = lotMatchResults.reduce((sum, r) => (r.realized.kind === 'Value' ? sum.add(r.realized.value) : sum), Rational.of(0n));
  1084	  const deviations = [...deviationsOf(record, opens), ...shortfallsOf(record, entry)];
  1085	  const contractStatuses = input.valuationDate === undefined ? [] : contractStatusesOf(positions, input.valuationDate);
  1086	  const before = input.candidate && derive({ record: input.candidate.before, ...(input.cutoff && { cutoff: input.cutoff }) });
  1087	  if (before?.kind === 'IncoherentFacts') return before;
  1088	  const agreement: LifecycleAgreement =
  1089	    record.storedLifecycle === expectedLifecycle
  1090	      ? { kind: 'Agrees' }
  1091	      : {
  1092	          kind: 'LifecycleDisagreement',
  1093	          stored: record.storedLifecycle,
  1094	          expected: expectedLifecycle,
  1095	        };
  1096	  return {
  1097	    kind: 'Derived',
  1098	    tradeId: record.tradeId,
  1099	    factRevision: record.factRevision,
  1100	    expectedLifecycle,
  1101	    agreement,
  1102	    facts,
  1103	    positions,
  1104	    lotMatches,
  1105	    lotMatchResults,
  1106	    realizedToDate,
  1107	    exposureStart: facts[0]?.economicTime ?? null,
  1108	    terminalTime: closed ? terminalPositionChangeOf(record.positionChanges)!.economicTime : null,
  1109	    terminalDisposition: terminalDispositionOf(expectedLifecycle, disposed),
  1110	    optionDispositionTiming: optionDispositionTimingOf(expectedLifecycle, positions, disposed),
  1111	    // Every D6 Trade has a positive 1R, so the quotient is always a Value.
  1112	    realizedR: closed ? value(realizedToDate.div(baseline.oneR)) : { kind: 'NotApplicable', reason: 'NotClosed' },
  1113	    observationRequirements: input.valuationDate === undefined ? [] : observationRequirementsOf(positions, facts, input.valuationDate, contractStatuses),
  1114	    ...(input.valuationDate !== undefined && { valuationDate: input.valuationDate }),
  1115	    contractStatuses,
  1116	    fees: {
  1117	      incurredOpening: facts.filter(opens).reduce((sum, e) => sum.add(decimal(e.fee)), Rational.of(0n)),
  1118	      incurred: facts.reduce((sum, e) => sum.add(decimal(e.fee)), Rational.of(0n)),
  1119	    },
  1120	    netCost: netCostOf(positions),
  1121	    baseline,
  1122	    extremes: record.plan.legs.some((l) => l.instrument.kind === 'Option' && l.side === 'Short') ? 'Main' : 'Remote',
  1123	    entryResolution: entry.resolution,
  1124	    entryQuality: entryQualityOf(entry.resolution, entry.window, record.plan, baseline),
  1125	    legFulfillment: legFulfillmentOf(record.plan, facts, deviations, opens),
  1126	    deviations,
  1127	    findings: [...(agreement.kind === 'Agrees' ? [] : [agreement]), ...deviationFindings(deviations, record.recordedDeviations ?? [])],
  1128	    ...(input.candidate &&
  1129	      before && {
  1130	        reconciliation: {
  1131	          candidateDigest: input.candidate.digest,
  1132	          ...(expectedLifecycle === 'Closed'
  1133	            ? { expectedLifecycle, terminalPositionChangeId: terminalPositionChangeOf(record.positionChanges)!.factId }
  1134	            : { expectedLifecycle, terminalPositionChangeId: null }),
  1135	          exposureStart: facts[0]?.economicTime ?? null,
  1136	          closeRequirement: closeRequirementOf(record, steps, closed),
  1137	          deviationActions: deviationActions(deviations, input.candidate.before.recordedDeviations ?? []),
  1138	          repairs: before.findings,
  1139	          effects: changeEffects(before, expectedLifecycle, deviations),
  1140	        },
  1141	      }),
  1142	  };
  1143	}
```

### 10

```sh
sed -n '1,100p' src/domain/trade-analysis/evaluate.ts | nl -ba -v 1
```

```
     1	import { Temporal } from 'temporal-polyfill';
     2	import { instrumentKey, multiplierOf, type Instrument, type OptionInstrument } from '../instrument/index.ts';
     3	import type { Instant } from '../time/index.ts';
     4	import { parseDecimal, Rational } from '../values/index.ts';
     5	import type { CalculationResult } from '../calculation-result/index.ts';
     6	import { type ContractStatus, type DerivedTradeState, type EntryQuality, type OpenLot } from './derive.ts';
     7	import { currentExpirationView, expirationValueAt } from './payoff.ts';
     8	import { headlineBasisOf, measurementAheadOf, measurementOf, type ConditionBasis, type PlanBaseline } from './plan.ts';
     9	
    10	// The exact Mark revision a figure was valued with.
    11	export interface MarkEvidence {
    12	  readonly revisionId: string;
    13	  readonly revisionNumber: number;
    14	  readonly price: string;
    15	}
    16	
    17	// Structurally mirrors Market Data's MarkFrame: Trade Analysis never imports Market Data, and
    18	// composition maps frames into this evidence.
    19	export interface ObservationFrame {
    20	  readonly instrument: Instrument;
    21	  readonly tradingDate: string;
    22	  readonly closeInstant: Instant;
    23	  readonly resolution:
    24	    | { readonly kind: 'Available'; readonly mark: MarkEvidence }
    25	    | { readonly kind: 'Missing'; readonly stale?: StaleContext }
    26	    | { readonly kind: 'AcknowledgedUnavailable'; readonly stale?: StaleContext };
    27	}
    28	
    29	// The as-of date lies outside session-policy coverage, so there is no Expected Mark Date or frame:
    30	// Trade Analysis learns only the date and that nothing can be valued.
    31	export interface UncoveredObservation {
    32	  readonly instrument: ObservationFrame['instrument'];
    33	  readonly date: string;
    34	}
    35	
    36	// The latest earlier Mark, disclosed as context and never used in a current figure.
    37	export interface StaleContext {
    38	  readonly tradingDate: string;
    39	  readonly price: string;
    40	  readonly revisionId: string;
    41	  readonly revisionNumber: number;
    42	  readonly closeInstant: Instant;
    43	}
    44	
    45	// A dollar amount with its Plan-R conversion.
    46	export interface Measure {
    47	  readonly dollars: Rational;
    48	  readonly planR: Rational;
    49	}
    50	
    51	// One underlying-price condition read against the exact Mark, evidence included.
    52	export interface ConditionReading {
    53	  readonly status: 'Active' | 'Breached' | 'Reached';
    54	  // Remaining distance to the boundary across the open Position; zero once crossed.
    55	  readonly distance: Measure;
    56	  // The distance beyond a crossed boundary; null while it is not crossed.
    57	  readonly overrun: Measure | null;
    58	  readonly evidence: { readonly instrument: ObservationFrame['instrument']; readonly date: string; readonly mark: MarkEvidence };
    59	  // An option condition's Underlying price distance to its trigger (zero once crossed) and the price distance
    60	  // beyond it (null while not crossed); the Measures above are then the option's risk or reward (A109).
    61	  readonly underlying?: { readonly distance: Rational; readonly beyond: Rational | null };
    62	  // A230: the distance to the condition's own price trigger, in that price: zero once crossed, `beyond` the distance past it.
    63	  readonly trigger?: { readonly distance: Rational; readonly beyond: Rational | null };
    64	}
    65	
    66	// Each Stop and Target is read independently (OR semantics); the id is its role and 1-based position.
    67	export interface ConditionStatus {
    68	  readonly id: string;
    69	  readonly role: 'Stop' | 'Target';
    70	  readonly kind: 'UnderlyingPrice' | 'StructureValue';
    71	  readonly boundary: string;
    72	  readonly result: CalculationResult<ConditionReading>;
    73	  // A110: an option's Underlying condition reads the Underlying's Mark by itself. While only the contract's Mark is missing the dollar `result`
    74	  // above is Unavailable, but the Underlying's status and price distance are still known, from today's Mark: present only then.
    75	  readonly underlyingReading?: {
    76	    readonly status: ConditionReading['status'];
    77	    readonly trigger: NonNullable<ConditionReading['trigger']>;
    78	    readonly evidence: ConditionReading['evidence'];
    79	  };
    80	}
    81	
    82	export interface TradeEvaluationInput {
    83	  readonly state: DerivedTradeState;
    84	  // For an option Trade `frame` is the contract's and `underlyingFrame` is the Underlying's (A110).
    85	  readonly frame: ObservationFrame | UncoveredObservation;
    86	  readonly underlyingFrame?: ObservationFrame | UncoveredObservation;
    87	  // A243: the session after the read session's trading date, when covered; it sets `AwaitingClose.due`.
    88	  readonly nextSessionDate?: string;
    89	}
    90	
    91	export interface AtEntryFigures {
    92	  readonly label: 'AtEntry';
    93	  readonly quantity: Rational;
    94	  readonly averageEntry: Rational;
    95	  readonly riskFromEntry: Rational;
    96	  readonly rewardFromEntry: Rational;
    97	  readonly riskFromEntryInPlanR: Rational;
    98	  readonly rewardFromEntryInPlanR: Rational;
    99	}
   100
```

### 11

```sh
sed -n '150,613p' src/domain/trade-analysis/evaluate.ts | nl -ba -v 150
```

```
   150	
   151	// A268: `Main` when the Plan holds a short option leg (the Worst case is the main risk), `Remote` for stock and long options.
   152	export type ExtremesWeight = 'Main' | 'Remote';
   153	
   154	export interface TradeEvaluation {
   155	  readonly kind: 'Evaluated';
   156	  readonly valuationDate: string;
   157	  readonly coverage:
   158	    | { readonly kind: 'Available'; readonly revisionId: string; readonly revisionNumber: number }
   159	    | { readonly kind: 'Missing' }
   160	    | { readonly kind: 'AcknowledgedUnavailable' }
   161	    // The as-of date is outside session-policy coverage, so no Mark could apply.
   162	    | { readonly kind: 'NotCovered' };
   163	  readonly openQuantity: CalculationResult<Rational>;
   164	  readonly openCost: CalculationResult<Rational>;
   165	  readonly unconsumedOpeningFees: CalculationResult<Rational>;
   166	  readonly marketValue: CalculationResult<Rational>;
   167	  readonly remainingOpenPnl: CalculationResult<Rational>;
   168	  readonly realizedToDate: CalculationResult<Rational>;
   169	  readonly currentMarkedPnl: CalculationResult<Rational>;
   170	  readonly currentMarkedPnlInPlanR: CalculationResult<Rational>;
   171	  readonly incurredFees: CalculationResult<Rational>;
   172	  readonly ongoingRiskToStop: CalculationResult<Rational>;
   173	  readonly worstCaseOngoingRisk: CalculationResult<Rational>;
   174	  readonly incrementalRewardToTarget: CalculationResult<Rational>;
   175	  // Incremental Reward to Target over Ongoing Risk to Stop (P40); NotApplicable once risk is zero.
   176	  readonly rewardRiskNow: CalculationResult<Rational>;
   177	  readonly conditions: readonly ConditionStatus[];
   178	  // An option Position's value at expiration if the Underlying stays at its latest close (A122): its own
   179	  // Calculation Result, apart from every Mark-to-Market figure.
   180	  readonly expirationValueAtUnderlyingClose: CalculationResult<ExpirationValueAtClose>;
   181	  readonly settlement: readonly SettlementItem[];
   182	  // The observation the figures were computed from; mark is null when no exact Mark valued them.
   183	  readonly observation: {
   184	    readonly instrument: ObservationFrame['instrument'];
   185	    readonly tradingDate: string;
   186	    readonly mark: MarkEvidence | null;
   187	  };
   188	  // Mark-dependent Deviation occurrences: none until Stop Discipline lands in D12 (A44), and a
   189	  // reached Target is never one.
   190	  readonly deviations: readonly never[];
   191	  readonly ongoingRiskToStopInPlanR: CalculationResult<Rational>;
   192	  readonly worstCaseOngoingRiskInPlanR: CalculationResult<Rational>;
   193	  readonly incrementalRewardToTargetInPlanR: CalculationResult<Rational>;
   194	  // A long Stock Position's reward has no ceiling, so this never depends on the Mark.
   195	  readonly maximumIncrementalReward: CalculationResult<Rational>;
   196	  // The bounded Max reward over 1R, as Worst case's is (revision 89); Unbounded stays Unbounded, with no R.
   197	  readonly maximumIncrementalRewardInPlanR: CalculationResult<Rational>;
   198	  // Frozen at confirmation and resolved at the Entry Resolution Point, so never Mark-dependent.
   199	  readonly planBaseline: CalculationResult<PlanBaseline>;
   200	  readonly oneR: CalculationResult<Rational>;
   201	  readonly entryQuality: EntryQuality;
   202	  // Returned only when some Instrument component is covered and another is not (A43); a
   203	  // single-Instrument Trade has none.
   204	  readonly coveredSubtotal: null;
   205	  // Lots opened after the frame's close, measured from their execution prices; null when none.
   206	  readonly atEntry: AtEntryFigures | null;
   207	  // Disclosure only: the latest earlier Mark, present when the frame's Mark is Missing.
   208	  readonly staleContext?: StaleContext;
   209	  // A248: the Trade's result at the Stop, Target, Worst case and Max reward.
   210	  readonly outcomes?: TradeOutcomes;
   211	  // A249: where the result stands; Unavailable with the evaluation's own reason when there is no Mark.
   212	  readonly standing?: CalculationResult<TradeStandingReading>;
   213	  // A267: the estimated odds from here: a Value exactly when `rewardRiskNow` is one, else that result's own reason. Not filled until T9AR.3.
   214	  readonly rewardRiskOdds?: CalculationResult<RewardRiskOdds>;
   215	  // A267: the Plan's own odds, from 1R and the Original Planned Reward; never changes.
   216	  readonly planOdds?: CalculationResult<RewardRiskOdds>;
   217	  // A268: fixed for the Trade's life; a screen shown an evaluation without it treats it as `Main`.
   218	  readonly extremes?: ExtremesWeight;
   219	}
   220	
   221	const ZERO = Rational.of(0n);
   222	const sum = (values: readonly Rational[]) => values.reduce((total, v) => total.add(v), ZERO);
   223	
   224	// Facts reaching analysis were validated when recorded, so their decimals parse.
   225	function decimal(text: string): Rational {
   226	  const parsed = parseDecimal(text);
   227	  if (!parsed.ok) throw new Error(`Invalid stored decimal: ${text}`);
   228	  return parsed.value;
   229	}
   230	
   231	// A267: Risk over (Risk + Reward), the Stop's chance the rest, and the pair as whole percents (the Target's half going up).
   232	export function oddsOf(risk: Rational, reward: Rational): RewardRiskOdds {
   233	  const targetFirst = risk.div(risk.add(reward));
   234	  const hundred = Rational.of(100n);
   235	  const scaled = targetFirst.mul(hundred).add(Rational.of(1n, 2n));
   236	  const targetPercent = Rational.of(scaled.numerator / scaled.denominator);
   237	  return { targetFirst, stopFirst: Rational.of(1n).sub(targetFirst), percent: { targetFirst: targetPercent, stopFirst: hundred.sub(targetPercent) } };
   238	}
   239	
   240	const value = <T>(v: T): CalculationResult<T> => ({ kind: 'Value', value: v });
   241	
   242	// Risk and reward of lots measured from their execution prices, never called valuation or P&L (A54).
   243	// Each lot is measured to the nearest Stop and Target of the Plan Baseline still ahead of its own fill (BUG-3,
   244	// decision 109); a lot's quantity sign is its side.
   245	function atEntryOf(lots: readonly OpenLot[], baseline: PlanBaseline, multiplier: Rational, oneR: Rational): AtEntryFigures | null {
   246	  if (lots.length === 0) return null;
   247	  const quantity = sum(lots.map((l) => l.quantity));
   248	  const directionOf = (l: OpenLot) => (l.quantity.compare(ZERO) > 0 ? 1 : -1);
   249	  // A lot with every condition of the role crossed at its fill contributes zero, never a negative term.
   250	  const riskFromEntry = sum(
   251	    lots.map((l) => atLeastZero(l.quantity.mul(multiplier).mul(l.price.sub(measurementAheadOf(baseline.stopBasis, l.price, 'Stop', directionOf(l)))))),
   252	  );
   253	  const rewardFromEntry = sum(
   254	    lots.map((l) => atLeastZero(l.quantity.mul(multiplier).mul(measurementAheadOf(baseline.targetBasis, l.price, 'Target', directionOf(l)).sub(l.price)))),
   255	  );
   256	  return {
   257	    label: 'AtEntry',
   258	    quantity,
   259	    averageEntry: sum(lots.map((l) => l.quantity.mul(l.price))).div(quantity),
   260	    riskFromEntry,
   261	    rewardFromEntry,
   262	    riskFromEntryInPlanR: riskFromEntry.div(oneR),
   263	    rewardFromEntryInPlanR: rewardFromEntry.div(oneR),
   264	  };
   265	}
   266	
   267	const atLeastZero = (r: Rational) => (r.compare(ZERO) > 0 ? r : ZERO);
   268	
   269	const noRemainingPosition: CalculationResult<never> = { kind: 'NotApplicable', reason: 'NoRemainingPosition' };
   270	
   271	export function evaluate(input: TradeEvaluationInput): TradeEvaluation {
   272	  const { state, frame } = input;
   273	  const lots = state.positions.flatMap((p) => p.openLots);
   274	  // Outside coverage there is no frame, so no Mark can value anything.
   275	  const covered = 'resolution' in frame ? frame : undefined;
   276	  const date = 'resolution' in frame ? frame.tradingDate : frame.date;
   277	  // The frame is for the date the state was derived at (P81).
   278	  if (state.valuationDate !== undefined && state.valuationDate !== date) {
   279	    throw new Error(`evaluate: the frame's trading date ${date} differs from the state's valuation date ${state.valuationDate}`);
   280	  }
   281	  const contractStatusOf = (instrument: Instrument): ContractStatus | undefined =>
   282	    state.contractStatuses.find((s) => instrumentKey(s.instrument) === instrumentKey(instrument))?.status;
   283	  const quantity = sum(lots.map((l) => l.quantity));
   284	  // Money formulas use quantity x multiplier x price; the Trade's one Instrument sets the multiplier (A99).
   285	  const multiplier = Rational.of(BigInt(multiplierOf(state.positions[0]?.instrument ?? frame.instrument)));
   286	  const cost = sum(lots.map((l) => l.quantity.mul(multiplier).mul(l.price)));
   287	  const openingFees = sum(lots.map((l) => l.unconsumedOpeningFee));
   288	  // Realized at the cutoff by derive: a Value that does not depend on the Mark (A92).
   289	  const realized = state.realizedToDate;
   290	  const option = state.positions.map((p) => p.instrument).find((i): i is OptionInstrument => i.kind === 'Option');
   291	  // Lots opened after the frame's close cannot be valued with its Mark (P12).
   292	  const openedAfter = (close: Instant) =>
   293	    lots.filter((l) => {
   294	      const opening = state.facts.find((f) => f.factId === l.openingExecutionId)!;
   295	      return Temporal.Instant.compare(opening.economicTime, close) > 0;
   296	    });
   297	  const openedAfterClose = covered !== undefined && openedAfter(covered.closeInstant).length > 0;
   298	  // Every Mark-dependent figure is computed from the exact Mark, or is Unavailable naming why not.
   299	  // A Mark for another Instrument values nothing here; the Position's Instrument is named instead.
   300	  const foreign = state.positions.find(
   301	    (p) => p.openLots.length > 0 && instrumentKey(p.instrument) !== instrumentKey(frame.instrument),
   302	  );
   303	  // At-entry Lots are relative to the latest exact Mark: this frame's, else its Stale context's, else none.
   304	  // A frame for another Instrument holds no exact Mark for this Position, so every Lot is at entry.
   305	  const latestExactCloseOf = () => {
   306	    if (covered === undefined) return undefined;
   307	    if (covered.resolution.kind === 'Available') return covered.closeInstant;
   308	    return covered.resolution.stale?.closeInstant;
   309	  };
   310	  const latestExactClose = latestExactCloseOf();
   311	  const atEntryLots = foreign || latestExactClose === undefined ? lots : openedAfter(latestExactClose);
   312	  // After the expiration date the contract has no honest Mark, so no Mark is required and every current
   313	  // figure is Unavailable(SettlementDue) (P25, A110).
   314	  const pastExpiration = option !== undefined && lots.length > 0 && contractStatusOf(option) === 'PastExpiration';
   315	  const unavailableResult = (): CalculationResult<never> => {
   316	    if (pastExpiration) return { kind: 'Unavailable', reason: 'SettlementDue', instrument: option, expiration: option.expiration };
   317	    if (!covered) return { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: frame.instrument, date };
   318	    if (foreign) {
   319	      return { kind: 'Unavailable', reason: 'MarkMissing', instrument: foreign.instrument, date };
   320	    }
   321	    if (openedAfterClose) {
   322	      return { kind: 'Unavailable', reason: 'AwaitingClose', after: date, ...(input.nextSessionDate !== undefined && { due: input.nextSessionDate }) };
   323	    }
   324	    return {
   325	      kind: 'Unavailable',
   326	      reason: covered.resolution.kind === 'Missing' ? 'MarkMissing' : 'AcknowledgedUnavailable',
   327	      instrument: frame.instrument,
   328	      date,
   329	    };
   330	  };
   331	  const unavailable = unavailableResult();
   332	  // The frame's Mark values the Position only when one remains, it is Available, and it applies to every Lot.
   333	  const usableMark = lots.length > 0 && covered?.resolution.kind === 'Available' && !openedAfterClose && !foreign && !pastExpiration ? covered.resolution.mark : null;
   334	  const marked = <T>(of: (mark: Rational, source: NonNullable<typeof usableMark>) => T): CalculationResult<T> => {
   335	    if (lots.length === 0) return noRemainingPosition;
   336	    if (usableMark) return value(of(decimal(usableMark.price), usableMark));
   337	    return unavailable;
   338	  };
   339	  // Facts about the remaining Position, shown only while one remains.
   340	  const current = (v: Rational) => (lots.length === 0 ? noRemainingPosition : value(v));
   341	  const remainingOpen = (mark: Rational) => quantity.mul(multiplier).mul(mark).sub(cost).sub(openingFees);
   342	  const currentMarked = (mark: Rational) => realized.add(remainingOpen(mark));
   343	  const coverageOf = (): TradeEvaluation['coverage'] => {
   344	    if (!covered) return { kind: 'NotCovered' };
   345	    if (foreign) return { kind: 'Missing' };
   346	    const { resolution } = covered;
   347	    if (resolution.kind === 'Available') {
   348	      return { kind: 'Available', revisionId: resolution.mark.revisionId, revisionNumber: resolution.mark.revisionNumber };
   349	    }
   350	    return { kind: resolution.kind };
   351	  };
   352	  const measure = (dollars: Rational): Measure => ({ dollars, planR: dollars.div(state.baseline.oneR) });
   353	  // A Stop is crossed at or below it, a Target at or above it; the distance beyond is the Overrun (A42).
   354	  const statusOf = (role: 'Stop' | 'Target', crossed: boolean): ConditionReading['status'] => {
   355	    if (!crossed) return 'Active';
   356	    if (role === 'Stop') return 'Breached';
   357	    return 'Reached';
   358	  };
   359	  // An option Trade is read against two Marks: the contract's (`marked`) and the Underlying's (A110).
   360	  const underlyingFrame = input.underlyingFrame;
   361	  const underlyingStock: Instrument = { kind: 'Stock', symbol: option?.symbol ?? '' };
   362	  const underlyingInstrument: Instrument = underlyingFrame?.instrument ?? underlyingStock;
   363	  const underlyingDate = underlyingFrame ? ('resolution' in underlyingFrame ? underlyingFrame.tradingDate : underlyingFrame.date) : date;
   364	  // Like the contract's, the Underlying's frame values nothing unless it is for the Underlying itself and for
   365	  // the contract frame's own date and cutoff; otherwise its Mark is Missing for the Underlying.
   366	  const underlyingForeign =
   367	    underlyingFrame !== undefined &&
   368	    (instrumentKey(underlyingFrame.instrument) !== instrumentKey(underlyingStock) ||
   369	      underlyingDate !== date ||
   370	      ('resolution' in underlyingFrame && covered !== undefined && underlyingFrame.closeInstant !== covered.closeInstant));
   371	  const underlyingMark = !underlyingForeign && underlyingFrame && 'resolution' in underlyingFrame && underlyingFrame.resolution.kind === 'Available' ? underlyingFrame.resolution.mark : null;
   372	  const underlyingUnavailable = (): CalculationResult<never> => {
   373	    if (underlyingForeign) {
   374	      return { kind: 'Unavailable', reason: 'MarkMissing', instrument: underlyingStock, date };
   375	    }
   376	    if (underlyingFrame && !('resolution' in underlyingFrame)) {
   377	      return { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: underlyingInstrument, date: underlyingDate };
   378	    }
   379	    const acknowledged = underlyingFrame && 'resolution' in underlyingFrame && underlyingFrame.resolution.kind === 'AcknowledgedUnavailable';
   380	    return { kind: 'Unavailable', reason: acknowledged ? 'AcknowledgedUnavailable' : 'MarkMissing', instrument: underlyingInstrument, date: underlyingDate };
   381	  };
   382	  const markedWithUnderlying = <T>(of: (mark: Rational, underlyingPrice: Rational, source: MarkEvidence) => T): CalculationResult<T> => {
   383	    if (lots.length === 0) return noRemainingPosition;
   384	    if (!usableMark) return unavailable;
   385	    if (!underlyingMark) return underlyingUnavailable();
   386	    return value(of(decimal(usableMark.price), decimal(underlyingMark.price), underlyingMark));
   387	  };
   388	  // A Stop lies below the Underlying for a Long Call and the Cash-Secured Put, above it for a Long Put.
   389	  const stopBelow = option !== undefined && (option.right === 'Call') === (quantity.compare(ZERO) > 0);
   390	  // One option condition read at the contract's Mark and the Underlying's price: the risk or reward the
   391	  // Position keeps while the trigger holds, the Overrun once it is crossed, and the Underlying's distance.
   392	  // The Underlying's side of that reading needs only its Mark: whether the trigger is crossed and how far.
   393	  const optionTriggerOf = (role: 'Stop' | 'Target', trigger: Rational, price: Rational) => {
   394	    const toward = (role === 'Stop') === stopBelow ? price.sub(trigger) : trigger.sub(price);
   395	    const crossed = toward.compare(ZERO) <= 0;
   396	    return { crossed, underlying: { distance: atLeastZero(toward), beyond: crossed ? ZERO.sub(toward) : null } };
   397	  };
   398	  const optionReadingOf = (role: 'Stop' | 'Target', trigger: Rational, measureValue: Rational, mark: Rational, price: Rational) => {
   399	    const { crossed, underlying } = optionTriggerOf(role, trigger, price);
   400	    const raw = quantity.mul(multiplier).mul(role === 'Stop' ? mark.sub(measureValue) : measureValue.sub(mark));
   401	    return {
   402	      crossed,
   403	      amount: crossed ? ZERO : atLeastZero(raw),
   404	      overrun: crossed ? atLeastZero(ZERO.sub(raw)) : null,
   405	      underlying,
   406	    };
   407	  };
   408	  // A condition read at the contract's own Mark (stock, or an option-price condition): the distance is the
   409	  // quantity x multiplier x price difference toward the boundary, and the quantity's sign carries the side (A198).
   410	  const conditionOf = (role: 'Stop' | 'Target', index: number, boundary: string, kind: ConditionStatus['kind']): ConditionStatus => ({
   411	    id: `${role.toLowerCase()}-${index + 1}`,
   412	    role,
   413	    kind,
   414	    boundary,
   415	    result: marked((mark, source): ConditionReading => {
   416	      const toward = quantity.mul(multiplier).mul(role === 'Stop' ? mark.sub(decimal(boundary)) : decimal(boundary).sub(mark));
   417	      const crossed = toward.compare(ZERO) <= 0;
   418	      // A230: the same distance in the condition's own price, the quantity's sign carrying the side.
   419	      const priceToward = toward.div((quantity.compare(ZERO) > 0 ? quantity : ZERO.sub(quantity)).mul(multiplier));
   420	      return {
   421	        status: statusOf(role, crossed),
   422	        distance: measure(atLeastZero(toward)),
   423	        overrun: crossed ? measure(ZERO.sub(toward)) : null,
   424	        evidence: { instrument: frame.instrument, date, mark: source },
   425	        trigger: { distance: atLeastZero(priceToward), beyond: crossed ? ZERO.sub(priceToward) : null },
   426	      };
   427	    }),
   428	  });
   429	  const optionConditionOf = (role: 'Stop' | 'Target', index: number, basis: ConditionBasis): ConditionStatus => {
   430	    if (basis.condition.kind === 'StructureValue') return conditionOf(role, index, basis.condition.price, 'StructureValue');
   431	    // Only the contract's own Mark is absent (missing or acknowledged), not the Position or its session: the Underlying's Mark still reads.
   432	    const contractMarkAbsent = lots.length > 0 && covered !== undefined && !foreign && !openedAfterClose && !pastExpiration && !usableMark;
   433	    const underlyingOnly = contractMarkAbsent && underlyingMark ? optionTriggerOf(role, decimal(basis.condition.price), decimal(underlyingMark.price)) : undefined;
   434	    return {
   435	      id: `${role.toLowerCase()}-${index + 1}`,
   436	      role,
   437	      kind: 'UnderlyingPrice',
   438	      boundary: basis.condition.price,
   439	      ...(underlyingOnly && underlyingMark && {
   440	        underlyingReading: {
   441	          status: statusOf(role, underlyingOnly.crossed),
   442	          trigger: underlyingOnly.underlying,
   443	          evidence: { instrument: underlyingInstrument, date: underlyingDate, mark: underlyingMark },
   444	        },
   445	      }),
   446	      result: markedWithUnderlying((mark, price, source): ConditionReading => {
   447	        const r = optionReadingOf(role, decimal(basis.condition.price), basis.valueAtExpiration!, mark, price);
   448	        return {
   449	          status: statusOf(role, r.crossed),
   450	          distance: measure(r.amount),
   451	          overrun: r.overrun && measure(r.overrun),
   452	          evidence: { instrument: underlyingInstrument, date: underlyingDate, mark: source },
   453	          underlying: r.underlying,
   454	          trigger: r.underlying,
   455	        };
   456	      }),
   457	    };
   458	  };
   459	  const conditions: readonly ConditionStatus[] = option
   460	    ? [
   461	        ...state.baseline.stopBasis.map((basis, i) => optionConditionOf('Stop', i, basis)),
   462	        ...state.baseline.targetBasis.map((basis, i) => optionConditionOf('Target', i, basis)),
   463	      ]
   464	    : [
   465	        ...state.baseline.stopBasis.map((basis, i) => conditionOf('Stop', i, basis.condition.price, 'UnderlyingPrice')),
   466	        ...state.baseline.targetBasis.map((basis, i) => conditionOf('Target', i, basis.condition.price, 'UnderlyingPrice')),
   467	      ];
   468	  // The headline is the minimum distance over a role's conditions, returned only when the readings that are
   469	  // available already fix it: every condition is a Value, or some available distance is zero. Otherwise it is
   470	  // the first Unavailable condition's result in Plan order (P91).
   471	  const headlineOf = (role: 'Stop' | 'Target'): CalculationResult<Rational> => {
   472	    const results = conditions.filter((c) => c.role === role).map((c) => c.result);
   473	    const distances = results.flatMap((r) => (r.kind === 'Value' ? [r.value.distance.dollars] : []));
   474	    const unresolved = results.find((r) => r.kind !== 'Value');
   475	    if (unresolved && !distances.some((d) => d.compare(ZERO) === 0)) return unresolved;
   476	    return value(distances.reduce((min, d) => (d.compare(min) < 0 ? d : min)));
   477	  };
   478	  const ongoingRiskToStop = headlineOf('Stop');
   479	  const incrementalRewardToTarget = headlineOf('Target');
   480	  const inPlanR = (result: CalculationResult<Rational>): CalculationResult<Rational> =>
   481	    result.kind === 'Value' ? value(result.value.div(state.baseline.oneR)) : result;
   482	  // At expiration a long option loses its value; the short Put is put the shares, worth the strike less the Mark (A109).
   483	  const strike = option && decimal(option.strike);
   484	  const short = quantity.compare(ZERO) < 0;
   485	  const worstCaseOngoingRisk = marked((mark) =>
   486	    strike && short ? ZERO.sub(quantity).mul(multiplier).mul(strike.sub(mark)) : quantity.mul(multiplier).mul(mark),
   487	  );
   488	  const unboundedReward = (): CalculationResult<Rational> => ({
   489	    kind: 'Unbounded',
   490	    direction: 'Above',
   491	    explanation: option ? 'A long Call has no price ceiling' : 'A long Stock Position has no price ceiling',
   492	  });
   493	  const maximumIncrementalReward = ():CalculationResult<Rational> => {
   494	    if (lots.length === 0) return noRemainingPosition;
   495	    if (pastExpiration) return unavailable;
   496	    if (!option || !strike || option.right === 'Call') return unboundedReward();
   497	    return marked((mark) => (short ? ZERO.sub(quantity).mul(multiplier).mul(mark) : quantity.mul(multiplier).mul(strike.sub(mark))));
   498	  };
   499	  // The Current Expiration Payoff read at the Underlying's exact Mark; never a Stale price, and never a
   500	  // valuation (A122).
   501	  const expirationValueAtUnderlyingClose = (): CalculationResult<ExpirationValueAtClose> => {
   502	    if (option === undefined) return { kind: 'NotApplicable', reason: 'NoOptionExpirationAnchor' };
   503	    if (lots.length === 0) return noRemainingPosition;
   504	    if (pastExpiration) return unavailable;
   505	    if (!underlyingMark) return underlyingUnavailable();
   506	    const underlyingPrice = decimal(underlyingMark.price);
   507	    const exposureLots = state.positions.flatMap((p) =>
   508	      p.instrument.kind === 'Option'
   509	        ? p.openLots.map((l) => ({ instrument: p.instrument as OptionInstrument, quantity: l.quantity, basis: l.price, unconsumedOpeningFee: l.unconsumedOpeningFee }))
   510	        : [],
   511	    );
   512	    const view = currentExpirationView({ lots: exposureLots, realizedToDate: realized });
   513	    return value({ underlyingPrice, value: expirationValueAt(view, underlyingPrice) });
   514	  };
   515	  const rewardRiskNowOf = (): CalculationResult<Rational> => {
   516	    if (ongoingRiskToStop.kind !== 'Value') return ongoingRiskToStop;
   517	    if (incrementalRewardToTarget.kind !== 'Value') return incrementalRewardToTarget;
   518	    if (ongoingRiskToStop.value.compare(ZERO) <= 0) return { kind: 'NotApplicable', reason: 'NoOngoingRisk' };
   519	    return value(incrementalRewardToTarget.value.div(ongoingRiskToStop.value));
   520	  };
   521	  const rewardRiskOddsOf = (): CalculationResult<RewardRiskOdds> => {
   522	    const ratio = rewardRiskNowOf();
   523	    // A Value ratio means both of its parts are Values.
   524	    if (ratio.kind !== 'Value' || ongoingRiskToStop.kind !== 'Value' || incrementalRewardToTarget.kind !== 'Value') return ratio as Exclude<typeof ratio, { kind: 'Value' }>;
   525	    return value(oddsOf(ongoingRiskToStop.value, incrementalRewardToTarget.value));
   526	  };
   527	  const maxReward = maximumIncrementalReward();
   528	  // A248: the Trade's result were the held Instrument at `heldValue`. Reads no Mark.
   529	  const resultAt = (heldValue: Rational): CalculationResult<Rational> => (lots.length === 0 ? noRemainingPosition : value(currentMarked(heldValue)));
   530	  const stopMeasurement = measurementOf(headlineBasisOf(state.baseline.stopBasis));
   531	  const targetMeasurement = measurementOf(headlineBasisOf(state.baseline.targetBasis));
   532	  const outcomes: TradeOutcomes = {
   533	    atStop: resultAt(stopMeasurement),
   534	    atTarget: resultAt(targetMeasurement),
   535	    // Worst case: a long Position's Instrument is worth nothing, the short Put is worth its strike (A109).
   536	    atWorstCase: resultAt(strike && short ? strike : ZERO),
   537	    // Max reward: no ceiling for stock and a long Call; otherwise a short Put's Instrument is worth nothing and a long Put's its strike.
   538	    // A248: read from the Position's structure, so a long Call past its expiration is still Unbounded.
   539	    atMaxReward: lots.length > 0 && (!option || option.right === 'Call') ? unboundedReward() : resultAt(short ? ZERO : strike!),
   540	  };
   541	  const crossedIn = (role: 'Stop' | 'Target') => conditions.some((c) => c.role === role && c.result.kind === 'Value' && c.result.value.status !== 'Active');
   542	  // A249: where the Trade P&L stands against the result at the Stop and at the Target.
   543	  const zoneOf = (result: Rational): Omit<TradeStandingReading, 'openProfitAtRisk'> => {
   544	    const atStop = currentMarked(stopMeasurement);
   545	    const atTarget = currentMarked(targetMeasurement);
   546	    if (result.compare(atStop) <= 0) {
   547	      const beyond = atStop.sub(result);
   548	      return { zone: 'PastStop', pastBy: { dollars: beyond, r: beyond.div(state.baseline.oneR), crossed: crossedIn('Stop') } };
   549	    }
   550	    if (result.compare(atTarget) >= 0) {
   551	      const beyond = result.sub(atTarget);
   552	      return { zone: 'PastTarget', pastBy: { dollars: beyond, r: beyond.div(state.baseline.oneR), crossed: crossedIn('Target') } };
   553	    }
   554	    if (result.compare(ZERO) === 0) return { zone: 'Between' };
   555	    return { zone: 'Between', share: result.compare(ZERO) > 0 ? result.div(atTarget) : result.div(atStop) };
   556	  };
   557	  const standingOf = (): CalculationResult<TradeStandingReading> => {
   558	    const pnl = marked(currentMarked);
   559	    // The Risk to stop is the evaluation's own, so an option's missing Underlying Mark gives its reason too.
   560	    if (pnl.kind !== 'Value') return pnl;
   561	    if (ongoingRiskToStop.kind !== 'Value') return ongoingRiskToStop;
   562	    // Of the Risk to stop, the part that is open profit: all the profit, or the Risk when that is less.
   563	    const openProfit = pnl.value.sub(realized);
   564	    let atRisk = openProfit;
   565	    if (openProfit.compare(ZERO) <= 0) atRisk = ZERO;
   566	    else if (openProfit.compare(ongoingRiskToStop.value) >= 0) atRisk = ongoingRiskToStop.value;
   567	    return value({ ...zoneOf(pnl.value), openProfitAtRisk: atRisk });
   568	  };
   569	  const standing = standingOf();
   570	  return {
   571	    kind: 'Evaluated',
   572	    valuationDate: date,
   573	    coverage: coverageOf(),
   574	    openQuantity: current(quantity),
   575	    openCost: current(cost),
   576	    unconsumedOpeningFees: current(openingFees),
   577	    marketValue: marked((mark) => quantity.mul(multiplier).mul(mark)),
   578	    remainingOpenPnl: marked(remainingOpen),
   579	    realizedToDate: current(realized),
   580	    currentMarkedPnl: marked(currentMarked),
   581	    currentMarkedPnlInPlanR: marked((mark) => currentMarked(mark).div(state.baseline.oneR)),
   582	    incurredFees: current(state.fees.incurred),
   583	    ongoingRiskToStop,
   584	    worstCaseOngoingRisk,
   585	    incrementalRewardToTarget,
   586	    rewardRiskNow: rewardRiskNowOf(),
   587	    rewardRiskOdds: rewardRiskOddsOf(),
   588	    extremes: state.extremes,
   589	    planOdds: value(oddsOf(state.baseline.oneR, state.baseline.originalPlannedReward)),
   590	    ongoingRiskToStopInPlanR: inPlanR(ongoingRiskToStop),
   591	    worstCaseOngoingRiskInPlanR: inPlanR(worstCaseOngoingRisk),
   592	    incrementalRewardToTargetInPlanR: inPlanR(incrementalRewardToTarget),
   593	    maximumIncrementalReward: maxReward,
   594	    maximumIncrementalRewardInPlanR: inPlanR(maxReward),
   595	    conditions,
   596	    outcomes,
   597	    standing,
   598	    expirationValueAtUnderlyingClose: expirationValueAtUnderlyingClose(),
   599	    settlement: state.positions.flatMap((p): SettlementItem[] =>
   600	      p.instrument.kind === 'Option' && p.openLots.length > 0
   601	        ? [{ instrument: p.instrument, quantity: p.quantity, expiration: p.instrument.expiration, status: contractStatusOf(p.instrument) === 'Live' ? 'NotYetDue' : 'Due' }]
   602	        : [],
   603	    ),
   604	    observation: { instrument: frame.instrument, tradingDate: date, mark: usableMark },
   605	    deviations: [],
   606	    coveredSubtotal: null,
   607	    atEntry: atEntryOf(atEntryLots, state.baseline, multiplier,state.baseline.oneR),
   608	    planBaseline: { kind: 'Value', value: state.baseline },
   609	    oneR: value(state.baseline.oneR),
   610	    entryQuality: state.entryQuality,
   611	    ...(!foreign && covered && covered.resolution.kind !== 'Available' && covered.resolution.stale && { staleContext: covered.resolution.stale }),
   612	  };
   613	}

```

### 12

```sh
sed -n '408,432p' src/domain/trade-analysis/evaluate.ts | nl -ba -v 408
```

```
   408	  // A condition read at the contract's own Mark (stock, or an option-price condition): the distance is the
   409	  // quantity x multiplier x price difference toward the boundary, and the quantity's sign carries the side (A198).
   410	  const conditionOf = (role: 'Stop' | 'Target', index: number, boundary: string, kind: ConditionStatus['kind']): ConditionStatus => ({
   411	    id: `${role.toLowerCase()}-${index + 1}`,
   412	    role,
   413	    kind,
   414	    boundary,
   415	    result: marked((mark, source): ConditionReading => {
   416	      const toward = quantity.mul(multiplier).mul(role === 'Stop' ? mark.sub(decimal(boundary)) : decimal(boundary).sub(mark));
   417	      const crossed = toward.compare(ZERO) <= 0;
   418	      // A230: the same distance in the condition's own price, the quantity's sign carrying the side.
   419	      const priceToward = toward.div((quantity.compare(ZERO) > 0 ? quantity : ZERO.sub(quantity)).mul(multiplier));
   420	      return {
   421	        status: statusOf(role, crossed),
   422	        distance: measure(atLeastZero(toward)),
   423	        overrun: crossed ? measure(ZERO.sub(toward)) : null,
   424	        evidence: { instrument: frame.instrument, date, mark: source },
   425	        trigger: { distance: atLeastZero(priceToward), beyond: crossed ? ZERO.sub(priceToward) : null },
   426	      };
   427	    }),
   428	  });
   429	  const optionConditionOf = (role: 'Stop' | 'Target', index: number, basis: ConditionBasis): ConditionStatus => {
   430	    if (basis.condition.kind === 'StructureValue') return conditionOf(role, index, basis.condition.price, 'StructureValue');
   431	    // Only the contract's own Mark is absent (missing or acknowledged), not the Position or its session: the Underlying's Mark still reads.
   432	    const contractMarkAbsent = lots.length > 0 && covered !== undefined && !foreign && !openedAfterClose && !pastExpiration && !usableMark;
```

### 13

```sh
sed -n '1,30p' src/domain/trade-analysis/replay-series.ts | nl -ba -v 1
```

```
     1	import { Temporal } from 'temporal-polyfill';
     2	import { daysToExpiration, instrumentKey, type Instrument, type OptionInstrument } from '../instrument/index.ts';
     3	import type { Instant } from '../time/index.ts';
     4	import type { CalculationResult } from '../calculation-result/index.ts';
     5	import { parseDecimal, Rational } from '../values/index.ts';
     6	import { evaluate, oddsOf, type ConditionReading, type ConditionStatus, type ObservationFrame, type RewardRiskOdds, type TradeEvaluation } from './evaluate.ts';
     7	import type { ConditionBasis, PlanBaseline } from './plan.ts';
     8	import type { ReplayEstimates } from './estimate.ts';
     9	import { markChangeSplit, optionShareEquivalent, rateAndDays, stockShareEquivalent, volatilityOf, type EstimateSession } from './replay-estimates.ts';
    10	import { planCall, type PlanCall } from './plan-call.ts';
    11	import { derive, type DerivedTradeState, type IncoherentFact, type TradeAnalysisRecord } from './derive.ts';
    12	
    13	// A211: one completed session's Mark points, one frame per Instrument (Available, Missing or AcknowledgedUnavailable,
    14	// never carried forward). Structurally what Market Data's series gives; Trade Analysis never imports it.
    15	export interface ReplaySessionInput {
    16	  readonly tradingDate: string;
    17	  readonly closeInstant: Instant;
    18	  readonly frames: readonly ObservationFrame[];
    19	}
    20	
    21	export interface ReplayInput {
    22	  readonly record: TradeAnalysisRecord;
    23	  // Completed sessions, oldest first.
    24	  readonly sessions: readonly ReplaySessionInput[];
    25	}
    26	
    27	// A change since an earlier session, named by that session's date.
    28	export interface ReplayChange {
    29	  readonly since: string;
    30	  readonly dollars: Rational;
```

### 14

```sh
sed -n '90,130p' src/domain/trade-analysis/replay-series.ts | nl -ba -v 90
```

```
    90	
    91	// A252: the Plan column: the Trade's result at the Stop and at the Target as planned (minus 1R, the Original Planned
    92	// Reward) and the Plan Baseline's reward to risk. Later fills never change it.
    93	export interface ReplayPlan {
    94	  readonly atStop: Rational;
    95	  readonly atTarget: Rational;
    96	  readonly rewardRisk: Rational;
    97	  // A267: the Plan's own odds beside its ratio. Not filled until T9AR.4.
    98	  readonly odds?: RewardRiskOdds;
    99	  // A269: the confirmed Plan's facts. Not filled until T9AR.4.
   100	  readonly terms: ReplayPlanTerms;
   101	}
   102	
   103	// A269: what a Plan Stop's or Target's price is a price of: the Underlying, or the option contract itself.
   104	export type ReplayPriceOf = 'Underlying' | 'Option';
   105	
   106	// A269: a Planned Leg as confirmed: its Instrument, side, quantity (unsigned) and intended entry price.
   107	export interface ReplayPlanLeg {
   108	  readonly instrument: Instrument;
   109	  readonly side: 'Long' | 'Short';
   110	  readonly quantity: Rational;
   111	  readonly entryPrice: Rational;
   112	}
   113	
   114	// A269: one original Stop or Target, with what its price is a price of, the price, and its own planned result (the Trade's
   115	// result if it is hit, from the Plan Baseline's per-condition basis).
   116	export interface ReplayPlanCondition {
   117	  readonly role: 'Stop' | 'Target';
   118	  readonly priceOf: ReplayPriceOf;
   119	  readonly price: Rational;
   120	  readonly pnlIfHit: Rational;
   121	}
   122	
   123	// A269: every Planned Leg and every Stop and Target, not only the headline one.
   124	export interface ReplayPlanTerms {
   125	  readonly legs: readonly ReplayPlanLeg[];
   126	  readonly conditions: readonly ReplayPlanCondition[];
   127	}
   128	
   129	// A271: a date a role or condition was crossed. `afterGap` is true when the session before it had no reading, so a screen says
   130	// "first seen" and never names an earlier date.
```

### 15

```sh
sed -n '183,280p' src/domain/trade-analysis/replay-series.ts | nl -ba -v 183
```

```
   183	export function replay(input: ReplayInput): ReplayResult {
   184	  const whole = derive({ record: input.record });
   185	  if (whole.kind !== 'Derived') return { kind: 'NotApplicable', reason: 'FactsIncoherent', findings: whole.findings };
   186	  if (input.record.positionChanges.length === 0) return { kind: 'NotApplicable', reason: 'NeverExposed' };
   187	  const terms = termsOf(input.record, whole.baseline);
   188	  // The latest session so far with a Trade P&L figure: the next figure's change is measured from it (A211).
   189	  let lastFigure: { readonly date: string; readonly value: Rational } | undefined;
   190	  // Each Instrument's latest Available Mark so far: a gap is skipped, never filled.
   191	  const lastMark = new Map<string, { readonly date: string; readonly price: Rational }>();
   192	  // Each role's crossings so far (A271); the first session has no session before it, so no gap.
   193	  const stopCrossings: RoleCrossingState = { previousRead: true, conditions: new Map() };
   194	  const targetCrossings: RoleCrossingState = { previousRead: true, conditions: new Map() };
   195	  const estimable = estimableOf(input.record, input.sessions);
   196	  const sessions = input.sessions.map((session, index): ReplayedSession => {
   197	    // The Position at the session's close, valued with that session's own Marks (A211).
   198	    const state = derive({ record: input.record, cutoff: session.closeInstant, valuationDate: session.tradingDate });
   199	    if (state.kind !== 'Derived') throw new Error('facts cannot be replayed');
   200	    const positions = state.positions.filter((p) => p.openLots.length > 0).map((p) => ({ instrument: p.instrument, quantity: p.quantity }));
   201	    const { held, evaluation } = evaluationOf(state, session, input.record);
   202	    // Nothing held: the Trade P&L is what was realized, and no Mark is needed.
   203	    const tradePnl: CalculationResult<Rational> = held ? evaluation.currentMarkedPnl : { kind: 'Value', value: state.realizedToDate };
   204	    const change = tradePnl.kind === 'Value' && lastFigure ? { since: lastFigure.date, dollars: tradePnl.value.sub(lastFigure.value) } : null;
   205	    if (tradePnl.kind === 'Value') lastFigure = { date: session.tradingDate, value: tradePnl.value };
   206	    // The Position Changes after the previous session's close, up to this one's.
   207	    const previousClose = input.sessions[index - 1]?.closeInstant;
   208	    const positionChangeIds = input.record.positionChanges
   209	      .filter((pc) => (previousClose === undefined || Temporal.Instant.compare(pc.economicTime, previousClose) > 0) && Temporal.Instant.compare(pc.economicTime, session.closeInstant) <= 0)
   210	      .map((pc) => pc.factId);
   211	    const sessionIds = new Set(positionChangeIds);
   212	    return {
   213	      date: session.tradingDate,
   214	      markers: markersOf(input.record, session.closeInstant, terms).filter((m) => sessionIds.has(m.id)),
   215	      positions,
   216	      heldQuantity: positions.reduce((total, p) => total.add(p.quantity), ZERO),
   217	      realizedPnl: state.realizedToDate,
   218	      tradePnl,
   219	      change,
   220	      marks: session.frames.map((frame) => markOf(frame, lastMark)),
   221	      positionChangeIds,
   222	      figures: figuresOf(evaluation, openPnlOf(tradePnl, state.realizedToDate)),
   223	      planCall: planCall(evaluation),
   224	      ...estimatesFor(estimable, index, positions),
   225	      crossings: {
   226	        stop: crossingsOf(evaluation.conditions, 'Stop', session.tradingDate, stopCrossings),
   227	        target: crossingsOf(evaluation.conditions, 'Target', session.tradingDate, targetCrossings),
   228	      },
   229	    };
   230	  });
   231	  const { oneR, originalPlannedReward, rewardRiskRatio } = whole.baseline;
   232	  return { kind: 'Replayed', sessions, plan: { atStop: ZERO.sub(oneR), atTarget: originalPlannedReward, rewardRisk: rewardRiskRatio, odds: oddsOf(oneR, originalPlannedReward), terms } };
   233	}
   234	
   235	// A258: the Trade's headline Instrument (its first Planned Leg) and, for an option, each session's exact inputs. Estimates are worked
   236	// out from the Marks the replay already reads and enter nothing else (P121).
   237	type Estimable = { readonly instrument: Instrument; readonly option?: { readonly contract: OptionInstrument; readonly sessions: readonly EstimateSession[] } };
   238	
   239	function estimableOf(record: TradeAnalysisRecord, inputs: readonly ReplaySessionInput[]): Estimable | undefined {
   240	  const instrument = record.plan.legs[0]?.instrument;
   241	  if (!instrument) return undefined;
   242	  if (instrument.kind !== 'Option') return { instrument };
   243	  const priceOn = (session: ReplaySessionInput, wanted: Instrument): Rational | null => {
   244	    const frame = session.frames.find((f) => instrumentKey(f.instrument) === instrumentKey(wanted));
   245	    if (frame?.resolution.kind !== 'Available') return null;
   246	    const price = parseDecimal(frame.resolution.mark.price);
   247	    return price.ok ? price.value : null;
   248	  };
   249	  const underlying: Instrument = { kind: 'Stock', symbol: instrument.symbol };
   250	  return {
   251	    instrument,
   252	    option: {
   253	      contract: instrument,
   254	      sessions: inputs.map((s) => ({ date: s.tradingDate, days: daysToExpiration(instrument, s.closeInstant), underlying: priceOn(s, underlying), mark: priceOn(s, instrument) })),
   255	    },
   256	  };
   257	}
   258	
   259	// A258: a session's estimates for the headline Instrument as held at its close; none when it holds none (Not Applicable is for stock's
   260	// volatility and split, not for a session with nothing held, including the final session of a Closed Trade).
   261	function estimatesFor(estimable: Estimable | undefined, index: number, positions: readonly { readonly instrument: Instrument; readonly quantity: Rational }[]): { readonly estimates?: ReplayEstimates } {
   262	  const held = estimable && positions.find((p) => instrumentKey(p.instrument) === instrumentKey(estimable.instrument));
   263	  if (!estimable || !held) return {};
   264	  const { option } = estimable;
   265	  if (!option) return { estimates: { impliedVolatility: { kind: 'NotApplicable' }, shareEquivalent: stockShareEquivalent(held.quantity), split: { kind: 'NotApplicable' }, rate: null, days: null } };
   266	  const session = option.sessions[index]!;
   267	  return {
   268	    estimates: {
   269	      impliedVolatility: volatilityOf(option.contract, session),
   270	      shareEquivalent: optionShareEquivalent(option.contract, session, held.quantity),
   271	      split: markChangeSplit(option.contract, option.sessions.slice(0, index), session),
   272	      ...rateAndDays(session),
   273	    },
   274	  };
   275	}
   276	
   277	// A271: what a role's crossings remember between sessions: its first crossing, the run it is in, and whether the session before had
   278	// a reading for it.
   279	interface CrossingState {
   280	  first?: ReplayCrossingDate;
```

### 16

```sh
sed -n '440,467p' src/domain/trade-analysis/replay-series.ts | nl -ba -v 440
```

```
   440	    ...(e.extremes && { extremes: e.extremes }),
   441	  };
   442	}
   443	
   444	// A session's frame for an Instrument: a session without it has a Missing Mark for it, a gap, never a crash.
   445	function frameFor(instrument: Instrument, session: ReplaySessionInput): ObservationFrame {
   446	  return (
   447	    session.frames.find((f) => instrumentKey(f.instrument) === instrumentKey(instrument)) ?? {
   448	      instrument,
   449	      tradingDate: session.tradingDate,
   450	      closeInstant: session.closeInstant,
   451	      resolution: { kind: 'Missing' },
   452	    }
   453	  );
   454	}
   455	
   456	// A250: the Position held at the session's close evaluated with that session's frames: the held Instrument's, and for an
   457	// option Trade the Underlying's too, which its Underlying condition reads.
   458	function evaluationOf(state: DerivedTradeState, session: ReplaySessionInput, record: TradeAnalysisRecord): { held: Instrument | undefined; evaluation: TradeEvaluation } {
   459	  const held = state.positions.find((p) => p.openLots.length > 0)?.instrument;
   460	  const instrument = held ?? state.positions[0]?.instrument ?? record.plan.legs[0]!.instrument;
   461	  const frame = frameFor(instrument, session);
   462	  const evaluation =
   463	    instrument.kind === 'Stock'
   464	      ? evaluate({ state, frame })
   465	      : evaluate({ state, frame, underlyingFrame: frameFor({ kind: 'Stock', symbol: record.plan.underlying }, session) });
   466	  return { held, evaluation };
   467	}
```

### 17

```sh
cat -n src/domain/trade-summary.ts
```

```
     1	import type { Instrument, OptionInstrument } from './instrument/index.ts';
     2	import type { DerivedTradeState } from './trade-analysis/index.ts';
     3	import { parseDecimal, Rational } from './values/index.ts';
     4	
     5	// What a Trade holds, structured so the UI formats it as one short text (plan section 2a). Later
     6	// deliverables add variants without changing these. Never stored.
     7	export type TradeSummary =
     8	  | {
     9	      readonly kind: 'Stock';
    10	      readonly direction: 'Long';
    11	      readonly quantity: Rational;
    12	      readonly price: Rational;
    13	    }
    14	  // One option contract held long or short; the premium is the Trade's net cost, not part of the summary (A119).
    15	  | {
    16	      readonly kind: 'Option';
    17	      readonly direction: 'Long' | 'Short';
    18	      readonly contracts: Rational;
    19	      readonly expiration: string;
    20	      readonly strike: string;
    21	      readonly right: 'Call' | 'Put';
    22	    };
    23	
    24	export function optionSummary(instrument: OptionInstrument, direction: 'Long' | 'Short', contracts: Rational): TradeSummary {
    25	  return { kind: 'Option', direction, contracts, expiration: instrument.expiration, strike: instrument.strike, right: instrument.right };
    26	}
    27	
    28	const decimal = (text: string): Rational => {
    29	  const parsed = parseDecimal(text);
    30	  if (!parsed.ok) throw new Error(`not a decimal: ${text}`);
    31	  return parsed.value;
    32	};
    33	
    34	// The Plan's total quantity at its first Planned Leg's intended entry (D2 plans are one Long Stock leg).
    35	// The one computation of a Planned Trade Summary: the list and Detail read model and the confirmed
    36	// Detail all call it.
    37	export function plannedLongStockSummary(
    38	  legs: readonly { readonly quantity: string; readonly intendedEntry: string }[],
    39	): TradeSummary {
    40	  return {
    41	    kind: 'Stock',
    42	    direction: 'Long',
    43	    quantity: legs.map((l) => decimal(l.quantity)).reduce((a, b) => a.add(b), Rational.of(0n)),
    44	    price: decimal(legs[0]!.intendedEntry),
    45	  };
    46	}
    47	
    48	const magnitude = (value: Rational) => (value.compare(Rational.of(0n)) < 0 ? Rational.of(0n).sub(value) : value);
    49	
    50	// A Planned Trade's Summary, by the contract its first Planned Leg names: an option's direction and total contracts,
    51	// otherwise Long Stock. The coordinator and the confirmed Detail both call it.
    52	export function plannedTradeSummary(
    53	  legs: readonly { readonly side: 'Long' | 'Short'; readonly instrument: Instrument; readonly quantity: string; readonly intendedEntry: string }[],
    54	): TradeSummary {
    55	  const first = legs[0]!;
    56	  if (first.instrument.kind !== 'Option') return plannedLongStockSummary(legs);
    57	  return optionSummary(first.instrument, first.side, magnitude(legs.map((l) => decimal(l.quantity)).reduce((a, b) => a.add(b), Rational.of(0n))));
    58	}
    59	
    60	// The entered quantity (every Buy; Sells are not entered quantity) at its quantity-weighted entry price, fees
    61	// excluded: what a Closed Trade traded, once no Lot is open (decision 48). None without a Buy.
    62	export function closedLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
    63	  const buys = derived.facts.filter((fact) => fact.action === 'Buy');
    64	  const sum = (values: readonly Rational[]) => values.reduce((a, b) => a.add(b), Rational.of(0n));
    65	  const quantity = sum(buys.map((fact) => decimal(fact.quantity)));
    66	  if (quantity.compare(Rational.of(0n)) === 0) return undefined;
    67	  return { kind: 'Stock', direction: 'Long', quantity, price: sum(buys.map((fact) => decimal(fact.quantity).mul(decimal(fact.price)))).div(quantity) };
    68	}
    69	
    70	// What a Trade holds now, by the contract its first Planned Leg names: an option's open contracts, long or short by
    71	// their sign; otherwise the open Long Stock. None when flat. The one builder for the lists and the Review.
    72	export function openTradeSummary(instrument: Instrument, derived: DerivedTradeState): TradeSummary | undefined {
    73	  if (instrument.kind !== 'Option') return openLongStockSummary(derived);
    74	  const held = derived.positions.flatMap((p) => p.openLots).reduce((a, lot) => a.add(lot.quantity), Rational.of(0n));
    75	  const zero = Rational.of(0n);
    76	  return held.compare(zero) === 0 ? undefined : optionSummary(instrument, held.compare(zero) < 0 ? 'Short' : 'Long', magnitude(held));
    77	}
    78	
    79	// The open quantity at the quantity-weighted Open Lot price, fees excluded; none without open quantity.
    80	export function openLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
    81	  const sum = (values: readonly Rational[]) => values.reduce((a, b) => a.add(b), Rational.of(0n));
    82	  const lots = derived.positions.flatMap((p) => p.openLots);
    83	  const quantity = sum(lots.map((l) => l.quantity));
    84	  if (quantity.compare(Rational.of(0n)) === 0) return undefined;
    85	  return { kind: 'Stock', direction: 'Long', quantity, price: sum(lots.map((l) => l.quantity.mul(l.price))).div(quantity) };
    86	}
```

### 18

```sh
grep -n "termsOf\|ReplayPlanLeg\|legs\[0\]\|plan\.legs" src/domain/trade-analysis/replay-series.ts src/domain/trade-analysis/replay-estimates.ts src/domain/trade-analysis/evaluate.ts src/domain/trade-analysis/derive.ts
```

```
src/domain/trade-analysis/replay-series.ts:107:export interface ReplayPlanLeg {
src/domain/trade-analysis/replay-series.ts:125:  readonly legs: readonly ReplayPlanLeg[];
src/domain/trade-analysis/replay-series.ts:187:  const terms = termsOf(input.record, whole.baseline);
src/domain/trade-analysis/replay-series.ts:240:  const instrument = record.plan.legs[0]?.instrument;
src/domain/trade-analysis/replay-series.ts:328:function termsOf(record: TradeAnalysisRecord, baseline: PlanBaseline): ReplayPlanTerms {
src/domain/trade-analysis/replay-series.ts:329:  const legs = record.plan.legs.map((leg): ReplayPlanLeg => {
src/domain/trade-analysis/replay-series.ts:349:  const shortLegs = new Set(record.plan.legs.filter((l) => l.side === 'Short').map((l) => l.factId));
src/domain/trade-analysis/replay-series.ts:359:        const leg = terms.legs[record.plan.legs.findIndex((l) => l.factId === e.intent.plannedLegId)];
src/domain/trade-analysis/replay-series.ts:460:  const instrument = held ?? state.positions[0]?.instrument ?? record.plan.legs[0]!.instrument;
src/domain/trade-analysis/derive.ts:435:  const legs = new Set(record.plan.legs.map((l) => l.factId));
src/domain/trade-analysis/derive.ts:746:    const filled = record.plan.legs.every((leg) => (entered.get(leg.factId)?.compare(plannedContracts(leg)) ?? -1) >= 0);
src/domain/trade-analysis/derive.ts:776:  const leg = plan.legs[0]!;
src/domain/trade-analysis/derive.ts:825:  return plan.legs.map((leg) => {
src/domain/trade-analysis/derive.ts:845:  return record.plan.legs.flatMap((leg) => {
src/domain/trade-analysis/derive.ts:880:  return record.plan.legs.flatMap((leg): ExpectedDeviation[] => {
src/domain/trade-analysis/derive.ts:1072:  const opens = opensOf(record.plan.legs);
src/domain/trade-analysis/derive.ts:1122:    extremes: record.plan.legs.some((l) => l.instrument.kind === 'Option' && l.side === 'Short') ? 'Main' : 'Remote',
```

### 19

```sh
grep -n "function termsOf" -A 22 src/domain/trade-analysis/replay-series.ts
```

```
328:function termsOf(record: TradeAnalysisRecord, baseline: PlanBaseline): ReplayPlanTerms {
329-  const legs = record.plan.legs.map((leg): ReplayPlanLeg => {
330-    const quantity = decimal(leg.quantity);
331-    return { instrument: leg.instrument, side: leg.side, quantity: quantity.compare(ZERO) < 0 ? ZERO.sub(quantity) : quantity, entryPrice: decimal(leg.intendedEntry) };
332-  });
333-  const conditionOf = (role: 'Stop' | 'Target') => (b: ConditionBasis): ReplayPlanCondition => ({
334-    role,
335-    priceOf: b.condition.kind === 'StructureValue' ? 'Option' : 'Underlying',
336-    price: decimal(b.condition.price),
337-    pnlIfHit: role === 'Stop' ? ZERO.sub(b.distance) : b.distance,
338-  });
339-  return { legs, conditions: [...baseline.stopBasis.map(conditionOf('Stop')), ...baseline.targetBasis.map(conditionOf('Target'))] };
340-}
341-
342-// A251: one marker per Position Change, in fact order (Economic Time, then Recorded Sequence), made from the fills up to
343-// the session's close, as `derive` keeps them at that cutoff: a Position Change straddling the close shows only its
344-// earlier fills there. Its effect compares the open quantity before and after it, in magnitude.
345-function markersOf(record: TradeAnalysisRecord, cutoff: Instant, terms: ReplayPlanTerms): readonly ReplayMarker[] {
346-  const upTo = (at: Instant) => Temporal.Instant.compare(at, cutoff) <= 0;
347-  const byFactOrder = (a: { economicTime: Instant; recordedSequence: number }, b: { economicTime: Instant; recordedSequence: number }) =>
348-    Temporal.Instant.compare(a.economicTime, b.economicTime) || a.recordedSequence - b.recordedSequence;
349-  const shortLegs = new Set(record.plan.legs.filter((l) => l.side === 'Short').map((l) => l.factId));
350-  let open = ZERO;
```

### 20

```sh
cat -n src/domain/trade-analysis/replay-estimates.ts | sed -n '1,25p'
```

```
     1	// D9 A258, A259, P121: the estimates of one option session, from exact inputs read once into plain numbers (the conversion goes one
     2	// way). This file alone reads option-pricing; replay-series.ts alone reads this file.
     3	import type { OptionInstrument } from '../instrument/index.ts';
     4	import { impliedVolatility, optionDelta, optionPrice, rateForDays } from '../option-pricing/index.ts';
     5	import type { Rational } from '../values/index.ts';
     6	import type { Estimate, EstimateSplit } from './estimate.ts';
     7	
     8	// One session's exact inputs for an option: its days to expiration (the Instrument module's count) and the two Marks, null where missing.
     9	export interface EstimateSession {
    10	  readonly date: string;
    11	  readonly days: number;
    12	  readonly underlying: Rational | null;
    13	  readonly mark: Rational | null;
    14	}
    15	
    16	const toNumber = (value: Rational): number => Number(value.numerator) / Number(value.denominator);
    17	
    18	// The Marks of a session that has both, as numbers.
    19	function marksOf(session: EstimateSession): { readonly underlying: number; readonly mark: number } | null {
    20	  return session.underlying && session.mark ? { underlying: toNumber(session.underlying), mark: toNumber(session.mark) } : null;
    21	}
    22	
    23	// A258: the volatility (a fraction) that explains the session's Mark, or why there is none.
    24	export function volatilityOf(option: OptionInstrument, session: EstimateSession): Estimate {
    25	  const marks = marksOf(session);
```

### 21

```sh
grep -n "legs" src/domain/trade-analysis/plan.ts src/domain/trade-analysis/derive.ts | head -60
```

```
src/domain/trade-analysis/plan.ts:22:  readonly legs: readonly PlannedLegInput[];
src/domain/trade-analysis/plan.ts:125:    legs: plan.legs.map((leg, i) => ({
src/domain/trade-analysis/plan.ts:236:  const shapeMismatch = !matchesShape(plan.legs, input.strategyShape);
src/domain/trade-analysis/plan.ts:241:    const first = plan.legs[0];
src/domain/trade-analysis/plan.ts:245:  const first = plan.legs[0];
src/domain/trade-analysis/plan.ts:247:  // A mismatched Plan's legs don't fill the Strategy, so only the shape mismatch is reported for it.
src/domain/trade-analysis/plan.ts:258:  for (const leg of plan.legs) {
src/domain/trade-analysis/plan.ts:273:  const leg = plan.legs[0]!;
src/domain/trade-analysis/plan.ts:328:  const leg = plan.legs[0]!;
src/domain/trade-analysis/derive.ts:58:    readonly legs: readonly (PlannedLegInput & { readonly factId: string })[];
src/domain/trade-analysis/derive.ts:435:  const legs = new Set(record.plan.legs.map((l) => l.factId));
src/domain/trade-analysis/derive.ts:445:      if (!legs.has(e.intent.plannedLegId)) findings.push({ ...described(e), reason: 'UnknownPlannedLeg' });
src/domain/trade-analysis/derive.ts:485:function opensOf(legs: TradeAnalysisRecord['plan']['legs']): Opens {
src/domain/trade-analysis/derive.ts:486:  const short = new Set(legs.filter((l) => l.side === 'Short').map((l) => l.factId));
src/domain/trade-analysis/derive.ts:746:    const filled = record.plan.legs.every((leg) => (entered.get(leg.factId)?.compare(plannedContracts(leg)) ?? -1) >= 0);
src/domain/trade-analysis/derive.ts:776:  const leg = plan.legs[0]!;
src/domain/trade-analysis/derive.ts:825:  return plan.legs.map((leg) => {
src/domain/trade-analysis/derive.ts:845:  return record.plan.legs.flatMap((leg) => {
src/domain/trade-analysis/derive.ts:880:  return record.plan.legs.flatMap((leg): ExpectedDeviation[] => {
src/domain/trade-analysis/derive.ts:1072:  const opens = opensOf(record.plan.legs);
src/domain/trade-analysis/derive.ts:1122:    extremes: record.plan.legs.some((l) => l.instrument.kind === 'Option' && l.side === 'Short') ? 'Main' : 'Remote',
```

### 22

```sh
sed -n '47,110p' src/domain/trade-analysis/derive.ts | nl -ba -v 47
```

```
    47	export interface TradeAnalysisRecord {
    48	  readonly tradeId: string;
    49	  readonly factRevision: number;
    50	  readonly storedLifecycle: LifecycleState;
    51	  readonly plan: {
    52	    readonly economicTime: Instant;
    53	    readonly underlying: string;
    54	    readonly thesis: string;
    55	    readonly invalidation: string;
    56	    // A long option Plan's Exercise Intent (A100); absent for stock and the Cash-Secured Put.
    57	    readonly exerciseIntent?: 'Authorized' | 'NotAuthorized';
    58	    readonly legs: readonly (PlannedLegInput & { readonly factId: string })[];
    59	    readonly stops: readonly (ConditionInput & { readonly factId: string })[];
    60	    readonly targets: readonly (ConditionInput & { readonly factId: string })[];
    61	  };
    62	  readonly positionChanges: readonly PositionChangeFact[];
    63	  // Recorded Deviation occurrences, authoritative in Trade Record; absent means none recorded.
    64	  readonly recordedDeviations?: readonly RecordedDeviation[];
    65	  // The Close Reason a terminal Position Change was recorded with (D6 A85); absent while no fact
    66	  // has one.
    67	  readonly closeReason?: {
    68	    readonly factId: string;
    69	    readonly recordedSequence: number;
    70	    readonly closeReasonId: string;
    71	    readonly terminalPositionChangeId: string;
    72	  };
    73	  // The stored Terminal Time of a Closed Trade: the terminal Position Change's Economic Time (A87).
    74	  readonly terminalTime?: Instant;
    75	}
    76	
    77	// A prepared candidate's canonical digest and the before-state record: the reconciliation is bound
    78	// to the digest and to the before-state's stored lifecycle and recorded occurrences, which the
    79	// candidate leaves unchanged until it is applied.
    80	export interface CandidateBinding {
    81	  readonly digest: string;
    82	  readonly before: TradeAnalysisRecord;
    83	}
    84	
    85	export interface TradeDerivationInput {
    86	  readonly record: TradeAnalysisRecord;
    87	  // Present when record is a prepared candidate.
    88	  readonly candidate?: CandidateBinding;
    89	  // The economic cutoff: only facts at or before it count. Absent means every effective fact.
    90	  readonly cutoff?: Instant;
    91	  // The date (YYYY-MM-DD) of the Marks required for remaining quantity; supplied by the coordinator,
    92	  // since analysis knows no calendar. Absent means no observation is required.
    93	  readonly valuationDate?: string;
    94	}
    95	
    96	// An exact Mark required on the valuation date for an Instrument with remaining quantity; it is
    97	// relevant from the Instrument's exposure start.
    98	export interface ObservationRequirement {
    99	  readonly instrument: ExecutionFact['instrument'];
   100	  readonly valuationDate: string;
   101	  readonly earliestRelevance: Instant;
   102	}
   103	
   104	// An open option contract's standing against its expiration date (P81): Live before it, DueToday on
   105	// it (Settlement Due, P25), PastExpiration after it.
   106	export type ContractStatus = 'Live' | 'DueToday' | 'PastExpiration';
   107	export interface ContractStatusEntry {
   108	  readonly instrument: OptionInstrument;
   109	  readonly status: ContractStatus;
   110	}
```

### 23

```sh
grep -rln "trade-analysis" src tools tests e2e --include=*.ts --include=*.tsx | grep -v "^src/domain/trade-analysis/" | sort
```

```
(eval):1: no matches found: --include=*.ts
```

### 24

```sh
grep -rn "trade-analysis/[a-z-]*\.ts'" src tools tests e2e --include=*.ts --include=*.tsx | grep -v "^src/domain/trade-analysis/" | grep -v "trade-analysis/index.ts"
```

```
(eval):1: no matches found: --include=*.ts
```

### 25

```sh
grep -rn "UncoveredObservation\|ContractStatusEntry\|contractStatusesOf" src tools tests --include=*.ts --include=*.tsx
```

```
(eval):1: no matches found: --include=*.ts
```

### 26

```sh
grep -rln "trade-analysis" src tools tests e2e --include='*.ts' --include='*.tsx' | grep -v "^src/domain/trade-analysis/" | sort
```

```
e2e/d9/support.ts
e2e/d9ar/cards.spec.ts
e2e/d9ar/support.ts
src/app/bench-generator.ts
src/app/types.ts
src/coordinators/daily-review/card-kinds.test.ts
src/coordinators/daily-review/daily-review.test.ts
src/coordinators/daily-review/daily-review.ts
src/coordinators/daily-review/decisions.test.ts
src/coordinators/daily-review/exit-carry.ts
src/coordinators/daily-review/meter.test.ts
src/coordinators/daily-review/pnl.test.ts
src/coordinators/daily-review/types.ts
src/coordinators/replay/assemble-replay.test.ts
src/coordinators/replay/assemble-replay.ts
src/coordinators/settlement.ts
src/coordinators/trade-views/closed-views.test.ts
src/coordinators/trade-views/current-evaluation.test.ts
src/coordinators/trade-views/open-order.test.ts
src/coordinators/trade-views/open-views.test.ts
src/coordinators/trade-views/replay-trade.test.ts
src/coordinators/trade-views/replay-view.ts
src/coordinators/trade-views/trade-summary.test.ts
src/coordinators/trade-views/trade-views.ts
src/coordinators/trade-workflows/record-position-change-options.test.ts
src/coordinators/trade-workflows/record-position-change.test.ts
src/coordinators/trade-workflows/record-position-change.ts
src/coordinators/trade-workflows/sale-measure.ts
src/coordinators/trade-workflows/trade-workflows.ts
src/coordinators/trade-workflows/types.ts
src/coordinators/valuation/attention.test.ts
src/coordinators/valuation/attention.ts
src/coordinators/valuation/dated-line.ts
src/coordinators/valuation/meter.test.ts
src/coordinators/valuation/meter.ts
src/coordinators/valuation/plan-exit-facts.ts
src/coordinators/valuation/value-trade.test.ts
src/coordinators/valuation/value-trade.ts
src/coordinators/workspace/restore.ts
src/domain/option-pricing/index.ts
src/domain/trade-summary.ts
src/modules/trade-record/close.test.ts
src/modules/trade-record/option-record.test.ts
src/modules/trade-record/option-section.test.ts
src/modules/trade-record/position-change.test.ts
src/modules/trade-record/records.ts
src/modules/trade-record/section.test.ts
src/modules/trade-record/section.ts
src/modules/trade-record/trade-record.ts
src/persistence/rebuild.ts
src/ui/screens/form-issues.tsx
tests/integration/d9/estimates.test.ts
tests/integration/d9/gaps.test.ts
tests/integration/d9/lifetime.test.ts
tests/integration/d9/meter.test.ts
tests/integration/d9/query-count.test.ts
tests/integration/d9/replay.test.ts
tests/integration/d9/review.test.ts
tests/integration/d9/scaling.test.ts
tests/integration/d9/support.ts
tests/integration/d95/now-box.test.ts
tests/integration/d95/plan-terms.test.ts
tests/integration/d95/pnl.test.ts
tests/integration/d9ar/final.test.ts
tests/integration/d9ar/odds.test.ts
tests/integration/d9ar/plan-comparison.test.ts
tests/integration/d9ar/query-count.test.ts
tests/integration/d9ar/support.ts
tests/integration/d9r2/open.test.ts
tests/integration/d9r2/query-count.test.ts
tests/integration/d9r2/save-many.test.ts
tests/integration/d9r2/support.ts
tests/support/closed-detail-fixtures.ts
tests/support/closed-trade-review-fixture.ts
tests/support/exit-result-fixtures.ts
tests/support/open-detail-fixtures.ts
tests/support/option-detail-fixtures.ts
tests/support/option-trade-fixtures.ts
tests/support/payoff-fixtures.ts
tests/support/replay-series-app.ts
tests/support/replay-series-stack.ts
tests/support/replay-view-fields.ts
tests/support/review-fixture.ts
tools/condition-rules.test.ts
tools/estimate-rules.test.ts
```

### 27

```sh
grep -rn "trade-analysis/[a-z-]*\.ts'" src tools tests e2e --include='*.ts' --include='*.tsx' | grep -v "^src/domain/trade-analysis/" | grep -v "trade-analysis/index.ts"
```

```
src/coordinators/daily-review/pnl.test.ts:4:import { R_BREN_U } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/daily-review/meter.test.ts:5:import { R_BREN_U } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/daily-review/meter.test.ts:6:import { R_AXIO_D } from '../../domain/trade-analysis/reference-trade.ts';
src/coordinators/trade-views/replay-trade.test.ts:3:import { BREN_CALL, DALE_PUT, OC2_CONTRACT, K_SALE, R_BREN_U, R_DALE_U } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/trade-views/replay-trade.test.ts:4:import { REPLAY_SESSION_DATES, type ReplayTestSeries } from '../../domain/trade-analysis/reference-trade.ts';
src/coordinators/daily-review/daily-review.test.ts:8:import { BREN_CALL, CORV_PUT, K_SALE, R_BREN_U, R_CORV_D } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/daily-review/daily-review.test.ts:11:import { REPLAY_SESSION_DATES } from '../../domain/trade-analysis/reference-trade.ts';
src/coordinators/trade-views/open-order.test.ts:6:import { R_BREN_U } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/valuation/attention.test.ts:3:import { evaluate, type ObservationFrame, type UncoveredObservation } from '../../domain/trade-analysis/evaluate.ts';
src/coordinators/valuation/attention.test.ts:4:import { PC1, PC2, referenceRecord } from '../../domain/trade-analysis/reference-trade.ts';
src/coordinators/valuation/meter.ts:2:import type { TradeStandingReading } from '../../domain/trade-analysis/evaluate.ts';
src/coordinators/valuation/meter.test.ts:4:import { evaluate, type ObservationFrame, type TradeEvaluation } from '../../domain/trade-analysis/evaluate.ts';
src/coordinators/valuation/meter.test.ts:5:import { R_BREN_U, R_CORV_D, R_DALE_D } from '../../domain/trade-analysis/option-trade.ts';
src/coordinators/valuation/meter.test.ts:6:import { REPLAY_SESSION_DATES, type ReplayTestSeries } from '../../domain/trade-analysis/reference-trade.ts';
tools/estimate-rules.test.ts:26:  it('should reject an import of domain/option-pricing from any file but trade-analysis/replay-estimates.ts', () => {
tools/estimate-rules.test.ts:28:    for (const path of ['src/domain/trade-analysis/replay-series.ts', 'src/domain/trade-analysis/evaluate.ts', 'src/coordinators/replay/replay.ts', 'src/ui/cockpit/replay/frame.tsx', 'tools/anything.ts']) {
tools/estimate-rules.test.ts:33:    expect(hits('src/domain/trade-analysis/replay-estimates.ts', "import { priceOption } from '../option-pricing/index.ts';")).toEqual([]);
tools/estimate-rules.test.ts:38:      ['src/domain/trade-analysis/evaluate.ts', "import { estimatesOf } from './replay-estimates.ts';"],
tools/estimate-rules.test.ts:39:      ['src/coordinators/replay/replay.ts', "import { estimatesOf } from '../../domain/trade-analysis/replay-estimates.ts';"],
tools/estimate-rules.test.ts:40:      ['src/ui/cockpit/replay/frame.tsx', "import type { ReplayEstimates } from '../../../domain/trade-analysis/replay-estimates.ts';"],
tools/estimate-rules.test.ts:41:      ['src/domain/option-pricing/price.ts', "import { estimatesOf } from '../trade-analysis/replay-estimates.ts';"],
tools/estimate-rules.test.ts:47:    expect(hits('src/domain/trade-analysis/replay-series.ts', "import { estimatesOf } from './replay-estimates.ts';")).toEqual([]);
tools/estimate-rules.test.ts:68:      const found = hits('src/domain/trade-analysis/replay-estimates.ts', source);
tools/estimate-rules.test.ts:72:    expect(hits('src/domain/trade-analysis/replay-estimates.ts', "import type { Rational } from '../values/index.ts';")).toEqual([]);
tools/estimate-rules.test.ts:73:    expect(hits('src/domain/trade-analysis/replay-series.ts', "import { parseDecimal, Rational } from '../values/index.ts';")).toEqual([]);
tools/estimate-rules.test.ts:80:    for (const source of ["import { priceOption } from '../../domain/option-pricing/price.ts';", "import { priceOption } from '../../domain/option-pricing/index.ts';", "import { estimatesOf } from '../../domain/trade-analysis/replay-estimates.ts';"]) {
tools/estimate-rules.test.ts:89:    for (const path of ['src/domain/trade-analysis/replay-series.ts', 'src/domain/trade-analysis/evaluate.ts', 'src/coordinators/replay/replay.ts', 'src/ui/cockpit/replay/frame.tsx', 'tools/anything.ts']) {
tools/estimate-rules.test.ts:94:    expect(hits('src/domain/trade-analysis/replay-estimates.ts', source)).toEqual([]);
tools/estimate-rules.test.ts:103:      ['src/domain/trade-analysis/evaluate.ts', "const m = await import('./replay-estimates.ts');"],
tools/estimate-rules.test.ts:104:      ['src/coordinators/replay/replay.ts', "const m = await import('../../domain/trade-analysis/replay-estimates.ts');"],
tools/estimate-rules.test.ts:105:      ['src/domain/option-pricing/price.ts', "const m = await import('../trade-analysis/replay-estimates.ts');"],
tools/estimate-rules.test.ts:111:    expect(hits('src/domain/trade-analysis/replay-series.ts', "const m = await import('./replay-estimates.ts');")).toEqual([]);
tools/estimate-rules.test.ts:117:    const found = hits('src/domain/trade-analysis/evaluate.ts', 'const = ;');
tests/integration/d9/query-count.test.ts:6:import { R_BREN_U, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/query-count.test.ts:7:import { R_AXIO_U } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9/lifetime.test.ts:4:import { DALE_PUT, K_SALE, R_DALE_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/lifetime.test.ts:5:import { REPLAY_SESSION_DATES } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9/review.test.ts:7:import { BREN_CALL, R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/review.test.ts:8:import { REPLAY_SESSION_DATES } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9/scaling.test.ts:4:import { R_AXIO_D, R_AXIO_U } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9/estimates.test.ts:7:import { BREN_CALL, R_BREN_U, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/estimates.test.ts:8:import { R_AXIO_U, type ReplayTestSeries } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9ar/odds.test.ts:5:import { R_BREN_U, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9ar/odds.test.ts:6:import { R_AXIO_D } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9/gaps.test.ts:4:import { CORV_PUT, R_CORV_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/replay.test.ts:4:import { R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/replay.test.ts:5:import { REPLAY_SESSION_DATES } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9ar/plan-comparison.test.ts:5:import { BREN_CALL, DALE_PUT, R_BREN_U, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9ar/plan-comparison.test.ts:6:import { AXIO, R_AXIO_D, R_AXIO_U } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9ar/final.test.ts:5:import { DALE_PUT, K_SALE, R_BREN_U, R_DALE_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/meter.test.ts:6:import { R_BREN_U, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9/meter.test.ts:7:import { R_AXIO_U } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9ar/query-count.test.ts:7:import { R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9r2/save-many.test.ts:6:import { CORV_PUT, DALE_PUT, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9r2/query-count.test.ts:4:import { R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9r2/support.ts:5:import { R_AXIO_U, type ReplayTestSeries } from '../../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d9r2/support.ts:6:import { R_CORV_D } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d9r2/open.test.ts:6:import { CORV_PUT } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d95/pnl.test.ts:4:import { R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/integration/d95/now-box.test.ts:4:import { BREN_CALL, R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/support/open-detail-fixtures.ts:14:import { LEG_ID, referenceRecord } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/support/open-detail-fixtures.ts:21:export { execution, PC1, PC2, PC3, positionChange, X1, X2 } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/integration/d95/plan-terms.test.ts:5:import { R_BREN_U } from '../../../src/domain/trade-analysis/option-trade.ts';
tests/support/replay-series-app.ts:5:import { REPLAY_SESSION_DATES, type ReplayTestSeries } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/support/option-detail-fixtures.ts:8:import { ocRecord, os2Record, osRecord, OC_CONTRACT, OS_CONTRACT, OS2_CONTRACT } from '../../src/domain/trade-analysis/option-trade.ts';
tests/support/closed-detail-fixtures.ts:5:import { referenceRecord } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/support/replay-view-fields.ts:6:import { oddsOf as domainOddsOf } from '../../src/domain/trade-analysis/evaluate.ts';
tests/support/replay-series-stack.ts:2:import { REPLAY_SESSION_DATES, type ReplayTestSeries } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/support/exit-result-fixtures.ts:4:import { PC1, PC2, positionChange, referenceRecord, sellExecution, X1, X2 } from '../../src/domain/trade-analysis/reference-trade.ts';
tests/support/payoff-fixtures.ts:5:import { expirationValueAt } from '../../src/domain/trade-analysis/payoff.ts';
tests/support/option-trade-fixtures.ts:3:import { OC_CONTRACT, OC_E1, OC_PC1, OC_PC2, OC_X1, ocChange, ocRecord, opChange, opRecord, OS_CONTRACT, OS_ES, OS_S1, OS2_S1, osChange, osRecord } from '../../src/domain/trade-analysis/option-trade.ts';
e2e/d9ar/cards.spec.ts:2:import { REPLAY_SESSION_DATES } from '../../src/domain/trade-analysis/reference-trade.ts';
e2e/d9/support.ts:8:import { K_SALE, R_BREN_U, R_CORV_D, R_DALE_D, R_DALE_U } from '../../src/domain/trade-analysis/option-trade.ts';
e2e/d9/support.ts:9:import { R_AXIO_D, R_AXIO_U, REPLAY_SESSION_DATES } from '../../src/domain/trade-analysis/reference-trade.ts';
e2e/d9ar/support.ts:5:import { REPLAY_SESSION_DATES } from '../../src/domain/trade-analysis/reference-trade.ts';
e2e/d9ar/support.ts:6:import { R_DALE_D } from '../../src/domain/trade-analysis/option-trade.ts';
```

### 28

```sh
grep -rn "UncoveredObservation\|ContractStatusEntry\|contractStatusesOf" src tools tests --include='*.ts' --include='*.tsx'
```

```
src/coordinators/valuation/attention.test.ts:3:import { evaluate, type ObservationFrame, type UncoveredObservation } from '../../domain/trade-analysis/evaluate.ts';
src/coordinators/valuation/attention.test.ts:39:const uncovered: UncoveredObservation = { instrument: XYZ, date: '2026-10-12' };
src/coordinators/valuation/attention.test.ts:43:const attentionFor = (observation: ObservationFrame | UncoveredObservation) => attentionOf(state(), evaluate({ state: state(), frame: observation }), []);
src/domain/trade-analysis/evaluate.ts:31:export interface UncoveredObservation {
src/domain/trade-analysis/evaluate.ts:85:  readonly frame: ObservationFrame | UncoveredObservation;
src/domain/trade-analysis/evaluate.ts:86:  readonly underlyingFrame?: ObservationFrame | UncoveredObservation;
src/domain/trade-analysis/derive.ts:107:export interface ContractStatusEntry {
src/domain/trade-analysis/derive.ts:393:  readonly contractStatuses: readonly ContractStatusEntry[];
src/domain/trade-analysis/derive.ts:665:export function contractStatusesOf(positions: readonly InstrumentPosition[], valuationDate: string): ContractStatusEntry[] {
src/domain/trade-analysis/derive.ts:681:  statuses: readonly ContractStatusEntry[],
src/domain/trade-analysis/derive.ts:1085:  const contractStatuses = input.valuationDate === undefined ? [] : contractStatusesOf(positions, input.valuationDate);
```

### 29

```sh
grep -rnE "\bevaluate\(" src tools --include='*.ts' --include='*.tsx' | grep -v '\.test\.tsx\?:' | grep -v '^tests/' | grep -v '^e2e/'
```

```
src/coordinators/valuation/dated-line.ts:55:  return { tradingDate: source.tradingDate, evaluation: evaluate({ state: atClose, frame: datedFrame, ...(underlying && { underlyingFrame: underlying }) }) };
src/coordinators/valuation/value-trade.ts:98:  const evaluation = evaluate({ state, frame: asOfToday(read.frame), ...(read.underlyingFrame && { underlyingFrame: asOfToday(read.underlyingFrame) }) });
src/coordinators/valuation/value-trade.ts:122:    return { kind: 'Valued', state, evaluation: evaluate({ state, frame, ...(underlyingFrame && { underlyingFrame }) }), settlement: [], gaps: [] };
src/coordinators/valuation/value-trade.ts:130:  const evaluation = evaluate({ state, frame, ...(underlyingFrame && { underlyingFrame }), ...(session.nextSessionDate !== undefined && { nextSessionDate: session.nextSessionDate }) });
src/delivery/readiness.ts:206:  let state = await evaluate();
src/delivery/readiness.ts:210:      state = await evaluate();
src/domain/trade-analysis/evaluate.ts:271:export function evaluate(input: TradeEvaluationInput): TradeEvaluation {
src/domain/trade-analysis/replay-series.ts:464:      ? evaluate({ state, frame })
src/domain/trade-analysis/replay-series.ts:465:      : evaluate({ state, frame, underlyingFrame: frameFor({ kind: 'Stock', symbol: record.plan.underlying }, session) });
tools/ui-screenshots.ts:83:    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
tools/ui-screenshots.ts:85:    await page.evaluate(() => {
tools/bench-run.ts:165:  const rendered = await table.evaluate((t: HTMLTableElement) => ({
tools/bench-run.ts:235:  const stored = await page.evaluate(
tools/bench-run.ts:274:  const rendered = await table.evaluate((t: HTMLTableElement) =>
tools/bench-run.ts:410:  const waiting = await page.evaluate((r: Rendered) => {
tools/bench-run.ts:438:  const pressed = await page.evaluate(() => (window as unknown as { __cardPress?: number }).__cardPress);
tools/bench-run.ts:623:    launchToMark.push((await coldPage.evaluate(() => (window as unknown as { __realPerf: Performance }).__realPerf.timeOrigin)) + interactive - launched);
tools/bench-run.ts:635:  await warmPage.evaluate(() => {
tools/bench-run.ts:641:    await warmPage.evaluate(() => (window as unknown as { __realPerf: Performance }).__realPerf.clearMarks('tj:open-list-ready'));
tools/bench-run.ts:644:    const pressed = await warmPage.evaluate(() => (window as unknown as { __benchPress: number }).__benchPress);
tools/bench-partial.ts:39:  const read = await page.evaluate(async () => {
tools/bench-partial.ts:97:  await page.evaluate(async () => {
tools/bench-partial.ts:109:  const left = await page.evaluate(async () => ({ registrations: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).length }));
tools/bench/browser.ts:49:export const usageNow = (page: Page): Promise<number> => page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
tools/bench/browser.ts:53:  await page.evaluate((interval) => {
tools/bench/browser.ts:67:      page.evaluate(() => {
tools/bench-expected-rows.ts:29:  const rendered = await table.evaluate((t: HTMLTableElement) => ({
tools/bench/pin.ts:17:  const seen = await page.evaluate(() => ({
tools/capacity/measure-basis.ts:31:      const result = await page.evaluate(([plans, open]) => window.measureCapacity!(plans, open), [PLANS, OPEN_TRADES] as const);
```

### 30

```sh
grep -rnE "\bderive\(" src tools --include='*.ts' --include='*.tsx' | grep -v '\.test\.tsx\?:' | grep -v '^tests/' | grep -v '^e2e/'
```

```
src/coordinators/trade-workflows/trade-workflows.ts:121:      const derived = derive({ record: prepared.analysisInput });
src/coordinators/trade-workflows/trade-workflows.ts:140:      const derivation = derive({ record: trade });
src/coordinators/trade-workflows/record-position-change.ts:444:  const beforeDerived = derive({ record: prepared.beforeAnalysisInput! });
src/coordinators/trade-workflows/record-position-change.ts:500:    : derive({ record: prepared.analysisInput, candidate: { digest: prepared.digest, before: prepared.beforeAnalysisInput! } });
src/coordinators/trade-workflows/record-position-change.ts:503:  const storedDerived = candidateDerived?.kind === 'IncoherentFacts' ? derive({ record: prepared.beforeAnalysisInput! }) : undefined;
src/coordinators/trade-workflows/record-position-change.ts:546:  const derivation = derive({ record: trade });
src/coordinators/trade-workflows/record-position-change.ts:550:  const beforeDerivation = derive({ record: prepared.beforeAnalysisInput! });
src/coordinators/daily-review/daily-review.ts:427:    return records.map(({ summary, analysis }) => ({ summary, analysis, integrity: derive({ record: analysis }), derivation: derive({ record: analysis, cutoff, valuationDate: reviewDate }) }));
src/coordinators/daily-review/daily-review.ts:929:    const state = derive({ record: analysis });
src/coordinators/trade-views/trade-views.ts:958:        const whole = derive({ record: analysis });
src/coordinators/trade-views/trade-views.ts:1027:          const derived = derive({ record: analysis });
src/coordinators/valuation/value-trade.ts:90:  const state = derive({ record: analysis, valuationDate: session.exchangeDate });
src/coordinators/valuation/value-trade.ts:115:  const open = derive({ record: analysis, ...(options.factsAtClose && { cutoff: session.closeInstant }), valuationDate: session.tradingDate });
src/coordinators/valuation/value-trade.ts:118:    const state = derive({ record: analysis, valuationDate: open.terminalTime!.slice(0, 10) });
src/coordinators/valuation/dated-line.ts:46:  const atClose = derive({ record: analysis, cutoff: source.closeInstant, valuationDate: source.tradingDate });
src/app/bench-generator.ts:652:  const derived = derive({ record, candidate: { digest: build.tradeId, before: record } });
src/modules/trade-record/section.ts:91:      const derived = derive({ record, candidate: { digest: await sha256Hex(canonicalJson(document)), before: record } });
src/domain/trade-analysis/derive.ts:1056:export function derive(input: TradeDerivationInput): DerivationResult {
src/domain/trade-analysis/derive.ts:1086:  const before = input.candidate && derive({ record: input.candidate.before, ...(input.cutoff && { cutoff: input.cutoff }) });
src/domain/trade-analysis/replay-series.ts:184:  const whole = derive({ record: input.record });
src/domain/trade-analysis/replay-series.ts:198:    const state = derive({ record: input.record, cutoff: session.closeInstant, valuationDate: session.tradingDate });
```

### 31

```sh
grep -rnE "plannedLongStockSummary|plannedTradeSummary|closedLongStockSummary|openTradeSummary|openLongStockSummary|optionSummary|trade-summary\.ts|TradeSummary\b" src tools tests e2e --include='*.ts' --include='*.tsx'
```

```
src/ui/screens/closed-card.test.ts:2:import type { OwedTradeSummary } from '../../app/types.ts';
src/ui/screens/closed-card.test.ts:26:} as unknown as Extract<OwedTradeSummary, { readonly kind: 'Closed' }>);
src/ui/screens/ReviewOwedCard.tsx:5:import type { OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, PostSaveReview } from '../../app/types.ts';
src/ui/screens/ReviewOwedCard.tsx:76:  const summary: OwedTradeSummary | undefined = card.summary;
src/ui/screens/closed-card.ts:1:import type { OwedTradeSummary, ReplayStripFigures } from '../../app/types.ts';
src/ui/screens/closed-card.ts:7:export type ClosedSummary = Extract<OwedTradeSummary, { readonly kind: 'Closed' }>;
src/ui/screens/confirmed-detail.ts:1:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/ui/screens/confirmed-detail.ts:29:    summary: plannedTradeSummary(trade.plan.legs),
src/ui/screens/ReviewOwed.test.tsx:14:import type { DailyTradeReview, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, ReviewBinding, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewOwed.test.tsx:197:    const closed = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
src/ui/screens/ReviewOwed.test.tsx:280:  const closedSummary = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
src/coordinators/workspace/restore.ts:9:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/restore.ts:617:          const tradeSummary = { underlying: document.underlying, summary: plannedTradeSummary(analysisInputOf(document).plan.legs) };
src/coordinators/workspace/backup-types.ts:5:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/backup-types.ts:133:  readonly tradeSummary: { readonly underlying: string; readonly summary: TradeSummary };
src/coordinators/daily-review/daily-review.ts:4:import { openTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/daily-review.ts:36:  OwedTradeSummary,
src/coordinators/daily-review/daily-review.ts:338:  const held = openTradeSummary(analysis.plan.legs[0]!.instrument, derivation);
src/coordinators/daily-review/daily-review.ts:346:function owedSummary(lifecycle: LifecycleState, state: DerivedTradeState, analysis: TradeAnalysisRecord, closeReason?: { id: string; label: string }, closeReviewOutcome?: ObligationOutcome): OwedTradeSummary {
src/coordinators/daily-review/daily-review.ts:348:    const position = openTradeSummary(analysis.plan.legs[0]!.instrument, state);
src/coordinators/daily-review/daily-review.ts:379:  const summary = openTradeSummary(contract, valuation.state);
src/coordinators/daily-review/types.ts:6:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/types.ts:28:  readonly summary?: TradeSummary;
src/coordinators/daily-review/types.ts:371:  readonly summary?: TradeSummary;
src/coordinators/daily-review/types.ts:443:export type OwedTradeSummary =
src/coordinators/daily-review/types.ts:473:  | { readonly kind: 'Open'; readonly position?: TradeSummary; readonly entryResolution: EntryResolution };
src/coordinators/daily-review/types.ts:482:  readonly summary?: OwedTradeSummary;
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:34:import type { BrowseRecord, TradeRecord, TradeSummary as RecordSummary } from '../../modules/trade-record/index.ts';
src/coordinators/trade-views/trade-views.ts:58:// Moved to the domain beside plannedLongStockSummary; still reached through this module.
src/coordinators/trade-views/trade-views.ts:59:export type { TradeSummary };
src/coordinators/trade-views/trade-views.ts:73:  readonly summary: TradeSummary;
src/coordinators/trade-views/trade-views.ts:130:  readonly summary?: TradeSummary;
src/coordinators/trade-views/trade-views.ts:182:  readonly summary?: TradeSummary;
src/coordinators/trade-views/trade-views.ts:255:  readonly summary?: TradeSummary;
src/coordinators/trade-views/trade-views.ts:487:const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);
src/coordinators/trade-views/trade-views.ts:490:const openSummaryOf = (analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined =>
src/coordinators/trade-views/trade-views.ts:491:  openTradeSummary(analysis.plan.legs[0]!.instrument, derived);
src/coordinators/trade-views/trade-views.ts:494:function closedSummaryOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined {
src/coordinators/trade-views/trade-views.ts:496:  if (!contract) return closedLongStockSummary(derived);
src/coordinators/trade-views/trade-views.ts:499:  return entered.compare(Rational.of(0n)) === 0 ? undefined : optionSummary(contract, side, entered);
src/coordinators/daily-review/index.ts:2:export type { ActionForm, DailyTradeReview, GetDailyTradeReviewRequest, GetDailyTradeReviewResult, TradeSaveBinding, OpenDailyReviewRequest, IncompleteReason, MarkRow, OpenDailyReviewResult, ReviewBinding, ReviewCompletion, ReviewFamily, ReviewTradeItem, ActionChoice, PostSaveReview, RefreshedEvidence, ReviewNextStep, ReviewProgress, ReflectionSaveBinding, CardProgress, DaySummary, PanelProgress, OwedReflection, MeterReading, Pressure, PressureResult, SliderFigures, WalkedTrade, ResolveReviewDebtRequest, OwedReflectionItem, OwedReflectionsTrade, OwedReflectionsCard, OwedTradeSummary, ReplayStripFigures, ReplayStripRole, SaveDailyReviewRequest, SaveDailyReviewResult, SaveReviewMarksRequest, SaveReviewMarksResult, SavedMark, PostMarksReview, SaveTradeActionRequest, SettleLaterRequest, SettlementItem, ReviewSettlementItem, UnavailableDisclosure } from './types.ts';
src/coordinators/trade-views/index.ts:1:export { createTradeViews, expirationLineOf, feeReconciliationOf, lotMatchViews, type CloseReasonLabel, type ContractExpiration,type ClosedCurrentEvaluation, type ClosedTradeDetail, type ClosedTradeItem, type FeeReconciliation, type IncoherentClosedTradeItem, type LotMatchView, type TradeDetailDebt, type TradeDetailNarrativeItem, type IncoherentOpenTradeItem, type IncoherentPlannedTradeItem, type IncoherentTradeDetail, type OpenTradeDetail, type OpenTradeItem, type PlannedTradeDetail, type PlannedTradeItem, type TradeBrowseItem, type TradeBrowseView, type TradeDetailView, type TradeDetailRequest, type ReadViewResult, type TradeBrowseRequest, type TradeSummary, type TradeViews, type TradeViewsDeps, type ViewBinding } from './trade-views.ts';
src/app/types.ts:95:  TradeSummary,
src/app/types.ts:216:  OwedTradeSummary,
src/modules/trade-record/trade-record.ts:222:export interface TradeSummary {
src/modules/trade-record/trade-record.ts:236:  | { readonly kind: 'Found'; readonly factRevision: number; readonly projection: TradeSummary | TradeAnalysisRecord }
src/modules/trade-record/trade-record.ts:239:export function summaryOf(document: TradeDocument): TradeSummary {
src/modules/trade-record/trade-record.ts:266:      readonly items: readonly (TradeSummary | TradeAnalysisRecord | BrowseRecord)[];
src/modules/trade-record/trade-record.ts:275:  readonly summary: TradeSummary;
src/modules/trade-record/trade-record.test.ts:4:import { createTradeRecord, type ConfirmPlanChange, type TradeSummary } from './index.ts';
src/modules/trade-record/trade-record.test.ts:206:    expect(page.items.map((i) => (i as TradeSummary).tradeId)).toEqual([lateA, lateB, early]);
src/modules/trade-record/trade-record.test.ts:222:    expect(first.items.map((i) => (i as TradeSummary).tradeId)).toEqual([lateA, lateB]);
src/modules/trade-record/trade-record.test.ts:224:    expect(second.kind === 'Page' && second.items.map((i) => (i as TradeSummary).tradeId)).toEqual([early]);
src/modules/trade-record/close.test.ts:6:import { createTradeRecord, type ExecutionFactValue, type PositionChangeChange, type TradeDocument, type TradeFact, type TradeRecord, type TradeSummary } from './index.ts';
src/modules/trade-record/close.test.ts:151:  return page.items.map((item) => (item as TradeSummary).tradeId);
src/modules/trade-record/position-change.test.ts:7:import { createTradeRecord, type ExecutionFactValue, type TradeRecord, type TradeSummary, type PositionChangeChange, type TradeDocument, type TradeFact } from './index.ts';
src/modules/trade-record/position-change.test.ts:511:  return page.items.map((item) => (item as TradeSummary).tradeId);
src/modules/trade-record/index.ts:1:export { analysisInputOf, applyDeviationActions, createTradeRecord, repairedDocument, summaryOf, type BrowseRecord, type GetTradeRecordRequest, type GetTradeRecordResult, type TradeSummary, type TradeRecordPage, type TradeRecordQuery, type DerivedTradeReconciliation, type PrepareTradeChangeResult, type TradeRecordApplyResult, type TradeRecord, type TradeRecordDeps } from './trade-record.ts';
src/domain/trade-summary.ts:7:export type TradeSummary =
src/domain/trade-summary.ts:24:export function optionSummary(instrument: OptionInstrument, direction: 'Long' | 'Short', contracts: Rational): TradeSummary {
src/domain/trade-summary.ts:37:export function plannedLongStockSummary(
src/domain/trade-summary.ts:39:): TradeSummary {
src/domain/trade-summary.ts:52:export function plannedTradeSummary(
src/domain/trade-summary.ts:54:): TradeSummary {
src/domain/trade-summary.ts:56:  if (first.instrument.kind !== 'Option') return plannedLongStockSummary(legs);
src/domain/trade-summary.ts:57:  return optionSummary(first.instrument, first.side, magnitude(legs.map((l) => decimal(l.quantity)).reduce((a, b) => a.add(b), Rational.of(0n))));
src/domain/trade-summary.ts:62:export function closedLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
src/domain/trade-summary.ts:72:export function openTradeSummary(instrument: Instrument, derived: DerivedTradeState): TradeSummary | undefined {
src/domain/trade-summary.ts:73:  if (instrument.kind !== 'Option') return openLongStockSummary(derived);
src/domain/trade-summary.ts:76:  return held.compare(zero) === 0 ? undefined : optionSummary(instrument, held.compare(zero) < 0 ? 'Short' : 'Long', magnitude(held));
src/domain/trade-summary.ts:80:export function openLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
tests/support/option-detail-fixtures.ts:9:import { optionSummary } from '../../src/domain/trade-summary.ts';
tests/support/option-detail-fixtures.ts:102:  return { ...planned, summary: optionSummary(contractOf(which), leg.side, magnitude(sum(record.plan.legs.map((l) => decimal(l.quantity))))), journal: [] };
tests/support/option-detail-fixtures.ts:134:    summary: held.compare(Rational.of(0n)) === 0 ? undefined : optionSummary(contract, held.compare(Rational.of(0n)) < 0 ? 'Short' : 'Long', magnitude(held)),
tests/support/option-detail-fixtures.ts:186:    summary: optionSummary(contract, leg.side, entered),
tests/support/closed-detail-fixtures.ts:6:import { closedLongStockSummary } from '../../src/domain/trade-summary.ts';
tests/support/closed-detail-fixtures.ts:21:  const summary = closedLongStockSummary(derived);
```

### 32

```sh
grep -nE "plannedSummaryOf|openSummaryOf|closedSummaryOf|optionContractOf" src/coordinators/trade-views/trade-views.ts
```

```
435:    summary: plannedSummaryOf(analysis),
473:const optionContractOf = (analysis: TradeAnalysisRecord) => {
480:  const contract = optionContractOf(analysis);
487:const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);
490:const openSummaryOf = (analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined =>
494:function closedSummaryOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined {
495:  const contract = optionContractOf(analysis);
566:    ...optional('summary', openSummaryOf(analysis, derived)),
635:    ...optional('summary', closedSummaryOf(analysis, derived)),
715:    ...optional('summary', closedSummaryOf(analysis, derived)),
745:    ...optional('summary', openSummaryOf(analysis, derived)),
897:          const view: TradeDetailView = { ...planned, summary: plannedSummaryOf(analysis), ...optional('contractExpiration', expirationLineOf(analysis, 'Expires', asOf)), journal: narrative.flatMap((item) => (item.kind === 'Entry' ? [withoutKind(item)] : [])) };
```

### 33

```sh
grep -rnE "\.(positions|contractStatuses|legFulfillment|observationRequirements)\b" src tools --include='*.ts' --include='*.tsx' | grep -v '\.test\.tsx\?:' | grep -v '^tests/' | grep -v '^e2e/' | grep -v "^src/domain/trade-analysis/"
```

```
src/ui/cockpit/replay/session-words.props.ts:50:  const position = session.positions[0];
src/ui/cockpit/replay/session-words.props.ts:72:  const symbol = session.positions[0]?.instrument.symbol;
src/ui/cockpit/replay/day-words.props.ts:20:    const quantity = session.positions.find((p) => p.instrument.kind === 'Option')?.quantity;
src/ui/cockpit/replay/day-words.props.ts:34:  if (session.positions.length > 0 && (view.pending !== null || !newest)) {
src/ui/cockpit/replay/readout.props.ts:147:const heldWords = (session: ViewSession): string => countWords(session.heldQuantity.numerator < 0n, unsigned(session.heldQuantity), session.positions[0]?.instrument);
src/ui/cockpit/drawers/price-history.props.ts:60:const heldNothing = (session: Session): boolean => session.positions.every((p) => p.quantity.numerator === 0n);
src/ui/cockpit/drawers/journal.props.ts:68:const heldNothing = (session: JournalReplaySession): boolean => session.positions.every((p) => p.quantity.numerator === 0n);
src/ui/cockpit/drawers/plan-risk.props.ts:207:      rows: view.legFulfillment.map((f) => {
src/ui/cockpit/drawers/position.props.ts:34:            ...view.positions.map((p) => ({ label: 'Position', value: positionText(p, timeZone) })),
src/ui/cockpit/drawers/position.props.ts:40:            rows: view.positions.flatMap((p) =>
src/ui/cockpit/drawers/today.props.ts:230:  const ticks = view.positions.flatMap((p) =>
src/ui/screens/PlanCheck.tsx:52:  const position = planExit.positions[0];
src/ui/screens/ActionForm.tsx:355:  const held = planExit?.positions[0];
src/ui/screens/PositionChangeFormBody.tsx:325:  const openQuantity = 'positions' in view ? sum(view.positions.map((p) => unsigned(p.quantity))) : Rational.of(0n);
src/ui/screens/PositionChangeFormBody.tsx:501:              : `${quantity(view.positions.reduce((total, p) => total.add(p.quantity), Rational.of(0n)))} of ${leg.quantity} shares entered`}
src/ui/screens/PositionChangeFormBody.tsx:525:                ? view.positions
src/ui/screens/TradeDetail.tsx:261:  for (const { instrument } of view.positions) {
src/ui/screens/action-words.ts:34:  if (last) return countWords(false, unsigned(last.heldQuantity), last.positions[0]?.instrument);
src/coordinators/settlement.ts:6:  return state.positions.flatMap((p) =>
src/coordinators/trade-workflows/sale-measure.ts:55:  const position = before.positions.find((p) => instrumentKey(p.instrument) === instrumentKey(first.instrument));
src/coordinators/daily-review/daily-review.ts:123:  const requirements = derived.flatMap(({ state }) => state.observationRequirements.map((r) => ({ tradeId: state.tradeId, ...r })));
src/coordinators/daily-review/daily-review.ts:189:    for (const { instrument, openLots } of valuation?.state.positions ?? []) {
src/coordinators/daily-review/daily-review.ts:724:        ...(valuation?.state.contractStatuses.some(({ status }) => status === 'DueToday') && { expiresOnReviewDate: true as const }),
src/coordinators/daily-review/daily-review.ts:980:    const contract = valuation?.state.positions.find(({ instrument, openLots }) => instrument.kind === 'Option' && openLots.length > 0)?.instrument;
src/coordinators/daily-review/daily-review.ts:1127:    const settlementDue = entry?.derivation.kind === 'Derived' && entry.derivation.contractStatuses.some(({ status }) => status !== 'Live');
src/coordinators/daily-review/exit-carry.ts:13:  const position = state.positions.find((p) => p.quantity.compare(ZERO) !== 0);
src/coordinators/trade-views/trade-views.ts:549:  const lots = derived.positions.flatMap((p) => p.openLots);
src/coordinators/trade-views/trade-views.ts:556:  const lots = derived.positions.flatMap((p) => p.openLots);
src/coordinators/trade-views/trade-views.ts:703:    unconsumedOpening: sum(derived.positions.flatMap((p) => p.openLots.map((lot) => lot.unconsumedOpeningFee))),
src/coordinators/trade-views/trade-views.ts:740:    positions: derived.positions,
src/coordinators/trade-views/trade-views.ts:741:    heldQuantity: sum(derived.positions.map((p) => p.quantity)),
src/coordinators/trade-views/trade-views.ts:753:    legFulfillment: derived.legFulfillment,
src/coordinators/valuation/plan-exit-facts.ts:56:  const positions = input.state.positions
src/coordinators/replay/assemble-replay.ts:177:  const expiration = settlementExpirationOf(whole.positions, session.tradingDate);
src/coordinators/valuation/value-trade.ts:64:  const required = state.observationRequirements.map((r) => r.instrument);
src/coordinators/valuation/value-trade.ts:68:  const expired = state.contractStatuses.find((s) => s.status === 'PastExpiration')?.instrument;
src/coordinators/valuation/value-trade.ts:107:  const instrument: Instrument = state.positions[0]?.instrument ?? { kind: 'Stock', symbol: analysis.plan.underlying };
src/coordinators/valuation/value-trade.ts:128:    options.withGaps ? session.gaps(state.observationRequirements.map((r) => ({ instrumentKey: instrumentKey(r.instrument), earliestExposure: r.earliestRelevance }))) : [],
src/coordinators/valuation/attention.ts:88:  const lots = state.positions.flatMap((p) => p.openLots);
src/coordinators/valuation/attention.ts:92:  const multiplier = Rational.of(BigInt(multiplierOf(state.positions[0]!.instrument)));
src/coordinators/valuation/dated-line.ts:48:  if (!atClose.positions.some((p) => p.openLots.length > 0)) return undefined;
src/domain/trade-summary.ts:74:  const held = derived.positions.flatMap((p) => p.openLots).reduce((a, lot) => a.add(lot.quantity), Rational.of(0n));
src/domain/trade-summary.ts:82:  const lots = derived.positions.flatMap((p) => p.openLots);
```

### 34

```sh
grep -nE "\.(positions|contractStatuses|legFulfillment|observationRequirements)\b" src/domain/trade-analysis/*.ts | grep -v '\.test\.ts:'
```

```
src/domain/trade-analysis/evaluate.ts:273:  const lots = state.positions.flatMap((p) => p.openLots);
src/domain/trade-analysis/evaluate.ts:282:    state.contractStatuses.find((s) => instrumentKey(s.instrument) === instrumentKey(instrument))?.status;
src/domain/trade-analysis/evaluate.ts:285:  const multiplier = Rational.of(BigInt(multiplierOf(state.positions[0]?.instrument ?? frame.instrument)));
src/domain/trade-analysis/evaluate.ts:290:  const option = state.positions.map((p) => p.instrument).find((i): i is OptionInstrument => i.kind === 'Option');
src/domain/trade-analysis/evaluate.ts:300:  const foreign = state.positions.find(
src/domain/trade-analysis/evaluate.ts:507:    const exposureLots = state.positions.flatMap((p) =>
src/domain/trade-analysis/evaluate.ts:599:    settlement: state.positions.flatMap((p): SettlementItem[] =>
src/domain/trade-analysis/key-moments.ts:34:  add(last.date, last.positions.length === 0 ? 'End' : 'Now');
src/domain/trade-analysis/replay-series.ts:200:    const positions = state.positions.filter((p) => p.openLots.length > 0).map((p) => ({ instrument: p.instrument, quantity: p.quantity }));
src/domain/trade-analysis/replay-series.ts:459:  const held = state.positions.find((p) => p.openLots.length > 0)?.instrument;
src/domain/trade-analysis/replay-series.ts:460:  const instrument = held ?? state.positions[0]?.instrument ?? record.plan.legs[0]!.instrument;
```

### 35

```sh
find src tests tools -name '*conformance*' -o -name '*test-support*' -o -name '*fixture*.ts' | grep -v node_modules | sort
```

```
src/adapters/pricing/marketdata-app/conformance.fixture.ts
src/coordinators/workspace/restore-test-support.ts
src/ui/backup/test-support.test.ts
src/ui/backup/test-support.ts
src/ui/screens/trade-detail/test-support.ts
tests/conformance
tests/support/closed-detail-fixtures.ts
tests/support/closed-trade-review-fixture.ts
tests/support/debt-fixture.ts
tests/support/exit-result-fixtures.ts
tests/support/open-detail-fixtures.ts
tests/support/option-detail-fixtures.ts
tests/support/option-trade-fixtures.ts
tests/support/payoff-fixtures.ts
tests/support/review-fixture.ts
tests/support/views-fixtures.ts
tools/fixture-schemas.ts
tools/fixture-views.test.ts
tools/fixture-views.ts
tools/fixtures-freeze-backup.ts
tools/fixtures-freeze.ts
tools/fixtures/workspace-fixture.ts
tools/verify-fixtures.test.ts
tools/verify-fixtures.ts
```

### 36

```sh
find src/domain -name '*.test.ts' | sort
```

```
src/domain/instrument/instrument.test.ts
src/domain/journal-debt/classify-due.test.ts
src/domain/mark-slip/mark-slip.test.ts
src/domain/option-pricing/option-pricing.test.ts
src/domain/plan-exit/plan-exit.test.ts
src/domain/session-policy/session-policy.test.ts
src/domain/time/time.test.ts
src/domain/trade-analysis/closed.test.ts
src/domain/trade-analysis/contract-status.test.ts
src/domain/trade-analysis/cutoff.test.ts
src/domain/trade-analysis/deviations.test.ts
src/domain/trade-analysis/entry.test.ts
src/domain/trade-analysis/evaluate-conditions.test.ts
src/domain/trade-analysis/evaluate-option.test.ts
src/domain/trade-analysis/evaluate-status.test.ts
src/domain/trade-analysis/evaluate-trigger.test.ts
src/domain/trade-analysis/evaluate.test.ts
src/domain/trade-analysis/expiration-standing.test.ts
src/domain/trade-analysis/expiration.test.ts
src/domain/trade-analysis/findings.test.ts
src/domain/trade-analysis/key-moments.test.ts
src/domain/trade-analysis/net-cost.test.ts
src/domain/trade-analysis/odds.test.ts
src/domain/trade-analysis/option.test.ts
src/domain/trade-analysis/outcomes.test.ts
src/domain/trade-analysis/payoff.test.ts
src/domain/trade-analysis/plan-call.test.ts
src/domain/trade-analysis/plan-option.test.ts
src/domain/trade-analysis/replay-crossings.test.ts
src/domain/trade-analysis/replay-estimates.test.ts
src/domain/trade-analysis/replay-plan.test.ts
src/domain/trade-analysis/replay-series.test.ts
src/domain/trade-analysis/replay.test.ts
src/domain/trade-analysis/sell.test.ts
src/domain/trade-analysis/shortfall.test.ts
src/domain/trade-analysis/trade-analysis.test.ts
src/domain/values/decimal.test.ts
```

### 37

```sh
grep -cE "^\s*(it|test)(\.each\([^)]*\))?(\.(only|skip))?\(" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/contract-status.test.ts:6
src/domain/trade-analysis/cutoff.test.ts:4
src/domain/trade-analysis/closed.test.ts:6
src/domain/trade-analysis/deviations.test.ts:11
src/domain/trade-analysis/evaluate-conditions.test.ts:11
src/domain/trade-analysis/evaluate-option.test.ts:16
src/domain/trade-analysis/entry.test.ts:16
src/domain/trade-analysis/evaluate-status.test.ts:3
src/domain/trade-analysis/expiration-standing.test.ts:7
src/domain/trade-analysis/evaluate.test.ts:39
src/domain/trade-analysis/expiration.test.ts:6
src/domain/trade-analysis/evaluate-trigger.test.ts:4
src/domain/trade-analysis/net-cost.test.ts:5
src/domain/trade-analysis/key-moments.test.ts:9
src/domain/trade-analysis/odds.test.ts:7
src/domain/trade-analysis/findings.test.ts:4
src/domain/trade-analysis/payoff.test.ts:8
src/domain/trade-analysis/outcomes.test.ts:19
src/domain/trade-analysis/plan-call.test.ts:9
src/domain/trade-analysis/option.test.ts:5
src/domain/trade-analysis/replay-estimates.test.ts:15
src/domain/trade-analysis/replay-crossings.test.ts:8
src/domain/trade-analysis/replay-plan.test.ts:8
src/domain/trade-analysis/sell.test.ts:7
src/domain/trade-analysis/replay.test.ts:11
src/domain/trade-analysis/shortfall.test.ts:4
src/domain/trade-analysis/plan-option.test.ts:14
src/domain/trade-analysis/reference-trade.ts:0
src/domain/trade-analysis/option-trade.ts:0
src/coordinators/valuation/attention.test.ts:5
src/coordinators/trade-views/trade-summary.test.ts:5
src/domain/trade-analysis/replay-series.test.ts:30
src/coordinators/trade-views/current-evaluation.test.ts:9
src/coordinators/valuation/value-trade.test.ts:16
tests/support/option-detail-fixtures.ts:0
src/domain/trade-analysis/trade-analysis.test.ts:13
tests/support/open-detail-fixtures.ts:0
tests/support/option-trade-fixtures.ts:0
src/coordinators/workspace/restore-test-support.ts:0
src/coordinators/valuation/meter.test.ts:8
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
src/ui/screens/trade-detail/test-support.ts:0
tests/support/closed-detail-fixtures.ts:0
tests/support/exit-result-fixtures.ts:0
```

### 38

```sh
grep -cE "\b(frame|underlyingFrame):" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/deviations.test.ts:0
src/domain/trade-analysis/contract-status.test.ts:0
src/domain/trade-analysis/evaluate-status.test.ts:4
src/domain/trade-analysis/closed.test.ts:0
src/domain/trade-analysis/expiration.test.ts:0
src/domain/trade-analysis/evaluate-conditions.test.ts:6
src/domain/trade-analysis/odds.test.ts:3
src/domain/trade-analysis/entry.test.ts:0
src/domain/trade-analysis/evaluate.test.ts:48
src/domain/trade-analysis/plan-call.test.ts:2
src/domain/trade-analysis/cutoff.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:3
src/domain/trade-analysis/replay-plan.test.ts:0
src/domain/trade-analysis/evaluate-option.test.ts:23
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/findings.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:0
src/domain/trade-analysis/option.test.ts:0
src/domain/trade-analysis/outcomes.test.ts:5
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/replay-crossings.test.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/coordinators/valuation/attention.test.ts:1
src/domain/trade-analysis/net-cost.test.ts:0
src/domain/trade-analysis/replay.test.ts:0
src/coordinators/valuation/value-trade.test.ts:0
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/replay-series.test.ts:4
src/domain/trade-analysis/option-trade.ts:0
src/domain/trade-analysis/replay-estimates.test.ts:0
tests/support/option-trade-fixtures.ts:0
src/domain/trade-analysis/trade-analysis.test.ts:0
src/coordinators/trade-views/current-evaluation.test.ts:0
src/domain/trade-analysis/sell.test.ts:0
src/ui/screens/trade-detail/test-support.ts:0
src/coordinators/valuation/meter.test.ts:2
tests/support/open-detail-fixtures.ts:4
src/domain/trade-analysis/reference-trade.ts:0
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
tests/support/closed-detail-fixtures.ts:1
src/coordinators/trade-views/trade-summary.test.ts:0
tests/support/option-detail-fixtures.ts:3
tests/support/exit-result-fixtures.ts:0
src/coordinators/workspace/restore-test-support.ts:0
```

### 39

```sh
grep -cE "\.(observation|coverage|staleContext)\b" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/contract-status.test.ts:0
src/domain/trade-analysis/closed.test.ts:0
src/domain/trade-analysis/cutoff.test.ts:0
src/domain/trade-analysis/deviations.test.ts:0
src/domain/trade-analysis/evaluate-conditions.test.ts:0
src/domain/trade-analysis/evaluate-option.test.ts:0
src/domain/trade-analysis/evaluate-status.test.ts:0
src/domain/trade-analysis/entry.test.ts:0
src/domain/trade-analysis/evaluate.test.ts:12
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:0
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/expiration.test.ts:0
src/domain/trade-analysis/findings.test.ts:0
src/domain/trade-analysis/net-cost.test.ts:0
src/domain/trade-analysis/outcomes.test.ts:0
src/domain/trade-analysis/odds.test.ts:0
src/domain/trade-analysis/option.test.ts:0
src/domain/trade-analysis/plan-call.test.ts:0
src/domain/trade-analysis/replay-crossings.test.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/replay-plan.test.ts:0
src/domain/trade-analysis/replay.test.ts:0
src/domain/trade-analysis/replay-series.test.ts:0
src/domain/trade-analysis/replay-estimates.test.ts:0
src/domain/trade-analysis/option-trade.ts:0
src/domain/trade-analysis/trade-analysis.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:0
src/domain/trade-analysis/sell.test.ts:0
src/coordinators/trade-views/current-evaluation.test.ts:1
src/coordinators/valuation/meter.test.ts:0
src/domain/trade-analysis/reference-trade.ts:0
tests/support/open-detail-fixtures.ts:2
src/coordinators/valuation/attention.test.ts:0
src/coordinators/trade-views/trade-summary.test.ts:0
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
tests/support/closed-detail-fixtures.ts:1
src/coordinators/valuation/value-trade.test.ts:1
tests/support/option-trade-fixtures.ts:0
tests/support/option-detail-fixtures.ts:2
src/ui/screens/trade-detail/test-support.ts:0
tests/support/exit-result-fixtures.ts:0
src/coordinators/workspace/restore-test-support.ts:0
```

### 40

```sh
grep -cE "\.(positions|contractStatuses|legFulfillment)\b" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/closed.test.ts:0
src/domain/trade-analysis/deviations.test.ts:0
src/domain/trade-analysis/cutoff.test.ts:2
src/domain/trade-analysis/contract-status.test.ts:8
src/domain/trade-analysis/entry.test.ts:1
src/domain/trade-analysis/evaluate-option.test.ts:0
src/domain/trade-analysis/evaluate-conditions.test.ts:0
src/domain/trade-analysis/evaluate-status.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:0
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/expiration.test.ts:0
src/domain/trade-analysis/net-cost.test.ts:0
src/domain/trade-analysis/findings.test.ts:0
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/odds.test.ts:1
src/domain/trade-analysis/replay-estimates.test.ts:0
src/domain/trade-analysis/option.test.ts:3
src/domain/trade-analysis/sell.test.ts:7
src/domain/trade-analysis/plan-call.test.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/domain/trade-analysis/evaluate.test.ts:0
src/domain/trade-analysis/reference-trade.ts:0
src/domain/trade-analysis/replay-series.test.ts:0
src/domain/trade-analysis/replay-plan.test.ts:0
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/trade-analysis.test.ts:1
src/coordinators/trade-views/trade-summary.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:1
src/coordinators/valuation/meter.test.ts:1
src/domain/trade-analysis/outcomes.test.ts:2
tests/support/option-detail-fixtures.ts:7
src/coordinators/valuation/attention.test.ts:0
tests/support/closed-detail-fixtures.ts:0
src/coordinators/workspace/restore-test-support.ts:0
src/domain/trade-analysis/replay-crossings.test.ts:0
src/coordinators/valuation/value-trade.test.ts:0
src/domain/trade-analysis/replay.test.ts:1
tests/support/exit-result-fixtures.ts:0
src/domain/trade-analysis/option-trade.ts:0
tests/support/option-trade-fixtures.ts:0
src/coordinators/trade-views/current-evaluation.test.ts:0
tests/support/open-detail-fixtures.ts:4
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
src/ui/screens/trade-detail/test-support.ts:0
```

### 41

```sh
grep -cE "\bevaluate\(" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/deviations.test.ts:0
src/domain/trade-analysis/contract-status.test.ts:0
src/domain/trade-analysis/cutoff.test.ts:0
src/domain/trade-analysis/evaluate-conditions.test.ts:6
src/domain/trade-analysis/evaluate-status.test.ts:3
src/domain/trade-analysis/closed.test.ts:0
src/domain/trade-analysis/expiration.test.ts:0
src/domain/trade-analysis/evaluate.test.ts:49
src/domain/trade-analysis/evaluate-option.test.ts:21
src/domain/trade-analysis/odds.test.ts:2
src/domain/trade-analysis/entry.test.ts:0
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/plan-call.test.ts:1
src/domain/trade-analysis/net-cost.test.ts:0
src/domain/trade-analysis/outcomes.test.ts:3
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/replay-plan.test.ts:0
src/domain/trade-analysis/replay-estimates.test.ts:0
src/domain/trade-analysis/replay-crossings.test.ts:0
src/domain/trade-analysis/sell.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:3
src/domain/trade-analysis/replay.test.ts:0
src/domain/trade-analysis/reference-trade.ts:0
src/coordinators/valuation/attention.test.ts:1
src/domain/trade-analysis/findings.test.ts:0
src/domain/trade-analysis/option-trade.ts:0
src/coordinators/valuation/value-trade.test.ts:0
src/domain/trade-analysis/option.test.ts:0
src/coordinators/trade-views/trade-summary.test.ts:0
tests/support/option-trade-fixtures.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/coordinators/trade-views/current-evaluation.test.ts:0
tests/support/option-detail-fixtures.ts:2
src/ui/screens/trade-detail/test-support.ts:0
src/domain/trade-analysis/replay-series.test.ts:2
src/domain/trade-analysis/trade-analysis.test.ts:0
src/coordinators/workspace/restore-test-support.ts:0
tests/support/closed-detail-fixtures.ts:1
src/coordinators/valuation/meter.test.ts:1
tests/support/open-detail-fixtures.ts:3
tests/support/exit-result-fixtures.ts:0
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
```

### 42

```sh
grep -cE "\bderive\(" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/cutoff.test.ts:1
src/domain/trade-analysis/contract-status.test.ts:1
src/domain/trade-analysis/closed.test.ts:6
src/domain/trade-analysis/deviations.test.ts:4
src/domain/trade-analysis/evaluate-option.test.ts:3
src/domain/trade-analysis/evaluate-conditions.test.ts:1
src/domain/trade-analysis/entry.test.ts:1
src/domain/trade-analysis/evaluate-status.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:1
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:1
src/domain/trade-analysis/net-cost.test.ts:1
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/expiration.test.ts:5
src/domain/trade-analysis/findings.test.ts:6
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/outcomes.test.ts:2
src/domain/trade-analysis/odds.test.ts:1
src/domain/trade-analysis/option.test.ts:6
src/domain/trade-analysis/plan-call.test.ts:1
src/domain/trade-analysis/replay-crossings.test.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/domain/trade-analysis/replay-plan.test.ts:0
src/domain/trade-analysis/replay.test.ts:6
src/domain/trade-analysis/replay-series.test.ts:1
src/domain/trade-analysis/replay-estimates.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:3
src/domain/trade-analysis/option-trade.ts:0
src/domain/trade-analysis/trade-analysis.test.ts:2
src/domain/trade-analysis/sell.test.ts:2
src/coordinators/valuation/attention.test.ts:1
src/coordinators/trade-views/current-evaluation.test.ts:0
src/coordinators/valuation/meter.test.ts:1
src/domain/trade-analysis/reference-trade.ts:0
src/coordinators/valuation/value-trade.test.ts:0
tests/support/open-detail-fixtures.ts:3
tests/support/option-trade-fixtures.ts:3
src/coordinators/trade-views/trade-summary.test.ts:0
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
tests/support/closed-detail-fixtures.ts:1
tests/support/option-detail-fixtures.ts:1
src/ui/screens/trade-detail/test-support.ts:0
tests/support/exit-result-fixtures.ts:1
src/coordinators/workspace/restore-test-support.ts:0
```

### 43

```sh
grep -cE "\breplay\(" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/closed.test.ts:0
src/domain/trade-analysis/cutoff.test.ts:0
src/domain/trade-analysis/entry.test.ts:0
src/domain/trade-analysis/deviations.test.ts:0
src/domain/trade-analysis/evaluate-trigger.test.ts:0
src/domain/trade-analysis/evaluate-option.test.ts:0
src/domain/trade-analysis/contract-status.test.ts:0
src/domain/trade-analysis/findings.test.ts:0
src/domain/trade-analysis/evaluate-status.test.ts:0
src/domain/trade-analysis/expiration-standing.test.ts:0
src/domain/trade-analysis/evaluate-conditions.test.ts:0
src/domain/trade-analysis/option.test.ts:0
src/domain/trade-analysis/expiration.test.ts:0
src/domain/trade-analysis/evaluate.test.ts:0
src/domain/trade-analysis/net-cost.test.ts:0
src/domain/trade-analysis/key-moments.test.ts:0
src/domain/trade-analysis/payoff.test.ts:0
src/domain/trade-analysis/plan-option.test.ts:0
src/domain/trade-analysis/odds.test.ts:0
src/domain/trade-analysis/outcomes.test.ts:0
src/domain/trade-analysis/replay-series.test.ts:12
src/domain/trade-analysis/replay-estimates.test.ts:0
src/domain/trade-analysis/plan-call.test.ts:1
src/domain/trade-analysis/replay-crossings.test.ts:3
src/domain/trade-analysis/trade-analysis.test.ts:0
src/domain/trade-analysis/sell.test.ts:0
src/domain/trade-analysis/replay-plan.test.ts:2
src/coordinators/valuation/meter.test.ts:0
src/domain/trade-analysis/reference-trade.ts:0
src/domain/trade-analysis/replay.test.ts:0
src/domain/trade-analysis/shortfall.test.ts:0
tests/support/closed-detail-fixtures.ts:0
src/domain/trade-analysis/option-trade.ts:0
src/coordinators/valuation/attention.test.ts:0
tests/support/exit-result-fixtures.ts:0
src/coordinators/trade-views/current-evaluation.test.ts:0
src/coordinators/valuation/value-trade.test.ts:0
tests/support/open-detail-fixtures.ts:0
src/coordinators/trade-views/trade-summary.test.ts:0
tests/support/option-trade-fixtures.ts:0
src/adapters/pricing/marketdata-app/conformance.fixture.ts:0
tests/support/option-detail-fixtures.ts:0
src/coordinators/workspace/restore-test-support.ts:0
src/ui/screens/trade-detail/test-support.ts:0
```

### 44

```sh
grep -nE "\.(observation|coverage|staleContext)\b" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/evaluate.test.ts:37:    expect(evaluation.coverage).toEqual({ kind: 'Available', revisionId: 'mark-rev-1', revisionNumber: 1 });
src/domain/trade-analysis/evaluate.test.ts:122:    expect(low.staleContext?.price).toBe('49.00');
src/domain/trade-analysis/evaluate.test.ts:123:    expect(high.staleContext?.price).toBe('60.00');
src/domain/trade-analysis/evaluate.test.ts:144:    expect(evaluation.coverage).toEqual({ kind: 'AcknowledgedUnavailable' });
src/domain/trade-analysis/evaluate.test.ts:150:    expect(evaluation.staleContext?.price).toBe('49.00');
src/domain/trade-analysis/evaluate.test.ts:298:    expect(available.coverage).toEqual({ kind: 'Missing' });
src/domain/trade-analysis/evaluate.test.ts:300:    expect(missingWithStale.coverage).toEqual({ kind: 'Missing' });
src/domain/trade-analysis/evaluate.test.ts:301:    expect(missingWithStale.staleContext).toBeUndefined();
src/domain/trade-analysis/evaluate.test.ts:433:    expect(first.observation).toEqual({ instrument: XYZ, tradingDate: '2026-10-12', mark: { revisionId: 'mark-rev-1', revisionNumber: 1, price: '52.00' } });
src/domain/trade-analysis/evaluate.test.ts:435:    expect(evaluate({ state, frame: missingFrame() }).observation).toEqual({ instrument: XYZ, tradingDate: '2026-10-13', mark: null });
src/domain/trade-analysis/evaluate.test.ts:451:    expect(evaluate({ state, frame: availableFrame('52.00') }).observation).toEqual({ ...consulted, mark: null });
src/domain/trade-analysis/evaluate.test.ts:456:    expect(evaluate({ state, frame: availableFrame('52.00') }).observation).toEqual({ ...consulted, mark: null });
src/coordinators/valuation/value-trade.test.ts:176:    expect(valuation.evaluation.coverage).toEqual({ kind: 'NotCovered' });
tests/support/closed-detail-fixtures.ts:26:    current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation },
tests/support/option-detail-fixtures.ts:167:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:206:    current: { coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }], evaluation },
src/coordinators/trade-views/current-evaluation.test.ts:401:    expect(current.coverage).toEqual([{ instrument: { kind: 'Stock', symbol: 'XYZ' }, coverage: { kind: 'NotCovered' } }]);
tests/support/open-detail-fixtures.ts:131:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/open-detail-fixtures.ts:144:  return { ...openDetailOf(positionChanges, options), current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation } };
```

### 45

```sh
grep -nE "\.(positions|contractStatuses|legFulfillment)\b" src/domain/trade-analysis/closed.test.ts src/domain/trade-analysis/contract-status.test.ts src/domain/trade-analysis/cutoff.test.ts src/domain/trade-analysis/deviations.test.ts src/domain/trade-analysis/entry.test.ts src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/expiration-standing.test.ts src/domain/trade-analysis/expiration.test.ts src/domain/trade-analysis/findings.test.ts src/domain/trade-analysis/key-moments.test.ts src/domain/trade-analysis/net-cost.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/option.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/payoff.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/plan-option.test.ts src/domain/trade-analysis/replay-crossings.test.ts src/domain/trade-analysis/replay-estimates.test.ts src/domain/trade-analysis/replay-plan.test.ts src/domain/trade-analysis/replay-series.test.ts src/domain/trade-analysis/replay.test.ts src/domain/trade-analysis/sell.test.ts src/domain/trade-analysis/shortfall.test.ts src/domain/trade-analysis/trade-analysis.test.ts src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts src/coordinators/trade-views/current-evaluation.test.ts src/coordinators/trade-views/trade-summary.test.ts src/coordinators/valuation/value-trade.test.ts tests/support/closed-detail-fixtures.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/option-trade-fixtures.ts tests/support/exit-result-fixtures.ts src/adapters/pricing/marketdata-app/conformance.fixture.ts src/coordinators/workspace/restore-test-support.ts src/ui/screens/trade-detail/test-support.ts
```

```
src/domain/trade-analysis/cutoff.test.ts:18:    expect(state.positions.map((p) => p.quantity.compare(Rational.of(60n)))).toEqual([0]);
src/domain/trade-analysis/cutoff.test.ts:19:    expect(state.positions[0]!.openLots.map((l) => l.openingExecutionId)).toEqual(['ex-1']);
src/domain/trade-analysis/contract-status.test.ts:21:    expect(state.contractStatuses).toEqual([{ instrument: OC_CONTRACT, status: 'Live' }]);
src/domain/trade-analysis/contract-status.test.ts:26:    expect(state.contractStatuses).toEqual([{ instrument: OC_CONTRACT, status: 'DueToday' }]);
src/domain/trade-analysis/contract-status.test.ts:32:    expect(state.contractStatuses).toEqual([{ instrument: OC_CONTRACT, status: 'PastExpiration' }]);
src/domain/trade-analysis/contract-status.test.ts:37:    const statusOn = (date: string) => derivedAt(osRecord([OS_S1]), date).contractStatuses.map((s) => s.status);
src/domain/trade-analysis/contract-status.test.ts:41:    expect(derivedAt(osRecord([OS_S1]), '2026-11-20').contractStatuses[0]!.instrument).toEqual(OS_CONTRACT);
src/domain/trade-analysis/contract-status.test.ts:47:    expect(derivedAt(referenceRecord([PC1]), '2026-11-20').contractStatuses).toEqual([]);
src/domain/trade-analysis/contract-status.test.ts:48:    expect(derivedAt(ocRecord([OC_PC1, OC_X1]), '2026-11-20').contractStatuses).toEqual([]);
src/domain/trade-analysis/contract-status.test.ts:53:    expect(state.contractStatuses).toEqual([]);
src/domain/trade-analysis/entry.test.ts:106:  const fulfillment = (record: TradeAnalysisRecord) => derivedState(record).legFulfillment;
src/domain/trade-analysis/odds.test.ts:24:  const held = state.positions[0]?.instrument ?? series.record.plan.legs[0]!.instrument;
src/domain/trade-analysis/option.test.ts:20:    expect(state.positions.map((p) => frac(p.quantity))).toEqual(['1/1']);
src/domain/trade-analysis/option.test.ts:23:    expect(state.positions[0]!.openLots.map((l) => [l.openingExecutionId, frac(l.quantity), frac(l.price), frac(l.unconsumedOpeningFee)])).toEqual([
src/domain/trade-analysis/option.test.ts:30:      state.positions[0]!.openLots.map((l) => [l.openingExecutionId, frac(l.quantity), frac(l.price), frac(l.unconsumedOpeningFee)]);
src/domain/trade-analysis/shortfall.test.ts:69:    expect(derived.legFulfillment).toEqual([{ plannedLegId: 'leg-1', fulfillment: 'FilledWithDeviation' }]);
src/domain/trade-analysis/outcomes.test.ts:24:  const held = state.positions[0]?.instrument ?? series.record.plan.legs[0]!.instrument;
src/domain/trade-analysis/outcomes.test.ts:88:    const held = state.positions[0]!.instrument;
src/domain/trade-analysis/sell.test.ts:26:    expect(afterX1.positions[0]?.openLots.map((l) => [l.openingExecutionId, q(l.unconsumedOpeningFee)])).toEqual([
src/domain/trade-analysis/sell.test.ts:34:    expect(afterTwenty.positions[0]?.openLots.map((l) => q(l.unconsumedOpeningFee))).toEqual(['2/3']);
src/domain/trade-analysis/sell.test.ts:87:    expect(derived.positions.map((p) => q(p.quantity))).toEqual(['70/1']);
src/domain/trade-analysis/sell.test.ts:91:    expect(derived.positions[0]?.openLots.map((l) => [l.openingExecutionId, q(l.quantity)])).toEqual([
src/domain/trade-analysis/sell.test.ts:101:    expect(derived.positions.map((p) => q(p.quantity))).toEqual(['0/1']);
src/domain/trade-analysis/sell.test.ts:102:    expect(derived.positions[0]?.openLots).toEqual([]);
src/domain/trade-analysis/sell.test.ts:117:      expect(derived.legFulfillment).toEqual([{ plannedLegId: 'leg-1', fulfillment: 'FilledAsPlanned' }]);
src/domain/trade-analysis/replay.test.ts:33:  return derived.positions.map((p) => ({
src/domain/trade-analysis/trade-analysis.test.ts:184:    expect(state.positions).toEqual([]);
src/coordinators/valuation/meter.test.ts:25:  const held = state.positions[0]?.instrument ?? series.record.plan.legs[0]!.instrument;
tests/support/option-detail-fixtures.ts:130:  const lots = derived.positions.flatMap((p) => p.openLots);
tests/support/option-detail-fixtures.ts:135:    positions: derived.positions,
tests/support/option-detail-fixtures.ts:136:    heldQuantity: sum(derived.positions.map((p) => p.quantity)),
tests/support/option-detail-fixtures.ts:150:    legFulfillment: derived.legFulfillment,
tests/support/option-detail-fixtures.ts:187:    positions: derived.positions,
tests/support/option-detail-fixtures.ts:188:    heldQuantity: sum(derived.positions.map((p) => p.quantity)),
tests/support/option-detail-fixtures.ts:200:    legFulfillment: derived.legFulfillment,
tests/support/open-detail-fixtures.ts:79:    summary: openSummary(derived.positions),
tests/support/open-detail-fixtures.ts:80:    positions: derived.positions,
tests/support/open-detail-fixtures.ts:81:    heldQuantity: derived.positions.reduce((total, p) => total.add(p.quantity), Rational.of(0n)),
tests/support/open-detail-fixtures.ts:94:    legFulfillment: derived.legFulfillment,
```

### 46

```sh
cat -n src/coordinators/valuation/value-trade.ts | sed -n '1,150p'
```

```
     1	import { Temporal } from 'temporal-polyfill';
     2	import { instrumentKey, instrumentOf, type Instrument } from '../../domain/instrument/index.ts';
     3	import type { Instant } from '../../domain/time/index.ts';
     4	import { derive, evaluate, type DerivedTradeState, type IncoherentFact, type TradeAnalysisRecord, type TradeEvaluation, type TradeEvaluationInput } from '../../domain/trade-analysis/index.ts';
     5	import type { HistoricalGaps, MarkFrame, MarketDataReadSession } from '../../modules/market-data/index.ts';
     6	import { datedCloseOf, datedLineOf, observationFrame, type DatedLine } from './dated-line.ts';
     7	import type { SettlementItem } from './settlement.ts';
     8	
     9	export interface ValuationOptions {
    10	  // Count only the facts at or before the session's close (a Review), rather than every effective fact.
    11	  readonly factsAtClose?: boolean;
    12	  // Also list the required Instruments' gaps, as a session that recovers does.
    13	  readonly withGaps?: boolean;
    14	  // Leave the dated line out, and make no read for it: the Review's open shows none.
    15	  readonly skipDatedLine?: boolean;
    16	  // Also value the Trade from the Provisional Prices its frames carry, as of this instant, beside the Mark-based valuation (A346).
    17	  readonly provisional?: { readonly asOf: Instant };
    18	}
    19	
    20	// The valuation from Provisional Prices, dated the as-of exchange date. It is never recorded, bound or used by a Review (A346).
    21	export interface ProvisionalValuation {
    22	  readonly evaluation: TradeEvaluation;
    23	  // The Instruments with no Provisional Price, valued from their latest Mark (W178).
    24	  readonly markValued: readonly string[];
    25	  // The prices the figures are valued from, and the oldest of their times: what the figures are labelled with.
    26	  readonly prices: readonly { readonly instrumentKey: string; readonly price: string; readonly observedAt: string }[];
    27	  readonly pricesAt: string;
    28	}
    29	
    30	export type TradeValuation =
    31	  | {
    32	      readonly kind: 'Valued';
    33	      readonly state: DerivedTradeState;
    34	      readonly evaluation: TradeEvaluation;
    35	      // The contracts still held at or past their expiration date, each with its settlement time.
    36	      readonly settlement: readonly SettlementItem[];
    37	      // Each required Instrument's Missing and Acknowledged-Unavailable sessions since its exposure began, when asked for.
    38	      readonly gaps: readonly HistoricalGaps[];
    39	      // The frame of the Instrument whose Mark values the Trade: the contract for an option, the Underlying for stock.
    40	      // Absent when nothing was read: outside coverage, after expiration, or with no Position.
    41	      readonly frame?: MarkFrame;
    42	      // An option's Underlying frame, paired for condition status and risk to the Stop (A110).
    43	      readonly underlyingFrame?: MarkFrame;
    44	      // The Position held at an earlier close, valued with that session's own exact Mark (P13, A54); absent when the
    45	      // current figures need no such line.
    46	      readonly datedLine?: DatedLine;
    47	      // Present when options.provisional was asked and the frames carry Provisional Prices; the figures above stay Mark-based.
    48	      readonly provisional?: ProvisionalValuation;
    49	    }
    50	  // The facts cannot be replayed: no figure exists, and nothing was read (P80).
    51	  | { readonly kind: 'Unavailable'; readonly reason: 'FactsIncoherent'; readonly findings: readonly IncoherentFact[] };
    52	
    53	type Observation = TradeEvaluationInput['frame'];
    54	
    55	// What the evaluation takes, and the Market Data frames behind it when any was read.
    56	interface Observations {
    57	  readonly frame: Observation;
    58	  readonly underlyingFrame?: Observation;
    59	  readonly read?: { readonly frame: MarkFrame; readonly underlyingFrame?: MarkFrame };
    60	}
    61	
    62	// The frames the evaluation needs, from what `derive` requires at the session's date (P81).
    63	async function observationsOf(session: MarketDataReadSession, state: DerivedTradeState, analysis: TradeAnalysisRecord): Promise<Observations> {
    64	  const required = state.observationRequirements.map((r) => r.instrument);
    65	  const contract = required.find((i) => i.kind === 'Option');
    66	  // After its expiration date a contract requires no Mark, so none is read: the evaluation answers Settlement Due from a
    67	  // frame at the session's own date and close that holds no Mark (A110).
    68	  const expired = state.contractStatuses.find((s) => s.status === 'PastExpiration')?.instrument;
    69	  const primary = contract ?? required[0] ?? expired;
    70	  // No Position to value: nothing is read.
    71	  if (!primary) return unreadObservations(state, analysis);
    72	  const underlying: Instrument | undefined = primary.kind === 'Option' ? { kind: 'Stock', symbol: primary.symbol } : undefined;
    73	  if (!session.covered) return unreadObservations(state, analysis);
    74	  if (required.length === 0) {
    75	    const missing = (instrument: Instrument): Observation => ({ instrument, tradingDate: session.tradingDate, closeInstant: session.closeInstant!, resolution: { kind: 'Missing' } });
    76	    return { frame: missing(primary), ...(underlying && { underlyingFrame: missing(underlying) }) };
    77	  }
    78	  const frames = await session.frames([...new Set(required.map(instrumentKey))]);
    79	  const frameOf = (instrument: Instrument) => frames.find((f) => f.instrumentKey === instrumentKey(instrument))!;
    80	  const read = { frame: frameOf(primary), ...(underlying && { underlyingFrame: frameOf(underlying) }) };
    81	  return { frame: observationFrame(read.frame), ...(read.underlyingFrame && { underlyingFrame: observationFrame(read.underlyingFrame) }), read };
    82	}
    83	
    84	// A Trade's valuation from the Provisional Prices on its frames, dated the as-of exchange date (A346). An Instrument with no price keeps its
    85	// latest eligible Mark (the Expected Mark Date's, or Missing with its older Mark as Stale context), re-dated as of today. The close is the
    86	// as-of instant for every frame, so a Lot bought today is valued. None when no Instrument has a price.
    87	function provisionalOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, read: NonNullable<Observations['read']>, asOf: Instant): ProvisionalValuation | undefined {
    88	  const frames = [read.frame, ...(read.underlyingFrame ? [read.underlyingFrame] : [])];
    89	  if (!frames.some((f) => f.provisional) || session.exchangeDate === undefined) return undefined;
    90	  const state = derive({ record: analysis, valuationDate: session.exchangeDate });
    91	  if (state.kind !== 'Derived') return undefined;
    92	  const asOfToday = (frame: MarkFrame): Observation => ({
    93	    ...observationFrame(frame),
    94	    tradingDate: session.exchangeDate!,
    95	    closeInstant: asOf,
    96	    ...(frame.provisional && { resolution: { kind: 'Available' as const, mark: { revisionId: 'provisional', revisionNumber: 0, price: frame.provisional.price } } }),
    97	  });
    98	  const evaluation = evaluate({ state, frame: asOfToday(read.frame), ...(read.underlyingFrame && { underlyingFrame: asOfToday(read.underlyingFrame) }) });
    99	  const prices = frames.flatMap((f) => (f.provisional ? [{ instrumentKey: f.instrumentKey, price: f.provisional.price, observedAt: f.provisional.observedAt }] : []));
   100	  const pricesAt = prices.map((p) => p.observedAt).reduce((oldest, at) => (Temporal.Instant.compare(at, oldest) < 0 ? at : oldest));
   101	  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
   102	}
   103	
   104	// Observations at the state's valuation date that name no frame: outside coverage no Mark could apply (P80), and a Trade
   105	// holding nothing needs none, so every Mark-dependent figure is NotApplicable(NoRemainingPosition) whatever the date (A92).
   106	function unreadObservations(state: DerivedTradeState, analysis: TradeAnalysisRecord): Observations {
   107	  const instrument: Instrument = state.positions[0]?.instrument ?? { kind: 'Stock', symbol: analysis.plan.underlying };
   108	  const date = state.valuationDate!;
   109	  return { frame: { instrument, date }, ...(instrument.kind === 'Option' && { underlyingFrame: { instrument: { kind: 'Stock', symbol: instrument.symbol }, date } }) };
   110	}
   111	
   112	export async function valueTrade(session: MarketDataReadSession, analysis: TradeAnalysisRecord, options: ValuationOptions = {}): Promise<TradeValuation> {
   113	  // A Review's facts end at the session's close; without one, deriving over every fact would count facts after the Review date.
   114	  if (options.factsAtClose && !session.closeInstant) throw new Error('valueTrade: factsAtClose needs a session with a close');
   115	  const open = derive({ record: analysis, ...(options.factsAtClose && { cutoff: session.closeInstant }), valuationDate: session.tradingDate });
   116	  if (open.kind !== 'Derived') return { kind: 'Unavailable', reason: 'FactsIncoherent', findings: open.findings };
   117	  if (analysis.storedLifecycle === 'Closed' && open.expectedLifecycle === 'Closed') {
   118	    const state = derive({ record: analysis, valuationDate: open.terminalTime!.slice(0, 10) });
   119	    if (state.kind !== 'Derived') return { kind: 'Unavailable', reason: 'FactsIncoherent', findings: state.findings };
   120	    // A Closed Trade is valued at its terminal date, with no session read (A92, P80).
   121	    const { frame, underlyingFrame } = unreadObservations(state, analysis);
   122	    return { kind: 'Valued', state, evaluation: evaluate({ state, frame, ...(underlyingFrame && { underlyingFrame }) }), settlement: [], gaps: [] };
   123	  }
   124	  const state = open;
   125	  // Asked together, the frames and the gaps share the date's read snapshot, as `recover`'s do (A193).
   126	  const [{ frame, underlyingFrame, read }, gaps] = await Promise.all([
   127	    observationsOf(session, state, analysis),
   128	    options.withGaps ? session.gaps(state.observationRequirements.map((r) => ({ instrumentKey: instrumentKey(r.instrument), earliestExposure: r.earliestRelevance }))) : [],
   129	  ]);
   130	  const evaluation = evaluate({ state, frame, ...(underlyingFrame && { underlyingFrame }), ...(session.nextSessionDate !== undefined && { nextSessionDate: session.nextSessionDate }) });
   131	  const datedLine = read && !options.skipDatedLine && (await datedLineFor(session, analysis, read.frame, evaluation));
   132	  const provisional = read && options.provisional && provisionalOf(session, analysis, read, options.provisional.asOf);
   133	  return { kind: 'Valued', state, evaluation, settlement: await settlementOf(session, analysis.tradeId, evaluation), gaps, ...read, ...(datedLine && { datedLine }), ...(provisional && { provisional }) };
   134	}
   135	
   136	// A stock's dated line comes from its own frame. An option's comes from the contract's frame and the Underlying's frame at that
   137	// same dated close (decision 97), whatever the Underlying's state on the session's date (A110); an option whose Underlying has no
   138	// frame there, as outside session-policy coverage, has no dated line.
   139	async function datedLineFor(session: MarketDataReadSession, analysis: TradeAnalysisRecord, frame: MarkFrame, evaluation: TradeEvaluation): Promise<DatedLine | undefined> {
   140	  const contract = instrumentOf(frame.instrumentKey);
   141	  if (contract.kind === 'Stock') return datedLineOf(analysis, frame, evaluation);
   142	  const date = datedCloseOf(frame, evaluation);
   143	  if (date === undefined) return undefined;
   144	  const [underlyingFrame] = await session.historicalFrames(date, [contract.symbol]);
   145	  return underlyingFrame && datedLineOf(analysis, frame, evaluation, underlyingFrame);
   146	}
   147	
   148	// The contracts the evaluation finds Due, each with its settlement time from the session's calendar (A111).
   149	function settlementOf(session: MarketDataReadSession, tradeId: string, evaluation: TradeEvaluation): Promise<SettlementItem[]> {
   150	  const due = evaluation.settlement.filter((item) => item.status === 'Due');
```

### 47

```sh
cat -n src/coordinators/valuation/dated-line.ts
```

```
     1	import { instrumentOf } from '../../domain/instrument/index.ts';
     2	import { derive, evaluate, type ObservationFrame, type TradeAnalysisRecord, type TradeEvaluation } from '../../domain/trade-analysis/index.ts';
     3	import type { MarkFrame } from '../../modules/market-data/index.ts';
     4	
     5	// Market Data's frame as Trade Analysis reads it: composition maps one into the other.
     6	export function observationFrame(frame: MarkFrame): ObservationFrame {
     7	  return {
     8	    instrument: instrumentOf(frame.instrumentKey),
     9	    tradingDate: frame.tradingDate,
    10	    closeInstant: frame.closeInstant,
    11	    resolution: frame.resolution,
    12	  };
    13	}
    14	
    15	// The Position held at an earlier close, valued with that session's own exact Mark (P13, A54).
    16	export interface DatedLine {
    17	  readonly tradingDate: string;
    18	  readonly evaluation: TradeEvaluation;
    19	}
    20	
    21	// The latest close at or before the frame with an exact Mark that values a Position the current
    22	// figures cannot: the Stale context's, or the frame's own when Lots opened after its close (P12).
    23	function datedSourceOf(frame: MarkFrame, evaluation: TradeEvaluation) {
    24	  const stale = evaluation.staleContext;
    25	  if (stale) return { tradingDate: stale.tradingDate, closeInstant: stale.closeInstant, mark: { revisionId: stale.revisionId, revisionNumber: stale.revisionNumber, price: stale.price } };
    26	  if (frame.resolution.kind === 'Available' && evaluation.atEntry) return { tradingDate: frame.tradingDate, closeInstant: frame.closeInstant, mark: frame.resolution.mark };
    27	  return undefined;
    28	}
    29	
    30	// The trading date of the close the dated line is valued at, or undefined when the current figures need no such line.
    31	export const datedCloseOf = (frame: MarkFrame, evaluation: TradeEvaluation): string | undefined => datedSourceOf(frame, evaluation)?.tradingDate;
    32	
    33	// The Position held at that close, valued with that session's own exact Mark; absent when the
    34	// current figures need no such line, or the Trade had no exposure then (P12, P13, A54).
    35	// An option's contract is the frame and its Underlying's frame at that same dated close supplies the Underlying's Mark (A110).
    36	// When the Underlying has none there, the line stays: its contract-only figures are Values and the rest Unavailable (A110).
    37	export function datedLineOf(analysis: TradeAnalysisRecord, frame: MarkFrame, evaluation: TradeEvaluation, underlyingFrame?: MarkFrame): DatedLine | undefined {
    38	  const source = datedSourceOf(frame, evaluation);
    39	  if (!source) return undefined;
    40	  const instrument = instrumentOf(frame.instrumentKey);
    41	  let underlying: ObservationFrame | undefined;
    42	  if (instrument.kind === 'Option') {
    43	    if (!underlyingFrame || underlyingFrame.tradingDate !== source.tradingDate) throw new Error('an option\'s dated line needs the Underlying\'s frame at the dated close');
    44	    underlying = { ...observationFrame(underlyingFrame), closeInstant: source.closeInstant };
    45	  }
    46	  const atClose = derive({ record: analysis, cutoff: source.closeInstant, valuationDate: source.tradingDate });
    47	  if (atClose.kind !== 'Derived') throw new Error('facts cannot be replayed at the dated close');
    48	  if (!atClose.positions.some((p) => p.openLots.length > 0)) return undefined;
    49	  const datedFrame: ObservationFrame = {
    50	    instrument: instrument.kind === 'Option' ? instrument : { kind: 'Stock', symbol: frame.instrumentKey },
    51	    tradingDate: source.tradingDate,
    52	    closeInstant: source.closeInstant,
    53	    resolution: { kind: 'Available', mark: source.mark },
    54	  };
    55	  return { tradingDate: source.tradingDate, evaluation: evaluate({ state: atClose, frame: datedFrame, ...(underlying && { underlyingFrame: underlying }) }) };
    56	}
```

### 48

```sh
grep -rnE "\.observation\b|\.staleContext\b|underlyingFrame|[^.]\bevaluate\(" tests e2e tools --include='*.ts' --include='*.tsx' | grep -v "\.evaluate("
```

```
tests/integration/d7/missing-mark.test.ts:83:    expect(view.datedLine!.evaluation.observation.mark).toEqual(expect.objectContaining({ price: '2.2' }));
tests/integration/d7/missing-mark.test.ts:91:    expect(item?.evaluation.observation.mark).toEqual(expect.objectContaining({ price: '2.2' }));
tests/integration/d4/expected-mark.test.ts:63:  expect(evaluation.observation.mark).toBeNull();
tests/integration/d7sp/review-valuation.test.ts:35:    expect(card.evaluation?.staleContext).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, price: '2.2' }));
tests/integration/d7sp/review-valuation.test.ts:38:    expect(line.observation).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, mark: expect.objectContaining({ price: '2.2' }) as unknown }));
tests/support/open-detail-fixtures.ts:103:      evaluation: evaluate({
tests/support/open-detail-fixtures.ts:118:  const evaluation = evaluate({ state: derived, frame: observationFrame(frame) });
tests/support/open-detail-fixtures.ts:131:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/open-detail-fixtures.ts:143:  const evaluation = evaluate({ state: derived, frame: { instrument, date } });
tests/support/option-detail-fixtures.ts:125:  const evaluation = evaluate({
tests/support/option-detail-fixtures.ts:128:    underlyingFrame: frameOf({ kind: 'Stock', symbol: record.plan.underlying }, frames, frames.underlyingMark),
tests/support/option-detail-fixtures.ts:167:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:181:  const evaluation = evaluate({ state: derived, frame: { instrument: contract, date }, underlyingFrame: { instrument: { kind: 'Stock', symbol: record.plan.underlying }, date } });
tests/support/option-detail-fixtures.ts:206:    current: { coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }], evaluation },
tests/support/closed-detail-fixtures.ts:20:  const evaluation = evaluate({ state: derived, frame: { instrument, date: derived.terminalTime.slice(0, 10) } });
```

### 49

```sh
grep -nE "\.(coverage|observation|staleContext)\b" src/domain/trade-analysis/replay-series.ts src/domain/trade-analysis/plan-call.ts src/domain/trade-analysis/key-moments.ts src/domain/trade-analysis/expiration-standing.ts
```

```

```

### 50

```sh
grep -cE "valuationDate" src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/replay-series.test.ts
```

```
src/domain/trade-analysis/evaluate-conditions.test.ts:2
src/domain/trade-analysis/evaluate-trigger.test.ts:1
src/domain/trade-analysis/evaluate-option.test.ts:7
src/domain/trade-analysis/evaluate-status.test.ts:2
src/domain/trade-analysis/evaluate.test.ts:1
src/domain/trade-analysis/plan-call.test.ts:1
src/domain/trade-analysis/odds.test.ts:1
src/domain/trade-analysis/outcomes.test.ts:2
src/domain/trade-analysis/replay-series.test.ts:2
```

### 51

```sh
grep -rnE "ReplayPlanLeg|ReplayPlanTerms|terms\.legs|planColumn\.terms|\.entryPrice\b" src tools tests e2e --include='*.ts' --include='*.tsx'
```

```
src/ui/cockpit/replay/readout.props.ts:171:  const leg = plan?.terms.legs[0];
src/ui/cockpit/replay/readout.props.ts:177:      ...plan.terms.legs.map((l) => `Entry: ${legWords(l)} at ${money(l.entryPrice)}`),
src/ui/cockpit/replay/price-strip.tsx:20:  const anchorPrices = [...(anchors.entryPrice === undefined ? [] : [anchors.entryPrice]), ...anchors.priceLines.map((l) => l.price)];
src/ui/cockpit/replay/plot.props.test.ts:218:    expect(plotBase.anchors.entryPrice).toBe(48);
src/ui/screens/action-words.ts:35:  const leg = replay?.planColumn?.terms.legs[0];
src/ui/screens/action-words.ts:45:    const short = replay?.planColumn?.terms.legs[0]?.side === 'Short';
src/ui/screens/PlanBox.tsx:16:  const leg = column?.terms.legs[0];
src/ui/screens/PlanBox.tsx:24:            {column.terms.legs.map((l, i) => (
src/ui/screens/PlanBox.tsx:28:                  <strong>{`${legWords(l)} at ${money(l.entryPrice)}`}</strong>
src/coordinators/daily-review/replay-strip.ts:15:  const long = replay.planColumn?.terms.legs[0]?.side !== 'Short';
src/domain/trade-analysis/replay-series.ts:100:  readonly terms: ReplayPlanTerms;
src/domain/trade-analysis/replay-series.ts:107:export interface ReplayPlanLeg {
src/domain/trade-analysis/replay-series.ts:124:export interface ReplayPlanTerms {
src/domain/trade-analysis/replay-series.ts:125:  readonly legs: readonly ReplayPlanLeg[];
src/domain/trade-analysis/replay-series.ts:328:function termsOf(record: TradeAnalysisRecord, baseline: PlanBaseline): ReplayPlanTerms {
src/domain/trade-analysis/replay-series.ts:329:  const legs = record.plan.legs.map((leg): ReplayPlanLeg => {
src/domain/trade-analysis/replay-series.ts:345:function markersOf(record: TradeAnalysisRecord, cutoff: Instant, terms: ReplayPlanTerms): readonly ReplayMarker[] {
src/domain/trade-analysis/replay-series.ts:359:        const leg = terms.legs[record.plan.legs.findIndex((l) => l.factId === e.intent.plannedLegId)];
src/domain/trade-analysis/replay-series.ts:362:        else if (opens) againstPlan = against('Entry', price, leg.entryPrice);
src/domain/trade-analysis/replay-series.ts:392:function againstConditions(instrument: Instrument, price: Rational, side: 'Long' | 'Short', terms: ReplayPlanTerms): ReplayMarkerFill['againstPlan'] {
src/domain/trade-analysis/replay-plan.test.ts:22:    expect(bren?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entryPrice: frac(l.entryPrice) }))).toEqual([
src/domain/trade-analysis/replay-plan.test.ts:30:    expect(dale?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entryPrice: frac(l.entryPrice) }))).toEqual([
tests/integration/d9ar/plan-comparison.test.ts:27:    const legs = (view: typeof first.bren) => view.planColumn?.terms?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entry: price(l.entryPrice) }));
```

### 52

```sh
grep -rnE "legWords" src --include='*.ts' --include='*.tsx'
```

```
src/ui/cockpit/replay/readout.props.ts:152:export const legWords = (leg: PlanTerms['legs'][number]): string => countWords(leg.side === 'Short', leg.quantity, leg.instrument);
src/ui/cockpit/replay/readout.props.ts:177:      ...plan.terms.legs.map((l) => `Entry: ${legWords(l)} at ${money(l.entryPrice)}`),
src/ui/screens/PlanBox.tsx:3:import { conditionClause, legWords, unsigned } from '../cockpit/replay/readout.props.ts';
src/ui/screens/PlanBox.tsx:28:                  <strong>{`${legWords(l)} at ${money(l.entryPrice)}`}</strong>
```

### 53

```sh
sed -n '165,182p' src/ui/cockpit/replay/readout.props.ts | nl -ba -v 165
```

```
   165	  return `${of} at or ${direction} ${money(condition.price)}`;
   166	}
   167	
   168	// The Plan block (decision 5, W62): the Plan's entry, the contract's strike, every Stop and Target, and the Plan's reward to risk.
   169	export function planBlockOf(view: TradeReplayView): PlanBlock | undefined {
   170	  const plan = view.planColumn;
   171	  const leg = plan?.terms.legs[0];
   172	  if (!plan || !leg) return undefined;
   173	  const contract = view.instruments.find((i) => i.kind === 'Option');
   174	  return {
   175	    title: 'The Plan',
   176	    rows: [
   177	      ...plan.terms.legs.map((l) => `Entry: ${legWords(l)} at ${money(l.entryPrice)}`),
   178	      // W40's words, as the price chart's line names it: the chart's figures are all off the chart too.
   179	      ...(contract?.kind === 'Option' ? [`Strike ${summaryStrike(contract.strike)}`] : []),
   180	      ...plan.terms.conditions.map((c) => conditionWords(c, leg)),
   181	      `Reward to risk: ${ratioWordsOf(plan.rewardRisk, plan.odds, plan).plan}`,
   182	    ],
```

### 54

```sh
sed -n '10,32p' src/ui/screens/PlanBox.tsx | nl -ba -v 10
```

```
    10	const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
    11	
    12	// The Plan as it was confirmed (W93, U7): the entry, each Stop and Target in the Plan's own terms, the risk (1R) and the reward, with the
    13	// Thesis and "No longer valid if" beside them. Every value is the view's finished figure; nothing is worked out here (ADR 0001).
    14	export function PlanBox({ plan, replay }: PlanBoxProps) {
    15	  const column = replay?.planColumn;
    16	  const leg = column?.terms.legs[0];
    17	  if (!column && !plan) return null;
    18	  return (
    19	    <section className="plan-box" aria-label="Plan">
    20	      <h4>Plan</h4>
    21	      <div className="plan-box-body">
    22	        {column && (
    23	          <dl className="plan-box-terms">
    24	            {column.terms.legs.map((l, i) => (
    25	              <div key={`entry-${i}`} className="plan-box-long">
    26	                <dt>Entry</dt>
    27	                <dd>
    28	                  <strong>{`${legWords(l)} at ${money(l.entryPrice)}`}</strong>
    29	                </dd>
    30	              </div>
    31	            ))}
    32	            {leg &&
```

### 55

```sh
sed -n '30,48p' src/ui/screens/action-words.ts | nl -ba -v 30
```

```
    30	
    31	// "200 shares", "4 contracts": what the Position holds now, from the replay's newest session (else the Plan's own leg), with no side.
    32	function heldCount(replay: Replay): string | undefined {
    33	  const last = replay?.sessions.at(-1);
    34	  if (last) return countWords(false, unsigned(last.heldQuantity), last.positions[0]?.instrument);
    35	  const leg = replay?.planColumn?.terms.legs[0];
    36	  return leg && countWords(false, leg.quantity, leg.instrument);
    37	}
    38	
    39	// W122: what the chosen Action means for the Plan, in the line under the choices.
    40	export function actionMeaning(action: ActionChoice, call: PlanCall | undefined, replay: Replay): string {
    41	  const role = call?.call === 'Out' ? call.condition?.role : undefined;
    42	  if (action === 'Hold') return role ? `Holding leaves the Plan. Have a new ${role}? Choose Adjust.` : 'Keep it as it is.';
    43	  if (action === 'Exit') {
    44	    if (!role) return 'Exiting now leaves the Plan.';
    45	    const short = replay?.planColumn?.terms.legs[0]?.side === 'Short';
    46	    return `The Plan's exit: ${short ? 'buy back' : 'sell'} all ${heldCount(replay) ?? 'of it'} at the ${role}. No reason needed. Record the ${short ? 'buy-back' : 'sale'} once it is done.`;
    47	  }
    48	  if (action === 'Roll') return 'Close this one and open a later one. Record the roll once it is done.';
```

### 56

```sh
sed -n '10,18p' src/coordinators/daily-review/replay-strip.ts | nl -ba -v 10
```

```
    10	  const last = replay.sessions.at(-1);
    11	  if (!last) return undefined;
    12	  const reaches = last.date === reviewDate;
    13	  // A sale measured at its own price (trade-workflows, "measured against the Plan Exit"): a Stop or Target a closing sale's price reached counts as reached
    14	  // on the sale's session, when no Mark reached it earlier. A long Trade's Target is reached at or above it, a short Trade's at or below.
    15	  const long = replay.planColumn?.terms.legs[0]?.side !== 'Short';
    16	  const soldAt = (line: 'Stop' | 'Target'): string | undefined =>
    17	    replay.sessions.find((s) => s.markers?.some((m) => m.fills.some((f) => f.againstPlan?.line === line && (line === 'Stop' || f.againstPlan.side === 'At' || f.againstPlan.side === (long ? 'Above' : 'Below')))))?.date;
    18	  const role = ({ first, since }: Crossings['stop'], sale: string | undefined): ReplayStripRole => {
```

### 57

```sh
grep -nE "terms|planColumn|ReplayPlan" src/coordinators/trade-views/replay-view.ts src/app/types.ts src/coordinators/daily-review/types.ts
```

```
src/coordinators/trade-views/replay-view.ts:73:export interface ReplayPlanColumn {
src/coordinators/trade-views/replay-view.ts:80:  readonly terms: NonNullable<Extract<ReplayResult, { kind: 'Replayed' }>['plan']>['terms'];
src/coordinators/trade-views/replay-view.ts:140:  // A252: the Plan column. Named `planColumn` because `plan` above already holds the pre-exposure Journal items.
src/coordinators/trade-views/replay-view.ts:141:  readonly planColumn?: ReplayPlanColumn;
```

### 58

```sh
grep -lc '"entryPrice"' tests/fixtures/*/expected-views.json | wc -l; grep -o '"entryPrice"' tests/fixtures/*/expected-views.json | wc -l; grep -o '"intendedEntry"' tests/fixtures/*/expected-views.json | wc -l
```

```
       6
      44
     245
```

### 59

```sh
grep -nE "PlanTerms|function conditionWords|conditionWords = |leg\.(side|quantity|instrument|entryPrice)" src/ui/cockpit/replay/readout.props.ts src/ui/screens/PlanBox.tsx
```

```
src/ui/cockpit/replay/readout.props.ts:149:type PlanTerms = NonNullable<NonNullable<TradeReplayView['planColumn']>['terms']>;
src/ui/cockpit/replay/readout.props.ts:152:export const legWords = (leg: PlanTerms['legs'][number]): string => countWords(leg.side === 'Short', leg.quantity, leg.instrument);
src/ui/cockpit/replay/readout.props.ts:156:function conditionWords(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {
src/ui/cockpit/replay/readout.props.ts:161:export function conditionClause(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {
src/ui/cockpit/replay/readout.props.ts:162:  const right = leg.instrument.kind === 'Option' ? leg.instrument.right : 'Call';
src/ui/cockpit/replay/readout.props.ts:163:  const direction = conditionDirection(condition.role, condition.priceOf === 'Option' ? 'StructureValue' : 'UnderlyingPrice', { right, side: leg.side });
src/ui/cockpit/replay/readout.props.ts:164:  const of = condition.priceOf === 'Option' ? right.toLowerCase() : leg.instrument.symbol;
```

### 60

```sh
sed -n '32,50p' src/ui/screens/PlanBox.tsx | nl -ba -v 32
```

```
    32	            {leg &&
    33	              column.terms.conditions.map((condition, i) => (
    34	                <div key={`${condition.role}-${i}`} className="plan-box-long">
    35	                  <dt>{condition.role}</dt>
    36	                  <dd>
    37	                    <strong>{capital(conditionClause(condition, leg))}</strong>
    38	                  </dd>
    39	                </div>
    40	              ))}
    41	            <div>
    42	              <dt>Risk</dt>
    43	              <dd>
    44	                <strong>{`${money(unsigned(column.atStop))} (1R)`}</strong>
    45	              </dd>
    46	            </div>
    47	            <div>
    48	              <dt>Reward</dt>
    49	              <dd>
    50	                <strong>{money(column.atTarget)}</strong>
```

### 61

```sh
sed -n '9,30p' src/domain/trade-analysis/plan.ts | nl -ba -v 9
```

```
     9	export interface PlannedLegInput {
    10	  readonly side: 'Long' | 'Short';
    11	  readonly instrument: StockInstrument | OptionInstrument;
    12	  readonly quantity: string;
    13	  readonly intendedEntry: string;
    14	}
    15	
    16	// An Underlying-price condition, or an option-price one (a price per share of the contract, A195; "structure
    17	// value" in the spec). Only an option Plan may hold the second kind.
    18	export type ConditionInput = { readonly kind: 'UnderlyingPrice' | 'StructureValue'; readonly price: string };
    19	
    20	export interface PlanInput {
    21	  readonly underlying: string;
    22	  readonly legs: readonly PlannedLegInput[];
    23	  readonly stops: readonly ConditionInput[];
    24	  readonly targets: readonly ConditionInput[];
    25	  // A fact of a long option Plan only (A100).
    26	  readonly exerciseIntent?: 'Authorized' | 'NotAuthorized';
    27	}
    28	
    29	export interface PlanAssessmentInput {
    30	  // The Plan's Economic Time; an option Plan's expiration is checked against its New York date.
```

### 62

```sh
grep -n "function plannedContracts" -A 6 src/domain/trade-analysis/derive.ts
```

```
753:function plannedContracts(leg: { readonly quantity: string }): Rational {
754-  const planned = decimal(leg.quantity);
755-  return planned.numerator < 0n ? Rational.of(0n).sub(planned) : planned;
756-}
757-
758-const value = (v: Rational) => ({ kind: 'Value', value: v }) as const;
759-const total = (executions: readonly ExecutionFact[], of: (e: ExecutionFact) => Rational) =>
```

### 63

```sh
sed -n '196,210p' src/domain/trade-analysis/derive.ts | nl -ba -v 196
```

```
   196	
   197	export type EntryQuality = CalculationResult<EntryQualityFigures, never, Extract<NotApplicableReason, { reason: 'EntryNotResolved' }>>;
   198	
   199	// D2's per-leg fulfillment (A25); Not Entered and Not Verifiable arrive with later variants.
   200	export interface LegFulfillment {
   201	  readonly plannedLegId: string;
   202	  readonly fulfillment: 'Unfilled' | 'PartiallyFilled' | 'FilledAsPlanned' | 'FilledWithDeviation';
   203	}
   204	
   205	// Identifies one Entry Size (Excess) occurrence: the Planned Leg and the Position Change that
   206	// raised its open quantity above plan (P4).
   207	// The members absent from the other variant are typed `undefined`, so reading either variant's
   208	// member from the union stays legal and its absence is the discriminant.
   209	export interface ExcessFingerprint {
   210	  readonly tradeId: string;
```

### 64

```sh
sed -n '168,177p' src/domain/trade-analysis/derive.ts | nl -ba -v 168
```

```
   168	
   169	// Derived signed net quantity and Open Lots for one exact Instrument within the Trade.
   170	export interface InstrumentPosition {
   171	  readonly instrument: ExecutionFact['instrument'];
   172	  readonly quantity: Rational;
   173	  readonly openLots: readonly OpenLot[];
   174	}
   175	
   176	// D2's Entry Resolution Point: the Position Change at which the entry window resolves (A23).
   177	export type EntryResolution = { readonly kind: 'Unresolved' } | { readonly kind: 'Resolved'; readonly positionChangeId: string };
```

### 65

```sh
grep -rnE "quantity: '-" src/domain/trade-analysis/option-trade.ts src/domain/trade-analysis/reference-trade.ts src/modules/trade-record/*.ts | head
```

```
src/domain/trade-analysis/option-trade.ts:80:      legs: [{ factId: OS_LEG_ID, side: 'Short', instrument: OS_CONTRACT, quantity: '-2', intendedEntry: '1.20' }],
src/domain/trade-analysis/option-trade.ts:122:      legs: [{ factId: OS_LEG_ID, side: 'Short', instrument: OS2_CONTRACT, quantity: '-2', intendedEntry: '1.20' }],
src/modules/trade-record/option-record.test.ts:43:    legs: [{ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }],
src/modules/trade-record/option-record.test.ts:73:      { factId: 'trade-1:leg', kind: 'PlannedLeg', recordedSequence: 2, versions: [{ versionNumber: 1, value: { side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' } }] },
src/modules/trade-record/option-record.test.ts:138:    expect(put.candidate.facts[1]!.versions[0]!.value).toEqual({ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' });
src/modules/trade-record/option-record.test.ts:219:    expect(input.plan.legs).toEqual([{ factId: 'trade-1:leg', side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }]);
src/modules/trade-record/option-section.test.ts:32:const cashSecuredPutLeg: PlannedLegInput = { side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' };
```

### 66

```sh
grep -nE "^\s*(it|describe)\(|import" src/coordinators/trade-views/trade-summary.test.ts
```

```
1:import { IDBFactory } from 'fake-indexeddb';
2:import { describe, expect, it, vi } from 'vitest';
3:import { derive, type TradeAnalysisRecord } from '../../domain/trade-analysis/index.ts';
4:import { Rational } from '../../domain/values/index.ts';
5:import { onboardedStack } from '../../../tests/support/onboarded.ts';
6:import type { PositionChangeMember } from '../trade-workflows/index.ts';
7:import { createTradeViews } from './index.ts';
15:vi.mock('../../domain/trade-analysis/index.ts', async (importOriginal) => {
16:  const original = await importOriginal<typeof import('../../domain/trade-analysis/index.ts')>();
96:describe('Trade Summary', () => {
97:  it('should give each Planned item and Planned Detail summary Stock, Long, the planned quantity, and the intended entry', async () => {
107:  it('should give each Open item and Open Detail summary Stock, Long, the open quantity, and the average open cost, with netCost from derive', async () => {
122:  it('should give an incoherent Planned or Open item and Detail no summary and no netCost', async () => {
140:  it('should keep every other field of every item and Detail unchanged', async () => {
160:describe("getTradeDetail: open lots' average (A236)", () => {
161:  it('should give a stock Trade the Trade Summary price', async () => {
```

### 67

```sh
grep -rlnE "plannedLongStockSummary|plannedTradeSummary|closedLongStockSummary|openTradeSummary|openLongStockSummary|optionSummary" src tests --include='*.ts' --include='*.tsx' | grep -E "test"
```

```
tests/support/closed-detail-fixtures.ts
tests/support/option-detail-fixtures.ts
```

### 68

```sh
grep -nE "derive\(|valuationDate|const (state|derived)|function (state|derived)" src/domain/trade-analysis/evaluate-conditions.test.ts src/domain/trade-analysis/evaluate-option.test.ts src/domain/trade-analysis/evaluate-status.test.ts src/domain/trade-analysis/evaluate-trigger.test.ts src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/odds.test.ts src/domain/trade-analysis/outcomes.test.ts src/domain/trade-analysis/plan-call.test.ts src/domain/trade-analysis/replay-series.test.ts src/coordinators/valuation/attention.test.ts src/coordinators/valuation/meter.test.ts tests/support/open-detail-fixtures.ts tests/support/option-detail-fixtures.ts tests/support/closed-detail-fixtures.ts
```

```
src/domain/trade-analysis/evaluate-status.test.ts:12:function derivedAt(valuationDate: string): DerivedTradeState {
src/domain/trade-analysis/evaluate-status.test.ts:13:  const result = derive({ record: osRecord([OS_S1]), valuationDate });
src/domain/trade-analysis/evaluate-status.test.ts:29:    const state = derivedAt('2026-11-20');
src/domain/trade-analysis/evaluate-status.test.ts:36:    const state = derivedAt('2026-11-23');
src/domain/trade-analysis/evaluate-status.test.ts:47:    const state = derivedAt('2026-11-20');
src/domain/trade-analysis/evaluate-conditions.test.ts:19:function derivedState(record: TradeAnalysisRecord, valuationDate: string): DerivedTradeState {
src/domain/trade-analysis/evaluate-conditions.test.ts:20:  const result = derive({ record, valuationDate });
src/domain/trade-analysis/evaluate-trigger.test.ts:12:function derivedState(record: TradeAnalysisRecord): DerivedTradeState {
src/domain/trade-analysis/evaluate-trigger.test.ts:13:  const result = derive({ record, valuationDate: DATE });
src/domain/trade-analysis/evaluate-option.test.ts:15:function derivedState(record: TradeAnalysisRecord, valuationDate?: string): DerivedTradeState {
src/domain/trade-analysis/evaluate-option.test.ts:16:  const result = derive(valuationDate === undefined ? { record } : { record, valuationDate });
src/domain/trade-analysis/evaluate-option.test.ts:112:    const requirements = derive({ record, valuationDate: '2026-11-20' });
src/domain/trade-analysis/evaluate-option.test.ts:115:      { instrument: OC_CONTRACT, valuationDate: '2026-11-20', earliestRelevance: OC_PC1.economicTime },
src/domain/trade-analysis/evaluate-option.test.ts:116:      { instrument: XYZ, valuationDate: '2026-11-20', earliestRelevance: OC_PC1.economicTime },
src/domain/trade-analysis/evaluate-option.test.ts:168:    const stateOn = (date: string) => derivedState(record, date);
src/domain/trade-analysis/evaluate-option.test.ts:178:    const requirementsOn = (valuationDate: string) => {
src/domain/trade-analysis/evaluate-option.test.ts:179:      const derived = derive({ record, valuationDate });
src/domain/trade-analysis/outcomes.test.ts:22:  const state = derive({ record: series.record, cutoff: closeOf(date), valuationDate: date });
src/domain/trade-analysis/outcomes.test.ts:86:    const state = derive({ record: R_BREN_U.record, cutoff: closeOf(date), valuationDate: date });
src/domain/trade-analysis/plan-call.test.ts:19:  const state = derive({ record, valuationDate: date });
src/domain/trade-analysis/evaluate.test.ts:11:function derivedState(record: TradeAnalysisRecord, cutoff?: string): DerivedTradeState {
src/domain/trade-analysis/evaluate.test.ts:12:  const result = derive({ record, ...(cutoff && { cutoff }) });
src/domain/trade-analysis/evaluate.test.ts:36:    expect(evaluation.valuationDate).toBe('2026-10-12');
src/domain/trade-analysis/evaluate.test.ts:100:  const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:168:  const state = derivedState(referenceRecord([PC1, TUESDAY_PC2]));
src/domain/trade-analysis/evaluate.test.ts:276:    const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:295:    const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:305:    const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:317:  const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:343:  const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:377:  const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:401:  const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:443:    const state = derivedState(referenceRecord([PC1, PC2]));
src/domain/trade-analysis/evaluate.test.ts:450:    const state = derivedState(referenceRecord([PC1, TUESDAY_PC2]));
src/domain/trade-analysis/evaluate.test.ts:455:    const state = derivedState(referenceRecord([]));
src/domain/trade-analysis/odds.test.ts:22:  const state = derive({ record: series.record, cutoff: closeOf(date), valuationDate: date });
src/coordinators/valuation/meter.test.ts:23:  const state = derive({ record: series.record, cutoff: closeOf(date), valuationDate: date });
tests/support/open-detail-fixtures.ts:63:  const derived = derive({ record });
tests/support/open-detail-fixtures.ts:116:  const derived = derive({ record });
tests/support/open-detail-fixtures.ts:140:  const derived = derive({ record: referenceRecord(positionChanges, options.storedLifecycle ?? 'Open') });
src/coordinators/valuation/attention.test.ts:30:function state(): DerivedTradeState {
src/coordinators/valuation/attention.test.ts:31:  const result = derive({ record: referenceRecord([PC1, PC2]) });
src/domain/trade-analysis/replay-series.test.ts:136:    const derivedOf = (record: TradeAnalysisRecord, valuationDate: string) => {
src/domain/trade-analysis/replay-series.test.ts:137:      const state = derive({ record, valuationDate });
tests/support/closed-detail-fixtures.ts:17:  const derived = derive({ record: referenceRecord(positionChanges, 'Closed') });
tests/support/option-detail-fixtures.ts:72:function plannedPart(which: OptionTradeName, record: TradeAnalysisRecord, valuationDate?: string) {
tests/support/option-detail-fixtures.ts:73:  const derived = derive(valuationDate === undefined ? { record } : { record, valuationDate });
```

### 69

```sh
grep -nE "derivedState\([a-zA-Z]+(\([^)]*\))?\)" src/domain/trade-analysis/evaluate-option.test.ts | head -30; echo ---; grep -cE "derivedState\([a-zA-Z]+(\([^)]*\))?\)" src/domain/trade-analysis/evaluate-option.test.ts
```

```
45:    const call = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame: frameOf(XYZ, '52.00') });
50:    const put = evaluate({ state: derivedState(osRecord([OS_S1])), frame: frameOf(OS_CONTRACT, '0.80'), underlyingFrame: frameOf(MNO, '47.00') });
59:    const e = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame: frameOf(XYZ, '52.00') });
73:    const put = evaluate({ state: derivedState(osRecord([OS_S1])), frame: frameOf(OS_CONTRACT, '0.80'), underlyingFrame: frameOf(MNO, '47.00') });
86:    const call = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: frameOf(OC_CONTRACT, '0.90'), underlyingFrame: frameOf(XYZ, '47.50') });
94:    const put = evaluate({ state: derivedState(osRecord([OS_S1])), frame: frameOf(OS_CONTRACT, '3.80'), underlyingFrame: frameOf(MNO, '41.50') });
119:      state: derivedState(record),
133:    const e = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame });
154:    const e = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: frameOf(OC_CONTRACT, '0'), underlyingFrame: frameOf(XYZ, '52.00') });
203:    const open = derivedState(ocRecord([OC_PC1, OC_PC2]));
209:    const stock = evaluate({ state: derivedState(referenceRecord([PC1, PC2])), frame: frameOf(XYZ, '52.00') });
211:    const flat = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_X1])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame: frameOf(XYZ, '52.00') });
219:    const e = evaluate({ state: derivedState(ocRecord([OC_PC1, tuesdayPc2])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame: frameOf(XYZ, '52.00') });
229:    const e = evaluate({ state: derivedState(ocRecord([OC_PC1, tuesdayPc2])), frame: frameOf(OC_CONTRACT, '2.40'), underlyingFrame: frameOf(XYZ, '52.00') });
248:    evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: contractFrame(resolution), underlyingFrame: frameOf(XYZ, price) }).conditions;
273:    const conditions = evaluate({ state: derivedState(ocRecord([OC_PC1, OC_PC2])), frame: contractFrame({ kind: 'Missing' }), underlyingFrame: missingFrame(XYZ, '2026-10-12', MONDAY_CLOSE) }).conditions;
---
16
```

### 70

```sh
grep -rnEi "foreign|another instrument|other instrument|wrong instrument|not the underlying|differs" src/domain/trade-analysis/*.test.ts src/coordinators/valuation/*.test.ts
```

```
src/domain/trade-analysis/evaluate-status.test.ts:28:  it('should throw when the frame trading date differs from the state valuation date', () => {
src/domain/trade-analysis/trade-analysis.test.ts:104:  it('should reject a leg whose symbol differs from the Plan\'s underlying with UnderlyingMismatch', () => {
```

### 71

```sh
grep -nE "^\s*it\(" src/domain/trade-analysis/evaluate.test.ts src/domain/trade-analysis/evaluate-option.test.ts | grep -iE "mark for|frame for|frame.s|underlying.s frame|close|cutoff|other|position.s"
```

```
src/domain/trade-analysis/evaluate-option.test.ts:141:  it('should read an underlying frame for another symbol as Unavailable MarkMissing for the Underlying, not as its price', () => {
src/domain/trade-analysis/evaluate-option.test.ts:145:  it('should read an underlying frame for another trading date as Unavailable MarkMissing for the Underlying', () => {
src/domain/trade-analysis/evaluate-option.test.ts:149:  it('should read an underlying frame with a different cutoff than the contract frame as Unavailable MarkMissing for the Underlying', () => {
src/domain/trade-analysis/evaluate.test.ts:171:  it('should return current figures as Unavailable with reason AwaitingClose after 2026-10-12 when PC2 is dated Tuesday 10:00 and the frame is Monday\'s', () => {
src/domain/trade-analysis/evaluate.test.ts:192:  it('should evaluate the state derived at Monday close with Monday Mark as the dated line: 60 shares, P&L $113.00, risk to stop $270.00, worst case $3,120.00, reward $240.00', () => {
src/domain/trade-analysis/evaluate.test.ts:215:  it('should give AwaitingClose the session after its date as due, Mon Oct 12 for a Trade opened Mon 10:00 after Fridays Marks', () => {
src/domain/trade-analysis/evaluate.test.ts:233:  it('should, given only a Friday Mark and Monday fills, return no dated line (no exposure at Friday close) and at-entry figures for all 100 shares: risk from entry $268.00, reward from entry $582.00', () => {
src/domain/trade-analysis/evaluate.test.ts:249:  it('should return at-entry figures for Lots opened after the Stale context close when the frame is Missing', () => {
src/domain/trade-analysis/evaluate.test.ts:330:  it('should return Maximum Incremental Reward Unbounded Above when the Mark is Missing, and the other three as Unavailable MarkMissing', () => {
src/domain/trade-analysis/evaluate.test.ts:449:  it('should bind no Mark when a Lot opened after the frame close', () => {
```

### 72

```sh
grep -nE "^\s*(it|describe)\(" src/domain/trade-analysis/evaluate.test.ts | awk -F: '$1>=265 && $1<=460'
```

```
265:  it('should return at-entry figures for every remaining Lot when the frame is Missing without Stale context', () => {
274:describe('A frame for a different Instrument', () => {
275:  it('should return the Mark-dependent figures as Unavailable MarkMissing naming the Position Instrument when the frame is for a different Instrument', () => {
294:  it('should report coverage as Missing, with no Stale context, when the frame is for a different Instrument', () => {
304:  it('should return at-entry figures for every remaining Lot when the frame is for a different Instrument', () => {
316:describe('ongoing risk and reward (Mark 52.00)', () => {
319:  it('should return Ongoing Risk to Stop $450.00 (9/5 R), Worst-Case Ongoing Risk $5,200.00 (104/5 R), Incremental Reward to Target $400.00 (8/5 R), and Maximum Incremental Reward Unbounded Above', () => {
330:  it('should return Maximum Incremental Reward Unbounded Above when the Mark is Missing, and the other three as Unavailable MarkMissing', () => {
342:describe('Stop crossed (Mark 47.00)', () => {
346:  it('should report the Stop Breached, Ongoing Risk to Stop $0.00, Stop Overrun $50.00 (1/5 R), Worst-Case $4,700.00, Incremental Reward $900.00, and Current Marked Trade P&L -$320.00 (-32/25 R)', () => {
361:  it('should report a Mark of exactly 47.50 as Breached with Overrun $0.00 (A42)', () => {
371:  it('should return no Deviation occurrence (A44)', () => {
376:describe('Target reached (Mark 57.00)', () => {
380:  it('should report the Target Reached, Incremental Reward to Target $0.00, Target Overrun $100.00 (2/5 R), and Ongoing Risk to Stop $950.00 (19/5 R)', () => {
393:  it('should not classify the reached Target as a Deviation (AC-CALC-003)', () => {
400:describe('per-condition status', () => {
403:  it('should return each Stop and Target condition with its identity, kind UnderlyingPrice, boundary, status, distance in dollars and Plan R, Overrun when crossed, and its evidence', () => {
420:  it('should return each condition as Unavailable with the Mark reason when the Mark is Missing or acknowledged', () => {
430:  it('should return the observation binding it used and deep-equal results for identical inputs', () => {
439:describe('observation binding', () => {
442:  it('should bind no Mark when the frame is for a different Instrument', () => {
449:  it('should bind no Mark when a Lot opened after the frame close', () => {
454:  it('should bind no Mark when no Position remains', () => {
```

