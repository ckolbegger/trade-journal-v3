import { expect, type Locator, type Page } from '@playwright/test';

export async function initWorkspaceWithMarginAccount(page: Page, fixedIso: string): Promise<Locator> {
  await page.clock.setFixedTime(new Date(fixedIso));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Initialize Local Workspace' })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel('IANA Time Zone').fill('America/New_York');
  await page.getByRole('button', { name: 'Initialize Workspace' }).click();

  await page.getByLabel('Institution name').fill('Fidelity');
  await page.getByRole('button', { name: 'Add Institution' }).click();
  await page.getByLabel('Add account under Fidelity').fill('Margin');
  await page.getByRole('button', { name: 'Add Account' }).click();
  return page.getByRole('navigation', { name: 'Workspace sections' });
}

/** Creates a plan and optionally records the opening execution (`openNow` defaults to `true`). */
export async function createAndOpenTrade(
  page: Page,
  nav: Locator,
  params: {
    readonly symbol: string;
    readonly shares: string;
    readonly entry: string;
    readonly stop: string;
    readonly target: string;
    readonly why: string;
    readonly invalidation: string;
    readonly openNow?: boolean;
  },
): Promise<void> {
  await nav.getByRole('button', { name: 'New Plan' }).click();
  await page.getByLabel('Strategy').selectOption({ label: 'Long Stock' });
  await page.getByLabel('Symbol').fill(params.symbol);
  await page.getByLabel('Shares').fill(params.shares);
  await page.getByLabel('Intended Entry ($)').fill(params.entry);
  await page.getByLabel('Stop Price ($)').fill(params.stop);
  await page.getByLabel('Target Price ($)').fill(params.target);
  await page.getByLabel(/Why this trade, why now/).fill(params.why);
  await page.getByLabel(/What would invalidate/).fill(params.invalidation);
  await page.getByRole('button', { name: 'Confirm Plan' }).click();

  if (params.openNow === false) return;

  await page.getByRole('button', { name: 'Record entry' }).click();
  const entryPanel = page.getByRole('region', { name: /Record Opening Entry/ });
  await entryPanel.getByLabel(/^Shares/).fill(params.shares);
  await entryPanel.getByLabel('Fill Price ($)').fill(params.entry);
  await entryPanel.getByLabel('Fee ($)').fill('0.00');
  await entryPanel.getByLabel('Complete now').check();
  await entryPanel.getByLabel('Decision mode').selectOption('As Planned');
  await entryPanel.getByLabel('Primary emotion').selectOption('Calm');
  await entryPanel.getByLabel(/Decision confidence/).selectOption('4');
  await entryPanel.getByRole('button', { name: 'Save Opening Entry' }).click();
  await expect(entryPanel).toBeHidden();
  const stateRail = page.getByLabel('Trade state of play');
  await expect(
    stateRail.getByText(`${params.shares} of ${params.shares} shares open`, { exact: true }),
  ).toBeVisible();
}

export async function closeOpenTradeFromCockpit(
  page: Page,
  params: {
    readonly symbol: string;
    readonly shares: string;
    readonly fillPrice: string;
    readonly closeReasonLabel: string;
  },
): Promise<void> {
  await page.getByRole('button', { name: 'Record exit' }).click();
  const exitPanel = page.getByRole('region', {
    name: new RegExp(`Record Exit — ${params.symbol}`),
  });
  await exitPanel.getByLabel('Shares to Sell').fill(params.shares);
  await exitPanel.getByLabel('Fill Price ($)').fill(params.fillPrice);
  await exitPanel.getByLabel('Fee ($)').fill('0.00');
  await exitPanel.getByLabel('Close Reason (required)').selectOption({
    label: params.closeReasonLabel,
  });
  await exitPanel.getByLabel('Complete now').check();
  await exitPanel.getByLabel('Decision mode').selectOption('As Planned');
  await exitPanel.getByLabel('Primary emotion').selectOption('Calm');
  await exitPanel.getByLabel(/Decision confidence/).selectOption('4');
  await exitPanel.getByRole('button', { name: 'Save & Close Trade' }).click();
  await expect(exitPanel).toBeHidden();
  const stateRail = page.getByLabel('Trade state of play');
  await expect(
    stateRail.getByText(`0 of ${params.shares} shares open`, { exact: true }),
  ).toBeVisible();
}

export function attachRuntimeErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}
