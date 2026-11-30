import type { ReactElement } from 'react';

/**
 * A small forged figure instead of a generic equipment icon: the primary muscle glows ember, the
 * secondary muscles warm, everything else stays dark iron. Front or back view, whichever shows the
 * primary muscle. Exercises of different muscle groups look different at a glance.
 */

type Region = 'Chest' | 'Back' | 'Lats' | 'Traps' | 'Shoulders' | 'Biceps' | 'Triceps' | 'Forearms' | 'Abs' | 'Quadriceps' | 'Hamstrings' | 'Glutes' | 'Calves';
type Shape = { region: Region | null; el: (fill: string, key: string) => ReactElement };

const FRONT_PRIMARY = new Set<string>(['Chest', 'Shoulders', 'Biceps', 'Forearms', 'Abs', 'Quadriceps']);

const ell = (region: Region | null, cx: number, cy: number, rx: number, ry: number): Shape =>
  ({ region, el: (fill, key) => <ellipse key={key} cx={cx} cy={cy} rx={rx} ry={ry} fill={fill} /> });
const path = (region: Region | null, d: string): Shape =>
  ({ region, el: (fill, key) => <path key={key} d={d} fill={fill} /> });

// Both views share a 40 × 60 grid: head, shoulders at y≈15, hips at y≈33, feet at y≈58.
const COMMON = [ell(null, 20, 6, 3.6, 4.2)];
const FRONT: Shape[] = [
  ...COMMON,
  ell('Shoulders', 11.2, 15.2, 3.4, 3), ell('Shoulders', 28.8, 15.2, 3.4, 3),
  path('Chest', 'M14 13.2 Q17 12.3 19.6 13 L19.6 20.2 Q16.6 21.4 14 19.6 Z'),
  path('Chest', 'M26 13.2 Q23 12.3 20.4 13 L20.4 20.2 Q23.4 21.4 26 19.6 Z'),
  ell('Biceps', 9.4, 21.6, 2.2, 4.4), ell('Biceps', 30.6, 21.6, 2.2, 4.4),
  ell('Forearms', 8.4, 30.2, 1.9, 4.4), ell('Forearms', 31.6, 30.2, 1.9, 4.4),
  path('Abs', 'M15.2 21.6 L24.8 21.6 L24.2 31.2 Q20 32.6 15.8 31.2 Z'),
  path(null, 'M15.6 32.2 Q20 34 24.4 32.2 L24.8 35 L15.2 35 Z'),
  ell('Quadriceps', 16.4, 43, 3.4, 7.6), ell('Quadriceps', 23.6, 43, 3.4, 7.6),
  ell(null, 16.4, 53.6, 2.2, 4.2), ell(null, 23.6, 53.6, 2.2, 4.2),
];
const BACK: Shape[] = [
  ...COMMON,
  ell('Shoulders', 11.2, 15.2, 3.4, 3), ell('Shoulders', 28.8, 15.2, 3.4, 3),
  path('Traps', 'M16 11.6 Q20 10.4 24 11.6 L22.4 19 L20 21.6 L17.6 19 Z'),
  path('Lats', 'M14 15.4 L17.2 19.4 L19.4 22.6 L18.4 27.6 Q15.6 26 14.6 21.6 Z'),
  path('Lats', 'M26 15.4 L22.8 19.4 L20.6 22.6 L21.6 27.6 Q24.4 26 25.4 21.6 Z'),
  path('Back', 'M18.8 23.2 L21.2 23.2 L22.2 31.4 L17.8 31.4 Z'),
  ell('Triceps', 9.4, 21.6, 2.2, 4.4), ell('Triceps', 30.6, 21.6, 2.2, 4.4),
  ell('Forearms', 8.4, 30.2, 1.9, 4.4), ell('Forearms', 31.6, 30.2, 1.9, 4.4),
  ell('Glutes', 17, 35, 3, 3), ell('Glutes', 23, 35, 3, 3),
  ell('Hamstrings', 16.4, 44.4, 3.1, 6.2), ell('Hamstrings', 23.6, 44.4, 3.1, 6.2),
  ell('Calves', 16.4, 53.8, 2.4, 4), ell('Calves', 23.6, 53.8, 2.4, 4),
];

const IRON = 'rgba(255,247,235,0.11)';
const WARM = 'rgba(255,154,60,0.55)';
const HOT = '#ff9a3c';

/** Canonical name for any spelling the data uses ("chest", "Lats", "upper back" stays as it is). */
const canonical = (muscle: string | null | undefined) => {
  if (!muscle) return '';
  const value = muscle.trim().toLowerCase();
  const found = ['Chest', 'Back', 'Lats', 'Traps', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body']
    .find((name) => name.toLowerCase() === value);
  return found ?? muscle;
};

export default function MuscleGlyph({ primary, secondary = [], size = 40 }: { primary: string; secondary?: string[]; size?: number }) {
  const main = canonical(primary);
  const helpers = new Set(secondary.map(canonical));
  const full = main === 'Full Body';
  const shapes = FRONT_PRIMARY.has(main) || full || !main ? FRONT : BACK;
  return <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-xl" style={{
    width: size, height: size, background: 'linear-gradient(160deg, rgba(255,154,60,0.08), rgba(255,247,235,0.025))', border: '1px solid rgba(255,154,60,0.18)',
  }}>
    <svg viewBox="0 0 40 60" width={size * 0.62} height={size * 0.9} style={{ overflow: 'visible' }}>
      {shapes.map((shape, index) => {
        const isMain = full ? shape.region !== null : shape.region === main;
        if (isMain) return null;
        return shape.el(shape.region !== null && helpers.has(shape.region) ? WARM : IRON, String(index));
      })}
      {/* The primary muscle on top, with a soft glow. */}
      <g style={{ filter: 'drop-shadow(0 0 2.2px rgba(255,140,40,0.85))' }}>
        {shapes.map((shape, index) => ((full ? shape.region !== null : shape.region === main) ? shape.el(HOT, `m${index}`) : null))}
      </g>
    </svg>
  </span>;
}
