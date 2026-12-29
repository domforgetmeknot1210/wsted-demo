// 1.3.1: one admin photographs and rates a spot, another rates it without seeing the first answer, and the set downloads.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { admin, agreeToTerms, onScreen, PHOTO, resident, stubMap, watchHeaders } from './browser';

const shot = (page: Page, name: string) => (process.env.WSTED_SHOTS ? page.screenshot({ path: `${process.env.WSTED_SHOTS}/${name}.png`, fullPage: true, style: 'nav[aria-label="Admin"] { visibility: hidden }' }) : undefined);
const FILE = process.env.WSTED_SHOT_PHOTO ?? PHOTO;
const camera = (page: Page, name: string) => page.locator('label', { hasText: name }).filter({ visible: true }).locator('input[type=file]').setInputFiles(FILE);
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true }).click();
const dot = (page: Page) => page.getByRole('region', { name: 'Needs a second rating' }).getByRole('listitem');

async function addWaste(page: Page, by: string) {
  await camera(page, 'Take a plain photo');
  await camera(page, 'Take second photo');
  await page.getByLabel('Widest point, inches').fill('6.5');
  await page.getByLabel('Pieces').fill('3');
  await pick(page, 'Size', 'Small');
  await pick(page, 'Cleaning', 'Easy');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled(); // no place yet
  await pick(page, 'Kind of place', 'Tree pit');
  await page.getByLabel('Your initials').fill(by);
  await shot(page, '2-new-spot');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(onScreen(page, 'Saved.')).toBeVisible();
}

test('two people rate a training photo, and it never reaches the map', async ({ context, page }) => {
  await stubMap(context);
  const headers = await watchHeaders(context);
  await page.goto('/r');
  await agreeToTerms(page);
  await expect(resident.waste(page)).toBeVisible();
  const before = await resident.waste(page).textContent();
  await admin.open(page);
  await page.waitForURL('**/admin');
  await admin.more(page);
  await page.getByRole('link', { name: 'Training photos' }).click();
  await expect(onScreen(page, /0 of 100 settled/)).toBeVisible();
  await addWaste(page, 'do');
  await addWaste(page, 'do');
  await expect(dot(page)).toHaveCount(2);

  await test.step('the second rating is blind, and from someone else', async () => {
    await dot(page).first().getByRole('button').click();
    await expect(page.getByAltText('Plain photo')).toBeVisible();
    await expect(onScreen(page, /6.5 in wide|DO: /)).toHaveCount(0);
    await shot(page, '3-second-rating');
    await pick(page, 'Size', 'Small');
    await pick(page, 'Cleaning', 'Easy');
    await press(page, 'Save my rating');
    await expect(onScreen(page, /You rated this one first/)).toBeVisible();
    await page.getByLabel('Your initials').fill('mj');
    await press(page, 'Save my rating');
    await expect(onScreen(page, /1 of 100 settled/)).toBeVisible();
  });

  await test.step('two different ratings are talked through', async () => {
    await dot(page).first().getByRole('button').click();
    await pick(page, 'Size', 'Medium');
    await pick(page, 'Cleaning', 'Easy');
    await press(page, 'Save my rating');
    await page.getByRole('region', { name: 'Talk it through' }).getByRole('listitem').getByRole('button').click();
    await expect(onScreen(page, 'MJ: Medium, easy to clean')).toBeVisible();
    await shot(page, '4-talk-it-through');
    await pick(page, 'Size', 'Small');
    await pick(page, 'Cleaning', 'Easy');
    await press(page, 'Save the answer');
    await expect(onScreen(page, /2 of 100 settled/)).toBeVisible();
    await expect(onScreen(page, /agreed on size 50% of the time/)).toBeVisible();
    await shot(page, '1-training-photos');
  });

  await test.step('the set downloads with its answers', async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download not split yet (2)')]);
    const zip = readFileSync((await file.path())!).toString('latin1');
    expect(file.suggestedFilename()).toMatch(/^wsted-training-not-split-.*\.zip$/);
    expect(zip.match(/-(plain|marker)\.jpg,/g)).toHaveLength(4);
    expect(zip).toContain(',plate,6.5,3,small,easy,tree_pit,');
    await press(page, 'Split 2 settled');
    await page.getByRole('dialog').getByRole('button', { name: 'Split', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Download (tuning|final) set/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Split/ })).toHaveCount(0);
  });

  await test.step('the map has not changed', async () => {
    await admin.backToMap(page);
    await expect(resident.waste(page)).toHaveText(before!);
  });
  await headers.expectNothingBlocked();
});
