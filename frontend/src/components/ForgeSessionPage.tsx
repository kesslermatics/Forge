import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BrainCircuit, ChevronDown, ChevronLeft, ChevronRight, CirclePlus, ListOrdered,
  Check, Flag, Hammer, Loader2, MoreHorizontal, Pencil, Plus, RefreshCw, Replace, Trash2,
} from 'lucide-react';
import {
  addForgeSessionExercise, addForgeSessionSet, applyForgeSessionAction, completeForgeSession,
  deleteForgeSession, deleteForgeSessionExercise, deleteForgeSessionSet, dismissForgeSessionAction,
  decideForgeWeightIncrease, generateForgeSessionExerciseAdditionCoaching, generateForgeSessionStartCoaching, getForgeSessionStory, getForgeSessionStoryTexts,
  getForgeExercises, getForgeSession, getForgeSessionPlanChanges, reorderForgeSessionExercises,
  replaceForgeSessionExercise, sendForgeSessionChat, streamForgeSessionStartCoaching, updateForgeSession, updateForgeSessionExercise, updateForgeSessionSet,
  getRanks, setRankReading,
} from '../api/api';
import { applyCoachingEvent, initialCoachingProgress } from './forgeSession/coachingProgress';
import type { CoachingProgress } from './forgeSession/coachingProgress';
import type { ForgeCoachingStreamEvent, ForgeExercise, ForgeMachineProfile, ForgePlanChanges, ForgeSession, ForgeSessionExercise, ForgeSessionSet, ForgeSessionSetInput, RankOverview } from '../api/api';
import ForgeSessionLoader from './ForgeSessionLoader';
import ExercisePickerSheet from './forge/ExercisePickerSheet';
import WeightStack from './forge/WeightStack';
import SwapLabel from './track/SwapLabel';
import { muscleLabel, profileKind, weightSummary } from './forge/labels';
import ForgeSheet from './ForgeSheet';
import ConfirmDialog from './ConfirmDialog';
import ForgeToast, { ToastArea } from './ForgeToast';
import SetRow from './forgeSession/SetRow';
import ExerciseStatsCard from './forgeSession/ExerciseStatsCard';
import SessionCoachSheet from './forgeSession/SessionCoachSheet';
import ExerciseOverviewSheet from './forgeSession/ExerciseOverviewSheet';
import SessionFacts from './forgeSession/SessionFacts';
import SessionWrapUp from './forgeSession/SessionWrapUp';
import SessionIntro from './forgeSession/SessionIntro';
import { RecordStrike, SparkBurst } from './forgeSession/ForgeFx';
import { BURST_HAPTICS, burstLevel, heatColor } from './forgeSession/heat';
import type { RecordHit } from './forgeSession/ForgeFx';
import SessionStoryPlayer from './sessionStory/SessionStoryPlayer';
import type { StoryCover } from './sessionStory/SessionStorySlides';
import './recap/recap.css';
import { refreshNavStatus } from './nav/useNavStatus';
import { CoachIcon } from './nav/navIcons';
import IncreasePrompt from './forgeSession/IncreasePrompt';
import RankStrip from './ranks/RankStrip';
import { ranksOn, usePreferences } from './uiPreferences';
import { closeAndLeave, useGoBack } from './navigation';
import PageLoad from '../loading/PageLoad';
import { liftedBefore, sessionPage, warm } from '../loading/pages';
import type { SessionData } from '../loading/pages';
import { peekFresh } from '../loading/fresh';
import { loadPage } from '../loading/usePageData';
import {
  BORDER, DIM, FORGE_BUTTON, ACCENT, SET_ROW_COLUMNS, TEXT, coachDecisionFor, coachIncreaseFor, formatKg, epley, errorMessage, exerciseDone, formatClock, haptic, isTempId,
  needsCoaching, nextExerciseIndex, parseWeightInput, toUpdateInput,
} from './forgeSession/shared';

const SET_SAVE_DELAY = 600;
const NOTE_SAVE_DELAY = 800;
const UNDO_WINDOW = 4500;
/** How often a dropped preparation stream is joined again before giving up. */
const MAX_PREPARE_RECONNECTS = 6;
/** After the intro: when the first card lands on the anvil, and when the entrance is over. */
const ENTRANCE_IMPACT_MS = 620;
const ENTRANCE_MS = 2200;

type PendingDelete = { set: ForgeSessionSet; exerciseId: string; index: number; timer: ReturnType<typeof setTimeout> };

/** Resolves once the page is in view again (right away if it is). */
const whenVisible = () => new Promise<void>((resolve) => {
  if (document.visibilityState === 'visible') { resolve(); return; }
  const onChange = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', onChange);
    resolve();
  };
  document.addEventListener('visibilitychange', onChange);
});

const renumber = (sets: ForgeSessionSet[]) => sets.map((set, position) => ({ ...set, position }));

/** Which exercises with which sets, in which order: the part of a workout the plan may take over. */
const structureOf = (session: ForgeSession) => session.exercises.map((exercise) => `${exercise.id}:${exercise.sets.map((set) => set.set_type[0]).join('')}`).join('|');
/** Rough heights of the page for the very first visit. */
const FIRST_CARDS = [96, 44, 460];

/** The story cover straight from the session, so it can play while the full story still loads. */
function storyCover(session: ForgeSession): StoryCover {
  const working = session.exercises.flatMap((exercise) => exercise.sets)
    .filter((set) => set.completed && set.set_type === 'working' && (set.actual_reps ?? 0) > 0);
  const end = session.completed_at ? new Date(session.completed_at).getTime() : Date.now();
  return {
    name: session.name,
    volume: Math.round(working.reduce((sum, set) => sum + Math.max(0, set.actual_weight_kg ?? 0) * (set.actual_reps ?? 0), 0)),
    minutes: Math.max(0, Math.round((end - new Date(session.started_at).getTime()) / 60000)),
    sets: working.length,
    reps: working.reduce((sum, set) => sum + (set.actual_reps ?? 0), 0),
    records: null,
    headline: '',
  };
}

/** The first exercise that still has something to do. */
const firstOpenIndex = (session: ForgeSession) => Math.max(0, session.exercises.findIndex((exercise) => !exerciseDone(exercise)));

