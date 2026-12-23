import { useEffect, useRef } from 'react';
import { DIM, EMBER_BORDER, HOT } from './workshop';

/** One choice out of a few, all in sight: a row to swipe instead of a list to open. */
export default function ChoiceChips<T extends string | null>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T; onChange: (value: T) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // The chosen one is always completely visible.
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (chip && row.current) row.current.scrollTo({ left: chip.offsetLeft - (row.current.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [value]);
  return <div ref={row} role="radiogroup" aria-label={label} className="forge-chip-row relative -mx-4 flex gap-2 overflow-x-auto px-4">
    {options.map((option) => {
      const chosen = option.id === value;
      return <button key={option.id ?? 'all'} type="button" role="radio" aria-checked={chosen} onClick={() => onChange(option.id)}
        className="tap hit relative h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150"
        style={{ color: chosen ? HOT : DIM, background: chosen ? 'rgba(255,154,60,0.16)' : 'rgba(255,247,235,0.03)', boxShadow: `inset 0 0 0 1px ${chosen ? 'rgba(255,154,60,0.5)' : EMBER_BORDER}` }}>{option.name}</button>;
    })}
  </div>;
}
