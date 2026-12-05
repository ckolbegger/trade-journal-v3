import {
  createReferenceCatalog,
  type ReferenceCatalog,
} from '../catalog/reference-catalog';
import { createJournal, DAILY_TRADE_REVIEW_TYPE_ID, type Journal } from '../journal/journal';
import { createMarketData, type MarketData } from '../market-data/market-data';
import {
  calendarDaysBetween,
  countTradingSessionsBetween,
  formatSessionDateShort,
  getCompletedSessionsBetween,
  getExchangeDateForInstant,
  getLatestCompletedSessionDate,
  nyseSessionCalendar,
} from '../market-data/session-calendar';
import type { PersistenceSeam } from '../persistence/idb';
import type { Clock } from '../shared/clock';
import type {
  DeviationRecord,
  ExecutionRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
  PlanVersionFactRecord,
  TradeLifecycleState,
  TradeRecordRow,
} from '../shared/domain-records';
import { systemClock } from '../shared/clock';
import {
  add,
  ExactNumber,
  formatQuantityString,
  fromInteger,
  isPositive,
  sub,
  toDecimalString,
  toMoneyString,
  type Rational,
} from '../shared/exact-number';
import {
  formatOptionContractShort,
  type OptionContractSpec,
  type OptionRight,
  type PositionSide,
  type TradeInstrumentKind,
} from '../shared/instrument';
import {
  analyzeTradeAsOfSession,
  buildPlanAnalysisInput,
  buildTradeReplayForSession,
  resolveRequiredMarkTargets,
  resolveTradeShapeAndContract,
} from '../trade-analysis/analyze-session';
import { createTradeRecord, type TradeRecord } from '../trade-record/trade-record';
import {
  deriveTradePositionAsOfSession,
  type DerivedTradeState,
} from '../trade-analysis/derive';
import type { TradeEvaluation } from '../trade-analysis/evaluate';
import {
  buildTradePlanVsActual,
  type PlanVsActualSummary,
} from '../trade-analysis/plan-vs-actual';
import type { TradeReplayModel } from '../trade-analysis/replay';
import { computeOpenPositionPnl } from '../trade-analysis/session-valuation';

export type { PlanVsActualSummary };

export interface TradeBrowseItem {
  readonly id: string;
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly optionContractShortLabel: string | null;
  readonly lifecycleState: TradeLifecycleState;
  readonly strategyLabel: string;
  readonly accountLabel: string;
  readonly institutionLabel: string;
  readonly plannedQuantityDisplay: string;
  readonly openSharesDisplay: string;
  readonly intendedEntryDisplay: string;
  readonly oneRDisplay: string;
  readonly plannedRewardDisplay: string;
  readonly plannedRRDisplay: string;
  readonly evaluation: TradeEvaluation | null;
  readonly realizedPnlDisplay: string | null;
  readonly realizedRDisplay: string | null;
  readonly closeReasonLabel: string | null;
  readonly createdAt: string;
}

export interface PriceHistoryRow {
  readonly sessionDate: string;
  readonly sessionDateShort: string;
  readonly markDisplay: string | null;
  readonly optionMarkDisplay: string | null;
  readonly unavailableAcknowledged: boolean;
  readonly optionUnavailableAcknowledged: boolean;
  readonly tradePnlDisplay: string | null;
  readonly tradePnlPositive: boolean | null;
}

export interface ExpirationCountdownView {
  readonly expirationDate: string;
  readonly expirationDateShort: string;
  readonly sessionsLeft: number;
  readonly calendarDaysLeft: number;
  readonly isExpiredOrDue: boolean;
}

export interface TradeDetailCockpitViewModel {
  readonly trade: TradeRecordRow;
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly openingSide: 'Buy' | 'Sell';
  readonly closingSide: 'Buy' | 'Sell';
  readonly unitSingular: 'share' | 'contract';
  readonly unitPlural: 'shares' | 'contracts';
  readonly optionRight: OptionRight | null;
  readonly activeOptionContract: OptionContractSpec | null;
  readonly expirationCountdown: ExpirationCountdownView | null;
  readonly strategyLabel: string;
  readonly accountLabel: string;
  readonly institutionLabel: string;
  readonly closeReasonLabel: string | null;
  readonly closedAtShort: string | null;
  readonly plannedQuantityDisplay: string;
  readonly defaultEntryQuantityDisplay: string;
  readonly defaultEntryPriceNumeric: string;
  readonly intendedEntryDisplay: string;
  readonly stopPriceDisplay: string;
  readonly targetPriceDisplay: string;
  readonly expectedSessionDate: string;
  readonly expectedSessionDateShort: string;
  readonly planFact: PlanVersionFactRecord;
  readonly executions: readonly ExecutionRecord[];
  readonly derived: DerivedTradeState;
  readonly evaluation: TradeEvaluation | null;
  readonly stopDisciplineDeviations: readonly DeviationRecord[];
  readonly planVsActual: PlanVsActualSummary | null;
  readonly priceHistory: readonly PriceHistoryRow[];
  readonly journalEntries: readonly JournalEntryRecord[];
  readonly journalDebt: readonly JournalDebtRecord[];
  readonly journalDeclines: readonly JournalDeclineRecord[];
}