export default function ForgeSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  // Loaded by the press that led here: the page is complete in its first frame.
  const [known] = useState(() => {
    const data = sessionId ? peekFresh<SessionData>(sessionPage(sessionId).key) : undefined;
    return data && (data.session.status !== 'active' || data.session.start_coaching) ? data : undefined;
  });
  const [session, setSession] = useState<ForgeSession | null>(known?.session ?? null);
  const [library, setLibrary] = useState<ForgeExercise[]>(known?.exercises ?? []);
  const [machineProfiles, setMachineProfiles] = useState<ForgeMachineProfile[]>(known?.profiles ?? []);
  const [ranks, setRanks] = useState<RankOverview | null>(known?.ranks ?? null);
  const [activeIndex, setActiveIndex] = useState(() => (known ? firstOpenIndex(known.session) : 0));
  const [slide, setSlide] = useState<'left' | 'right' | null>(null);
  const [loading, setLoading] = useState(!known);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [preparing, setPreparing] = useState(false);
  // Straight from the start button: the forge heats up from the first moment on.
  const [starting] = useState(() => new URLSearchParams(window.location.search).has('prepare'));
  const [coachingProgress, setCoachingProgress] = useState<CoachingProgress | null>(null);
  const [startCoachingError, setStartCoachingError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [decidingIncrease, setDecidingIncrease] = useState<string | null>(null);
  const [activeSetId, setActiveSetId] = useState<string | null>(null);
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);
  // Sparks off the check button (level 1–5) and the record stamp at the top; both clear themselves.
  const [burst, setBurst] = useState<{ setId: string; level: number } | null>(null);
  const [record, setRecord] = useState<RecordHit | null>(null);
  const [story, setStory] = useState<{ from: DOMRect | null } | null>(null);
  // Best estimated 1RM from completed sessions per exercise and machine profile; 0 = no history yet.
  const [priorBest, setPriorBest] = useState<Record<string, number>>({});
  const [undo, setUndo] = useState<{ setId: string } | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [replaceForId, setReplaceForId] = useState<string | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [confirm, setConfirm] = useState<'discard' | 'remove-exercise' | null>(null);
  // What was done differently from the plan, and for which structure of the workout that answer holds.
  const [planCheck, setPlanCheck] = useState<{ structure: string; changes: ForgePlanChanges } | null>(null);
  const [intoPlan, setIntoPlan] = useState(false);
  // From the press on the finish button until Home is reached: the page stays as it is while the story covers it.
  const [finishing, setFinishing] = useState(false);
  const finishButton = useRef<HTMLButtonElement>(null);
  // The story opens with the press; the server hears about it meanwhile.
  const completion = useRef<Promise<unknown>>(Promise.resolve());
  const saved = useRef(false);
  const leaveOnceSaved = useRef(false);
  const [busyExerciseIds, setBusyExerciseIds] = useState<string[]>([]);
  const [coachingIds, setCoachingIds] = useState<string[]>([]);
  const [coachingErrors, setCoachingErrors] = useState<Record<string, string>>({});
  const [chatSending, setChatSending] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  // The intro shows once per session and device; it is derived, so it is there in the very first frame.
  const [briefDismissed, setBriefDismissed] = useState(false);
  // Entrance after the intro: the page drops in, the card strikes and throws sparks on impact.
  const [entrance, setEntrance] = useState<'idle' | 'dropping' | 'impact'>('idle');
  // Completed sessions open read-only; edit mode lets sets and notes be corrected afterwards.
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);

  const sessionRef = useRef<ForgeSession | null>(known?.session ?? null);
  const mutationQueue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingMutations = useRef(0);
  const setTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const noteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const trainingNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDeletes = useRef<Record<string, PendingDelete>>({});
  const coachingInFlight = useRef<Set<string>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── state plumbing ─────────────────────────────────────────────
  const commitSession = useCallback((next: ForgeSession) => {
    sessionRef.current = next;
    setSession(next);
    // One past the last exercise is the closing page.
    setActiveIndex((current) => Math.min(current, next.exercises.length));
  }, []);

  const updateLocal = useCallback((updater: (current: ForgeSession) => ForgeSession) => {
    const current = sessionRef.current;
    if (current) commitSession(updater(current));
  }, [commitSession]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const hasLocalWork = useCallback(() => Object.keys(setTimers.current).length > 0
    || Object.keys(noteTimers.current).length > 0
    || trainingNoteTimer.current !== null
    || Object.keys(pendingDeletes.current).length > 0, []);

  /**
   * Serialised server write. The UI is already updated optimistically; the server
   * snapshot is only adopted once no other write or local edit is outstanding, so a
   * slow response never overwrites newer input. Failures resync from the server.
   */
  const enqueue = useCallback((operation: () => Promise<ForgeSession>, fallback = 'Änderung konnte nicht gespeichert werden.') => {
    pendingMutations.current += 1;
    const request = mutationQueue.current.then(operation);
    mutationQueue.current = request.catch(() => undefined);
    return request.then((server) => {
      pendingMutations.current -= 1;
      if (pendingMutations.current === 0 && !hasLocalWork()) commitSession(server);
      return server;
    }, async (caught: unknown) => {
      pendingMutations.current -= 1;
      showToast(errorMessage(caught, fallback));
      haptic([30, 40, 30]);
      if (pendingMutations.current === 0 && sessionRef.current) {
        try { commitSession(await getForgeSession(sessionRef.current.id)); } catch { /* keep local state */ }
      }
      throw caught;
    });
  }, [commitSession, hasLocalWork, showToast]);

  /** "Confirm increases" mode: take the coach's heavier weight for the open working sets, or keep last time's. */
  const decideIncrease = (exercise: ForgeSessionExercise, accept: boolean) => {
    const current = sessionRef.current;
    if (!current || decidingIncrease) return;
    setDecidingIncrease(exercise.id);
    haptic(accept ? [14, 40, 22] : 10);
    setWeightDrafts((drafts) => { const next = { ...drafts }; exercise.sets.forEach((set) => { delete next[set.id]; }); return next; });
    enqueue(() => decideForgeWeightIncrease(current.id, exercise.id, accept), 'Konnte gerade nicht übernommen werden.')
      .then((server) => commitSession(server))
      .catch(() => undefined)
      .finally(() => setDecidingIncrease(null));
  };

  const findSet = useCallback((setId: string) => sessionRef.current?.exercises.flatMap((exercise) => exercise.sets).find((set) => set.id === setId) ?? null, []);
  const exerciseOfSet = useCallback((setId: string) => sessionRef.current?.exercises.find((exercise) => exercise.sets.some((set) => set.id === setId)) ?? null, []);

  const patchSet = useCallback((setId: string, patch: Partial<ForgeSessionSet>) => {
    updateLocal((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)),
      })),
    }));
  }, [updateLocal]);

  const patchExercise = useCallback((exerciseId: string, patch: Partial<ForgeSessionExercise> | ((exercise: ForgeSessionExercise) => ForgeSessionExercise)) => {
    updateLocal((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise;
        return typeof patch === 'function' ? patch(exercise) : { ...exercise, ...patch };
      }),
    }));
  }, [updateLocal]);

  // ── set autosave ───────────────────────────────────────────────
  const flushSet = useCallback((setId: string) => {
    if (setTimers.current[setId]) { clearTimeout(setTimers.current[setId]); delete setTimers.current[setId]; }
    const current = sessionRef.current;
    const live = findSet(setId);
    if (!current || !live || isTempId(setId) || (current.status !== 'active' && !editingRef.current)) return Promise.resolve();
    return enqueue(() => {
      const latest = findSet(setId) ?? live;
      return updateForgeSessionSet(current.id, setId, toUpdateInput(latest));
    }, 'Satz konnte nicht gespeichert werden.').then(() => undefined, () => undefined);
  }, [enqueue, findSet]);

  const scheduleSetSave = useCallback((setId: string) => {
    if (setTimers.current[setId]) clearTimeout(setTimers.current[setId]);
    setTimers.current[setId] = setTimeout(() => { void flushSet(setId); }, SET_SAVE_DELAY);
  }, [flushSet]);

  // ── notes autosave ─────────────────────────────────────────────
  const flushNote = useCallback((exerciseId: string) => {
    if (noteTimers.current[exerciseId]) { clearTimeout(noteTimers.current[exerciseId]); delete noteTimers.current[exerciseId]; }
    const current = sessionRef.current;
    if (!current || (current.status !== 'active' && !editingRef.current)) return Promise.resolve();
    return enqueue(() => {
      const note = sessionRef.current?.exercises.find((exercise) => exercise.id === exerciseId)?.session_note ?? null;
      return updateForgeSessionExercise(current.id, exerciseId, { session_note: note });
    }, 'Notiz konnte nicht gespeichert werden.').then(() => undefined, () => undefined);
  }, [enqueue]);

  // ── closing page (training note & cardio) autosave ─────────────
  const flushSessionMeta = useCallback(() => {
    if (trainingNoteTimer.current) { clearTimeout(trainingNoteTimer.current); trainingNoteTimer.current = null; }
    const current = sessionRef.current;
    if (!current || (current.status !== 'active' && !editingRef.current)) return Promise.resolve();
    return enqueue(() => {
      const latest = sessionRef.current ?? current;
      return updateForgeSession(current.id, {
        training_note: latest.training_note ?? null,
        cardio_done: Boolean(latest.cardio_done),
        cardio_minutes: latest.cardio_done ? latest.cardio_minutes ?? null : null,
      });
    }, 'Trainingsnotiz konnte nicht gespeichert werden.').then(() => undefined, () => undefined);
  }, [enqueue]);

  // ── deferred set deletion with undo ────────────────────────────
  const commitDelete = useCallback((setId: string) => {
    const pending = pendingDeletes.current[setId];
    if (!pending) return Promise.resolve();
    clearTimeout(pending.timer);
    delete pendingDeletes.current[setId];
    setUndo((current) => (current?.setId === setId ? null : current));
    const current = sessionRef.current;
    if (!current || isTempId(setId)) return Promise.resolve();
    return enqueue(() => deleteForgeSessionSet(current.id, setId), 'Satz konnte nicht gelöscht werden.').then(() => undefined, () => undefined);
  }, [enqueue]);

  /** Queue every pending local edit now, so a following structural write includes it. */
  const flushLocal = useCallback(() => {
    Object.keys(setTimers.current).forEach((setId) => { void flushSet(setId); });
    Object.keys(noteTimers.current).forEach((exerciseId) => { void flushNote(exerciseId); });
    if (trainingNoteTimer.current) void flushSessionMeta();
    Object.keys(pendingDeletes.current).forEach((setId) => { void commitDelete(setId); });
  }, [commitDelete, flushNote, flushSessionMeta, flushSet]);

  const flushAll = useCallback(async () => {
    await Promise.all([
      ...Object.keys(setTimers.current).map((setId) => flushSet(setId)),
      ...Object.keys(noteTimers.current).map((exerciseId) => flushNote(exerciseId)),
      ...(trainingNoteTimer.current ? [flushSessionMeta()] : []),
      ...Object.keys(pendingDeletes.current).map((setId) => commitDelete(setId)),
    ]);
    await mutationQueue.current;
  }, [commitDelete, flushNote, flushSessionMeta, flushSet]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flushAll(); };
    const onPageHide = () => { void flushAll(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      void flushAll();
    };
  }, [flushAll]);

  // ── loading ────────────────────────────────────────────────────
  const mounted = useRef(true);
  const preparationStream = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; preparationStream.current?.abort(); };
  }, []);

  /**
   * One preparation stream after the other until the session is prepared. Phones drop or freeze the
   * connection when the tab or app is left; the server keeps preparing, so on return the page simply
   * connects again and gets every step so far replayed.
   */
  const streamUntilPrepared = useCallback(async (id: string, onEvent: (event: ForgeCoachingStreamEvent) => void) => {
    let streamed = false;
    for (let reconnects = 0; ; reconnects += 1) {
      const controller = new AbortController();
      preparationStream.current = controller;
      let serverFailure = false;
      // Back in the tab, the old connection may be dead without saying so: reconnect right away.
      const onVisible = () => { if (document.visibilityState === 'visible') controller.abort(); };
      document.addEventListener('visibilitychange', onVisible);
      try {
        return await streamForgeSessionStartCoaching(id, (event) => {
          streamed = true;
          if (event.type === 'error') serverFailure = true;
          onEvent(event);
        }, controller.signal);
      } catch (caught: unknown) {
        if (serverFailure || !mounted.current || reconnects >= MAX_PREPARE_RECONNECTS) throw caught;
        // Never got a single event while in view: streaming itself is unavailable, the caller falls back.
        const interrupted = controller.signal.aborted || document.visibilityState === 'hidden';
        if (!streamed && !interrupted) throw caught;
        await whenVisible();
        await new Promise((resolve) => setTimeout(resolve, Math.min(reconnects, 4) * 500));
        if (!mounted.current) throw caught;
      } finally {
        document.removeEventListener('visibilitychange', onVisible);
        if (preparationStream.current === controller) preparationStream.current = null;
      }
    }
  }, []);

  const prepareCoaching = useCallback(async (id: string) => {
    setPreparing(true); setStartCoachingError(null);
    setCoachingProgress(initialCoachingProgress(Date.now()));
    let receivedEvents = false;
    try {
      const prepared = await streamUntilPrepared(id, (event) => {
        receivedEvents = true;
        setCoachingProgress((current) => (current ? applyCoachingEvent(current, event, Date.now()) : current));
      });
      commitSession(prepared);
    } catch (caught: unknown) {
      if (!mounted.current) return;
      if (receivedEvents) {
        setStartCoachingError(errorMessage(caught, 'Deine Sätze konnten gerade nicht vorbereitet werden.'));
      } else {
        // Streaming unavailable (e.g. a proxy): fall back to the plain request without live steps.
        setCoachingProgress(null);
        try {
          commitSession(await generateForgeSessionStartCoaching(id, false));
        } catch (fallbackError: unknown) {
          setStartCoachingError(errorMessage(fallbackError, 'Deine Sätze konnten gerade nicht vorbereitet werden.'));
        }
      }
    } finally {
      setPreparing(false);
      setCoachingProgress(null);
    }
  }, [commitSession, streamUntilPrepared]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      if (sessionRef.current?.id !== sessionId) setLoading(true);
      setLoadError(null);
      try {
        const { session: loaded, exercises, profiles, ranks: known } = await loadPage(sessionPage(sessionId));
        if (cancelled) return;
        commitSession(loaded); setLibrary(exercises); setMachineProfiles(profiles); setRanks(known);
        setActiveIndex(firstOpenIndex(loaded));
        if (loaded.status === 'active' && !loaded.start_coaching) await prepareCoaching(sessionId);
      } catch (caught: unknown) {
        if (!cancelled) setLoadError(errorMessage(caught, 'Das Training konnte nicht geladen werden.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId, attempt, commitSession, prepareCoaching]);

  // Coach brief: once per session and device.
  const briefKey = sessionId ? `forge-brief-seen:${sessionId}` : '';
  const hasAiBrief = session?.start_coaching?.coaching_source === 'ai' && session.status === 'active';
  const briefSeen = useMemo(() => !briefKey || Boolean(localStorage.getItem(briefKey)), [briefKey]);
  const briefOpen = hasAiBrief && !briefSeen && !briefDismissed;
  const entranceTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => entranceTimers.current.forEach(clearTimeout), []);
  const closeBrief = useCallback(() => {
    setBriefDismissed(true);
    if (briefKey) localStorage.setItem(briefKey, '1');
    window.scrollTo({ top: 0 });
    setEntrance('dropping');
    entranceTimers.current.push(
      setTimeout(() => { setEntrance('impact'); haptic([28, 30, 14]); }, ENTRANCE_IMPACT_MS),
      setTimeout(() => setEntrance('idle'), ENTRANCE_MS),
    );
  }, [briefKey]);
  const loadStory = useCallback(() => completion.current.then(() => getForgeSessionStory(sessionId ?? '')), [sessionId]);
  const loadStoryTexts = useCallback(() => getForgeSessionStoryTexts(sessionId ?? ''), [sessionId]);
  const goBack = useGoBack('/dashboard');
  // After finishing, the story leads home; opened again later, back to the page it was opened from.
  const closeStory = useCallback(() => {
    if (!finishing) { setStory(null); return; }
    if (!saved.current) { leaveOnceSaved.current = true; setStory(null); return; }
    closeAndLeave(() => setStory(null), () => navigate('/dashboard', { replace: true }));
  }, [finishing, navigate]);

  // Live clock.
  useEffect(() => {
    if (session?.status !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session?.status]);

  // Exercises added, replaced or re-profiled get their own coaching in the background.
  useEffect(() => {
    const current = session;
    if (!current || current.status !== 'active') return;
    for (const exercise of current.exercises) {
      if (!needsCoaching(current, exercise) || coachingInFlight.current.has(exercise.id) || coachingErrors[exercise.id]) continue;
      coachingInFlight.current.add(exercise.id);
      setCoachingIds((ids) => [...ids, exercise.id]);
      generateForgeSessionExerciseAdditionCoaching(current.id, exercise.id)
        .then((server) => {
          const coached = server.exercises.find((item) => item.id === exercise.id);
          if (!coached) return;
          patchExercise(exercise.id, (local) => ({
            ...local,
            addition_coaching: coached.addition_coaching,
            sets: local.sets.map((set) => {
              const fresh = coached.sets.find((item) => item.id === set.id);
              return fresh ? { ...set, target_weight_kg: fresh.target_weight_kg, target_reps: fresh.target_reps, coach_suggested_weight_kg: fresh.coach_suggested_weight_kg, coach_suggested_reps: fresh.coach_suggested_reps } : set;
            }),
          }));
        })
        .catch((caught: unknown) => setCoachingErrors((errors) => ({ ...errors, [exercise.id]: errorMessage(caught, 'Coaching gerade nicht verfügbar.') })))
        .finally(() => {
          coachingInFlight.current.delete(exercise.id);
          setCoachingIds((ids) => ids.filter((id) => id !== exercise.id));
        });
    }
  }, [session, coachingErrors, patchExercise]);

  const retryCoaching = (exerciseId: string) => setCoachingErrors((errors) => {
    const next = { ...errors }; delete next[exerciseId]; return next;
  });

  // ── derived ────────────────────────────────────────────────────
  const activeExercise = session?.exercises[activeIndex] ?? null;

  // History of the shown exercise, loaded once, so a new record can be recognised the moment a set is checked.
  const priorRequested = useRef<Set<string>>(new Set());
  const historyExerciseId = activeExercise?.source_exercise_id ?? null;
  const historyProfileId = activeExercise?.machine_profile_id ?? null;
  useEffect(() => {
    if (!historyExerciseId) return;
    const key = `${historyExerciseId}:${historyProfileId ?? ''}`;
    if (priorRequested.current.has(key)) return;
    priorRequested.current.add(key);
    loadPage(liftedBefore(historyExerciseId, historyProfileId)).then((history) => {
      let best = 0;
      for (const past of history.sessions) {
        if (past.id === sessionId) continue;
        for (const set of past.sets) {
          if (set.set_type === 'working' && set.completed && set.actual_weight_kg && set.actual_weight_kg > 0 && set.actual_reps && set.actual_reps > 0) {
            best = Math.max(best, Math.round(epley(set.actual_weight_kg, set.actual_reps) * 10) / 10);
          }
        }
      }
      setPriorBest((current) => ({ ...current, [key]: best }));
    }).catch(() => { priorRequested.current.delete(key); });
  }, [historyExerciseId, historyProfileId, sessionId]);
  // The next exercise's history is asked for while this one is trained.
  const upcoming = session?.exercises[activeIndex + 1];
  const upcomingId = upcoming?.source_exercise_id ?? null;
  const upcomingProfile = upcoming?.machine_profile_id ?? null;
  useEffect(() => { if (upcomingId) void loadPage(liftedBefore(upcomingId, upcomingProfile)).catch(() => undefined); }, [upcomingId, upcomingProfile]);
  // Ranks per exercise (docs/raenge-konzept.md): loaded once, today's sets count live in the strip.
  const rankPreferences = usePreferences();
  const showRanks = ranksOn(rankPreferences);
  const loadRanks = useCallback(() => getRanks().then(setRanks).catch(() => undefined), []);
  // They come with the page; only if they were too slow for it they are asked for by themselves.
  const ranksMissing = !loading && ranks === null;
  useEffect(() => { if (showRanks && ranksMissing) void loadRanks(); }, [showRanks, ranksMissing, loadRanks]);
  const rankRow = showRanks && ranks?.enabled !== false && activeExercise?.source_exercise_id
    ? ranks?.exercises.find((row) => row.exercise_id === activeExercise.source_exercise_id) ?? null : null;
  const activeLibraryExercise = useMemo(() => library.find((item) => item.id === activeExercise?.source_exercise_id) ?? null, [library, activeExercise?.source_exercise_id]);
  const expandedSetId = useMemo(() => {
    // Read later, no set is next.
    if (!activeExercise || (session?.status !== 'active' && !editing)) return null;
    if (activeSetId && activeExercise.sets.some((set) => set.id === activeSetId && !set.completed)) return activeSetId;
    return activeExercise.sets.find((set) => !set.completed)?.id ?? null;
  }, [activeExercise, activeSetId, session?.status, editing]);
  const profileOptions = useMemo(() => {
    const all = [...machineProfiles, ...(activeLibraryExercise?.available_machine_profiles ?? []), ...(activeLibraryExercise?.machine_profiles ?? [])];
    return all.filter((profile, index) => all.findIndex((item) => item.id === profile.id) === index);
  }, [machineProfiles, activeLibraryExercise]);

  // ── navigation ─────────────────────────────────────────────────
  const goTo = (index: number) => {
    if (!session || index < 0 || index > session.exercises.length || index === activeIndex) return;
    setSlide(index > activeIndex ? 'left' : 'right');
    setActiveIndex(index);
    setActiveSetId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ── set actions ────────────────────────────────────────────────
  const onWeightInput = (set: ForgeSessionSet, raw: string) => {
    setWeightDrafts((drafts) => ({ ...drafts, [set.id]: raw }));
    const parsed = parseWeightInput(raw);
    if (parsed === undefined) return;
    patchSet(set.id, { actual_weight_kg: parsed });
    scheduleSetSave(set.id);
  };
  const onWeightPick = (set: ForgeSessionSet, value: number) => {
    setWeightDrafts((drafts) => { const next = { ...drafts }; delete next[set.id]; return next; });
    patchSet(set.id, { actual_weight_kg: value });
    scheduleSetSave(set.id);
  };
  const onWeightBlur = (set: ForgeSessionSet) => {
    setWeightDrafts((drafts) => { const next = { ...drafts }; delete next[set.id]; return next; });
    if (setTimers.current[set.id]) void flushSet(set.id);
  };
  const onReps = (set: ForgeSessionSet, value: number | null) => {
    patchSet(set.id, { actual_reps: value });
    scheduleSetSave(set.id);
  };

  const toggleSet = (set: ForgeSessionSet) => {
    const live = findSet(set.id);
    const exercise = exerciseOfSet(set.id);
    if (!live || !exercise || !sessionRef.current) return;
    const checking = !live.completed;
    const weight = live.actual_weight_kg ?? live.target_weight_kg;
    const reps = live.actual_reps ?? live.target_reps;
    if (checking && live.set_type === 'working' && (!reps || reps < 1 || (exercise.equipment !== 'none' && (!weight || weight <= 0)))) {
      haptic([30, 40, 30]);
      setActiveSetId(live.id);
      showToast(exercise.equipment === 'none' ? 'Trag zuerst deine Wiederholungen ein.' : 'Trag zuerst Gewicht und Wiederholungen ein.');
      return;
    }
    patchSet(live.id, checking ? { completed: true, actual_weight_kg: weight, actual_reps: reps } : { completed: false });
    if (checking) {
      haptic(12);
      setJustCheckedId(live.id);
      setTimeout(() => setJustCheckedId((current) => (current === live.id ? null : current)), 650);
      // Effects only while training live, not when correcting a finished session.
      const isLive = sessionRef.current.status === 'active';

      // Personal record: a working set whose estimated 1RM beats every earlier session and every earlier set today.
      // The very first session of an exercise has nothing to beat, so it never counts.
      const priorKey = exercise.source_exercise_id ? `${exercise.source_exercise_id}:${exercise.machine_profile_id ?? ''}` : null;
      const before = priorKey ? priorBest[priorKey] : undefined;
      let isRecord = false;
      if (isLive && before && before > 0 && live.set_type === 'working' && weight && weight > 0 && reps && reps > 0) {
        const estimate = Math.round(epley(weight, reps) * 10) / 10;
        const earlierToday = exercise.sets
          .filter((item) => item.id !== live.id && item.completed && item.set_type === 'working' && item.actual_weight_kg && item.actual_reps)
          .map((item) => Math.round(epley(item.actual_weight_kg!, item.actual_reps!) * 10) / 10);
        if (estimate > Math.max(before, ...earlierToday)) {
          isRecord = true;
          const hit: RecordHit = { id: live.id, exercise: exercise.name, weight_kg: weight, reps, e1rm_kg: estimate, previous_e1rm_kg: Math.max(before, ...earlierToday) };
          setRecord(hit);
          setTimeout(() => setRecord((current) => (current?.id === hit.id ? null : current)), 2700);
        }
      }
      const remaining = exercise.sets.filter((item) => !item.completed && item.id !== live.id);
      setActiveSetId(remaining[0]?.id ?? null);

      // Finishing an exercise throws sparks, the more exercises are done the hotter; a record is at least level 3.
      const exercises = sessionRef.current.exercises;
      const finished = !remaining.length;
      const done = exercises.filter((item) => item.id === exercise.id || exerciseDone(item)).length;
      const level = Math.max(finished ? burstLevel(done, exercises.length) : 0, isRecord ? 3 : 0);
      if (isLive && level > 0) {
        setBurst({ setId: live.id, level });
        setTimeout(() => setBurst((current) => (current?.setId === live.id ? null : current)), 2000);
        setTimeout(() => haptic(BURST_HAPTICS[level]), 60);
      } else if (finished) {
        setTimeout(() => haptic([15, 70, 30]), 120);
      }
    }
    void flushSet(live.id);
  };

  const toggleSetType = (set: ForgeSessionSet) => {
    const exercise = exerciseOfSet(set.id);
    const current = sessionRef.current;
    if (!exercise || !current) return;
    const nextType = set.set_type === 'warmup' ? 'working' : 'warmup';
    const others = exercise.sets.filter((item) => item.id !== set.id);
    const position = others.filter((item) => item.set_type === 'warmup').length;
    const reordered = [...others];
    reordered.splice(position, 0, { ...set, set_type: nextType });
    patchExercise(exercise.id, { sets: renumber(reordered) });
    haptic(6);
    enqueue(() => {
      const latest = findSet(set.id) ?? set;
      return updateForgeSessionSet(current.id, set.id, { ...toUpdateInput(latest, { set_type: nextType }), position });
    }).catch(() => undefined);
  };

  const addSet = () => {
    const current = sessionRef.current;
    if (!current || !activeExercise) return;
    const last = activeExercise.sets.at(-1);
    const draft: ForgeSessionSetInput = {
      set_type: last?.set_type ?? 'working',
      target_weight_kg: last?.target_weight_kg ?? null,
      target_reps: last?.target_reps ?? 10,
      actual_weight_kg: null,
      actual_reps: null,
      completed: false,
      note: '',
    };
    const temp: ForgeSessionSet = {
      id: `tmp-${crypto.randomUUID()}`, position: activeExercise.sets.length, set_type: draft.set_type,
      target_weight_kg: draft.target_weight_kg ?? null, target_reps: draft.target_reps ?? null,
      actual_weight_kg: null, actual_reps: null, coach_suggested_weight_kg: null, coach_suggested_reps: null, completed: false, note: '',
    };
    patchExercise(activeExercise.id, (exercise) => ({ ...exercise, sets: [...exercise.sets, temp] }));
    haptic(6);
    enqueue(() => addForgeSessionSet(current.id, activeExercise.id, draft), 'Satz konnte nicht hinzugefügt werden.').catch(() => undefined);
  };

  const deleteSet = (set: ForgeSessionSet) => {
    const exercise = exerciseOfSet(set.id);
    if (!exercise) return;
    if (exercise.sets.length <= 1) { showToast('Eine Übung braucht mindestens einen Satz.'); return; }
    // Only one undo at a time: an older pending deletion is committed now.
    Object.keys(pendingDeletes.current).forEach((setId) => { void commitDelete(setId); });
    const index = exercise.sets.findIndex((item) => item.id === set.id);
    patchExercise(exercise.id, (local) => ({ ...local, sets: renumber(local.sets.filter((item) => item.id !== set.id)) }));
    if (setTimers.current[set.id]) { clearTimeout(setTimers.current[set.id]); delete setTimers.current[set.id]; }
    pendingDeletes.current[set.id] = { set, exerciseId: exercise.id, index, timer: setTimeout(() => { void commitDelete(set.id); }, UNDO_WINDOW) };
    setUndo({ setId: set.id });
  };

  const undoDelete = () => {
    if (!undo) return;
    const pending = pendingDeletes.current[undo.setId];
    setUndo(null);
    if (!pending) return;
    clearTimeout(pending.timer);
    delete pendingDeletes.current[undo.setId];
    patchExercise(pending.exerciseId, (exercise) => {
      const sets = [...exercise.sets];
      sets.splice(Math.min(pending.index, sets.length), 0, pending.set);
      return { ...exercise, sets: renumber(sets) };
    });
    haptic(6);
  };

  // ── exercise actions ───────────────────────────────────────────
  const markBusy = (exerciseId: string, busy: boolean) => setBusyExerciseIds((ids) => (busy ? [...ids, exerciseId] : ids.filter((id) => id !== exerciseId)));

  const onNoteChange = (exerciseId: string, value: string) => {
    patchExercise(exerciseId, { session_note: value });
    if (noteTimers.current[exerciseId]) clearTimeout(noteTimers.current[exerciseId]);
    noteTimers.current[exerciseId] = setTimeout(() => { void flushNote(exerciseId); }, NOTE_SAVE_DELAY);
  };

  const onTrainingNoteChange = (value: string) => {
    updateLocal((current) => ({ ...current, training_note: value }));
    if (trainingNoteTimer.current) clearTimeout(trainingNoteTimer.current);
    trainingNoteTimer.current = setTimeout(() => { void flushSessionMeta(); }, NOTE_SAVE_DELAY);
  };

  const onCardio = (done: boolean, minutes: number | null) => {
    updateLocal((current) => ({ ...current, cardio_done: done, cardio_minutes: done ? minutes : null }));
    void flushSessionMeta();
  };

  // Exercises can be created elsewhere while the session runs (library, coach, MCP): the pickers load the
  // library again each time they open and show the known list until it arrives.
  const refreshLibrary = () => { getForgeExercises().then(setLibrary).catch(() => undefined); };
  const openAdd = () => { refreshLibrary(); setAddOpen(true); };

  const addExercise = (exercise: ForgeExercise) => {
    const current = sessionRef.current;
    if (!current) return;
    setAddOpen(false);
    showToast(`${exercise.name} wird hinzugefügt…`);
    const knownIds = new Set(current.exercises.map((item) => item.id));
    flushLocal();
    enqueue(() => addForgeSessionExercise(current.id, {
      exercise_id: exercise.id, machine_profile_id: null, notes: '',
      sets: Array.from({ length: 3 }, () => ({ set_type: 'working' as const, target_weight_kg: null, target_reps: 10, actual_weight_kg: null, actual_reps: null, completed: false, note: '' })),
    }), 'Übung konnte nicht hinzugefügt werden.').then(() => {
      const index = sessionRef.current?.exercises.findIndex((item) => !knownIds.has(item.id)) ?? -1;
      if (index >= 0) { setSlide('left'); setActiveIndex(index); setActiveSetId(null); }
      setToast(null);
    }).catch(() => undefined);
  };

  const replaceExercise = (exerciseId: string, replacement: ForgeExercise) => {
    const current = sessionRef.current;
    if (!current) return;
    setReplaceForId(null);
    markBusy(exerciseId, true);
    haptic(10);
    flushLocal();
    enqueue(() => replaceForgeSessionExercise(current.id, exerciseId, replacement.id), 'Übung konnte nicht ersetzt werden.')
      .catch(() => undefined)
      .finally(() => markBusy(exerciseId, false));
  };

  const removeExercise = () => {
    const current = sessionRef.current;
    if (!current || !activeExercise) return;
    const exerciseId = activeExercise.id;
    setConfirm(null);
    updateLocal((local) => ({ ...local, exercises: local.exercises.filter((item) => item.id !== exerciseId).map((item, position) => ({ ...item, position })) }));
    // Removing the last exercise shows the one before it, not the closing page.
    setActiveIndex((index) => Math.min(index, Math.max(0, current.exercises.length - 2)));
    haptic(15);
    enqueue(() => deleteForgeSessionExercise(current.id, exerciseId), 'Übung konnte nicht entfernt werden.').catch(() => undefined);
  };

  const moveExercise = (from: number, to: number) => {
    const current = sessionRef.current;
    if (!current || to < 0 || to >= current.exercises.length) return;
    const ordered = [...current.exercises];
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    const activeId = current.exercises[activeIndex]?.id;
    commitSession({ ...current, exercises: ordered.map((item, position) => ({ ...item, position })) });
    if (activeId) setActiveIndex(Math.max(0, ordered.findIndex((item) => item.id === activeId)));
    haptic(6);
    enqueue(() => reorderForgeSessionExercises(current.id, ordered.map((item) => item.id)), 'Reihenfolge konnte nicht gespeichert werden.').catch(() => undefined);
  };

  const selectProfile = (profileId: string) => {
    const current = sessionRef.current;
    if (!current || !activeExercise || activeExercise.machine_profile_id === profileId) { setProfileSheetOpen(false); return; }
    const exerciseId = activeExercise.id;
    setProfileSheetOpen(false);
    markBusy(exerciseId, true);
    flushLocal();
    enqueue(() => updateForgeSessionExercise(current.id, exerciseId, { machine_profile_id: profileId }), 'Geräteprofil konnte nicht gewechselt werden.')
      .catch(() => undefined)
      .finally(() => markBusy(exerciseId, false));
  };

  // ── chat ───────────────────────────────────────────────────────
  const sendChat = (message: string) => {
    const current = sessionRef.current;
    if (!current) return;
    const tempId = `tmp-${crypto.randomUUID()}`;
    updateLocal((local) => ({ ...local, messages: [...local.messages, { id: tempId, role: 'user', content: message, proposed_action: null, action_status: null, created_at: new Date().toISOString() }] }));
    setChatSending(true);
    // The agent may take a while; it runs outside the write queue so sets stay instant.
    sendForgeSessionChat(current.id, message)
      .then((server) => updateLocal((local) => ({ ...local, messages: server.messages })))
      .catch((caught: unknown) => {
        updateLocal((local) => ({ ...local, messages: local.messages.filter((item) => item.id !== tempId) }));
        showToast(errorMessage(caught, 'Der Coach ist gerade nicht erreichbar.'));
      })
      .finally(() => setChatSending(false));
  };

  const applyAction = (messageId: string) => {
    const current = sessionRef.current;
    if (!current) return;
    setApplyingId(messageId);
    // Pending edits go first so the proposal is applied to what the user actually logged.
    flushLocal();
    enqueue(() => applyForgeSessionAction(current.id, messageId), 'Vorschlag konnte nicht übernommen werden.')
      .then(() => haptic(12))
      .catch(() => undefined)
      .finally(() => setApplyingId(null));
  };

  const dismissAction = (messageId: string) => {
    const current = sessionRef.current;
    if (!current) return;
    updateLocal((local) => ({ ...local, messages: local.messages.map((item) => (item.id === messageId ? { ...item, action_status: 'dismissed' } : item)) }));
    enqueue(() => dismissForgeSessionAction(current.id, messageId)).catch(() => undefined);
  };

  // ── finishing ──────────────────────────────────────────────────
  const loadPlanChanges = useCallback(async () => {
    const id = sessionRef.current?.id;
    if (!id) return null;
    const changes = await getForgeSessionPlanChanges(id);
    if (sessionRef.current) setPlanCheck({ structure: structureOf(sessionRef.current), changes });
    return changes;
  }, []);

  // Asked ahead whenever the workout moves away from the plan, so the closing page is complete when it opens.
  const running = session?.status === 'active' && !loading;
  const structure = session ? structureOf(session) : '';
  const closing = session !== null && activeIndex >= session.exercises.length;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => {
      (closing ? flushAll() : mutationQueue.current).then(loadPlanChanges).catch(() => undefined);
    }, closing ? 0 : 700);
    return () => clearTimeout(timer);
  }, [running, structure, closing, flushAll, loadPlanChanges]);

  const finish = async () => {
    const current = sessionRef.current;
    if (!current || finishing) return;
    setFinishing(true);
    setToast(null);
    haptic([20, 60, 20, 60, 40]);
    let changes = planCheck?.structure === structureOf(current) ? planCheck.changes : null;
    if (!changes) {
      try {
        await flushAll();
        changes = await loadPlanChanges();
      } catch (caught: unknown) {
        showToast(errorMessage(caught, 'Der Vergleich mit dem Plan hat nicht geklappt.'));
        setFinishing(false);
        return;
      }
      // The question about the plan was not on the page yet: it has to be seen before the workout ends.
      if (changes?.has_changes) { setFinishing(false); return; }
    }
    const takeOver = Boolean(changes?.has_changes && changes.can_apply && intoPlan);
    saved.current = false; leaveOnceSaved.current = false;
    completion.current = flushAll().then(() => enqueue(() => completeForgeSession(current.id, takeOver), 'Das Training konnte nicht beendet werden.'));
    setStory({ from: finishButton.current?.getBoundingClientRect() ?? null });
    try {
      await completion.current;
      saved.current = true;
      refreshNavStatus();
      warm('/dashboard');
      if (leaveOnceSaved.current) navigate('/dashboard', { replace: true });
    } catch {
      // Nothing is lost: back on the page, with the reason in a toast.
      setStory(null);
      setFinishing(false);
    }
  };

  const discard = async () => {
    const current = sessionRef.current;
    if (!current) return;
    setConfirm(null);
    Object.values(setTimers.current).forEach(clearTimeout); setTimers.current = {};
    Object.values(noteTimers.current).forEach(clearTimeout); noteTimers.current = {};
    if (trainingNoteTimer.current) { clearTimeout(trainingNoteTimer.current); trainingNoteTimer.current = null; }
    Object.values(pendingDeletes.current).forEach((pending) => clearTimeout(pending.timer)); pendingDeletes.current = {};
    try {
      await mutationQueue.current;
      await deleteForgeSession(current.id);
      sessionRef.current = null;
      refreshNavStatus();
      navigate('/dashboard', { replace: true });
    } catch (caught: unknown) {
      showToast(errorMessage(caught, 'Das Training konnte nicht verworfen werden.'));
    }
  };

  const leave = () => {
    void flushAll();
    goBack();
  };

  const toggleEditing = async () => {
    if (!editingRef.current) {
      editingRef.current = true;
      setEditing(true);
      return;
    }
    await flushAll();
    editingRef.current = false;
    setEditing(false);
    setActiveSetId(null);
  };

  // ── render ─────────────────────────────────────────────────────
  if (loading && (preparing || starting)) return <ForgeSessionLoader preparing={preparing} progress={coachingProgress} name={session?.name} />;
  if (loading || !session) return <PageLoad id="session" data={undefined} error={loading ? null : loadError} onRetry={() => setAttempt((value) => value + 1)} cards={FIRST_CARDS}>{() => null}</PageLoad>;

  const active = session.status === 'active' || finishing;
  const editable = active || editing;
  const allSets = session.exercises.flatMap((exercise) => exercise.sets);
  const completedSets = allSets.filter((set) => set.completed).length;
  const progress = allSets.length ? completedSets / allSets.length : 0;
  // Heat of the forge: the bar glows hotter with the workout, the card with its exercise.
  const exerciseHeat = activeExercise?.sets.length ? activeExercise.sets.filter((set) => set.completed).length / activeExercise.sets.length : 0;
  const cardGlow = active && exerciseHeat > 0
    ? { borderColor: heatColor(0.25 + exerciseHeat * 0.6, 0.35 + exerciseHeat * 0.35), boxShadow: `0 0 ${Math.round(exerciseHeat * (14 + progress * 26))}px -6px ${heatColor(0.3 + exerciseHeat * 0.55, 0.45)}` }
    : { borderColor: `${ACCENT}26` };
  const decision = activeExercise ? coachDecisionFor(session, activeExercise) : null;
  // The heavier weight is asked for once warmed up and before the first working set is done.
  const increase = activeExercise ? coachIncreaseFor(session, activeExercise) : null;
  const increaseOpen = active && increase?.status === 'open';
  const warmedUp = Boolean(activeExercise?.sets.every((set) => set.set_type !== 'warmup' || set.completed));
  const workingStarted = Boolean(activeExercise?.sets.some((set) => set.set_type === 'working' && set.completed));
  const askIncrease = increaseOpen && warmedUp && !workingStarted;
  const lastWarmupIndex = activeExercise ? activeExercise.sets.map((set) => set.set_type).lastIndexOf('warmup') : -1;
  const exerciseBusy = activeExercise ? busyExerciseIds.includes(activeExercise.id) : false;
  const exerciseCoaching = activeExercise ? coachingIds.includes(activeExercise.id) : false;
  const coachingError = activeExercise ? coachingErrors[activeExercise.id] : undefined;
  const canPickProfile = Boolean(activeExercise?.source_exercise_id && (activeExercise.equipment === 'machine' || activeExercise.equipment === 'cable'));
  const nextIndex = nextExerciseIndex(session.exercises, activeIndex);
  const nextExercise = session.exercises[nextIndex];
  const onWrapUp = activeIndex >= session.exercises.length;
  const allDone = allSets.length > 0 && completedSets === allSets.length;
  const isLastExercise = activeIndex === session.exercises.length - 1;
  const replaceTarget = session.exercises.find((exercise) => exercise.id === replaceForId) ?? null;
  const setLabels = activeExercise
    ? activeExercise.sets.map((_set, index) => String(activeExercise.sets.slice(0, index + 1).filter((item) => item.set_type === 'working').length || ''))
    : [];

  return <PageLoad id="session" data={session.id} cards={FIRST_CARDS}>{() => <div className="space-y-4 pb-24">
    {/* ── header ── */}
    <header className={entrance === 'idle' ? 'forge-anim' : 'forge-entrance-header'}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={leave} aria-label="Zurück" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><ArrowLeft size={19} /></button>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em]" style={{ color: ACCENT }}>{active ? 'Live Session' : editing ? 'Wird automatisch gespeichert' : new Date(session.started_at).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="recap-display mt-1.5 truncate text-[30px] leading-[1.12]" style={{ color: active ? heatColor(0.75 + progress * 0.25) : TEXT, transition: 'color 0.8s' }}>{session.name}</h1>
          {session.description && <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug" style={{ color: DIM }}>{session.description}</p>}
        </div>
        {active && <div className="text-right">
          <p className="text-[18px] font-semibold tabular-nums" style={{ color: TEXT }} aria-label="Trainingsdauer">{formatClock(session.started_at, session.completed_at, now)}</p>
          <p className="text-[11px] tabular-nums" style={{ color: DIM }}>{completedSets}/{allSets.length} Sätze</p>
        </div>}
      </div>
      {/* The bar runs towards the flag: the way to the closing page, glowing once every set is in. */}
      {active && <div className="mt-2 flex items-center gap-3">
        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.07)' }} role="progressbar" aria-valuemin={0} aria-valuemax={allSets.length} aria-valuenow={completedSets} aria-label="Fortschritt">
          <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: `linear-gradient(90deg, ${heatColor(0.2)}, ${heatColor(0.15 + progress * 0.85)})`, boxShadow: `0 0 ${4 + progress * 12}px ${heatColor(progress, 0.2 + progress * 0.45)}`, transition: 'width 0.5s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.5s' }} />
        </div>
        <button type="button" onClick={() => goTo(session.exercises.length)} aria-current={onWrapUp || undefined} className="tap hit relative session-flag" data-lit={allDone && !onWrapUp || undefined}><Flag size={13} />Beenden</button>
      </div>}
      {!active && <div className="mt-4 px-1">
        <SessionFacts session={session} now={now} />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={(event) => setStory({ from: event.currentTarget.getBoundingClientRect() })} className="tap session-action"><Hammer size={15} />Story ansehen</button>
          <button type="button" onClick={() => void toggleEditing()} className="tap session-action" data-on={editing || undefined}>
            <SwapLabel id={editing ? 'done' : 'edit'} text={editing ? 'Fertig' : 'Bearbeiten'} icon={editing ? <Check size={16} strokeWidth={2.6} /> : <Pencil size={14} />} />
          </button>
        </div>
      </div>}
    </header>

    {active && startCoachingError && !session.start_coaching && <div className="forge-msg-in flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>
      <p className="flex-1 text-[12px]" style={{ color: '#fca5a5' }}>{startCoachingError}</p>
      <button type="button" onClick={() => void prepareCoaching(session.id)} disabled={preparing} className="tap flex h-10 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium relative hit" style={{ color: ACCENT, border: `1px solid ${ACCENT}44` }}>{preparing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}Erneut</button>
    </div>}

    {/* ── exercise navigation ── */}
      <nav className="flex items-center gap-2" aria-label="Übungen">
        <button type="button" onClick={() => goTo(activeIndex - 1)} disabled={activeIndex === 0} aria-label="Vorherige Übung" className="tap flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-25" style={{ color: ACCENT, background: 'rgba(255,247,235,0.05)' }}><ChevronLeft size={22} /></button>
        <button type="button" onClick={() => setOverviewOpen(true)} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-[13px]" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${BORDER}` }}>
          {onWrapUp ? <><Flag size={15} style={{ color: ACCENT }} />{active ? 'Abschluss' : 'Notiz'}</> : <><ListOrdered size={15} style={{ color: ACCENT }} />Übung {activeIndex + 1} von {session.exercises.length}</>}
          <span className="ml-1 flex items-center gap-1" aria-hidden="true">
            {session.exercises.map((exercise, index) => <span key={exercise.id} className="h-1.5 rounded-full" style={{ width: index === activeIndex ? 14 : 6, background: exerciseDone(exercise) ? (active ? heatColor(0.35 + (0.65 * (index + 1)) / session.exercises.length) : ACCENT) : index === activeIndex ? 'rgba(255,160,77,0.7)' : 'rgba(255,247,235,0.15)', transition: 'all 0.25s' }} />)}
            <span className="h-1.5 rounded-sm" style={{ width: onWrapUp ? 14 : 6, background: onWrapUp ? 'rgba(255,160,77,0.7)' : session.training_note || session.cardio_done ? ACCENT : 'transparent', border: `1px solid ${onWrapUp || session.training_note || session.cardio_done ? 'transparent' : 'rgba(255,247,235,0.25)'}`, transition: 'all 0.25s' }} />
          </span>
        </button>
        <button type="button" onClick={() => goTo(activeIndex + 1)} disabled={activeIndex >= session.exercises.length} aria-label={isLastExercise ? (active ? 'Zum Abschluss' : 'Zur Notiz') : 'Nächste Übung'} className="tap flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-25" style={{ color: ACCENT, background: 'rgba(255,247,235,0.05)' }}><ChevronRight size={22} /></button>
      </nav>

      {onWrapUp && <div key="wrap-up" className={slide === 'left' ? 'forge-slide-left' : 'forge-anim'}>
        <SessionWrapUp
          session={session}
          now={now}
          active={active}
          editable={editable}
          finishing={finishing}
          changes={planCheck?.structure === structure || finishing ? planCheck?.changes ?? null : null}
          intoPlan={intoPlan}
          finishButton={finishButton}
          onIntoPlan={setIntoPlan}
          onJump={goTo}
          onNoteChange={onTrainingNoteChange}
          onNoteBlur={() => { if (trainingNoteTimer.current) void flushSessionMeta(); }}
          onCardio={onCardio}
          onFinish={() => void finish()}
          onDiscard={() => setConfirm('discard')}
        />
      </div>}

      {activeExercise && <section key={activeExercise.id} className={`card-forge relative overflow-hidden ${entrance !== 'idle' ? 'forge-entrance-card' : slide === 'left' ? 'forge-slide-left' : slide === 'right' ? 'forge-slide-right' : 'forge-anim'}`} style={entrance !== 'idle' ? undefined : { ...cardGlow, transition: 'border-color 0.6s, box-shadow 0.6s' }}>
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 h-0 w-0">{entrance === 'impact' && <SparkBurst level={4} />}</span>
        <div className="flex items-start gap-3 p-4 pb-4">
          <div className="min-w-0 flex-1">
            <h2 className="recap-display pt-1 text-[30px] leading-[1.02]" style={{ color: TEXT }}>{activeExercise.name}</h2>
            {canPickProfile && (active || activeExercise.machine_profile_name) ? <button type="button" disabled={!active || exerciseBusy} onClick={() => setProfileSheetOpen(true)} className="tap mt-2.5 flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium disabled:opacity-60" style={{ color: ACCENT, background: 'rgba(255,160,77,0.08)', border: `1px solid ${ACCENT}33` }}>
              {exerciseBusy && <Loader2 size={12} className="animate-spin" />}{activeExercise.machine_profile_name ?? (profileOptions.length ? 'Gerät wählen' : 'Kein Geräteprofil')}<ChevronDown size={13} />
            </button> : <p className="mt-2 text-[12px]" style={{ color: DIM }}>{muscleLabel(activeExercise.primary_muscle_group)}</p>}
          </div>
          {active && <button type="button" onClick={() => setMenuOpen(true)} aria-label="Übungsoptionen" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><MoreHorizontal size={20} /></button>}
        </div>

        {rankRow && <RankStrip row={rankRow} todaySets={activeExercise.sets} live={session.status === 'active'}
          onReading={(reading) => { void setRankReading(rankRow.exercise_id, reading).then(loadRanks).catch(() => undefined); }} />}

        {(decision || exerciseCoaching || coachingError) && <aside className="forge-coach-detail mx-4 mb-3 rounded-2xl p-3.5" style={{ background: 'rgba(255,160,77,0.075)', border: `1px solid ${ACCENT}33` }} aria-live="polite">
          <div className="flex items-start gap-2.5">
            <BrainCircuit className="mt-0.5 shrink-0" size={16} style={{ color: ACCENT }} />
            {exerciseCoaching ? <div className="flex-1 space-y-1.5" aria-label="Coach plant diese Übung"><div className="forge-skeleton h-3 w-11/12 rounded" /><div className="forge-skeleton h-3 w-3/4 rounded" /><p className="pt-0.5 text-[11px]" style={{ color: DIM }}>Coach plant diese Übung…</p></div>
              : coachingError ? <div className="flex flex-1 items-center gap-2"><p className="flex-1 text-[12px]" style={{ color: DIM }}>{coachingError}</p><button type="button" onClick={() => retryCoaching(activeExercise.id)} className="tap flex h-9 items-center gap-1 rounded-lg px-2.5 text-[11px] relative hit" style={{ color: ACCENT }}><RefreshCw size={13} />Erneut</button></div>
                : <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.85)' }}>{decision}</p>
                  {increaseOpen && increase && !askIncrease && !workingStarted && <p className="mt-1.5 text-[12px]" style={{ color: ACCENT }}>Vorschlag {formatKg(increase.weight_kg)} kg · du entscheidest nach dem Aufwärmen</p>}
                </div>}
          </div>
        </aside>}

        <div className="grid items-center gap-1.5 px-[21px] pb-1.5 text-[10px] uppercase tracking-wider" style={{ gridTemplateColumns: SET_ROW_COLUMNS, color: 'rgba(242,236,226,0.35)' }}>
          <span>Satz</span><span className="text-center">kg</span><span className="text-center">Wdh.</span><span />
        </div>
        <div className="space-y-1.5 px-3">
          {askIncrease && increase && lastWarmupIndex < 0 && <IncreasePrompt increase={increase} busy={decidingIncrease === activeExercise.id} onDecide={(accept) => decideIncrease(activeExercise, accept)} />}
          {activeExercise.sets.map((set, index) => {
            const row = <SetRow
              key={set.id}
              set={set}
              label={setLabels[index]}
              exercise={activeExercise}
              active={expandedSetId === set.id}
              readOnly={!editable || exerciseBusy}
              pending={isTempId(set.id)}
              justChecked={justCheckedId === set.id}
              burst={burst?.setId === set.id ? burst.level : null}
              weightDraft={weightDrafts[set.id]}
              onActivate={() => setActiveSetId(set.id)}
              onWeightInput={(raw) => onWeightInput(set, raw)}
              onWeightPick={(value) => onWeightPick(set, value)}
              onWeightBlur={() => onWeightBlur(set)}
              onReps={(value) => onReps(set, value)}
              onToggle={() => toggleSet(set)}
              onDelete={() => deleteSet(set)}
              onToggleType={() => toggleSetType(set)}
            />;
            if (!(askIncrease && increase && index === lastWarmupIndex)) return row;
            return <div key={set.id} className="space-y-1.5">{row}<IncreasePrompt increase={increase} busy={decidingIncrease === activeExercise.id} onDecide={(accept) => decideIncrease(activeExercise, accept)} /></div>;
          })}
        </div>

        {editable && <div className="px-3 pt-2">
          <button type="button" onClick={addSet} disabled={exerciseBusy} className="tap flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-medium disabled:opacity-50" style={{ color: ACCENT, border: `1px dashed ${ACCENT}55` }}><Plus size={16} />Satz hinzufügen</button>
        </div>}

        {active && exerciseDone(activeExercise) && <div className="forge-msg-in px-3 pb-1 pt-3">
          <button type="button" onClick={() => goTo(nextIndex)} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold" style={FORGE_BUTTON}>{nextExercise ? `Weiter: ${nextExercise.name}` : 'Zum Abschluss'}<ArrowRight size={17} /></button>
        </div>}

        {activeExercise.source_exercise_id && <div className="px-3 pb-3 pt-3">
          <ExerciseStatsCard exerciseId={activeExercise.source_exercise_id} machineProfileId={activeExercise.machine_profile_id} todaySets={activeExercise.sets} sessionId={session.id} completedAt={session.status === 'completed' ? session.completed_at : null} />
        </div>}

        <div className="p-3 pt-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium" style={{ color: DIM }}>Notiz zur Übung</span>
            <textarea
              value={activeExercise.session_note ?? ''}
              disabled={!editable}
              rows={2}
              maxLength={2000}
              onChange={(event) => onNoteChange(activeExercise.id, event.target.value)}
              onBlur={() => { if (noteTimers.current[activeExercise.id]) void flushNote(activeExercise.id); }}
              placeholder="z. B. Schulter zwickt, Form unsauber, Gerät besetzt…"
              className="input-forge min-h-[64px] resize-y text-[13.5px] leading-relaxed"
            />
          </label>
          <p className="mt-1 text-[10.5px]" style={{ color: 'rgba(242,236,226,0.32)' }}>Der Coach sieht diese Notiz bei künftigen Vorschlägen.</p>
        </div>
      </section>}

    {active && (!onWrapUp || session.exercises.length === 0) && <button type="button" onClick={openAdd} className="card-forge tap flex h-12 w-full items-center justify-center gap-2 text-[13px] font-medium" style={{ color: ACCENT }}><CirclePlus size={16} />Übung hinzufügen</button>}

    {/* ── floating coach ── */}
    {active && !onWrapUp && <button type="button" onClick={() => setChatOpen(true)} className="forge-fab tap fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] right-4 z-30 flex h-14 items-center gap-2 rounded-full pl-4 pr-5 text-[14px] font-semibold" style={{ color: ACCENT, background: 'rgba(30,24,18,0.94)', border: '1px solid rgba(255,160,77,0.38)', backdropFilter: 'blur(12px)', boxShadow: '0 10px 30px -8px rgba(0,0,0,0.7), 0 0 22px -8px rgba(255,140,40,0.5)' }} aria-label="Session-Coach öffnen">
      {chatSending ? <Loader2 size={18} className="animate-spin" /> : <CoachIcon active size={20} />}Coach
    </button>}

    {/* ── toasts ── */}
    {(undo || toast) && <ToastArea bottom="calc(150px + env(safe-area-inset-bottom, 0px))">
      {undo && <ForgeToast key={undo.setId} title="Satz gelöscht" action={{ label: 'Rückgängig', onClick: undoDelete }} onDismiss={() => setUndo(null)} duration={UNDO_WINDOW} />}
      {toast && <ForgeToast tone="error" title={toast} onDismiss={() => setToast(null)} />}
    </ToastArea>}

    {/* ── sheets & dialogs ── */}
    <AnimatePresence>{briefOpen && session.start_coaching && <SessionIntro
      name={session.name}
      headline={session.start_coaching.headline}
      focus={session.start_coaching.session_focus}
      exercises={session.exercises.map((exercise) => exercise.name)}
      onStart={closeBrief}
    />}</AnimatePresence>

    {record && <RecordStrike key={record.id} record={record} />}

    {story && (finishing || session.status === 'completed') && <SessionStoryPlayer from={story.from} cover={storyCover(session)} load={loadStory} loadTexts={loadStoryTexts} onClose={closeStory} />}

    {menuOpen && activeExercise && <ForgeSheet label="Übungsoptionen" onClose={() => setMenuOpen(false)}>
      <p className="px-1 pb-3 text-[15px] font-semibold" style={{ color: TEXT }}>{activeExercise.name}</p>
      <div className="space-y-1.5">
        {[
          { icon: <Replace size={18} />, label: 'Übung ersetzen', hint: 'Satzstruktur bleibt, der Coach plant neu', onClick: () => { setMenuOpen(false); refreshLibrary(); setReplaceForId(activeExercise.id); } },
          { icon: <ListOrdered size={18} />, label: 'Reihenfolge ändern', hint: 'Alle Übungen im Überblick', onClick: () => { setMenuOpen(false); setOverviewOpen(true); } },
          { icon: <Trash2 size={18} />, label: 'Aus Session entfernen', hint: 'Eingetragene Sätze dieser Übung gehen verloren', danger: true, onClick: () => { setMenuOpen(false); setConfirm('remove-exercise'); } },
        ].map((item) => <button key={item.label} type="button" onClick={item.onClick} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: item.danger ? '#fca5a5' : TEXT }}>
          <span style={{ color: item.danger ? '#f87171' : ACCENT }}>{item.icon}</span>
          <span><span className="block text-[14px] font-medium">{item.label}</span><span className="mt-0.5 block text-[11px]" style={{ color: DIM }}>{item.hint}</span></span>
        </button>)}
      </div>
    </ForgeSheet>}

    {profileSheetOpen && activeExercise && <ForgeSheet label="Geräteprofil wählen" onClose={() => setProfileSheetOpen(false)}>
      <p className="px-1 pb-3 text-[15px] font-semibold" style={{ color: TEXT }}>Geräteprofil</p>
      <div className="space-y-1.5" role="listbox" aria-label="Geräteprofile">
        {profileOptions.map((profile) => {
          const selected = profile.id === activeExercise.machine_profile_id;
          const kind = profileKind(profile);
          return <button key={profile.id} type="button" role="option" aria-selected={selected} onClick={() => selectProfile(profile.id)} className="tap flex w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left" style={{ background: selected ? 'rgba(255,160,77,0.1)' : 'rgba(255,247,235,0.03)', border: `1px solid ${selected ? `${ACCENT}66` : BORDER}` }}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium" style={{ color: selected ? ACCENT : TEXT }}>{profile.name}</span>
              {kind && <span className="mt-0.5 block truncate text-[11px]" style={{ color: DIM }}>{kind}</span>}
              {profile.available_weights_kg.length > 0
                ? <span className="mt-2 flex items-center gap-3">
                  <WeightStack weights={profile.available_weights_kg} />
                  <span className="text-[12px] font-medium tabular-nums" style={{ color: '#ffd38f' }}>{weightSummary(profile.available_weights_kg)}</span>
                </span>
                : <span className="mt-1 block text-[11px]" style={{ color: DIM }}>Ohne Gewichtsliste</span>}
            </span>
            {selected && <Check size={17} className="shrink-0" style={{ color: ACCENT }} />}
          </button>;
        })}
        {!profileOptions.length && <p className="text-[12px]" style={{ color: DIM }}>Noch keine Geräteprofile. Der Coach kann dir eins anlegen.</p>}
      </div>
    </ForgeSheet>}

    {addOpen && <ExercisePickerSheet
      title="Übung hinzufügen"
      exercises={library}
      disabledIds={session.exercises.map((exercise) => exercise.source_exercise_id).filter((id): id is string => Boolean(id))}
      disabledLabel="In Session"
      onExerciseCreated={(exercise) => setLibrary((current) => [...current, exercise])}
      onPick={addExercise}
      onClose={() => setAddOpen(false)}
    />}

    {replaceTarget && <ExercisePickerSheet
      title={`${replaceTarget.name} ersetzen`}
      exercises={library}
      disabledIds={replaceTarget.source_exercise_id ? [replaceTarget.source_exercise_id] : []}
      disabledLabel="Aktuell"
      preferMuscle={replaceTarget.primary_muscle_group}
      onExerciseCreated={(exercise) => setLibrary((current) => [...current, exercise])}
      onPick={(exercise) => replaceExercise(replaceTarget.id, exercise)}
      onClose={() => setReplaceForId(null)}
    />}

    {overviewOpen && <ExerciseOverviewSheet exercises={session.exercises} activeIndex={activeIndex} readOnly={!active} onJump={(index) => { setOverviewOpen(false); goTo(index); }} onMove={moveExercise} onClose={() => setOverviewOpen(false)} />}

    {chatOpen && <SessionCoachSheet session={session} sending={chatSending} applyingId={applyingId} context={activeExercise?.name ?? null} onSend={sendChat} onApply={applyAction} onDismiss={dismissAction} onClose={() => setChatOpen(false)} />}

    <ConfirmDialog
      open={confirm !== null}
      destructive
      title={confirm === 'remove-exercise' ? 'Übung entfernen?' : 'Training verwerfen?'}
      description={confirm === 'remove-exercise' ? `${activeExercise?.name ?? 'Die Übung'} und ihre eingetragenen Sätze werden aus dieser Session entfernt.` : 'Bereits eingetragene Sätze gehen verloren und können nicht wiederhergestellt werden.'}
      confirmLabel={confirm === 'remove-exercise' ? 'Entfernen' : 'Verwerfen'}
      onCancel={() => setConfirm(null)}
      onConfirm={() => { if (confirm === 'remove-exercise') removeExercise(); else void discard(); }}
    />
  </div>}</PageLoad>;
}
