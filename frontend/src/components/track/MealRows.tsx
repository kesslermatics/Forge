import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Check, ChevronDown, Loader2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { searchFoods, type FoodSummary, type SmartTrackItem, type SmartTrackOption } from '../../api/api';
import { haptic } from '../navigation';
import Collapse from './Collapse';
import SwapLabel from './SwapLabel';
import type { BasketItem, SmartLeftover } from './basketStore';
import { names } from './sourceWords';
import { BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, fmt, fmtAmount, foodKey, parseAmount, scaled, toAmountInput } from './trackUtils';

const RED = '#fca5a5';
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
  return <div className="space-y-1.5 pt-2">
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

/** What the text or photo said about the amount, before a product is found. */
function saidAmount(item: SmartTrackItem): string | null {
  if (item.portion && item.count) {
    const word = item.portion === 'packung' ? (item.count > 1 ? 'Packungen' : 'Packung') : (item.count > 1 ? 'Portionen' : 'Portion');
    return `${item.count === 0.5 ? '½' : fmtAmount(item.count)} ${word}`;
  }
  return item.amount == null ? null : `${fmtAmount(item.amount)} ${item.unit}`;
}

/** Everything worth knowing about a product at a glance, as one quiet line. */
function factsOf(item: BasketItem): string {
  const { smart } = item;
  const values = item.source === 'estimate';
  const guess = smart?.estimated && !smart.note
    ? (values ? 'Menge und Werte geschätzt' : 'geschätzt')
    : [smart?.note, values ? 'Werte geschätzt' : null].filter(Boolean).join(' · ');
  // What was recognised, whenever the product's name does not say it: a wrong match is visible at a glance.
  const recognisedAs = smart && !smart.unsure && !names(item.name, smart.query) ? `für „${smart.query}“` : null;
  return [guess, item.brand, recognisedAs].filter(Boolean).join(' · ');
}

const VERDICT: Record<SmartLeftover['kind'], { text: string; color: string }> = {
  skipped: { text: 'weggelassen', color: FAINT },
  open: { text: 'welches?', color: SAND },
  missing: { text: 'nicht gefunden', color: RED },
};

export interface FoodRowActions {
  onAmount: (key: string, amount: number) => void;
  onRemove: (key: string) => void;
  onSwap: (key: string, option: SmartTrackOption, keepAmount: boolean) => void;
  onConfirm: (key: string) => void;
}

/**
 * One food, from the moment it is recognised until it is tracked. First only its name, then the product and its values
 * appear in the same row, and once the list is ready a tap opens it for changes.
 */
