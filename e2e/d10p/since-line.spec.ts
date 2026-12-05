// B10P.19 The P&L card's since line is measured from the session just before (Q1, Q19), on D11's CONNECTED book. ABC: bought Monday at 30.00, Monday's Mark
// 29.00 gives -101.00 (100 x (29 - 30) less the 1.00 fee); the Provisional Price 27.50 gives -251.00, so while provisional the line is -251.00 - (-101.00) =
// -150.00 since Mon Oct 12. At 16:20 nothing is provisional; at 16:40, after the completion and before Tuesday's Marks are saved, the figure reads "Mark
// missing" and has no line (the D11 windows).
import { expectFocusOnNamed, expectSignedFiguresWhole } from '../support/checks.ts';
import { CONNECTED, epochOf, expect, launchD11, openApp, openReview, setCloses, test, TUESDAY_1000, TUESDAY_1620, TUESDAY_1640 } from '../d11/support.ts';

const BUTTON = 'Get latest prices';

for (const width of [375, 320]) {
  test(`should show the since line from the session just before while provisional, and none outside the session or while a Mark is missing at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(180_000);
    await copySetup(CONNECTED);
    setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
    setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
    emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
    const page = await openApp(context);
    // The Review of Mon Oct 12 opens first, which fetches and saves its Marks; then ABC's page.
    await openReview(page);
    await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
    await page.goto('/');
    await page.getByRole('table', { name: 'Open Trades' }).getByRole('link', { name: 'ABC', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
    const card = page.getByRole('region', { name: 'Trade P&L' });
    const press = page.getByRole('button', { name: BUTTON, exact: true });

    // Before the press the card is Mark-based; Monday is its only session, so there is no session before it and no line.
    await expect(card.locator('.pnl-figure')).toHaveText('−$101.00');
    await expect(card.locator('.pnl-line')).toHaveCount(0);

    // After the press the figure is the Provisional Price's, and the line is measured from Monday's Mark-based figure, dated that session.
    await press.click();
    await expect(page.getByText('$27.50 at 9:40 AM · provisional', { exact: true })).toBeVisible();
    await expect(card.locator('.pnl-figure')).toHaveText('−$251.00');
    await expect(card.locator('.pnl-line')).toHaveText('−$150.00 since Mon Oct 12');
    await expectFocusOnNamed(page, 'after Get latest prices');
    await expectSignedFiguresWhole(card, `the P&L card at ${width}`);

    // After the close, before the completion, on a fresh launch: nothing is provisional and the card is Mark-based again.
    await context.close();
    const later = await launchD11(profile, emulator, TUESDAY_1620, { width });
    const after = await openApp(later);
    await after.getByRole('table', { name: 'Open Trades' }).getByRole('link', { name: 'ABC', exact: true }).click();
    await expect(after.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
    await expect(after.getByText(/provisional/)).toHaveCount(0);
    await expect(after.getByRole('region', { name: 'Trade P&L' }).locator('.pnl-figure')).toHaveText('−$101.00');
    await expect(after.getByRole('region', { name: 'Trade P&L' }).locator('.pnl-line')).toHaveCount(0);
    await expectSignedFiguresWhole(after.getByRole('region', { name: 'Trade P&L' }), `the P&L card at ${width}, after the close`);

    // From the completion until the session's Marks are saved: "Mark missing", with no line.
    await later.close();
    const latest = await launchD11(profile, emulator, TUESDAY_1640, { width });
    const missingPage = await openApp(latest);
    await missingPage.getByRole('table', { name: 'Open Trades' }).getByRole('link', { name: 'ABC', exact: true }).click();
    await expect(missingPage.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
    const missing = missingPage.getByRole('region', { name: 'Trade P&L' });
    await expect(missing.locator('.pnl-figure')).toContainText('Mark missing');
    await expect(missing.locator('.pnl-line')).toHaveCount(0);
    await expectSignedFiguresWhole(missing, `the P&L card at ${width}, Mark missing`);
    await latest.close();
  });
}
