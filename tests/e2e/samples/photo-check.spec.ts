// An admin works through the sample spots: the check suggests, the admin decides, and one spot gets a 311 draft.
import { expect, test, type Page } from '@playwright/test';
import { admin, agreeToTerms, onScreen, stubMap, watchHeaders } from '../browser';

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first().click();
const picked = (page: Page, name: string) => expect(page.getByRole('button', { name, exact: true }).filter({ visible: true })).toHaveAttribute('aria-pressed', 'true');
const left = async (page: Page) => Number((await admin.tab(page, 'To check').textContent())!.match(/\d+/)![0]);

test.beforeEach(async ({ context, page }) => {
  await stubMap(context);
  await page.goto('/r');
  await agreeToTerms(page);
  await admin.open(page);
});

test('suggests, lets the admin overrule, and drafts a 311 request', async ({ context, page }) => {
  const headers = await watchHeaders(context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const outside: string[] = [];
  context.on('request', (r) => { if (!/localhost|openfreemap|^blob:|^data:/.test(r.url())) outside.push(r.url()); });

  // The first spot: soft, on a grate. The suggestion is filled in, and the admin overrules the size.
  await expect(onScreen(page, 'Photo check: looks like waste')).toBeVisible();
  await expect(onScreen(page, /^Sample photo: Adam Kranz, iNaturalist, CC0$/)).toBeVisible();
  await picked(page, 'Medium'); await picked(page, 'Tricky');
  await press(page, 'Small'); await picked(page, 'Small'); await picked(page, 'Tricky');
  await press(page, 'Approve');
  await expect(onScreen(page, /Greenpoint, approved\. It needs more than a bag/)).toBeVisible();

  // Three more; the fourth sample keeps coming up at the same place.
  await press(page, 'Approve'); await expect(onScreen(page, /soft|mushy/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft 311' })).toHaveCount(0); // small and easy: it can wait
  await press(page, 'Approve'); await expect(onScreen(page, /two strays/)).toBeVisible();
  await press(page, 'Approve');
  await expect(onScreen(page, /North Side, approved\. 4 reports here in 14 days/)).toBeVisible();
  await press(page, 'Draft 311');

  await expect(page.getByRole('heading', { name: 'Check the details' })).toBeFocused();
  await press(page, 'Draft it'); await expect(onScreen(page, 'Say if it’s still there.')).toBeVisible();
  await press(page, 'Yes, just now');
  await expect(page.getByLabel('Address or cross streets')).toHaveValue('Wythe Ave and N 8th St');
  await press(page, 'Draft it'); await expect(onScreen(page, 'Pick the kind of place.')).toBeVisible();
  await press(page, 'Private property'); await expect(onScreen(page, 'Not one to send')).toBeVisible();
  await press(page, 'Sidewalk');
  await expect(page.getByRole('radio', { name: /Dog walkers don’t pick up here/ })).toBeChecked();
  await press(page, 'Draft it');

  const words = page.getByLabel('Draft', { exact: true });
  await expect(words).toHaveValue(/Location: Wythe Ave and N 8th St, Brooklyn\nReported 4 times in the last 14 days\./);
  await expect(words).not.toHaveValue(/stray|cluster/); // nothing the photo check wrote
  await words.fill(`${await words.inputValue()}\nBy the bike rack.`);
  await press(page, 'Back'); await press(page, 'Draft it');
  await expect(words).toHaveValue(/By the bike rack\.$/); // an edit survives a look back
  await press(page, 'Copy draft'); await expect(onScreen(page, 'Copied. Nothing was sent.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('By the bike rack.');

  await press(page, 'Next: file it');
  await page.getByLabel('311 number').fill('123');
  await press(page, 'Save number'); await expect(onScreen(page, /311 and then 8 digits/)).toBeVisible();
  await press(page, 'I filed it, no number yet');
  await expect(onScreen(page, 'With 311')).toBeVisible();
  await expect(onScreen(page, 'No number saved yet')).toBeVisible();
  await press(page, 'Add 311 number'); await press(page, 'Use a sample number'); await press(page, 'Save number');
  await expect(onScreen(page, 'Number 311-00000002')).toBeVisible();
  await page.reload();
  await admin.tab(page, 'On the street').click();
  await expect(onScreen(page, /With 311/)).toBeVisible();
  expect(outside).toEqual([]);
  headers.expectNothingBlocked();
});

test('says when it can’t tell, and then the admin has to pick', async ({ page }) => {
  const skipTo = async (words: RegExp) => { for (let i = 0; i < 14 && !(await onScreen(page, words).isVisible()); i++) { await press(page, 'Skip'); await expect(onScreen(page, /^(Photo check:|No photo check)/)).toBeVisible(); } await expect(onScreen(page, words)).toBeVisible(); };
  await expect(onScreen(page, 'Photo check: looks like waste')).toBeVisible();
  const before = await left(page);
  await skipTo(/no waste seen/);
  await expect(onScreen(page, 'Look for yourself. The check never rejects a spot.')).toBeVisible();
  await press(page, 'Approve'); await expect(onScreen(page, 'Pick a size and a cleaning rating first.')).toBeVisible();
  await press(page, 'Large'); await press(page, 'Approve'); await expect(onScreen(page, 'Pick a cleaning rating first.')).toBeVisible();
  await press(page, 'Reject'); await expect.poll(() => left(page)).toBe(before - 1);
  await skipTo(/too blurry to tell/);
  await skipTo(/There’s a license plate in this photo\. Don’t share it\./);
  await skipTo(/^No photo check$/);
});

test('a spot at a building we clean is not suggested for 311', async ({ page }) => {
  await admin.more(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  const buildings = page.getByRole('region', { name: 'Buildings' });
  await buildings.getByRole('textbox').last().fill('Sample House');
  await buildings.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(buildings.getByRole('button', { name: 'Rename' })).toBeVisible();
  await admin.goTo(page, 'Spots');

  // Tricky to clean, so it would be suggested if it weren't at a building.
  await picked(page, 'Tricky');
  await press(page, 'Number or building');
  await page.getByLabel('Building', { exact: true }).selectOption({ label: 'Sample House' });
  const before = await left(page);
  await press(page, 'Approve'); await expect.poll(() => left(page)).toBe(before - 1);
  await expect(onScreen(page, /^Photo check:/)).toBeVisible();
  await page.waitForTimeout(500); // the note would come up a moment later
  await expect(page.getByRole('button', { name: 'Draft 311' })).toHaveCount(0);

  await admin.tab(page, 'On the street').click();
  await press(page, /Sample House/);
  await expect(onScreen(page, /at a building we clean\. A 311 request could get its owner fined/)).toBeVisible();
  await expect(onScreen(page, 'Worth a 311 request')).toHaveCount(0);
});

test('the map and the resident’s own list say nothing about 311', async ({ page }) => {
  await press(page, 'Approve');
  await admin.backToMap(page);
  await expect(page.locator('[data-level]').filter({ visible: true })).toBeVisible();
  await expect(onScreen(page, /311|Photo check/)).toHaveCount(0);
});

test('crew photos: shows only those whose chalk disagrees with the tap', async ({ page }) => {
  await admin.more(page);
  await page.getByRole('link', { name: 'Crew photos' }).click();
  await expect(page.getByText('4 to look at', { exact: true })).toBeVisible();
  await expect(onScreen(page, /Marked cleaned, but no tick was seen/)).toBeVisible();
  await press(page, 'Tap is right');
  await expect(onScreen(page, 'Number 12 stays as it was saved.')).toBeVisible();
  await expect(onScreen(page, /it looks like waste is still there/)).toBeVisible();
  await press(page, 'Go and look');
  await expect(onScreen(page, 'Saved as number 17, but the chalk looks like 11.')).toBeVisible();
  await press(page, 'Tap is right'); await press(page, 'Tap is right');
  await expect(page.getByText('Nothing to look at', { exact: true })).toBeVisible();
});
