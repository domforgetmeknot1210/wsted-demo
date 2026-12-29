// Photos that fail to send, answers that get lost, and photos no browser can open: nothing is lost, and nothing is saved twice.
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { admin, agreeToTerms, CORNER, onScreen, PHOTO, resident, stubMap } from '../browser';
import { FakeStorage } from './storage';

const CODE = process.env.WSTED_E2E_PASSCODE!;
const storage = new FakeStorage();
const sql = postgres(process.env.WSTED_TEST_PG_URL!, { max: 1, onnotice: () => {} });
const count = async (table: 'wsted_tags' | 'wsted_photos') => Number((await sql`select count(*) from ${sql(table)} where coalesce((data->>'live')::boolean, true)`)[0].count);
const camera = (page: Page, name: string) => page.locator('label', { hasText: name }).filter({ visible: true }).locator('input[type=file]');
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true }).click();

test.use({ permissions: ['geolocation'], geolocation: CORNER });
test.beforeAll(() => storage.start(54399));
test.beforeEach(({ context }) => { storage.failNext = 0; storage.delayMs = 0; return stubMap(context); });
test.afterAll(async () => { storage.stop(); await sql.end(); });

async function openAdmin(page: Page) {
  await page.goto('/r');
  await agreeToTerms(page);
  await admin.open(page);
  const dialog = page.getByRole('dialog', { name: 'Admin passcode' });
  await dialog.getByLabel('Passcode', { exact: true }).fill(CODE);
  await dialog.getByRole('button', { name: 'Open admin' }).click();
  await expect(admin.tab(page, 'To check')).toHaveText(/\d$/);
}
/** The server gets the call and does the work, but its answer never reaches the phone. */
async function loseAnswers(page: Page, method: string, times: number) {
  let lost = 0;
  await page.route('**/api/store', async (route) => {
    if ((route.request().postDataJSON() as { method: string }).method !== method || lost >= times) return route.fallback();
    lost++;
    await route.fetch();
    await route.abort('internetdisconnected');
  });
}

test('resident: storage is down, the photo stays, and Send works once it is back', async ({ page }) => {
  await page.goto('/r');
  await agreeToTerms(page);
  await expect(resident.waste(page)).toBeVisible(); // the first visit fills an empty database with sample data
  const before = await count('wsted_tags');
  await resident.takePhoto(page, 'Log waste');
  await resident.placeFound(page);
  storage.failNext = 2;
  await resident.send(page);
  await expect(page.getByText(/Something went wrong on our side/)).toBeVisible();
  await expect(page.getByAltText('Preview of your photo')).toBeVisible();
  expect(await count('wsted_tags')).toBe(before); // no spot without its photo
  await resident.send(page);
  await expect(page.getByRole('heading', { name: 'Spot logged' })).toBeVisible();
  expect(await count('wsted_tags')).toBe(before + 1);
});

test('resident: the report arrives but its answer is lost twice, and it is still one spot', async ({ browser }) => {
  const context = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 40.7135, longitude: -73.9535, accuracy: 8 } });
  await stubMap(context);
  const page = await context.newPage();
  await page.goto('/r');
  await agreeToTerms(page);
  const [tags, photos] = [await count('wsted_tags'), await count('wsted_photos')];
  await loseAnswers(page, 'createTag', 2);
  await resident.takePhoto(page, 'Log waste');
  await resident.placeFound(page);
  await resident.send(page);
  await expect(page.getByText(/No connection/)).toBeVisible();
  await resident.send(page);
  await expect(page.getByRole('heading', { name: 'Spot logged' })).toBeVisible();
  expect([await count('wsted_tags'), await count('wsted_photos')]).toEqual([tags + 1, photos + 1]);
  await context.close();
});

test('resident: a file that is not a photo says so', async ({ context, page }) => {
  await context.setGeolocation({ latitude: 40.7105, longitude: -73.9600, accuracy: 8 }); // away from the spots above
  await page.goto('/r');
  await agreeToTerms(page);
  await camera(page, 'Log waste').setInputFiles({ name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('not a photo at all') });
  await resident.placeFound(page);
  await resident.send(page);
  await expect(page.getByText(/couldn’t use that photo/)).toBeVisible();
});

