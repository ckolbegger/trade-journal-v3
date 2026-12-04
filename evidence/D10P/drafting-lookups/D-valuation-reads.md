# D10 prefactor: Valuation reads lookup (meter, Change, held expiration reading)

Tree: branch claude-opus-5.5, HEAD 0f3db764 (no src/tests/e2e change since tag claude-opus-5.5-d11 = acc25e5c). Read-only lookup; nothing in the worktree was changed.

## 0. How a read is counted (the mechanics every answer below relies on)

- Counter: `tests/support/request-counter.ts:75` `countRequests(work, { transactions? })` wraps fake-indexeddb store/index/cursor methods (`:18-20`, `:54-68`).
- One date read of a read session = one `persistence.readSnapshot(['observations'], ...)` (`src/modules/market-data/market-data.ts:1156`), which opens a tx on `meta`+stores and issues **1 `meta.get`** (`src/persistence/persistence.ts:434-435`) and **1 `observations.getAll`** over the date's range (`market-data.ts:898-900`, `observationsOn`). A Missing Instrument adds a Stale lookup (a `byInstrumentDate` `openCursor`, plus `continue`s only when the first record found is not accepted; the pinned lists `d7/open-list-query-count.test.ts:51,77` show `openCursor` alone; `market-data.ts:903-906`, `persistence.ts:442-450`) **unless** the session was opened `{ withoutStale: true }` (`:1151`, `:1159`).
- Reads asked in one synchronous run for the same date share one batch/snapshot (`market-data.ts:1167-1184`); a date already read in the session is served from `observed` with no request when no Stale lookup or scan is needed (`:1149-1155`).
- `openReadSession` itself reads nothing (`market-data.ts:1117-1118`). `historicalFrames(date, keys)` exists on every read session (`market-data.ts:337`, impl `:1313-1323`): same date ⇒ `framesAt` of the session; earlier date ⇒ `framesAt` with a `Historical` context (one new date batch); later date ⇒ rejected. Its evidence is added to that session's `binding()` (`:1199-1208`, `:1254-1265`).
- `settlementTime` and `sessionDatesBetween` are calendar-only, no store read (`market-data.ts:343-346`, `:1266-1267`).

## 1. Pinned request lists ("Reads" lookup)

### 1.1 Grep run (verbatim)

```
grep -rln -E 'countRequests|requestCounter|countingRequests|recordRequests' tests src
```
```
tests/integration/d8p/replay-query-count.test.ts
tests/integration/d9/query-count.test.ts
tests/integration/d9ar/query-count.test.ts
tests/integration/d7/query-count.test.ts
tests/integration/d7/open-list-query-count.test.ts
tests/integration/d6/query-count.test.ts
tests/integration/d6/lifecycle.test.ts
tests/integration/d9r2/query-count.test.ts
tests/integration/d9r2/save-many.test.ts
tests/integration/d11/replay-bars.test.ts
tests/integration/d8r/query-count.test.ts
tests/integration/d11/series-bars.test.ts
tests/integration/d11/query-count.test.ts
tests/integration/d7sp/review-query-count.test.ts
tests/integration/d4/query-count.test.ts
tests/integration/d5/query-count.test.ts
tests/integration/d2/query-count.test.ts
tests/integration/d5r/query-count.test.ts
tests/integration/d95/save-marks-page.test.ts
tests/integration/d95/pnl.test.ts
tests/integration/d95/query-count.test.ts
tests/integration/d95/replay-actions.test.ts
tests/integration/d95/plan-terms.test.ts
tests/integration/d95/now-box.test.ts
tests/support/request-counter.ts
src/coordinators/daily-review/decisions.test.ts
src/coordinators/daily-review/replay-strip.test.ts
src/coordinators/daily-review/order.test.ts
src/coordinators/daily-review/save-day.test.ts
src/coordinators/daily-review/open-recovery.test.ts
src/coordinators/daily-review/meter.test.ts
src/coordinators/trade-views/open-order.test.ts
src/coordinators/trade-views/provisional.test.ts
src/coordinators/trade-views/plan-exit-facts.test.ts
src/coordinators/valuation/value-trade.test.ts
src/modules/journal/debt-query.test.ts
src/coordinators/daily-review/daily-review.test.ts
src/modules/market-data/query.test.ts
src/modules/market-data/recover.test.ts
src/modules/market-data/market-data.test.ts
src/modules/journal/action-history.test.ts
src/modules/market-data/read-session.test.ts
src/modules/market-data/provisional.test.ts
```

