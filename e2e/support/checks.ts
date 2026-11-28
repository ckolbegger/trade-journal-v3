// Checks shared by every screen's browser cases (D9.5 retro, Q2 option 1). Each covers a class of defect that only the
// critics found in D9.5: focus falling to the page after a press (T95.67-B5, T95.67-B6) and a signed figure parting
// from its sign at 320 wide (T95.26-B2, T95.26-B4). Self-tested in checks.spec.ts against static pages.
import { expect, type Locator, type Page } from '@playwright/test';

// After a press, focus is on one element with an accessible name, never on the page itself.
export async function expectFocusOnNamed(page: Page, where: string): Promise<void> {
  const focused = page.locator(':focus');
  await expect(focused, `${where}: focus fell to the page`).toHaveCount(1);
  await expect(focused, `${where}: the focused element has no name`).toHaveAccessibleName(/\S/);
}

// Every signed money figure in the scope ("−$2,016.00", "+$40.00") whose text runs onto a second line, as written.
export async function brokenSignedFigures(scope: Locator): Promise<string[]> {
  return scope.evaluate((box) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const m of (n as Text).data.matchAll(/[−+]\$[\d,]+(\.\d+)?/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (rects.length && Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top)) > 1.6 * parseFloat(getComputedStyle(n.parentElement!).fontSize)) out.push(m[0]);
      }
    }
    return out;
  });
}

// No signed money figure in the scope is broken across lines. Call it with the page at 320 wide.
export async function expectSignedFiguresWhole(scope: Locator, where: string): Promise<void> {
  expect(await brokenSignedFigures(scope), `${where}: signed figures broken across lines`).toEqual([]);
}
