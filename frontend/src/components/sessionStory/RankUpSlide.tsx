import { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { RankEvent } from '../../api/api';
import Emblem from '../ranks/Emblem';
import { TIER_COLOR } from '../ranks/rankMath';

const SHAKE_S = 0.95;      // the old emblem trembles, then bursts
const BURST_S = 1.05;      // flash, shockwave, shards and sparks
const RISE_S = 1.25;       // the new emblem rises out of the light

/** Deterministic scatter, so every render of the slide looks the same. */
const jitter = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * The page of the training story for a new rank: the old emblem trembles and explodes into shards and sparks, a
 * flash and a shockwave, and the new emblem rises with its notches. Further promotions of the same training follow
 * underneath.
 */
export default function RankUpSlide({ events }: { events: RankEvent[] }) {
  const reduce = useReducedMotion();
  const main = useMemo(() => [...events].sort((a, b) => (b.to.division - (b.from?.division ?? -1)) - (a.to.division - (a.from?.division ?? -1)) || b.to.division - a.to.division)[0], [events]);
  const others = events.filter((event) => event !== main);
  const newColor = TIER_COLOR[main.to.tier] ?? '#f3c46b';
  const oldColor = main.from ? TIER_COLOR[main.from.tier] ?? '#a7a19a' : newColor;
  const shards = useMemo(() => Array.from({ length: 26 }, (_, i) => {
    const angle = (i / 26) * Math.PI * 2 + jitter(i, 1) * 0.5;
    const distance = 130 + jitter(i, 2) * 150;
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, rotate: (jitter(i, 3) - 0.5) * 540, size: 8 + jitter(i, 4) * 16, delay: jitter(i, 5) * 0.08 };
  }), []);
  const sparks = useMemo(() => Array.from({ length: 34 }, (_, i) => {
    const angle = (i / 34) * Math.PI * 2 + jitter(i, 6);
    const distance = 90 + jitter(i, 7) * 220;
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance - 40 * jitter(i, 8), size: 3 + jitter(i, 9) * 4, delay: jitter(i, 10) * 0.15 };
  }), []);
  const t = (s: number) => (reduce ? 0 : s);

  return <div className="recap-slide overflow-hidden" style={{ color: 'var(--recap-fg)' }}>
    <p className="relative text-[12px] font-semibold uppercase tracking-[0.22em]" style={{ color: newColor }}>{main.first ? 'Dein erster Rang' : 'Neuer Rang'}</p>
    <h2 className="forge-display relative mt-2 text-[34px] leading-[1]">{main.name}</h2>

    <div className="relative mx-auto mt-4 flex h-[46%] min-h-[260px] w-full items-center justify-center">
      {/* rays behind the new emblem */}
      <motion.div className="pointer-events-none absolute h-[150%] w-[150%] rounded-full"
        style={{ background: `conic-gradient(from 0deg, transparent 0deg, ${newColor}33 10deg, transparent 24deg, transparent 45deg, ${newColor}26 56deg, transparent 70deg, transparent 90deg, ${newColor}33 100deg, transparent 114deg, transparent 135deg, ${newColor}26 146deg, transparent 160deg, transparent 180deg, ${newColor}33 190deg, transparent 204deg, transparent 225deg, ${newColor}26 236deg, transparent 250deg, transparent 270deg, ${newColor}33 280deg, transparent 294deg, transparent 315deg, ${newColor}26 326deg, transparent 340deg)` }}
        initial={{ opacity: 0, rotate: 0 }} animate={{ opacity: [0, 0, 1], rotate: reduce ? 0 : 90 }}
        transition={{ opacity: { duration: t(RISE_S) + 0.4, times: [0, 0.75, 1] }, rotate: { duration: 14, ease: 'linear', repeat: Infinity } }} />
      <motion.div className="pointer-events-none absolute h-[70%] w-[70%] rounded-full" style={{ background: `radial-gradient(circle, ${newColor}55, transparent 65%)` }}
        initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 0, 1, 0.7], scale: [0.4, 0.4, 1.2, 1] }} transition={{ duration: t(RISE_S) + 0.6, times: [0, 0.7, 0.9, 1] }} />

      {/* the old emblem trembles and bursts */}
      {main.from && !reduce && <motion.div className="absolute" initial={{ opacity: 1, scale: 1 }}
        animate={{ x: [0, -3, 4, -5, 6, -7, 7, -8, 0], scale: [1, 1, 1.03, 1.03, 1.06, 1.06, 1.1, 1.12, 0.2], opacity: [1, 1, 1, 1, 1, 1, 1, 1, 0] }}
        transition={{ duration: BURST_S, times: [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, 1] }}>
        <motion.div animate={{ filter: ['brightness(1)', 'brightness(1.4)', 'brightness(2.4)'] }} transition={{ duration: SHAKE_S }}>
          <Emblem tier={main.from.tier} step={main.from.step} size={200} />
        </motion.div>
      </motion.div>}

      {/* flash and shockwave */}
      {!reduce && <>
        <motion.div className="pointer-events-none absolute h-[120%] w-[120%] rounded-full" style={{ background: 'radial-gradient(circle, #fff8e6, transparent 60%)' }}
          initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: [0, 0.95, 0], scale: [0.3, 1.1, 1.4] }} transition={{ delay: SHAKE_S, duration: 0.55 }} />
        <motion.div className="pointer-events-none absolute h-40 w-40 rounded-full" style={{ border: `4px solid ${oldColor}`, boxShadow: `0 0 30px ${oldColor}` }}
          initial={{ opacity: 0, scale: 0.2 }} animate={{ opacity: [0, 0.9, 0], scale: [0.2, 1.6, 3] }} transition={{ delay: SHAKE_S, duration: 0.8, ease: 'easeOut' }} />
        {shards.map((shard, i) => <motion.span key={`s${i}`} className="pointer-events-none absolute"
          style={{ width: shard.size, height: shard.size * 0.7, background: `linear-gradient(135deg, ${oldColor}, #2b1408)`, clipPath: 'polygon(0 0, 100% 30%, 70% 100%, 10% 80%)', boxShadow: `0 0 6px ${oldColor}` }}
          initial={{ opacity: 0, x: 0, y: 0, rotate: 0 }}
          animate={{ opacity: [0, 1, 1, 0], x: [0, shard.x * 0.6, shard.x], y: [0, shard.y * 0.6, shard.y + 60], rotate: shard.rotate }}
          transition={{ delay: SHAKE_S + shard.delay, duration: 1.1, ease: 'easeOut' }} />)}
        {sparks.map((spark, i) => <motion.span key={`p${i}`} className="pointer-events-none absolute rounded-full"
          style={{ width: spark.size, height: spark.size, background: i % 3 ? '#ffb347' : newColor, boxShadow: `0 0 8px ${i % 3 ? '#ff8a2a' : newColor}` }}
          initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: [0, 1, 0], x: spark.x, y: [0, spark.y, spark.y + 90] }}
          transition={{ delay: SHAKE_S + 0.05 + spark.delay, duration: 1.4, ease: 'easeOut' }} />)}
      </>}

      {/* the new emblem rises */}
      <motion.div className="relative" initial={reduce ? false : { opacity: 0, scale: 0.2, rotate: -10 }}
        animate={{ opacity: 1, scale: [0.2, 1.18, 1], rotate: [-10, 3, 0] }} transition={{ delay: t(RISE_S), duration: 0.7, ease: 'easeOut' }}
        style={{ filter: `drop-shadow(0 0 28px ${newColor}88)` }}>
        <Emblem tier={main.to.tier} step={main.to.step} size={220} />
      </motion.div>
    </div>

    <motion.div className="relative mt-auto" initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: t(RISE_S) + 0.45, duration: 0.5 }}>
      <p className="forge-display text-[44px] uppercase leading-none tracking-[0.06em]" style={{ color: newColor, textShadow: `0 0 24px ${newColor}66` }}>{main.to.label}</p>
      <p className="mt-2 text-[15px]" style={{ color: 'var(--recap-dim)' }}>
        {main.from ? <>{main.from.label} → <span style={{ color: 'var(--recap-fg)' }}>{main.to.label}</span> · </> : null}stärker als {Math.round(main.percent)} %
      </p>
      {others.length > 0 && <ul className="mt-4 space-y-1.5">
        {others.slice(0, 4).map((event, index) => <motion.li key={event.exercise_id} className="flex items-center gap-2.5 text-[14px]"
          initial={reduce ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t(RISE_S) + 0.8 + index * 0.25 }}>
          <Emblem tier={event.to.tier} step={event.to.step} size={30} />
          <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--recap-dim)' }}>{event.name}</span>
          <span className="shrink-0" style={{ color: TIER_COLOR[event.to.tier] }}>{event.to.label}</span>
        </motion.li>)}
      </ul>}
    </motion.div>
  </div>;
}
