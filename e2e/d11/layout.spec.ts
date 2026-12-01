// T11.36-D1 and D2 (the user's own decision, from testing the Trade page): the Replay pill lines up with the tab pills, and the note beside Get latest prices sits whole beside the button or whole under it.
import type { Locator, Page } from '@playwright/test';
import { CONNECTED, expect, launchD11, openApp, openReview, setCloses, test, TUESDAY_1000, TUESDAY_1620 } from './support.ts';
import type { Emulator } from '../../tests/support/marketdata-emulator/server.ts';

// 1068 is the width of the user's screenshot (a sidebar, the 320 px rail and a drawers column of about 480 px).
const WIDTHS = [1068, 1280, 375] as const;

const closes = (emulator: Emulator): void => {
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
};

async function openAbc(page: Page): Promise<void> {
  await page.getByRole('table', { name: 'Open Trades' }).getByRole('link', { name: 'ABC', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
}

const rectOf = async (locator: Locator) => {
  const rect = await locator.evaluate((element) => {
    const { left, top, right, bottom, height } = element.getBoundingClientRect();
    return { left, top, right, bottom, height };
  });
  return rect;
};

for (const width of WIDTHS) {
  test(`should line the Replay pill up with the tab pills at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(180_000);
    await copySetup(CONNECTED);
    closes(emulator);
    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
    const page = await openApp(context);
    await openReview(page);
    await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
    await page.goto('/');
    await openAbc(page);
    const tab = await rectOf(page.getByRole('tab', { name: 'Today', exact: true }));
    const replay = await rectOf(page.getByRole('button', { name: 'Replay', exact: true }));
    expect(replay.top, 'the Replay pill starts on the first tab row').toBeCloseTo(tab.top, 0);
    expect(replay.height, 'the Replay pill is as tall as a tab').toBeCloseTo(tab.height, 0);
    await context.close();
  });
}

for (const width of WIDTHS) {
  test(`should keep the note beside Get latest prices whole, beside the button or whole under it, at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(180_000);
    await copySetup(CONNECTED);
    closes(emulator);
    const context = await launchD11(profile, emulator, TUESDAY_1620, { width });
    const page = await openApp(context);
    await expect(page.getByRole('table', { name: 'Open Trades' })).toBeVisible();
    await openAbc(page);
    const button = await rectOf(page.getByRole('button', { name: 'Get latest prices', exact: true }));
    const noteLocator = page.getByText('Available while the market is open.', { exact: true });
    await expect(noteLocator).toBeVisible();
    const note = await rectOf(noteLocator);
    const lines = await noteLocator.evaluate((element) => new Set([...element.getClientRects()].map((rect) => Math.round(rect.top))).size);
    const beside = note.left >= button.right - 1 && lines === 1;
    const under = note.top >= button.bottom - 1;
    expect(beside || under, `the note is whole beside the button (left ${note.left} vs button right ${button.right}, ${lines} lines) or whole under it (top ${note.top} vs button bottom ${button.bottom})`).toBe(true);
    await context.close();
  });
}
