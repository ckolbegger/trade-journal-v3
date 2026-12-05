// T10P.2: every view carries derive's answer, in one object (design record 3.6): the Planned Legs and the Instrument Positions linked
// to them, as derive gives them at the session's date. The Cash-Secured Put O-S goes through its three lifecycles on Friday 2026-11-20
// after the close, its expiration date, so its contract is DueToday while it is held.
import { describe, expect, it } from 'vitest';
import {
  complete, confirmOption, confirmReference, currentDatabase, dec, detailOf, device, FRIDAY_1600, FRIDAY_1700, launch, listed, MNO_PUT, onboarded, onboardedAt, OS_S1, PC1, rawUpdate, record, recordExpiration, recordOption,
} from '../d7/support.ts';

type Fact = { factId: string; kind: string; versions: { value: Record<string, unknown> }[] };

describe('I10P.2 the views carry the answer derive gives', () => {
  it('should give a Planned, an Open and a Closed Detail, and each list item, the answer derive gives at the session date', async () => {
    const { app } = await onboardedAt(FRIDAY_1700);
    const confirmed = await confirmOption(app, 'O-S');
    const { tradeId } = confirmed.receipt;

    const planned = await detailOf(app, tradeId);
    const plannedLeg = planned.holdings.plannedLegs[0]!;
    const legTerms = (fulfillment: string) => ({
      plannedLegId: plannedLeg.plannedLegId,
      role: { side: 'Short', instrument: 'Put' },
      instrument: MNO_PUT,
      side: 'Short',
      plannedQuantity: dec('2'),
      intendedEntry: dec('1.20'),
      fulfillment,
    });
    const underlying = { instrument: { kind: 'Stock', symbol: 'MNO' }, standing: 'UnderlyingOnly', servesPlannedLegs: [] };
    const expiring = { date: '2026-11-20', status: 'DueToday', contracts: [MNO_PUT] };
    // T10P.4: the Trade Summary joins the answer; O-S sells 2 contracts, so it is Short 2 at each lifecycle.
    const summary = { kind: 'Option', direction: 'Short', contracts: dec('2'), expiration: MNO_PUT.expiration, strike: MNO_PUT.strike, right: MNO_PUT.right };
    const answers = { summary, holdsStock: false, holdsOption: true };
    expect(planned.holdings).toEqual({ kind: 'Derived', plannedLegs: [legTerms('Unfilled')], positions: [], watched: [], nextExpiration: expiring, ...answers, executionEffects: {} });
    // The Planned and Closed lists and the confirm save result derive without a valuation date, so their nearest expiration has no status.
    const dateless = { ...expiring, status: undefined };
    expect((await listed(app, 'Planned'))[0]!.holdings).toEqual({ ...planned.holdings, nextExpiration: dateless });
    // The save result hands the same answer to the Detail it builds, so presenting it needs no read.
    expect(confirmed.postCommit.holdings).toEqual({ ...planned.holdings, nextExpiration: dateless });

    const sold = await recordOption(app, tradeId, 'Sell', OS_S1);
    expect(sold.postCommit.trade.plan.legs[0]!.factId).toBe(plannedLeg.plannedLegId);
    // T10P.7: the sale opens the short put, by Lot matching.
    const opens = { executionEffects: { [sold.postCommit.trade.positionChanges[0]!.executions[0]!.factId]: 'Opens' } };
    // The contract expires on the session's date, so it is due today and still held.
    const heldPut = (quantity: string, status: object) => ({
      instrument: MNO_PUT,
      quantity: dec(quantity),
      openLots: expect.any(Array) as unknown,
      servesPlannedLegs: [plannedLeg.plannedLegId],
      expiration: '2026-11-20',
      ...status,
    });
    const open = await detailOf(app, tradeId);
    expect(open.holdings).toEqual({ kind: 'Derived', plannedLegs: [legTerms('FilledAsPlanned')], positions: [heldPut('-2', { contractStatus: 'DueToday' })],
      watched: [{ instrument: MNO_PUT, standing: 'Held', servesPlannedLegs: [plannedLeg.plannedLegId] }, underlying],
      nextExpiration: expiring,
      ...answers,
      ...opens,
    });
    expect((await listed(app, 'Open'))[0]!.holdings).toEqual(open.holdings);

    await recordExpiration(app, tradeId, '2', FRIDAY_1600);
    const closed = await detailOf(app, tradeId);
    // Nothing is held, so the contract has no status.
    expect(closed.holdings).toEqual({
      kind: 'Derived',
      plannedLegs: [legTerms('FilledAsPlanned')],
      positions: [{ instrument: MNO_PUT, quantity: dec('0'), openLots: [], servesPlannedLegs: [plannedLeg.plannedLegId], expiration: '2026-11-20' }],
      watched: [{ instrument: MNO_PUT, standing: 'Held', servesPlannedLegs: [plannedLeg.plannedLegId] }, underlying],
      nextExpiration: expiring,
      ...answers,
      ...opens,
    });
    expect((await listed(app, 'Closed'))[0]!.holdings).toEqual({ ...closed.holdings, nextExpiration: dateless });
  }, 60_000);

  it('should give an incoherent Detail and row the Planned Legs from IncoherentFacts', async () => {
    const d = await device();
    const first = await onboarded(d);
    const tradeId = await confirmReference(first);
    const opened = await record(first, tradeId, PC1, await complete(first));
    const execution = opened.postCommit.trade.positionChanges[0]!.executions[0]!.factId;
    const leg = opened.postCommit.trade.plan.legs[0]!;
    first.persistence.close();
    // The integrity fixture writer points the Execution at an unknown Planned Leg while no application is open.
    await rawUpdate(d.factory, await currentDatabase(d.factory), 'trades', tradeId, (trade) => ({
      ...trade,
      facts: (trade['facts'] as Fact[]).map((fact) =>
        fact.factId === execution ? { ...fact, versions: fact.versions.map((v) => ({ ...v, value: { ...v.value, intent: { kind: 'ServesPlannedLeg', plannedLegId: 'leg-unknown' } } })) } : fact,
      ),
    }));
    const app = await launch(d);

    const answer = {
      kind: 'IncoherentFacts',
      plannedLegs: [
        {
          plannedLegId: leg.factId,
          role: { side: 'Long', instrument: 'Stock' },
          instrument: { kind: 'Stock', symbol: 'XYZ' },
          side: 'Long',
          plannedQuantity: dec('100'),
          intendedEntry: dec('50.00'),
        },
      ],
    };
    expect((await detailOf(app, tradeId)).holdings).toEqual(answer);
    expect((await listed(app, 'Open'))[0]!.holdings).toEqual(answer);
  }, 60_000);
});
