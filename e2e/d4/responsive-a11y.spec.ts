import type { Locator, Page } from '@playwright/test';
import {
  expectMark, marksPanelOf, markInputOf, marksStepOf, acknowledgeMark, actionFormOf, cardHeader, cardList, completion, createTradeAt, createTrades, detail, enterMark, expect, expectAccessible, firstPage, FOUR_TRADES, holdTradesStore, launchAt, MONDAY_1700, onboardedAt, onboardedPage,
  openDrawer, openReview, panelHeader, openTradeFromOpenList, reachCard, LAUNCH, recordEntry, releaseTradesStore, reloadReview, saveAction, setClock, status, tabTo, test, tradeCard, TUESDAY_NOON, writeIntegrityFixture,
} from './support.ts';

// Walks focus with Tab: see the fullChromium option (e2e/d1/support.ts).
test.use({ fullChromium: true });

const DATE = 'Mon Oct 12';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const XYZ = FOUR_TRADES[0]!.plan;
const JKL = FOUR_TRADES[3]!.plan;

const openList = (page: Page) => page.getByRole('table', { name: 'Open Trades' });
async function toOpenList(page: Page): Promise<void> {
  await nav(page).getByRole('link', { name: 'Trades' }).click();
  await expect(openList(page)).toBeVisible();
}
async function openDetail(page: Page, symbol: string): Promise<void> {
  await toOpenList(page);
  await openTradeFromOpenList(page, symbol);
}

// Presses Shift+Tab until the target has focus, checking that every focused element shows a focus ring.
async function shiftTabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 120; presses++) {
    await page.keyboard.press('Shift+Tab');
    const focus = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      const style = element ? getComputedStyle(element) : undefined;
      return { visible: !!style && style.outlineStyle !== 'none' && style.outlineWidth !== '0px', tag: `${element?.tagName} ${element?.textContent?.slice(0, 30)}` };
    });
    if (focus.tag.startsWith('BODY')) continue;
    expect(focus.visible, `focus ring on ${focus.tag}`).toBe(true);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('target never received focus');
}

