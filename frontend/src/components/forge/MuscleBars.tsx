import { muscleLabel } from './labels';
import { groupContributions } from './muscles';
import { EMBER, EMBER_LIGHT, TEXT } from './workshop';

/**
 * Where a day's working sets go per muscle group, as slim bars instead of chips: the primary muscle's group
 * counts 1, every other named group 0.5 per set (./muscles), the strongest group fills the bar.
 */
export default function MuscleBars({ entries, limit = 5 }: { entries: { primary: string; secondary: string[]; sets: number }[]; limit?: number }) {
  const totals = new Map<string, number>();
  entries.forEach((entry) => {
    groupContributions(entry.primary, entry.secondary).forEach((weight, group) => totals.set(group, (totals.get(group) ?? 0) + entry.sets * weight));
  });
  const rows = [...totals].sort((a, b) => b[1] - a[1]).slice(0, limit);
  if (!rows.length) return null;
  const max = rows[0][1] || 1;
  return <ul className="flex flex-col gap-1.5" aria-label="Sätze pro Muskelgruppe">
    {rows.map(([muscle, sets], index) => <li key={muscle} className="grid items-center gap-2.5" style={{ gridTemplateColumns: '88px 1fr 34px' }}>
      <span className="truncate text-[12.5px]" style={{ color: TEXT }}>{muscleLabel(muscle)}</span>
      <span className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.06)' }} aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${(sets / max) * 100}%`, background: index === 0 ? EMBER : EMBER_LIGHT, opacity: index === 0 ? 1 : 0.65, transition: 'width 0.5s cubic-bezier(0.22,1,0.36,1)' }} />
      </span>
      <span className="text-right text-[12px] tabular-nums" style={{ color: 'rgba(242,236,226,0.6)' }}>{sets.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</span>
    </li>)}
  </ul>;
}
