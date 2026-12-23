import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarDays, ChevronDown, Copy, Dumbbell, GripVertical, History, ImagePlus, MoreHorizontal, Play, Plus,
  Replace, Sparkles, Trash2, Trophy, X,
} from 'lucide-react';
import { createForgePlan, deleteForgePlan, generateForgePlanEditDraft, startForgeSession, updateForgePlan } from '../api/api';
import type { ForgeBestSet, ForgeExercise, ForgePlan, ForgePlanInput, ForgePlanType } from '../api/api';
import PageLoad from '../loading/PageLoad';
import { trainingDayPage, warm } from '../loading/pages';
import type { TrainingDayData } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import type { PageData } from '../loading/usePageData';
import ConfirmDialog from './ConfirmDialog';
import ForgeToast from './ForgeToast';
import ForgePlanImageCard from './ForgePlanImageCard';
import ForgeSheet from './ForgeSheet';
import ForgePlanImagePreview from './ForgePlanImagePreview';
import AiPrompt from './form/AiPrompt';
import type { AiPhase } from './form/AiPrompt';
import { Segment } from './form/fields';
import MuscleGlyph from './forge/MuscleGlyph';
import MuscleBars from './forge/MuscleBars';
import { FORGE_BUTTON } from './forgeSession/shared';
import ExercisePickerSheet from './forge/ExercisePickerSheet';
import SortableList from './forge/SortableList';
import Stepper from './forge/Stepper';
import SwipeToDelete from './forge/SwipeToDelete';
import { requestLeave, setLeaveGuard } from './forge/leaveGuard';
import Collapse from './track/Collapse';
import SwapLabel from './track/SwapLabel';
import { useRowGlide } from './track/glide';
import { haptic, useGoBack } from './navigation';
import { reducedMotion } from './exitGhost';
import { equipmentLabel, estimateMinutes, machineCapable, relativeDays } from './forge/labels';

// Workshop colours of the training area: ember accents instead of sand.
/** How long a removed exercise can be brought back. */
const REMOVED_MS = 5000;
const SAND = '#ffb35c'; const TEXT = '#f2ece0'; const DIM = 'rgba(242,236,226,0.5)'; const BORDER = 'rgba(255,154,60,0.15)';
const HOT = '#ffd38f';

const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: value % 1 ? 2 : 0 });
const setLabel = (best: ForgeBestSet) => (best.weight_kg ? `${kg(best.weight_kg)} × ${best.reps}` : `${best.reps} Wdh.`);
const MAX_SETS = 12;
const STORAGE_PREFIX = 'forge-day-draft:';
/** Exercises the AI takes out fold away before the rest rearranges. */
const LEAVE_MS = 260;
/** Between two exercises that are new or changed. */
const STAGGER_MS = 80;

interface DraftExercise { key: string; exercise_id: string; machine_profile_id: string | null; notes: string; warmups: number; workings: number }
interface Draft { name: string; description: string; plan_type: ForgePlanType; duration: number | null; exercises: DraftExercise[] }

const newKey = () => `k-${crypto.randomUUID()}`;
const emptyDraft = (): Draft => ({ name: '', description: '', plan_type: 'workout', duration: null, exercises: [] });

const fromPlan = (plan: ForgePlan): Draft => ({
  name: plan.name,
  description: plan.description ?? '',
  plan_type: plan.plan_type,
  duration: plan.default_duration_minutes,
  exercises: plan.exercises.map((entry) => ({
    key: entry.id,
    exercise_id: entry.exercise.id,
    machine_profile_id: entry.machine_profile?.id ?? null,
    notes: entry.notes ?? '',
    warmups: entry.sets.filter((set) => set.set_type === 'warmup').length,
    workings: Math.max(1, entry.sets.filter((set) => set.set_type === 'working').length),
  })),
});

/** Plans store structure only: warm-ups first, then working sets, never weights or reps. */
const toInput = (draft: Draft, position: number): ForgePlanInput => ({
  name: draft.name.trim(),
  description: draft.description.trim() || null,
  plan_type: draft.plan_type,
  default_duration_minutes: draft.plan_type === 'course' ? draft.duration : null,
  position,
  exercises: draft.plan_type === 'course' ? [] : draft.exercises.map((entry) => ({
    exercise_id: entry.exercise_id,
    machine_profile_id: entry.machine_profile_id,
    notes: entry.notes.trim() || null,
    sets: [
      ...Array.from({ length: entry.warmups }, () => ({ set_type: 'warmup' as const })),
      ...Array.from({ length: entry.workings }, () => ({ set_type: 'working' as const })),
    ].map((set) => ({ ...set, previous_weight_kg: null, previous_reps: null, current_weight_kg: null, current_reps: null, coach_suggested_weight_kg: null, coach_suggested_reps: null, note: null })),
  })),
});

