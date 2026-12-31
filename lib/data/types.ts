// Shared types for the WSTED demo. Field names match docs/API.md and the architecture doc.

export type Role = 'resident' | 'contractor' | 'volunteer' | 'admin';

export type TagStatus =
  | 'reported'
  | 'open'
  | 'overdue'
  | 'assigned'
  | 'on_site'
  | 'cleaned'
  | 'not_cleanable'
  | 'rejected';

export type DropoffStatus = 'available' | 'full' | 'out_of_service';

export type TagSize = 'small' | 'medium' | 'large';
/** How hard a spot is to clean, set by an admin: a bag will do, a scraper or water, a crew. */
export type TagCleaning = 'easy' | 'tricky' | 'hard';
export interface TagRating { size: TagSize; cleaning: TagCleaning }
export type TagSurface = 'sidewalk' | 'tree_pit' | 'grass' | 'curb';
export type FeedbackKind = 'broken' | 'idea' | 'wrong_spot' | 'privacy' | 'other';
export type ClosedReason = 'not_found' | 'inaccessible' | 'hazardous';

export interface Point {
  lat: number;
  lng: number;
  accuracyM?: number;
}

export interface Profile {
  id: string;
  role: Role;
  displayName: string;
  zoneId?: string;
  onShift?: boolean;
  volunteerRadiusM?: number;
  /** When the volunteer accepted the code of conduct (R8). */
  volunteerAcceptedAt?: string;
  reportCount: number;
  /** Which version of the terms this account agreed to, and when. */
  termsVersion?: string;
  termsAcceptedAt?: string;
  /** A real person's own account in the shared build (one per device), not a generated demo account. */
  live?: boolean;
  /** A crew member with a code of their own (Settings, Crew). Not the older demo crew accounts. */
  crew?: boolean;
}

/** One comment from the Feedback form. Only admins read it. */
export interface Feedback {
  id: string;
  kind: FeedbackKind;
  text: string;
  at: string;
  /** The phone's own account, so a comment can be matched to its logs, e.g. when someone asks to have them removed. */
  userId: string;
  /** When an admin marked it done. */
  doneAt?: string;
}

/** What the admin list shows: the comment and the account's made-up name ("Neighbor 3F2A"). */
export interface FeedbackRow extends Feedback { from: string }

export interface Zone {
  id: string;
  name: string;
  /** Closed ring of [lng, lat] pairs, first point repeated last. */
  polygon: [number, number][];
  overdueMinutes: number;
}

/** The 311 request types that fit pet waste: a one-off, a place dog walkers leave it often, a park. */
export type CityRequestKind = 'owner' | 'walker' | 'park';
/** A 311 request an admin says they filed. WSTED never sends one itself. */
export interface CityRequest {
  kind: CityRequestKind;
  /** The city's own number, "311-12345678". Missing until the admin has it. */
  number?: string;
  sentAt: string;
  sentBy: string;
}

export interface Tag {
  id: string;
  point: Point;
  h3: string;
  zoneId: string;
  status: TagStatus;
  size?: TagSize;
  cleaning?: TagCleaning;
  surface?: TagSurface;
  /** Not real waste. Unset: a sample counts as a test, a spot from a phone counts as real (lib/rules/spots.ts). */
  test?: boolean;
  reporterId: string;
  assigneeId?: string;
  claimedUntil?: string;
  createdAt: string;
  assignedAt?: string;
  cleanedAt?: string;
  closedReason?: ClosedReason;
  closedNote?: string;
  duplicateCount: number;
  /** The accounts that pressed "Same one", so each counts once. Only admins get this field. */
  confirmedBy?: string[];
  /** When an admin looked at the report and approved it. */
  checkedAt?: string;
  /** The last time an admin looked and the waste was still there. */
  stillThereAt?: string;
  /** The crew said their phone's location was wrong and went ahead without the distance check. Admins see it in the Live log. */
  locationDisputed?: boolean;
  /** The number chalked or stenciled beside it. Only admins get this field. */
  spotNumber?: number;
  /** The building it belongs to. Only admins get this field. */
  buildingId?: string;
  /** An admin filed this spot on 311 by hand. Only admins get this field. */
  cityRequest?: CityRequest;
  /** A real report made through the app, not generated demo data. Kept by Reset demo in the shared build. */
  live?: boolean;
}

export interface Dropoff {
  id: string;
  name: string;
  point: Point;
  zoneId: string;
  status: DropoffStatus;
  lastServicedAt?: string;
}

export type DropoffLogKind = 'drop' | 'full_report' | 'serviced';

export interface DropoffLog {
  id: string;
  dropoffId: string;
  userId: string;
  kind: DropoffLogKind;
  bags: number;
  at: string;
}

export type PhotoKind = 'before' | 'after' | 'service';

export interface Photo {
  id: string;
  tagId?: string;
  dropoffId?: string;
  kind: PhotoKind;
  /** Taken by the crew, so it is kept longer than a resident's (RULES.crewPhotoKeepMinutes). */
  byCrew?: true;
  blob?: Blob;
  /** Shared build: a short-lived link to the stored photo, turned into `blob` before it reaches a screen. */
  url?: string;
  point: Point;
  takenAt: string;
}

