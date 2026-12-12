import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { haptic } from '../navigation';
import type { RagnarokArrived } from './types';
import { NIGHT, fmt } from './theme';

const STEP_MS = 620;

/**
 * What arrived since the last visit flies into the XP bar, one source after the other ("+97 Sätze",
 * "+40 Bestwert" …); the bar fills with each one. ``onStep`` gets the XP of each source as it lands.
 */
export default function XpFlight({ arrived, onStep, onDone }: { arrived: RagnarokArrived; onStep: (xp: number) => void; onDone: () => void }) {
  const reduce = useReducedMotion();
  const groups = arrived.groups.slice(0, 6);
  const rest = arrived.groups.slice(6).reduce((sum, group) => sum + group.xp, 0);
  const steps = rest ? [...groups, { rule: 'rest', label: 'weitere', xp: rest, lines: 0 }] : groups;
  const [index, setIndex] = useState(0);
  const stepRef = useRef(onStep);
  const doneRef = useRef(onDone);
  useEffect(() => { stepRef.current = onStep; doneRef.current = onDone; }, [onDone, onStep]);

  useEffect(() => {
    if (reduce) { stepRef.current(steps.reduce((sum, step) => sum + step.xp, 0)); doneRef.current(); return; }
    if (index >= steps.length) { const timer = window.setTimeout(() => doneRef.current(), 350); return () => window.clearTimeout(timer); }
    const land = window.setTimeout(() => { stepRef.current(steps[index].xp); haptic('tap'); }, STEP_MS * 0.6);
    const next = window.setTimeout(() => setIndex(index + 1), STEP_MS);
    return () => { window.clearTimeout(land); window.clearTimeout(next); };
  }, [index, reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = steps[index];
  return <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-[118px] z-[31] flex justify-center">
    <AnimatePresence>
      {step && <motion.p key={index} className="forge-number text-[22px]"
        initial={{ opacity: 0, y: 70, scale: 0.9 }} animate={{ opacity: [0, 1, 1, 0], y: [70, 30, 0, -40], scale: [0.9, 1.05, 1, 0.7] }}
        transition={{ duration: STEP_MS / 1000, times: [0, 0.3, 0.6, 1], ease: 'easeOut' }}
        style={{ color: step.xp >= 0 ? NIGHT.rune : NIGHT.dim, textShadow: `0 0 16px rgba(255,154,60,0.7), 0 2px 10px rgba(0,0,0,0.8)` }}>
        {step.xp >= 0 ? '+' : '−'}{fmt(Math.abs(step.xp))} <span className="text-[15px]" style={{ color: NIGHT.text }}>{step.label}</span>
      </motion.p>}
    </AnimatePresence>
  </div>;
}
