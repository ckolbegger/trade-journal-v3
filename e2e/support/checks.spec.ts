// Self-test of the shared checks in checks.ts, against static pages built with `setContent`, so no app server is needed.
import { expect, test } from '@playwright/test';
import { brokenSignedFigures, expectFocusOnNamed, expectSignedFiguresWhole } from './checks.ts';

test.describe('Shared checks', () => {
  test('should find a signed figure broken across lines and pass one kept whole', async ({ page }) => {
    await page.setContent(`<p id="narrow" style="width: 3ch; word-break: break-all; font-size: 16px">then: −$2,016.00</p>
      <p id="whole" style="white-space: nowrap; font-size: 16px">then: −$2,016.00 and +$40.00</p>`);
    expect(await brokenSignedFigures(page.locator('#narrow'))).toEqual(['−$2,016.00']);
    expect(await brokenSignedFigures(page.locator('#whole'))).toEqual([]);
    await expectSignedFiguresWhole(page.locator('#whole'), 'whole');
    await expect(expectSignedFiguresWhole(page.locator('#narrow'), 'narrow')).rejects.toThrow('narrow: signed figures broken across lines');
  });

  test('should pass focus on a named element and fail focus on the page or on an element with no name', async ({ page }) => {
    await page.setContent('<button id="named">Save Marks</button><div id="unnamed" tabindex="-1"></div>');
    await page.locator('#named').focus();
    await expectFocusOnNamed(page, 'named');
    await page.locator('#named').evaluate((el) => el.remove());
    await expect(expectFocusOnNamed(page, 'removed')).rejects.toThrow('removed: focus fell to the page');
    await page.locator('#unnamed').focus();
    await expect(expectFocusOnNamed(page, 'unnamed')).rejects.toThrow('unnamed: the focused element has no name');
  });
});
