import { createMutationGuard } from '../coordinators/mutation-guard.ts';
import { createDailyReview } from '../coordinators/daily-review/index.ts';
import { createTradeViews, type ReplayTradeRequest, type ReplayTradeResult, type TradeBrowseRequest, type TradeDetailRequest } from '../coordinators/trade-views/index.ts';
import { createTradeWorkflows, type PositionChangeCommand } from '../coordinators/trade-workflows/index.ts';
import { createWorkspace, installedCapabilities, type MigrationStageHooks, type RestoreStageHooks } from '../coordinators/workspace/index.ts';
import type { ExportPort } from '../coordinators/workspace/backup-export.ts';
import type { DownloadPort, FileSelectionPort, HostPort } from '../delivery/host.ts';
import { createReadinessSession, evaluateReadiness, type CapacityRequirement, type ReadinessSession } from '../delivery/readiness.ts';
import { toRuntimeNotWritable } from '../delivery/write-gate.ts';
import type { Clock } from '../domain/time/index.ts';
import { createJournal } from '../modules/journal/index.ts';
import { createMarketData } from '../modules/market-data/index.ts';
import { createReferenceCatalog } from '../modules/reference-catalog/index.ts';
import { createTradeRecord } from '../modules/trade-record/index.ts';
import { nyseSessionPolicy, type SessionPolicy } from '../domain/session-policy/index.ts';
import { createPersistence, type IdGenerator, type LifecycleLock } from '../persistence/index.ts';
import { createCredentialStore } from '../persistence/credentials.ts';
import type { ProviderAdapterModule } from '../modules/market-data/provider/port.ts';

export interface ApplicationDeps {
  readonly indexedDB: IDBFactory;
  readonly host: HostPort;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly releaseId: string;
  // Only the Node suite supplies this, to stand in for a later release's policy (D4 section 6.0).
  readonly sessionPolicy?: SessionPolicy;
  readonly capacityRequirement: CapacityRequirement;
  // The Workspace lifecycle lock: the Web Locks API in the browser, the disclosed in-process lock
  // in Node (D2 section 6.0).
  readonly locks: LifecycleLock;
  // Migration stage-boundary hooks: only the faults build supplies them (D2 T2.16).
  readonly migrationHooks?: MigrationStageHooks;
  // Restore stage-boundary hooks: only the faults build supplies them (D8 T8.15).
  readonly restoreHooks?: RestoreStageHooks;
  // Only the bench build's generator supplies this (D2 T2.20): while it returns true, mutations
  // skip the per-mutation readiness recheck (D1 A4).
  readonly skipMutationRecheck?: () => boolean;
  // The backup host ports (D8 A128): the export pipeline (a worker in the browser; absent, it runs in
  // process, as in Node), the download that offers the file, and the file selection the Backup page and
  // the Restore flow use. A host that supplies no download port cannot offer a backup.
  readonly exportPort?: ExportPort;
  readonly download?: DownloadPort;
  readonly fileSelection?: FileSelectionPort;
  // The installed pricing adapters (D11 P187), passed in by the browser entry point, which alone loads the
  // Vite registry; plain-Node importers of this file build without any.
  readonly pricingAdapters?: readonly ProviderAdapterModule[];
}

