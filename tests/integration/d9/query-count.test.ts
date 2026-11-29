// I9.6 Query counts (AC-PERF-001, cumulative): R-BREN-U open at Mon 11-16 17:00 with Marks through that day. The store requests of
// replayTrade, DailyReview.getTrade and DailyReview.open, counted with the real facade on fake-indexeddb wrapped in the disclosed
// request counter, each read on a fresh launch so no read warms another.
import { describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { R_BREN_U, R_CORV_D, R_DALE_D } from '../../../src/domain/trade-analysis/option-trade.ts';
import { R_AXIO_U } from '../../../src/domain/trade-analysis/reference-trade.ts';
import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
import { restart } from '../d7s/support.ts';
import { MON_1116_1700, seriesApp, seriesBook } from './support.ts';

type Tally = Record<string, number>;
const tallyOf = (requests: readonly CountedRequest[]): Tally => {
  const tally: Tally = {};
  for (const r of requests) tally[`${r.store}.${r.method}`] = (tally[`${r.store}.${r.method}`] ?? 0) + 1;
  return tally;
};
const observations = (requests: readonly CountedRequest[]) => requests.filter((r) => r.store === 'observations');

const DATE_WIDE = { on: 'store', store: 'observations', method: 'getAll' };
const SERIES = { on: 'index', store: 'observations', index: 'byInstrumentDate', method: 'getAll' };

// D8P's recorded count of replayTrade for a Trade of two Instruments (tests/integration/d8p/replay-query-count.test.ts): D9 adds no request.
const REPLAY = { 'journalDebts.getAll': 1, 'journalDeclines.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 8, 'observations.getAll': 3, 'trades.get': 1 };

// The Review's open for a Workspace holding the one Trade: no Journal narrative and no series read of the replay.
// D11 T11.13 (R1): the open reads the provider configuration once, in a snapshot of its own (providerConfig.getAll and that snapshot's meta.get), before it recovers or skips recovery.
const OPEN = { 'journalDebts.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalObligations.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 15, 'observations.getAll': 4, 'providerConfig.getAll': 1, 'trades.getAll': 2 };
// getTrade's card of that Trade: its own reads, with 'observations.getAll' 3 being the date-wide read plus one series read per Instrument
// of the Trade (the Underlying and the call), the replay's only addition; no Journal narrative read.
const CARD = { 'catalog.getAll': 1, 'journalDebts.getAll': 1, 'journalDefinitions.getAll': 2, 'journalEntries.getAll': 1, 'journalObligations.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 17, 'observations.getAll': 3, 'trades.getAll': 2 };

describe('I9.6 Query counts (AC-PERF-001, cumulative)', () => {
  it('I9.6 should keep replayTrade at D8R requests, add one series read per Instrument to getTrade and leave open unchanged', { timeout: 120_000 }, async () => {
    const { d, app, tradeId } = await seriesApp(R_BREN_U, 'strategy.long-call', MON_1116_1700, { marksThrough: 10 });
    const fresh = async (current: Application) => restart(current, d);

    // replayTrade, with the binding of a Detail read on its own launch.
    const detailApp = await fresh(app);
    const detail = await detailApp.TradeViewsAndReporting.getTradeDetail({ tradeId });
    if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
    const replayApp = await fresh(detailApp);
    const replay = await countRequests(() => replayApp.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding }));
    if (replay.result.kind !== 'Ready') throw new Error(`replayTrade: ${replay.result.kind}`);
    expect(tallyOf(replay.requests)).toEqual(REPLAY);
    expect(observations(replay.requests)).toEqual([DATE_WIDE, SERIES, SERIES]);

    // open: no series read, and nothing for the card's replay.
    const openApp = await fresh(replayApp);
    const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 }));
    if (open.result.kind !== 'Ready') throw new Error(`open: ${open.result.kind}`);
    expect(tallyOf(open.requests)).toEqual(OPEN);
    // Its reads of observations are D6's, Monday's date-wide read and the recovery's gap scan of each of the Trade's Instruments, and one more
    // date's: the session before's date-wide read, for the meter's earlier result (T9.31, P133).
    expect(observations(open.requests)).toEqual([DATE_WIDE, DATE_WIDE, SERIES, SERIES]);

    // getTrade: the same requests as before the replay, plus one series read per Instrument (the Underlying and the call), and no
    // Journal narrative read for it: the card's replay places no Journal items. The one journalEntries read is the Trade's earlier Actions (P168, R2).
    const cardApp = await fresh(openApp);
    const opened = await cardApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MON_1116_1700 });
    if (opened.kind !== 'Ready') throw new Error(`open: ${opened.kind}`);
    const card = await countRequests(() => cardApp.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId, binding: opened.binding }));
    if (card.result.kind !== 'Ready') throw new Error(`getTrade: ${card.result.kind}`);
    expect(card.result.trade.replay).toBeTruthy();
    expect(observations(card.requests).filter((r) => r.on === 'index' && r.index === 'byInstrumentDate' && r.method === 'getAll')).toEqual([SERIES, SERIES]);
    expect(tallyOf(card.requests)).toEqual(CARD);
    expect(card.requests.filter((r) => r.store === 'journalEntries' || r.store === 'journalDeclines')).toEqual([{ on: 'index', store: 'journalEntries', index: 'byAnchorTrade', method: 'getAll' }]);
  });
});

