// Every rule default lives here. Screens and stores read these; nothing is hard-coded elsewhere.
export const RULES = {
  duplicateRadiusM: 15,
  duplicateWindowMinutes: 24 * 60,
  onSiteRadiusM: 25,
  /** Phones report how far off a GPS fix may be. The on-site check gives that much leeway, up to this many metres. */
  onSiteAccuracyAllowanceM: 25,
  overdueMinutes: 360,
  overdueRealertMinutes: 120,
  /** A tag turns from new (black) to aging (yellow) on the map after this long. */
  agingMinutes: 120,
  defaultVolunteerRadiusM: 300,
  claimHoldMinutes: 30,
  cleanedFadeMinutes: 24 * 60,
  /** On-time target: share of tags a zone should clean within its overdue threshold. Below it, the zone is flagged. */
  onTimeTarget: 0.9,
  /** How many of a new reporter's first reports wait for an admin before they show. 0: every report shows right away, and an admin checks it after (Dom, Dec 22). */
  newReporterModeration: 0,
  reportRateLimitPerHour: 10,
  /** Shared build: reports one network address can send in an hour, whatever phone ids it uses. Well above the limit for one phone, because phone carriers and shared Wi-Fi put many people behind one address. */
  reportsPerAddressPerHour: 60,
  /** Comments one phone can send in an hour, to keep out spam. */
  feedbackPerHour: 5,
  feedbackMaxLength: 1000,
  /** Bags one resident can log in one drop, and one crew service can record. Larger values are capped. */
  maxBagsPerDrop: 10,
  maxBagsPerService: 100,
  /** The highest number an admin can give a spot, to match the chalk or stencil beside it. */
  maxSpotNumber: 9999,
  crewNameMaxLength: 30,
  /** A round can be busy, so crew have no 10 an hour limit. This one only stops a runaway phone. */
  crewReportsPerHour: 30,
  buildingNameMaxLength: 60,
  buildingAddressMaxLength: 120,
  /** Contact and access notes, each. */
  buildingNotesMaxLength: 500,
  outlineMaxCorners: 24,
  /** A round open longer than this had its Finish forgotten: it counts as a visit, without a time. */
  roundMaxMinutes: 240,
  /** Spots this close to one another are one trouble spot on the building report. */
  clusterRadiusM: 10,
  /** When the city starts checking sidewalks at homes, New York time: 8 to 9 AM and 6 to 7 PM, every day. */
  cityCheckHours: [8, 18],
  /** 1.7: how long a job sheet's private link works, how far back the sheet looks, and how many spots show photos on it. */
  jobSheetLinkDays: 14,
  jobSheetWeeks: 8,
  jobSheetPhotoSpots: 12,
  handoverNoteMaxLength: 500,
  maxVisitMinutes: 600,
  /** In whole dollars. Only stops a slip of the finger. */
  maxHandoverFee: 100_000,
  /** Photos are deleted this long after they are sent. The terms promise about a day (lib/rules/terms.ts), so change both together. */
  photoKeepMinutes: 24 * 60,
  /** Photos the crew took. The spot's place, times and names stay after the photo goes. */
  crewPhotoKeepMinutes: 30 * 24 * 60,
  h3Resolution: 10,
  /** The waste card on the resident map counts spots this close: about a 5-minute walk. */
  wasteNearM: 400,
  /** How many of those spots start each level: mostly clean, watch your step, heavy. */
  wasteLevels: [1, 4, 10],
  minCleanupsForHexMedian: 3,
  repeatHotspotDays: 4,
  /** Whose midnight starts a new day when days are counted. */
  timeZone: 'America/New_York',
} as const;

export type Rules = typeof RULES;
