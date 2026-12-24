// How a spot is drawn: one mark per kind, a bigger dot for a bigger spot. Shared by the resident map, its key and the admin map.
import type { PublicTag, TagSize } from '@/lib/data/types';
import { TOKENS } from '@/lib/ui/tokens';

export type SpotMark = 'waste-small' | 'waste-medium' | 'waste-large' | 'steer' | 'cleaned' | 'test';

/** Dot radius in CSS pixels. A spot nobody has rated is drawn small. */
export const SPOT_RADIUS: Record<TagSize, number> = { small: 7, medium: 10.5, large: 14.5 };
export const MARK_RADIUS: Record<SpotMark, number> = {
  'waste-small': SPOT_RADIUS.small, 'waste-medium': SPOT_RADIUS.medium, 'waste-large': SPOT_RADIUS.large, steer: 16, cleaned: 15, test: 10,
};
export const SPOT_MARKS = Object.keys(MARK_RADIUS) as SpotMark[];

export function spotMark(t: Pick<PublicTag, 'status' | 'size' | 'steerClear' | 'test'>): SpotMark {
  if (t.test) return 'test';
  if (t.status === 'cleaned') return 'cleaned';
  return t.steerClear ? 'steer' : `waste-${t.size ?? 'small'}`;
}

const SCALE = 2; // drawn at twice the size, for sharp phone screens

/** The monogram file is white. On yellow it is always the black version. */
function inBlack(wb: CanvasImageSource, px: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d')!;
  g.drawImage(wb, 0, 0, px, px);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = TOKENS.ink; g.fillRect(0, 0, px, px);
  return c;
}

/** The mark as an image for the map. `wb` is the studio's monogram, for the cleaned mark; without it the disc is plain. */
export function markIcon(mark: SpotMark, wb?: CanvasImageSource): ImageData {
  const r = MARK_RADIUS[mark];
  const px = Math.ceil(r + 8) * 2 * SCALE; // room for the shadow
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d')!;
  g.scale(SCALE, SCALE); g.translate(px / SCALE / 2, px / SCALE / 2);
  const disc = (radius: number, fill: string) => { g.beginPath(); g.arc(0, 0, radius, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  // A soft shadow under the outer shape lifts a mark off the streets. Canvas shadows ignore the scale, so it is applied here.
  const lift = (on: boolean) => { g.shadowColor = on ? 'rgba(0, 0, 0, 0.28)' : 'transparent'; g.shadowBlur = 4 * SCALE; g.shadowOffsetY = 1.5 * SCALE; };
  lift(true);
  const edge = (width: number, color: string) => { g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
  if (mark === 'test') {
    disc(r, TOKENS.card); lift(false); g.setLineDash([r * 0.42, r * 0.365]); edge(2.4, TOKENS.quiet);
  } else if (mark === 'cleaned') {
    disc(r, TOKENS.brand); lift(false); edge(1.8, TOKENS.ink);
    if (wb) g.drawImage(inBlack(wb, px), -r * 0.76, -r * 0.635, r * 1.52, r * 1.27);
  } else if (mark === 'steer') {
    disc(r + 2, TOKENS.card); lift(false); g.beginPath(); g.arc(0, 0, r - 1.5, 0, Math.PI * 2); edge(3.2, TOKENS.ink);
    g.beginPath(); g.moveTo(0, -r * 0.53); g.lineTo(0, r * 0.09); g.lineCap = 'round'; edge(r * 0.2, TOKENS.ink);
    g.beginPath(); g.arc(0, r * 0.45, r * 0.12, 0, Math.PI * 2); g.fillStyle = TOKENS.ink; g.fill();
  } else {
    disc(r + 1.25, TOKENS.card); lift(false); disc(r, TOKENS.ink); edge(2.5, TOKENS.card);
  }
  return g.getImageData(0, 0, px, px);
}
