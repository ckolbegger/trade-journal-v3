// B11.7 Nothing provisional until a press; after "Get latest prices" the Open list and a Trade page show W157 and provisional figures, a crossed Stop labelled; the button's
// disabled states; gone after a reload and after completion (AC-MARK-007, AC-UI-002). That nothing is stored is the integration suite's (I11.11).
import type { Page } from '@playwright/test';
import { ABC_DEF_D11, CONNECTED, epochOf, expect, forBothWidths, test, launchD11, openApp, openReview, setCloses, TUESDAY_1000, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
import type { Emulator } from '../../tests/support/marketdata-emulator/server.ts';

const LINE = 'Prices at 9:40 AM · provisional';
const BUTTON = 'Get latest prices';
const OUTSIDE = 'Available while the market is open.';
const OFFLINE = 'Offline. Prices need a connection.';
const CONNECT = 'Connect Price data first.';

// The provider's latest quotes: ABC at 27.50, below its Stop 28.00, stamped 9:40 AM New York; DEF has none.
function quoteAbc(emulator: Emulator): void {
  emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
}
const closes = (emulator: Emulator): void => {
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
};
const asked = (emulator: Emulator) => emulator.calls.filter((call) => call.method === 'GET' && call.path === '/v1/stocks/quotes/');
const row = (page: Page, symbol: string) => page.getByRole('table', { name: 'Open Trades' }).getByRole('row').filter({ has: page.getByRole('link', { name: symbol, exact: true }) });
const button = (page: Page) => page.getByRole('button', { name: BUTTON, exact: true });

// The Review of Mon Oct 12 opens first (its Marks are fetched and saved), then the Open list.
async function openList(page: Page): Promise<void> {
  await openReview(page);
  await expect(page.getByText('All Marks fetched.', { exact: true })).toBeVisible();
  await page.goto('/');
  await expect(row(page, 'ABC')).toContainText('P&L −$101.00 · −0.51R');
}

forBothWidths('should show nothing provisional until Get latest prices is pressed, then value the Open list and a Trade page from the prices with the crossed Stop labelled', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  closes(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openList(page);

  // Opening the screens asks for no price: nothing provisional, the button ready.
  await expect(page.getByText(/provisional/)).toHaveCount(0);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(row(page, 'DEF')).toContainText('P&L +$99.00 · +0.50R');
  expect(asked(emulator)).toHaveLength(0);

  // One press asks once for every held Instrument; W157's line shows once, above the rows, and the Instrument with a price is valued from it, its Stop labelled.
  quoteAbc(emulator);
  await button(page).click();
  await expect(page.getByText(LINE, { exact: true })).toHaveCount(1);
  expect(asked(emulator)).toHaveLength(1);
  expect(asked(emulator)[0]!.query.symbols).toBe('ABC,DEF');
  await expect(row(page, 'ABC')).toContainText('P&L −$251.00 · −1.26R');
  await expect(row(page, 'ABC')).toContainText('Stop breached');
  // The Instrument without a price keeps its Mark-based figures, with no label of its own.
  await expect(row(page, 'DEF')).toContainText('P&L +$99.00 · +0.50R');
  await expect(row(page, 'DEF')).not.toContainText('Stop breached');
  // The priced row says provisional beside its figure and in its accessible name; the unpriced one says nothing (T11.36-B6).
  await expect(row(page, 'ABC')).toContainText('P&L −$251.00 · −1.26R · provisional');
  await expect(page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: /ABC.*provisional/ })).toHaveCount(1);
  await expect(row(page, 'DEF')).not.toContainText('provisional');
  await expect(button(page)).toBeFocused();
  const above = await page.evaluate(() => {
    const line = [...document.querySelectorAll('p')].find((p) => p.textContent === 'Prices at 9:40 AM · provisional');
    const table = document.querySelector('table');
    return !!line && !!table && !!(line.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(above, "W157's line is above the rows").toBe(true);

  // A reload drops the prices: the Mark-based figures are back and the button waits for a press.
  await page.reload();
  await expect(row(page, 'ABC')).toContainText('P&L −$101.00 · −0.51R');
  await expect(page.getByText(/provisional/)).toHaveCount(0);
  await expect(row(page, 'ABC')).not.toContainText('Stop breached');

  // The Trade page is the same: nothing until its own press, then W157's line, the price in W157's form and the crossed Stop in its figures.
  await row(page, 'ABC').getByRole('link', { name: 'ABC', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
  await expect(page.getByText(/provisional/)).toHaveCount(0);
  await expect(page.getByText('Stop breached: ABC\'s Mark is $29.00', { exact: false })).toHaveCount(0);
  await button(page).click();
  await expect(page.getByText(LINE, { exact: true })).toHaveCount(1);
  expect(asked(emulator)).toHaveLength(2);
  expect(asked(emulator)[1]!.query.symbols).toBe('ABC');
  await expect(page.getByText('$27.50 at 9:40 AM · provisional', { exact: true })).toBeVisible();
  await expect(page.getByText("Stop breached: ABC's price is $27.50 at 9:40 AM · provisional, at or below $28.00", { exact: true })).toBeVisible();
  await expect(page.getByText('−$251.00', { exact: true }).first()).toBeVisible();
  await expect(button(page)).toBeFocused();

  await context.close();
});

forBothWidths('should disable Get latest prices with the market-open words after the close and say nothing provisional', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  closes(emulator);
  quoteAbc(emulator);
  for (const clock of [TUESDAY_1620, TUESDAY_1640]) {
    const context = await launchD11(profile, emulator, clock, { width });
    const page = await openApp(context);
    await expect(page.getByRole('table', { name: 'Open Trades' })).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText(OUTSIDE, { exact: true })).toBeVisible();
    await expect(page.getByText(CONNECT, { exact: true })).toHaveCount(0);
    await button(page).click({ force: true });
    await expect(page.getByText(/provisional/)).toHaveCount(0);
    expect(asked(emulator), 'a disabled button asks for nothing').toHaveLength(0);
    await context.close();
  }
});

forBothWidths('should disable Get latest prices with a link to Price data when no provider is connected', async (width, { copySetup, profile, emulator }) => {
  await copySetup(ABC_DEF_D11);
  quoteAbc(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await expect(page.getByRole('table', { name: 'Open Trades' })).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('link', { name: CONNECT, exact: true })).toBeVisible();
  await expect(page.getByText(OUTSIDE, { exact: true })).toHaveCount(0);
  await button(page).click({ force: true });
  expect(asked(emulator)).toHaveLength(0);
  await page.getByRole('link', { name: CONNECT, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toBeVisible();
  await context.close();
});

forBothWidths('should disable Get latest prices with the offline words while the connection is down and while a fetch runs, and enable it again after', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  closes(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openList(page);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await button(page).click({ force: true });
  expect(asked(emulator)).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.getByText(OFFLINE, { exact: true })).toHaveCount(0);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');

  // While the fetch runs the button is busy and off, with no extra words, and a second press asks for nothing more.
  quoteAbc(emulator);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`${emulator.baseUrl}/v1/stocks/quotes/**`, async (route) => {
    await held;
    await route.continue();
  });
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-busy', 'true');
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText(OUTSIDE).or(page.getByText(OFFLINE)).or(page.getByText(CONNECT))).toHaveCount(0);
  await button(page).click({ force: true });
  release();
  await expect(page.getByText(LINE, { exact: true })).toHaveCount(1);
  await expect(button(page)).toHaveAttribute('aria-busy', 'false');
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  expect(asked(emulator), 'one request for the two presses').toHaveLength(1);
  await context.close();
});

forBothWidths('should show the Mark-based figures again when the session completes while the list stays open', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  closes(emulator);
  quoteAbc(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openList(page);
  await button(page).click();
  await expect(page.getByText(LINE, { exact: true })).toHaveCount(1);
  await expect(row(page, 'ABC')).toContainText('P&L −$251.00 · −1.26R');

  // The clock passes the close and the session's completion with the list open: the prices are dropped, the figures are the Mark-based ones, the button says why it is off.
  await context.clock.setFixedTime(new Date(TUESDAY_1640));
  await expect(page.getByText(/provisional/)).toHaveCount(0, { timeout: 30_000 });
  await expect(row(page, 'ABC')).toContainText('−$101.00 · −0.51R');
  await expect(row(page, 'ABC')).not.toContainText('−$251.00');
  await expect(row(page, 'ABC')).not.toContainText('Stop breached');
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText(OUTSIDE, { exact: true })).toBeVisible();
  await context.close();
});

