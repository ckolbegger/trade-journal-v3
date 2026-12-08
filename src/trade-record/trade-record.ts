import { getExchangeDateForInstant } from '../market-data/session-calendar';
import type {
  PersistenceSeam,
  ReadTxHandle,
  WriteTxHandle,
} from '../persistence/idb';
import type {
  DeviationRecord,
  ExecutionRecord,
  LotMatchRecord,
  PlanVersionFactRecord,
  PositionChangeRecord,
  TradeAnalysisInputProjection,
  TradeFactRecord,
  TradeLifecycleState,
  TradeRecordRow,
} from '../shared/domain-records';
import { ExactNumber } from '../shared/exact-number';
import type { DerivedTradeState } from '../trade-analysis/derive';

export interface TradeRecordAggregate {
  readonly trade: TradeRecordRow;
  readonly facts: readonly TradeFactRecord[];
}

export interface TradeBundle {
  readonly trade: TradeRecordRow;
  readonly executions: readonly ExecutionRecord[];
  readonly facts: readonly TradeFactRecord[];
  readonly positionChanges: readonly PositionChangeRecord[];
  readonly lotMatches: readonly LotMatchRecord[];
  readonly deviations: readonly DeviationRecord[];
}

export interface TradesWithExecutionsBatch {
  readonly trades: readonly TradeRecordRow[];
  readonly executionsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>;
  readonly projectionsByTrade: ReadonlyMap<string, TradeAnalysisInputProjection>;
}

export interface DailyReviewTradesOptions {
  readonly reviewDate?: string;
  readonly includeTradeIds?: ReadonlySet<string>;
}

export interface DailyReviewTradesBatch {
  readonly trades: readonly TradeRecordRow[];
  readonly executionsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>;
  readonly latestPlanFactByTrade: ReadonlyMap<string, PlanVersionFactRecord>;
  readonly positionChangeEconomicTimeById: ReadonlyMap<string, string>;
  readonly activeStopDeviationsByTrade: ReadonlyMap<string, readonly DeviationRecord[]>;
  readonly omittedClosedCount: number;
}

export interface TradeRecord {
  getRecord(tradeId: string): Promise<TradeRecordAggregate | null>;
  queryRecords(filter?: {
    readonly lifecycleState?: TradeLifecycleState;
  }): Promise<{ readonly items: readonly TradeRecordRow[] }>;
  queryTradesByLifecycleInTx(
    tx: ReadTxHandle,
    lifecycleState?: TradeLifecycleState,
  ): Promise<TradeRecordRow[]>;
  loadTradesWithExecutionsInTx(
    tx: ReadTxHandle,
    filter?: {
      readonly lifecycleState?: TradeLifecycleState;
      readonly includeProjections?: boolean;
    },
  ): Promise<TradesWithExecutionsBatch>;
  /**
   * Loads all `Open` candidates plus `Closed` trades still open after `reviewDate` (or missing `closedAt`).
   * Callers apply per-execution date cutoff filtering against `reviewDate` on the returned candidates.
   */
  loadOpenTradesAtCutoffInTx(
    tx: ReadTxHandle,
    reviewDate: string,
  ): Promise<TradesWithExecutionsBatch>;
  loadTradeBundleInTx(
    tx: ReadTxHandle,
    tradeId: string,
    options?: {
      readonly includeExecutions?: boolean;
      readonly includeFacts?: boolean;
      readonly includePositionChanges?: boolean;
      readonly includeLotMatches?: boolean;
      readonly includeDeviations?: boolean;
    },
  ): Promise<TradeBundle | null>;
  loadDailyReviewTradesInTx(
    tx: ReadTxHandle,
    options?: DailyReviewTradesOptions,
  ): Promise<DailyReviewTradesBatch>;
  stagePlanConfirmationInTx(
    tx: WriteTxHandle,
    params: {
      readonly trade: TradeRecordRow;
      readonly planFact: PlanVersionFactRecord;
      readonly nowIso: string;
    },
  ): void;
  stagePositionChangeFactsInTx(
    tx: WriteTxHandle,
    params: {
      readonly trade: TradeRecordRow;
      readonly expectedFactRevision: number;
      readonly positionChange: PositionChangeRecord;
      readonly newExecutions: readonly ExecutionRecord[];
      readonly allExecutionsCount: number;
      readonly derived: DerivedTradeState;
      readonly existingLotMatches: readonly LotMatchRecord[];
      readonly existingDeviations: readonly DeviationRecord[];
      readonly closeReasonId?: string;
      readonly closedAt?: string;
      readonly nowIso: string;
      readonly generateId: (prefix: string) => string;
    },
  ):
    | { readonly ok: true; readonly updatedTrade: TradeRecordRow }
    | { readonly ok: false; readonly reason: 'FactRevisionConflict'; readonly currentRevision: number };
  stageStopDisciplineDeviationsInTx(
    tx: WriteTxHandle,
    devWrites: readonly DeviationRecord[],
  ): void;
}

