import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { createForgeMachineProfile, deleteForgeMachineProfile, updateForgeMachineProfile } from '../../api/api';
import type { ForgeExercise, ForgeLoadBasis, ForgeLoadingSystem, ForgeMachineProfile } from '../../api/api';
import ConfirmDialog from '../ConfirmDialog';
import FormSheet from '../form/FormSheet';
import type { Feedback } from '../form/FormSheet';
import { useLast } from '../form/useLast';
import { Area, Group, PickLine, Segment, TextLine, Tile, TitleInput } from '../form/fields';
import Collapse from '../track/Collapse';
import WeightStack from './WeightStack';
import { LOAD_BASES, LOADING_SYSTEMS, formatKg, machineCapable, weightSummary } from './labels';
import { DIM, FAINT, HOT, TEXT } from './workshop';

const parseNumber = (raw: string) => {
  const value = Number(raw.trim().replace(/\s*kg$/i, '').replace(',', '.'));
  return Number.isFinite(value) && value > 0 && value <= 1000 ? Math.round(value * 1000) / 1000 : null;
};

/** Every step of a range, or null while it makes no sense yet. */
function rangeSteps(range: { from: string; to: string; step: string }) {
  const from = parseNumber(range.from); const to = parseNumber(range.to); const step = parseNumber(range.step);
  if (from == null || to == null || step == null || to < from) return null;
  const values: number[] = [];
  for (let value = from; value <= to + 1e-9 && values.length < 100; value += step) values.push(Math.round(value * 1000) / 1000);
  return values;
}

const merge = (current: number[], extra: number[]) => [...new Set([...current, ...extra])].sort((a, b) => a - b).slice(0, 100);

interface Props {
  profile?: ForgeMachineProfile | null;
  /** Library exercises; machine/cable ones can be linked right here. Omit to leave links untouched. */
  exercises?: ForgeExercise[];
  initialExerciseIds?: string[];
  onSaved: (profile: ForgeMachineProfile) => void;
  onDeleted?: (profileId: string) => void;
  onClose: () => void;
}

