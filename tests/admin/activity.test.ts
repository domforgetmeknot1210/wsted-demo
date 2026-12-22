import { describe, expect, it } from 'vitest';
import { activityLine, type ActivityContext } from '@/lib/ui/activity';
import type { StatusEvent, Tag } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';

const tag: Tag = { id: 't1', point: { lat: 40.7192, lng: -73.9522 }, h3: 'x', zoneId: 'north-side', status: 'cleaned', reporterId: 'r', createdAt: '2026-12-08T10:00:00.000Z', duplicateCount: 0, size: 'large', surface: 'sidewalk', live: true };
const ctx: ActivityContext = {
  tags: new Map([[tag.id, tag]]),
  dropoffs: new Map(),
  people: new Map([['r', { id: 'r', role: 'resident', displayName: 'Neighbor AB12', reportCount: 1, live: true }], ['c', { id: 'c', role: 'contractor', displayName: 'Ravi N.', reportCount: 0 }], ['a', { id: 'a', role: 'admin', displayName: 'Ada', reportCount: 0 }]]),
  zones: new Map(ZONES.map((z) => [z.id, z])),
};
const ev = (over: Partial<StatusEvent>): StatusEvent => ({ id: 'e', subject: 'tag', subjectId: 't1', actorId: 'r', from: null, to: 'reported', at: '2026-12-08T10:00:00.000Z', ...over });

describe('Live log sentences', () => {
  it('reads as who did what, where', () => {
    const l = activityLine(ev({}), ctx);
    expect(l).toMatchObject({ who: 'Neighbor AB12', what: 'reported a tag', live: true, isReport: true });
    expect(l.where).toContain('Large · Sidewalk');
    expect(activityLine(ev({ actorId: 'a', from: 'reported', to: 'open' }), ctx).what).toBe('approved a report');
    expect(activityLine(ev({ actorId: 'c', from: 'open', to: 'assigned' }), ctx).what).toBe('accepted a tag');
    expect(activityLine(ev({ actorId: 'c', from: 'on_site', to: 'cleaned', at: '2026-12-08T11:30:00.000Z' }), ctx).what).toBe('cleaned a tag in 1 h 30 min');
    expect(activityLine(ev({ actorId: 'system', from: 'open', to: 'overdue' }), ctx)).toMatchObject({ who: 'System', overdue: true });
    expect(activityLine(ev({ actorId: 'a', from: 'reported', to: 'rejected', meta: { reason: 'spam' } }), ctx).what).toBe('rejected a report as spam');
    expect(activityLine(ev({ actorId: 'c', from: 'assigned', to: 'on_site', meta: { distanceM: 80, locationDisputed: true } }), ctx)).toMatchObject({ what: 'arrived on site, though their phone said 80 m away', checkLocation: true });
    expect(activityLine(ev({ actorId: 'c', from: 'assigned', to: 'on_site', meta: { distanceM: 8 } }), ctx)).toMatchObject({ what: 'arrived on site', checkLocation: false });
  });
});
