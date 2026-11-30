import { Flame, Plus, Target } from 'lucide-react';
import type { TrackDay } from '../../api/api';
import { MacroPills } from '../track/shared';
import { heatColor } from '../forgeSession/heat';

const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.5)';
const MID = 'rgba(242,236,226,0.72)';
const HOT = '#ffd38f';
/** Above this share of the calorie goal the bar "overheats". */
const OVERHEAT = 1.05;

/** Macro colours stay distinct for quick reading, only warmer and a little muted to sit in the forge. */
const MACRO = { protein: '#f0826e', carbs: '#f2b84b', fat: '#7fcf9f', sugar: '#c39be0', salt: '#7fb0de', fiber: '#b8cf6e' };

function MacroBar({ label, current, goal, color, limit = false, decimals = 0 }: { label: string; current: number; goal: number; color: string; limit?: boolean; decimals?: number }) {
  const share = goal > 0 ? Math.min(current / goal, 1) : 0;
  const over = limit && current > goal;
  return <div>
    <div className="mb-1 flex items-baseline justify-between">
      <span className="text-[11px]" style={{ color: DIM }}>{label}</span>
      <span className="text-[11px] tabular-nums" style={{ color: MID }}>
        <span style={{ color: over ? '#ff9f6e' : undefined }}>{current.toFixed(decimals)}</span><span style={{ color: DIM }}>{limit ? ' von max. ' : '/'}{goal}g</span>
      </span>
    </div>
    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.08)' }}>
      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: over ? '#ff9f6e' : color, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
    </div>
  </div>;
}

/**
 * Today's food: the calories as a bar of metal heating up towards the goal and overheating beyond it,
 * then the macros.
 */
export default function NutritionToday({ day, onGoals, onTrack }: { day: TrackDay; onGoals: () => void; onTrack: () => void }) {
  const goals = day.goals ?? null;
  const kcal = Math.round(day.totals.kcal);
  const share = goals ? day.totals.kcal / (goals.kcal || 1) : 0;
  const left = goals ? Math.round(goals.kcal - day.totals.kcal) : 0;
  const overheated = share > OVERHEAT;
  return <section className="card-forge forge-anim forge-d1 p-5" aria-label="Ernährung heute" style={overheated ? { borderColor: 'rgba(230,70,40,0.45)' } : undefined}>
    <div className="mb-3 flex items-center justify-between">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: '#ffb35c' }}><Flame size={12} />Ernährung heute</p>
      <button type="button" onClick={onTrack} className="tap flex h-9 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-[12px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}>
        <Plus size={15} />Tracken
      </button>
    </div>

    <div className="flex items-end justify-between gap-3">
      <p className="forge-display text-[54px]" style={{ color: TEXT }}>
        {kcal.toLocaleString('de-DE')}
        <span className="ml-1.5 text-[17px]" style={{ color: DIM }}>{goals ? `/ ${goals.kcal.toLocaleString('de-DE')} kcal` : 'kcal'}</span>
      </p>
      <button type="button" onClick={onGoals} className="tap mb-1 flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] tabular-nums" style={{ color: goals ? (overheated ? '#ff9f6e' : HOT) : '#ffb35c', background: 'rgba(255,154,60,0.08)' }}>
        <Target size={12} />{goals ? (left >= 0 ? `${left.toLocaleString('de-DE')} übrig` : `${(-left).toLocaleString('de-DE')} drüber`) : 'Ziele festlegen'}
      </button>
    </div>

    {goals ? <>
      <div className="mb-5 mt-3 h-2.5 overflow-hidden rounded-full" style={{ background: 'rgba(242,236,224,0.07)', boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.5)' }}>
        <div className="h-full rounded-full" style={{
          width: `${Math.min(share, 1) * 100}%`,
          background: overheated ? 'linear-gradient(90deg, #b3261e, #e64628)' : `linear-gradient(90deg, ${heatColor(0.5)}, ${heatColor(0.5 + Math.min(share, 1) * 0.42)})`,
          boxShadow: overheated ? '0 0 14px rgba(230,70,40,0.6)' : `0 0 ${4 + share * 10}px ${heatColor(share, 0.35)}`,
          transition: 'width 1s cubic-bezier(0.22,1,0.36,1)',
        }} />
      </div>
      <div className="space-y-3">
        <MacroBar label="Protein" current={day.totals.protein} goal={goals.protein} color={MACRO.protein} />
        <MacroBar label="Carbs" current={day.totals.carbs} goal={goals.carbs} color={MACRO.carbs} />
        <MacroBar label="Fett" current={day.totals.fat} goal={goals.fat} color={MACRO.fat} />
        {goals.sugar != null && <MacroBar label="Zucker" current={day.totals.sugar} goal={goals.sugar} color={MACRO.sugar} limit />}
        {goals.salt != null && <MacroBar label="Salz" current={day.totals.salt} goal={goals.salt} color={MACRO.salt} limit decimals={1} />}
        {goals.fiber != null && <MacroBar label="Ballaststoffe" current={day.totals.fiber ?? 0} goal={goals.fiber} color={MACRO.fiber} />}
      </div>
    </> : <div className="mt-4"><MacroPills totals={day.totals} /></div>}
  </section>;
}
