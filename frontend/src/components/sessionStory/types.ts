import type { RecapComparison, RecapRecord } from '../recap/types';

/** One set as logged; weight null for bodyweight. */
export interface StorySet { weight_kg: number | null; reps: number }

/** Best set by estimated 1RM (bodyweight: most reps). */
export interface StoryBest { weight_kg: number | null; reps: number; e1rm_kg: number | null }

export interface StoryExercise {
  name: string;
  sets: StorySet[];
  best: StoryBest | null;
  /** Best set the last time this exercise (same machine profile) was trained. */
  last: (StoryBest & { date: string }) | null;
  /** up / down / same against last time (±1 % band), new = never trained before. */
  verdict: 'up' | 'down' | 'same' | 'new' | 'none';
  change_pct: number | null;
}

export interface StoryMuscle {
  muscle: string;
  /** Effective sets today and this week so far, today included (primary muscle's group 1, other named groups ½). */
  today: number;
  week: number;
  /** Since the volume curve: group token, the week's point on the curve, the next set's gain, zone and parts. */
  group?: string;
  share?: number;
  next_gain?: number;
  zone?: 'wenig' | 'wirksam' | 'stark' | 'gesättigt';
  parts?: { part: string; label: string; sets: number }[];
  /** Before the curve (older stories). */
  mev?: number;
  mav_low?: number;
  mav_high?: number;
}

/** The story after a workout, as `GET /api/forge/sessions/{id}/story` delivers it. */
export interface SessionStory {
  session: { id: string; name: string; date: string; duration_min: number; cardio_minutes: number | null; exercises: number; sets: number; reps: number };
  week: { start: string; session_number: number };
  volume_kg: number;
  /** The same routine last time (ad-hoc sessions: the same name). */
  previous: { date: string; volume_kg: number; duration_min: number } | null;
  heaviest: { exercise: string; weight_kg: number; reps: number } | null;
  records: RecapRecord[];
  exercises: StoryExercise[];
  muscles: StoryMuscle[];
  comparison: RecapComparison | null;
  /** Written by the LLM; empty when it was not available. */
  headline: string;
  coach: string;
  /** The texts are not written yet: fetch them with `GET …/story/texts` while the story plays. */
  texts_pending?: boolean;
}

/** The LLM's part of the story, as `GET /api/forge/sessions/{id}/story/texts` delivers it. */
export type SessionStoryTexts = Pick<SessionStory, 'headline' | 'coach' | 'comparison'>;
