import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  startLocalPricingServer,
  type LocalPricingServerHandle,
} from '../tests/helpers/local-pricing-server';
import {
  attachRuntimeErrorCollectors,
  createAndOpenTrade,
  initWorkspaceWithMarginAccount,
} from './helpers/workspace';

function nyCloseEpochSec(ymd: string): number {
  return Math.floor(Date.parse(`${ymd}T20:30:00.000Z`) / 1000);
}

test.describe('D10 Automated Mark Retrieval (MarketData.app), Option A Intrinsic, Sticky Overrides, & OHLC Replay', () => {
  let srv: LocalPricingServerHandle;

  test.beforeAll(async () => {
    srv = await startLocalPricingServer({ expectedApiKey: 'e2e-secret-key-42' });
  });

  test.afterAll(async () => {
    await srv.close();
  });

  test.beforeEach(() => {
    srv.clearFixtures();
    srv.setExpectedApiKey('e2e-secret-key-42');
    srv.setStockCandles('SPY', {
      t: [nyCloseEpochSec('2026-11-16')],
      o: [595],
      h: [598],
      l: [594],
      c: [597],
    });
  });

  test('configures MarketData.app, auto-recovers OHLC Bars & Options, preserves Manual Overrides across Refresh Marks, renders OHLC Replay, passes WCAG AA & mobile/offline checks', async ({
    page,
    context,
  }) => {
    const { consoleErrors, pageErrors } = attachRuntimeErrorCollectors(page);

    await page.addInitScript((url: string) => {
      (window as unknown as { __TJV3_MARKETDATA_BASE_URL__?: string }).__TJV3_MARKETDATA_BASE_URL__ =
        url;
    }, srv.baseUrl);

    const nav = await initWorkspaceWithMarginAccount(page, '2026-11-16T22:00:00Z');

    // 1. Configure & verify MarketData.app API key in About tab
    await nav.getByRole('button', { name: 'About' }).click();
    const aboutHeading = page.getByRole('heading', { name: 'Pricing Provider (MarketData.app)' });
    await expect(aboutHeading).toBeVisible();
    await expect(page.getByText('Disabled', { exact: true })).toBeVisible();

    await page.getByLabel('MarketData.app API Key').fill('e2e-secret-key-42');
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(page.getByText(/Connection verified/)).toBeVisible();

    await page.getByRole('button', { name: 'Save & Enable' }).click();
    await expect(page.getByText('Enabled (API key saved)')).toBeVisible();
    await expect(page.getByLabel('MarketData.app API Key')).toHaveValue('');
    expect(await page.evaluate(() => document.body.innerHTML)).not.toContain('e2e-secret-key-42');

    // Verify About accessibility
    const aboutAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(aboutAxe.violations).toEqual([]);

    // Confirm SW readiness is Writable before reloading later for offline check
    await expect(page.getByText('Writable', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Reload persists Enabled configuration while secret stays hidden
    await page.reload();
    await nav.getByRole('button', { name: 'About' }).click();
    await expect(page.getByText('Enabled (API key saved)')).toBeVisible();

    // 2. Open Long Stock AXIO + Long Call BREN $100 Call on Mon Nov 16
    await createAndOpenTrade(page, nav, {
      symbol: 'AXIO',
      shares: '100',
      entry: '50.00',
      stop: '47.00',
      target: '56.00',
      why: 'E2E automated bar + close-only replay test.',
      invalidation: 'Break below 47.',
    });

    await nav.getByRole('button', { name: 'New Plan' }).click();
    await page.getByLabel('Strategy').selectOption({ label: 'Long Call' });
    await page.getByLabel('Underlying Symbol').fill('BREN');
    await page.getByLabel('Contracts').fill('2');
    await page.getByLabel('Intended Entry ($)').fill('3.20');
    await page.getByLabel('Expiration Date').fill('2026-11-20');
    await page.getByLabel('Strike ($)').fill('100.00');
    await page.getByLabel('Option Stop ($)').fill('1.50');
    await page.getByLabel('Option Target ($)').fill('9.00');
    await page.getByLabel(/Why this trade, why now/).fill('Multi-day intrinsic E2E check.');
    await page.getByLabel(/What would invalidate/).fill('Break below 98.');
    await page.getByRole('button', { name: 'Confirm Plan' }).click();

    await page.getByRole('button', { name: 'Record entry' }).click();
    const brenEntry = page.getByRole('region', { name: /Record Opening Entry — BREN/ });
    await brenEntry.getByLabel(/^Contracts/).fill('2');
    await brenEntry.getByLabel('Fill Price ($)').fill('3.20');
    await brenEntry.getByLabel('Fee ($)').fill('0.00');
    await brenEntry.getByLabel('Complete now').check();
    await brenEntry.getByRole('button', { name: 'Save Opening Entry' }).click();
    await expect(brenEntry).toBeHidden();

    // 3. Configure local HTTP server fixtures across Mon Nov 16 -> Wed Nov 18
    // AXIO has Bars on Nov 16 & Nov 18 (omitting Nov 17 so user enters close-only Manual Mark for mixed Replay!)
    srv.setStockCandles('AXIO', {
      t: [nyCloseEpochSec('2026-11-16'), nyCloseEpochSec('2026-11-18')],
      o: [50.5, 52.5],
      h: [52.2, 54.1],
      l: [49.8, 51.9],
      c: [51.8, 53.2],
      v: [500000, 620000],
    });
    // BREN has 3 Stock Bars ($103, $105.50, $107.25) while BREN261120C00100000 returns 0/0 bid/ask
    srv.setStockCandles('BREN', {
      t: [
        nyCloseEpochSec('2026-11-16'),
        nyCloseEpochSec('2026-11-17'),
        nyCloseEpochSec('2026-11-18'),
      ],
      o: [101.0, 103.5, 106.0],
      h: [103.5, 106.2, 108.0],
      l: [100.5, 103.0, 105.5],
      c: [103.0, 105.5, 107.25],
      v: [800000, 820000, 850000],
    });
    srv.setOptionQuotes('BREN261120C00100000', {
      updated: [nyCloseEpochSec('2026-11-18')],
      bid: [0],
      ask: [0],
      last: [99.99],
    });

    // Advance clock to Wed Nov 18 after close & open Review
    await page.clock.setFixedTime(new Date('2026-11-18T22:00:00Z'));
    await page.reload();
    await nav.getByRole('button', { name: 'Review' }).click();

    const marksTable = page.getByRole('table', { name: 'Closing marks grid' });
    await expect(marksTable).toBeVisible();
    await expect(marksTable.getByTestId('mark-source-AXIO-2026-11-16')).toHaveText('Provider');
    await expect(marksTable.getByTestId('mark-source-AXIO-2026-11-18')).toHaveText('Provider');
    await expect(marksTable.getByTestId('mark-source-BREN-2026-11-16')).toHaveText('Provider');

    // A2 Option A: 0/0 option cell stays blank (not $0 or $99.99) and offers per-date & Fill all 3 intrinsic
    await expect(page.getByLabel('BREN261120C00100000 closing mark', { exact: true })).toHaveValue('');
    await expect(
      marksTable.getByRole('button', { name: 'Use intrinsic $3.00 for BREN261120C00100000 Mon, Nov 16' }),
    ).toBeVisible();
    await expect(
      marksTable.getByRole('button', { name: 'Use intrinsic $5.50 for BREN261120C00100000 Tue, Nov 17' }),
    ).toBeVisible();
    await expect(
      marksTable.getByRole('button', { name: 'Use intrinsic $7.25 for BREN261120C00100000 Wed, Nov 18' }),
    ).toBeVisible();

    await marksTable.getByRole('button', { name: 'Fill all 3 with intrinsic' }).click();
    // Mon Nov 16 is now completely resolved across all instruments so its gap column closes; Tue Nov 17 & Wed Nov 18 show saved intrinsic values + Manual provenance
    await expect(
      marksTable.getByRole('columnheader', { name: 'Mon, Nov 16 close' }),
    ).toBeHidden();
    await expect(marksTable.getByTestId('mark-source-BREN261120C00100000-2026-11-17')).toHaveText(
      'Manual',
    );
    await expect(marksTable.getByTestId('mark-source-BREN261120C00100000-2026-11-18')).toHaveText(
      'Manual',
    );
    await expect(page.getByLabel('BREN261120C00100000 closing mark Tue, Nov 17')).toHaveValue('5.50');
    await expect(page.getByLabel('BREN261120C00100000 closing mark', { exact: true })).toHaveValue(
      '7.25',
    );

    // Fill close-only AXIO Tue Nov 17 = 51.50 AND override AXIO Wed Nov 18 Provider Mark -> 53.99
    await page.getByLabel('AXIO closing mark Tue, Nov 17').fill('51.50');
    await page.getByLabel('AXIO closing mark', { exact: true }).fill('53.99');
    await page.getByRole('button', { name: 'Save Marks' }).click();

    // Update upstream AXIO Nov 18 candle -> click Edit & Refresh Marks -> AXIO Nov 18 stays sticky Manual $53.99
    await page.getByRole('button', { name: 'Edit' }).click();
    srv.setStockCandles('AXIO', {
      t: [nyCloseEpochSec('2026-11-16'), nyCloseEpochSec('2026-11-18')],
      o: [50.5, 52.5],
      h: [52.2, 54.4],
      l: [49.8, 51.9],
      c: [51.8, 52.8],
      v: [500000, 700000],
    });
    await page.getByRole('button', { name: 'Refresh Marks' }).click();
    await expect(marksTable.getByTestId('mark-source-AXIO-2026-11-18')).toHaveText('Manual');
    await expect(page.getByLabel('AXIO closing mark', { exact: true })).toHaveValue('53.99');

    // WCAG AA audit on expanded DailyReviewView
    const reviewAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(reviewAxe.violations).toEqual([]);

    // 4. Verify Corridor Replay OHLC Candlesticks + close-only dot (AC-MARK-004)
    const openTradesRegion = page.getByRole('region', { name: 'Open trades to review' });
    await openTradesRegion.getByRole('button', { name: /^AXIO\b/ }).click();
    await openTradesRegion.getByRole('button', { name: 'Replay' }).click();

    const replayDialog = page.getByRole('dialog', { name: /Replay/ });
    await expect(replayDialog).toBeVisible();
    const chartSvg = replayDialog.getByRole('img', { name: /AXIO Corridor Replay chart/ });
    await expect(chartSvg.getByTestId('price-candle-0')).toHaveAttribute('data-tone', 'up');
    await expect(chartSvg.getByTestId('price-dot-1')).toBeVisible();
    await expect(chartSvg.getByTestId('price-candle-2')).toHaveAttribute('data-tone', 'up');
    await expect(replayDialog.getByText('AXIO OHLC')).toBeVisible();

    await replayDialog.getByText(/Accessible session table/).click();
    const sessionTable = replayDialog.getByRole('table', { name: 'Replay sessions' });
    await expect(sessionTable.getByRole('columnheader', { name: 'Day Open' })).toBeVisible();
    await expect(sessionTable.getByRole('columnheader', { name: 'Day High' })).toBeVisible();

    await replayDialog.getByRole('button', { name: /Back to the Review/ }).click();
    await expect(replayDialog).toBeHidden();

    // 5. Live resize mobile (390x844) & restore desktop (1280x800) with zero horizontal overflow on Review and About
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileReviewOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileReviewOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });
    await nav.getByRole('button', { name: 'About' }).click();
    await expect(
      page.getByRole('heading', { name: /Installed Capability Manifest/ }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileAboutOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileAboutOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Confirm zero online runtime errors prior to deliberate offline transition
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // 6. Offline cold restart (AC-DEL-001): reload offline with enabled provider -> app boots cleanly
    await context.setOffline(true);
    await page.reload();
    await nav.getByRole('button', { name: 'Review' }).click();
    await expect(page.getByText('1 · Marks saved for Wed, Nov 18')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByLabel('AXIO closing mark', { exact: true })).toBeEnabled();
    await expect(page.getByLabel('AXIO closing mark', { exact: true })).toHaveValue('53.99');
    expect(pageErrors).toEqual([]);

    await context.setOffline(false);
  });
});