export interface ReviewMarkSymbolRow {
  readonly symbol: string;
  readonly instrumentKind: TradeInstrumentKind;
  readonly underlyingSymbol: string;
  readonly displayLabel: string;
  readonly expirationDate: string | null;
  readonly openTradeCount: number;
  readonly priorSessionDate: string | null;
  readonly priorMarkDisplay: string | null;
  readonly referencePrice: Rational | null;
  readonly todayMarkDisplay: string | null;
  readonly todayMarkRaw: string;
  readonly todayUnavailableAcknowledged: boolean;
}

export interface ReviewMarksViewModel {
  readonly sessionDate: string;
  readonly sessionDateShort: string;
  readonly snapshotId: number;
  readonly rows: readonly ReviewMarkSymbolRow[];
  readonly openTrades: readonly TradeBrowseItem[];
}

export interface TradeReplayView {
  readonly trade: TradeRecordRow;
  readonly strategyLabel: string;
  readonly accountLabel: string;
  readonly institutionLabel: string;
  readonly closeReasonLabel: string | null;
  readonly closedAtShort: string | null;
  readonly terminalDisposition: string | null;
  readonly expectedSessionDate: string;
  readonly expectedSessionDateShort: string;
  readonly replay: TradeReplayModel;
}

export type TradeReplayViewResult =
  | { readonly status: 'Ready'; readonly view: TradeReplayView }
  | { readonly status: 'NotFound'; readonly tradeId: string }
  | {
      readonly status: 'NotApplicable';
      readonly tradeId: string;
      readonly reason: 'UnenteredTrade' | 'NotEnteredAsOf';
    }
  | {
      readonly status: 'IntegrityBlocked';
      readonly tradeId: string;
      readonly reason: string;
    };

export interface TradeViewsAndReporting {
  browseTrades(filter?: {
    readonly lifecycleState?: TradeLifecycleState;
  }): Promise<{ readonly items: readonly TradeBrowseItem[] }>;
  getTradeDetail(tradeId: string): Promise<TradeDetailCockpitViewModel | null>;
  getReviewMarksView(sessionDate?: string): Promise<ReviewMarksViewModel>;
  replayTrade(
    tradeId: string,
    options?: { readonly asOfSessionDate?: string },
  ): Promise<TradeReplayViewResult>;
}

function collectTradeMarkSymbols(
  trades: readonly TradeRecordRow[],
  executionsByTrade: ReadonlyMap<string, readonly ExecutionRecord[]>,
): string[] {
  const symbols = new Set<string>();
  for (const t of trades) {
    symbols.add(t.symbol);
    if (t.optionContract) {
      symbols.add(t.optionContract.occKey);
    }
    for (const ex of executionsByTrade.get(t.id) ?? []) {
      if (ex.optionContract) {
        symbols.add(ex.optionContract.occKey);
      }
    }
  }
  return [...symbols];
}

