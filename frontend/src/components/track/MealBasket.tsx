import { useEffect, useState } from 'react';
import { ArrowLeftRight, Check, ChevronDown, ChevronUp, ListPlus, Loader2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { searchFoods, type FoodSummary, type SmartTrackOption } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import { haptic } from '../navigation';
import { MacroPills } from './shared';
import { basketTotals, type BasketItem, type SmartLeftover } from './basketStore';
import { BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, fmt, fmtAmount, foodKey, parseAmount, scaled, toAmountInput } from './trackUtils';

const unsureCount = (items: BasketItem[]) => items.filter((item) => item.smart?.unsure).length;

/** Bottom bar while the list has items: totals at a glance, tap to adjust, one tap to track all. */
export function MealBasketBar({ items, bump, busy, onOpen, onTrack }: {
  items: BasketItem[];
  /** Changes on every landed item; replays the bump. */
  bump: number;
  busy: boolean;
  onOpen: () => void;
  onTrack: () => void;
}) {
  const totals = basketTotals(items);
  const unsure = unsureCount(items);
  return <div className="fixed inset-x-0 z-30" style={{ bottom: 'var(--forge-nav-h, 64px)', transition: 'bottom 0.2s' }}>
    <div className="mx-auto max-w-2xl px-3 pb-3 pt-3" style={{ background: 'linear-gradient(180deg, rgba(22,19,15,0) 0%, rgba(22,19,15,0.96) 32%)' }}>
      <div className="track-basket-in flex items-center gap-1.5 rounded-[20px] p-1.5" style={{ background: '#211c14', border: `1px solid ${SAND}40`, boxShadow: '0 18px 40px -18px rgba(0,0,0,0.95)' }}>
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

const stepFor = (amount: number) => amount >= 200 ? 25 : amount >= 50 ? 10 : 5;

/** A candidate product: name and kcal per 100 on the left, the amount it would get and its kcal on the right. */
function OptionRow({ option, amount, onPick }: { option: SmartTrackOption; amount: number; onPick: () => void }) {
  const kcal = scaled(option.kcal, amount);
  return <li>
    <button type="button" onClick={() => { haptic('tap'); onPick(); }}
      className="tap flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left"
      style={{ background: 'rgba(255,247,235,0.04)', border: `1px solid ${BORDER}` }}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium" style={{ color: TEXT }}>{option.name}</span>
        <span className="block truncate text-[11px]" style={{ color: DIM }}>
          {[option.brand, `${fmt(option.kcal)} kcal`].filter(Boolean).join(' · ')}<span style={{ color: FAINT }}> / 100 {option.unit}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[11.5px] font-semibold tabular-nums" style={{ color: SAND }}>{fmtAmount(amount)} {option.unit}</span>
        {kcal != null && <span className="block text-[10.5px] tabular-nums" style={{ color: DIM }}>{fmt(kcal)} kcal</span>}
      </span>
    </button>
  </li>;
}

const SEARCH_DELAY_MS = 250;

/**
 * Everything a recognised food could be instead: the other candidates and a search. A food picked from the search
 * takes over the amount, because the text or photo already told how much was eaten.
 */
function SwapPanel({ item, options, onPick }: { item: BasketItem; options: SmartTrackOption[]; onPick: (option: SmartTrackOption, keepAmount: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; items: FoodSummary[]; failed?: boolean } | null>(null);
  const wanted = query.trim();
  useEffect(() => {
    if (wanted.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchFoods(wanted, undefined, controller.signal)
        .then((result) => setFound({ query: wanted, items: result.items.filter((food) => food.kcal != null).slice(0, 6) }))
        .catch(() => { if (!controller.signal.aborted) setFound({ query: wanted, items: [], failed: true }); });
    }, SEARCH_DELAY_MS);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [wanted]);
  const searching = wanted.length >= 2;
  const ready = searching && found?.query === wanted;
  return <div className="forge-expand mt-2 space-y-1.5">
    <label className="flex h-11 items-center gap-2 rounded-xl px-3" style={{ background: 'rgba(0,0,0,0.2)', border: `1px solid ${BORDER}` }}>
      <Search size={14} className="shrink-0" style={{ color: SAND }} />
      <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        aria-label={`Anderes Lebensmittel statt ${item.name} suchen`} placeholder="Etwas anderes suchen"
        className="h-full w-full min-w-0 bg-transparent text-[13.5px] outline-none pointer-coarse:text-[16px]" style={{ color: TEXT }} />
      {searching && !ready && <Loader2 size={14} className="shrink-0 animate-spin" style={{ color: DIM }} />}
    </label>
    {ready && !found.items.length && <p className="px-1 text-[12px]" style={{ color: DIM }}>{found.failed ? 'Die Suche hat nicht geklappt.' : 'Nichts gefunden.'}</p>}
    <ul className="space-y-1">
      {ready ? found.items.map((food) => {
        const option: SmartTrackOption = { ...food, amount: item.amount, estimated: item.smart?.estimated ?? false, amount_note: null, servings: [] };
        return <OptionRow key={foodKey(food)} option={option} amount={item.amount} onPick={() => onPick(option, true)} />;
      }) : !searching && options.map((option) => <OptionRow key={foodKey(option)} option={option} amount={item.smart?.amountEdited ? item.amount : option.amount}
        onPick={() => onPick(option, false)} />)}
    </ul>
  </div>;
}

/** The list itself: a stepper per product, live totals and what is left of the day afterwards. */
export function MealBasketSheet({
  items, photo, leftovers, minKcal, slotName, remainingKcal, busy, error,
  onAmount, onRemove, onSwap, onConfirm, onAddLeftover, onSearchLeftover, onDismissLeftover, onClear, onTrack, onClose,
}: {
  items: BasketItem[];
  /** The photo the foods were recognised on. */
  photo: string | null;
  /** Foods of a text or photo that did not go into the list. */
  leftovers: SmartLeftover[];
  /** The kcal floor below which foods were left out. */
  minKcal: number;
  slotName: string;
  /** Left of today's kcal target before this list (null without a target). */
  remainingKcal: number | null;
  busy: boolean;
  error: string | null;
  onAmount: (key: string, amount: number) => void;
  onRemove: (key: string) => void;
  onSwap: (key: string, option: SmartTrackOption, keepAmount: boolean) => void;
  onConfirm: (key: string) => void;
  onAddLeftover: (leftover: SmartLeftover, option: SmartTrackOption) => void;
  onSearchLeftover: (leftover: SmartLeftover) => void;
  onDismissLeftover: (id: string) => void;
  onClear: () => void;
  onTrack: () => void;
  onClose: () => void;
}) {
  // Text while typing ("12,"); the list keeps the last valid number.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // The product whose alternatives are open.
  const [swapping, setSwapping] = useState<string | null>(null);
  const [skippedOpen, setSkippedOpen] = useState(false);
  const [photoLarge, setPhotoLarge] = useState(false);
  // Rows fill in one after another when the sheet opens; later rows come at once.
  const [stagger, setStagger] = useState(true);
  useEffect(() => { const timer = window.setTimeout(() => setStagger(false), 900); return () => window.clearTimeout(timer); }, []);

  const totals = basketTotals(items);
  const after = remainingKcal == null ? null : remainingKcal - totals.kcal;
  const unsure = unsureCount(items);
  const recognised = items.some((item) => item.smart);
  const open = leftovers.filter((leftover) => leftover.kind !== 'skipped');
  const skipped = leftovers.filter((leftover) => leftover.kind === 'skipped');
  const dropDraft = (key: string) => setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });

  const nudge = (item: BasketItem, direction: 1 | -1) => {
    const step = stepFor(direction > 0 ? item.amount : item.amount - 1);
    const next = Math.round((item.amount + direction * step) / step) * step;
    if (next < 1) return;
    haptic('tap');
    dropDraft(item.key);
    onAmount(item.key, Math.min(10000, next));
  };

  const toggleSwap = (key: string) => { haptic('tap'); setSwapping((current) => current === key ? null : key); };

  const itemRow = (item: BasketItem, index: number) => {
    const kcal = scaled(item.per_100.kcal, item.amount);
    const protein = scaled(item.per_100.protein, item.amount);
    const smart = item.smart;
    const others = smart?.options.filter((option) => foodKey(option) !== item.key) ?? [];
    const amountHint = smart?.note ?? (smart?.estimated ? 'Menge geschätzt' : null);
    // What was recognised, whenever the product is called something else: a wrong match is visible at a glance.
    const recognisedAs = smart && !smart.unsure && smart.query.toLowerCase() !== item.name.toLowerCase() ? smart.query : null;
    const facts = [item.brand, item.source === 'estimate' ? 'Werte geschätzt' : null].filter(Boolean).join(' · ');
    return <li key={item.key} className="forge-msg-in rounded-2xl p-3"
      style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${smart?.unsure ? `${SAND}55` : BORDER}`, animationDelay: stagger ? `${Math.min(index, 14) * 40}ms` : undefined }}>
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug" style={{ color: TEXT }}>
          <span className="block truncate">{item.name}</span>
          {(facts || amountHint) && <span className="block truncate text-[12px] font-normal" style={{ color: FAINT }}>
            {facts}{facts && amountHint ? ' · ' : ''}{amountHint && <span style={{ color: smart?.estimated ? SAND : FAINT }}>{amountHint}</span>}
          </span>}
          {recognisedAs && <span className="block truncate text-[12px] font-normal" style={{ color: DIM }}>Erkannt: {recognisedAs}</span>}
        </p>
        {smart && !smart.unsure && <button type="button" onClick={() => toggleSwap(item.key)} aria-expanded={swapping === item.key} aria-label={`Anderes Produkt für ${item.name}`}
          className="tap -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: swapping === item.key ? SAND : FAINT }}><ArrowLeftRight size={15} /></button>}
        <button type="button" onClick={() => { haptic('tap'); onRemove(item.key); }} aria-label={`${item.name} aus der Liste nehmen`} className="tap -mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: FAINT }}><X size={16} /></button>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center rounded-xl" style={{ background: 'rgba(255,247,235,0.045)', border: '1px solid rgba(255,247,235,0.09)' }}>
          <button type="button" onClick={() => nudge(item, -1)} disabled={item.amount <= 5} aria-label={`${item.name} weniger`} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={16} /></button>
          <label className="flex min-w-0 flex-1 items-center justify-center gap-1">
            <input
              value={drafts[item.key] ?? toAmountInput(item.amount)}
              onChange={(event) => {
                const raw = event.target.value.replace(/[^\d.,]/g, '').slice(0, 7);
                setDrafts((current) => ({ ...current, [item.key]: raw }));
                const parsed = parseAmount(raw);
                if (parsed) onAmount(item.key, parsed);
              }}
              onFocus={(event) => event.target.select()}
              onBlur={() => dropDraft(item.key)}
              inputMode="decimal"
              enterKeyHint="done"
              aria-label={`Menge ${item.name} in ${item.unit}`}
              className="track-amount-input h-11 w-[70px] min-w-0 bg-transparent text-right text-[17px] font-semibold tabular-nums outline-none"
              style={{ color: TEXT }}
            />
            <span className="text-[13px]" style={{ color: DIM }}>{item.unit}</span>
          </label>
          <button type="button" onClick={() => nudge(item, 1)} aria-label={`${item.name} mehr`} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ color: SAND }}><Plus size={16} /></button>
        </div>
        <span className="w-[74px] shrink-0 text-right tabular-nums">
          <span key={Math.round(kcal ?? 0)} className="track-number block text-[16px] font-semibold leading-snug" style={{ color: TEXT }}>{fmt(kcal)}<span className="ml-0.5 text-[10.5px] font-normal" style={{ color: DIM }}>kcal</span></span>
          <span className="block text-[11.5px] leading-snug" style={{ color: FAINT }}>{fmt(protein, 1)} g P</span>
        </span>
      </div>
      {smart?.unsure && <div className="mt-2.5 flex items-center gap-1.5 pt-2.5" style={{ borderTop: `1px solid ${SAND}22` }}>
        <p className="min-w-0 flex-1 text-[12px] leading-snug" style={{ color: SAND }}>Passt das zu „{smart.query}“?</p>
        <button type="button" onClick={() => toggleSwap(item.key)} aria-expanded={swapping === item.key}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-semibold relative hit" style={{ color: swapping === item.key ? SAND : DIM }}>
          <ArrowLeftRight size={13} />Andere
        </button>
        <button type="button" onClick={() => { haptic('success'); onConfirm(item.key); if (swapping === item.key) setSwapping(null); }}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold relative hit" style={{ color: ON_GOLD, background: GOLD_METAL }}>
          <Check size={14} strokeWidth={2.6} />Passt
        </button>
      </div>}
      {smart && swapping === item.key && <SwapPanel item={item} options={others}
        onPick={(option, keepAmount) => { onSwap(item.key, option, keepAmount); dropDraft(item.key); setSwapping(null); }} />}
    </li>;
  };

  return <ForgeSheet tone="fuel" label="Liste anpassen" onClose={onClose}>
    <div className="space-y-4 p-1">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: SAND }}>{slotName}</p>
          <h2 className="mt-1 text-[20px] font-semibold leading-tight" style={{ color: TEXT }}>Zusammenstellen</h2>
          <p className="mt-1 text-[12px]" style={{ color: DIM }}>
            {recognised ? 'Prüf Produkte und Mengen, dann alles auf einmal tracken.' : 'Mengen anpassen, dann alles auf einmal tracken.'}
            {unsure > 0 && <span style={{ color: SAND }}> {unsure === 1 ? 'Bei einem Produkt' : `Bei ${unsure} Produkten`} bin ich unsicher.</span>}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={17} /></button>
      </div>

      {photo && <button type="button" onClick={() => { haptic('tap'); setPhotoLarge((large) => !large); }} aria-expanded={photoLarge}
        aria-label={photoLarge ? 'Foto verkleinern' : 'Foto ganz zeigen'} className="tap block w-full overflow-hidden rounded-2xl" style={{ border: `1px solid ${BORDER}` }}>
        <img src={photo} alt="Dein Foto" className={`w-full ${photoLarge ? 'max-h-[60dvh] object-contain' : 'h-32 object-cover'}`} />
      </button>}

      {items.length > 0
        ? <ul className="space-y-2">{items.map(itemRow)}</ul>
        : <p className="px-1 text-[12.5px]" style={{ color: DIM }}>Noch nichts in der Liste.</p>}

      {open.length > 0 && <section aria-label="Noch nicht in der Liste">
        <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: DIM }}>Noch nicht in der Liste</p>
        <ul className="mt-2 space-y-2">{open.map((leftover) => <li key={leftover.id} className="forge-msg-in rounded-2xl p-3" style={{ border: `1px dashed ${BORDER}` }}>
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium" style={{ color: TEXT }}>{leftover.query}</span>
              <span className="block text-[11.5px]" style={{ color: leftover.kind === 'open' ? SAND : DIM }}>{leftover.kind === 'open' ? 'Welches meinst du?' : 'Nichts Passendes gefunden'}</span>
            </p>
            <button type="button" onClick={() => { haptic('tap'); onSearchLeftover(leftover); }}
              className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold relative hit" style={{ color: SAND, background: 'rgba(239,192,98,0.08)' }}><Search size={13} />Suchen</button>
            <button type="button" onClick={() => { haptic('tap'); onDismissLeftover(leftover.id); }} aria-label={`${leftover.query} verwerfen`}
              className="tap -mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: FAINT }}><X size={16} /></button>
          </div>
          {leftover.kind === 'open' && <ul className="mt-2 space-y-1">
            {leftover.options.map((option) => <OptionRow key={foodKey(option)} option={option} amount={option.amount} onPick={() => onAddLeftover(leftover, option)} />)}
          </ul>}
        </li>)}</ul>
      </section>}

      {skipped.length > 0 && <section className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.02)', border: `1px solid ${BORDER}` }}>
        <button type="button" onClick={() => { haptic('tap'); setSkippedOpen((value) => !value); }} aria-expanded={skippedOpen}
          className="tap flex min-h-12 w-full items-center gap-2 px-3.5 py-2.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-medium" style={{ color: TEXT }}>
              {skipped.length === 1 ? '1 Kleinigkeit' : `${skipped.length} Kleinigkeiten`} unter {fmt(minKcal)} kcal weggelassen
            </span>
            {!skippedOpen && <span className="block truncate text-[11.5px]" style={{ color: FAINT }}>{skipped.map((leftover) => leftover.query).join(', ')}</span>}
          </span>
          <ChevronDown size={15} className="shrink-0" style={{ color: DIM, transform: skippedOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }} />
        </button>
        {skippedOpen && <ul className="forge-expand px-3.5 pb-2">{skipped.map((leftover) => {
          const option = leftover.options[0];
          return <li key={leftover.id} className="flex items-center gap-2 py-1" style={{ borderTop: '1px solid rgba(255,247,235,0.05)' }}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]" style={{ color: TEXT }}>{option?.name ?? leftover.query}</span>
              {option && <span className="block text-[11px] tabular-nums" style={{ color: DIM }}>{fmtAmount(option.amount)} {option.unit} · {fmt(leftover.kcal, 1)} kcal</span>}
            </span>
            {option && <button type="button" onClick={() => onAddLeftover(leftover, option)} aria-label={`${option.name} doch in die Liste`}
              className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: SAND }}><Plus size={17} /></button>}
          </li>;
        })}</ul>}
      </section>}

      <section className="rounded-2xl p-3.5" style={{ background: 'rgba(239,192,98,0.07)', border: `1px solid ${SAND}33` }} aria-label="Summe der Liste">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: SAND }}>Summe</span>
          <span key={Math.round(totals.kcal)} className="track-number text-[22px] font-semibold tabular-nums" style={{ color: TEXT }}>{fmt(totals.kcal)}<span className="ml-1 text-[12px] font-normal" style={{ color: DIM }}>kcal</span></span>
        </div>
        <div className="mt-2.5"><MacroPills totals={totals} /></div>
        {after != null && <p className="mt-2.5 text-[12px] tabular-nums" style={{ color: after < 0 ? '#fca5a5' : DIM }}>
          {after < 0 ? `Damit ${fmt(-after)} kcal über deinem Tagesziel` : `Danach noch ${fmt(after)} kcal für heute offen`}
        </p>}
      </section>

      {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

      <div className="space-y-2">
        <button type="button" onClick={onTrack} disabled={busy || !items.length} className="btn-forge flex h-12 w-full items-center justify-center gap-2 text-[14px] disabled:opacity-60">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={2.6} />}
          {busy ? 'Wird getrackt…' : `${items.length === 1 ? '1 Produkt' : `${items.length} Produkte`} tracken`}
        </button>
        <button type="button" onClick={() => { haptic('tap'); onClear(); }} disabled={busy} className="tap flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-medium disabled:opacity-50" style={{ color: DIM }}>
          <Trash2 size={14} />Liste leeren
        </button>
      </div>
    </div>
  </ForgeSheet>;
}
