// docs/DEMO-SCRIPT.md, step by step, with a resident and an admin side by side: if this passes, the demo works.
// Keep the step numbers and wording in line with that file.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { admin, agreeToTerms, CORNER, figure, onScreen, resident, stubMap, watchHeaders } from './browser';

test.use({ permissions: ['geolocation'], geolocation: CORNER });

test('the five-minute demo', async ({ context }) => {
  await stubMap(context);
  const headers = await watchHeaders(context);
  const r = await context.newPage();
  const a = await context.newPage();

  await test.step('1. Resident: Enter, agree to the terms, see the map', async () => {
    await r.goto('/');
    await r.getByRole('link', { name: 'Enter' }).click();
    await expect(r.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await agreeToTerms(r);
    await expect(resident.waste(r)).toContainText('All clear'); // the sample spots are not real, so not counted
  });

  await test.step('2. Resident: log waste with a photo', async () => {
    await resident.takePhoto(r, 'Log waste');
    await expect(r.getByAltText('Preview of your photo')).toBeVisible();
    await resident.placeFound(r);
    await resident.send(r);
    await expect(r.getByRole('heading', { name: 'Spot logged' })).toBeVisible();
  });

  await test.step('3. Resident: the same spot again', async () => {
    await resident.takePhoto(r, 'Log another');
    await expect(r.getByRole('heading', { name: 'Already reported nearby' })).toBeVisible();
    await resident.sameOne(r);
    await expect(r.getByRole('heading', { name: 'Counted' })).toBeVisible();
    await resident.backToMap(r);
    await expect(resident.waste(r)).toContainText('Mostly clean');
    await expect(resident.waste(r)).toContainText('1 spot nearby'); // one, not two
    await expect(r.locator('img').filter({ visible: true })).toHaveCount(0); // the photo is never shown
  });

  await test.step('4. Resident: My spots', async () => {
    await r.getByRole('link', { name: 'My spots' }).click();
    await expect(resident.mySpots(r).first()).toContainText('Open');
  });

  await test.step('5. Admin: check the new spot, rate it, approve it', async () => {
    await a.goto('/r');
    await admin.open(a);
    await a.waitForURL('**/admin');
    await expect(admin.spots(a)).toHaveCount(1); // under the few samples that wait to be checked
    await expect(admin.spots(a).getByAltText('Before photo from the reporter')).toBeVisible();
    await admin.press(a, 'Large');
    await admin.press(a, 'Hard');
    await admin.press(a, 'Approve');
    await expect(admin.spots(a)).toHaveCount(0);
    await expect(resident.mySpots(r).first()).toContainText('Large'); // on the other screen, without a reload
  });

  await test.step('6. Admin: still there', async () => {
    await admin.tab(a, 'On the street').click();
    await expect(onScreen(a, /Large, hard to clean/)).toBeVisible();
    await admin.press(a, 'Still there');
    await expect(onScreen(a, /Still there just now/)).toBeVisible();
    await expect(resident.mySpots(r).first()).toContainText('Still there when an admin checked');
  });

  await test.step('7. Admin: cleaned up, and the resident hears about it', async () => {
    await admin.press(a, 'Cleaned up');
    await expect(onScreen(a, 'Nothing on the street.')).toBeVisible();
    await expect(resident.mySpots(r).first()).toContainText('Cleaned in');
    await expect(r.getByRole('list', { name: 'Updates' })).toContainText('One of your spots was cleaned');
    await r.goto('/r');
    await expect(resident.waste(r)).toContainText('All clear');
  });

  await test.step('8. Admin: show the test spots, then hide them', async () => {
    await resident.openKey(r);
    await expect(resident.key(r)).not.toContainText('Test spot');
    await admin.more(a);
    await expect(admin.testSpots(a)).not.toBeChecked();
    await admin.testSpots(a).click();
    await expect(resident.key(r)).toContainText('Test spot');
    await expect(resident.waste(r)).toContainText('All clear'); // shown, never counted
    await admin.testSpots(a).click();
    await expect(resident.key(r)).not.toContainText('Test spot');
    await admin.more(a);
    await r.getByRole('button', { name: 'Got it' }).click();
  });

  await test.step('9. Resident: send feedback. Admin: read it', async () => {
    await r.getByRole('link', { name: 'Feedback' }).click();
    await resident.sendFeedback(r, 'I have an idea', 'Bins at every dog run, please.');
    await expect(r.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await admin.goTo(a, 'Feedback');
    await expect(onScreen(a, 'Bins at every dog run, please.')).toBeVisible();
    await a.getByRole('button', { name: 'Mark done' }).click();
    await expect(onScreen(a, '0 new')).toBeVisible();
  });

  await test.step('10. Admin: Live log, Heat maps, Export CSV', async () => {
    await admin.goTo(a, 'Live log');
    await expect(figure(a, 'Real reports · 24 h')).toHaveText('1');
    await expect(figure(a, 'Real reports cleaned · 24 h')).toHaveText('1');
    await admin.goTo(a, 'Heat maps');
    await expect(a.getByRole('row', { name: /North Side/ }).getByRole('cell').first()).toHaveText('1');
    await expect(onScreen(a, '1 to 1 per cell')).toBeVisible();
    const download = a.waitForEvent('download');
    await a.getByRole('button', { name: 'Export CSV' }).click();
    const csv = await readFile(await (await download).path(), 'utf8');
    const real = csv.split('\n').filter((line) => line.startsWith('tag,') && line.endsWith(',no,,'));
    expect(real).toHaveLength(1);
    expect(real[0]).toMatch(/,north-side,cleaned,.*,large,hard,no,,$/);
  });

  headers.expectNothingBlocked();
});