function sortExecutions(list: readonly ExecutionRecord[]): ExecutionRecord[] {
  return [...list].sort((a, b) => {
    const byTime = a.economicTime.localeCompare(b.economicTime);
    return byTime !== 0 ? byTime : a.recordedSequence - b.recordedSequence;
  });
}

function lotMatchKey(
  openingExecutionId: string,
  disposalExecutionId: string,
  qty: { readonly num: string; readonly den: string },
): string {
  return `${openingExecutionId}::${disposalExecutionId}::${qty.num}/${qty.den}`;
}

export function createTradeRecord(options: {
  readonly persistence: PersistenceSeam;
}): TradeRecord {
  const { persistence } = options;

  async function queryTradesByLifecycleInTx(
    tx: ReadTxHandle,
    lifecycleState?: TradeLifecycleState,
  ): Promise<TradeRecordRow[]> {
    const raw = lifecycleState
      ? await tx.getAllByIndex('trades', 'by_lifecycle', lifecycleState)
      : await tx.getAll('trades');
    return [...raw].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function loadExecutionsForTradesInTx(
    tx: ReadTxHandle,
    trades: readonly TradeRecordRow[],
    includeProjections?: boolean,
  ): Promise<TradesWithExecutionsBatch> {
    const executionsByTrade = new Map<string, ExecutionRecord[]>();
    const projectionsByTrade = new Map<string, TradeAnalysisInputProjection>();

    await Promise.all(
      trades.map(async (t) => {
        const [execs, proj] = await Promise.all([
          tx.getAllByIndex('executions', 'by_trade', t.id),
          includeProjections
            ? tx.get('proj_trade_analysis_input', t.id)
            : Promise.resolve(undefined),
        ]);
        executionsByTrade.set(t.id, sortExecutions(execs));
        if (proj) {
          projectionsByTrade.set(t.id, proj);
        }
      }),
    );

    return { trades, executionsByTrade, projectionsByTrade };
  }

  return {
    queryTradesByLifecycleInTx,

    async getRecord(tradeId: string): Promise<TradeRecordAggregate | null> {
      return persistence.runReadTransaction(['trades', 'trade_facts'], async (tx) => {
        const trade = await tx.get('trades', tradeId);
        if (!trade) {
          return null;
        }
        const allFacts = await tx.getAllByIndex('trade_facts', 'by_trade', tradeId);
        const facts = [...allFacts].sort((a, b) => a.recordedSequence - b.recordedSequence);
        return { trade, facts };
      });
    },

    async queryRecords(filter = {}): Promise<{ readonly items: readonly TradeRecordRow[] }> {
      const items = await persistence.runReadTransaction(['trades'], (tx) =>
        queryTradesByLifecycleInTx(tx, filter.lifecycleState),
      );
      return { items };
    },

    async loadTradesWithExecutionsInTx(
      tx: ReadTxHandle,
      filter = {},
    ): Promise<TradesWithExecutionsBatch> {
      const trades = await queryTradesByLifecycleInTx(tx, filter.lifecycleState);
      return loadExecutionsForTradesInTx(tx, trades, filter.includeProjections);
    },

    async loadOpenTradesAtCutoffInTx(
      tx: ReadTxHandle,
      reviewDate: string,
    ): Promise<TradesWithExecutionsBatch> {
      const [openTrades, closedTrades] = await Promise.all([
        queryTradesByLifecycleInTx(tx, 'Open'),
        queryTradesByLifecycleInTx(tx, 'Closed'),
      ]);
      const postCutoffClosed = closedTrades.filter(
        (t) => !t.closedAt || getExchangeDateForInstant(new Date(t.closedAt)) > reviewDate,
      );
      return loadExecutionsForTradesInTx(tx, [...openTrades, ...postCutoffClosed], false);
    },

    async loadTradeBundleInTx(
      tx: ReadTxHandle,
      tradeId: string,
      opts = {},
    ): Promise<TradeBundle | null> {
      const trade = await tx.get('trades', tradeId);
      if (!trade) {
        return null;
      }
      const [execs, facts, pcs, lotMatches, deviations] = await Promise.all([
        opts.includeExecutions !== false
          ? tx.getAllByIndex('executions', 'by_trade', tradeId)
          : Promise.resolve([]),
        opts.includeFacts
          ? tx.getAllByIndex('trade_facts', 'by_trade', tradeId)
          : Promise.resolve([]),
        opts.includePositionChanges
          ? tx.getAllByIndex('position_changes', 'by_trade', tradeId)
          : Promise.resolve([]),
        opts.includeLotMatches
          ? tx.getAllByIndex('lot_matches', 'by_trade', tradeId)
          : Promise.resolve([]),
        opts.includeDeviations
          ? tx.getAllByIndex('deviations', 'by_trade', tradeId)
          : Promise.resolve([]),
      ]);
      return {
        trade,
        executions: sortExecutions(execs),
        facts: [...facts].sort((a, b) => a.recordedSequence - b.recordedSequence),
        positionChanges: [...pcs].sort((a, b) => a.recordedSequence - b.recordedSequence),
        lotMatches,
        deviations,
      };
    },

    async loadDailyReviewTradesInTx(
      tx: ReadTxHandle,
      options?: DailyReviewTradesOptions,
    ): Promise<DailyReviewTradesBatch> {
      const [openTrades, closedTrades] = await Promise.all([
        queryTradesByLifecycleInTx(tx, 'Open'),
        queryTradesByLifecycleInTx(tx, 'Closed'),
      ]);
      const reviewDate = options?.reviewDate;
      const includeTradeIds = options?.includeTradeIds;
      const keptClosed = reviewDate
        ? closedTrades.filter(
            (t) =>
              !t.closedAt ||
              includeTradeIds?.has(t.id) ||
              getExchangeDateForInstant(new Date(t.closedAt)) >= reviewDate,
          )
        : closedTrades;
      const omittedClosedCount = closedTrades.length - keptClosed.length;
      const trades = [...openTrades, ...keptClosed];
      const executionsByTrade = new Map<string, ExecutionRecord[]>();
      const latestPlanFactByTrade = new Map<string, PlanVersionFactRecord>();
      const positionChangeEconomicTimeById = new Map<string, string>();
      const activeStopDeviationsByTrade = new Map<string, DeviationRecord[]>();

      await Promise.all(
        trades.map(async (t) => {
          const [execs, facts, pcs, devs] = await Promise.all([
            tx.getAllByIndex('executions', 'by_trade', t.id),
            tx.getAllByIndex('trade_facts', 'by_trade', t.id),
            tx.getAllByIndex('position_changes', 'by_trade', t.id),
            tx.getAllByIndex('deviations', 'by_trade', t.id),
          ]);
          executionsByTrade.set(t.id, sortExecutions(execs));

          let latestFact: PlanVersionFactRecord | undefined;
          for (const f of facts) {
            if (!latestFact || f.recordedSequence > latestFact.recordedSequence) {
              latestFact = f;
            }
          }
          if (latestFact) {
            latestPlanFactByTrade.set(t.id, latestFact);
          }

          for (const pc of pcs) {
            positionChangeEconomicTimeById.set(pc.id, pc.economicTime);
          }

          const stopDevs = devs.filter((d) => !d.voided && d.kind === 'StopDiscipline');
          if (stopDevs.length > 0) {
            activeStopDeviationsByTrade.set(t.id, stopDevs);
          }
        }),
      );

      return {
        trades,
        executionsByTrade,
        latestPlanFactByTrade,
        positionChangeEconomicTimeById,
        activeStopDeviationsByTrade,
        omittedClosedCount,
      };
    },

    stagePlanConfirmationInTx(tx, params): void {
      tx.put('trades', params.trade);
      tx.put('trade_facts', params.planFact);
      tx.put('proj_trade_analysis_input', {
        tradeId: params.trade.id,
        factRevision: 1,
        lifecycleState: 'Planned',
        openSharesDisplay: '0',
        executionCount: 0,
        updatedAt: params.nowIso,
      });
    },

    stagePositionChangeFactsInTx(tx, params) {
      if (params.expectedFactRevision !== params.trade.factRevision) {
        return {
          ok: false,
          reason: 'FactRevisionConflict',
          currentRevision: params.trade.factRevision,
        };
      }

      const nextFactRevision = params.trade.factRevision + 1;
      const updatedTrade: TradeRecordRow = {
        ...params.trade,
        lifecycleState: params.derived.derivedLifecycleState,
        factRevision: nextFactRevision,
        updatedAt: params.nowIso,
        ...(params.derived.derivedLifecycleState === 'Closed'
          ? {
              closeReasonId: params.closeReasonId,
              closedAt: params.closedAt,
              terminalDisposition: params.derived.terminalDisposition ?? undefined,
            }
          : {}),
      };

      tx.put('trades', updatedTrade);
      tx.put('position_changes', params.positionChange);
      for (const exec of params.newExecutions) {
        tx.put('executions', exec);
      }

      const existingLmByKey = new Map(
        params.existingLotMatches.map((lm) => [
          lotMatchKey(lm.openingExecutionId, lm.disposalExecutionId, lm.matchedQuantity),
          lm,
        ]),
      );
      const desiredLmKeys = new Set<string>();
      for (const m of params.derived.lotMatches) {
        const qtyJson = ExactNumber.toJSON(m.matchedQuantity);
        const key = lotMatchKey(m.openingExecutionId, m.disposalExecutionId, qtyJson);
        desiredLmKeys.add(key);
        if (!existingLmByKey.has(key)) {
          tx.put('lot_matches', {
            id: params.generateId('lm'),
            tradeId: params.trade.id,
            openingExecutionId: m.openingExecutionId,
            disposalExecutionId: m.disposalExecutionId,
            matchedQuantity: qtyJson,
            recordedAt: params.nowIso,
          });
        }
      }
      for (const oldLm of params.existingLotMatches) {
        if (
          !desiredLmKeys.has(
            lotMatchKey(oldLm.openingExecutionId, oldLm.disposalExecutionId, oldLm.matchedQuantity),
          )
        ) {
          tx.delete('lot_matches', oldLm.id);
        }
      }

      for (const oldDev of params.existingDeviations) {
        if (oldDev.kind !== 'StopDiscipline') {
          tx.delete('deviations', oldDev.id);
        }
      }
      for (const dev of params.derived.deviations) {
        tx.put('deviations', {
          id: params.generateId('dev'),
          tradeId: params.trade.id,
          kind: dev.kind,
          message: dev.message,
          ...(dev.plannedLegId !== undefined ? { plannedLegId: dev.plannedLegId } : {}),
          ...(dev.mismatchedFields !== undefined ? { mismatchedFields: dev.mismatchedFields } : {}),
          recordedAt: params.nowIso,
        });
      }

      tx.put('proj_trade_analysis_input', {
        tradeId: params.trade.id,
        factRevision: nextFactRevision,
        lifecycleState: updatedTrade.lifecycleState,
        openSharesDisplay: params.derived.openSharesDisplay,
        executionCount: params.allExecutionsCount,
        updatedAt: params.nowIso,
      });

      return { ok: true, updatedTrade };
    },

    stageStopDisciplineDeviationsInTx(tx, devWrites): void {
      for (const devRec of devWrites) {
        tx.put('deviations', devRec);
      }
    },
  };
}
