import { Dumbbell, Flame } from 'lucide-react';
import type { ConsistencyData } from '../../api/api';

const DIM = 'rgba(242,236,226,0.45)';
type Day = ConsistencyData['days'][number];

const ROWS = [
  { key: 'nutrition' as const, label: 'Ernährung', icon: <Flame size={9} />, done: 'getrackt', color: '#ffd38f', glow: 'rgba(255,211,143,0.5)', active: (day: Day) => day.nutrition },
  { key: 'training' as const, label: 'Training', icon: <Dumbbell size={9} />, done: 'Training erledigt', color: '#ff8a2a', glow: 'rgba(255,122,26,0.6)', active: (day: Day) => day.training },
];

/** The last 14 days at a glance, right of the name: one row of glowing dots for tracking, one for training. */
export default function ConsistencyDots({ data }: { data: ConsistencyData }) {
  const today = data.days[data.days.length - 1]?.date;
  const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  const count = (active: (day: Day) => boolean) => data.days.filter(active).length;
  const summary = `Letzte ${data.days.length} Tage: Ernährung an ${count(ROWS[0].active)} Tagen, Training an ${count(ROWS[1].active)} Tagen. `
    + `Ernährungs-Serie ${data.nutrition_streak_days} Tage, Trainings-Serie ${data.training_streak_weeks} Wochen.`;

  return <div role="img" aria-label={summary} className="flex shrink-0 flex-col gap-[5px]" title={`Letzte ${data.days.length} Tage`}>
    {ROWS.map((row) => <div key={row.key} className="flex items-center gap-1.5">
      <span style={{ color: row.color }} aria-hidden="true">{row.icon}</span>
      <div className="flex gap-[3px]">{data.days.map((day, index) => {
        const active = row.active(day);
        return <span key={`${row.key}-${day.date}`} title={`${dateLabel(day.date)}: ${active ? row.done : 'nicht erfasst'}`}
          className="consistency-dot h-[7px] w-[7px] rounded-full"
          style={{
            animationDelay: `${index * 30 + (row.key === 'training' ? 80 : 0)}ms`,
            background: active ? row.color : 'rgba(242,236,226,0.1)',
            boxShadow: active ? `0 0 6px ${row.glow}` : day.date === today ? `0 0 0 1px ${DIM}` : 'none',
          }} />;
      })}</div>
    </div>)}
  </div>;
}
