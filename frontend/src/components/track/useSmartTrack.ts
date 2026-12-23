import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSmartTrackSettings, streamSmartTrack, updateSmartTrackSettings,
  type SmartTrackEvent, type SmartTrackItem, type SmartTrackSettings,
} from '../../api/api';
import { haptic } from '../navigation';
import { recognitionFrom, type ItemResult, type Recognition } from './basketStore';

/** Results arrive in bursts; a short beat between them lets the list visibly fill. */
const REVEAL_MS = 130;
/** The foods pop up one after another first, then their values follow. */
const POP_IN_MS = 420;
/** The last value is seen before the list takes over. */
const SETTLE_MS = 260;
const SAVE_DELAY_MS = 600;
export const DEFAULT_SETTINGS: SmartTrackSettings = { weigh_state: 'raw', min_kcal: 0 };
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const errorText = (caught: unknown, fallback: string) => caught instanceof Error ? caught.message : fallback;

/** The user's settings for text and photo tracking. A change is saved shortly after the last one, one request at a time. */
export function useSmartSettings(known: SmartTrackSettings | null = null) {
  const [settings, setSettings] = useState<SmartTrackSettings | null>(known);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<SmartTrackSettings | null>(null);
  const timer = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const saved = useRef<SmartTrackSettings | null>(known);
  const closed = useRef(false);

  useEffect(() => {
    let active = true;
    // The cleanup also runs once in StrictMode, so the flag is reset on every mount.
    closed.current = false;
    if (!saved.current) getSmartTrackSettings()
      .then((value) => { if (active) { saved.current = value; setSettings(value); } })
      .catch(() => { if (active) setSettings(DEFAULT_SETTINGS); });
    return () => {
      active = false;
      closed.current = true;
      window.clearTimeout(timer.current);
      // A setting changed just before closing is still saved.
      const last = pending.current;
      pending.current = null;
      if (last) void chain.current.then(() => updateSmartTrackSettings(last)).catch(() => undefined);
    };
  }, []);

  /** Sends a pending change now; resolves once every change so far is stored (or failed). */
  const flush = useCallback((): Promise<unknown> => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next) {
      chain.current = chain.current.then(() => updateSmartTrackSettings(next)).then((value) => { saved.current = value; }).catch((caught: unknown) => {
        if (closed.current) return;
        // Put the last stored value back unless the user has changed it again meanwhile.
        if (!pending.current && saved.current) setSettings(saved.current);
        setError(errorText(caught, 'Einstellung konnte nicht gespeichert werden.'));
      });
    }
    return chain.current;
  }, []);

  const change = (next: SmartTrackSettings) => {
    haptic('tap');
    setError(null);
    setSettings(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  return { settings, error, change, flush };
}

/**
 * One recognition: sends the text or photo and reveals what comes back piece by piece. Once everything is there,
 * `onDone` gets the sorted result. Unmounting stops the request and drops it.
 */
export function useSmartTrack({ flushSettings, onDone }: {
  flushSettings: () => Promise<unknown>;
  onDone: (result: Recognition, parsed: SmartTrackItem[], results: Map<number, ItemResult>) => void;
}) {
  const [running, setRunning] = useState(false);
  const [parsed, setParsed] = useState<SmartTrackItem[] | null>(null);
  const [results, setResults] = useState<Map<number, ItemResult>>(() => new Map());
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => () => controller.current?.abort(), []);

  const start = async (request: { text?: string; image?: string; meals?: boolean }) => {
    controller.current?.abort();
    const own = new AbortController();
    controller.current = own;
    const gone = () => own.signal.aborted;
    const photo = Boolean(request.image);
    let foods: SmartTrackItem[] | null = null;
    let minKcal = 0;
    let found = new Map<number, ItemResult>();
    let over = false;
    setParsed(null); setResults(found); setError(null); setRunning(true);

    const fail = (message: string) => { over = true; haptic('warning'); setError(message); setParsed(null); setRunning(false); };
    const finish = async () => {
      if (over) return;
      over = true;
      if (!foods?.length) { over = false; fail(photo ? 'Auf dem Foto habe ich kein Essen erkannt.' : 'In dem Text habe ich kein Essen gefunden.'); return; }
      await sleep(SETTLE_MS);
      if (gone()) return;
      haptic('success');
      setRunning(false);
      onDoneRef.current(recognitionFrom(foods, found, minKcal), foods, found);
    };
    const apply = async (event: SmartTrackEvent) => {
      if (over) return;
      if (event.type === 'parsed') {
        foods = event.items;
        minKcal = event.min_kcal;
        haptic('tap');
        setParsed(event.items);
        await sleep(POP_IN_MS);
      } else if (event.type === 'item') {
        found = new Map(found).set(event.index, event);
        haptic('tap');
        setResults(found);
        await sleep(REVEAL_MS);
      } else if (event.type === 'done') await finish();
      // Broke off midway: what is recognised goes into the list, the rest can be searched by hand.
      else if (foods) await finish();
      else fail(event.message);
    };

    // Results may arrive faster than they can be seen; they are revealed one by one.
    const queue: SmartTrackEvent[] = [];
    let pumping = false;
    const push = (event: SmartTrackEvent) => {
      queue.push(event);
      if (pumping) return;
      pumping = true;
      void (async () => {
        while (queue.length && !gone()) await apply(queue.shift()!);
        pumping = false;
      })();
    };
    // The server reads the settings with the request: a just changed one must be stored first.
    await flushSettings();
    if (gone()) return;
    try {
      await streamSmartTrack(request, push, own.signal);
      // A stream that ends without its last event still hands over what it has.
      push({ type: 'done' });
    } catch (caught: unknown) {
      if (!gone()) push({ type: 'error', message: errorText(caught, photo ? 'Das Foto konnte nicht verarbeitet werden.' : 'Der Text konnte nicht verarbeitet werden.') });
    }
  };

  return { running, parsed, results, error, setError, start };
}
