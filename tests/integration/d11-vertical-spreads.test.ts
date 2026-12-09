import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildCloseReasonSeeds,
  CATALOG_SEED_MANIFEST_VERSION,
  LONG_CALL_STRATEGY_ID,
  LONG_STOCK_STRATEGY_ID,
  VERTICAL_CALL_CREDIT_PRODUCT_KEY,
  VERTICAL_CALL_CREDIT_STRATEGY_ID,
  VERTICAL_CALL_DEBIT_PRODUCT_KEY,
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
  VERTICAL_PUT_DEBIT_STRATEGY_ID,
  createReferenceCatalog,
} from '../../src/catalog/reference-catalog';
import { createJournal, PLAN_REFLECTION_TYPE_ID } from '../../src/journal/journal';
import { createMarketData } from '../../src/market-data/market-data';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import {
  BOOTSTRAP_DB_NAME,
  SCHEMA_VERSION_V10,
  SCHEMA_VERSION_V9,
  createPersistenceSeam,
  ensureWorkspaceV9Stores,
} from '../../src/persistence/idb';
import { createLocalSecretStore } from '../../src/persistence/local-secrets';
import { createRuntimeReadinessController, type ReadinessProbes } from '../../src/runtime/readiness';
import { INSTALLED_CAPABILITY_MANIFEST } from '../../src/shared/capabilities';
import { createManualClock } from '../../src/shared/clock';
import { add, cmp, ExactNumber, fromDecimalString, fromInteger, mul, toMoneyString } from '../../src/shared/exact-number';
import { buildOccOptionKey, type OptionContractSpec } from '../../src/shared/instrument';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { evaluateTrade } from '../../src/trade-analysis/evaluate';
import { createTradeRecord } from '../../src/trade-record/trade-record';
import { createTradeViews } from '../../src/trade-views/trade-views';
import { createTradeWorkflows } from '../../src/trade-workflows/trade-workflows';
import { createWorkspace } from '../../src/workspace/workspace';
import { makeExecution, makeTradeRow, ser } from '../helpers/builders';
import {
  startLocalPricingServer,
  type LocalPricingServerHandle,
} from '../helpers/local-pricing-server';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness, type TestJournalHarness } from '../helpers/workspace-harness';

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

