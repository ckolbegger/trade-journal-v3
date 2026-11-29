// Shared setup of the D11 Node integration suites (plan section 7.1): the real facade from createApplication on fake-indexeddb,
// with the real Marketdata.app adapter pointed at the emulator's base URL (disclosed: A338). Credentials are canary strings only.
import type { Application } from '../../../src/app/compose.ts';
import { createApplication } from '../../../src/app/compose.ts';
import { fixedClock } from '../../../src/domain/time/index.ts';
import * as marketdata from '../../../src/adapters/pricing/marketdata-app/index.ts';
import type { ProviderAdapterModule } from '../../../src/modules/market-data/provider/port.ts';
import { startEmulator, type Emulator } from '../../support/marketdata-emulator/server.ts';
import { TEST_CAPACITY } from '../../support/stack.ts';
import { device, onboardedAt, type Device } from '../d7/support.ts';

import { dumpAll } from '../d4/support.ts';

export { dumpAll };
export { device, type Device };

// A canary, never a real key.
export const CANARY = 'CANARY-key-d11-integration-7f3a91';
export const PROVIDER_ID = 'marketdata-app';

// The real adapter, its descriptor pointing at the emulator (the adapter takes its base URL from the descriptor).
export function adapterFor(emulator: Emulator): ProviderAdapterModule {
  return { descriptor: { ...marketdata.descriptor, baseUrl: emulator.baseUrl }, create: marketdata.create };
}

// An application on the device, its clock at `now` (default the device's), with the emulator as the installed pricing provider.
export function launchWith(d: Device, emulator: Emulator, now: string = d.now, extra: Partial<Parameters<typeof createApplication>[0]> = {}): Promise<Application> {
  return createApplication({
    indexedDB: d.factory,
    host: d.testHost.host,
    clock: fixedClock(now),
    ids: d.ids,
    releaseId: d.testHost.releaseId,
    capacityRequirement: TEST_CAPACITY,
    locks: d.locks,
    pricingAdapters: [adapterFor(emulator)],
    download: d.testHost.downloads.port,
    fileSelection: d.testHost.files.port,
    ...extra,
  });
}

export interface World {
  readonly emulator: Emulator;
  readonly d: Device;
  readonly app: Application;
}

const open: { emulator: Emulator; apps: Application[] }[] = [];

// Closes every emulator and application a case opened: call it from afterEach, so a failed case leaves nothing listening.
export async function closeWorlds(): Promise<void> {
  for (const { emulator, apps } of open.splice(0)) {
    for (const app of apps) app.persistence.close();
    await emulator.close();
  }
}

// Registers an emulator to be closed as soon as it starts, so a throw before any application is tracked leaks nothing.
function watch(emulator: Emulator): Emulator {
  if (!open.some((o) => o.emulator === emulator)) open.push({ emulator, apps: [] });
  return emulator;
}

// Registers an application to be closed with its emulator.
export function track(emulator: Emulator, app: Application): Application {
  const entry = open.find((o) => o.emulator === emulator);
  if (entry) entry.apps.push(app);
  else open.push({ emulator, apps: [app] });
  return app;
}

// A new Workspace on a device whose clock reads `now`, with the emulator (which requires the canary as its token) and no Trade.
export async function newWorld(now: string): Promise<World> {
  const emulator = watch(await startEmulator({ token: CANARY }));
  const d = await device(undefined, now);
  const app = track(emulator, await launchWith(d, emulator));
  const opened = await app.Workspace.initialize({ timeZone: 'America/New_York' });
  if (opened.kind !== 'Opened') throw new Error(`initialize: ${opened.kind}`);
  return { emulator, d, app };
}

// An onboarded Workspace seeded by `seed` with no provider installed (the older suites' helpers), then reopened with the emulator installed.
export async function seededWorld<T>(now: string, seed: (app: Application, d: Device) => Promise<T>): Promise<World & { seeded: T }> {
  const emulator = watch(await startEmulator({ token: CANARY }));
  const { d, app: first } = await onboardedAt(now);
  track(emulator, first);
  const seeded = await seed(first, d);
  first.persistence.close();
  const app = track(emulator, await launchWith(d, emulator));
  return { emulator, d, app, seeded };
}

export async function enableProvider(app: Application, key = CANARY) {
  const saved = await app.MarketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: PROVIDER_ID, apiKey: key } });
  if (saved.kind !== 'Saved') throw new Error(`configureProvider: ${JSON.stringify(saved)}`);
  return saved.view;
}

// One session's daily candle. The default open, high and low bracket the close, as a real candle does (a Bar whose close is outside its range is refused).
export const candle = (date: string, close: string, o = close, h = (Number(close) + 1).toFixed(2), l = (Number(close) - 1).toFixed(2)) => ({ date, o, h, l, c: close, v: 1000 });

// The completed sessions of one Instrument from `from` to `to`, as the Review Date's series reads them.
export async function seriesOf(app: Application, key: string, from: string, to: string) {
  const result = await app.MarketData.query({ kind: 'ReadSeries', context: { kind: 'Review', reviewDate: REVIEW_DATE }, instrumentKey: key, from, to });
  if (result.kind !== 'Series') throw new Error(`ReadSeries: ${result.kind}`);
  return result.points;
}

export interface StoredMark { readonly revisionId: string; readonly price: string; readonly source: unknown; readonly intention?: string; readonly supersedes?: string; readonly revisionNumber: number }

// An observation record as the Workspace stores it (read raw, as the older suites read their dumps).
export interface StoredObservation {
  readonly tradingDate: string;
  readonly instrumentKey: string;
  readonly resolutionRevision: number;
  readonly marks: readonly StoredMark[];
  readonly effectiveMarkId: string | null;
  readonly bars: readonly Record<string, unknown>[];
  readonly effectiveBarId: string | null;
  readonly acknowledgments: readonly Record<string, unknown>[];
  readonly effectiveAcknowledgmentId: string | null;
}

export async function observationsOf(factory: Parameters<typeof dumpAll>[0]): Promise<StoredObservation[]> {
  const dump = await dumpAll(factory);
  return Object.entries(dump).find(([name]) => name.startsWith('tj-ws-'))![1]['observations'] as StoredObservation[];
}

export const CANDLES = (symbol: string) => `/v1/stocks/candles/D/${symbol}/`;

// Tuesday 2026-10-13 12:00 in New York: the Review Date 2026-10-12 is completed (its Bar counts from 16:30 that day).
export const TUESDAY_NOON = '2026-10-13T16:00:00Z';
export const REVIEW_DATE = '2026-10-12';
