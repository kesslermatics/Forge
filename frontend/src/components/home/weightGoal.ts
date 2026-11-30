import type { WeightHistoryData, WeightHistoryEntry } from '../../api/api';
import { dayIndex, dayIso, weightTrend } from '../weightTrend';

/** Below this many weigh-ins the slope is mostly noise: no pace, no arrival. */
const MIN_ENTRIES = 5;
/** Arrival further out than this is not shown as a date. */
const MAX_DAYS = 730;

export type GoalStatus = 'reached' | 'ahead' | 'on_track' | 'behind' | 'stalled' | 'no_date';

export interface WeightGoalView {
  /** Trend level today (kg). */
  trendKg: number;
  ratePerWeek: number | null;
  /** Mean of today's weighings, null when not weighed today. */
  todayKg: number | null;
  /** The newest weighing day (today when weighed today). */
  latest: { kg: number; date: string };
  goal: null | {
    startKg: number;
    targetKg: number;
    targetDate: string | null;
    losing: boolean;
    /** Share of the way from start to target, 0 … 1, measured on the trend. */
    progress: number;
    remainingKg: number;
    status: GoalStatus;
    /** Arrival at the current pace with a one-sigma range of the slope; latest null = open. */
    arrival: { day: string; earliest: string; latest: string | null } | null;
    /** Target date minus expected arrival in days (positive = earlier than planned). */
    daysVsPlan: number | null;
  };
}

const daysTo = (from: number, level: number, target: number, slope: number) => {
  if (slope === 0 || Math.sign(target - level) !== Math.sign(slope)) return null;
  const days = Math.ceil((target - level) / slope);
  return days <= MAX_DAYS ? from + days : null;
};

/** Everything the weight card says, computed from the same trend the chart draws. */
export function weightGoalView(entries: WeightHistoryEntry[], goal: WeightHistoryData['goal'] | null, todayIso: string): WeightGoalView | null {
  const today = dayIndex(todayIso);
  const trend = weightTrend(entries, today);
  const now = trend?.at(today);
  if (!trend || !now) return null;
  const enough = entries.length >= MIN_ENTRIES;
  const todayEntry = entries.find((entry) => entry.date === todayIso);

  const view: WeightGoalView = {
    trendKg: now.level,
    ratePerWeek: enough ? now.slope * 7 : null,
    todayKg: todayEntry?.weight_kg ?? null,
    latest: { kg: entries[entries.length - 1].weight_kg, date: entries[entries.length - 1].date },
    goal: null,
  };

  const targetKg = goal?.target_kg ?? null;
  const startKg = goal?.start_kg ?? entries[0]?.weight_kg ?? null;
  if (targetKg == null || startKg == null || startKg === targetKg) return view;
  const losing = targetKg < startKg;
  const progress = Math.min(1, Math.max(0, (startKg - now.level) / (startKg - targetKg)));
  const remainingKg = Math.max(0, losing ? now.level - targetKg : targetKg - now.level);
  const targetDay = goal?.target_date ? dayIndex(goal.target_date) : null;
  const reached = losing ? now.level <= targetKg : now.level >= targetKg;

  let arrival: NonNullable<WeightGoalView['goal']>['arrival'] = null;
  if (!reached && enough) {
    const expected = daysTo(today, now.level, targetKg, now.slope);
    if (expected !== null) {
      const fast = daysTo(today, now.level, targetKg, now.slope + (losing ? -1 : 1) * now.slopeSd);
      const slow = daysTo(today, now.level, targetKg, now.slope - (losing ? -1 : 1) * now.slopeSd);
      arrival = { day: dayIso(expected), earliest: dayIso(fast ?? expected), latest: slow !== null ? dayIso(slow) : null };
    }
  }

  let status: GoalStatus;
  if (reached) status = 'reached';
  else if (!enough || !arrival) status = enough ? 'stalled' : 'no_date';
  else if (targetDay === null) status = 'no_date';
  else {
    const earliest = dayIndex(arrival.earliest);
    const latest = arrival.latest ? dayIndex(arrival.latest) : Infinity;
    // Within the uncertainty the honest word is "on track"; ahead or behind only when the whole range says so.
    status = targetDay >= earliest && targetDay <= latest ? 'on_track' : latest < targetDay ? 'ahead' : 'behind';
  }
  view.goal = {
    startKg, targetKg, targetDate: goal?.target_date ?? null, losing, progress, remainingKg,
    status, arrival,
    daysVsPlan: arrival && targetDay !== null ? targetDay - dayIndex(arrival.day) : null,
  };
  return view;
}
