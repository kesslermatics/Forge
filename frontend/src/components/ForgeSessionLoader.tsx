import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, Hammer } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { COACHING_STEPS, preparationHeat } from './forgeSession/coachingProgress';
import type { CoachingProgress } from './forgeSession/coachingProgress';
import { heatColor } from './forgeSession/heat';
import { THEMES, fmt } from './recap/format';
import { scatter } from './recap/scatter';
import './recap/recap.css';

/** Forge temperature shown for heat 0 … 1: room temperature up to white heat. */
const ROOM_C = 20;
const WHITE_HEAT_C = 1250;

const EMBERS = Array.from({ length: 26 }, (_, index) => ({
  left: 4 + scatter(index, 51) * 92,
  rise: 300 + scatter(index, 52) * 420,
  drift: (scatter(index, 53) - 0.5) * 80,
  size: 1.8 + scatter(index, 54) * 2.6,
  duration: 3 + scatter(index, 55) * 3,
  delay: scatter(index, 56) * 3,
}));

const seconds = (from: number | undefined, now: number) => (from ? Math.max(0, Math.round((now - from) / 1000)) : 0);

/** What the current step is doing, in one line under its name. */
function activeDetail(progress: CoachingProgress, now: number): string | null {
  const ai = progress.ai;
  const step = progress.steps.ai;
  // Plain progress, no hint of what does the work behind it (no "thinking", no retry counter).
  if (step.status !== 'active') return null;
  if (!ai || ai.phase === 'thinking') return `Gewichte werden abgewogen · ${seconds(step.startedAt, now)} s`;
  return `${ai.doneExercises}/${ai.totalExercises} Übungen · ${ai.doneSets}/${ai.totalSets} Sätze stehen`;
}

/**
 * While the session is prepared the forge heats up: the temperature and the glowing bar follow the real
 * server steps, embers rise faster the hotter it gets, and the step at work is named in large type.
 */
