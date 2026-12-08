'use client';
import { useStore } from '@/components/useStore';
import { ContractorQueue } from './ContractorQueue';
import { CrewHeader } from './CrewHeader';
import { Notice } from './Notice';
import { useCurrentPoint } from './hooks';
import { useCrewHome } from './useCrewHome';
import { VolunteerNearby } from './VolunteerNearby';

/** /op: one route, branches on the signed-in role. */
export function OperatorHome() {
  const store = useStore();
  const gps = useCurrentPoint();
  const home = useCrewHome(store, gps.point);
  const me = home.me;
  const zoneName = home.zones.find((z) => z.id === me?.zoneId)?.name;
  const crew = me && (me.role === 'contractor' || me.role === 'volunteer');

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-5">
      <CrewHeader role={crew ? me.role : undefined} zoneName={zoneName} />
      {!store || !home.loaded ? (
        <p className="text-sm text-quiet">Loading…</p>
      ) : !crew ? (
        <div className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-5">
          <p className="font-semibold">{me ? 'This area is for contractors and volunteers.' : 'Not signed in.'}</p>
          <p className="text-sm text-quiet">Pick a crew account in the demo menu above. If it asks, reset the demo from the admin screen first.</p>
        </div>
      ) : (
        <>
          {home.error && <Notice kind="error">{home.error}</Notice>}
          {gps.error && gps.source === 'none' && <p className="text-xs text-quiet">{gps.error}</p>}
          {me.role === 'contractor'
            ? <ContractorQueue store={store} home={home} me={me} demoActive={gps.source === 'demo'} />
            : <VolunteerNearby store={store} home={home} me={me} hasPoint={!!gps.point} demoActive={gps.source === 'demo'} />}
        </>
      )}
    </main>
  );
}
