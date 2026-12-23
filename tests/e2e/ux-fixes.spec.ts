// Fixes from the December 2026 UX review: what happens when something goes wrong.
import { expect, test, type Page } from '@playwright/test';
import { stubMap, takePhoto, viewAs } from './browser';

test.beforeEach(({ context }) => stubMap(context));

async function reset(page: Page) {
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.getByRole('dialog', { name: 'Reset the demo?' }).getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByText('4 zones')).toBeVisible();
}

test('Reset demo asks first, and Cancel or Enter changes nothing', async ({ page }) => {
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Reset demo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset the demo?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Admin screens need an admin account.')).toBeVisible(); // still no data
});

test('Admin: a failed load says so and recovers, and never suggests a reset', async ({ page }) => {
  await reset(page);
  await page.addInitScript(() => {
    const real = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...a) { if ((window as { broken?: boolean }).broken !== false && this.name === 'zones') throw new Error('offline'); return real.apply(this, a); };
  });
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'The data didn’t load.' })).toBeVisible();
  await expect(page.getByText(/No demo data yet/)).toHaveCount(0);
  await page.evaluate(() => { (window as { broken?: boolean }).broken = false; });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('4 zones')).toBeVisible();
});

test('Crew: a wrong phone location is refused once, then can be overridden and is flagged', async ({ context, page }) => {
  await reset(page);
  await context.grantPermissions(['geolocation']);
  const crew = await context.newPage();
  await crew.goto('/op');
  await viewAs(crew, 'Contractor');
  await crew.locator('a[href^="/op/job/"]').first().click();
  await crew.waitForURL('**/op/job/*');
  const accept = crew.getByRole('button', { name: 'Accept' });
  const arrived = crew.getByRole('button', { name: 'Arrived' });
  await expect(accept.or(arrived)).toBeVisible();
  if (await accept.isVisible()) await accept.click();
  const [lat, lng] = (await crew.getByRole('link', { name: /Navigate in/ }).getAttribute('href'))!.match(/-?\d+\.\d+/g)!.map(Number);
  await context.setGeolocation({ latitude: lat + 0.001, longitude: lng, accuracy: 10 });
  await expect(crew.getByRole('button', { name: 'I’m here, my location is wrong' })).toHaveCount(0);
  await arrived.click();
  await expect(crew.locator('main').getByRole('alert')).toContainText(/You are \d+ m away/);
  await crew.getByRole('button', { name: 'I’m here, my location is wrong' }).click();
  await expect(crew.getByText('FLAGGED')).toBeVisible();
  await takePhoto(crew);
  await crew.getByRole('button', { name: 'Confirm cleaned' }).click();
  await expect(crew.getByRole('status').filter({ hasText: 'location flagged for an admin' })).toBeVisible();
  await page.getByRole('link', { name: 'Live log' }).click();
  await expect(page.getByText(/arrived on site, though their phone said \d+ m away/)).toBeVisible();
  await expect(page.getByText('Check location').first()).toBeVisible();
});
