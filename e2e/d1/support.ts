// Shared support for the D1 browser suite (plan section 6.2): the release harness server on
// localhost:5175, persistent Chromium profiles, the read-only IndexedDB probe, and UI steps that
// drive the production screens.
import { test as base, chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { LANE_COOKIE, laneServer, startReleaseServer, type ReleaseServer } from '../../tools/release-server.ts';
import { detail } from '../support/detail/index.ts';

export { expect };
// Every later suite's support re-exports this one, so each spec reads Trade Detail through these (plan section 6.3).
export { detail, eachDrawer, openDrawer } from '../support/detail/index.ts';

export const BASE_URL = 'http://localhost:5175';
// The worker's lane on the run's shared server (e2e/global-setup.ts): every browser the worker launches carries it, so the release
// it is served, and a stop, are the worker's own.
const LANES = process.env['TJ_RELEASE_LANES'];
const LANE = `w${process.env['TEST_PARALLEL_INDEX'] ?? '0'}`;
async function joinLane(context: BrowserContext): Promise<BrowserContext> {
  if (LANES) await context.addCookies([{ name: LANE_COOKIE, value: LANE, domain: 'localhost', path: '/', expires: Math.floor(Date.now() / 1000) + 86_400 }]);
  return context;
}
export const ZONE = 'America/New_York';
// Two named waits. STEP is for a check in the middle of a test; it matches Playwright's own default of 5 s,
// so a plain expect needs no option and the name is used only where the default differs (clicks, element states).
// LAUNCH is the first sign of life after the app opens (launch, relaunch, reload, restore, an update or migration
// notice), when a release must claim the page first. Measured worst cases sit far below both.
export const STEP = { timeout: 5_000 };
export const LAUNCH = { timeout: 10_000 };

export interface Profile {
  readonly dir: string;
  // Launches the browser on this profile; closing the context is a full browser restart.
  launch(options?: { offline?: boolean; userAgent?: string; width?: number; touch?: boolean }): Promise<BrowserContext>;
}

// A saved setup (plan/setup-snapshot-plan.md): a state that many tests build through the screens, built once per worker and copied to each test that asks.
// `build` runs on an empty profile, leaves the app on the state, and returns its (still open) context and what the test needs to know about it (the Trade ids).
export interface Setup<T> {
  readonly name: string;
  readonly build: (profile: Profile) => Promise<{ context: BrowserContext; made: T }>;
}
export const defineSetup = <T>(name: string, build: Setup<T>['build']): Setup<T> => ({ name, build });

interface SavedSetups {
  // The setup's finished profile folder and what its build returned, built on first use on the release the asking test's server serves.
  saved<T>(setup: Setup<T>, server: ReleaseServer): Promise<{ dir: string; made: T }>;
}

export const test = base.extend<{ server: ReleaseServer; profile: Profile; copySetup: <T>(setup: Setup<T>) => Promise<T>; fullChromium: boolean; chromiumBuild: void }, { savedSetups: SavedSetups }>({
  // A spec that walks focus with Tab sets this (`test.use({ fullChromium: true })`): its profiles launch the full Chromium build in new
  // headless mode, where Tab past the page's last control wraps back into the page; in the headless shell it leaves the page.
  fullChromium: [false, { option: true }],
  chromiumBuild: [
    async ({ fullChromium }, provide) => {
      fullBuild = fullChromium;
      await provide();
      fullBuild = false;
    },
    { auto: true },
  ],
  // Routine cases serve the faults build (P2); update cases switch to the harness releases.
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring form.
  server: async ({}, provide) => {
    // The worker's lane on the run's shared server when the config started one, else a server of the test's own.
    const server = LANES ? laneServer(LANES, LANE) : await startReleaseServer({ root: process.cwd(), release: 'dist-faults' });
    await provide(server);
    await server.close();
  },
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring form.
  profile: async ({}, provide, info) => {
    const dir = info.outputPath('profile');
    // Every context the test launches is closed when the test ends, so a failure leaves no browser running
    // (closing a context the test already closed does nothing).
    const plain = profileAt(dir);
    const launched: BrowserContext[] = [];
    try {
      await provide({
        dir,
        launch: async (options) => {
          const context = await plain.launch(options);
          launched.push(context);
          return context;
        },
      });
    } finally {
      await Promise.all(launched.map((context) => context.close().catch(() => undefined)));
    }
  },
  // A test asks for a setup by name and gets a copy of its folder as its own profile, plus what the build returned. A test that asks for nothing keeps an empty profile.
  // Each setup is built once for the whole run (TJ_SAVED_SETUPS, e2e/global-setup.ts): the first worker to ask builds it, and the others wait for its result file.
  savedSetups: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring form.
    async ({}, provide, workerInfo) => {
      const shared = process.env['TJ_SAVED_SETUPS'];
      const root = shared ?? path.join(workerInfo.project.outputDir, `saved-setups-${workerInfo.workerIndex}`);
      if (!shared) rmSync(root, { recursive: true, force: true });
      // Keyed by setup and release: a copy is only handed to a test serving the release it was built on.
      const built = new Map<string, Promise<{ dir: string; made: unknown; release: string }>>();
      const build = async <T>(setup: Setup<T>, server: ReleaseServer, dir: string) => {
        mkdirSync(dir, { recursive: true });
        // Every context the builder's profile launches is closed when the build ends, failed or not.
        const plain = profileAt(dir);
        const launched: BrowserContext[] = [];
        try {
          const { context, made } = await setup.build({
            dir,
            launch: async (options) => {
              const opened = await plain.launch(options);
              launched.push(opened);
              return opened;
            },
          });
          await context.close();
          return { dir, made, release: server.current() };
        } finally {
          await Promise.all(launched.map((opened) => opened.close().catch(() => undefined)));
        }
      };
      await provide({
        saved: async <T>(setup: Setup<T>, server: ReleaseServer) => {
          const release = server.current();
          const key = `${setup.name}@${release}`;
          if (!built.has(key)) {
            built.set(key, (async () => {
              // Built through the asking test's own server, on the release it serves now (the server is not switched).
              const dir = path.join(root, release.replace(/\W+/g, '_'), setup.name);
              const result = `${dir}.result`;
              try {
                if (!shared) return await build(setup, server, dir);
                mkdirSync(path.dirname(dir), { recursive: true });
                let mine = true;
                try {
                  mkdirSync(`${dir}.lock`);
                } catch {
                  mine = false;
                }
                if (mine) {
                  const done = await build(setup, server, dir).catch((cause: unknown) => ({ failed: cause instanceof Error ? cause.message : String(cause) }));
                  writeFileSync(`${result}.tmp`, serialize(done));
                  renameSync(`${result}.tmp`, result);
                }
                while (!existsSync(result)) await new Promise((resolve) => setTimeout(resolve, 100));
                const done = deserialize(readFileSync(result)) as { dir: string; made: unknown; release: string } | { failed: string };
                if ('failed' in done) throw new Error(done.failed);
                return done;
              } catch (cause) {
                // The failure is kept, not retried: each asking test fails at once naming the setup, where a retry would repeat a long build that already failed.
                throw new Error(`Saved setup "${setup.name}" failed to build: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
              }
            })());
          }
          const { dir, made, release: builtOn } = await built.get(key)!;
          if (builtOn !== release) throw new Error(`Saved setup "${setup.name}" was built on ${builtOn} but this test serves ${release}`);
          return { dir, made: made as T };
        },
      });
      if (!shared) rmSync(root, { recursive: true, force: true });
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  copySetup: async ({ profile, savedSetups, server }, provide) => {
    await provide(async <T>(setup: Setup<T>): Promise<T> => {
      const { dir, made } = await savedSetups.saved(setup, server);
      mkdirSync(profile.dir, { recursive: true });
      // An APFS clone of the finished folder, without Chromium's lock files.
      execFileSync('cp', ['-c', '-R', `${dir}/.`, profile.dir]);
      for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) rmSync(path.join(profile.dir, lock), { force: true });
      return made;
    });
  },
});

// Whether the running test's profiles launch the full Chromium build (the `fullChromium` option); a worker runs one test at a time.
let fullBuild = false;

export function profileAt(dir: string): Profile {
  return {
    dir,
    launch: async (options = {}) =>
      // The headless shell, which starts in a fraction of the full build's time and work; a test that asks for it gets the full
      // Chromium build in new headless mode. A killed browser is relaunched with its own spawn (spawnedBrowser), never through here.
      joinLane(await chromium.launchPersistentContext(path.resolve(dir), {
        ...(fullBuild ? { channel: 'chromium' } : {}),
        baseURL: BASE_URL,
        timezoneId: ZONE,
        viewport: { width: options.width ?? 1280, height: 900 },
        offline: options.offline ?? false,
        ...(options.userAgent ? { userAgent: options.userAgent } : {}),
        ...(options.touch ? { hasTouch: true } : {}),
      })),
  };
}

// Connects to a browser spawned with --remote-debugging-port=0 on the profile folder, by the port it wrote to DevToolsActivePort.
export async function connectSpawned(dir: string): Promise<Browser> {
  const portFile = path.resolve(dir, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 50; attempt++) {
    const port = existsSync(portFile) ? readFileSync(portFile, 'utf8').split('\n')[0] : undefined;
    const browser = port ? await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined) : undefined;
    if (browser) {
      await joinLane(browser.contexts()[0]!);
      return browser;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('could not connect to the browser');
}

export async function firstPage(context: BrowserContext): Promise<Page> {
  return context.pages()[0] ?? (await context.newPage());
}

// The plain-language explanation the shell shows for each failed readiness check.
export const EXPLANATION = {
  diagnostic: 'This browser could not complete a test save and read-back of its storage.',
  capacity: 'There is not enough storage space available in this browser for your journal and its safety margin.',
  control: "The app's offline component is not in control of this page yet.",
  inventory: "The app's offline copy is missing or damaged, so it could not reopen without a network.",
} as const;
export type Check = keyof typeof EXPLANATION;

// B1.5 and B1.6: each check singly, then two together.
export const FAULT_SETS: readonly (readonly Check[])[] = [['diagnostic'], ['capacity'], ['control'], ['inventory'], ['diagnostic', 'capacity'], ['control', 'inventory']];

export interface ProbedDatabase {
  readonly version: number;
  readonly stores: Record<string, unknown[]>;
  // Primary keys in each index, by "store.index".
  readonly indexes: Record<string, unknown[]>;
}

// The read-only probe: reads every existing database with the raw API and never writes. It opens
// only databases that already exist, so it cannot create one.
export function probe(page: Page): Promise<Record<string, ProbedDatabase>> {
  return page.evaluate(async () => {
    const out: Record<string, { version: number; stores: Record<string, unknown[]>; indexes: Record<string, unknown[]> }> = {};
    const request = <T>(r: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error ?? new Error('probe read failed'));
      });
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const db = await request(indexedDB.open(name));
      const entry = { version: db.version, stores: {} as Record<string, unknown[]>, indexes: {} as Record<string, unknown[]> };
      for (const storeName of Array.from(db.objectStoreNames)) {
        const store = db.transaction(storeName, 'readonly').objectStore(storeName);
        entry.stores[storeName] = await request(store.getAll());
        for (const indexName of Array.from(store.indexNames)) {
          const index = db.transaction(storeName, 'readonly').objectStore(storeName).index(indexName);
          entry.indexes[`${storeName}.${indexName}`] = await request(index.getAllKeys());
        }
      }
      db.close();
      out[name] = entry;
    }
    return out;
  });
}

export function workspaceOf(probed: Record<string, ProbedDatabase>): ProbedDatabase | undefined {
  return Object.entries(probed).find(([name]) => name.startsWith('tj-ws-'))?.[1];
}

// First run: accept the proposed zone.
export async function startJournal(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Start your journal' })).toBeVisible(LAUNCH);
  await page.getByLabel('Time zone').selectOption(ZONE);
  await page.getByRole('button', { name: 'Start my journal' }).click();
}

export async function onboard(page: Page, institution = 'Fidelity', account = 'Roth IRA'): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Add your brokerage account' })).toBeVisible();
  await page.getByLabel('Institution').fill(institution);
  await page.getByLabel('Account').fill(account);
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expectNoTradesYet(page);
}

// The Trades view opens on its Open tab (D2 A32); a direct navigation to the Planned list uses this.
export const PLANNED = '/?lifecycle=Planned';

export async function openPlanned(page: Page): Promise<void> {
  const tab = page.getByRole('tablist', { name: 'Trades by lifecycle' }).getByRole('tab', { name: 'Planned' });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

// A new Workspace's Trades view: the Open tab's Empty state, then the Planned tab's.
export async function expectNoTradesYet(page: Page): Promise<void> {
  await expect(page.getByText('No open trades. Recording an entry on a Planned Trade opens it.')).toBeVisible();
  await openPlanned(page);
  await expect(page.getByText('No planned trades yet')).toBeVisible();
}

export interface PlanValues {
  readonly symbol: string;
  readonly quantity: string;
  readonly entry: string;
  readonly stop: string;
  readonly target: string;
  readonly thesis: string;
  readonly invalidation: string;
}

// AC-PLAN-001's Long Stock Plan: 100 @ 50, Stop 47.50, Target 56.
export const PLAN: PlanValues = {
  symbol: 'XYZ',
  quantity: '100',
  entry: '50',
  stop: '47.50',
  target: '56',
  thesis: 'Breakout above the 50-day on volume.',
  invalidation: 'A close back below 48.',
};

export async function fillPlan(page: Page, values: PlanValues = PLAN): Promise<void> {
  await expect(page.getByRole('heading', { name: 'New Plan' })).toBeVisible(LAUNCH);
  await page.getByLabel('Symbol').fill(values.symbol);
  await page.getByLabel('Quantity').fill(values.quantity);
  await page.getByLabel('Intended entry').fill(values.entry);
  await page.getByLabel('Stop').fill(values.stop);
  await page.getByLabel('Target').fill(values.target);
  await page.getByLabel('Why this trade, why now?').fill(values.thesis);
  await page.getByLabel('What would invalidate the thesis?').fill(values.invalidation);
  await page.getByRole('radiogroup', { name: 'Conviction' }).getByLabel('4').check();
  await page.getByRole('radiogroup', { name: 'Primary emotion' }).getByLabel('Calm').check();
}

// Fills and confirms a Plan, ending on its Trade Detail.
export async function confirmPlan(page: Page, values: PlanValues = PLAN): Promise<void> {
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'New Plan' }).click();
  await fillPlan(page, values);
  await page.getByRole('button', { name: 'Confirm Plan' }).click();
  await expect(detail.heading(page, values.symbol)).toBeVisible();
}

// A fresh profile taken through first run and onboarding, left on the Trades page.
export async function onboardedPage(context: BrowserContext, query = ''): Promise<Page> {
  const page = await firstPage(context);
  await page.goto(`${BASE_URL}/${query}`);
  await startJournal(page);
  await onboard(page);
  return page;
}
