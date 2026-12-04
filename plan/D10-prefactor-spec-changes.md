# The D10 prefactor: proposed spec text changes

**Agreed.** Items 1 and 3 agreed by the user on 2026-12-04 (Q20; item 3.2 reworded after Q25 and agreed with Q26), item 2 (Q21), items 4.2 and 4.3 (Q22); item 4.1 dropped (Q27). Made in `specs/` with plan decision 147. Started 2026-12-03 on `claude-opus-5.5` during the D10 prefactor's design session ([D10-prefactor-design.md](D10-prefactor-design.md)). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). Nothing here is made in `specs/` until the user agrees the exact text; the agreed text is made with the plan decision that records the design (147 at the time of writing).

## 1. The Open list's order follows the latest prices

From the design record, section 2.2 (the user, 2026-12-03): while the Open list is valued from Provisional Prices, its attention order uses that same valuation. Two sentences in `specs/design/trade-views-and-reporting.md` state the Mark-based order.

### 1.1 `specs/design/trade-views-and-reporting.md`, `browseTrades` (line 26)

Now:

> The Open list is a single page that is valued in full, and its default order is the Daily Review's attention order at the current Expected Mark Date; Planned and Closed keep their factual sorts (plan decision 117, 2026-11-17).

Agreed (the user, 2026-12-04, Q20):

> The Open list is a single page that is valued in full, and its default order is the Daily Review's attention order, applied to the valuation the list shows: at the current Expected Mark Date, or at Provisional Prices when the trader has asked for them (plan decision 147); Planned and Closed keep their factual sorts (plan decision 117, 2026-11-17).

### 1.2 `specs/design/trade-views-and-reporting.md`, `getTradeDetail` (line 66)

Now:

> The Open list keeps its attention order at the current Expected Mark Date.

Agreed (the user, 2026-12-04, Q20):

> The Open list orders its rows by the same attention rules applied to that provisional valuation, so a row moves as its prices bring it nearer to, or past, its Stop or Target (plan decision 147).

### 1.3 Checked, no change proposed

- ADR 0007's amendment of revision 134 lists what a Provisional Price may value ("valuation, risk and reward, and condition status") and what it never enters; the Open list's order is in neither list. Agreed (the user, 2026-12-04, Q20): no change; the order follows condition status, which the amendment already allows.
- The glossary's Provisional Price ("It may value the Open list and Open Trade Detail, labelled provisional; it is never … used by the Daily Review or a report") allows it.
- `specs/design/overview.md` (line 236) is the Daily Review's own order, which stays Mark-only.

## 2. Trade Analysis's interface

From the design record, sections 3 and 4: `derive` answers what a Trade plans and holds as two linked lists and builds the Trade Summary; `evaluate` takes one observation per required Instrument, has no primary Instrument, and reports each Instrument's price with its source. All in `specs/design/trade-analysis.md`.

### 2.1 `DerivedTradeState` (lines 32 to 44)

Now:

```text
DerivedTradeState =
  TradeId and source FactRevision
  analysis cutoff
  effective ordered facts
  Instrument Positions and open Lots
  expected FIFO Lot Matches and allocated fees
  realized result and remaining opening fees
  expected Lifecycle State and agreement status
  Terminal Disposition when terminal
  Plan Baseline, 1R, Entry Resolution Point, and Entry Quality
  effective management conditions
  exact observation requirements
  deterministic fact-only Deviations
```

Agreed (the user, 2026-12-04, Q20):

```text
DerivedTradeState =
  TradeId and source FactRevision
  analysis cutoff
  effective ordered facts
  Planned Legs, in the Strategy's role order, each with its Planned Leg Fulfillment
  Instrument Positions and open Lots, each with the Planned Legs it serves;
    an option Position also with its expiration date and contract status
  watched Instruments: each Instrument held now or before, and each option's Underlying
  nearest expiration, holds a stock position, holds an option position
  Trade Summary
  expected FIFO Lot Matches and allocated fees
  realized result and remaining opening fees
  expected Lifecycle State and agreement status
  Terminal Disposition when terminal
  Plan Baseline, 1R, Entry Resolution Point, and Entry Quality
  effective management conditions
  exact observation requirements
  deterministic fact-only Deviations
```

Carries out: design record, sections 3.2, 3.4, 3.5 and 3.7.

### 2.2 `derive`: expirations, what is held, and facts that can't be replayed (line 65)

Now:

> Given a valuation date, it gives each open option position's contract status at that date: `Live` before the expiration date, `DueToday` on it, `PastExpiration` after it. Its exact observation requirements follow that status, and `evaluate` reads the status rather than comparing dates (plan decision 101, 2026-11-10).

Agreed (the user, 2026-12-04, Q20), the paragraph kept and one added after it:

