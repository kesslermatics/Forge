import { useEffect, useState } from 'react';
import { getGoals } from '../../api/api';
import type { NutritionGoals } from '../../api/api';
import { haptic } from '../navigation';

/**
 * The golden stamp of the nutrition pages: it comes the moment an add lifts the day over the protein
 * goal, and, only while bulking, over the calorie goal. Each at most once per day and device; opening
 * a page that is already over the goal shows nothing.
 */

export interface GoalStamp { id: string; kind: 'protein' | 'kcal'; value: number; goal: number }
type Totals = { kcal: number; protein: number };

const SHOW_MS = 2800;
/** Same rule as the weekly recap: bulking when the target weight lies more than this above the current one. */
const BULK_MARGIN_KG = 0.5;

const storageKey = (kind: GoalStamp['kind'], date: string) => `forge-stamp-${kind}:${date}`;
const seen = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return true; } };
const markSeen = (key: string) => { try { localStorage.setItem(key, '1'); } catch { /* storage unavailable */ } };

// One request per app start; the phase rarely changes within a session.
let bulkRequest: Promise<boolean> | null = null;
const loadBulk = () => bulkRequest ??= getGoals()
  .then(({ weight }) => weight.target_kg != null && weight.current_kg != null && weight.target_kg > weight.current_kg + BULK_MARGIN_KG)
  .catch(() => { bulkRequest = null; return false; });

/**
 * `day` are the day's live totals (null while loading); `flash` an entry that was just added on another
 * page, so its effect still counts as "just now" when this page opens.
 */
export function useGoalStamps(date: string, day: Totals | null, goals: NutritionGoals | null, flash?: Totals | null): GoalStamp | null {
  const [bulk, setBulk] = useState(false);
  const [previous, setPrevious] = useState<Totals | null>(null);
  const [queue, setQueue] = useState<GoalStamp[]>([]);

  useEffect(() => {
    let active = true;
    void loadBulk().then((value) => { if (active) setBulk(value); });
    return () => { active = false; };
  }, []);

  // Compare with the totals of the previous render (no effect needed for derived state).
  if (day && goals && (previous === null || previous.kcal !== day.kcal || previous.protein !== day.protein)) {
    const before = previous ?? { kcal: day.kcal - (flash?.kcal ?? 0), protein: day.protein - (flash?.protein ?? 0) };
    const crossed: GoalStamp[] = [];
    if (goals.protein > 0 && before.protein < goals.protein && day.protein >= goals.protein && !seen(storageKey('protein', date))) {
      crossed.push({ id: `protein-${date}`, kind: 'protein', value: day.protein, goal: goals.protein });
    }
    if (bulk && goals.kcal > 0 && before.kcal < goals.kcal && day.kcal >= goals.kcal && !seen(storageKey('kcal', date))) {
      crossed.push({ id: `kcal-${date}`, kind: 'kcal', value: day.kcal, goal: goals.kcal });
    }
    setPrevious(day);
    if (crossed.length) setQueue([...queue.filter((item) => !crossed.some((next) => next.id === item.id)), ...crossed]);
  }

  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return;
    markSeen(storageKey(current.kind, date));
    haptic('goal');
    const timer = window.setTimeout(() => setQueue((items) => items.slice(1)), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current, date]);
  return current;
}
