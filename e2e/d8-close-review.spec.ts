import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  attachRuntimeErrorCollectors,
  closeOpenTradeFromCockpit,
  createAndOpenTrade,
  initWorkspaceWithMarginAccount,
} from './helpers/workspace';

test.describe('D8 Guided Close Review — Next-Review Obligation, Replay Gating, OV-06, & Decline', () => {
  test('enforces same-day optionality, next-Review blocking, Key Moments gating, OV-06 validation & draft preservation, Cockpit Journal continuity, Decline flow, offline reload, and WCAG AA', async ({
    page,
    context,
  }) => {
    const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);

    const nav = await initWorkspaceWithMarginAccount(page, '2026-11-16T22:00:00Z');

    await createAndOpenTrade(page, nav, {
      symbol: 'NVDA',
      shares: '100',
      entry: '140.00',
      stop: '132.00',
      target: '164.00',
      why: 'Primary base breakout.',
      invalidation: 'Close below 132.',
    });

    await createAndOpenTrade(page, nav, {
      symbol: 'AXIO',
      shares: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      why: 'Pullback reclaim above 50.',
      invalidation: 'Close below 47.',
    });

    // Day 1 (Mon Nov 16): Review both Open Trades
    await nav.getByRole('button', { name: 'Review' }).click();
    await page.getByLabel('AXIO closing mark').fill('51.00');
    await page.getByLabel('NVDA closing mark').fill('142.00');
    await page.getByRole('button', { name: 'Save Marks' }).click();

    const tradesRegion = page.getByRole('region', { name: 'Open trades to review' });
    await tradesRegion.getByRole('button', { name: /AXIO/ }).click();
    await tradesRegion
      .getByRole('form', { name: 'Action, AXIO' })
      .getByRole('button', { name: 'Save Hold' })
      .click();
    await tradesRegion.getByRole('button', { name: /NVDA/ }).click();
    await tradesRegion
      .getByRole('form', { name: 'Action, NVDA' })
      .getByRole('button', { name: 'Save Hold' })
      .click();
    await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();

    // Day 2 (Tue Nov 17): AXIO dips Past Stop, NVDA rises
    await page.clock.setFixedTime(new Date('2026-11-17T22:00:00Z'));
    await page.reload();
    await nav.getByRole('button', { name: 'Review' }).click();
    await page.getByLabel('AXIO closing mark').fill('46.00');
    await page.getByRole('button', { name: 'Confirm 46.00' }).click();
    await page.getByLabel('NVDA closing mark').fill('145.00');
    await page.getByRole('button', { name: 'Save Marks' }).click();

    await tradesRegion.getByRole('button', { name: /AXIO/ }).click();
    const axioFormDay2 = tradesRegion.getByRole('form', { name: 'Action, AXIO' });
    await axioFormDay2.getByRole('button', { name: 'Hold', exact: true }).click();
    await axioFormDay2.getByLabel('AXIO action reason').fill('Holding above weekly support.');
    await axioFormDay2.getByRole('button', { name: 'Save Hold' }).click();

    await tradesRegion.getByRole('button', { name: /NVDA/ }).click();
    await tradesRegion
      .getByRole('form', { name: 'Action, NVDA' })
      .getByRole('button', { name: 'Save Hold' })
      .click();
    await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();

    // Day 3 (Wed Nov 18 market hours): Close NVDA via Trades Cockpit -> atomic Close Review obligation
    await page.clock.setFixedTime(new Date('2026-11-18T19:00:00Z'));
    await nav.getByRole('button', { name: 'Trades' }).click();
    const tradesList = page.getByRole('table', { name: 'Trades list' });
    await tradesList
      .locator('tbody tr', { hasText: 'NVDA' })
      .getByRole('button', { name: 'Inspect' })
      .click();

    await closeOpenTradeFromCockpit(page, {
      symbol: 'NVDA',
      shares: '100',
      fillPrice: '164.00',
      closeReasonLabel: 'Target Reached',
    });

    await test.step('Same-day Cockpit shows Needs you & Journal Owed; same-day Review stays optional', async () => {
      const rail = page.getByRole('complementary', { name: 'Trade state of play' });
      await expect(rail).toContainText("Close Review owed, due in Thu, Nov 19's Review");

      await page.getByRole('tab', { name: /Journal/ }).click();
      const journalTab = page.getByRole('tabpanel', { name: 'Journal' });
      await expect(journalTab).toContainText('Close Review');
      await expect(journalTab).toContainText('Owed · Due Thu, Nov 19');

      // Advance past Wed Nov 18 close (22:00 UTC) and verify same-day Review is NOT blocked
      await page.clock.setFixedTime(new Date('2026-11-18T22:00:00Z'));
      await page.reload();
      await nav.getByRole('button', { name: 'Review' }).click();
      await page.getByLabel('AXIO closing mark').fill('47.50');
      await page.getByRole('button', { name: 'Save Marks' }).click();
      await tradesRegion.getByRole('button', { name: /AXIO/ }).click();
      await tradesRegion
        .getByRole('form', { name: 'Action, AXIO' })
        .getByRole('button', { name: 'Save Hold' })
        .click();

      const doneNov18 = page.getByRole('region', { name: 'The day, complete' });
      await expect(doneNov18).toBeVisible();
      await expect(doneNov18).toContainText("NVDA's Close Review is due in the next Review.");

      const closedRegion = page.getByRole('region', { name: 'Closed trades' });
      await closedRegion.getByRole('button', { name: /NVDA/ }).click();
      await expect(closedRegion).toContainText('Not due until the next Review.');
      await expect(
        closedRegion.getByRole('table', { name: 'Plan vs. What happened' }),
      ).toContainText('+$2,400.00');
    });

    await test.step('Next session Review blocks until Close Review is resolved, gates behind Key Moments, validates OV-06, preserves drafts, and saves cleanly', async () => {
      await page.clock.setFixedTime(new Date('2026-11-19T22:00:00Z'));
      await page.reload();
      await nav.getByRole('button', { name: 'Review' }).click();

      await page.getByLabel('AXIO closing mark').fill('49.00');
      await page.getByRole('button', { name: 'Save Marks' }).click();
      await tradesRegion.getByRole('button', { name: /AXIO/ }).click();
      await tradesRegion
        .getByRole('form', { name: 'Action, AXIO' })
        .getByRole('button', { name: 'Save Hold' })
        .click();

      // Still Incomplete because NVDA Close Review is now due!
      const dayNov19 = page.getByRole('region', { name: 'The day' });
      await expect(dayNov19).toContainText('1 Close Review to go');
      await dayNov19.getByRole('button', { name: "Next: NVDA's Close Review" }).click();

      const closedRegion = page.getByRole('region', { name: 'Closed trades' });
      const writeBtn = closedRegion.getByRole('button', { name: 'Write the Close Review' });
      await expect(writeBtn).toBeVisible();
      await writeBtn.click();

      const crDialog = page.getByRole('dialog', { name: 'Close Review, NVDA' });
      await expect(crDialog).toBeVisible();
      const fieldset = crDialog.locator('fieldset');
      await expect(fieldset).toHaveAttribute('disabled', '');
      const saveCrBtn = crDialog.getByRole('button', { name: 'Save Close Review' });
      await expect(saveCrBtn).toBeDisabled();
      await expect(crDialog).toContainText(/1 of \d+ seen/);

      const progressText = (await crDialog.getByText(/\d+ of \d+ seen/).textContent()) ?? '';
      const totalMoments = Number(/of (\d+) seen/.exec(progressText)?.[1] ?? '0');
      expect(totalMoments).toBeGreaterThan(1);
      const nextMomentBtn = crDialog.getByRole('button', { name: 'Next moment' });
      for (let seen = 1; seen < totalMoments; seen += 1) {
        await expect(crDialog).toContainText(`${seen} of ${totalMoments} seen`);
        await nextMomentBtn.click();
      }
      await expect(nextMomentBtn).toBeHidden();
      await expect(crDialog).toContainText(`All ${totalMoments} seen. Now write.`);
      await expect(fieldset).not.toHaveAttribute('disabled', '');
      await expect(saveCrBtn).toBeEnabled();

      // OV-06 inline validation rejects blank fields and keeps Review incomplete
      await crDialog.getByRole('button', { name: 'Save Close Review' }).click();
      await expect(crDialog).toContainText('Choose one.');
      await expect(crDialog).toContainText('Write the lesson.');
      await expect(crDialog).toBeVisible();
      await expect(dayNov19).toContainText('1 Close Review to go');

      await crDialog.getByRole('button', { name: 'Yes, with changes' }).click();
      await crDialog
        .getByLabel(/What worked, and what did not\?/)
        .fill('Clean breakout entry; patience paid off.');
      await crDialog
        .getByLabel(/What is the key lesson\?/)
        .fill('Honor the full 3R target when structure holds.');

      // Unsaved draft preserved across close + reopen
      await crDialog.getByRole('button', { name: 'Back to the Review' }).click();
      await expect(crDialog).toBeHidden();
      await expect(writeBtn).toBeFocused();
      await writeBtn.click();
      await expect(crDialog).toBeVisible();
      await expect(crDialog.getByRole('button', { name: 'Yes, with changes' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(crDialog.getByLabel(/What is the key lesson\?/)).toHaveValue(
        'Honor the full 3R target when structure holds.',
      );

      // Mobile 390x844 layout & Axe check inside Close Review overlay
      const desktopCrAxe = await new AxeBuilder({ page })
        .include('[role="dialog"]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(desktopCrAxe.violations).toEqual([]);

      await page.setViewportSize({ width: 390, height: 844 });
      try {
        await expect
          .poll(() =>
            crDialog.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          )
          .toBe(true);
        const mobileCrAxe = await new AxeBuilder({ page })
          .include('[role="dialog"]')
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze();
        expect(mobileCrAxe.violations).toEqual([]);
      } finally {
        await page.setViewportSize({ width: 1280, height: 800 });
      }

      // Save Close Review -> transitions Nov 19 to Complete
      await crDialog.getByRole('button', { name: 'Save Close Review' }).click();
      await expect(crDialog).toBeHidden();
      await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();
      await expect(closedRegion).toContainText('Close Review saved.');
      await expect(closedRegion).toContainText('Honor the full 3R target when structure holds.');

      // Verify Cockpit cleared Needs you and shows Close Review in Journal
      await closedRegion.getByRole('button', { name: 'Inspect' }).click();
      await expect(
        page.getByRole('complementary', { name: 'Trade state of play' }),
      ).not.toContainText('Needs you');
      await page.getByRole('tab', { name: /Journal/ }).click();
      const nvdaJournal = page.getByRole('tabpanel', { name: 'Journal' });
      await expect(nvdaJournal).toContainText('Close Review');
      await expect(nvdaJournal).toContainText('Yes, with changes');
      await expect(nvdaJournal).toContainText('Honor the full 3R target when structure holds.');
    });

    await test.step('Decline workflow on second Closed Trade and offline cold-restart verification', async () => {
      // Close AXIO on Fri Nov 20, advance to Mon Nov 23 (due) and Decline with reason
      await page.clock.setFixedTime(new Date('2026-11-20T19:00:00Z'));
      await page.getByRole('button', { name: '← Back to Trades' }).click();
      await page
        .getByRole('group', { name: 'Filter by lifecycle state' })
        .getByRole('button', { name: 'Open' })
        .click();
      await page
        .getByRole('table', { name: 'Trades list' })
        .locator('tbody tr', { hasText: 'AXIO' })
        .getByRole('button', { name: 'Inspect' })
        .click();

      await closeOpenTradeFromCockpit(page, {
        symbol: 'AXIO',
        shares: '100',
        fillPrice: '56.00',
        closeReasonLabel: 'Target Reached',
      });

      await page.clock.setFixedTime(new Date('2026-11-23T22:00:00Z'));
      await page.reload();
      await nav.getByRole('button', { name: 'Review' }).click();

      const dayNov23 = page.getByRole('region', { name: 'The day' });
      await expect(dayNov23).toContainText('1 Close Review to go');
      await dayNov23.getByRole('button', { name: "Next: AXIO's Close Review" }).click();

      const closedRegion = page.getByRole('region', { name: 'Closed trades' });
      await closedRegion.getByRole('button', { name: 'Decline…' }).click();
      await closedRegion.getByLabel(/Why\?/).fill('Routine target exit.');
      await closedRegion.getByRole('button', { name: 'Decline the Close Review' }).click();

      await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();
      await expect(closedRegion).toContainText('Close Review declined.');
      await expect(closedRegion).toContainText('Routine target exit.');

      const reviewAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(reviewAxe.violations).toEqual([]);

      // Offline cold restart preserves both Close Review outcomes
      await context.setOffline(true);
      try {
        await page.reload();
        await nav.getByRole('button', { name: 'Review' }).click();
        await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();

        await nav.getByRole('button', { name: 'Trades' }).click();
        await page
          .getByRole('group', { name: 'Filter by lifecycle state' })
          .getByRole('button', { name: 'Closed' })
          .click();
        await page
          .getByRole('table', { name: 'Trades list' })
          .locator('tbody tr', { hasText: 'AXIO' })
          .getByRole('button', { name: 'Inspect' })
          .click();
        await page.getByRole('tab', { name: /Journal/ }).click();
        const axioJournal = page.getByRole('tabpanel', { name: 'Journal' });
        await expect(axioJournal).toContainText('Close Review');
        await expect(axioJournal).toContainText('Declined');
        await expect(axioJournal).toContainText('Reason: Routine target exit.');
      } finally {
        await context.setOffline(false);
      }
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
