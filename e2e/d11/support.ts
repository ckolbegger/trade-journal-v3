// Shared support for the D11 browser suite (plan section 7.2): every spec runs at 1280 and at 375 wide through forBothWidths and asserts the
// same information, fields and actions at both (AC-UI-002). The emulator (A338, disclosed test infrastructure) runs in the spec's own process on
// an operating-system-assigned port; the faults build points the pricing adapter at it through the providerBase override (P188). Keys are canary strings only.
import type { BrowserContext, Page } from '@playwright/test';
import { answerSlipQuestions, createTrades, expectMarksSaved, marksStepOf, defineSetup, expect, firstPage, FOUR_TRADES, launchAt, MONDAY_1700, onboardedAt, openReview, type Profile, type Setup } from '../d4/support.ts';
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
export const TUESDAY_1000 = '2026-10-13T14:00:00Z';
export const FRIDAY_1000 = '2026-10-16T14:00:00Z';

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

// Seconds since the epoch of an instant, as the provider stamps a quote.
export const epochOf = (instant: string): number => Date.parse(instant) / 1000;

// A trade's Replay with every kind of session (AC-MARK-004), built through the Review twice on CONNECTED's ABC (100 shares bought Mon Oct 12):
// Mon Oct 12 a Bar (opens 29.20, high 30.40, low 28.60, closes 29.00); Tue Oct 13 close-only (the provider had none, so $29.40 is typed); Wed Oct 14 a gap (never marked);
// Thu Oct 15 a Bar (opens 28.40, high 30.10, low 28.20, closes 29.80). The context is left open at Fri Oct 16 10:00 on the Open list; the Trade's id is returned.
export const CANDLE_BARS = {
  monday: { o: '29.20', h: '30.40', l: '28.60', c: '29.00' },
  thursday: { o: '28.40', h: '30.10', l: '28.20', c: '29.80' },
} as const;
export async function buildCandleTrade(profile: Profile, emulator: Emulator, ids: { ABC: string }, width: number): Promise<{ context: BrowserContext; page: Page }> {
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50', '2026-10-14': '41.20', '2026-10-15': '41.80' });
  emulator.state.setCandles('ABC', [{ date: '2026-10-12', ...CANDLE_BARS.monday, v: 1000 }]);
  const first = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const reviewed = await openApp(first);
  await openReview(reviewed);
  const step = marksStepOf(reviewed);
  await step.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true }).fill('29.40');
  await answerSlipQuestions(reviewed);
  await step.getByRole('button', { name: /^Save Marks/ }).click();
  await expectMarksSaved(reviewed);
  await first.close();
  emulator.state.setCandles('ABC', [{ date: '2026-10-15', ...CANDLE_BARS.thursday, v: 1000 }]);
  const context = await launchD11(profile, emulator, FRIDAY_1000, { width });
  const page = await openApp(context);
  await openReview(page);
  await expect(page.getByRole('heading', { name: 'Marks for Thu Oct 15', level: 2 })).toBeVisible();
  await page.goto('/trades/' + ids.ABC);
  return { context, page };
}
