const STACK_BARS = 16;

/** The weight steps as a little stack of plates, lightest left; long lists are sampled evenly. */
export default function WeightStack({ weights }: { weights: number[] }) {
  const sorted = [...weights].sort((a, b) => a - b);
  const shown = sorted.length <= STACK_BARS ? sorted : Array.from({ length: STACK_BARS }, (_, index) => sorted[Math.round((index / (STACK_BARS - 1)) * (sorted.length - 1))]);
  const max = sorted.at(-1) || 1;
  return <span className="flex h-7 items-end gap-[3px]" aria-hidden="true">
    {shown.map((weight, index) => <span key={`${weight}-${index}`} className="w-[5px] rounded-[2px]" style={{ height: `${18 + (weight / max) * 82}%`, background: `rgba(255,154,60,${0.35 + (index / shown.length) * 0.6})` }} />)}
  </span>;
}
