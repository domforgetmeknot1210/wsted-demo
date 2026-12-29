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
  /** Photos are deleted this long after they are sent. The terms promise about a day (lib/rules/terms.ts), so change both together. */
  photoKeepMinutes: 24 * 60,
  /** Photos the crew took. The spot's place, times and names stay after the photo goes. */
  crewPhotoKeepMinutes: 30 * 24 * 60,
  /** Photos the team takes to test the AI photo check (Admin, Training photos). Nothing here affects residents. */
  training: {
    /** The hole in the size plate that goes in the second photo. Change it here if the plate changes. */
    plateHoleInches: 8,
    /** Someone else rates each spot without seeing the first answer. False: one person's rating is enough. */
    secondRater: true,
    maxInches: 120,
    maxPieces: 99,
    /** Share of settled photos set aside for the final score: 50 of 80 spots, 12 of 20 other photos. */
    finalShare: { waste: 50 / 80, other: 12 / 20 },
    /** How many of each the collection plan asks for. */
    goals: {
      size: { small: 30, medium: 30, large: 20 },
      cleaning: { easy: 30, tricky: 30, hard: 20 },
      place: { sidewalk: 25, tree_pit: 20, curb: 15, park: 10, private: 10 },
      kind: { waste: 80, no_waste: 10, unclear: 10 },
      dark: 15,
      wet: 15,
      /** Spots this close to the line between small and medium, in inches, where the check goes wrong most. */
      nearLine: { from: 6, to: 10, count: 20 },
    },
  },
  h3Resolution: 10,
  /** The waste card on the resident map counts spots this close: about a 5-minute walk. */
  wasteNearM: 400,
  /** How many of those spots start each level: mostly clean, watch your step, heavy. */
  wasteLevels: [1, 4, 10],
  minCleanupsForHexMedian: 3,
  repeatHotspotDays: 4,
  /**
   * Photo check: waste no wider than this is small, one bagged hand; wider is medium. A proposal, not settled yet: change
   * it here and the suggestions, the words under the ratings and the tests follow.
   */
  oneGrabInches: 8,
  /**
   * Photo check: the score it has to reach on rated photos it was never tuned on before anyone turns it on, for waste, size
   * and cleaning each. A proposal, not settled yet.
   */
  photoCheckPass: { share: 0.9, photos: 45 },
  /** 311 drafts: this many reports within this distance and this many days make a repeat spot. */
  cityRepeatReports: 3,
  cityRepeatDays: 14,
  cityRepeatRadiusM: 25,
  /** Whose midnight starts a new day when days are counted. */
  timeZone: 'America/New_York',
} as const;

export type Rules = typeof RULES;
