import { useId } from 'react';
import { VOLUME_SCALE, ZONE_COLORS, volumeShare, volumeZone } from './muscles';

const MAX_SETS = 24;

/**
 * One muscle group's week on the volume curve 1 − e^(−sets / 8): the curve flattens, the filled part
 * is what the sets reached, the dot sits on the current set count. Steep where the next set still
 * brings a lot, flat where it hardly adds anything. With `from`, the part from `from` to `sets` (e.g.
 * today's sets on top of the week before) is drawn in `color`, the part before it in `fromColor`.
 * Colours go through `style`, so CSS variables work.
 */
export default function VolumeCurve({ sets, from, width = 112, height = 26, color, fromColor = 'rgba(238,241,242,0.5)', track = 'rgba(255,247,235,0.16)', animate = true }: {
  sets: number; from?: number; width?: number; height?: number; color?: string; fromColor?: string; track?: string; animate?: boolean;
}) {
  const id = useId();
  const stroke = color ?? ZONE_COLORS[volumeZone(sets)];
  const pad = 3;
  const x = (value: number) => pad + (Math.min(value, MAX_SETS) / MAX_SETS) * (width - 2 * pad);
  const y = (value: number) => height - pad - volumeShare(value) * (height - 2 * pad) / volumeShare(MAX_SETS);
  const points = Array.from({ length: 49 }, (_, index) => (index / 48) * MAX_SETS);
  const line = points.map((value, index) => `${index ? 'L' : 'M'}${x(value).toFixed(2)} ${y(value).toFixed(2)}`).join(' ');
  const areaUpTo = (limit: number) => (limit > 0
    ? `M${x(0)} ${height - pad} ${[...points.filter((value) => value <= limit), Math.min(limit, MAX_SETS)].map((value) => `L${x(value).toFixed(2)} ${y(value).toFixed(2)}`).join(' ')} L${x(limit).toFixed(2)} ${height - pad} Z`
    : '');
  const clipTo = (limit: number) => `inset(0 ${Math.max(0, width - x(limit) - 0.5)}px 0 0)`;
  const start = from !== undefined ? Math.min(from, sets) : 0;
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ overflow: 'visible' }}>
    <defs>
      <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" style={{ stopColor: stroke, stopOpacity: 0.45 }} />
        <stop offset="100%" style={{ stopColor: stroke, stopOpacity: 0.04 }} />
      </linearGradient>
    </defs>
    {/* Gridline where 63 % of what a muscle can get is reached (8 sets). */}
    <line x1={x(VOLUME_SCALE)} x2={x(VOLUME_SCALE)} y1={pad} y2={height - pad} style={{ stroke: track }} strokeDasharray="1.5 2" />
    <path d={line} fill="none" style={{ stroke: track }} strokeWidth="1.4" strokeLinecap="round" />
    {sets > 0 && <path d={areaUpTo(sets)} fill={`url(#${id}-fill)`} style={animate ? { animation: 'forge-fade 0.6s ease-out both' } : undefined} />}
    {start > 0 && <path d={line} fill="none" style={{ stroke: fromColor, clipPath: clipTo(start) }} strokeWidth="2" strokeLinecap="round" />}
    {sets > start && <path d={line} fill="none" strokeWidth="2.2" strokeLinecap="round"
      style={{ stroke, clipPath: `inset(0 ${Math.max(0, width - x(sets) - 0.5)}px 0 ${Math.max(0, x(start) - 0.5)}px)` }} />}
    {start > 0 && start < sets && <circle cx={x(start)} cy={y(start)} r={2.2} style={{ fill: fromColor }} />}
    <circle cx={x(sets)} cy={y(sets)} r={sets > 0 ? 3 : 2.4} strokeWidth={sets > 0 ? 0 : 1.4}
      style={{ fill: sets > 0 ? stroke : 'transparent', stroke }} />
  </svg>;
}