```
grep -n -E 'request-counter|countRequests|countingRequests|requestCounter' <every file above except tests/support/request-counter.ts>
```
```
tests/integration/d9/query-count.test.ts:8:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d9/query-count.test.ts:43:    const replay = await countRequests(() => replayApp.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding }));
tests/integration/d9/query-count.test.ts:50:    const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
tests/integration/d9/query-count.test.ts:62:    const card = await countRequests(() => cardApp.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d9/query-count.test.ts:84:  const browse = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
tests/integration/d9/query-count.test.ts:87:  const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: FRI_1113_1700 }));
tests/integration/d8p/replay-query-count.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d8p/replay-query-count.test.ts:43:  const counted = await countRequests(() => fresh.TradeViewsAndReporting.getTradeDetail({ tradeId }));
tests/integration/d8p/replay-query-count.test.ts:51:  const counted = await countRequests(() => fresh.TradeViewsAndReporting.replayTrade({ tradeId, binding }));
tests/integration/d9ar/query-count.test.ts:8:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d9ar/query-count.test.ts:34:    const replay = await countRequests(() => replayApp.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding }));
tests/integration/d9ar/query-count.test.ts:43:    const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
tests/integration/d9ar/query-count.test.ts:50:    const card = await countRequests(() => cardApp.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d7/query-count.test.ts:10:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d7/query-count.test.ts:42:  const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_NEXT_1700 }));
tests/integration/d7/query-count.test.ts:114:    const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_NEXT_1700 }));
tests/integration/d7/query-count.test.ts:132:      const counted = await countRequests(() => app.TradeViewsAndReporting.getTradeDetail({ tradeId }));
tests/integration/d6/query-count.test.ts:14:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d6/query-count.test.ts:62:  const page = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Closed' }));
tests/integration/d6/query-count.test.ts:64:  const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }));
tests/integration/d6/lifecycle.test.ts:9:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d6/lifecycle.test.ts:168:    const read = await countRequests(() => again.TradeViewsAndReporting.getTradeDetail({ tradeId }));
tests/integration/d7/open-list-query-count.test.ts:8:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d7/open-list-query-count.test.ts:39:    const page = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
tests/integration/d7/open-list-query-count.test.ts:67:    const page = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
tests/integration/d9r2/query-count.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d9r2/query-count.test.ts:27:    const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
tests/integration/d11/replay-bars.test.ts:6:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d11/replay-bars.test.ts:56:  const counted = await countRequests(() => w.app.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding }));
tests/integration/d8r/query-count.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d8r/query-count.test.ts:28:  const counted = await countRequests(() => fresh.TradeViewsAndReporting.getTradeDetail({ tradeId }));
tests/integration/d11/series-bars.test.ts:4:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d11/series-bars.test.ts:114:    const a = await countRequests(() => seriesOf(withBars.app, 'MNO', FROM, REVIEW_DATE));
tests/integration/d11/series-bars.test.ts:115:    const b = await countRequests(() => seriesOf(without.app, 'MNO', FROM, REVIEW_DATE));
tests/integration/d9r2/save-many.test.ts:7:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d9r2/save-many.test.ts:36:    const saved = await countRequests(
tests/integration/d7sp/review-query-count.test.ts:12:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d7sp/review-query-count.test.ts:40:const reviewOpen = (app: Application) => countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }));
tests/integration/d7sp/review-query-count.test.ts:45:  return on((await countRequests(() => marketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments }))).requests, 'observations');
tests/integration/d7sp/review-query-count.test.ts:73:      const card = await countRequests(() => app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId: tradeIds[0]!, binding: opened.binding }));
tests/integration/d4/query-count.test.ts:12:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d4/query-count.test.ts:116:  const page = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
tests/integration/d4/query-count.test.ts:118:  const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: AS_OF }));
tests/integration/d5/query-count.test.ts:10:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d5/query-count.test.ts:136:  const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: AS_OF }));
tests/integration/d5/query-count.test.ts:138:  const detail = await countRequests(() => app.TradeViewsAndReporting.getTradeDetail({ tradeId: outstandingTrade }));
tests/integration/d5r/query-count.test.ts:12:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d5r/query-count.test.ts:159:    const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: AS_OF }));
tests/integration/d5r/query-count.test.ts:204:    const action = await countRequests(() => app.DailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' }), { transactions: true });
tests/integration/d5r/query-count.test.ts:210:    const marks = await countRequests(() => app.DailyReview.save({ kind: 'SaveReviewMarks', reviewDate: REVIEW_DATE, binding, entries }), { transactions: true });
tests/integration/d11/query-count.test.ts:8:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d11/query-count.test.ts:21:const openOf = (app: Application) => countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON }), { transactions: true });
tests/integration/d11/query-count.test.ts:72:    const recovered = await countRequests(() => app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments }), { transactions: true });
tests/integration/d11/query-count.test.ts:83:    const recovered = await countRequests(() => app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments }), { transactions: true });
tests/integration/d11/query-count.test.ts:99:      return countRequests(() => app.DailyReview.save({ kind: 'SaveReviewMarks', reviewDate: opened.reviewDate, binding: opened.binding, entries }), { transactions: true });
tests/integration/d95/save-marks-page.test.ts:4:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d95/save-marks-page.test.ts:20:    const saved = await countRequests(() => savePage(book, entries), { transactions: true });
tests/integration/d95/pnl.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d95/pnl.test.ts:25:    const { result, requests } = await countRequests(() => fresh.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
tests/integration/d2/query-count.test.ts:8:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d2/query-count.test.ts:55:  return countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
tests/integration/d95/replay-actions.test.ts:5:import { countRequests } from '../../support/request-counter.ts';
tests/integration/d95/replay-actions.test.ts:88:    const replayed = await countRequests(() => replaying.TradeViewsAndReporting.replayTrade({ tradeId: book.tradeId, binding: detail.binding }));
tests/integration/d95/replay-actions.test.ts:89:    const carded = await countRequests(() => reviewing.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId: book.tradeId, binding: opened.binding }));
tests/integration/d95/plan-terms.test.ts:6:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d95/plan-terms.test.ts:23:  return countRequests(() => app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d95/now-box.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d95/now-box.test.ts:26:    const card = await countRequests(() => fresh.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d95/query-count.test.ts:5:import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
tests/integration/d95/query-count.test.ts:25:const openCount = (app: Application) => countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1700 }));
tests/integration/d95/query-count.test.ts:44:      return countRequests(() => app.DailyReview.getTrade({ reviewDate, tradeId, binding }));
tests/integration/d95/query-count.test.ts:67:    const owed = await countRequests(() => app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d95/query-count.test.ts:85:      const opened = (await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }))).result;
tests/integration/d95/query-count.test.ts:87:      return countRequests(() => app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
tests/integration/d95/query-count.test.ts:111:      return countRequests(() => app.DailyReview.save({ kind: 'SaveReviewMarks', reviewDate: opened.reviewDate, binding: opened.binding, entries: marks }), { transactions: true });
src/coordinators/daily-review/replay-strip.test.ts:4:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/replay-strip.test.ts:41:    const counted = await countRequests(() => stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId: trades.M!, binding: review.binding }));
src/coordinators/daily-review/order.test.ts:2:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/order.test.ts:260:      return (await countRequests(() => open(stack))).requests.filter((r) => r.store === 'journalEntries');
src/coordinators/daily-review/order.test.ts:302:    const { result, requests } = await countRequests(() => stack.dailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
src/coordinators/daily-review/save-day.test.ts:3:import { countRequests, type CountedRequest } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/save-day.test.ts:157:    const saved = await countRequests(() => action.dailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' }), { transactions: true });
src/coordinators/daily-review/save-day.test.ts:168:    const markSaved = await countRequests(() => marks.dailyReview.save({ kind: 'SaveReviewMarks', reviewDate: REVIEW_DATE, binding: reopened.binding, entries }), { transactions: true });
src/coordinators/daily-review/save-day.test.ts:179:    const resolved = await countRequests(() => debts.stack.dailyReview.save({ kind: 'ResolveReviewDebt', reviewDate: dOpened.reviewDate, binding: reflection.saveBinding, resolution: { kind: 'Answer', answers: ANSWERS } }), { transactions: true });
src/coordinators/daily-review/save-day.test.ts:189:    const finished = await countRequests(() => fin.stack.dailyReview.save({ kind: 'SaveTradeAction', binding: fCard.trade.saveBinding, action: 'Hold', intent: 'Holding past the line.' }), { transactions: true });
src/coordinators/daily-review/decisions.test.ts:6:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/decisions.test.ts:130:    const { result, requests } = await countRequests(() => stack.dailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
src/coordinators/daily-review/meter.test.ts:3:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/meter.test.ts:47:    const { result, requests } = await countRequests(() => stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));
src/coordinators/daily-review/meter.test.ts:62:    const { result, requests } = await countRequests(() => stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));
src/coordinators/trade-views/open-order.test.ts:3:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/trade-views/open-order.test.ts:72:      const { result, requests } = await countRequests(() => createTradeViews(stack).browseTrades({ lifecycle: 'Open' }));
src/coordinators/trade-views/open-order.test.ts:93:      const { result, requests } = await countRequests(() => createTradeViews(stack).browseTrades({ lifecycle: 'Open' }));
src/coordinators/trade-views/open-order.test.ts:222:    const { result, requests } = await countRequests(() => views.browseTrades({ lifecycle: 'Open' }));
src/coordinators/trade-views/provisional.test.ts:9:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/trade-views/provisional.test.ts:297:    const listOf = () => countRequests(() => book.views.browseTrades({ lifecycle: 'Open' }));
src/coordinators/trade-views/provisional.test.ts:298:    const detailOf = () => countRequests(() => book.views.getTradeDetail({ tradeId: trade.tradeId }));
src/coordinators/daily-review/open-recovery.test.ts:3:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/open-recovery.test.ts:65:    const { result, requests } = await countRequests(() => dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));
src/coordinators/daily-review/open-recovery.test.ts:119:    const marks = await countRequests(() =>
src/coordinators/daily-review/open-recovery.test.ts:127:    const action = await countRequests(() => dailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' }));
src/coordinators/daily-review/open-recovery.test.ts:139:    const unconfigured = await countRequests(() => none.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }), { transactions: true });
src/coordinators/daily-review/open-recovery.test.ts:147:    const recovered = await countRequests(() => fetched.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }), { transactions: true });
src/modules/journal/debt-query.test.ts:6:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/journal/debt-query.test.ts:79:    const { result, requests } = await countRequests(() => journal.query({ scope: 'OutstandingDebt' }));
src/modules/journal/debt-query.test.ts:97:    const { result, requests } = await countRequests(() => journal.query({ scope: 'TradeNarrative', tradeId: 'trade-A' }));
src/coordinators/valuation/value-trade.test.ts:9:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/valuation/value-trade.test.ts:131:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis));
src/coordinators/valuation/value-trade.test.ts:170:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis));
src/coordinators/valuation/value-trade.test.ts:214:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis));
src/coordinators/valuation/value-trade.test.ts:240:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis, { factsAtClose: true }));
src/coordinators/valuation/value-trade.test.ts:293:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis));
src/coordinators/valuation/value-trade.test.ts:318:    const { result: valuation, requests } = await countRequests(async () => valueTrade(await open(asOf), analysis, { skipDatedLine: true }));
src/coordinators/valuation/value-trade.test.ts:336:    const { requests } = await countRequests(() => valueTrade(session, analysis, { factsAtClose: true, withGaps: true }));
src/coordinators/valuation/value-trade.test.ts:349:    const { result: valuation, requests } = await countRequests(() => valueTrade(session, analysis));
src/coordinators/trade-views/plan-exit-facts.test.ts:2:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/trade-views/plan-exit-facts.test.ts:91:    const card = await countRequests(() => none.stack.dailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId: none.tradeId, binding: opened.binding }));
src/coordinators/trade-views/plan-exit-facts.test.ts:92:    const withoutHold = await countRequests(() => createTradeViews(none.stack).getTradeDetail({ tradeId: none.tradeId }));
src/coordinators/trade-views/plan-exit-facts.test.ts:93:    const withHold = await countRequests(() => createTradeViews(held.stack).getTradeDetail({ tradeId: held.tradeId }));
src/coordinators/daily-review/daily-review.test.ts:5:import { countRequests } from '../../../tests/support/request-counter.ts';
src/coordinators/daily-review/daily-review.test.ts:1559:    const without = await countRequests(() => createDailyReview({ ...stack, marketData: emptySeries }).open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
src/coordinators/daily-review/daily-review.test.ts:1560:    const withMarks = await countRequests(() => open(stack, MON_1116_1700));
src/modules/market-data/market-data.test.ts:7:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/market-data/market-data.test.ts:835:    const { result, requests } = await countRequests(() => session.series('MNO', '2026-10-07', '2026-10-12'), { transactions: true });
src/modules/market-data/market-data.test.ts:870:    const baseline = await countRequests(async () => [await detail.frames(['MNO']), await detail.gaps([opened])]);
src/modules/market-data/market-data.test.ts:875:    const { result, requests } = await countRequests(async () => [
src/modules/market-data/market-data.test.ts:887:    const reversed = await countRequests(async () => [await first.series('MNO', '2026-10-07', '2026-10-12'), await first.gaps([opened])]);
src/modules/market-data/recover.test.ts:7:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/market-data/recover.test.ts:72:    const { result, requests } = await countRequests(() => marketData.recover(review([MNO, XYZ])));
src/modules/market-data/recover.test.ts:232:      const { result, requests } = await countRequests(() =>
src/modules/market-data/recover.test.ts:246:    const { result, requests } = await countRequests(() =>
src/modules/market-data/recover.test.ts:398:    const { result, requests } = await countRequests(() => marketData.recover(review([MNO])));
src/modules/market-data/recover.test.ts:441:    const { result, requests } = await countRequests(() => marketData.recover(review([MNO, XYZ])), { transactions: true });
src/modules/market-data/query.test.ts:7:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/market-data/query.test.ts:371:      const { result, requests } = await countRequests(() => marketData.query(current(['AAA', 'BBB', 'XYZ'])));
src/modules/journal/action-history.test.ts:4:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/journal/action-history.test.ts:106:    const two = await countRequests(() => journal.queryActionHistory(span));
src/modules/journal/action-history.test.ts:111:    const four = await countRequests(() => journal.queryActionHistory(span));
src/modules/journal/action-history.test.ts:126:    const { result, requests } = await countRequests(() => journal.queryActionHistory({ tradeId: 'trade-1' }));
src/modules/market-data/provisional.test.ts:8:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/market-data/provisional.test.ts:186:    const { result, requests } = await countRequests(() => marketData.recover(current(MIDDAY, 'MNO')));
src/modules/market-data/read-session.test.ts:7:import { countRequests } from '../../../tests/support/request-counter.ts';
src/modules/market-data/read-session.test.ts:48:      const { result: session, requests } = await countRequests(() => marketData.openReadSession(context));
src/modules/market-data/read-session.test.ts:82:    const { result: frames, requests } = await countRequests(async () => [
src/modules/market-data/read-session.test.ts:98:    const alone = await countRequests(() => marketData.query({ kind: 'ResolveFrames', context, instruments: ['OLD'] }));
src/modules/market-data/read-session.test.ts:102:    const { result: frames, requests } = await countRequests(async () => [...(await session.frames(['OLD'])), ...(await session.frames(['OLD']))]);
src/modules/market-data/read-session.test.ts:113:    const { result: frames, requests } = await countRequests(async () => [
src/modules/market-data/read-session.test.ts:136:    const { result, requests } = await countRequests(() => session.historicalFrames('2026-10-12', ['AAA']).then(() => 'resolved', () => 'rejected'));
src/modules/market-data/read-session.test.ts:144:    const { result, requests } = await countRequests(() => session.historicalFrames('2029-01-05', ['AAA']).then((frames) => ({ frames }), () => 'rejected'));
src/modules/market-data/read-session.test.ts:162:    const baseline = await countRequests(() => recovered([opened, xyz]));
src/modules/market-data/read-session.test.ts:164:    const { result: gaps, requests } = await countRequests(async () => [
src/modules/market-data/read-session.test.ts:194:    const { result: gaps, requests } = await countRequests(async () => [await session.gaps([late]), await session.gaps([early])]);
src/modules/market-data/read-session.test.ts:207:    const { result: times, requests } = await countRequests(() => Promise.all(dates.map((date) => session.settlementTime(contractOn(date)))));
src/modules/market-data/read-session.test.ts:283:    const baseline = await countRequests(() => marketData.recover({ context, instruments }));
src/modules/market-data/read-session.test.ts:286:    const { result: [frames, gaps], requests } = await countRequests(() => Promise.all([session.frames(['AAA', 'BBB']), session.gaps(instruments)]));
src/modules/market-data/read-session.test.ts:305:    const { result: [same], requests } = await countRequests(() => session.frames(['AAA']));
src/modules/market-data/read-session.test.ts:321:      const { result: session, requests } = await countRequests(() => marketData.openReadSession(context));
src/modules/market-data/read-session.test.ts:343:      const { result: session, requests } = await countRequests(() => marketData.openReadSession(context));
src/modules/market-data/read-session.test.ts:356:    const { result: current, requests } = await countRequests(() => marketData.openReadSession({ kind: 'Current', asOf: TUESDAY_NOON }));
```

Option/expiration scan of the coordinator-level files (command: `rg -n -i "option|expir|settle|'Put'|'Call'|kind: 'Option'" <file>` per file); fixture expirations: `tests/integration/d7/support.ts:30-32` (XYZ_CALL, ABC_PUT, MNO_PUT all 2026-11-20), `src/domain/trade-analysis/option-trade.ts:11-19` (`contract()` = 2026-11-20 for BREN, CORV, DALE), clocks `tests/integration/d7/support.ts:25` (MONDAY_NEXT_1700 = 2026-11-23), `tests/integration/d9/support.ts:9` (MON_1116_1700), `tests/integration/d8r/support.ts:19` (MONDAY_NOV_23_1800), `tests/support/review-fixture.ts:16` (MONDAY_1700 = 2026-10-12).

### 1.2 Table: every pinning file, operation, Settlement Due (past expiration, unsettled) present?, Q18/Q25 effect

"Past exp." = an option contract past its expiration and not yet settled is in the operation's Trades. Module-level files (market-data, journal) pin module reads below Valuation and are not affected by any of this; listed for completeness.

