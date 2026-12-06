# D10: proposed spec text changes

**Draft, not agreed.** Drafted 2026-12-06 on `claude-opus-5.5› at `de5a6138›, with the D10 breakdown draft (`plan/D10-multi-leg-strategies.md›). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). Nothing here is made in `specs/› until the user agrees the exact text; it is made with the plan revision that agrees the breakdown.

## Why there are spec changes

- **Objective selection criteria are required but never defined** (items 1 to 3). Trade Analysis's `assessPlan› accepts "exact contracts or complete objective criteria" and returns "retained conformance-evidence requirements"; the glossary's Planned Leg has "complete objective selection criteria"; AC-POS-005 needs "one objective selector whose required observation evidence is absent". No spec says what a criterion is or what evidence it needs. The proposal is the breakdown's question Q8, option (a): two ranges per option leg, with the Underlying's Mark for the fill's session as the only evidence. No new stored field on an Execution is needed, and a mismatch keeps that Mark's identity as Trade Record already requires of a Deviation's evidence.
- **An Underlying-price condition can't always be measured** (item 4). Decision 31 measures one at the Planned Expiration Payoff. With two expirations there is no payoff (ADR 0007); with a leg chosen by criteria there is no strike; with an Iron Condor the payoff falls on both sides. Question Q9, option (a).
- **A structure-value condition is "worked from the contract"** (item 5), which reads as one contract. For a structure it is every leg's, at one session (Market Data already requires synchronized same-date Marks for multi-Instrument structures).

There are 5 items: the glossary (item 1) and Trade Analysis (items 2, 3, 4 and 5).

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
