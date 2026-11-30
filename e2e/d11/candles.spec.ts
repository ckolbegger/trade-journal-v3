// B11.8 Candles, points and gaps in the Replay and its table; the W180 switch off and on; Price History's hover text and cell label carry a Bar session's high and low (AC-MARK-004, AC-UI-002).
import type { Locator, Page } from '@playwright/test';
import { hits, openDrawer, priceStrip, replay, sessionCard, sessionCards } from '../d9/support.ts';
import { openDrawer as openDetailDrawer } from '../d1/support.ts';
import { buildCandleTrade, CONNECTED, expect, forBothWidths } from './support.ts';

// What the Replay of the fixture trade holds: Mon Oct 12 a Bar, Tue Oct 13 close-only, Wed Oct 14 a gap, Thu Oct 15 a Bar (see buildCandleTrade).
const MON_BAR = 'Open $29.20 · High $30.40 · Low $28.60 · Close $29.00';
const THU_BAR = 'Open $28.40 · High $30.10 · Low $28.20 · Close $29.80';

const candles = (scope: Locator) => priceStrip(scope).locator('.candle');
const points = (scope: Locator) => priceStrip(scope).locator('circle.mark');
const switchOf = (scope: Locator) => scope.getByRole('button', { name: 'Candles', exact: true });
const barRow = async (scope: Locator, day: string) => (await sessionCard(scope, day)).locator('[data-row="ABC Bar"] dd');

// The text a session's button is described by, when it has a description.
async function describedBy(page: Page, button: Locator): Promise<string | null> {
  const id = await button.getAttribute('aria-describedby');
  return id === null ? null : page.locator(`[id="${id}"]`).textContent();
}

forBothWidths('should draw a Bar session as a candle, a close-only session as a point and a gap as a gap, list each Bar in the table and describe each candle', async (width, { copySetup, profile, emulator }) => {
  const ids = await copySetup(CONNECTED);
  const { context, page } = await buildCandleTrade(profile, emulator, ids, width);
  await openDrawer(page, 'Replay');
  const scope = replay(page);

  // Two candles (Mon and Thu, falling then rising), the typed Tue as a point beside the slider's ring, and Wed as a gap with no candle and no point.
  await expect(candles(scope)).toHaveCount(2);
  await expect(candles(scope).nth(0)).toHaveAttribute('data-slot', '0');
  await expect(candles(scope).nth(0)).toHaveClass(/down/);
  await expect(candles(scope).nth(1)).toHaveAttribute('data-slot', '3');
  await expect(candles(scope).nth(1)).toHaveClass(/up/);
  await expect(points(scope)).toHaveCount(2);
  await expect(priceStrip(scope).locator('rect.no-mark')).toHaveCount(1);

  // The table lists a Bar's open, high, low and close, and nothing for the close-only session or the gap (nothing is invented).
  await expect(await barRow(scope, 'Mon Oct 12')).toHaveText(MON_BAR);
  await expect(await barRow(scope, 'Thu Oct 15')).toHaveText(THU_BAR);
  await expect((await sessionCard(scope, 'Tue Oct 13')).locator('[data-row="ABC Bar"]')).toHaveCount(0);
  await expect((await sessionCard(scope, 'Wed Oct 14')).locator('[data-row="ABC Bar"]')).toHaveCount(0);

  // Each candle has an accessible description on its session's button; the close-only session and the gap have none.
  const buttons = hits(scope).getByRole('button');
  await expect(buttons).toHaveCount(4);
  expect(await describedBy(page, buttons.nth(0))).toBe(`Candle · ${MON_BAR}`);
  expect(await describedBy(page, buttons.nth(1))).toBeNull();
  expect(await describedBy(page, buttons.nth(2))).toBeNull();
  expect(await describedBy(page, buttons.nth(3))).toBe(`Candle · ${THU_BAR}`);
  await context.close();
});

forBothWidths('should draw every session as a point when the Candles switch is turned off, candles again when it is turned on, and start on each time the Replay opens', async (width, { copySetup, profile, emulator }) => {
  const ids = await copySetup(CONNECTED);
  const { context, page } = await buildCandleTrade(profile, emulator, ids, width);
  await openDrawer(page, 'Replay');
  const scope = replay(page);
  const sw = switchOf(scope);
  await expect(sw).toHaveAttribute('aria-pressed', 'true');
  const table = await sessionCards(scope).allTextContents();

  // Off: no candle; Mon, Tue and Thu are points (Wed stays a gap); the descriptions go with the candles; the table is unchanged; focus stays on the switch.
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'false');
  await expect(sw).toBeFocused();
  await expect(candles(scope)).toHaveCount(0);
  await expect(points(scope)).toHaveCount(3);
  await expect(priceStrip(scope).locator('rect.no-mark')).toHaveCount(1);
  expect(await describedBy(page, hits(scope).getByRole('button').nth(0))).toBeNull();
  expect(await sessionCards(scope).allTextContents()).toEqual(table);

  // On again: the candles and their descriptions are back.
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'true');
  await expect(sw).toBeFocused();
  await expect(candles(scope)).toHaveCount(2);
  await expect(points(scope)).toHaveCount(2);
  expect(await describedBy(page, hits(scope).getByRole('button').nth(0))).toBe(`Candle · ${MON_BAR}`);
  expect(await sessionCards(scope).allTextContents()).toEqual(table);

  // Left off, the switch starts on again the next time the Replay opens.
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'false');
  await scope.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(replay(page)).toHaveCount(0);
  await openDrawer(page, 'Replay');
  await expect(switchOf(replay(page))).toHaveAttribute('aria-pressed', 'true');
  await expect(candles(replay(page))).toHaveCount(2);
  await context.close();
});

forBothWidths("should carry a Bar session's high and low in Price History's hover text and cell label and add nothing for a close-only session", async (width, { copySetup, profile, emulator }) => {
  const ids = await copySetup(CONNECTED);
  const { context, page } = await buildCandleTrade(profile, emulator, ids, width);
  await openDetailDrawer(page, 'Price History');
  const table = page.locator('#drawer-panel-price-history table.price-history');
  const label = (words: string) => table.getByRole('cell', { name: words, exact: true });
  for (const words of ['$29.80. Pricing provider · close of Oct 15. H $30.10 L $28.20', '$29.00. Pricing provider · close of Oct 12. H $30.40 L $28.60']) {
    await expect(label(words)).toHaveCount(1);
    await expect(label(words)).toHaveAttribute('title', words.slice(words.indexOf('. ') + 2));
  }
  // The typed Mark of the close-only session has no high or low in either; the gap's cell has none to carry.
  await expect(label('$29.40. Manual · saved 2026-10-13 16:40')).toHaveCount(1);
  await expect(label('$29.40. Manual · saved 2026-10-13 16:40')).toHaveAttribute('title', 'Manual · saved 2026-10-13 16:40');
  await expect(table.getByRole('cell', { name: /^\$29\.40.*\bH \$/ })).toHaveCount(0);
  await context.close();
});
