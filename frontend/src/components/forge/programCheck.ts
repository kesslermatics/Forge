import type { ForgePlan, ForgePlanOverview, ForgeProgramMode } from '../../api/api';
import { MuscleTally, groupRows } from './muscles';

type Check = NonNullable<ForgePlanOverview['program_check']>;

const DEFAULT_SESSIONS_PER_WEEK = 3;

/** Adds one training day `factor` times per week: sets per muscle group and part (./muscles). */
function addDay(plan: ForgePlan, factor: number, tally: MuscleTally) {
  plan.exercises.forEach((entry) => {
    const working = entry.sets.filter((set) => set.set_type !== 'warmup').length;
    tally.add(entry.exercise.primary_muscle_group, entry.exercise.secondary_muscle_groups, working * factor);
  });
}

/**
 * The program check for a draft, computed in the browser while editing, the same way as the server's:
 * a weekly plan counts each day as often as it has weekdays, a rotation scales one cycle to
 * `rotationPerWeek` sessions.
 */
export function draftCheck(mode: ForgeProgramMode, routines: { plan: ForgePlan; weekdays: number[] }[], rotationPerWeek: number | null): Check {
  const tally = new MuscleTally();
  const perWeek = mode === 'weekly'
    ? routines.reduce((sum, routine) => sum + routine.weekdays.length, 0)
    : rotationPerWeek ?? DEFAULT_SESSIONS_PER_WEEK;
  routines.forEach((routine) => {
    addDay(routine.plan, mode === 'weekly' ? routine.weekdays.length : routines.length ? perWeek / routines.length : 0, tally);
  });
  return { mode, sessions_per_week: Math.round(perWeek * 10) / 10, muscles: groupRows(tally) };
}
