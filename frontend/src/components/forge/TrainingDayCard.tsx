import { Loader2, MoreHorizontal, Play, Trophy } from 'lucide-react';
import type { ForgePlan, ForgePlanOverview } from '../../api/api';
import ForgePlanImagePreview from '../ForgePlanImagePreview';
import { estimateMinutes, relativeDays } from './labels';
import { DIM, EMBER, EMBER_BORDER, HOT, TEXT } from './workshop';

type DayStats = ForgePlanOverview['days'][string] | undefined;

/** One training day, kept calm: image, name, one line of facts, records, and the start button. */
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
  const last = relativeDays(stats?.last_date ? `${stats.last_date}T12:00:00` : null);
  const facts = course ? `Kurs · ${plan.default_duration_minutes} Min.` : `${plan.exercises.length} Übungen · ca. ${estimateMinutes(rows)} Min.`;
  const records = stats?.records_28d ?? 0;

  return <article className="card-forge flex overflow-hidden" style={{
    borderColor: next ? 'rgba(255,154,60,0.55)' : EMBER_BORDER,
    boxShadow: next ? '0 0 26px -10px rgba(255,122,26,0.6)' : 'none',
    background: 'linear-gradient(180deg, rgba(255,154,60,0.045), rgba(255,247,235,0.02) 70%)',
  }}>
    {/* The whole image, rounded on every corner, with a little room around it (portrait cards stay whole). */}
    {plan.has_image && <ForgePlanImagePreview plan={plan} fit="natural" className="my-2.5 ml-2.5 flex h-[104px] max-w-[96px] shrink-0 items-center self-center" imageClassName="rounded-[10px] shadow-[0_6px_16px_-6px_rgba(0,0,0,0.8)]" />}
    <div className="min-w-0 flex-1 py-3 pl-4 pr-2">
      <div className="flex items-start gap-1">
        <button type="button" onClick={onOpen} className="tap min-w-0 flex-1 text-left">
          {next && <span className="block text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Als Nächstes</span>}
          <span className="forge-display line-clamp-2 text-[26px]" style={{ color: next ? HOT : TEXT }}>{plan.name}</span>
          <span className="mt-0.5 block text-[12px] leading-snug tabular-nums" style={{ color: DIM }}>{facts}</span>
        </button>
        <button type="button" onClick={onMenu} className="tap -mt-1 flex h-10 w-10 shrink-0 items-center justify-center relative hit" aria-label={`Aktionen für ${plan.name}`} style={{ color: DIM }}><MoreHorizontal size={19} /></button>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-3 pr-2">
        <span className="flex min-w-0 items-center gap-2.5 text-[12px] tabular-nums" style={{ color: DIM }}>
          <span className="truncate">{last ?? 'noch nie'}</span>
          {records > 0 && <span className="flex shrink-0 items-center gap-1 font-semibold" style={{ color: EMBER }} aria-label={`${records} Rekorde in 4 Wochen`} title="Rekorde in 4 Wochen"><Trophy size={13} />{records}</span>}
        </span>
        <button type="button" onClick={onStart} disabled={starting} aria-label={course ? `${plan.name} als erledigt markieren` : `${plan.name} starten`}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold disabled:opacity-60 relative hit"
          style={next ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } : { color: HOT, border: '1px solid rgba(255,154,60,0.4)' }}>
          {starting ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} fill="currentColor" />}{course ? 'Erledigt' : 'Starten'}
        </button>
      </div>
    </div>
  </article>;
}
