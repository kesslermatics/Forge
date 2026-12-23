import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, ChevronRight, ListPlus, Play, X } from 'lucide-react';
import { startForgeAiSession, startForgeCustomSession } from '../api/api';
import type { ForgeExercise, ForgeSession, HomePlan } from '../api/api';
import { exerciseList } from '../loading/pages';
import { loadPage } from '../loading/usePageData';
import ForgePlanImagePreview from './ForgePlanImagePreview';
import ForgeSheet from './ForgeSheet';
import ExercisePickerSheet from './forge/ExercisePickerSheet';
import MuscleGlyph from './forge/MuscleGlyph';
import { muscleLabel } from './forge/labels';
import { DIM, EMBER, FAINT, HOT, TEXT } from './forge/workshop';
import AiPrompt from './form/AiPrompt';
import type { AiPhase } from './form/AiPrompt';
import { FormFeedback } from './form/FormSheet';
import { haptic } from './navigation';
import ActionButton from './track/ActionButton';
import Collapse from './track/Collapse';

/** Between two exercises of the finished session. */
const POP_MS = 110;

interface Props {
  plans: HomePlan[];
  suggestedPlanId: string | null;
  startingPlan: boolean;
  onStartPlan: (plan: HomePlan) => void;
  onSessionCreated: (session: ForgeSession) => void;
  onClose: () => void;
}

/**
 * One-off start options: another routine, exercises picked by hand, or a session the AI puts together. The last one
 * happens in the sheet itself: everything else steps aside, then the exercises come in one by one.
 */