> Each answer that depends on the lifecycle is read the same way: a Planned Trade from its Planned Legs, an Open Trade from what it holds now, a Closed Trade from what it held. This gives the nearest expiration, when there is one (for a Closed Trade, the last date an Expiration disposed of contracts; none when Executions alone closed it), whether the Trade holds a stock position and an option position, and the Trade Summary. Later expiration dates stay on each option Position. Days or sessions left are counted by the caller. When the facts can't be replayed, the result still carries the Planned Legs (plan decision 147).

Carries out: design record, sections 3.3, 3.4, 3.5 and 3.7.

### 2.3 `evaluate`: one observation per required Instrument (line 75)

Now:

> Accepts one `DerivedTradeState`, an exact observation frame, and any required historical condition evidence. It returns:

Agreed (the user, 2026-12-04, Q20):

> Accepts one `DerivedTradeState`, one observation for each Instrument in its exact observation requirements, and any required historical condition evidence. Each observation is a Mark, a missing Mark, an acknowledged unavailability, or outside session-policy coverage. Each figure is worked from its own Instrument's observation: a Position's value from its Instrument, a structure-value condition from the contract, an Underlying-price condition from the Underlying. There is no primary Instrument. A call that gives no observation at all for a required Instrument is refused; observations beyond the requirements are ignored (plan decision 147). It returns:

Carries out: design record, section 4.1.

### 2.4 `evaluate`: each Instrument's price and its source (line 83)

Now:

> - Mark-dependent Deviation occurrences and the observation binding used.

Agreed (the user, 2026-12-04, Q20):

> - Mark-dependent Deviation occurrences and the observation binding used: for each Instrument it was given, held (with the Planned Legs it serves) or watched only as an Underlying, and the price used with its source: a Mark (its session, source and revision), a Provisional Price (its time), or why there is none, with the latest older Mark as context when there is one (plan decision 147).

Carries out: design record, section 4.2. Optional: lines 77 and 83 already promise a per-Instrument answer; this spells it out.

### 2.5 `evaluate`: a Provisional Price is its own kind of observation (line 85)

Now, the third to fifth sentences:

> A caller may instead supply a frame of Provisional Prices for the session in progress; the result is a provisional evaluation by the same rules. An Instrument with no Provisional Price takes its latest eligible Mark in that frame, and only an Instrument with neither is Missing. The caller labels the result provisional and never records it (plan decision 144).

Agreed (the user, 2026-12-04, Q20):

> For the session in progress a caller may instead give an Instrument its Provisional Price, as its own kind of observation and never as a Mark; an Instrument with none is given its latest eligible Mark, and only an Instrument with neither is Missing. The result is a provisional evaluation by the same rules, and each Instrument's entry names its price's source. The caller labels the result provisional and never records it (plan decisions 144 and 147).

Carries out: design record, section 4.2.

### 2.6 Staged evaluation diagram (line 127)

Now:

```text
    C->>C: Obtain one snapshot-bound observation frame
```

Agreed (the user, 2026-12-04, Q20):

```text
    C->>C: Obtain one snapshot-bound observation per required Instrument
```

Carries out: design record, section 4.1.

## 3. The screens: changes measured from one before, and the meter while settlement is due

From the design record, sections 2.1, 5.2 and 5.3. `specs/` says nothing today about the P&L card's change line, the Marks table's Change or the meter, so each item adds text after the last sentence of `getTradeDetail`'s closing paragraph in `specs/design/trade-views-and-reporting.md` (line 66; item 1.2 changes another sentence of it).

### 3.1 Every change is measured from the session just before (after line 66)

Now, the paragraph ends:

> A provisional valuation is never bound as evidence and never used by the Daily Review, a replay or a report (plan decision 144).

Agreed (the user, 2026-12-04, Q20), a paragraph added after it:

> Every figure that compares now with an earlier reading is measured from one before: Trade Detail's change in Trade P&L since a session, each Instrument's Change in the Marks table, and the earlier reading on the meter (where the result stands between its Stop and Target results), on Trade Detail and the Open list alike. While the session is in progress and the trader has asked for Provisional Prices, the figures use them and the before is the newest completed session's Marks, so the change runs from the last Mark-based figure to the provisional one. Once the session completes, its Provisional Prices are discarded; the figures use that session's Marks when they are saved, and the before is the completed session just before it. A session in which nothing was held counts at its realized P&L. When the before has no Trade P&L there is no change line and no earlier reading; when it has no Mark for an Instrument, that Instrument's Change is not shown. The Daily Review keeps its own day change (plan decision 147).

Carries out: design record, sections 2.1 and 5.3.

### 3.2 The meter while settlement is due (after item 3.1's paragraph)

Now: no text (the paragraph ends as quoted in item 3.1).

Agreed (the user, 2026-12-04, Q20; reworded after Q25 to name the Daily Review card, agreed with Q26), a paragraph added after item 3.1's:

> While an option is due for settlement, Trade Detail, the Open list and the Daily Review card all show the meter. From the day after expiration until the settlement is recorded, each holds the expiration session's reading, labelled with that date, while the P&L reads Settlement Due; if that session had no Marks, it holds that state (plan decision 147).

