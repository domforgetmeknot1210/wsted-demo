// What happens when something goes wrong, or is not the usual case.
import { expect, test } from '@playwright/test';
import { admin, agreeToTerms, CORNER, figure, onScreen, resident, stubMap } from './browser';

test.beforeEach(({ context }) => stubMap(context));

test('nothing opens before the terms are agreed to, and a phone is asked once', async ({ page }) => {
  await page.goto('/r/reports');
  await expect(page.getByRole('heading', { name: 'My spots' })).toHaveCount(0);
  await agreeToTerms(page);
  await expect(page.getByRole('heading', { name: 'My spots' })).toBeVisible(); // the page they came for
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My spots' })).toBeVisible();
});

test('location refused: a tap on the map places the pin', async ({ page }) => {
  await page.goto('/r');
  await agreeToTerms(page);
  await resident.takePhoto(page, 'Log waste');
  await expect(onScreen(page, 'Location is off')).toBeVisible();
  await resident.send(page);
  await expect(onScreen(page, /We need a location/)).toBeVisible();
  await page.getByRole('region', { name: 'Map. Tap where the waste is to drop a pin.' }).click();
  await expect(onScreen(page, 'Pin placed')).toBeVisible();
  await resident.send(page);
  await expect(page.getByRole('heading', { name: 'Spot logged' })).toBeVisible();
});

test('a test and a rejected report never count', async ({ context, page }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(CORNER);
  await page.goto('/r');
  await agreeToTerms(page);
  await resident.takePhoto(page, 'Log waste');
  await resident.placeFound(page);
  await resident.send(page);
  await context.setGeolocation({ ...CORNER, latitude: CORNER.latitude - 0.001 });
  await resident.takePhoto(page, 'Log another');
  await resident.placeFound(page);
  await resident.send(page);
  await resident.backToMap(page);
  await expect(resident.waste(page)).toContainText('2 spots');
  await admin.open(page);
  await expect(admin.spots(page)).toHaveCount(1); // one at a time
  const left = async () => Number((await admin.tab(page, 'To check').textContent())!.match(/\d+/)![0]);
  const before = await left();
  await admin.press(page, 'Mark as test');
  await expect.poll(left).toBe(before - 1);
  await expect(admin.spots(page)).toHaveCount(1);
  await admin.press(page, 'Reject');
  await expect(admin.spots(page)).toHaveCount(0);
  await admin.goTo(page, 'Live log');
  await expect(figure(page, 'Real reports · 24 h')).toHaveText('0');
  await admin.goTo(page, 'Heat maps');
  await expect(onScreen(page, 'No cells in this period')).toBeVisible();
  await admin.backToMap(page);
  await expect(resident.waste(page)).toContainText('No spots');
});

test('Admin: a failed load says so and recovers', async ({ page }) => {
  await page.goto('/r');
  await agreeToTerms(page);
  await admin.open(page);
  await expect(admin.tab(page, 'To check')).toHaveText(/\d$/);
  await page.addInitScript(() => {
    const real = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...a) { if ((window as { broken?: boolean }).broken !== false && this.name === 'zones') throw new Error('offline'); return real.apply(this, a); };
  });
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'The data didn’t load.' })).toBeVisible();
  await page.evaluate(() => { (window as { broken?: boolean }).broken = false; });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(admin.tab(page, 'To check')).toHaveText(/\d$/);
});

test('the parked crew screens stay closed', async ({ page }) => {
  for (const url of ['/crew', '/admin/report', '/op', '/admin/crew', '/admin/moderation', '/admin/dropoffs']) {
    await page.goto(url);
    await expect(page.getByText(/Your queue|Williamsburg, live|Moderation|Your code|Building report/)).toHaveCount(0);
  }
});

test('the photo check’s try-out pages are not in the normal app', async ({ page }) => {
  await page.goto('/admin/chalk');
  await page.getByRole('button', { name: 'Open admin' }).click();
  await expect(page.getByText('This page could not be found.')).toBeVisible();
  await page.goto('/r'); await agreeToTerms(page); await admin.open(page);
  await admin.more(page);
  await expect(page.getByRole('link', { name: 'Training photos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crew photos' })).toHaveCount(0);
});