export function createTradeViews(options: {
  readonly persistence: PersistenceSeam;
  readonly clock?: Clock;
  readonly catalog?: ReferenceCatalog;
  readonly tradeRecord?: TradeRecord;
  readonly journal?: Journal;
  readonly marketData?: MarketData;
}): TradeViewsAndReporting {
  const { persistence } = options;
  const effectiveClock = options.clock ?? systemClock;
  const getNow = () => effectiveClock.now();
  const catalog = options.catalog ?? createReferenceCatalog({ persistence, clock: effectiveClock });
  const tradeRecord = options.tradeRecord ?? createTradeRecord({ persistence });
  const journal = options.journal ?? createJournal({ persistence, clock: effectiveClock });
  const marketData = options.marketData ?? createMarketData({ persistence, clock: effectiveClock });

  return {
    async browseTrades(filter = {}) {
      const expectedSessionDate = getLatestCompletedSessionDate(getNow());
      return persistence.runReadTransaction(
        [
          'trades',
          'executions',
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'catalog_close_reasons',
          'proj_trade_analysis_input',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
        ],
        async (tx) => {
          const [batch, catalogSnapshot] = await Promise.all([
            tradeRecord.loadTradesWithExecutionsInTx(tx, {
              lifecycleState: filter.lifecycleState,
              includeProjections: true,
            }),
            catalog.loadSnapshotInTx(tx, {
              families: ['Institution', 'Account', 'Strategy', 'CloseReason'],
            }),
          ]);

          const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
            tx,
            collectTradeMarkSymbols(batch.trades, batch.executionsByTrade),
            { includeBars: false },
          );

          const instMap = catalogSnapshot.institutionLabelsById;
          const acctMap = catalogSnapshot.accountLabelsById;
          const stratObjMap = catalogSnapshot.strategiesById;
          const closeReasonMap = catalogSnapshot.closeReasonLabelsById;
          const { marksBySymbol, activeAckSet: ackSet } = marketSeries;

          const items: TradeBrowseItem[] = [...batch.trades]
            .filter((t) => !filter.lifecycleState || t.lifecycleState === filter.lifecycleState)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((t) => {
              const strat = stratObjMap.get(t.strategyId);
              const tradeExecs = batch.executionsByTrade.get(t.id) ?? [];
              const analysis = analyzeTradeAsOfSession({
                trade: t,
                strategy: strat,
                sortedExecutions: tradeExecs,
                asOfSessionDate: expectedSessionDate,
                marksBySymbol,
                ackSet,
                calendar: nyseSessionCalendar,
                evaluateOpen: t.lifecycleState === 'Open',
              });
              const { instrumentKind, positionSide, activeOptionContract } = analysis.shape;

              let realizedPnlDisplay: string | null = null;
              let realizedRDisplay: string | null = null;
              if (t.lifecycleState === 'Open' || t.lifecycleState === 'Closed') {
                if (t.lifecycleState === 'Closed' || analysis.derived.lotMatches.length > 0) {
                  realizedPnlDisplay = analysis.derived.realizedPnlDisplay;
                  realizedRDisplay = analysis.derived.realizedRDisplay;
                }
              }

              return {
                id: t.id,
                symbol: t.symbol,
                instrumentKind,
                positionSide,
                activeOptionContract,
                optionContractShortLabel: activeOptionContract
                  ? formatOptionContractShort(activeOptionContract)
                  : null,
                lifecycleState: t.lifecycleState,
                strategyLabel: strat?.currentLabel ?? 'Unknown Strategy',
                accountLabel: acctMap.get(t.accountId) ?? 'Unknown Account',
                institutionLabel: instMap.get(t.institutionId) ?? 'Unknown Institution',
                plannedQuantityDisplay: formatQuantityString(ExactNumber.fromJSON(t.plannedQuantity)),
                openSharesDisplay:
                  batch.projectionsByTrade.get(t.id)?.openSharesDisplay ?? '0',
                intendedEntryDisplay: toMoneyString(ExactNumber.fromJSON(t.intendedEntryPrice)),
                oneRDisplay: t.baseline.originalPlannedRiskDisplay,
                plannedRewardDisplay: t.baseline.originalPlannedRewardDisplay,
                plannedRRDisplay: t.baseline.plannedRewardToRiskDisplay,
                evaluation: analysis.evaluation,
                realizedPnlDisplay,
                realizedRDisplay,
                closeReasonLabel: t.closeReasonId
                  ? (closeReasonMap.get(t.closeReasonId) ?? 'Unknown Close Reason')
                  : null,
                createdAt: t.createdAt,
              };
            });

          return { items };
        },
      );
    },

    async getTradeDetail(tradeId: string): Promise<TradeDetailCockpitViewModel | null> {
      const expectedSessionDate = getLatestCompletedSessionDate(getNow());
      return persistence.runReadTransaction(
        [
          'trades',
          'trade_facts',
          'executions',
          'deviations',
          'journal_entries',
          'journal_debt',
          'journal_declines',
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'catalog_close_reasons',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
        ],
        async (tx) => {
          const bundle = await tradeRecord.loadTradeBundleInTx(tx, tradeId, {
            includeFacts: true,
            includeDeviations: true,
          });
          if (!bundle) {
            return null;
          }

          const { trade, facts: tradeFacts, executions: sortedExecs, deviations } = bundle;
          const planFact = tradeFacts.find((f) => f.kind === 'PlanVersion');
          if (!planFact) {
            return null;
          }

          const [journalHistory, catalogSnapshot] = await Promise.all([
            journal.loadTradeJournalHistoryInTx(tx, tradeId),
            catalog.loadSnapshotInTx(tx, {
              families: ['Institution', 'Account', 'Strategy', 'CloseReason'],
            }),
          ]);
          const institutionLabel = catalogSnapshot.institutionLabelsById.get(trade.institutionId);
          const accountLabel = catalogSnapshot.accountLabelsById.get(trade.accountId);
          const strategy = catalogSnapshot.strategiesById.get(trade.strategyId);
          const closeReasonLabel = trade.closeReasonId
            ? catalogSnapshot.closeReasonLabelsById.get(trade.closeReasonId)
            : undefined;
          const { entries, debt, declines } = journalHistory;

          const { instrumentKind, positionSide, multiplier, activeOptionContract } =
            resolveTradeShapeAndContract(trade, strategy, sortedExecs);

          const symToLoad =
            instrumentKind === 'Option' && activeOptionContract
              ? [trade.symbol, activeOptionContract.occKey]
              : [trade.symbol];
          const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(tx, symToLoad, {
            includeBars: false,
          });
          const { marksBySymbol, activeAckSet: ackSet } = marketSeries;
          const symMarks = marksBySymbol.get(trade.symbol) ?? [];
          const optMarks =
            instrumentKind === 'Option' && activeOptionContract
              ? (marksBySymbol.get(activeOptionContract.occKey) ?? [])
              : [];
          const analysis = analyzeTradeAsOfSession({
            trade,
            strategy,
            sortedExecutions: sortedExecs,
            asOfSessionDate: expectedSessionDate,
            marksBySymbol,
            ackSet,
            calendar: nyseSessionCalendar,
            evaluateOpen: trade.lifecycleState === 'Open',
          });
          const { derived, evaluation, entrySessionDate } = analysis;
          const { optionRight } = analysis.shape;

          // Build read-only Price History completed-session grid preserving explicit gaps,
          // capped at closure date OR contract expirationDate for expired options.
          const priceHistory: PriceHistoryRow[] = [];
          const closedSessionDate =
            trade.lifecycleState === 'Closed' && trade.closedAt
              ? getExchangeDateForInstant(new Date(trade.closedAt))
              : null;
          let historyEndDate =
            closedSessionDate && closedSessionDate < expectedSessionDate
              ? closedSessionDate
              : expectedSessionDate;
          if (
            instrumentKind === 'Option' &&
            activeOptionContract &&
            closedSessionDate === null &&
            activeOptionContract.expirationDate < historyEndDate
          ) {
            historyEndDate = activeOptionContract.expirationDate;
          } else if (
            instrumentKind === 'Option' &&
            activeOptionContract &&
            closedSessionDate !== null
          ) {
            const capDate =
              closedSessionDate > activeOptionContract.expirationDate
                ? closedSessionDate
                : activeOptionContract.expirationDate;
            if (capDate < historyEndDate) {
              historyEndDate = capDate;
            }
          }

          if (sortedExecs.length > 0) {
            const firstExecDate = entrySessionDate!;
            const uEffectiveMarks = new Map(
              symMarks.filter((m) => m.effective).map((m) => [m.sessionDate, m]),
            );
            const oEffectiveMarks = new Map(
              optMarks.filter((m) => m.effective).map((m) => [m.sessionDate, m]),
            );
            const fromDate = firstExecDate <= historyEndDate ? firstExecDate : historyEndDate;
            const sessions = getCompletedSessionsBetween(fromDate, historyEndDate).reverse();
            const sideSign = positionSide === 'Short' ? -1n : 1n;
            const sideMultRat = fromInteger(BigInt(multiplier) * sideSign);
            const planInput = buildPlanAnalysisInput(trade, analysis.shape);

            for (const sessionDate of sessions) {
              const uMrk = uEffectiveMarks.get(sessionDate);
              const oMrk = oEffectiveMarks.get(sessionDate);
              let markDisplay: string | null = null;
              if (uMrk) {
                const uPrice = ExactNumber.fromJSON(uMrk.price);
                markDisplay =
                  instrumentKind === 'Option' ? toDecimalString(uPrice, 2) : toMoneyString(uPrice);
              }
              const oDisplay = oMrk ? toMoneyString(ExactNumber.fromJSON(oMrk.price)) : null;
              const uAcked = !uMrk && ackSet.has(`${trade.symbol}::${sessionDate}`);
              const oAcked =
                instrumentKind === 'Option' &&
                activeOptionContract !== null &&
                !oMrk &&
                ackSet.has(`${activeOptionContract.occKey}::${sessionDate}`);

              const valMrk = instrumentKind === 'Option' ? oMrk : uMrk;
              const hasAllRequired = valMrk !== undefined;

              let tradePnlDisplay: string | null = null;
              let tradePnlPositive: boolean | null = null;

              const derivedAsOf = deriveTradePositionAsOfSession({
                storedLifecycleState: trade.lifecycleState,
                plan: planInput,
                originalPlannedRisk: trade.baseline.originalPlannedRisk,
                executions: sortedExecs,
                asOfSessionDate: sessionDate,
                calendar: nyseSessionCalendar,
              });
              if (derivedAsOf.openShares.num === 0n && derivedAsOf.lotMatches.length > 0) {
                tradePnlDisplay = derivedAsOf.realizedPnlDisplay;
                tradePnlPositive = derivedAsOf.realizedPnl.num >= 0n;
              } else if (
                hasAllRequired &&
                valMrk &&
                derivedAsOf.averageEntryPrice &&
                derivedAsOf.openShares.num > 0n
              ) {
                const price = ExactNumber.fromJSON(valMrk.price);
                const openPnl = computeOpenPositionPnl({
                  valuationPrice: price,
                  avgEntry: derivedAsOf.averageEntryPrice,
                  openQty: derivedAsOf.openShares,
                  sideMult: sideMultRat,
                  unconsumedFee: derivedAsOf.feeReconciliation.openingFeesUnconsumed,
                });
                const pnl = add(derivedAsOf.realizedPnl, openPnl);
                tradePnlDisplay = toMoneyString(pnl, true);
                tradePnlPositive = pnl.num >= 0n;
              }

              priceHistory.push({
                sessionDate,
                sessionDateShort: formatSessionDateShort(sessionDate),
                markDisplay,
                optionMarkDisplay: oDisplay,
                unavailableAcknowledged: uAcked,
                optionUnavailableAcknowledged: oAcked,
                tradePnlDisplay,
                tradePnlPositive,
              });
            }
          }

          const stopPriceRat = ExactNumber.fromJSON(trade.stopPrice);
          const targetPriceRat = ExactNumber.fromJSON(trade.targetPrice);
          const stopDisciplineDeviations = deviations
            .filter((d) => d.kind === 'StopDiscipline' && !d.voided)
            .sort((a, b) => (a.startSessionDate ?? '').localeCompare(b.startSessionDate ?? ''));

          const planVsActual: PlanVsActualSummary | null =
            trade.lifecycleState === 'Closed'
              ? buildTradePlanVsActual({
                  trade,
                  sortedExecutions: sortedExecs,
                  symMarks,
                  optMarks,
                  entrySessionDate: entrySessionDate ?? null,
                  closedSessionDate: closedSessionDate ?? null,
                  realizedPnlDisplay: derived.realizedPnlDisplay,
                  realizedRDisplay: derived.realizedRDisplay,
                  realizedPnlPositive: derived.realizedPnl.num >= 0n,
                  averageEntryPriceDisplay: derived.entryQuality?.averageEntryPriceDisplay ?? '—',
                  derivedOptionDispositionDisplay:
                    derived.optionDispositionTiming.status !== 'NotApplicable'
                      ? derived.optionDispositionTiming.display
                      : null,
                  calendar: nyseSessionCalendar,
                })
              : null;

          const expirationCountdown: ExpirationCountdownView | null =
            instrumentKind === 'Option' &&
            activeOptionContract &&
            trade.lifecycleState !== 'Closed' &&
            trade.lifecycleState !== 'Abandoned'
              ? {
                  expirationDate: activeOptionContract.expirationDate,
                  expirationDateShort: formatSessionDateShort(activeOptionContract.expirationDate),
                  sessionsLeft: countTradingSessionsBetween(
                    expectedSessionDate,
                    activeOptionContract.expirationDate,
                  ),
                  calendarDaysLeft: calendarDaysBetween(
                    expectedSessionDate,
                    activeOptionContract.expirationDate,
                  ),
                  isExpiredOrDue: expectedSessionDate >= activeOptionContract.expirationDate,
                }
              : null;

          const openingSide = positionSide === 'Short' ? 'Sell' : 'Buy';
          const totalOpenedQty = sortedExecs
            .filter((ex) => ex.side === openingSide)
            .reduce((acc, ex) => add(acc, ExactNumber.fromJSON(ex.quantity)), fromInteger(0));
          const remainingPlanned = sub(
            ExactNumber.fromJSON(trade.plannedQuantity),
            totalOpenedQty,
          );
          const defaultEntryQuantityDisplay = isPositive(remainingPlanned)
            ? formatQuantityString(remainingPlanned)
            : '';
          const defaultEntryPriceNumeric = toDecimalString(
            ExactNumber.fromJSON(trade.intendedEntryPrice),
            2,
          );

          return {
            trade,
            instrumentKind,
            positionSide,
            openingSide: positionSide === 'Short' ? 'Sell' : 'Buy',
            closingSide: positionSide === 'Short' ? 'Buy' : 'Sell',
            unitSingular: instrumentKind === 'Option' ? 'contract' : 'share',
            unitPlural: instrumentKind === 'Option' ? 'contracts' : 'shares',
            optionRight,
            activeOptionContract,
            expirationCountdown,
            strategyLabel: strategy?.currentLabel ?? 'Unknown Strategy',
            accountLabel: accountLabel ?? 'Unknown Account',
            institutionLabel: institutionLabel ?? 'Unknown Institution',
            closeReasonLabel: closeReasonLabel ?? null,
            closedAtShort: trade.closedAt
              ? formatSessionDateShort(getExchangeDateForInstant(new Date(trade.closedAt)))
              : null,
            plannedQuantityDisplay: formatQuantityString(ExactNumber.fromJSON(trade.plannedQuantity)),
            defaultEntryQuantityDisplay,
            defaultEntryPriceNumeric,
            intendedEntryDisplay: toMoneyString(ExactNumber.fromJSON(trade.intendedEntryPrice)),
            stopPriceDisplay: toMoneyString(stopPriceRat),
            targetPriceDisplay: toMoneyString(targetPriceRat),
            expectedSessionDate,
            expectedSessionDateShort: formatSessionDateShort(expectedSessionDate),
            planFact,
            executions: sortedExecs,
            derived,
            evaluation,
            stopDisciplineDeviations,
            planVsActual,
            priceHistory,
            journalEntries: [...entries].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
            journalDebt: [...debt].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
            journalDeclines: [...declines].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
          };
        },
      );
    },

    async getReviewMarksView(sessionDateOverride?: string): Promise<ReviewMarksViewModel> {
      const sessionDate = sessionDateOverride ?? getLatestCompletedSessionDate(getNow());

      return persistence.runReadTransaction(
        [
          'trades',
          'executions',
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'proj_trade_analysis_input',
          'market_meta',
          'market_marks',
          'market_acknowledgments',
        ],
        async (tx) => {
          const [batch, catalogSnapshot] = await Promise.all([
            tradeRecord.loadTradesWithExecutionsInTx(tx, {
              lifecycleState: 'Open',
              includeProjections: true,
            }),
            catalog.loadSnapshotInTx(tx, {
              families: ['Institution', 'Account', 'Strategy'],
            }),
          ]);

          const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
            tx,
            collectTradeMarkSymbols(batch.trades, batch.executionsByTrade),
            { includeBars: false },
          );

          const instMap = catalogSnapshot.institutionLabelsById;
          const acctMap = catalogSnapshot.accountLabelsById;
          const stratObjMap = catalogSnapshot.strategiesById;
          const { marksBySymbol, activeAckSet: ackSet } = marketSeries;

          const openRecords = [...batch.trades]
            .filter((t) => t.lifecycleState === 'Open')
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          const requiredTargetInputs: {
            trade: TradeRecordRow;
            shape: ReturnType<typeof analyzeTradeAsOfSession>['shape'];
            derived: ReturnType<typeof analyzeTradeAsOfSession>['derived'];
            entrySessionDate?: string;
          }[] = [];

          const openTrades: TradeBrowseItem[] = openRecords.map((t) => {
            const strat = stratObjMap.get(t.strategyId);
            const tradeExecs = batch.executionsByTrade.get(t.id) ?? [];
            const analysis = analyzeTradeAsOfSession({
              trade: t,
              strategy: strat,
              sortedExecutions: tradeExecs,
              asOfSessionDate: sessionDate,
              marksBySymbol,
              ackSet,
              calendar: nyseSessionCalendar,
              evaluateOpen: true,
            });
            const { shape, derived, evaluation, entrySessionDate } = analysis;
            requiredTargetInputs.push({
              trade: t,
              shape,
              derived,
              entrySessionDate,
            });

            return {
              id: t.id,
              symbol: t.symbol,
              instrumentKind: shape.instrumentKind,
              positionSide: shape.positionSide,
              activeOptionContract: shape.activeOptionContract,
              optionContractShortLabel: shape.activeOptionContract
                ? formatOptionContractShort(shape.activeOptionContract)
                : null,
              lifecycleState: t.lifecycleState,
              strategyLabel: strat?.currentLabel ?? 'Unknown Strategy',
              accountLabel: acctMap.get(t.accountId) ?? 'Unknown Account',
              institutionLabel: instMap.get(t.institutionId) ?? 'Unknown Institution',
              plannedQuantityDisplay: formatQuantityString(ExactNumber.fromJSON(t.plannedQuantity)),
              openSharesDisplay: batch.projectionsByTrade.get(t.id)?.openSharesDisplay ?? '0',
              intendedEntryDisplay: toMoneyString(ExactNumber.fromJSON(t.intendedEntryPrice)),
              oneRDisplay: t.baseline.originalPlannedRiskDisplay,
              plannedRewardDisplay: t.baseline.originalPlannedRewardDisplay,
              plannedRRDisplay: t.baseline.plannedRewardToRiskDisplay,
              realizedPnlDisplay:
                derived.lotMatches.length > 0 ? derived.realizedPnlDisplay : null,
              realizedRDisplay:
                derived.lotMatches.length > 0 ? derived.realizedRDisplay : null,
              closeReasonLabel: null,
              evaluation,
              createdAt: t.createdAt,
            };
          });

          const rows: ReviewMarkSymbolRow[] = resolveRequiredMarkTargets({
            openTrades: requiredTargetInputs,
            asOfSessionDate: sessionDate,
            marksBySymbol,
            ackSet,
          }).map((t) => ({
            symbol: t.symbol,
            instrumentKind: t.instrumentKind,
            underlyingSymbol: t.underlyingSymbol,
            displayLabel: t.displayLabel,
            expirationDate: t.expirationDate,
            openTradeCount: t.openTradeCount,
            priorSessionDate: t.priorSessionDate,
            priorMarkDisplay: t.priorMarkDisplay,
            referencePrice: t.referencePrice,
            todayMarkDisplay: t.todayMarkDisplay,
            todayMarkRaw: t.todayMarkRaw,
            todayUnavailableAcknowledged: t.todayUnavailableAcknowledged,
          }));

          return {
            sessionDate,
            sessionDateShort: formatSessionDateShort(sessionDate),
            snapshotId: marketSeries.snapshotId,
            rows,
            openTrades,
          };
        },
      );
    },

    async replayTrade(
      tradeId: string,
      options?: { readonly asOfSessionDate?: string },
    ): Promise<TradeReplayViewResult> {
      const rawAsOf = options?.asOfSessionDate ?? null;
      if (rawAsOf !== null && !/^\d{4}-\d{2}-\d{2}$/.test(rawAsOf)) {
        throw new Error(`Invalid asOfSessionDate: ${rawAsOf}`);
      }
      const latestCompleted = getLatestCompletedSessionDate(getNow());
      const asOfDate =
        rawAsOf !== null && rawAsOf > latestCompleted ? latestCompleted : rawAsOf;
      const expectedSessionDate = asOfDate ?? latestCompleted;

      return persistence.runReadTransaction(
        [
          'trades',
          'trade_facts',
          'executions',
          'journal_entries',
          'journal_debt',
          'journal_declines',
          'catalog_institutions',
          'catalog_accounts',
          'catalog_strategies',
          'catalog_close_reasons',
          'market_meta',
          'market_marks',
          'market_bars',
          'market_acknowledgments',
        ],
        async (tx) => {
          const bundle = await tradeRecord.loadTradeBundleInTx(tx, tradeId, {
            includeFacts: true,
          });
          if (!bundle) {
            return { status: 'NotFound', tradeId };
          }

          const { trade, facts, executions: sortedExecs } = bundle;
          const [journalHistory, catalogSnapshot] = await Promise.all([
            journal.loadTradeJournalHistoryInTx(tx, tradeId),
            catalog.loadSnapshotInTx(tx, {
              families: ['Institution', 'Account', 'Strategy', 'CloseReason'],
            }),
          ]);
          const institutionLabel = catalogSnapshot.institutionLabelsById.get(trade.institutionId);
          const accountLabel = catalogSnapshot.accountLabelsById.get(trade.accountId);
          const strategy = catalogSnapshot.strategiesById.get(trade.strategyId);
          const closeReasonLabel = trade.closeReasonId
            ? catalogSnapshot.closeReasonLabelsById.get(trade.closeReasonId)
            : undefined;
          const { entries } = journalHistory;

          const hasPlanVersion = facts.some((f) => f.kind === 'PlanVersion');
          if (!hasPlanVersion) {
            return {
              status: 'IntegrityBlocked',
              tradeId,
              reason: 'Missing initial PlanVersion fact.',
            };
          }

          if (sortedExecs.length === 0) {
            return { status: 'NotApplicable', tradeId, reason: 'UnenteredTrade' };
          }

          const fullAnalysis = analyzeTradeAsOfSession({
            trade,
            strategy,
            sortedExecutions: sortedExecs,
            asOfSessionDate: expectedSessionDate,
            marksBySymbol: new Map(),
            ackSet: new Set(),
            calendar: nyseSessionCalendar,
            evaluateOpen: false,
          });
          const { instrumentKind, activeOptionContract } = fullAnalysis.shape;

          const { derived } = fullAnalysis;
          if (derived.integrityDisagreement) {
            return {
              status: 'IntegrityBlocked',
              tradeId,
              reason: `Stored lifecycle (${trade.lifecycleState}) disagrees with derived position (${derived.derivedLifecycleState}).`,
            };
          }

          const replayExecs = asOfDate
            ? sortedExecs.filter(
                (ex) => getExchangeDateForInstant(new Date(ex.economicTime)) <= asOfDate,
              )
            : sortedExecs;
          if (replayExecs.length === 0) {
            return { status: 'NotApplicable', tradeId, reason: 'NotEnteredAsOf' };
          }

          const replaySymbols =
            instrumentKind === 'Option' && activeOptionContract
              ? [trade.symbol, activeOptionContract.occKey]
              : [trade.symbol];
          const marketSeries = await marketData.loadEffectiveSeriesForSymbolsInTx(
            tx,
            replaySymbols,
          );
          const symMarks = marketSeries.marksBySymbol.get(trade.symbol) ?? [];
          const optMarks =
            instrumentKind === 'Option' && activeOptionContract
              ? (marketSeries.marksBySymbol.get(activeOptionContract.occKey) ?? [])
              : [];
          const symAcks = marketSeries.activeAckDatesBySymbol.get(trade.symbol) ?? [];
          const optAcks =
            instrumentKind === 'Option' && activeOptionContract
              ? (marketSeries.activeAckDatesBySymbol.get(activeOptionContract.occKey) ?? [])
              : [];

          const replayRes = buildTradeReplayForSession({
            trade,
            strategy,
            sortedExecutions: replayExecs,
            asOfSessionDate: expectedSessionDate,
            expectedLatestCompletedSessionDate: latestCompleted,
            effectiveUnderlyingMarks: symMarks.map((m) => ({
              sessionDate: m.sessionDate,
              price: m.price,
            })),
            effectiveUnderlyingBars: (marketSeries.barsBySymbol.get(trade.symbol) ?? []).map((b) => ({
              sessionDate: b.sessionDate,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
            })),
            effectiveOptionMarks: optMarks.map((m) => ({
              sessionDate: m.sessionDate,
              price: m.price,
            })),
            acknowledgedUnderlyingDates: symAcks,
            acknowledgedOptionDates: optAcks,
            reviewEntries: entries,
            dailyReviewEntryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
            calendar: nyseSessionCalendar,
            closedSessionDateOverride:
              trade.lifecycleState === 'Closed'
                ? (() => {
                    const closedDate = getExchangeDateForInstant(
                      new Date(trade.closedAt ?? sortedExecs[sortedExecs.length - 1]!.economicTime),
                    );
                    return asOfDate !== null && closedDate > asOfDate ? null : closedDate;
                  })()
                : null,
          });
          if (replayRes.status !== 'Ready') {
            return {
              status: 'NotApplicable',
              tradeId,
              reason: asOfDate !== null ? 'NotEnteredAsOf' : 'UnenteredTrade',
            };
          }
          const { closedSessionDate, model: replay } = replayRes;

          const isClosedAsOf = closedSessionDate !== null;
          return {
            status: 'Ready',
            view: {
              trade,
              strategyLabel: strategy?.currentLabel ?? 'Unknown Strategy',
              accountLabel: accountLabel ?? 'Account',
              institutionLabel: institutionLabel ?? 'Institution',
              closeReasonLabel: isClosedAsOf ? (closeReasonLabel ?? null) : null,
              closedAtShort: closedSessionDate
                ? formatSessionDateShort(closedSessionDate)
                : null,
              terminalDisposition: isClosedAsOf
                ? (trade.terminalDisposition ?? derived.terminalDisposition ?? 'Closed')
                : null,
              expectedSessionDate,
              expectedSessionDateShort: formatSessionDateShort(expectedSessionDate),
              replay,
            },
          };
        },
      );
    },
  };
}
