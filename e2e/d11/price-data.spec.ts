// B11.1 The Price data page through Disabled, Enabled, Replace and Disconnect; the key never shown again; read-only; focus after each press (AC-UI-001, AC-UI-002).
import { ABC_DEF_D11, expect, firstPage, forBothWidths, KEY, launchD11, MONDAY_1700, openApp, openPriceData, expectNoSidewaysScroll } from './support.ts';
import { probe } from '../d1/support.ts';
import type { Page } from '@playwright/test';

const SECOND_KEY = 'CANARY-key-d11-browser-replacement-81d4';
const field = (page: Page) => page.getByLabel('API key');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const status = (page: Page) => page.locator('.price-data-result');

// After a press, focus is on the confirmation (its text is the result), never on the page itself. The shared expectFocusOnNamed is not used: the confirmation is a
// plain div (tabindex -1, no role or label), so its accessible name is empty (a gap in T11.16, reported with T11.22).
async function expectFocusOnResult(page: Page, text: string, where: string): Promise<void> {
  await expect(page.locator(':focus'), `${where}: focus fell to the page`).toHaveCount(1);
  await expect(page.locator(':focus'), `${where}: focus is not on the confirmation`).toHaveClass(/price-data-result/);
  await expect(page.locator(':focus'), `${where}: the confirmation says something else`).toContainText(text);
}

async function expectNothingOfTheKey(page: Page, keys: readonly string[], where: string): Promise<void> {
  if (await field(page).count()) await expect(field(page), `${where}: the field is not empty`).toHaveValue('');
  const everything = await page.evaluate(() => document.documentElement.outerHTML + ' ' + Array.from(document.querySelectorAll('input')).map((i) => i.value).join(' '));
  for (const key of keys) expect(everything, `${where}: the key is on the page`).not.toContain(key);
}

forBothWidths('should walk Price data through Disabled, Enabled, Replace and Disconnect and never show the key again', async (width, { copySetup, profile, emulator }) => {
  await copySetup(ABC_DEF_D11);
  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
  const page = await openApp(context);
  await openPriceData(page);
  await expectNoSidewaysScroll(page, `Price data at ${width}`);

  // Disabled: the words, the field, Save key, nothing to replace or disconnect.
  await expect(status(page)).toHaveText('Not connected. Marks are typed by hand.');
  await expect(field(page)).toBeVisible();
  await expect(page.getByText('Stays on this device. Never shown again or backed up.', { exact: true })).toBeVisible();
  await expect(button(page, 'Save key')).toBeVisible();
  await expect(button(page, 'Replace key')).toHaveCount(0);
  await expect(button(page, 'Disconnect')).toHaveCount(0);
  await expect(field(page)).toHaveAttribute('type', 'password');

  // Saving with an empty field asks for the key and saves nothing.
  await button(page, 'Save key').click();
  await expect(page.getByRole('alert')).toHaveText('Enter your API key.');
  await expect(status(page)).toContainText('Not connected. Marks are typed by hand.');

  // Save key: Enabled, the field cleared, the key nowhere on the page, focus on the confirmation.
  await field(page).fill(KEY);
  await button(page, 'Save key').click();
  await expect(status(page)).toHaveText('Connected · key saved');
  await expectFocusOnResult(page, 'Connected · key saved', 'after Save key');
  await expectNothingOfTheKey(page, [KEY], 'after Save key');
  await expect(button(page, 'Save key')).toHaveCount(0);
  await expect(button(page, 'Replace key')).toBeVisible();
  await expect(button(page, 'Disconnect')).toBeVisible();

  // Reopened from a full page load: still connected, the key not shown.
  await page.reload();
  await expect(status(page)).toHaveText('Connected · key saved');
  await expectNothingOfTheKey(page, [KEY], 'after a reload');

  // Replace key: a new key replaces the first, and neither is shown.
  await field(page).fill(SECOND_KEY);
  await button(page, 'Replace key').click();
  await expect(status(page)).toHaveText('Connected · key saved');
  await expectFocusOnResult(page, 'Connected · key saved', 'after Replace key');
  await expectNothingOfTheKey(page, [KEY, SECOND_KEY], 'after Replace key');
  // The second key is the one stored: a read-only probe of the credentials database; only booleans are compared, so no key is printed.
  const stored = ((await probe(page))['tj-credentials']?.stores['credentials'] ?? []) as { key: string }[];
  expect(stored.map((record) => record.key === SECOND_KEY), 'the stored key is not the second key').toEqual([true]);

  // Disconnect: the key is removed, the words say so, Save key returns, focus on the confirmation.
  await button(page, 'Disconnect').click();
  await expect(status(page)).toHaveText('Disconnected. Key removed.');
  await expectFocusOnResult(page, 'Disconnected. Key removed.', 'after Disconnect');
  await expect(button(page, 'Save key')).toBeVisible();
  await expect(button(page, 'Replace key')).toHaveCount(0);
  await expect(button(page, 'Disconnect')).toHaveCount(0);
  await expectNothingOfTheKey(page, [KEY, SECOND_KEY], 'after Disconnect');
  await page.reload();
  await expect(status(page)).toHaveText('Not connected. Marks are typed by hand.');
  await context.close();
});

forBothWidths('should show the state and offer no field or button in a read-only Workspace', async (width, { copySetup, profile, emulator }) => {
  await copySetup(ABC_DEF_D11);
  const first = await launchD11(profile, emulator, MONDAY_1700, { width });
  const connected = await openApp(first);
  await openPriceData(connected);
  await field(connected).fill(KEY);
  await button(connected, 'Save key').click();
  await expect(status(connected)).toHaveText('Connected · key saved');
  await first.close();

  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
  const page = await firstPage(context);
  await page.goto('/price-data?faults=control');
  await expect(page.getByRole('region', { name: "Read only: this browser can't save right now" })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toBeVisible();
  await expect(status(page)).toHaveText('Connected · key saved');
  await expect(field(page)).toHaveCount(0);
  await expect(button(page, 'Save key')).toHaveCount(0);
  await expect(button(page, 'Replace key')).toHaveCount(0);
  await expect(button(page, 'Disconnect')).toHaveCount(0);
  await expectNothingOfTheKey(page, [KEY], 'read-only');
  await context.close();
});
