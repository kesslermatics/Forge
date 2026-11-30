import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Dumbbell, Loader2, Pencil, Trash2, Trophy } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useGoBack } from './navigation';
import { deleteForgeExercise, getForgeExerciseHistory, getForgeExercises } from '../api/api';
import type { ForgeExercise, ForgeExerciseHistory, ForgeExerciseHistorySession, ForgeExerciseHistorySet } from '../api/api';
import ConfirmDialog from './ConfirmDialog';
import ExerciseFormSheet from './forge/ExerciseFormSheet';
import MuscleGlyph from './forge/MuscleGlyph';
import { equipmentLabel, muscleLabel } from './forge/labels';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, OPTIMAL, TEXT, UNDER } from './forge/workshop';

const AXIS_STYLE = { fill: 'rgba(242,236,226,0.5)', fontSize: 10.5 };

const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: value % 1 ? 2 : 0 });
const e1rmOf = (set: ForgeExerciseHistorySet) => (set.actual_weight_kg && set.actual_weight_kg > 0 && set.actual_reps && set.actual_reps > 0 ? set.actual_weight_kg * (1 + set.actual_reps / 30) : null);
const logged = (session: ForgeExerciseHistorySession) => session.sets.filter((set) => set.set_type !== 'warmup' && set.actual_reps != null && set.actual_reps > 0);
const day = (session: ForgeExerciseHistorySession) => session.completed_at || session.started_at;
const shortDate = (value: string) => new Date(value).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const fullDate = (value: string) => new Date(value).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

/** "80 kg × 7 · 6 · 6" when the weight stays, otherwise "80 × 7 · 77,5 × 8". */
function setsSummary(sets: ForgeExerciseHistorySet[]) {
  if (!sets.length) return '–';
  const weights = new Set(sets.map((set) => set.actual_weight_kg ?? 0));
  if (weights.size === 1) {
    const weight = sets[0].actual_weight_kg;
    return `${weight ? `${kg(weight)} kg × ` : ''}${sets.map((set) => set.actual_reps).join(' · ')}${weight ? '' : ' Wdh.'}`;
  }
  return sets.map((set) => `${set.actual_weight_kg ? kg(set.actual_weight_kg) : 'BW'} × ${set.actual_reps}`).join(' · ');
}

type Row = { session: ForgeExerciseHistorySession; sets: ForgeExerciseHistorySet[]; best: number | null; change: number | null; record: boolean };

/**
 * One exercise: its records large, the progression chart with the record line, and every session as one
 * compact line (best estimated 1RM, change to the time before, record mark); a tap shows the single sets.
 */
