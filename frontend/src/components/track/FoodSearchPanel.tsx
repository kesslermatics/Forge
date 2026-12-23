import { useEffect, useRef, useState } from 'react';
import { Check, Clock3, History, Leaf, ListPlus, Plus, Search, Sparkles, X } from 'lucide-react';
import { searchFoods, type FoodSummary, type RecentFoods, type TrackContext } from '../../api/api';
import { recentFoods } from '../../loading/pages';
import { peekFresh } from '../../loading/fresh';
import { loadPage } from '../../loading/usePageData';
import { haptic } from '../navigation';
import { useSwipe } from '../forge/useSwipe';
import { ATTRIBUTION, BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, cacheSearch, cachedSearch, fmt, fmtAmount, foodKey, scaled } from './trackUtils';

interface Props {
  query: string;
  onQueryChange: (value: string) => void;
  /** Quick add with the item's default amount; resolves once the entry is stored. */
  onQuickAdd: (item: FoodSummary) => Promise<void>;
  onOpenFood: (item: FoodSummary) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** Meal and day being tracked: suggestions, order and default amounts depend on them. */
  context: TrackContext;
  slotName: string;
  /** Swiping a row to the right puts the food on the meal's temporary list; ``from`` is where the row was. */
  onSwipeAdd?: (item: FoodSummary, from: DOMRect) => void;
  /** Show the one-line hint about swiping (while the list is still empty). */
  swipeHint?: boolean;
}

/** A burst of quick adds of one food: the button confirms each tap at once and counts them. */
interface AddState { status: 'done' | 'error'; count: number }
/** The confirmation stays this long after the last tap, then the button is a "+" again. */
const CONFIRM_MS = 900;

/** How far a row has to be pulled to the right before letting go adds it to the list. */
const SWIPE_ADD = 84;

/** One food: tap opens it, "+" tracks the default amount, a swipe to the right collects it in the list. */
function FoodRow({ item, state, onOpen, onQuickAdd, onSwipeAdd }: {
  item: FoodSummary;
  state: AddState | undefined;
  onOpen: () => void;
  onQuickAdd: () => void;
  onSwipeAdd?: (from: DOMRect) => void;
}) {
  const [armedNow, setArmedNow] = useState(false);
  const [landed, setLanded] = useState(0);
  // Keeps the "added" look on the revealed strip while the row springs back.
  const [holding, setHolding] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const done = state?.status === 'done';
  const armed = armedNow || holding;
  // Values refer to the amount that the + button tracks, not to 100 g.
  const kcal = scaled(item.kcal, item.default_amount);
  const protein = scaled(item.protein, item.default_amount);

  // Swipe right: the row follows the finger and stops at a detent; past it (or with a quick flick)
  // the food lands on the meal's list. The strip behind reads its progress from two CSS variables,
  // written straight to the DOM, so nothing re-renders while the finger moves.
  const swipe = useSwipe(surfaceRef, {
    direction: 1,
    threshold: SWIPE_ADD,
    enabled: Boolean(onSwipeAdd),
    detent: true,
    onMove: (distance) => {
      const strip = stripRef.current;
      if (!strip) return;
      // While dragging the strip follows at once; after letting go it fades out with the row.
      strip.style.transition = distance > 0 ? 'background 0.18s, color 0.18s' : 'background 0.18s, color 0.18s, opacity 0.3s';
      strip.style.setProperty('--dx', String(distance));
      strip.style.setProperty('--p', String(Math.min(1, distance / SWIPE_ADD)));
    },
    onArmed: (value) => { setArmedNow(value); if (value) haptic('tap'); },
    onCommit: () => {
      if (!onSwipeAdd || !rowRef.current) return;
      onSwipeAdd(rowRef.current.getBoundingClientRect());
      setLanded((count) => count + 1);
      setHolding(true);
      window.setTimeout(() => setHolding(false), 380);
    },
  });

  return <li ref={rowRef} className="relative overflow-hidden rounded-2xl">
    {onSwipeAdd && <div ref={stripRef} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center gap-2 rounded-2xl pl-4 text-[12.5px] font-semibold"
      style={{
        opacity: holding ? 1 : 'clamp(0, calc(var(--dx, 0) * 100), 1)',
        color: armed ? '#16130f' : SAND,
        background: armed ? `${GOLD_METAL}` : 'rgba(239,192,98,calc(0.06 + var(--p, 0) * 0.12))',
        transition: 'background 0.18s, color 0.18s, opacity 0.3s',
      }}>
      <span className="flex" style={{ transform: armed ? 'scale(1.18)' : 'scale(calc(0.7 + var(--p, 0) * 0.3)) rotate(calc(-12deg + var(--p, 0) * 12deg))', transition: 'transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)' }}><ListPlus size={19} /></span>
      <span style={{ opacity: 'clamp(0, calc((var(--dx, 0) - 24) / 40), 1)' }}>{armed ? 'Loslassen' : 'In die Liste'}</span>
    </div>}
    <div
      ref={surfaceRef}
      className="relative flex items-center rounded-2xl"
      {...swipe}
      style={{
        // Opaque, so the strip behind only shows where the row has moved away.
        background: onSwipeAdd ? '#16130f' : undefined,
        touchAction: 'pan-y',
      }}
    >
      {(landed > 0 || done) && <span key={done ? `t${state.count}` : `l${landed}`} aria-hidden="true" className="track-row-flash pointer-events-none absolute inset-0 rounded-2xl" />}
      <button type="button" onClick={() => { haptic('tap'); onOpen(); }} className="tap flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-3 pr-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {item.tracked_count > 0 && !item.suggested && <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(239,192,98,0.14)', color: SAND }} role="img" aria-label="Schon getrackt"><History size={11} /></span>}
            <span className="truncate text-[16px] font-medium leading-snug" style={{ color: TEXT }}>{item.name}</span>
            {item.source === 'bls' && <Leaf size={13} className="shrink-0" style={{ color: '#83d6ad' }} aria-label="Grundnahrungsmittel" />}
          </span>
          {item.brand && <span className="block truncate text-[13px] leading-snug" style={{ color: DIM }}>{item.brand}</span>}
          <span className="block truncate text-[13px] leading-snug tabular-nums" style={{ color: FAINT }}>{fmtAmount(item.default_amount)} {item.unit}</span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-[16px] font-semibold leading-snug" style={{ color: TEXT }}>{fmt(kcal)}<span className="ml-0.5 text-[11px] font-normal" style={{ color: DIM }}>kcal</span></span>
          {protein != null && <span className="block text-[12px] leading-snug" style={{ color: FAINT }}>{fmt(protein, 1)} g P</span>}
        </span>
      </button>
      <button
        type="button"
        onClick={onQuickAdd}
        aria-label={`${item.name} mit ${fmtAmount(item.default_amount)} ${item.unit} hinzufügen`}
        className="tap relative mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        style={done
          ? { color: ON_GOLD, background: GOLD_METAL, transition: 'background-color 0.12s' }
          : { color: state?.status === 'error' ? '#fca5a5' : SAND, background: 'rgba(239,192,98,0.1)', border: `1px solid ${state?.status === 'error' ? 'rgba(248,113,113,0.4)' : `${SAND}40`}`, transition: 'background-color 0.12s' }}
      >
        {/* Keyed by the tap count, so every tap replays the pop. */}
        <span key={done ? state.count : 'idle'} className={done ? 'track-add-pop flex' : 'flex'}>{done ? <Check size={18} /> : <Plus size={20} />}</span>
        {done && state.count > 1 && <span key={`n${state.count}`} className="track-count-bump absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums"
          style={{ color: SAND, background: '#2a2318', border: `1px solid ${SAND}66` }} aria-hidden="true">{state.count}×</span>}
      </button>
      {/* Without a swipe (keyboard, screen reader) the list is still reachable. */}
      {onSwipeAdd && <button type="button" className="sr-only" onClick={() => { if (rowRef.current) onSwipeAdd(rowRef.current.getBoundingClientRect()); }}>{item.name} zur Liste hinzufügen</button>}
    </div>
  </li>;
}

