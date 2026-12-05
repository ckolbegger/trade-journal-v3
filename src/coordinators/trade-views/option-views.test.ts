import { describe, expect, it } from 'vitest';
import { instrumentKey } from '../../domain/instrument/index.ts';
import { fixedClock } from '../../domain/time/index.ts';
import { Rational } from '../../domain/values/index.ts';
import { D6_JOURNAL_MANIFEST, type ReflectionDisposition } from '../../modules/journal/index.ts';
import type { MarketData, MarketDataReadSession } from '../../modules/market-data/index.ts';
import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
import { reviewStack } from '../../../tests/support/review-fixture.ts';
import type { ConfirmPlanCommand, ExpirationMember, PositionChangeMember } from '../trade-workflows/index.ts';
import { createTradeViews, type ClosedTradeDetail, type ClosedTradeItem, type OpenTradeDetail, type PlannedTradeDetail, type ReadViewResult, type TradeDetailView } from './index.ts';

// D7 section 4: O-S (Cash-Secured Put on MNO) and O-C (Long Call on XYZ). Every contract expires Friday
// 2026-11-20; New York is on standard time from 11-01, so 16:00 is 21:00Z and 17:00 is 22:00Z.
const THURSDAY_1700 = '2026-11-19T22:00:00Z';
const FRIDAY_1600 = '2026-11-20T21:00:00Z';
const FRIDAY_1700 = '2026-11-20T22:00:00Z';
const MONDAY_NOV_23_1700 = '2026-11-23T22:00:00Z';
const TUESDAY_NOV_24_1700 = '2026-11-24T22:00:00Z';
const MONDAY_PLAN ='2026-10-12T13:00:00Z';
const MONDAY_10 = '2026-10-12T14:00:00Z';
const MONDAY_11 = '2026-10-12T15:00:00Z';
const TUESDAY_10 = '2026-10-13T14:00:00Z';

