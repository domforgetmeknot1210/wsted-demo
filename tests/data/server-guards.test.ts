// The shared build's server-side guards: who a request acts as, which photos are accepted, and how calls travel.
import { describe, expect, it } from 'vitest';
import { checkPhoto, ownProfileId, pickActor } from '@/lib/server/hosted';
import { decodeArgs, encodeArgs, REMOTE_METHODS } from '@/lib/data/wire';
import type { Profile } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';

const own: Profile = { id: 'res-aaaa', role: 'resident', displayName: 'Me', reportCount: 0, live: true };
const admin: Profile = { id: 'admin', role: 'admin', displayName: 'Demo Admin', reportCount: 0 };
const contractor: Profile = { id: 'contractor-1', role: 'contractor', displayName: 'Ravi N.', reportCount: 0, zoneId: 'north-side' };
const otherPhoneVolunteer: Profile = { id: 'res-bbbb', role: 'volunteer', displayName: 'Them', reportCount: 2, live: true };

const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as DataError).code; } };

describe('pickActor', () => {
  it('lets a tab act as the admin account, and as a crew demo account only while those are on', () => {
    expect(pickActor(own, admin, true, true)).toBe(admin);
    expect(pickActor(own, admin, false, true)).toBe(admin);
    expect(pickActor(own, contractor, true, true)).toBe(contractor);
    expect(pickActor(own, contractor, false, true)).toBe(own);
    expect(pickActor(own, undefined, true, true)).toBe(own);
  });
  it('never lets one phone act as another real person, whatever their role', () => {
    expect(pickActor(own, otherPhoneVolunteer, true, true)).toBe(own);
  });
  it('stays the phone itself, whatever it asks for, without the team passcode', () => {
    expect(pickActor(own, admin, true, false)).toBe(own);
    expect(pickActor(own, contractor, true, false)).toBe(own);
  });
  it('gives each device a stable account of its own', () => {
    expect(ownProfileId('device-one-0000000000')).toBe(ownProfileId('device-one-0000000000'));
    expect(ownProfileId('device-one-0000000000')).not.toBe(ownProfileId('device-two-0000000000'));
  });
});

const jpeg = (...segments: number[][]) => new Blob([new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0, 2, 1, 2, 3])], { type: 'image/jpeg' });
const segment = (marker: number, body: number[]) => [0xff, marker, 0, body.length + 2, ...body];
const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2];

describe('checkPhoto', () => {
  it('keeps a plain JPEG and its colour profile, and strips EXIF (where location lives)', async () => {
    const jfif = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
    const icc = segment(0xe2, [0x49, 0x43, 0x43, 0]);
    const out = new Uint8Array(await (await checkPhoto(jpeg(jfif, segment(0xe1, EXIF), icc, segment(0xfe, [1, 2])))).arrayBuffer());
    const kept = new Uint8Array(await jpeg(jfif, icc).arrayBuffer());
    expect([...out]).toEqual([...kept]);
    expect(String.fromCharCode(...out)).not.toContain('Exif');
  });
  it('refuses files that are not JPEG, with a photo error the screens can explain', async () => {
    expect(await code(checkPhoto(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])])))).toBe('bad_photo');
  });
});

describe('wire', () => {
  it('runs photos through the phone-side cleaner and rebuilds them on the server', async () => {
    let cleaned = 0;
    const sent = await encodeArgs([{ point: { lat: 1, lng: 2 }, photo: new Blob(['abc'], { type: 'image/jpeg' }) }], async (b) => { cleaned++; return b; });
    expect(cleaned).toBe(1);
    const [back] = decodeArgs(JSON.parse(JSON.stringify(sent))) as [{ point: unknown; photo: Blob }];
    expect(back.point).toEqual({ lat: 1, lng: 2 });
    expect(await back.photo.text()).toBe('abc');
  });
  it('never exposes live-update plumbing as a callable method', () => {
    expect(REMOTE_METHODS).not.toContain('subscribe' as never);
    expect(new Set(REMOTE_METHODS).size).toBe(REMOTE_METHODS.length);
  });
});