test('admin: the after photo fails, the spot stays on the street, then both are saved', async ({ page }) => {
  await openAdmin(page);
  await admin.press(page, 'Large');
  await admin.press(page, 'Hard');
  await admin.press(page, 'Approve');
  await admin.tab(page, 'On the street').click();
  await camera(page, 'Take after photo').setInputFiles(PHOTO);
  await expect(page.getByAltText('Your after photo')).toBeVisible();
  const cleaned = async () => Number((await sql`select count(*) from wsted_tags where data->>'status' = 'cleaned' and (data->>'live')::boolean`)[0].count);
  const [spots, photos] = [await cleaned(), await count('wsted_photos')];
  storage.failNext = 5;
  await admin.press(page, 'Cleaned up');
  await expect(page.getByRole('main').getByRole('alert').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByAltText('Your after photo')).toBeVisible();
  expect([await cleaned(), await count('wsted_photos')]).toEqual([spots, photos]);
  storage.failNext = 0;
  await admin.press(page, 'Cleaned up');
  await expect.poll(cleaned).toBe(spots + 1);
  expect(await count('wsted_photos')).toBe(photos + 1);
});

test('crew: a photo that fails keeps its number, and a lost answer never logs or cleans twice', async ({ context, page }) => {
  await openAdmin(page);
  await admin.more(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  const crew = page.getByRole('region', { name: 'Crew' });
  await crew.getByLabel('Add someone').fill('Ana');
  await crew.getByRole('button', { name: 'Add', exact: true }).click();
  const code = (await crew.getByRole('status').filter({ hasText: 'Ana’s code' }).textContent())!.match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)![0];

  const ana = await context.newPage();
  await ana.goto('/crew');
  await ana.getByLabel('Your code').fill(code);
  await press(ana, 'Sign in');
  const log = ana.getByRole('region', { name: 'Log', exact: true });
  await expect(log).toContainText(/Next number\d/);
  const n = Number((await log.textContent())!.match(/Next number(\d+)/)![1]);
  const tags = await count('wsted_tags');
  storage.failNext = 5;
  await camera(ana, 'Take photo').setInputFiles(PHOTO);
  await expect(ana.getByRole('button', { name: 'Send again' })).toBeVisible({ timeout: 20_000 });
  expect(await count('wsted_tags')).toBe(tags);
  storage.failNext = 0;
  await loseAnswers(ana, 'logSpot', 2);
  await press(ana, 'Send again');
  await expect(ana.getByRole('button', { name: 'Send again' })).toBeVisible({ timeout: 20_000 });
  await press(ana, 'Send again');
  await expect(onScreen(ana, new RegExp(`Number ${n} logged`))).toBeVisible();
  expect(await count('wsted_tags')).toBe(tags + 1);

  const photos = await count('wsted_photos');
  await loseAnswers(ana, 'cleanSpot', 3);
  await ana.getByRole('group', { name: 'Mode' }).getByRole('button', { name: /^Clean/ }).click();
  await ana.getByRole('region', { name: 'Clean', exact: true }).getByRole('listitem').filter({ hasText: 'by Ana' }).first().getByRole('button').click();
  await camera(ana, 'Take after photo').setInputFiles(PHOTO);
  // The server did save it, so the spot leaves the list while the phone still holds the photo.
  await expect.poll(() => count('wsted_photos')).toBe(photos + 1);
  await expect(onScreen(ana, /may already be saved: the after photo for number \d+/)).toBeVisible({ timeout: 20_000 });
  if (process.env.WSTED_SHOTS) await ana.screenshot({ path: `${process.env.WSTED_SHOTS}/crew-maybe-saved.png` });
  await press(ana, 'Send again');
  await expect(onScreen(ana, /Marked cleaned/)).toBeVisible({ timeout: 20_000 });
  await expect(onScreen(ana, /may already be saved/)).toHaveCount(0);
  expect(await count('wsted_photos')).toBe(photos + 1);
});