export function FoodRow({ rowKey, said, item, leftover, live, delay, open, extra, onOpen, onAmount, onRemove, onSwap, onConfirm }: FoodRowActions & {
  rowKey: string;
  /** What was recognised, as long as the search is running. */
  said?: SmartTrackItem;
  item?: BasketItem;
  /** The search is through and found no pick. */
  leftover?: SmartLeftover;
  /** The list is ready: the row can be changed. */
  live: boolean;
  /** When the row pops up, in ms. */
  delay: number;
  /** Which part of the row is open. */
  open: 'amount' | 'swap' | null;
  /** More to change, below the amount. */
  extra?: ReactNode;
  onOpen: (part: 'amount' | 'swap' | null) => void;
}) {
  // Text while typing ("12,"); the list keeps the last valid number.
  const [draft, setDraft] = useState<string | null>(null);
  const smart = item?.smart;
  const name = item?.name ?? said?.name ?? '';
  const amount = item ? `${fmtAmount(item.amount)} ${item.unit}` : said ? saidAmount(said) : null;
  const facts = item ? factsOf(item) : '';
  const verdict = leftover && VERDICT[leftover.kind];
  const kcal = item ? scaled(item.per_100.kcal, item.amount) : null;
  const unsure = Boolean(smart?.unsure);

  const nudge = (direction: 1 | -1) => {
    if (!item) return;
    const step = stepFor(direction > 0 ? item.amount : item.amount - 1);
    const next = Math.round((item.amount + direction * step) / step) * step;
    if (next < 1) return;
    haptic('tap');
    setDraft(null);
    onAmount(item.key, Math.min(10000, next));
  };

  return <li data-row={rowKey} className="smart-row smart-pop" data-tone={live && unsure ? 'unsure' : open ? 'open' : undefined} style={{ animationDelay: `${delay}ms` }}>
    <button type="button" disabled={!live || !item} aria-expanded={live ? open != null : undefined} onClick={() => { haptic('tap'); onOpen(open ? null : 'amount'); }}
      aria-label={live && item ? `${name}, ${amount}, ${fmt(kcal)} kcal, ändern` : undefined}
      className="smart-row-head flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2 text-left">
      <span className="min-w-0 flex-1" style={{ opacity: leftover?.kind === 'skipped' ? 0.5 : 1, transition: 'opacity 0.3s' }}>
        <span className="block text-[14.5px] font-medium leading-snug" style={{ color: TEXT }}><SwapLabel id={name} text={name} align="start" wrap={open != null} /></span>
        <span className="mt-0.5 flex min-h-5 items-center gap-1.5 text-[12px]" style={{ color: DIM }}>
          {amount && <span className="smart-amount" data-ready={Boolean(item)}>{amount}</span>}
          {facts && <span className="smart-value min-w-0 truncate">{facts}</span>}
        </span>
      </span>
      {item
        ? <span className="smart-value shrink-0 text-right tabular-nums">
          <span className="block text-[16px] font-semibold leading-snug" style={{ color: TEXT }}>{fmt(kcal)}<span className="ml-0.5 text-[10.5px] font-normal" style={{ color: DIM }}>kcal</span></span>
          <span className="block text-[11.5px] leading-snug" style={{ color: FAINT }}>{fmt(scaled(item.per_100.protein, item.amount), 1)} g P</span>
        </span>
        : verdict
          ? <span className="smart-value shrink-0 text-[12px]" style={{ color: verdict.color }}>{verdict.text}</span>
          : <span className="forge-skeleton h-4 w-14 shrink-0 rounded-full" aria-hidden="true" />}
    </button>

    {item && smart && <Collapse open={live && unsure}>
      <div className="mx-3.5 flex items-center gap-1.5 pb-2.5 pt-2" style={{ borderTop: `1px solid ${SAND}22` }}>
        <p className="min-w-0 flex-1 text-[12.5px] leading-snug" style={{ color: SAND }}>Passt das zu „{smart.query}“?</p>
        <button type="button" onClick={() => { haptic('tap'); onOpen(open === 'swap' ? null : 'swap'); }} aria-expanded={open === 'swap'}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-semibold relative hit" style={{ color: open === 'swap' ? SAND : DIM }}>
          <ArrowLeftRight size={13} />Andere
        </button>
        <button type="button" onClick={() => { haptic('success'); onConfirm(item.key); onOpen(null); }}
          className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold relative hit" style={{ color: ON_GOLD, background: GOLD_METAL }}>
          <Check size={14} strokeWidth={2.6} />Passt
        </button>
      </div>
    </Collapse>}

    {item && <Collapse open={live && open != null}>
      <div className="px-3.5 pb-3.5 pt-1">
        <div className="flex items-center rounded-xl" style={{ background: 'rgba(0,0,0,0.22)', border: '1px solid rgba(255,247,235,0.08)' }}>
          <button type="button" onClick={() => nudge(-1)} disabled={item.amount <= 5} aria-label={`${item.name} weniger`} className="tap flex h-12 w-14 shrink-0 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={17} /></button>
          <label className="flex min-w-0 flex-1 items-center justify-center gap-1">
            <input
              value={draft ?? toAmountInput(item.amount)}
              onChange={(event) => {
                const raw = event.target.value.replace(/[^\d.,]/g, '').slice(0, 7);
                setDraft(raw);
                const parsed = parseAmount(raw);
                if (parsed) onAmount(item.key, parsed);
              }}
              onFocus={(event) => event.target.select()}
              onBlur={() => setDraft(null)}
              inputMode="decimal"
              enterKeyHint="done"
              aria-label={`Menge ${item.name} in ${item.unit}`}
              className="track-amount-input h-12 w-[72px] min-w-0 bg-transparent text-right text-[19px] font-semibold tabular-nums outline-none"
              style={{ color: TEXT }}
            />
            <span className="text-[13.5px]" style={{ color: DIM }}>{item.unit}</span>
          </label>
          <button type="button" onClick={() => nudge(1)} aria-label={`${item.name} mehr`} className="tap flex h-12 w-14 shrink-0 items-center justify-center rounded-xl" style={{ color: SAND }}><Plus size={17} /></button>
        </div>
        {extra}
        <div className="mt-1.5 flex gap-1.5">
          {smart && <button type="button" onClick={() => { haptic('tap'); onOpen(open === 'swap' ? 'amount' : 'swap'); }} aria-expanded={open === 'swap'}
            className="tap flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-semibold" style={{ color: open === 'swap' ? SAND : DIM }}><ArrowLeftRight size={14} />Anderes Produkt</button>}
          <button type="button" onClick={() => { haptic('tap'); onRemove(item.key); }} aria-label={`${item.name} aus der Liste nehmen`}
            className="tap flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-semibold" style={{ color: DIM }}><Trash2 size={14} />Entfernen</button>
        </div>
        {smart && <Collapse open={open === 'swap'}>
          <SwapPanel item={item} options={smart.options.filter((option) => foodKey(option) !== item.key)}
            onPick={(option, keepAmount) => { onSwap(item.key, option, keepAmount); setDraft(null); onOpen(null); }} />
        </Collapse>}
      </div>
    </Collapse>}
  </li>;
}