test.describe('B4.13 Responsive and accessible', () => {
  test('should keep a half-filled Action form through 390 px and back, switching layout at 960 px', async ({ profile }) => {
    const { context, page } = await onboardedAt(profile, MONDAY_1700);
    await createTrades(page, [FOUR_TRADES[0]!]);
    await openReview(page);
    await enterMark(page, 'XYZ', DATE, '52.00');
    await reachCard(page, 'XYZ');
    await (await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Adjust', exact: true }).check();
    await (await actionFormOf(page, 'XYZ')).getByLabel(/^Why\?/).fill('Move the Stop to break even.');
    await expect(nav(page)).toHaveAttribute('data-placement', 'sidebar');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(nav(page)).toHaveAttribute('data-placement', 'bottom');
    await page.setViewportSize({ width: 959, height: 844 });
    await expect(nav(page)).toHaveAttribute('data-placement', 'bottom');
    await page.setViewportSize({ width: 960, height: 844 });
    await expect(nav(page)).toHaveAttribute('data-placement', 'sidebar');
    await page.setViewportSize({ width: 1280, height: 900 });

    await expect((await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Adjust', exact: true })).toBeChecked();
    await expect((await actionFormOf(page, 'XYZ')).getByLabel(/^Why\?/)).toHaveValue('Move the Stop to break even.');
    await expect(completion(page)).toHaveText('Incomplete');
    await context.close();
  });

  test('should lay the Action choices out as compact chips, each radio inside its label, at 375 and 320 px', async ({ profile }) => {
    const { context, page } = await onboardedAt(profile, MONDAY_1700);
    await createTrades(page, [FOUR_TRADES[0]!]);
    await openReview(page);
    await enterMark(page, 'XYZ', DATE, '52.00');
    await reachCard(page, 'XYZ');
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const choice of ['Hold', 'Exit', 'Roll', 'Adjust']) {
        const radio = (await actionFormOf(page, 'XYZ')).getByRole('radio', { name: choice, exact: true });
        const label = (await actionFormOf(page, 'XYZ')).locator('label', { hasText: new RegExp(`^${choice}$`) });
        // Both boxes are re-read together until the layout has settled at the new width.
        await expect(async () => {
          const [r, l] = [await radio.boundingBox(), await label.boundingBox()];
          expect(r && l, `${choice} boxes at ${width}`).toBeTruthy();
          expect(r!.width, `${choice} radio width at ${width}`).toBeLessThanOrEqual(120);
          // The chip contains the radio and its text: one box, on one line.
          expect(r!.x >= l!.x - 1 && r!.x + r!.width <= l!.x + l!.width + 1 && r!.y >= l!.y - 1 && r!.y + r!.height <= l!.y + l!.height + 1, `${choice} radio inside its chip at ${width}`).toBe(true);
          expect(l!.width, `${choice} chip width at ${width}`).toBeLessThanOrEqual(200);
          expect(l!.height, `${choice} chip height at ${width}`).toBeLessThanOrEqual(60);
        }).toPass({ timeout: 5000 });
      }
      await (await actionFormOf(page, 'XYZ')).getByRole('group', { name: 'Action' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/critic-d04-1/b2-${width}-actionform.png` });
    }
    // Arrow keys move within the group.
    await (await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Hold', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect((await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Exit', exact: true })).toBeChecked();
    await expectAccessible(page, 'Action form chips');
    await context.close();
  });

  test('should list the Trades in one column at 375 wide, with the same links', async ({ profile }) => {
    const { context, page } = await onboardedAt(profile, MONDAY_1700);
    await createTrades(page);
    await openReview(page);
    const lines = status(page).getByRole('list', { name: 'Trade lines' }).getByRole('listitem');
    const hrefs = () => lines.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    const wide = await hrefs();
    expect(wide).toHaveLength(4);

    await page.setViewportSize({ width: 375, height: 800 });
    await expect(async () => {
      expect(await hrefs()).toEqual(wide);
      const boxes = await lines.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
      // One column: every line starts at the same left edge, inside the viewport, each below the one before it.
      expect(new Set(boxes.map((box) => Math.round(box.x))).size, 'one left edge').toBe(1);
      for (const [index, box] of boxes.entries()) {
        expect(box.x + box.width, `line ${index + 1} inside the viewport`).toBeLessThanOrEqual(375);
        if (index > 0) expect(box.y, `line ${index + 1} below line ${index}`).toBeGreaterThanOrEqual(boxes[index - 1]!.y + boxes[index - 1]!.height - 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll').toBeLessThanOrEqual(375);
    }).toPass({ timeout: 5000 });
    await context.close();
  });

  test('should show a disabled Action chip as disabled with a not-allowed cursor and reduced opacity', async ({ profile }) => {
    const { context, page } = await onboardedAt(profile, MONDAY_1700);
    await createTrades(page, [FOUR_TRADES[0]!]);
    await openReview(page);
    await enterMark(page, 'XYZ', DATE, '52.00');
    await reachCard(page, 'XYZ');
    const chipStyle = async (choice: string) => (await actionFormOf(page, 'XYZ')).locator('label.chip', { hasText: new RegExp(`^${choice}$`) })
      .evaluate((el) => ({ cursor: getComputedStyle(el).cursor, opacity: Number(getComputedStyle(el).opacity) }));
    expect((await chipStyle('Exit')).cursor).toBe('pointer');
    // The form disables its radios while saving or read only; disable one directly so the computed style is real.
    await (await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Exit', exact: true }).evaluate((el) => { (el as HTMLInputElement).disabled = true; });
    const disabled = await chipStyle('Exit');
    expect(disabled.cursor).toBe('not-allowed');
    expect(disabled.opacity).toBeLessThan(1);
    expect((await chipStyle('Hold')).cursor).toBe('pointer');
    await context.close();
  });

  test('should report no WCAG 2.1 AA violations on the Review, the Action form, the Open list, and Detail in every evaluation state, with each state distinguishable by its words', async ({ profile }) => {
    test.setTimeout(240_000);
    const { context, page } = await onboardedAt(profile, MONDAY_1700);

    // Review Empty.
    await nav(page).getByRole('link', { name: 'Review' }).click();
    await expect(page.getByText("No Trades were open at this session's close")).toBeVisible(LAUNCH);
    await expectAccessible(page, 'Review Empty');

    // Review Incomplete: the Marks family with Missing rows, one Trade opened Thursday so earlier sessions are listed.
    await createTrades(page, [FOUR_TRADES[0]!, FOUR_TRADES[1]!, FOUR_TRADES[2]!]);
    await createTradeAt(page, JKL, '2026-10-08T09:30', [['100', '20.00', '2026-10-08T10:00']]);
    await openReview(page);
    await expect(completion(page)).toHaveText('Incomplete');
    await expectAccessible(page, 'Review Incomplete, Marks family with Missing rows and earlier sessions');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Review Incomplete, narrow');
    await page.setViewportSize({ width: 1280, height: 900 });
    await reachCard(page, 'XYZ');
    await (await markInputOf(page, 'XYZ', DATE)).fill('1');
    await expectAccessible(page, 'Mark entry form');
    await (await marksPanelOf(page, 'XYZ')).getByRole('button', { name: 'Discard' }).click();

    await enterMark(page, 'XYZ', DATE, '52.00');
    await enterMark(page, 'ABC', DATE, '27.50');
    await acknowledgeMark(page, 'DEF', DATE, 'No quote available.');
    await enterMark(page, 'JKL', 'Fri Oct 9', '20.80');
    await reachCard(page, 'ABC');
    // A Mark saved in this Review is fixed in its cell: the fix typed there, then taken back.
    await (await markInputOf(page, 'ABC', DATE)).fill('27.60');
    await expectAccessible(page, 'Mark fixed in place');
    await (await marksPanelOf(page, 'ABC')).getByRole('button', { name: 'Discard' }).click();
    // The words that tell the Marks apart without colour, each in its own card.
    await reachCard(page, 'XYZ');
    await expectMark(page, 'XYZ', DATE, 'Manual');
    await reachCard(page, 'DEF');
    await expectMark(page, 'DEF', DATE, 'Acknowledged Unavailable');
    await reachCard(page, 'JKL');
    await expectMark(page, 'JKL', DATE, 'Missing');
    await expectAccessible(page, 'Review Marks family: Manual, Acknowledged Unavailable, Missing');

    // The Open list at Monday 17:00: Available, Unavailable (acknowledged), and Missing rows.
    await toOpenList(page);
    const rows = openList(page);
    await expect(rows.getByRole('row', { name: /XYZ/ })).not.toContainText('Mark missing');
    await expect(rows.getByRole('row', { name: /JKL/ })).toContainText('Mark missing');
    await expect(rows.getByRole('row', { name: /DEF/ })).toContainText('Acknowledged');
    await expectAccessible(page, 'Open list with Available, Unavailable, and Missing rows');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Open list narrow');
    await page.setViewportSize({ width: 1280, height: 900 });

    // Detail in each evaluation state.
    await openTradeFromOpenList(page, 'ABC');
    await openDrawer(page, 'Today');
    await expect(detail.marksCell(page, 'ABC Mark', 'Today')).toHaveText('$27.50');
    // (Max reward sits beneath the Conditions table in Plan and Risk, T8R.10.)
    await openDrawer(page, 'Plan and Risk');
    await expect(detail.riskFigure(page, 'Max reward')).toHaveText('Unbounded above');
    await openDrawer(page, 'Today');
    await expectAccessible(page, 'Detail Available (Stop Breached, Unbounded)');
    await openDetail(page, 'DEF');
    await openDrawer(page, 'Today');
    await expect(detail.marksNotes(page)).toContainText('Mark acknowledged unavailable for DEF on Mon Oct 12: your acknowledgment, not a price');
    await expectAccessible(page, 'Detail Acknowledged Unavailable');
    await openDetail(page, 'JKL');
    await openDrawer(page, 'Today');
    await expect(page.locator('.trade-detail #drawer-panel-today a', { hasText: 'Mark missing for' })).toHaveCount(0);
    await expect(detail.marksNotes(page)).toContainText('Stale context: $20.80 from Fri Oct 9 close (stale, not used in any current figure)');
    await expectAccessible(page, 'Detail Missing with Stale context');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Detail Missing with Stale context, narrow');
    await page.setViewportSize({ width: 1280, height: 900 });

    // The Review's Trades family and the Action form, half-filled and narrow.
    await openReview(page);
    await expectAccessible(page, 'Review Trades family');
    await reachCard(page, 'XYZ');
    await expect(await actionFormOf(page, 'XYZ')).toBeVisible();
    await expectAccessible(page, 'Action form');
    await (await actionFormOf(page, 'XYZ')).getByRole('radio', { name: 'Exit', exact: true }).check();
    await (await actionFormOf(page, 'XYZ')).getByRole('button', { name: 'Save' }).click();
    await expect((await actionFormOf(page, 'XYZ')).getByText('Say why.')).toBeVisible();
    await expectAccessible(page, 'Action form with an Intent error');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Action form with an Intent error, narrow');
    await page.setViewportSize({ width: 1280, height: 900 });
    await saveAction(page, 'Hold', 'Holding as planned.', 'XYZ');
    await expectAccessible(page, 'Review Trades family with a saved Action');
    // An Action waits for its Trade's Review Date Mark (A304), so JKL's Hold follows its Mark and JKL's Mark stays missing until then.
    for (const symbol of ['ABC', 'DEF']) {
      await reachCard(page, symbol);
      await saveAction(page, 'Hold', 'Holding as planned.', symbol);
    }
    await expect(completion(page)).toHaveText('Incomplete');
    await expectAccessible(page, 'Review Incomplete with the other Actions saved and a Mark missing');
    await enterMark(page, 'JKL', DATE, '21.00');
    await reachCard(page, 'JKL');
    await saveAction(page, 'Hold', 'Holding as planned.', 'JKL');
    await reloadReview(page);
    await expect(completion(page)).toHaveText('Complete with Unavailable Marks');
    await expectAccessible(page, 'Review Complete with Unavailable Marks');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Review Complete with Unavailable Marks, narrow');
    await page.setViewportSize({ width: 1280, height: 900 });

    // Tuesday noon: 40 more shares at 10:00 make XYZ's current figures Awaiting the next close.
    await setClock(context, page, TUESDAY_NOON);
    await openTradeFromOpenList(page, 'XYZ');
    await recordEntry(page, [{ quantity: '40', price: '50.30', fee: '1.00', time: '2026-10-13T10:00' }]);
    await page.getByRole('link', { name: 'Back to the Trade' }).click();
    await openDrawer(page, 'Position');
    await expect(detail.positionOpenPnlFigure(page)).toHaveText('Awaiting the Tue Oct 13 close');
    await openDrawer(page, 'Today');
    await expect(detail.todayCard(page, 'At the Mon Oct 12 Marks')).toHaveCount(0);
    await expect(detail.todayCard(page, 'At entry')).toHaveCount(0);
    await expectAccessible(page, 'Detail AwaitingClose');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, 'Detail AwaitingClose, narrow');
    await page.setViewportSize({ width: 1280, height: 900 });
    await toOpenList(page);
    await expect(openList(page).getByRole('row', { name: /XYZ/ })).toContainText('Awaiting the Tue Oct 13 close');
    await expectAccessible(page, 'Open list with an AwaitingClose row');

    // Review Loading: the trades store is held behind a read-only transaction, so the read waits.
    await holdTradesStore(page);
    await nav(page).getByRole('link', { name: 'Review' }).click();
    await expect(page.getByRole('status')).toHaveText('Loading the Review…');
    await expectAccessible(page, 'Review Loading');
    await expect(page.getByRole('status')).toHaveText('Loading the Review…');
    await releaseTradesStore(page);
    await expect(status(page)).toBeVisible(LAUNCH);
    await context.close();

    // Review Error: a Position Change naming an Execution that does not exist, written before launch.
    await writeIntegrityFixture(profile.dir, { kind: 'MissingMember', underlying: XYZ.symbol });
    const failing = await launchAt(profile, TUESDAY_NOON);
    const errorPage = await firstPage(failing);
    await errorPage.goto('/');
    await nav(errorPage).getByRole('link', { name: 'Review' }).click();
    await expect(errorPage.getByText('We couldn’t load the Review. Nothing was changed.')).toBeVisible(LAUNCH);
    await expectAccessible(errorPage, 'Review Error');
    await failing.close();
  });

  test('should complete a Review using the keyboard only, with visible focus throughout', async ({ profile }) => {
    const context = await launchAt(profile, MONDAY_1700);
    const page = await onboardedPage(context);
    await createTrades(page, [FOUR_TRADES[0]!]);
    await page.goto('/');
    await expect(openList(page)).toBeVisible(LAUNCH);

    await tabTo(page, nav(page).getByRole('link', { name: 'Review' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Review', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'The day' })).toBeVisible();
    // Keyboard and focus steps assert navigation itself (section 6.4, rule 4): raw locators, no reaches.
    const xyz = tradeCard(page, 'XYZ');
    const step = marksStepOf(page);
    const price = step.getByRole('textbox', { name: `XYZ Mark, ${DATE}`, exact: true });
    const actionForm = xyz.getByRole('form', { name: 'Action' });
    await tabTo(page, price);
    await page.keyboard.type('52.00');
    // Enter in the last price moves on to Save Marks (A153).
    await page.keyboard.press('Enter');
    await expect(step.getByRole('button', { name: /^Save Marks/ })).toBeFocused();
    await page.keyboard.press('Enter');
    // The only Mark is in, so the grid folds to its line and the first Trade's header takes the focus (T95.14).
    const edit = step.getByRole('button', { name: 'Edit', exact: true });
    await expect(edit).toBeVisible();
    await expect(cardHeader(page, 'XYZ')).toBeFocused();
    // Shift+Tab goes back to Edit, and Enter opens the grid on the saved Mark, held in place.
    await shiftTabTo(page, edit);
    await page.keyboard.press('Enter');
    await expect(price).toBeFocused();
    await expect(price).toHaveValue('52.00');
    // The card is open on its Action panel from the start.
    await expect(panelHeader(page, 'XYZ', 'Action')).toHaveAttribute('aria-expanded', 'true');
    // The card is open from the start; Shift+Tab from the end of the card walks back to its header with a focus ring.
    await expect(cardList(page)).toBeVisible();
    // The Review is read again after the Mark; Save waits for it.
    await expect(actionForm.getByRole('button', { name: 'Save' })).toBeEnabled();
    await tabTo(page, actionForm.getByRole('button', { name: 'Save' }));
    await shiftTabTo(page, cardHeader(page, 'XYZ'));
    // Hold is preselected: Save alone records the Action.
    await expect(page.getByRole('radio', { name: 'Hold', exact: true })).toBeChecked();
    await tabTo(page, actionForm.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');
    await expect(completion(page)).toHaveText('Complete');
    await expectAccessible(page, 'Review Complete');
    await context.close();
  });
});
