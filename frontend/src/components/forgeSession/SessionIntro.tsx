import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { THEMES } from '../recap/format';
import { scatter } from '../recap/scatter';
import '../recap/recap.css';

const STRIKE = 0.55;

const EMBERS = Array.from({ length: 12 }, (_, index) => ({
  left: 6 + scatter(index, 31) * 88,
  rise: 360 + scatter(index, 32) * 380,
  drift: (scatter(index, 33) - 0.5) * 70,
  size: 2 + scatter(index, 34) * 2.5,
  duration: 4 + scatter(index, 35) * 3.5,
  delay: 0.8 + scatter(index, 36) * 2.5,
}));

const SPARKS = Array.from({ length: 26 }, (_, index) => {
  const angle = (-170 + scatter(index, 41) * 160) * (Math.PI / 180);
  const reach = 60 + scatter(index, 42) * 160;
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, fall: 50 + scatter(index, 43) * 110, size: 2 + scatter(index, 44) * 3, duration: 0.6 + scatter(index, 45) * 0.7 };
});

/**
 * The workout opens like the forge being lit: the session name is struck, the coach's plan for today
 * follows, the exercises line up. One tap on "Los geht's" (or Escape) and the workout starts.
 */
export default function SessionIntro({ name, headline, focus, exercises, onStart }: {
  name: string;
  headline: string;
  focus: string;
  exercises: string[];
  onStart: () => void;
}) {
  const reduce = useReducedMotion();
  const theme = THEMES.iron;
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length), 4);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onStart(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previousOverflow; };
  }, [onStart]);

  const style = { '--recap-bg': theme.bg, '--recap-fg': theme.fg, '--recap-dim': theme.dim, '--recap-accent': theme.accent } as CSSProperties;
  return <MotionConfig reducedMotion="user">
    {/* Leaving (inside AnimatePresence): the forge flares up and opens onto the workout underneath. */}
    <motion.div className="recap-root" role="dialog" aria-modal="true" aria-label={`Training ${name}`}
      exit={{ opacity: [1, 1, 0], backgroundColor: ['#0a0806', '#4a1f08', '#4a1f08'], transition: { duration: 0.55, times: [0, 0.35, 1], ease: 'easeIn' } }}>
      <motion.div className="recap-stage" style={style} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}
        exit={{ scale: 1.08, opacity: 0, transition: { duration: 0.2, ease: 'easeIn' } }}>
        <motion.div aria-hidden="true" className="pointer-events-none absolute inset-x-[-30%] bottom-[-40%] h-[80%] rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(255,120,30,0.5), rgba(255,80,10,0.16) 55%, transparent)' }}
          initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: STRIKE, duration: 2.4, ease: 'easeOut' }} />
        {!reduce && EMBERS.map((ember, index) => <motion.span key={index} aria-hidden="true"
          className="pointer-events-none absolute bottom-[4%] rounded-full"
          style={{ left: `${ember.left}%`, width: ember.size, height: ember.size, background: '#ffb35c', boxShadow: '0 0 6px 1px rgba(255,140,40,0.8)' }}
          initial={{ opacity: 0, y: 0, x: 0 }} animate={{ opacity: [0, 0.95, 0], y: -ember.rise, x: ember.drift }}
          transition={{ delay: ember.delay, duration: ember.duration, repeat: Infinity, ease: 'easeOut' }} />)}

        <motion.div className="recap-slide overflow-y-auto"
          animate={reduce ? undefined : { x: [0, -7, 6, -3, 0], y: [0, 4, -2, 1, 0] }} transition={{ delay: STRIKE, duration: 0.38 }}>
          <motion.p className="text-[17px] font-medium" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>Heute in der Schmiede</motion.p>
          <div className="relative mt-2">
            <motion.h1 className="recap-display break-words"
              style={{ fontSize: `min(104px, ${Math.floor(150 / longest)}vw)` }}
              initial={{ y: -140, scale: 1.2, opacity: 0, color: '#3b342d' }}
              animate={{ y: 0, scale: 1, opacity: 1, color: ['#3b342d', '#8f2a0e', '#ff7a1a', '#ffd38f'] }}
              transition={{
                y: { delay: 0.2, duration: STRIKE - 0.2, ease: [0.55, 0, 1, 0.45] },
                scale: { delay: 0.2, duration: STRIKE - 0.2, ease: [0.55, 0, 1, 0.45] },
                opacity: { delay: 0.2, duration: 0.1 },
                color: { delay: STRIKE + 0.1, duration: 2.2, times: [0, 0.3, 0.65, 1], ease: 'easeIn' },
              }}>{name}</motion.h1>
            {!reduce && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-[30%]">
              {SPARKS.map((spark, index) => <motion.span key={index} className="absolute rounded-full"
                style={{ width: spark.size, height: spark.size, background: '#ffe2a8', boxShadow: '0 0 8px 2px rgba(255,150,40,0.9)' }}
                initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: [0, 1, 1, 0], x: spark.x, y: [0, spark.y, spark.y + spark.fall] }}
                transition={{ delay: STRIKE, duration: spark.duration, ease: 'easeOut', times: [0, 0.1, 0.6, 1] }} />)}
            </span>}
          </div>

          <motion.h2 className="mt-7 text-[24px] font-semibold leading-[1.2] tracking-tight" style={{ color: 'var(--recap-accent)' }}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4, duration: 0.45 }}>{headline}</motion.h2>
          {focus && <motion.p className="recap-dim mt-3 text-[16px] leading-[1.5]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.9, duration: 0.5 }}>{focus}</motion.p>}

          <ol className="mt-6 flex flex-wrap gap-2" aria-label="Übungen">
            {exercises.map((exercise, index) => <motion.li key={`${exercise}-${index}`}
              className="rounded-full px-3 py-1.5 text-[13px] font-semibold"
              style={{ background: 'rgba(242,236,224,0.08)', border: '1px solid rgba(255,170,80,0.25)' }}
              initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 2.3 + index * 0.12, type: 'spring', stiffness: 420, damping: 22 }}>
              <span className="recap-dim mr-1.5 tabular-nums">{index + 1}</span>{exercise}
            </motion.li>)}
          </ol>

          {/* Stays reachable on small phones even when the plan is long. */}
          <motion.div className="sticky bottom-0 mt-auto pt-6"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.4 }}>
            <button type="button" onClick={onStart} className="recap-button w-full" style={{ background: '#ffd38f', color: '#1d0f03' }}>Los geht's</button>
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>
  </MotionConfig>;
}
