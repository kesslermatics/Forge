/**
 * The weekly recap as the backend delivers it (step 3): numbers are computed in Python,
 * `headline`, `coach` and the proposal reasons are written by the LLM.
 * Dates are ISO strings (YYYY-MM-DD), weights in kg, energy in kcal per day.
 */

export type Confidence = 'high' | 'medium' | 'low';
export type Phase = 'cut' | 'maintain' | 'bulk';

export interface RecapTrainingDay {
  date: string;
  /** Name of the session trained that day; null on a rest day. */
  session: string | null;
}

export interface RecapRecord {
  exercise: string;
  weight_kg: number;
  reps: number;
  /** Estimated one-rep max of this set and the best one before this week. */
  e1rm_kg: number;
  previous_e1rm_kg: number;
}

export interface RecapMuscle {
  /** German label; every counted muscle group is listed, also untrained ones (sets 0). */
  muscle: string;
  /** Effective working sets this week (primary muscle's group 1, other named groups ½). */
  sets: number;
  /** Since the volume curve: group token, point on the curve, the next set's gain, zone and the parts trained. */
  group?: string;
  share?: number;
  next_gain?: number;
  zone?: 'wenig' | 'wirksam' | 'stark' | 'gesättigt';
  parts?: { part: string; label: string; sets: number }[];
  /** Before the curve: Israetel's landmarks (old recaps still carry them; the curve is computed from `sets`). */
  mev?: number;
  mav_low?: number;
  mav_high?: number;
}

/** Written by the LLM: a new everyday object each week; the backend computes `count` from `unit_kg`. */
export interface RecapComparison {
  count: number;
  singular: string;
  plural: string;
  unit_kg: number;
}

/** One hook fact for the cover, picked by the LLM from facts computed in Python. */
export interface RecapHook {
  value: string;
  label: string;
}

/** Food facts of the week, all computed from the diary entries. */
export interface RecapFood {
  /** Most tracked foods, most frequent first (up to 5). */
  top_foods: { name: string; times: number; kcal: number }[];
  biggest_meal: { meal: string; date: string; kcal: number } | null;
  protein_source: { name: string; protein_g: number } | null;
  latest_entry: { name: string; date: string; time: string } | null;
  /** Foods tracked for the first time ever. */
  new_foods: number;
  /** Days in a row with at least one entry, up to the end of this week. */
  streak_days: number;
  week_kcal: number;
}

export interface RecapWeightPoint {
  date: string;
  /** Morning weight; null when there was no weigh-in. */
  kg: number | null;
  trend_kg: number;
}

export interface RecapProposal {
  id: string;
  kind: 'kcal' | 'protein' | 'target_date' | 'diet_break';
  label: string;
  from: string;
  to: string;
  reason: string;
}

export interface WeeklyRecap {
  week: { number: number; start: string; end: string };
  phase: Phase;
  headline: string;
  /** Three hook facts for the cover; without them the cover shows a summary sentence. */
  hooks: RecapHook[];
  training: {
    days: RecapTrainingDay[];
    planned: number;
    volume_kg: number;
    previous_volume_kg: number | null;
    minutes: number;
    comparison: RecapComparison | null;
  };
  records: RecapRecord[];
  muscles: RecapMuscle[];
  nutrition: {
    /** kcal per day Monday..Sunday; null = not fully tracked. */
    days: (number | null)[];
    target_kcal: number;
    avg_kcal: number;
    protein_g: number;
    protein_per_kg: number;
  };
  food: RecapFood | null;
  weight: {
    points: RecapWeightPoint[];
    rate_kg_per_week: number;
    planned_rate_kg_per_week: number | null;
    goal: { target_kg: number; target_date: string } | null;
    /** Earliest and latest date the goal is reached at the current pace. */
    projection: { earliest: string; latest: string } | null;
  };
  energy: {
    intake_kcal: number;
    expenditure_kcal: number | null;
    uncertainty_kcal: number | null;
    confidence: Confidence | null;
    /** Weight change the balance predicts vs. what the trend showed, kg per week. */
    expected_rate_kg_per_week: number | null;
    actual_rate_kg_per_week: number;
    /** Why there is no estimate yet, in the user's words. */
    missing: string | null;
  };
  coach: { title: string; body: string }[];
  proposals: RecapProposal[];
  /** Why there is no proposal this week (only set when `proposals` is empty). */
  no_change?: string | null;
  focus: string[];
}

export interface RecapStrengthCurve {
  exercise: string;
  /** Best estimated 1RM per session. */
  points: { date: string; e1rm_kg: number }[];
  start_kg: number;
  end_kg: number;
  change_pct: number;
}

export interface RecapPhoto {
  id: string;
  date: string;
  view: string;
}

export interface MonthlyRecap {
  month: { year: number; month: number; name: string; start: string; end: string };
  phase: Phase;
  headline: string;
  hooks: RecapHook[];
  numbers: {
    sessions: number;
    volume_kg: number;
    minutes: number;
    tracked_days: number;
    days_in_month: number;
    avg_kcal: number;
    previous: { sessions: number; volume_kg: number; avg_kcal: number | null } | null;
    best_week: { start: string; sessions: number; volume_kg: number } | null;
    comparison: RecapComparison | null;
  };
  strength: RecapStrengthCurve[];
  /** Average effective sets per week over the month. */
  muscles: RecapMuscle[];
  body: {
    points: RecapWeightPoint[];
    change_kg: number;
    rate_kg_per_week: number;
    goal: { target_kg: number; target_date: string } | null;
    projection: { earliest: string; latest: string } | null;
    photos: { first: RecapPhoto; last: RecapPhoto } | null;
  };
  retention: { weight_change_kg: number; strength_change_pct: number | null; verdict: 'kept' | 'gained' | 'losing' | 'stable' | 'unclear' };
  metabolism: {
    weeks: { end: string; expenditure_kcal: number | null; intake_kcal: number | null }[];
    current_kcal: number | null;
    uncertainty_kcal: number | null;
    confidence: Confidence | null;
    adaptation: { change_kcal: number; explained_by_weight_kcal: number; unexplained_kcal: number; possible: boolean } | null;
    missing: string | null;
  };
  patterns: {
    weekdays: { day: string; avg_kcal: number | null }[];
    target_kcal: number;
    weekend_gap_kcal: number | null;
    insights: { label: string; detail: string }[];
  };
  review: { items: { week: number | null; label: string; from: string; to: string; decision: 'accepted' | 'kept' | 'open' }[]; summary: string };
  coach: { title: string; body: string }[];
  proposals: RecapProposal[];
  no_change?: string | null;
  focus: string[];
}
