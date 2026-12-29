// 1.3: one person logs five spots, a second cleans them from another phone, each with both photos and both names.
// Then 1.4 and 1.5: a building's label, its filter and its report.
import { expect, test, type Page } from '@playwright/test';
import { admin, agreeToTerms, CORNER, onScreen, PHOTO, resident, stubMap, watchHeaders } from '../browser';

test.use({ permissions: ['geolocation'], geolocation: CORNER });

const shot = (page: Page, name: string) => (process.env.WSTED_SHOTS ? page.screenshot({ path: `${process.env.WSTED_SHOTS}/${name}.png` }) : undefined);
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true }).click();
const camera = (page: Page, name: string) => page.locator('label', { hasText: name }).filter({ visible: true }).locator('input[type=file]');
const mode = (page: Page, name: 'Log' | 'Clean') => page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: new RegExp(`^${name}`) });
const list = (page: Page) => page.getByRole('region', { name: 'Clean', exact: true }).getByRole('listitem');

async function openAdmin(page: Page) {
  await page.goto('/r');
  await agreeToTerms(page);
  await admin.open(page);
  await page.waitForURL('**/admin');
}
async function openSettings(page: Page) {
  await admin.more(page);
  await page.getByRole('link', { name: 'Settings' }).click();
}
/** Adds someone in Settings and gives back their code. */
async function addCrew(page: Page, name: string) {
  const crew = page.getByRole('region', { name: 'Crew' });
  await crew.getByLabel('Add someone').fill(name);
  await crew.getByRole('button', { name: 'Add', exact: true }).click();
  const card = crew.getByRole('status').filter({ hasText: `${name}’s code` });
  await expect(card).toBeVisible();
  return (await card.textContent())!.match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)![0];
}
async function signIn(page: Page, code: string) {
  await page.goto('/crew');
  await page.getByLabel('Your code').fill(code.toLowerCase());
  await press(page, 'Sign in');
  await expect(mode(page, 'Log')).toBeVisible();
}

