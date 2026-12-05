// I10P.22 the held expiration reading's reads (P194, AC-PERF-001): the Open list and the Review open read one more date of Marks for each distinct expiration
// session that is not the session before, and nothing per Trade; the first session after expiration, getTrade, getTradeDetail and replayTrade read nothing more.
// Long Calls on XYZ expiring Fri 2026-11-20 and Fri 2026-11-13, held and unsettled, read through the real facade on fake-indexeddb wrapped in the request counter.
import { describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { countRequests, type CountedRequest } from '../../support/request-counter.ts';
import { confirmOption, MONDAY_NEXT_1700, OC_PC1, onboardedAt, optionPlanCommand, recordOption, XYZ_CALL, type Fill } from '../d7/support.ts';

const TUESDAY_NEXT_1700 = '2026-11-24T22:00:00Z';
const EARLY_EXPIRATION = '2026-11-13';
const EARLY_PLAN = '2026-11-02T14:00:00Z';
const EARLY_FILL: Fill = { quantity: '1', price: '1.00', economicTime: '2026-11-03T15:00:00Z', fee: '0.65' };

// A Long Call on XYZ expiring Friday 2026-11-20, one contract held.
async function fridayCall(app: Application): Promise<string> {
  const tradeId = (await confirmOption(app, 'O-C')).receipt.tradeId;
  await recordOption(app, tradeId, 'Buy', OC_PC1);
  return tradeId;
}

// A Long Call on XYZ expiring Friday 2026-11-13, one contract held.
async function earlyCall(app: Application): Promise<string> {
  const base = await optionPlanCommand(app, 'O-C', EARLY_PLAN);
  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration: EARLY_EXPIRATION } }] } });
  if (confirmed.kind !== 'Confirmed') throw new Error(`confirmPlan: ${JSON.stringify(confirmed)}`);
  await recordOption(app, confirmed.receipt.tradeId, 'Buy', EARLY_FILL);
  return confirmed.receipt.tradeId;
}

const tallyOf = (requests: readonly CountedRequest[]) => {
  const tally: Record<string, number> = {};
  for (const r of requests) tally[`${r.store}.${r.method}`] = (tally[`${r.store}.${r.method}`] ?? 0) + 1;
  return tally;
};

// The Open list and the Review open at `now`, with `friday` Trades expiring 2026-11-20 and `early` expiring 2026-11-13, all held and unsettled.
async function screens(now: string, friday: number, early: number) {
  const { app } = await onboardedAt(now);
  const ids: string[] = [];
  for (let n = 0; n < friday + early; n++) ids.push(await (n < friday ? fridayCall(app) : earlyCall(app)));
  const open = await countRequests(() => app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' }));
  if (open.result.kind !== 'Ready') throw new Error(`browseTrades: ${open.result.kind}`);
  const review = await countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: now }));
  if (review.result.kind !== 'Ready') throw new Error(`open: ${review.result.kind}`);
  return { app, ids, review, open, binding: review.result.binding };
}

describe("I10P.22 the held reading's reads (P194)", () => {
  it('should read one more date of Marks per distinct expiration-session date on the Open list and in the Review open, and none per row, when the session before is not the expiration session', { timeout: 120_000 }, async () => {
    const twoTrades = await screens(TUESDAY_NEXT_1700, 2, 0);
    const fourTrades = await screens(TUESDAY_NEXT_1700, 4, 0);
    const twoDates = await screens(TUESDAY_NEXT_1700, 2, 2);
    for (const screen of ['open', 'review'] as const) {
      // Nothing per Trade: twice the Trades on the one date issue the same requests.
      expect(fourTrades[screen].requests, screen).toEqual(twoTrades[screen].requests);
      // One more date of Marks for the second expiration session: its read session's meta.get and its date-wide observations.getAll.
      const [one, two] = [tallyOf(twoTrades[screen].requests), tallyOf(twoDates[screen].requests)];
      expect(two, screen).toEqual({ ...one, 'meta.get': one['meta.get']! + 1, 'observations.getAll': one['observations.getAll']! + 1 });
    }
  });

  it('should read nothing more on the first session after expiration, in getTrade, in getTradeDetail or in replayTrade', { timeout: 120_000 }, async () => {
    // Monday 11-23: the session before is the expiration session (Fri 11-20), whatever the number of Trades.
    const monday = await screens(MONDAY_NEXT_1700, 2, 0);
    expect(tallyOf(monday.open.requests)).toEqual({ 'catalog.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 10, 'observations.getAll': 1, 'trades.getAll': 1 });
    // The Review's open is d7/query-count's pinned list for two Trades expiring on the one date.
    expect(tallyOf(monday.review.requests)).toEqual({ 'meta.get': 14, 'trades.getAll': 2, 'observations.getAll': 2, 'journalDebts.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalObligations.getAll': 1, 'journalTypes.getAll': 1 });
    // Tuesday 11-24: Detail and the Replay hold the expiration session's reading from the Replay already read, and getTrade builds no card meter.
    const tuesday = await screens(TUESDAY_NEXT_1700, 2, 0);
    const tradeId = tuesday.ids[0]!;
    const detail = await countRequests(() => tuesday.app.TradeViewsAndReporting.getTradeDetail({ tradeId }));
    const shown = detail.result;
    if (shown.kind !== 'Ready') throw new Error(`getTradeDetail: ${shown.kind}`);
    const replayed = await countRequests(() => tuesday.app.TradeViewsAndReporting.replayTrade({ tradeId, binding: shown.binding }));
    if (replayed.result.kind !== 'Ready') throw new Error(`replayTrade: ${replayed.result.kind}`);
    const card = await countRequests(() => tuesday.app.DailyReview.getTrade({ reviewDate: '2026-11-24', tradeId, binding: tuesday.binding }));
    expect(card.result.kind).toBe('Ready');
    expect(tallyOf(detail.requests)).toEqual({ 'catalog.getAll': 1, 'journalDebts.getAll': 1, 'journalDeclines.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 11, 'observations.getAll': 2, 'observations.openCursor': 1, 'trades.get': 2 });
    expect(tallyOf(replayed.requests)).toEqual({ 'journalDebts.getAll': 1, 'journalDeclines.getAll': 1, 'journalDefinitions.getAll': 1, 'journalEntries.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 8, 'observations.getAll': 3, 'observations.openCursor': 2, 'trades.get': 1 });
    expect(tallyOf(card.requests)).toEqual({ 'catalog.getAll': 1, 'journalDebts.getAll': 1, 'journalDefinitions.getAll': 2, 'journalEntries.getAll': 1, 'journalObligations.getAll': 1, 'journalTypes.getAll': 1, 'meta.get': 17, 'observations.getAll': 4, 'observations.openCursor': 2, 'trades.getAll': 2 });
  });
});
