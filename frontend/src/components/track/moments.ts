import { useEffect, useState } from 'react';
import type { NutritionGoals, TrackMacros } from '../../api/api';
import { haptic } from '../navigation';
import { HIT_MIN } from '../nutrition/overviewUtils';
import { berlinToday } from './trackUtils';

/**
 * Rare golden moments of the nutrition pages. Each plays at most once per day and device; afterwards
 * only the quiet state stays (badge, check mark).
 */

/** Calories within ±10 % of the goal. */
const KCAL_BAND = 0.1;
/** From this hour on today counts as done enough to be "in the goal"; past days always count. */
const EVENING_HOUR = 18;
const PLAY_MS = 1800;

const berlinHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

const seen = (key: string) => {
  try { return localStorage.getItem(key) === '1'; } catch { return true; }
};
const markSeen = (key: string) => {
  try { localStorage.setItem(key, '1'); } catch { /* storage unavailable */ }
};

/** Plays once per key: true from the first render where `active` holds, for a moment, then remembered. */
function useOnce(key: string, active: boolean, onPlay?: () => void): boolean {
  const [state, setState] = useState({ key, playing: false, done: false });
  let current = state;
  if (current.key !== key) {
    current = { key, playing: false, done: false };
    setState(current);
  }
  if (active && !current.playing && !current.done && !seen(key)) {
    current = { ...current, playing: true };
    setState(current);
  }
  const { playing } = current;
  useEffect(() => {
    if (!playing) return;
    markSeen(key);
    onPlay?.();
    const timer = window.setTimeout(() => setState((value) => ({ ...value, playing: false, done: true })), PLAY_MS);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- plays once per key
  }, [playing, key]);
  return playing;
}

/** "Tag im Ziel": calories within the band and protein reached, in the evening or for a past day. */
export function useDayInGoal(date: string, totals: Pick<TrackMacros, 'kcal' | 'protein'>, goals: NutritionGoals | null) {
  const late = date < berlinToday() || berlinHour() >= EVENING_HOUR;
  const reached = Boolean(goals && goals.kcal > 0 && late
    && Math.abs(totals.kcal - goals.kcal) <= goals.kcal * KCAL_BAND
    && totals.protein >= goals.protein * HIT_MIN);
  const sweep = useOnce(`forge-day-in-goal:${date}`, reached, () => haptic('goal'));
  return { reached, sweep };
}

/** The protein bar glints once on the day the protein goal is first reached. */
export function useProteinGlint(date: string, reached: boolean): boolean {
  return useOnce(`forge-protein-glint:${date}`, reached, () => haptic('goal'));
}
