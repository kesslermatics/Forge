/**
 * The formulas of the rules (backend app/services/feuerprobe/rules.py) for the "So wird gerechnet"
 * chapters and their sliders. Display only: what counts is always computed by the server.
 */

export const e1rm = (weight: number, reps: number) => (weight <= 0 || reps < 1 || reps > 12 ? null : reps === 1 ? weight : weight * (1 + reps / 30));

export function prFunken(best: number, base: number, nMonth: number) {
  if (best <= base) return { funken: 0, delta: best / base - 1, e: 0, m: 0 };
  const delta = best / base - 1;
  const e = 0.5 + 0.5 * Math.min(1, nMonth / 3);
  const m = Math.min(2, delta / 0.025);
  return { funken: 20 * e * m, delta, e, m };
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

export function setFunkenWeek(sets: number, landmarks: [number, number, number, number]) {
  const [mev, mavLow, mavHigh, mrv] = landmarks;
  let funken = 0;
  for (let n = 1; n <= sets; n += 1) {
    funken += n <= mavHigh ? 5 : n <= mrv ? 2 : 0;
    if (mev > 0 && n === mev) funken += 10;
    if (n === mavLow) funken += 20;
  }
  return funken;
}
export const CHEST: [number, number, number, number] = [8, 12, 20, 22];

export const relativeStrength = (e1rmKg: number, bodyKg: number) => e1rmKg / bodyKg ** 0.67;
export const decay = (days: number) => 0.5 ** (Math.max(days, 0) / 7);
export const temperature = (heat: number) => Math.min(1538, 20 + 0.8 * Math.max(heat, 0));

/** Steady heat when ``perWeek`` Funken arrive evenly every day. */
export const steadyHeat = (perWeek: number) => (perWeek / 7) / (1 - decay(1));

/** Front share of someone who pauses one week while the other keeps going, for the days after the pause. */
export function pauseShares(perWeek = 600, days = 28) {
  const heat = (skip: boolean, day: number) => {
    let sum = 0;
    for (let d = -200; d <= day; d += 1) if (!(skip && d >= 0 && d < 7)) sum += (perWeek / 7) * decay(day - d);
    return sum;
  };
  return Array.from({ length: days }, (_, day) => { const a = heat(true, day); const b = heat(false, day); return a / (a + b); });
}
