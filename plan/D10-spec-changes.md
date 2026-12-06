# D10: proposed spec text changes

**Agreed by the user on 2026-12-06 and made in `specs/` by plan revision 149 (decision 156).** Drafted 2026-12-06 on `claude-opus-5.5` at `de5a6138`, with the D10 breakdown draft (`plan/D10-multi-leg-strategies.md`). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). Nothing here is made in `specs/` until the user agrees the exact text; it is made with the plan revision that agrees the breakdown.

## Why there are spec changes

- **Plans by selection criteria are out of scope** (items 1, 2, 3, 9, 10, 11 and 12; the user's decision, 2026-12-06). The specs allow a Planned Leg by "complete objective selection criteria" but never define one; the user never asked for it and rules it out. Every Planned Leg names its exact contract, so `Not Verifiable`, a fill that can't be checked for missing evidence, goes too.
- **An Underlying-price condition can't always be measured** (item 4). Decision 31 measures one at the Planned Expiration Payoff. With two expirations there is no Planned payoff (ADR 0007, kept by item 6); with an Iron Condor the payoff falls on both sides, so it takes one Underlying-price Stop on each side and its 1R is the larger side's loss. Questions Q9 (answered (b)) and Q9.1.
- **A structure-value condition is "worked from the contract"** (item 5), which reads as one contract. For a structure it is every leg's, at one session (Market Data already requires synchronized same-date Marks for multi-Instrument structures).

- **A PMCC's payoff chart is an estimate** (items 6, 7 and 8). The user chose, in question Q5, to relax ADR 0007 for the Current payoff only. While the legs expire on different dates, the later leg is priced with Black-Scholes at the volatility read back from its own Mark. The result is labelled an Estimate and no exact figure reads it. The chart is exact again once the short call's session ends out of the money; a call that ends in the money keeps the estimate until its outcome is recorded (question Q5.1).

There are 12 items: the glossary (item 1), Trade Analysis (items 2, 3, 4, 5 and 7), ADR 0007 (item 6), the acceptance contract (items 8, 9 and 10), the spec index (item 11) and the Reference Catalog (item 12).

### Item 1. `specs/glossary.md`: Planned Leg and Planned Leg Fulfillment

A Planned Leg names its exact contract; with no criteria there is no missing selection evidence, so `Not Verifiable` goes (the user's decision, 2026-12-06).

**Now:**

> | **Planned Leg** | One intended instrument role, signed quantity, and exact contract or complete objective selection criteria within a Plan. | Actual Leg, TBD leg |
> …
> | **Planned Leg Fulfillment** | The derived per-leg result `Unfilled`, `Partially Filled`, `Filled as Planned`, `Filled with Deviation`, `Not Entered`, or `Not Verifiable` under the frozen Plan evidence. | Position state, guessed conformance |

**Proposed:**

> | **Planned Leg** | One intended instrument role, signed quantity, and exact contract within a Plan. | Actual Leg, TBD leg, selection criteria |
> …
> | **Planned Leg Fulfillment** | The derived per-leg result `Unfilled`, `Partially Filled`, `Filled as Planned`, `Filled with Deviation`, or `Not Entered` under the frozen Plan. | Position state, guessed conformance |

### Item 2. `specs/design/trade-analysis.md`: `assessPlan`, first paragraph

Exact contracts only; no conformance evidence to retain.

**Now:**

> Accepts proposed Plan facts and the immutable Strategy shape. It validates leg coherence, exact contracts or complete objective criteria, management coverage, and a calculable numeric Plan Baseline. Acceptance returns normalized Plan semantics, the positive dollar value of 1R, independently available Planned Expiration Payoff, and retained conformance-evidence requirements. Confirmation time—not the strategy label—freezes these values.

**Proposed:**

> Accepts proposed Plan facts and the immutable Strategy shape. It validates leg coherence, exact contracts, management coverage, and a calculable numeric Plan Baseline. Acceptance returns normalized Plan semantics, the positive dollar value of 1R, and independently available Planned Expiration Payoff. Confirmation time—not the strategy label—freezes these values.

### Item 3. `specs/design/trade-analysis.md`: `derive`, Planned Leg fulfillment

No selection evidence, so no `NotVerifiable`.

**Now:**

> Planned Leg fulfillment is independently `Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, `NotEntered`, or `NotVerifiable`. Not Entered applies to an untouched leg when a partially executed Trade ends. A mismatch is deterministic only when retained selection evidence can reproduce it; absent evidence yields Not Verifiable rather than assumed conformance or Deviation.

**Proposed:**

> Planned Leg fulfillment is independently `Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, or `NotEntered`. Not Entered applies to an untouched leg when a partially executed Trade ends.

### Item 4. `specs/design/trade-analysis.md`: `assessPlan`, the Plan Baseline paragraph

One rule for which Strategies take an Underlying-price Stop or Target (question Q9).

**Now:**

> The Plan Baseline evaluates intended entry against every original Stop and Target using the same independent-OR and nearest nonnegative monetary-boundary policy used by current headlines. It contains Original Planned Risk, Original Planned Reward, planned reward/risk ratio, and per-condition basis; Original Planned Risk must be positive and is exactly 1R. An underlying-price option Stop must also contain a frozen monetary loss boundary for measurement, without being mislabeled as a structure-value trigger.

**Proposed:**

> The Plan Baseline evaluates intended entry against every original Stop and Target using the same independent-OR and nearest nonnegative monetary-boundary policy used by current headlines. It contains Original Planned Risk, Original Planned Reward, planned reward/risk ratio, and per-condition basis; Original Planned Risk must be positive and is exactly 1R. An underlying-price option Stop must also contain a frozen monetary loss boundary for measurement, without being mislabeled as a structure-value trigger. An Underlying-price condition is valid only where the Planned Expiration Payoff is available; its side is the side on which the payoff falls. Where the payoff falls on both sides of the intended entry, a Plan may hold one Underlying-price Stop on each side and no Underlying-price Target; each side's loss is measured at its trigger, and 1R is the larger of the two sides' losses, each side needing a Stop. A Plan with multiple expirations uses structure-value conditions only.

### Item 5. `specs/design/trade-analysis.md`: `evaluate`, first paragraph

A structure's value needs every leg's Mark for one session (P202, P203).

**Now:**

> Accepts one `DerivedTradeState`, one observation for each Instrument in its exact observation requirements, and any required historical condition evidence. Each observation is a Mark, a missing Mark, an acknowledged unavailability, or outside session-policy coverage. Each figure is worked from its own Instrument's observation: a Position's value from its Instrument, a structure-value condition from the contract, an Underlying-price condition from the Underlying. There is no primary Instrument. A call that gives no observation at all for a required Instrument is refused; observations beyond the requirements are ignored (plan decision 147). It returns:

**Proposed:**

> Accepts one `DerivedTradeState`, one observation for each Instrument in its exact observation requirements, and any required historical condition evidence. Each observation is a Mark, a missing Mark, an acknowledged unavailability, or outside session-policy coverage. Each figure is worked from its own Instrument's observation: a Position's value from its Instrument, a structure-value condition from the contract, or for a structure from every leg's contract at the same session, an Underlying-price condition from the Underlying. There is no primary Instrument. A call that gives no observation at all for a required Instrument is refused; observations beyond the requirements are ignored (plan decision 147). It returns:

### Item 6. `specs/adr/0007-observed-valuation-and-expiration-payoff.md`: a new paragraph at the end

Relaxes ADR 0007 for the Current payoff only (questions Q5 and Q5.1).

**Now** (the file's last paragraph):

> Amended by plan revision 134 (2026-11-28). During a regular session that has not closed, at the trader's request, the application may fetch a Provisional Price from the configured provider. It is held only while the application runs and is never a Mark. The Open list and Open Trade Detail may be valued from it by the same rules as from Marks, an Instrument without one keeping its latest Mark: valuation, risk and reward, and condition status, each labelled provisional with the prices' time. A Provisional Price never enters the Plan Call, a recorded Deviation, a report, a replay, a series, Daily Review progress or completion, or a stored fact. Only Marks for completed sessions are valuation evidence.

**Proposed:** the same paragraph, then:

> Amended by plan revision 149. While a Trade's open option legs expire on different dates, its Current Expiration Payoff is an Estimate at the nearest expiration date: each leg expiring then counts at its exercise value, and each later leg is priced by the textbook formula at the Implied Volatility read back from its own latest Mark, with the same session's Underlying Mark, the stated rate and the days it will have left. The curve and every figure read from it, such as a break-even or the greatest gain, are Estimates under the revision 106 rules; for calls only, the lowest point, where every contract ends worthless, is exact. The Estimate is Unavailable, with its reason, where an Implied Volatility can't be read back. A Planned Expiration Payoff with multiple expirations stays Unavailable: a Plan's figures are fixed at confirmation, and an Estimate is never a stored fact. Once the session of the nearest expiration date has ended, a contract expiring then that is out of the money at the Underlying's Mark for that session counts at zero before its Expiration is recorded. One that has ended in the money keeps the Estimate, at its exercise value, until its Assignment, Exercise or closing Execution is recorded. When every open option leg expires on one date, none of this applies: the payoff is exact through that date and until the Expirations are recorded.

### Item 7. `specs/design/trade-analysis.md`: `expirationPayoff`, second paragraph

**Now:**

> The operation performs no theoretical pricing. Co-expiring option structures of any Strategy are supported and Stock Legs may participate at that one expiration anchor. Current is Not Applicable when flat. Stock-only exposure without an option expiration anchor is Not Applicable. Multiple expirations are Unavailable rather than combined into a misleading one-date curve.

**Proposed:**

> The operation performs no theoretical pricing, except the labelled Current Estimate below. Co-expiring option structures of any Strategy are supported and Stock Legs may participate at that one expiration anchor. Current is Not Applicable when flat. Stock-only exposure without an option expiration anchor is Not Applicable. Planned with multiple expirations is Unavailable. Current with multiple expirations is an Estimate at the nearest expiration date (ADR 0007, plan revision 149): it needs each later leg's latest Mark and the Underlying's Mark for the same session, and is otherwise Unavailable with the Implied Volatility's reason. No other result reads it. While open legs expire on different dates, a contract of the nearest date whose expiration session has ended out of the money at the Underlying's Mark for that session counts at zero before its Expiration is recorded, so the curve is exact once one expiration date is left; one whose session has ended in the money keeps the Estimate, at its exercise value, until its Assignment, Exercise or closing Execution is recorded. Open legs that all expire on one date keep their exact payoff until their Expirations are recorded.

### Item 8. `specs/acceptance/acceptance-contract.md`: AC-CALC-004, its Then line

**Now:**

> - **Then:** Planned and Current payoff curves are independent and contain all zero crossings/touches/ranges, signed extrema, and attainment sets; current includes realized offset while open. No theoretical option price is produced. Flat current exposure is Not Applicable; multiple expirations are Unavailable; stock-only without option anchor is Not Applicable.

**Proposed:**

> - **Then:** Planned and Current payoff curves are independent and contain all zero crossings/touches/ranges, signed extrema, and attainment sets; current includes realized offset while open. No theoretical option price is produced, except the labelled Estimate of a Current payoff whose open legs expire on different dates, which every exact figure ignores (ADR 0007, plan revision 149). Flat current exposure is Not Applicable; a Planned payoff with multiple expirations is Unavailable; stock-only without option anchor is Not Applicable.

### Item 9. `specs/acceptance/acceptance-contract.md`: AC-PLAN-001, its Given line

**Now:**

> - **Given:** a selectable Account and Strategy; complete Planned Legs using exact contracts or complete objective criteria; original Stop/Target management; one completed Plan Reflection with required Thesis/Invalidation; and a calculable positive numeric Plan Baseline.

**Proposed:**

> - **Given:** a selectable Account and Strategy; complete Planned Legs using exact contracts; original Stop/Target management; one completed Plan Reflection with required Thesis/Invalidation; and a calculable positive numeric Plan Baseline.

### Item 10. `specs/acceptance/acceptance-contract.md`: AC-POS-005, its Given, Then and Evidence lines

The scenario's other results (Planned-Leg Terms, Unplanned Exposure) stay; they move with D10.5.

**Now:**

> - **Given:** partial fills serving one Planned Leg, a mismatched exact contract, an explicitly Unplanned hedge, an untouched leg when the entered Trade closes, and one objective selector whose required observation evidence is absent.
> - **Then:** results distinguish Partially Filled, Filled With Deviation, Unplanned Exposure, Not Entered, and Not Verifiable; all mismatched terms for one served leg form one Planned-Leg Terms occurrence; mismatched terms alone never infer Unplanned intent; missing evidence creates neither assumed conformance nor Deviation.
> - **Evidence:** frozen selectors/provenance, intent associations, per-leg results, and occurrence fingerprints.

**Proposed:**

> - **Given:** partial fills serving one Planned Leg, a mismatched exact contract, an explicitly Unplanned hedge, and an untouched leg when the entered Trade closes.
> - **Then:** results distinguish Partially Filled, Filled With Deviation, Unplanned Exposure, and Not Entered; all mismatched terms for one served leg form one Planned-Leg Terms occurrence; mismatched terms alone never infer Unplanned intent.
> - **Evidence:** frozen Planned Legs, intent associations, per-leg results, and occurrence fingerprints.

### Item 11. `specs/README.md`: Product boundaries, "Explicitly outside the MVP"

Names both of this breakdown's boundary changes: criteria out, and the payoff Estimate in (item 6).

**Now:**

> - Live or streaming trading, intraday valuation replay, and theoretical option pricing as valuation or projection (ADR 0007 allows labelled Estimates that explain an observed Mark; during the session, at the trader's request, the Open list and Open Trade Detail may be valued from Provisional Prices, labelled provisional, which are never replayed, recorded, or saved).
> - International instruments, non-USD accounting, brokerage cash reconciliation, Account Snapshots, and an account-equity curve.

**Proposed:**

> - Live or streaming trading, intraday valuation replay, and theoretical option pricing as valuation or projection (ADR 0007 allows labelled Estimates that explain an observed Mark, and a labelled Estimate of the Current payoff while open option legs expire on different dates; during the session, at the trader's request, the Open list and Open Trade Detail may be valued from Provisional Prices, labelled provisional, which are never replayed, recorded, or saved).
> - Planned Legs chosen by selection criteria, such as a strike range or days to expiration: every Planned Leg names its exact contract.
> - International instruments, non-USD accounting, brokerage cash reconciliation, Account Snapshots, and an account-equity curve.

### Item 12. `specs/design/reference-catalog.md`: the Iron Condor's note

**Now:**

> For Iron Condor, put/call wing widths may differ. Zero days to expiration is a per-Plan criterion, never Strategy identity.

**Proposed:**

> For Iron Condor, put/call wing widths may differ. Zero days to expiration is never Strategy identity.
