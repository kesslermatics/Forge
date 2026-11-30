import { useEffect, useState } from 'react';
import { ChevronRight, Loader2, Play } from 'lucide-react';
import { listRecaps } from '../../api/api';
import type { RecapSummary, StoredRecap } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import { weekRange } from './format';
import './recap.css';

const SPARKS = [
  { x: '62%', duration: '3.4s', delay: '0s', drift: '-14px' },
  { x: '74%', duration: '4.1s', delay: '1.1s', drift: '10px' },
  { x: '83%', duration: '3.1s', delay: '2.2s', drift: '-6px' },
  { x: '91%', duration: '4.6s', delay: '0.6s', drift: '-18px' },
  { x: '68%', duration: '3.8s', delay: '2.9s', drift: '12px' },
  { x: '87%', duration: '3.3s', delay: '1.7s', drift: '4px' },
];

/** Glowing card on the home screen while the newest recap is unseen. */
export function RecapCard({ stored, opening, onOpen }: { stored: StoredRecap; opening: boolean; onOpen: () => void }) {
  const { week, headline } = stored.recap;
  return <button type="button" className="recap-card tap forge-anim" onClick={onOpen} disabled={opening} aria-label={`Wochenrückblick Woche ${week.number} ansehen`}>
    {SPARKS.map((spark) => <span key={spark.x} aria-hidden="true" className="recap-card-spark"
      style={{ '--x': spark.x, '--duration': spark.duration, '--delay': spark.delay, '--drift': spark.drift } as React.CSSProperties} />)}
    <span className="relative flex items-start justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-[13px] font-medium" style={{ color: 'rgba(255,217,160,0.85)' }}>Dein Wochenrückblick ist da</span>
        <span className="mt-2 block text-[21px] font-semibold leading-snug tracking-tight">{headline}</span>
      </span>
      <span aria-hidden="true" className="recap-display shrink-0 text-[64px]" style={{ color: '#ffd38f', textShadow: '0 0 24px rgba(255,140,40,0.55)' }}>{week.number}</span>
    </span>
    <span className="relative mt-4 flex items-center justify-between gap-3">
      <span className="text-[13px]" style={{ color: 'rgba(246,234,214,0.65)' }}>{weekRange(week.start, week.end)}</span>
      <span className="flex h-10 items-center gap-2 rounded-full pl-3 pr-4 text-[14px] font-semibold" style={{ background: '#ffd38f', color: '#1a0f06' }}>
        {opening ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />}Ansehen
      </span>
    </span>
  </button>;
}

export function ArchiveSheet({ onOpen, onClose }: { onOpen: (id: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<RecapSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { listRecaps().then(setItems).catch(() => setFailed(true)); }, []);
  return <ForgeSheet label="Wochenrückblicke" onClose={onClose}>
    <div className="px-5 pb-6 pt-2">
      <h2 className="text-[20px] font-semibold tracking-tight" style={{ color: '#f2ece0' }}>Wochenrückblicke</h2>
      {failed && <p className="mt-4 text-[14px]" style={{ color: '#fca5a5' }}>Die Rückblicke konnten nicht geladen werden.</p>}
      {!items && !failed && <div className="mt-4 space-y-2">{[0, 1, 2].map((item) => <div key={item} className="forge-skeleton h-16 rounded-2xl" />)}</div>}
      {items && <ul className="mt-4 flex flex-col gap-2">
        {items.map((item) => {
          const start = new Date(`${item.week_start}T12:00:00`);
          const end = new Date(start); end.setDate(start.getDate() + 6);
          return <li key={item.id}>
            <button type="button" onClick={() => onOpen(item.id)} className="tap flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left"
              style={{ background: 'rgba(232,197,138,0.07)', border: '1px solid rgba(232,197,138,0.14)' }}>
              <span className="recap-display w-12 shrink-0 text-[38px]" style={{ color: '#e8c58a' }}>{item.week_number}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold" style={{ color: '#f2ece0' }}>{item.headline}</span>
                <span className="mt-0.5 block text-[12px]" style={{ color: 'rgba(242,236,226,0.5)' }}>
                  {weekRange(item.week_start, end.toISOString().slice(0, 10))}{item.seen ? '' : ', neu'}
                </span>
              </span>
              <ChevronRight size={16} style={{ color: 'rgba(242,236,226,0.35)' }} />
            </button>
          </li>;
        })}
      </ul>}
    </div>
  </ForgeSheet>;
}
