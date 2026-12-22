// F1 on screen: what a visitor sees without the team passcode, and what it opens.
import { expect, test } from '@playwright/test';
import { stubMap, viewAs, watchHeaders } from '../browser';

const CODE = process.env.WSTED_E2E_PASSCODE!;
test.beforeEach(({ context }) => stubMap(context));

test('admin: hidden Reset demo, wrong passcode refused, right one opens, Lock closes it again', async ({ context, page }) => {
  const headers = await watchHeaders(context);
  await page.goto('/admin');
  await expect(page.getByText('Admin screens need an admin account.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset demo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'View as admin' }).click();
  const dialog = page.getByRole('dialog', { name: 'Team passcode' });
  await dialog.getByLabel('Passcode', { exact: true }).fill('not it');
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(dialog.getByRole('alert')).toContainText('That passcode is not right.');
  await dialog.getByLabel('Passcode', { exact: true }).fill(CODE);
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Williamsburg, live' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.getByRole('dialog', { name: 'Reset the demo?' }).getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByRole('button', { name: 'Reset demo' })).toBeEnabled();

  // Nothing on the phone holds the passcode, and page scripts cannot see the cookie.
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toMatch(new RegExp(`${CODE}|wsted_team`));

  await viewAs(page, 'Lock this phone');
  await page.waitForURL('**/r');
  await page.goto('/admin');
  await expect(page.getByText('Admin screens need an admin account.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset demo' })).toHaveCount(0);
  headers.expectNothingBlocked();
});

test('crew: the role menu asks once per phone, and another phone still has to ask', async ({ browser, page }) => {
  await page.goto('/op');
  await viewAs(page, 'Contractor');
  const dialog = page.getByRole('dialog', { name: 'Team passcode' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Your queue' })).toHaveCount(0);
  await viewAs(page, 'Contractor');
  await dialog.getByLabel('Passcode', { exact: true }).fill(CODE);
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Your queue' })).toBeVisible();
  await viewAs(page, 'Volunteer'); // no second ask
  await expect(page.getByRole('heading', { name: 'Nearby' })).toBeVisible();

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto('/op');
  await viewAs(phone, 'Volunteer');
  await expect(phone.getByRole('dialog', { name: 'Team passcode' })).toBeVisible();
  await other.close();
});

test('resident: reports without a passcode; turning on Volunteer asks for it', async ({ page }) => {
  await page.goto('/r/profile');
  await page.getByRole('switch').click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /volunteer/i }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Team passcode' });
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: 'test-results/passcode-dialog.png' });
  await dialog.getByLabel('Passcode', { exact: true }).fill(CODE);
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('switch')).toBeChecked();
});
