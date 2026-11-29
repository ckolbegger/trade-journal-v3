// B11.6 The stopped application reopens offline with a provider configured; the Review opens with W158 and every Manual path works (AC-DEL-001, AC-UI-002).
import { actionEntriesOf, dayLine, expectMarksSaved, marksStepOf, observationsOf, probe, saveAction, status, workspaceOf, answerSlipQuestions } from '../d4/support.ts';
import { CONNECTED, expect, firstPage, forBothWidths, launchD11, openReview, TUESDAY_1640 } from './support.ts';

const UNREACHABLE = "Couldn't reach the pricing provider. Type the Marks.";

forBothWidths('should reopen offline with a provider configured, say it cannot be reached, and save the Marks and an Action by hand across another offline restart', async (width, { copySetup, profile, emulator, server }) => {
  await copySetup(CONNECTED);
  // No network: offline emulation, and no server for the origin at all.
  await server.close();

  const offline = await launchD11(profile, emulator, TUESDAY_1640, { offline: true, width });
  const page = await firstPage(offline);
  await page.goto('/');
  await openReview(page);
  await expect(page.getByRole('region', { name: /Read only/ }), 'the Workspace is writable offline').toHaveCount(0);
  // The provider is configured but cannot be reached: W158 above the grid, every Mark left to type, nothing fetched.
  const step = marksStepOf(page);
  await expect(step.getByText(UNREACHABLE, { exact: true })).toBeVisible();
  await expect(step.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true })).toHaveValue('');
  await expect(step.getByRole('textbox', { name: 'DEF Mark, Tue Oct 13', exact: true })).toHaveValue('');
  // (Playwright's offline mode lets a preflight reach a loopback server, so only the request that carries the key is counted.)
  expect(emulator.calls.filter((call) => call.method === 'GET'), 'no request with the key reached the provider').toEqual([]);

  // The Manual paths: type both Marks and save, then save an Action.
  await step.getByRole('textbox', { name: 'ABC Mark, Tue Oct 13', exact: true }).fill('29.50');
  await step.getByRole('textbox', { name: 'DEF Mark, Tue Oct 13', exact: true }).fill('41.50');
  await answerSlipQuestions(page);
  await step.getByRole('button', { name: /^Save Marks/ }).click();
  await expectMarksSaved(page);
  await saveAction(page, 'Hold', undefined, 'ABC');
  await offline.close();

  // Another full stop, still offline: the Marks and the Action are where they were left.
  const again = await launchD11(profile, emulator, TUESDAY_1640, { offline: true, width });
  const reopened = await firstPage(again);
  await reopened.goto('/');
  await openReview(reopened);
  await expect(reopened.getByRole('region', { name: /Read only/ })).toHaveCount(0);
  await expect(dayLine(reopened, 'ABC'), 'the Action is on the day card').toContainText('Hold');
  await expect(status(reopened).getByText('2 Trades · 1 Action to go', { exact: true })).toBeVisible();
  const workspace = workspaceOf(await probe(reopened))!;
  const marks = observationsOf(workspace).filter((record) => record.tradingDate === '2026-10-13');
  expect(marks, 'both Marks stored').toHaveLength(2);
  const markOf = (symbol: string) => marks.find((record) => record.instrumentKey === symbol)?.marks.map((mark) => Number(mark.price));
  expect(markOf('ABC'), 'ABC Mark for 2026-10-13').toEqual([29.5]);
  expect(markOf('DEF'), 'DEF Mark for 2026-10-13').toEqual([41.5]);
  expect(JSON.stringify(marks)).not.toContain('marketdata-app');
  expect(actionEntriesOf(workspace), 'one Action stored').toHaveLength(1);
  // (Playwright's offline mode lets a preflight reach a loopback server, so only the request that carries the key is counted.)
  expect(emulator.calls.filter((call) => call.method === 'GET'), 'no request with the key reached the provider').toEqual([]);
  await again.close();
});