const scopeOf = (context: TrackContext) => `${context.slotId ?? 'unassigned'}|${context.date}`;

/** Inline live search: this meal's habits and recent foods while empty, hybrid catalog search while typing. */
export default function FoodSearchPanel({ query, onQueryChange, onQuickAdd, onOpenFood, inputRef, context, slotName, onSwipeAdd, swipeHint }: Props) {
  const trimmed = query.trim();
  const searchable = trimmed.length >= 2;
  const scope = scopeOf(context);
  const [fetched, setFetched] = useState<{ q: string; items?: FoodSummary[]; error?: string } | null>(null);
  const [recent, setRecent] = useState<RecentFoods | null>(() => peekFresh<RecentFoods>(recentFoods(context.slotId, context.date).key) ?? null);
  const [added, setAdded] = useState<Record<string, AddState>>({});
  const timers = useRef<Record<string, number>>({});
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    // What is on the screen stays: the list never changes under the finger.
    loadPage(recentFoods(context.slotId, context.date))
      .then((data) => { if (active) setRecent((current) => current ?? data); })
      .catch(() => { if (active) setRecent((current) => current ?? { items: [], basis: null }); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  useEffect(() => () => Object.values(timers.current).forEach((timer) => window.clearTimeout(timer)), []);

  // Results are derived: cache hit → instant; otherwise the previous list stays (dimmed) until the new one arrives.
  const cached = searchable ? cachedSearch(scope, trimmed) : undefined;
  const current = fetched?.q === trimmed ? fetched : null;
  const results = cached ?? current?.items ?? (searchable ? fetched?.items ?? null : null);
  const error = current?.error ?? null;
  const searching = searchable && !cached && !current;

  useEffect(() => {
    if (!searchable || cachedSearch(scope, trimmed)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchFoods(trimmed, context, controller.signal)
        .then((data) => { cacheSearch(scope, trimmed, data.items); setFetched({ q: trimmed, items: data.items }); })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setFetched((previous) => ({ q: trimmed, items: previous?.items, error: caught instanceof Error ? caught.message : 'Suche fehlgeschlagen.' }));
        });
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmed, searchable, scope]);

  // Confirmed on tap (the request runs in the background), so a second "+" never has to wait.
  const quickAdd = (item: FoodSummary) => {
    const key = foodKey(item);
    haptic('add');
    setAdded((state) => ({ ...state, [key]: { status: 'done', count: state[key]?.status === 'done' ? state[key].count + 1 : 1 } }));
    window.clearTimeout(timers.current[key]);
    timers.current[key] = window.setTimeout(() => setAdded((state) => { const next = { ...state }; delete next[key]; return next; }), CONFIRM_MS);
    onQuickAdd(item).catch(() => {
      haptic('warning');
      window.clearTimeout(timers.current[key]);
      setAdded((state) => ({ ...state, [key]: { status: 'error', count: 0 } }));
    });
  };

  // Lift the field to the top on focus, so the list stays visible above the keyboard.
  const liftIntoView = () => window.setTimeout(() => sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 260);

  const row = (item: FoodSummary) => {
    const key = foodKey(item);
    return <FoodRow key={key} item={item} state={added[key]} onOpen={() => onOpenFood(item)} onQuickAdd={() => quickAdd(item)}
      onSwipeAdd={onSwipeAdd ? (from) => onSwipeAdd(item, from) : undefined} />;
  };

  const heading = (icon: React.ReactNode, label: string) =>
    <h3 className="flex items-center gap-1.5 px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: SAND }}>{icon}{label}</h3>;

  const empty = (title: string, text: string) => <div className="px-6 py-10 text-center">
    <p className="text-[14px] font-medium" style={{ color: TEXT }}>{title}</p>
    <p className="mt-1 text-[12px]" style={{ color: DIM }}>{text}</p>
  </div>;

  const skeleton = <div aria-hidden="true" className="space-y-2 pt-1">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="page-breath h-[60px] rounded-2xl" style={{ animationDelay: `${item * 90}ms`, opacity: 1 - item * 0.16 }} />)}</div>;

  const idle = () => {
    if (recent == null) return skeleton;
    if (!recent.items.length) return empty('Noch nichts getrackt', 'Was du trackst, erscheint hier für den schnellen Zugriff.');
    const habits = recent.items.filter((item) => item.suggested);
    const others = recent.items.filter((item) => !item.suggested);
    return <div className="space-y-4">
      {habits.length > 0 && <div>
        {heading(recent.basis === 'time' ? <Clock3 size={12} /> : <Sparkles size={12} />, recent.basis === 'time' ? 'Typisch um diese Zeit' : `Typisch für ${slotName}`)}
        <ul className="-mx-2 space-y-0.5">{habits.map(row)}</ul>
      </div>}
      {others.length > 0 && <div>
        {heading(<History size={12} />, 'Zuletzt getrackt')}
        <ul className="-mx-2 space-y-0.5">{others.map(row)}</ul>
      </div>}
    </div>;
  };

  return <section ref={sectionRef} className="scroll-mt-[68px]" aria-label="Lebensmittel suchen">
    <label className="track-search flex h-[52px] items-center gap-2.5 rounded-2xl px-4" data-searching={searching || undefined} style={{ background: 'rgba(255,247,235,0.05)', border: `1px solid ${query ? `${SAND}66` : BORDER}`, transition: 'border-color 0.2s' }}>
      <Search size={18} className="shrink-0" style={{ color: query ? SAND : DIM, transition: 'color 0.2s ease-out' }} />
      <input ref={inputRef} value={query} onChange={(event) => onQueryChange(event.target.value)} onFocus={liftIntoView}
        type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder="Lebensmittel oder Marke suchen" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" style={{ color: TEXT }} aria-label="Lebensmittel suchen" />
      {query && <button type="button" onClick={() => { onQueryChange(''); inputRef.current?.focus(); }} aria-label="Suche leeren" className="tap -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={15} /></button>}
    </label>

    {onSwipeAdd && swipeHint && <p className="flex items-center gap-1.5 px-1 pt-2.5 text-[11px]" style={{ color: FAINT }}><ListPlus size={13} style={{ color: SAND }} />Produkt nach rechts wischen, um eine Mahlzeit zusammenzustellen</p>}
    <div className="pt-3" aria-live="polite">
      {error && <p className="my-2 rounded-xl px-3 py-2.5 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}
      {!searchable ? idle()
        : results == null ? skeleton
          : results.length
            ? <ul className={`-mx-2 space-y-0.5 transition-opacity duration-200 ${searching ? 'opacity-55' : 'opacity-100'}`}>{results.map(row)}</ul>
            : empty('Nichts gefunden', 'Versuch einen anderen Begriff oder scanne den Barcode.')}
      {searchable && results && results.length > 0 && <p className="px-4 pt-4 text-center text-[10px] leading-relaxed" style={{ color: FAINT }}>{ATTRIBUTION}</p>}
    </div>
  </section>;
}