async function seedPreUpgradeV9Workspace(idb: IDBFactory) {
  await new Promise<void>((resolve, reject) => {
    const req = idb.open(BOOTSTRAP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('pointer', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('pointer', 'readwrite');
      tx.objectStore('pointer').put({
        key: 'active',
        activeGeneration: 1,
        schemaVersion: SCHEMA_VERSION_V9,
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });

  await new Promise<void>((resolve, reject) => {
    const req = idb.open('tjv3_ws_gen_1', SCHEMA_VERSION_V9);
    req.onupgradeneeded = () => {
      ensureWorkspaceV9Stores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        [
          'workspace_meta',
          'catalog_meta',
          'catalog_close_reasons',
          'catalog_accounts',
          'catalog_institutions',
          'trades',
          'trade_facts',
          'position_changes',
          'executions',
          'market_meta',
          'market_marks',
        ],
        'readwrite',
      );
      tx.objectStore('workspace_meta').put({
        key: 'singleton',
        schemaVersion: SCHEMA_VERSION_V9,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 4,
        initializedAt: '2026-11-10T00:00:00.000Z',
        updatedAt: '2026-11-12T12:00:00.000Z',
      });
      tx.objectStore('catalog_meta').put({
        key: 'singleton',
        catalogRevision: 1,
        seedManifestVersion: 4,
        seededAt: '2026-11-10T00:00:00.000Z',
      });
      for (const cr of buildCloseReasonSeeds('2026-11-10T00:00:00.000Z')) {
        tx.objectStore('catalog_close_reasons').put(cr);
      }
      tx.objectStore('catalog_institutions').put({
        id: 'inst_legacy',
        productKey: 'fidelity',
        currentLabel: 'Fidelity',
        normalizedLabel: 'fidelity',
        status: 'Active',
        revision: 1,
        createdAt: '2026-11-10T00:00:00.000Z',
        updatedAt: '2026-11-10T00:00:00.000Z',
        history: [],
      });
      tx.objectStore('catalog_accounts').put({
        id: 'acct_legacy',
        institutionId: 'inst_legacy',
        currentLabel: 'Margin',
        normalizedLabel: 'margin',
        accountType: 'Margin',
        status: 'Active',
        revision: 1,
        createdAt: '2026-11-10T00:00:00.000Z',
        updatedAt: '2026-11-10T00:00:00.000Z',
        history: [],
      });

      const exactCall: OptionContractSpec = {
        underlyingSymbol: 'BREN',
        expirationDate: '2026-12-18',
        strike: ser('100.00'),
        right: 'Call',
        multiplier: 100,
        occKey: buildOccOptionKey({
          underlyingSymbol: 'BREN',
          expirationDate: '2026-12-18',
          strike: fromDecimalString('100.00'),
          right: 'Call',
        })!,
      };

      // Legacy v9 Stock trade
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_v9_stock',
          accountId: 'acct_legacy',
          institutionId: 'inst_legacy',
          strategyId: LONG_STOCK_STRATEGY_ID,
          symbol: 'AXIO',
          lifecycleState: 'Planned',
        }),
      );
      tx.objectStore('trade_facts').put({
        id: 'fact_v9_stock',
        tradeId: 'trd_v9_stock',
        factType: 'PlanConfirmed',
        factRevision: 1,
        recordedAt: '2026-11-10T14:00:00.000Z',
        economicTime: '2026-11-10T14:00:00.000Z',
        payload: {
          accountId: 'acct_legacy',
          strategyId: LONG_STOCK_STRATEGY_ID,
          symbol: 'AXIO',
          instrumentKind: 'Stock',
          positionSide: 'Long',
          multiplier: 1,
          plannedQuantity: ser('100'),
          intendedEntryPrice: ser('50.00'),
          stopPrice: ser('47.00'),
          targetPrice: ser('56.00'),
          baseline: {
            riskPerShare: ser('3.00'),
            rewardPerShare: ser('6.00'),
            originalPlannedRisk: ser('300.00'),
            originalPlannedReward: ser('600.00'),
            plannedRewardToRisk: ser('2.00'),
          },
        },
      });

      // Legacy v9 Exact Single-Leg Option trade
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_v9_exact_opt',
          accountId: 'acct_legacy',
          institutionId: 'inst_legacy',
          strategyId: LONG_CALL_STRATEGY_ID,
          symbol: 'BREN',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          optionContract: exactCall,
          lifecycleState: 'Planned',
          plannedQuantity: ser('2'),
          intendedEntryPrice: ser('3.40'),
          stopPrice: ser('2.00'),
          targetPrice: ser('6.50'),
        }),
      );
      tx.objectStore('trade_facts').put({
        id: 'fact_v9_exact_opt',
        kind: 'PlanVersion',
        tradeId: 'trd_v9_exact_opt',
        recordedSequence: 1,
        recordedAt: '2026-11-10T14:05:00.000Z',
        economicTime: '2026-11-10T14:05:00.000Z',
        symbol: 'BREN',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: exactCall,
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('3.40'),
        stopPrice: ser('2.00'),
        targetPrice: ser('6.50'),
        thesis: 'Legacy exact call',
        invalidation: 'Stop hit',
        baseline: {
          riskPerShare: ser('1.40'),
          rewardPerShare: ser('3.10'),
          originalPlannedRisk: ser('280.00'),
          originalPlannedReward: ser('620.00'),
          plannedRewardToRisk: ser('2.2143'),
        },
      });

      // Legacy v9 ObjectiveCriteria Option trade (OV-10 removed for new plans, preserved as NotVerifiable on read)
      const legacyCriteria = {
        expirationRule: 'Nearest monthly',
        strikeRule: 'ATM Call',
        moneynessTarget: 'ATM',
      };
      tx.objectStore('trades').put(
        makeTradeRow({
          id: 'trd_v9_obj_opt',
          accountId: 'acct_legacy',
          institutionId: 'inst_legacy',
          strategyId: LONG_CALL_STRATEGY_ID,
          symbol: 'CORV',
          instrumentKind: 'Option',
          positionSide: 'Long',
          multiplier: 100,
          selectionCriteria: legacyCriteria,
          optionContract: null,
          lifecycleState: 'Open',
          plannedQuantity: ser('3'),
          intendedEntryPrice: ser('2.50'),
          stopPrice: ser('1.20'),
          targetPrice: ser('5.50'),
        }),
      );
      tx.objectStore('trade_facts').put({
        id: 'fact_v9_obj_opt',
        kind: 'PlanVersion',
        tradeId: 'trd_v9_obj_opt',
        recordedSequence: 1,
        recordedAt: '2026-11-10T14:10:00.000Z',
        economicTime: '2026-11-10T14:10:00.000Z',
        symbol: 'CORV',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        selectionCriteria: legacyCriteria,
        optionContract: null,
        plannedQuantity: ser('3'),
        intendedEntryPrice: ser('2.50'),
        stopPrice: ser('1.20'),
        targetPrice: ser('5.50'),
        thesis: 'Legacy objective call',
        invalidation: 'Stop hit',
        baseline: {
          riskPerShare: ser('1.30'),
          rewardPerShare: ser('3.00'),
          originalPlannedRisk: ser('390.00'),
          originalPlannedReward: ser('900.00'),
          plannedRewardToRisk: ser('2.3077'),
        },
      });
      tx.objectStore('position_changes').put({
        id: 'pc_v9_obj_opt',
        tradeId: 'trd_v9_obj_opt',
        recordedSequence: 2,
        economicTime: '2026-11-10T15:00:00.000Z',
        executionIds: ['ex_v9_obj_opt'],
        recordedAt: '2026-11-10T15:00:00.000Z',
      });
      tx.objectStore('executions').put(
        makeExecution({
          id: 'ex_v9_obj_opt',
          tradeId: 'trd_v9_obj_opt',
          positionChangeId: 'pc_v9_obj_opt',
          side: 'Buy',
          quantity: '3',
          fillPrice: '2.50',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
      );

      tx.objectStore('market_meta').put({
        key: 'singleton',
        snapshotId: 1,
        sessionPolicyRevision: 'nyse-algorithmic-v1',
        updatedAt: '2026-11-12T21:00:00.000Z',
      });
      tx.objectStore('market_marks').put({
        id: 'mk_v9_axio',
        symbol: 'AXIO',
        sessionDate: '2026-11-12',
        price: ser('50.50'),
        source: 'Manual',
        intent: 'Initial',
        revision: 1,
        effective: true,
        recordedAt: '2026-11-12T21:30:00.000Z',
      });

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

async function openSpreadPairForReview(h: TestJournalHarness, symbol: string, k1: string, k2: string) {
  const conf = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
    symbol,
    quantity: '2',
    intendedEntryPrice: '3.00',
    expirationDate: '2026-12-18',
    lowerStrike: k1,
    higherStrike: k2,
    spreadStopPrice: '1.50',
    spreadTargetPrice: '7.00',
    underlyingStopPrice: '98.00',
    underlyingStopLossDollars: '300.00',
    underlyingTargetPrice: '115.00',
    economicTime: '2026-11-10T14:45:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: `${symbol} ${k1}/${k2} debit spread`,
      invalidation: 'Spread falls below $1.50',
    },
  });
  if (conf.status !== 'Confirmed') throw new Error(`confirm failed: ${JSON.stringify(conf)}`);
  const trade = conf.postCommit.trade;
  const leg1 = trade.plannedLegs![0]!;
  const leg2 = trade.plannedLegs![1]!;
  const opened = await h.workflows.recordPositionChange({
    tradeId: trade.id,
    expectedFactRevision: trade.factRevision,
    economicTime: '2026-11-10T15:15:00.000Z',
    executions: [
      {
        plannedLegId: leg1.id,
        side: 'Buy',
        quantity: '2',
        fillPrice: '5.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        optionContract: leg1.optionContract!,
      },
      {
        plannedLegId: leg2.id,
        side: 'Sell',
        quantity: '2',
        fillPrice: '2.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg',
        optionContract: leg2.optionContract!,
      },
    ],
    reflection: { kind: 'Defer' },
  });
  if (opened.status !== 'Recorded') throw new Error('open failed');
  return { tradeId: trade.id, factRevision: opened.postCommit.trade.factRevision, leg1, leg2 };
}

