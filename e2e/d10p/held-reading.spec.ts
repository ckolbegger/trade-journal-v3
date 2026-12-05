// B10P.22 The meter holds the expiration session's reading (Q18, Q25), on O-S2X (D7's put: 2 short MNO Nov 20 $45 Puts sold at 1.25, fee 1.30) with Friday's Marks saved (the put $0.00,
// MNO $46.00): from the day after expiration until the settlement is recorded, Trade Detail, the Open row and the Review card each hold Friday's reading, "P&L +$248.70, past the
// Target by $0.00. Stop −$351.30, Target +$248.70. At expiration, Fri Nov 20.", with no tick, while the P&L still reads "Settlement Due: MNO Nov 20 $45 Put": on Mon Nov 23 at 17:00 (the
// session before is the expiration session) and on Tue Nov 24 (it is not). Recording the Expiration from Detail closes the Trade and the meter is gone. At 1280, 375 and 320 wide.
import type { Page } from '@playwright/test';
import { answerSlipQuestions, defineSetup, expectMarksSaved, marksStepOf, onboardedAt, saveMarksButton } from '../d4/support.ts';
import { closeOf, collapseOpenCard, detail, expectAccessible, listMeters, MON_1123_1700, openOpenList, reviewMeters } from '../d9/support.ts';
import { confirmOptionPlan, OS, recordExpiration, recordOptionEntry } from '../d7/support.ts';
import { expectFocusOnNamed, expectSignedFiguresWhole } from '../support/checks.ts';
import { connectOn, epochOf, expect, expectNoSidewaysScroll, launchD11, MONDAY_1700, openApp, openReview, setCloses, test } from '../d11/support.ts';
import { instrumentKey } from '../../src/domain/instrument/index.ts';

const PUT = instrumentKey({ kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-11-20', right: 'Put', strike: '45', multiplier: 100 });
const FRIDAY = '2026-11-20';
const FRIDAY_1640 = '2026-11-20T21:40:00Z';
const HELD = 'P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70. At expiration, Fri Nov 20.';

// Onboarded at Mon Oct 12 17:00 with O-S2X and the key saved.
const OS2X_CONNECTED = defineSetup('d10p-held-os2x-connected', async (profile) => {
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
  test(`should hold Fridays reading on Detail, the Open row and the Review card on Mon Nov 23 and Tue Nov 24, then no meter once the Expiration is recorded, at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(480_000);
    await copySetup(OS2X_CONNECTED);
    setCloses(emulator, 'MNO', { [FRIDAY]: '46.00' });
    emulator.state.setOptionQuote(PUT, FRIDAY, { bid: '0.00', ask: '0.00', mid: '0.00', last: '0.00', updated: epochOf('2026-11-20T21:00:00Z') });

    // Friday's Review: MNO's close is fetched, the expired put's 0 is typed, and both are saved.
    const friday = await launchD11(profile, emulator, FRIDAY_1640, { width });
    const fridayPage = await openApp(friday);
    await openReview(fridayPage);
    await expect(marksStepOf(fridayPage).getByRole('textbox', { name: 'MNO Mark, Fri Nov 20' })).toHaveValue('46.00');
    await marksStepOf(fridayPage).getByRole('textbox', { name: 'MNO Nov 20 $45 Put Mark, Fri Nov 20' }).fill('0.00');
    await answerSlipQuestions(fridayPage);
    await saveMarksButton(fridayPage).click();
    await expectMarksSaved(fridayPage);
    await expectFocusOnNamed(fridayPage, 'after Save Marks');
    await friday.close();

    for (const [day, now] of [['Mon Nov 23', MON_1123_1700], ['Tue Nov 24', closeOf('2026-11-24')]] as const) {
      const context = await launchD11(profile, emulator, now, { width });
      const page = await openApp(context);

      // Trade Detail: the meter beside the Settlement Due panel, holding Friday's reading, while the P&L reads Settlement Due.
      await openMnoDetail(page);
      await expect(detail.settlementDueHeading(page), `Settlement Due on ${day}`).toBeVisible();
      await expect(detail.currentMarkedPnl(page), `the P&L on ${day}`).toHaveText('Settlement Due: MNO Nov 20 $45 Put');
      const meter = page.locator('.conditions-card').getByRole('img');
      await expect(meter, `Detail's meter on ${day}`).toHaveCount(1);
      await expect(meter).toHaveAttribute('data-state', 'filled');
      await expect(meter).toHaveAccessibleName(HELD);
      await expect(meter).toHaveAttribute('title', HELD);
      await expect(meter).toHaveText('');
      await expect(meter.getByTestId('meter-previous'), `no tick on ${day}`).toHaveCount(0);
      await expectNoSidewaysScroll(page, `Detail with the held meter at ${width}`);
      if (width === 320) await expectSignedFiguresWhole(page.locator('main'), 'Detail with the held meter at 320');
      await expectAccessible(page, `the held meter on Detail on ${day} at ${width}`);

      // The Open row: the same reading, the P&L column still reading Settlement Due.
      await openOpenList(page);
      const row = page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: /MNO/ });
      await expect(row.getByText('Settlement Due').locator('visible=true').first()).toBeVisible();
      const [listed] = await listMeters(page);
      expect(listed!.names, `the Open row on ${day}`).toEqual([HELD]);
      await expect(row.getByRole('img').locator('visible=true').first().getByTestId('meter-previous')).toHaveCount(0);
      if (width === 320) await expectSignedFiguresWhole(page.getByRole('table', { name: 'Open Trades' }), 'the Open list with the held meter at 320');
      await expectAccessible(page, `the held meter on the Open list on ${day} at ${width}`);

      // The Review card: the open card's drawing is collapsed so its header shows the meter.
      await openReview(page);
      await collapseOpenCard(page);
      expect((await reviewMeters(page)).map((card) => card.name), `the Review card on ${day}`).toEqual([HELD]);
      if (width === 320) await expectSignedFiguresWhole(page.locator('main'), 'the Review card with the held meter at 320');
      await expectAccessible(page, `the held meter on the Review card on ${day} at ${width}`);
      await context.close();
    }

    // Recording the Expiration from Detail closes the Trade: no meter on Detail, no row on the Open list.
    const last = await launchD11(profile, emulator, closeOf('2026-11-24'), { width });
    const page = await openApp(last);
    await openMnoDetail(page);
    const detailUrl = page.url();
    await detail.recordExpirationLink(page).click();
    await expectFocusOnNamed(page, 'after Record expiration');
    await recordExpiration(page);
    await expectFocusOnNamed(page, 'after Save expiration');
    await page.goto(detailUrl);
    await expect(detail.heading(page, 'MNO')).toBeVisible();
    await expect(page.locator('.conditions-card').getByRole('img'), 'no meter once the Expiration is recorded').toHaveCount(0);
    await page.goto('/');
    await expect(page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: /MNO/ }), 'no Open row once Closed').toHaveCount(0);
    await last.close();
  });
}
