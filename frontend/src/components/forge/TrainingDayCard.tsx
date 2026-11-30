import { Loader2, MoreHorizontal, Play, Trophy } from 'lucide-react';
import type { ForgePlan, ForgePlanOverview } from '../../api/api';
import ForgePlanImagePreview from '../ForgePlanImagePreview';
import Sparkline from './Sparkline';
import { estimateMinutes, muscleLabel, planMuscleFocus, relativeDays } from './labels';
import { DIM, EMBER, EMBER_BORDER, HOT, TEXT } from './workshop';

type DayStats = ForgePlanOverview['days'][string] | undefined;

/** One training day: image, name, what it trains, and how it has been going lately; starts right from here. */
export default function TrainingDayCard({ plan, stats, next, starting, onOpen, onStart, onMenu }: {
  plan: ForgePlan;
  stats: DayStats;
  /** The program's next day: the card glows. */
  next: boolean;
  starting: boolean;
  onOpen: () => void;
  onStart: () => void;
  onMenu: () => void;
}) {
  const course = plan.plan_type === 'course';
  const rows = plan.exercises.map((entry) => ({
    warmups: entry.sets.filter((set) => set.set_type === 'warmup').length,
    workings: entry.sets.filter((set) => set.set_type === 'working').length,
  }));
  const workSets = rows.reduce((sum, row) => sum + row.workings, 0);
  const meta = course ? `Kurs · ${plan.default_duration_minutes} Min.` : `${plan.exercises.length} Übungen · ${workSets} Sätze · ca. ${estimateMinutes(rows)} Min.`;
  const muscles = planMuscleFocus(plan, 4).map(muscleLabel).join(' · ');
  const last = relativeDays(stats?.last_date ? `${stats.last_date}T12:00:00` : null);
  const volumes = (stats?.volumes ?? []).map((item) => item.volume_kg);

  return <article className="card-forge relative flex overflow-hidden" style={{
    borderColor: next ? 'rgba(255,154,60,0.55)' : EMBER_BORDER,
    boxShadow: next ? '0 0 26px -10px rgba(255,122,26,0.6)' : 'none',
    background: 'linear-gradient(180deg, rgba(255,154,60,0.045), rgba(255,247,235,0.02) 70%)',
  }}>
    {plan.has_image && <ForgePlanImagePreview plan={plan} className="m-2 mr-0 w-[84px] shrink-0 self-stretch rounded-xl" />}
    <div className="min-w-0 flex-1">
      <div className="flex items-start">
        <button type="button" onClick={onOpen} className="tap min-w-0 flex-1 px-4 pb-2 pt-3.5 text-left">
          {next && <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Als Nächstes</span>}
          <span className="forge-display block truncate text-[26px]" style={{ color: next ? HOT : TEXT }}>{plan.name}</span>
          <span className="mt-1 block text-[12px] tabular-nums" style={{ color: DIM }}>{meta}</span>
          {muscles && !course && <span className="mt-0.5 block truncate text-[12px]" style={{ color: TEXT }}>{muscles}</span>}
        </button>
        <button type="button" onClick={onMenu} className="tap flex h-11 w-11 shrink-0 items-center justify-center" aria-label={`Aktionen für ${plan.name}`} style={{ color: DIM }}><MoreHorizontal size={19} /></button>
      </div>
      <div className="flex items-center gap-3 px-4 pb-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 text-[11.5px] tabular-nums" style={{ color: DIM }}>
          <span className="shrink-0">{last ? `zuletzt ${last}` : 'noch nie trainiert'}</span>
          {volumes.length > 1 && <Sparkline values={volumes} width={56} height={20} label={`Volumen der letzten ${volumes.length} Einheiten`} />}
          {(stats?.records_28d ?? 0) > 0 && <span className="flex shrink-0 items-center gap-1 font-semibold" style={{ color: EMBER }}><Trophy size={12} />{stats!.records_28d}</span>}
        </div>
        <button type="button" onClick={onStart} disabled={starting} aria-label={course ? `${plan.name} als erledigt markieren` : `${plan.name} starten`}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold disabled:opacity-60"
          style={next ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } : { color: HOT, border: '1px solid rgba(255,154,60,0.4)' }}>
          {starting ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} fill="currentColor" />}{course ? 'Erledigt' : 'Starten'}
        </button>
      </div>
    </div>
  </article>;
}
