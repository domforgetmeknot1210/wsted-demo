// The pilot page, for someone who was sent the link and has never opened the app.
import { expect, test } from '@playwright/test';
import { agreeToTerms, stubMap, watchHeaders } from './browser';

test('opens from a link without the terms, fits the screen and reaches the contact section', async ({ context, page }) => {
  await stubMap(context);
  const headers = await watchHeaders(context);
  for (const width of [320, 412, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/pilot');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Dog waste out front?');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole('link', { name: 'Ask about the pilot' }).click();
  await expect(page.getByRole('link', { name: 'Find us at itsthewaterboys.com' })).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Find us at itsthewaterboys.com' })).toHaveAttribute('href', 'https://itsthewaterboys.com');
  await headers.expectNothingBlocked();
});

test('still fits when text is set to twice its size', async ({ context, page }) => {
  await stubMap(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pilot');
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const name of ['Ask about the pilot', 'Find us at itsthewaterboys.com']) {
    expect(await page.getByRole('link', { name }).evaluate((a) => a.scrollHeight <= a.clientHeight + 1 && a.scrollWidth <= a.clientWidth + 1)).toBe(true);
  }
});

test('opens from About and goes back', async ({ context, page }) => {
  await stubMap(context);
  await page.goto('/r/about');
  await agreeToTerms(page);
  await page.getByRole('link', { name: 'For buildings and the City' }).click();
  await expect(page.getByRole('heading', { name: /Dog waste out front/ })).toBeVisible();
  await page.getByRole('link', { name: 'Back to About' }).click();
  await expect(page.getByRole('heading', { name: 'Getting our sh*t together' })).toBeVisible();
});