const XYZ_CALL = { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } as const;
const MNO_PUT = { kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-11-20', right: 'Put', strike: '45', multiplier: 100 } as const;
type Contract = typeof XYZ_CALL | typeof MNO_PUT;

const money = (text: string) => {
  const [whole, cents = ''] = text.split('.');
  return Rational.of(BigInt(`${whole}${cents.padEnd(2, '0')}`), 100n);
};

// The Market Data whose read sessions answer as the real ones do, except for the methods `wrap` replaces (decision 103).
const withSession = <M extends { openReadSession(context: Parameters<MarketData['openReadSession']>[0]): Promise<MarketDataReadSession> }>(marketData: M, wrap: (session: MarketDataReadSession) => Partial<MarketDataReadSession>): M => ({
  ...marketData,
  openReadSession: async (context: Parameters<MarketData['openReadSession']>[0]) => {
    const session = await marketData.openReadSession(context);
    return { ...session, ...wrap(session) };
  },
});

async function optionStack(now: string) {
  const stack = await reviewStack(now);
  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
  await stack.journal.seedDefaults(D6_JOURNAL_MANIFEST);
  const strategies = await stack.catalog.query({ family: 'Strategy' });
  if (strategies.kind !== 'Page') throw new Error('no strategies');
  // Looked up by product key, never by position in the list.
  const strategyOf = (productKey: string): StrategyRecord => {
    const found = strategies.items.find((s): s is StrategyRecord => s.kind === 'Strategy' && s.productKey === productKey);
    if (!found) throw new Error(`no ${productKey}`);
    return found;
  };
  const planReflection = {
    definitionId: stack.definition.id,
    answers: { 'prompt.plan-reflection.thesis': { kind: 'Text', text: 'The setup is worth the risk.' }, 'prompt.plan-reflection.invalidation': { kind: 'Text', text: 'A close beyond the stop.' } },
  } as const;

  const confirm = async (productKey: string, plan: ConfirmPlanCommand['plan']) => {
    const strategy = strategyOf(productKey);
    const confirmed = await stack.tradeWorkflows.confirmPlan({ accountId: stack.account.id, accountRevision: stack.account.recordRevision, strategyId: strategy.id, strategyRevision: strategy.recordRevision, economicTime: MONDAY_PLAN, plan, reflection: planReflection });
    if (confirmed.kind !== 'Confirmed') throw new Error(`expected Confirmed, got ${confirmed.kind}`);
    return confirmed.postCommit.trade.tradeId;
  };
  const record = async (tradeId: string, members: (legId: string) => PositionChangeMember[] | ExpirationMember[], closeReviewDisposition?: ReflectionDisposition) => {
    const current = await stack.tradeRecord.getRecord({ tradeId, projection: 'AnalysisInput' });
    if (current.kind !== 'Found') throw new Error('no Trade');
    const leg = (current.projection as unknown as { plan: { legs: { factId: string; side: string }[] } }).plan.legs[0]!;
    const legMembers = members(leg.factId);
    // A sale (a Sell of a long leg, a Buy of a short one) carries a fixed Plan Departure Reason (D9.5 A312).
    const sale = legMembers.some((m) => m.kind === 'Execution' && m.action === (leg.side === 'Short' ? 'Buy' : 'Sell'));
    const result = await stack.tradeWorkflows.recordPositionChange({
      originTradeId: tradeId,
      trades: [{ tradeId, expectedFactRevision: current.factRevision }],
      members: legMembers,
      reflection: sale ? stack.saleReflection : stack.reflection,
      ...(closeReviewDisposition && { closeReview: closeReviewDisposition }),
    });
    if (result.kind !== 'Recorded') throw new Error(`expected Recorded, got ${JSON.stringify(result)}`);
  };
  const fill = (tradeId: string, instrument: Contract, action: 'Buy' | 'Sell', economicTime: string, quantity: string, price: string, fee: string) => (legId: string): PositionChangeMember[] => [
    { kind: 'Execution', tradeId, action, instrument, intent: { kind: 'ServesPlannedLeg', plannedLegId: legId }, quantity, price, fee, economicTime },
  ];
  const expire = (tradeId: string, instrument: Contract, quantity: string) => () => [{ kind: 'Expiration', tradeId, instrument, quantity, economicTime: FRIDAY_1600 } as const];

  const planOS = (): ConfirmPlanCommand['plan'] => ({ underlying: 'MNO', legs: [{ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }], stops: [{ kind: 'UnderlyingPrice', price: '42.00' }], targets: [{ kind: 'UnderlyingPrice', price: '50.00' }] });
  const planOC = (): ConfirmPlanCommand['plan'] => ({ underlying: 'XYZ', legs: [{ side: 'Long', instrument: XYZ_CALL, quantity: '2', intendedEntry: '2.00' }], stops: [{ kind: 'UnderlyingPrice', price: '48.00' }], targets: [{ kind: 'UnderlyingPrice', price: '60.00' }], exerciseIntent: 'NotAuthorized' });

  // O-S through S1: 2 short MNO puts.
  const openCashSecuredPut = async () => {
    const tradeId = await confirm('strategy.cash-secured-put', planOS());
    await record(tradeId, fill(tradeId, MNO_PUT, 'Sell', MONDAY_10, '2', '1.25', '1.30'));
    return tradeId;
  };
  // O-C through PC1, PC2 and X1, leaving 1 contract.
  const openLongCall = async () => {
    const tradeId = await confirm('strategy.long-call', planOC());
    await record(tradeId, fill(tradeId, XYZ_CALL, 'Buy', MONDAY_10, '1', '2.10', '0.65'));
    await record(tradeId, fill(tradeId, XYZ_CALL, 'Buy', MONDAY_11, '1', '1.90', '0.65'));
    await record(tradeId, fill(tradeId, XYZ_CALL, 'Sell', TUESDAY_10, '1', '3.00', '0.65'));
    return tradeId;
  };
  // O-C through PC1 and PC2 (Monday), 2 contracts.
  const openLongCallAtMonday = async () => {
    const tradeId = await confirm('strategy.long-call', planOC());
    await record(tradeId, fill(tradeId, XYZ_CALL, 'Buy', MONDAY_10, '1', '2.10', '0.65'));
    await record(tradeId, fill(tradeId, XYZ_CALL, 'Buy', MONDAY_11, '1', '1.90', '0.65'));
    return tradeId;
  };
  const closeLongCall = async () => {
    const tradeId = await openLongCall();
    await record(tradeId, expire(tradeId, XYZ_CALL, '1'), { kind: 'Defer' });
    return tradeId;
  };
  // O-S through S1 and E-S: both contracts expired.
  const closeCashSecuredPut = async () => {
    const tradeId = await openCashSecuredPut();
    await record(tradeId, expire(tradeId, MNO_PUT, '2'), { kind: 'Defer' });
    return tradeId;
  };
  return { stack, tradeViews: createTradeViews(stack), strategyOf, confirm, record, fill, planOC, openCashSecuredPut, openLongCall, openLongCallAtMonday, closeLongCall, closeCashSecuredPut };
}

function openDetail(result: ReadViewResult<TradeDetailView>): OpenTradeDetail {
  if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
  return result.view as OpenTradeDetail;
}

describe('getTradeDetail: option Trades (AC-SET-003, A119)', () => {
  it('should return O-S at Friday 17:00 with stored lifecycle Open, no Expiration fact, a Settlement Due item with settlement time Friday 16:00, and both payoff views, and at Thursday 17:00 the same Trade with the expiration date, no item, and its value at expiration at MNO Thursday close', async () => {
    const friday = await optionStack(FRIDAY_1700);
    const tradeId = await friday.openCashSecuredPut();

    const onExpiration = openDetail(await friday.tradeViews.getTradeDetail({ tradeId }));

    expect(onExpiration.lifecycle.stored).toBe('Open');
    expect(onExpiration.positionChanges.flatMap((change) => change.settlements ?? [])).toEqual([]);
    expect(onExpiration.settlement).toEqual([{ tradeId, instrument: MNO_PUT, quantity: Rational.of(-2n), expiration: '2026-11-20', settlementTime: { kind: 'Value', value: FRIDAY_1600 } }]);
    expect(onExpiration.payoff.planned.kind).toBe('Value');
    expect(onExpiration.payoff.current.kind).toBe('Value');

    const thursday = await optionStack(THURSDAY_1700);
    const thursdayId = await thursday.openCashSecuredPut();
    await thursday.stack.saveMark('MNO', '46.00', '2026-11-19');

    const before = openDetail(await thursday.tradeViews.getTradeDetail({ tradeId: thursdayId }));

    expect(before.lifecycle.stored).toBe('Open');
    expect(before.settlement).toEqual([]);
    expect(before.current.evaluation.settlement).toEqual([expect.objectContaining({ expiration: '2026-11-20', status: 'NotYetDue' })]);
    expect(before.current.evaluation.expirationValueAtUnderlyingClose).toEqual({ kind: 'Value', value: { underlyingPrice: money('46.00'), value: money('248.70') } });
  }, 60_000);

  it('should return O-C after E1 as Closed with Terminal Disposition and Option Disposition Timing Mixed with both quantities, no Close Reason, Exercise Intent NotAuthorized, the Planned payoff, Current NotApplicable NoRemainingPosition, and no Mark requirement', async () => {
    const { tradeViews, closeLongCall } = await optionStack(FRIDAY_1700);
    const tradeId = await closeLongCall();
    const trade = openDetail(await tradeViews.getTradeDetail({ tradeId })) as ClosedTradeDetail;

    expect(trade.lifecycle.stored).toBe('Closed');
    expect(trade.terminalDisposition).toEqual({
      kind: 'Value',
      value: [
        { mechanism: 'Executions', quantity: Rational.of(1n) },
        { mechanism: 'Expiration', quantity: Rational.of(1n) },
      ],
    });
    expect(trade.optionDispositionTiming).toEqual({ kind: 'Value', value: { timing: 'Mixed', disposedByExecutions: Rational.of(1n), disposedBySettlement: Rational.of(1n) } });
    expect(trade.closeReason).toBeUndefined();
    expect(trade.plan.exerciseIntent).toBe('NotAuthorized');
    expect(trade.payoff.planned.kind).toBe('Value');
    expect(trade.payoff.current).toEqual({ kind: 'NotApplicable', reason: 'NoRemainingPosition' });
    expect(trade.settlement).toEqual([]);
    // Nothing is held, so no Mark is wanted and none was read: the Closed form has no Expected Mark Date or Mark.
    expect(trade.current.expectedMarkDate).toBeUndefined();
    expect(trade.current.evaluation.instruments).toEqual([]);
    expect(trade.current.evaluation.expirationValueAtUnderlyingClose).toEqual({ kind: 'NotApplicable', reason: 'NoRemainingPosition' });
  }, 60_000);
});

describe('getTradeDetail: option Underlying Mark (T7.23-B1)', () => {
  it('should carry the Underlying Mark with its price and provenance on an open option Detail apart from the contract Mark', async () => {
    const thursday = await optionStack(THURSDAY_1700);
    const tradeId = await thursday.openCashSecuredPut();
    await thursday.stack.saveMark('MNO', '46.00', '2026-11-19');

    const detail = openDetail(await thursday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.evaluation.instruments.find((i) => i.instrument.kind === 'Stock')?.price).toEqual(expect.objectContaining({ kind: 'Mark', source: 'Manual', price: '46' }));
  }, 60_000);

  it('should carry the Underlying acknowledged-unavailable resolution apart from the contract resolution, T8R.25-B6', async () => {
    const thursday = await optionStack(THURSDAY_1700);
    const tradeId = await thursday.openCashSecuredPut();
    await thursday.stack.acknowledge('MNO', '2026-11-19');

    const detail = openDetail(await thursday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.evaluation.instruments.find((i) => i.instrument.kind === 'Stock')?.price).toEqual(expect.objectContaining({ kind: 'None', reason: 'AcknowledgedUnavailable' }));
    expect(detail.current.markResolution).toEqual(expect.objectContaining({ kind: 'Missing' }));
  }, 60_000);
});

describe('getTradeDetail: option dated line (T7.30-B3)', () => {
  it('should add the dated line from Monday close valuing 2 contracts at the call Mark 2.20 with XYZ at 52.00 when Tuesday has neither Mark, on Detail and on the Open list item', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');

    const detail = openDetail(await tuesday.tradeViews.getTradeDetail({ tradeId }));
    const line = detail.current.datedLine;
    expect(line?.tradingDate).toBe('2026-10-12');
    if (line?.evaluation.kind !== 'Evaluated') throw new Error('the dated line has no evaluation');
    expect(line.evaluation.marketValue).toEqual({ kind: 'Value', value: Rational.of(440n) });
    expect(line.evaluation.remainingOpenPnl).toEqual({ kind: 'Value', value: money('38.70') });
    const list = await tuesday.tradeViews.browseTrades({ lifecycle: 'Open' });
    if (list.kind !== 'Ready') throw new Error('list not ready');
    expect(list.view.items).toEqual([expect.objectContaining({ tradeId, current: expect.objectContaining({ datedLine: expect.objectContaining({ tradingDate: '2026-10-12' }) as unknown }) as unknown })]);
  }, 60_000);
});