test('one person logs five spots and another cleans them', async ({ context }) => {
  await stubMap(context);
  const headers = await watchHeaders(context);
  // Each page keeps its own sign-in, so these are three phones that share one database.
  const [a, ana, ben] = [await context.newPage(), await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  const anaCode = await addCrew(a, 'Ana');
  await shot(a, 'settings-crew');
  const benCode = await addCrew(a, 'Ben');

  await test.step('a wrong code opens nothing', async () => {
    await ana.goto('/crew');
    await ana.getByLabel('Your code').fill('AAAA-BBBB-CCCC');
    await press(ana, 'Sign in');
    await expect(onScreen(ana, /That code is not right/)).toBeVisible();
    await shot(ana, 'crew-code');
  });

  await test.step('Ana logs five', async () => {
    await signIn(ana, anaCode);
    for (const n of [1, 2, 3, 4, 5]) {
      await expect(ana.getByRole('region', { name: 'Log', exact: true })).toContainText(`Next number${n}`);
      if (n === 1) await shot(ana, 'crew-log');
      await camera(ana, 'Take photo').setInputFiles(PHOTO);
      await expect(onScreen(ana, new RegExp(`Number ${n} logged`))).toBeVisible();
    }
    await shot(ana, 'crew-logged');
    // All five are at one corner, so their marks sit on one another, not in a column.
    const onMap = ana.getByRole('button', { name: /^Spot number/ });
    await expect(onMap).toHaveCount(5);
    const marks = await onMap.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(marks).size).toBe(1);
  });

  await test.step('Ben cleans them from another phone', async () => {
    await signIn(ben, benCode);
    await mode(ben, 'Clean').click();
    await expect(list(ben)).toHaveCount(5);
    await expect(list(ben).first()).toContainText('by Ana');
    await shot(ben, 'crew-clean-list');
    for (const left of [4, 3, 2, 1, 0]) {
      await list(ben).first().getByRole('button').click();
      await expect(ben.getByAltText(/Before photo/).filter({ visible: true })).toBeVisible();
      if (left === 4) await shot(ben, 'crew-clean-spot');
      await camera(ben, 'Take after photo').setInputFiles(PHOTO);
      await expect(onScreen(ben, /Marked cleaned/)).toBeVisible();
      await expect(list(ben)).toHaveCount(left);
    }
    await shot(ben, 'crew-clean-done');
    await ben.reload();
    await expect(mode(ben, 'Clean')).toHaveAttribute('aria-pressed', 'true'); // opens where it was left
  });

  await test.step('Ana is removed, and her phone asks for a code', async () => {
    await a.getByRole('button', { name: 'Remove Ana' }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(a.getByRole('button', { name: 'Remove Ana' })).toHaveCount(0);
    await ana.reload();
    await expect(ana.getByLabel('Your code')).toBeVisible();
  });
  headers.expectNothingBlocked();
});

test('a neighbor’s spot: too far away, then cleaned with a new number', async ({ context }) => {
  await stubMap(context);
  const [a, r, ben] = [await context.newPage(), await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  const code = await addCrew(a, 'Ben');
  await r.goto('/r');
  await resident.takePhoto(r, 'Log waste');
  await resident.placeFound(r);
  await resident.send(r);
  await expect(r.getByRole('heading', { name: 'Spot logged' })).toBeVisible();

  await signIn(ben, code);
  await mode(ben, 'Clean').click();
  await expect(list(ben).first()).toContainText('by a neighbor');
  await list(ben).first().getByRole('button').click();
  await expect(onScreen(ben, /number 1/)).toBeVisible();
  await context.setGeolocation({ ...CORNER, latitude: CORNER.latitude - 0.001 });
  await camera(ben, 'Take after photo').setInputFiles(PHOTO);
  await expect(onScreen(ben, /Is this the right number/)).toBeVisible();
  await shot(ben, 'crew-too-far');
  await context.setGeolocation(CORNER);
  await expect(async () => { // the phone may hand out its last place for a few seconds
    if (await list(ben).count() === 0 && await onScreen(ben, /Marked cleaned/).count()) return;
    await press(ben, 'Try again');
    await expect(onScreen(ben, /Marked cleaned/)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
});

test('a number chalked under Log is not given to a neighbor’s spot while its photo waits', async ({ context }) => {
  await stubMap(context);
  const [a, r, ana] = [await context.newPage(), await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  const code = await addCrew(a, 'Ana');
  await r.goto('/r');
  await resident.takePhoto(r, 'Log waste');
  await resident.placeFound(r);
  await resident.send(r);
  await expect(r.getByRole('heading', { name: 'Spot logged' })).toBeVisible();

  await signIn(ana, code);
  // Saving a photo fails, as it would with no signal, until it is allowed again.
  await ana.evaluate(() => {
    const real = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...x) { if (!(window as { signal?: boolean }).signal && this.name === 'photos') throw new Error('offline'); return real.apply(this, x); };
  });
  await camera(ana, 'Take photo').setInputFiles(PHOTO);
  await expect(onScreen(ana, 'Not sent yet')).toBeVisible();
  await mode(ana, 'Clean').click();
  await list(ana).first().getByRole('button').click();
  await expect(onScreen(ana, /Number 1 is chalked, but its photo hasn’t been sent/)).toBeVisible();
  await expect(camera(ana, 'Take after photo')).toHaveCount(0);
  await shot(ana, 'crew-number-waits');

  await ana.evaluate(() => { (window as { signal?: boolean }).signal = true; });
  await mode(ana, 'Log').click();
  await press(ana, 'Send again');
  await expect(onScreen(ana, /Number 1 logged/)).toBeVisible();
  await mode(ana, 'Clean').click();
  await list(ana).filter({ hasText: 'by a neighbor' }).getByRole('button').click();
  await expect(onScreen(ana, /number 2/)).toBeVisible(); // the next one, not 1 again
});

test('an after photo that can’t be sent is kept, and nothing takes its place', async ({ context }) => {
  await stubMap(context);
  const [a, ana] = [await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  await signIn(ana, await addCrew(a, 'Ana'));
  for (const n of [1, 2]) {
    await camera(ana, 'Take photo').setInputFiles(PHOTO);
    await expect(onScreen(ana, new RegExp(`Number ${n} logged`))).toBeVisible();
  }
  await ana.evaluate(() => {
    const real = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...x) { if (!(window as { signal?: boolean }).signal && this.name === 'photos') throw new Error('offline'); return real.apply(this, x); };
  });
  await mode(ana, 'Clean').click();
  await list(ana).filter({ hasText: 'Number 1' }).getByRole('button').click();
  await camera(ana, 'Take after photo').setInputFiles(PHOTO);
  await expect(onScreen(ana, 'Discard')).toBeVisible();
  await shot(ana, 'crew-clean-failed');

  await press(ana, 'List');
  await expect(onScreen(ana, /the after photo for number 1/)).toBeVisible();
  await expect(ana.getByRole('heading', { name: 'Nearest first' })).toBeFocused();
  await list(ana).filter({ hasText: 'Number 2' }).getByRole('button').click();
  await expect(camera(ana, 'Take after photo')).toHaveCount(0);
  await shot(ana, 'crew-other-waits');
  await press(ana, /sign out/);
  await expect(ana.getByRole('dialog')).toContainText('signing out loses it');
  await ana.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

  await ana.evaluate(() => { (window as { signal?: boolean }).signal = true; });
  await press(ana, 'Open it');
  await press(ana, 'Try again');
  await expect(onScreen(ana, /Marked cleaned/)).toBeVisible();
  await expect(list(ana)).toHaveCount(1);
});

test('no signal on opening says so, and offers another try', async ({ context }) => {
  await stubMap(context);
  const [a, ana] = [await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  await signIn(ana, await addCrew(a, 'Ana'));
  await mode(ana, 'Clean').click();
  await ana.addInitScript(() => {
    for (const name of ['getAll', 'openCursor'] as const) {
      const real = IDBObjectStore.prototype[name] as (...x: unknown[]) => IDBRequest;
      (IDBObjectStore.prototype as unknown as Record<string, unknown>)[name] = function (this: IDBObjectStore, ...x: unknown[]) { if (!(window as { signal?: boolean }).signal && this.name === 'zones') throw new Error('offline'); return real.apply(this, x); };
    }
  });
  await ana.reload();
  await expect(onScreen(ana, /couldn’t load the spots/)).toBeVisible();
  await expect(onScreen(ana, 'Nothing to clean')).toHaveCount(0); // not true: we don't know yet
  await shot(ana, 'crew-no-signal');
  await ana.evaluate(() => { (window as { signal?: boolean }).signal = true; });
  await press(ana, 'Try again');
  await expect(onScreen(ana, 'Nothing to clean')).toBeVisible();
});

test('a spot that is gone comes off the list', async ({ context }) => {
  await stubMap(context);
  const [a, ana] = [await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  await signIn(ana, await addCrew(a, 'Ana'));
  await camera(ana, 'Take photo').setInputFiles(PHOTO);
  await expect(onScreen(ana, /Number 1 logged/)).toBeVisible();
  await mode(ana, 'Clean').click();
  await list(ana).first().getByRole('button').click();
  await press(ana, 'It’s gone');
  await ana.getByRole('dialog').getByRole('button', { name: 'It’s gone' }).click();
  await expect(onScreen(ana, 'Nothing to clean')).toBeVisible();
});

test('a building: its label, its spots and its report', async ({ context }) => {
  await stubMap(context);
  const [a, ana] = [await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  const code = await addCrew(a, 'Ana');
  const buildings = a.getByRole('region', { name: 'Buildings' });
  await buildings.getByLabel('Add a building').fill('Sample House');
  await buildings.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(buildings.getByRole('button', { name: /^Sample House/ })).toBeVisible();
  await signIn(ana, code);
  await camera(ana, 'Take photo').setInputFiles(PHOTO);
  await expect(onScreen(ana, /Number 1 logged/)).toBeVisible();

  await admin.goTo(a, 'Spots');
  await admin.tab(a, 'On the street').click();
  await press(a, /^Number 1/);
  await a.getByLabel('Building', { exact: true }).selectOption({ label: 'Sample House' });
  await shot(a, 'admin-label');
  await press(a, 'Save labels');
  await expect(onScreen(a, 'Number 1, Sample House')).toBeVisible();
  await a.getByLabel('Show spots at').selectOption({ label: 'No building' });
  await expect(onScreen(a, 'Nothing on the street here.')).toBeVisible();
  await a.getByLabel('Show spots at').selectOption({ label: 'Sample House' });
  await expect(admin.spots(a)).toHaveCount(1);
  await camera(a, 'Take after photo').setInputFiles(PHOTO);
  await expect(a.getByAltText('Your after photo')).toBeVisible();
  await shot(a, 'admin-after');
  await admin.press(a, 'Cleaned up');
  await expect(admin.spots(a)).toHaveCount(0);

  await admin.more(a);
  await a.getByRole('link', { name: 'Building report' }).click();
  await expect(a.getByRole('heading', { name: 'Sample House' })).toBeVisible();
  await expect(onScreen(a, 'taken for 1 of 1 cleaned spot')).toBeVisible();
  await expect(a.getByRole('main').locator('img')).toHaveCount(0); // no photos in a report
  await expect(onScreen(a, 'A dirty sidewalk can bring a fine of up to $100.')).toBeVisible();
  await shot(a, 'report');
  await press(a, 'Week');
  await expect(a.getByRole('combobox', { name: 'Week' })).toBeVisible();
  await expect(onScreen(a, 'taken for 1 of 1 cleaned spot')).toBeVisible();
  await shot(a, 'report-week');
  await a.getByRole('combobox', { name: 'Week' }).selectOption({ index: 1 });
  await expect(onScreen(a, 'No spots here in that week.')).toBeVisible();
  await shot(a, 'report-empty');
  await press(a, 'Month');
  await expect(onScreen(a, 'taken for 1 of 1 cleaned spot')).toBeVisible();
  if (process.env.WSTED_SHOTS) {
    await a.setViewportSize({ width: 1280, height: 860 }); await shot(a, 'report-wide');
    await a.emulateMedia({ media: 'print' }); await shot(a, 'report-print');
    await a.pdf({ path: `${process.env.WSTED_SHOTS}/report.pdf`, format: 'Letter', margin: { top: '0.5in', bottom: '0.5in', left: '0.5in', right: '0.5in' } });
  }
});

test('a round at one building, from Start to Finish', async ({ context }) => {
  await stubMap(context);
  const [a, ana, r] = [await context.newPage(), await context.newPage(), await context.newPage()];
  await openAdmin(a);
  await openSettings(a);
  const code = await addCrew(a, 'Ana');
  const buildings = a.getByRole('region', { name: 'Buildings' });
  await buildings.getByLabel('Add a building').fill('Sample House');
  await buildings.getByRole('button', { name: 'Add', exact: true }).click();
  await buildings.getByRole('button', { name: /^Sample House/ }).click();
  await buildings.getByLabel('Address').fill('1 Sample Street');
  await buildings.getByLabel('Access notes').fill('Side gate');
  await buildings.getByRole('button', { name: 'Draw it' }).click();
  const map = buildings.getByRole('region', { name: /^Map\. Tap each corner/ });
  await expect(map.locator('canvas')).toBeVisible();
  for (const [x, y] of [[80, 80], [180, 80], [180, 180]]) await map.click({ position: { x, y } });
  await expect(buildings.getByText('3 corners')).toBeVisible();
  await shot(a, 'building-form');
  await buildings.getByRole('button', { name: 'Save building' }).click();
  await expect(buildings.getByText('Saved.')).toBeVisible();
  await expect(buildings.getByRole('button', { name: /1 Sample Street/ })).toBeVisible();

  await signIn(ana, code);
  await expect(ana.getByText('Side gate')).toHaveCount(0);
  await shot(ana, 'round-pick');
  await ana.getByLabel('Building for this round').selectOption({ label: 'Sample House' });
  await press(ana, 'Start');
  const round = ana.getByRole('region', { name: 'Round' });
  await expect(round).toContainText('so far');
  await camera(ana, 'Take photo').setInputFiles(PHOTO);
  await expect(onScreen(ana, /Number 1 logged/)).toBeVisible();
  await shot(ana, 'round-open');
  await ana.reload(); // locked and opened again: the round is still open
  await expect(round).toContainText('so far');
  await press(ana, 'Finish');
  await ana.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(round).toContainText('Saved: less than a minute at Sample House.');
  await shot(ana, 'round-done');

  const page = await context.newPage();
  await page.goto('/r');
  await admin.open(page);
  await page.waitForURL('**/admin');
  await admin.more(page);
  await page.getByRole('link', { name: 'Building report' }).click();
  const did = page.locator('section').filter({ has: page.getByRole('heading', { name: 'What WSTED did' }) });
  await expect(did.locator('dl > div').filter({ hasText: 'visit' })).toContainText('1');
  await expect(did.locator('dl > div').filter({ hasText: 'on site' })).toContainText('<1 min');
  await expect(page.getByRole('img', { name: /^Plan of 1 spot/ })).toBeVisible();

  // Off the resident map until an admin turns the building on.
  await r.goto('/r');
  await expect(resident.waste(r)).toContainText('No spots nearby');
  await buildings.getByRole('switch', { name: 'Show on the resident map' }).click();
  await buildings.getByRole('button', { name: 'Save building' }).click();
  await expect(resident.waste(r)).toContainText('1 spot nearby');
});
