import { useLayoutEffect, useRef, type RefObject } from 'react';
import { SHEET_EASE, reducedMotion } from '../exitGhost';

/** One duration and curve for everything that moves when the sheet changes its size, so it moves as one piece. */
const GLIDE = { duration: 380, easing: SHEET_EASE } as const;

/**
 * Lets an element glide to its new height when `step` changes. In between it simply follows its content (typing, a row
 * that opens), so nothing lags behind.
 */
export function useHeightGlide(ref: RefObject<HTMLElement | null>, step: string) {
  const height = useRef(0);
  const running = useRef<Animation | null>(null);
  const before = useRef(step);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => { height.current = element.offsetHeight; });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || before.current === step) return;
    before.current = step;
    const from = height.current;
    running.current?.cancel();
    const to = element.offsetHeight;
    if (!from || Math.abs(to - from) < 2 || reducedMotion()) return;
    element.style.overflowY = 'hidden';
    const animation = element.animate([{ height: `${from}px` }, { height: `${to}px` }], GLIDE);
    running.current = animation;
    const settle = () => { if (running.current === animation) { running.current = null; element.style.overflowY = ''; } };
    animation.finished.then(settle, settle);
  }, [ref, step]);
}

const rowsOf = (list: HTMLElement | null) => [...(list?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];

/**
 * Rows that stay glide to their new place when others come or go. Call the returned function right before the change;
 * rows are recognised by `data-row`.
 */
export function useRowGlide(list: RefObject<HTMLElement | null>) {
  const tops = useRef<Map<string, number> | null>(null);
  // After every render, but only at work when a change was announced.
  useLayoutEffect(() => {
    const before = tops.current;
    if (!before) return;
    tops.current = null;
    if (reducedMotion()) return;
    rowsOf(list.current).forEach((row) => {
      const from = before.get(row.dataset.row ?? '');
      const moved = from == null ? 0 : from - row.offsetTop;
      if (Math.abs(moved) > 1) row.animate([{ translate: `0 ${moved}px` }, { translate: '0 0' }], GLIDE);
    });
  });
  return () => { tops.current = new Map(rowsOf(list.current).map((row) => [row.dataset.row ?? '', row.offsetTop])); };
}
