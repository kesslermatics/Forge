import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { scatter } from '../recap/scatter';
import { fmt, signed } from '../recap/format';
import { heatColor } from './heat';

/**
 * Forge effects during a workout. None of them takes input away: everything is drawn in a portal
 * with pointer-events off, is over in about two seconds and is skipped with reduced motion.
 */

const sparksFor = (level: number) => Array.from({ length: 10 + level * 9 }, (_, index) => {
  const angle = (-180 + scatter(index, 21) * 180) * (Math.PI / 180);
  const reach = (30 + level * 21) * (0.45 + scatter(index, 22) * 0.75);
  return {
    x: Math.cos(angle) * reach,
    y: Math.sin(angle) * reach,
    fall: 30 + scatter(index, 23) * (40 + level * 14),
    size: 1.6 + scatter(index, 24) * (1.4 + level * 0.35),
    duration: 0.55 + scatter(index, 25) * (0.35 + level * 0.12),
    hot: scatter(index, 26) > 0.55,
  };
});

/** Anchors a burst on the centre of its parent and draws it on the page, so no overflow clips it. */
function useOrigin() {
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const anchor = useCallback((node: HTMLSpanElement | null) => {
    if (!node) return;
    const box = node.getBoundingClientRect();
    setOrigin({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }, []);
  return { origin, anchor };
}

/**
 * Sparks flying off the check button. Level 1 is a short shower; from level 3 the strike flashes,
 * from level 4 the edges of the screen glow, level 5 is the finale of the workout. Mount to play once.
 */
export function SparkBurst({ level }: { level: number }) {
  const reduce = useReducedMotion();
  const { origin, anchor } = useOrigin();
  const sparks = sparksFor(level);
  return <>
    <span ref={anchor} aria-hidden="true" className="pointer-events-none absolute inset-0" />
    {origin && !reduce && createPortal(<>
      {level >= 4 && <motion.div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[88]"
        style={{ boxShadow: `inset 0 0 ${60 + level * 20}px ${heatColor(0.55 + level * 0.08, 0.55)}` }}
        initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0] }} transition={{ duration: 1.1, times: [0, 0.15, 1], ease: 'easeOut' }} />}
      <div aria-hidden="true" className="pointer-events-none fixed z-[90]" style={{ left: origin.x, top: origin.y, width: 0, height: 0 }}>
        {level >= 3 && <motion.span className="absolute rounded-full"
          style={{ left: -60, top: -60, width: 120, height: 120, background: `radial-gradient(closest-side, rgba(255,240,200,0.95), ${heatColor(0.6, 0.55)} 45%, transparent)` }}
          initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: [0, 0.95, 0], scale: [0.3, 1 + level * 0.15, 1.4 + level * 0.2] }}
          transition={{ duration: 0.5, ease: 'easeOut' }} />}
        {sparks.map((spark, index) => <motion.span
          key={index}
          className="absolute rounded-full"
          style={{
            left: -spark.size / 2, top: -spark.size / 2, width: spark.size, height: spark.size,
            background: spark.hot ? '#fff1cf' : '#ffc25e',
            boxShadow: `0 0 ${spark.hot ? 8 : 6}px 2px rgba(255,${spark.hot ? 170 : 120},40,0.9)`,
          }}
          initial={{ opacity: 0, x: 0, y: 0 }}
          animate={{ opacity: [0, 1, 1, 0], x: spark.x, y: [0, spark.y, spark.y + spark.fall] }}
          transition={{ duration: spark.duration, ease: 'easeOut', times: [0, 0.08, 0.6, 1] }}
        />)}
      </div>
    </>, document.body)}
  </>;
}

export interface RecordHit {
  id: string;
  exercise: string;
  weight_kg: number | null;
  reps: number;
  e1rm_kg: number;
  previous_e1rm_kg: number;
}

/**
 * A new record is struck onto the top of the screen like a stamp: it drops, jolts, throws sparks and
 * glows from iron to yellow heat, then fades on its own. It never blocks a tap.
 */
export function RecordStrike({ record }: { record: RecordHit }) {
  const reduce = useReducedMotion();
  const sparks = sparksFor(4);
  return createPortal(<div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-[95] flex justify-center px-4" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)' }}>
    <motion.div
      className="relative w-full max-w-[420px] overflow-visible rounded-[20px] px-5 py-3.5"
      style={{ background: 'linear-gradient(160deg, #2a170c, #120c07)', border: '1px solid rgba(255,170,80,0.45)', boxShadow: '0 18px 40px -12px rgba(0,0,0,0.8), 0 0 40px -8px rgba(255,120,30,0.55)' }}
      initial={reduce ? { opacity: 0 } : { y: -90, scale: 1.15, opacity: 0 }}
      animate={reduce
        ? { opacity: [0, 1, 1, 0] }
        : { y: [-90, 0, 0, -20], x: [0, -7, 6, -3, 0], scale: [1.15, 1, 1, 0.98], opacity: [0, 1, 1, 0] }}
      transition={reduce
        ? { duration: 2.6, times: [0, 0.1, 0.85, 1] }
        : {
          default: { duration: 2.6, times: [0, 0.12, 0.85, 1], ease: 'easeOut' },
          // The jolt when the stamp lands.
          x: { delay: 0.3, duration: 0.35 },
        }}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#ffb35c' }}>Neuer Rekord</p>
      <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug" style={{ color: '#f2ece0' }}>{record.exercise}</p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <motion.p className="recap-display shrink-0 text-[34px]"
          initial={{ color: '#5a4a3a' }} animate={{ color: ['#5a4a3a', '#b3261e', '#ff7a1a', '#ffd38f'] }}
          transition={{ delay: 0.3, duration: 1.1, times: [0, 0.3, 0.65, 1] }}>
          {record.weight_kg ? `${fmt(record.weight_kg, record.weight_kg % 1 ? 1 : 0)} kg × ${record.reps}` : `${record.reps} Wdh.`}
        </motion.p>
        <p className="pb-1 text-right text-[12px] leading-tight tabular-nums" style={{ color: 'rgba(242,236,226,0.6)' }}>
          geschätztes Max.<br /><span style={{ color: '#f2ece0' }}>{fmt(record.e1rm_kg, 1)} kg</span> ({signed(record.e1rm_kg - record.previous_e1rm_kg, 1)})
        </p>
      </div>
      {!reduce && <span aria-hidden="true" className="absolute bottom-0 left-1/2">
        {sparks.map((spark, index) => <motion.span key={index} className="absolute rounded-full"
          style={{ width: spark.size, height: spark.size, background: '#ffe2a8', boxShadow: '0 0 8px 2px rgba(255,150,40,0.9)' }}
          initial={{ opacity: 0, x: 0, y: 0 }}
          animate={{ opacity: [0, 1, 1, 0], x: spark.x * 1.6, y: [0, Math.abs(spark.y) * 0.4, Math.abs(spark.y) * 0.4 + spark.fall] }}
          transition={{ delay: 0.3, duration: spark.duration + 0.2, ease: 'easeOut', times: [0, 0.08, 0.6, 1] }} />)}
      </span>}
    </motion.div>
  </div>, document.body);
}
