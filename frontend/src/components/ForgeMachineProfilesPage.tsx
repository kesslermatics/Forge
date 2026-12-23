import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import type { ForgeMachineProfile } from '../api/api';
import PageLoad from '../loading/PageLoad';
import { machinesPage } from '../loading/pages';
import type { MachinesData } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import { useGoBack } from './navigation';
import PageHead from './forge/PageHead';
import MachineProfileFormSheet from './forge/MachineProfileFormSheet';
import WeightStack from './forge/WeightStack';
import { profileKind, weightSummary } from './forge/labels';

import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT, UNDER } from './forge/workshop';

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
  const page = usePageData(machinesPage);
  const [editing, setEditing] = useState<ForgeMachineProfile | 'new' | null>(null);

  const saved = (profile: ForgeMachineProfile) => {
    page.update((current) => ({ ...current, profiles: [...current.profiles.filter((item) => item.id !== profile.id), profile].sort((a, b) => a.name.localeCompare(b.name)) }));
    setEditing(null);
    // Linked exercises may have changed with it.
    void page.reload();
  };

  return <div className="space-y-4">
    <PageHead title="Geräteprofile" onBack={goBack}>
      <button type="button" onClick={() => setEditing('new')} disabled={!page.data} className="tap flex h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><Plus size={16} />Neu</button>
    </PageHead>
    <p className="-mt-2 px-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Damit der Coach die echten Gewichtsstufen deiner Maschinen kennt. Ein Profil kann mehreren Übungen gehören, z. B. ein Kabelturm für Rudern, Latzug und Trizepsdrücken.</p>
    <PageLoad id="machines" data={page.data} error={page.error} onRetry={page.retry} cards={[116, 116, 116]} className="space-y-4">
      {(data) => <Machines data={data} onEdit={setEditing} />}
    </PageLoad>

    {editing && page.data && <MachineProfileFormSheet
      profile={editing === 'new' ? null : editing}
      exercises={page.data.exercises}
      onClose={() => setEditing(null)}
      onSaved={saved}
      onDeleted={(id) => { page.update((current) => ({ ...current, profiles: current.profiles.filter((item) => item.id !== id) })); setEditing(null); }}
    />}
  </div>;
}

function Machines({ data: { profiles, exercises }, onEdit }: { data: MachinesData; onEdit: (profile: ForgeMachineProfile | 'new') => void }) {
  const names = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise.name])), [exercises]);
  return <>
    {profiles.length > 0 && <section className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>{profiles.map((profile, index) => {
      const linked = profile.exercise_ids.map((id) => names.get(id)).filter(Boolean);
      const gaps = missing(profile);
      const kind = profileKind(profile);
      return <button key={profile.id} type="button" onClick={() => onEdit(profile)} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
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

    {!profiles.length && <button type="button" onClick={() => onEdit('new')} className="tap w-full rounded-2xl border border-dashed p-7 text-center" style={{ borderColor: 'rgba(255,154,60,0.45)', color: EMBER }}><Plus size={20} className="mx-auto" /><span className="mt-2 block text-[14px] font-medium">Erstes Geräteprofil anlegen</span></button>}
  </>;
}
