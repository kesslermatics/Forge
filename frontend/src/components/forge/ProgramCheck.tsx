import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ForgePlanOverview } from '../../api/api';
import { ZONE_COLORS, partsText, rowFrom } from './muscles';
import Collapse from '../track/Collapse';
import VolumeCurve from './VolumeCurve';
import { DIM, EMBER_BORDER, FAINT, OPTIMAL, TEXT, UNDER } from './workshop';

type Check = NonNullable<ForgePlanOverview['program_check']>;

const sets = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * What the program gives every muscle group per week, as written: each group on its volume curve
 * (diminishing returns per extra set) with the parts it trains. Gaps in the plan show before they
 * show in the training.
 */
export default function ProgramCheck({ check, defaultOpen = false, title = 'Programm-Check' }: { check: Check; defaultOpen?: boolean; title?: string }) {
  const rows = check.muscles.map(rowFrom);
  const low = rows.filter((row) => row.zone === 'wenig');
  // Folded by default: the verdict is enough at a glance, the curves come on request.
  const [open, setOpen] = useState(defaultOpen);
  return <section className="rounded-[22px] p-4" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }} aria-label="Programm-Check">
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap flex w-full items-start gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold" style={{ color: TEXT }}>{title}</span>
        <span className="mt-1 block text-[12.5px] leading-snug" style={{ color: low.length ? UNDER : OPTIMAL }}>
          {low.length ? `Kaum Sätze: ${low.map((row) => row.muscle).join(', ')}` : 'Jede Muskelgruppe bekommt wirksam Sätze.'}
        </span>
      </span>
      <ChevronDown size={18} className="mt-0.5 shrink-0" style={{ color: DIM, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
    </button>
    <Collapse open={open}>
    <p className="mt-3 text-[11.5px]" style={{ color: DIM }}>
      Sätze pro Woche laut Plan, {check.mode === 'weekly' ? `${sets(check.sessions_per_week)} Trainings pro Woche` : `bei deinen ${sets(check.sessions_per_week)} Trainings pro Woche`}
    </p>
    <ul className="mt-2.5 flex flex-col gap-2">
      {rows.map((row) => <li key={row.group} className="grid items-center gap-x-2.5" style={{ gridTemplateColumns: '84px 1fr 30px' }}
        aria-label={`${row.muscle}: ${sets(row.sets)} Sätze, ${row.zone}${row.parts.length ? `, ${partsText(row.parts)}` : ''}`}>
        <span className="truncate text-[12.5px]" style={{ color: row.sets ? TEXT : DIM }}>{row.muscle}</span>
        <VolumeCurve sets={row.sets} width={150} height={24} animate={false} />
        <span className="text-right text-[12px] font-semibold tabular-nums" style={{ color: ZONE_COLORS[row.zone] }}>{sets(row.sets)}</span>
        {row.parts.length > 0 && <span className="col-start-2 col-end-4 truncate text-[10.5px]" style={{ color: FAINT }}>{partsText(row.parts)}</span>}
      </li>)}
    </ul>
    <p className="mt-3 text-[10.5px] leading-snug" style={{ color: FAINT }}>
      Die Kurve flacht ab: die ersten Sätze bringen am meisten, ab etwa 16 pro Woche kaum noch etwas. Farbe:
      {' '}<span style={{ color: ZONE_COLORS.wenig }}>wenig</span> · <span style={{ color: ZONE_COLORS.wirksam }}>wirksam</span> · <span style={{ color: ZONE_COLORS.stark }}>stark</span> · <span style={{ color: ZONE_COLORS.gesättigt }}>gesättigt</span>
    </p>
    </Collapse>
  </section>;
}