| File:line of the count | Operation | Past exp.? | Held reading could change the list? |
|---|---|---|---|
| tests/integration/d2/query-count.test.ts:55 | browseTrades Open | no (stock) | no |
| tests/integration/d4/query-count.test.ts:116, :118 | browseTrades Open; DailyReview.open | no (stock) | no |
| tests/integration/d5/query-count.test.ts:136, :138 | DailyReview.open; getTradeDetail | no (stock) | no |
| tests/integration/d5r/query-count.test.ts:159, :204, :210 | open; save SaveTradeAction; save SaveReviewMarks (both run the post-save `assemble`) | no (stock) | no |
| tests/integration/d6/query-count.test.ts:62, :64 | browseTrades Closed; open | no | no |
| tests/integration/d6/lifecycle.test.ts:168 | getTradeDetail | no (stock) | no |
| **tests/integration/d7/query-count.test.ts:42** (case :57-107) | **DailyReview.open at Mon 11-23** | **yes**: `fridayCall` (exp 11-20) and `earlyCall` (exp 11-13) | **yes**, see 2(c). `twoDates` gains the 11-13 date read; with a held tick, every due run gains more |
| tests/integration/d7/query-count.test.ts:114 | open (live contracts only; providerConfig filter) | no | no |
| tests/integration/d7/query-count.test.ts:132 (case :119-155) | getTradeDetail at Mon 11-23, one due (exp 11-13), one live | **yes** (due) | no, as long as the Mark-based meter stays out of getTradeDetail (it is in replayTrade) |
| tests/integration/d7/open-list-query-count.test.ts:39, :67 | browseTrades Open at Tue 10-13 | no | no |
| tests/integration/d7sp/review-query-count.test.ts:40, :45, :73 | open; recover; getTrade at Tue 10-13 | no | no |
| tests/integration/d8p/replay-query-count.test.ts:43, :51 | getTradeDetail; replayTrade at Thu 10-15 | no | no |
| **tests/integration/d8r/query-count.test.ts:28** (due case :51-61) | getTradeDetail of O-S2X at Mon 11-23 18:00 (MNO put exp 11-20) | **yes** | no (getTradeDetail; the meter is replayTrade's) |
| tests/integration/d9/query-count.test.ts:43, :50, :62, :84, :87 | replayTrade; open; getTrade (Mon 11-16); browseTrades Open + open (Fri 11-13) | no (exp 11-20) | no |
| tests/integration/d9ar/query-count.test.ts:34, :43, :50 | replayTrade; open; getTrade (Mon 11-16) | no | no |
| tests/integration/d9r2/query-count.test.ts:27 | open (Mon 11-16) | no | no |
| tests/integration/d9r2/save-many.test.ts:36 | save marks (filters `observations.put`) | no | no |
| tests/integration/d11/replay-bars.test.ts:56 | replayTrade (same-requests comparison) | no | no |
| tests/integration/d11/series-bars.test.ts:114-115 | Market Data series | n/a | no |
| tests/integration/d11/query-count.test.ts:21, :72, :83, :99 | open; recover; save marks (Tue 10-13) | no | no |
| tests/integration/d95/save-marks-page.test.ts:20 | save (puts only) | no | no |
| tests/integration/d95/pnl.test.ts:25 | open (Mon 11-16) | no | no |
| tests/integration/d95/query-count.test.ts:25, :44, :67, :85, :87, :111 | open; getTrade; save marks (Oct) | no | no |
| tests/integration/d95/replay-actions.test.ts:88-89 | replayTrade; getTrade (journalEntries filter only) | no (the Settle Later case :141-162 is on the expiration day itself and has no count) | no |
| tests/integration/d95/plan-terms.test.ts:23 | getTrade (Mon 11-16) | no | no |
| tests/integration/d95/now-box.test.ts:26 | getTrade (Mon 11-16) | no | no |
| src/coordinators/daily-review/decisions.test.ts:130 | getTrade (journalEntries filter), stock | no | no. Its expired-call describe (:137-184, exp 10-07, Review Mon 10-12) has **no** count |
| src/coordinators/daily-review/replay-strip.test.ts:41 | getTrade | no | no |
| src/coordinators/daily-review/order.test.ts:260, :302 | open; getTrade (journalEntries filter), stock | no (its Settlement Due fixture :19-20 is not counted) | no |
| src/coordinators/daily-review/save-day.test.ts:157, :168, :179, :189 | saves (post-save assemble) | no | no |
| src/coordinators/daily-review/open-recovery.test.ts:65, :119, :127, :139, :147 | open; saves | no | no |
| src/coordinators/daily-review/meter.test.ts:47, :62 | open at Mon 10-12 | no | no |
| src/coordinators/daily-review/daily-review.test.ts:1559-1560 | open (R_CORV_D, Mon 11-16), with vs without series | no | no |
| src/coordinators/trade-views/open-order.test.ts:72, :93, :222 | browseTrades Open | no | no |
| src/coordinators/trade-views/provisional.test.ts:297-298 (case :290-315) | browseTrades Open; getTradeDetail, with and without Provisional Prices (Tue 10-13) | no | no; but see 3 (it pins "same requests with and without prices") |
| src/coordinators/trade-views/plan-exit-facts.test.ts:91-93 | getTrade; getTradeDetail | no | no |
| **src/coordinators/valuation/value-trade.test.ts:131** (case :125-142) | `valueTrade` alone at Review 11-23, O-C exp 11-20 | **yes** | **only if** the held reading's read is put inside `valueTrade`: the case pins `expect(requests).toEqual([])` (:135) |
| src/coordinators/valuation/value-trade.test.ts:170, :214, :240, :293, :318, :336, :349 | `valueTrade` | no | no |
| src/modules/journal/debt-query.test.ts:79, :97; action-history.test.ts:106, :111, :126 | Journal module | n/a | no |
| src/modules/market-data/{market-data,recover,query,read-session,provisional}.test.ts (lines in 1.1) | Market Data module | n/a | no |

**Spy and wrapper tests (no request list, but they observe Market Data calls):** see appendix A.2. None pins a read the held reading would add: \`option-views.test.ts:347-363\` counts \`openReadSession\` only for Planned/Closed pages (0); \`option-views.test.ts:437-447\` (T7.32-B6, Detail at Mon 11-23 past expiration) asserts the view (no \`markResolution\`), not reads; \`current-evaluation.test.ts:194-222\` counts only \`Current\`-context sessions (comment \`:198\`: the session before is opened too), so a new expiration-date session must **not** use a \`Current\` context; \`settlement.test.ts:274-306\` (Review open Mon 11-23 with BCD call exp **11-13**, past expiration, plus two 11-20 Trades) asserts items and walk only, but its wrapper drops \`options\` (\`:284-285\`, so \`withoutStale\` would not reach a new session) and forces that contract's \`settlementTime\` to \`Unavailable(SessionPolicyNotCovered)\`: an edge the Q18 task must decide (no expiration session from the calendar, so no held read; keep \"Settlement Due\"?); \`day.test.ts:187-196\`, \`daily-review.test.ts:1360-1380\`, \`:1445-1458\`, \`:1547-1565\`, \`replay-trade.test.ts:524-541\` are stock or not past expiration.

**Net:** the only pinned list the held expiration reading can change is **tests/integration/d7/query-count.test.ts:57-107** (Review open). Two more pins are safe only under a placement choice: `value-trade.test.ts:135` (keep the read out of `valueTrade`) and the Detail pins `d7/query-count.test.ts:141,152`, `d8r/query-count.test.ts:19,57-61`, `d8p/replay-query-count.test.ts:18,22` (keep the Mark-based meter in replayTrade). **No pinned Open list (browseTrades) count has a past-expiration row**, so the Q18 task needs a new Open list count case.

Not counts, but past-expiration fixtures the Q18 task will meet: `e2e/d9/open-list.spec.ts:52-69` (R-DALE-U read Mon 11-23, put exp Fri 11-20 with no Friday Mark; asserts dashed track, no pointer; under Q18 "no Marks ⇒ no marker" still holds, the meter's name changes); `src/coordinators/daily-review/order.test.ts:110-147` (exp Fri 10-09, Review Mon 10-12); `decisions.test.ts:137-184`; the benchmark's Settlement items (`evidence/D11/bench-run.md:46`).

## 2. The held expiration reading: what read it needs

Definitions used: the **expiration session** = the contract's expiration date when it is a session, else the latest session before it (`daily-review.ts:168-175`, `expirationStandingOf`, and `settlementTime`, calendar-only). Past expiration = the read session's date (Expected Mark Date / Review Date) is after the expiration date. On the first completed session after expiration, the **session before IS the expiration session**.

Today after expiration `valueTrade` reads nothing: requirements drop the contract and its Underlying, so `observationsOf` synthesizes Missing frames with no read (`value-trade.ts:66-77`); pinned by `value-trade.test.ts:131-135`.

### (a) Open list (`browseTrades`, trade-views.ts:971-1041)

- Today: one Current read session (`:1000`), one separate session-before read session `openReadSession({kind:'Review', reviewDate: previousSessionDate}, {withoutStale:true})` (`:1002`), each row valued at both (`:1003`, `:1009`), meter at `:1020`.
- **Case 1, expiration session = `previousSessionDate`** (the first session after expiration): `earlier[i]` (`:1009`) already IS the expiration-session valuation (derived at that date the contract is not PastExpiration, so `beforeSession.frames` read its contract and Underlying in the page's one date-wide read). **0 added requests.** (A held *tick* would need the session before that one: see "tick" below.)
- **Case 2, expiration session earlier than `previousSessionDate`**: needs the contract's and the Underlying's Marks at the expiration date. Recommended read (decision 97 / P133 style): one more read session per **distinct expiration-session date on the page**, `deps.marketData.openReadSession({ kind: 'Review', reviewDate: <expiration session> }, { withoutStale: true })`, and `valueTrade(thatSession, analysis, { factsAtClose: true, skipDatedLine: true })` for each such row, all asked in one synchronous run so they share the date's batch. Added store calls: **+1 `meta.get` and +1 `observations.getAll` per distinct date, nothing per row** (no Stale cursor because of `withoutStale`; no gap scan; opening reads nothing).
- Alternative: `session.historicalFrames(expDate, keys)` on the Current session (it exists, `market-data.ts:1313-1319`). Same date-wide read, but the session is not `withoutStale`, so each Instrument Missing at that date adds a Stale lookup (`byInstrumentDate` `openCursor` + `continue`s), the date joins the session's `binding()` (harmless for the Open list, which reads only `snapshotIds[session.tradingDate]`, `trade-views.ts:776`), and `valueTrade` has no entry point taking pre-read frames. The separate-session form matches `:1002` and is cheaper.
- Rows never need a per-row read: settlement time and the expiration session's date are calendar answers.

### (b) Trade Detail

- The Mark-based meter is built in `replayTrade` (`trade-views.ts:948-969`, `meterOf` `:464-470`, called `:965`), not in `getTradeDetail`. `getTradeDetail` only builds the provisional meter (`:925`), and after expiration there is no provisional valuation (no `read`, `value-trade.ts:132`).
- `assembleReplay` reads one `series` per Instrument from first exposure to the session date (`assemble-replay.ts:176`), then cuts the lifetime at the expiration session when every held Position is a contract due for settlement (`settlementExpirationOf`, `assemble-replay.ts:59-64`, `:177-178`; `replaySessions` `:80`). So `view.sessions.at(-1)` is the expiration session, with `tradePnl` (`replay-series.ts:203`) and `figures.outcomes`/`figures.standing` (`replay-series.ts:222`, `:437-438`), and `sessions.at(-2)` is the session before it (a tick, if wanted).
- **Confirmed: 0 added requests on replayTrade and on getTradeDetail.** Caveat: when a stock lot is held beside the expired contract, the lifetime is not cut (`settlementExpirationOf` returns null, `:62`); the expiration session is then found by date in `view.sessions`, still in hand.
- Today's `meterOf` returns undefined for any settlement (`:467`); its `valueTrade` (`:466`) after expiration makes no read anyway.

### (c) Daily Review

- The card meter is built only in `assemble` (`daily-review.ts:720-727`, meter at `:725`) from `valuation` (Review Date) and `before` (session before, `:447-452`), for **every walked Trade** with a valuation. `assemble` runs for `open` and for every save's post-save review (`readAfterSave` `:1201-1203`, used by `postSaveReview` `:1226` and `postMarksReview` `:1246`).
- **`getTrade` builds no card meter** (`assembleTrade` `:956-1035`): the UI takes the meter from the walk (`src/ui/screens/ReviewCard.tsx:109`, `:190`, `:220`; `NowBox` `src/ui/screens/NowBox.tsx:13`, `now-box.props.ts:199-202`). Its only meter is the dated line's (`daily-review.ts:386`), and after expiration there is no dated line. If the drafter wants `getTrade` to carry the held reading, its replay (`:986`) already holds the expiration session (as `expirationStandingOf` reads it, `:170-174`): 0 requests.
- **Case 1, `previousSessionDate` = expiration session** (e.g. a Monday Review after a Friday expiration): `before.evaluation` (`:452`) is the expiration session's Mark-based evaluation, with outcomes and standing: **0 added requests.**
- **Case 2, otherwise**: in `assemble`, beside `beforeSession` (`:605`), one read session per distinct expiration-session date among walked Trades, `openReadSession({kind:'Review', reviewDate: d}, {withoutStale: true})`, valued in `valueEligible`'s one run (`:441-457`). **+1 `meta.get` +1 `observations.getAll` per distinct date, in `open` and in each save's post-save review**; 0 in `getTrade`. Using `read.historicalFrames` instead would put the expiration date into the Review's `binding()` (the save binding), which `:604` deliberately avoids, and add Stale cursors.

### Request-list deltas as the pinned tests would see them

| Pin | Today | With the held marker only | If the held reading also keeps its tick (session before the expiration session) |
|---|---|---|---|
| d7/query-count.test.ts:58-59 `twoTrades`/`fourTrades` (all exp Fri 11-20, Review Mon 11-23) | tally `:93` meta.get 14, observations.getAll 2 | **unchanged** (11-20 is the session before) | +1 meta.get, +1 getAll (Thu 11-19); breaks `:93`, `:98`, `:99` |
| d7/query-count.test.ts:60 `twoDates` (2 exp 11-20, 2 exp 11-13) | equals `twoTrades` (`:104`); observations `[GET_ALL, GET_ALL]` (`:106`) | **+1 meta.get, +1 observations.getAll** (11-13); breaks `:100`, `:104`, `:106` (becomes three GET_ALL) | +11-13, +11-12, +11-19: up to +3 date reads |
| d7/query-count.test.ts:132-152 Detail (due and live) | 20 / 20 | unchanged | unchanged |
| d8r/query-count.test.ts:56-61 Settlement Due Detail | D8 + 1 getAll | unchanged | unchanged |
| value-trade.test.ts:131-135 | `[]` | unchanged if the read is the caller's (separate session); **breaks** if `valueTrade` reads it | same |
| Open list pins (d2, d4, d7/open-list, d9 I9.11, open-order, provisional) | | unchanged (no past-expiration row) | unchanged |

**The tick.** The agreed spec text (\`plan/D10-prefactor-spec-changes.md:164-170\`, item 3.2, made in \`specs/\` with decision 147) says: "From the day after expiration until the settlement is recorded, each holds the expiration session's reading, labelled with that date, while the P&L reads Settlement Due; if that session had no Marks, it holds that state." It does not say whether the reading keeps its "Up/Down from ... on {date}" tick. Design section 5.2's own count ("likely one more read per page" on the Open list; for the Review "one more read in that case", i.e. only when the session before is not the expiration session, none on a Monday Review) holds **only for the marker without its tick**. So the marker-only column is the design's stated count; the tick column is the alternative if the drafter reads "exactly what it showed for the expiration session" as including the tick. Detail costs 0 either way (the replay holds \`sessions.at(-2)\`). The spec changes also leave the read to the breakdown: \`plan/D10-prefactor-spec-changes.md:219\`.

## 3. The Valuation deepening adds no request (checked against each pinned list)

- `current` and `marks` from one call: `provisionalOf` re-uses the frames `observationsOf` read (`value-trade.ts:87-102`, no session call); Detail and the Open list already ask `{ provisional: { asOf } }` (`trade-views.ts:853`, `:1003`). 0 requests.
- Meter, attention inputs, Change built inside Valuation from evaluations already in hand: 0 requests. Attention today: `attentionOf(valuation.state, valuation.evaluation, ...)` (`trade-views.ts:1023`); `current` is the same in-memory evaluation.
- Detail's before from the Replay's `sessions.at(-2)` (in hand in `replayTrade`, `:468`); reading the session before inside `getTradeDetail` would add 1 `observations.getAll` + 1 `meta.get` and break `d7/query-count.test.ts:141`, `d8p/replay-query-count.test.ts:18,22`, `d8r/query-count.test.ts:19`, `provisional.test.ts:314` (design 5.2, confirmed).
- Open list's before from `earlier[i]` (`:1009`, session at `:1002`): 0 requests. **Keep the session-before read even when every row is provisional**: `provisional.test.ts:290-315` pins `listAfter.requests` = `listBefore.requests` (`:313`) across a press; skipping it while provisional would remove 1 meta.get + 1 getAll and break that pin.
- Removing `replayTrade`'s second `valueTrade` (`meterOf`, `:466`, section 7.1): in every pinned replay list it is a cache hit (the date's evidence was read by `series`, `market-data.ts:1276`, cached by `evidenceAt` `:1187-1197`), so no pinned list changes (`d8p:28,71-72`, `d9:24,45-46`, `d9ar:34`, `d11/replay-bars:56`, `d95/replay-actions:88,92`). Note (code reading, not measured; `d95/query-count.test.ts:97-100` shows a dated close is its own date read): that call has no `skipDatedLine`, so for an option Trade whose figures need a dated line it calls `session.historicalFrames(datedClose, [symbol])` (`value-trade.ts:131`, `:139-146`), a date the replay's scans do not read as evidence: today that is 1 extra `meta.get` + 1 `observations.getAll` (+ Stale cursor if Missing) on `replayTrade`. Removing it can only **remove** requests, and no pin covers that case.
- Review: `dayChangeOf` and the card meter use `valuation`/`before` in hand (`daily-review.ts:146-160`, `:725`, `:802`): 0 requests.

## 4. The meter builds and the Change computations at today's tree

Meter builds (`meterReadingOf`, `src/coordinators/valuation/meter.ts:40-51`; throws without outcomes/standing `:41-42`):
1. Detail provisional: `provisionalMeterOf` `trade-views.ts:600-602` (comment `:600`, guard `:602`), called `:925`; before = Mark-based evaluation at the Expected Mark Date.
2. Detail Mark-based (Replay): `meterOf` `trade-views.ts:462-470` (second `valueTrade` `:466`, guard `:467`, before `:468-469` = `sessions.at(-2).tradePnl`, P&L only), called from `replayTrade` `:965`; read by `conditions.props.ts:105`.
3. Open list inline: `trade-views.ts:1019-1020` (provisional branch with no guard; Mark branch with `before` `:1017-1018` from `:1009`).
4. Review card: `daily-review.ts:725` (`before` built `:452`).
5. **Not in the design's list:** the Review card's dated-line meter, `daily-review.ts:385-387` (`figuresOf`, `meterReadingOf(datedLine.evaluation)` with no before), shown by `now-box.props.ts:184` (`datedLastClose.meter`). It is a fifth call of `meterReadingOf`. Verified over the whole tree with `rg -n "meterReadingOf\(" src -g '!*.test.*'`: exactly `trade-views.ts:469`, `:602`, `:1020` (two calls on one line), `daily-review.ts:386`, `:725` (appendix A.3).

The Change:
- Since line: `pnl.props.ts:49` (`replay.sessions.at(-1).change`), `:60` (the line); computed `replay-series.ts:188-189`, `:203-205` (`lastFigure` skips sessions with no figure).
- Marks table Change: `today.props.ts:77-90` (provisional subtraction `:80-86`, check against Yesterday `:87-88`) in `src/ui/cockpit/drawers/today.props.ts`; per-Instrument `markOf` `replay-series.ts:401-409`; Settlement Due Underlying row `trade-views.ts:520-528` (change at `:526`).
- Meter tick and direction: `meter.ts:47-49` (`directionOf` `:38`); words `meter.tsx:27`, `:39-42`; tick `meter.tsx:68`; props `meter.props.ts:33`.
- Review: `dayChangeOf` `daily-review.ts:146-160` (from $0 `:155`), used `:725`, `:802`.

Design line numbers checked: 5.2/5.3 cites `trade-views.ts:601,467,1020,1009,1002,1018-1020,924,925,928,942`, `meter.ts:42,44-51`, `evaluate.ts:210,212,532-540,560,570-597,314-316,333`, `daily-review.ts:146-160,447-452,449-452,725,802,155`, `replay-series.ts:188-205,203,222,438,401-408`, `pnl.props.ts:49,60`, `today.props.ts:77-89,83-85,88`, `meter.tsx:27,29-44,39-41,68`, `meter.props.ts:33`, `review-attention.ts:26-27`, `conditions.props.ts:105`: **all still correct**. Small corrections: `meter.ts:48` (direction) is `:49` (`const previous` at `:48`, `directionOf` at `:38`); "`trade-views.ts:521-527`" is `:522-528` (comment `:520-521`); `today.props.ts` lives at `src/ui/cockpit/drawers/`.

## 5. The Open list's attention order and the tests that pin it with Provisional Prices

- `attentionOf` defined `src/coordinators/valuation/attention.ts:139`; `byAttention` `attention.ts:175`.
- Open list: row attention `trade-views.ts:1023` (`attentionOf(valuation.state, valuation.evaluation, ...)`, Mark-based, while figures use `valuation.provisional?.evaluation` `:1022` and the meter `:1020`); sort `byAttentionOrder` `trade-views.ts:606-608`, applied `:1038`.
- `src/coordinators/trade-views/provisional.test.ts:222-239`, "should keep the Open list attention order from the Mark-based valuation" (order assertion `:236`, band `:238`). D11 check list: `plan/D11-pricing-provider.md:484`; TDD log `evidence/D11/tdd-log/T11.25.md:14,22`.
- Other tests asserting the Open list order **with** Provisional Prices: **none found**. Searched: `rg -n -i "A347|attention order|In the Review.s order|keep.*order|order.*provisional|provisional.*order" src tests e2e -g '*.test.*' -g '*.spec.*'`, plus `rg -n -i "order|rows|underlying\)|nth\(|first\(\)|A347" tests/integration/d11/provisional.test.ts e2e/d11/provisional.spec.ts` (no order assertions; `e2e/d11/provisional.spec.ts:46-86`, `:214-` check figures and labels only) and `src/ui/screens/TradeListLatestPrices.test.tsx` (no order assertion).
- Mark-only order pins that must stay unchanged ("With Marks alone the order is unchanged"): `src/coordinators/trade-views/open-order.test.ts` (count cases `:72`, `:93`, `:222`), `tests/integration/d95/open-order.test.ts:34`, `e2e/d9/open-list.spec.ts:22-50` (order `:39-41`, note "In the Review's order" `:35`), `src/ui/screens/TradeList.test.tsx:887-892` (note text `:891`, `:930`).


## Appendix A. Further commands run (verbatim) and their output

### A.1 Fixture fullness check (value-trade.test.ts had 24 hits, more than the 12 first shown)
`rg -n "it\(|book\(|onboardedAt" src/coordinators/valuation/value-trade.test.ts`
```
10:import { FRIDAY_1600, FRIDAY_1700, MONDAY_1700, MONDAY_NEXT_1700, OC_PC1, OC_PC2, PC1_TIME, TUESDAY_1400, WEDNESDAY_1700, XYZ_CALL, closeReasonId, closeReviewDisposition, confirmOption, onboardedAt, planStock, record, recordExit, recordOption, saveMark } from '../../../tests/integration/d7/support.ts';
20:async function book(now: string) {
21:  const { app } = await onboardedAt(now);
34:type Application = Awaited<ReturnType<typeof onboardedAt>>['app'];
54:  it("should value a Long Stock Trade at the session's date from its Underlying's frame, with D4's figures for XYZ", async () => {
55:    const { app, analysisOf, open } = await book(MONDAY_1700);
79:  it('should value DEF with its Mark missing as Unavailable(MarkMissing, DEF, Mon Oct 12), with realized-to-date still a Value', async () => {
80:    const { app, analysisOf, open } = await book(MONDAY_1700);
104:  it("should value O-C from its contract's frame, with XYZ's frame paired for condition status and risk to the Stop", async () => {
105:    const { app, analysisOf, open } = await book(MONDAY_1700);
125:  it("should value O-C at Mon 11-23 with no read for its contract or XYZ, its figures Unavailable(SettlementDue), and one Due settlement item with Fri 11-20's close", async () => {
126:    const { app, analysisOf, open } = await book(MONDAY_NEXT_1700);
144:  it("should value O-C at Fri 11-20 from its contract's Mark, with a Due settlement item", async () => {
145:    const { app, analysisOf, open } = await book(FRIDAY_1700);
161:  it('should value a session outside coverage with coverage NotCovered and its figures Unavailable(SessionPolicyNotCovered)', async () => {
162:    const { app, analysisOf, open } = await book(MONDAY_1700);
193:  it("should reject a valuation at the session's close when the session has no close", async () => {
194:    const { app, analysisOf, open } = await book(MONDAY_1700);
204:  it('should value a Closed Trade at its terminal date with no read, its Mark-dependent figures NotApplicable(NoRemainingPosition)', async () => {
205:    const { app, analysisOf, open } = await book(WEDNESDAY_1700);
208:    await recordExit(app, tradeId, [{ quantity: '100', price: '52.00', economicTime: TUESDAY_1400, fee: '0.60' }], { closeReasonId: await closeReasonId(app, 'Target Reached'), closeReview: await closeReviewDisposition(app, 'Complete') });
227:  it("should return a Trade whose facts can't be replayed as Unavailable(FactsIncoherent) with its findings and no read", async () => {
228:    const { app, analysisOf, open } = await book(MONDAY_1700);
248:  it("should add the dated line for XYZ at its Stale context's close, as Trade Views does today", async () => {
249:    const { app, analysisOf, open } = await book(MONDAY_1700);
269:  it("should pass the next session date of the read session into the evaluation as the AwaitingClose due, A243", async () => {
270:    const { app, analysisOf, open } = await book('2026-10-13T16:00:00Z');
285:  it("should add the dated line for O-C at Monday's close, with XYZ's frame at that close (decision 97)", async () => {
286:    const { app, analysisOf, open } = await book('2026-10-13T21:00:00Z');
310:  it('should value O-C with no dated line and no read for it when asked to skip the dated line', async () => {
311:    const { app, analysisOf, open } = await book('2026-10-13T21:00:00Z');
330:  it('should read the frames and gaps of a Trade in one snapshot when the session recovers', async () => {
331:    const { app, analysisOf, open } = await book('2026-10-13T21:00:00Z');
342:  it('should value a Planned Trade holding no Position with no read, its Mark-dependent figures NotApplicable(NoRemainingPosition)', async () => {
343:    const { app, analysisOf, open } = await book(MONDAY_1700);
357:  it("should return O-C's and XYZ's gaps when the session recovers", async () => {
358:    const { app, analysisOf, open } = await book('2026-10-13T21:00:00Z');
```
Count cases `:131` (case `:125`, Mon 11-23, past expiration), `:170` (`:161` outside coverage), `:214` (`:204` Closed), `:240` (`:227` incoherent), `:293` (`:285` Tue 10-13), `:318` (`:310`), `:336` (`:330`), `:349` (`:342` Planned). Only `:131` is past expiration. Rest of the over-12 files (d7/query-count, d7/open-list read in full; d5 "settle" hits are Debts; daily-review.test, d11/replay-bars, open-recovery):
```
### src/coordinators/valuation/value-trade.test.ts
137:    expect(valuation.evaluation).toEqual(expect.objectContaining({ remainingOpenPnl: settlementDue, currentMarkedPnl: settlementDue, ongoingRiskToStop: settlementDue }));
138:    // Source: trade-views/option-views.test.ts, 'should return O-S at Friday 17:00 ...': the item and its settlement time, Friday 16:00;
139:    // and 'no Mark is requested after the expiration date (T7.32-B6)': the evaluation's item is Due.
140:    expect(valuation.evaluation.settlement).toEqual([expect.objectContaining({ status: 'Due' })]);
141:    expect(valuation.settlement).toEqual([{ tradeId, instrument: XYZ_CALL, quantity: Rational.of(1n), expiration: '2026-11-20', settlementTime: { kind: 'Value', value: FRIDAY_1600 } }]);
144:  it("should value O-C at Fri 11-20 from its contract's Mark, with a Due settlement item", async () => {
153:    // Source: trade-views/option-views.test.ts, 'should still report a missing contract Mark on the expiration date itself' and
154:    // 'should return O-S at Friday 17:00': on the expiration date the Mark is still read and the item is Due, its time Friday 16:00.
157:    expect(valuation.evaluation.settlement).toEqual([expect.objectContaining({ status: 'Due' })]);
158:    expect(valuation.settlement).toEqual([{ tradeId, instrument: XYZ_CALL, quantity: Rational.of(1n), expiration: '2026-11-20', settlementTime: { kind: 'Value', value: FRIDAY_1600 } }]);
224:    expect(valuation.settlement).toEqual([]);
296:    // Source: trade-views/option-views.test.ts, 'getTradeDetail: option dated line (T7.30-B3)': Tuesday has neither Mark, so the
### src/coordinators/daily-review/daily-review.test.ts
1555:        ...(await stack.marketData.openReadSession(context, options)),
### tests/integration/d11/replay-bars.test.ts
113:    for (const trade of ['stock', 'option'] as const) {
### src/coordinators/daily-review/open-recovery.test.ts

### tests/integration/d5/query-count.test.ts
173:  it('should issue the same Debt requests whether history holds 10 or 2,000 settled Debts', { timeout: 1_800_000 }, async () => {
```

### A.2 Spies and wrappers
`rg -n "openReadSession|historicalFrames|toHaveBeenCalled|vi\.fn|no Mark is requested|T7.32-B6" src/coordinators tests/integration -g '*.test.*'`
```
src/coordinators/mutation-guard.test.ts:22:  const evaluate = vi.fn(() => Promise.resolve(sequence.length > 1 ? sequence.shift()! : sequence[0]!));
src/coordinators/mutation-guard.test.ts:30:    const mutation = vi.fn(() => Promise.resolve('done'));
src/coordinators/mutation-guard.test.ts:32:    expect(evaluate).toHaveBeenCalledTimes(2);
src/coordinators/mutation-guard.test.ts:33:    expect(mutation).not.toHaveBeenCalled();
src/coordinators/mutation-guard.test.ts:63:      const mutation = vi.fn(() => Promise.resolve('done'));
src/coordinators/mutation-guard.test.ts:66:      expect(mutation).not.toHaveBeenCalled();
src/coordinators/mutation-guard.test.ts:67:      expect(evaluate).toHaveBeenCalledTimes(1);
src/coordinators/mutation-guard.test.ts:73:    const mutation = vi.fn(() => Promise.resolve('done'));
src/coordinators/mutation-guard.test.ts:80:    const request = vi.fn(() => Promise.resolve({ kind: 'NotImproved' }));
src/coordinators/mutation-guard.test.ts:83:    expect(request).toHaveBeenCalledTimes(1);
src/coordinators/mutation-guard.test.ts:84:    expect(evaluate).toHaveBeenCalledTimes(1);
src/coordinators/valuation/value-trade.test.ts:29:  const open = (context: FrameContext) => marketData.openReadSession(context);
src/coordinators/valuation/value-trade.test.ts:139:    // and 'no Mark is requested after the expiration date (T7.32-B6)': the evaluation's item is Due.
src/coordinators/trade-views/open-views.test.ts:23:  return { ...original, derive: vi.fn(original.derive) };
src/coordinators/workspace/backup.test.ts:399:    const progress = vi.fn();
src/coordinators/workspace/backup.test.ts:412:      expect(written).not.toHaveBeenCalled();
src/coordinators/workspace/backup.test.ts:413:      expect(progress).not.toHaveBeenCalled();
src/coordinators/trade-views/current-evaluation.test.ts:11:  return { ...original, derive: vi.fn(original.derive), evaluate: vi.fn(original.evaluate) };
src/coordinators/trade-views/current-evaluation.test.ts:197:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => {
src/coordinators/trade-views/current-evaluation.test.ts:199:        if (context.kind !== 'Current') return stack.marketData.openReadSession(context, options);
src/coordinators/trade-views/current-evaluation.test.ts:202:        return stack.marketData.openReadSession(context, options);
src/coordinators/trade-views/current-evaluation.test.ts:214:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => {
src/coordinators/trade-views/current-evaluation.test.ts:215:        if (context.kind !== 'Current') return stack.marketData.openReadSession(context, options);
src/coordinators/trade-views/current-evaluation.test.ts:218:        return stack.marketData.openReadSession(context, options);
tests/integration/d8/prepare.test.ts:72:    expect(requests).not.toHaveBeenCalled();
tests/integration/d8/prepare.test.ts:82:    expect(requests).not.toHaveBeenCalled();
src/coordinators/daily-review/daily-review.test.ts:1365:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0]) => {
src/coordinators/daily-review/daily-review.test.ts:1366:        const session = await stack.marketData.openReadSession(context);
src/coordinators/daily-review/daily-review.test.ts:1450:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => {
src/coordinators/daily-review/daily-review.test.ts:1451:        const session = await stack.marketData.openReadSession(context, options);
src/coordinators/daily-review/daily-review.test.ts:1534:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => {
src/coordinators/daily-review/daily-review.test.ts:1535:        const session = await stack.marketData.openReadSession(context, options);
src/coordinators/daily-review/daily-review.test.ts:1554:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => ({
src/coordinators/daily-review/daily-review.test.ts:1555:        ...(await stack.marketData.openReadSession(context, options)),
src/coordinators/trade-views/closed-views.test.ts:15:  return { ...original, derive: vi.fn(original.derive) };
src/coordinators/trade-views/closed-views.test.ts:276:    expect(query).not.toHaveBeenCalled();
src/coordinators/trade-views/replay-trade.test.ts:285:    expect(queryActions).not.toHaveBeenCalled();
src/coordinators/trade-views/replay-trade.test.ts:529:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0]) => {
src/coordinators/trade-views/replay-trade.test.ts:530:        const session = await stack.marketData.openReadSession(context);
src/coordinators/workspace/backup-v8.test.ts:221:    const requests = vi.fn(() => Promise.reject(new Error('no request expected')));
src/coordinators/workspace/backup-v8.test.ts:229:    expect(requests).not.toHaveBeenCalled();
src/coordinators/trade-views/trade-summary.test.ts:17:  return { ...original, derive: vi.fn(original.derive) };
src/coordinators/trade-views/option-views.test.ts:34:const withSession = <M extends { openReadSession(context: Parameters<MarketData['openReadSession']>[0]): Promise<MarketDataReadSession> }>(marketData: M, wrap: (session: MarketDataReadSession) => Partial<MarketDataReadSession>): M => ({
src/coordinators/trade-views/option-views.test.ts:36:  openReadSession: async (context: Parameters<MarketData['openReadSession']>[0]) => {
src/coordinators/trade-views/option-views.test.ts:37:    const session = await marketData.openReadSession(context);
src/coordinators/trade-views/option-views.test.ts:354:    const marketData = { ...fixture.stack.marketData, openReadSession: (context: Parameters<typeof fixture.stack.marketData.openReadSession>[0]) => { reads += 1; return fixture.stack.marketData.openReadSession(context); } };
src/coordinators/trade-views/option-views.test.ts:402:    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.resolve([]) }));
src/coordinators/trade-views/option-views.test.ts:419:    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.reject(new Error('Market Data rejected the Historical request: NotASession')) }));
src/coordinators/trade-views/option-views.test.ts:430:    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.reject(new Error('Market Data rejected the Historical request: NotASession')) }));
src/coordinators/trade-views/option-views.test.ts:437:describe('getTradeDetail: no Mark is requested after the expiration date (T7.32-B6)', () => {
src/coordinators/daily-review/day.test.ts:190:    openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0], options?: Parameters<typeof stack.marketData.openReadSession>[1]) => {
src/coordinators/daily-review/day.test.ts:191:      const session = await stack.marketData.openReadSession(context, options);
src/coordinators/daily-review/settlement.test.ts:284:      openReadSession: async (context: Parameters<typeof stack.marketData.openReadSession>[0]) => {
src/coordinators/daily-review/settlement.test.ts:285:        const session = await stack.marketData.openReadSession(context);
```

### A.3 meterReadingOf over the whole tree
`rg -n "meterReadingOf\(" src -g '!*.test.*'`
```
src/coordinators/valuation/meter.ts:40:export function meterReadingOf(evaluation: TradeEvaluation, before?: { readonly tradingDate: string; readonly evaluation: Pick<TradeEvaluation, 'currentMarkedPnl'> & Partial<Pick<TradeEvaluation, 'standing'>> }): MeterReading {
src/coordinators/trade-views/trade-views.ts:469:  return meterReadingOf(valuation.evaluation, before && { tradingDate: before.date, evaluation: { currentMarkedPnl: before.tradePnl } });
src/coordinators/trade-views/trade-views.ts:602:  provisional.evaluation.outcomes && provisional.evaluation.standing ? meterReadingOf(provisional.evaluation, { tradingDate, evaluation: markBased }) : undefined;
src/coordinators/trade-views/trade-views.ts:1020:            const meter = valuation.provisional ? meterReadingOf(valuation.provisional.evaluation, { tradingDate: session.tradingDate, evaluation: valuation.evaluation }) : meterReadingOf(valuation.evaluation, before);
src/coordinators/daily-review/daily-review.ts:386:  const datedMeter = datedLine?.evaluation.outcomes && datedLine.evaluation.standing && meterReadingOf(datedLine.evaluation);
src/coordinators/daily-review/daily-review.ts:725:        ...(valuation && { meter: meterReadingOf(valuation.evaluation, before), figures: { riskToStop: valuation.evaluation.ongoingRiskToStop, pnl: valuation.evaluation.currentMarkedPnl, rewardRiskNow: valuation.evaluation.rewardRiskNow }, pnl: { dollars: valuation.evaluation.currentMarkedPnl, planR: valuation.evaluation.currentMarkedPnlInPlanR, change: dayChangeOf([{ valuation, before }], false, reviewDate, read.previousSessionDate !== undefined) } }),
```

### A.4 Code greps
`grep -n -E 'valueTrade|meterOf|provisionalMeterOf|meterReadingOf|attentionOf|byAttention|historicalFrames|openReadSession|readSession|previousSession|sessionBefore|assembleReplay|export async function|^async function|^function' src/coordinators/trade-views/trade-views.ts`
```
37:import { assembleReplay } from '../replay/index.ts';
40:import { attentionOf, byAttention, holdsBefore, meterReadingOf, planExitFactsOf, valueTrade, type Attention, type DatedLine, type PlanExitFacts, type MeterReading, type ProvisionalValuation, type SettlementItem } from '../valuation/index.ts';
417:function withoutKind(item: Extract<NarrativeItem, { kind: 'Entry' }>): NarrativeEntry {
425:function plannedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels): PlannedTradeItem {
441:function incoherentPlannedItem(summary: RecordSummary, labels: Labels): IncoherentPlannedTradeItem {
445:function decimal(text: string): Rational {
464:async function meterOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, whole: DerivedTradeState, replay: TradeReplayView): Promise<MeterReading | undefined> {
466:  const valuation = await valueTrade(session, analysis);
469:  return meterReadingOf(valuation.evaluation, before && { tradingDate: before.date, evaluation: { currentMarkedPnl: before.tradePnl } });
494:function closedSummaryOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined {
512:function marksColumnsOf(session: MarketDataReadSession): OpenTradeDetail['marksColumns'] {
513:  const { tradingDate, exchangeDate, previousSessionDate, nextSessionDate } = session;
516:  if (exchangeDate === tradingDate) return previousSessionDate === undefined ? undefined : { today: { date: tradingDate, next: false }, yesterday: previousSessionDate };
522:async function settlementUnderlyingOf(session: MarketDataReadSession, symbol: string, columns: NonNullable<OpenTradeDetail['marksColumns']>): Promise<OpenTradeDetail['settlementUnderlying']> {
533:function firstMarksDueOf(session: MarketDataReadSession, evaluation: TradeEvaluation, datedLine: DatedLine | undefined, settlement: readonly SettlementItem[]): string | undefined {
541:function noLotsAfterMarksOf(evaluation: TradeEvaluation, datedLine: DatedLine | undefined): true | undefined {
548:function openLotsAverageOf(derived: DerivedTradeState): Rational | undefined {
554:function openItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels, expected: ExpectedMark, evaluation: TradeEvaluation, settlement: readonly SettlementItem[], datedLine: DatedLine | undefined, provisional?: ProvisionalFigures): Omit<OpenTradeItem, 'attention' | 'meter'> {
595:function incoherentAttention(findings: readonly IncoherentFact[]): Attention {
601:const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
602:  provisional.evaluation.outcomes && provisional.evaluation.standing ? meterReadingOf(provisional.evaluation, { tradingDate, evaluation: markBased }) : undefined;
607:const byAttentionOrder = <T extends OpenTradeItem | IncoherentOpenTradeItem>(items: readonly T[]): T[] =>
608:  [...items].sort((a, b) => byAttention({ ...a.attention, lastActivity: a.lastActivity, tradeId: a.tradeId }, { ...b.attention, lastActivity: b.lastActivity, tradeId: b.tradeId }));
610:function incoherentItem(summary: RecordSummary, analysis: TradeAnalysisRecord, labels: Labels, findings: readonly IncoherentFact[]): IncoherentOpenTradeItem {
624:function terminalTimeOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState | undefined): string {
630:function closedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels, closeReason: CloseReasonLabel | undefined, reflectionOwed: boolean): ClosedTradeItem {
648:function incoherentClosedItem(summary: RecordSummary, analysis: TradeAnalysisRecord, labels: Labels, closeReason: CloseReasonLabel | undefined, reflectionOwed: boolean): IncoherentClosedTradeItem {
662:function inFactOrder(analysis: TradeAnalysisRecord, derived: DerivedTradeState): PositionChangeFact[] {
678:function withDueStatus(narrative: readonly TradeNarrativeItem[], closes: SessionCloses | undefined): TradeDetailNarrativeItem[] {
711:function closedDetail(open: Omit<OpenTradeDetail, 'current' | 'openAverage'>, current:ClosedCurrentEvaluation, analysis: TradeAnalysisRecord, derived: DerivedTradeState, closeReason: CloseReasonLabel | undefined, exitSessionDate: string | undefined): ClosedTradeDetail {
729:function detailWithoutValuation(
775:  const openSession = (asOf: Instant = deps.clock.now()) => deps.marketData.openReadSession({ kind: 'Current', asOf });
853:        const valuation = await valueTrade(session, analysis, { provisional: { asOf } });
925:          ...optional('provisional', valuation.provisional && { ...provisionalFiguresOf(valuation.provisional), ...optional('meter', provisionalMeterOf(valuation.provisional, session.tradingDate, evaluation)) }),
941:        const replayed = holdsBefore(actions, session.tradingDate).length > 0 ? await assembleReplay(deps, analysis, derived, session, { withJournal: false }) : undefined;
962:        const view = await assembleReplay(deps, analysis, whole, session);
965:        const meter = await meterOf(session, analysis, whole, view);
1002:        const beforeSession = session?.previousSessionDate ? await deps.marketData.openReadSession({ kind: 'Review', reviewDate: session.previousSessionDate }, { withoutStale: true }) : undefined;
1003:        const valuations = session ? await Promise.all(records.map(({ analysis }) => valueTrade(session, analysis, { provisional: { asOf } }))) : [];
1009:        const earlier = beforeSession ? await Promise.all(records.map(async ({ analysis }, i) => (valuations[i]?.kind === 'Valued' ? valueTrade(beforeSession, analysis, { factsAtClose: true, skipDatedLine: true }) : undefined))) : [];
1020:            const meter = valuation.provisional ? meterReadingOf(valuation.provisional.evaluation, { tradingDate: session.tradingDate, evaluation: valuation.evaluation }) : meterReadingOf(valuation.evaluation, before);
1023:              attention: attentionOf(valuation.state, valuation.evaluation, valuation.state.findings, lastActions.get(summary.tradeId)),
1038:        const ordered = request.lifecycle === 'Open' ? byAttentionOrder(items as readonly (OpenTradeItem | IncoherentOpenTradeItem)[]) as TradeBrowseItem<L>[] : items;
```
`grep -n -E 'valueTrade|meterReadingOf|dayChangeOf|openReadSession|previousSessionDate|historicalFrames|assembleReplay|attentionOf|byAttention|settlement|export function|^async function|^function|^  async function|^  function|getTrade\(|open\(' src/coordinators/daily-review/daily-review.ts`
```
2:import { instrumentKey, settlementDueOn, type Instrument, type OptionInstrument } from '../../domain/instrument/index.ts';
14:import { payoffOf, standingOf } from '../settlement.ts';
15:import { assembleReplay } from '../replay/index.ts';
20:import { attentionOf, byAttention, meterReadingOf, planExitFactsOf, unavailableFamilies, valueTrade, type TradeValuation } from '../valuation/index.ts';
88:function availableOf(key: string, point: Extract<SeriesPoint, { readonly kind: 'Available' }>): EarlierMark['resolution'] {
94:function incoherentItem(identity: Pick<ReviewTradeItem, 'tradeId' | 'underlying' | 'lastActivity'>, incoherent: IncoherentFacts): ReviewTradeItem {
121:function observationNeeds(eligible: readonly EligibleTrade[]) {
135:function earliestExposure(eligible: readonly EligibleTrade[]): string {
146:function dayChangeOf(ranked: readonly { readonly valuation: ValuedTrade | undefined; readonly before: EligibleTrade['before'] }[], markMissing: boolean, reviewDate: string, hasPreviousSession: boolean): DayChange {
169:// holiday has no session of its own: the session that settles it is the latest one before it, as for the settlement time.
170:function expirationStandingOf(read: MarketDataReadSession, replay: TradeReplayView | undefined, valuation: ValuedTrade | undefined, dueContract: OptionInstrument | undefined) {
177:function missedSessions(read: MarketDataReadSession, from: string, to: string): readonly string[] {
186:function expirationsAhead(ranked: readonly { readonly item: ReviewTradeItem; readonly valuation: ValuedTrade | undefined }[], read: MarketDataReadSession, reviewDate: string): NonNullable<DaySummary['finished']>['due']['expirations'] {
190:      if (instrument.kind !== 'Option' || openLots.length === 0 || settlementDueOn(instrument, reviewDate)) continue;
204:async function firstReviewDate(read: MarketDataReadSession, exposure: string): Promise<string> {
207:  const close = await read.settlementTime({ kind: 'Option', symbol: 'X', root: 'X', expiration: date, right: 'Call', strike: '0', multiplier: 100 });
212:async function unreviewedSince(read: MarketDataReadSession, lastReviewDate: string | undefined, exposureStart: string | null | undefined): Promise<string | undefined> {
219:function lastActionsOf(history: readonly HistoryAction[]): Map<string, LastAction> {
226:function outstandingDebtsOf(debts: readonly { readonly debtId: string; readonly anchor: { readonly tradeId: string } }[], tradeIds: readonly string[]) {
240:// The minute before the settlement instant: the time a sale "before the close" is dated.
241:const beforeTheClose = (settlement: string): string => new Date(Date.parse(settlement) - 60000).toISOString().replace('.000Z', 'Z');
243:function cardProgress(marks: { readonly resolved: number; readonly needed: number }, reflections: ReflectionCounts, hasAction: boolean, settlement?: { readonly settledLater: boolean }): CardProgress {
245:  const owed = !hasAction && settlement === undefined;
249:    // Between Reflections and Action, only while a contract's settlement is due (A112, decision 81).
251:    ...(settlement ? [{ panel: 'Settlement' as const, done: settlement.settledLater, needed: true }] : []),
258:function owedCardProgress(reflections: ReflectionCounts): CardProgress {
310:function nextTaskOf(today: readonly MarkRow[], walkOrder: readonly string[], actions: Readonly<Record<string, unknown>>, dueTrades: ReadonlySet<string>, owed: readonly OwedReflectionsTrade[], from?: string): NextTask {
321:  open(request: OpenDailyReviewRequest): Promise<OpenDailyReviewResult>;
322:  getTrade(request: GetDailyTradeReviewRequest): Promise<GetDailyTradeReviewResult>;
332:function reviewItem({ summary, analysis, derivation, integrity, valuation, before }: EligibleTrade, lastAction?: LastAction) {
340:  const item: ReviewTradeItem = { ...identity, ...(held && { summary: held }), ...(exitCarry && { exitCarry }), ...attentionOf(derivation, valuation.evaluation, integrity.findings, lastAction) };
346:function owedSummary(lifecycle: LifecycleState, state: DerivedTradeState, analysis: TradeAnalysisRecord, closeReason?: { id: string; label: string }, closeReviewOutcome?: ObligationOutcome): OwedTradeSummary {
372:    expirations: analysis.positionChanges.flatMap(({ settlements = [] }) => settlements.map(({ quantity, economicTime }) => ({ quantity, economicTime }))),
377:function figuresOf(analysis: TradeAnalysisRecord, valuation: ValuedTrade) {
386:  const datedMeter = datedLine?.evaluation.outcomes && datedLine.evaluation.standing && meterReadingOf(datedLine.evaluation);
390:export function createDailyReview(deps: DailyReviewDeps): DailyReview {
392:  async function eligibleRecords(cutoff: string): Promise<BrowseRecord[] | undefined> {
405:  async function currentBinding(): Promise<Pick<ReviewBinding, 'workspace' | 'catalogRevision' | 'journalRevision'>> {
424:  async function deriveEligible(cutoff: string, reviewDate: string): Promise<EligibleTrade[] | undefined> {
432:  async function eligibleTrades(cutoff: string, reviewDate: string): Promise<EligibleTrade[] | undefined> {
441:  async function valueEligible(entries: readonly EligibleTrade[], read: { readonly session: MarketDataReadSession; readonly beforeSession?: MarketDataReadSession; readonly withGaps: boolean }): Promise<EligibleTrade[]> {
448:          valueTrade(read.session, analysis, { factsAtClose: true, skipDatedLine: true, withGaps: read.withGaps }),
449:          read.beforeSession && valueTrade(read.beforeSession, analysis, { factsAtClose: true, skipDatedLine: true }),
463:  async function recoverForOpen(walked: readonly EligibleTrade[], reviewDate: string, recovered: Set<string>): Promise<readonly RecoverDiagnostic[]> {
477:  async function coherently<R>(attempt: () => Promise<Attempt<R>>): Promise<R | { readonly kind: 'ChangedDuringAssembly' }> {
495:  async function reviewFrames(read: MarketDataReadSession, reviewDate: string, instruments: readonly string[]) {
510:  async function owedGroup(outstanding: readonly DebtProjection[], walked: ReadonlySet<string>, closes: SessionCloses) {
531:  // The module lists each Trade's items with their settlement times; they are put in that order here.
532:  const settlementItems = (ranked: readonly { readonly valuation: ValuedTrade | undefined }[]): ReviewSettlementItem[] =>
534:      .flatMap(({ valuation }) => valuation?.settlement ?? [])
535:      .map((item): ReviewSettlementItem => (item.settlementTime.kind === 'Value' ? { ...item, beforeCloseTime: beforeTheClose(item.settlementTime.value) } : item))
540:  function gapsOf(entries: readonly EligibleTrade[]): HistoricalGaps[] {
558:  async function pastLineOf(ranked: readonly { readonly item: ReviewTradeItem; readonly valuation: ValuedTrade | undefined }[], eligible: readonly EligibleTrade[], read: MarketDataReadSession, reviewDate: string): Promise<DayPastLine> {
570:        const replayed = await assembleReplay(deps, entry.analysis, entry.integrity, read, { withJournal: false });
588:  async function assemble(context: FrameContext, withGaps = true, from?: string, withFinished = false, recovery?: OpenRecovery): Promise<Pass> {
603:    const read = await deps.marketData.openReadSession({ kind: 'Review', reviewDate });
605:    const beforeSession = read.previousSessionDate ? await deps.marketData.openReadSession({ kind: 'Review', reviewDate: read.previousSessionDate }, { withoutStale: true }) : undefined;
632:    const ranked = derivations.map((entry) => reviewItem(entry, lastActions.get(entry.summary.tradeId))).sort((a, b) => byAttention(a.item, b.item));
633:    const settlement = settlementItems(ranked);
635:    const settlementTrades = new Set(settlement.map((item) => item.tradeId));
656:    const previousSession = read.previousSessionDate;
714:    const settledLater = new Set([...settlementTrades].filter((tradeId) => actions.actions[tradeId]?.action === 'Settle Later'));
718:      return cardProgress({ resolved: rows.length - needed, needed }, reflectionsOf(tradeId), tradeId in actions.actions, settlementTrades.has(tradeId) ? { settledLater: settledLater.has(tradeId) } : undefined);
725:        ...(valuation && { meter: meterReadingOf(valuation.evaluation, before), figures: { riskToStop: valuation.evaluation.ongoingRiskToStop, pnl: valuation.evaluation.currentMarkedPnl, rewardRiskNow: valuation.evaluation.rewardRiskNow }, pnl: { dollars: valuation.evaluation.currentMarkedPnl, planR: valuation.evaluation.currentMarkedPnlInPlanR, change: dayChangeOf([{ valuation, before }], false, reviewDate, read.previousSessionDate !== undefined) } }),
730:      ...(settlement.length > 0 ? [{ family: 'Settlement' as const, items: settlement }] : []),
738:      // Then each due settlement (A112), before the walk.
739:      ...settlement.filter((item) => !settledLater.has(item.tradeId)).map((item): IncompleteReason => ({ code: 'SettlementDue', ...item })),
746:        ...(item.tradeId in actions.actions || settlementTrades.has(item.tradeId) ? [] : [{ code: 'ActionMissing' as const, tradeId: item.tradeId }]),
802:      change: dayChangeOf(ranked, marksToGo > 0, reviewDate, read.previousSessionDate !== undefined),
805:        actions: walked.filter((item) => !(item.tradeId in actions.actions) && !settlementTrades.has(item.tradeId)).length,
806:        expirations: settlement.filter((item) => !settledLater.has(item.tradeId)).length,
820:            return panel.done || settlementTrades.has(tradeId) ? [] : ['Action'];
837:  async function boundFrames(read: MarketDataReadSession, eligible: readonly EligibleTrade[], reviewDate: string, binding: ReviewBinding) {
845:  async function labelsOf(summary: BrowseRecord['summary']) {
856:  async function closeReasonOf(closeReasonId: string | undefined): Promise<{ id: string; label: string } | undefined> {
863:  async function boundDebts(tradeId: string, binding: ReviewBinding): Promise<DebtProjection[] | undefined> {
872:  async function closeReviewOutcomeOf(tradeId: string): Promise<ObligationOutcome | undefined> {
880:  async function reflectionsOf(debts: readonly DebtProjection[], analysis: TradeAnalysisRecord, closes: SessionCloses): Promise<OwedReflection[]> {
900:        ...(positionChange?.settlements && { settlements: positionChange.settlements }),
910:  async function assembleOwedCard(request: GetDailyTradeReviewRequest, read: MarketDataReadSession, eligible: readonly EligibleTrade[], reviewDate: string, cutoff: string): Promise<TradePass> {
935:    const replayed = state.kind === 'Derived' && analysis.positionChanges.length > 0 ? await assembleReplay(deps, analysis, state, read, { withJournal: false, actions: history }) : undefined;
956:  async function assembleTrade(request: GetDailyTradeReviewRequest): Promise<TradePass> {
961:    const read = await deps.marketData.openReadSession({ kind: 'Review', reviewDate });
972:    const valued = found.derivation.kind === 'Derived' && found.integrity.kind === 'Derived' ? await valueTrade(read, analysis, { factsAtClose: true }) : undefined;
979:    const settlement = settlementItems([{ valuation }]);
981:    const sessions = contract?.kind === 'Option' && !settlementDueOn(contract, reviewDate) ? read.sessionDatesBetween(dayAfter(reviewDate), contract.expiration) : undefined;
986:    const replayed = found.integrity.kind === 'Derived' && analysis.positionChanges.length > 0 ? await assembleReplay(deps, analysis, found.integrity, read, { withJournal: false, actions: history }) : undefined;
990:    const standing = expirationStandingOf(read, replay, valuation, settlement[0]?.instrument);
1006:    const progress = cardProgress({ resolved: rows.length - needed, needed }, { due, later: reflections.length - due }, saved !== undefined, settlement.length > 0 ? { settledLater: saved?.action === 'Settle Later' } : undefined);
1030:          settlement,
1078:  async function atOneRevision<R>(assemble: () => Promise<R | undefined>): Promise<R | { readonly kind: 'ChangedDuringAssembly' }> {
1105:  type Checked = { readonly kind: 'Checked'; readonly cutoff: string; readonly evidenceBinding: EvidenceBinding; readonly unresolved: readonly Instrument[]; readonly settlementDue: boolean; readonly planCall?: PlanCall } | Extract<SaveDailyReviewResult, { kind: 'ReviewChanged' | 'Rejected' }>;
1107:  async function checkBinding(binding: TradeSaveBinding, needsCall = false): Promise<Attempt<Checked>> {
1113:    const read = await deps.marketData.openReadSession({ kind: 'Review', reviewDate: binding.reviewDate });
1127:    const settlementDue = entry?.derivation.kind === 'Derived' && entry.derivation.contractStatuses.some(({ status }) => status !== 'Live');
1128:    const valued = needsCall && !stale && unresolved.size === 0 && entry && entry.derivation.kind === 'Derived' && entry.integrity.kind === 'Derived' ? await valueTrade(read, entry.analysis, { factsAtClose: true, skipDatedLine: true }) : undefined;
1137:          : { kind: 'Checked', cutoff: session.closeInstant, evidenceBinding: frames.evidenceBinding, unresolved: [...unresolved.values()], settlementDue, ...(call && { planCall: call }) },
1142:  async function saveTradeAction(request: SaveTradeActionRequest | SettleLaterRequest): Promise<SaveDailyReviewResult> {
1150:  async function attemptSave(request: SaveTradeActionRequest | SettleLaterRequest): Promise<SaveDailyReviewResult | { readonly kind: 'Retry' }> {
1156:    if (checked.settlementDue && request.kind === 'SaveTradeAction') return { kind: 'Rejected', issues: [{ code: 'ActionNotOwed' }] };
1157:    if (request.kind === 'SettleLater' && !checked.settlementDue) return { kind: 'Rejected', issues: [{ code: 'SettleLaterNotApplicable' }] };
1201:  async function readAfterSave(reviewDate: string, from?: string) {
1226:  function postSaveReview(reviewDate: string, from?: string): Promise<PostSaveReview> {
1246:  function postMarksReview(reviewDate: string): Promise<PostMarksReview> {
1276:  async function resolveReviewDebt(request: ResolveReviewDebtRequest): Promise<SaveDailyReviewResult> {
1302:  async function withSameReviewFixes(reviewDate: string, entries: readonly MarketDataPrepareEntry[]): Promise<readonly MarketDataPrepareEntry[]> {
1317:  async function saveReviewMarks(request: SaveReviewMarksRequest): Promise<SaveReviewMarksResult> {
1342:  function save(request: SaveTradeActionRequest | SettleLaterRequest | ResolveReviewDebtRequest): Promise<SaveDailyReviewResult>;
1343:  function save(request: SaveDailyReviewRequest): Promise<SaveReviewMarksResult>;
1344:  function save(request: SaveDailyReviewRequest): Promise<SaveReviewMarksResult> {
```
`grep -n -E 'meter' src/coordinators/daily-review/daily-review.ts src/coordinators/daily-review/types.ts`
```
src/coordinators/daily-review/types.ts:82:  // The meter's reading at the Review Date, with the session before as its earlier result (A260). Absent with the figures.
src/coordinators/daily-review/types.ts:83:  readonly meter?: MeterReading;
src/coordinators/daily-review/types.ts:391:  readonly datedLastClose?: { readonly tradingDate: string; readonly evaluation: TradeEvaluation; readonly meter?: MeterReading };
src/coordinators/daily-review/types.ts:603:      // Every walked Trade in attention order, with its revised band, reasons and meter reading.
src/coordinators/daily-review/daily-review.ts:20:import { attentionOf, byAttention, meterReadingOf, planExitFactsOf, unavailableFamilies, valueTrade, type TradeValuation } from '../valuation/index.ts';
src/coordinators/daily-review/daily-review.ts:116:  // The same Trade valued at the session before the Review Date, for the meter's earlier result (A260); absent when it cannot be.
src/coordinators/daily-review/daily-review.ts:385:  // The dated close's meter reading needs the evaluation's outcomes and standing, which every evaluation the module builds carries.
src/coordinators/daily-review/daily-review.ts:386:  const datedMeter = datedLine?.evaluation.outcomes && datedLine.evaluation.standing && meterReadingOf(datedLine.evaluation);
src/coordinators/daily-review/daily-review.ts:387:  return { ...(summary && { summary }), ...(frame && { frame }), evaluation, ...(datedLine && { datedLastClose: { ...datedLine, ...(datedMeter && { meter: datedMeter }) } }) };
src/coordinators/daily-review/daily-review.ts:725:        ...(valuation && { meter: meterReadingOf(valuation.evaluation, before), figures: { riskToStop: valuation.evaluation.ongoingRiskToStop, pnl: valuation.evaluation.currentMarkedPnl, rewardRiskNow: valuation.evaluation.rewardRiskNow }, pnl: { dollars: valuation.evaluation.currentMarkedPnl, planR: valuation.evaluation.currentMarkedPnlInPlanR, change: dayChangeOf([{ valuation, before }], false, reviewDate, read.previousSessionDate !== undefined) } }),
```
`grep -n -E 'historicalFrames|openReadSession|withoutStale|frames[:(]|series[:(]|settlementTime[:(]|gaps[:(]|interface MarketDataReadSession|getAll|meta' src/modules/market-data/market-data.ts | head -150`
```
202:// One completed session of a series: the effective Mark, or an explicit gap. Nothing is carried forward (A210).
239:      readonly frames: readonly MarkFrame[];
253:      readonly frames: readonly MarkFrame[];
309:      readonly frames: readonly MarkFrame[];
313:      readonly gaps: readonly HistoricalGaps[];
325:export interface MarketDataReadSession {
336:  frames(instruments: readonly string[]): Promise<readonly MarkFrame[]>;
337:  historicalFrames(date: string, instruments: readonly string[]): Promise<readonly MarkFrame[]>;
339:  gaps(instruments: readonly { readonly instrumentKey: string; readonly earliestExposure: string }[]): Promise<readonly HistoricalGaps[]>;
342:  series(instrumentKey: string, from: string, to: string): Promise<readonly SeriesPoint[]>;
344:  settlementTime(contract: OptionInstrument): Promise<SettlementTime>;
368:  // `withoutStale` reads each Instrument's date alone, with no earlier-Mark lookup for one missing on it: a Missing frame has no Stale context.
369:  openReadSession(context: FrameContext, options?: { readonly withoutStale?: boolean }): Promise<MarketDataReadSession>;
550:    const { value, binding } = await deps.persistence.readSnapshot(['providerConfig'], (tx) => tx.getAll('providerConfig'));
564:        checks: [{ name: `providerConfig@${contentRevision}`, store: 'meta', key: 'content', verify: (current) => current?.['contentRevision'] === contentRevision }],
640:  async function historicalGaps(tx: ReadTransaction, instruments: RecoverRequest['instruments'], reviewDate: string): Promise<{ gaps: HistoricalGaps[]; points: SeriesPoint[][]; diagnostics: RecoverDiagnostic[] }> {
655:            const stored = relevant.length === 0 ? [] : await tx.getAllFromIndex('observations', 'byInstrumentDate', IDBKeyRange.bound([instrumentKey, relevant[0]!.date], [instrumentKey, relevant[relevant.length - 1]!.date]));
659:            const gaps: HistoricalGaps = {
674:            // The same read, as a series: every relevant session, an Available one with its effective Mark (A210).
681:      gaps: value.map((v) => v.gaps),
694:      configuration: (await tx.getAll('providerConfig')) as unknown as ProviderConfigRevision[],
780:  async function fetchFromProvider(adapter: ProviderAdapterModule, gaps: readonly HistoricalGaps[], frames: readonly MarkFrame[], request: RecoverRequest, day: Session) {
899:    return tx.getAllInRange('observations', IDBKeyRange.bound([date], [date, []]));
903:  async function instrumentEvidence(tx: ReadTransaction, date: string, onDate: Awaited<ReturnType<typeof observationsOn>>, instrumentKey: string, withoutStale = false) {
905:    return evidenceOf(date, instrumentKey, record, record?.effectiveMarkId || withoutStale ? undefined : await staleSourceOf(tx, deps.sessionPolicy, { instrumentKey, tradingDate: date }));
953:    frames: instruments.map((instrumentKey, i) => ({
1110:        const session = await marketData.openReadSession(query.context);
1111:        return { kind: 'Series', instrumentKey: query.instrumentKey, points: await session.series(query.instrumentKey, query.from, query.to) };
1117:    openReadSession(context, options) {
1126:        return { tradingDate, ...(context.kind === 'Current' && { exchangeDate: tradingDate }), covered: false, frames: () => Promise.resolve([]), historicalFrames: () => Promise.resolve([]), gaps: () => Promise.resolve([]), series: () => Promise.resolve([]), settlementTime: (contract) => Promise.resolve(calendarSettlementTime(contract)), sessionDatesBetween: calendarSessionDates, binding: () => ({ evidenceBinding: [], snapshotIds: {} }) };
1151:        const staleNeeded = !options?.withoutStale && known !== undefined && keys.some((key) => !recordOf(known, key)?.effectiveMarkId);
1159:          const evidence = onDate ? await Promise.all(keys.map((key) => instrumentEvidence(tx, date, onDate, key, options?.withoutStale))) : [];
1252:        frames: (instruments) => framesAt(context, day, instruments),
1266:        settlementTime: (contract) => Promise.resolve(calendarSettlementTime(contract)),
1268:        async series(instrumentKey, from, to) {
1283:        gaps(instruments) {
1295:                const gaps: Scanned = none ? { instrumentKey, missing: [], acknowledged: [], revisions: {}, acknowledgments: {}, closes: {}, points: [] } : await scanOf(instrumentKey, earliestExposure);
1313:        historicalFrames(date, instruments) {
1432:        frames: queried.frames,
1435:        gaps: read.historical.gaps,
```
`rg -n 'readSnapshot\(|readSnapshot:|async readSnapshot|function readSnapshot' src -g '!*.test.ts' -l`
```
src/modules/reference-catalog/catalog.ts
src/persistence/persistence.ts
src/modules/journal/journal.ts
src/coordinators/trade-workflows/record-position-change.ts
src/modules/market-data/market-data.ts
src/coordinators/trade-workflows/trade-workflows.ts
src/coordinators/trade-views/trade-views.ts
src/modules/trade-record/trade-record.ts
src/coordinators/daily-review/daily-review.ts
src/coordinators/workspace/workspace.ts
```
`rg -n "export function attentionOf|export const attentionOf|export function byAttention|export const byAttention" src/coordinators/valuation/attention.ts`
```
139:export function attentionOf(...)
175:export function byAttention(...)
```
`rg --files src/ui | rg "today.props|pnl.props|conditions.props"`
```
src/ui/cockpit/drawers/today.props.test.ts
src/ui/cockpit/drawers/today.props.ts
src/ui/cockpit/rail/conditions.props.ts
src/ui/cockpit/rail/conditions.props.test.ts
src/ui/cockpit/rail/pnl.props.test.tsx
src/ui/cockpit/rail/pnl.props.ts
```

### A.5 Order searches (section 5)
`rg -n -i "A347|attention order|In the Review.s order|keep.*order|order.*provisional|provisional.*order" src tests e2e -g '*.test.*' -g '*.spec.*'`: hits are `tests/integration/d95/open-order.test.ts:34`, `e2e/d5r/review.spec.ts:26`, `e2e/d5r/sliders.spec.ts:34`, `src/app/bench-generator.test.ts:571`, `src/coordinators/valuation/option-attention.test.ts:146`, `e2e/d4/review.spec.ts:6,26`, `src/coordinators/trade-views/provisional.test.ts:16,222`, `e2e/d9/open-list.spec.ts:7,8,22,35,38`, `src/ui/screens/PositionChangeForm.test.tsx:1206`, `src/ui/screens/TradeListLatestPrices.test.tsx:12`, `src/coordinators/daily-review/daily-review.test.ts:196`, `src/ui/screens/ReviewCardMeter.test.tsx:183`, `src/ui/screens/held-review.test.ts:87,306`, `src/ui/screens/ReviewCard.test.tsx:1476`, `src/ui/screens/trade-detail/Plan.test.tsx:123`, `src/ui/screens/ReviewCards.test.tsx:22,261,497`, `src/ui/screens/TradeList.test.tsx:891,930`, `src/coordinators/daily-review/order.test.ts:213`. Only `provisional.test.ts:222` involves Provisional Prices.
`rg -n -i "order|rows|underlying\)|nth\(|first\(\)|A347" tests/integration/d11/provisional.test.ts e2e/d11/provisional.spec.ts`: `d11/provisional.test.ts:53,54,127,170,234,235,236` and `e2e/d11/provisional.spec.ts:46,67,86,214,215`; none asserts row order.
`rg -n "A347|attention order|keep.*order" plan/D11-pricing-provider.md evidence/D11 -g '*.md'`: `plan/D11-pricing-provider.md:5,108,484`, `evidence/D11/bench-run.md:46`, `evidence/D11/tdd-log/T11.25.md:14,22`.
