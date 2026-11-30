import { useMemo } from 'react';
import { Scale, Target } from 'lucide-react';
import type { WeightHistoryData, WeightHistoryEntry } from '../../api/api';
import WeightJourney from '../WeightJourney';
import { heatColor } from '../forgeSession/heat';
import { weightGoalView } from './weightGoal';
import type { GoalStatus } from './weightGoal';

const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.52)';
const HOT = '#ffd38f';

const kg1 = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedKg = (value: number) => `${value > 0.05 ? '+' : value < -0.05 ? '−' : '±'}${kg1(Math.abs(value))}`;
const grams = (perWeek: number) => `${perWeek > 0 ? '+' : perWeek < 0 ? '−' : '±'}${Math.round(Math.abs(perWeek) * 1000).toLocaleString('de-DE')} g`;
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });

const STATUS: Record<GoalStatus, { label: string; color: string } | null> = {
  reached: { label: 'Ziel erreicht', color: HOT },
  ahead: { label: 'Schneller als geplant', color: '#ffb35c' },
  on_track: { label: 'Auf Kurs', color: '#8fe0b5' },
  behind: { label: 'Hinter dem Plan', color: '#ff9f6e' },
  stalled: { label: 'Trend stagniert', color: '#ff9f6e' },
  no_date: null,
};

/**
 * Weight with the trend in front: the trend is what changes body composition, the scale swings with water.
 * Below it the way to the goal as a glowing bar, the honest status (on track whenever the target date lies
 * within the uncertainty of the arrival), pace and arrival, then the chart.
 */
export default function WeightGoalCard({ entries, goal, today, onEditGoal }: {
  entries: WeightHistoryEntry[];
  goal: WeightHistoryData['goal'] | null;
  today: string;
  onEditGoal: () => void;
}) {
  const view = useMemo(() => weightGoalView(entries, goal, today), [entries, goal, today]);
  if (!view) return null;
  const target = view.goal;
  const status = target ? STATUS[target.status] : null;
  const days = target?.daysVsPlan ?? null;

  return <section className="card-forge forge-anim forge-d2 p-4" aria-label="Gewicht und Ziel">
    <div className="flex items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: '#ffb35c' }}><Scale size={12} />Gewicht</p>
      <button type="button" onClick={onEditGoal} className="tap flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] tabular-nums" style={{ color: target ? HOT : DIM, background: 'rgba(255,154,60,0.08)' }}>
        <Target size={12} />{target ? `Ziel ${kg1(target.targetKg)} kg${target.targetDate ? ` · ${shortDate(target.targetDate)}` : ''}` : 'Ziel festlegen'}
      </button>
    </div>

    {/* Big: what the scale said (today, else the last weigh-in). Beside it the trend, which the goal is measured on. */}
    <div className="mt-2 flex items-end justify-between gap-3">
      <div>
        <p className="forge-display text-[52px]" style={{ color: TEXT }}>{kg1(view.latest.kg)}<span className="ml-1 text-[18px]" style={{ color: DIM }}>kg</span></p>
        <p className="mt-1 text-[11.5px]" style={{ color: DIM }}>{view.todayKg != null ? 'heute gewogen' : `zuletzt gewogen am ${shortDate(view.latest.date)}`}</p>
      </div>
      <div className="pb-1 text-right text-[12px] leading-snug tabular-nums" style={{ color: DIM }}>
        <p>Trend <span className="forge-display text-[22px]" style={{ color: HOT }}>{kg1(view.trendKg)}</span> kg</p>
        {view.weekChangeKg != null && <p><span style={{ color: TEXT }}>{signedKg(view.weekChangeKg)} kg</span> in 7 Tagen</p>}
      </div>
    </div>
    {view.swing && <p className="mt-1 text-[12px] leading-snug" style={{ color: 'rgba(242,236,226,0.66)' }}>
      Waage {signedKg(view.swing.scaleKg)} kg seit der letzten Wiegung, Trend {signedKg(view.swing.trendKg)}: vor allem Wasser, kein Fett.
    </p>}

    {target && <div className="mt-4">
      <div className="flex items-baseline justify-between gap-3">
        {status ? <span className="rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold" style={{ color: '#1d0f03', background: status.color }}>{status.label}</span>
          : <span className="text-[11.5px]" style={{ color: DIM }}>{entries.length < 5 ? 'Noch zu wenige Wiegungen für eine Prognose' : 'Ohne Zieldatum'}</span>}
        {days != null && target.status !== 'on_track' && Math.abs(days) >= 3 && <span className="text-[12px] tabular-nums" style={{ color: DIM }}>
          {/* Same rounding as the chart: whole weeks, rounded up, from two weeks on. */}
          {Math.abs(days) >= 14 ? `${Math.ceil(Math.abs(days) / 7)} Wochen` : `${Math.abs(days)} Tage`} {days > 0 ? 'früher' : 'später'}
        </span>}
      </div>

      {/* The way from start to target as a bar of metal that glows hotter the further it is forged. */}
      <div className="relative mt-3 h-4 rounded-[5px]" style={{ background: 'rgba(242,236,224,0.07)', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.6)' }}
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(target.progress * 100)} aria-label="Weg zum Zielgewicht">
        <div className="h-full rounded-[5px]" style={{
          width: `${Math.max(2, target.progress * 100)}%`,
          background: `linear-gradient(90deg, ${heatColor(0.15)}, ${heatColor(0.2 + target.progress * 0.8)})`,
          boxShadow: `0 0 ${6 + target.progress * 18}px ${heatColor(0.3 + target.progress * 0.6, 0.35 + target.progress * 0.3)}`,
          transition: 'width 1s cubic-bezier(0.22, 1, 0.36, 1)',
        }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums" style={{ color: DIM }}>
        <span>Start {kg1(target.startKg)}</span>
        <span style={{ color: TEXT }}>{Math.round(target.progress * 100)} % · noch {kg1(target.remainingKg)} kg</span>
        <span>Ziel {kg1(target.targetKg)}</span>
      </div>

      {target.status !== 'reached' && view.ratePerWeek != null && <dl className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl px-3 py-2" style={{ background: 'rgba(255,247,235,0.03)' }}>
          <dt className="text-[10.5px]" style={{ color: DIM }}>Tempo (Trend)</dt>
          <dd className="forge-display mt-0.5 text-[22px]" style={{ color: TEXT }}>{grams(view.ratePerWeek)}<span className="ml-1 text-[12px]" style={{ color: DIM }}>/ Woche</span></dd>
          {target.neededPerWeek != null && <dd className="text-[10.5px] tabular-nums" style={{ color: DIM }}>nötig {grams(target.neededPerWeek)}</dd>}
        </div>
        <div className="rounded-xl px-3 py-2" style={{ background: 'rgba(255,247,235,0.03)' }}>
          <dt className="text-[10.5px]" style={{ color: DIM }}>Ankunft bei dem Tempo</dt>
          <dd className="forge-display mt-0.5 text-[22px]" style={{ color: target.arrival ? HOT : DIM }}>{target.arrival ? `ca. ${shortDate(target.arrival.day)}` : 'offen'}</dd>
          {target.arrival && <dd className="text-[10.5px] tabular-nums" style={{ color: DIM }}>{shortDate(target.arrival.earliest)} bis {target.arrival.latest ? shortDate(target.arrival.latest) : 'offen'}</dd>}
        </div>
      </dl>}
    </div>}

    <div className="mt-4"><WeightJourney entries={entries} goal={goal} /></div>
  </section>;
}
