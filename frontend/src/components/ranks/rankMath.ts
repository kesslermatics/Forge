import type { RankExercise, RankThreshold } from '../../api/api';

/** The ladder as in the backend (app/services/ranks.py): seven leagues of three steps, Legende above 95 %. */
export const TIERS = [
  ['eisen', 0, 5], ['bronze', 5, 20], ['silber', 20, 35], ['gold', 35, 50], ['platin', 50, 65], ['diamant', 65, 80], ['meister', 80, 95],
] as const;
export const LEGEND = 21;

export const TIER_COLOR: Record<string, string> = {
  eisen: '#a7a19a', bronze: '#d08a4c', silber: '#dfe5ee', gold: '#f3c46b', platin: '#bfe0f2', diamant: '#8fd8ff', meister: '#ff5b3a', legende: '#ffc24d',
};

export function divisionBounds(index: number): [number, number] {
  if (index >= LEGEND) return [95, 100];
  const [, lo, hi] = TIERS[Math.floor(index / 3)];
  const step = (hi - lo) / 3;
  return [lo + step * (index % 3), lo + step * (index % 3 + 1)];
}

export const epley = (weight: number, reps: number) => weight * (1 + reps / 30);

/** A logged set in the table's unit, compared as an estimated 1RM. */
export function tableValue(row: RankExercise, weight: number, reps: number): number {
  const scale = row.scale ?? { factor: 1, offset: 0 };
  return epley(weight + scale.offset, reps) * scale.factor;
}

/** The step a value reaches: the last threshold at or below it. */
export function divisionAt(thresholds: RankThreshold[], value: number): number {
  let reached = 0;
  for (const item of thresholds) if (value >= item.value) reached = item.division;
  return reached;
}

/** Stronger than … %: log-interpolated inside the reached step. */
export function percentAt(thresholds: RankThreshold[], value: number): number {
  const index = divisionAt(thresholds, value);
  const [lo, hi] = divisionBounds(index);
  const from = thresholds[index]?.value ?? 0;
  const to = thresholds[index + 1]?.value;
  if (!to || value <= from || from <= 0) return lo;
  return Math.min(hi, lo + (hi - lo) * (Math.log(value / from) / Math.log(to / from)));
}

/** How far a value is from the step it holds to the next one, 0 to 1. */
export function progressTo(thresholds: RankThreshold[], shown: number, value: number): number {
  const from = thresholds[shown]?.value;
  const to = thresholds[shown + 1]?.value;
  if (!from || !to) return 1;
  if (value <= from) return 0;
  return Math.max(0, Math.min(1, Math.log(value / from) / Math.log(to / from)));
}
