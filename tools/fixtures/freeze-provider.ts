// The schema-8 Workspace fixture with provider content (D11 T11.32): the frozen workspace-v8 (never touched) opened by this release with the
// Marketdata.app emulator installed as the pricing provider, then driven by the app's own commands: the provider is enabled with a canary
// key (never a real one), the Review Date's gaps are recovered (fetched stock and option Marks with their Bars), a fetched Mark is overridden
// by hand, and acknowledgments are saved (one is then resolved by a fetched Mark, one stays). The from-scratch freezer cannot run at schema 8
// (a Sell is refused for a missing Plan Departure Reason), so the content starts from workspace-v8's own, as T11.6.2 did from workspace-v7.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createApplication } from '../../src/app/compose.ts';
import { fixedClock } from '../../src/domain/time/index.ts';
import * as marketdata from '../../src/adapters/pricing/marketdata-app/index.ts';
import { createInProcessLifecycleLock } from '../../src/persistence/index.ts';
import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
import { startEmulator } from '../../tests/support/marketdata-emulator/server.ts';
import { nodeTestHost } from '../../tests/support/node-test-host.ts';
import { TEST_CAPACITY } from '../../tests/support/stack.ts';
import { sequentialIds } from '../../tests/support/workspace.ts';
import { withWalkedReflections } from '../fixture-views.ts';
import { dumpDatabases, FIXTURES_DIR, GENERATOR_VERSION, launchOn, loadDump, viewsOf, type WorkspaceDump } from './workspace-fixture.ts';

// A canary, never a real key: the fixture's credential store holds it and no backup line may.
export const FIXTURE_CANARY = 'CANARY-key-d11-fixture-9c41e7a2';
const PROVIDER_ID = 'marketdata-app';
// Friday 2026-11-20 is the Review Date; the exposure starts on the Monday before it.
const REVIEW_DATE = '2026-11-20';
const EXPOSURE = '2026-11-16T14:00:00Z';
const SESSIONS = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', REVIEW_DATE] as const;
const STOCKS: readonly (readonly [string, number])[] = [['KO', 48], ['CSCO', 52], ['QRS', 20], ['XYZ', 60], ['MNO', 44]];
const MNO_PUT = 'MNO261218P00045000';
const XYZ_CALL = 'XYZ261120C00055000';
const closeOf = (date: string) => Date.parse(`${date}T21:00:00Z`) / 1000;

// The stored observation's resolution revision of a key and date, read as the older suites read their dumps.
async function resolutionRevisionOf(factory: Parameters<typeof dumpDatabases>[0], key: string, date: string): Promise<number> {
  const databases = await dumpDatabases(factory);
  const records = Object.entries(databases).find(([name]) => name.startsWith('tj-ws-'))![1].stores['observations']!.records as { instrumentKey: string; tradingDate: string; resolutionRevision: number }[];
  const found = records.find((r) => r.instrumentKey === key && r.tradingDate === date);
  if (!found) throw new Error(`no observation of ${key} on ${date}`);
  return found.resolutionRevision;
}

