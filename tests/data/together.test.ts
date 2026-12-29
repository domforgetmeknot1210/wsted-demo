// Crew, labels and retries used together: nothing the team writes on a spot may reach a resident or the crew.
import 'fake-indexeddb/auto';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { LocalStore } from '@/lib/data/LocalStore';
import { DataError } from '@/lib/data/errors';
import { ZONES } from '@/lib/geo/williamsburg';
const P = { lat: 40.7181, lng: -73.9571 };
const at = (i: number) => ({ lat: P.lat + i * 0.0005, lng: P.lng });
const photo = () => new Blob(['x'], { type: 'image/jpeg' });
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof DataError ? e.code : String(e); } };
let s: LocalStore; const now = '2027-01-05T15:00:00.000Z';
beforeEach(async () => { s = new LocalStore({ dbName: `r-${Math.random()}`, now: () => now, sessionKey: 'r', sanitizePhoto: async (b) => b, seed: () => ({ zones: ZONES, dropoffs: [], tags: [], events: [], dropoffLogs: [], profiles: [{ id: 'admin', role: 'admin', displayName: 'A', reportCount: 0 }, { id: 'res', role: 'resident', displayName: 'R', reportCount: 0 }] }) }); await s.resetDemo(); await s.signInAs('admin'); });
afterEach(() => s.destroy());
const id1 = '3f2b1c4d-0000-4000-8000-00000000000a';
it('retry never returns team labels', async () => {
  await s.signInAs('res'); const t = await s.createTag({ point: P, photo: photo(), requestId: id1 });
  await s.signInAs('admin'); const b = await s.saveBuilding({ name: 'Test Building' }); await s.labelSpot(t.id, { spotNumber: 7, buildingId: b.id }); await s.moderate(t.id, 'approve');
  await s.signInAs('res');
  for (const got of [await s.createTag({ point: P, photo: photo(), requestId: id1 }), await s.getTag(t.id), (await s.listMyReports())[0].tag, (await s.listPublicMap()).tags[0], (await s.checkDuplicate(P))[0], await s.confirmDuplicate(t.id)])
    for (const k of ['spotNumber', 'buildingId', 'confirmedBy']) expect(got, k).not.toHaveProperty(k);
});
it('a test turned real cannot share a number with a real spot', async () => {
  await s.signInAs('res'); const a = await s.createTag({ point: P, photo: photo(), test: true }); const b = await s.createTag({ point: at(2), photo: photo() });
  await s.signInAs('admin'); await s.labelSpot(a.id, { spotNumber: 7 }); await s.labelSpot(b.id, { spotNumber: 7 });
  expect(await code(s.markTest(a.id, false))).toBe('number_taken');
});
it('crew never get a building', async () => {
  const c = await s.addCrew('Ana'); await s.enterCrewCode(c.code); const t = await s.logSpot({ photo: photo(), point: P, spotNumber: await s.getCrewNumber() });
  await s.signInAs('admin'); const b = await s.saveBuilding({ name: 'B' }); await s.labelSpot(t.id, { buildingId: b.id }); await s.moderate(t.id, 'approve');
  await s.signInAs(c.member.id); const got = JSON.stringify([await s.listCrewSpots(), await s.getTag(t.id)]);
  expect(got).not.toMatch(/buildingId/);
  for (const p of [() => s.labelSpot(t.id, { spotNumber: 3 }), () => s.exportCsv({ from: '2026', to: '2028' }), () => s.moderate(t.id, 'reject'), () => s.listBuildings()]) expect(await code(p())).toBe('forbidden');
});
it('reset in the browser build leaves no crew codes for people who are gone', async () => {
  const c = await s.addCrew('Ana'); await s.resetDemo(); expect(await s.listCrew()).toEqual([]);
  expect(await code(s.enterCrewCode(c.code))).toBe('passcode_wrong');
});
it('two at once: number, clean, code', async () => {
  const a = await s.addCrew('Ana'); await s.enterCrewCode(a.code); const n = await s.getCrewNumber();
  const r = await Promise.all([1, 2].map((i) => code(s.logSpot({ photo: photo(), point: at(i), spotNumber: n })))); expect(r.sort()).toEqual(['number_taken', 'ok']);
  const t = (await s.listCrewSpots())[0]; const again = await Promise.all([1, 2].map(() => code(s.cleanSpot(t.id, { photo: photo(), point: t.point })))); expect(again).toContain('ok');
  await s.signInAs('admin'); expect((await s.listPhotos({ tagId: t.id })).filter((p) => p.kind === 'after')).toHaveLength(1);
});
it('no filter still gives a list of its own, so sorting it leaves the first one alone', async () => {
  const { atBuilding } = await import('@/components/admin/SpotLabels');
  const spots = [{ spotNumber: 1 }, { spotNumber: 2 }]; expect(atBuilding(spots, '')).toEqual(spots); expect(atBuilding(spots, '')).not.toBe(spots);
});
it('odd inputs', async () => {
  const a = await s.addCrew('Ana'); await s.enterCrewCode(a.code);
  for (const v of [undefined, null, {}, { photo: photo() }, { photo: photo(), point: P, spotNumber: '1' }, { photo: photo(), point: { lat: NaN, lng: 1 }, spotNumber: 1 }, { photo: 'x', point: P, spotNumber: 1 }]) expect(await code(s.logSpot(v as never)), JSON.stringify(v)).toMatch(/^(bad_|outside)/);
  await s.signInAs('admin');
  expect(await code(s.saveBuilding({ name: '=HYPERLINK("x")' }))).toBe('ok');
  const b = (await s.listBuildings())[0]; await s.signInAs('res'); const t = await s.createTag({ point: P, photo: photo() }); await s.signInAs('admin'); await s.labelSpot(t.id, { buildingId: b.id });
  const csv = await s.exportCsv({ from: '2026', to: '2028' }); expect(csv).not.toMatch(/,"?=HYPER/);
  expect(await code(s.labelSpot(t.id, null as never))).toBe('ok');
});
