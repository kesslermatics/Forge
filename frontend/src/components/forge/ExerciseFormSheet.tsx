import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { createForgeExercise, generateForgeExerciseDraft, setRankReading, updateForgeExercise } from '../../api/api';
import type { ForgeEquipment, ForgeExercise, ForgeMachineProfile } from '../../api/api';
import { loadPage } from '../../loading/usePageData';
import { profileList } from '../../loading/pages';
import AiPrompt from '../form/AiPrompt';
import type { AiPhase } from '../form/AiPrompt';
import FormSheet from '../form/FormSheet';
import type { Feedback } from '../form/FormSheet';
import Filled from '../form/Filled';
import { useLast } from '../form/useLast';
import { Group, PickLine, Segment, Tile, TitleInput } from '../form/fields';
import Collapse from '../track/Collapse';
import EquipmentIcon from './EquipmentIcon';
import MachineProfileFormSheet from './MachineProfileFormSheet';
import MuscleGlyph from './MuscleGlyph';
import { EQUIPMENT, equipmentLabel, iconForEquipment, machineCapable, muscleGroupOf, muscleLabel, similarExercises } from './labels';
import { GROUPS, groupLabel, partLabel, partsOf } from './muscles';
import { DIM, EMBER, HOT, TEXT } from './workshop';

/** Groups to pick the primary muscle from, and the ones a secondary muscle can come from. */
const PRIMARY_GROUPS = [...Object.keys(GROUPS), 'Forearms', 'Full Body', 'Other'];
const SECONDARY_GROUPS = [...Object.keys(GROUPS), 'Forearms'];
const MAX_SECONDARY = 3;
const READING_EQUIPMENT = new Set<ForgeEquipment>(['dumbbell', 'cable', 'machine']);

interface Props {
  /** Edit this exercise; omit to create a new one. */
  exercise?: ForgeExercise | null;
  initialName?: string;
  library: ForgeExercise[];
  onSaved: (exercise: ForgeExercise) => void;
  /** Called when the user picks an existing look-alike instead of creating a duplicate. */
  onUseExisting?: (exercise: ForgeExercise) => void;
  onClose: () => void;
}

