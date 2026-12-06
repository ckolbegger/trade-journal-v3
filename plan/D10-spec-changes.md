# D10: proposed spec text changes

**Draft, not agreed.** Drafted 2026-12-06 on `claude-opus-5.5` at `de5a6138`, with the D10 breakdown draft (`plan/D10-multi-leg-strategies.md`). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). Nothing here is made in `specs/` until the user agrees the exact text; it is made with the plan revision that agrees the breakdown.

## Why there are spec changes

- **Objective selection criteria are required but never defined** (items 1 to 3). Trade Analysis's `assessPlan` accepts "exact contracts or complete objective criteria" and returns "retained conformance-evidence requirements"; the glossary's Planned Leg has "complete objective selection criteria"; AC-POS-005 needs "one objective selector whose required observation evidence is absent". No spec says what a criterion is or what evidence it needs. The proposal is the breakdown's question Q8, option (a): two ranges per option leg, with the Underlying's Mark for the fill's session as the only evidence. No new stored field on an Execution is needed, and a mismatch keeps that Mark's identity as Trade Record already requires of a Deviation's evidence.
- **An Underlying-price condition can't always be measured** (item 4). Decision 31 measures one at the Planned Expiration Payoff. With two expirations there is no Planned payoff (ADR 0007, kept by item 6); with a leg chosen by criteria there is no strike; with an Iron Condor the payoff falls on both sides. Question Q9, option (a).
- **A structure-value condition is "worked from the contract"** (item 5), which reads as one contract. For a structure it is every leg's, at one session (Market Data already requires synchronized same-date Marks for multi-Instrument structures).

- **A PMCC's payoff chart is an estimate** (items 6, 7 and 8). The user chose, in question Q5, to relax ADR 0007 for the Current payoff only. While the legs expire on different dates, the later leg is priced with Black-Scholes at the volatility read back from its own Mark. The result is labelled an Estimate and no exact figure reads it. The chart is exact again once the short call's session ends out of the money; a call that ends in the money keeps the estimate until its outcome is recorded (question Q5.1).

There are 8 items: the glossary (item 1), Trade Analysis (items 2, 3, 4, 5 and 7), ADR 0007 (item 6) and the acceptance contract (item 8).

### Item 1. `specs/glossary.md`: a new row after Planned Leg

Names what "complete objective selection criteria" are (question Q8).

**Now:**

> | **Planned Leg** | One intended instrument role, signed quantity, and exact contract or complete objective selection criteria within a Plan. | Actual Leg, TBD leg |

**Proposed:**

> | **Planned Leg** | One intended instrument role, signed quantity, and exact contract or complete objective selection criteria within a Plan. | Actual Leg, TBD leg |
> | **Selection Criteria** | A Planned Leg's objective rules for its option contract, checked against each fill: a range of days to expiration, and a range of strike distance in percent from the Underlying's Mark for the fill's session. | Target strike, contract guess |

### Item 2. `specs/trade-analysis.md`: `assessPlan`, first paragraph

What a complete criterion is, and what evidence it needs (question Q8).

**Now:**

> Accepts proposed Plan facts and the immutable Strategy shape. It validates leg coherence, exact contracts or complete objective criteria, management coverage, and a calculable numeric Plan Baseline. Acceptance returns normalized Plan semantics, the positive dollar value of 1R, independently available Planned Expiration Payoff, and retained conformance-evidence requirements. Confirmation time—not the strategy label—freezes these values.

**Proposed:**

> Accepts proposed Plan facts and the immutable Strategy shape. It validates leg coherence, exact contracts or complete objective criteria, management coverage, and a calculable numeric Plan Baseline. Acceptance returns normalized Plan semantics, the positive dollar value of 1R, independently available Planned Expiration Payoff, and retained conformance-evidence requirements. Confirmation time—not the strategy label—freezes these values. Complete objective criteria for an option leg are a days-to-expiration range, counted from the fill's trading date, and a strike range as a percentage below or above the Underlying's Mark for the fill's session; that Mark is the leg's retained conformance-evidence requirement. A Stock leg always names its exact Instrument.

### Item 3. `specs/trade-analysis.md`: `derive`, Planned Leg fulfillment

Which evidence each criterion needs, so AC-POS-005's Not Verifiable case is exact (question Q8).

**Now:**

