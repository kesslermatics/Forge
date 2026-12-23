import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Moon, Plus, X } from 'lucide-react';
import { createForgeProgram, updateForgeProgram } from '../../api/api';
import type { ForgePlan, ForgePlanOverview, ForgeProgram, ForgeProgramInput, ForgeProgramMode } from '../../api/api';
import FormSheet from '../form/FormSheet';
import { Group, Segment, Tick, TitleInput } from '../form/fields';
import Collapse from '../track/Collapse';
import { useRowGlide } from '../track/glide';
import ProgramCheck from './ProgramCheck';
import SortableList, { DragHandle } from './SortableList';
import { draftCheck } from './programCheck';
import { DIM, EMBER, FAINT, HOT, TEXT } from './workshop';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MAX_ROTATION = 30;
const MODES = [{ value: 'rotation', label: 'Reihum' }, { value: 'weekly', label: 'Feste Wochentage' }] as const;

type Slot = { key: string; plan_id: string };

/**
 * The split editor. Rotation: the days as a vertical chain, held to reorder, appended from a plain list.
 * Weekly plan: Monday to Sunday as seven rows, each one a training day or a rest day. Below, the program
 * check of the draft updates live, so a change shows its effect on every muscle group at once.
 */
export default function ProgramEditorSheet({ program, plans, overview, onSaved, onClose }: {
  program: ForgeProgram | null;
  plans: ForgePlan[];
  overview: ForgePlanOverview | null;
  onSaved: (program: ForgeProgram) => void;
  onClose: () => void;
}) {
  const planById = useMemo(() => new Map(plans.map((plan) => [plan.id, plan])), [plans]);
  const [name, setName] = useState(program?.name ?? 'Mein Trainingsplan');
  const [mode, setMode] = useState<ForgeProgramMode>(program?.mode ?? 'rotation');
  const [rotation, setRotation] = useState<Slot[]>(() => (program?.mode === 'rotation' ? program.routines : program ? [] : plans.map((plan) => ({ plan })))
    .map((routine) => ({ key: crypto.randomUUID(), plan_id: routine.plan.id })));
  // Weekly plan: one training day (or none) per weekday.
  const [week, setWeek] = useState<(string | null)[]>(() => {
    const days: (string | null)[] = Array(7).fill(null);
    if (program?.mode === 'weekly') program.routines.forEach((routine) => (routine.weekdays ?? []).forEach((day) => { days[day] = routine.plan.id; }));
    return days;
  });
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chain = useRef<HTMLDivElement>(null);
  const glide = useRowGlide(chain);
  // A day that was just added comes in; the ones from before are simply there.
  const [added, setAdded] = useState<string | null>(null);

  const routines = mode === 'rotation'
    ? rotation.flatMap((slot) => (planById.get(slot.plan_id) ? [{ plan: planById.get(slot.plan_id)!, weekdays: [] as number[] }] : []))
    : [...new Set(week.filter((id): id is string => Boolean(id)))].map((id) => ({ plan: planById.get(id)!, weekdays: week.flatMap((planId, day) => (planId === id ? [day] : [])) })).filter((routine) => routine.plan);
  // A rotation is scaled to the sessions actually trained per week (from the server when known).
  const rotationPerWeek = overview?.program_check?.mode === 'rotation' ? overview.program_check.sessions_per_week : null;
  const check = draftCheck(mode, routines, rotationPerWeek);

  const switchMode = (next: ForgeProgramMode) => {
    if (next === mode) return;
    // Carry the days over: rotation order becomes Mon, Tue, … and the week's days become the rotation.
    if (next === 'weekly') setWeek((current) => (current.some(Boolean) ? current : WEEKDAYS.map((_, day) => rotation[day]?.plan_id ?? null)));
    else if (!rotation.length) setRotation(week.filter((id): id is string => Boolean(id)).map((plan_id) => ({ key: crypto.randomUUID(), plan_id })));
    setMode(next);
  };

  const save = async () => {
    if (!name.trim()) { setError('Gib dem Programm einen Namen.'); return; }
    setBusy(true); setError(null);
    try {
      const input: ForgeProgramInput = {
        name: name.trim(), mode, is_active: true,
        routines: mode === 'rotation'
          ? rotation.map((slot) => ({ plan_id: slot.plan_id, weekdays: [] }))
          : routines.map((routine) => ({ plan_id: routine.plan.id, weekdays: routine.weekdays })),
      };
      onSaved(program ? await updateForgeProgram(program.id, input) : await createForgeProgram(input));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Ablauf konnte nicht gespeichert werden.');
      setBusy(false);
    }
  };

  const append = (plan_id: string) => {
    const key = crypto.randomUUID();
    setAdded(key);
    setRotation((current) => [...current, { key, plan_id }]);
  };

  return <FormSheet label="Ablauf bearbeiten" title="Ablauf" onClose={onClose} onSave={() => void save()} saving={busy} saveLabel="Ablauf speichern" feedback={error ? { type: 'error', text: error } : null}>
    <TitleInput label="Name des Programms" value={name} onChange={setName} placeholder="Name des Programms" />

    <div>
      <Segment label="Art des Ablaufs" options={MODES} value={mode} onChange={switchMode} />
      <p className="mt-2 px-1 text-[12px] leading-relaxed" style={{ color: FAINT }}>{mode === 'rotation' ? 'Die Tage laufen der Reihe nach durch, egal an welchem Wochentag. Am Griff ziehen ändert die Reihenfolge.' : 'Für jeden Wochentag ein Trainingstag oder Ruhetag.'}</p>
    </div>

    {mode === 'rotation' ? <>
      <div ref={chain} className="relative">
        {/* The chain: numbers on a glowing line, the first day leads. */}
        {rotation.length > 1 && <span aria-hidden="true" className="absolute bottom-6 left-[31px] top-6 w-px" style={{ background: 'linear-gradient(rgba(255,154,60,0.55), rgba(255,154,60,0.12))' }} />}
        <SortableList className="space-y-2" items={rotation} getKey={(slot) => slot.key}
          onReorder={(from, to) => setRotation((current) => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; })}
          renderItem={(slot, _, { place }) => <div className={`flex min-h-[56px] items-center gap-3 rounded-2xl pl-3.5 pr-1 ${slot.key === added ? 'forge-row-enter' : ''}`} style={{ background: '#1e1812', boxShadow: 'inset 0 0 0 1px rgba(255,154,60,0.15)' }}>
            <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold tabular-nums"
              style={place === 0 ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } : { color: HOT, background: '#2a1f15', boxShadow: 'inset 0 0 0 1px rgba(255,154,60,0.35)' }}>{place + 1}</span>
            <span className="forge-display line-clamp-2 min-w-0 flex-1 py-1 text-[21px]" style={{ color: TEXT }}>{planById.get(slot.plan_id)?.name ?? 'Gelöschter Tag'}</span>
            <button type="button" data-nodrag onClick={() => { glide(); setRotation((current) => current.filter((item) => item.key !== slot.key)); }} aria-label={`${planById.get(slot.plan_id)?.name ?? 'Tag'} aus dem Ablauf nehmen`} className="tap hit relative flex h-11 w-9 shrink-0 items-center justify-center rounded-xl" style={{ color: FAINT }}><X size={17} /></button>
            {rotation.length > 1 && <DragHandle label={planById.get(slot.plan_id)?.name ?? 'Tag'} className="-ml-3" />}
          </div>} />
        {!rotation.length && <p className="py-4 text-center text-[13px]" style={{ color: DIM }}>Noch keine Tage im Ablauf.</p>}
      </div>
      <Group title="Tag anhängen" plain hint="Ein Tag darf mehrfach vorkommen, z. B. Push, Pull, Push.">
        <div className="flex flex-wrap gap-2">{plans.map((plan) => <button key={plan.id} type="button" disabled={rotation.length >= MAX_ROTATION} onClick={() => append(plan.id)}
          className="tap flex min-h-11 max-w-full items-center gap-2 rounded-full pl-3 pr-4 text-left text-[14px] disabled:opacity-40" style={{ color: TEXT, background: 'rgba(255,247,235,0.05)' }}><Plus size={16} className="shrink-0" style={{ color: EMBER }} /><span className="truncate">{plan.name}</span></button>)}</div>
      </Group>
    </> : <ol className="form-card">
      {WEEKDAYS.map((label, day) => {
        const plan = week[day] ? planById.get(week[day]!) : null;
        const open = openDay === day;
        return <li key={label}>
          <button type="button" onClick={() => setOpenDay(open ? null : day)} aria-expanded={open} data-open={open || undefined} className="form-line w-full text-left">
            <span className="w-[86px] shrink-0 text-[13.5px] font-medium" style={{ color: plan ? TEXT : DIM }}>{label}</span>
            {plan ? <span className="forge-display min-w-0 flex-1 truncate pb-0.5 text-[20px]" style={{ color: HOT }}>{plan.name}</span>
              : <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]" style={{ color: FAINT }}><Moon size={13} />Ruhetag</span>}
            <ChevronDown size={16} className="shrink-0" style={{ color: DIM, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 0.24s cubic-bezier(0.23, 1, 0.32, 1)' }} />
          </button>
          <Collapse open={open}><div className="pb-2" role="radiogroup" aria-label={`Training am ${label}`} style={{ background: 'rgba(255,154,60,0.06)' }}>
            {[{ id: null as string | null, name: 'Ruhetag' }, ...plans.map((item) => ({ id: item.id as string | null, name: item.name }))].map((option) => {
              const selected = (week[day] ?? null) === option.id;
              return <button key={option.id ?? 'rest'} type="button" role="radio" aria-checked={selected}
                onClick={() => { setWeek((current) => current.map((value, index) => (index === day ? option.id : value))); window.setTimeout(() => setOpenDay((current) => (current === day ? null : current)), 180); }}
                className="tap flex min-h-11 w-full items-center gap-3 pl-[114px] pr-4 text-left text-[14px]" style={{ color: selected ? HOT : TEXT }}><span className="min-w-0 flex-1 truncate">{option.name}</span><Tick on={selected} /></button>;
            })}
          </div></Collapse>
        </li>;
      })}
    </ol>}

    {routines.length > 0 && <ProgramCheck check={check} defaultOpen title="So wirkt dein Ablauf" />}
  </FormSheet>;
}
