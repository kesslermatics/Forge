import { useState } from 'react';
import type { RankOverview } from '../../api/api';
import Emblem from '../ranks/Emblem';
import RanksSheet from '../ranks/RanksSheet';
import { TIER_COLOR } from '../ranks/rankMath';

/** The average rank on Home, between the name and the streak; a tap shows every rank. */
export default function HomeRank({ data }: { data: RankOverview | null }) {
  const [open, setOpen] = useState(false);
  const overall = data?.enabled !== false ? data?.overall : null;
  if (!data || !overall) return null;
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`Gesamtrang ${overall.label}, alle Ränge zeigen`}
      className="tap flex shrink-0 flex-col items-center">
      <Emblem tier={overall.tier} step={overall.step} size={46} />
      <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: TIER_COLOR[overall.tier] }}>{overall.label}</span>
    </button>
    {open && <RanksSheet data={data} onClose={() => setOpen(false)} />}
  </>;
}
