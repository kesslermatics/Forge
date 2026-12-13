import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ForgeSessionSet, RankExercise } from '../../api/api';
import { haptic } from '../forgeSession/shared';
import Emblem from './Emblem';
import { TIER_COLOR, divisionAt, percentAt, progressTo, tableValue } from './rankMath';

const DIM = 'rgba(242,236,226,0.55)';
const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const label = (row: RankExercise, index: number) => row.thresholds?.[index]?.label ?? '';

/**
 * The rank of the exercise being trained, live: today's sets count at once. A set that reaches the next step makes
 * the emblem flare up; the story after the training celebrates it properly.
 */
export default function RankStrip({ row, todaySets, live, onReading }: {
  row: RankExercise;
  todaySets: ForgeSessionSet[];
  live: boolean;
  onReading?: (reading: 'combined') => void;
}) {
  const reduce = useReducedMotion();
  const thresholds = row.thresholds ?? [];
  const today = useMemo(() => todaySets
    .filter((set) => set.completed && set.set_type === 'working' && (set.actual_reps ?? 0) >= 1 && (set.actual_reps ?? 0) <= 12
      && ((set.actual_weight_kg ?? 0) > 0 || row.unit === 'added'))
    .reduce((best, set) => Math.max(best, tableValue(row, set.actual_weight_kg ?? 0, set.actual_reps ?? 0)), 0), [todaySets, row]);
  const held = row.rank?.division ?? null;
  const value = Math.max(row.best?.e1rm ?? 0, today);
  const reached = thresholds.length && value > 0 ? divisionAt(thresholds, value) : null;
  const shown = held === null ? reached : Math.max(held, reached ?? 0);

  // A step reached in this training: flare once per new step (state adjusted while rendering, timers in the effect).
  const [flare, setFlare] = useState<number | null>(null);
  const [prevShown, setPrevShown] = useState(shown);
  if (shown !== prevShown) {
    setPrevShown(shown);
    if (live && shown !== null && prevShown !== null && shown > prevShown) setFlare(shown);
  }
  useEffect(() => {
    if (flare === null) return;
    haptic([20, 50, 20, 50, 60]);
    const timer = window.setTimeout(() => setFlare(null), 3200);
    return () => window.clearTimeout(timer);
  }, [flare]);

  if (shown === null || !thresholds.length) {
    return row.suspect ? <Suspect row={row} onReading={onReading} /> : null;
  }
  const step = thresholds[shown];
  const next = thresholds[shown + 1];
  const color = TIER_COLOR[step.tier] ?? '#f3c46b';
  const percent = Math.max(row.rank?.percent ?? 0, today ? percentAt(thresholds, today) : 0);
  const progress = progressTo(thresholds, shown, value);
  const nextHint = (() => {
    if (!next) return 'Ganz oben. Mehr gibt es nicht.';
    if (row.next && row.next.division === next.division && held === shown) {
      const at = row.next.reps_at_weight;
      if (at && at.reps > (row.best?.reps ?? 0)) return `${at.reps} Wdh. mit ${kg(at.weight)} kg → ${next.label}`;
      return `${kg(row.next.weight_at_reps['5'])} kg × 5 → ${next.label}`;
    }
    return `Weiter Richtung ${next.label}`;
  })();

  return <>
  <div className="relative mx-4 mb-3 flex items-center gap-3 overflow-hidden rounded-2xl px-3 py-2.5"
    style={{ background: `linear-gradient(90deg, ${color}14, rgba(255,247,235,0.02))`, border: `1px solid ${color}2e` }}>
    <Emblem tier={step.tier} step={step.step} size={50} glow={flare !== null} />
    <div className="min-w-0 flex-1">
      <p className="flex items-baseline justify-between gap-2">
        <span className="forge-display truncate text-[15px] uppercase tracking-[0.08em]" style={{ color }}>{step.label}</span>
        <span className="shrink-0 text-[11.5px]" style={{ color: DIM }}>stärker als {Math.round(percent)} %</span>
      </p>
      <div className="mt-1.5 h-[5px] overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.08)' }}>
        <motion.div className="h-full rounded-full" initial={false} animate={{ width: `${progress * 100}%` }} transition={{ duration: reduce ? 0 : 0.6 }}
          style={{ background: `linear-gradient(90deg, ${color}99, ${color})` }} />
      </div>
      {flare !== null
        ? <motion.p className="mt-1 truncate text-[11.5px] font-semibold uppercase tracking-[0.12em]" style={{ color, textShadow: `0 0 10px ${color}` }}
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>Neuer Rang erreicht!</motion.p>
        : <p className="mt-1 truncate text-[11.5px]" style={{ color: DIM }}>
          {row.rank?.falling && held === shown ? `Fällt in ${daysLeft(row.rank.below_since)} Tagen auf ${label(row, row.rank.live_division)} · ` : ''}{nextHint}
        </p>}
    </div>
    <AnimatePresence>
      {flare !== null && <motion.div className="pointer-events-none absolute inset-0"
        initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.6] }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}
        style={{ background: `radial-gradient(120% 160% at 10% 50%, ${color}55, transparent 62%)` }} />}
    </AnimatePresence>
  </div>
  {row.suspect && <Suspect row={row} onReading={onReading} />}
  </>;
}

function daysLeft(since: string | null): number {
  if (!since) return 7;
  const passed = Math.floor((Date.now() - new Date(`${since}T12:00:00`).getTime()) / 86400000);
  return Math.max(1, 7 - passed);
}

function Suspect({ row, onReading }: { row: RankExercise; onReading?: (reading: 'combined') => void }) {
  return <div className="mx-4 mb-3 rounded-2xl px-3 py-2.5 text-[12px] leading-relaxed" style={{ color: DIM, background: 'rgba(255,247,235,0.03)', border: '1px solid rgba(255,247,235,0.08)' }}>
    {row.suspect}
    {onReading && <button type="button" onClick={() => onReading('combined')} className="tap ml-1 font-semibold" style={{ color: '#ff9a3c' }}>Auf „beide zusammen“ stellen</button>}
  </div>;
}
