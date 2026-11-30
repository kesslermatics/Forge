import { useId } from 'react';

/** Tiny trend line (e.g. volume of the last sessions): cooler on the left, hot at the newest point. */
export default function Sparkline({ values, width = 72, height = 24, label }: { values: number[]; width?: number; height?: number; label: string }) {
  const id = `spark-${useId().replace(/:/g, '')}`;
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => [(index / (values.length - 1)) * (width - 4) + 2, height - 3 - ((value - min) / span) * (height - 6)]);
  const d = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lastX, lastY] = points[points.length - 1];
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="shrink-0">
    <defs><linearGradient id={id} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#b3261e" stopOpacity={0.7} /><stop offset="1" stopColor="#ffb35c" /></linearGradient></defs>
    <path d={d} fill="none" stroke={`url(#${id})`} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={lastX} cy={lastY} r={2.4} fill="#ffd38f" />
  </svg>;
}
