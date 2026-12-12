/**
 * The formulas of the rules (backend app/services/feuerprobe/rules.py) for the "So wird gerechnet"
 * chapters and their sliders. Display only: what counts is always computed by the server.
 */

export const e1rm = (weight: number, reps: number) => (weight <= 0 || reps < 1 || reps > 12 ? null : reps === 1 ? weight : weight * (1 + reps / 30));

// R-PR v2: M is linear up to 2 (+5 %) and falls back to at most half beyond +8 % (rules.pr_m).
export function prM(delta: number) {
  if (delta <= 0) return 0;
  const rise = Math.min(2, delta / 0.025);
  const over = Math.max(0, delta - 0.08) / 0.08;
  return rise * (0.5 + 0.5 * Math.exp(-over * over));
}

export function prFunken(best: number, base: number, nMonth: number, p = 1) {
  if (best <= base) return { funken: 0, delta: best / base - 1, e: 0, m: 0 };
  const delta = best / base - 1;
  const e = 0.5 + 0.5 * Math.min(1, nMonth / 3);
  const m = prM(delta);
  return { funken: 20 * e * m * p, delta, e, m };
}

// The PR phase factor P (rules.pr_phase_factor): D in a deficit, 1 : (1 + 0,6 · ln(1 + r : 12,5 %)) in a surplus, uncapped.
export function prPhase(tdee: number, target: number, bodyKg: number, phase: 'defizit' | 'ueberschuss') {
  if (phase === 'defizit') return difficulty(tdee, target, bodyKg, phase);
  const gap = target - tdee;
  return gap <= 0 ? 1 : 1 / (1 + 0.6 * Math.log(1 + (gap / tdee) / 0.125));
}

export function difficulty(tdee: number, target: number, bodyKg: number, phase: 'defizit' | 'ueberschuss') {
  let gap = tdee - target;
  if (phase === 'defizit') { if (gap <= 0) return 1; gap = Math.min(gap, bodyKg * 11); }
  else { if (gap >= 0) return 1; gap = Math.min(-gap, bodyKg * 5.5); }
  const a = phase === 'defizit' ? 0.6 : 0.3;
  return 1 + a * Math.log(1 + (gap / tdee) / 0.125);
}

export const KCAL_BANDS = { defizit: [-0.10, 0.05], ueberschuss: [-0.05, 0.10], halten: [-0.07, 0.07] } as const;
export type Phase = keyof typeof KCAL_BANDS;

export function kcalFunken(intake: number, target: number, phase: Phase, d: number) {
  const deviation = intake / target - 1;
  const [low, high] = KCAL_BANDS[phase];
  if (intake < 1000 || intake < 0.8 * target) return { funken: 0, deviation, inBand: false, s: 0, distance: 0 };
  if (deviation >= low && deviation <= high) return { funken: 30 * d, deviation, inBand: true, s: 1, distance: 0 };
  const distance = deviation > high ? deviation - high : low - deviation;
  const width = deviation > high ? 0.07 : 0.035;
  const s = Math.exp(-((distance / width) ** 2));
  return { funken: 20 * s * d, deviation, inBand: false, s, distance };
}

export function proteinFunken(protein: number, goal: number, bodyKg: number | null) {
  const target = bodyKg ? Math.min(Math.max(goal, 1.6 * bodyKg), 2.2 * bodyKg) : goal;
  if (protein >= target) return { funken: 30, target, shortfall: 0 };
  const shortfall = 1 - protein / target;
  return { funken: 20 * Math.exp(-((shortfall / 0.12) ** 2)), target, shortfall };
}

export const weighFunken = (streak: number) => 5 * (1 + 0.5 * Math.log(1 + streak / 7));

export function trendT(q: number) {
  const b = q < 1 ? 0.5 : 0.3;
  return Math.exp(-(((q - 1) / b) ** 2));
}

// R-SATZ v2: a muscle group's week on the curve 60 · (1 − e^(−sets / 8)) (rules.set_curve).
export const SET_MAX = 60;
export const setFunkenWeek = (sets: number) => SET_MAX * (1 - Math.exp(-Math.max(sets, 0) / 8));

export const relativeStrength = (e1rmKg: number, bodyKg: number) => e1rmKg / bodyKg ** 0.67;
export const decay = (days: number) => 0.5 ** (Math.max(days, 0) / 7);
export const temperature = (heat: number) => Math.min(1538, 20 + 0.8 * Math.max(heat, 0));

/** Steady heat when ``perWeek`` Funken arrive evenly every day. */
export const steadyHeat = (perWeek: number) => (perWeek / 7) / (1 - decay(1));

/** Front share of someone who pauses one week while the other keeps going, for the days after the pause. */
// The Glutfront compares the undecayed Funken of the last 7 days (rules.FRONT_WINDOW_DAYS).
export function pauseShares(perWeek = 600, days = 28) {
  const heat = (skip: boolean, day: number) => {
    let sum = 0;
    for (let d = day - 6; d <= day; d += 1) if (!(skip && d >= 0 && d < 7)) sum += perWeek / 7;
    return sum;
  };
  return Array.from({ length: days }, (_, day) => { const a = heat(true, day); const b = heat(false, day); return a / (a + b); });
}