describe('getTradeDetail: option dated line pairs the Underlying Mark at the dated close (T7.30-B3-R1)', () => {
  const lineOf = (detail: OpenTradeDetail) => {
    const line = detail.current.datedLine;
    if (line?.evaluation.kind !== 'Evaluated') throw new Error('the dated line has no evaluation');
    return line.evaluation;
  };
  const stopReading = (evaluation: ReturnType<typeof lineOf>) => evaluation.conditions.find((c) => c.role === 'Stop')!.result;

  it('should value the Monday dated line with XYZ Monday Mark 52.00 when the call is Missing on Tuesday and XYZ is marked on both days', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '53.00', '2026-10-13');

    const detail = openDetail(await tuesday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.datedLine?.tradingDate).toBe('2026-10-12');
    const stop = stopReading(lineOf(detail));
    if (stop.kind !== 'Value') throw new Error(`expected a Value, got ${stop.kind}`);
    expect(stop.value.evidence.mark.price).toBe('52');
    const list = await tuesday.tradeViews.browseTrades({ lifecycle: 'Open' });
    if (list.kind !== 'Ready') throw new Error('list not ready');
    expect(list.view.items).toEqual([expect.objectContaining({ current: expect.objectContaining({ datedLine: expect.objectContaining({ tradingDate: '2026-10-12' }) as unknown }) as unknown })]);
  }, 60_000);

  it('should add no dated line when the call is Available on Tuesday and XYZ is Missing, since D4 gives the current figures no earlier close to show', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.30', '2026-10-13');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');

    const detail = openDetail(await tuesday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.datedLine).toBeUndefined();
  }, 60_000);

  it('should keep the Monday dated line with the contract-only figures as Values and the Underlying-dependent figures Unavailable MarkMissing for XYZ on Monday when only XYZ has no Monday Mark', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '53.00', '2026-10-13');

    const detail = openDetail(await tuesday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.datedLine?.tradingDate).toBe('2026-10-12');
    const evaluation = lineOf(detail);
    expect(evaluation.marketValue).toEqual({ kind: 'Value', value: Rational.of(440n) });
    expect(evaluation.remainingOpenPnl).toEqual({ kind: 'Value', value: money('38.70') });
    expect(stopReading(evaluation)).toEqual({ kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'XYZ' }, date: '2026-10-12' });
    expect(evaluation.incrementalRewardToTarget).toEqual({ kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'XYZ' }, date: '2026-10-12' });
  }, 60_000);

  it('should value the at-entry path dated line at the Tuesday close with XYZ Tuesday Mark when a contract was bought after that close', async () => {
    const afterClose = await optionStack('2026-10-13T22:00:00Z');
    const tradeId = await afterClose.confirm('strategy.long-call', afterClose.planOC());
    await afterClose.record(tradeId, afterClose.fill(tradeId, XYZ_CALL, 'Buy', MONDAY_10, '1', '2.10', '0.65'));
    await afterClose.record(tradeId, afterClose.fill(tradeId, XYZ_CALL, 'Buy', '2026-10-13T21:30:00Z', '1', '2.40', '0.65'));
    await afterClose.stack.saveMark(instrumentKey(XYZ_CALL), '2.30', '2026-10-13');
    await afterClose.stack.saveMark('XYZ', '53.00', '2026-10-13');

    const detail = openDetail(await afterClose.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.datedLine?.tradingDate).toBe('2026-10-13');
    const stop = stopReading(lineOf(detail));
    if (stop.kind !== 'Value') throw new Error(`expected a Value, got ${stop.kind}`);
    expect(stop.value.evidence.mark.price).toBe('53');
  }, 60_000);
});

