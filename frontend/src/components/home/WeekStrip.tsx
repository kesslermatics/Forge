import { Dumbbell, Flame } from 'lucide-react';
import type { ForgeHome } from '../../api/api';
import { heatColor } from '../forgeSession/heat';

const LETTERS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const DIM = 'rgba(242,236,226,0.45)';

/**
 * The week as seven pieces of metal: each day glows hotter with what was done (training, tracking,
 * weigh-in); a trained day carries a dumbbell. On the right the days in a row with tracking or a weigh-in.
 */
export default function WeekStrip({ week, today }: { week: ForgeHome['week']; today: string }) {
  const summary = week.days.map((day, index) => {
    const parts = [day.training && 'Training', day.nutrition && 'getrackt', day.weight && 'gewogen'].filter(Boolean);
    return `${LETTERS[index]}: ${parts.length ? parts.join(', ') : 'nichts'}`;
  }).join('; ');
  return <div className="forge-anim flex items-center gap-3" role="img" aria-label={`Diese Woche. ${summary}. ${week.streak_days} Tage in Folge dabei.`}>
    <ol className="grid flex-1 grid-cols-7 gap-1.5" aria-hidden="true">
      {week.days.map((day, index) => {
        const done = Number(day.training) + Number(day.nutrition) + Number(day.weight);
        const future = day.date > today;
        const heat = done / 3;
        return <li key={day.date} className="flex flex-col items-center gap-1">
          <span className="flex h-8 w-full items-center justify-center rounded-[9px]" style={{
            background: done ? `linear-gradient(180deg, ${heatColor(0.25 + heat * 0.6, 0.85)}, ${heatColor(0.15 + heat * 0.5, 0.55)})` : future ? 'rgba(255,247,235,0.025)' : 'rgba(255,247,235,0.06)',
            boxShadow: done ? `0 0 ${4 + heat * 12}px ${heatColor(0.3 + heat * 0.5, 0.25 + heat * 0.3)}` : 'none',
            border: day.date === today ? '1.5px solid rgba(255,211,143,0.85)' : future ? '1px dashed rgba(255,247,235,0.08)' : '1px solid transparent',
            transition: 'background 0.6s, box-shadow 0.6s',
          }}>
            {day.training && <Dumbbell size={13} strokeWidth={2.6} color={heat >= 0.66 ? '#2a1205' : '#fff1dc'} />}
          </span>
          <span className="text-[10px] font-medium" style={{ color: day.date === today ? '#ffd38f' : DIM }}>{LETTERS[index]}</span>
        </li>;
      })}
    </ol>
    <div className="flex shrink-0 flex-col items-center pb-4" aria-hidden="true">
      <span className="flex items-center gap-0.5">
        <Flame size={14} color={week.streak_days ? '#ff9a3c' : DIM} fill={week.streak_days ? 'rgba(255,154,60,0.35)' : 'none'} />
        <span className="forge-display text-[24px]" style={{ color: week.streak_days ? '#ffd38f' : DIM }}>{week.streak_days}</span>
      </span>
      <span className="text-[9.5px] leading-none" style={{ color: DIM }}>Tage Glut</span>
    </div>
  </div>;
}
