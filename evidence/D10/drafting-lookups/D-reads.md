# Reads: tests that pin request lists

Taken at `de5a6138` (branch `claude-opus-5.5`), 2026-12-06, by the D10 drafting session. Each block is one command and its whole output.

## countRequests users

```sh
grep -rln 'countRequests' tests src
```

44 lines.

```text
tests/integration/d10p/held-reading-query-count.test.ts
tests/integration/d8p/replay-query-count.test.ts
tests/integration/d9/query-count.test.ts
tests/integration/d9ar/query-count.test.ts
tests/integration/d7/query-count.test.ts
tests/integration/d7/open-list-query-count.test.ts
tests/integration/d6/query-count.test.ts
tests/integration/d6/lifecycle.test.ts
tests/integration/d9r2/query-count.test.ts
tests/integration/d9r2/save-many.test.ts
tests/integration/d8r/query-count.test.ts
tests/integration/d11/query-count.test.ts
tests/integration/d11/replay-bars.test.ts
tests/integration/d11/series-bars.test.ts
tests/integration/d7sp/review-query-count.test.ts
tests/integration/d4/query-count.test.ts
tests/integration/d5/query-count.test.ts
tests/integration/d2/query-count.test.ts
tests/integration/d5r/query-count.test.ts
tests/integration/d95/save-marks-page.test.ts
tests/integration/d95/query-count.test.ts
tests/integration/d95/pnl.test.ts
tests/integration/d95/replay-actions.test.ts
tests/integration/d95/plan-terms.test.ts
tests/integration/d95/now-box.test.ts
tests/support/request-counter.ts
src/coordinators/daily-review/meter.test.ts
src/coordinators/daily-review/replay-strip.test.ts
src/coordinators/daily-review/order.test.ts
src/coordinators/trade-views/open-order.test.ts
src/coordinators/daily-review/save-day.test.ts
src/coordinators/trade-views/provisional.test.ts
src/coordinators/daily-review/decisions.test.ts
src/coordinators/daily-review/open-recovery.test.ts
src/coordinators/daily-review/daily-review.test.ts
src/coordinators/trade-views/plan-exit-facts.test.ts
src/coordinators/valuation/value-trade.test.ts
src/modules/journal/debt-query.test.ts
src/modules/market-data/query.test.ts
src/modules/journal/action-history.test.ts
src/modules/market-data/read-session.test.ts
src/modules/market-data/provisional.test.ts
src/modules/market-data/recover.test.ts
src/modules/market-data/market-data.test.ts
```

## Pinned dated-line and earlier-date reads (tech debt item 19)

```sh
grep -rn -e 'Historical' -e 'dated' tests/integration/*/query-count.test.ts tests/integration/*/*query-count*.test.ts 2>/dev/null | head -40
```

38 lines.

