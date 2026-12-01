// T11.36-D7 Price data says when the pricing provider refused the key, until the page is reloaded (the Review's recovery and Get latest prices; AC-UI-002).
import type { Page } from '@playwright/test';
import { CONNECTED, epochOf, expect, forBothWidths, launchD11, openApp, openPriceData, openReview, setCloses, TUESDAY_1000, TUESDAY_1640 } from './support.ts';
import type { Emulator } from '../../tests/support/marketdata-emulator/server.ts';

const CANDLES = '/v1/stocks/candles/';
const QUOTES = '/v1/stocks/quotes/';
const REFUSED = 'Connected · the pricing provider refused this key';
const SAVED = 'Connected · key saved';
const W171 = 'The pricing provider refused the API key. Check it on Price data.';
const SECOND_KEY = 'CANARY-key-d11-browser-refused-7f3a';
const status = (page: Page) => page.locator('.price-data-result');

function scriptStocks(emulator: Emulator): void {
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });
}

// The Review of Tue Oct 13 is opened with the key refused, then Price data is opened without a reload.
async function refusedByTheReview(page: Page): Promise<void> {
  await openReview(page);
  await expect(page.getByText(W171, { exact: true })).toBeVisible();
  await openPriceData(page);
}

forBothWidths('should keep saying the key was refused on Price data after the Review was refused, until a reload', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  scriptStocks(emulator);
  emulator.state.failPath(CANDLES, 401);
  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(context);
  await refusedByTheReview(page);
  await expect(status(page)).toHaveText(REFUSED);
  await expect(page.getByRole('button', { name: 'Replace key', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeVisible();
  await page.reload();
  await expect(status(page)).toHaveText(SAVED);
  await context.close();
});

forBothWidths('should say Connected · key saved again once a new key is saved after the Review was refused', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  scriptStocks(emulator);
  emulator.state.failPath(CANDLES, 401);
  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(context);
  await refusedByTheReview(page);
  await expect(status(page)).toHaveText(REFUSED);
  await page.getByLabel('API key').fill(SECOND_KEY);
  await page.getByRole('button', { name: 'Replace key', exact: true }).click();
  await expect(status(page)).toHaveText(SAVED);
  await context.close();
});

forBothWidths('should say Connected · key saved again after a later Get latest prices works, having said it was refused after one that was refused', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
  emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openReview(page);
  await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Get latest prices', exact: true });
  await expect(button).toHaveAttribute('aria-disabled', 'false');
  emulator.state.failPath(QUOTES, 401);
  await button.click();
  await expect(page.getByText("Couldn't get prices. Try again later.", { exact: true })).toBeVisible();
  await openPriceData(page);
  await expect(status(page)).toHaveText(REFUSED);
  // Back to the list inside the app (a reload would forget the refusal), and a press that works.
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Trades', exact: true }).click();
  await expect(button).toHaveAttribute('aria-disabled', 'false');
  await button.click();
  await expect(page.getByText(/^Prices at .* · provisional$/)).toBeVisible();
  await openPriceData(page);
  await expect(status(page)).toHaveText(SAVED);
  await context.close();
});
