// F1 on screen: the shared build's admin passcode, and what a resident sees when the signal drops.
import { expect, test } from '@playwright/test';
import { admin, agreeToTerms, CORNER, resident, stubMap, watchHeaders } from '../browser';

const CODE = process.env.WSTED_E2E_PASSCODE!;
test.use({ permissions: ['geolocation'], geolocation: CORNER });
test.beforeEach(({ context }) => stubMap(context));

test('admin: a wrong passcode is refused, the right one opens, Lock closes it again', async ({ browser, context, page }) => {
  const headers = await watchHeaders(context);
  await page.goto('/admin');
  await expect(page.getByText('This side is for WSTED admins.')).toBeVisible();

  await page.goto('/r');
  await agreeToTerms(page);
  await admin.open(page);
  const dialog = page.getByRole('dialog', { name: 'Admin passcode' });
  await dialog.getByLabel('Passcode', { exact: true }).fill('not it');
  await dialog.getByRole('button', { name: 'Open admin' }).click();
  await expect(dialog.getByRole('alert')).toContainText('That passcode is not right.');
  await dialog.getByLabel('Passcode', { exact: true }).fill(CODE);
  await dialog.getByRole('button', { name: 'Open admin' }).click();
  await expect(admin.tab(page, 'To check')).toHaveText(/\d$/);

  // Nothing on the phone holds the passcode, and page scripts cannot see the cookie.
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toMatch(new RegExp(`${CODE}|wsted_team`));

  // Back on the map and in again: this phone is not asked twice. Another phone is.
  await admin.backToMap(page);
  await admin.open(page);
  await expect(admin.tab(page, 'To check')).toBeVisible();
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto('/admin');
  await phone.getByRole('button', { name: 'Open admin' }).click();
  await expect(phone.getByRole('dialog', { name: 'Admin passcode' })).toBeVisible();
  await other.close();

  await admin.more(page);
  await page.getByRole('button', { name: 'Lock this phone' }).click();
  await page.waitForURL('**/r');
  await page.goto('/admin');
  await expect(page.getByText('This side is for WSTED admins.')).toBeVisible();
  headers.expectNothingBlocked();
});

test('resident: no signal says so, keeps the photo, and Send works once it is back', async ({ page }) => {
  await page.goto('/r');
  await agreeToTerms(page);
  await resident.takePhoto(page, 'Log waste');
  await resident.placeFound(page);
  // Photo storage is off in this run, so the server's own answer to a report is made up here. The first two are lost.
  const ids: string[] = [];
  await page.route('**/api/store', async (route) => {
    const { method, args } = route.request().postDataJSON() as { method: string; args: [{ requestId: string }] };
    if (method !== 'createTag') return route.fallback();
    ids.push(args[0].requestId);
    return ids.length <= 2 ? route.abort('internetdisconnected') : route.fulfill({ json: { ok: true, result: { id: 'tag_x', status: 'open' } } });
  });
  await resident.send(page);
  await expect(page.getByText(/No connection\. Check your signal, then try again\. Your photo is still here\./)).toBeVisible();
  await expect(page.getByAltText('Preview of your photo')).toBeVisible();
  await resident.send(page);
  await expect(page.getByRole('heading', { name: 'Spot logged' })).toBeVisible();
  expect(ids).toHaveLength(3); // it tried again by itself once
  expect(new Set(ids).size).toBe(1); // and every try was the same report
});
