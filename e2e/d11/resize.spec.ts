// B11.9 Resizing between 1280 and 375 keeps a half-typed key and an open Replay (AC-UI-001, AC-UI-002).
import { hits, openDrawer, priceStrip, replay, seek, sliderValue } from '../d9/support.ts';
import { ABC_DEF_D11, buildCandleTrade, CONNECTED, expect, expectNoSidewaysScroll, forBothWidths, KEY, launchD11, openApp, openPriceData, setWidth, TUESDAY_1000 } from './support.ts';

const otherWidth = (width: number): number => (width === 1280 ? 375 : 1280);
const switchOf = (scope: ReturnType<typeof replay>) => scope.getByRole('button', { name: 'Candles', exact: true });

forBothWidths('should keep a half-typed key, its focus and the page through a resize to the other width and back, then save the whole key', async (width, { copySetup, profile, emulator }) => {
  await copySetup(ABC_DEF_D11);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openPriceData(page);
  const field = page.getByLabel('API key');
  const half = KEY.slice(0, 15);
  await field.fill(half);
  for (const next of [otherWidth(width), width]) {
    await setWidth(page, next);
    await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toBeVisible();
    await expect(field).toHaveValue(half);
    await expect(field).toBeFocused();
    await expectNoSidewaysScroll(page, `Price data at ${next}`);
  }
  // The rest of the key is typed after the resizes, and the whole key is saved: the emulator accepts only the whole.
  await field.pressSequentially(KEY.slice(half.length));
  await expect(field).toHaveValue(KEY);
  await page.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect(page.getByText('Connected · key saved', { exact: true })).toBeVisible();
  await expect(page.getByLabel('API key')).toHaveValue('');
  await context.close();
});

forBothWidths('should keep an open Replay, its session and its Candles switch through a resize to the other width and back', async (width, { copySetup, profile, emulator }) => {
  const ids = await copySetup(CONNECTED);
  const { context, page } = await buildCandleTrade(profile, emulator, ids, width);
  await openDrawer(page, 'Replay');
  const scope = replay(page);
  // Two sessions back (Tue Oct 13, so Mon and Tue are drawn) and the candles off: both are the trader's, and a resize must not undo either.
  await seek(page, scope, 'ArrowLeft', 2);
  await expect(sliderValue(scope)).toHaveText('Tue Oct 13 · 2 of 4');
  const sw = scope.getByRole('button', { name: 'Candles', exact: true });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'false');
  await expect(priceStrip(scope).locator('.candle')).toHaveCount(0);
  for (const next of [otherWidth(width), width]) {
    await setWidth(page, next);
    await expect(replay(page)).toHaveCount(1);
    await expect(sliderValue(replay(page))).toHaveText('Tue Oct 13 · 2 of 4');
    await expect(switchOf(replay(page))).toHaveAttribute('aria-pressed', 'false');
    await expect(priceStrip(replay(page)).locator('.candle')).toHaveCount(0);
    await expect(priceStrip(replay(page)).locator('circle.mark')).toHaveCount(2);
    await expect(hits(replay(page)).getByRole('button')).toHaveCount(2);
    await expectNoSidewaysScroll(page, `Replay at ${next}`);
  }
  // The switch still works at the width the trader came back to: Mon's candle only, as the later sessions are not shown from Tue.
  await switchOf(replay(page)).click();
  await expect(priceStrip(replay(page)).locator('.candle')).toHaveCount(1);
  await context.close();
});

