// Shared support for the D11 browser suite (plan section 7.2): every spec runs at 1280 and at 375 wide through forBothWidths and asserts the
// same information, fields and actions at both (AC-UI-002). The emulator (A338, disclosed test infrastructure) runs in the spec's own process on
// an operating-system-assigned port; the faults build points the pricing adapter at it through the providerBase override (P188). Keys are canary strings only.
import type { BrowserContext, Page } from '@playwright/test';
import { createTrades, defineSetup, expect, firstPage, FOUR_TRADES, launchAt, MONDAY_1700, onboardedAt, openReview, type Profile, type Setup } from '../d4/support.ts';
import { test as d1Test } from '../d1/support.ts';
import { confirmOptionPlan, OC, recordOptionEntry } from '../d7/support.ts';
import { instrumentKey } from '../../src/domain/instrument/index.ts';
import { startEmulator, type Emulator } from '../../tests/support/marketdata-emulator/server.ts';

// The option contract of the Long Call fixture (the integration suites' XYZ call).
const XYZ_CALL = { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } as const;
export { expect, firstPage, launchAt, MONDAY_1700, openReview };
export const WIDTHS = [1280, 375] as const;

// The canary key every D11 browser case types; the emulator requires it as its token, so a wrong key is a refused key.
export const KEY = 'CANARY-key-d11-browser-5c2e90';
export const TUESDAY_1530 = '2026-10-13T19:30:00Z';
export const TUESDAY_1620 = '2026-10-13T20:20:00Z';
export const TUESDAY_1640 = '2026-10-13T20:40:00Z';
export const WEDNESDAY_1000 = '2026-10-14T14:00:00Z';

// The faults build is served (the d1 test fixture), and the case gets an emulator that requires KEY.
export const test = d1Test.extend<{ emulator: Emulator }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring form.
  emulator: async ({}, provide) => {
    const emulator = await startEmulator({ token: KEY });
    await provide(emulator);
    await emulator.close();
  },
});

// Launches the profile at the instant with the adapter pointed at the emulator, from the page's first script on, in every document the context loads.
export async function launchD11(profile: Profile, emulator: Emulator, instant: string, options: { offline?: boolean; width?: number } = {}): Promise<BrowserContext> {
  const context = await launchAt(profile, instant, options);
  await context.addInitScript((base) => {
    (window as unknown as { __tjProviderBase?: string }).__tjProviderBase = base;
  }, emulator.baseUrl);
  return context;
}

// The page of a launched context, on the app's first screen.
export async function openApp(context: BrowserContext, path = '/'): Promise<Page> {
  const page = await firstPage(context);
  await page.goto(path);
  return page;
}

// Runs one case at 1280 and one at 375 wide: the same body, the same assertions (AC-UI-002).
export interface Fixtures {
  readonly copySetup: <T>(setup: Setup<T>) => Promise<T>;
  readonly profile: Profile;
  readonly emulator: Emulator;
  readonly server: { close(): Promise<void> };
}
export function forBothWidths(title: string, body: (width: number, fixtures: Fixtures) => Promise<void>, timeout = 180_000): void {
  for (const width of WIDTHS) {
    test(`${title} at ${width}`, async ({ copySetup, profile, emulator, server }) => {
      test.setTimeout(timeout);
      await body(width, { copySetup, profile, emulator, server });
    });
  }
}

// Onboarded at Mon Oct 12 17:00 with ABC (100 shares at $30.00) and DEF (100 shares at $40.00), built once per worker; no key is saved.
export const ABC_DEF_D11 = defineSetup('d11-abc-def', async (profile) => {
  const { context, page } = await onboardedAt(profile, MONDAY_1700);
  const [abc, def] = await createTrades(page, [FOUR_TRADES[1]!, FOUR_TRADES[2]!]);
  return { context, made: { ABC: abc!, DEF: def! } };
});

// The same Workspace with the pricing provider connected: the key is typed on Price data and saved (nothing is fetched until a Review opens).
export const CONNECTED = defineSetup('d11-connected', async (profile) => {
  const { context, page } = await onboardedAt(profile, MONDAY_1700);
  const [abc, def] = await createTrades(page, [FOUR_TRADES[1]!, FOUR_TRADES[2]!]);
  await connectOn(page);
  return { context, made: { ABC: abc!, DEF: def! } };
});

// Onboarded at Mon Oct 12 17:00 with one Long Call on XYZ (2 contracts, $55, Nov 20, bought at 2.00 on Oct 12 at 10:00) and the key saved.
export const OPTION_CONNECTED = defineSetup('d11-option-connected', async (profile) => {
  const { context, page } = await onboardedAt(profile, MONDAY_1700);
  await confirmOptionPlan(page, { ...OC, planTime: '2026-10-12T09:00' });
  await recordOptionEntry(page, [{ quantity: '2', price: '2.00', fee: '0.65', time: '2026-10-12T10:00' }]);
  await connectOn(page);
  return { context, made: {} };
});

// The OCC key of the Long Call above, which is also the provider's option symbol.
export const OPTION_SYMBOL = instrumentKey(XYZ_CALL);

export type { Setup };

// Types KEY on Price data and presses Save key; works at either width.
export async function connectOn(page: Page, key = KEY): Promise<void> {
  await openPriceData(page);
  await page.getByLabel('API key').fill(key);
  await page.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect(page.getByText('Connected · key saved', { exact: true })).toBeVisible();
}

// Reaches Price data the way the width allows: the primary navigation at 1280, the About page's link at 375 (the narrow bar has no entry).
export async function openPriceData(page: Page): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Price data', exact: true });
  if (await nav.isVisible()) await nav.click();
  else {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'About', exact: true }).click();
    await page.getByRole('link', { name: 'Price data', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toBeVisible();
}

// Opens the Backup page: the primary navigation at 1280, the About page's link at 375.
export async function openBackup(page: Page): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Backup', exact: true });
  if (await nav.isVisible()) await nav.click();
  else {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'About', exact: true }).click();
    await page.getByRole('link', { name: 'Backup', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Backup', level: 1 })).toBeVisible();
}

// Sets the emulator's candles for one Instrument, each close bracketed by its high and low.
export function setCloses(emulator: Emulator, symbol: string, closes: Readonly<Record<string, string>>): void {
  emulator.state.setCandles(
    symbol,
    Object.entries(closes).map(([date, c]) => ({ date, o: c, h: (Number(c) + 1).toFixed(2), l: (Number(c) - 1).toFixed(2), c, v: 1000 })),
  );
}

// The page has no sideways scroll.
export async function expectNoSidewaysScroll(page: Page, where: string): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `${where}: the page scrolls sideways` }).toBeLessThanOrEqual(0);
}

export async function setWidth(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}