export default function ForgeSessionLoader({ preparing, progress, name }: {
  preparing: boolean;
  progress?: CoachingProgress | null;
  /** Session name, once the snapshot is loaded. */
  name?: string | null;
}) {
  const reduce = useReducedMotion();
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const heat = preparationHeat(preparing ? progress : null, progress?.startedAt ?? startedAt, now);
  const spring = useSpring(0, { stiffness: 38, damping: 18 });
  useEffect(() => { spring.set(heat); }, [heat, spring]);
  const temperature = useTransform(spring, (value) => `${fmt(Math.round(ROOM_C + value * (WHITE_HEAT_C - ROOM_C)))} °C`);
  const barWidth = useTransform(spring, (value) => `${Math.max(3, value * 100)}%`);
  const barFill = useTransform(spring, (value) => `linear-gradient(90deg, ${heatColor(0.15)}, ${heatColor(0.1 + value * 0.9)})`);
  const barGlow = useTransform(spring, (value) => `0 0 ${6 + value * 30}px ${heatColor(value, 0.25 + value * 0.5)}`);
  const nameColor = useTransform(spring, (value) => heatColor(0.2 + value * 0.8));
  const nameGlow = useTransform(spring, (value) => `0 0 ${value * 28}px ${heatColor(value, value * 0.6)}`);
  const glowOpacity = useTransform(spring, (value) => 0.15 + value * 0.85);

  const active = progress ? COACHING_STEPS.find((step) => progress.steps[step.id].status === 'active') : undefined;
  const headline = !preparing ? 'Session wird geladen' : active?.label ?? (progress ? 'Gleich geht es los' : 'Die Schmiede heizt an');
  const detail = progress && preparing ? activeDetail(progress, now) : null;
  const embers = reduce ? [] : EMBERS.slice(0, Math.round(5 + heat * 21));
  const theme = THEMES.iron;
  const style = { '--recap-bg': theme.bg, '--recap-fg': theme.fg, '--recap-dim': theme.dim, '--recap-accent': theme.accent } as CSSProperties;

  return <MotionConfig reducedMotion="user">
    <div className="recap-root" role="status" aria-live="polite" aria-label={preparing ? 'Forge bereitet deine Session vor' : 'Forge lädt deine Session'}>
      <div className="recap-stage" style={style}>
        <motion.div aria-hidden="true" className="pointer-events-none absolute inset-x-[-30%] bottom-[-45%] h-[85%] rounded-full"
          style={{ opacity: glowOpacity, background: 'radial-gradient(closest-side, rgba(255,120,30,0.6), rgba(255,80,10,0.18) 55%, transparent)' }} />
        {embers.map((ember, index) => <motion.span key={index} aria-hidden="true"
          className="pointer-events-none absolute bottom-[3%] rounded-full"
          style={{ left: `${ember.left}%`, width: ember.size, height: ember.size, background: '#ffb35c', boxShadow: '0 0 6px 1px rgba(255,140,40,0.8)' }}
          initial={{ opacity: 0, y: 0, x: 0 }} animate={{ opacity: [0, 0.95, 0], y: -ember.rise, x: ember.drift }}
          transition={{ delay: ember.delay, duration: ember.duration * (1.2 - heat * 0.5), repeat: Infinity, ease: 'easeOut' }} />)}

        {/* No story progress bar here, so the content can start higher. */}
        <div className="recap-slide" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 40px)' }}>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#ffb35c' }}><Hammer size={13} />Forge Coach</p>
          <p className="mt-5 text-[17px] font-medium">{preparing ? 'Deine Session wird vorbereitet' : 'Einen Moment'}</p>
          {name && <motion.h1 className="recap-display mt-2 break-words"
            style={{ fontSize: `min(84px, ${Math.floor(150 / Math.max(4, ...name.split(/\s+/).map((word) => word.length)))}vw)`, color: nameColor, textShadow: nameGlow }}
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>{name}</motion.h1>}

          <div className="mt-6">
            <div className="flex items-baseline justify-between">
              <motion.span className="recap-display text-[50px]">{temperature}</motion.span>
              {progress && preparing && <span className="recap-dim text-[13px] tabular-nums">{seconds(progress.startedAt, now)} s</span>}
            </div>
            <div className="mt-3 h-[18px] overflow-hidden rounded-[5px]" style={{ background: 'rgba(242,236,224,0.07)', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.6)' }}
              role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(heat * 100)} aria-label="Vorbereitung">
              <motion.div className="relative h-full overflow-hidden rounded-[5px]" style={{ width: barWidth, background: barFill, boxShadow: barGlow }}>
                {!reduce && <motion.span aria-hidden="true" className="absolute inset-y-0 w-1/3"
                  style={{ background: 'linear-gradient(90deg, transparent, rgba(255,250,235,0.45), transparent)' }}
                  initial={{ left: '-35%' }} animate={{ left: '105%' }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.4 }} />}
              </motion.div>
            </div>
          </div>

          <div className="mt-6 min-h-[60px]">
            <AnimatePresence mode="wait">
              <motion.div key={headline} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3 }}>
                <h2 className="text-[26px] font-semibold leading-tight tracking-tight" style={{ color: '#ffd38f' }}>{headline}</h2>
                {detail && <p className="recap-dim mt-1 text-[14px] tabular-nums">{detail}</p>}
              </motion.div>
            </AnimatePresence>
          </div>

          {progress && preparing && <ol className="mt-auto flex flex-col gap-2 pt-5">
            {COACHING_STEPS.map((step, index) => {
              const state = progress.steps[step.id];
              const color = heatColor(0.25 + (0.75 * (index + 1)) / COACHING_STEPS.length);
              return <li key={step.id} className="flex items-start gap-3">
                <span className="mt-[3px] flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full" style={{
                  background: state.status === 'done' ? color : 'transparent',
                  border: state.status === 'done' ? 'none' : `1.5px solid ${state.status === 'active' ? color : 'rgba(242,236,224,0.2)'}`,
                  boxShadow: state.status === 'pending' ? 'none' : `0 0 10px ${color}`,
                  transition: 'all 0.4s',
                }}>
                  {state.status === 'done' && <Check size={10} strokeWidth={3.5} color="#1d0f03" />}
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium" style={{ color: state.status === 'pending' ? 'rgba(242,236,224,0.32)' : '#f2ece0' }}>{step.label}</p>
                  {state.status === 'done' && state.detail && <p className="recap-dim mt-0.5 text-[12px]">{state.detail}</p>}
                </div>
              </li>;
            })}
          </ol>}
        </div>
      </div>
    </div>
  </MotionConfig>;
}
