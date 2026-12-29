// The one interface screens use for data. Frozen after Phase 1: change it only with a note in the PR.
// Story IDs refer to the PRD; see docs/API.md for the full table.
import type {
  AppNotification, Bounds, Building, BuildingInput, ClosedReason, CrewMember, CrewRounds, CrewSpot, Dropoff, DropoffLog, DropoffStatus, FeedbackKind, FeedbackRow, HandoverInput, HandoverRow, HandoverStatus, JobSheet, Period, Photo, Point, Profile, PublicTag, Round,
  SpotLabels, StatusEvent, Tag, TagRating, TagSize, TagSurface, TestSpots, Zone,
} from './types';
import type { Metrics } from '@/lib/rules/metrics';
import type { BuildingReport } from '@/lib/rules/buildingReport';

export type HeatmapLayer = 'volume' | 'cleanups' | 'median_minutes';
export interface HeatCell { h3: string; value: number }

/** All the Heat maps page shows, worked out from one read of the history. */
export interface HeatmapReport { cells: HeatCell[]; overall: Metrics; byZone: { zone: Zone; m: Metrics }[] }

export interface NeighborhoodStats {
  cleaned: number;
  cleanedByNeighbors: number;
  bagsDroppedOff: number;
}

export interface MyReport { tag: Tag; minutesToClean: number | null }

export interface QueueItem {
  kind: 'tag' | 'dropoff';
  tag?: Tag;
  dropoff?: Dropoff;
  distanceM?: number;
  ageMinutes: number;
}

export type Channel = 'tags' | 'dropoffs' | 'notifications' | 'profiles' | 'zones' | 'feedback' | 'session' | 'all';

export interface MetricsFilters { zoneId?: string }
export interface ChangeMessage { channel: Exclude<Channel, 'all'>; id?: string }

/** 'open': no passcode in this build (browser only). Shared build: 'locked' until this phone enters the team passcode. */
export type TeamAccess = 'open' | 'locked' | 'unlocked';

export interface DataStore {
  // Session (demo: pick an account; Supabase: magic link)
  whoami(): Promise<Profile | null>;
  signInAs(userId: string): Promise<Profile>;
  signOut(): Promise<void>;
  /** May this phone act as crew or admin? The server decides; screens only use this to choose what to show. */
  teamAccess(): Promise<TeamAccess>;
  unlockTeam(passcode: string): Promise<void>;
  /** Forgets the passcode on this phone, e.g. before handing it back. */
  lockTeam(): Promise<void>;
  /** Everyone, one role, or just the accounts named in `ids`. */
  listProfiles(role?: Profile['role'], ids?: string[]): Promise<Profile[]>;

  // Resident (R1–R8)
  /** `requestId`: a UUID the phone makes for one report. Sending the same one again returns the first report, never a second. */
  createTag(input: { photo?: Blob; point: Point; size?: TagSize; surface?: TagSurface; test?: boolean; requestId?: string }): Promise<Tag>;
  /** Active tags nearby, as public records: no reporter, nothing awaiting moderation. */
  checkDuplicate(point: Point): Promise<PublicTag[]>;
  /** Returns the public record: whoever confirms never learns who reported it. */
  confirmDuplicate(tagId: string): Promise<PublicTag & { duplicateCount: number }>;
  /** Test spots are left out unless an admin has them on. A phone always gets its own. */
  listPublicMap(bounds?: Bounds): Promise<{ tags: PublicTag[]; dropoffs: Dropoff[] }>;
  listMyReports(): Promise<MyReport[]>;
  logDrop(dropoffId: string, point: Point, bags?: number): Promise<DropoffLog>;
  reportFull(dropoffId: string): Promise<Dropoff>;
  neighborhoodStats(period: Period): Promise<NeighborhoodStats>;
  /** Turning volunteering on needs the code of conduct accepted (R8) and, in the shared build, the team passcode. */
  setVolunteer(on: boolean, acceptedCodeOfConduct?: boolean): Promise<Profile>;

  /** Records which version of the terms this phone agreed to. */
  acceptTerms(version: string): Promise<void>;
  /** A comment for the WSTED team. Up to 5 an hour from one phone. */
  sendFeedback(input: { kind: FeedbackKind; text: string }): Promise<void>;

