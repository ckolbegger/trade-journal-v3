import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { checkSpreadMarksSanity } from '../../src/daily-review/review-policy';
import { formatSpreadSummaryLabel } from '../../src/trade-analysis/analyze-session';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import {
  cmp,
  div,
  ExactNumber,
  fromDecimalString,
  fromInteger,
  isNegative,
  sub,
} from '../../src/shared/exact-number';
import { buildValidatedOptionContractSpec } from '../../src/shared/instrument';
import { snapshotAllStores } from '../helpers/store-snapshot';
import {
  createTestJournalHarness,
  type TestJournalHarness,
} from '../helpers/workspace-harness';

interface SpreadSetupParams {
  readonly strategyId?: string;
  readonly symbol?: string;
  readonly quantity?: string;
  readonly intendedEntryPrice?: string;
  readonly expirationDate?: string;
  readonly lowerStrike?: string;
  readonly higherStrike?: string;
  readonly leg1FillPrice?: string;
  readonly leg2FillPrice?: string;
  readonly spreadStopPrice?: string;
  readonly spreadTargetPrice?: string;
  readonly economicTime?: string;
  readonly fillTime?: string;
}

async function openSampleSpread(h: TestJournalHarness, params: SpreadSetupParams = {}) {
  const strategyId = params.strategyId ?? VERTICAL_CALL_DEBIT_STRATEGY_ID;
  const symbol = params.symbol ?? 'AAPL';
  const quantity = params.quantity ?? '2';
  const isCredit = strategyId === VERTICAL_PUT_CREDIT_STRATEGY_ID;
  const intendedEntryPrice = params.intendedEntryPrice ?? (isCredit ? '3.50' : '6.50');
  const expirationDate = params.expirationDate ?? '2026-12-18';
  const lowerStrike = params.lowerStrike ?? '100';
  const higherStrike = params.higherStrike ?? '110';
  const economicTime = params.economicTime ?? '2026-11-11T15:00:00.000Z';
  const fillTime = params.fillTime ?? '2026-11-11T15:10:00.000Z';

  const conf = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId,
    symbol,
    quantity,
    intendedEntryPrice,
    expirationDate,
    lowerStrike,
    higherStrike,
    spreadStopPrice: params.spreadStopPrice ?? (isCredit ? '6.00' : '4.00'),
    spreadTargetPrice: params.spreadTargetPrice ?? (isCredit ? '1.00' : '9.00'),
    economicTime,
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'Vertical spread thesis',
      invalidation: 'Vertical spread stop reached',
    },
  });
  if (conf.status !== 'Confirmed') {
    throw new Error(`Expected Confirmed plan, got ${JSON.stringify(conf)}`);
  }
  const { trade } = conf.postCommit;
  const leg1 = trade.plannedLegs![0]!;
  const leg2 = trade.plannedLegs![1]!;
  const leg1Price = params.leg1FillPrice ?? (isCredit ? '1.50' : '7.50');
  const leg2Price = params.leg2FillPrice ?? (isCredit ? '5.00' : '1.00');

  const fill = await h.workflows.recordPositionChange({
    tradeId: trade.id,
    expectedFactRevision: 1,
    economicTime: fillTime,
    executions: [
      {
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg1.id,
        optionContract: leg1.optionContract!,
        side: leg1.side === 'Long' ? 'Buy' : 'Sell',
        quantity,
        fillPrice: leg1Price,
        fee: '0',
      },
      {
        plannedLegIntent: 'PlannedLeg',
        plannedLegId: leg2.id,
        optionContract: leg2.optionContract!,
        side: leg2.side === 'Long' ? 'Buy' : 'Sell',
        quantity,
        fillPrice: leg2Price,
        fee: '0',
      },
    ],
    reflection: { kind: 'Defer' },
  });
  if (fill.status !== 'Recorded') {
    throw new Error(`Expected Recorded fill, got ${JSON.stringify(fill)}`);
  }

  return { trade, leg1, leg2 };
}

