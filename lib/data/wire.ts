// How DataStore calls travel between a phone and the server in the shared build.
import type { DataStore } from './DataStore';

export type RemoteMethod = Exclude<keyof DataStore, 'subscribe'>;

/** Every DataStore method the server will run. Live updates (subscribe) go through Supabase Realtime instead. */
export const REMOTE_METHODS: RemoteMethod[] = [
  'whoami', 'signInAs', 'signOut', 'teamAccess', 'unlockTeam', 'lockTeam', 'listProfiles',
  'createTag', 'checkDuplicate', 'confirmDuplicate', 'listPublicMap', 'listMyReports', 'logDrop', 'reportFull',
  'neighborhoodStats', 'setVolunteer', 'acceptTerms', 'sendFeedback',
  'setShift', 'listQueue', 'assignTag', 'claimTag', 'releaseTag', 'arrive', 'confirmClean', 'closeNotCleanable',
  'serviceDropoff', 'listNotifications', 'markNotificationsRead',
  'getTag', 'listPhotos',
  'listTags', 'listDropoffs', 'listDropoffLogs', 'listZones', 'listEvents', 'moderate', 'markCleaned', 'markStillThere', 'markTest', 'getTestSpots', 'setTestSpots', 'listBuildings', 'saveBuilding', 'labelSpot', 'getBuildingReport',
  'listHandovers', 'saveHandover', 'setHandoverStatus', 'makeHandoverLink', 'endHandoverLink', 'deleteHandover', 'getJobSheetPreview', 'getJobSheet',
  'enterCrewCode', 'getCrewMember', 'leaveCrew', 'getCrewNumber', 'logSpot', 'listCrewSpots', 'cleanSpot', 'closeSpot', 'listCrew', 'addCrew', 'renewCrewCode', 'removeCrew', 'getCrewRounds', 'startRound', 'finishRound', 'listFeedback', 'markFeedbackDone', 'deleteFeedback', 'upsertZone', 'upsertDropoff',
  'setDropoffStatus', 'metrics', 'heatmap', 'heatmapReport', 'exportCsv',
  'runOverdueScan', 'runClaimExpiry', 'resetDemo', 'simulate',
];

/**
 * What a phone may call without the team passcode. A list of what is allowed, not of what is blocked: a method added
 * later is closed until someone puts it here. signInAs and setVolunteer have their own passcode checks on the server.
 */
export const PUBLIC_METHODS: RemoteMethod[] = [
  'whoami', 'signInAs', 'signOut', 'teamAccess', 'unlockTeam', 'lockTeam',
  'createTag', 'checkDuplicate', 'confirmDuplicate', 'listPublicMap', 'listMyReports', 'logDrop', 'reportFull',
  'neighborhoodStats', 'setVolunteer', 'listNotifications', 'markNotificationsRead', 'getTag',
  'listDropoffs', 'listZones', 'acceptTerms', 'sendFeedback',
  'enterCrewCode', 'getCrewMember', 'leaveCrew',
  'getJobSheet', // the token in the link is the key
];

/** What a signed-in crew member may call on top. Nothing here changes settings, rejects a report or exports data. */
export const CREW_METHODS: RemoteMethod[] = ['getCrewNumber', 'logSpot', 'listCrewSpots', 'cleanSpot', 'closeSpot', 'listPhotos', 'getCrewRounds', 'startRound', 'finishRound'];

/** Refused to everyone while CREW_MODE is off (lib/ui/features.ts). */
export const CREW_MODE_METHODS: RemoteMethod[] = [
  'enterCrewCode', 'getCrewMember', 'leaveCrew', 'getCrewNumber', 'logSpot', 'listCrewSpots', 'cleanSpot', 'closeSpot', 'listCrew', 'addCrew', 'renewCrewCode', 'removeCrew',
  'getCrewRounds', 'startRound', 'finishRound',
];
/** Refused to everyone while SHOW_BUILDINGS is off. */
export const BUILDING_METHODS: RemoteMethod[] = ['listBuildings', 'saveBuilding', 'getBuildingReport', 'getCrewRounds', 'startRound', 'finishRound'];
/** Refused to everyone while HANDOVER is off. */
export const HANDOVER_METHODS: RemoteMethod[] = [
  'listHandovers', 'saveHandover', 'setHandoverStatus', 'makeHandoverLink', 'endHandoverLink', 'deleteHandover', 'getJobSheetPreview', 'getJobSheet',
];

/**
 * Only the crew, volunteer and drop-off screens use these. While those are parked (SHOW_CREW in lib/ui/features.ts),
 * the server refuses them to everyone, so hiding a screen also closes what it could do.
 */
export const PARKED_METHODS: RemoteMethod[] = [
  'logDrop', 'reportFull', 'neighborhoodStats', 'setVolunteer',
  'setShift', 'listQueue', 'assignTag', 'claimTag', 'releaseTag', 'arrive', 'confirmClean', 'closeNotCleanable', 'serviceDropoff',
  'listDropoffLogs', 'upsertDropoff', 'setDropoffStatus',
];

export const needsPasscode = (method: RemoteMethod) => !PUBLIC_METHODS.includes(method);

export interface WireBlob { __blob: string; type: string }

const isWireBlob = (v: unknown): v is WireBlob => !!v && typeof v === 'object' && typeof (v as WireBlob).__blob === 'string';

/** Server side: turns { __blob } values back into Blobs, at any depth. */
export function decodeArgs(args: unknown[]): unknown[] {
  const walk = (v: unknown): unknown => {
    if (isWireBlob(v)) return new Blob([Buffer.from(v.__blob, 'base64')], { type: v.type || 'image/jpeg' });
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return args.map(walk);
}

/** Phone side: turns Blobs into { __blob } values after `prepare` (EXIF stripping) runs on each one. */
export async function encodeArgs(args: unknown[], prepare: (b: Blob) => Promise<Blob>): Promise<unknown[]> {
  const walk = async (v: unknown): Promise<unknown> => {
    if (typeof Blob !== 'undefined' && v instanceof Blob) {
      const clean = await prepare(v);
      const bytes = new Uint8Array(await clean.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { __blob: btoa(bin), type: clean.type || 'image/jpeg' } satisfies WireBlob;
    }
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await walk(x)])));
    return v;
  };
  return Promise.all(args.map(walk));
}