export type EventSubject = 'tag' | 'dropoff';

export interface StatusEvent {
  id: string;
  subject: EventSubject;
  subjectId: string;
  actorId: string;
  from: TagStatus | DropoffStatus | null;
  to: TagStatus | DropoffStatus;
  at: string;
  meta?: Record<string, unknown>;
}

export type NotificationType =
  | 'new_tag'
  | 'tag_dispatched'
  | 'tag_overdue'
  | 'dropoff_full'
  | 'tag_cleaned'
  | 'not_cleanable';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  tagId?: string;
  dropoffId?: string;
  at: string;
  readAt?: string;
}

export interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Period {
  from: string;
  to: string;
}

/** What the public map may show: no photos, no reporter. */
export interface PublicTag {
  id: string;
  point: Point;
  status: TagStatus;
  createdAt: string;
  cleanedAt?: string;
  stillThereAt?: string;
  size?: TagSize;
  /** An admin rated it hard to clean. */
  steerClear?: boolean;
  /** Not real waste, so drawn differently and never counted. */
  test?: boolean;
}

/** Settings every phone shares. One row, id 'map'. */
export interface MapSettings {
  id: 'map';
  showTests: boolean;
  changedAt: string;
  changedBy: string;
}

/** A building the team cleans for. Only admins see the list. */
export interface Building { id: string; name: string }

/** The list of buildings: one row in settings, id 'buildings', so it needs no table of its own. */
export interface BuildingList { id: 'buildings'; list: Building[] }

/** One person on the crew, as stored: never sent to a phone, because of the hash. */
export interface CrewRecord { id: string; name: string; codeHash: string; addedAt: string }
export type CrewMember = Omit<CrewRecord, 'codeHash'>;
/** One row in settings, id 'crew'. */
export interface CrewList { id: 'crew'; list: CrewRecord[] }
/** The next chalk number, and the ones crew members hold but have not used. One row in settings, id 'numbers'. */
export interface ChalkNumbers { id: 'numbers'; next: number; held: Record<string, number> }
export type SettingsRow = MapSettings | BuildingList | CrewList | ChalkNumbers;

/** What the crew sees of a spot still on the street. */
export interface CrewSpot extends Pick<Tag, 'id' | 'point' | 'zoneId' | 'spotNumber' | 'size' | 'cleaning' | 'createdAt' | 'stillThereAt'> {
  test: boolean;
  /** The crew member who logged it. Missing for a neighbor's report. */
  loggedBy?: string;
}

/** What an admin can write on a spot. A missing field stays as it is; null takes the label off. */
export interface SpotLabels { spotNumber?: number | null; buildingId?: string | null }

/** A photo set the team took to test the AI photo check. Kept apart from spots: no place on the map, no events, no counts. */
export type TrainingKind = 'waste' | 'no_waste' | 'unclear';
export type TrainingPlace = 'sidewalk' | 'tree_pit' | 'curb' | 'park' | 'private';
/** What is in the second photo to show size. */
export type TrainingMarker = 'plate' | 'shoe';
export type TrainingShot = 'plain' | 'marker';
/** 'unsure': the photo doesn't show enough to say. */
export interface TrainingAnswer { size: TagSize | 'unsure'; cleaning: TagCleaning | 'unsure' }
export interface TrainingRating extends TrainingAnswer { by: string; at: string }
export type TrainingSet = 'tuning' | 'final';

export interface TrainingDetails {
  kind: TrainingKind;
  place?: TrainingPlace;
  wet: boolean;
  dark: boolean;
  /** Waste only: the widest point by tape measure, and how many pieces. */
  inches?: number;
  pieces?: number;
  marker?: TrainingMarker;
}

export interface TrainingSpot extends TrainingDetails {
  id: string;
  takenAt: string;
  /** Who took the photos and rated first: initials, not an account. */
  by: string;
  /** Waste only. The first two are made without seeing each other. */
  ratings: TrainingRating[];
  /** What the raters settled on. Unset until then; never set for photos without waste or too unclear to judge. */
  answer?: TrainingAnswer;
  /** Unset until the photos are split. */
  set?: TrainingSet;
  /** Shared build: where each file is. Browser build: the photos themselves. */
  files: Partial<Record<TrainingShot, string | Blob>>;
}

/** What the admin page lists. While a second rating is due, the first one and the measurements stay on the server. */
export interface TrainingRow extends Omit<TrainingSpot, 'files'> {
  shots: TrainingShot[];
  state: 'second' | 'differ' | 'settled';
}
export interface TrainingPhoto { shot: TrainingShot; blob?: Blob; url?: string }

/** The admin's switch: are test spots on everyone's map, and how many there are. */
export interface TestSpots { shown: boolean; count: number }

/** What the 311 draft starts from. Admins only. */
export interface CityFacts {
  /** When this place was reported in the last two weeks, this spot included, oldest first. */
  reportedAt: string[];
  /** A guess at the address for the admin to confirm. Missing when there is none. */
  address?: string;
}

export interface SeedData {
  zones: Zone[];
  profiles: Profile[];
  dropoffs: Dropoff[];
  tags: Tag[];
  events: StatusEvent[];
  dropoffLogs: DropoffLog[];
}
