import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { getForgeExercises, getForgeMachineProfiles } from '../api/api';
import { useGoBack } from './navigation';
import type { ForgeExercise, ForgeMachineProfile } from '../api/api';
import MachineProfileFormSheet from './forge/MachineProfileFormSheet';
import { formatKg, loadBasisLabel, loadingLabel } from './forge/labels';

import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT, UNDER } from './forge/workshop';

const STACK_BARS = 16;

const weightSummary = (weights: number[]) => {
  const sorted = [...weights].sort((a, b) => a - b);
  return `${sorted.length} Stufen · ${formatKg(sorted[0])}–${formatKg(sorted.at(-1)!)} kg`;
};

/** The weight steps as a little stack of plates, lightest left; long lists are sampled evenly. */
function WeightStack({ weights }: { weights: number[] }) {
  const sorted = [...weights].sort((a, b) => a - b);
  const shown = sorted.length <= STACK_BARS ? sorted : Array.from({ length: STACK_BARS }, (_, index) => sorted[Math.round((index / (STACK_BARS - 1)) * (sorted.length - 1))]);
  const max = sorted.at(-1) || 1;
  return <span className="flex h-7 items-end gap-[3px]" aria-hidden="true">
    {shown.map((weight, index) => <span key={`${weight}-${index}`} className="w-[5px] rounded-[2px]" style={{ height: `${18 + (weight / max) * 82}%`, background: `rgba(255,154,60,${0.35 + (index / shown.length) * 0.6})` }} />)}
  </span>;
}

/** What is still missing, in words. */
const missing = (profile: ForgeMachineProfile) => [
  !profile.available_weights_kg.length && 'Gewichtsstufen',
  profile.loading_system === 'unknown' && 'Ladeart',
  profile.load_basis === 'unknown' && 'Gewichtsangabe',
].filter(Boolean) as string[];

export default function ForgeMachineProfilesPage() {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo') || '/forge/exercises';
  const goBack = useGoBack(returnTo);
  const [profiles, setProfiles] = useState<ForgeMachineProfile[]>([]);
  const [exercises, setExercises] = useState<ForgeExercise[]>([]);
  const [editing, setEditing] = useState<ForgeMachineProfile | 'new' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getForgeMachineProfiles(), getForgeExercises()])
      .then(([loadedProfiles, loadedExercises]) => { setProfiles(loadedProfiles); setExercises(loadedExercises); })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Geräteprofile konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, []);

  const names = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise.name])), [exercises]);

  const saved = (profile: ForgeMachineProfile) => {
    setProfiles((current) => [...current.filter((item) => item.id !== profile.id), profile].sort((a, b) => a.name.localeCompare(b.name)));
    setEditing(null);
    // Linked exercises may have changed; refresh their profile lists.
    getForgeExercises().then(setExercises).catch(() => undefined);
  };

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;

  return <div className="space-y-4 forge-anim">
    <header className="flex items-center gap-3">
      <button type="button" onClick={goBack} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Zurück" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1"><h1 className="forge-display text-[32px]" style={{ color: TEXT }}>Geräteprofile</h1></div>
      <button type="button" onClick={() => setEditing('new')} className="tap flex h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><Plus size={16} />Neu</button>
    </header>
    <p className="-mt-2 px-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Damit der Coach die echten Gewichtsstufen deiner Maschinen kennt. Ein Profil kann mehreren Übungen gehören, z. B. ein Kabelturm für Rudern, Latzug und Trizepsdrücken.</p>
    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    {profiles.length > 0 && <section className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>{profiles.map((profile, index) => {
      const linked = profile.exercise_ids.map((id) => names.get(id)).filter(Boolean);
      const gaps = missing(profile);
      const kind = [profile.model, loadingLabel(profile.loading_system), loadBasisLabel(profile.load_basis)].filter((part) => part && part !== 'Unbekannt').join(' · ');
      return <button key={profile.id} type="button" onClick={() => setEditing(profile)} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
        <span className="min-w-0 flex-1">
          <span className="forge-display line-clamp-2 text-[22px]" style={{ color: TEXT }}>{profile.name}</span>
          {kind && <span className="mt-0.5 block truncate text-[12px]" style={{ color: DIM }}>{kind}</span>}
          {profile.available_weights_kg.length > 0 && <span className="mt-2 flex items-center gap-3">
            <WeightStack weights={profile.available_weights_kg} />
            <span className="text-[12px] font-medium tabular-nums" style={{ color: HOT }}>{weightSummary(profile.available_weights_kg)}</span>
          </span>}
          <span className="mt-1.5 block text-[12px] leading-snug" style={{ color: linked.length ? 'rgba(242,236,226,0.75)' : FAINT }}>{linked.length ? linked.join(' · ') : 'Noch keiner Übung zugeordnet'}</span>
          {gaps.length > 0 && <span className="mt-1 block text-[11.5px]" style={{ color: UNDER }}>Fehlt noch: {gaps.join(', ')}</span>}
        </span>
        <ChevronRight size={17} className="shrink-0" style={{ color: FAINT }} />
      </button>;
    })}</section>}

    {!profiles.length && <button type="button" onClick={() => setEditing('new')} className="tap w-full rounded-2xl border border-dashed p-7 text-center" style={{ borderColor: 'rgba(255,154,60,0.45)', color: EMBER }}><Plus size={20} className="mx-auto" /><span className="mt-2 block text-[14px] font-medium">Erstes Geräteprofil anlegen</span></button>}

    {editing && <MachineProfileFormSheet
      profile={editing === 'new' ? null : editing}
      exercises={exercises}
      onClose={() => setEditing(null)}
      onSaved={saved}
      onDeleted={(id) => { setProfiles((current) => current.filter((item) => item.id !== id)); setEditing(null); }}
    />}
  </div>;
}
