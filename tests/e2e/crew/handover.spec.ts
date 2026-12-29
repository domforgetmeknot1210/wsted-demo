// 1.7: an admin records permission, makes a private link, and a company opens one job sheet from it with no account.
import { expect, test, type Page } from '@playwright/test';
import { admin, agreeToTerms, CORNER, onScreen, PHOTO, stubMap, watchHeaders } from '../browser';

test.use({ permissions: ['geolocation', 'clipboard-read', 'clipboard-write'], geolocation: CORNER });

const shot = (page: Page, name: string) => (process.env.WSTED_SHOTS ? page.screenshot({ path: `${process.env.WSTED_SHOTS}/${name}.png`, fullPage: true }) : undefined);
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true }).click();

test('a handover, from permission to a link that is switched off', async ({ context }) => {
  await stubMap(context);
  const headers = await watchHeaders(context);
  const [a, ana, company] = [await context.newPage(), await context.newPage(), await context.newPage()];
  await a.goto('/r');
  await agreeToTerms(a);
  await admin.open(a);
  await a.waitForURL('**/admin');
  await admin.more(a);
  await a.getByRole('link', { name: 'Settings' }).click();
  const crew = a.getByRole('region', { name: 'Crew' });
  await crew.getByLabel('Add someone').fill('Ana');
  await crew.getByRole('button', { name: 'Add', exact: true }).click();
  const code = (await crew.getByRole('status').filter({ hasText: 'Ana’s code' }).textContent())!.match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)![0];
  const buildings = a.getByRole('region', { name: 'Buildings' });
  await buildings.getByLabel('Add a building').fill('Sample House');
  await buildings.getByRole('button', { name: 'Add', exact: true }).click();
  await buildings.getByRole('button', { name: /^Sample House/ }).click();
  await buildings.getByLabel('Address').fill('1 Sample Street');
  await buildings.getByLabel('Contact').fill('Call Kim');
  await buildings.getByLabel('Access notes').fill('Side gate');
  await buildings.getByRole('button', { name: 'Save building' }).click();
  await expect(buildings.getByText('Saved.')).toBeVisible();

  await ana.goto('/crew');
  await ana.getByLabel('Your code').fill(code);
  await press(ana, 'Sign in');
  await ana.locator('label', { hasText: 'Take photo' }).filter({ visible: true }).locator('input[type=file]').setInputFiles(PHOTO);
  await expect(onScreen(ana, /Number 1 logged/)).toBeVisible();
  await admin.goTo(a, 'Spots');
  await admin.tab(a, 'On the street').click();
  await press(a, /^Number 1/);
  await a.getByLabel('Building', { exact: true }).selectOption({ label: 'Sample House' });
  await press(a, 'Save labels');
  await expect(onScreen(a, 'Number 1, Sample House')).toBeVisible();

  await admin.more(a);
  await a.getByRole('link', { name: 'Handover' }).click();
  await press(a, 'New handover');
  await a.getByLabel('Company taking it on').fill('Clean Co');
  await press(a, 'Copy the building’s notes');
  await expect(a.getByLabel('Getting in')).toHaveValue('Side gate');
  await a.getByLabel('Getting in').fill('Ring the front bell');
  await a.getByLabel('Minutes on site each visit').fill('45');
  await a.getByLabel('Fee to WSTED').fill('250');
  await press(a, 'Save');

  const card = a.getByRole('region', { name: 'Sample House, Clean Co' });
  await test.step('no permission, no link', async () => {
    await expect(card).toContainText('No permission yet');
    await expect(card.getByRole('button', { name: 'Make link' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Sent' })).toBeDisabled();
    await shot(a, 'handover-no-permission');
  });

  await card.getByRole('button', { name: 'Edit' }).click();
  await card.getByLabel('Who at the building agreed').fill('Sam');
  await card.getByLabel('When they agreed').fill('2026-12-01');
  await shot(a, 'handover-form');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Sam agreed on December 1, 2026');
  await card.getByRole('button', { name: 'Check job sheet' }).click();
  await expect(card.getByRole('article', { name: 'Job sheet for Sample House' })).toBeVisible();
  await card.getByRole('button', { name: 'Close job sheet' }).click();
  await card.getByRole('button', { name: 'Make link' }).click();
  await card.getByRole('button', { name: 'Copy link' }).click();
  await expect(card.getByRole('button', { name: 'Copied' })).toBeVisible();
  await card.getByRole('button', { name: 'Sent' }).click();
  await expect(card).toContainText(/Sent since/);
  await shot(a, 'handover-link');
  const link = (await card.getByText(/\/job#/).textContent())!;

  await test.step('the company opens it', async () => {
    await company.goto(link);
    const sheet = company.getByRole('article', { name: 'Job sheet for Sample House' });
    await expect(sheet).toContainText('Prepared for Clean Co');
    await expect(sheet).toContainText('Ring the front bell');
    await expect(sheet).toContainText('1 Sample Street');
    await expect(company.getByAltText('Number 1, before')).toBeVisible();
    await expect(sheet).not.toContainText(/250|Sam agreed|Ana|Kim|Side gate/);
    await expect(company.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    await shot(company, 'job-sheet');
    if (process.env.WSTED_SHOTS) { await company.setViewportSize({ width: 1280, height: 860 }); await shot(company, 'job-sheet-wide'); }
  });

  await card.getByRole('button', { name: 'Switch link off' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Switch off' }).click();
  await expect(card.getByRole('button', { name: 'Make link' })).toBeVisible();
  await company.reload();
  await expect(onScreen(company, 'This link isn’t working.')).toBeVisible();
  await shot(company, 'job-sheet-off');
  headers.expectNothingBlocked();
});
