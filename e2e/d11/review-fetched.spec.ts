// B11.2 The Review opens with fetched Marks and the source titles; a day all fetched opens at the Trades; the clock at 15:30, 16:20 and 16:40 (AC-REV-002, AC-UI-002).
import type { Page } from '@playwright/test';
import { CONNECTED, expect, forBothWidths, KEY, launchD11, openApp, openReview, setCloses, TUESDAY_1530, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
import type { Emulator } from '../../tests/support/marketdata-emulator/server.ts';

const CLOSES = {
  ABC: { '2026-10-12': '29.00', '2026-10-13': '29.50' },
  DEF: { '2026-10-12': '41.00', '2026-10-13': '41.50' },
} as const;

function scriptCloses(emulator: Emulator): void {
  for (const [symbol, closes] of Object.entries(CLOSES)) setCloses(emulator, symbol, closes);
}

const requests = (emulator: Emulator) => emulator.calls.filter((call) => call.method === 'GET').map((call) => `${call.path} ${call.query.from}..${call.query.to}`);
const marksStep = (page: Page) => page.getByRole('region', { name: /^Marks for / }).or(page.locator('section.marks-step'));
const stepNamed = (page: Page, name: string) => page.getByRole('list', { name: 'Steps' }).getByRole('listitem').filter({ hasText: name });

forBothWidths('should open the Review after the close with the fetched Marks, the source on each cell and the Trades step current', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  scriptCloses(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(context);
  await openReview(page);

  // The step is folded, because every Mark is fetched: W170 and Edit, the Marks step done and the Trades step current.
  await expect(page.getByRole('heading', { name: 'Marks for Tue Oct 13', level: 2 })).toBeVisible();
  await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(stepNamed(page, 'Marks')).toHaveAttribute('data-state', 'done');
  await expect(stepNamed(page, 'Trades')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('list', { name: 'Positions' }).getByRole('listitem').first()).toBeVisible();
  // No diagnostic line above the grid.
  await expect(page.getByText(/Couldn't reach the pricing provider|aren't published yet|daily limit is used up|refused the API key/)).toHaveCount(0);
  // The Trades read the fetched Marks.
  await expect(page.getByText('ABC $29.50', { exact: false }).first()).toBeVisible();

  // One request for each Instrument, from the first gap to the Review Date, with the key in the header only.
  expect(requests(emulator)).toEqual(['/v1/stocks/candles/D/ABC/ 2026-10-12..2026-10-13', '/v1/stocks/candles/D/DEF/ 2026-10-12..2026-10-13']);
  expect(emulator.calls.filter((call) => call.method === 'GET').every((call) => call.bearer)).toBe(true);
  expect(emulator.rawUrls.some((url) => url.includes(KEY))).toBe(false);

  // Edit opens the grid: each cell is saved and says where its price came from.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  for (const [symbol, closes] of Object.entries(CLOSES)) {
    const today = page.getByRole('textbox', { name: `${symbol} Mark, Tue Oct 13`, exact: true });
    await expect(today).toHaveValue(closes['2026-10-13']);
    await expect(today).toHaveAttribute('title', 'Pricing provider · fetched Oct 13 4:00 PM');
    const earlier = page.getByRole('button', { name: `${symbol} Mark, Mon Oct 12`, exact: true });
    await expect(earlier).toHaveText('$' + closes['2026-10-12']);
    await expect(earlier).toHaveAttribute('title', 'Pricing provider · fetched Oct 12 4:00 PM');
  }
  await expect(marksStep(page).getByRole('button', { name: 'Save Marks (0)' })).toBeDisabled();
  await context.close();
});

// The clock before the close and before the session's Bar counts shows the previous session; the Review Date moves at 16:30.
for (const [clock, label, date, asked] of [
  [TUESDAY_1530, '15:30', 'Mon Oct 12', '2026-10-12..2026-10-12'],
  [TUESDAY_1620, '16:20', 'Mon Oct 12', '2026-10-12..2026-10-12'],
  [TUESDAY_1640, '16:40', 'Tue Oct 13', '2026-10-13..2026-10-13'],
] as const) {
  forBothWidths(`should show the ${date} Review with its fetched Marks at ${label}`, async (width, { copySetup, profile, emulator }) => {
    await copySetup(CONNECTED);
    scriptCloses(emulator);
    // The earlier session is already saved, so the 16:40 Review has only its own Mark to fetch.
    if (clock === TUESDAY_1640) {
      const earlier = await launchD11(profile, emulator, TUESDAY_1530, { width });
      const first = await openApp(earlier);
      await openReview(first);
      await expect(first.getByText('All Marks fetched.', { exact: true })).toBeVisible();
      await earlier.close();
      emulator.calls.length = 0;
    }
    const context = await launchD11(profile, emulator, clock, { width });
    const page = await openApp(context);
    await openReview(page);
    await expect(page.getByText(`Review Date ${date}`, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: `Marks for ${date}`, level: 2 })).toBeVisible();
    await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
    // Nothing is asked for the session that has not counted yet.
    expect(requests(emulator).every((request) => request.endsWith(asked))).toBe(true);
    expect(requests(emulator)).toHaveLength(2);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const [month, day] = date.split(' ').slice(1) as [string, string];
    await expect(page.getByRole('textbox', { name: `ABC Mark, ${date}`, exact: true })).toHaveAttribute('title', `Pricing provider · fetched ${month} ${day} 4:00 PM`);
    await context.close();
  });
}
