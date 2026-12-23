import { useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '../exitGhost';
import { fmt } from './trackUtils';

/** A number that counts to its new value. */
export default function RollingNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const from = shown.current;
    const write = (next: number) => { shown.current = next; element.textContent = fmt(next); };
    if (Math.abs(value - from) < 1 || reducedMotion()) { write(value); return; }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, (now - start) / 420);
      write(from + (value - from) * (1 - (1 - share) ** 3));
      if (share < 1) frame = requestAnimationFrame(step);
    });
    write(from);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref} />;
}
