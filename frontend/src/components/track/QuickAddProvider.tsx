import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, RotateCcw, TriangleAlert } from 'lucide-react';
import { writeTrackEntries, type MealSlot, type SmartTrackItem } from '../../api/api';
import ForgeToast, { ToastArea } from '../ForgeToast';
import { haptic } from '../navigation';
import { basketItemFrom, basketTotals, confirmed, placed, swapped, trackFood, withAmount, type ItemResult } from './basketStore';
import { mealForNow } from './craveRecipe';
import { QuickAddContext, type QuickAdd, type QuickRow, type QuickStage } from './quickAdd';
import { berlinToday, fmt, shiftDate } from './trackUtils';
import { useSmartTrack } from './useSmartTrack';

/** An amount that is still being changed is not sent yet. */
const TYPING_MS = 600;
const TOAST_MS = 7000;
const stored = () => Promise.resolve();

interface Said { text: string; slots: MealSlot[]; today: string; now: string | null }

/** Where a food belongs: the meal and day the sentence names, else the meal that fits the time of day. */
function rowOf(food: SmartTrackItem, result: ItemResult | undefined, said: Said, id: string): QuickRow {
  const place = result && placed(food, result);
  return {
    key: String(food.index), id, said: food,
    date: food.yesterday ? shiftDate(said.today, -1) : said.today,
    slotId: said.slots.find((slot) => slot.id === food.slot_id)?.id ?? said.now,
    ...(place ?? {}),
  };
}

/**
 * The quick add on Home: what was said or typed goes straight into the diary. It lives above the pages, so it carries on when
 * somebody moves to another tab, and everything it changes goes through one list of changes the server does not know yet.
 */
