import { describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createPersistenceSeam, type ReadTxHandle } from '../../src/persistence/idb';
import { ExactNumber, fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { createTradeRecord } from '../../src/trade-record/trade-record';
import { createTestJournalHarness } from '../helpers/workspace-harness';
import { snapshotAllStores } from '../helpers/store-snapshot';

describe('TradeRecord seam', () => {
  it('returns null and empty list on an uninitialized workspace', async () => {
    const persistence = createPersistenceSeam({
      indexedDB: new IDBFactory(),
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const tradeRecord = createTradeRecord({ persistence });

    expect(await tradeRecord.getRecord('trade_missing')).toBeNull();
    expect(await tradeRecord.queryRecords({})).toEqual({ items: [] });
    expect(await tradeRecord.queryRecords({ lifecycleState: 'Open' })).toEqual({ items: [] });
  });

  describe('Deep TradeRecord in-tx seam', () => {
    it('loads only matching lifecycleState trades and their executions via by_lifecycle and by_trade indexes without scanning Closed/Planned trades', async () => {
      const h = await createTestJournalHarness('2026-11-23T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });

      const plannedId = await h.createPlannedLongStock({
        symbol: 'AAPL',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:30:00.000Z',
      });
      const open = await h.openLongStock({
        symbol: 'NVDA',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:35:00.000Z',
        fillPrice: '50.00',
      });
      const closed = await h.openLongStock({
        symbol: 'MSFT',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:35:00.000Z',
        fillPrice: '50.00',
      });
      await h.closeLongStock({
        tradeId: closed.tradeId,
        expectedFactRevision: closed.factRevision,
        economicTime: '2026-11-23T15:00:00.000Z',
        fillPrice: '56.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });

      const batch = await h.persistence.runReadTransaction(
        ['trades', 'executions', 'proj_trade_analysis_input'],
        async (tx) => {
          const getAllSpy = vi.spyOn(tx, 'getAll');
          const getAllByIndexSpy = vi.spyOn(tx, 'getAllByIndex');
          const wrappedTx: ReadTxHandle = tx;
          const res = await tradeRecord.loadTradesWithExecutionsInTx(wrappedTx, {
            lifecycleState: 'Open',
            includeProjections: true,
          });
          expect(getAllSpy).not.toHaveBeenCalled();
          expect(getAllByIndexSpy).toHaveBeenCalledWith('trades', 'by_lifecycle', 'Open');
          expect(getAllByIndexSpy).toHaveBeenCalledWith('executions', 'by_trade', open.tradeId);
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'executions',
            'by_trade',
            closed.tradeId,
          );
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'executions',
            'by_trade',
            plannedId,
          );
          return res;
        },
      );

      expect(batch.trades.map((t) => t.id)).toEqual([open.tradeId]);
      expect(batch.executionsByTrade.get(open.tradeId)).toHaveLength(1);
      expect(batch.projectionsByTrade.get(open.tradeId)?.lifecycleState).toBe('Open');
      expect((await tradeRecord.getRecord(open.tradeId))?.facts).toHaveLength(1);
      expect((await tradeRecord.queryRecords({ lifecycleState: 'Closed' })).items.map((t) => t.id)).toEqual([
        closed.tradeId,
      ]);
    });

    it('reconciles lot_matches, non-StopDiscipline deviations, and proj_trade_analysis_input atomically inside caller transaction', async () => {
      const h = await createTestJournalHarness('2026-11-23T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });
      const { tradeId, factRevision } = await h.openLongStock({
        symbol: 'NVDA',
        qty: '100',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:35:00.000Z',
        fillPrice: '50.00',
      });

      // Seed an existing StopDiscipline deviation + stale EntrySize deviation + stale LotMatch
      await h.persistence.runWriteTransaction(['deviations', 'lot_matches'], (tx) => {
        tx.put('deviations', {
          id: 'dev-stop-keep',
          tradeId,
          kind: 'StopDiscipline',
          message: 'Held past stop on Nov 23',
          recordedAt: '2026-11-23T15:00:00.000Z',
        });
        tx.put('deviations', {
          id: 'dev-entry-stale',
          tradeId,
          kind: 'EntrySize',
          message: 'Old deviation',
          recordedAt: '2026-11-23T15:00:00.000Z',
        });
        tx.put('lot_matches', {
          id: 'lm-stale',
          tradeId,
          openingExecutionId: 'exec-old',
          disposalExecutionId: 'exec-disp-old',
          matchedQuantity: ExactNumber.toJSON(fromInteger(10)),
          recordedAt: '2026-11-23T15:00:00.000Z',
        });
      });

      const txOut = await h.persistence.runWriteTransaction(
        [
          'trades',
          'trade_facts',
          'position_changes',
          'executions',
          'lot_matches',
          'deviations',
          'proj_trade_analysis_input',
        ],
        async (tx) => {
          const bundle = (await tradeRecord.loadTradeBundleInTx(tx, tradeId, {
            includeLotMatches: true,
            includeDeviations: true,
          }))!;
          const openExecId = bundle.executions[0]!.id;
          return tradeRecord.stagePositionChangeFactsInTx(tx, {
            trade: bundle.trade,
            expectedFactRevision: factRevision,
            positionChange: {
              id: 'pc-stage-1',
              tradeId,
              recordedSequence: factRevision + 1,
              economicTime: '2026-11-23T16:00:00.000Z',
              executionIds: ['exec-sell-stage'],
              recordedAt: '2026-11-23T16:00:00.000Z',
            },
            newExecutions: [
              {
                id: 'exec-sell-stage',
                tradeId,
                positionChangeId: 'pc-stage-1',
                side: 'Sell',
                quantity: ExactNumber.toJSON(fromInteger(100)),
                fillPrice: ExactNumber.toJSON(fromDecimalString('56.00')),
                fee: ExactNumber.toJSON(fromInteger(0)),
                plannedLegIntent: 'PlannedLeg',
                economicTime: '2026-11-23T16:00:00.000Z',
                recordedSequence: factRevision + 1,
                recordedAt: '2026-11-23T16:00:00.000Z',
              },
            ],
            allExecutionsCount: 2,
            derived: {
              derivedLifecycleState: 'Closed',
              openShares: fromInteger(0),
              openSharesDisplay: '0',
              openLots: [],
              lotMatches: [
                {
                  openingExecutionId: openExecId,
                  disposalExecutionId: 'exec-sell-stage',
                  matchedQuantity: fromInteger(100),
                  openingFillPrice: fromInteger(50),
                  disposalFillPrice: fromInteger(56),
                  allocatedOpenFee: fromInteger(0),
                  allocatedDisposalFee: fromInteger(0),
                  realizedPnl: fromInteger(600),
                  openedAtEconomicTime: bundle.executions[0]!.economicTime,
                  disposedAtEconomicTime: '2026-11-23T16:00:00.000Z',
                },
              ],
              deviations: [{ kind: 'UnplannedExposure', message: 'Reconciled deviation' }],
              terminalDisposition: 'Closed via sale of 100 shares',
            } as unknown as Parameters<typeof tradeRecord.stagePositionChangeFactsInTx>[1]['derived'],
            existingLotMatches: bundle.lotMatches,
            existingDeviations: bundle.deviations,
            closeReasonId: h.closeReasonIds.targetReached,
            closedAt: '2026-11-23T16:00:00.000Z',
            nowIso: '2026-11-23T16:00:00.000Z',
            generateId: (prefix) => `${prefix}_test_1`,
          });
        },
      );

      expect(txOut.status).toBe('Committed');
      if (txOut.status !== 'Committed' || !txOut.value.ok) return;
      expect(txOut.value.updatedTrade.factRevision).toBe(3);
      expect(txOut.value.updatedTrade.lifecycleState).toBe('Closed');

      const afterBundle = await h.persistence.runReadTransaction(
        ['trades', 'executions', 'lot_matches', 'deviations', 'proj_trade_analysis_input'],
        async (tx) => ({
          bundle: await tradeRecord.loadTradeBundleInTx(tx, tradeId, {
            includeLotMatches: true,
            includeDeviations: true,
          }),
          proj: await tx.get('proj_trade_analysis_input', tradeId),
        }),
      );
      expect(afterBundle.bundle?.lotMatches.map((m) => m.disposalExecutionId)).toEqual([
        'exec-sell-stage',
      ]);
      expect(afterBundle.bundle?.deviations.map((d) => d.id)).toEqual([
        'dev-stop-keep',
        'dev_test_1',
      ]);
      expect(afterBundle.proj?.factRevision).toBe(3);
      expect(afterBundle.proj?.lifecycleState).toBe('Closed');
    });

    it('rejects stale expectedFactRevision with FactRevisionConflict and zero writes via snapshotAllStores', async () => {
      const h = await createTestJournalHarness('2026-11-23T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });
      const { tradeId } = await h.openLongStock({
        symbol: 'NVDA',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:35:00.000Z',
        fillPrice: '50.00',
      });

      const before = await snapshotAllStores(h.persistence);
      const txOut = await h.persistence.runWriteTransaction(
        [
          'trades',
          'position_changes',
          'executions',
          'lot_matches',
          'deviations',
          'proj_trade_analysis_input',
        ],
        async (tx) => {
          const bundle = (await tradeRecord.loadTradeBundleInTx(tx, tradeId))!;
          return tradeRecord.stagePositionChangeFactsInTx(tx, {
            trade: bundle.trade,
            expectedFactRevision: 1, // stale (actual is 2)
            positionChange: {
              id: 'pc-stale',
              tradeId,
              recordedSequence: 2,
              economicTime: '2026-11-23T15:00:00.000Z',
              executionIds: [],
              recordedAt: '2026-11-23T15:00:00.000Z',
            },
            newExecutions: [],
            allExecutionsCount: 1,
            derived: {
              derivedLifecycleState: 'Open',
              openShares: fromInteger(100),
              openSharesDisplay: '100',
              openLots: [],
              lotMatches: [],
              deviations: [],
              terminalDisposition: null,
            } as unknown as Parameters<typeof tradeRecord.stagePositionChangeFactsInTx>[1]['derived'],
            existingLotMatches: [],
            existingDeviations: [],
            nowIso: '2026-11-23T15:00:00.000Z',
            generateId: (prefix) => `${prefix}_unused`,
          });
        },
      );

      expect(txOut.status).toBe('Committed');
      if (txOut.status === 'Committed') {
        expect(txOut.value).toEqual({
          ok: false,
          reason: 'FactRevisionConflict',
          currentRevision: 2,
        });
      }
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    });

    it('selects latest PlanVersionFactRecord in loadDailyReviewTradesInTx by recordedSequence rather than recordedAt', async () => {
      const h = await createTestJournalHarness('2026-11-23T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });
      const { tradeId } = await h.openLongStock({
        symbol: 'NVDA',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-23T14:35:00.000Z',
        fillPrice: '50.00',
      });

      await h.persistence.runWriteTransaction(['trade_facts'], async (tx) => {
        const existingFacts = await tx.getAllByIndex('trade_facts', 'by_trade', tradeId);
        const initialPlan = existingFacts.find((f) => f.kind === 'PlanVersion')!;
        tx.put('trade_facts', {
          ...initialPlan,
          recordedAt: '2026-11-24T10:00:00.000Z',
        });
        tx.put('trade_facts', {
          ...initialPlan,
          id: 'fact-newer-seq',
          recordedSequence: initialPlan.recordedSequence + 5,
          recordedAt: '2026-11-23T14:31:00.000Z',
          thesis: 'Sequence 6 updated thesis',
        });
      });

      const batch = await h.persistence.runReadTransaction(
        ['trades', 'executions', 'trade_facts', 'position_changes', 'deviations'],
        (tx) => tradeRecord.loadDailyReviewTradesInTx(tx),
      );
      expect(batch.latestPlanFactByTrade.get(tradeId)?.id).toBe('fact-newer-seq');
      expect(batch.omittedClosedCount).toBe(0);
    });

    it('bounds loadDailyReviewTradesInTx to Open, post/on-cutoff Closed, and includeTradeIds without reading omitted Closed children', async () => {
      const h = await createTestJournalHarness('2026-11-18T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });

      const openTrade = await h.openLongStock({
        symbol: 'NVDA',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '50.00',
      });
      const oldOmitted = await h.openLongStock({
        symbol: 'AAPL',
        entry: '100.00',
        stop: '95.00',
        target: '110.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '100.00',
      });
      await h.closeLongStock({
        tradeId: oldOmitted.tradeId,
        expectedFactRevision: oldOmitted.factRevision,
        economicTime: '2026-11-18T16:00:00.000Z',
        fillPrice: '110.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });
      const oldDebtIncluded = await h.openLongStock({
        symbol: 'META',
        entry: '200.00',
        stop: '190.00',
        target: '220.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '200.00',
      });
      await h.closeLongStock({
        tradeId: oldDebtIncluded.tradeId,
        expectedFactRevision: oldDebtIncluded.factRevision,
        economicTime: '2026-11-18T16:00:00.000Z',
        fillPrice: '220.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });
      const onCutoffClosed = await h.openLongStock({
        symbol: 'MSFT',
        entry: '300.00',
        stop: '290.00',
        target: '320.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '300.00',
      });
      await h.closeLongStock({
        tradeId: onCutoffClosed.tradeId,
        expectedFactRevision: onCutoffClosed.factRevision,
        economicTime: '2026-11-20T16:00:00.000Z',
        fillPrice: '320.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });

      const bounded = await h.persistence.runReadTransaction(
        ['trades', 'executions', 'trade_facts', 'position_changes', 'deviations'],
        async (tx) => {
          const getAllByIndexSpy = vi.spyOn(tx, 'getAllByIndex');
          const res = await tradeRecord.loadDailyReviewTradesInTx(tx, {
            reviewDate: '2026-11-20',
            includeTradeIds: new Set([oldDebtIncluded.tradeId]),
          });
          expect(getAllByIndexSpy).toHaveBeenCalledWith('executions', 'by_trade', openTrade.tradeId);
          expect(getAllByIndexSpy).toHaveBeenCalledWith(
            'executions',
            'by_trade',
            oldDebtIncluded.tradeId,
          );
          expect(getAllByIndexSpy).toHaveBeenCalledWith(
            'executions',
            'by_trade',
            onCutoffClosed.tradeId,
          );
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'executions',
            'by_trade',
            oldOmitted.tradeId,
          );
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'trade_facts',
            'by_trade',
            oldOmitted.tradeId,
          );
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'position_changes',
            'by_trade',
            oldOmitted.tradeId,
          );
          expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
            'deviations',
            'by_trade',
            oldOmitted.tradeId,
          );
          return res;
        },
      );

      expect(bounded.omittedClosedCount).toBe(1);
      expect(bounded.trades.map((t) => t.id).sort()).toEqual(
        [oldDebtIncluded.tradeId, onCutoffClosed.tradeId, openTrade.tradeId].sort(),
      );
    });

    it('loads only Open and post-cutoff Closed trades in loadOpenTradesAtCutoffInTx without scanning prior Closed children', async () => {
      const h = await createTestJournalHarness('2026-11-18T14:30:00.000Z');
      const tradeRecord = createTradeRecord({ persistence: h.persistence });

      const openTrade = await h.openLongStock({
        symbol: 'NVDA',
        entry: '50.00',
        stop: '47.00',
        target: '56.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '50.00',
      });
      const closedOnCutoff = await h.openLongStock({
        symbol: 'AAPL',
        entry: '100.00',
        stop: '95.00',
        target: '110.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '100.00',
      });
      await h.closeLongStock({
        tradeId: closedOnCutoff.tradeId,
        expectedFactRevision: closedOnCutoff.factRevision,
        economicTime: '2026-11-20T16:00:00.000Z',
        fillPrice: '110.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });
      const closedAfterCutoff = await h.openLongStock({
        symbol: 'MSFT',
        entry: '300.00',
        stop: '290.00',
        target: '320.00',
        economicTime: '2026-11-18T15:00:00.000Z',
        fillPrice: '300.00',
      });
      await h.closeLongStock({
        tradeId: closedAfterCutoff.tradeId,
        expectedFactRevision: closedAfterCutoff.factRevision,
        economicTime: '2026-11-23T16:00:00.000Z',
        fillPrice: '320.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });

      const batch = await h.persistence.runReadTransaction(['trades', 'executions'], async (tx) => {
        const getAllSpy = vi.spyOn(tx, 'getAll');
        const getAllByIndexSpy = vi.spyOn(tx, 'getAllByIndex');
        const res = await tradeRecord.loadOpenTradesAtCutoffInTx(tx, '2026-11-20');
        expect(getAllSpy).not.toHaveBeenCalled();
        expect(getAllByIndexSpy).toHaveBeenCalledWith('executions', 'by_trade', openTrade.tradeId);
        expect(getAllByIndexSpy).toHaveBeenCalledWith(
          'executions',
          'by_trade',
          closedAfterCutoff.tradeId,
        );
        expect(getAllByIndexSpy).not.toHaveBeenCalledWith(
          'executions',
          'by_trade',
          closedOnCutoff.tradeId,
        );
        return res;
      });

      expect(batch.trades.map((t) => t.id).sort()).toEqual(
        [closedAfterCutoff.tradeId, openTrade.tradeId].sort(),
      );
    });
  });
});
