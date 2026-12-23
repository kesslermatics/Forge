import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Camera, Check, ChevronRight, MessageSquareText, ScanBarcode, Search, Trash2, Undo2 } from 'lucide-react';
import ForgeToast, { ToastArea } from '../ForgeToast';
import {
  createTrackEntry, deleteTrackEntry, removeNutritionInbox, updateTrackEntry,
  type FoodDetail, type FoodSummary, type MealSlot, type NutritionGoals, type SmartTrackOption, type TrackEntry, type TrackFood, type TrackMacros,
} from '../../api/api';
import { putFresh } from '../../loading/fresh';
import PageLoad from '../../loading/PageLoad';
import { foodDayPage, foodPage } from '../../loading/pages';
import type { FoodDay } from '../../loading/pages';
import { usePageData } from '../../loading/usePageData';
import { haptic, useGoBack } from '../navigation';
import { useRowGlide } from './glide';
import FoodSearchPanel from './FoodSearchPanel';
import BarcodeScannerSheet from './BarcodeScannerSheet';
import EntryEditSheet from './EntryEditSheet';
import MealBasketBar from './MealBasket';
import MealSheet, { type MealSource } from './MealSheet';
import type { SheetAnchor } from '../sheetMorph';
import { basketItemFrom, flyToBasket, trackAgain, trackFood, useMealBasket, type BasketItem, type Recognition, type SmartLeftover } from './basketStore';
import type { CraveHandover } from './craveRecipe';
import { MealBudgetStrip } from './Budget';
import { SlotIcon } from './shared';
import { useGoalStamps } from './goalStamps';
import GoalStampBanner from './GoalStampBanner';
import { BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, berlinToday, clearTrackFlash, fmt, fmtAmount, isValidIsoDate, peekTrackFlash, photoToDataUrl, shortDate } from './trackUtils';

const EMPTY: TrackMacros = { kcal: 0, protein: 0, carbs: 0, fat: 0, sugar: 0, fiber: 0, saturated: 0, salt: 0 };

function sum(entries: TrackEntry[]): TrackMacros {
  return entries.reduce((acc, entry) => ({
    kcal: acc.kcal + entry.kcal, protein: acc.protein + entry.protein, carbs: acc.carbs + entry.carbs, fat: acc.fat + entry.fat,
    sugar: acc.sugar + (entry.sugar ?? 0), fiber: acc.fiber + (entry.fiber ?? 0), saturated: acc.saturated + (entry.saturated ?? 0), salt: acc.salt + (entry.salt ?? 0),
  }), { ...EMPTY });
}

/** The rest of the day (everything but this meal) and the targets; this meal's own entries are added live. */
interface DayBase { others: TrackMacros; goals: NutritionGoals | null }

function minus(a: TrackMacros, b: TrackMacros): TrackMacros {
  return { kcal: a.kcal - b.kcal, protein: a.protein - b.protein, carbs: a.carbs - b.carbs, fat: a.fat - b.fat,
    sugar: a.sugar - b.sugar, fiber: a.fiber - b.fiber, saturated: a.saturated - b.saturated, salt: a.salt - b.salt };
}

interface Meal { slot: MealSlot; entries: TrackEntry[]; day: DayBase }

/** One meal out of the day; null when it no longer exists. */
function mealFrom(food: FoodDay, slotId: string | null): Meal | null {
  const slot = slotId ? food.slots.find((item) => item.id === slotId) : { id: 'unassigned', name: 'Ohne Mahlzeit', position: -1 };
  if (!slot) return null;
  const atLoad = slotId ? food.day.slots.find((item) => item.id === slotId)?.totals : food.day.unassigned.totals;
  return {
    slot, entries: food.entries.filter((entry) => (entry.slot_id ?? null) === slotId),
    day: { others: atLoad ? minus(food.day.totals, atLoad) : food.day.totals, goals: food.day.goals },
  };
}

