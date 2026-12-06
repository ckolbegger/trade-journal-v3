// B10P.21 Trade Detail shows the meter while settlement is due (Q17), on O-S2X (D7's put: 2 short MNO Nov 20 $45 Puts sold at 1.25, fee 1.30) with the pricing provider
// connected. The Settlement Due panel shows from Friday's completion (16:30), the first moment the contract is due: until Friday's Marks are saved the Conditions card's
// meter is the empty track, and with them (the put $0.00, MNO $46.00) it reads the Open row's "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70.",
// beside the panel, named by that text, passing axe, at 1280, 375 and 320 wide. During Friday's session the Trade is not yet due: the meter reads from the latest prices, labelled provisional.
import type { Page } from '@playwright/test';
import { answerSlipQuestions, defineSetup, expectMarksSaved, marksStepOf, onboardedAt, saveMarksButton } from '../d4/support.ts';
import { detail, expectAccessible } from '../d9/support.ts';
import { confirmOptionPlan, OS, recordOptionEntry } from '../d7/support.ts';
import { expectFocusOnNamed, expectSignedFiguresWhole } from '../support/checks.ts';
import { connectOn, epochOf, expect, expectNoSidewaysScroll, launchD11, MONDAY_1700, openApp, openReview, setCloses, test } from '../d11/support.ts';
import { instrumentKey } from '../../src/domain/instrument/index.ts';

const BUTTON = 'Get latest prices';
const PUT = instrumentKey({ kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-11-20', right: 'Put', strike: '45', multiplier: 100 });
const FRIDAY = '2026-11-20';
const FRIDAY_1100 = '2026-11-20T16:00:00Z';
const FRIDAY_1640 = '2026-11-20T21:40:00Z';
const METER = 'P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70.';

// Onboarded at Mon Oct 12 17:00 with O-S2X and the key saved.
const OS2X_CONNECTED = defineSetup('d10p-os2x-connected', async (profile) => {
  const { context, page } = await onboardedAt(profile, MONDAY_1700);
  await confirmOptionPlan(page, { ...OS, planTime: '2026-10-12T09:00' });
  await recordOptionEntry(page, [{ quantity: '2', price: '1.25', fee: '1.30', time: '2026-10-12T10:00' }]);
  await connectOn(page);
  return { context, made: {} };
});

const openMnoDetail = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('table', { name: 'Open Trades' }).getByRole('link', { name: 'MNO', exact: true }).click();
  await expect(detail.heading(page, 'MNO')).toBeVisible();
};

for (const width of [1280, 375, 320]) {
  test(`should show the empty track beside the Settlement Due panel from Fridays completion, then the meter at Fridays Marks, named by its text and passing axe at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(240_000);
    await copySetup(OS2X_CONNECTED);
    setCloses(emulator, 'MNO', { [FRIDAY]: '46.00' });
    emulator.state.setOptionQuote(PUT, FRIDAY, { bid: '0.00', ask: '0.00', mid: '0.00', last: '0.00', updated: epochOf('2026-11-20T21:00:00Z') });
    const context = await launchD11(profile, emulator, FRIDAY_1640, { width });
    const page = await openApp(context);
    await openMnoDetail(page);
    const card = page.locator('.conditions-card');
    const meter = card.getByRole('img');

    // After the completion and before Friday's Marks are saved: the panel and the empty track.
    await expect(detail.settlementDueHeading(page)).toBeVisible();
    await expect(meter).toHaveCount(1);
    await expect(meter).toHaveAttribute('data-state', 'empty');
    await expect(meter).toHaveAccessibleName(/^Mark missing: /);
    await expectAccessible(page, `the empty track beside Settlement Due at ${width}`);

    // Friday's Review fetches MNO's close; the expired put is worth nothing and its 0 is typed. Saving both gives the Trade's Detail Friday's Marks.
    await openReview(page);
    await expect(marksStepOf(page).getByRole('textbox', { name: 'MNO Mark, Fri Nov 20' })).toHaveValue('46.00');
    await marksStepOf(page).getByRole('textbox', { name: 'MNO Nov 20 $45 Put Mark, Fri Nov 20' }).fill('0.00');
    await answerSlipQuestions(page);
    await saveMarksButton(page).click();
    await expectMarksSaved(page);
    await expectFocusOnNamed(page, 'after Save Marks');
    await openMnoDetail(page);
    await expect(detail.settlementDueHeading(page)).toBeVisible();
    await expect(meter).toHaveCount(1);
    await expect(meter).toHaveAttribute('data-state', 'filled');
    await expect(meter).toHaveAccessibleName(METER);
    await expect(meter).toHaveAttribute('title', METER);
    await expect(meter).toHaveText('');
    // Beside the panel: the Conditions card and the Settlement Due panel are both on the screen at this width.
    await expect(detail.settlementDuePanel(page)).toBeVisible();
    await expect(meter).toBeVisible();
    await expectNoSidewaysScroll(page, `Detail with the meter at ${width}`);
    if (width === 320) await expectSignedFiguresWhole(page.locator('main'), 'Detail with the meter at 320');
    await expectAccessible(page, `the meter beside Settlement Due at ${width}`);
    await context.close();
  });
}

test('should read the meter from the latest prices, labelled provisional, during Fridays session', async ({ copySetup, profile, emulator }) => {
  test.setTimeout(240_000);
  await copySetup(OS2X_CONNECTED);
  emulator.state.setLatestQuote('MNO', { last: '46.00', bid: '45.95', ask: '46.05', updated: epochOf('2026-11-20T15:40:00Z') });
  emulator.state.setOptionQuote(PUT, FRIDAY, { bid: '0.04', ask: '0.06', mid: '0.05', last: '0.05', updated: epochOf('2026-11-20T15:40:00Z') });
  const context = await launchD11(profile, emulator, FRIDAY_1100);
  const page = await openApp(context);
  await openMnoDetail(page);
  await page.getByRole('button', { name: BUTTON, exact: true }).click();
  await expectFocusOnNamed(page, 'after Get latest prices');
  const meter = page.locator('.conditions-card').getByRole('img');
  await expect(meter).toHaveCount(1);
  await expect(meter).toHaveAccessibleName(/^P&L \+\$238\.70/);
  await expect(page.getByText(/· provisional/).first()).toBeVisible();
  // Not due before Friday's completion (D10P review, T10P.21's ocr finding).
  await expect(detail.settlementDueHeading(page)).toHaveCount(0);
  await context.close();
});