export default function ForgeAlternativeStartSheet({ plans, suggestedPlanId, startingPlan, onStartPlan, onSessionCreated, onClose }: Props) {
  const [picking, setPicking] = useState(false);
  const [library, setLibrary] = useState<ForgeExercise[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<AiPhase>('write');
  const [session, setSession] = useState<ForgeSession | null>(null);
  /** How many exercises have come in: the button fills up with them. */
  const [shown, setShown] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const locked = startingPlan || creating || phase === 'work';

  // The library is there by the time somebody wants to pick from it.
  useEffect(() => { loadPage(exerciseList).then(setLibrary).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Übungen konnten nicht geladen werden.')); }, []);

  const count = session?.exercises.length ?? 0;
  useEffect(() => {
    if (shown >= count) return;
    const timer = window.setTimeout(() => setShown((value) => value + 1), shown ? POP_MS : 260);
    return () => window.clearTimeout(timer);
  }, [shown, count]);

  const startCustom = async (exerciseIds: string[]) => {
    if (!exerciseIds.length || locked) return;
    setCreating(true); setError(null);
    try { onSessionCreated(await startForgeCustomSession(exerciseIds)); }
    catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gestartet werden.');
      setPicking(false); setCreating(false);
    }
  };

  const compose = async () => {
    setPhase('work'); setError(null);
    try {
      setSession(await startForgeAiSession(text.trim()));
      setPhase('done');
      body.current?.scrollTo({ top: 0 });
      haptic('success');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Das Training konnte gerade nicht zusammengestellt werden.');
      setPhase('write');
    }
  };

  if (picking) return <ExercisePickerSheet
    title="Übungen wählen"
    multiple
    exercises={library}
    busy={creating}
    confirmLabel={(picked) => (picked ? `Mit ${picked} ${picked === 1 ? 'Übung' : 'Übungen'} starten` : 'Übungen auswählen')}
    onExerciseCreated={(exercise) => setLibrary((current) => [...(current ?? []), exercise])}
    onConfirm={(picked) => void startCustom(picked.map((exercise) => exercise.id))}
    onClose={() => { if (!creating) setPicking(false); }}
  />;

  // Once composed the session is running, so closing leads into it as well.
  const close = () => { if (session) onSessionCreated(session); else if (!locked) onClose(); };

  return <ForgeSheet label="Anderes Training" onClose={close} closeOnBackdrop={!locked} column>
    <header className="flex shrink-0 items-start gap-3 px-4 pb-2.5">
      <div className="min-w-0 flex-1">
        <h2 className={`forge-display line-clamp-2 text-[27px] ${session ? 'smart-value' : ''}`} key={session ? 'session' : 'menu'} style={{ color: session ? HOT : TEXT }}>{session?.name ?? 'Anderes Training'}</h2>
        <p className="mt-0.5 text-[12.5px] leading-relaxed" style={{ color: DIM }}>{session ? session.description ?? `${count} Übungen, der Coach plant die Sätze.` : 'Nur für heute, dein Ablauf bleibt gleich.'}</p>
      </div>
      <button type="button" onClick={close} disabled={locked} className="tap hit relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40" aria-label="Schließen" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={18} /></button>
    </header>

    <div ref={body} data-sheet-scroll className="smart-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-1">
      {session ? <ol className="space-y-2">
        {session.exercises.slice(0, shown).map((exercise) => <li key={exercise.id} className="ai-new flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: 'rgba(255,247,235,0.035)' } as CSSProperties}>
          <MuscleGlyph primary={exercise.primary_muscle_group} secondary={exercise.secondary_muscle_groups} size={42} />
          <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[14.5px] font-medium leading-snug" style={{ color: TEXT }}>{exercise.name}</span><span className="mt-0.5 block truncate text-[12px]" style={{ color: DIM }}>{muscleLabel(exercise.primary_muscle_group)}{exercise.machine_profile_name ? ` · ${exercise.machine_profile_name}` : ''}</span></span>
        </li>)}
      </ol> : <>
        <Collapse open={phase === 'write'}><div className="pb-4">
          <div className="form-card">
            {plans.map((plan) => <button key={plan.id} type="button" onClick={() => { setChosen(plan.id); onStartPlan(plan); }} disabled={locked} aria-busy={(startingPlan && chosen === plan.id) || undefined} className="form-line forge-start w-full text-left disabled:opacity-60 aria-busy:opacity-100">
              {plan.has_image && <ForgePlanImagePreview plan={plan} fit="cover" className="h-[44px] w-[33px] rounded-[7px]" />}
              <span className="min-w-0 flex-1"><span className="forge-display block truncate pb-0.5 text-[20px]" style={{ color: TEXT }}>{plan.name}</span><span className="block text-[12px]" style={{ color: DIM }}>{plan.plan_type === 'course' ? `Kurs · ${plan.default_duration_minutes} Min.` : `${plan.exercise_count} Übungen`}{plan.id === suggestedPlanId ? ' · als Nächstes dran' : ''}</span></span>
              {plan.plan_type === 'course' ? <Check size={16} strokeWidth={2.6} style={{ color: EMBER }} /> : <Play size={14} fill="currentColor" style={{ color: EMBER }} />}
            </button>)}
            <button type="button" onClick={() => { setPicking(true); setError(null); }} disabled={locked} className="form-line w-full text-left disabled:opacity-60">
              <span className="flex w-[33px] shrink-0 justify-center" style={{ color: EMBER }}><ListPlus size={19} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-medium" style={{ color: TEXT }}>Übungen selbst wählen</span><span className="block text-[12px]" style={{ color: DIM }}>Der Coach plant die Sätze</span></span>
              <ChevronRight size={16} style={{ color: FAINT }} />
            </button>
          </div>
        </div></Collapse>
        <AiPrompt label="Wunsch an die KI" placeholder="Oder sag, was du willst: Rücken, 30 Minuten, mit Latzug und Rudern" action="Zusammenstellen" working="Sucht deine Übungen …" maxLength={1000}
          text={text} onText={setText} phase={phase} onRun={() => void compose()} />
      </>}
    </div>

    <footer className="shrink-0 px-4">
      <FormFeedback feedback={error ? { type: 'error', text: error } : null} />
      {session && <ActionButton tone="ember" id="go" label="Los geht’s" icon={<Play size={15} fill="currentColor" />} progress={count ? shown / count : 1} onClick={() => onSessionCreated(session)} />}
    </footer>
  </ForgeSheet>;
}