describe('getTradeDetail: Planned option Trade (T7.23)', () => {
  it('should return a Planned option Trade Detail with its Planned payoff and Current NotApplicable NoRemainingPosition, so a read after a reload shows the Plan payoff', async () => {
    const fixture = await optionStack(THURSDAY_1700);
    const tradeId = await fixture.confirm('strategy.long-call', fixture.planOC());

    const result = await fixture.tradeViews.getTradeDetail({ tradeId });
    if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
    const planned = result.view as PlannedTradeDetail;

    expect(planned.lifecycle.stored).toBe('Planned');
    expect(planned.payoff.planned.kind).toBe('Value');
    expect(planned.payoff.current).toEqual({ kind: 'NotApplicable', reason: 'NoRemainingPosition' });
  }, 60_000);
});

describe('browseTrades: option rows', () => {
  it('should look up the Open page settlement times concurrently', async () => {
    const fixture = await optionStack(FRIDAY_1700);
    const first = await fixture.openCashSecuredPut();
    const second = await fixture.openCashSecuredPut();
    let inFlight = 0;
    let peak = 0;
    const marketData = withSession(fixture.stack.marketData, (session) => ({
      settlementTime: async (contract) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        return session.settlementTime(contract);
      },
    }));
    const views = createTradeViews({ ...fixture.stack, marketData });

    const page = await views.browseTrades({ lifecycle: 'Open' });
    if (page.kind !== 'Ready') throw new Error('expected a Ready page');

    expect(page.view.items.map((item) => item.tradeId)).toEqual([first, second]);
    expect(peak).toBe(2);
  }, 60_000);

  it('should give an unavailable settlement time for an expiration date outside calendar coverage and still list every Open Trade', async () => {
    const fixture = await optionStack(FRIDAY_1700);
    const tradeId = await fixture.openCashSecuredPut();
    const uncovered = { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: MNO_PUT, date: '2026-11-20' } as const;
    const marketData = withSession(fixture.stack.marketData, () => ({ settlementTime: () => Promise.resolve(uncovered) }));
    const views = createTradeViews({ ...fixture.stack, marketData });

    const page = await views.browseTrades({ lifecycle: 'Open' });
    const detail = openDetail(await views.getTradeDetail({ tradeId }));

    if (page.kind !== 'Ready') throw new Error('expected a Ready page');
    expect(page.view.items).toEqual([expect.objectContaining({ settlement: [{ tradeId, instrument: MNO_PUT, quantity: Rational.of(-2n), expiration: '2026-11-20', settlementTime: uncovered }] })]);
    expect(detail.settlement).toEqual([expect.objectContaining({ settlementTime: uncovered })]);
  }, 60_000);

  it('should return Open, Planned, and Closed rows with the Trade summary and Strategy, and Closed rows with their Terminal Disposition and Option Disposition Timing, reading Market Data only for Open rows', async () => {
    const fixture = await optionStack(FRIDAY_1700);
    const plannedId = await fixture.confirm('strategy.long-call', fixture.planOC());
    const openId = await fixture.openCashSecuredPut();
    const soldAndExpiredId = await fixture.closeLongCall();
    const expiredId = await fixture.closeCashSecuredPut();
    let reads = 0;
    const marketData = { ...fixture.stack.marketData, openReadSession: (context: Parameters<typeof fixture.stack.marketData.openReadSession>[0]) => { reads += 1; return fixture.stack.marketData.openReadSession(context); } };
    const views = createTradeViews({ ...fixture.stack, marketData });
    const call = { kind: 'Option', direction: 'Long', contracts: Rational.of(2n), expiration: '2026-11-20', strike: '55', right: 'Call' } as const;
    const put = { kind: 'Option', direction: 'Short', contracts: Rational.of(2n), expiration: '2026-11-20', strike: '45', right: 'Put' } as const;

    const planned = await views.browseTrades({ lifecycle: 'Planned' });
    const closed = await views.browseTrades({ lifecycle: 'Closed' });
    if (planned.kind !== 'Ready' || closed.kind !== 'Ready') throw new Error('expected Ready pages');

    expect(reads).toBe(0);
    expect(planned.view.items).toEqual([expect.objectContaining({ tradeId: plannedId, strategy: fixture.strategyOf('strategy.long-call').label, summary: call })]);
    const closedRow = (tradeId: string) => closed.view.items.find((item) => item.tradeId === tradeId);
    expect(closedRow(soldAndExpiredId)).toEqual(
      expect.objectContaining({
        strategy: fixture.strategyOf('strategy.long-call').label,
        summary: call,
        terminalDisposition: { kind: 'Value', value: [{ mechanism: 'Executions', quantity: Rational.of(1n) }, { mechanism: 'Expiration', quantity: Rational.of(1n) }] },
        optionDispositionTiming: { kind: 'Value', value: { timing: 'Mixed', disposedByExecutions: Rational.of(1n), disposedBySettlement: Rational.of(1n) } },
      }),
    );
    expect(closedRow(expiredId)).toEqual(
      expect.objectContaining({
        strategy: fixture.strategyOf('strategy.cash-secured-put').label,
        summary: put,
        terminalDisposition: { kind: 'Value', value: [{ mechanism: 'Expiration', quantity: Rational.of(2n) }] },
        optionDispositionTiming: { kind: 'Value', value: { timing: 'FullyHeldToExpirationSettlement', disposedByExecutions: Rational.of(0n), disposedBySettlement: Rational.of(2n) } },
      }),
    );

    // A typed read of the Closed row's field, with no cast (T7.16-B1).
    const timingOf = (tradeId: string): ClosedTradeItem['optionDispositionTiming'] => closed.view.items.find((item) => item.tradeId === tradeId)?.optionDispositionTiming;
    expect(timingOf(expiredId)).toEqual({ kind: 'Value', value: { timing: 'FullyHeldToExpirationSettlement', disposedByExecutions: Rational.of(0n), disposedBySettlement: Rational.of(2n) } });

    const open = await views.browseTrades({ lifecycle: 'Open' });
    if (open.kind !== 'Ready') throw new Error('expected a Ready page');

    expect(reads).toBeGreaterThan(0);
    expect(open.view.items).toEqual([expect.objectContaining({ tradeId: openId, strategy: fixture.strategyOf('strategy.cash-secured-put').label, summary: put, openQuantity: Rational.of(-2n), current: expect.objectContaining({ expectedMarkDate: '2026-11-20' }) as unknown })]);
  }, 60_000);
});