/** Create or edit an exercise with live duplicate detection and an optional AI draft. */
export default function ExerciseFormSheet({ exercise, initialName = '', library, onSaved, onUseExisting, onClose }: Props) {
  const editing = Boolean(exercise);
  const [name, setName] = useState(exercise?.name ?? initialName);
  const [equipment, setEquipment] = useState<ForgeEquipment>(exercise?.equipment ?? 'machine');
  const [primary, setPrimary] = useState(exercise?.primary_muscle_group ?? '');
  const [secondary, setSecondary] = useState<string[]>(exercise?.secondary_muscle_groups ?? []);
  const primaryGroup = primary ? muscleGroupOf(primary) : '';
  const choosePrimary = (token: string) => { setPrimary(token); setSecondary((current) => current.filter((item) => item !== token)); };
  const [profileIds, setProfileIds] = useState<string[]>(exercise?.machine_profiles.map((profile) => profile.id) ?? []);
  // Ranks: how the weight is entered, for dumbbells, two cable handles and machines with two arms.
  const [reading, setReading] = useState<'single' | 'combined' | null>(exercise?.load_reading ?? null);
  const [profiles, setProfiles] = useState<ForgeMachineProfile[]>([]);
  const [aiText, setAiText] = useState('');
  const [aiPhase, setAiPhase] = useState<AiPhase>('write');
  const [aiError, setAiError] = useState<string | null>(null);
  /** Counts the drafts: with each one the fields fill in anew. */
  const [filled, setFilled] = useState(0);
  const [musclesOpen, setMusclesOpen] = useState(false);
  const [aiDuplicate, setAiDuplicate] = useState<ForgeExercise | null>(null);
  const [profileSheet, setProfileSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const fail = (text: string) => setFeedback({ type: 'error', text });

  useEffect(() => { loadPage(profileList).then(setProfiles).catch(() => undefined); }, []);

  const similar = useMemo(() => similarExercises(name, library, exercise?.id), [name, library, exercise?.id]);
  const duplicates = useMemo(() => {
    const list = aiDuplicate && !similar.some((item) => item.id === aiDuplicate.id) ? [aiDuplicate, ...similar] : similar;
    return list.slice(0, 3);
  }, [aiDuplicate, similar]);

  const shownDuplicates = useLast(duplicates, duplicates.length > 0);

  const draftWithAi = async () => {
    setAiPhase('work'); setAiError(null); setFeedback(null);
    try {
      const { draft } = await generateForgeExerciseDraft(aiText.trim(), []);
      setName(draft.name);
      setEquipment(draft.equipment);
      setPrimary(draft.primary_muscle_group);
      setSecondary(draft.secondary_muscle_groups);
      if (!machineCapable(draft.equipment)) setProfileIds([]);
      setAiDuplicate(library.find((item) => item.id === draft.duplicate_of) ?? null);
      setAiPhase('done');
      setFilled((count) => count + 1);
    } catch (caught: unknown) {
      setAiError(caught instanceof Error ? caught.message : 'Der KI-Entwurf hat nicht geklappt.');
      setAiPhase('write');
    }
  };

  const save = async () => {
    if (!name.trim()) { fail('Gib der Übung einen Namen.'); return; }
    if (!primary) { fail('Wähl den Hauptmuskel.'); return; }
    setSaving(true); setFeedback(null);
    try {
      const payload = {
        name: name.trim(),
        icon: exercise && exercise.equipment === equipment ? exercise.icon : iconForEquipment(equipment),
        equipment,
        primary_muscle_group: primary,
        secondary_muscle_groups: secondary.filter((item) => item !== primary),
        machine_profile_ids: machineCapable(equipment) ? profileIds : [],
      };
      const saved = exercise ? await updateForgeExercise(exercise.id, payload) : await createForgeExercise(payload);
      if (READING_EQUIPMENT.has(equipment) && reading !== (exercise?.load_reading ?? null)) {
        await setRankReading(saved.id, reading);
        saved.load_reading = reading;
      }
      onSaved(saved);
    } catch (caught: unknown) {
      fail(caught instanceof Error ? caught.message : 'Übung konnte nicht gespeichert werden.');
      setSaving(false);
    }
  };

  const parts = partsOf(primaryGroup);
  const shownGroup = useLast(primaryGroup, parts.length > 0);
  const tokenLabel = (token: string) => (partsOf(muscleGroupOf(token)).length && token !== muscleGroupOf(token) ? partLabel(token) : groupLabel(muscleGroupOf(token)));
  const toggleSecondary = (token: string) => setSecondary((current) => (current.includes(token) ? current.filter((item) => item !== token) : [...current, token]));

  return <>
    <FormSheet title={editing ? 'Übung bearbeiten' : 'Neue Übung'} onClose={onClose} onSave={() => void save()} saving={saving} disabled={aiPhase === 'work'} feedback={feedback}
      saveLabel={editing ? 'Speichern' : duplicates.length ? 'Trotzdem neu anlegen' : 'Übung anlegen'} savingLabel={editing ? 'Speichert …' : 'Legt an …'}>
      {!editing && <AiPrompt label="Übung beschreiben" placeholder="Beschreib sie, z. B. brustgestütztes Rudern an der Maschine" action="Ausfüllen lassen" working="Füllt aus …"
        text={aiText} onText={setAiText} phase={aiPhase} onRun={() => void draftWithAi()} error={aiError}
        result={duplicates.length ? 'Ausgefüllt. So eine Übung hast du aber schon.' : 'Ausgefüllt. Schau kurz drüber und leg sie an.'}
        back={{ label: 'Neu', onClick: () => setAiPhase('write') }} />}

      <div className="ai-stage space-y-6" data-working={aiPhase === 'work' || undefined} inert={aiPhase === 'work'}>
        <Filled run={filled}>
          <TitleInput label="Name der Übung" placeholder="Name, z. B. Latzug eng" value={name} onChange={(value) => { setName(value); setAiDuplicate(null); }} />
          <Collapse open={duplicates.length > 0}><div className="pt-3">
            <p className="mb-2 px-1 text-[13px] font-semibold" style={{ color: '#f4c48a' }}>{aiDuplicate ? 'Die gibt es wahrscheinlich schon' : 'Ähnlich in deiner Bibliothek'}</p>
            <div className="form-card">{shownDuplicates.map((item) => <div key={item.id} className="form-line">
              <EquipmentIcon equipment={item.equipment} size={34} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px]" style={{ color: TEXT }}>{item.name}</span><span className="block text-[11.5px]" style={{ color: DIM }}>{muscleLabel(item.primary_muscle_group)} · {equipmentLabel(item.equipment)}</span></span>
              {onUseExisting && <button type="button" onClick={() => onUseExisting(item)} className="tap hit relative h-9 shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold" style={{ color: HOT, background: 'rgba(255,154,60,0.14)' }}>Verwenden</button>}
            </div>)}</div>
          </div></Collapse>
        </Filled>

        <Filled run={filled} order={1}><Group title="Womit" plain>
          <div className="grid grid-cols-2 gap-2">{EQUIPMENT.map((item) => <Tile key={item.value} on={equipment === item.value} label={item.label} icon={<EquipmentIcon equipment={item.value} size={30} active={equipment === item.value} />}
            onClick={() => { setEquipment(item.value); if (!machineCapable(item.value)) setProfileIds([]); }} />)}</div>
        </Group></Filled>

        <Filled run={filled} order={2}><Group title="Hauptmuskel" plain>
          <div className="grid grid-cols-2 gap-2">{PRIMARY_GROUPS.map((group) => <Tile key={group} on={primaryGroup === group} label={groupLabel(group)} icon={<MuscleGlyph primary={group} size={30} />} onClick={() => { if (primaryGroup !== group) choosePrimary(group); }} />)}</div>
          <Collapse open={parts.length > 0}><div className="pt-3">
            <p className="mb-2 px-1 text-[12px]" style={{ color: DIM }}>Welche Partie trifft sie vor allem?</p>
            <div className="grid grid-cols-2 gap-2">{[shownGroup, ...partsOf(shownGroup)].map((token) => <Tile key={token} small on={primary === token} label={token === shownGroup ? 'Ganze Gruppe' : partLabel(token)} onClick={() => choosePrimary(token)} />)}</div>
          </div></Collapse>
        </Group></Filled>

        <Filled run={filled} order={3}><Group title="Mittrainiert" hint={`Nur was bei jeder Wiederholung richtig mitarbeitet, höchstens ${MAX_SECONDARY}. Es zählt als halber Satz.`}>
          <button type="button" onClick={() => setMusclesOpen(!musclesOpen)} aria-expanded={musclesOpen} data-open={musclesOpen || undefined} className="form-line w-full text-left">
            <span className="min-w-0 flex-1 text-[14px]" style={{ color: secondary.length ? HOT : DIM }}>{secondary.length ? secondary.map(tokenLabel).join(', ') : 'Keine'}</span>
            <ChevronDown size={17} className="shrink-0" style={{ color: EMBER, transform: musclesOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)' }} />
          </button>
          <Collapse open={musclesOpen}><div className="space-y-3 px-3 pb-3 pt-1">{SECONDARY_GROUPS.map((group) => {
            const tokens = (partsOf(group).length ? [...partsOf(group), ...(secondary.includes(group) ? [group] : [])] : [group]).filter((token) => token !== primary);
            if (!tokens.length) return null;
            return <div key={group}>
              {partsOf(group).length > 0 && <p className="mb-1.5 px-1 text-[12px]" style={{ color: DIM }}>{groupLabel(group)}</p>}
              <div className="grid grid-cols-2 gap-1.5">{tokens.map((token) => <Tile key={token} small on={secondary.includes(token)} disabled={!secondary.includes(token) && secondary.length >= MAX_SECONDARY}
                label={token === group ? (partsOf(group).length ? 'Ganze Gruppe' : groupLabel(group)) : partLabel(token)} onClick={() => toggleSecondary(token)} />)}</div>
            </div>;
          })}</div></Collapse>
        </Group></Filled>

        <Collapse open={READING_EQUIPMENT.has(equipment)}><Group title="Du trägst das Gewicht ein als" plain hint="Damit dein Rang stimmt.">
          <Segment label="Gewicht eingetragen als" value={reading} onChange={(value) => setReading(reading === value ? null : value)}
            options={[{ value: 'single', label: equipment === 'dumbbell' ? 'Eine Hantel' : 'Eine Seite' }, { value: 'combined', label: 'Beide zusammen' }]} />
        </Group></Collapse>

        <Collapse open={machineCapable(equipment)}><Group title="Geräte" hint="Der Coach kennt dann die echten Gewichtsstufen.">
          {profiles.map((profile) => <PickLine key={profile.id} label={profile.name} on={profileIds.includes(profile.id)} onClick={() => setProfileIds((current) => (current.includes(profile.id) ? current.filter((id) => id !== profile.id) : [...current, profile.id]))} />)}
          <button type="button" onClick={() => setProfileSheet(true)} className="form-line w-full text-left text-[14px] font-medium" style={{ color: EMBER }}><Plus size={17} />Neues Gerät</button>
        </Group></Collapse>
      </div>
    </FormSheet>

    {profileSheet && <MachineProfileFormSheet
      onClose={() => setProfileSheet(false)}
      onSaved={(profile) => { setProfiles((current) => [...current, profile].sort((a, b) => a.name.localeCompare(b.name))); setProfileIds((current) => [...current, profile.id]); setProfileSheet(false); }}
    />}
  </>;
}
