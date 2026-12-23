import { useCallback, useEffect, useState } from 'react';
import type { EstimatedFood, FoodSummary, FoodUnit, SmartTrackEvent, SmartTrackItem, SmartTrackOption, TrackEntry, TrackFood } from '../../api/api';
import { GOLD_METAL, ON_GOLD, foodKey, scaled } from './trackUtils';

/** How an item recognised in a text or on a photo got into the list. */
export interface BasketSmart {
  /** What was recognised ("Olivenöl"). */
  query: string;
  /** The model was not sure about the product: the list asks for a check. */
  unsure: boolean;
  /** The amount is a guess (no grams in the text, or seen on a photo). */
  estimated: boolean;
  /** Where the amount comes from: "1 Packung", "wie zuletzt". */
  note: string | null;
  /** Candidates, the current product included, each with the amount it would get. */
  options: SmartTrackOption[];
  /** The user set the amount: a product swap keeps it. */
  amountEdited: boolean;
}

/** A food collected by swiping (or recognised in a text or photo), not tracked yet. Nutrients are per 100 g/ml. */
export interface BasketItem {
  key: string;
  source: FoodSummary['source'];
  source_id: string;
  name: string;
  brand: string | null;
  unit: FoodUnit;
  per_100: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };
  amount: number;
  /** The other values of an estimated food; catalog foods have theirs on the server. */
  extras?: Pick<EstimatedFood, 'sugar' | 'fiber' | 'saturated' | 'salt'>;
  smart?: BasketSmart;
}

/** A recognised food that did not go into the list. */
export interface SmartLeftover {
  /** The position in its text; the page makes it unique across runs. */
  id: string;
  /** What was recognised ("Ras el Hanout"). */
  query: string;
  /** `skipped`: below the kcal floor; `open`: candidates but no pick; `missing`: nothing found or the search failed. */
  kind: 'skipped' | 'open' | 'missing';
  options: SmartTrackOption[];
  /** kcal of the first option at its amount (for `skipped`). */
  kcal: number | null;
}

/** One text or photo, recognised: what goes into the list and what does not. */
export interface Recognition {
  items: BasketItem[];
  leftovers: SmartLeftover[];
  /** The kcal floor the server used. */
  minKcal: number;
}

type Macros = { kcal: number; protein: number; carbs: number; fat: number };
export type ItemResult = Extract<SmartTrackEvent, { type: 'item' }>;

const STORAGE_PREFIX = 'forge-track-basket:';
const MAX_AMOUNT = 10000;

