import { useEffect, useRef, useState } from 'react';

/**
 * Eases a number from its last shown value to `target`; jumps straight there with reduced motion.
 * `from` is where the very first animation starts (0 by default).
 */
export function useCountUp(target: number, duration = 900, from = 0): number {
  const [value, setValue] = useState(from);
  const shown = useRef(from);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const origin = shown.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = reduce ? 1 : Math.min((now - start) / duration, 1);
      const next = origin + (target - origin) * (1 - Math.pow(1 - t, 3));
      shown.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