  // Contractor and volunteer (C1–C7, V1–V3)
  setShift(on: boolean): Promise<Profile>;
  listQueue(from?: Point): Promise<QueueItem[]>;
  assignTag(tagId: string, userId: string): Promise<Tag>;
  claimTag(tagId: string): Promise<Tag>;
  /** The assignee hands a tag back: Assigned to Open. */
  releaseTag(tagId: string): Promise<Tag>;
  /** `locationWrong`: the phone's location is off, so skip the distance check, flag the tag and require an after photo. */
  arrive(tagId: string, point: Point, opts?: { locationWrong?: boolean }): Promise<Tag>;
  confirmClean(tagId: string, photo: Blob | undefined, point: Point): Promise<Tag>;
  closeNotCleanable(tagId: string, reason: ClosedReason, note?: string): Promise<Tag>;
  serviceDropoff(dropoffId: string, photo: Blob | undefined, bags: number, point: Point): Promise<Dropoff>;
  listNotifications(): Promise<AppNotification[]>;
  /** Marks the given notifications read, or all of the signed-in user's when ids is omitted. */
  markNotificationsRead(ids?: string[]): Promise<number>;

  // Crew (1.3): one profile that logs and cleans, with chalk numbers. Off until NEXT_PUBLIC_CREW_MODE is on.
  /** Checks a crew member's own code and signs them in on this phone. */
  enterCrewCode(code: string): Promise<Profile>;
  /** The crew member this phone is signed in as, also in a new tab. */
  getCrewMember(): Promise<Profile | null>;
  leaveCrew(): Promise<void>;
  /** The number to chalk next. It stays theirs until they use it. */
  getCrewNumber(): Promise<number>;
  /** One photo, one number, one place: no approval, no "same one?" question. `requestId` as in createTag. */
  logSpot(input: { photo: Blob; point: Point; spotNumber: number; requestId?: string; test?: boolean; roundId?: string }): Promise<CrewSpot>;
  /** Real spots still on the street, wherever they are. */
  listCrewSpots(): Promise<CrewSpot[]>;
  /** Straight from open to cleaned, within 25 m. `spotNumber` numbers a spot that has none. */
  cleanSpot(tagId: string, input: { photo: Blob; point: Point; spotNumber?: number; locationWrong?: boolean; roundId?: string }): Promise<void>;
  /** Buildings by name, and the round this person has open. A spot sent with that round's id joins its building. */
  getCrewRounds(): Promise<CrewRounds>;
  /** One round at a time for each person. Starting the same one again changes nothing. */
  startRound(buildingId: string): Promise<Round>;
  /** Null when none was open, so pressing it again is not an error. */
  finishRound(): Promise<Round | null>;
  /** The waste is gone, or can't be reached. */
  closeSpot(tagId: string, reason: ClosedReason): Promise<void>;
  /** The admin's list, under Settings. A code is shown once, when it is made. */
  listCrew(): Promise<CrewMember[]>;
  addCrew(name: string): Promise<{ member: CrewMember; code: string }>;
  renewCrewCode(id: string): Promise<{ member: CrewMember; code: string }>;
  /** Ends their sign-in. What they logged and cleaned keeps their name. */
  removeCrew(id: string): Promise<void>;

  // Shared reads (permission-checked: admin, the assignee, or the reporter)
  getTag(tagId: string): Promise<Tag>;
  /** Photos of a tag or drop-off, for the crew and admins only (A5, C4, C5). Never for public views. */
  listPhotos(ref: { tagId?: string; dropoffId?: string }): Promise<Photo[]>;

