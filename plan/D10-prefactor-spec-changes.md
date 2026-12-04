# The D10 prefactor: proposed spec text changes

**Draft, not agreed.** Started 2026-12-03 on `claude-opus-5.5` during the D10 prefactor's design session ([D10-prefactor-design.md](D10-prefactor-design.md)). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). Nothing here is made in `specs/` until the user agrees the exact text; the agreed text is made with the plan decision that records the design (147 at the time of writing).

## 1. The Open list's order follows the latest prices

From the design record, section 2.2 (the user, 2026-12-03): while the Open list is valued from Provisional Prices, its attention order uses that same valuation. Two sentences in `specs/design/trade-views-and-reporting.md` state the Mark-based order.

### 1.1 `specs/design/trade-views-and-reporting.md`, `browseTrades` (line 26)

Now:

> The Open list is a single page that is valued in full, and its default order is the Daily Review's attention order at the current Expected Mark Date; Planned and Closed keep their factual sorts (plan decision 117, 2026-11-17).

Proposed (pending):

> The Open list is a single page that is valued in full, and its default order is the Daily Review's attention order, applied to the valuation the list shows: at the current Expected Mark Date, or at Provisional Prices when the trader has asked for them (plan decision 147); Planned and Closed keep their factual sorts (plan decision 117, 2026-11-17).

### 1.2 `specs/design/trade-views-and-reporting.md`, `getTradeDetail` (line 66)

Now:

> The Open list keeps its attention order at the current Expected Mark Date.

Proposed (pending):

> The Open list orders its rows by the same attention rules applied to that provisional valuation, so a row moves when its prices cross a Stop or Target (plan decision 147).

### 1.3 Checked, no change proposed

- ADR 0007's amendment of revision 134 lists what a Provisional Price may value ("valuation, risk and reward, and condition status") and what it never enters; the Open list's order is in neither list. To confirm with the user whether the amendment should name the order.
- The glossary's Provisional Price ("It may value the Open list and Open Trade Detail, labelled provisional; it is never … used by the Daily Review or a report") allows it.
- `specs/design/overview.md` (line 236) is the Daily Review's own order, which stays Mark-only.
