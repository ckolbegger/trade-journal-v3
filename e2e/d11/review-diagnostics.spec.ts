// B11.3 Each diagnostic line (W171, W160, W158, W159) above the grid, with the missing cells left to type (AC-MARK-005, AC-UI-002).
import type { Page } from '@playwright/test';
import { answerSlipQuestions, expectMarksSaved, marksStepOf } from '../d4/support.ts';
import { CONNECTED, expect, forBothWidths, launchD11, OPTION_CONNECTED, OPTION_SYMBOL, openApp, openReview, setCloses, TUESDAY_1640 } from './support.ts';
import type { Emulator } from '../../tests/support/marketdata-emulator/server.ts';

const CANDLES = '/v1/stocks/candles/';
const ALL = ["The pricing provider refused the API key. Check it on Price data.", "The pricing provider's daily limit is used up. Type the Marks.", "Couldn't reach the pricing provider. Type the Marks.", "Some Marks aren't published yet. Type them, or reopen later."];

function scriptStocks(emulator: Emulator): void {
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });
}

// Exactly this one diagnostic line is above the grid, and none of the others.
async function expectOnlyLine(page: Page, line: string): Promise<void> {
  const step = marksStepOf(page);
  await expect(step.getByText(line, { exact: true })).toBeVisible();
  for (const other of ALL.filter((words) => words !== line)) await expect(page.getByText(other, { exact: true })).toHaveCount(0);
  // Above the grid: the line comes before the table in the step.
  const order = await step.evaluate((node, words) => {
    const text = [...node.querySelectorAll('p')].find((p) => p.textContent === words);
    const table = node.querySelector('table');
    return !!text && !!table && !!(text.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, line);
  expect(order, 'the diagnostic is above the grid').toBe(true);
}

// The grid is open with the missing Marks empty to type; typing them and saving completes the step.
async function typeTheMissingMarks(page: Page, marks: Readonly<Record<string, string>>): Promise<void> {
  const step = marksStepOf(page);
  for (const name of Object.keys(marks)) {
    const cell = step.getByRole('textbox', { name, exact: true });
    await expect(cell, `${name} is empty to type`).toHaveValue('');
    await expect(cell).toBeEnabled();
  }
  for (const [name, price] of Object.entries(marks)) await step.getByRole('textbox', { name, exact: true }).fill(price);
  await answerSlipQuestions(page);
  await step.getByRole('button', { name: /^Save Marks/ }).click();
  await expectMarksSaved(page);
}

const STOCK_MARKS = { 'ABC Mark, Tue Oct 13': '29.50', 'DEF Mark, Tue Oct 13': '41.50' } as const;
// A refused key and a used-up limit stop the recovery, so both cells are left; a dropped connection fails one request, and the other Instrument is fetched.
const ONLY_ABC = { 'ABC Mark, Tue Oct 13': '29.50' } as const;

for (const [name, line, missing, script] of [
  ['the key was refused', ALL[0]!, STOCK_MARKS, (e: Emulator) => { e.state.failPath(CANDLES, 401); }],
  ['the daily limit is used up', ALL[1]!, STOCK_MARKS, (e: Emulator) => { e.state.failPath(CANDLES, 429); }],
  ['the provider cannot be reached', ALL[2]!, ONLY_ABC, (e: Emulator) => {
    // Chromium repeats a GET once when the connection is dropped, so the connection is dropped twice.
    e.state.failPath(CANDLES + 'D/ABC/', 'drop');
    e.state.failPath(CANDLES + 'D/ABC/', 'drop');
  }],
] as const) {
  forBothWidths(`should say ${name} above the grid and leave the Marks to type`, async (width, { copySetup, profile, emulator }) => {
    await copySetup(CONNECTED);
    scriptStocks(emulator);
    script(emulator);
    const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
    const page = await openApp(context);
    await openReview(page);
    await expect(page.getByRole('heading', { name: 'Marks for Tue Oct 13', level: 2 })).toBeVisible();
    await expectOnlyLine(page, line);
    await expect(page.getByText('All Marks fetched.', { exact: true })).toHaveCount(0);
    if (missing === ONLY_ABC) await expect(marksStepOf(page).getByRole('textbox', { name: 'DEF Mark, Tue Oct 13', exact: true })).toHaveValue('41.50');
    await typeTheMissingMarks(page, missing);
    await context.close();
  });
}

forBothWidths('should open Price data from the Price data link in the refused-key line, asking first while a typed Mark is unsaved', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  scriptStocks(emulator);
  emulator.state.failPath(CANDLES, 401);
  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(context);
  await openReview(page);
  const step = marksStepOf(page);
  await expect(step.getByText(ALL[0]!, { exact: true })).toBeVisible();
  const link = step.getByRole('link', { name: 'Price data', exact: true });
  await expect(link).toBeVisible();

  // A typed Mark that is not saved: leaving asks first, and staying keeps the Review and the typed price.
  const cell = step.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true });
  await cell.fill('29.50');
  const asked: string[] = [];
  page.once('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await link.click();
  await expect.poll(() => asked).toEqual(['Leave without saving?']);
  await expect(cell).toHaveValue('29.50');
  await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toHaveCount(0);

  // Leaving anyway opens Price data.
  page.once('dialog', (dialog) => void dialog.accept());
  await link.click();
  await expect(page.getByRole('heading', { name: 'Price data', level: 1 })).toBeVisible();
  await context.close();
});

forBothWidths('should say some Marks are not published yet for an option quote stamped before the close, and leave that cell to type', async (width, { copySetup, profile, emulator }) => {
  await copySetup(OPTION_CONNECTED);
  // Mon Oct 12 is stamped after its close (16:00 EDT = 20:00Z); Tue Oct 13 only at 15:00 EDT, before its close.
  emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-12', { bid: '2.00', ask: '2.20', last: '2.10', updated: Date.parse('2026-10-12T20:00:00Z') / 1000 });
  emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-13', { bid: '1.00', ask: '1.20', last: '1.10', updated: Date.parse('2026-10-13T19:00:00Z') / 1000 });
  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(context);
  await openReview(page);
  await expect(page.getByRole('heading', { name: 'Marks for Tue Oct 13', level: 2 })).toBeVisible();
  await expectOnlyLine(page, ALL[3]!);
  await expect(marksStepOf(page).getByRole('button', { name: 'XYZ Nov 20 $55 Call Mark, Mon Oct 12', exact: true })).toHaveText('$2.10');
  await typeTheMissingMarks(page, { 'XYZ Nov 20 $55 Call Mark, Tue Oct 13': '1.10' });
  await context.close();
});
