// docs/DEMO-SCRIPT.md, step by step, in four tabs of one browser: if this passes, the demo works.
// Keep the step numbers and wording in line with that file.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { stubMap, takePhoto, viewAs, watchHeaders } from './browser';

// The demo data is built from the current time, and how many repeat hot spots it shows changes from minute to minute.
// Starting at a fixed moment (the clock then runs normally) gives every run the same data, with the script's two.
const START = '2026-12-22T15:04:00Z';
const DROPOFF = 'Bedford Ave & N 6th St'; // in the demo contractor's zone, available after a reset

const number = async (page: Page, label: string) => Number(((await page.locator('div', { has: page.getByText(label, { exact: true }) }).last().textContent()) ?? '').replace(/\D/g, ''));
// Next keeps the page you just left in the document, hidden, with its own copy of this button.
const useDemoLocation = (page: Page) => page.getByRole('button', { name: 'Use demo location' }).filter({ visible: true }).click();
const openCount = async (page: Page) => Number((await page.getByText(/^\d+ open$/).textContent())!.split(' ')[0]);

test('the five-minute demo', async ({ context }) => {
  await context.clock.install({ time: START });
  await stubMap(context);
  const headers = await watchHeaders(context);
  const [admin, resident, contractor, volunteer] = [await context.newPage(), await context.newPage(), await context.newPage(), await context.newPage()];
  await admin.setViewportSize({ width: 1440, height: 900 });
  let job = '';

  await test.step('Before: reset the demo', async () => {
    await admin.goto('/admin');
    await admin.getByRole('button', { name: 'Reset demo' }).click();
    await admin.getByRole('dialog', { name: 'Reset the demo?' }).getByRole('button', { name: 'Reset demo' }).click();
    await expect(admin.getByRole('heading', { name: 'Williamsburg, live' })).toBeVisible();
    await expect(admin.getByText('4 zones')).toBeVisible();
  });

  await test.step('1. Admin: Live, then Heat maps for the last 7 days', async () => {
    await expect(admin.getByText('Open now')).toBeVisible();
    await admin.getByRole('link', { name: 'Heat maps' }).click();
    await expect(admin.getByRole('row', { name: /South Side/ })).toContainText('Below 90% on time');
    await expect(admin.getByText(/of 7 days/)).toHaveCount(2); // two repeat hot spots
  });

  await test.step('2. Resident: report waste with a photo', async () => {
    await resident.goto('/r');
    await expect(resident.getByText(/^\d+ open$/)).toBeVisible();
    await expect.poll(() => openCount(resident)).toBeGreaterThan(0);
    const before = await openCount(resident);
    await resident.getByRole('button', { name: 'Use demo location' }).click();
    await resident.getByRole('link', { name: 'Report waste' }).click();
    await takePhoto(resident);
    await resident.getByRole('button', { name: 'Large' }).click();
    await resident.getByRole('button', { name: 'Sidewalk' }).click();
    await resident.getByRole('button', { name: 'Send report' }).click();
    await expect(resident.getByRole('heading', { name: 'Report sent. The WSTED crew has been alerted' })).toBeVisible();
    await resident.getByRole('button', { name: 'Back to the map' }).click();
    await expect.poll(() => openCount(resident)).toBe(before + 1);
    await expect(resident.locator('img')).toHaveCount(0); // the photo is never shown
  });

  await test.step('3. Resident: the same spot again', async () => {
    await resident.getByRole('link', { name: 'Report waste' }).click();
    await expect(resident.getByRole('heading', { name: 'Already reported nearby' })).toBeVisible();
    await resident.getByRole('button', { name: 'Same one' }).click();
    await expect(resident.getByRole('heading', { name: 'Counted with the first report' })).toBeVisible();
  });

  await test.step('4. Contractor: on shift, alert, Accept, Navigate', async () => {
    await contractor.goto('/op');
    await viewAs(contractor, 'Contractor');
    await expect(contractor.getByRole('switch')).toBeChecked();
    await contractor.getByRole('alert', { name: 'Alert' }).getByRole('link', { name: 'Open' }).click();
    await contractor.waitForURL('**/op/job/*');
    job = contractor.url().split('/').pop()!;
    await expect(contractor.getByText(/Large/i).first()).toBeVisible();
    await contractor.getByRole('button', { name: 'Accept' }).click();
    await expect(contractor.getByRole('link', { name: /Navigate in/ })).toHaveAttribute('href', /^https:\/\/(www\.google|maps\.apple)\.com\/.*40\.7/);
    await contractor.getByRole('link', { name: 'Back to the queue' }).click();
    await expect(contractor.locator('a[href^="/op/job/"]', { hasText: 'Yours' }).first()).toHaveAttribute('href', `/op/job/${job}`);
  });

  await test.step('5. Contractor: Arrived, after photo, Confirm cleaned', async () => {
    await contractor.locator(`a[href="/op/job/${job}"]`).first().click();
    await useDemoLocation(contractor);
    await contractor.getByRole('button', { name: 'Arrived' }).click();
    await expect(contractor.getByText(/^Arrived · \d+ m from tag/)).toBeVisible();
    await takePhoto(contractor);
    await contractor.getByRole('button', { name: 'Confirm cleaned' }).click();
    await expect(contractor.getByRole('status').filter({ hasText: /Cleaned at .* Logged under your name/ })).toBeVisible();
    await expect(contractor.getByAltText('Before · resident')).toBeVisible(); // crew do see the photo
  });

  await test.step('6. Resident: My reports shows it cleaned', async () => {
    await resident.goto('/r/reports');
    const mine = resident.getByRole('list', { name: 'Your reports' }).getByRole('listitem').first();
    await expect(mine).toContainText('Cleaned');
    await expect(mine).toContainText(/Cleaned in /);
    await expect(mine).toContainText('1 neighbor also confirmed');
  });

  await test.step('7. Volunteer: claim for 30 minutes, clean, confirm', async () => {
    await resident.goto('/r');
    await expect.poll(() => number(resident, 'by neighbors')).toBeGreaterThan(0);
    const before = await number(resident, 'by neighbors');
    await volunteer.goto('/op');
    await viewAs(volunteer, 'Volunteer');
    await useDemoLocation(volunteer);
    await volunteer.getByRole('button', { name: 'Claim for 30 min' }).click();
    await volunteer.waitForURL('**/op/job/*');
    await expect(volunteer.getByText(/Claim held for/)).toBeVisible();
    await useDemoLocation(volunteer);
    await volunteer.getByRole('button', { name: 'Arrived' }).click();
    await expect(volunteer.getByText(/^Arrived · \d+ m from tag/)).toBeVisible();
    await takePhoto(volunteer);
    await volunteer.getByRole('button', { name: 'Confirm cleaned' }).click();
    await expect(volunteer.getByRole('status').filter({ hasText: /Cleaned at .* Logged under your name/ })).toBeVisible();
    await expect.poll(() => number(resident, 'by neighbors')).toBe(before + 1);
  });

  const row = () => admin.getByRole('row', { name: new RegExp(DROPOFF) });
  const bags = async () => Number((await row().textContent())!.match(/(\d+) bags/)![1]);

  await test.step('8. Resident: log a drop, report it full', async () => {
    await admin.getByRole('link', { name: 'Drop-offs' }).click();
    await expect(row()).toContainText('Available');
    const before = await bags();
    await resident.goto('/r/dropoffs');
    await resident.getByRole('list', { name: 'Drop-offs, nearest first' }).getByRole('button', { name: new RegExp(DROPOFF) }).click();
    await resident.getByRole('button', { name: 'Use demo location at this drop-off' }).click();
    await resident.getByRole('button', { name: 'Log a drop' }).click();
    await expect(resident.getByText('Drop logged.')).toBeVisible();
    await expect.poll(bags).toBe(before + 1);
    await resident.getByRole('button', { name: 'Report it full' }).click();
    await expect(resident.getByText('Marked full. The crew has been told.')).toBeVisible();
    await expect(row()).toContainText('Full');
  });

  await test.step('9. Contractor: service the drop-off', async () => {
    await contractor.goto('/op');
    await contractor.getByRole('alert', { name: 'Alert' }).getByRole('link', { name: 'Open' }).click();
    await expect(contractor.getByRole('heading', { name: DROPOFF })).toBeVisible();
    await useDemoLocation(contractor);
    await takePhoto(contractor);
    await contractor.getByLabel('Bags collected').fill('4');
    await contractor.getByRole('button', { name: 'Confirm emptied' }).click();
    await expect(contractor.getByRole('status').filter({ hasText: /Emptied: 4 bags logged/ })).toBeVisible();
    await expect(row()).toContainText('Available');
  });

  await test.step('10. Admin: Live, Heat maps, Export CSV', async () => {
    await admin.getByRole('link', { name: 'Live', exact: true }).click();
    await expect(admin.getByText('Cleaned · 7 days')).toBeVisible();
    await admin.getByRole('link', { name: 'Heat maps' }).click();
    await expect(admin.getByRole('row', { name: /North Side/ })).toBeVisible();
    const download = admin.waitForEvent('download');
    await admin.getByRole('button', { name: 'Export CSV' }).click();
    const csv = await readFile(await (await download).path(), 'utf8');
    expect(csv).toMatch(new RegExp(`tag,${job},north-side,cleaned,`));
    expect(csv).toMatch(/dropoff_log,.*,dropoff-3,serviced,.*,4/);
  });

  headers.expectNothingBlocked();
});
