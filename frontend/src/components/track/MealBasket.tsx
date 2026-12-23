import type { Ref } from 'react';
import { Check, ChevronUp, ListPlus, Loader2 } from 'lucide-react';
import { haptic } from '../navigation';
import { basketTotals, type BasketItem } from './basketStore';
import { DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, fmt } from './trackUtils';

/** Bottom bar while the list has items: totals at a glance, tap to adjust, one tap to track all. */
export default function MealBasketBar({ ref, items, bump, busy, onOpen, onTrack }: {
  /** The bar itself: the sheet grows out of it and shrinks back into it. */
  ref?: Ref<HTMLDivElement>;
  items: BasketItem[];
  /** Changes on every landed item; replays the bump. */
  bump: number;
  busy: boolean;
  onOpen: () => void;
  onTrack: () => void;
}) {
  const totals = basketTotals(items);
  const unsure = items.filter((item) => item.smart?.unsure).length;
  return <div className="fixed inset-x-0 z-30" style={{ bottom: 'var(--forge-nav-h, 64px)', transition: 'bottom 0.2s' }}>
    <div className="mx-auto max-w-2xl px-3 pb-3 pt-3" style={{ background: 'linear-gradient(180deg, rgba(22,19,15,0) 0%, rgba(22,19,15,0.96) 32%)' }}>
      <div ref={ref} className="track-basket-in flex items-center gap-1.5 rounded-[20px] p-1.5" style={{ background: '#211c14', border: `1px solid ${SAND}40`, boxShadow: '0 18px 40px -18px rgba(0,0,0,0.95)' }}>
        <button type="button" onClick={() => { haptic('tap'); onOpen(); }} aria-label={`Liste mit ${items.length} Produkten anpassen`} className="tap flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-1 pl-1 pr-2 text-left">
          <span data-basket-target key={bump} className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${bump ? 'track-basket-bump' : ''}`} style={{ color: SAND, background: 'rgba(239,192,98,0.12)' }}>
            <ListPlus size={19} />
            <span className="absolute -right-1 -top-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold tabular-nums" style={{ color: ON_GOLD, background: GOLD_METAL }}>{items.length}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold tabular-nums" style={{ color: TEXT }}>{fmt(totals.kcal)} kcal · {fmt(totals.protein)} g P</span>
            <span className="block truncate text-[11px]" style={{ color: DIM }}>
              {items.length === 1 ? '1 Produkt' : `${items.length} Produkte`} · {unsure ? <span style={{ color: SAND }}>{unsure} prüfen</span> : 'Mengen anpassen'}
            </span>
          </span>
          <ChevronUp size={16} className="shrink-0" style={{ color: FAINT }} />
        </button>
        <button type="button" onClick={onTrack} disabled={busy} className="tap flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-4 text-[13.5px] font-semibold disabled:opacity-60" style={{ color: ON_GOLD, background: GOLD_METAL }}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={2.6} />}Tracken
        </button>
      </div>
    </div>
  </div>;
}
