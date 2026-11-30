import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, GripVertical, Loader2, Moon, Plus, RotateCw, X } from 'lucide-react';
import { createForgeProgram, updateForgeProgram } from '../../api/api';
import type { ForgePlan, ForgePlanOverview, ForgeProgram, ForgeProgramInput, ForgeProgramMode } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import ProgramCheck from './ProgramCheck';
import SortableList from './SortableList';
import { draftCheck } from './programCheck';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT } from './workshop';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MAX_ROTATION = 30;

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

  const routines = mode === 'rotation'
    ? rotation.flatMap((slot) => (planById.get(slot.plan_id) ? [{ plan: planById.get(slot.plan_id)!, weekdays: [] as number[] }] : []))
    : [...new Set(week.filter((id): id is string => Boolean(id)))].map((id) => ({ plan: planById.get(id)!, weekdays: week.flatMap((planId, day) => (planId === id ? [day] : [])) })).filter((routine) => routine.plan);
  // A rotation is scaled to the sessions actually trained per week (from the server when known).
  const rotationPerWeek = overview?.program_check?.mode === 'rotation' ? overview.program_check.sessions_per_week : null;
  const check = draftCheck(mode, routines, rotationPerWeek, overview?.program_check ?? null);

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
    } finally { setBusy(false); }
  };

  return <ForgeSheet label="Ablauf bearbeiten" onClose={onClose} fullscreen>
    <header className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: EMBER_BORDER }}>
      <h2 className="forge-display text-[26px]" style={{ color: TEXT }}>Ablauf</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={18} /></button>
    </header>

    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5">
      <input value={name} onChange={(event) => setName(event.target.value)} className="input-forge h-12 w-full text-[15px]" placeholder="Programmname" aria-label="Programmname" maxLength={255} />

      <div className="grid grid-cols-2 gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Art des Ablaufs" style={{ background: 'rgba(255,247,235,0.04)', border: `1px solid ${EMBER_BORDER}` }}>
        {(['rotation', 'weekly'] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => switchMode(value)}
          className="tap flex h-11 items-center justify-center gap-2 rounded-xl text-[13px] font-semibold"
          style={mode === value ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } : { color: DIM }}>
          {value === 'rotation' ? <><RotateCw size={15} />Rotation</> : <><CalendarDays size={15} />Wochenplan</>}
        </button>)}
      </div>

      {mode === 'rotation' ? <section>
        <p className="mb-3 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Die Tage laufen der Reihe nach durch, egal an welchem Wochentag. Gedrückt halten zum Verschieben.</p>
        {/* The chain: numbers on a glowing line, the first day leads. */}
        <div className="relative">
          {rotation.length > 1 && <span aria-hidden="true" className="absolute bottom-6 left-[31px] top-6 w-px" style={{ background: 'linear-gradient(rgba(255,154,60,0.55), rgba(255,154,60,0.12))' }} />}
          <SortableList className="space-y-2" items={rotation} getKey={(slot) => slot.key}
            onReorder={(from, to) => setRotation((current) => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; })}
            renderItem={(slot, index) => <div className="flex items-center gap-3 rounded-2xl py-2.5 pl-3.5 pr-2" style={{ background: '#1e1812', border: `1px solid ${EMBER_BORDER}` }}>
              <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold tabular-nums"
                style={index === 0 ? { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } : { color: HOT, background: '#2a1f15', border: '1px solid rgba(255,154,60,0.35)' }}>{index + 1}</span>
              <span className="forge-display line-clamp-2 min-w-0 flex-1 text-[21px]" style={{ color: TEXT }}>{planById.get(slot.plan_id)?.name ?? 'Gelöschter Tag'}</span>
              <GripVertical size={16} style={{ color: FAINT }} aria-hidden="true" />
              <button type="button" data-nodrag onClick={() => setRotation((current) => current.filter((item) => item.key !== slot.key))} aria-label="Aus dem Ablauf entfernen" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={17} /></button>
            </div>} />
        </div>
        {!rotation.length && <p className="rounded-2xl p-4 text-center text-[12.5px]" style={{ color: DIM, border: `1px dashed ${EMBER_BORDER}` }}>Noch keine Tage im Ablauf.</p>}

        <p className="mb-2 mt-5 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Tag anhängen</p>
        <div className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
          {plans.map((plan, index) => <button key={plan.id} type="button" disabled={rotation.length >= MAX_ROTATION}
            onClick={() => setRotation((current) => [...current, { key: crypto.randomUUID(), plan_id: plan.id }])}
            className="tap flex min-h-12 w-full items-center gap-3 px-4 text-left disabled:opacity-40" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
            <span className="min-w-0 flex-1 truncate text-[14px]" style={{ color: TEXT }}>{plan.name}</span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ color: EMBER, background: 'rgba(255,154,60,0.1)' }}><Plus size={16} /></span>
          </button>)}
        </div>
        <p className="mt-2 text-[11px]" style={{ color: FAINT }}>Ein Tag darf mehrfach vorkommen, z. B. Push · Pull · Push.</p>
      </section> : <section>
        <p className="mb-3 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Für jeden Wochentag ein Trainingstag oder Ruhetag.</p>
        <ol className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
          {WEEKDAYS.map((label, day) => {
            const plan = week[day] ? planById.get(week[day]!) : null;
            const open = openDay === day;
            return <li key={label} style={{ borderTop: day ? `1px solid ${EMBER_BORDER}` : 'none' }}>
              <button type="button" onClick={() => setOpenDay(open ? null : day)} aria-expanded={open}
                className="tap flex min-h-[54px] w-full items-center gap-3 px-4 text-left" style={{ background: plan ? 'rgba(255,154,60,0.06)' : 'transparent' }}>
                <span className="w-[86px] shrink-0 text-[13px] font-medium" style={{ color: plan ? TEXT : DIM }}>{label}</span>
                {plan ? <span className="forge-display line-clamp-2 min-w-0 flex-1 py-1 text-[20px]" style={{ color: HOT }}>{plan.name}</span>
                  : <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]" style={{ color: FAINT }}><Moon size={13} />Ruhetag</span>}
                <ChevronDown size={16} style={{ color: DIM, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
              </button>
              {open && <div className="forge-expand pb-2" role="radiogroup" aria-label={`Training am ${label}`}>
                {[{ id: null as string | null, name: 'Ruhetag' }, ...plans.map((item) => ({ id: item.id as string | null, name: item.name }))].map((option) => {
                  const selected = week[day] === option.id;
                  return <button key={option.id ?? 'rest'} type="button" role="radio" aria-checked={selected}
                    onClick={() => { setWeek((current) => current.map((value, index) => (index === day ? option.id : value))); setOpenDay(null); }}
                    className="tap flex min-h-11 w-full items-center gap-3 pl-[118px] pr-4 text-left text-[13.5px]" style={{ color: selected ? HOT : TEXT }}>
                    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ border: `1.5px solid ${selected ? EMBER : 'rgba(242,236,226,0.3)'}` }}>{selected && <span className="h-2 w-2 rounded-full" style={{ background: EMBER }} />}</span>
                    {option.name}
                  </button>;
                })}
              </div>}
            </li>;
          })}
        </ol>
      </section>}

      {routines.length > 0 && <ProgramCheck check={check} defaultOpen title="So wirkt dein Ablauf" />}
      {error && <p className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}
    </div>

    <footer className="border-t p-4" style={{ borderColor: EMBER_BORDER, paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <button type="button" onClick={() => void save()} disabled={busy} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:opacity-60"
        style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}>
        {busy && <Loader2 size={16} className="animate-spin" />}Ablauf speichern
      </button>
    </footer>
  </ForgeSheet>;
}
