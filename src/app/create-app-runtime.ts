import { createReferenceCatalog, type ReferenceCatalog } from '../catalog/reference-catalog';
import { createDailyReview, type DailyReview } from '../daily-review/daily-review';
import { createJournal, type Journal } from '../journal/journal';
import { createMarketData, type MarketData } from '../market-data/market-data';
import { createMarketDataAppProvider } from '../market-data/marketdata-app-provider';
import { createPersistenceSeam, type PersistenceSeam } from '../persistence/idb';
import { createLocalSecretStore } from '../persistence/local-secrets';
import {
  createRuntimeReadinessController,
  type RuntimeReadinessController,
} from '../runtime/readiness';
import {
  createBrowserReadinessProbes,
  registerAppServiceWorker,
  requestBrowserPersistentStorage,
  type SwUpdateHandle,
} from '../runtime/sw-client';
import { systemClock, type Clock } from '../shared/clock';
import { createTradeRecord, type TradeRecord } from '../trade-record/trade-record';
import { createTradeViews, type TradeViewsAndReporting } from '../trade-views/trade-views';
import { createTradeWorkflows, type TradeWorkflows } from '../trade-workflows/trade-workflows';
import { createWorkspace, type Workspace } from '../workspace/workspace';

export interface AppRuntime {
  readonly persistence: PersistenceSeam;
  readonly readiness: RuntimeReadinessController;
  readonly catalog: ReferenceCatalog;
  readonly journal: Journal;
  readonly marketData: MarketData;
  readonly dailyReview: DailyReview;
  readonly tradeRecord: TradeRecord;
  readonly workflows: TradeWorkflows;
  readonly views: TradeViewsAndReporting;
  readonly workspace: Workspace;
  readonly clock: Clock;
  registerServiceWorker(onUpdateAvailable: (handle: SwUpdateHandle) => void): Promise<void>;
}

/**
 * Restricts test-only pricing URL override to loopback hosts (`localhost` / `127.0.0.1`)
 * so injected globals on any production origin can never redirect Bearer-authenticated requests.
 */
export function resolveMarketDataBaseUrl(
  overrideCandidate: unknown,
  currentHostname?: string,
): string | undefined {
  if (typeof overrideCandidate !== 'string' || !overrideCandidate.trim()) {
    return undefined;
  }
  const host =
    currentHostname ??
    (typeof window !== 'undefined' && window.location ? window.location.hostname : '');
  if (host !== 'localhost' && host !== '127.0.0.1') {
    return undefined;
  }
  try {
    const parsed = new URL(overrideCandidate.trim());
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return parsed.origin;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function createBrowserAppRuntime(): AppRuntime {
  const gateHolder: { checkWritable: RuntimeReadinessController['checkWritable'] } = {
    checkWritable: () => ({
      writable: false,
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    }),
  };

  const persistence = createPersistenceSeam({
    indexedDB: typeof window !== 'undefined' ? window.indexedDB : null,
    writeGate: { checkWritable: () => gateHolder.checkWritable() },
  });
  const localSecrets = createLocalSecretStore({
    indexedDB: typeof window !== 'undefined' ? window.indexedDB : null,
    writeGate: { checkWritable: () => gateHolder.checkWritable() },
  });
  const baseUrlOverride = resolveMarketDataBaseUrl(
    (globalThis as { readonly __TJV3_MARKETDATA_BASE_URL__?: unknown }).__TJV3_MARKETDATA_BASE_URL__,
  );

  const probes = createBrowserReadinessProbes(persistence);
  const readiness = createRuntimeReadinessController({
    clock: systemClock,
    probes,
  });
  gateHolder.checkWritable = () => readiness.checkWritable();

  const catalog = createReferenceCatalog({ persistence, clock: systemClock });
  const journal = createJournal({ persistence, clock: systemClock });
  const marketData = createMarketData({
    persistence,
    clock: systemClock,
    localSecrets,
    pricingProviders: {
      marketdata_app: createMarketDataAppProvider(
        baseUrlOverride ? { baseUrl: baseUrlOverride } : undefined,
      ),
    },
  });
  const tradeRecord = createTradeRecord({ persistence });
  const dailyReview = createDailyReview({
    persistence,
    clock: systemClock,
    catalog,
    tradeRecord,
    journal,
    marketData,
  });
  const workflows = createTradeWorkflows({
    persistence,
    clock: systemClock,
    catalog,
    tradeRecord,
    journal,
    marketData,
  });
  const views = createTradeViews({
    persistence,
    clock: systemClock,
    catalog,
    tradeRecord,
    journal,
    marketData,
  });

  const workspace = createWorkspace({
    persistence,
    readiness,
    catalog,
    journal,
    clock: systemClock,
    requestPersistentStorage: requestBrowserPersistentStorage,
  });

  return {
    persistence,
    readiness,
    catalog,
    journal,
    marketData,
    dailyReview,
    tradeRecord,
    workflows,
    views,
    workspace,
    clock: systemClock,
    async registerServiceWorker(onUpdateAvailable) {
      await registerAppServiceWorker({ onUpdateAvailable });
    },
  };
}