> Planned Leg fulfillment is independently `Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, `NotEntered`, or `NotVerifiable`. Not Entered applies to an untouched leg when a partially executed Trade ends. A mismatch is deterministic only when retained selection evidence can reproduce it; absent evidence yields Not Verifiable rather than assumed conformance or Deviation.

**Proposed:**

> Planned Leg fulfillment is independently `Unfilled`, `PartiallyFilled`, `FilledAsPlanned`, `FilledWithDeviation`, `NotEntered`, or `NotVerifiable`. Not Entered applies to an untouched leg when a partially executed Trade ends. A mismatch is deterministic only when retained selection evidence can reproduce it; absent evidence yields Not Verifiable rather than assumed conformance or Deviation. A days-to-expiration range is checked from the Execution alone. A strike range is checked against the Underlying's Mark for the Execution's session, given as historical evidence; while that Mark is missing or acknowledged unavailable the strike range is Not Verifiable, and a mismatch keeps the Mark's identity.

### Item 4. `specs/trade-analysis.md`: `assessPlan`, the Plan Baseline paragraph

One rule for which Strategies take an Underlying-price Stop or Target (question Q9).

**Now:**

> The Plan Baseline evaluates intended entry against every original Stop and Target using the same independent-OR and nearest nonnegative monetary-boundary policy used by current headlines. It contains Original Planned Risk, Original Planned Reward, planned reward/risk ratio, and per-condition basis; Original Planned Risk must be positive and is exactly 1R. An underlying-price option Stop must also contain a frozen monetary loss boundary for measurement, without being mislabeled as a structure-value trigger.

**Proposed:**

> The Plan Baseline evaluates intended entry against every original Stop and Target using the same independent-OR and nearest nonnegative monetary-boundary policy used by current headlines. It contains Original Planned Risk, Original Planned Reward, planned reward/risk ratio, and per-condition basis; Original Planned Risk must be positive and is exactly 1R. An underlying-price option Stop must also contain a frozen monetary loss boundary for measurement, without being mislabeled as a structure-value trigger. An Underlying-price condition is valid only where the Planned Expiration Payoff is available and never rises, or never falls, as the Underlying's price rises; its side is the side on which the payoff falls. A Plan with multiple expirations, a payoff that falls on both sides, or a leg chosen by criteria uses structure-value conditions only.

### Item 5. `specs/trade-analysis.md`: `evaluate`, first paragraph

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

> Amended by plan revision 149. While a Trade's open option legs expire on different dates, its Current Expiration Payoff is an Estimate at the nearest expiration date: each leg expiring then counts at its exercise value, and each later leg is priced by the textbook formula at the Implied Volatility read back from its own latest Mark, with the same session's Underlying Mark, the stated rate and the days it will have left. The curve and every figure read from it, such as a break-even or the greatest gain, are Estimates under the revision 106 rules; for calls only, the lowest point, where every contract ends worthless, is exact. The Estimate is Unavailable, with its reason, where an Implied Volatility can't be read back. A Planned Expiration Payoff with multiple expirations stays Unavailable: a Plan's figures are fixed at confirmation, and an Estimate is never a stored fact. Once the session of a contract's expiration has ended with that contract out of the money at the Underlying's Mark for that session, the payoff counts it at zero before its Expiration is recorded. One that has ended in the money keeps the Estimate, at its exercise value, until its Assignment, Exercise or closing Execution is recorded.

### Item 7. `specs/design/trade-analysis.md`: `expirationPayoff`, second paragraph

**Now:**

> The operation performs no theoretical pricing. Co-expiring option structures of any Strategy are supported and Stock Legs may participate at that one expiration anchor. Current is Not Applicable when flat. Stock-only exposure without an option expiration anchor is Not Applicable. Multiple expirations are Unavailable rather than combined into a misleading one-date curve.

**Proposed:**

> The operation performs no theoretical pricing, except the labelled Current Estimate below. Co-expiring option structures of any Strategy are supported and Stock Legs may participate at that one expiration anchor. Current is Not Applicable when flat. Stock-only exposure without an option expiration anchor is Not Applicable. Planned with multiple expirations is Unavailable. Current with multiple expirations is an Estimate at the nearest expiration date (ADR 0007, plan revision 149): it needs each later leg's latest Mark and the Underlying's Mark for the same session, and is otherwise Unavailable with the Implied Volatility's reason. No other result reads it. A contract whose expiration session has ended out of the money at the Underlying's Mark for that session counts at zero before its Expiration is recorded, so the curve is exact once one expiration date is left. A contract whose expiration session has ended in the money keeps the Estimate, at its exercise value, until its Assignment, Exercise or closing Execution is recorded.

### Item 8. `specs/acceptance/acceptance-contract.md`: AC-CALC-004, its Then line

**Now:**

> - **Then:** Planned and Current payoff curves are independent and contain all zero crossings/touches/ranges, signed extrema, and attainment sets; current includes realized offset while open. No theoretical option price is produced. Flat current exposure is Not Applicable; multiple expirations are Unavailable; stock-only without option anchor is Not Applicable.

**Proposed:**

> - **Then:** Planned and Current payoff curves are independent and contain all zero crossings/touches/ranges, signed extrema, and attainment sets; current includes realized offset while open. No theoretical option price is produced, except the labelled Estimate of a Current payoff whose open legs expire on different dates, which every exact figure ignores (ADR 0007, plan revision 149). Flat current exposure is Not Applicable; a Planned payoff with multiple expirations is Unavailable; stock-only without option anchor is Not Applicable.