const comparable = (draft: Draft) => JSON.stringify({
  name: draft.name.trim(), description: draft.description.trim(), plan_type: draft.plan_type, duration: draft.plan_type === 'course' ? draft.duration : null,
  exercises: draft.exercises.map((entry) => [entry.exercise_id, entry.machine_profile_id, entry.notes.trim(), entry.warmups, entry.workings]),
});

/** What the page starts from: the saved day, or a draft that survived the Android back gesture or a reload. */
function startingDraft(plan: ForgePlan | null, exercises: ForgeExercise[], storageKey: string) {
  const saved = plan ? fromPlan(plan) : emptyDraft();
  try {
    const stored = sessionStorage.getItem(storageKey);
    const parsed = stored ? JSON.parse(stored) as Draft : null;
    const ids = new Set(exercises.map((item) => item.id));
    if (parsed && comparable(parsed) !== comparable(saved) && parsed.exercises.every((entry) => ids.has(entry.exercise_id))) return { baseline: saved, draft: parsed, restored: true };
  } catch { /* unreadable: start from the saved day */ }
  sessionStorage.removeItem(storageKey);
  return { baseline: saved, draft: saved, restored: false };
}

export default function ForgeTrainingDayPage() {
  const { planId: rawPlanId } = useParams<{ planId: string }>();
  const planId = rawPlanId && rawPlanId !== 'new' ? rawPlanId : null;
  const page = usePageData(trainingDayPage);
  const goBack = useGoBack('/forge');
  return <div className="relative -mt-6">
    <button type="button" onClick={() => requestLeave(goBack)} className="tap absolute left-0 top-6 z-10 flex h-11 w-11 items-center justify-center rounded-full" style={{ color: SAND, background: 'rgba(22,19,15,0.55)', backdropFilter: 'blur(6px)' }} aria-label="Zurück"><ArrowLeft size={19} /></button>
    <PageLoad id={planId ? 'training-day' : 'training-day-new'} data={page.data} error={page.error} onRetry={page.retry} cards={[210, 150, 24, 72, 72, 72, 72, 72]}>
      {(data) => <TrainingDay key={planId ?? 'new'} planId={planId} data={data} page={page} />}
    </PageLoad>
  </div>;
}

