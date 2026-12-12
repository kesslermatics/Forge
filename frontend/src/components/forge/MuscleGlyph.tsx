import type { ReactElement } from 'react';
import { canonicalMuscle, groupOf } from './muscles';

/**
 * A small forged figure instead of a generic equipment icon: the primary muscle glows ember, the
 * secondary muscles warm, everything else stays dark iron. Front or back view, whichever shows the
 * primary muscle. Shapes are drawn per part (upper chest, rear delts, traps …); a group token lights
 * all its parts, a part without its own shape lights its group's shape.
 */

type Shape = { region: string | null; el: (fill: string, key: string) => ReactElement };

const ell = (region: string | null, cx: number, cy: number, rx: number, ry: number): Shape =>
  ({ region, el: (fill, key) => <ellipse key={key} cx={cx} cy={cy} rx={rx} ry={ry} fill={fill} /> });
const path = (region: string | null, d: string): Shape =>
  ({ region, el: (fill, key) => <path key={key} d={d} fill={fill} /> });

// Both views share a 40 × 60 grid: head, shoulders at y≈15, hips at y≈33, feet at y≈58.
const COMMON = [ell(null, 20, 6, 3.6, 4.2)];
const FRONT: Shape[] = [
  ...COMMON,
  ell('Side Delts', 9.6, 15, 1.9, 2.9), ell('Side Delts', 30.4, 15, 1.9, 2.9),
  ell('Front Delts', 12.3, 15.6, 2.4, 2.8), ell('Front Delts', 27.7, 15.6, 2.4, 2.8),
  path('Upper Chest', 'M14 13.2 Q17 12.3 19.6 13 L19.6 16.2 L14 16 Z'),
  path('Upper Chest', 'M26 13.2 Q23 12.3 20.4 13 L20.4 16.2 L26 16 Z'),
  path('Mid Chest', 'M14 16.4 L19.6 16.6 L19.6 20.2 Q16.6 21.4 14 19.6 Z'),
  path('Mid Chest', 'M26 16.4 L20.4 16.6 L20.4 20.2 Q23.4 21.4 26 19.6 Z'),
  ell('Biceps', 9.4, 21.6, 2.2, 4.4), ell('Biceps', 30.6, 21.6, 2.2, 4.4),
  ell('Forearms', 8.4, 30.2, 1.9, 4.4), ell('Forearms', 31.6, 30.2, 1.9, 4.4),
  path('Obliques', 'M15.2 21.6 L16.9 21.6 L17.3 31.4 L15.8 31.2 Z'),
  path('Obliques', 'M24.8 21.6 L23.1 21.6 L22.7 31.4 L24.2 31.2 Z'),
  path('Rectus Abdominis', 'M17.3 21.6 L22.7 21.6 L22.3 31.6 Q20 32.4 17.7 31.6 Z'),
  path(null, 'M15.6 32.2 Q20 34 24.4 32.2 L24.8 35 L15.2 35 Z'),
  ell('Vasti', 16.2, 43, 3.4, 7.6), ell('Vasti', 23.8, 43, 3.4, 7.6),
  ell('Rectus Femoris', 16.4, 42, 1.3, 6.2), ell('Rectus Femoris', 23.6, 42, 1.3, 6.2),
  ell('Adductors', 18.7, 39.6, 1.1, 4.2), ell('Adductors', 21.3, 39.6, 1.1, 4.2),
  ell(null, 16.4, 53.6, 2.2, 4.2), ell(null, 23.6, 53.6, 2.2, 4.2),
];
const BACK: Shape[] = [
  ...COMMON,
  ell('Side Delts', 9.6, 15, 1.9, 2.9), ell('Side Delts', 30.4, 15, 1.9, 2.9),
  ell('Rear Delts', 12.2, 15.8, 2.4, 2.7), ell('Rear Delts', 27.8, 15.8, 2.4, 2.7),
  path('Traps', 'M16 11.6 Q20 10.4 24 11.6 L22.6 15.2 L17.4 15.2 Z'),
  path('Upper Back', 'M17.4 15.6 L22.6 15.6 L22 20.8 L20 22.2 L18 20.8 Z'),
  path('Lats', 'M14 15.4 L17.2 19.4 L19.4 22.6 L18.4 27.6 Q15.6 26 14.6 21.6 Z'),
  path('Lats', 'M26 15.4 L22.8 19.4 L20.6 22.6 L21.6 27.6 Q24.4 26 25.4 21.6 Z'),
  path('Lower Back', 'M18.8 23.2 L21.2 23.2 L22.2 31.4 L17.8 31.4 Z'),
  ell('Triceps', 9.4, 21.6, 2.2, 4.4), ell('Triceps', 30.6, 21.6, 2.2, 4.4),
  ell('Forearms', 8.4, 30.2, 1.9, 4.4), ell('Forearms', 31.6, 30.2, 1.9, 4.4),
  ell('Gluteus Medius', 15.6, 32.6, 1.7, 1.4), ell('Gluteus Medius', 24.4, 32.6, 1.7, 1.4),
  ell('Gluteus Maximus', 17, 35.2, 3, 3), ell('Gluteus Maximus', 23, 35.2, 3, 3),
  ell('Hamstrings', 16.4, 44.4, 3.1, 6.2), ell('Hamstrings', 23.6, 44.4, 3.1, 6.2),
  ell('Calves', 16.4, 53.8, 2.4, 4), ell('Calves', 23.6, 53.8, 2.4, 4),
];

const IRON = 'rgba(255,247,235,0.11)';
const WARM = 'rgba(255,154,60,0.55)';
const HOT = '#ff9a3c';

/** Does a shape show this muscle? Same token, the token is the shape's group, or the shape stands for the token's group. */
const shows = (region: string | null, token: string) =>
  region !== null && token !== '' && (region === token || groupOf(region) === token || region === groupOf(token));

export default function MuscleGlyph({ primary, secondary = [], size = 40 }: { primary: string; secondary?: string[]; size?: number }) {
  const main = canonicalMuscle(primary, '');
  const helpers = secondary.map((item) => canonicalMuscle(item, ''));
  const full = main === 'Full Body';
  // The view that shows more of the primary muscle (glutes: back, even though the adductors are in front).
  const count = (view: Shape[]) => view.filter((shape) => shows(shape.region, main)).length;
  const shapes = full || !main || count(FRONT) >= count(BACK) ? FRONT : BACK;
  const isMain = (shape: Shape) => (full ? shape.region !== null : shows(shape.region, main));
  return <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-xl" style={{
    width: size, height: size, background: 'linear-gradient(160deg, rgba(255,154,60,0.08), rgba(255,247,235,0.025))', border: '1px solid rgba(255,154,60,0.18)',
  }}>
    <svg viewBox="0 0 40 60" width={size * 0.62} height={size * 0.9} style={{ overflow: 'visible' }}>
      {shapes.map((shape, index) => {
        if (isMain(shape)) return null;
        return shape.el(helpers.some((token) => shows(shape.region, token)) ? WARM : IRON, String(index));
      })}
      {/* The primary muscle on top, with a soft glow. */}
      <g style={{ filter: 'drop-shadow(0 0 2.2px rgba(255,140,40,0.85))' }}>
        {shapes.map((shape, index) => (isMain(shape) ? shape.el(HOT, `m${index}`) : null))}
      </g>
    </svg>
  </span>;
}
