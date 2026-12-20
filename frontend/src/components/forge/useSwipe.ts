import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';

/** A flick faster than this (px per ms) counts even when it did not reach the threshold… */
const FLICK_VELOCITY = 0.5;
/** …as long as it travelled at least this far. */
const FLICK_MIN = 24;
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/**
 * A horizontal swipe on a row. While the finger is down the row follows it 1:1, written straight to
 * its style (no React render per move); vertical movement keeps scrolling the page. When let go it
 * counts if it passed `threshold` or was flicked fast in that direction. A swipe never ends in a tap
 * on whatever is under the finger. `ref` is the element that moves; spread the returned handlers on it.
 */
export function useSwipe<T extends HTMLElement>(ref: RefObject<T | null>, { direction, threshold, enabled = true, detent = false, leave = false, ignore, onMove, onArmed, onDone, onCommit }: {
  /** 1: to the right, -1: to the left. */
  direction: 1 | -1;
  threshold: number;
  enabled?: boolean;
  /** Past the threshold the row only follows a third of the way, like a detent. */
  detent?: boolean;
  /** When done the row slides out of view before `onCommit` (deleting); otherwise it springs back. */
  leave?: boolean;
  /** Where a swipe may not start (CSS selector). */
  ignore?: string;
  /** Every move, with the distance travelled (for linked visuals, written to the DOM directly). */
  onMove?: (distance: number) => void;
  /** The threshold was crossed one way or the other. */
  onArmed?: (armed: boolean) => void;
  /** Right when a counting swipe is let go (haptics, state). */
  onDone?: () => void;
  onCommit: () => void;
}) {
  const gesture = useRef<{ x: number; y: number; swiping: boolean; distance: number; samples: { x: number; t: number }[] } | null>(null);
  const suppressClick = useRef(false);

  const place = (distance: number, transition: string) => {
    const element = ref.current;
    if (element) {
      element.style.transition = transition;
      element.style.transform = distance ? `translateX(${distance * direction}px)` : '';
    }
    onMove?.(distance);
  };

  const onPointerDown = (event: ReactPointerEvent<T>) => {
    gesture.current = null;
    if (!enabled || event.button !== 0) return;
    if (ignore && event.target instanceof Element && event.target.closest(ignore)) return;
    gesture.current = { x: event.clientX, y: event.clientY, swiping: false, distance: 0, samples: [{ x: event.clientX, t: performance.now() }] };
  };

  const onPointerMove = (event: ReactPointerEvent<T>) => {
    const state = gesture.current;
    if (!state) return;
    const along = (event.clientX - state.x) * direction;
    const across = event.clientY - state.y;
    if (!state.swiping) {
      if (Math.abs(across) > 12 || along < -12) { gesture.current = null; return; }
      if (along > 10 && along > Math.abs(across) * 1.4) {
        state.swiping = true;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* not supported */ }
      } else return;
    }
    const raw = Math.max(0, along);
    const distance = detent && raw > threshold ? threshold + (raw - threshold) * 0.3 : raw;
    if ((state.distance >= threshold) !== (distance >= threshold)) onArmed?.(distance >= threshold);
    state.distance = distance;
    const now = performance.now();
    state.samples.push({ x: event.clientX, t: now });
    state.samples = state.samples.filter((sample) => now - sample.t <= 100);
    place(distance, 'none');
  };

  const end = (cancelled: boolean) => {
    const state = gesture.current;
    gesture.current = null;
    if (!state?.swiping) return;
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const first = state.samples[0];
    const last = state.samples[state.samples.length - 1];
    const velocity = last.t > first.t ? ((last.x - first.x) * direction) / (last.t - first.t) : 0;
    const done = !cancelled && (state.distance >= threshold || (velocity > FLICK_VELOCITY && state.distance > FLICK_MIN));
    if (state.distance >= threshold) onArmed?.(false);
    if (done) onDone?.();
    if (done && leave) {
      place(520, `transform 0.2s ${EASE_OUT}`);
      window.setTimeout(() => { onCommit(); place(0, 'none'); }, 170);
      return;
    }
    // After a real drag a small overshoot feels physical; a cancelled delete just settles.
    place(0, leave ? `transform 0.22s ${EASE_OUT}` : 'transform 0.38s cubic-bezier(0.34, 1.4, 0.64, 1)');
    if (done) onCommit();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: () => end(false),
    onPointerCancel: () => end(true),
    onClickCapture: (event: ReactMouseEvent) => { if (suppressClick.current) { event.stopPropagation(); event.preventDefault(); } },
  };
}