export default function ForgeExerciseHistoryPage() {
  const { exerciseId } = useParams<{ exerciseId: string }>();
  const navigate = useNavigate();
  const goBack = useGoBack('/forge/exercises');
  const [history, setHistory] = useState<ForgeExerciseHistory | null>(null);
  const [machineProfileId, setMachineProfileId] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [library, setLibrary] = useState<ForgeExercise[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [openSession, setOpenSession] = useState<string | null>(null);

  useEffect(() => {
    if (!exerciseId) return;
    getForgeExerciseHistory(exerciseId, machineProfileId)
      .then(setHistory)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Übungshistorie konnte nicht geladen werden.'));
  }, [exerciseId, machineProfileId]);

  // Oldest first for the running best; shown newest first.
  const rows = useMemo<Row[]>(() => {
    const ordered = (history?.sessions ?? []).slice().sort((a, b) => day(a).localeCompare(day(b)));
    let runningBest = 0;
    let previous: number | null = null;
    const result = ordered.map((session) => {
      const sets = logged(session);
      const values = sets.map(e1rmOf).filter((value): value is number => value != null);
      const best = values.length ? Math.max(...values) : null;
      const change = best != null && previous != null ? ((best - previous) / previous) * 100 : null;
      const record = best != null && runningBest > 0 && best > runningBest;
      if (best != null) { runningBest = Math.max(runningBest, best); previous = best; }
      return { session, sets, best, change, record };
    });
    return result.reverse();
  }, [history]);

  const stats = useMemo(() => {
    type Hit = { set: ForgeExerciseHistorySet; date: string };
    let topE1rm: (Hit & { value: number }) | null = null;
    let heaviest: Hit | null = null;
    let mostReps: Hit | null = null;
    for (const { session, sets } of rows) {
      for (const set of sets) {
        const value = e1rmOf(set);
        if (value != null && (topE1rm === null || value > topE1rm.value)) topE1rm = { value, set, date: day(session) };
        if ((set.actual_weight_kg ?? 0) > 0 && (heaviest === null || (set.actual_weight_kg ?? 0) > (heaviest.set.actual_weight_kg ?? 0))) heaviest = { set, date: day(session) };
        if (mostReps === null || (set.actual_reps ?? 0) > (mostReps.set.actual_reps ?? 0)) mostReps = { set, date: day(session) };
      }
    }
    return { topE1rm, heaviest, mostReps };
  }, [rows]);

  const chartData = useMemo(() => rows.slice().reverse().filter((row) => row.best != null).map((row) => ({
    date: shortDate(day(row.session)), fullDate: fullDate(day(row.session)),
    e1rm: Number(row.best!.toFixed(1)),
    load: Math.max(...row.sets.map((set) => set.actual_weight_kg ?? 0)),
  })), [rows]);

  if (!history && !error) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;
  if (!history) return <div className="card-forge p-6 text-center text-[13px]" style={{ color: '#fca5a5' }}>{error}</div>;

  const { exercise } = history;
  const profiles = exercise.machine_profiles;
  const profileName = profiles.find((profile) => profile.id === machineProfileId)?.name ?? 'Alle Geräte';

  const openEditor = () => {
    setEditing(true);
    if (!library) getForgeExercises().then(setLibrary).catch(() => setLibrary([]));
  };

  const remove = async () => {
    setDeleting(true);
    try { await deleteForgeExercise(exercise.id); navigate('/forge/exercises', { replace: true }); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Die Übung wird noch verwendet und kann nicht gelöscht werden.'); setConfirmDelete(false); }
    finally { setDeleting(false); }
  };

  const tiles: { label: string; value: string; detail: string; date: string }[] = [];
  if (stats.topE1rm) tiles.push({ label: 'Geschätztes Maximum', value: `${kg(Math.round(stats.topE1rm.value * 10) / 10)} kg`, detail: `${kg(stats.topE1rm.set.actual_weight_kg!)} × ${stats.topE1rm.set.actual_reps}`, date: shortDate(stats.topE1rm.date) });
  if (stats.heaviest) tiles.push({ label: 'Schwerster Satz', value: `${kg(stats.heaviest.set.actual_weight_kg!)} kg`, detail: `× ${stats.heaviest.set.actual_reps}`, date: shortDate(stats.heaviest.date) });
  if (stats.mostReps) tiles.push({ label: 'Meiste Wiederholungen', value: `${stats.mostReps.set.actual_reps}`, detail: stats.mostReps.set.actual_weight_kg ? `mit ${kg(stats.mostReps.set.actual_weight_kg)} kg` : 'Körpergewicht', date: shortDate(stats.mostReps.date) });

  return <div className="space-y-4 forge-anim">
    <header className="flex items-center gap-2">
      <button type="button" onClick={goBack} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }} aria-label="Zurück"><ArrowLeft size={19} /></button>
      <span className="flex-1" />
      <button type="button" onClick={openEditor} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }} aria-label="Übung bearbeiten"><Pencil size={17} /></button>
      <button type="button" onClick={() => setConfirmDelete(true)} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }} aria-label="Übung löschen"><Trash2 size={17} /></button>
    </header>

    <section className="flex items-center gap-4">
      <MuscleGlyph primary={exercise.primary_muscle_group} secondary={exercise.secondary_muscle_groups} size={76} />
      <div className="min-w-0 flex-1">
        <h1 className="forge-display line-clamp-2 text-[32px]" style={{ color: TEXT }}>{exercise.name}</h1>
        <p className="mt-0.5 text-[12.5px]" style={{ color: DIM }}>
          {muscleLabel(exercise.primary_muscle_group)}{exercise.secondary_muscle_groups.length ? ` + ${exercise.secondary_muscle_groups.map(muscleLabel).join(', ')}` : ''} · {equipmentLabel(exercise.equipment)}
        </p>
        <p className="text-[12.5px] tabular-nums" style={{ color: DIM }}>{rows.length} {rows.length === 1 ? 'Einheit' : 'Einheiten'}</p>
      </div>
    </section>
    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    {profiles.length > 0 && <div className="rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
      <button type="button" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen} className="tap flex min-h-11 w-full items-center gap-2 px-4 text-left text-[13px]">
        <span style={{ color: DIM }}>Gerät:</span><span className="min-w-0 flex-1 truncate font-medium" style={{ color: HOT }}>{profileName}</span>
        <ChevronDown size={16} style={{ color: DIM, transform: profileOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {profileOpen && <div className="forge-expand pb-1.5" role="radiogroup" aria-label="Gerät">
        {[{ id: null as string | null, name: 'Alle Geräte' }, ...profiles.map((profile) => ({ id: profile.id as string | null, name: profile.name }))].map((option) => {
          const selected = machineProfileId === option.id;
          return <button key={option.id ?? 'all'} type="button" role="radio" aria-checked={selected} onClick={() => { setMachineProfileId(option.id); setProfileOpen(false); }}
            className="tap flex min-h-11 w-full items-center gap-3 px-4 text-left text-[13px]" style={{ color: selected ? HOT : TEXT }}>
            <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ border: `1.5px solid ${selected ? EMBER : 'rgba(242,236,226,0.3)'}` }}>{selected && <span className="h-2 w-2 rounded-full" style={{ background: EMBER }} />}</span>
            {option.name}
          </button>;
        })}
      </div>}
    </div>}

    {tiles.length > 0 && <section className="grid grid-cols-3 gap-2" aria-label="Rekorde">
      {tiles.map((tile, index) => <div key={tile.label} className="rounded-2xl p-3" style={{ background: index === 0 ? 'linear-gradient(160deg, rgba(255,122,26,0.14), rgba(255,247,235,0.02))' : 'rgba(255,247,235,0.03)', border: `1px solid ${EMBER_BORDER}` }}>
        <p className="text-[10.5px] leading-tight" style={{ color: DIM }}>{tile.label}</p>
        <p className="forge-number mt-1.5 text-[19px]" style={{ color: index === 0 ? HOT : TEXT }}>{tile.value}</p>
        <p className="mt-1 text-[11px] leading-tight tabular-nums" style={{ color: DIM }}>{tile.detail}</p>
        <p className="mt-0.5 text-[10.5px] leading-tight" style={{ color: FAINT }}>{tile.date}</p>
      </div>)}
    </section>}

    <section className="rounded-[22px] p-4" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Entwicklung</p>
      <p className="mt-1 text-[12px]" style={{ color: DIM }}>Geschätztes Maximum und schwerstes Gewicht je Einheit</p>
      {chartData.length ? <div className="mt-3"><ResponsiveContainer width="100%" height={210}>
        <LineChart data={chartData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 4" stroke="rgba(255,247,235,0.06)" vertical={false} />
          <XAxis dataKey="date" tick={AXIS_STYLE} axisLine={false} tickLine={false} minTickGap={18} />
          <YAxis tick={AXIS_STYLE} axisLine={false} tickLine={false} width={38} domain={[(min: number) => Math.floor(min * 0.95), (max: number) => Math.ceil(max * 1.03)]} tickFormatter={(value: number) => `${Math.round(value)}`} />
          <Tooltip contentStyle={{ background: '#1d150d', border: '1px solid rgba(255,154,60,0.35)', borderRadius: 12, color: TEXT, fontSize: 11.5 }} labelStyle={{ color: HOT }}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate ?? ''}
            formatter={(value: number | string | undefined, name: string | undefined) => [`${Number(value).toLocaleString('de-DE', { maximumFractionDigits: 1 })} kg`, name === 'load' ? 'Schwerstes Gewicht' : 'Geschätztes Maximum']} />
          {stats.topE1rm && <ReferenceLine y={Math.round(stats.topE1rm.value * 10) / 10} stroke="rgba(255,154,60,0.5)" strokeDasharray="4 4" />}
          <Line type="monotone" dataKey="e1rm" name="e1rm" stroke={EMBER} strokeWidth={2.4} dot={{ r: 3, fill: EMBER, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls />
          <Line type="monotone" dataKey="load" name="load" stroke={HOT} strokeOpacity={0.55} strokeWidth={1.8} dot={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]" style={{ color: DIM }}>
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full" style={{ background: EMBER }} />Geschätztes Maximum</span>
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full" style={{ background: HOT, opacity: 0.55 }} />Schwerstes Gewicht</span>
          <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed" style={{ borderColor: 'rgba(255,154,60,0.6)' }} />Rekord</span>
        </p></div>
        : <div className="py-10 text-center"><Dumbbell size={20} className="mx-auto mb-2" style={{ color: DIM }} /><p className="text-[12px]" style={{ color: DIM }}>Noch keine geloggten Sätze in abgeschlossenen Einheiten.</p></div>}
    </section>

    <section aria-label="Einheiten">
      <h2 className="mb-2 px-1 text-[16px] font-semibold" style={{ color: TEXT }}>Einheiten</h2>
      {rows.length ? <ul className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
        {rows.map((row, index) => {
          const key = `${row.session.id}-${row.session.machine_profile_id ?? 'none'}`;
          const open = openSession === key;
          return <li key={key} style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
            <button type="button" onClick={() => setOpenSession(open ? null : key)} aria-expanded={open} className="tap flex w-full items-center gap-3 px-4 py-3 text-left">
              <span className="w-[52px] shrink-0 text-[12px] tabular-nums" style={{ color: DIM }}>{shortDate(day(row.session))}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium tabular-nums" style={{ color: TEXT }}>{setsSummary(row.sets)}</span>
                <span className="block truncate text-[11px]" style={{ color: FAINT }}>{row.session.name}{row.session.machine_profile_name ? ` · ${row.session.machine_profile_name}` : ''}</span>
              </span>
              <span className="shrink-0 text-right">
                {row.best != null && <span className="flex items-center justify-end gap-1 text-[13px] font-semibold tabular-nums" style={{ color: row.record ? HOT : TEXT }}>{row.record && <Trophy size={12} style={{ color: EMBER }} />}{kg(Math.round(row.best * 10) / 10)}</span>}
                {row.change != null && Math.abs(row.change) >= 0.5 && <span className="block text-[11px] tabular-nums" style={{ color: row.change > 0 ? OPTIMAL : UNDER }}>{row.change > 0 ? '+' : '−'}{Math.abs(row.change).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %</span>}
              </span>
            </button>
            {open && <div className="forge-expand px-4 pb-3">
              {row.session.sets.map((set) => {
                const value = e1rmOf(set);
                return <div key={set.position} className="grid py-1.5 text-[12px] tabular-nums" style={{ gridTemplateColumns: '78px 1fr auto', color: DIM }}>
                  <span>{set.set_type === 'warmup' ? 'Aufwärmen' : `Satz ${set.position + 1}`}</span>
                  <span style={{ color: set.actual_reps ? TEXT : DIM }}>{set.actual_reps ? `${set.actual_weight_kg ? `${kg(set.actual_weight_kg)} kg` : 'Körpergewicht'} × ${set.actual_reps}` : '–'}</span>
                  <span>{value != null ? `${kg(Math.round(value * 10) / 10)} kg` : ''}</span>
                  {set.note && <p className="col-span-3 pt-0.5 text-[11px]" style={{ color: FAINT }}>{set.note}</p>}
                </div>;
              })}
              {row.session.session_note && <p className="mt-1.5 text-[12px] leading-snug" style={{ color: 'rgba(242,236,226,0.75)' }}>Notiz: {row.session.session_note}</p>}
            </div>}
          </li>;
        })}
      </ul> : <p className="rounded-2xl p-6 text-center text-[12.5px]" style={{ color: DIM, border: `1px dashed ${EMBER_BORDER}` }}>Noch nicht trainiert.</p>}
      <p className="mt-2 px-1 text-[10.5px] leading-relaxed" style={{ color: FAINT }}>Geschätztes Maximum nach Epley aus Gewicht und Wiederholungen: ein Fortschrittsmaß, kein gemessener Maximalversuch.</p>
    </section>

    {editing && library && <ExerciseFormSheet exercise={exercise} library={library} onClose={() => setEditing(false)} onSaved={(saved) => { setEditing(false); setHistory({ ...history, exercise: saved }); }} />}
    <ConfirmDialog open={confirmDelete} busy={deleting} destructive title="Übung löschen?" description={`„${exercise.name}“ wird aus der Bibliothek entfernt. Übungen, die in Plänen oder Einheiten stecken, können nicht gelöscht werden.`} confirmLabel="Löschen" onCancel={() => setConfirmDelete(false)} onConfirm={() => void remove()} />
  </div>;
}
