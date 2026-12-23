// Shared by the end-to-end tests: a stand-in for the map server, and a check that the security headers block nothing.
import { expect, type BrowserContext, type Page } from '@playwright/test';

export const PHOTO = 'public/brand/icon-192.png';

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

export const viewAs = (page: Page, role: string) => page.getByLabel('Demo · view as').selectOption(role);
export const takePhoto = (page: Page) => page.locator('input[type=file]').setInputFiles(PHOTO);