  // Admin (A1–A8)
  listTags(filter?: { statuses?: Tag['status'][]; ids?: string[] }): Promise<Tag[]>;
  listDropoffs(): Promise<Dropoff[]>;
  /** Drops, full reports and services, newest first (A7 bag totals and service history). */
  listDropoffLogs(filter?: { dropoffId?: string; period?: Period }): Promise<DropoffLog[]>;
  listZones(): Promise<Zone[]>;
  listEvents(period?: Period): Promise<StatusEvent[]>;
  /** Approve: an admin has looked and it is real, and may rate it. Reject: it comes off the map. Works on a report that already shows. */
  moderate(tagId: string, decision: 'approve' | 'reject', reason?: 'spam' | 'duplicate', rating?: TagRating): Promise<Tag>;
  /** Marks a spot as a test, which also counts as checked, or as real again. */
  markTest(tagId: string, test: boolean): Promise<Tag>;
  getTestSpots(): Promise<TestSpots>;
  /** Puts test spots on everyone's map, or takes them off. */
  setTestSpots(shown: boolean): Promise<void>;
  /**
   * An admin saw that the waste is gone. The person who reported it hears about it. `after`: a photo of the clean spot
   * and where the phone was. Too far away does not stop it; the Live log says so.
   */
  markCleaned(tagId: string, after?: { photo: Blob; point?: Point }): Promise<Tag>;
  /** An admin looked and the waste is still there. The status stays; the map shows when. */
  markStillThere(tagId: string): Promise<Tag>;
  /** Buildings the team cleans for, by name. */
  listBuildings(): Promise<Building[]>;
  /** Adds a building, or changes the one with this id: a missing field stays, an empty one is taken off. */
  saveBuilding(input: BuildingInput): Promise<Building>;
  /** Writes the chalk number and the building on a spot, cleaned ones included. */
  labelSpot(tagId: string, labels: SpotLabels): Promise<Tag>;
  /** One building in one New York month, 'YYYY-MM', or the week from a Monday, 'YYYY-MM-DD'. Real spots only. */
  getBuildingReport(buildingId: string, period: string): Promise<BuildingReport>;
  // Handover (1.7): passing a building to another cleaning company. Off until NEXT_PUBLIC_HANDOVER is on.
  /** Newest first. */
  listHandovers(): Promise<HandoverRow[]>;
  /** Adds one, or replaces all that was filled in on the one with this id. A change to the permission switches its link off. */
  saveHandover(input: HandoverInput): Promise<HandoverRow>;
  /** Anything past 'draft' needs the building's permission on record. */
  setHandoverStatus(id: string, status: HandoverStatus): Promise<HandoverRow>;
  /** A new private link; an older one stops working. The token is shown once. Refused without permission. */
  makeHandoverLink(id: string): Promise<{ handover: HandoverRow; token: string }>;
  endHandoverLink(id: string): Promise<HandoverRow>;
  /** Deletes the record, and its link with it. */
  deleteHandover(id: string): Promise<void>;
  /** The job sheet as the company would see it, for an admin to check first. */
  getJobSheetPreview(id: string): Promise<JobSheet>;
  /** Anyone who holds the link. An unknown, expired or switched-off link all answer the same way. */
  getJobSheet(token: string): Promise<JobSheet>;
  /** Comments from the Feedback form, newest first. */
  listFeedback(): Promise<FeedbackRow[]>;
  markFeedbackDone(id: string, done: boolean): Promise<void>;
  deleteFeedback(id: string): Promise<void>;
  upsertZone(zone: Zone): Promise<Zone>;
  /** Adds or moves a drop-off. Status is not set here; use setDropoffStatus. */
  upsertDropoff(dropoff: Omit<Dropoff, 'status' | 'lastServicedAt'> & { status?: DropoffStatus }): Promise<Dropoff>;
  /** Admin status change through the state machine, e.g. out of service and back (A7). */
  setDropoffStatus(dropoffId: string, status: DropoffStatus): Promise<Dropoff>;
  metrics(period: Period, filters?: MetricsFilters): Promise<Metrics>;
  heatmap(layer: HeatmapLayer, period: Period): Promise<HeatCell[]>;
  heatmapReport(layer: HeatmapLayer, period: Period): Promise<HeatmapReport>;
  exportCsv(period: Period): Promise<string>;

  // Jobs (on a schedule in the shared build, app/api/jobs; by the admin tab in the browser build)
  runOverdueScan(): Promise<number>;
  runClaimExpiry(): Promise<number>;

  // Live updates
  subscribe(channel: Channel, handler: (msg: ChangeMessage) => void): () => void;

  // Demo controls
  resetDemo(): Promise<void>;
  simulate(on: boolean): Promise<void>;
}