export async function freezeProvider(dir: string, fromName: string): Promise<void> {
  const base = JSON.parse(await readFile(path.join(FIXTURES_DIR, fromName, 'dump.json'), 'utf8')) as WorkspaceDump;
  if (base.schemaVersion !== SCHEMA_VERSION) throw new Error(`${fromName} holds schema ${base.schemaVersion}`);
  const emulator = await startEmulator({ token: FIXTURE_CANARY });
  try {
    const factory = await loadDump(base);
    const host = await nodeTestHost(factory);
    const app = await createApplication({
      indexedDB: factory,
      host: host.host,
      clock: fixedClock(base.asOf),
      ids: sequentialIds('fp8'),
      releaseId: host.releaseId,
      capacityRequirement: TEST_CAPACITY,
      locks: createInProcessLifecycleLock(),
      pricingAdapters: [{ descriptor: { ...marketdata.descriptor, baseUrl: emulator.baseUrl }, create: marketdata.create }],
    });
    const opened = await app.Workspace.initialize({});
    if (opened.kind !== 'Opened') throw new Error(`initialize: ${opened.kind}`);
    const enabled = await app.MarketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: PROVIDER_ID, apiKey: FIXTURE_CANARY } });
    if (enabled.kind !== 'Saved') throw new Error(`configureProvider: ${JSON.stringify(enabled)}`);

    // What the provider holds: five stocks' daily candles, a put's mids on the sessions before the Review Date, and the expiring call's mid.
    for (const [symbol, start] of STOCKS) {
      emulator.state.setCandles(symbol, SESSIONS.map((date, i) => {
        const close = start + i * 0.5;
        return { date, o: (close - 0.25).toFixed(2), h: (close + 1).toFixed(2), l: (close - 1).toFixed(2), c: close.toFixed(2), v: 1000 + i };
      }));
    }
    for (const [i, date] of SESSIONS.slice(1, 4).entries()) {
      emulator.state.setOptionQuote(MNO_PUT, date, { bid: (3.4 + i * 0.1).toFixed(2), ask: (3.6 + i * 0.1).toFixed(2), last: '3.50', updated: closeOf(date) });
    }
    emulator.state.setOptionQuote(XYZ_CALL, REVIEW_DATE, { bid: '0.05', ask: '0.10', last: '0.05', updated: closeOf(REVIEW_DATE) });

    // Two acknowledgments: PFE's stays (the provider has nothing for it), QRS's is resolved by the fetched Mark that follows.
    for (const [key, date] of [['PFE', REVIEW_DATE], ['QRS', '2026-11-17']] as const) {
      const acknowledged = await app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: key, tradingDate: date, reason: 'No quote seen', expectedResolutionRevision: 'None' });
      if (acknowledged.kind !== 'Saved') throw new Error(`AssertUnavailable ${key}: ${JSON.stringify(acknowledged)}`);
    }
    const instruments = [...STOCKS.map(([symbol]) => symbol), MNO_PUT, XYZ_CALL].map((instrumentKey) => ({ instrumentKey, earliestExposure: EXPOSURE }));
    const recovered = await app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments });
    if (recovered.kind !== 'Recovered') throw new Error(`recover: ${recovered.kind}`);
    if (recovered.diagnostics.length > 0) throw new Error(`recover diagnostics: ${JSON.stringify(recovered.diagnostics)}`);

    // A Manual override of a fetched Mark: KO's Wednesday close.
    const koRecord = (await app.MarketData.query({ kind: 'ResolveFrames', context: { kind: 'Historical', tradingDate: '2026-11-18' }, instruments: ['KO'] }));
    if (koRecord.kind !== 'Frames') throw new Error(`ResolveFrames: ${koRecord.kind}`);
    const resolution = koRecord.frames[0]!.resolution;
    if (resolution.kind !== 'Available') throw new Error('KO 2026-11-18 has no fetched Mark');
    const overridden = await app.MarketData.save({ intention: 'OverrideManualValuation', instrumentKey: 'KO', tradingDate: '2026-11-18', price: '48.75', expectedResolutionRevision: await resolutionRevisionOf(factory, 'KO', '2026-11-18') });
    if (overridden.kind !== 'Saved') throw new Error(`OverrideManualValuation: ${JSON.stringify(overridden)}`);
    console.log(`fixtures:freeze provider: ${emulator.calls.length} emulator requests`);
    app.persistence.close();

    const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: base.asOf, databases: await dumpDatabases(factory) };
    // The views are read as verify:fixtures reads them: a fresh application on the dump, no provider installed.
    const reopened = await launchOn(await loadDump(dump), base.asOf, sequentialIds('verify'));
    const status = await reopened.Workspace.initialize({});
    if (status.kind !== 'Opened') throw new Error(`reopen: ${status.kind}`);
    const views = withWalkedReflections(await viewsOf(reopened, SCHEMA_VERSION, base.asOf));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'dump.json'), `${JSON.stringify(dump, null, 2)}\n`);
    await writeFile(path.join(dir, 'expected-views.json'), `${JSON.stringify(views, null, 2)}\n`);
    console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, ${fromName} plus provider content, databases ${Object.keys(dump.databases).join(', ')})`);
  } finally {
    await emulator.close();
  }
}
