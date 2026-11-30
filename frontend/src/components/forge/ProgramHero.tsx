import { CalendarDays, Check, Pencil, RotateCw, Share } from 'lucide-react';
import type { ForgeProgram } from '../../api/api';
import { DIM, EMBER, EMBER_BG, EMBER_BORDER, FAINT, HOT, TEXT } from './workshop';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
/** Monday = 0, like the program's weekdays. */
const todayIndex = () => (new Date().getDay() + 6) % 7;
/** Short, distinct labels for the week cells: "Push A", "Pull A", "Bein"; numbered if two still collide. */
function shortNames(names: string[]): Map<string, string> {
  const short = (name: string) => {
    const [first = '', second = ''] = name.split(/\s+/).filter(Boolean);
    return second.length <= 2 && second ? `${first.slice(0, 4)} ${second}` : first.slice(0, 5);
  };
  const result = new Map<string, string>();
  const unique = [...new Set(names)];
  unique.forEach((name) => {
    const label = short(name);
    const clash = unique.filter((other) => short(other) === label);
    result.set(name, clash.length > 1 ? `${label.slice(0, 4)}${clash.indexOf(name) + 1}` : label);
  });
  return result;
}

/** Rotation as a chain: done this round cooled down, the next one glowing, the rest waiting. */
function RotationChain({ program }: { program: ForgeProgram }) {
  const count = program.routines.length;
  const next = count ? program.rotation_cursor % count : 0;
  return <ol className="relative mt-4" aria-label="Reihenfolge der Trainingstage">
    <span aria-hidden="true" className="absolute bottom-3 left-[13px] top-3 w-px" style={{ background: 'linear-gradient(rgba(255,154,60,0.45), rgba(255,154,60,0.08))' }} />
    {program.routines.map((routine, index) => {
      const done = index < next;
      const isNext = index === next;
      return <li key={routine.id} className="relative flex items-center gap-3 py-1.5">
        <span className="relative z-10 flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold tabular-nums" style={
          isNext ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)', boxShadow: '0 0 14px rgba(255,140,40,0.65)' }
            : done ? { color: DIM, background: '#2a241c', border: '1px solid rgba(255,247,235,0.12)' }
              : { color: TEXT, background: '#211b14', border: `1px solid ${EMBER_BORDER}` }}>
          {done ? <Check size={13} strokeWidth={2.6} /> : index + 1}
        </span>
        <span className={`min-w-0 flex-1 truncate ${isNext ? 'forge-display text-[22px]' : 'text-[14px] font-medium'}`} style={{ color: isNext ? HOT : done ? FAINT : TEXT }}>{routine.plan.name}</span>
        {isNext && <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Als Nächstes</span>}
      </li>;
    })}
  </ol>;
}

/** Weekly plan as Monday to Sunday: training days glow, today is outlined. */
function WeekStrip({ program }: { program: ForgeProgram }) {
  const today = todayIndex();
  const byDay = WEEKDAYS.map((_, day) => program.routines.find((routine) => (routine.weekdays ?? []).includes(day))?.plan ?? null);
  const todayPlan = byDay[today];
  const upcoming = [1, 2, 3, 4, 5, 6].map((offset) => (today + offset) % 7).find((day) => byDay[day]);
  const labels = shortNames(program.routines.map((routine) => routine.plan.name));
  return <div className="mt-4">
    <ol className="grid grid-cols-7 gap-1.5" aria-label="Trainingswoche">
      {WEEKDAYS.map((label, day) => {
        const plan = byDay[day];
        return <li key={label} className="flex flex-col items-center gap-1" aria-label={`${label}: ${plan?.name ?? 'Ruhetag'}`}>
          <span className="flex h-10 w-full items-center justify-center overflow-hidden whitespace-nowrap rounded-[10px] px-0.5 text-[10.5px] font-semibold leading-none" style={{
            color: plan ? '#1d0f03' : FAINT,
            background: plan ? (day === today ? 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' : 'rgba(255,154,60,0.55)') : 'rgba(255,247,235,0.04)',
            boxShadow: plan && day === today ? '0 0 14px rgba(255,140,40,0.55)' : 'none',
            border: day === today ? '1.5px solid #ffd38f' : '1px solid transparent',
          }}>{plan ? labels.get(plan.name) : '·'}</span>
          <span className="text-[10px] font-medium" style={{ color: day === today ? HOT : DIM }}>{label}</span>
        </li>;
      })}
    </ol>
    <p className="mt-3 text-[13px]" style={{ color: DIM }}>
      {todayPlan ? <>Heute: <span className="font-semibold" style={{ color: HOT }}>{todayPlan.name}</span></>
        : upcoming !== undefined ? <>Heute Ruhetag · als Nächstes <span className="font-semibold" style={{ color: TEXT }}>{WEEKDAYS[upcoming]} {byDay[upcoming]!.name}</span></>
          : 'Noch keine Wochentage vergeben'}
    </p>
  </div>;
}

/** The active program at the top of the plan page, with the way into the split editor. */
export default function ProgramHero({ program, canEdit, onEdit, onExport }: { program: ForgeProgram | null; canEdit: boolean; onEdit: () => void; onExport: () => void }) {
  const weekly = program?.mode === 'weekly';
  return <section className="rounded-[22px] p-4" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.12), rgba(255,247,235,0.02) 70%)', border: `1px solid ${EMBER_BORDER}` }}>
    <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: EMBER }}>
      {weekly ? <CalendarDays size={12} /> : <RotateCw size={12} />}{program ? (weekly ? 'Wochenplan' : 'Rotation') : 'Programm'}
    </p>
    <h2 className="forge-display mt-1.5 truncate text-[30px]" style={{ color: TEXT }}>{program?.name ?? 'Noch kein Programm'}</h2>
    {program ? (weekly ? <WeekStrip program={program} /> : <RotationChain program={program} />)
      : <p className="mt-2 text-[13px] leading-relaxed" style={{ color: DIM }}>Leg fest, in welcher Reihenfolge oder an welchen Tagen du trainierst.</p>}
    <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
      <button type="button" onClick={onEdit} disabled={!canEdit} className="tap flex h-11 items-center justify-center gap-2 rounded-xl text-[13px] font-semibold disabled:opacity-40" style={{ color: HOT, background: EMBER_BG, border: `1px solid ${EMBER_BORDER}` }}>
        <Pencil size={15} />{program ? 'Ablauf bearbeiten' : 'Programm anlegen'}
      </button>
      <button type="button" onClick={onExport} disabled={!program} aria-label="Programm exportieren" className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-30" style={{ color: EMBER, border: `1px solid ${EMBER_BORDER}` }}><Share size={16} /></button>
    </div>
  </section>;
}
