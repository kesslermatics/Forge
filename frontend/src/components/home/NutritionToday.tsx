import { Plus, Target, UtensilsCrossed } from 'lucide-react';
import type { TrackDay } from '../../api/api';
import { MacroPills } from '../track/shared';
import { CARBS, DIM, FAT, GOLD_LIGHT, GOLD_METAL, ON_GOLD, PROTEIN, SAND, TEXT } from '../track/trackUtils';
import { FIBER, OVER, SALT, SUGAR, TRACK } from '../nutrition/overviewUtils';
import { useDayInGoal } from '../track/moments';
import { DayGoalBadge } from '../track/shared';

const MID = 'rgba(242,236,226,0.72)';
/** Above this share of the calorie goal the bar turns copper. */
const OVER_SHARE = 1.05;

function MacroBar({ label, current, goal, color, limit = false, decimals = 0 }: { label: string; current: number; goal: number; color: string; limit?: boolean; decimals?: number }) {
  const share = goal > 0 ? Math.min(current / goal, 1) : 0;
  const over = limit && current > goal;
  return <div>
    <div className="mb-1 flex items-baseline justify-between">
      <span className="text-[11px]" style={{ color: DIM }}>{label}</span>
      <span className="text-[11px] tabular-nums" style={{ color: MID }}>
        <span style={{ color: over ? OVER : undefined }}>{current.toFixed(decimals)}</span><span style={{ color: DIM }}>{limit ? ' von max. ' : '/'}{goal}g</span>
      </span>
    </div>
    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: TRACK }}>
      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: over ? OVER : color, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
    </div>
  </div>;
}

/** Today's food on the home screen, in the calm gold of the nutrition pages: the calories fill up, then the macros. */
export default function NutritionToday({ day, onGoals, onTrack }: { day: TrackDay; onGoals: () => void; onTrack: () => void }) {
  const goals = day.goals ?? null;
  const kcal = Math.round(day.totals.kcal);
  const share = goals ? day.totals.kcal / (goals.kcal || 1) : 0;
  const left = goals ? Math.round(goals.kcal - day.totals.kcal) : 0;
  const over = share > OVER_SHARE;
  const inGoal = useDayInGoal(day.date, day.totals, goals);
  return <section className="card-forge forge-anim forge-d1 relative overflow-hidden p-5" aria-label="Ernährung heute" style={{ borderColor: inGoal.reached ? `${SAND}66` : 'rgba(239,192,98,0.18)', background: 'linear-gradient(180deg, rgba(239,192,98,0.055), rgba(255,247,235,0.02) 60%)' }}>
    {inGoal.sweep && <span aria-hidden="true" className="track-gold-sweep pointer-events-none absolute inset-0" />}
    <div className="mb-3 flex items-center justify-between">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: SAND }}><UtensilsCrossed size={12} />Ernährung heute</p>
      <button type="button" onClick={onTrack} className="tap flex h-9 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-[12px] font-semibold relative hit" style={{ color: ON_GOLD, background: GOLD_METAL }}>
        <Plus size={15} />Tracken
      </button>
    </div>

    <div className="flex items-end justify-between gap-3">
      <p className="forge-number min-w-0 whitespace-nowrap text-[40px]" style={{ color: TEXT }}>
        {kcal.toLocaleString('de-DE')}
        <span className="ml-1.5 text-[14px] font-normal tracking-normal" style={{ color: DIM }}>{goals ? `/ ${goals.kcal.toLocaleString('de-DE')} kcal` : 'kcal'}</span>
      </p>
      {inGoal.reached ? <DayGoalBadge /> : <button type="button" onClick={onGoals} className="tap mb-0.5 flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] tabular-nums relative hit" style={{ color: goals ? (over ? OVER : GOLD_LIGHT) : SAND, background: 'rgba(239,192,98,0.08)' }}>
        <Target size={12} />{goals ? (left >= 0 ? `${left.toLocaleString('de-DE')} übrig` : `${(-left).toLocaleString('de-DE')} drüber`) : 'Ziele festlegen'}
      </button>}
    </div>

    {goals ? <>
      <div className="mb-5 mt-3 h-2 overflow-hidden rounded-full" style={{ background: TRACK }}>
        <div className="h-full rounded-full" style={{
          width: `${Math.min(share, 1) * 100}%`,
          background: over ? OVER : `linear-gradient(90deg, ${SAND}, ${GOLD_LIGHT})`,
          transition: 'width 1s cubic-bezier(0.22,1,0.36,1)',
        }} />
      </div>
      <div className="space-y-3">
        <MacroBar label="Protein" current={day.totals.protein} goal={goals.protein} color={PROTEIN} />
        <MacroBar label="Carbs" current={day.totals.carbs} goal={goals.carbs} color={CARBS} />
        <MacroBar label="Fett" current={day.totals.fat} goal={goals.fat} color={FAT} />
        {goals.sugar != null && <MacroBar label="Zucker" current={day.totals.sugar} goal={goals.sugar} color={SUGAR} limit />}
        {goals.salt != null && <MacroBar label="Salz" current={day.totals.salt} goal={goals.salt} color={SALT} limit decimals={1} />}
        {goals.fiber != null && <MacroBar label="Ballaststoffe" current={day.totals.fiber ?? 0} goal={goals.fiber} color={FIBER} />}
      </div>
    </> : <div className="mt-4"><MacroPills totals={day.totals} /></div>}
  </section>;
}
