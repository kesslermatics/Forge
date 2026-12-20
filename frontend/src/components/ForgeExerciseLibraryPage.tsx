import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2, Plus, Search, Settings2, Trophy, X } from 'lucide-react';
import { getForgeExercises, getForgeMachineProfiles, getForgePlanOverview, getForgePlans } from '../api/api';
import { useGoBack } from './navigation';
import type { ForgeBestSet, ForgeExercise, ForgePlan, ForgePlanOverview } from '../api/api';
import ExerciseFormSheet from './forge/ExerciseFormSheet';
import MuscleGlyph from './forge/MuscleGlyph';
import { FilterButton, FilterPanel, FilterSummary } from './forge/ExerciseFilter';
import { EQUIPMENT, equipmentLabel, muscleGroupOf, muscleLabel, muscleOrder, relativeDays } from './forge/labels';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT } from './forge/workshop';

const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: value % 1 ? 2 : 0 });
const setLabel = (best: ForgeBestSet) => (best.weight_kg ? `${kg(best.weight_kg)} × ${best.reps}` : `${best.reps} Wdh.`);

/**
 * The exercise library: search with a filter panel instead of chips, every exercise with its muscle
 * map, when it was last trained and its record. The machine profiles live at the end of the list.
 */
export default function ForgeExerciseLibraryPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/forge');
  const [exercises, setExercises] = useState<ForgeExercise[]>([]);
  const [plans, setPlans] = useState<ForgePlan[]>([]);
  const [overview, setOverview] = useState<ForgePlanOverview | null>(null);
  const [profileCount, setProfileCount] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equipment, setEquipment] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.all([getForgeExercises(), getForgePlans()])
      .then(([loadedExercises, loadedPlans]) => { setExercises(loadedExercises); setPlans(loadedPlans); })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Übungen konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
    getForgePlanOverview().then(setOverview).catch(() => undefined);
    getForgeMachineProfiles().then((profiles) => setProfileCount(profiles.length)).catch(() => undefined);
  }, []);

  const planUsage = useMemo(() => {
    const usage = new Map<string, number>();
    plans.forEach((plan) => new Set(plan.exercises.map((entry) => entry.exercise.id)).forEach((id) => usage.set(id, (usage.get(id) ?? 0) + 1)));
    return usage;
  }, [plans]);
  const muscles = useMemo(() => [...new Set(exercises.map((item) => muscleGroupOf(item.primary_muscle_group)))].sort((a, b) => muscleOrder(a) - muscleOrder(b)), [exercises]);
  const equipmentOptions = useMemo(() => EQUIPMENT.filter((item) => exercises.some((exercise) => exercise.equipment === item.value)), [exercises]);
  const groups = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('de-DE');
    const matches = exercises.filter((item) => {
      const haystack = `${item.name} ${muscleLabel(item.primary_muscle_group)} ${equipmentLabel(item.equipment)}`.toLocaleLowerCase('de-DE');
      return (!normalized || haystack.includes(normalized)) && (!muscle || muscleGroupOf(item.primary_muscle_group) === muscle) && (!equipment || item.equipment === equipment);
    });
    const byMuscle = new Map<string, ForgeExercise[]>();
    matches.forEach((item) => { const key = muscleGroupOf(item.primary_muscle_group); byMuscle.set(key, [...(byMuscle.get(key) ?? []), item]); });
    return [...byMuscle].sort((a, b) => muscleOrder(a[0]) - muscleOrder(b[0])).map(([key, items]) => ({ key, items: items.sort((a, b) => a.name.localeCompare(b.name)) }));
  }, [exercises, query, muscle, equipment]);
  const matchCount = groups.reduce((sum, group) => sum + group.items.length, 0);
  const filterParts = [muscle && muscleLabel(muscle), equipment && equipmentLabel(equipment)].filter(Boolean) as string[];

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;

  return <div className="space-y-4 forge-anim">
    <header className="flex items-center gap-3">
      <button type="button" onClick={goBack} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Zurück" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1"><h1 className="forge-display text-[34px]" style={{ color: TEXT }}>Übungen</h1></div>
      <button type="button" onClick={() => setCreating(true)} className="tap flex h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><Plus size={16} />Neu</button>
    </header>
    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 -mx-4 space-y-2 px-4 pb-2 pt-1" style={{ background: 'rgba(22,19,15,0.94)', backdropFilter: 'blur(12px)' }}>
      <div className="flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3.5" style={{ background: 'rgba(255,247,235,0.04)', border: `1px solid ${EMBER_BORDER}` }}>
          <Search size={17} style={{ color: DIM }} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder={`${exercises.length} Übungen durchsuchen`} aria-label="Übung suchen" className="min-w-0 flex-1 bg-transparent text-[15px] pointer-coarse:text-[16px] outline-none" style={{ color: TEXT }} />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Suche leeren" className="tap p-1 relative hit" style={{ color: DIM }}><X size={16} /></button>}
        </label>
        <FilterButton open={filterOpen} active={filterParts.length > 0} onClick={() => setFilterOpen(!filterOpen)} />
      </div>
      {filterOpen && <FilterPanel muscles={muscles} equipment={equipmentOptions} muscle={muscle} equipmentValue={equipment}
        onMuscle={(value) => setMuscle(value)} onEquipment={(value) => setEquipment(value)} />}
      <FilterSummary parts={filterParts} count={matchCount} onClear={() => { setMuscle(''); setEquipment(''); }} />
    </div>

    {groups.map((group) => <section key={group.key}>
      <h2 className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>{muscleLabel(group.key)} <span style={{ color: FAINT }}>· {group.items.length}</span></h2>
      <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>
        {group.items.map((exercise, index) => {
          const usedIn = planUsage.get(exercise.id) ?? 0;
          const last = relativeDays(exercise.last_performance?.completed_at);
          const record = overview?.exercises[exercise.id]?.record ?? null;
          const meta = [equipmentLabel(exercise.equipment), last ? `zuletzt ${last}` : 'noch nie trainiert', usedIn ? `in ${usedIn} ${usedIn === 1 ? 'Tag' : 'Tagen'}` : null].filter(Boolean).join(' · ');
          return <button key={exercise.id} type="button" onClick={() => navigate(`/forge/exercises/${exercise.id}/history`)} className="tap cv-auto flex w-full items-center gap-3 px-3 py-3 text-left" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none' }}>
            <MuscleGlyph primary={exercise.primary_muscle_group} secondary={exercise.secondary_muscle_groups} size={44} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[14.5px] font-medium leading-snug" style={{ color: TEXT }}>{exercise.name}</span>
              <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: DIM }}>{meta}</span>
              {record && <span className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium tabular-nums" style={{ color: HOT }}><Trophy size={11} style={{ color: EMBER }} />Rekord {setLabel(record)}</span>}
            </span>
            <ChevronRight size={17} className="shrink-0" style={{ color: FAINT }} />
          </button>;
        })}
      </div>
    </section>)}

    {!matchCount && <div className="card-forge p-7 text-center">
      <p className="text-[13px]" style={{ color: DIM }}>{exercises.length ? 'Keine passende Übung.' : 'Noch keine Übungen angelegt.'}</p>
      <button type="button" onClick={() => setCreating(true)} className="tap mt-3 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><Plus size={15} />{query.trim() ? `„${query.trim()}“ anlegen` : 'Übung anlegen'}</button>
    </div>}

    {/* Machines belong to the exercises: their weight steps are what the coach plans with. */}
    <button type="button" onClick={() => navigate('/forge/machine-profiles')} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ color: EMBER, background: 'rgba(255,154,60,0.1)' }}><Settings2 size={19} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-medium" style={{ color: TEXT }}>Geräteprofile{profileCount != null ? ` · ${profileCount}` : ''}</span>
        <span className="block text-[11.5px]" style={{ color: DIM }}>Gewichtsstufen deiner Maschinen und Kabelzüge</span>
      </span>
      <ChevronRight size={17} style={{ color: FAINT }} />
    </button>

    {creating && <ExerciseFormSheet
      initialName={matchCount ? '' : query.trim()}
      library={exercises}
      onClose={() => setCreating(false)}
      onSaved={(saved) => { setCreating(false); navigate(`/forge/exercises/${saved.id}/history`); }}
      onUseExisting={(existing) => { setCreating(false); navigate(`/forge/exercises/${existing.id}/history`); }}
    />}
  </div>;
}
