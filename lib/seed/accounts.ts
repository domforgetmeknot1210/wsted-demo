// Demo account ids. Kept apart from the generator so the client bundle can import them cheaply.
export const DEMO_ACCOUNTS = {
  resident: 'resident-1',
  contractor: 'contractor-1',
  volunteer: 'volunteer-1',
  admin: 'admin',
} as const;

/**
 * Where "Use demo location" puts a resident when no target is selected: inside the demo contractor's
 * zone (North Side) and clear of every active seeded tag, so a new report alerts the demo contractor
 * and is never flagged as a duplicate. tests/seed/demo-spot.test.ts holds it to that.
 */
export const DEMO_SPOT = { lat: 40.7192, lng: -73.9522, accuracyM: 5 } as const;