// The single application facade used by the UI and by the Node integration suite. It exposes
// exactly the public operations in the Installed Capability Manifest, grouped under the same
// names; every authoritative mutation runs through the readiness guard.
export async function createApplication(deps: ApplicationDeps) {
  // The session and the persistence write gate refer to each other.
  const holder: { session?: ReadinessSession } = {};
  const sessionPolicy = deps.sessionPolicy ?? nyseSessionPolicy;
  const writeGate = {
    current: () => toRuntimeNotWritable(holder.session!.current()),
    recheck: async () => toRuntimeNotWritable(await holder.session!.recheck()),
  };
  const persistence = createPersistence({ indexedDB: deps.indexedDB, ids: deps.ids, sessionPolicy: sessionPolicy.identity, writeGate });
  // The key lives in a database of its own, behind the same write gate (D11 A334).
  const credentials = createCredentialStore({ indexedDB: deps.indexedDB, writeGate });
  // Launch inspects the root with its startup cleanup (D2 T2.8), which also tells persistence which
  // database is current. Once this instance knows a Workspace, a recheck only reads the root, so a
  // prepared Restore candidate survives until apply (D8 A135, Q10). Until then (first run, where no
  // pointer existed at launch) a recheck still inspects, so it picks up a Workspace another tab or
  // this one has created since.
  let known = false;
  const session = await createReadinessSession(async () => {
    const rootInspection = await (known ? persistence.lookupRoot() : persistence.inspectRoot());
    if (rootInspection.kind === 'KnownWorkspace') known = true;
    return evaluateReadiness({
      host: deps.host,
      rootInspection,
      capacityRequirement: deps.capacityRequirement,
      pageReleaseId: deps.releaseId,
    });
  });
  holder.session = session;

  const guard = createMutationGuard(session, deps.skipMutationRecheck, () => persistence.supersededRefusal());
  const catalog = createReferenceCatalog({ persistence, ids: deps.ids });
  const journal = createJournal({ persistence, ids: deps.ids, clock: deps.clock });
  const tradeRecord = createTradeRecord({ persistence, ids: deps.ids });
  const pricingAdapterIds = (deps.pricingAdapters ?? []).map((a) => a.descriptor.providerId);
  const workspace = createWorkspace({ persistence, session, catalog, journal, host: deps.host, ids: deps.ids, clock: deps.clock, releaseId: deps.releaseId, sessionPolicy, locks: deps.locks, migrationHooks: deps.migrationHooks, restoreHooks: deps.restoreHooks, credentials, providerAdapters: pricingAdapterIds, backup: { ...(deps.exportPort && { export: deps.exportPort }), ...(deps.download && { download: deps.download }) } });
  const marketData = createMarketData({ persistence, ids: deps.ids, clock: deps.clock, sessionPolicy, pricing: { providers: (deps.pricingAdapters ?? []).map((a) => a.descriptor), adapters: deps.pricingAdapters ?? [], credentials, writeGate } });
  const tradeWorkflows = createTradeWorkflows({ persistence, catalog, journal, marketData, tradeRecord, clock: deps.clock, guard });
  // Daily Review shares this one Market Data (D4 A39): it never builds its own or sees the policy.
  const dailyReview = createDailyReview({ persistence, tradeRecord, catalog, journal, marketData, guard });
  const tradeViews = createTradeViews({ persistence, catalog, journal, tradeRecord, marketData, clock: deps.clock });

  return {
    Workspace: {
      initialize: (request: Parameters<typeof workspace.initialize>[0]) => workspace.initialize(request),
      getStatus: () => workspace.getStatus(),
      requestDurability: () => workspace.requestDurability(),
      // Backup and Restore (D8 A129-A138): each runs its own readiness and binding checks.
      exportBackup: (request: Parameters<typeof workspace.exportBackup>[0]) => workspace.exportBackup(request),
      confirmBackup: (request: Parameters<typeof workspace.confirmBackup>[0]) => workspace.confirmBackup(request),
      prepareRestore: (request: Parameters<typeof workspace.prepareRestore>[0]) => workspace.prepareRestore(request),
      applyPreparedRestore: (request: Parameters<typeof workspace.applyPreparedRestore>[0]) => workspace.applyPreparedRestore(request),
    },
    ReferenceCatalog: {
      save: (command: Parameters<typeof catalog.save>[0]) => guard.run('ReferenceCatalog.save', () => catalog.save(command)),
      query: (request: Parameters<typeof catalog.query>[0]) => catalog.query(request),
      resolve: (requirements: Parameters<typeof catalog.resolve>[0]) => catalog.resolve(requirements),
    },
    Journal: {
      getDefinitions: (request: Parameters<typeof journal.getDefinitions>[0]) => journal.getDefinitions(request),
      query: (query: Parameters<typeof journal.query>[0]) => journal.query(query),
      // ResolveDebt from Trade Detail (Source Trade Detail, P17): the one Journal write the UI reaches.
      save: (command: Parameters<typeof journal.save>[0]) => guard.run('Journal.save', () => journal.save(command)),
    },
    TradeWorkflows: {
      confirmPlan: (command: Parameters<typeof tradeWorkflows.confirmPlan>[0]) => tradeWorkflows.confirmPlan(command),
      recordPositionChange: (command: PositionChangeCommand) => tradeWorkflows.recordPositionChange(command),
    },
    TradeViewsAndReporting: {
      // Generic in the lifecycle, so the Planned, Open and Closed forms are each typed (T2.11, T6.16).
      browseTrades: <L extends 'Planned' | 'Open' | 'Closed'>(request: TradeBrowseRequest<L>) => tradeViews.browseTrades(request),
      getTradeDetail: (request: TradeDetailRequest) => tradeViews.getTradeDetail(request),
      replayTrade: (request: ReplayTradeRequest): Promise<ReplayTradeResult> => tradeViews.replayTrade(request),
    },
    // Market Data mutates only through the guard; queries and recovery read. DailyReview.save is
    // guarded inside the coordinator, which owns its commit.
    MarketData: {
      save: (command: Parameters<typeof marketData.save>[0]) => guard.run('MarketData.save', () => marketData.save(command)),
      query: (query: Parameters<typeof marketData.query>[0]) => marketData.query(query),
      recover: (request: Parameters<typeof marketData.recover>[0]) => marketData.recover(request),
      // The key is write-only: neither operation returns it (D11 A334).
      configureProvider: (command: Parameters<typeof marketData.configureProvider>[0]) => guard.run('MarketData.configureProvider', () => marketData.configureProvider(command)),
      getProviderConfiguration: () => marketData.getProviderConfiguration(),
    },
    DailyReview: {
      open: (request: Parameters<typeof dailyReview.open>[0]) => dailyReview.open(request),
      getTrade: (request: Parameters<typeof dailyReview.getTrade>[0]) => dailyReview.getTrade(request),
      // Both overloads pass through: Action and Debt saves keep their result, SaveReviewMarks may answer a bare ReviewChanged.
      save: dailyReview.save,
    },
    capabilities: installedCapabilities(deps.releaseId, sessionPolicy.identity, pricingAdapterIds),
    session,
    persistence,
    // The host's file selection, for the screens that choose a backup file (the UI facade does not carry it).
    fileSelection: deps.fileSelection,
  };
}

export type Application = Awaited<ReturnType<typeof createApplication>>;

// The operation groups of the facade, named as in the Installed Capability Manifest.
export const FACADE_GROUPS = ['Workspace', 'ReferenceCatalog', 'Journal', 'TradeWorkflows', 'TradeViewsAndReporting', 'MarketData', 'DailyReview'] as const;

export function facadeOperations(app: Application): string[] {
  return FACADE_GROUPS.flatMap((group) => Object.keys(app[group]).map((op) => `${group}.${op}`)).sort();
}

// What the UI may call: the public operation groups and the capability manifest only.
export type UiFacade = Pick<Application, (typeof FACADE_GROUPS)[number] | 'capabilities'>;
