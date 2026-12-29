// The spots at a building, drawn to scale without a map, so it prints. Trouble spots carry the letter the list uses.
import { sitePlan } from '@/lib/rules/sitePlan';
import type { BuildingReport } from '@/lib/rules/buildingReport';

export const clusterLetter = (i: number) => String.fromCharCode(65 + (i % 26));

export function SitePlan({ report }: { report: BuildingReport }) {
  const plan = sitePlan(report.rows.map((r) => r.point), report.building.outline);
  if (!plan) return null;
  const size = Math.max(plan.width, plan.height, 40); // a lone spot is not blown up to fill the page
  const r = size / 55;
  const left = (plan.width - size) / 2, top = (plan.height - size) / 2;
  const letters = report.clusters.map((rows, i) => {
    const at = rows.map((n) => plan.spots[n]);
    return { letter: clusterLetter(i), x: at.reduce((s, c) => s + c[0], 0) / at.length, y: Math.min(...at.map((c) => c[1])) - r * 2.2 };
  });
  return (
    <figure className="flex flex-col gap-1.5">
      <svg viewBox={`${left} ${top} ${size} ${size}`} role="img" aria-label={`Plan of ${report.rows.length} ${report.rows.length === 1 ? 'spot' : 'spots'}, north at the top`} className="mx-auto aspect-square w-full max-w-72 rounded-2xl bg-ground print:max-w-56" style={{ printColorAdjust: 'exact' }}>
        {plan.outline.length > 2 && <polygon points={plan.outline.map((c) => c.join(',')).join(' ')} className="fill-card stroke-ink" strokeWidth={r / 3} />}
        {plan.spots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} className="fill-ink stroke-card" strokeWidth={r / 4} />)}
        {letters.map((l) => <text key={l.letter} x={l.x} y={l.y} textAnchor="middle" fontSize={r * 3.2} className="fill-ink stroke-ground font-bold" strokeWidth={r / 1.5} paintOrder="stroke">{l.letter}</text>)}
        <path d={`M${left + r * 2} ${top + size - r * 2}h10`} className="stroke-ink" strokeWidth={r / 2.5} />
        <text x={left + r * 2 + 11} y={top + size - r * 1.4} fontSize={r * 2} className="fill-ink">10 m</text>
      </svg>
      <figcaption className="text-center text-xs text-quiet">North is up.{plan.outline.length > 2 && ' The line is the building.'}</figcaption>
    </figure>
  );
}
