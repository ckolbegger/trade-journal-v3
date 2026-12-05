import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LONG_CALL_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { fromDecimalString } from '../../src/shared/exact-number';
import {
  startLocalPricingServer,
  type LocalPricingServerHandle,
} from '../helpers/local-pricing-server';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

describe('DailyReview & TradeViews MarketData.app Provider Wiring (D10-09)', () => {
  let srv: LocalPricingServerHandle;

  beforeAll(async () => {
    srv = await startLocalPricingServer({ expectedApiKey: 'secret-token-xyz' });
  });

  afterAll(async () => {
    await srv.close();
  });

  beforeEach(() => {
    srv.clearFixtures();
    srv.setExpectedApiKey('secret-token-xyz');
  });

  async function setupOptionAndStockHarness(iso = '2026-11-12T22:00:00.000Z') {
    const h = await createTestJournalHarness(iso, { pricingBaseUrl: srv.baseUrl });
    const conf = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'secret-token-xyz',
    });
    expect(conf.status).toBe('Configured');

    const optConf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'AXIO',
      quantity: '2',
      intendedEntryPrice: '3.20',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '50',
      optionStopPrice: '1.50',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Earnings momentum',
        invalidation: 'Option under 1.50',
      },
    });
    if (optConf.status !== 'Confirmed') throw new Error('expected Confirmed');
    await h.workflows.recordPositionChange({
      tradeId: optConf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:05:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '3.20', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    return { h, optionTradeId: optConf.postCommit.trade.id };
  }

  it('auto-recovers missing Stock OHLC Bars & Option Marks on DailyReview.open and attaches OHLC bar onto trade replay', async () => {
    const ts = nyCloseEpochSec('2026-11-12');
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.25],
      h: [53.5],
      l: [49.9],
      c: [52.8],
      v: [1200000],
    });
    srv.setOptionQuotes('AXIO261218C00050000', {
      updated: [ts],
      bid: [4.1],
      ask: [4.3],
      mid: [4.2],
      last: [4.15],
    });

    const { h, optionTradeId } = await setupOptionAndStockHarness();
    const view = await h.dailyReview.open('2026-11-12');

    expect(view.providerStatus).toBe('Enabled');
    expect(view.providerDiagnostics).toEqual([]);
    expect(view.marks.every((m) => m.todayMarkDisplay !== null)).toBe(true);
    expect(view.completionState).toBe('Incomplete');

    const stockRow = view.marks.find((m) => m.symbol === 'AXIO');
    const optRow = view.marks.find((m) => m.symbol === 'AXIO261218C00050000');
    expect(stockRow?.todayMarkSource).toBe('Provider');
    expect(stockRow?.todayMarkDisplay).toBe('$52.80');
    expect(stockRow?.optionRight).toBeNull();
    expect(stockRow?.optionStrike).toBeNull();

    expect(optRow?.todayMarkSource).toBe('Provider');
    expect(optRow?.todayMarkDisplay).toBe('$4.20');
    expect(optRow?.optionRight).toBe('Call');
    expect(optRow?.optionStrike).toEqual(fromDecimalString('50'));

    const tradeItem = view.trades.find((t) => t.tradeId === optionTradeId)!;
    expect(tradeItem.isResolvedForToday).toBe(true);
    const pt = tradeItem.replay.sessions[0]!;
    expect(pt.mark).toEqual(fromDecimalString('52.8'));
    expect(pt.bar?.open).toEqual(fromDecimalString('50.25'));
    expect(pt.bar?.high).toEqual(fromDecimalString('53.5'));
    expect(pt.bar?.low).toEqual(fromDecimalString('49.9'));
    expect(pt.bar?.close).toEqual(fromDecimalString('52.8'));
    expect(pt.bar?.tone).toBe('up');
    expect(pt.bar?.openDisplay).toBe('$50.25');
    expect(pt.bar?.closeDisplay).toBe('$52.80');
  });

  it('supports forceRefresh while preserving sticky Manual Override Mark provenance (AC-MARK-002)', async () => {
    const ts = nyCloseEpochSec('2026-11-12');
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.0],
      l: [49.5],
      c: [51.25],
      v: [900000],
    });

    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    // Override with Manual Mark
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'AXIO',
      sessionDate: '2026-11-12',
      price: '51.99',
      intent: 'Override',
    });

    // Recover initial DailyBar first so forceRefresh truly overwrites an existing cached bar
    const initial = await h.dailyReview.open('2026-11-12');
    expect(initial.trades[0]?.replay.sessions[0]?.bar?.close).toEqual(fromDecimalString('51.25'));

    // Upstream Bar close revises to $52.40
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.8],
      l: [49.5],
      c: [52.4],
      v: [950000],
    });

    const refreshed = await h.dailyReview.open('2026-11-12', { forceRefresh: true });
    const stockRow = refreshed.marks.find((m) => m.symbol === 'AXIO');
    expect(stockRow?.todayMarkSource).toBe('Manual');
    expect(stockRow?.todayMarkDisplay).toBe('$51.99');

    // DailyBar is still refreshed honestly while Mark stays Manual $51.99
    expect(refreshed.trades[0]?.replay.sessions[0]?.mark).toEqual(fromDecimalString('51.99'));
    expect(refreshed.trades[0]?.replay.sessions[0]?.bar?.high).toEqual(fromDecimalString('52.8'));
    expect(refreshed.trades[0]?.replay.sessions[0]?.bar?.close).toEqual(fromDecimalString('52.4'));
  });

  it('leaves DailyReview.open functional with zero HTTP requests when provider is Disabled or NeedsSetup', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    const disabledView = await h.dailyReview.open('2026-11-12');
    expect(disabledView.providerStatus).toBe('Disabled');
    expect(disabledView.providerDiagnostics).toEqual([]);
    expect(disabledView.marks[0]?.todayMarkSource).toBeNull();
    expect(srv.requests).toHaveLength(0);

    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    await h.localSecrets.deleteSecret('marketdata_app');

    const needsSetupView = await h.dailyReview.open('2026-11-12');
    expect(needsSetupView.providerStatus).toBe('NeedsSetup');
    expect(srv.requests).toHaveLength(0);
  });

  it('surfaces partial provider failure as transient providerDiagnostics without blocking Review or writing Acknowledgments (AC-MARK-005)', async () => {
    const ts = nyCloseEpochSec('2026-11-12');
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.0],
      l: [49.0],
      c: [51.5],
      v: [500000],
    });
    srv.setOptionQuotes('AXIO261218C00050000', {
      statusCode: 500,
      body: { s: 'error', errmsg: 'Upstream down' },
    });

    const { h } = await setupOptionAndStockHarness();
    const view = await h.dailyReview.open('2026-11-12');

    expect(view.providerStatus).toBe('Enabled');
    expect(view.providerDiagnostics).toHaveLength(1);
    expect(view.providerDiagnostics[0]?.symbol).toBe('AXIO261218C00050000');
    expect(view.providerDiagnostics[0]?.code).toBe('UpstreamError');

    const stockRow = view.marks.find((m) => m.symbol === 'AXIO');
    const optRow = view.marks.find((m) => m.symbol === 'AXIO261218C00050000');
    expect(stockRow?.todayMarkDisplay).toBe('$51.50');
    expect(optRow?.todayMarkDisplay).toBeNull();
    expect(optRow?.todayUnavailableAcknowledged).toBe(false);
  });

  it('keeps DailyReview.open read-only with zero HTTP calls when autoRecover is false even when Enabled', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    const opened = await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    srv.requests.length = 0;
    const beforeOpen = await snapshotAllStores(h.persistence);
    const view = await h.dailyReview.open('2026-11-12', { autoRecover: false });
    const item = view.trades.find((t) => t.tradeId === opened.tradeId) ?? null;
    expect(item?.tradeId).toBe(opened.tradeId);
    expect(srv.requests).toHaveLength(0);
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeOpen);
  });

  it('threads persisted market_bars into TradeViews.replayTrade and closed-trade DailyReview replays (AC-MARK-004)', async () => {
    const ts = nyCloseEpochSec('2026-11-12');
    srv.setStockCandles('AXIO', {
      t: [ts],
      o: [50.0],
      h: [52.5],
      l: [49.5],
      c: [52.0],
      v: [800000],
    });

    const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    const opened = await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    // Recover Bar for Nov 12, then enter a manual close-only Mark for Nov 13 before closing
    await h.dailyReview.open('2026-11-12');
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'AXIO',
      sessionDate: '2026-11-13',
      price: '56.25',
      intent: 'Initial',
    });
    await h.closeLongStock({
      tradeId: opened.tradeId,
      expectedFactRevision: opened.factRevision,
      economicTime: '2026-11-13T16:00:00.000Z',
      fillPrice: '56.25',
      deferReflection: true,
    });

    const replayView = await h.views.replayTrade(opened.tradeId);
    expect(replayView.status).toBe('Ready');
    if (replayView.status === 'Ready') {
      const [s0, s1] = replayView.view.replay.sessions;
      expect(s0?.bar?.open).toEqual(fromDecimalString('50'));
      expect(s0?.bar?.high).toEqual(fromDecimalString('52.5'));
      expect(s0?.bar?.low).toEqual(fromDecimalString('49.5'));
      expect(s0?.bar?.close).toEqual(fromDecimalString('52'));
      expect(s1?.mark).toEqual(fromDecimalString('56.25'));
      expect(s1?.bar).toBeNull();
    }

    const reviewWithClosed = await h.dailyReview.open('2026-11-13');
    const closedItem = reviewWithClosed.closedTrades.find((c) => c.tradeId === opened.tradeId);
    expect(closedItem?.replay?.sessions[0]?.bar?.highDisplay).toBe('$52.50');
    expect(closedItem?.replay?.sessions[1]?.bar).toBeNull();
  });

  it('degrades gracefully when marketData.recover rejects during DailyReview.open without blocking the review', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    h.marketData.recover = async () => {
      throw new Error('Unexpected recovery failure');
    };

    const view = await h.dailyReview.open('2026-11-12');
    expect(view.providerStatus).toBe('Enabled');
    expect(view.marks[0]?.symbol).toBe('AXIO');
    expect(view.marks[0]?.todayMarkDisplay).toBeNull();
    expect(view.providerDiagnostics).toHaveLength(1);
    expect(view.providerDiagnostics[0]?.code).toBe('UpstreamError');
    expect(view.providerDiagnostics[0]?.message).toContain('Unexpected recovery failure');
  });

  it('makes zero HTTP requests when DailyReview.open is called with autoRecover: false', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'secret-token-xyz' });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    srv.requests.length = 0;
    const beforeAutoFalse = await snapshotAllStores(h.persistence);
    const view = await h.dailyReview.open('2026-11-12', { autoRecover: false });
    expect(view.providerStatus).toBe('Enabled');
    expect(view.marks[0]?.todayMarkDisplay).toBeNull();
    expect(srv.requests).toHaveLength(0);
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeAutoFalse);
  });

  it('degrades gracefully into providerDiagnostics when getProviderConfiguration rejects during DailyReview.open', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.openLongStock({
      symbol: 'AXIO',
      qty: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    h.marketData.getProviderConfiguration = async () => {
      throw new Error('Config read fault');
    };

    const view = await h.dailyReview.open('2026-11-12');
    expect(view.providerStatus).toBe('Disabled');
    expect(view.marks[0]?.symbol).toBe('AXIO');
    expect(view.providerDiagnostics).toHaveLength(1);
    expect(view.providerDiagnostics[0]?.code).toBe('UpstreamError');
    expect(view.providerDiagnostics[0]?.message).toContain('Config read fault');
  });
});
