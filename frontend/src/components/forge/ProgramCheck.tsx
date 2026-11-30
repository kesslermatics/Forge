import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ForgePlanOverview } from '../../api/api';
import { DIM, EMBER, EMBER_BORDER, EMBER_LIGHT, FAINT, OPTIMAL, TEXT, UNDER } from './workshop';

type Check = NonNullable<ForgePlanOverview['program_check']>;

const sets = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * What the program gives every muscle group per week, as written: one slim bar per group with the
 * minimum for growth (tick) and the productive range (band). Gaps in the plan show before they show
 * in the training.
 */
export default function ProgramCheck({ check, defaultOpen = false, title = 'Programm-Check' }: { check: Check; defaultOpen?: boolean; title?: string }) {
  const under = check.muscles.filter((muscle) => muscle.mev > 0 && muscle.sets < muscle.mev);
  // Folded by default: the verdict is enough at a glance, the bars come on request.
  const [open, setOpen] = useState(defaultOpen);
  return <section className="rounded-[22px] p-4" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }} aria-label="Programm-Check">
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap flex w-full items-start gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold" style={{ color: TEXT }}>{title}</span>
        <span className="mt-1 block text-[12.5px] leading-snug" style={{ color: under.length ? UNDER : OPTIMAL }}>
          {under.length ? `Unter dem Minimum: ${under.map((muscle) => muscle.muscle).join(', ')}` : 'Jede Muskelgruppe bekommt mindestens das Minimum.'}
        </span>
      </span>
      <ChevronDown size={18} className="mt-0.5 shrink-0" style={{ color: DIM, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
    </button>
    {open && <div className="forge-expand">
    <p className="mt-3 text-[11.5px]" style={{ color: DIM }}>
      Sätze pro Woche laut Plan, {check.mode === 'weekly' ? `${sets(check.sessions_per_week)} Trainings pro Woche` : `bei deinen ${sets(check.sessions_per_week)} Trainings pro Woche`}
    </p>
    <ul className="mt-2.5 flex flex-col gap-[7px]">
      {check.muscles.map((muscle) => {
        const scale = Math.max(muscle.mav_high * 1.15, muscle.sets, 1);
        const pct = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
        const color = muscle.mev > 0 && muscle.sets < muscle.mev ? UNDER : muscle.sets >= muscle.mav_low && muscle.sets > 0 ? OPTIMAL : EMBER_LIGHT;
        return <li key={muscle.muscle} className="grid items-center gap-2.5" style={{ gridTemplateColumns: '84px 1fr 30px' }}
          aria-label={`${muscle.muscle}: ${sets(muscle.sets)} Sätze, Minimum ${muscle.mev}, optimal ${muscle.mav_low} bis ${muscle.mav_high}`}>
          <span className="truncate text-[12.5px]" style={{ color: muscle.sets ? TEXT : DIM }}>{muscle.muscle}</span>
          <span className="relative h-2 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.06)' }} aria-hidden="true">
            <span className="absolute inset-y-0" style={{ left: pct(muscle.mav_low), width: `calc(${pct(muscle.mav_high)} - ${pct(muscle.mav_low)})`, background: 'rgba(143,224,181,0.14)' }} />
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: pct(muscle.sets), background: color, transition: 'width 0.6s cubic-bezier(0.22,1,0.36,1)' }} />
            {muscle.mev > 0 && <span className="absolute inset-y-0 w-[2px]" style={{ left: pct(muscle.mev), background: UNDER, opacity: 0.8 }} />}
          </span>
          <span className="text-right text-[12px] font-semibold tabular-nums" style={{ color }}>{sets(muscle.sets)}</span>
        </li>;
      })}
    </ul>
    <p className="mt-3 text-[10.5px]" style={{ color: FAINT }}>Orange Linie: Minimum für Muskelaufbau · grünes Feld: optimaler Bereich · <span style={{ color: EMBER }}>■</span> dazwischen</p>
    </div>}
  </section>;
}
