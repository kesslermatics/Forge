import type { ForgePlan, ForgePlanOverview, ForgeProgramMode } from '../../api/api';
import { MUSCLES, muscleLabel } from './labels';

type Check = NonNullable<ForgePlanOverview['program_check']>;

/** Weekly landmarks (MEV, MAV low, MAV high), the same as the backend's; used until the server's arrive. */
const LANDMARKS: Record<string, [number, number, number]> = {
  Chest: [8, 12, 20], Back: [8, 14, 22], Lats: [8, 14, 22], Shoulders: [8, 16, 22], Biceps: [8, 14, 20], Triceps: [6, 10, 14],
  Quadriceps: [8, 12, 18], Hamstrings: [6, 10, 16], Glutes: [0, 4, 12], Calves: [8, 12, 16], Abs: [0, 16, 20], Traps: [0, 12, 20],
};
const DEFAULT_SESSIONS_PER_WEEK = 3;

const canonical = (muscle: string) => MUSCLES.find((name) => name.toLowerCase() === muscle.trim().toLowerCase()) ?? muscle;

/** Working sets per muscle group of one training day: primary muscle 1, secondary 0.5 per set. */
function daySets(plan: ForgePlan): Map<string, number> {
  const sets = new Map<string, number>();
  plan.exercises.forEach((entry) => {
    const working = entry.sets.filter((set) => set.set_type !== 'warmup').length;
    if (!working) return;
    const primary = canonical(entry.exercise.primary_muscle_group);
    sets.set(primary, (sets.get(primary) ?? 0) + working);
    entry.exercise.secondary_muscle_groups.map(canonical).forEach((muscle) => {
      if (muscle !== primary) sets.set(muscle, (sets.get(muscle) ?? 0) + working * 0.5);
    });
  });
  return sets;
}

/**
 * The program check for a draft, computed in the browser while editing: a weekly plan counts each
 * day as often as it has weekdays, a rotation scales one cycle to `rotationPerWeek` sessions.
 * Landmarks come from the server's check when there is one.
 */
export function draftCheck(mode: ForgeProgramMode, routines: { plan: ForgePlan; weekdays: number[] }[], rotationPerWeek: number | null, server: Check | null): Check {
  const weekly = new Map<string, number>();
  const perWeek = mode === 'weekly'
    ? routines.reduce((sum, routine) => sum + routine.weekdays.length, 0)
    : rotationPerWeek ?? DEFAULT_SESSIONS_PER_WEEK;
  routines.forEach((routine) => {
    const factor = mode === 'weekly' ? routine.weekdays.length : routines.length ? perWeek / routines.length : 0;
    daySets(routine.plan).forEach((sets, muscle) => weekly.set(muscle, (weekly.get(muscle) ?? 0) + sets * factor));
  });
  const landmarksFor = (muscle: string) => {
    const fromServer = server?.muscles.find((row) => row.muscle === muscleLabel(muscle));
    return fromServer ? [fromServer.mev, fromServer.mav_low, fromServer.mav_high] : LANDMARKS[muscle];
  };
  return {
    mode,
    sessions_per_week: Math.round(perWeek * 10) / 10,
    muscles: Object.keys(LANDMARKS).map((muscle) => {
      const [mev, mavLow, mavHigh] = landmarksFor(muscle);
      return { muscle: muscleLabel(muscle), sets: Math.round((weekly.get(muscle) ?? 0) * 2) / 2, mev, mav_low: mavLow, mav_high: mavHigh };
    }),
  };
}