// T11.36-B1: on a phone the provisional price and its row label stay inside the Marks box, which does not scroll them away (critic-3 defect 1).
for (const width of [375, 320]) {
  test(`should keep the provisional price and its row label in view in the Marks table after Get latest prices at ${width}`, async ({ copySetup, profile, emulator }) => {
    test.setTimeout(180_000);
    await copySetup(CONNECTED);
    closes(emulator);
    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
    const page = await openApp(context);
    await openList(page);
    await row(page, 'ABC').getByRole('link', { name: 'ABC', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
    quoteAbc(emulator);
    await button(page).click();
    const price = page.getByText('$27.50 at 9:40 AM · provisional', { exact: true });
    await expect(price).toBeVisible();
    const marks = page.locator('div.table-scroll[aria-label="Marks"]');
    const label = marks.getByRole('rowheader', { name: 'ABC Mark', exact: true });
    // Both lie within the box's own width, so nothing is reached by scrolling it.
    await expect.poll(async () => {
      const box = await marks.boundingBox();
      const parts = [await price.boundingBox(), await label.boundingBox()];
      return !!box && parts.every((part) => !!part && part.x >= box.x - 1 && part.x + part.width <= box.x + box.width + 1);
    }, { message: 'the price and its row label are inside the Marks box' }).toBe(true);
    expect(await marks.evaluate((element) => element.scrollLeft)).toBe(0);
    await context.close();
  });
}

// T11.36-B6: the one line gives the latest time of the provisional rows, and each provisional row says provisional beside its figure (critic-5 defect 2).
forBothWidths('should show the latest of the rows prices times in the one line and provisional on each priced row', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  closes(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
  const page = await openApp(context);
  await openList(page);
  quoteAbc(emulator);
  emulator.state.setLatestQuote('DEF', { last: '40.70', bid: '40.65', ask: '40.75', updated: epochOf('2026-10-13T13:58:00Z') });
  await button(page).click();
  await expect(page.getByText('Prices at 9:58 AM · provisional', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Prices at 9:40 AM · provisional')).toHaveCount(0);
  await expect(row(page, 'ABC')).toContainText('provisional');
  await expect(row(page, 'DEF')).toContainText('P&L +$69.00 · +0.35R · provisional');
  await context.close();
});

// T11.36-B5: a Mark still missing for Monday is named by its date in Needs you after Get latest prices, never as the open Tuesday (critic-5 defect 1).
test('should keep naming Mon Oct 12 as the Mark missing in Needs you after Get latest prices', async ({ copySetup, profile, emulator }) => {
  test.setTimeout(180_000);
  await copySetup(CONNECTED);
  closes(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width: 1280 });
  const page = await openApp(context);
  await row(page, 'ABC').getByRole('link', { name: 'ABC', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
  const needsYou = page.getByRole('region', { name: 'Needs you' });
  await expect(needsYou.getByRole('link', { name: 'Mark missing for ABC on Mon Oct 12' })).toBeVisible();
  quoteAbc(emulator);
  await button(page).click();
  await expect(page.getByText('$27.50 at 9:40 AM · provisional', { exact: true })).toBeVisible();
  await expect(needsYou.getByRole('link', { name: 'Mark missing for ABC on Mon Oct 12' })).toBeVisible();
  await expect(needsYou.getByText(/on Tue Oct 13/)).toHaveCount(0);
  await context.close();
});

// T11.36-B3: the Trade page's Conditions meter reads the price after Get latest prices, as the figures beside it do (critic-4 defect 1).
test('should value the Conditions meter of a Trade page from the price after Get latest prices', async ({ copySetup, profile, emulator }) => {
  test.setTimeout(180_000);
  await copySetup(CONNECTED);
  closes(emulator);
  const context = await launchD11(profile, emulator, TUESDAY_1000, { width: 1280 });
  const page = await openApp(context);
  await openList(page);
  await row(page, 'ABC').getByRole('link', { name: 'ABC', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ABC', level: 1 })).toBeVisible();
  const meter = page.locator('.conditions-card').getByRole('img', { name: /^P&L /u });
  await expect(meter).toHaveAccessibleName(/^P&L −\$101\.00, 50% of the way to the Stop/u);
  quoteAbc(emulator);
  await button(page).click();
  await expect(page.getByText('$27.50 at 9:40 AM · provisional', { exact: true })).toBeVisible();
  await expect(meter).toHaveAccessibleName(/^P&L −\$251\.00, past the Stop by \$50\.00/u);
  await context.close();
});