describe('DailyReview & review-policy Vertical Spreads (D11-11)', () => {
  it('Bucket 1: deduplicates shared Underlying and shared Option contracts across spreads and skips expired contracts (AC-REV-002)', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');

    const spreadA = await openSampleSpread(h, {
      symbol: 'AAPL',
      lowerStrike: '100',
      higherStrike: '110',
    });
    const spreadB = await openSampleSpread(h, {
      symbol: 'AAPL',
      lowerStrike: '110',
      higherStrike: '120',
      leg1FillPrice: '2.50',
      leg2FillPrice: '0.80',
      intendedEntryPrice: '1.70',
      spreadStopPrice: '0.80',
      spreadTargetPrice: '4.00',
    });
    await openSampleSpread(h, {
      symbol: 'MSFT',
      lowerStrike: '400',
      higherStrike: '410',
      expirationDate: '2026-11-11',
      economicTime: '2026-11-10T15:00:00.000Z',
      fillTime: '2026-11-10T15:10:00.000Z',
    });

    const opened = await h.dailyReview.open('2026-11-12');
    const occ100 = spreadA.leg1.optionContract!.occKey;
    const occ110 = spreadA.leg2.optionContract!.occKey;
    const occ120 = spreadB.leg2.optionContract!.occKey;

    expect(opened.marks.map((m) => m.symbol)).toEqual(['AAPL', occ100, occ110, occ120]);
    expect(opened.marks.find((m) => m.symbol === 'AAPL')?.openTradeCount).toBe(2);
    expect(opened.marks.find((m) => m.symbol === occ110)?.openTradeCount).toBe(2);
    expect(opened.marks.find((m) => m.symbol === occ100)?.openTradeCount).toBe(1);
    expect(opened.marks.find((m) => m.symbol === occ120)?.openTradeCount).toBe(1);
    expect(opened.marks.some((m) => m.underlyingSymbol === 'MSFT')).toBe(false);
  });

  it('Bucket 2: surfaces Covered open P&L subtotal and OV-04 priorContext when one leg Mark is missing', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const { trade, leg1, leg2 } = await openSampleSpread(h);
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '105.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '7.00', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '106.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '8.00', intent: 'Initial' },
      ],
    });

    const revBefore = await h.dailyReview.open('2026-11-12');
    const item = revBefore.trades.find((t) => t.tradeId === trade.id)!;
    expect(item.isMultiLeg).toBe(true);
    expect(item.spreadSummaryLabel).toBe('Fri, Dec 18 $100/$110 Call Debit');
    expect(item.isResolvedForToday).toBe(false);
    expect(item.evaluation.availability).toBe('Unavailable');
    if (item.evaluation.availability === 'Unavailable') {
      expect(item.evaluation.partial.openPnl).toBeNull();
      expect(item.evaluation.partial.coveredSubtotalLabel).toBe('Covered open P&L (1 of 2 legs)');
      expect(item.evaluation.partial.coveredOpenPnl).toEqual(fromDecimalString('100.00'));
      expect(item.evaluation.partial.coveredOpenPnlDisplay).toBe('+$100.00');
      expect(item.evaluation.partial.missingLegDetails).toEqual([
        {
          occKey: occ110,
          contractLabel: 'AAPL 18 Dec 2026 $110 Call',
          sessionDate: '2026-11-12',
          acknowledgedUnavailable: false,
        },
      ]);
      expect(item.evaluation.priorContext?.evaluation.sessionDate).toBe('2026-11-11');
      expect(item.evaluation.priorContext?.evaluation.openPnl).toEqual(fromDecimalString('-300.00'));
    }
  });

  it('Bucket 4: rejects SaveDailyAction when a leg Mark is missing and leaves all stores unchanged', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const { trade, leg1, leg2 } = await openSampleSpread(h);
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '106.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '8.00', intent: 'Initial' },
      ],
    });

    const revBefore = await h.dailyReview.open('2026-11-12');
    const snapBefore = await snapshotAllStores(h.persistence);
    const rejectedSave = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-12',
      tradeId: trade.id,
      action: 'Hold',
      expectedSnapshot: revBefore.expectedSnapshot,
    });
    expect(rejectedSave).toEqual({
      status: 'Rejected',
      message: `Enter today's Mark (or mark Unavailable) for AAPL 18 Dec 2026 $110 Call (${occ110}) on 2026-11-12 before saving an Action.`,
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(snapBefore);
  });

  it('Bucket 4: saves Daily Action when missing leg Mark is acknowledged Unavailable, reconciles StopDiscipline, and refreshes DailyReview (AC-RESP-001)', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const { trade, leg1, leg2 } = await openSampleSpread(h, {
      spreadStopPrice: '4.00',
    });
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '101.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '4.50', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '1.00', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '101.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '4.20', intent: 'Initial' },
      ],
    });
    const rev11 = await h.dailyReview.open('2026-11-11');
    expect(rev11.trades.find((t) => t.tradeId === trade.id)?.standing.kind).toBe('PastStop');

    const save11 = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-11',
      tradeId: trade.id,
      action: 'Hold',
      reason: 'Holding into earnings',
      expectedSnapshot: rev11.expectedSnapshot,
    });
    expect(save11.status).toBe('Saved');

    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: occ110,
      sessionDate: '2026-11-12',
    });
    const rev12Before = await h.dailyReview.open('2026-11-12');
    expect(rev12Before.trades.find((t) => t.tradeId === trade.id)?.isResolvedForToday).toBe(true);

    const save12 = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-12',
      tradeId: trade.id,
      action: 'Hold',
      reason: 'Awaiting liquidity on 110C',
      expectedSnapshot: rev12Before.expectedSnapshot,
    });
    expect(save12.status).toBe('Saved');

    const rev12After = await h.dailyReview.open('2026-11-12');
    const item12After = rev12After.trades.find((t) => t.tradeId === trade.id)!;
    expect(item12After.todayAction?.action).toBe('Hold');
    expect(item12After.holdPastStopStreak).toBe(1);
    expect(item12After.stopDisciplineDeviations).toHaveLength(1);
    expect(item12After.stopDisciplineDeviations[0]?.startSessionDate).toBe('2026-11-11');
    expect(item12After.stopDisciplineDeviations[0]?.maxOverrunDisplay).toBe('-$100.00');
  });

  describe('Bucket 3: Q5 checkSpreadMarksSanity boundaries & warnings', () => {
    const res100 = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-18',
      strike: '100',
      right: 'Call',
    });
    const res110 = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-18',
      strike: '110',
      right: 'Call',
    });
    if (!res100.ok || !res110.ok) throw new Error('Expected valid contract specs');
    const c100 = res100.spec;
    const c110 = res110.spec;
    const legs = [
      { optionContract: c100, positionSide: 'Long' as const, openQuantity: fromInteger(2) },
      { optionContract: c110, positionSide: 'Short' as const, openQuantity: fromInteger(2) },
    ];

    it.each([
      { label: 'net spread = $0.00 lower boundary', p100: '2.00', p110: '2.00' },
      { label: 'net spread = $10.00 width boundary', p100: '12.00', p110: '2.00' },
    ])('emits no warning at exact clean boundary ($label)', ({ p100, p110 }) => {
      expect(
        checkSpreadMarksSanity({
          legs,
          priceMap: new Map([
            [c100.occKey, fromDecimalString(p100)],
            [c110.occKey, fromDecimalString(p110)],
          ]),
          structureCashflow: 'Debit',
        }),
      ).toBeNull();
    });

    it('emits InvertedNetSpread when net spread mark is strictly negative (< $0.00)', () => {
      const inverted = checkSpreadMarksSanity({
        legs,
        priceMap: new Map([
          [c100.occKey, fromDecimalString('2.00')],
          [c110.occKey, fromDecimalString('2.01')],
        ]),
        structureCashflow: 'Debit',
      });
      expect(inverted).toEqual({
        code: 'InvertedNetSpread',
        netSpreadMark: fromDecimalString('-0.01'),
        netSpreadMarkDisplay: '-$0.01',
        spreadWidthDisplay: '$10.00',
        message: 'Net spread mark (-$0.01) is negative — verify option leg marks for inversion.',
      });
    });

    it('emits ExceedsSpreadWidth when net spread mark exceeds width (> $10.00)', () => {
      const tooWide = checkSpreadMarksSanity({
        legs,
        priceMap: new Map([
          [c100.occKey, fromDecimalString('12.01')],
          [c110.occKey, fromDecimalString('2.00')],
        ]),
        structureCashflow: 'Debit',
      });
      expect(tooWide).toEqual({
        code: 'ExceedsSpreadWidth',
        netSpreadMark: fromDecimalString('10.01'),
        netSpreadMarkDisplay: '$10.01',
        spreadWidthDisplay: '$10.00',
        message: 'Net spread mark ($10.01) exceeds maximum spread width ($10.00).',
      });
    });

    it('returns null when one leg Mark is missing so incomplete data triggers no false sanity warning', () => {
      expect(
        checkSpreadMarksSanity({
          legs,
          priceMap: new Map([[c100.occKey, fromDecimalString('1.50')]]),
          structureCashflow: 'Debit',
        }),
      ).toBeNull();
    });

    it('preserves Credit label when formatSpreadSummaryLabel falls back to plannedLegs on an unentered Short vertical', () => {
      const creditTrade = {
        plannedLegs: [
          {
            id: 'l1',
            roleIndex: 0,
            side: 'Short' as const,
            instrument: 'Call' as const,
            relativeQuantity: 1,
            optionContract: c100,
            selectionCriteria: null,
            plannedQuantity: ExactNumber.toJSON(fromInteger(1)),
          },
          {
            id: 'l2',
            roleIndex: 1,
            side: 'Long' as const,
            instrument: 'Call' as const,
            relativeQuantity: 1,
            optionContract: c110,
            selectionCriteria: null,
            plannedQuantity: ExactNumber.toJSON(fromInteger(1)),
          },
        ],
        structureCashflow: 'Credit' as const,
      };
      const derived = deriveTradePosition({
        storedLifecycleState: 'Planned',
        plan: {
          instrumentKind: 'Option',
          positionSide: 'Short',
          multiplier: 100,
          structureCashflow: 'Credit',
          plannedLegs: creditTrade.plannedLegs,
          plannedQuantity: ExactNumber.toJSON(fromInteger(1)),
          intendedEntryPrice: ExactNumber.toJSON(fromDecimalString('2.30')),
          stopPrice: ExactNumber.toJSON(fromDecimalString('4.60')),
          targetPrice: ExactNumber.toJSON(fromDecimalString('0.50')),
        },
        originalPlannedRisk: ExactNumber.toJSON(fromDecimalString('770.00')),
        executions: [],
        calendar: nyseSessionCalendar,
      });
      expect(
        formatSpreadSummaryLabel(
          creditTrade,
          derived,
          nyseSessionCalendar.formatSessionDateShort,
        ),
      ).toBe('Fri, Dec 18 $100/$110 Call Credit');
    });

    it('surfaces non-blocking InvertedNetSpread warning on DailyReview.open while still allowing Save', async () => {
      const h = await createTestJournalHarness('2026-11-11T22:00:00.000Z');
      const { trade, leg1, leg2 } = await openSampleSpread(h);
      await h.marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: [
          { symbol: 'AAPL', sessionDate: '2026-11-11', price: '104.00', intent: 'Initial' },
          { symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
          { symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-11', price: '2.50', intent: 'Initial' },
        ],
      });

      const opened = await h.dailyReview.open('2026-11-11');
      const item = opened.trades.find((t) => t.tradeId === trade.id)!;
      expect(item.spreadMarkWarning).toEqual({
        code: 'InvertedNetSpread',
        netSpreadMark: fromDecimalString('-0.50'),
        netSpreadMarkDisplay: '-$0.50',
        spreadWidthDisplay: '$10.00',
        message: 'Net spread mark (-$0.50) is negative — verify option leg marks for inversion.',
      });

      const saveRes = await h.dailyReview.save({
        kind: 'SaveTradeAction',
        reviewDate: '2026-11-11',
        tradeId: trade.id,
        action: 'Hold',
        reason: 'Wide quotes at close',
        expectedSnapshot: opened.expectedSnapshot,
      });
      expect(saveRes.status).toBe('Saved');
    });
  });

  it('Bucket 2: enforces multi-leg SettlementDue on expiration date and leaves store untouched on rejected Save', async () => {
    const h = await createTestJournalHarness('2026-11-20T22:00:00.000Z');
    const { trade } = await openSampleSpread(h, {
      expirationDate: '2026-11-20',
      economicTime: '2026-11-11T15:00:00.000Z',
      fillTime: '2026-11-11T15:10:00.000Z',
    });

    const expView = await h.dailyReview.open('2026-11-20');
    const item = expView.trades.find((t) => t.tradeId === trade.id)!;
    expect(item.evaluation.availability).toBe('SettlementDue');
    expect(item.settlementDue).toEqual({
      contractLabel: 'AAPL 20 Nov 2026 $100 Call / AAPL 20 Nov 2026 $110 Call',
      quantityDisplay: '2 spreads',
      expirationDate: '2026-11-20',
      expirationDateShort: 'Fri, Nov 20',
      expiredPast: false,
    });
    expect(expView.daySummary.tomorrowItems).toContain(
      'AAPL 20 Nov 2026 $100 Call / AAPL 20 Nov 2026 $110 Call expired Fri, Nov 20 — explicit settlement required.',
    );

    const snapBefore = await snapshotAllStores(h.persistence);
    const rejected = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-20',
      tradeId: trade.id,
      action: 'Hold',
      expectedSnapshot: expView.expectedSnapshot,
    });
    expect(rejected).toEqual({
      status: 'Rejected',
      message:
        'Settlement Due: AAPL 20 Nov 2026 $100 Call / AAPL 20 Nov 2026 $110 Call reached expiration and requires explicit settlement rather than a Daily Action.',
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(snapBefore);
  });

  it('Bucket 2: detects exact spread-unit staleExit after prior Exit + partial Credit spread close', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const { trade, leg1, leg2 } = await openSampleSpread(h, {
      strategyId: VERTICAL_PUT_CREDIT_STRATEGY_ID,
      intendedEntryPrice: '3.50',
      spreadStopPrice: '6.00',
      spreadTargetPrice: '1.00',
    });
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '103.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '8.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '103.50', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '1.90', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-12', price: '8.30', intent: 'Initial' },
      ],
    });

    const rev11 = await h.dailyReview.open('2026-11-11');
    const save11 = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-11',
      tradeId: trade.id,
      action: 'Exit',
      reason: 'Spread hit stop $6.00',
      expectedSnapshot: rev11.expectedSnapshot,
    });
    expect(save11.status).toBe('Saved');

    // Close 1 of 2 Credit Spreads on Nov 12 -> staleExit must count 1 spread closed (not 2 contracts across legs)
    await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-12T15:30:00.000Z',
      executions: [
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg1.id,
          optionContract: leg1.optionContract!,
          side: 'Sell',
          quantity: '1',
          fillPrice: '1.90',
          fee: '0',
        },
        {
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: leg2.id,
          optionContract: leg2.optionContract!,
          side: 'Buy',
          quantity: '1',
          fillPrice: '8.30',
          fee: '0',
        },
      ],
      reflection: { kind: 'Defer' },
    });

    const rev12 = await h.dailyReview.open('2026-11-12');
    const item12 = rev12.trades.find((t) => t.tradeId === trade.id)!;
    expect(item12.staleExit).toEqual({
      priorReviewDate: '2026-11-11',
      priorReviewDateShort: 'Wed, Nov 11',
      priorAction: 'Exit',
      priorReason: 'Spread hit stop $6.00',
      soldSinceDisplay: 'Closed 1 spread since.',
    });
  });

  it('Bucket 2: increments holdPastStopStreak via DailyReview.open across consecutive Spread stop-breached Hold DTRs', async () => {
    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z');
    const { trade, leg1, leg2 } = await openSampleSpread(h, {
      strategyId: VERTICAL_PUT_CREDIT_STRATEGY_ID,
      intendedEntryPrice: '3.50',
      spreadStopPrice: '6.00',
      spreadTargetPrice: '1.00',
    });
    const occ100 = leg1.optionContract!.occKey;
    const occ110 = leg2.optionContract!.occKey;

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '103.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-11', price: '8.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-12', price: '103.50', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-12', price: '1.90', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-12', price: '8.30', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-13', price: '104.00', intent: 'Initial' },
        { symbol: occ100, sessionDate: '2026-11-13', price: '1.80', intent: 'Initial' },
        { symbol: occ110, sessionDate: '2026-11-13', price: '8.10', intent: 'Initial' },
      ],
    });

    const rev11 = await h.dailyReview.open('2026-11-11');
    await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-11',
      tradeId: trade.id,
      action: 'Hold',
      reason: 'Hold day 1 past stop',
      expectedSnapshot: rev11.expectedSnapshot,
    });
    const rev12 = await h.dailyReview.open('2026-11-12');
    await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-12',
      tradeId: trade.id,
      action: 'Hold',
      reason: 'Hold day 2 past stop',
      expectedSnapshot: rev12.expectedSnapshot,
    });

    const rev13 = await h.dailyReview.open('2026-11-13');
    const item13 = rev13.trades.find((t) => t.tradeId === trade.id)!;
    expect(item13.holdPastStopStreak).toBe(2);
    expect(item13.planCheck.exitFollowsPlan).toBe(false);
  });

  it('Bucket 5 (property): checkSpreadMarksSanity flags < 0 as InvertedNetSpread, > width as ExceedsSpreadWidth, and [0, width] as clean across arbitrary vertical spreads', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 400 }),
        fc.integer({ min: 1, max: 100 }),
        fc.constantFrom('Debit' as const, 'Credit' as const),
        fc.integer({ min: 1, max: 10000 }),
        fc.integer({ min: 1, max: 10000 }),
        (lowStrikeInt, widthInt, cashflow, longCents, shortCents) => {
          const highStrikeInt = lowStrikeInt + widthInt;
          const longSpecRes = buildValidatedOptionContractSpec({
            underlyingSymbol: 'QQQ',
            expirationDate: '2026-12-18',
            strike: String(lowStrikeInt),
            right: 'Call',
          });
          const shortSpecRes = buildValidatedOptionContractSpec({
            underlyingSymbol: 'QQQ',
            expirationDate: '2026-12-18',
            strike: String(highStrikeInt),
            right: 'Call',
          });
          if (!longSpecRes.ok || !shortSpecRes.ok) {
            throw new Error('Expected valid specs');
          }
          const longSpec = longSpecRes.spec;
          const shortSpec = shortSpecRes.spec;
          const longPrice = div(fromInteger(longCents), fromInteger(100));
          const shortPrice = div(fromInteger(shortCents), fromInteger(100));
          const expectedNet =
            cashflow === 'Debit' ? sub(longPrice, shortPrice) : sub(shortPrice, longPrice);
          const width = fromInteger(widthInt);

          const warning = checkSpreadMarksSanity({
            legs: [
              { optionContract: longSpec, positionSide: 'Long', openQuantity: fromInteger(1) },
              { optionContract: shortSpec, positionSide: 'Short', openQuantity: fromInteger(1) },
            ],
            priceMap: new Map([
              [longSpec.occKey, longPrice],
              [shortSpec.occKey, shortPrice],
            ]),
            structureCashflow: cashflow,
          });

          if (isNegative(expectedNet)) {
            expect(warning?.code).toBe('InvertedNetSpread');
            expect(warning?.netSpreadMark).toEqual(expectedNet);
          } else if (cmp(expectedNet, width) > 0) {
            expect(warning?.code).toBe('ExceedsSpreadWidth');
            expect(warning?.netSpreadMark).toEqual(expectedNet);
          } else {
            expect(warning).toBeNull();
          }
        },
      ),
    );
  });
});