Carries out: design record, section 5.2 (the user's answers to Q17, Q18 and Q25).

## 4. Glossary (`specs/glossary.md`)

From the design record, sections 3.2, 3.5 and 3.7. Each item agreed by the user, 2026-12-04 (Q22).

### 4.1 Instrument Position (line 57)

**Dropped (the user, 2026-12-04, Q27 option (a)).** Decision 69's glossary rule ("may add entries … but never change or remove one"), kept by decision 125, forbids changing this row, and the row stays true: a spread or a Covered Call is several Instrument Positions, one per exact Instrument, tied together by the Plan's Planned Legs. The link to the Planned Legs, the expiration and the contract status are stated once, in Trade Analysis's interface (item 2.1). Not made.

Now:

> | **Instrument Position** | The derived signed net quantity and open Lots for one exact Instrument within a Trade. | Actual Leg, Execution |

Agreed (the user, 2026-12-04, Q20):

> | **Instrument Position** | The derived signed net quantity and open Lots for one exact Instrument within a Trade, with the Planned Legs its Executions served (none for exposure no Planned Leg asked for). An option's also carries its expiration date and contract status. | Actual Leg, Execution |

Carries out: design record, section 3.2.

### 4.2 Watched Instrument (new row after line 57)

Now: no such term.

Agreed (the user, 2026-12-04, Q20):

> | **Watched Instrument** | An Instrument a Trade is valued or worded by: each Instrument it holds or held, and each option's Underlying. It is held, an Underlying only, or both, as a Covered Call's stock is. Added by plan decision 147. | Primary Instrument, Trade kind |

Carries out: design record, section 3.5.

### 4.3 Trade Summary (new row after line 57)

Now: no such term; the Trade Summary is named only in plan records (decision 48).

Agreed (the user, 2026-12-04, Q20):

> | **Trade Summary** | The derived one-line account of a Trade, read by lifecycle: a Planned Trade's planned quantity at its intended entry, an Open Trade's holding at its open Lots' average price, a Closed Trade's traded quantity at its average entry price. Named by plan decision 48; added here by plan decision 147. | Position label |

Carries out: design record, section 3.7.

## 5. Checked, no change

- `specs/design/trade-analysis.md`: the interface (lines 10 to 16; no operation added, design record section 3.3); "owns no … clock, calendar, … Mark selection, … reference labels" (line 7; days left stay with the coordinators, the Strategy label is added by Trade Views); "no public formula toolkit" (line 19); Planned Leg fulfillment (line 67, still true, now carried on each Planned Leg); "per-Instrument coverage" (line 77); multiple expirations Unavailable for payoff (line 93); `replay`'s Mark frames (line 97; observations beyond the requirements are ignored, and the Replay's Plan column using the Planned Leg type shows nothing new); `assessChange`'s frames (line 103).
- `specs/design/trade-views-and-reporting.md`: `getTradeDetail` returns "effective Plan/management" (line 39; the spec names no view field, so removing the raw Legs needs no text); the diagram's "required current frames" (line 55); the Open list items (line 31). `valueTrade` and its two evaluations are not in `specs/`, so section 5.1 needs no interface text; line 66's "never used by the Daily Review, a replay or a report" already covers the Mark-only reads.
- `specs/design/ui-contract.md` line 94: a provisional figure "replaces the Mark-based figure rather than standing beside it" stays true (the change line measures to the provisional figure); line 56 (settlement due coexists with other states).
- ADR 0001 (the UI does not calculate domain results: the design moves the Change's subtraction out of the UI, so this becomes true again); ADR 0003; ADR 0007's revision-134 amendment (line 13; the meter and the Change are valuation; the held expiration reading is Mark-based; the Open list's order is item 1.3's question).
- Glossary: Mark (line 125), Stale (line 131), Provisional Price (line 132), Planned Leg Fulfillment (line 63), the relationship "Planned Legs plus effective Position Changes produce derived Instrument Positions" (line 210). Planned Leg (line 47) says "signed quantity", as the code's Planned Leg has (a side and a signed quantity); the design keeps it. Settlement Due (line 69) is defined as "Review attention"; Trade Detail and the Open list showed it before this design, and the meter beside it changes nothing in the definition.
- `specs/design/market-data.md` line 99 (`openReadSession` names the session before from the calendar; the before uses readings already in hand). The extra read for a row past expiration (section 5.2, Q18) is left to the breakdown.
- `specs/design/daily-review.md` lines 28 to 34, 70, 137 to 141 (the Review stays Mark-only, with its own order and day change); `specs/design/overview.md` line 236; `specs/design/trade-workflows.md` line 90 (the Plan Exit at the latest Marks).
- `specs/acceptance/acceptance-contract.md` AC-MARK-007 (lines 331 to 336), lines 110 and 242; `specs/README.md` line 36; `specs/evaluation/traceability.md` line 100.
- Not proposed, left to D10 by design record section 3.1: one due settlement, the single Instrument in the Replay, the charts and measures.