/** Foods of the text or photo that did not make it into the list. */
export function Leftovers({ title = 'Noch nicht in der Liste', leftovers, minKcal, onAdd, onSearch, onDismiss }: {
  title?: string;
  leftovers: SmartLeftover[];
  /** The kcal floor below which foods were left out. */
  minKcal: number;
  onAdd: (leftover: SmartLeftover, option: SmartTrackOption) => void;
  onSearch: (leftover: SmartLeftover) => void;
  onDismiss: (id: string) => void;
}) {
  const [skippedOpen, setSkippedOpen] = useState(false);
  const open = leftovers.filter((leftover) => leftover.kind !== 'skipped');
  const skipped = leftovers.filter((leftover) => leftover.kind === 'skipped');
  return <>
    {open.length > 0 && <section aria-label={title} className="mt-4">
      <p className="px-1 text-[12px] font-medium" style={{ color: DIM }}>{title}</p>
      <ul className="mt-2 space-y-1.5">{open.map((leftover) => <li key={leftover.id} className="smart-pop rounded-2xl p-3" style={{ border: `1px dashed ${BORDER}` }}>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium" style={{ color: TEXT }}>{leftover.query}</span>
            <span className="block text-[12px]" style={{ color: leftover.kind === 'open' ? SAND : DIM }}>{leftover.kind === 'open' ? 'Welches meinst du?' : 'Nichts Passendes gefunden'}</span>
          </p>
          <button type="button" onClick={() => { haptic('tap'); onSearch(leftover); }}
            className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold relative hit" style={{ color: SAND, background: 'rgba(239,192,98,0.08)' }}><Search size={13} />Suchen</button>
          <button type="button" onClick={() => { haptic('tap'); onDismiss(leftover.id); }} aria-label={`${leftover.query} verwerfen`}
            className="tap -mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: FAINT }}><X size={16} /></button>
        </div>
        {leftover.kind === 'open' && <ul className="mt-2 space-y-1">
          {leftover.options.map((option) => <OptionRow key={foodKey(option)} option={option} amount={option.amount} onPick={() => onAdd(leftover, option)} />)}
        </ul>}
      </li>)}</ul>
    </section>}

    {skipped.length > 0 && <section className="smart-pop mt-3">
      <button type="button" onClick={() => { haptic('tap'); setSkippedOpen((value) => !value); }} aria-expanded={skippedOpen}
        className="tap flex min-h-11 w-full items-center gap-2 px-1 py-1.5 text-left">
        <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: DIM }}>
          {skipped.length === 1 ? '1 Kleinigkeit' : `${skipped.length} Kleinigkeiten`} unter {fmt(minKcal)} kcal weggelassen
        </span>
        <ChevronDown size={14} className="shrink-0" style={{ color: DIM, transform: skippedOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s cubic-bezier(0.23, 1, 0.32, 1)' }} />
      </button>
      <Collapse open={skippedOpen}>
        <ul>{skipped.map((leftover) => {
          const option = leftover.options[0];
          return <li key={leftover.id} className="flex items-center gap-2 px-1 py-1" style={{ borderTop: '1px solid rgba(255,247,235,0.05)' }}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]" style={{ color: TEXT }}>{option?.name ?? leftover.query}</span>
              {option && <span className="block text-[11.5px] tabular-nums" style={{ color: DIM }}>{fmtAmount(option.amount)} {option.unit} · {fmt(leftover.kcal, 1)} kcal</span>}
            </span>
            {option && <button type="button" onClick={() => onAdd(leftover, option)} aria-label={`${option.name} doch in die Liste`}
              className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: SAND }}><Plus size={17} /></button>}
          </li>;
        })}</ul>
      </Collapse>
    </section>}
  </>;
}