function TrainingDay({ planId, data, page }: { planId: string | null; data: TrainingDayData; page: PageData<TrainingDayData> }) {
  const navigate = useNavigate();
  const storageKey = `${STORAGE_PREFIX}${planId ?? 'new'}`;
  const { exercises: library, overview } = data;
  const plan = planId ? data.plans.find((item) => item.id === planId) ?? null : null;
  const planCount = data.plans.length;
  const programId = (data.programs.find((item) => item.is_active) ?? data.programs[0])?.id ?? null;

  const [start0] = useState(() => startingDraft(plan, library, storageKey));
  const [baseline, setBaseline] = useState<Draft>(start0.baseline);
  const [draft, setDraft] = useState<Draft>(start0.draft);
  const [restored, setRestored] = useState(start0.restored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'replace'; key: string } | null>(null);
  const [removed, setRemoved] = useState<{ entry: DraftExercise; index: number } | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiPhase, setAiPhase] = useState<AiPhase>('write');
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{ summary: string; previous: Draft } | null>(null);
  /** Exercises on their way out, and the ones that have just come in or changed (with their turn to light up). */
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [marks, setMarks] = useState<ReadonlyMap<string, { kind: 'new' | 'changed'; late: number }>>(new Map());
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'course' | null>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const removedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const aiPlace = useRef<HTMLDivElement>(null);
  const keepRows = useRowGlide(stage);

  const dirty = useMemo(() => comparable(draft) !== comparable(baseline), [draft, baseline]);
  const byId = useMemo(() => new Map(library.map((exercise) => [exercise.id, exercise])), [library]);
  const updatePlan = (saved: ForgePlan) => page.update((current) => ({ ...current, plans: current.plans.map((item) => (item.id === saved.id ? saved : item)) }));
  const addToLibrary = (exercise: ForgeExercise) => page.update((current) => ({ ...current, exercises: [...current.exercises, exercise] }));

  useEffect(() => {
    if (dirty) sessionStorage.setItem(storageKey, JSON.stringify(draft));
    else sessionStorage.removeItem(storageKey);
  }, [dirty, draft, storageKey]);

  useEffect(() => {
    if (!dirty) return;
    setLeaveGuard((proceed) => setPendingLeave(() => proceed));
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { setLeaveGuard(null); window.removeEventListener('beforeunload', beforeUnload); };
  }, [dirty]);

  const update = useCallback((patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch })), []);
  const updateExercise = (key: string, patch: Partial<DraftExercise>) => setDraft((current) => ({ ...current, exercises: current.exercises.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)) }));

  const removeExercise = (key: string) => {
    const index = draft.exercises.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    keepRows();
    setRemoved({ entry: draft.exercises[index], index });
    setDraft((current) => ({ ...current, exercises: current.exercises.filter((entry) => entry.key !== key) }));
    if (expanded === key) setExpanded(null);
    if (removedTimer.current) clearTimeout(removedTimer.current);
    removedTimer.current = setTimeout(() => setRemoved(null), REMOVED_MS);
  };

  const undoRemove = () => {
    if (!removed) return;
    keepRows();
    setDraft((current) => {
      const exercises = [...current.exercises];
      exercises.splice(Math.min(removed.index, exercises.length), 0, removed.entry);
      return { ...current, exercises };
    });
    setRemoved(null);
  };

  const reorder = (from: number, to: number) => setDraft((current) => {
    const exercises = [...current.exercises];
    const [moved] = exercises.splice(from, 1);
    exercises.splice(to, 0, moved);
    return { ...current, exercises };
  });

  const addExercises = (picked: ForgeExercise[]) => {
    setDraft((current) => ({ ...current, exercises: [...current.exercises, ...picked.map((exercise) => ({ key: newKey(), exercise_id: exercise.id, machine_profile_id: null, notes: '', warmups: 0, workings: 3 }))] }));
    setPicker(null);
  };

  const replaceExercise = (key: string, exercise: ForgeExercise) => {
    updateExercise(key, { exercise_id: exercise.id, machine_profile_id: null });
    setPicker(null);
  };

  const setPlanType = (type: ForgePlanType) => {
    if (type === draft.plan_type) return;
    if (type === 'course' && draft.exercises.length) { setConfirm('course'); return; }
    update({ plan_type: type, duration: type === 'course' ? draft.duration ?? 60 : null });
  };

  const save = async () => {
    if (!draft.name.trim()) { setError('Gib dem Trainingstag einen Namen.'); return; }
    if (draft.plan_type === 'course' && !draft.duration) { setError('Gib die Kursdauer an.'); return; }
    if (draft.plan_type === 'workout' && !draft.exercises.length) { setError('Füg mindestens eine Übung hinzu.'); return; }
    setSaving(true); setError(null);
    try {
      const input = toInput(draft, plan?.position ?? planCount);
      const saved = plan ? await updateForgePlan(plan.id, input) : await createForgePlan(input);
      const fresh = fromPlan(saved);
      sessionStorage.removeItem(storageKey);
      setBaseline(fresh); setDraft(fresh); setRestored(false); closeAi();
      if (plan) updatePlan(saved); else page.update((current) => ({ ...current, plans: [...current.plans, saved] }));
      warm('/forge');
      try { navigator.vibrate?.(12); } catch { /* unsupported */ }
      if (!plan) navigate(`/forge/days/${saved.id}`, { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Trainingstag konnte nicht gespeichert werden.');
    } finally { setSaving(false); }
  };

  const start = async () => {
    if (!plan || starting) return;
    setStarting(true); setError(null);
    try {
      const session = await startForgeSession(plan.id, programId);
      navigate(`/forge/session/${session.id}?prepare=1`);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gestartet werden.');
      setStarting(false);
    }
  };

  const closeAi = () => { setAiOpen(false); setAiPhase('write'); setAiResult(null); setAiError(null); };
  const discard = () => { keepRows(); setDraft(baseline); setMarks(new Map()); setRestored(false); closeAi(); setError(null); };

  const openAi = () => {
    if (aiOpen) { closeAi(); return; }
    setExpanded(null); setAiOpen(true);
    // The field and the exercises it is about to change belong on the screen together.
    window.setTimeout(() => aiPlace.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }), 60);
  };

  /** The answer arrives in the list itself: what goes folds away, the rest glides, what is new or different lights up. */
  const reworkWithAi = async () => {
    setAiPhase('work'); setAiError(null); setMarks(new Map());
    try {
      const { draft: result } = await generateForgePlanEditDraft({
        instructions: aiText.trim(),
        name: draft.name,
        description: draft.description || null,
        exercises: draft.exercises.map((entry) => ({ exercise_id: entry.exercise_id, machine_profile_id: entry.machine_profile_id, warmup_sets: entry.warmups, working_sets: entry.workings, notes: entry.notes || null })),
      });
      const before = new Map(draft.exercises.map((entry) => [entry.exercise_id, entry]));
      const next = result.exercises.filter((entry) => byId.has(entry.exercise_id)).map((entry): DraftExercise => ({
        key: before.get(entry.exercise_id)?.key ?? newKey(),
        exercise_id: entry.exercise_id,
        machine_profile_id: entry.machine_profile_id,
        notes: entry.notes ?? '',
        warmups: entry.warmup_sets,
        workings: entry.working_sets,
      }));
      const kept = new Set(next.map((entry) => entry.key));
      const gone = draft.exercises.filter((entry) => !kept.has(entry.key)).map((entry) => entry.key);
      if (gone.length && !reducedMotion()) {
        setLeaving(new Set(gone));
        await new Promise((resolve) => { window.setTimeout(resolve, LEAVE_MS); });
      }
      const lit = new Map<string, { kind: 'new' | 'changed'; late: number }>();
      next.forEach((entry) => {
        const old = before.get(entry.exercise_id);
        const changed = old && (old.warmups !== entry.warmups || old.workings !== entry.workings || old.machine_profile_id !== entry.machine_profile_id || old.notes.trim() !== entry.notes.trim());
        if (!old || changed) lit.set(entry.key, { kind: old ? 'changed' : 'new', late: 160 + lit.size * STAGGER_MS });
      });
      keepRows();
      setLeaving(new Set());
      setMarks(lit);
      setDraft({ ...draft, name: result.name || draft.name, description: result.description ?? '', exercises: next });
      setAiResult({ summary: result.summary, previous: draft });
      setAiPhase('done');
      setAiText('');
      haptic('success');
    } catch (caught: unknown) {
      setAiError(caught instanceof Error ? caught.message : 'Die KI konnte den Plan gerade nicht umbauen.');
      setAiPhase('write');
    }
  };

  const duplicate = async () => {
    setMenuOpen(false); setSaving(true); setError(null);
    try {
      const copy = await createForgePlan(toInput({ ...draft, name: `${draft.name} (Kopie)`.slice(0, 255) }, planCount));
      navigate(`/forge/days/${copy.id}`);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Trainingstag konnte nicht dupliziert werden.');
    } finally { setSaving(false); }
  };

  const remove = async () => {
    if (!plan) return;
    setSaving(true);
    try {
      await deleteForgePlan(plan.id);
      sessionStorage.removeItem(storageKey);
      setLeaveGuard(null);
      navigate('/forge', { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Trainingstag konnte nicht gelöscht werden.');
      setSaving(false); setConfirm(null);
    }
  };

  if (planId && !plan) return <p className="pt-24 text-center text-[13.5px]" style={{ color: DIM }}>Diesen Trainingstag gibt es nicht mehr.</p>;

  const entries = draft.exercises.filter((entry) => byId.has(entry.exercise_id));
  const totalWarmups = entries.reduce((sum, entry) => sum + entry.warmups, 0);
  const totalWorkings = entries.reduce((sum, entry) => sum + entry.workings, 0);
  const minutes = estimateMinutes(entries.map((entry) => ({ warmups: entry.warmups, workings: entry.workings })));
  const muscleEntries = entries.map((entry) => {
    const exercise = byId.get(entry.exercise_id)!;
    return { primary: exercise.primary_muscle_group, secondary: exercise.secondary_muscle_groups, sets: entry.workings };
  });
  const dayStats = plan ? overview?.days[plan.id] : undefined;
  const lastTrained = relativeDays(dayStats?.last_date ? `${dayStats.last_date}T12:00:00` : null);
  const replacing = picker?.mode === 'replace' ? draft.exercises.find((entry) => entry.key === picker.key) : null;

  return <div className="space-y-5 pb-28">
    {/* Hero: the day's image as a banner (or an ember glow), name and description on top of it. */}
    <section className="relative -mx-4 overflow-hidden px-4 pb-4 pt-6" style={{ background: plan?.has_image ? undefined : 'radial-gradient(120% 90% at 85% 0%, rgba(255,122,26,0.22), transparent 60%)' }}>
      {plan?.has_image && <>
        {/* A blurred, darkened copy fills the background; the image itself is shown whole on the right. */}
        <ForgePlanImagePreview plan={plan} fit="cover" className="absolute inset-0 h-full w-full scale-110 opacity-60 blur-2xl" />
        <span aria-hidden="true" className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(22,19,15,0.45) 0%, rgba(22,19,15,0.7) 55%, #16130f 100%)' }} />
      </>}
      <div className="relative">
        <header className="flex h-11 items-center gap-3 pl-14">
          <p className="min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: SAND }}>{plan ? (draft.plan_type === 'course' ? 'Kurs' : 'Trainingstag') : 'Neuer Trainingstag'}</p>
          {plan && <button type="button" onClick={() => setMenuOpen(true)} className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: TEXT, background: 'rgba(22,19,15,0.55)', backdropFilter: 'blur(6px)' }} aria-label="Weitere Aktionen"><MoreHorizontal size={20} /></button>}
        </header>
        {/* The image shown whole and centred, like a card on display. */}
        {plan?.has_image && <ForgePlanImagePreview plan={plan} fit="natural" className="mx-auto mt-3 flex h-[180px] max-w-[80%] justify-center" imageClassName="rounded-xl shadow-[0_16px_34px_-10px_rgba(0,0,0,0.9),0_0_40px_-12px_rgba(255,140,40,0.45)]" />}
        <div className={plan?.has_image ? 'pt-4' : 'pt-5'}>
          <input value={draft.name} onChange={(event) => update({ name: event.target.value })} maxLength={255} placeholder="Name, z. B. Push A" aria-label="Name des Trainingstags" className="forge-display w-full bg-transparent text-[40px] outline-none placeholder:text-[rgba(242,236,226,0.25)]" style={{ color: TEXT }} />
          <textarea value={draft.description} onChange={(event) => update({ description: event.target.value })} maxLength={500} rows={2} placeholder="Fokus oder kurze Beschreibung (optional)" aria-label="Beschreibung" className="mt-1 w-full resize-none bg-transparent text-[14px] pointer-coarse:text-[16px] leading-relaxed outline-none placeholder:text-[rgba(242,236,226,0.3)]" style={{ color: 'rgba(242,236,226,0.8)' }} />
        </div>
        {plan && draft.plan_type === 'workout' && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] tabular-nums" style={{ color: DIM }}>
          <span><span className="font-semibold" style={{ color: TEXT }}>{entries.length}</span> Übungen</span>
          <span><span className="font-semibold" style={{ color: TEXT }}>{totalWorkings}</span> Sätze{totalWarmups ? ` + ${totalWarmups} W` : ''}</span>
          <span>ca. <span className="font-semibold" style={{ color: TEXT }}>{minutes}</span> Min.</span>
          {lastTrained && <span>zuletzt {lastTrained}</span>}
          {(dayStats?.records_28d ?? 0) > 0 && <span className="flex items-center gap-1 font-semibold" style={{ color: SAND }}><Trophy size={12} />{dayStats!.records_28d} in 4 Wochen</span>}
        </p>}
      </div>
    </section>

    {/* The type is chosen once when creating; afterwards it lives in the menu. */}
    {!plan && <Segment label="Art des Trainingstags" value={draft.plan_type} onChange={setPlanType} options={[{ value: 'workout', label: 'Workout' }, { value: 'course', label: 'Kurs' }]} />}

    {restored && dirty && <div className="forge-msg-in flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: 'rgba(255,154,60,0.08)', border: `1px solid ${BORDER}` }}>
      <p className="flex-1 text-[12.5px]" style={{ color: TEXT }}>Ungespeicherte Änderungen wiederhergestellt.</p>
      <button type="button" onClick={discard} className="tap h-9 rounded-lg px-3 text-[12px] relative hit" style={{ color: DIM }}>Verwerfen</button>
    </div>}

    {draft.plan_type === 'course' ? <section className="card-forge space-y-3 p-4">
      <p className="text-[13px]" style={{ color: DIM }}>Ein Kurs wird auf Home mit einem Tipp als erledigt markiert, ohne Sätze.</p>
      <Stepper label="Dauer in Minuten" value={draft.duration ?? 60} min={5} max={720} onChange={(value) => update({ duration: value })} suffix="min" />
      <div className="flex gap-1.5">{[30, 45, 60, 90].map((value) => <button key={value} type="button" onClick={() => update({ duration: value })} className="tap h-9 flex-1 rounded-full text-[12.5px] relative hit" style={{ color: draft.duration === value ? '#16130f' : TEXT, background: draft.duration === value ? SAND : 'rgba(255,247,235,0.05)' }}>{value} min</button>)}</div>
    </section> : <>
      <section className="space-y-2.5">
        {muscleEntries.length > 0 && <div className="rounded-2xl p-3.5" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${BORDER}` }}>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: SAND }}>Sätze pro Muskel</p>
          <MuscleBars entries={muscleEntries} />
        </div>}
        <div ref={aiPlace} className="scroll-mt-3">
          <div className="flex h-10 items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold" style={{ color: TEXT }}>Übungen</h2>
            {(aiOpen || entries.length > 0) && <button type="button" onClick={openAi} disabled={aiPhase === 'work'} aria-expanded={aiOpen} className="tap hit relative flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold" style={{ color: HOT, background: aiOpen ? 'transparent' : 'rgba(255,154,60,0.12)', transition: 'background-color 0.2s ease-out' }}>
              <SwapLabel id={aiOpen ? 'close' : 'open'} text={aiOpen ? 'Fertig' : 'Mit KI umbauen'} icon={aiOpen ? undefined : <Sparkles size={14} />} />
            </button>}
          </div>
          <Collapse open={aiOpen}><div className="pb-1 pt-1.5"><AiPrompt focus={aiOpen} label="Was soll sich ändern?" placeholder="Was soll sich ändern? z. B. Bankdrücken durch die Brustpresse ersetzen" action="Umbauen" working="Baut um …" text={aiText} onText={setAiText}
            phase={aiPhase} onRun={() => void reworkWithAi()} error={aiError} result={aiResult?.summary}
            back={aiResult ? { label: 'Zurück', onClick: () => { keepRows(); setMarks(new Map()); setDraft(aiResult.previous); setAiResult(null); setAiPhase('write'); } } : undefined} /></div></Collapse>
        </div>

        <div ref={stage} className="ai-stage" data-working={aiPhase === 'work' || undefined} inert={aiPhase === 'work'}><SortableList
          className="space-y-2"
          items={entries}
          getKey={(entry) => entry.key}
          onReorder={(from, to) => {
            // Indexes refer to the visible entries; map back to the draft order.
            const keys = entries.map((entry) => entry.key);
            reorder(draft.exercises.findIndex((entry) => entry.key === keys[from]), draft.exercises.findIndex((entry) => entry.key === keys[to]));
          }}
          renderItem={(entry, index, { dragging }) => {
            const exercise = byId.get(entry.exercise_id)!;
            const open = expanded === entry.key && !dragging;
            const mark = marks.get(entry.key);
            const profiles = exercise.machine_profiles.length ? exercise.machine_profiles : exercise.available_machine_profiles;
            const profile = profiles.find((item) => item.id === entry.machine_profile_id) ?? null;
            const bests = overview?.exercises[exercise.id];
            return <div className={leaving.has(entry.key) ? 'ai-leave' : undefined}><div key={mark?.kind ?? 'plain'} className={mark ? `ai-${mark.kind}` : undefined} style={mark ? { '--late': `${mark.late}ms` } as CSSProperties : undefined}><SwipeToDelete onDelete={() => removeExercise(entry.key)} disabled={dragging || open}>
              <article className="overflow-hidden rounded-2xl" style={{ background: '#211c15', border: `1px solid ${open ? `${SAND}44` : BORDER}`, transition: 'border-color 0.2s ease-out' }}>
                <button type="button" onClick={() => setExpanded(open ? null : entry.key)} aria-expanded={open} className="flex w-full items-center gap-3 p-3 text-left">
                  <GripVertical size={16} className="shrink-0" style={{ color: 'rgba(242,236,226,0.25)' }} aria-hidden="true" />
                  <span className="w-5 shrink-0 text-center text-[12px] font-semibold tabular-nums" style={{ color: SAND }}>{index + 1}</span>
                  <MuscleGlyph primary={exercise.primary_muscle_group} secondary={exercise.secondary_muscle_groups} size={42} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[14.5px] font-medium leading-snug" style={{ color: TEXT }}>{exercise.name}</span>
                    <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: DIM }}>{entry.warmups ? `${entry.warmups} W + ` : ''}{entry.workings} {entry.workings === 1 ? 'Satz' : 'Sätze'} · {profile ? profile.name : equipmentLabel(exercise.equipment)}</span>
                    {bests?.last && <span className="mt-0.5 block truncate text-[11.5px] tabular-nums" style={{ color: DIM }}>
                      zuletzt {setLabel(bests.last)}{bests.record && <> · <span style={{ color: SAND }}>Rekord {setLabel(bests.record)}</span></>}
                    </span>}
                  </span>
                  <ChevronDown size={17} className="shrink-0" style={{ color: DIM, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)' }} />
                </button>
                <Collapse open={open}><div data-nodrag className="space-y-4 border-t px-4 pb-4 pt-3" style={{ borderColor: 'rgba(255,247,235,0.06)' }}>
                  <div className="space-y-2">
                    <Stepper label="Aufwärmsätze" value={entry.warmups} min={0} max={Math.min(6, MAX_SETS - entry.workings)} onChange={(value) => updateExercise(entry.key, { warmups: value })} />
                    <Stepper label="Arbeitssätze" value={entry.workings} min={1} max={MAX_SETS - entry.warmups} onChange={(value) => updateExercise(entry.key, { workings: value })} />
                  </div>
                  {machineCapable(exercise.equipment) && profiles.length > 0 && <div>
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wider" style={{ color: DIM }}>Gerät</p>
                    <div className="overflow-hidden rounded-xl" role="radiogroup" aria-label="Gerät" style={{ border: `1px solid ${BORDER}` }}>
                      {[{ id: null, name: 'In der Session wählen' }, ...profiles].map((item, position) => {
                        const selected = entry.machine_profile_id === item.id;
                        return <button key={item.id ?? 'none'} type="button" role="radio" aria-checked={selected} onClick={() => updateExercise(entry.key, { machine_profile_id: item.id })}
                          className="tap flex min-h-11 w-full items-center gap-3 px-3.5 text-left text-[13px]" style={{ color: selected ? HOT : TEXT, background: selected ? 'rgba(255,154,60,0.08)' : 'transparent', borderTop: position ? `1px solid ${BORDER}` : 'none' }}>
                          <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ border: `1.5px solid ${selected ? SAND : 'rgba(242,236,226,0.3)'}` }}>{selected && <span className="h-2 w-2 rounded-full" style={{ background: SAND }} />}</span>
                          {item.name}
                        </button>;
                      })}
                    </div>
                  </div>}
                  <label className="block"><span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider" style={{ color: DIM }}>Notiz (optional)</span><textarea value={entry.notes} onChange={(event) => updateExercise(entry.key, { notes: event.target.value })} maxLength={500} rows={2} className="input-forge w-full resize-none text-[13.5px]" placeholder="z. B. Sitz auf Stufe 4, enger Griff" /></label>
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => setPicker({ mode: 'replace', key: entry.key })} className="tap flex h-11 items-center justify-center gap-1.5 rounded-xl text-[12.5px]" style={{ color: TEXT, background: 'rgba(255,247,235,0.05)' }}><Replace size={15} />Ersetzen</button>
                    <button type="button" onClick={() => requestLeave(() => navigate(`/forge/exercises/${exercise.id}/history`))} className="tap flex h-11 items-center justify-center gap-1.5 rounded-xl text-[12.5px]" style={{ color: TEXT, background: 'rgba(255,247,235,0.05)' }}><History size={15} />Verlauf</button>
                    <button type="button" onClick={() => removeExercise(entry.key)} className="tap flex h-11 items-center justify-center gap-1.5 rounded-xl text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.08)' }}><Trash2 size={15} />Entfernen</button>
                  </div>
                </div></Collapse>
              </article>
            </SwipeToDelete></div></div>;
          }}
        /></div>

        <button type="button" onClick={() => setPicker({ mode: 'add' })} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-medium" style={{ color: SAND, border: '1px dashed rgba(255,154,60,0.45)' }}><Plus size={17} />Übungen hinzufügen</button>
        <p className="text-center text-[11.5px]" style={{ color: 'rgba(242,236,226,0.38)' }}>{entries.length > 1 && 'Am Griff ziehen ändert die Reihenfolge. '}Gewichte legt der Coach fest.</p>
      </section>
    </>}

    {error && <p className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}

    {plan && draft.plan_type === 'workout' && !dirty && !removed && entries.length > 0 && <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] z-30 flex justify-center px-4">
      <button type="button" onClick={() => void start()} aria-busy={starting || undefined} className="tap forge-start flex h-12 w-full max-w-2xl items-center justify-center gap-2 rounded-2xl text-[14.5px] font-semibold shadow-2xl" style={FORGE_BUTTON}>
        <Play size={16} fill="currentColor" />{plan.name} starten
      </button>
    </div>}

    {(removed || dirty || !plan) && <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] z-30 flex flex-col items-center gap-2 px-4">
      {removed && <ForgeToast key={removed.entry.key} title={`${byId.get(removed.entry.exercise_id)?.name ?? 'Übung'} entfernt`}
        action={{ label: 'Rückgängig', onClick: undoRemove }} onDismiss={() => setRemoved(null)} duration={REMOVED_MS} />}
      {(dirty || !plan) && <div className="forge-toast flex w-full max-w-2xl items-center gap-2 rounded-2xl p-2 pl-4 shadow-2xl" style={{ background: '#2a2318', border: `1px solid ${SAND}55` }}>
        <p className="min-w-0 flex-1 truncate text-[13px]" style={{ color: TEXT }}>{plan ? 'Nicht gespeichert' : 'Neuer Trainingstag'}</p>
        {plan && <button type="button" onClick={discard} disabled={saving} className="tap h-10 rounded-xl px-3 text-[13px] relative hit" style={{ color: DIM }}>Verwerfen</button>}
        <button type="button" onClick={() => void save()} aria-busy={saving || undefined} className="tap hit forge-start relative flex h-10 items-center rounded-xl px-4 text-[13px] font-semibold" style={{ color: '#16130f', background: SAND }}><SwapLabel id={saving ? 'saving' : 'save'} text={saving ? 'Speichert …' : plan ? 'Speichern' : 'Anlegen'} /></button>
      </div>}
    </div>}

    {picker?.mode === 'add' && <ExercisePickerSheet
      title="Übungen hinzufügen"
      multiple
      exercises={library}
      disabledIds={draft.exercises.map((entry) => entry.exercise_id)}
      disabledLabel="Im Plan"
      onExerciseCreated={addToLibrary}
      onConfirm={addExercises}
      onClose={() => setPicker(null)}
    />}
    {picker?.mode === 'replace' && replacing && <ExercisePickerSheet
      title={`${byId.get(replacing.exercise_id)?.name ?? 'Übung'} ersetzen`}
      exercises={library}
      disabledIds={draft.exercises.map((entry) => entry.exercise_id)}
      disabledLabel="Im Plan"
      preferMuscle={byId.get(replacing.exercise_id)?.primary_muscle_group ?? null}
      onExerciseCreated={addToLibrary}
      onPick={(exercise) => replaceExercise(replacing.key, exercise)}
      onClose={() => setPicker(null)}
    />}

    {menuOpen && plan && <ForgeSheet label="Aktionen" onClose={() => setMenuOpen(false)}>
      <div className="flex items-center justify-between pb-3"><p className="text-[15px] font-semibold" style={{ color: TEXT }}>{plan.name}</p><button type="button" onClick={() => setMenuOpen(false)} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={18} /></button></div>
      <div className="space-y-1.5">
        <button type="button" onClick={() => { setMenuOpen(false); setImageOpen(true); }} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: TEXT }}><ImagePlus size={18} style={{ color: SAND }} /><span><span className="block text-[14px] font-medium">{plan.has_image ? 'Bild ändern' : 'Bild hinzufügen'}</span><span className="block text-[11px]" style={{ color: DIM }}>Erscheint oben auf dieser Seite und auf der Karte</span></span></button>
        <button type="button" onClick={() => { setMenuOpen(false); setPlanType(draft.plan_type === 'course' ? 'workout' : 'course'); }} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: TEXT }}>{draft.plan_type === 'course' ? <Dumbbell size={18} style={{ color: SAND }} /> : <CalendarDays size={18} style={{ color: SAND }} />}<span><span className="block text-[14px] font-medium">{draft.plan_type === 'course' ? 'In Workout umwandeln' : 'In Kurs umwandeln'}</span><span className="block text-[11px]" style={{ color: DIM }}>{draft.plan_type === 'course' ? 'Mit Übungen und Sätzen' : 'Ohne Tracking, nur als erledigt abhaken'}</span></span></button>
        <button type="button" onClick={() => void duplicate()} disabled={dirty || saving} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left disabled:opacity-45" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: TEXT }}><Copy size={18} style={{ color: SAND }} /><span><span className="block text-[14px] font-medium">Duplizieren</span><span className="block text-[11px]" style={{ color: DIM }}>{dirty ? 'Erst speichern' : 'Als neuen Trainingstag kopieren'}</span></span></button>
        <button type="button" onClick={() => { setMenuOpen(false); setConfirm('delete'); }} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: '#fca5a5' }}><Trash2 size={18} /><span className="text-[14px] font-medium">Trainingstag löschen</span></button>
      </div>
    </ForgeSheet>}

    {imageOpen && plan && <ForgeSheet label="Bild" onClose={() => setImageOpen(false)}>
      <div className="flex items-center justify-between pb-3"><p className="text-[15px] font-semibold" style={{ color: TEXT }}>Bild für {plan.name}</p><button type="button" onClick={() => setImageOpen(false)} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={18} /></button></div>
      <ForgePlanImageCard plan={plan} onUpdated={updatePlan} />
    </ForgeSheet>}

    <ConfirmDialog
      open={confirm !== null}
      busy={saving}
      destructive
      title={confirm === 'delete' ? 'Trainingstag löschen?' : 'In Kurs umwandeln?'}
      description={confirm === 'delete' ? `„${plan?.name ?? ''}“ wird dauerhaft entfernt. Dein Trainingsverlauf bleibt erhalten.` : 'Ein Kurs hat keine Übungen. Die Übungen dieses Tages werden aus dem Entwurf entfernt.'}
      confirmLabel={confirm === 'delete' ? 'Löschen' : 'Umwandeln'}
      onCancel={() => setConfirm(null)}
      onConfirm={() => {
        if (confirm === 'delete') { void remove(); return; }
        setConfirm(null);
        update({ plan_type: 'course', duration: draft.duration ?? 60, exercises: [] });
      }}
    />
    <ConfirmDialog
      open={pendingLeave !== null}
      destructive
      title="Änderungen verwerfen?"
      description="Du hast ungespeicherte Änderungen an diesem Trainingstag."
      confirmLabel="Verwerfen"
      onCancel={() => setPendingLeave(null)}
      onConfirm={() => {
        const proceed = pendingLeave;
        setPendingLeave(null);
        sessionStorage.removeItem(storageKey);
        setLeaveGuard(null);
        proceed?.();
      }}
    />
  </div>;
}
