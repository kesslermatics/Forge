/**
 * Weight trend as a local linear trend model (Kalman filter over level and daily slope).
 *
 * Daily weigh-ins swing with water and food; the filter separates that noise from the
 * underlying level and its slope. The past is smoothed (Rauch-Tung-Striebel), so the trend
 * line has no lag; from the last weigh-in on the filter is run forward as the forecast, with
 * an uncertainty that grows the further it looks ahead.
 */

const DAY_MS = 86_400_000;

// Day-to-day scatter of a morning weigh-in around the true trend (water, food, gut content).
const MEASUREMENT_SD = 0.45;
// How much the true level may wander per day beyond the slope, and how fast the slope itself may change.
const LEVEL_DRIFT_SD = 0.02;
const SLOPE_DRIFT_SD = 0.0015;
// Before any data: no idea about the slope beyond "a few hundred grams per week either way".
const SLOPE_PRIOR_SD = 0.1;

export const dayIndex = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const dayIso = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

type Vec = [number, number];
type Mat = [number, number, number]; // symmetric 2x2: [a, b, c] = [[a, b], [b, c]]

export interface TrendPoint {
  day: number;
  /** Estimated true weight (kg). */
  level: number;
  /** One standard deviation of `level` (kg). */
  sd: number;
  /** Estimated change per day (kg). */
  slope: number;
  /** One standard deviation of `slope` (kg per day). */
  slopeSd: number;
  /** Past (smoothed) or forecast (beyond the last weigh-in). */
  forecast: boolean;
}

export interface WeightTrend {
  first: number;
  lastObserved: number;
  /** One point per day from the first weigh-in to `until`. */
  points: TrendPoint[];
  at: (day: number) => TrendPoint | null;
}

const predict = ([l, b]: Vec, [a, ab, c]: Mat): [Vec, Mat] => [
  [l + b, b],
  [a + 2 * ab + c + LEVEL_DRIFT_SD ** 2, ab + c, c + SLOPE_DRIFT_SD ** 2],
];

export function weightTrend(entries: { date: string; weight_kg: number }[], until: number): WeightTrend | null {
  if (entries.length === 0) return null;
  const observed = new Map(entries.map((entry) => [dayIndex(entry.date), entry.weight_kg]));
  const first = Math.min(...observed.keys());
  const lastObserved = Math.max(...observed.keys());
  const end = Math.max(until, lastObserved);

  // Forward pass: filtered state per day plus the prediction it was made from (needed by the smoother).
  const filtered: { x: Vec; P: Mat }[] = [];
  const predicted: { x: Vec; P: Mat }[] = [];
  let x: Vec = [observed.get(first)!, 0];
  let P: Mat = [MEASUREMENT_SD ** 2, 0, SLOPE_PRIOR_SD ** 2];
  for (let day = first; day <= end; day++) {
    if (day > first) [x, P] = predict(x, P);
    predicted.push({ x, P });
    const z = day === first ? undefined : observed.get(day);
    if (z !== undefined) {
      const [a, ab, c] = P;
      const s = a + MEASUREMENT_SD ** 2;
      const k0 = a / s;
      const k1 = ab / s;
      const innovation = z - x[0];
      x = [x[0] + k0 * innovation, x[1] + k1 * innovation];
      P = [a * (1 - k0), ab * (1 - k0), c - k1 * ab];
    }
    filtered.push({ x, P });
  }

  // Backward pass (RTS) over the observed span; the forecast stays as filtered.
  const smoothed = filtered.map((state) => ({ x: [...state.x] as Vec, P: [...state.P] as Mat }));
  for (let i = lastObserved - first - 1; i >= 0; i--) {
    const [a, ab, c] = filtered[i].P;
    const [pa, pab, pc] = predicted[i + 1].P;
    const det = pa * pc - pab * pab;
    if (det <= 0) continue;
    // P_f F^T: rows [a + ab, ab], [ab + c, c]; times inverse of predicted P.
    const m00 = a + ab, m01 = ab, m10 = ab + c, m11 = c;
    const i00 = pc / det, i01 = -pab / det, i11 = pa / det;
    const g00 = m00 * i00 + m01 * i01, g01 = m00 * i01 + m01 * i11;
    const g10 = m10 * i00 + m11 * i01, g11 = m10 * i01 + m11 * i11;
    const dx0 = smoothed[i + 1].x[0] - predicted[i + 1].x[0];
    const dx1 = smoothed[i + 1].x[1] - predicted[i + 1].x[1];
    smoothed[i].x = [filtered[i].x[0] + g00 * dx0 + g01 * dx1, filtered[i].x[1] + g10 * dx0 + g11 * dx1];
    const [sa, sab, sc] = smoothed[i + 1].P;
    const d0 = sa - pa, d1 = sab - pab, d2 = sc - pc;
    // G D G^T for symmetric D = [[d0, d1], [d1, d2]].
    const t00 = g00 * d0 + g01 * d1, t01 = g00 * d1 + g01 * d2;
    const t10 = g10 * d0 + g11 * d1, t11 = g10 * d1 + g11 * d2;
    smoothed[i].P = [a + t00 * g00 + t01 * g01, ab + t00 * g10 + t01 * g11, c + t10 * g10 + t11 * g11];
  }

  const points = smoothed.map(({ x: [level, slope], P: [variance, , slopeVariance] }, index) => ({
    day: first + index,
    level,
    slope,
    slopeSd: Math.sqrt(Math.max(slopeVariance, 0)),
    sd: Math.sqrt(Math.max(variance, 0)),
    forecast: first + index > lastObserved,
  }));
  const at = (day: number) => points[Math.round(day) - first] ?? null;
  return { first, lastObserved, points, at };
}

/** First forecast day on which the trend reaches the target, or null when it heads the other way. */
export function arrivalDay(trend: WeightTrend, from: number, targetKg: number, losing: boolean, maxDays = 730): number | null {
  const start = trend.at(from) ?? trend.points[trend.points.length - 1];
  if (losing ? start.level <= targetKg : start.level >= targetKg) return start.day;
  if (losing ? start.slope >= -0.002 : start.slope <= 0.002) return null;
  const days = Math.ceil((targetKg - start.level) / start.slope);
  return days > maxDays ? null : start.day + days;
}

/** Linear interpolation of the trend level between days (for smooth panning). */
export function levelAt(trend: WeightTrend, day: number): number {
  const lower = trend.at(Math.floor(day));
  const upper = trend.at(Math.ceil(day));
  if (!lower || !upper) return (lower ?? upper ?? trend.points[trend.points.length - 1]).level;
  const t = day - Math.floor(day);
  return lower.level + (upper.level - lower.level) * t;
}
