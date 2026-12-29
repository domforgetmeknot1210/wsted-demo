// The map without touching it: a keyboard or a screen reader reaches every spot through the list.
import { expect, test } from '@playwright/test';
import { agreeToTerms, CORNER, resident, stubMap } from './browser';

test.use({ permissions: ['geolocation'], geolocation: CORNER });

test('a keyboard finds the list of spots, picks one, and gets back to where it was', async ({ context, page }) => {
  await stubMap(context);
  await page.goto('/r');
  await expect(page).toHaveTitle('WSTED');
  await agreeToTerms(page);
  await expect(resident.waste(page)).toBeVisible();

  const open = page.getByRole('button', { name: 'Spots as a list' });
  expect((await open.boundingBox())!.width).toBeLessThan(5); // out of sight until a keyboard reaches it
  for (let i = 0; i < 5 && !(await open.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');

  const list = page.getByRole('dialog', { name: 'Spots on the map' });
  await expect(list).toBeVisible();
  // Tests and samples are off the map until an admin turns them on, so there may be nothing to pick yet.
  await expect(list).toContainText(/Nothing on the map right now|nearest first/);
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(open).toBeFocused();

  await resident.openKey(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('button', { name: 'What the marks mean' })).toBeFocused();

  await resident.takePhoto(page, 'Log waste');
  await expect(page).toHaveTitle('Log waste · WSTED');
  await resident.placeFound(page);
  await resident.send(page);
  await resident.backToMap(page);
  await expect(resident.waste(page)).toContainText('1 spot');
  await open.focus();
  await page.keyboard.press('Enter');
  await list.getByRole('button', { name: /^Waste/ }).press('Enter');
  await expect(list).toBeHidden();
  await expect(page.getByRole('heading', { name: /^Waste/ })).toBeVisible();
});
