import { createPortal } from 'react-dom';
import { Drumstick, Utensils } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { scatter } from '../recap/scatter';
import type { GoalStamp } from './goalStamps';
import { GOLD_METAL, ON_GOLD, SAND } from './trackUtils';

const FLAKES = Array.from({ length: 16 }, (_, index) => ({
  x: (scatter(index, 61) - 0.5) * 300,
  fall: 50 + scatter(index, 62) * 90,
  drift: (scatter(index, 63) - 0.5) * 40,
  turn: (scatter(index, 64) - 0.5) * 540,
  size: 3 + scatter(index, 65) * 3,
  delay: 0.35 + scatter(index, 66) * 0.35,
  duration: 1.1 + scatter(index, 67) * 0.7,
}));

const number = (value: number) => Math.round(value).toLocaleString('de-DE');

/**
 * A gold seal stamped onto the top of the screen when a goal is reached while tracking: the seal presses
 * in, a sheen runs over the plate and a few gold flakes drift down. It never takes a tap and leaves by itself.
 */
export default function GoalStampBanner({ stamp }: { stamp: GoalStamp }) {
  const reduce = useReducedMotion();
  const protein = stamp.kind === 'protein';
  return createPortal(<div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-[95] flex justify-center px-4" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)' }}>
    <motion.div
      className="relative flex w-full max-w-[420px] items-center gap-3.5 overflow-hidden rounded-[20px] py-3 pl-3 pr-5"
      style={{ background: 'linear-gradient(160deg, #2c2211, #15100a)', border: '1px solid rgba(239,192,98,0.5)', boxShadow: '0 18px 40px -12px rgba(0,0,0,0.8), 0 0 36px -10px rgba(239,192,98,0.55)' }}
      initial={reduce ? { opacity: 0 } : { y: -80, opacity: 0 }}
      animate={reduce ? { opacity: [0, 1, 1, 0] } : { y: [-80, 0, 0, -16], opacity: [0, 1, 1, 0] }}
      transition={{ duration: 2.8, times: [0, 0.1, 0.86, 1], ease: 'easeOut' }}
    >
      {/* The seal is pressed in like a stamp. */}
      <motion.span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
        style={{ background: GOLD_METAL, color: ON_GOLD, boxShadow: '0 0 0 3px rgba(239,192,98,0.25), inset 0 -2px 4px rgba(120,70,10,0.35)' }}
        initial={reduce ? false : { scale: 1.7, rotate: -28, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ delay: 0.18, type: 'spring', stiffness: 520, damping: 17 }}>
        {protein ? <Drumstick size={22} strokeWidth={2.2} /> : <Utensils size={21} strokeWidth={2.2} />}
      </motion.span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: SAND }}>{protein ? 'Protein-Ziel erreicht' : 'Kalorienziel geschafft'}</p>
        <p className="forge-number mt-1 text-[22px]" style={{ color: '#fdf3dc' }}>
          {number(stamp.value)}<span className="text-[14px] font-medium" style={{ color: 'rgba(253,243,220,0.55)' }}> / {number(stamp.goal)} {protein ? 'g' : 'kcal'}</span>
        </p>
        {!protein && <p className="mt-0.5 text-[11.5px]" style={{ color: 'rgba(253,243,220,0.6)' }}>Bulk-Tag im Kasten</p>}
      </div>
      {!reduce && <span aria-hidden="true" className="track-bar-sheen" style={{ animationDelay: '0.45s', width: '45%' }} />}
    </motion.div>
    {!reduce && <span aria-hidden="true" className="absolute left-1/2" style={{ top: 70 }}>
      {FLAKES.map((flake, index) => <motion.span key={index} className="absolute rounded-[1px]"
        style={{ width: flake.size, height: flake.size * 0.6, background: index % 3 ? '#f4cf76' : '#fbe7b0', boxShadow: '0 0 4px rgba(239,192,98,0.7)' }}
        initial={{ opacity: 0, x: flake.x * 0.6, y: 0, rotate: 0 }}
        animate={{ opacity: [0, 1, 1, 0], x: flake.x + flake.drift, y: flake.fall, rotate: flake.turn }}
        transition={{ delay: flake.delay, duration: flake.duration, ease: 'easeOut', times: [0, 0.15, 0.7, 1] }} />)}
    </span>}
  </div>, document.body);
}
