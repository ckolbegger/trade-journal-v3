import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createMarketData } from '../../src/market-data/market-data';
import { createMarketDataAppProvider } from '../../src/market-data/marketdata-app-provider';
import { CURRENT_SCHEMA_VERSION, createPersistenceSeam } from '../../src/persistence/idb';
import { createLocalSecretStore } from '../../src/persistence/local-secrets';
import { createManualClock } from '../../src/shared/clock';
import { startLocalPricingServer, type LocalPricingServerHandle } from '../helpers/local-pricing-server';
import { snapshotAllStores } from '../helpers/store-snapshot';

describe('MarketData provider configuration (D10-05)', () => {
  let server: LocalPricingServerHandle;

  beforeAll(async () => {
    server = await startLocalPricingServer({ expectedApiKey: 'md-live-key-9876' });
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clearFixtures();
    server.setExpectedApiKey('md-live-key-9876');
    server.setStockCandles('SPY', {
      t: [Math.floor(Date.parse('2026-11-27T20:30:00.000Z') / 1000)],
      o: [595],
      h: [598],
      l: [594],
      c: [597],
    });
  });

  function createHarness(initialWritable = true) {
    const idb = new IDBFactory();
    let writable = initialWritable;
    const writeGate = {
      checkWritable: () =>
        writable
          ? ({ writable: true } as const)
          : ({
              writable: false,
              reason: 'RecoveryOnly',
              failedChecks: ['service_worker_control'],
            } as const),
    };
    const persistence = createPersistenceSeam({ indexedDB: idb, writeGate });
    const localSecrets = createLocalSecretStore({ indexedDB: idb, writeGate });
    const clock = createManualClock('2026-11-30T15:00:00.000Z');
    const provider = createMarketDataAppProvider({ baseUrl: server.baseUrl });
    const marketData = createMarketData({
      persistence,
      clock,
      localSecrets,
      pricingProviders: { marketdata_app: provider },
    });

    const initMeta = () =>
      persistence.runWriteTransaction(['workspace_meta'], (tx) => {
        tx.put('workspace_meta', {
          key: 'singleton',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          timeZone: 'America/New_York',
          settingsRevision: 1,
          workspaceRevision: 1,
          initializedAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

    return {
      idb,
      persistence,
      localSecrets,
      marketData,
      initMeta,
      setWritable: (v: boolean) => {
        writable = v;
      },
    };
  }

  it('defaults to Disabled and transitions to Enabled while isolating API key inside tjv3_local_secrets', async () => {
    const h = createHarness();
    await h.initMeta();

    const initial = await h.marketData.getProviderConfiguration();
    expect(initial).toEqual({
      providerId: null,
      enabled: false,
      status: 'Disabled',
      hasCredential: false,
      revision: 0,
      updatedAt: null,
    });

    const res = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: '  md-live-key-9876  ',
      expectedRevision: 0,
    });
    expect(res.status).toBe('Configured');
    if (res.status !== 'Configured') return;

    expect(res.configuration).toEqual({
      providerId: 'marketdata_app',
      enabled: true,
      status: 'Enabled',
      hasCredential: true,
      revision: 1,
      updatedAt: '2026-11-30T15:00:00.000Z',
    });
    expect(JSON.stringify(res)).not.toContain('md-live-key-9876');
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');

    const snapshot = await snapshotAllStores(h.persistence);
    expect(JSON.stringify(snapshot)).not.toContain('md-live-key-9876');
  });

  it('reports NeedsSetup when config is enabled without a local secret and preserves historical provenance on DisableProvider', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });

    // Simulate restored workspace backup on a new device where tjv3_local_secrets has no key
    await h.localSecrets.deleteSecret('marketdata_app');

    const afterRestore = await h.marketData.getProviderConfiguration();
    expect(afterRestore).toEqual({
      providerId: 'marketdata_app',
      enabled: true,
      status: 'NeedsSetup',
      hasCredential: false,
      revision: 1,
      updatedAt: '2026-11-30T15:00:00.000Z',
    });

    // Re-entering key restores Enabled cleanly
    const reEnabled = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
      expectedRevision: 1,
    });
    expect(reEnabled.status).toBe('Configured');
    if (reEnabled.status === 'Configured') {
      expect(reEnabled.configuration.status).toBe('Enabled');
      expect(reEnabled.configuration.revision).toBe(2);
    }

    // Disabling with clearCredential deletes secret and sets Disabled
    const disabled = await h.marketData.configureProvider({
      kind: 'DisableProvider',
      clearCredential: true,
      expectedRevision: 2,
    });
    expect(disabled.status).toBe('Configured');
    if (disabled.status === 'Configured') {
      expect(disabled.configuration.status).toBe('Disabled');
      expect(disabled.configuration.hasCredential).toBe(false);
    }
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
  });

  it('tests valid and invalid credentials non-mutatingly without changing stores or local secrets', async () => {
    const h = createHarness();
    await h.initMeta();
    const before = await snapshotAllStores(h.persistence);

    const draftTest = await h.marketData.configureProvider({
      kind: 'TestConnection',
      apiKey: 'md-live-key-9876',
    });
    expect(draftTest).toEqual({
      status: 'ConnectionTested',
      result: { ok: true },
    });
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);

    const badTest = await h.marketData.configureProvider({
      kind: 'TestConnection',
      apiKey: 'wrong-key',
    });
    expect(badTest).toMatchObject({
      status: 'ConnectionTested',
      result: { ok: false, code: 'Unauthorized' },
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
  });

  it('rolls back local secret on optimistic revision Conflict during EnableMarketDataApp', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });
    const staleBefore = await snapshotAllStores(h.persistence);

    const conflict = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-new-key',
      expectedRevision: 99,
    });
    expect(conflict.status).toBe('Conflict');
    expect(await snapshotAllStores(h.persistence)).toEqual(staleBefore);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');
  });

  it('deletes newly written secret on Conflict when no prior secret existed', async () => {
    const h = createHarness();
    await h.initMeta();
    const before = await snapshotAllStores(h.persistence);

    const conflict = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-brand-new-key',
      expectedRevision: 99,
    });
    expect(conflict.status).toBe('Conflict');
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
  });

  it('rejects blank API keys with exact field error and zero store or secret writes', async () => {
    const h = createHarness();
    await h.initMeta();
    const before = await snapshotAllStores(h.persistence);

    const blankRes = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: '   ',
    });
    expect(blankRes).toEqual({
      status: 'Rejected',
      field: 'apiKey',
      message: 'MarketData.app API key is required.',
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
  });

  it('blocks EnableMarketDataApp under RuntimeNotWritable with zero store or secret writes', async () => {
    const h = createHarness();
    await h.initMeta();
    const before = await snapshotAllStores(h.persistence);

    h.setWritable(false);
    const blocked = await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });
    expect(blocked).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'RecoveryOnly',
      failedChecks: ['service_worker_control'],
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.hasSecret('marketdata_app')).toBe(false);
  });

  it('rolls back newly written secret if persistence.runWriteTransaction throws unexpectedly during EnableMarketDataApp', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });

    const failingMarketData = createMarketData({
      persistence: {
        ...h.persistence,
        async runWriteTransaction() {
          throw new Error('Simulated IDB commit failure');
        },
      },
      clock: createManualClock('2026-11-30T15:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: { marketdata_app: createMarketDataAppProvider({ baseUrl: server.baseUrl }) },
    });

    await expect(
      failingMarketData.configureProvider({
        kind: 'EnableMarketDataApp',
        apiKey: 'md-replacement-key',
      }),
    ).rejects.toThrow('Simulated IDB commit failure');

    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');
  });

  it('aborts DisableProvider with clearCredential cleanly before mutating config when secret store denies writes', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });

    const restrictedSecrets = {
      ...h.localSecrets,
      async deleteSecret() {
        return {
          status: 'RuntimeNotWritable' as const,
          reason: 'Unsupported' as const,
          failedChecks: ['storage_diagnostic' as const],
        };
      },
    };
    const restrictedMarketData = createMarketData({
      persistence: h.persistence,
      clock: createManualClock('2026-11-30T15:00:00.000Z'),
      localSecrets: restrictedSecrets,
      pricingProviders: { marketdata_app: createMarketDataAppProvider({ baseUrl: server.baseUrl }) },
    });
    const before = await snapshotAllStores(h.persistence);

    const res = await restrictedMarketData.configureProvider({
      kind: 'DisableProvider',
      clearCredential: true,
    });
    expect(res).toEqual({
      status: 'RuntimeNotWritable',
      reason: 'Unsupported',
      failedChecks: ['storage_diagnostic'],
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');
  });

  it('restores prior local secret if DisableProvider with clearCredential hits optimistic revision Conflict', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });
    const before = await snapshotAllStores(h.persistence);

    const conflict = await h.marketData.configureProvider({
      kind: 'DisableProvider',
      clearCredential: true,
      expectedRevision: 99,
    });
    expect(conflict.status).toBe('Conflict');
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');
  });

  it('restores prior local secret if persistence fails or returns RuntimeNotWritable during DisableProvider with clearCredential', async () => {
    const h = createHarness();
    await h.initMeta();
    await h.marketData.configureProvider({
      kind: 'EnableMarketDataApp',
      apiKey: 'md-live-key-9876',
    });
    const before = await snapshotAllStores(h.persistence);

    let deletedBeforeThrow = false;
    const throwingMarketData = createMarketData({
      persistence: {
        ...h.persistence,
        async runWriteTransaction() {
          deletedBeforeThrow = (await h.localSecrets.getSecret('marketdata_app')) === null;
          throw new Error('Simulated IDB failure during DisableProvider');
        },
      },
      clock: createManualClock('2026-11-30T15:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: { marketdata_app: createMarketDataAppProvider({ baseUrl: server.baseUrl }) },
    });

    await expect(
      throwingMarketData.configureProvider({
        kind: 'DisableProvider',
        clearCredential: true,
      }),
    ).rejects.toThrow('Simulated IDB failure during DisableProvider');
    expect(deletedBeforeThrow).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');

    let deletedBeforeBlocked = false;
    const readOnlyTxMarketData = createMarketData({
      persistence: {
        ...h.persistence,
        async runWriteTransaction() {
          deletedBeforeBlocked = (await h.localSecrets.getSecret('marketdata_app')) === null;
          return {
            status: 'RuntimeNotWritable' as const,
            reason: 'RecoveryOnly' as const,
            failedChecks: ['service_worker_control' as const],
          };
        },
      },
      clock: createManualClock('2026-11-30T15:00:00.000Z'),
      localSecrets: h.localSecrets,
      pricingProviders: { marketdata_app: createMarketDataAppProvider({ baseUrl: server.baseUrl }) },
    });

    const blocked = await readOnlyTxMarketData.configureProvider({
      kind: 'DisableProvider',
      clearCredential: true,
    });
    expect(deletedBeforeBlocked).toBe(true);
    expect(blocked.status).toBe('RuntimeNotWritable');
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-live-key-9876');
  });
});
