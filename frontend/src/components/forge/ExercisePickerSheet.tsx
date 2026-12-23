import { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { ForgeExercise } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import { Tick } from '../form/fields';
import ActionButton from '../track/ActionButton';
import Collapse from '../track/Collapse';
import MuscleGlyph from './MuscleGlyph';
import { FilterButton, FilterPanel, FilterSummary } from './ExerciseFilter';
import ExerciseFormSheet from './ExerciseFormSheet';
import { EQUIPMENT, equipmentLabel, muscleGroupOf, muscleLabel, muscleOrder, relativeDays } from './labels';

const ACCENT = '#ffb35c'; const TEXT = '#f2ece0'; const DIM = 'rgba(242,236,226,0.5)'; const BORDER = 'rgba(255,154,60,0.15)';
const RECENT_LIMIT = 6;

interface Props {
  /** Null while the library is still on its way: its lines keep their places. */
  exercises: ForgeExercise[] | null;
  title: string;
  /** Multi-select with a confirm button; otherwise a tap picks immediately. */
  multiple?: boolean;
  /** Exercises shown but not selectable (e.g. already in the plan). */
  disabledIds?: string[];
  disabledLabel?: string;
  /** Muscle group shown first, e.g. the muscle of the exercise being replaced. */
  preferMuscle?: string | null;
  confirmLabel?: (count: number) => string;
  busy?: boolean;
  onPick?: (exercise: ForgeExercise) => void;
  onConfirm?: (exercises: ForgeExercise[]) => void;
  /** Lets the parent keep its own library list in sync after an inline create. */
  onExerciseCreated?: (exercise: ForgeExercise) => void;
  onClose: () => void;
}

const lastUsed = (exercise: ForgeExercise) => exercise.last_performance?.completed_at ?? null;

/** Full-screen exercise picker: search with a filter panel (no chips), recent first, inline create. */
export default function ExercisePickerSheet({
  exercises, title, multiple = false, disabledIds = [], disabledLabel = 'Schon drin', preferMuscle = null,
  confirmLabel = (count) => (count ? `${count} ${count === 1 ? 'Übung' : 'Übungen'} hinzufügen` : 'Übungen auswählen'),
  busy = false, onPick, onConfirm, onExerciseCreated, onClose,
}: Props) {
  const [created, setCreated] = useState<ForgeExercise[]>([]);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equipment, setEquipment] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [form, setForm] = useState<{ name: string } | null>(null);

  const waiting = exercises === null;
  const library = useMemo(() => {
    if (!exercises) return created;
    const ids = new Set(exercises.map((item) => item.id));
    return [...exercises, ...created.filter((item) => !ids.has(item.id))];
  }, [exercises, created]);
  const muscles = useMemo(() => [...new Set(library.map((item) => muscleGroupOf(item.primary_muscle_group)))].sort((a, b) => muscleOrder(a) - muscleOrder(b)), [library]);
  const equipmentOptions = useMemo(() => EQUIPMENT.filter((item) => library.some((exercise) => exercise.equipment === item.value)), [library]);
  const normalizedQuery = query.trim().toLocaleLowerCase('de-DE');
  const filtering = Boolean(normalizedQuery || muscle || equipment);

  const matches = useMemo(() => library.filter((item) => {
    const haystack = `${item.name} ${muscleLabel(item.primary_muscle_group)} ${item.primary_muscle_group} ${equipmentLabel(item.equipment)}`.toLocaleLowerCase('de-DE');
    return (!normalizedQuery || haystack.includes(normalizedQuery)) && (!muscle || muscleGroupOf(item.primary_muscle_group) === muscle) && (!equipment || item.equipment === equipment);
  }), [library, normalizedQuery, muscle, equipment]);

  const recent = useMemo(() => (filtering ? [] : library.filter(lastUsed).sort((a, b) => (lastUsed(b) ?? '').localeCompare(lastUsed(a) ?? '')).slice(0, RECENT_LIMIT)), [filtering, library]);

  const groups = useMemo(() => {
    if (normalizedQuery) {
      const ranked = [...matches].sort((a, b) => Number(!a.name.toLocaleLowerCase('de-DE').startsWith(normalizedQuery)) - Number(!b.name.toLocaleLowerCase('de-DE').startsWith(normalizedQuery)) || a.name.localeCompare(b.name));
      return [{ key: 'results', title: `${ranked.length} ${ranked.length === 1 ? 'Treffer' : 'Treffer'}`, items: ranked }];
    }
    const preferGroup = preferMuscle ? muscleGroupOf(preferMuscle) : null;
    const byMuscle = new Map<string, ForgeExercise[]>();
    matches.forEach((item) => { const key = muscleGroupOf(item.primary_muscle_group); byMuscle.set(key, [...(byMuscle.get(key) ?? []), item]); });
    return [...byMuscle].sort((a, b) => Number(b[0] === preferGroup) - Number(a[0] === preferGroup) || muscleOrder(a[0]) - muscleOrder(b[0]))
      .map(([key, items]) => ({ key, title: muscleLabel(key), items: items.sort((a, b) => a.name.localeCompare(b.name)) }));
  }, [matches, normalizedQuery, preferMuscle]);

  const exactMatch = library.some((item) => item.name.trim().toLocaleLowerCase('de-DE') === normalizedQuery);

  const choose = (exercise: ForgeExercise) => {
    if (disabledIds.includes(exercise.id) || busy) return;
    try { navigator.vibrate?.(6); } catch { /* unsupported */ }
    if (!multiple) { onPick?.(exercise); return; }
    setSelected((current) => (current.includes(exercise.id) ? current.filter((id) => id !== exercise.id) : [...current, exercise.id]));
  };

  const handleCreated = (exercise: ForgeExercise) => {
    setForm(null);
    setCreated((current) => [...current, exercise]);
    onExerciseCreated?.(exercise);
    setQuery('');
    if (multiple) setSelected((current) => [...current, exercise.id]);
    else onPick?.(exercise);
  };

  const row = (exercise: ForgeExercise) => {
    const disabled = disabledIds.includes(exercise.id);
    const isSelected = selected.includes(exercise.id);
    const used = relativeDays(lastUsed(exercise));
    return <button key={exercise.id} type="button" onClick={() => choose(exercise)} disabled={disabled} aria-pressed={multiple ? isSelected : undefined} className="tap flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left disabled:opacity-45" style={{ background: isSelected ? 'rgba(255,154,60,0.1)' : 'transparent', transition: 'background-color 0.18s ease-out' }}>
      <MuscleGlyph primary={exercise.primary_muscle_group} secondary={exercise.secondary_muscle_groups} size={42} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14.5px] font-medium leading-snug" style={{ color: TEXT }}>{exercise.name}</span>
        <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: DIM }}>{muscleLabel(exercise.primary_muscle_group)} · {equipmentLabel(exercise.equipment)}{used ? ` · ${used}` : ''}</span>
      </span>
      {disabled ? <span className="shrink-0 text-[11px]" style={{ color: DIM }}>{disabledLabel}</span>
        : multiple ? <Tick on={isSelected} />
          : <Plus size={18} className="shrink-0" style={{ color: ACCENT }} />}
    </button>;
  };

  return <ForgeSheet label={title} onClose={onClose} fullscreen>
    <header className="space-y-3 border-b px-4 pb-3 pt-3" style={{ borderColor: BORDER }}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="forge-display min-w-0 truncate text-[26px]" style={{ color: TEXT }}>{title}</h2>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={18} /></button>
      </div>
      <div className="flex gap-2">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3.5" style={{ background: 'rgba(255,247,235,0.05)', border: `1px solid ${BORDER}` }}>
        <Search size={17} style={{ color: DIM }} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" enterKeyHint="search" placeholder={waiting ? 'Übung suchen' : `${library.length} Übungen durchsuchen`} className="min-w-0 flex-1 bg-transparent text-[15px] pointer-coarse:text-[16px] outline-none" style={{ color: TEXT }} aria-label="Übung suchen" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Suche leeren" className="tap p-1 relative hit" style={{ color: DIM }}><X size={16} /></button>}
      </label>
        <FilterButton open={filterOpen} active={Boolean(muscle || equipment)} onClick={() => setFilterOpen(!filterOpen)} />
      </div>
      <Collapse open={filterOpen}><FilterPanel muscles={muscles} equipment={equipmentOptions} muscle={muscle} equipmentValue={equipment} onMuscle={setMuscle} onEquipment={setEquipment} /></Collapse>
      <FilterSummary parts={[muscle && muscleLabel(muscle), equipment && equipmentLabel(equipment)].filter(Boolean) as string[]} count={matches.length} onClear={() => { setMuscle(''); setEquipment(''); }} />
    </header>

    <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 pt-2" aria-busy={waiting || undefined}>
      {waiting && Array.from({ length: 9 }, (_, index) => <div key={index} aria-hidden="true" className="flex items-center gap-3 px-3 py-2.5"><span className="page-breath h-[42px] w-[42px] rounded-xl" /><span className="flex-1 space-y-2"><span className="page-breath block h-3.5 rounded-full" style={{ width: `${48 + (index * 17) % 34}%` }} /><span className="page-breath block h-2.5 w-1/3 rounded-full" /></span></div>)}
      {recent.length > 0 && <section className="mb-2">
        <h3 className="sticky top-0 z-10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: ACCENT, background: '#1d1913' }}>Zuletzt trainiert</h3>
        {recent.map(row)}
      </section>}
      {groups.map((group) => <section key={group.key} className="mb-2">
        <h3 className="sticky top-0 z-10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: DIM, background: '#1d1913' }}>{group.title}</h3>
        {group.items.map(row)}
      </section>)}
      {!waiting && !matches.length && <p className="px-4 py-8 text-center text-[13px]" style={{ color: DIM }}>Nichts gefunden.</p>}
      {!waiting && <div className="px-2 pt-2">
        <button type="button" onClick={() => setForm({ name: exactMatch ? '' : query.trim() })} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[13.5px] font-medium" style={{ color: ACCENT, border: `1px dashed ${ACCENT}66` }}>
          <Plus size={16} />{query.trim() && !exactMatch ? `„${query.trim()}“ neu anlegen` : 'Neue Übung anlegen'}
        </button>
      </div>}
    </div>

    {multiple && <footer className="border-t p-4" style={{ borderColor: BORDER, paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <ActionButton tone="ember" id={busy ? 'busy' : selected.length ? 'go' : 'none'} label={busy ? 'Einen Moment …' : confirmLabel(selected.length)} working={busy} disabled={!selected.length}
        onClick={() => onConfirm?.(selected.map((id) => library.find((item) => item.id === id)).filter((item): item is ForgeExercise => Boolean(item)))} />
    </footer>}

    {form && <ExerciseFormSheet
      initialName={form.name}
      library={library}
      onClose={() => setForm(null)}
      onSaved={handleCreated}
      onUseExisting={(exercise) => { setForm(null); setQuery(''); choose(exercise); }}
    />}
  </ForgeSheet>;
}
