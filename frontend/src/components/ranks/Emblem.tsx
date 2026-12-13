import { motion, useReducedMotion } from 'motion/react';
import { TIER_COLOR } from './rankMath';

/** Where the plate sits on every emblem (measured): the notches go there. */
const PLATE_X = 500;
const PLATE_Y = 913;

/**
 * A league emblem (generated, one per league) with the step as 1 to 3 glowing forged notches on its plate.
 * Legende has no steps.
 */
export default function Emblem({ tier, step, size, glow = false, className = '' }: {
  tier: string; step: number; size: number; glow?: boolean; className?: string;
}) {
  const reduce = useReducedMotion();
  const color = TIER_COLOR[tier] ?? '#f3c46b';
  const w = 36; const h = 76; const gap = 42;
  const start = PLATE_X - ((step - 1) * (w + gap)) / 2;
  return <span className={`relative inline-block shrink-0 ${className}`} style={{ height: size, width: size * 0.94 }} aria-hidden="true">
    {glow && <motion.span className="absolute inset-[-18%] rounded-full" style={{ background: `radial-gradient(circle, ${color}66, transparent 62%)` }}
      initial={{ opacity: 0, scale: 0.6 }} animate={reduce ? { opacity: 0.8 } : { opacity: [0, 1, 0.55], scale: [0.6, 1.15, 1] }} transition={{ duration: 0.9 }} />}
    <img src={`/raenge/${tier}.webp`} alt="" className="relative h-full w-full object-contain" draggable={false} />
    {tier !== 'legende' && step > 0 && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <defs>
        <filter id="notch-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="9" /></filter>
        <linearGradient id="notch-core" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd27a" /><stop offset=".55" stopColor="#ff8a2a" /><stop offset="1" stopColor="#c2410c" /></linearGradient>
      </defs>
      {Array.from({ length: step }, (_, i) => {
        const x = start + i * (w + gap);
        const d = `M${x - w / 2 + 8},${PLATE_Y - h / 2} L${x + w / 2 + 8},${PLATE_Y - h / 2} L${x + w / 2 - 8},${PLATE_Y + h / 2} L${x - w / 2 - 8},${PLATE_Y + h / 2} Z`;
        return <g key={i}>
          <path d={d} fill="#ff8a2a" opacity={0.75} filter="url(#notch-glow)" />
          <path d={d} fill="#1a0c05" stroke="#2b1408" strokeWidth={6} />
          <path d={`M${x + 4},${PLATE_Y - h / 2 + 13} L${x - 4},${PLATE_Y + h / 2 - 13}`} stroke="url(#notch-core)" strokeWidth={12} strokeLinecap="round" />
        </g>;
      })}
    </svg>}
  </span>;
}
