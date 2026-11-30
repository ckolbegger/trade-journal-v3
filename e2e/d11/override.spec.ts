// B11.4 Typing over a fetched Mark saves an override with no reason; a later Review keeps it; Price History says so (AC-MARK-002, AC-UI-002).
import { detail, expectMarksSaved, marksStepOf, openDrawer } from '../d4/support.ts';
import { CONNECTED, expect, forBothWidths, launchD11, openApp, openReview, setCloses, TUESDAY_1640, WEDNESDAY_1000 } from './support.ts';

forBothWidths('should save a price typed over a fetched Mark as an override with no reason, keep it in a later Review and say so in Price History', async (width, { copySetup, profile, emulator }) => {
  const ids = await copySetup(CONNECTED);
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });

  // After the close the Review fetches both Marks; ABC's is typed over.
  const first = await launchD11(profile, emulator, TUESDAY_1640, { width });
  const page = await openApp(first);
  await openReview(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const step = marksStepOf(page);
  await expect(step.getByText("Your price replaces the pricing provider's for this day.", { exact: true })).toHaveCount(0);
  await step.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true }).fill('29.60');
  // W169 while editing; nothing asks for a reason or a question; only this cell is unsaved.
  await expect(step.getByText("Your price replaces the pricing provider's for this day.", { exact: true })).toBeVisible();
  await expect(step.getByRole('button', { name: 'Save Marks (1)' })).toBeEnabled();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(step.getByRole('textbox', { name: /reason|why/i })).toHaveCount(0);
  await step.getByRole('button', { name: 'Save Marks (1)' }).click();
  await expectMarksSaved(page);
  await expect(step.getByText('2 of 2 saved', { exact: false })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await first.close();

  // The next morning the provider's close for that day is different; the Review keeps the typed price and asks for nothing.
  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.90' });
  emulator.calls.length = 0;
  const later = await launchD11(profile, emulator, WEDNESDAY_1000, { width });
  const reopened = await openApp(later);
  await openReview(reopened);
  await expect(reopened.getByRole('heading', { name: 'Marks for Tue Oct 13', level: 2 })).toBeVisible();
  const grid = marksStepOf(reopened);
  await expect(grid.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true })).toHaveValue('29.60');
  await expect(grid.getByRole('textbox', { name: 'DEF Mark, Tue Oct 13', exact: true })).toHaveValue('41.50');
  expect(emulator.calls.filter((call) => call.method === 'GET'), 'no Mark that is already saved is asked for again').toEqual([]);

  // Price History names the override on that cell, in its hover text and its accessible name, and the fetched cells keep their source; a Bar session's high and low follow the source (W179).
  await reopened.goto(`/trades/${ids.ABC}`);
  await expect(detail.heading(reopened, 'ABC')).toBeVisible();
  await openDrawer(reopened, 'Price History');
  const table = reopened.locator('#drawer-panel-price-history table.price-history');
  const overridden = table.getByRole('cell', { name: '$29.60. Manual · saved 2026-10-13 16:40. H $30.50 L $28.50. Overridden', exact: true });
  await expect(overridden).toHaveCount(1);
  await expect(overridden).toHaveAttribute('title', 'Manual · saved 2026-10-13 16:40. H $30.50 L $28.50. Overridden');
  const fetched = table.getByRole('cell', { name: '$29.00. Pricing provider · close of Oct 12. H $30.00 L $28.00', exact: true });
  await expect(fetched).toHaveAttribute('title', 'Pricing provider · close of Oct 12. H $30.00 L $28.00');
  await later.close();
});