describe('browseTrades: a failing Historical answer for the dated close (T7.30-B3-R2)', () => {
  it('should keep the Open page Ready and give the affected option Trade no dated line when Market Data rejects the Historical request', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');
    // A date outside coverage has no frames: the session answers none for it.
    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.resolve([]) }));
    const views = createTradeViews({ ...tuesday.stack, marketData });

    const list = await views.browseTrades({ lifecycle: 'Open' });
    const detail = openDetail(await views.getTradeDetail({ tradeId }));

    if (list.kind !== 'Ready') throw new Error(`expected a Ready page, got ${list.kind}`);
    expect(list.view.items).toEqual([expect.objectContaining({ tradeId })]);
    expect((list.view.items[0] as { current: { datedLine?: unknown } }).current.datedLine).toBeUndefined();
    expect(detail.current.datedLine).toBeUndefined();
  }, 60_000);

  it('should throw when Market Data rejects the Historical request for any reason but session-policy coverage', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');
    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.reject(new Error('Market Data rejected the Historical request: NotASession')) }));
    const views = createTradeViews({ ...tuesday.stack, marketData });

    await expect(views.browseTrades({ lifecycle: 'Open' })).rejects.toThrow(/Historical|Market Data/);
  }, 60_000);

  it('should throw from Trade Detail when Market Data rejects the Historical request for any reason but session-policy coverage', async () => {
    const tuesday = await optionStack('2026-10-13T21:00:00Z');
    const tradeId = await tuesday.openLongCallAtMonday();
    await tuesday.stack.saveMark(instrumentKey(XYZ_CALL), '2.20', '2026-10-12');
    await tuesday.stack.saveMark('XYZ', '52.00', '2026-10-12');
    const marketData = withSession(tuesday.stack.marketData, () => ({ historicalFrames: () => Promise.reject(new Error('Market Data rejected the Historical request: NotASession')) }));
    const views = createTradeViews({ ...tuesday.stack, marketData });

    await expect(views.getTradeDetail({ tradeId })).rejects.toThrow(/Historical|Market Data/);
  }, 60_000);
});