export function basketTotals(items: BasketItem[]): Macros {
  return items.reduce((acc, item) => ({
    kcal: acc.kcal + (scaled(item.per_100.kcal, item.amount) ?? 0),
    protein: acc.protein + (scaled(item.per_100.protein, item.amount) ?? 0),
    carbs: acc.carbs + (scaled(item.per_100.carbs, item.amount) ?? 0),
    fat: acc.fat + (scaled(item.per_100.fat, item.amount) ?? 0),
  }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}

/** What the server needs to track a food: the values too when no catalog has them. */
export function trackFood(item: BasketItem): TrackFood {
  const { source, source_id, amount, per_100: { kcal, protein, carbs, fat } } = item;
  if (source !== 'estimate') return { source, source_id, amount };
  const extras = item.extras ?? { sugar: null, fiber: null, saturated: null, salt: null };
  return { source, source_id, amount, food: { name: item.name, brand: item.brand, unit: item.unit,
    kcal: kcal ?? 0, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0, ...extras } };
}

/** The same for an entry that was deleted and comes back. */
export const trackAgain = (entry: TrackEntry): TrackFood => trackFood({ ...entry, key: foodKey(entry), extras: entry.per_100 });

/** A recognised food as list item, with the option's own amount. */
export function basketItemFrom(option: SmartTrackOption, smart: { query: string; unsure: boolean; options: SmartTrackOption[] }): BasketItem {
  return {
    key: foodKey(option), source: option.source, source_id: option.source_id, name: option.name, brand: option.brand, unit: option.unit,
    per_100: { kcal: option.kcal, protein: option.protein, carbs: option.carbs, fat: option.fat }, amount: option.amount,
    ...(option.source === 'estimate' ? { extras: { sugar: option.sugar ?? null, fiber: option.fiber ?? null, saturated: option.saturated ?? null, salt: option.salt ?? null } } : {}),
    smart: { ...smart, estimated: option.estimated, note: option.amount_note, amountEdited: false },
  };
}

/**
 * Where one recognised food goes: a pick (sure or not) or the estimate into the list, the rest is left over.
 * A food without a result (the stream broke off) counts as missing, so it can still be searched by hand.
 */
export function placed(item: SmartTrackItem, result: ItemResult | undefined): { item: BasketItem } | { leftover: SmartLeftover } {
  const options = result?.alternatives ?? [];
  const leftover = { id: String(item.index), query: item.name, options, kcal: result?.kcal ?? null };
  if (result?.skipped) return { leftover: { ...leftover, kind: 'skipped' } };
  if (result && ['found', 'estimate', 'unsure'].includes(result.status) && options.length) {
    return { item: basketItemFrom(options[0], { query: item.name, unsure: result.status === 'unsure', options }) };
  }
  return { leftover: { ...leftover, kind: result?.status === 'open' && options.length ? 'open' : 'missing' } };
}

/** The results of one recognition, sorted into list and leftovers. */
export function recognitionFrom(parsed: SmartTrackItem[], results: Map<number, ItemResult>, minKcal: number): Recognition {
  const items: BasketItem[] = [];
  const leftovers: SmartLeftover[] = [];
  for (const item of parsed) {
    const place = placed(item, results.get(item.index));
    if ('item' in place) items.push(place.item); else leftovers.push(place.leftover);
  }
  return { items, leftovers, minKcal };
}

/** A typed amount replaces the guess. */
export const withAmount = (item: BasketItem, amount: number): BasketItem => ({
  ...item, amount, ...(item.smart ? { smart: { ...item.smart, amountEdited: true, estimated: false, note: null } } : {}),
});

/** Another food for a recognised one; it keeps an amount the user set (or with `keepAmount`), otherwise takes its own. */
export function swapped(item: BasketItem, option: SmartTrackOption, keepAmount: boolean): BasketItem {
  if (!item.smart) return item;
  const next = basketItemFrom(option, { query: item.smart.query, unsure: false, options: item.smart.options });
  if (item.smart.amountEdited) return withAmount(next, item.amount);
  return keepAmount ? { ...next, amount: item.amount } : next;
}

/** "Passt": the user checked an unsure product. */
export const confirmed = (item: BasketItem): BasketItem => (item.smart ? { ...item, smart: { ...item.smart, unsure: false } } : item);

/** The same food twice: one row with both amounts. A package note no longer fits the sum. */
function merged(existing: BasketItem, incoming: BasketItem): BasketItem {
  const smart = existing.smart ?? incoming.smart;
  return { ...existing, amount: Math.min(MAX_AMOUNT, existing.amount + incoming.amount), ...(smart ? { smart: { ...smart, note: null } } : {}) };
}

function withItem(current: BasketItem[], incoming: BasketItem): BasketItem[] {
  return current.some((item) => item.key === incoming.key)
    ? current.map((item) => item.key === incoming.key ? merged(item, incoming) : item)
    : [...current, incoming];
}

function read(scope: string): BasketItem[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + scope);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed as BasketItem[] : [];
  } catch {
    return [];
  }
}

/**
 * The temporary list of one meal on one day. Kept in sessionStorage, so it survives opening a
 * product page and coming back (and a reload), but not the end of the browser session.
 */
