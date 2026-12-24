// Shared by the end-to-end tests: a stand-in for the map server, a check that the security headers block nothing, and
// how to find each screen's buttons. When a button is renamed or moves, this file is the one place to change.
import { expect, type BrowserContext, type Page } from '@playwright/test';

export const PHOTO = 'public/brand/icon-192.png';
/** Where these phones stand: a North Side corner with nothing else logged nearby. */
export const CORNER = { latitude: 40.7192, longitude: -73.9522, accuracy: 8 };

/** Tests should not depend on openfreemap.org. The app's own layers (tags, zones, heat map) still draw on this. */
export async function stubMap(context: BrowserContext) {
  await context.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ json: { version: 8, sources: {}, layers: [] } }));
}

/** Collects anything the Content-Security-Policy refuses, in every page of the context. */
export async function watchHeaders(context: BrowserContext) {
  const blocked: string[] = [];
  await context.exposeFunction('cspBlocked', (what: string) => { blocked.push(what); });
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => {
    (window as unknown as { cspBlocked(s: string): void }).cspBlocked(`${e.violatedDirective}: ${e.blockedURI}`);
  }));
  return { expectNothingBlocked: () => expect(blocked).toEqual([]) };
}

// Next keeps the page you just left in the document, hidden, so words are only looked for among what is on screen.
export const onScreen = (page: Page, words: string | RegExp) => page.getByText(words).filter({ visible: true });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter({ visible: true });

/** The intro and its terms, once on each phone. */
export async function agreeToTerms(page: Page) {
  await page.getByRole('checkbox', { name: 'I agree to the terms' }).check();
  await button(page, 'Continue').click();
}

export const resident = {
  /** The heading of the map, for example "Mostly clean" and "1 spot nearby". */
  waste: (page: Page) => page.locator('[data-level]').filter({ visible: true }),
  /** Takes a photo with the camera button that is on screen: Log waste, Take photo, Log another or Retake. */
  takePhoto: (page: Page, name: 'Log waste' | 'Take photo' | 'Log another' | 'Retake') => page.locator('label', { hasText: name }).filter({ visible: true }).locator('input[type=file]').setInputFiles(PHOTO),
  placeFound: (page: Page) => expect(onScreen(page, 'Place found')).toBeVisible(),
  send: (page: Page) => button(page, 'Send').click(),
  sameOne: (page: Page) => button(page, 'Same one').click(),
  backToMap: (page: Page) => button(page, 'Back to the map').click(),
  key: (page: Page) => page.getByRole('dialog', { name: 'What the marks mean' }),
  openKey: (page: Page) => button(page, 'What the marks mean').click(),
  mySpots: (page: Page) => page.getByRole('region', { name: 'Your spots' }).getByRole('listitem'),
  async sendFeedback(page: Page, about: string, comment: string) {
    await page.getByText(about, { exact: true }).click();
    await page.getByLabel('Your comment').fill(comment);
    await button(page, 'Send').click();
  },
};

export const admin = {
  /** From the resident map to the admin side, by the last row of About. The shared build asks for the passcode here. */
  async open(page: Page) {
    await expect(resident.waste(page)).toBeVisible(); // the map has loaded, so this phone's own sign-in is done
    await page.getByRole('link', { name: 'About' }).filter({ visible: true }).click();
    await button(page, 'Team sign-in').click();
  },
  backToMap: (page: Page) => button(page, 'Map').click(),
  tab: (page: Page, name: 'To check' | 'On the street') => button(page, new RegExp(`^${name}`)),
  /** Real spots only. The sample data has a few still waiting to be checked, and those say they are tests. */
  spots: (page: Page) => page.getByRole('main').getByRole('listitem').filter({ hasText: /Logged/, hasNotText: 'Test spot', visible: true }),
  press: (page: Page, name: 'Large' | 'Hard' | 'Approve' | 'Reject' | 'Still there' | 'Cleaned up' | 'Mark as test') => admin.spots(page).first().getByRole('button', { name, exact: true }).click(),
  more: (page: Page) => button(page, /^More/).click(),
  async goTo(page: Page, name: 'Spots' | 'Feedback' | 'Live log' | 'Heat maps' | 'Settings') {
    await admin.more(page);
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  },
  testSpots: (page: Page) => page.getByRole('switch', { name: 'Show test spots' }),
};

/** The number in a tile, found by the words above it. */
export const figure = (page: Page, label: string) => onScreen(page, new RegExp(`^${label}$`)).locator('xpath=following-sibling::p');
