// B10P.20 The Open list ranks by the valuation it shows (Q2), on D11's CONNECTED book: ABC (Long 100 at $30.00, Stop $28.00) with Monday's Mark 29.00, -101.00, and
// DEF (Long 100 at $40.00, Stop $38.00) with Monday's Mark 41.00, +99.00. On the Marks ABC leads (it is the one nearer its Stop). A Provisional Price of 37.50 for DEF
// gives -251.00 and breaches its Stop, so DEF moves above ABC and the note under "Open Trades" is W186; at 16:40, after the completion and before Tuesday's Marks are
// saved, no row is provisional and the note is W52 again (the D11 windows).
import type { Page } from '@playwright/test';
import { expectFocusOnNamed, expectSignedFiguresWhole } from '../support/checks.ts';
import { CONNECTED, epochOf, expect, launchD11, openApp, openReview, setCloses, test, TUESDAY_1000, TUESDAY_1640 } from '../d11/support.ts';

const BUTTON = 'Get latest prices';
const W52 = "In the Review's order";
const W186 = "In the Review's order, at the latest prices";

const table = (page: Page) => page.getByRole('table', { name: 'Open Trades' });
const rowAt = (page: Page, n: number) => table(page).getByRole('row').nth(n);

for (const width of [1280, 375, 320]) {
  test(`should rank the Open list by the latest prices while provisional, with W186 under Open Trades, and by Marks with W52 otherwise at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(180_000);
    await copySetup(CONNECTED);
    setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
    setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
    emulator.state.setLatestQuote('DEF', { last: '37.50', bid: '37.45', ask: '37.55', updated: epochOf('2026-10-13T13:40:00Z') });
    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
    const page = await openApp(context);
    // The Review of Mon Oct 12 opens first, which fetches and saves its Marks; then the Open list.
    await openReview(page);
    await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
    await page.goto('/');
    await expect(table(page)).toBeVisible();

    // Before the press: ranked on Monday's Marks, ABC (nearer its Stop) above DEF, under W52.
    await expect(rowAt(page, 1)).toContainText('ABC');
    await expect(rowAt(page, 2)).toContainText('DEF');
    await expect(page.getByText(W52, { exact: true })).toBeVisible();
    await expect(page.getByText(W186, { exact: true })).toHaveCount(0);

    // After the press: DEF is valued from its price, breaches its Stop and ranks first; the note is W186.
    await page.getByRole('button', { name: BUTTON, exact: true }).click();
    await expect(rowAt(page, 1)).toContainText('DEF');
    await expect(rowAt(page, 1)).toContainText('P&L −$251.00 · −1.26R · provisional');
    await expect(rowAt(page, 1)).toContainText('Stop breached');
    await expect(rowAt(page, 2)).toContainText('ABC');
    await expect(rowAt(page, 2)).toContainText('P&L −$101.00 · −0.51R');
    await expect(page.getByText(W186, { exact: true })).toBeVisible();
    await expect(page.getByText(W52, { exact: true })).toHaveCount(0);
    await expectFocusOnNamed(page, 'after Get latest prices');
    await expectSignedFiguresWhole(table(page), `the Open list at ${width}, provisional`);

    // At 16:40, after the completion and before Tuesday's Marks are saved: nothing is provisional, the rows read "Mark missing" and the note is W52.
    await context.close();
    const later = await launchD11(profile, emulator, TUESDAY_1640, { width });
    const after = await openApp(later);
    await expect(table(after)).toBeVisible();
    await expect(after.getByText(/provisional/)).toHaveCount(0);
    await expect(after.getByText(W52, { exact: true })).toBeVisible();
    await expect(after.getByText(W186, { exact: true })).toHaveCount(0);
    await expectSignedFiguresWhole(table(after), `the Open list at ${width}, Mark missing`);
    await later.close();
  });
}