```text
tests/integration/d6/query-count.test.ts:7:// stored Workspace before any application opens it (raw fixture writes, as the integrity cases do), dated before
tests/integration/d6/query-count.test.ts:28:// Closed Trade dated one second apart in 2020, an earlier terminal time than any real Trade's.
tests/integration/d7/query-count.test.ts:1:// T7.29 query-count proof (AC-PERF-001, D7 A111, decision 97): the Review `open` adds to D6's counts one Historical frame
tests/integration/d7/query-count.test.ts:5:// The Open page's part of the proof (decision 97: one Historical `observations` read per distinct earlier close date that its
tests/integration/d7/query-count.test.ts:6:// option Trades' dated lines need, and nothing per Trade) is T7.30-B3-R2's `open-list-query-count.test.ts`, which this file does
tests/integration/d7/query-count.test.ts:53:  // DEVIATION from the plan's wording (reported with T7.29): the plan (A111, T7.29) says the Review open adds exactly one Historical
tests/integration/d7/query-count.test.ts:55:  // for a `ResolveSession` Historical per due item instead (`settlementTimeOf`), which the calendar answers with no stored read.
tests/integration/d7/query-count.test.ts:151:    // Mark lookup's 1 `meta.get` and 2 `openCursor`, and 1 more `getAll` for A111's Historical frame).
tests/integration/d95/query-count.test.ts:77:  it('should add one observations read for an option dated last-close line in getTrade whatever the number of Actions', { timeout: 120_000 }, async () => {
tests/integration/d95/query-count.test.ts:78:    // A Long Call bought Monday with Monday's Marks only, reviewed Tuesday: its current figures need Monday's Mark as a dated line (R5).
tests/integration/d95/query-count.test.ts:95:      expect(card.result.trade.datedLastClose?.tradingDate).toBe('2026-10-12');
tests/integration/d7/open-list-query-count.test.ts:3:// Historical ResolveFrames per distinct dated close date for the Underlyings' frames at that date, which reads
tests/integration/d7/open-list-query-count.test.ts:17:  it('should add one observations read per distinct dated close date to D4 counts and none per Trade', { timeout: 120_000 }, async () => {
tests/integration/d7/open-list-query-count.test.ts:41:    const items = page.result.view.items as unknown as readonly { current: { datedLine?: { tradingDate: string } } }[];
tests/integration/d7/open-list-query-count.test.ts:42:    expect(items.map((i) => i.current.datedLine?.tradingDate).filter(Boolean).sort()).toEqual(['2026-10-09', '2026-10-12', '2026-10-12']);
tests/integration/d7/open-list-query-count.test.ts:47:    // their two Underlyings, all Missing at Tuesday's close); then one getAll per distinct dated close date, two here.
tests/integration/d7/open-list-query-count.test.ts:69:    const items = page.result.view.items as unknown as readonly { current: { datedLine?: { tradingDate: string } } }[];
tests/integration/d7/open-list-query-count.test.ts:70:    expect(items.map((i) => i.current.datedLine?.tradingDate)).toEqual(['2026-10-12', '2026-10-12']);
tests/integration/d6/query-count.test.ts:7:// stored Workspace before any application opens it (raw fixture writes, as the integrity cases do), dated before
tests/integration/d6/query-count.test.ts:28:// Closed Trade dated one second apart in 2020, an earlier terminal time than any real Trade's.
tests/integration/d7/query-count.test.ts:1:// T7.29 query-count proof (AC-PERF-001, D7 A111, decision 97): the Review `open` adds to D6's counts one Historical frame
tests/integration/d7/query-count.test.ts:5:// The Open page's part of the proof (decision 97: one Historical `observations` read per distinct earlier close date that its
tests/integration/d7/query-count.test.ts:6:// option Trades' dated lines need, and nothing per Trade) is T7.30-B3-R2's `open-list-query-count.test.ts`, which this file does
tests/integration/d7/query-count.test.ts:53:  // DEVIATION from the plan's wording (reported with T7.29): the plan (A111, T7.29) says the Review open adds exactly one Historical
tests/integration/d7/query-count.test.ts:55:  // for a `ResolveSession` Historical per due item instead (`settlementTimeOf`), which the calendar answers with no stored read.
tests/integration/d7/query-count.test.ts:151:    // Mark lookup's 1 `meta.get` and 2 `openCursor`, and 1 more `getAll` for A111's Historical frame).
tests/integration/d7sp/review-query-count.test.ts:1:// T7SP.8 query count (P84, decisions 102 and 104, AC-PERF-001): the Review `open` makes no request for an option Trade's dated
tests/integration/d7sp/review-query-count.test.ts:3:// Trade's dated line, whatever the Trade count. Counted with the real facade on fake-indexeddb wrapped in the disclosed request
tests/integration/d7sp/review-query-count.test.ts:5:// option Trade's current figures need Monday's close as a dated line. Decision 104 retargets the draft's P84 cases, which
tests/integration/d7sp/review-query-count.test.ts:48:describe('the Review requests with option dated lines (P84, decision 104)', () => {
tests/integration/d7sp/review-query-count.test.ts:49:  it('should make no request for option Trades dated lines in the Review open', { timeout: 120_000 }, async () => {
tests/integration/d7sp/review-query-count.test.ts:58:    // and no read of Monday's date for a dated line. Nothing per Trade.
tests/integration/d7sp/review-query-count.test.ts:66:  it('should add at most one observations read for the Trade dated line in getTrade', { timeout: 120_000 }, async () => {
tests/integration/d7sp/review-query-count.test.ts:76:      expect(card.result.trade.datedLastClose?.tradingDate).toBe(MONDAY_DATE);
tests/integration/d7sp/review-query-count.test.ts:85:  it('should keep D6 requests exactly for a Review with no option dated line', { timeout: 120_000 }, async () => {
tests/integration/d95/query-count.test.ts:77:  it('should add one observations read for an option dated last-close line in getTrade whatever the number of Actions', { timeout: 120_000 }, async () => {
tests/integration/d95/query-count.test.ts:78:    // A Long Call bought Monday with Monday's Marks only, reviewed Tuesday: its current figures need Monday's Mark as a dated line (R5).
tests/integration/d95/query-count.test.ts:95:      expect(card.result.trade.datedLastClose?.tradingDate).toBe('2026-10-12');
```
