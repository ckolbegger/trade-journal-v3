import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';
import {
  startLocalPricingServer,
  type LocalPricingServerHandle,
} from '../tests/helpers/local-pricing-server';
import {
  attachRuntimeErrorCollectors,
  createAndOpenTrade,
  initWorkspaceWithMarginAccount,
} from './helpers/workspace';

const E2E_API_KEY = 'd11-e2e-secret';
const OCC_C100 = 'AAPL261218C00100000';
const OCC_C110 = 'AAPL261218C00110000';
const OCC_C120 = 'AAPL261218C00120000';

// Uses 15:30 ET (within regular NYSE hours) so Eastern exchange-date resolution lands on ymd in both EST and EDT.
function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

async function fillDefaultReflection(panel: Locator): Promise<void> {
  await panel.getByLabel('Complete now').check();
  await panel.getByLabel('Decision mode').selectOption('As Planned');
  await panel.getByLabel('Primary emotion').selectOption('Calm');
  await panel.getByLabel(/Decision confidence/).selectOption('4');
}

test.describe('D11 Vertical Option Spreads — US1 & US2 Full Browser E2E', () => {
  let srv: LocalPricingServerHandle | undefined;

  test.beforeAll(async () => {
    srv = await startLocalPricingServer({ expectedApiKey: E2E_API_KEY });
  });

  test.afterAll(async () => {
    await srv?.close();
  });

  test.beforeEach(() => {
    srv!.clearFixtures();
    srv!.setExpectedApiKey(E2E_API_KEY);
  });

  test('executes full US1 & US2 vertical spread workflow, OV-10 cleanup, Q5 warnings, Covered subtotal, Replay, WCAG AA, mobile layout, & offline restart', async ({
    page,
    context,
  }) => {
    const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);

    await page.addInitScript((url: string) => {
      (window as unknown as { __TJV3_MARKETDATA_BASE_URL__?: string }).__TJV3_MARKETDATA_BASE_URL__ =
        url;
    }, srv!.baseUrl);

    const nav = await initWorkspaceWithMarginAccount(page, '2026-11-16T22:00:00Z');

    // Configure MarketData.app for automated shared-target recovery in US2
    await nav.getByRole('button', { name: 'About' }).click();
    await page.getByLabel('MarketData.app API Key').fill(E2E_API_KEY);
    await page.getByRole('button', { name: 'Save & Enable' }).click();
    await expect(page.getByText('Enabled (API key saved)')).toBeVisible();
    await expect(page.getByText('Writable', { exact: true })).toBeVisible({ timeout: 10_000 });

    // 1. Plan & Confirm Bull Call Debit Spread #1 (AAPL Dec 18 $100/$110 Call)
    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Vertical Call Debit Spread' });
    await expect(page.getByRole('button', { name: 'Objective Criteria' })).toHaveCount(0);

    await page.getByLabel('Underlying Symbol').fill('AAPL');
    await page.getByLabel('Spreads').fill('2');
    await page.getByLabel('Intended Net Debit ($)').fill('3.00');
    await page.getByLabel('Expiration Date').fill('2026-12-18');
    await page.getByLabel(/Lower Strike \(\$\)/).fill('100');
    await page.getByLabel(/Higher Strike \(\$\)/).fill('110');
    await page.getByLabel('Spread Stop ($)').fill('1.50');
    await page.getByLabel('Spread Target ($)').fill('7.00');
    await page.getByLabel('Underlying Stop ($)').fill('98.00');
    await page.getByLabel(/Underlying Stop Frozen Loss/).fill('300.00');
    await page.getByLabel('Underlying Target ($)').fill('115.00');

    const newPlanRegion = page.getByRole('region', { name: 'New Trade Plan' });
    await expect(newPlanRegion.getByText(OCC_C100)).toBeVisible();
    await expect(newPlanRegion.getByText(OCC_C110)).toBeVisible();
    await expect(page.getByTestId('preview-1r')).toHaveText('$300.00');
    await expect(page.getByTestId('preview-reward')).toHaveText('$800.00');

    await page.getByLabel(/Why this trade, why now/).fill('AAPL debit vertical breakout.');
    await page.getByLabel(/What would invalidate/).fill('Spread drops below $1.50.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    // Grouped opening entry (AC-POS-002)
    await page.getByRole('button', { name: 'Record entry' }).click();
    const entry1Panel = page.getByRole('region', { name: /Record Opening Entry — AAPL/ });
    const leg1OpenGrp = entry1Panel.getByRole('group', { name: /Buy to open.*\$100 Call/i });
    const leg2OpenGrp = entry1Panel.getByRole('group', { name: /Sell to open.*\$110 Call/i });
    await leg1OpenGrp.getByLabel('Fill Price ($)').fill('5.00');
    await leg1OpenGrp.getByLabel('Fee ($)').fill('1.00');
    await leg2OpenGrp.getByLabel('Fill Price ($)').fill('2.00');
    await leg2OpenGrp.getByLabel('Fee ($)').fill('1.00');
    await expect(entry1Panel.getByTestId('entry-net-spread-preview')).toContainText('Net Debit: $3.00');
    await fillDefaultReflection(entry1Panel);
    await entry1Panel.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(entry1Panel).toBeHidden();

    // Verify Rail + Position drawer (Planned-Leg Fulfillment + Contract/Side)
    const rail = page.getByLabel('Trade state of play');
    await expect(rail.getByText(/2 \/ 2 spreads/i)).toBeVisible();
    await page.getByRole('tab', { name: 'Position' }).click();
    const posPanel = page.getByRole('tabpanel', { name: 'Position' });
    await expect(posPanel.getByRole('table', { name: /Planned-leg fulfillment/i })).toBeVisible();
    await expect(posPanel.getByRole('cell', { name: 'Filled as Planned' }).first()).toBeVisible();

    // 2. Plan & Open Overlapping Spread #2 (AAPL $110/$120 Call) + MSFT Stock regression
    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Vertical Call Debit Spread' });
    await page.getByLabel('Underlying Symbol').fill('AAPL');
    await page.getByLabel('Spreads').fill('1');
    await page.getByLabel('Intended Net Debit ($)').fill('1.50');
    await page.getByLabel('Expiration Date').fill('2026-12-18');
    await page.getByLabel(/Lower Strike \(\$\)/).fill('110');
    await page.getByLabel(/Higher Strike \(\$\)/).fill('120');
    await page.getByLabel('Spread Stop ($)').fill('0.75');
    await page.getByLabel('Spread Target ($)').fill('4.00');
    await page.getByLabel(/Why this trade, why now/).fill('Second overlapping ladder spread.');
    await page.getByLabel(/What would invalidate/).fill('Spread drops to $0.75.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    await page.getByRole('button', { name: 'Record entry' }).click();
    const entry2Panel = page.getByRole('region', { name: /Record Opening Entry — AAPL/ });
    await entry2Panel.getByRole('group', { name: /Buy to open.*\$110 Call/i }).getByLabel('Fill Price ($)').fill('2.00');
    await entry2Panel.getByRole('group', { name: /Sell to open.*\$120 Call/i }).getByLabel('Fill Price ($)').fill('0.50');
    await fillDefaultReflection(entry2Panel);
    await entry2Panel.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(entry2Panel).toBeHidden();

    await createAndOpenTrade(page, nav, {
      symbol: 'MSFT',
      shares: '10',
      entry: '400.00',
      stop: '385.00',
      target: '430.00',
      why: 'Baseline stock regression check.',
      invalidation: 'Below 385.',
    });

    // Verify TradesView shows both spreads cleanly alongside MSFT stock
    await nav.getByRole('button', { name: 'Trades' }).click();
    const tradesTable = page.getByRole('table', { name: 'Trades list' });
    await expect(tradesTable.getByText(/\$100\/\$110 Call Debit/)).toBeVisible();
    await expect(tradesTable.getByText(/\$110\/\$120 Call Debit/)).toBeVisible();
    await expect(tradesTable.locator('tr', { hasText: 'MSFT' })).toBeVisible();

    // 3. Seed Day 1 (Mon Nov 16) synchronized marks via Review, testing Q5 non-blocking inversion warning
    srv!.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-16')],
      o: [104],
      h: [106],
      l: [103],
      c: [105],
    });
    srv!.setStockCandles('MSFT', {
      t: [nyCloseEpochSec('2026-11-16')],
      o: [402],
      h: [406],
      l: [401],
      c: [405],
    });
    srv!.setOptionQuotes(OCC_C100, {
      updated: [nyCloseEpochSec('2026-11-16')],
      bid: [6.4],
      ask: [6.6],
    });
    srv!.setOptionQuotes(OCC_C110, {
      updated: [nyCloseEpochSec('2026-11-16')],
      bid: [1.4],
      ask: [1.6],
    });
    srv!.setOptionQuotes(OCC_C120, {
      updated: [nyCloseEpochSec('2026-11-16')],
      bid: [0.3],
      ask: [0.5],
    });

    await nav.getByRole('button', { name: 'Review' }).click();
    await expect(page.getByText(/1 · Marks saved for Mon, Nov 16/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Edit' }).click();

    const marksTable = page.getByRole('table', { name: 'Closing marks grid' });
    await expect(marksTable).toBeVisible();

    // Verify AC-REV-002 deduplication: AAPL & shared $110 Call appear exactly once in grid
    await expect(marksTable.getByLabel('AAPL closing mark', { exact: true })).toHaveCount(1);
    await expect(marksTable.getByLabel(`${OCC_C110} closing mark`, { exact: true })).toHaveCount(1);

    // Trigger Q5 non-blocking spread inversion check (long $1.00 - short $2.00 = -$1.00)
    await marksTable.getByLabel(`${OCC_C100} closing mark`, { exact: true }).fill('1.00');
    await marksTable.getByLabel(`${OCC_C110} closing mark`, { exact: true }).fill('2.00');
    const warnBanner = page.getByRole('status').filter({ hasText: /spread check/i });
    await expect(warnBanner).toContainText(/inversion/i);
    await expect(page.getByRole('button', { name: 'Save Marks' })).toBeEnabled();
    await warnBanner.getByRole('button', { name: 'Keep marks' }).click();

    // Restore synchronized marks and close editing
    await marksTable.getByLabel(`${OCC_C100} closing mark`, { exact: true }).fill('6.50');
    await marksTable.getByLabel(`${OCC_C110} closing mark`, { exact: true }).fill('1.50');
    await page.getByRole('button', { name: 'Done editing' }).click();
    await expect(page.getByText(/1 · Marks saved for Mon, Nov 16/i)).toBeVisible();

    const openTradesRegion = page.getByRole('region', { name: 'Open trades to review' });
    const spread1Header = openTradesRegion.getByRole('button', { name: /\$100\/\$110 Call Debit/ });
    await spread1Header.click();
    await expect(openTradesRegion.getByText('Structure')).toBeVisible();
    await expect(openTradesRegion.getByText(/Spread ≤ \$1\.50/)).toBeVisible();
    await expect(openTradesRegion.getByText(/Net Spread: \$5\.00/)).toBeVisible();

    // Inspect Spread #1 on synchronized Day 1 -> check dual stacked PriceTracks in Today
    await openTradesRegion.getByRole('button', { name: 'Inspect' }).click();
    await page.getByRole('tab', { name: 'Today' }).click();
    const day1TodayPanel = page.getByRole('tabpanel', { name: 'Today' });
    await expect(day1TodayPanel.getByLabel(/Stop and Target price track$/i)).toHaveCount(2);

    // 4. Advance to Tue Nov 17 with $110 Call missing -> Covered subtotal + OV-04 fallback (no "OV-04" text)
    srv!.setStockCandles('AAPL', {
      t: [nyCloseEpochSec('2026-11-16'), nyCloseEpochSec('2026-11-17')],
      o: [104, 106],
      h: [106, 108],
      l: [103, 105],
      c: [105, 107],
    });
    srv!.setStockCandles('MSFT', {
      t: [nyCloseEpochSec('2026-11-16'), nyCloseEpochSec('2026-11-17')],
      o: [402, 405],
      h: [406, 409],
      l: [401, 404],
      c: [405, 408],
    });
    srv!.setOptionQuotes(OCC_C100, {
      updated: [nyCloseEpochSec('2026-11-17')],
      bid: [7.4],
      ask: [7.6],
    });
    srv!.setOptionQuotes(OCC_C110, { updated: [], bid: [], ask: [], s: 'no_data' });
    srv!.setOptionQuotes(OCC_C120, {
      updated: [nyCloseEpochSec('2026-11-17')],
      bid: [0.5],
      ask: [0.7],
    });

    await page.clock.setFixedTime(new Date('2026-11-17T22:00:00Z'));
    await page.reload();
    await nav.getByRole('button', { name: 'Review' }).click();

    const day2OpenRegion = page.getByRole('region', { name: 'Open trades to review' });
    await day2OpenRegion.getByRole('button', { name: /\$100\/\$110 Call Debit/ }).click();
    await expect(day2OpenRegion.getByText(/Covered open P&L \(1 of 2 legs\)/i)).toBeVisible();
    await expect(
      day2OpenRegion.getByText('Missing: AAPL 18 Dec 2026 $110 Call on Tue, Nov 17'),
    ).toBeVisible();
    expect(await day2OpenRegion.textContent()).not.toContain('OV-04');

    // Inspect Spread #1 -> verify Rail + Today (Covered subtotal + dual PriceTracks) + Price History
    await day2OpenRegion.getByRole('button', { name: 'Inspect' }).click();
    const spreadRail = page.getByLabel('Trade state of play');
    await expect(spreadRail.getByText(/Covered open P&L \(1 of 2 legs\)/i)).toBeVisible();
    await expect(spreadRail.getByText(/At the Mon, Nov 16 Marks/i)).toBeVisible();

    await page.getByRole('tab', { name: 'Today' }).click();
    const todayPanel = page.getByRole('tabpanel', { name: 'Today' });
    await expect(todayPanel.getByText(/Covered open P&L \(1 of 2 legs\)/i)).toBeVisible();
    expect(await todayPanel.textContent()).not.toContain('OV-04');

    await page.getByRole('tab', { name: 'Price History' }).click();
    const histTable = page.getByRole('table', { name: 'Price history' });
    await expect(histTable.getByRole('columnheader', { name: 'Net Spread' })).toBeVisible();
    await expect(histTable.getByText('$5.00')).toBeVisible();

    // 5. Open Replay -> verify both strike lines, Max loss/gain, table leg columns, & sticky readout
    await spreadRail.getByRole('button', { name: 'Replay' }).click();
    const replayDialog = page.getByRole('dialog', { name: /Replay/ });
    await expect(replayDialog).toBeVisible();
    const chartSvg = replayDialog.getByRole('img', { name: /replay chart/i });
    await expect(chartSvg.getByText('Long $100 Call')).toBeVisible();
    await expect(chartSvg.getByText('Short $110 Call')).toBeVisible();
    await expect(chartSvg.getByText(/Max loss -\$600\.00/)).toBeVisible();
    await expect(chartSvg.getByText(/Max gain \+\$1,400\.00/)).toBeVisible();

    await replayDialog.getByText(/Accessible session table/).click();
    const sessionTable = replayDialog.getByRole('table', { name: 'Replay sessions' });
    await expect(sessionTable.getByRole('columnheader', { name: 'Net Spread' })).toBeVisible();
    await expect(replayDialog.getByLabel('Session readout').getByText('Net Spread Mark')).toBeVisible();

    await replayDialog.getByRole('button', { name: /Back to Trade/ }).click();
    await expect(replayDialog).toBeHidden();

    // 6. Full exit on Spread #1 -> transitions to Closed
    await spreadRail.getByRole('button', { name: 'Record exit' }).click();
    const exitPanel = page.getByRole('region', { name: /Record Exit — .*\$100\/\$110/ });
    await exitPanel.getByRole('group', { name: /Sell to Close.*\$100 Call/i }).getByLabel('Fill Price ($)').fill('8.00');
    await exitPanel.getByRole('group', { name: /Buy to Close.*\$110 Call/i }).getByLabel('Fill Price ($)').fill('1.00');
    await exitPanel.getByLabel('Close Reason (required)').selectOption({ label: 'Target Reached' });
    await fillDefaultReflection(exitPanel);
    await exitPanel.getByRole('button', { name: 'Save & Close Trade' }).click();
    await expect(exitPanel).toBeHidden();

    await nav.getByRole('button', { name: 'Trades' }).click();
    await expect(
      page.getByRole('table', { name: 'Trades list' }).locator('tr', { hasText: '$100/$110 Call Debit' }),
    ).toContainText('Closed');

    // 7. WCAG AA audit, Mobile 390x844 overflow check, & Offline cold reload persistence
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axe.violations).toEqual([]);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    await context.setOffline(true);
    await page.reload();
    await nav.getByRole('button', { name: 'Trades' }).click();
    await expect(
      page.getByRole('table', { name: 'Trades list' }).locator('tr', { hasText: '$100/$110 Call Debit' }),
    ).toContainText('Closed', { timeout: 15_000 });
    expect(pageErrors).toEqual([]);
    await context.setOffline(false);
  });
});