describe('D11-14 Mock-Free Integration & Invariants (IndexedDB + Local HTTP Pricing Server)', () => {
  let srv: LocalPricingServerHandle;

  beforeAll(async () => {
    srv = await startLocalPricingServer({ expectedApiKey: 'd11-secret-key' });
  });

  afterAll(async () => {
    await srv.close();
  });

  beforeEach(() => {
    srv.clearFixtures();
    srv.setExpectedApiKey('d11-secret-key');
  });

  it('upgrades live v9 -> v10 preserving Stock/Exact/legacy-Objective trades, reads legacy Objective as NotVerifiable, and blocks new Objective Criteria (OV-10)', async () => {
    const idb = new IDBFactory();
    await seedPreUpgradeV9Workspace(idb);

    const writeGate = { checkWritable: () => ({ writable: true }) as const };
    const clock = createManualClock('2026-11-13T22:00:00.000Z');
    const persistence = createPersistenceSeam({ indexedDB: idb, writeGate });
    const localSecrets = createLocalSecretStore({ indexedDB: idb, writeGate });
    const probes: ReadinessProbes = {
      runStorageDiagnostic: () => persistence.runDiagnosticProbe(),
      inspectRoot: () => persistence.inspectRoot(),
      estimateCapacity: async () => ({
        supported: true,
        quotaBytes: 500 * 1024 * 1024,
        usageBytes: 5 * 1024 * 1024,
      }),
      checkServiceWorkerControl: async () => ({ controlled: true, releaseId: 'rel-d11' }),
      verifyOfflineInventory: async () => ({ valid: true, releaseId: 'rel-d11', assetCount: 6 }),
      checkStorageProtection: async () => ({ state: 'Protected' }),
    };
    const readiness = createRuntimeReadinessController({ clock, probes });
    const catalog = createReferenceCatalog({ persistence, clock });
    const journal = createJournal({ persistence, clock });
    const workspace = createWorkspace({
      persistence,
      readiness,
      catalog,
      journal,
      clock,
      requestPersistentStorage: async () => ({ state: 'Protected' }),
    });
    const marketData = createMarketData({ persistence, clock, localSecrets });
    const tradeRecord = createTradeRecord({ persistence });
    const workflows = createTradeWorkflows({
      persistence,
      catalog,
      journal,
      marketData,
      tradeRecord,
      clock,
    });
    const views = createTradeViews({ persistence, catalog, journal, marketData, tradeRecord, clock });

    const initRes = await workspace.initialize({});
    expect(initRes.status).toBe('Opened');
    if (initRes.status !== 'Opened') return;

    expect(initRes.workspaceStatus.schemaVersion).toBe(SCHEMA_VERSION_V10);
    expect(INSTALLED_CAPABILITY_MANIFEST.manifestVersion).toBe(11);
    expect(INSTALLED_CAPABILITY_MANIFEST.releaseDeliverable).toBe('D11');
    expect(initRes.receipt.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(initRes.receipt.seedAdditions).toEqual(
      expect.arrayContaining([
        VERTICAL_CALL_DEBIT_STRATEGY_ID,
        VERTICAL_CALL_CREDIT_STRATEGY_ID,
        VERTICAL_PUT_DEBIT_STRATEGY_ID,
        VERTICAL_PUT_CREDIT_STRATEGY_ID,
      ]),
    );

    const corvDetail = await views.getTradeDetail('trd_v9_obj_opt');
    expect(corvDetail).not.toBeNull();
    if (corvDetail) {
      expect(corvDetail.trade.selectionCriteria?.strikeRule).toBe('ATM Call');
      expect(corvDetail.derived.fulfillment).toBe('NotVerifiable');
      expect(corvDetail.derived.plannedLegFulfillment).toEqual([]);
    }

    const defs = await journal.getDefinitions();
    const planDef = defs.definitions.find((d) => d.entryTypeId === PLAN_REFLECTION_TYPE_ID)!;

    const snapBeforeReject = await snapshotAllStores(persistence);
    const rejectedObj = await workflows.confirmPlan({
      accountId: 'acct_legacy',
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '2.50',
      contractMode: 'ObjectiveCriteria',
      expirationRule: 'Nearest monthly',
      strikeRule: 'ATM Call',
      optionStopPrice: '1.20',
      optionTargetPrice: '5.50',
      economicTime: '2026-11-13T15:00:00.000Z',
      planReflection: {
        definitionId: planDef.id,
        definitionRevision: planDef.revision,
        thesis: 'Should reject under OV-10',
        invalidation: 'Stop hit',
      },
    });
    expect(rejectedObj.status).toBe('Rejected');
    if (rejectedObj.status === 'Rejected') {
      expect(rejectedObj.errors.some((e) => e.field === 'contractMode')).toBe(true);
    }
    expect(await snapshotAllStores(persistence)).toEqual(snapBeforeReject);
  });

  it('executes full Debit Vertical Spread US1 lifecycle: 2-step open upgrade (AC-POS-005), legged-out balanced-core Q4 evaluation, and full close exact Rational P&L', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      underlyingStopPrice: '98.00',
      underlyingStopLossDollars: '300.00',
      underlyingTargetPrice: '115.00',
      economicTime: '2026-11-10T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'AAPL vertical breakout',
        invalidation: 'Spread falls below $1.50',
      },
    });
    expect(conf.status).toBe('Confirmed');
    if (conf.status !== 'Confirmed') return;

    const trade = conf.postCommit.trade;
    const leg1 = trade.plannedLegs![0]!;
    const leg2 = trade.plannedLegs![1]!;

    // 1st opening PositionChange: Long leg only -> PartiallyFilled, matchedSpreadQuantity = 0
    const open1 = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: trade.factRevision,
      economicTime: '2026-11-10T15:10:00.000Z',
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(open1.status).toBe('Recorded');
    if (open1.status !== 'Recorded') return;
    expect(open1.postCommit.derived.fulfillment).toBe('PartiallyFilled');
    expect(open1.postCommit.derived.matchedSpreadQuantity).toEqual(fromInteger(0));

    // 2nd opening PositionChange before reduction: upgrades PartiallyFilled -> FilledAsPlanned
    const open2 = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: open1.postCommit.trade.factRevision,
      economicTime: '2026-11-10T15:20:00.000Z',
      executions: [
        {
          plannedLegId: leg2.id,
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(open2.status).toBe('Recorded');
    if (open2.status !== 'Recorded') return;
    expect(open2.postCommit.derived.fulfillment).toBe('FilledAsPlanned');
    expect(open2.postCommit.derived.matchedSpreadQuantity).toEqual(fromInteger(2));
    expect(open2.postCommit.derived.entryExitScaling).toBeNull();

    // Leg out 1 Short $110 Call -> 1 balanced spread + 1 excess Long $100 Call
    const legOut = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: open2.postCommit.trade.factRevision,
      economicTime: '2026-11-11T15:10:00.000Z',
      executions: [
        {
          plannedLegId: leg2.id,
          side: 'Buy',
          quantity: '1',
          fillPrice: '1.20',
          fee: '0.50',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(legOut.status).toBe('Recorded');
    if (legOut.status !== 'Recorded') return;
    expect(legOut.postCommit.derived.matchedSpreadQuantity).toEqual(fromInteger(1));

    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '108.00', intent: 'Initial' },
        { symbol: leg1.optionContract!.occKey, sessionDate: '2026-11-11', price: '9.50', intent: 'Initial' },
        { symbol: leg2.optionContract!.occKey, sessionDate: '2026-11-11', price: '2.20', intent: 'Initial' },
      ],
    });
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail).not.toBeNull();
    if (detail && detail.evaluation && detail.evaluation.availability === 'Available') {
      const ev = detail.evaluation;
      expect(ev.balancedCoreNote).toContain('1 balanced spread');
      expect(ev.stopConditions.find((c) => c.target === 'Spread')?.coreDisclosure).toContain(
        '1 balanced spread',
      );
      expect(ev.worstCaseRiskUnbounded).toBe(false);
      expect(ev.maxReward.kind).toBe('Unbounded');
    } else {
      throw new Error(`Expected Available evaluation, got ${JSON.stringify(detail?.evaluation)}`);
    }

    // Close remaining 2 Long $100 Calls + 1 Short $110 Call -> Closed with exact Rational realizedPnl
    const closeAll = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: legOut.postCommit.trade.factRevision,
      economicTime: '2026-11-12T15:30:00.000Z',
      closeReasonId: h.closeReasonIds.targetReached,
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Sell',
          quantity: '2',
          fillPrice: '10.00',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
        {
          plannedLegId: leg2.id,
          side: 'Buy',
          quantity: '1',
          fillPrice: '2.50',
          fee: '0.50',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(closeAll.status).toBe('Recorded');
    if (closeAll.status !== 'Recorded') return;
    expect(closeAll.postCommit.trade.lifecycleState).toBe('Closed');
    expect(closeAll.postCommit.derived.entryExitScaling).toBe('Scaled');
    // Long leg: (10.00 - 5.00) * 200 - 2.00 = +$998.00
    // Short leg: (2.00 - 1.20) * 100 + (2.00 - 2.50) * 100 - (1.00 + 0.50 + 0.50) = $80 - $50 - $2 = +$28.00
    // Total realized P&L: +$1,026.00
    expect(closeAll.postCommit.derived.realizedPnl).toEqual(fromDecimalString('1026.00'));
  });

  it('executes full Credit Vertical Spread US1 lifecycle with exact net credit math', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_PUT_CREDIT_STRATEGY_ID,
      symbol: 'MSFT',
      quantity: '2',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '400',
      higherStrike: '410',
      spreadStopPrice: '5.50',
      spreadTargetPrice: '1.00',
      economicTime: '2026-11-10T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'MSFT holds 410 support',
        invalidation: 'Spread reaches $5.50 debit',
      },
    });
    expect(conf.status).toBe('Confirmed');
    if (conf.status !== 'Confirmed') return;

    const leg1 = conf.postCommit.trade.plannedLegs![0]!; // Long 400 Put
    const leg2 = conf.postCommit.trade.plannedLegs![1]!; // Short 410 Put

    const opened = await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: conf.postCommit.trade.factRevision,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.50',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
        {
          plannedLegId: leg2.id,
          side: 'Sell',
          quantity: '2',
          fillPrice: '4.50',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;
    expect(opened.postCommit.derived.fulfillment).toBe('FilledAsPlanned');

    const closed = await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: opened.postCommit.trade.factRevision,
      economicTime: '2026-11-12T15:30:00.000Z',
      closeReasonId: h.closeReasonIds.targetReached,
      executions: [
        {
          plannedLegId: leg1.id,
          side: 'Sell',
          quantity: '2',
          fillPrice: '0.40',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
        },
        {
          plannedLegId: leg2.id,
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.20',
          fee: '1.00',
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(closed.status).toBe('Recorded');
    if (closed.status !== 'Recorded') return;
    expect(closed.postCommit.trade.lifecycleState).toBe('Closed');
    // Net credit entered $3.00 ($600), closed @ $0.80 debit ($160) minus $4 total fees = +$436.00
    expect(closed.postCommit.derived.realizedPnl).toEqual(fromDecimalString('436.00'));
  });

  it('deduplicates shared Underlying/Contract HTTP Mark recovery across overlapping spreads (AC-REV-002), surfaces Covered subtotal + OV-04 fallback on Day 2, and preserves Q5 warning & Replay', async () => {
    const h = await createTestJournalHarness('2026-11-10T22:00:00.000Z', {
      pricingBaseUrl: srv.baseUrl,
    });
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'd11-secret-key' });

    const spreadA = await openSpreadPairForReview(h, 'AAPL', '100', '110');
    const spreadB = await openSpreadPairForReview(h, 'AAPL', '110', '120');
    await h.openLongStock({
      symbol: 'AAPL',
      qty: '10',
      entry: '105.00',
      stop: '98.00',
      target: '115.00',
      economicTime: '2026-11-10T15:00:00.000Z',
      deferReflection: true,
    });

    const c100 = spreadA.leg1.optionContract!.occKey;
    const c110 = spreadA.leg2.optionContract!.occKey;
    const c120 = spreadB.leg2.optionContract!.occKey;

    srv.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-10')],
      o: [104],
      h: [107],
      l: [103],
      c: [106],
    });
    srv.setOptionQuotes(c100, { updated: [nyCloseEpochSec('2026-11-10')], bid: [7.4], ask: [7.6] });
    srv.setOptionQuotes(c110, { updated: [nyCloseEpochSec('2026-11-10')], bid: [1.9], ask: [2.1] });
    srv.setOptionQuotes(c120, { updated: [nyCloseEpochSec('2026-11-10')], bid: [0.4], ask: [0.6] });

    const day1 = await h.dailyReview.open('2026-11-10');
    expect(day1.marks.filter((m) => m.symbol === 'AAPL')).toHaveLength(1);
    expect(day1.marks.filter((m) => m.symbol === c110)).toHaveLength(1);
    expect(srv.requests.filter((r) => r.pathname.includes(c110))).toHaveLength(1);
    expect(srv.requests.filter((r) => r.pathname.includes('/stocks/candles/D/AAPL'))).toHaveLength(
      1,
    );

    // Day 2: remove c110 quote (404 no_data) -> Covered subtotal + OV-04 dated fallback
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    srv.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-10'), nyCloseEpochSec('2026-11-11')],
      o: [104, 106],
      h: [107, 109],
      l: [103, 105],
      c: [106, 108],
    });
    srv.setOptionQuotes(c100, { updated: [nyCloseEpochSec('2026-11-11')], bid: [8.4], ask: [8.6] });
    srv.setOptionQuotes(c110, { updated: [], bid: [], ask: [], s: 'no_data' });
    srv.setOptionQuotes(c120, { updated: [nyCloseEpochSec('2026-11-11')], bid: [0.7], ask: [0.9] });

    const day2 = await h.dailyReview.open('2026-11-11');
    const spreadAItem = day2.trades.find((t) => t.tradeId === spreadA.tradeId)!;
    expect(spreadAItem.evaluation.availability).toBe('Unavailable');
    if (spreadAItem.evaluation.availability === 'Unavailable') {
      expect(spreadAItem.evaluation.partial.coveredSubtotalLabel).toBe('Covered open P&L (1 of 2 legs)');
      expect(spreadAItem.evaluation.partial.missingLegDetails?.[0]?.occKey).toBe(c110);
      expect(spreadAItem.evaluation.partial.missingLegDetails?.[0]?.sessionDate).toBe('2026-11-11');
      expect(spreadAItem.evaluation.priorContext?.asOfSessionDate).toBe('2026-11-10');
    }

    // Save inverted manual mark on c110 -> Q5 InvertedNetSpread non-blocking warning + Replay leg columns
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: c110,
      sessionDate: '2026-11-11',
      price: '9.00',
      intent: 'Initial',
    });
    const day2Warn = await h.dailyReview.open('2026-11-11');
    const warnItem = day2Warn.trades.find((t) => t.tradeId === spreadA.tradeId)!;
    expect(warnItem.spreadMarkWarning?.code).toBe('InvertedNetSpread');

    const replayView = await h.views.replayTrade(spreadA.tradeId, { asOfSessionDate: '2026-11-11' });
    expect(replayView.status).toBe('Ready');
    if (replayView.status === 'Ready') {
      expect(replayView.view.replay.strikeLines).toHaveLength(2);
      expect(replayView.view.replay.spreadWidthBounds).not.toBeNull();
      const s2 = replayView.view.replay.sessions[1]!;
      expect(s2.optionMarksByLeg).toHaveLength(2);
      expect(s2.netSpreadMarkDisplay).toBe('-$0.50');
    }
  });

  it('property: realizedPnl + openPnl === combinedPnl and balanced 1:1 spreads always satisfy bounded risk & reward', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('Debit' as const, 'Credit' as const),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 14 }),
        fc.integer({ min: 1, max: 14 }),
        (cashflow, qty, entryCentsTimes50, m1Step, m2Step) => {
          const isDebit = cashflow === 'Debit';
          const strategyProductKey = isDebit
            ? VERTICAL_CALL_DEBIT_PRODUCT_KEY
            : VERTICAL_CALL_CREDIT_PRODUCT_KEY;
          const entryStr = ((entryCentsTimes50 * 50) / 100).toFixed(2);
          const assessed = assessTradePlan({
            strategyProductKey,
            symbol: 'AAPL',
            quantity: String(qty),
            intendedEntryPrice: entryStr,
            expirationDate: '2026-12-18',
            lowerStrike: '100',
            higherStrike: '110',
            spreadStopPrice: isDebit ? '0.25' : '9.50',
            spreadTargetPrice: isDebit ? '9.00' : '0.25',
          });
          expect(assessed.status).toBe('Accepted');
          if (assessed.status !== 'Accepted') return;

          const leg1 = assessed.plannedLegs![0]!;
          const leg2 = assessed.plannedLegs![1]!;
          const plan = {
            strategyProductKey,
            isMultiLeg: true,
            structureCashflow: cashflow,
            instrumentKind: 'Option' as const,
            positionSide: assessed.positionSide,
            multiplier: 100 as const,
            plannedLegs: assessed.plannedLegs,
            plannedQuantity: ExactNumber.toJSON(fromInteger(qty)),
            intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
            stopPrice: ExactNumber.toJSON(assessed.stopPrice),
            targetPrice: ExactNumber.toJSON(assessed.targetPrice),
            planConditions: assessed.conditions,
          };
          const execs = [
            makeExecution({
              id: 'p1',
              side: leg1.side === 'Long' ? 'Buy' : 'Sell',
              quantity: String(qty),
              fillPrice: '6.00',
              fee: '0.00',
              plannedLegId: leg1.id,
              plannedLegIntent: 'PlannedLeg',
              optionContract: leg1.optionContract!,
              economicTime: '2026-11-10T15:00:00.000Z',
              recordedSequence: 2,
            }),
            makeExecution({
              id: 'p2',
              side: leg2.side === 'Long' ? 'Buy' : 'Sell',
              quantity: String(qty),
              fillPrice: '3.00',
              fee: '0.00',
              plannedLegId: leg2.id,
              plannedLegIntent: 'PlannedLeg',
              optionContract: leg2.optionContract!,
              economicTime: '2026-11-10T15:00:00.000Z',
              recordedSequence: 3,
            }),
          ];
          const derived = deriveTradePosition({
            storedLifecycleState: 'Open',
            plan,
            originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
            executions: execs,
            calendar: nyseSessionCalendar,
          });
          const lowLegPrice = (m1Step * 0.5).toFixed(2);
          const highLegPrice = ((m1Step + m2Step) * 0.5).toFixed(2);
          // For Call Debit (leg1=Long 100, leg2=Short 110) & Call Credit (leg1=Short 100, leg2=Long 110),
          // $100 Call always trades above $110 Call in valid arbitrage-free markets with spread <= $10 width.
          const leg1Mark = highLegPrice;
          const leg2Mark = lowLegPrice;
          const optMap = new Map([
            [leg1.optionContract!.occKey, { sessionDate: '2026-11-10', price: ser(leg1Mark) }],
            [leg2.optionContract!.occKey, { sessionDate: '2026-11-10', price: ser(leg2Mark) }],
          ]);
          const ev = evaluateTrade({
            derived,
            expectedSessionDate: '2026-11-10',
            todayMark: { sessionDate: '2026-11-10', price: ser('105.00') },
            priorMark: null,
            todayOptionMarksByOccKey: optMap,
            todayUnavailableAcknowledged: false,
            plan,
            originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
            calendar: nyseSessionCalendar,
          });
          expect(ev.availability).toBe('Available');
          if (ev.availability === 'Available') {
            expect(add(ev.realizedPnl, ev.openPnl)).toEqual(ev.combinedPnl);
            expect(ev.worstCaseRiskUnbounded).toBe(false);
            expect(cmp(ev.worstCaseRisk, fromInteger(0))).toBeGreaterThanOrEqual(0);
            expect(ev.maxReward.kind).toBe('Value');
            if (ev.maxReward.kind === 'Value') {
              const totalBound = add(ev.worstCaseRisk, ev.maxReward.dollars);
              const maxSpan = mul(mul(fromInteger(10), fromInteger(qty)), fromInteger(100));
              expect(cmp(totalBound, maxSpan)).toBe(0);
              expect(ev.maxReward.display).toBe(toMoneyString(ev.maxReward.dollars));
            }
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it('guarantees zero IndexedDB store mutation across rejected spread plan and position-change inputs', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const snap0 = await snapshotAllStores(h.persistence);

    const badPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '110',
      higherStrike: '100',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      economicTime: '2026-11-10T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Inverted strikes must fail',
        invalidation: 'Stop',
      },
    });
    expect(badPlan.status).toBe('Rejected');
    if (badPlan.status === 'Rejected') {
      expect(badPlan.errors.some((e) => e.field === 'higherStrike')).toBe(true);
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(snap0);

    const spread = await openSpreadPairForReview(h, 'AAPL', '100', '110');
    const snapBeforeBadPc = await snapshotAllStores(h.persistence);
    const badPc = await h.workflows.recordPositionChange({
      tradeId: spread.tradeId,
      expectedFactRevision: spread.factRevision,
      economicTime: '2026-11-11T15:00:00.000Z',
      executions: [
        {
          plannedLegId: 'wrong-leg-id',
          side: 'Sell',
          quantity: '1',
          fillPrice: '4.00',
          fee: '0.50',
          plannedLegIntent: 'PlannedLeg',
          optionContract: spread.leg1.optionContract!,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(badPc.status).toBe('Rejected');
    if (badPc.status === 'Rejected') {
      expect(badPc.errors.some((e) => e.field === 'executions[0].plannedLegId')).toBe(true);
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(snapBeforeBadPc);
  });
});
