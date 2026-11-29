// B11.5 A backup made with a key, restored: the preview's line (W168), then Price data in Needs Setup; the downloaded file holds no key (AC-BACK-001, AC-REST-001, AC-UI-002).
import { readFileSync } from 'node:fs';
import { chooseRestoreFile, declineSafetyBackup, downloadBackup, replaceEntire, restoreComplete, restoreSection, scratch, understood } from '../d8/support.ts';
import { probe } from '../d1/support.ts';
import { CONNECTED, expect, forBothWidths, KEY, launchD11, MONDAY_1700, openApp, openBackup, openPriceData } from './support.ts';

forBothWidths('should keep the key out of the backup file, say in the Restore preview that it is needed again, and show Needs Setup after the Restore', async (width, { copySetup, profile, emulator }) => {
  await copySetup(CONNECTED);
  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
  const page = await openApp(context);
  await openPriceData(page);
  await expect(page.getByText('Connected · key saved', { exact: true })).toBeVisible();

  // The backup of a Workspace with a key holds no key, in any line.
  const storedKeys = async () => ((await probe(page))['tj-credentials']?.stores['credentials'] ?? []) as { key: string }[];
  expect((await storedKeys()).map((record) => record.key === KEY), 'the key was saved before the Restore').toEqual([true]);
  await openBackup(page);
  const file = scratch('with-key.tjbackup');
  await downloadBackup(page, file);
  const saved = readFileSync(file, 'utf8');
  expect(saved.length, 'the backup file is not empty').toBeGreaterThan(100);
  expect(saved, 'the key is in the backup').not.toContain(KEY);
  expect(saved.toLowerCase(), 'a credential field is in the backup').not.toContain('apikey');

  // The preview says the key is needed again, before anything is replaced.
  await chooseRestoreFile(page, file);
  const section = restoreSection(page);
  await expect(section.getByText('Price data needs your API key again after the Restore.', { exact: true })).toBeVisible();
  await understood(page).check();
  await declineSafetyBackup(page);
  await replaceEntire(page).click();
  await expect(restoreComplete(page)).toBeVisible();

  // The stored credential is gone (read-only probe of the credentials database; the key itself is never printed).
  expect((await storedKeys()).length, 'a credential is still stored after the Restore').toBe(0);

  // After the Restore the configuration is Needs Setup: the words, the field, Save key, and the old key shown nowhere.
  await openPriceData(page);
  await expect(page.getByText('Needs your API key again', { exact: true })).toBeVisible();
  await expect(page.getByLabel('API key')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Save key', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain(KEY);

  // Typing the key again connects it; the provider was never contacted by the backup or the Restore.
  expect(emulator.calls, 'the provider was contacted').toEqual([]);
  await page.getByLabel('API key').fill(KEY);
  await page.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect(page.getByText('Connected · key saved', { exact: true })).toBeVisible();
  await context.close();
});