export function useMealBasket(scope: string) {
  const [state, setState] = useState(() => ({ scope, items: read(scope) }));
  // Another meal or day: switch to its own list while rendering.
  const items = state.scope === scope ? state.items : read(scope);
  if (state.scope !== scope) setState({ scope, items });

  useEffect(() => {
    try {
      if (items.length) sessionStorage.setItem(STORAGE_PREFIX + scope, JSON.stringify(items));
      else sessionStorage.removeItem(STORAGE_PREFIX + scope);
    } catch { /* storage full or blocked: the list just stays in memory */ }
  }, [scope, items]);

  const update = useCallback((change: (current: BasketItem[]) => BasketItem[]) =>
    setState((current) => ({ scope: current.scope, items: change(current.items) })), []);

  /** A food swiped in twice gets a second portion instead of a second row. */
  const add = useCallback((food: FoodSummary) => update((current) => withItem(current, {
    key: foodKey(food), source: food.source, source_id: food.source_id, name: food.name, brand: food.brand, unit: food.unit,
    per_100: { kcal: food.kcal, protein: food.protein, carbs: food.carbs, fat: food.fat }, amount: food.default_amount,
  })), [update]);
  /** Recognised foods, appended in the order of the text. */
  const addMany = useCallback((incoming: BasketItem[]) => update((current) => incoming.reduce(withItem, current)), [update]);
  const setAmount = useCallback((key: string, amount: number) => update((current) => current.map((item) => item.key === key ? withAmount(item, amount) : item)), [update]);
  const swap = useCallback((key: string, option: SmartTrackOption, keepAmount = false) => update((current) => {
    const item = current.find((entry) => entry.key === key);
    if (!item?.smart) return current;
    const next = swapped(item, option, keepAmount);
    if (current.some((entry) => entry.key === next.key && entry.key !== key)) return withItem(current.filter((entry) => entry.key !== key), next);
    return current.map((entry) => entry.key === key ? next : entry);
  }), [update]);
  const confirm = useCallback((key: string) => update((current) => current.map((item) => item.key === key ? confirmed(item) : item)), [update]);
  const remove = useCallback((key: string) => update((current) => current.filter((item) => item.key !== key)), [update]);
  const clear = useCallback(() => update(() => []), [update]);

  return { items, add, addMany, setAmount, swap, confirm, remove, clear };
}

/**
 * A chip with the food's name flies from the swiped row into the list button. Resolves when it
 * has landed (at once without a target or with reduced motion), so the button can bump then.
 */
export function flyToBasket(from: DOMRect, label: string): Promise<void> {
  const target = document.querySelector('[data-basket-target]');
  if (!target || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof document.body.animate !== 'function') return Promise.resolve();
  const to = target.getBoundingClientRect();
  const chip = document.createElement('div');
  chip.textContent = label;
  Object.assign(chip.style, {
    position: 'fixed', left: `${from.left + 12}px`, top: `${from.top + from.height / 2 - 17}px`, height: '34px', maxWidth: '220px',
    padding: '0 14px', display: 'flex', alignItems: 'center', borderRadius: '999px', background: GOLD_METAL, color: ON_GOLD,
    fontSize: '13px', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
    zIndex: '70', pointerEvents: 'none', boxShadow: '0 14px 30px -10px rgba(0,0,0,0.85)', willChange: 'transform, opacity',
  });
  document.body.appendChild(chip);
  const start = chip.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (start.left + start.width / 2);
  const dy = to.top + to.height / 2 - (start.top + start.height / 2);
  // Lifts a little first, then drops into the button in an arc while shrinking.
  const animation = chip.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.25}px, ${Math.min(dy * 0.15, 0) - 28}px) scale(1.04)`, opacity: 1, offset: 0.28 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.18)`, opacity: 0.35 },
  ], { duration: 560, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' });
  return animation.finished.then(() => undefined, () => undefined).finally(() => chip.remove());
}
