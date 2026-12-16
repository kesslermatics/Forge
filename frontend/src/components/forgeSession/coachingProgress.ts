import type { ForgeCoachingStepId, ForgeCoachingStreamEvent } from '../../api/api';

export type StepStatus = 'pending' | 'active' | 'done';

export interface CoachingProgress {
  steps: Record<ForgeCoachingStepId, { status: StepStatus; detail?: string; startedAt?: number }>;
  ai: { phase: 'thinking' | 'writing'; attempt: number; doneExercises: number; totalExercises: number; doneSets: number; totalSets: number } | null;
  retries: number;
  startedAt: number;
}

export const COACHING_STEPS: Array<{ id: ForgeCoachingStepId; label: string }> = [
  { id: 'profiles', label: 'Session & Geräte laden' },
  { id: 'nutrition', label: 'Ernährung der letzten Tage' },
  { id: 'history', label: 'Trainingsverlauf auswerten' },
  { id: 'ai', label: 'Deine Sätze werden geschmiedet' },
  { id: 'save', label: 'Ziele speichern' },
];

export const initialCoachingProgress = (now: number): CoachingProgress => ({
  steps: { profiles: { status: 'pending' }, nutrition: { status: 'pending' }, history: { status: 'pending' }, ai: { status: 'pending' }, save: { status: 'pending' } },
  ai: null,
  retries: 0,
  startedAt: now,
});

/**
 * Pure reducer for the server's preparation events. A reconnecting page gets the events so far replayed
 * onto the progress it already shows, so a step never goes back from done and keeps its start time.
 */
export const applyCoachingEvent = (progress: CoachingProgress, event: ForgeCoachingStreamEvent, now: number): CoachingProgress => {
  if (event.type === 'step') {
    const previous = progress.steps[event.id];
    if (previous.status === 'done' && event.status === 'active') return progress;
    return {
      ...progress,
      steps: {
        ...progress.steps,
        [event.id]: { status: event.status, detail: event.detail ?? previous.detail, startedAt: event.status === 'active' && previous.status === 'pending' ? now : previous.startedAt },
      },
    };
  }
  if (event.type === 'ai') {
    const previous = progress.ai;
    if (event.phase === 'thinking') {
      return { ...progress, ai: { phase: 'thinking', attempt: event.attempt, doneExercises: 0, totalExercises: previous?.totalExercises ?? 0, doneSets: 0, totalSets: previous?.totalSets ?? 0 } };
    }
    return { ...progress, ai: { phase: 'writing', attempt: event.attempt, doneExercises: event.done_exercises, totalExercises: event.total_exercises, doneSets: event.done_sets, totalSets: event.total_sets } };
  }
  if (event.type === 'retry') return { ...progress, retries: progress.retries + 1 };
  return progress;
};

/** Share of the preparation each step stands for; the AI writing the sets is most of the wait. */
const STEP_WEIGHTS: Record<ForgeCoachingStepId, number> = { profiles: 0.08, nutrition: 0.08, history: 0.14, ai: 0.6, save: 0.1 };
/** While the AI is still thinking it creeps towards this share of its step, never further. */
const THINKING_SHARE = 0.2;
const THINKING_HALF_LIFE_MS = 6000;

/**
 * How far the preparation is, 0 … 1, from the real server steps. Without stream events (plain
 * loading or the fallback request) it rises slowly with time and never quite arrives.
 */
export const preparationHeat = (progress: CoachingProgress | null | undefined, startedAt: number, now: number): number => {
  if (!progress) return 0.9 * (1 - Math.exp(-(now - startedAt) / 8000));
  let heat = 0;
  for (const { id } of COACHING_STEPS) {
    const step = progress.steps[id];
    const weight = STEP_WEIGHTS[id];
    if (step.status === 'done') heat += weight;
    else if (step.status === 'active') {
      if (id !== 'ai') heat += weight * 0.4;
      else if (progress.ai?.phase === 'writing') {
        const total = progress.ai.totalExercises + progress.ai.totalSets;
        const done = progress.ai.doneExercises + progress.ai.doneSets;
        heat += weight * (THINKING_SHARE + (1 - THINKING_SHARE) * (total ? done / total : 0));
      } else {
        const waited = now - (step.startedAt ?? now);
        heat += weight * THINKING_SHARE * (1 - Math.pow(0.5, waited / THINKING_HALF_LIFE_MS));
      }
    }
  }
  return Math.min(1, heat);
};
