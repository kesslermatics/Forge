/** Heat of the forge during a workout: colours of glowing metal and how hard a burst hits. */

const HEAT_STOPS: [number, [number, number, number]][] = [
  [0, [90, 74, 58]], // cold iron
  [0.3, [179, 38, 30]], // cherry red
  [0.6, [255, 122, 26]], // orange
  [0.85, [255, 200, 97]], // yellow heat
  [1, [255, 242, 218]], // white heat
];

/** Colour of metal at heat 0 (cold) … 1 (white heat). */
export function heatColor(heat: number, alpha = 1) {
  const value = Math.min(1, Math.max(0, heat));
  const upper = HEAT_STOPS.findIndex(([stop]) => stop >= value);
  const [stopB, colorB] = HEAT_STOPS[Math.max(upper, 0)];
  const [stopA, colorA] = HEAT_STOPS[Math.max(upper - 1, 0)];
  const t = stopB === stopA ? 0 : (value - stopA) / (stopB - stopA);
  const [r, g, b] = colorA.map((channel, index) => Math.round(channel + (colorB[index] - channel) * t));
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 1 for the first finished exercise up to 5 for the last one: the forge gets hotter towards the end. */
export function burstLevel(done: number, total: number) {
  if (total <= 1) return 5;
  return Math.min(5, Math.max(1, 1 + Math.round((4 * (done - 1)) / (total - 1))));
}

export const BURST_HAPTICS: Record<number, number[]> = {
  1: [14, 40, 18],
  2: [16, 40, 22],
  3: [18, 40, 18, 40, 26],
  4: [20, 40, 20, 40, 34],
  5: [24, 40, 24, 40, 30, 40, 50],
};