type UndoText = { title: string; detail: string };
type Undo = { kind: 'added' | 'deleted'; entries: TrackEntry[] } & UndoText;
const UNDO_MS = 4500;
/** "Getrackt" stays on the button for a moment before the sheet goes. */
const TRACKED_MS = 620;
/** Several foods tracked at once light up in the list one after another. */
const FRESH_STAGGER_MS = 70;
const NO_SOURCE: MealSource = { photo: null, text: null };
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** The tracking sheet: entering a text or photo, or the list it (or swiping) filled. */
interface MealSheetState { stage: 'input' | 'list'; kind: 'text' | 'photo'; photo: string | null; draft?: string }
const addedText = (entry: TrackEntry): UndoText => ({ title: entry.name, detail: `${fmtAmount(entry.amount)} ${entry.unit} · ${fmt(entry.kcal)} kcal` });

/** One meal: what is in it, and every way to add to it. The day page has loaded all of it already. */
export default function TrackSlotPage() {
  const { slotId = '' } = useParams();
  const [params] = useSearchParams();
  const date = isValidIsoDate(params.get('date')) ? params.get('date')! : berlinToday();
  const goBack = useGoBack(`/nutrition/track${date === berlinToday() ? '' : `?date=${date}`}`);
  const page = usePageData(foodDayPage(date));
  const realSlotId = slotId === 'unassigned' ? null : slotId;
  const gone = page.data !== undefined && !mealFrom(page.data, realSlotId);
  return <div className="fuel relative">
    <button type="button" onClick={goBack} aria-label="Zurück zur Tagesübersicht" className="tap absolute left-0 top-0 z-10 flex h-11 w-11 items-center justify-center rounded-full" style={{ color: SAND, background: 'rgba(239,192,98,0.08)' }}><ArrowLeft size={19} /></button>
    <PageLoad key={`${slotId}|${date}`} id="meal" data={gone ? undefined : page.data} error={gone ? 'Diese Mahlzeit gibt es nicht mehr.' : page.error} onRetry={gone ? undefined : page.retry} cards={[44, 104, 150, 66, 52, 300]}>
      {(food) => <MealPage slotId={slotId} date={date} initial={mealFrom(food, realSlotId)!} reload={page.reload} food={food} />}
    </PageLoad>
  </div>;
}

