import { useCallback, useEffect, useRef, useState } from 'react';
import { getFeuerprobeBanner } from '../../api/api';
import type { FpState } from '../../api/api';
import { haptic } from '../navigation';

/**
 * The live side of the Feuerprobe: one shared banner state for Home and the tab bar.
 *
 * Pages call ``notifyFeuerprobe(element)`` after an action that may earn Funken (weighing, food, a
 * finished session). On Home the banner then lets sparks fly from that element into itself and counts
 * up; elsewhere the Home icon glows with "+N". The banner always counts up from the last value it
 * showed (kept on the device), so Funken earned elsewhere arrive visibly when Home opens again.
 */

export const FP_EVENT = 'feuerprobe:changed';
const SEEN_KEY = 'feuerprobe-last-seen';

export interface FpOrigin { x: number; y: number }
export interface FpChange { origin: FpOrigin | null }

export function notifyFeuerprobe(from?: Element | null) {
  const rect = from?.getBoundingClientRect();
  const origin = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  // The server needs a moment to have the new data; the listeners fetch after a short delay.
  window.dispatchEvent(new CustomEvent<FpChange>(FP_EVENT, { detail: { origin } }));
}

export interface Seen { total: number; leader: 'me' | 'rival' | null; day: string }

export function readSeen(): Seen | null {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as Seen | null; } catch { return null; }
}
export function writeSeen(seen: Seen) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* private mode */ }
}

/** Everything you have earned so far (fixed and glowing): what the banner counts. */
export const totalOf = (state: FpState | null) => (state?.me.standing ? state.me.standing.glut + state.me.standing.glimmend : 0);

let shared: FpState | null = null;
let inflight: Promise<FpState> | null = null;
const subscribers = new Set<(state: FpState) => void>();

export function loadBanner(): Promise<FpState> {
  if (!inflight) {
    inflight = getFeuerprobeBanner()
      .then((state) => { shared = state; subscribers.forEach((fn) => fn(state)); return state; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

export function useBannerState() {
  const [state, setState] = useState<FpState | null>(shared);
  const [origin, setOrigin] = useState<FpOrigin | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    subscribers.add(setState);
    loadBanner().catch(() => undefined);
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<FpChange>).detail;
      if (detail?.origin) setOrigin(detail.origin);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { loadBanner().catch(() => undefined); }, 700);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') loadBanner().catch(() => undefined); };
    window.addEventListener(FP_EVENT, onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      subscribers.delete(setState);
      window.clearTimeout(timer.current);
      window.removeEventListener(FP_EVENT, onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const clearOrigin = useCallback(() => setOrigin(null), []);
  return { state, origin, clearOrigin, reload: loadBanner };
}

/** One pattern per Feuerprobe moment (actions with their own pattern get no second one). */
const buzz = (pattern: number[]) => { try { navigator.vibrate?.(pattern); } catch { /* unsupported */ } };
export const fpHaptic = {
  lead: () => buzz([30, 50, 30, 50, 70]),
  order: () => buzz([14, 40, 34]),
  lane: () => buzz([44, 30, 14]),
  tap: () => haptic('tap'),
  /** Both fires slam into each other when the arena opens. */
  clash: () => buzz([10, 24, 46]),
  /** A Zunder flies across the seam. */
  throw: () => buzz([8, 30, 8, 60, 22]),
  /** One hammer strike of the Zunftmeister. */
  hammer: () => buzz([18]),
  /** The seal of a court breaks. */
  seal: () => buzz([12, 30, 26]),
  /** The gauntlet is taken up: a heavy double blow. */
  gauntlet: () => buzz([60, 60, 90]),
  /** A count-up lands on its number. */
  land: () => buzz([6]),
};

/** Counts from ``from`` to ``to`` in at most 1.4 s (instantly with reduced motion). */
export function useCountUp(to: number, from: number, reduce: boolean) {
  const [value, setValue] = useState(reduce ? to : from);
  const still = reduce || from === to;
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const started = performance.now();
    const duration = Math.min(1400, 400 + Math.abs(to - from) * 8);
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - t) ** 3;
      setValue(from + (to - from) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, from, still]);
  // Without animation the target shows at once; with it the first frame starts at ``from``.
  return still ? to : value;
}
