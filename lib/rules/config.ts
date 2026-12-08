// Every rule default lives here. Screens and stores read these; nothing is hard-coded elsewhere.
export const RULES = {
  duplicateRadiusM: 15,
  duplicateWindowMinutes: 24 * 60,
  onSiteRadiusM: 25,
  overdueMinutes: 360,
  overdueRealertMinutes: 120,
  /** A tag turns from new (black) to aging (blue) on the map after this long. */
  agingMinutes: 120,
  defaultVolunteerRadiusM: 300,
  claimHoldMinutes: 30,
  cleanedFadeMinutes: 24 * 60,
  newReporterModeration: 3,
  reportRateLimitPerHour: 10,
  h3Resolution: 10,
  minCleanupsForHexMedian: 3,
  repeatHotspotDays: 4,
} as const;

export type Rules = typeof RULES;
