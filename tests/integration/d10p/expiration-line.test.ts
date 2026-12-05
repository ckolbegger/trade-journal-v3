// T10P.5: Detail's expiration line, and the Plan confirmation's, come from derive's next expiration by lifecycle (design record 3.4). The days left
// are counted in the coordinator from the View Moment. Through the real facade on fake-indexeddb.
import { describe, expect, it } from 'vitest';
import {
  closeReasonId, closeReviewDisposition, confirmOption, detailOf, FRIDAY_1600, FRIDAY_1700, OC_PC1, OC_PC2, OC_X1, onboardedAt, OS_S1, recordExpiration, recordOption, THURSDAY_1700,
} from '../d7/support.ts';

describe('the expiration line from the next expiration (design 3.4)', () => {
  it('should give a Planned O-C Detail and its confirmation result the line Expires Fri Nov 20 with its days from the View Moment, from the next expiration', async () => {
    const { app } = await onboardedAt(THURSDAY_1700);
    const confirmed = await confirmOption(app, 'O-C');

    const detail = await detailOf(app, confirmed.receipt.tradeId);

    expect(detail.holdings.kind === 'Derived' && detail.holdings.nextExpiration?.date).toBe('2026-11-20');
    expect('expirationLine' in detail && detail.expirationLine).toEqual({ status: 'Expires', date: '2026-11-20', days: 1 });
    expect(confirmed.postCommit.expirationLine).toEqual({ status: 'Expires', date: '2026-11-20', days: 1 });
  });

  it('should give an Open O-C Detail the line from the contracts held now, and none while its Settlement Due panel shows', async () => {
    const thursday = await onboardedAt(THURSDAY_1700);
    const held = (await confirmOption(thursday.app, 'O-C')).receipt.tradeId;
    await recordOption(thursday.app, held, 'Buy', OC_PC1);

    const open = await detailOf(thursday.app, held);

    if (!('positions' in open)) throw new Error('expected an Open Detail');
    expect(open.holdings.kind === 'Derived' && open.holdings.nextExpiration?.date).toBe('2026-11-20');
    expect(open.expirationLine).toEqual({ status: 'Expires', date: '2026-11-20', days: 1 });

    const friday = await onboardedAt(FRIDAY_1700);
    const due = (await confirmOption(friday.app, 'O-S')).receipt.tradeId;
    await recordOption(friday.app, due, 'Sell', OS_S1);

    const settling = await detailOf(friday.app, due);

    if (!('positions' in settling)) throw new Error('expected an Open Detail');
    expect(settling.settlement).toHaveLength(1);
    expect(settling.holdings.kind === 'Derived' && settling.holdings.nextExpiration?.date).toBe('2026-11-20');
    expect('expirationLine' in settling).toBe(false);
  });

  it('should give a Trade closed by an Expiration the Expired line with its date, and a Trade closed only by Executions none', async () => {
    const friday = await onboardedAt(FRIDAY_1700);
    const expired = (await confirmOption(friday.app, 'O-C')).receipt.tradeId;
    await recordOption(friday.app, expired, 'Buy', OC_PC1);
    await recordOption(friday.app, expired, 'Buy', OC_PC2);
    await recordOption(friday.app, expired, 'Sell', OC_X1);
    await recordExpiration(friday.app, expired, '1', FRIDAY_1600);

    const byExpiration = await detailOf(friday.app, expired);

    if (!('terminalDisposition' in byExpiration)) throw new Error('expected a Closed Detail');
    expect(byExpiration.expirationLine).toEqual({ status: 'Expired', date: '2026-11-20' });

    const thursday = await onboardedAt(THURSDAY_1700);
    const sold = (await confirmOption(thursday.app, 'O-C')).receipt.tradeId;
    await recordOption(thursday.app, sold, 'Buy', OC_PC1);
    await recordOption(thursday.app, sold, 'Sell', OC_X1, { closeReasonId: await closeReasonId(thursday.app, 'Target Reached'), closeReview: await closeReviewDisposition(thursday.app, 'Complete') });

    const byExecutions = await detailOf(thursday.app, sold);

    if (!('terminalDisposition' in byExecutions)) throw new Error('expected a Closed Detail');
    expect(byExecutions.terminalDisposition).toEqual(expect.objectContaining({ kind: 'Value' }));
    expect(byExecutions.holdings.kind === 'Derived' && byExecutions.holdings.nextExpiration).toBeUndefined();
    expect('expirationLine' in byExecutions).toBe(false);
  });
});