/** Create or edit a machine profile: how it is loaded, its real weight steps, and the exercises done on it. */
export default function MachineProfileFormSheet({ profile, exercises, initialExerciseIds = [], onSaved, onDeleted, onClose }: Props) {
  const [name, setName] = useState(profile?.name ?? '');
  const [model, setModel] = useState(profile?.model ?? '');
  const [notes, setNotes] = useState(profile?.notes ?? '');
  const [loadingSystem, setLoadingSystem] = useState<ForgeLoadingSystem>(profile?.loading_system ?? 'selectorized');
  const [loadBasis, setLoadBasis] = useState<ForgeLoadBasis>(profile?.load_basis ?? 'displayed_total');
  const [weights, setWeights] = useState<number[]>(profile?.available_weights_kg ?? []);
  const [linked, setLinked] = useState<string[]>(profile?.exercise_ids ?? initialExerciseIds);
  const [single, setSingle] = useState('');
  const [range, setRange] = useState({ from: '', to: '', step: '' });
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const fail = (text: string) => setFeedback({ type: 'error', text });
  const linkable = useMemo(() => (exercises ?? []).filter((exercise) => machineCapable(exercise.equipment)), [exercises]);

  const steps = rangeSteps(range);
  const shownSteps = useLast(steps, steps !== null);
  const shownWeights = useLast(weights, weights.length > 0);

  const addSingle = () => {
    const values = single.split(/[;\s]+/).map(parseNumber).filter((value): value is number => value != null);
    if (!values.length) { fail('Gib ein Gewicht größer 0 ein, z. B. 12,5.'); return; }
    setWeights((current) => merge(current, values)); setSingle(''); setFeedback(null);
  };
  const addRange = () => {
    if (!steps) return;
    setWeights((current) => merge(current, steps)); setRange({ from: '', to: '', step: '' }); setFeedback(null);
  };

  const save = async () => {
    if (!name.trim()) { fail('Gib dem Gerät einen Namen.'); return; }
    setSaving(true); setFeedback(null);
    try {
      const payload = {
        name: name.trim(), model: model.trim() || null, notes: notes.trim() || null,
        loading_system: loadingSystem, load_basis: loadBasis, available_weights_kg: weights,
        ...(exercises ? { exercise_ids: linked } : {}),
      };
      onSaved(profile ? await updateForgeMachineProfile(profile.id, payload) : await createForgeMachineProfile(payload));
    } catch (caught: unknown) {
      fail(caught instanceof Error ? caught.message : 'Geräteprofil konnte nicht gespeichert werden.');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!profile) return;
    setSaving(true);
    try { await deleteForgeMachineProfile(profile.id); onDeleted?.(profile.id); }
    catch (caught: unknown) { fail(caught instanceof Error ? caught.message : 'Geräteprofil konnte nicht entfernt werden.'); }
    finally { setSaving(false); setConfirmDelete(false); }
  };

  return <>
    <FormSheet label={profile ? 'Geräteprofil bearbeiten' : 'Neues Geräteprofil'} title={profile ? 'Gerät bearbeiten' : 'Neues Gerät'} onClose={onClose} onSave={() => void save()} saving={saving} feedback={feedback}
      saveLabel={profile ? 'Speichern' : 'Gerät anlegen'} savingLabel={profile ? 'Speichert …' : 'Legt an …'}>
      <div className="space-y-4">
        <TitleInput label="Name des Geräts" placeholder="Name, z. B. Latzug" value={name} onChange={setName} maxLength={100} />
        <div className="form-card"><TextLine label="Modell" value={model} onChange={setModel} maxLength={100} placeholder="z. B. Life Fitness Signature" /></div>
      </div>

      <Group title="So stellst du das Gewicht ein" plain>
        <div className="grid grid-cols-2 gap-2">{LOADING_SYSTEMS.map((item) => <Tile key={item.value} on={item.value === loadingSystem} label={item.label} hint={item.hint} onClick={() => setLoadingSystem(item.value)} />)}</div>
      </Group>

      <Group title="Das angezeigte Gewicht gilt für" plain hint={LOAD_BASES.find((item) => item.value === loadBasis)?.hint}>
        <Segment label="Angezeigtes Gewicht" options={LOAD_BASES} value={loadBasis} onChange={setLoadBasis} />
      </Group>

      <Group title="Gewichtsstufen" hint="Der Coach schlägt nur Gewichte vor, die hier stehen. Ohne Stufen rechnet er in 2,5-kg-Schritten."
        aside={weights.length > 0 && <button type="button" onClick={() => setWeights([])} className="tap hit relative text-[12.5px]" style={{ color: DIM }}>Alle entfernen</button>}>
        <Collapse open={weights.length > 0}><div className="px-3 pb-1 pt-3">
          <div className="mb-3 flex items-center gap-3 px-1"><WeightStack weights={shownWeights} /><span className="text-[13px] font-medium tabular-nums" style={{ color: HOT }}>{weightSummary(shownWeights)}</span></div>
          <div className="grid grid-cols-4 gap-1.5">{shownWeights.map((value) => <button key={value} type="button" onClick={() => setWeights((current) => current.filter((item) => item !== value))} aria-label={`${formatKg(value)} kg entfernen`}
            className="tap hit smart-value relative flex h-10 items-center justify-between rounded-xl pl-2.5 pr-2 text-[14px] font-medium tabular-nums" style={{ color: TEXT, background: 'rgba(255,154,60,0.09)' }}>{formatKg(value)}<X size={12} style={{ color: FAINT }} /></button>)}</div>
        </div></Collapse>
        <div className="flex items-stretch gap-2 px-3 pt-3">
          {(['from', 'to', 'step'] as const).map((key) => <label key={key} className="min-w-0 flex-1 rounded-xl px-2 pb-1.5 pt-1.5 text-center" style={{ background: 'rgba(255,247,235,0.045)' }}>
            <span className="block text-[11px]" style={{ color: DIM }}>{key === 'from' ? 'von' : key === 'to' ? 'bis' : 'in Schritten'}</span>
            <input value={range[key]} onChange={(event) => setRange({ ...range, [key]: event.target.value })} inputMode="decimal" autoComplete="off" placeholder={key === 'from' ? '5' : key === 'to' ? '100' : '7,5'}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addRange(); } }}
              className="forge-number w-full bg-transparent text-center text-[18px] outline-none placeholder:text-[rgba(242,236,226,0.24)]" style={{ color: TEXT }} />
          </label>)}
        </div>
        <Collapse open={steps !== null}><div className="px-3 pt-2"><button type="button" onClick={addRange} className="tap h-11 w-full rounded-xl text-[13.5px] font-semibold tabular-nums" style={{ color: HOT, background: 'rgba(255,154,60,0.14)' }}>{shownSteps?.length} {shownSteps?.length === 1 ? 'Stufe' : 'Stufen'} hinzufügen</button></div></Collapse>
        <div className="form-line mt-2">
          <input value={single} onChange={(event) => setSingle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSingle(); } }} inputMode="decimal" autoComplete="off" placeholder="Einzelne Stufe, z. B. 12,5" aria-label="Einzelne Stufe" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[rgba(242,236,226,0.28)]" style={{ color: TEXT }} />
          <button type="button" onClick={addSingle} aria-label="Stufe hinzufügen" className="tap hit relative -mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: HOT, background: 'rgba(255,154,60,0.14)', opacity: single.trim() ? 1 : 0.45, transition: 'opacity 0.18s ease-out' }}><Plus size={18} /></button>
        </div>
      </Group>

      {exercises && <Group title="Genutzt bei">
        {linkable.length ? linkable.map((exercise) => <PickLine key={exercise.id} label={exercise.name} on={linked.includes(exercise.id)} onClick={() => setLinked((current) => (current.includes(exercise.id) ? current.filter((id) => id !== exercise.id) : [...current, exercise.id]))} />)
          : <p className="px-4 py-4 text-[12.5px]" style={{ color: DIM }}>Noch keine Maschinen- oder Kabelzug-Übungen in deiner Bibliothek.</p>}
      </Group>}

      <Group title="Notizen" plain><Area label="Notizen" value={notes} onChange={setNotes} maxLength={500} placeholder="Sitzposition, Polster, Besonderheiten" /></Group>

      {profile && onDeleted && <button type="button" onClick={() => setConfirmDelete(true)} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-medium" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.07)' }}><Trash2 size={16} />Gerät entfernen</button>}
    </FormSheet>
    <ConfirmDialog open={confirmDelete} busy={saving} destructive title="Gerät entfernen?" description={profile ? `„${profile.name}“ wird von Übungen und Trainingstagen gelöst. Vergangene Trainings behalten ihre Daten.` : ''} confirmLabel="Entfernen" onCancel={() => setConfirmDelete(false)} onConfirm={() => void remove()} />
  </>;
}