function MealPage({ slotId, date, initial, food, reload }: { slotId: string; date: string; initial: Meal; food: FoodDay; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const realSlotId = slotId === 'unassigned' ? null : slotId;
  // The query lives in the URL, so coming back from a product restores the result list.
  const query = params.get('q') ?? '';

  const { slot, day: dayBase } = initial;
  const [entries, setEntries] = useState<TrackEntry[]>(initial.entries);
  // Asked again after something failed: what the server has counts.
  const [seen, setSeen] = useState(food);
  if (seen !== food) { setSeen(food); setEntries(initial.entries); }
  const [error, setError] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  // A recipe from Crave (banner on Home): its ingredients are recognised as soon as the page opens.
  const [crave, setCrave] = useState<CraveHandover | null>(() => (location.state as { crave?: CraveHandover } | null)?.crave ?? null);
  const [sheet, setSheet] = useState<MealSheetState | null>(() => crave ? { stage: 'input', kind: 'text', photo: null } : null);
  const cameraRef = useRef<HTMLInputElement>(null);
  // Where the sheet comes from and goes back to: the tapped tile, the bar with the list, the tracked foods.
  const textTile = useRef<HTMLButtonElement>(null);
  const cameraTile = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const trackedRef = useRef<HTMLElement>(null);
  const sheetHome = useRef<'text' | 'photo' | 'bar' | 'tracked' | null>(null);
  // A text that was typed and not sent survives closing the sheet.
  const draft = useRef('');
  const [editing, setEditing] = useState<TrackEntry | null>(null);
  // Temporary list built by swiping foods in the search; tracked in one go.
  const basket = useMealBasket(`${slotId}|${date}`);
  // The foods being tracked right now: they stay on screen until all of them are.
  const [batch, setBatch] = useState<BasketItem[] | null>(null);
  const [tracked, setTracked] = useState(false);
  const [basketError, setBasketError] = useState<string | null>(null);
  const [basketBump, setBasketBump] = useState(0);
  // Foods of a text or photo that did not go into the list (below the kcal floor, unclear, not found).
  const [leftovers, setLeftovers] = useState<SmartLeftover[]>([]);
  const [minKcal, setMinKcal] = useState(0);
  // The photo or text the list was made from, shown above it.
  const [source, setSource] = useState<MealSource>(NO_SOURCE);
  const recognitions = useRef(0);
  // An entry added on the product page arrives via the flash store for instant feedback.
  const [addedOnProduct] = useState(peekTrackFlash);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set(addedOnProduct ? [addedOnProduct.id] : []));
  const [undo, setUndo] = useState<Undo | null>(() => addedOnProduct ? { kind: 'added', entries: [addedOnProduct], ...addedText(addedOnProduct) } : null);
  const undoTimer = useRef<number>(0);
  // Tracked while the sheet stays open for the rest: "Rückgängig" is offered once it is closed.
  const heldUndo = useRef<TrackEntry[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  // The tracked list sits above the search panel: when it grows or shrinks, scroll by the same amount
  // so the food list (and its + buttons) stays put under the finger for repeated adds.
  const panelRef = useRef<HTMLDivElement>(null);
  const panelTop = useRef<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const glide = useRowGlide(listRef);
  const holdPanel = () => { panelTop.current = panelRef.current?.getBoundingClientRect().top ?? null; };

  useLayoutEffect(() => {
    const before = panelTop.current;
    panelTop.current = null;
    const after = panelRef.current?.getBoundingClientRect().top;
    if (before == null || after == null || Math.abs(after - before) < 1) return;
    window.scrollBy({ top: after - before, behavior: 'instant' });
  }, [entries]);

  const markFresh = useCallback((...ids: string[]) => {
    setFresh((current) => new Set([...current, ...ids]));
    window.setTimeout(() => setFresh((current) => new Set([...current].filter((id) => !ids.includes(id)))), 900 + ids.length * FRESH_STAGGER_MS);
  }, []);

  const showUndo = (kind: Undo['kind'], entries: TrackEntry[], text: UndoText) => {
    window.clearTimeout(undoTimer.current);
    setUndo({ kind, entries, ...text });
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  };

  useEffect(() => {
    if (!addedOnProduct) return;
    clearTrackFlash();
    haptic('success');
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
    const freshTimer = window.setTimeout(() => setFresh(new Set()), 800);
    return () => window.clearTimeout(freshTimer);
  }, [addedOnProduct]);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  // The hand-over is used once: a reload or coming back must not start the recipe again.
  useEffect(() => {
    if ((location.state as { crave?: unknown } | null)?.crave) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  const setQuery = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (value) next.set('q', value); else next.delete('q');
    return next;
  }, { replace: true });

  const addEntry = async (food: TrackFood) => {
    const entry = await createTrackEntry({ date, slot_id: realSlotId, ...food });
    holdPanel();
    setEntries((current) => [...current, entry]);
    markFresh(entry.id);
    return entry;
  };

  const quickAdd = async (item: FoodSummary) => {
    const entry = await addEntry({ source: item.source, source_id: item.source_id, amount: item.default_amount });
    showUndo('added', [entry], addedText(entry));
  };

  const removeEntry = async (entry: TrackEntry, offerUndo: boolean) => {
    setEditing(null);
    holdPanel(); glide();
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    try {
      await deleteTrackEntry(entry.id);
      haptic('delete');
      if (offerUndo) showUndo('deleted', [entry], { title: entry.name, detail: `${fmtAmount(entry.amount)} ${entry.unit} entfernt` });
      else setUndo(null);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Löschen fehlgeschlagen.');
      void reload();
    }
  };

  const undoLast = async () => {
    if (!undo) return;
    const { kind, entries: affected } = undo;
    setUndo(null);
    haptic('tap');
    if (kind === 'added') { for (const entry of affected) await removeEntry(entry, false); return; }
    try { for (const entry of affected) await addEntry(trackAgain(entry)); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Wiederherstellen fehlgeschlagen.'); }
  };

  const swipeAdd = (item: FoodSummary, from: DOMRect) => {
    haptic('basket');
    basket.add(item);
    // Two frames: the bar has to be rendered (first item) before the chip can aim at it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      void flyToBasket(from, item.name).then(() => setBasketBump((count) => count + 1));
    }));
  };

  const openSheet = (home: 'text' | 'photo' | 'bar', state: MealSheetState) => { sheetHome.current = home; setBasketError(null); setSheet(state); };

  const forgetSource = () => { setLeftovers([]); setSource(NO_SOURCE); };

  /** One undo for everything tracked since the sheet was opened. */
  const offerUndo = () => {
    const done = heldUndo.current;
    heldUndo.current = [];
    if (done.length) showUndo('added', done, done.length === 1 ? addedText(done[0])
      : { title: `${done.length} Produkte`, detail: `zusammen ${fmt(done.reduce((sum, entry) => sum + entry.kcal, 0))} kcal` });
  };

  const closeSheet = () => {
    const left = basket.items.length > 0;
    // With a list the sheet goes into its bar; without one there is nothing to come back to.
    if (sheet?.stage === 'list') { if (left) sheetHome.current = 'bar'; else { sheetHome.current = null; forgetSource(); } }
    setSheet(null);
    offerUndo();
    // Closed early: the recipe keeps waiting in the banner.
    setCrave(null);
  };

  /** The list ran empty: there is nothing to come back to. */
  const endSheet = () => { sheetHome.current = null; forgetSource(); setSheet(null); offerUndo(); };

  const sheetAnchor = (): SheetAnchor | null => {
    const home = sheetHome.current;
    const element = home === 'text' ? textTile.current : home === 'photo' ? cameraTile.current : home === 'bar' ? barRef.current : home === 'tracked' ? trackedRef.current : null;
    return element && { element, kind: home === 'tracked' ? 'place' : 'button' };
  };

  const trackBasket = async () => {
    if (batch || !basket.items.length) return;
    const foods = basket.items;
    const inSheet = sheet != null;
    setBatch(foods); setBasketError(null);
    const done: TrackEntry[] = [];
    let failure: string | null = null;
    try {
      for (const item of foods) {
        done.push(await createTrackEntry({ date, slot_id: realSlotId, ...trackFood(item) }));
        // Gone from the stored list at once: leaving the page now must not track it twice.
        basket.remove(item.key);
      }
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Tracken fehlgeschlagen.';
      failure = done.length ? `${message} ${done.length} von ${foods.length} sind schon getrackt, der Rest bleibt in der Liste.` : message;
    }
    // Foods nothing was found for stay on screen: tracking the rest must not lose them silently.
    const unresolved = leftovers.filter((leftover) => leftover.kind !== 'skipped');
    if (failure) {
      haptic('warning');
      setBasketError(failure);
      if (!inSheet) { sheetHome.current = 'bar'; setSheet({ stage: 'list', kind: 'text', photo: null }); }
    } else {
      haptic('add');
      setLeftovers(unresolved);
      if (inSheet) { setTracked(true); await pause(TRACKED_MS); }
    }
    // The food list stays under the finger, unless the sheet is about to melt into the tracked foods above it.
    const card = trackedRef.current?.getBoundingClientRect();
    const melt = inSheet && !failure && !unresolved.length && card != null && card.bottom > 0;
    if (melt) { if (card.top < 72) window.scrollBy({ top: card.top - 72, behavior: 'instant' }); } else holdPanel();
    if (done.length) {
      setEntries((current) => [...current, ...done]);
      markFresh(...done.map((entry) => entry.id));
      heldUndo.current.push(...done);
    }
    setBatch(null); setTracked(false);
    if (failure || unresolved.length) return;
    sheetHome.current = melt ? 'tracked' : null;
    setSource(NO_SOURCE);
    setSheet(null);
    offerUndo();
  };

  /** Text or photo recognised: the foods fill the list, which the same sheet goes on with. */
  const onRecognized = (result: Recognition, from: MealSource) => {
    draft.current = '';
    // In the list now: the recipe no longer waits in the banner.
    if (crave) void removeNutritionInbox(crave.id).catch(() => undefined);
    setCrave(null);
    basket.addMany(result.items);
    recognitions.current += 1;
    const run = recognitions.current;
    setLeftovers((current) => [...current, ...result.leftovers.map((leftover) => ({ ...leftover, id: `${run}-${leftover.id}` }))]);
    setMinKcal(result.minKcal);
    setSource(from);
    setBasketError(null);
    setSheet((current) => current && { ...current, stage: 'list' });
    if (result.items.length) setBasketBump((count) => count + 1);
  };

  const dropLeftover = (id: string) => setLeftovers((current) => current.filter((item) => item.id !== id));

  const addLeftover = (leftover: SmartLeftover, option: SmartTrackOption) => {
    haptic('basket');
    basket.addMany([basketItemFrom(option, { query: leftover.query, unsure: false, options: leftover.options })]);
    dropLeftover(leftover.id);
  };

  const searchLeftover = (leftover: SmartLeftover) => {
    dropLeftover(leftover.id);
    sheetHome.current = basket.items.length ? 'bar' : null;
    setSheet(null);
    offerUndo();
    setQuery(leftover.query);
    window.setTimeout(() => searchRef.current?.focus(), 320);
  };

  /** `replace` when leaving from an overlay, so its history entry is overwritten by the product. */
  const openFood = (source: string, sourceId: string, options: { state?: unknown; replace?: boolean } = {}) =>
    navigate(`/nutrition/food/${source}/${encodeURIComponent(sourceId)}?slot=${slotId}${date === berlinToday() ? '' : `&date=${date}`}`, options);

  const onTile = (key: string) => {
    haptic('tap');
    if (key === 'search') searchRef.current?.focus();
    else if (key === 'barcode') setScanOpen(true);
    else if (key === 'camera') cameraRef.current?.click();
    else openSheet('text', { stage: 'input', kind: 'text', photo: null, draft: draft.current });
  };

  /** The sheet is there as soon as a photo is chosen; the photo follows once it is turned and scaled. */
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    openSheet('photo', { stage: 'input', kind: 'photo', photo: null });
    try {
      const photo = await photoToDataUrl(file);
      setSheet((current) => current?.stage === 'input' && current.kind === 'photo' ? { ...current, photo } : current);
    } catch {
      setSheet(null);
      setError('Das Foto konnte nicht gelesen werden.');
    }
  };

  const totals = sum(entries);
  // The whole day, live: the other meals as loaded plus this meal as it changes.
  const dayTotals = { kcal: dayBase.others.kcal + totals.kcal, protein: dayBase.others.protein + totals.protein,
    carbs: dayBase.others.carbs + totals.carbs, fat: dayBase.others.fat + totals.fat };
  const stamp = useGoalStamps(date, dayTotals, dayBase.goals, addedOnProduct);
  const tiles = [
    { key: 'search', icon: <Search size={19} />, label: 'Suche', active: true, disabled: false },
    { key: 'barcode', icon: <ScanBarcode size={19} />, label: 'Barcode', active: false, disabled: false },
    { key: 'camera', icon: <Camera size={19} />, label: 'Foto', active: false, disabled: false },
    { key: 'voice', icon: <MessageSquareText size={19} />, label: 'Text', active: false, disabled: false },
  ];

  // Native scroll anchoring is off here; the layout effect above does it consistently (incl. iOS Safari).
  const listed = batch ?? basket.items;
  const basketShown = listed.length > 0;
  const freshOrder = entries.filter((entry) => fresh.has(entry.id)).map((entry) => entry.id);
  return <div className={`space-y-4 ${basketShown ? 'pb-24' : 'pb-10'}`} style={{ overflowAnchor: 'none' }}>
    <header className="flex min-h-11 items-center gap-3 pl-14">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-[0.16em]" style={{ color: SAND }}>{date === berlinToday() ? 'Heute' : shortDate(date)}</p>
        <h1 className="flex items-center gap-2 truncate text-[23px] font-semibold leading-tight tracking-tight" style={{ color: TEXT }}>
          <span className="shrink-0" style={{ color: SAND }}><SlotIcon name={slot.name} size={19} /></span><span className="truncate">{slot.name}</span>
        </h1>
      </div>
      {/* With goals the strip below names this meal's kcal; without them it is shown here. */}
      {!dayBase.goals && <div className="shrink-0 text-right">
        <p key={totals.kcal} className="track-number text-[22px] font-semibold leading-none tabular-nums" style={{ color: TEXT }}>{fmt(totals.kcal)}</p>
        <p className="mt-1 text-[10px]" style={{ color: DIM }}>kcal</p>
      </div>}
    </header>

    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    <section>
      <MealBudgetStrip date={date} day={dayTotals} meal={totals} goals={dayBase.goals} mealName={slot.name} />
    </section>

    <section ref={trackedRef} className="card-forge overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-1 pt-3.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: DIM }}>Getrackt</h2>
        {entries.length > 0 && <span className="text-[11px]" style={{ color: FAINT }}>{entries.length}</span>}
      </div>
      {entries.length ? <ul ref={listRef} className="relative pb-1.5">{entries.map((entry) => <li key={entry.id} data-row={entry.id} className={fresh.has(entry.id) ? 'track-row-fresh' : undefined} style={fresh.has(entry.id) ? { animationDelay: `${freshOrder.indexOf(entry.id) * FRESH_STAGGER_MS}ms` } : undefined}>
          <button type="button" onClick={() => { haptic('tap'); setEditing(entry); }} className="tap flex w-full items-center gap-3 px-4 py-2.5 text-left">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium" style={{ color: TEXT }}>{entry.name}</span>
              <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: DIM }}>{fmtAmount(entry.amount)} {entry.unit}{entry.brand ? ` · ${entry.brand}` : ''} · {fmt(entry.protein)} g P</span>
            </span>
            <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: TEXT }}>{fmt(entry.kcal)}<span className="ml-0.5 text-[10px] font-normal" style={{ color: DIM }}>kcal</span></span>
            <ChevronRight size={15} className="shrink-0" style={{ color: FAINT }} />
          </button>
        </li>)}</ul>
        : <p className="px-4 pb-4 pt-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Noch nichts in {slot.name}. Such unten ein Lebensmittel oder scanne einen Barcode.</p>}
    </section>

    <section className="grid grid-cols-4 gap-2" aria-label="Wie möchtest du tracken?">
      {tiles.map((tile) => <button key={tile.key} ref={tile.key === 'voice' ? textTile : tile.key === 'camera' ? cameraTile : undefined} type="button" onClick={() => onTile(tile.key)} aria-disabled={tile.disabled || undefined}
        className="tap relative flex h-[66px] flex-col items-center justify-center gap-1.5 rounded-2xl"
        style={tile.active
          ? { color: ON_GOLD, background: GOLD_METAL, boxShadow: '0 10px 24px -14px rgba(239,192,98,0.7)' }
          : { color: tile.disabled ? FAINT : TEXT, background: 'rgba(255,247,235,0.035)', border: `1px solid ${BORDER}` }}>
        <span style={{ color: tile.active ? '#16130f' : tile.disabled ? FAINT : SAND }}>{tile.icon}</span>
        <span className="text-[11.5px] font-semibold leading-none">{tile.label}</span>
        {tile.disabled && <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-px text-[8px] font-semibold uppercase tracking-wider" style={{ color: SAND, background: 'rgba(239,192,98,0.1)' }}>Bald</span>}
      </button>)}
    </section>
    {/* No `capture`: the system offers camera and gallery, so a photo taken earlier can be tracked too. */}
    <input ref={cameraRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void onPhoto(file); }} aria-hidden="true" tabIndex={-1} />

    <div ref={panelRef}>
      <FoodSearchPanel
        context={{ slotId: realSlotId, date }}
        slotName={slot.name}
        inputRef={searchRef}
        query={query}
        onQueryChange={setQuery}
        onQuickAdd={quickAdd}
        onOpenFood={(item) => openFood(item.source, item.source_id)}
        onSwipeAdd={swipeAdd}
        swipeHint={!basketShown}
      />
    </div>

    {basketShown && <MealBasketBar ref={barRef} items={listed} bump={basketBump} busy={batch != null}
      onOpen={() => openSheet('bar', { stage: 'list', kind: 'text', photo: null })} onTrack={() => void trackBasket()} />}

    {undo && <ToastArea bottom={`calc(var(--forge-nav-h, 64px) + ${basketShown ? 96 : 20}px)`}>
      {/* Full name on up to two lines, amount and kcal below; a thin bar runs down until it goes. */}
      <ForgeToast key={`${undo.kind}-${undo.entries.map((entry) => entry.id).join()}`} tone="gold"
        icon={undo.kind === 'added'
          ? <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: GOLD_METAL, color: ON_GOLD }}><Check size={16} strokeWidth={2.8} /></span>
          : <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'rgba(255,247,235,0.08)', color: DIM }}><Trash2 size={15} /></span>}
        title={undo.title} detail={undo.detail}
        action={{ label: 'Rückgängig', onClick: () => void undoLast(), icon: <Undo2 size={14} /> }}
        onDismiss={() => { window.clearTimeout(undoTimer.current); setUndo(null); }} duration={UNDO_MS} />
    </ToastArea>}
    {stamp && <GoalStampBanner key={stamp.id} stamp={stamp} />}

    {scanOpen && <BarcodeScannerSheet
      slotId={realSlotId}
      onFound={(found: FoodDetail) => { setScanOpen(false); const known = foodPage(found.source, found.source_id, realSlotId); putFresh(known.key, found, known); openFood(found.source, found.source_id, { replace: true }); }}
      onOpenSearch={() => { setScanOpen(false); window.setTimeout(() => searchRef.current?.focus(), 320); }}
      onClose={() => setScanOpen(false)}
    />}
    {sheet && (sheet.stage === 'input' || basketShown || leftovers.length > 0) && <MealSheet
      stage={sheet.stage}
      kind={sheet.kind}
      photo={sheet.photo}
      recipe={crave ?? undefined}
      draft={sheet.draft ?? ''}
      source={source}
      items={listed}
      leftovers={leftovers}
      minKcal={minKcal}
      slotName={slot.name}
      remainingKcal={dayBase.goals ? dayBase.goals.kcal - dayTotals.kcal : null}
      progress={tracked ? 'tracked' : batch ? 'tracking' : 'open'}
      error={basketError}
      anchor={sheetAnchor}
      onDraft={(text) => { draft.current = text; }}
      onPhoto={(file) => void onPhoto(file)}
      onRecognized={onRecognized}
      onAmount={basket.setAmount}
      onRemove={(key) => { basket.remove(key); if (basket.items.length === 1 && !leftovers.length) endSheet(); }}
      onSwap={basket.swap}
      onConfirm={basket.confirm}
      onAddLeftover={addLeftover}
      onSearchLeftover={searchLeftover}
      onDismissLeftover={(id) => { dropLeftover(id); if (leftovers.length === 1 && !basket.items.length) endSheet(); }}
      onClear={() => { basket.clear(); endSheet(); }}
      onTrack={() => void trackBasket()}
      onClose={closeSheet}
    />}
    {editing && <EntryEditSheet
      entry={editing}
      onClose={() => setEditing(null)}
      onOpenFood={() => { setEditing(null); openFood(editing.source, editing.source_id, { replace: true }); }}
      onDelete={() => void removeEntry(editing, true)}
      onSave={async (amount) => {
        const updated = await updateTrackEntry(editing.id, amount);
        haptic('success');
        setEntries((current) => current.map((item) => item.id === updated.id ? updated : item));
        markFresh(updated.id);
        setEditing(null);
      }}
    />}
  </div>;
}