// I9.11 Query counts with the meter (AC-PERF-001): the four test Trades open at Fri 11-13, against the first two of them. The Review Date's
// date-wide read and the session before's are the only date reads, whatever the number of Trades.
const FRI_1113_1700 = '2026-11-13T22:00:00Z';
const BOOK = [
  [R_BREN_U, 'strategy.long-call', { marksThrough: 9 }],
  [R_DALE_D, 'strategy.cash-secured-put', { marksThrough: 9 }],
  [R_CORV_D, 'strategy.long-put', { marksThrough: 9 }],
  [R_AXIO_U, 'strategy.long-stock', { marksThrough: 9 }],
] as const;
const withoutObservations = (tally: Tally): Tally => Object.fromEntries(Object.entries(tally).filter(([key]) => !key.startsWith('observations.')));

async function countedReads(trades: number) {
  const { d, app } = await seriesBook(FRI_1113_1700, BOOK.slice(0, trades));
  const browse = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
  if (browse.result.kind !== 'Ready') throw new Error(`browseTrades: ${browse.result.kind}`);
  const openApp = await restart(app, d);
  const open = await countRequests(() => openApp.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: FRI_1113_1700 }));
  if (open.result.kind !== 'Ready') throw new Error(`open: ${open.result.kind}`);
  return { browse: browse.requests, open: open.requests };
}

describe('I9.11 Query counts with the meter (AC-PERF-001)', () => {
  it('I9.11 should read one more date of observations for browseTrades and open and nothing per Trade', { timeout: 180_000 }, async () => {
    const two = await countedReads(2);
    const four = await countedReads(4);

    // browseTrades: the Expected Mark Date's date-wide read and the session before's, and no other read of observations; the same
    // requests for four Trades as for two.
    expect(observations(four.browse)).toEqual([DATE_WIDE, DATE_WIDE]);
    expect(tallyOf(four.browse)).toEqual(tallyOf(two.browse));
    // open: the same two date-wide reads, then D6's gap scan, one series read per Instrument (four for two Trades, seven for four).
    expect(observations(two.open).filter((r) => r.on === 'store')).toEqual([DATE_WIDE, DATE_WIDE]);
    expect(observations(four.open).filter((r) => r.on === 'store')).toEqual([DATE_WIDE, DATE_WIDE]);
    expect(observations(two.open).filter((r) => r.on === 'index')).toEqual([SERIES, SERIES, SERIES, SERIES]);
    expect(observations(four.open).filter((r) => r.on === 'index')).toEqual(Array(7).fill(SERIES));
    // Every other request is the same however many Trades there are.
    expect(withoutObservations(tallyOf(four.open))).toEqual(withoutObservations(tallyOf(two.open)));
  });
});
