import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  attachRuntimeErrorCollectors,
  createAndOpenTrade,
  initWorkspaceWithMarginAccount,
} from './helpers/workspace';

test.describe('D9 Single-Leg Options — Long Call, Long Put, Cash-Secured Put, Marks, Settlement Due, & Replay', () => {
  test('supports Exact & Objective single-leg options, grouped Marks with $0.00 check, Cockpit dual PriceTracks, Replay Strike line, Settlement Due, & WCAG AA', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);
    const nav = await initWorkspaceWithMarginAccount(page, '2026-11-16T22:00:00Z');

    // 1. Confirm Long Call (BREN, Exact Nov 20 $100 Call, dual OR Option Stop + Underlying Target)
    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Long Call' });
    await page.getByLabel('Underlying Symbol').fill('BREN');
    await page.getByLabel('Contracts').fill('4');
    await page.getByLabel('Intended Entry ($)').fill('3.40');
    await page.getByLabel('Expiration Date').fill('2026-11-20');
    await page.getByLabel('Strike ($)').fill('100.00');
    await page.getByLabel('Exercise Intent').selectOption('NotAuthorizedInAdvance');
    await page.getByLabel('Option Stop ($)').fill('2.00');
    await page.getByLabel('Underlying Target ($)').fill('112.00');
    const newPlanRegion = page.getByRole('region', { name: 'New Trade Plan' });
    await expect(newPlanRegion.getByText(/BREN261120C00100000/)).toBeVisible();
    await expect(page.getByTestId('preview-1r')).toHaveText('$560.00');
    await expect(page.getByTestId('preview-reward')).toHaveText('$3,440.00');
    await page.getByLabel(/Why this trade, why now/).fill('Breakout call play.');
    await page.getByLabel(/What would invalidate/).fill('Loss of 100 level.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    // Open BREN Long Call (Buy to open 4 contracts @ $3.40)
    await page.getByRole('button', { name: 'Record entry' }).click();
    const brenEntry = page.getByRole('region', { name: /Record Opening Entry — BREN/ });
    await brenEntry.getByLabel(/^Contracts/).fill('4');
    await brenEntry.getByLabel('Fill Price ($)').fill('3.40');
    await brenEntry.getByLabel('Fee ($)').fill('4.00');
    await brenEntry.getByLabel('Complete now').check();
    await brenEntry.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(brenEntry).toBeHidden();
    const brenRail = page.getByLabel('Trade state of play');
    await expect(brenRail.getByText('4 of 4 contracts open', { exact: true })).toBeVisible();

    // 2. Confirm Cash-Secured Put (DALE, Exact Nov 20 $57.50 Put, Sell to open @ $2.10 credit)
    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Cash-Secured Put' });
    await expect(page.getByLabel('Exercise Intent')).toHaveCount(0);
    await page.getByLabel('Underlying Symbol').fill('DALE');
    await page.getByLabel('Contracts').fill('2');
    await page.getByLabel('Intended Credit ($)').fill('2.10');
    await page.getByLabel('Expiration Date').fill('2026-11-20');
    await page.getByLabel('Strike ($)').fill('57.50');
    await page.getByLabel('Option Stop ($)').fill('4.20');
    await page.getByLabel('Option Target ($)').fill('0.80');
    await page.getByLabel(/Why this trade, why now/).fill('Short put support fold.');
    await page.getByLabel(/What would invalidate/).fill('Break below 55.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    await page.getByRole('button', { name: 'Record entry' }).click();
    const daleEntry = page.getByRole('region', { name: /Record Opening Entry — DALE/ });
    await expect(daleEntry).toContainText('Sell to open');
    await daleEntry.getByLabel(/^Contracts/).fill('2');
    await daleEntry.getByLabel('Fill Price ($)').fill('2.10');
    await daleEntry.getByLabel('Fee ($)').fill('2.00');
    await daleEntry.getByLabel('Complete now').check();
    await daleEntry.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(daleEntry).toBeHidden();

    // 3. Long Stock regression coexists cleanly
    await createAndOpenTrade(page, nav, {
      symbol: 'AXIO',
      shares: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      why: 'Baseline long stock.',
      invalidation: 'Below 47.',
    });

    // 4. Next trading session (Tue Nov 17): Grouped Closing Marks + $0.00 "Worth nothing?" flow
    await page.clock.setFixedTime(new Date('2026-11-17T22:00:00Z'));
    await page.reload();
    await nav.getByRole('button', { name: 'Review' }).click();

    const marksTable = page.getByRole('table', { name: 'Closing marks grid' });
    await expect(marksTable).toBeVisible();
    await expect(marksTable.getByText(/20 Nov.*\$100 Call/)).toBeVisible();
    await expect(marksTable.getByText(/20 Nov.*\$57\.50 Put/)).toBeVisible();

    // Test $0.00 pre-expiration warning on BREN option, click Retype, then fill Mon Nov 16 + Tue Nov 17 Marks
    await expect(marksTable.getByRole('columnheader', { name: 'Mon, Nov 16 close' })).toBeVisible();
    await expect(marksTable.getByRole('columnheader', { name: 'Tue, Nov 17 close' })).toBeVisible();
    const brenOptInput = page.getByLabel('BREN261120C00100000 closing mark', { exact: true });
    await brenOptInput.fill('0.00');
    await expect(marksTable.getByText('Worth nothing?')).toBeVisible();
    await marksTable.getByRole('button', { name: 'Retype' }).click();
    await expect(brenOptInput).toHaveValue('');
    await page.getByLabel('BREN261120C00100000 closing mark Mon, Nov 16').fill('3.60');
    await brenOptInput.fill('4.13');

    await page.getByLabel('AXIO closing mark Mon, Nov 16').fill('50.20');
    await page.getByLabel('AXIO closing mark', { exact: true }).fill('51.00');
    await page.getByLabel('BREN closing mark Mon, Nov 16').fill('101.00');
    await page.getByLabel('BREN closing mark', { exact: true }).fill('103.60');
    await page.getByLabel('DALE closing mark Mon, Nov 16').fill('58.00');
    await page.getByLabel('DALE closing mark', { exact: true }).fill('58.20');
    await page.getByLabel('DALE261120P00057500 closing mark Mon, Nov 16').fill('1.95');
    await page.getByLabel('DALE261120P00057500 closing mark', { exact: true }).fill('1.50');
    await page.getByRole('button', { name: 'Save Marks' }).click();

    const openTradesRegion = page.getByRole('region', { name: 'Open trades to review' });
    await openTradesRegion.getByRole('button', { name: /BREN/ }).click();
    await expect(openTradesRegion.getByText(/Expires Fri, Nov 20/)).toBeVisible();
    await expect(openTradesRegion.getByText(/with BREN at \$103\.60 then:/)).toBeVisible();
    await openTradesRegion
      .getByRole('form', { name: 'Action, BREN' })
      .getByRole('button', { name: 'Save Hold' })
      .click();

    await openTradesRegion.getByRole('button', { name: /DALE/ }).click();
    await openTradesRegion
      .getByRole('form', { name: 'Action, DALE' })
      .getByRole('button', { name: 'Save Hold' })
      .click();

    await openTradesRegion.getByRole('button', { name: /AXIO/ }).click();
    await openTradesRegion
      .getByRole('form', { name: 'Action, AXIO' })
      .getByRole('button', { name: 'Save Hold' })
      .click();
    await expect(page.getByRole('region', { name: 'The day, complete' })).toBeVisible();

    // 5. Inspect BREN Cockpit -> Today dual Marks + PriceTracks + Replay Strike line + Close Disposition
    await nav.getByRole('button', { name: 'Trades' }).click();
    const tradesTable = page.getByRole('table', { name: 'Trades list' });
    await expect(tradesTable.getByText(/Nov 20 \$100 Call · Long Call/)).toBeVisible();
    await tradesTable
      .locator('tr', { hasText: 'BREN' })
      .getByRole('button', { name: 'Inspect' })
      .click();

    await page.getByRole('tab', { name: 'Today' }).click();
    const todayPanel = page.getByRole('tabpanel', { name: 'Today' });
    await expect(todayPanel.getByText('Call Mark')).toBeVisible();
    await expect(todayPanel.getByLabel('BREN Stop and Target price track')).toBeVisible();
    await expect(
      todayPanel.getByLabel(/BREN 20 Nov 2026 \$100 Call Stop and Target price track/),
    ).toBeVisible();

    await page.getByLabel('Trade state of play').getByRole('button', { name: 'Replay' }).click();
    const replayDialog = page.getByRole('dialog', { name: 'Replay, BREN' });
    await expect(replayDialog).toBeVisible();
    await expect(replayDialog.getByText('Strike $100.00')).toBeVisible();
    await expect(replayDialog.getByLabel('Session readout').getByText('Call Mark')).toBeVisible();
    await replayDialog.getByRole('button', { name: 'Back to Trade' }).click();
    await expect(replayDialog).toBeHidden();

    // Close BREN before expiration
    await page.getByRole('button', { name: 'Record exit' }).click();
    const brenExit = page.getByRole('region', { name: /Record Exit — BREN/ });
    await brenExit.getByLabel('Contracts to Sell').fill('4');
    await brenExit.getByLabel('Fill Price ($)').fill('5.50');
    await brenExit.getByLabel('Close Reason (required)').selectOption({ label: 'Target Reached' });
    await brenExit.getByLabel('Complete now').check();
    await brenExit.getByRole('button', { name: 'Save & Close Trade' }).click();
    await expect(brenExit).toBeHidden();
    await expect(
      page.getByLabel('Trade state of play').getByText(/Before expiration|Closed before expiration/i),
    ).toBeVisible();

    // 6. Plan & open CORV Long Put via Objective Criteria, advance past Nov 20 expiration -> Settlement Due
    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Long Put' });
    await page.getByRole('button', { name: 'Objective Criteria' }).click();
    await page.getByLabel('Underlying Symbol').fill('CORV');
    await page.getByLabel('Contracts').fill('3');
    await page.getByLabel('Intended Entry ($)').fill('2.50');
    await page.getByLabel('Expiration Rule').fill('Nearest monthly');
    await page.getByLabel('Strike Rule').fill('ATM Put');
    await page.getByLabel('Option Stop ($)').fill('1.20');
    await page.getByLabel('Option Target ($)').fill('5.50');
    await page.getByLabel(/Why this trade, why now/).fill('Objective put play.');
    await page.getByLabel(/What would invalidate/).fill('Stop hit.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    await page.getByRole('button', { name: 'Record entry' }).click();
    const corvEntry = page.getByRole('region', { name: /Record Opening Entry — CORV/ });
    await corvEntry.getByLabel('Contract Expiration Date').fill('2026-11-20');
    await corvEntry.getByLabel('Contract Strike ($)').fill('80.00');
    await corvEntry.getByLabel(/^Contracts/).fill('3');
    await corvEntry.getByLabel('Fill Price ($)').fill('2.50');
    await corvEntry.getByLabel('Complete now').check();
    await corvEntry.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(corvEntry).toBeHidden();

    // Advance past Nov 20 expiration (Mon Nov 23) + reload
    await page.clock.setFixedTime(new Date('2026-11-23T22:00:00Z'));
    await page.reload();
    await nav.getByRole('button', { name: 'Trades' }).click();
    const corvRow = page.getByRole('table', { name: 'Trades list' }).locator('tr', { hasText: 'CORV' });
    await expect(corvRow.getByText('Settlement Due').first()).toBeVisible();

    await nav.getByRole('button', { name: 'Review' }).click();
    const dueTradesRegion = page.getByRole('region', { name: 'Open trades to review' });
    await dueTradesRegion.getByRole('button', { name: /CORV/ }).click();
    await expect(dueTradesRegion.getByRole('form', { name: 'Action, CORV' })).toHaveCount(0);
    await dueTradesRegion.getByRole('button', { name: 'Record exit / settlement' }).first().click();
    const corvExit = dueTradesRegion.getByRole('region', { name: /Record Exit — CORV/ });
    await corvExit.getByLabel('Contracts to Sell').fill('3');
    await corvExit.getByLabel('Fill Price ($)').fill('0.00');
    await corvExit.getByLabel('Close Reason (required)').selectOption({ label: 'Time-Based Exit' });
    await corvExit.getByLabel('Complete now').check();
    await corvExit.getByRole('button', { name: 'Save & Close Trade' }).click();
    await expect(corvExit).toBeHidden();

    // Verify CORV transitioned to Closed in Trades list
    await nav.getByRole('button', { name: 'Trades' }).click();
    const closedCorvRow = page
      .getByRole('table', { name: 'Trades list' })
      .locator('tr', { hasText: 'CORV' });
    await expect(closedCorvRow).toContainText('Closed');

    // WCAG AA audit & zero console/page errors
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
