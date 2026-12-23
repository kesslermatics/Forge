import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { EASE_OUT, reducedMotion } from '../exitGhost';

const STAGGER_MS = 110;

/** A part of a form the AI fills in: with every new `run` it comes in anew, one part after the other, and what was chosen glows for a moment. */
export default function Filled({ run, order = 0, children }: { run: number; order?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!run || !element) return;
    const delay = order * STAGGER_MS;
    if (!reducedMotion()) element.animate([{ opacity: 0.25, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay, easing: EASE_OUT, fill: 'backwards' });
    // What was chosen lights up, not the choices around it.
    element.querySelectorAll('.form-tile[data-on]').forEach((tile) => tile.animate([{ boxShadow: 'inset 0 0 0 1.5px #ffb347, 0 0 26px 2px rgba(255,122,26,0.6)' }, { boxShadow: 'inset 0 0 0 1.5px rgba(255,154,60,0.6), 0 0 26px 2px rgba(255,122,26,0)' }], { duration: 1400, delay, easing: 'ease-out', fill: 'backwards' }));
    element.querySelectorAll('.form-title input').forEach((title) => title.animate([{ color: '#ffb347', textShadow: '0 0 22px rgba(255,122,26,0.85)' }, { color: '#f2ece0', textShadow: '0 0 22px rgba(255,122,26,0)' }], { duration: 1400, delay, easing: 'ease-out', fill: 'backwards' }));
  }, [run, order]);
  return <div ref={ref}>{children}</div>;
}
