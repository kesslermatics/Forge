import { useEffect, useState } from 'react';
import { useCountUp } from '../nutrition/useCountUp';
import { fmt, signed } from './format';

/** A number that counts up from zero, starting after `delay` ms. */
export function CountUp({ value, decimals = 0, delay = 0, duration = 1100, signedValue = false }: {
  value: number; decimals?: number; delay?: number; duration?: number; signedValue?: boolean;
}) {
  const [target, setTarget] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setTarget(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  const shown = useCountUp(target, duration);
  const rounded = Number(shown.toFixed(decimals));
  return <>{signedValue ? signed(rounded, decimals) : fmt(rounded, decimals)}</>;
}