export default function QuickAddProvider({ children }: { children: ReactNode }) {
  const [said, setSaid] = useState<Said | null>(null);
  const [recognised, setRecognised] = useState<QuickRow[] | null>(null);
  const [minKcal, setMinKcal] = useState(0);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [writes, setWrites] = useState(0);
  const [watching, setWatching] = useState(0);
  const [toastGone, setToastGone] = useState(false);

  /** By entry: the food as it should be, or null when it should go. */
  const changes = useRef(new Map<string, QuickRow | null>());
  const sending = useRef(false);
  const timer = useRef(0);

  const send = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (sending.current) return; // the loop below takes what has come meanwhile
    sending.current = true;
    while (changes.current.size) {
      const batch = [...changes.current];
      changes.current.clear();
      const items = batch.flatMap(([id, row]) => row?.item ? [{ id, date: row.date, slot_id: row.slotId, ...trackFood(row.item) }] : []);
      try {
        await writeTrackEntries(items, batch.flatMap(([id, row]) => row ? [] : [id]));
        setSaved(true); setSaveError(null); setWrites((count) => count + 1);
      } catch (caught: unknown) {
        // Nothing of it was stored. What was changed again meanwhile is newer.
        batch.forEach(([id, row]) => { if (!changes.current.has(id)) changes.current.set(id, row); });
        haptic('warning');
        setSaveError(caught instanceof Error ? caught.message : 'Das konnte nicht gespeichert werden.');
        break;
      }
    }
    sending.current = false;
  }, []);
  const change = useCallback((id: string, row: QuickRow | null, wait = 0) => {
    changes.current.set(id, row);
    window.clearTimeout(timer.current);
    if (wait) timer.current = window.setTimeout(() => void send(), wait); else void send();
  }, [send]);

  const saidRef = useRef<Said | null>(null);
  const { running, parsed, results, error: readError, setError: setReadError, start } = useSmartTrack({
    flushSettings: stored,
    onDone: (recognition, foods, found) => {
      const current = saidRef.current;
      if (!current) return;
      const rows = foods.map((food) => {
        const row = rowOf(food, found.get(food.index), current, crypto.randomUUID());
        return row.item || row.leftover ? row : { ...row, ...placed(food, undefined) };
      });
      setMinKcal(recognition.minKcal);
      setRecognised(rows);
      const tracked = rows.filter((row) => row.item);
      tracked.forEach((row) => changes.current.set(row.id, row));
      if (tracked.length) void send(); else setSaved(true);
    },
  });

  /** The phone was locked or another app opened while the sentence was being read: that often breaks the connection. */
  const wasAway = useRef(false);
  const read = useCallback((text: string) => { wasAway.current = document.visibilityState === 'hidden'; setToastGone(false); void start({ text, meals: true }); }, [start]);
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') { wasAway.current = true; return; }
      if (changes.current.size) void send();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [send]);
  useEffect(() => {
    if (!readError || !wasAway.current) return;
    const retry = () => { if (document.visibilityState === 'visible' && saidRef.current) read(saidRef.current.text); };
    if (document.visibilityState === 'visible') { retry(); return; }
    document.addEventListener('visibilitychange', retry);
    return () => document.removeEventListener('visibilitychange', retry);
  }, [readError, read]);

  const clear = useCallback(() => {
    saidRef.current = null;
    setSaid(null); setRecognised(null); setSaved(false); setReadError(null);
  }, [setReadError]);
  const close = useCallback(() => { if (changes.current.size) void send(); clear(); }, [clear, send]);
  const discard = useCallback(() => { changes.current.clear(); setSaveError(null); clear(); }, [clear]);

  const say = useCallback((text: string, slots: MealSlot[]) => {
    if (changes.current.size) void send();
    const next: Said = { text, slots, today: berlinToday(), now: mealForNow(slots)?.id ?? null };
    clear();
    saidRef.current = next;
    setSaid(next);
    read(text);
  }, [clear, read, send]);
  const again = useCallback(() => {
    haptic('tap');
    if (changes.current.size) { setSaveError(null); void send(); } else if (saidRef.current) read(saidRef.current.text);
  }, [read, send]);
  const undo = useCallback(() => {
    haptic('delete');
    recognised?.forEach((row) => { if (row.item) changes.current.set(row.id, null); });
    void send();
    clear();
  }, [clear, recognised, send]);

  const put = useCallback((row: QuickRow, wait = 0) => {
    setRecognised((rows) => rows?.map((other) => other.key === row.key ? row : other) ?? null);
    change(row.id, row, wait);
  }, [change]);
  const remove = useCallback((row: QuickRow) => {
    const rest = recognised?.filter((other) => other.key !== row.key) ?? [];
    if (row.item) change(row.id, null);
    if (rest.length) setRecognised(rest); else clear();
  }, [change, clear, recognised]);

  // Seen and left behind: the result does not wait on Home for the next visit.
  const finished = useRef(false);
  const done = recognised !== null && saved && !saveError;
  useEffect(() => { finished.current = done; }, [done]);
  const watch = useCallback(() => {
    setWatching((count) => count + 1);
    return () => { setWatching((count) => count - 1); if (finished.current) close(); };
  }, [close]);

  const error = saveError ?? readError;
  const stage: QuickStage = error ? 'failed' : running ? 'reading' : !said ? 'idle' : done ? 'done' : 'saving';
  const rows = useMemo(() => recognised ?? (said && parsed ? parsed.map((food) => rowOf(food, results.get(food.index), said, String(food.index))) : []),
    [recognised, said, parsed, results]);

  const toast = watching === 0 && !toastGone && (stage === 'failed' || stage === 'done') ? stage : null;
  useEffect(() => {
    if (toast !== 'done') return;
    const goes = window.setTimeout(close, TOAST_MS);
    return () => window.clearTimeout(goes);
  }, [toast, close]);
  const tracked = rows.flatMap((row) => row.item ?? []);

  const value = useMemo<QuickAdd>(() => ({
    stage, text: said?.text ?? null, parsed, rows, slots: said?.slots ?? [], minKcal, error, writes,
    say, again, discard, undo, close, remove, watch,
    setAmount: (row, amount) => { if (row.item) put({ ...row, item: withAmount(row.item, amount) }, TYPING_MS); },
    swap: (row, option, keepAmount) => { if (row.item) put({ ...row, item: swapped(row.item, option, keepAmount) }); },
    // Nothing new for the diary: the food is already in it.
    confirm: (row) => setRecognised((all) => all?.map((other) => other.key === row.key && other.item ? { ...other, item: confirmed(other.item) } : other) ?? null),
    move: (row, slotId) => put({ ...row, slotId }),
    take: (row, option) => put({ ...row, leftover: undefined, item: basketItemFrom(option, { query: row.said.name, unsure: false, options: row.leftover?.options ?? [] }) }),
  }), [stage, said, parsed, rows, minKcal, error, writes, say, again, discard, undo, close, remove, watch, put]);

  return <QuickAddContext.Provider value={value}>
    {children}
    {toast && <ToastArea>
      {toast === 'failed'
        ? <ForgeToast tone="error" icon={<TriangleAlert size={17} style={{ color: '#fca5a5' }} />} title="Dein Essen ist noch nicht eingetragen" detail={error}
          action={{ label: 'Nochmal', icon: <RotateCcw size={14} />, onClick: again }} onDismiss={() => setToastGone(true)} />
        : <ForgeToast tone="gold" icon={<Check size={18} style={{ color: '#efc062' }} />} duration={TOAST_MS} onDismiss={close}
          title={tracked.length === 0 ? 'Nichts Passendes gefunden' : tracked.length === 1 ? `${tracked[0].name} eingetragen` : `${tracked.length} Lebensmittel eingetragen`}
          detail={tracked.length ? `${fmt(basketTotals(tracked).kcal)} kcal` : 'Auf Home kannst du es noch einmal versuchen.'}
          {...(tracked.length ? { action: { label: 'Rückgängig', onClick: undo } } : {})} />}
    </ToastArea>}
  </QuickAddContext.Provider>;
}