describe('getTradeDetail: no Mark is requested after the expiration date (T7.32-B6)', () => {
  it('should carry no Mark resolution for the expired contract after the expiration date while Settlement Due', async () => {
    const monday = await optionStack(MONDAY_NOV_23_1700);
    const tradeId = await monday.openCashSecuredPut();

    const detail = openDetail(await monday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.settlement).toHaveLength(1);
    expect(detail.current.evaluation.settlement).toEqual([expect.objectContaining({ status: 'Due' })]);
    expect(detail.current).not.toHaveProperty('markResolution');
  }, 60_000);
});

describe('getTradeDetail: a Debt past expiration takes its due status at the session own as-of (T7SP.7-B1)', () => {
  it('should classify a Debt against the closes of the session the Detail was opened at when the clock crosses that session close during the read', async () => {
    const monday = await optionStack(TUESDAY_NOV_24_1700); // the stack's own clock, for recording; the views get their own below
    const tradeId = await monday.confirm('strategy.cash-secured-put', { underlying: 'MNO', legs: [{ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }], stops: [{ kind: 'UnderlyingPrice', price: '42.00' }], targets: [{ kind: 'UnderlyingPrice', price: '50.00' }] });
    // The fill's reflection is deferred; it is after Friday's close, so the Debt falls due at Monday's close. Both contracts stay open past expiration.
    const current = await monday.stack.tradeRecord.getRecord({ tradeId, projection: 'AnalysisInput' });
    if (current.kind !== 'Found') throw new Error('no Trade');
    const legId = (current.projection as unknown as { plan: { legs: { factId: string }[] } }).plan.legs[0]!.factId;
    const recorded = await monday.stack.tradeWorkflows.recordPositionChange({
      originTradeId: tradeId,
      trades: [{ tradeId, expectedFactRevision: current.factRevision }],
      members: monday.fill(tradeId, MNO_PUT, 'Sell', '2026-11-20T21:05:00Z', '2', '1.25', '1.30')(legId),
      reflection: { kind: 'Defer' },
    });
    if (recorded.kind !== 'Recorded') throw new Error(`expected Recorded, got ${recorded.kind}`);
    const dueStatuses = (view: OpenTradeDetail) => view.journal.flatMap((item) => (item.kind === 'Debt' ? [item.dueStatus] : []));
    // The Monday session, past the expiration date, is the latest completed at 15:59:59 on Tuesday; the Tuesday session is from 17:00.
    const before = '2026-11-24T20:59:59Z';
    const reference = openDetail(await createTradeViews({ ...monday.stack, clock: fixedClock(before) }).getTradeDetail({ tradeId }));
    let samples = 0;
    const advancing = { now: () => (samples++ === 0 ? before : TUESDAY_NOV_24_1700) };

    const detail = openDetail(await createTradeViews({ ...monday.stack, clock: advancing }).getTradeDetail({ tradeId }));

    expect(reference.current).not.toHaveProperty('markResolution');
    expect(dueStatuses(reference)).toEqual(['DueInNextReview']);
    expect(dueStatuses(detail)).toEqual(dueStatuses(reference));
  }, 60_000);
});

describe('Trade Detail: first Marks pending (revision 90)', () => {
  const XYZ_PLAN = { symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' };
  const FRIDAY_PLAN = '2026-10-09T13:00:00Z';
  const FRIDAY_1730 = '2026-10-09T21:30:00Z';
  const MONDAY_NOON = '2026-10-12T16:00:00Z';
  const SATURDAY_NOON = '2026-10-10T16:00:00Z';
  const MONDAY_1700 = '2026-10-12T21:00:00Z';
  const TUESDAY_NOON = '2026-10-13T16:00:00Z';
  // Coverage ends 2028-12-31.
  const OUTSIDE_COVERAGE = '2029-01-03T17:00:00Z';

  type Stack = Awaited<ReturnType<typeof reviewStack>>;

  async function stockDetail(now: string, record: (stack: Stack, trade: Parameters<Stack['fill']>[0]) => Promise<void>, plan: { planTime?: string; shares?: string } = {}) {
    const stack = await reviewStack(now);
    const trade = await stack.confirm({ ...XYZ_PLAN, ...plan });
    await record(stack, trade);
    return openDetail(await createTradeViews(stack).getTradeDetail({ tradeId: trade.tradeId }));
  }

  it('should say the first Marks are pending for a Trade opened after the latest close, with the session whose close brings them', async () => {
    // Opened at 10:00 Monday and viewed at noon: Friday is the latest close, and Monday's close brings the first Marks.
    const during = await stockDetail(MONDAY_NOON, (stack, trade) => stack.fill(trade, MONDAY_10, '100', '50.00'));
    // Opened at 17:30 Friday, after the 16:00 close, and viewed on Saturday: the next session is Monday.
    const afterClose = await stockDetail(SATURDAY_NOON, (stack, trade) => stack.fill(trade, FRIDAY_1730, '100', '50.00'), { planTime: FRIDAY_PLAN });

    expect(during.current).toEqual(expect.objectContaining({ expectedMarkDate: '2026-10-09', firstMarksDue: '2026-10-12' }));
    expect(afterClose.current).toEqual(expect.objectContaining({ expectedMarkDate: '2026-10-09', firstMarksDue: '2026-10-12' }));
  }, 60_000);

  it('should not say so once shares are added after an earlier Mark', async () => {
    // Monday's Mark values the first 100 shares; the 40 bought Tuesday await Tuesday's close, with a dated line.
    const detail = await stockDetail(
      TUESDAY_NOON,
      async (stack, trade) => {
        await stack.fill(trade, MONDAY_10, '100', '50.00');
        await stack.fill(trade, TUESDAY_10, '40', '53.00');
        await stack.saveMark('XYZ', '52.00');
      },
      { shares: '150' },
    );

    expect(detail.current.evaluation.currentMarkedPnl).toEqual({ kind: 'Unavailable', reason: 'AwaitingClose', after: '2026-10-12', due: '2026-10-13' });
    expect(detail.current.datedLine).toBeDefined();
    expect(detail.current).not.toHaveProperty('firstMarksDue');
  }, 60_000);

  it('should not say so when a Mark is missing, outside session-policy coverage, or once the contract expired', async () => {
    // Monday's Mark is missing after the close: the figures wait on a Mark, not on a close.
    const missing = await stockDetail(MONDAY_1700, (stack, trade) => stack.fill(trade, MONDAY_10, '100', '50.00'));
    const outside = await stockDetail(OUTSIDE_COVERAGE, (stack, trade) => stack.fill(trade, MONDAY_10, '100', '50.00'));
    const expiredStack = await optionStack(MONDAY_NOV_23_1700);
    const expired = openDetail(await expiredStack.tradeViews.getTradeDetail({ tradeId: await expiredStack.openCashSecuredPut() }));

    expect(missing.current.evaluation.currentMarkedPnl).toEqual(expect.objectContaining({ kind: 'Unavailable', reason: 'MarkMissing' }));
    expect(missing.current).not.toHaveProperty('firstMarksDue');
    expect(outside.current).not.toHaveProperty('expectedMarkDate');
    expect(outside.current).not.toHaveProperty('firstMarksDue');
    expect(expired.settlement).toHaveLength(1);
    expect(expired.current).not.toHaveProperty('firstMarksDue');
  }, 60_000);

  it('should say no lots were bought after Marks when none exist yet or the contract is past expiration, and not after an earlier Mark', async () => {
    // Monday's Mark is missing and none is earlier: every lot is at entry, but no Marks exist (T8R.25-B1).
    const missing = await stockDetail(MONDAY_1700, (stack, trade) => stack.fill(trade, MONDAY_10, '100', '50.00'));
    const expiredStack = await optionStack(MONDAY_NOV_23_1700);
    const expired = openDetail(await expiredStack.tradeViews.getTradeDetail({ tradeId: await expiredStack.openCashSecuredPut() }));
    // Monday's Mark values the first 100 shares; the 40 bought Tuesday are newer than it.
    const after = await stockDetail(
      TUESDAY_NOON,
      async (stack, trade) => {
        await stack.fill(trade, MONDAY_10, '100', '50.00');
        await stack.fill(trade, TUESDAY_10, '40', '53.00');
        await stack.saveMark('XYZ', '52.00');
      },
      { shares: '150' },
    );

    expect(missing.current).toEqual(expect.objectContaining({ noLotsAfterMarks: true }));
    expect(expired.current).toEqual(expect.objectContaining({ noLotsAfterMarks: true }));
    expect(after.current.evaluation.atEntry).not.toBeNull();
    expect(after.current).not.toHaveProperty('noLotsAfterMarks');
  }, 60_000);
});

// Revision 98 (A212): a Settlement Due Trade's replay lifetime ends with its contract's expiration session.
describe('replayTrade: a Settlement Due Trade (A212, revision 98)', () => {
  const replayOf = async (now: string) => {
    const { tradeViews, openCashSecuredPut } = await optionStack(now);
    const tradeId = await openCashSecuredPut();
    const detail = await tradeViews.getTradeDetail({ tradeId });
    if (detail.kind !== 'Ready') throw new Error(`expected Ready, got ${detail.kind}`);
    const result = await tradeViews.replayTrade({ tradeId, binding: detail.binding });
    if (result.kind !== 'Ready' || 'kind' in result.view) throw new Error(`expected a replay, got ${JSON.stringify(result)}`);
    return result.view;
  };

  it('should end the sessions with the expiration session and list no later session and none not yet ended, read on Monday Nov 23', async () => {
    const view = await replayOf(MONDAY_NOV_23_1700);

    expect(view.sessions.at(-1)!.date).toBe('2026-11-20');
    expect(view.sessions.map((s) => s.date)).not.toContain('2026-11-23');
    expect(view.pending).toBeNull();
  }, 60_000);

  it('should show no session not yet ended when read on the expiration day itself, Friday Nov 20', async () => {
    const view = await replayOf(FRIDAY_1700);

    expect(view.sessions.at(-1)!.date).toBe('2026-11-20');
    expect(view.pending).toBeNull();
  }, 60_000);

  it('should keep the newest session and the session not yet ended for an Open Trade whose contract has not expired, read on Thursday Nov 19', async () => {
    const view = await replayOf(THURSDAY_1700);

    expect(view.sessions.at(-1)!.date).toBe('2026-11-19');
    expect(view.pending).toEqual({ date: '2026-11-20', journal: [] });
  }, 60_000);
});

// T8R.22 (A234): O-S2X, MNO's expired put, Settlement Due from Sat 11-21, with the Underlying's Marks at the two column dates.
describe('getTradeDetail: Settlement Due Underlying Marks (A234)', () => {
  const WEDNESDAY_NOV_25_1700 = '2026-11-25T22:00:00Z';

  it("should give the Underlying's Marks at the Today and Yesterday columns with their change", async () => {
    const monday = await optionStack(MONDAY_NOV_23_1700);
    const tradeId = await monday.openCashSecuredPut();
    await monday.stack.saveMark('MNO', '45.50', '2026-11-20');
    await monday.stack.saveMark('MNO', '44.25', '2026-11-23');

    const detail = openDetail(await monday.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.marksColumns).toEqual({ today: { date: '2026-11-23', next: false }, yesterday: '2026-11-20' });
    const { today, yesterday, change } = detail.settlementUnderlying!;
    expect(today).toMatchObject({ kind: 'Available', tradingDate: '2026-11-23', price: '44.25' });
    expect(yesterday).toMatchObject({ kind: 'Available', tradingDate: '2026-11-20', price: '45.5' });
    expect(change).toEqual({ since: '2026-11-20', dollars: money('-1.25') });
  }, 60_000);

  it('should give a missing Mark as a gap and no change', async () => {
    const wednesday = await optionStack(WEDNESDAY_NOV_25_1700);
    const tradeId = await wednesday.openCashSecuredPut();

    const detail = openDetail(await wednesday.tradeViews.getTradeDetail({ tradeId }));

    const { today, yesterday } = detail.settlementUnderlying!;
    expect(today).toMatchObject({ kind: 'Missing', tradingDate: '2026-11-25' });
    expect(yesterday).toMatchObject({ kind: 'Missing', tradingDate: '2026-11-24' });
    expect(detail.settlementUnderlying).not.toHaveProperty('change');
  }, 60_000);
});

describe("the screens' prices from each Instrument's entry (design 4.2)", () => {
  it("should give O-C's Detail the call's and XYZ's Marks, or why there is none, from the entries (today's values)", async () => {
    const marked = await optionStack('2026-10-12T21:00:00Z');
    const tradeId = await marked.openLongCallAtMonday();
    await marked.stack.saveMark(instrumentKey(XYZ_CALL), '2.20');
    await marked.stack.saveMark('XYZ', '52.00');

    const detail = openDetail(await marked.tradeViews.getTradeDetail({ tradeId }));

    expect(detail.current.evaluation.instruments.map((i) => [instrumentKey(i.instrument), i.price.kind])).toEqual([[instrumentKey(XYZ_CALL), 'Mark'], ['XYZ', 'Mark']]);
    expect(detail.current.evaluation.instruments[0]!.price).toEqual(expect.objectContaining({ source: 'Manual', price: '2.2', session: '2026-10-12' }));
    expect(detail.current.evaluation.instruments[1]!.price).toEqual(expect.objectContaining({ source: 'Manual', price: '52', session: '2026-10-12' }));
    // The Mark fields beside the entries are gone: the entries are the one place a price and its source are read.
    expect(Object.keys(detail.current).filter((key) => /^(mark|underlyingMark\w*)$/.test(key))).toEqual([]);

    // The call has no Mark yet and XYZ's is acknowledged unavailable: each entry says why there is no price.
    const missing = await optionStack('2026-10-12T21:00:00Z');
    const missingId = await missing.openLongCallAtMonday();
    await missing.stack.acknowledge('XYZ');
    const without = openDetail(await missing.tradeViews.getTradeDetail({ tradeId: missingId }));
    expect(without.current.evaluation.instruments.map((i) => i.price)).toEqual([{ kind: 'None', reason: 'NotSavedYet' }, { kind: 'None', reason: 'AcknowledgedUnavailable' }]);
    expect(Object.keys(without.current).filter((key) => /^(mark|underlyingMark\w*)$/.test(key))).toEqual([]);
  }, 60_000);
});
