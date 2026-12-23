import { useEffect, useRef, useState } from 'react';
import { Minus, Pencil, Plus, Scale, Trash2 } from 'lucide-react';
import { deleteWeight, saveWeight, type ClothingItem, type WeightMeasurement } from '../api/api';
import { haptic } from './navigation';
import { berlinToday } from './track/trackUtils';
import { DrawnCheck } from './track/ActionButton';
import Collapse from './track/Collapse';
import SwapLabel from './track/SwapLabel';
import ClothingIcon from './ClothingIcon';
import ClothingEditorSheet from './ClothingEditorSheet';

const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.5)';
const FAINT = 'rgba(242,236,226,0.32)';
/** Forge colours: ember for the controls, hot metal for a value that is about to be saved. */
const EMBER = '#ffb35c';
const HOT = '#ffd38f';
const HAIRLINE = 'rgba(255,247,235,0.07)';

const AUTOSAVE_MS = 5_000;
const PENDING_KEY = 'forge.pendingWeight';
const FALLBACK_KG = 70;

interface Pending { date: string; weight_kg: number }

const readPending = (): Pending | null => {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null;
    return value && typeof value.weight_kg === 'number' && typeof value.date === 'string' ? value : null;
  } catch { return null; }
};
const writePending = (value: Pending | null) => {
  try { if (value) localStorage.setItem(PENDING_KEY, JSON.stringify(value)); else localStorage.removeItem(PENDING_KEY); }
  catch { /* storage unavailable */ }
};

const round1 = (value: number) => Math.round(value * 10) / 10;
/** As wide as its digits, so the unit stands right behind them. */
const fieldWidth = (text: string) => `${Math.max(1, text.replace(/[.,]/g, '').length) * 0.655 + (/[.,]/.test(text) ? 0.32 : 0) + 0.04}em`;
const format = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

interface Props {
  /** Newest stored weighing (any day), or null when nothing was ever entered. */
  latest: WeightMeasurement | null;
  /** Today's weighings, oldest first. */
  today: WeightMeasurement[];
  onSaved: (entry: WeightMeasurement) => void;
  onDeleted: () => void;
  /** What can be subtracted from the reading; null hides the row. */
  clothing: ClothingItem[] | null;
  onClothing: (items: ClothingItem[]) => void;
  /** First thing in the morning: a heading asks for the weigh-in. */
  morning?: boolean;
}

/**
 * Weight entry: − / value / +, steps of 0.1 kg (hold to repeat). Every save adds a weighing; a day can
 * have several (shown as chips below, tap twice to delete one).
 *
 * Saving: 5 s after the last change. Anything unsaved is also sent the moment the app goes to the
 * background or the page closes (keepalive request survives that) and when the dashboard is left.
 * The pending value additionally sits in localStorage and is sent on the next start, so a killed
 * app or a failed request loses nothing.
 *
 * Below the stepper sit the user's clothing tiles (shorts, phone, ...). Once a weight was entered, a
 * tap subtracts that item from the value, a second tap adds it back; after saving all reset.
 */
export default function WeightEntryCard({ latest, today: todayEntries, onSaved, onDeleted, clothing, onClothing, morning = false }: Props) {
  const today = berlinToday();
  const savedToday = latest?.date === today;
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const confirmTimerRef = useRef(0);
  // `draft` is the unsaved value; without one the card shows the stored weight.
  const [draft, setDraft] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null); // raw text while the field is being edited
  const [status, setStatus] = useState<Status>('idle');
  const [changeCount, setChangeCount] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [editorOpen, setEditorOpen] = useState(false);
  const value = draft ?? latest?.weight_kg ?? FALLBACK_KG;

  const draftRef = useRef<number | null>(null);
  // Unrounded value, so adding an item back (e.g. 250 g) restores exactly what was there before.
  const rawRef = useRef<number | null>(null);
  const latestRef = useRef(latest);
  const timerRef = useRef(0);
  const savingRef = useRef(false);
  const onSavedRef = useRef(onSaved);
  const flushRef = useRef<(keepalive: boolean) => Promise<void>>(async () => undefined);
  const scheduleRef = useRef<() => void>(() => undefined);
  const currentValue = () => draftRef.current ?? latestRef.current?.weight_kg ?? FALLBACK_KG;

  function schedule() {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = 0; void flushRef.current(false); }, AUTOSAVE_MS);
  }

  async function flush(keepalive: boolean) {
    window.clearTimeout(timerRef.current);
    timerRef.current = 0;
    const weight = draftRef.current;
    if (weight === null || savingRef.current) return;
    const payload: Pending = { date: berlinToday(), weight_kg: weight };
    writePending(payload);
    savingRef.current = true;
    if (!keepalive) setStatus('saving');
    try {
      const saved = await saveWeight(payload.weight_kg, payload.date, keepalive);
      onSavedRef.current(saved);
      // Only clean when the value did not change while the request was running.
      if (draftRef.current === payload.weight_kg) { draftRef.current = null; rawRef.current = null; setDraft(null); setSelected(new Set()); writePending(null); }
      setStatus(draftRef.current === null ? 'saved' : 'dirty');
      if (!keepalive) haptic('success');
    } catch {
      setStatus(keepalive ? 'dirty' : 'error');
    } finally {
      savingRef.current = false;
    }
    // Failed (online) or changed meanwhile: try again later. Backgrounded apps retry when visible again.
    if (draftRef.current !== null && !keepalive && !timerRef.current) scheduleRef.current();
  }

  useEffect(() => {
    latestRef.current = latest;
    onSavedRef.current = onSaved;
    flushRef.current = flush;
    scheduleRef.current = schedule;
  });

  function commit(clamped: number, raw = clamped) {
    rawRef.current = raw;
    draftRef.current = clamped;
    setDraft(clamped);
    setStatus('dirty');
    setChangeCount((count) => count + 1);
    writePending({ date: berlinToday(), weight_kg: clamped });
    schedule();
  }

  function change(next: number) {
    const clamped = Math.min(400, Math.max(20, round1(next)));
    if (clamped === currentValue()) return;
    commit(clamped);
  }

  function toggleClothing(item: ClothingItem) {
    if (draftRef.current === null) return;
    const on = !selected.has(item.id);
    const raw = (rawRef.current ?? draftRef.current) + (on ? -1 : 1) * item.weight_g / 1000;
    commit(Math.min(400, Math.max(20, round1(raw))), raw);
    setSelected((current) => { const next = new Set(current); if (on) next.add(item.id); else next.delete(item.id); return next; });
    haptic('tap');
  }

  // A previous session may have ended before saving: send what is still pending.
  useEffect(() => {
    const pending = readPending();
    if (!pending) return;
    saveWeight(pending.weight_kg, pending.date).then((saved) => {
      if (draftRef.current === null) writePending(null);
      onSavedRef.current(saved);
    }).catch(() => undefined);
  }, []);

  // Save when the app is backgrounded, the page closes or the dashboard is left.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void flushRef.current(true);
      else if (draftRef.current !== null && !timerRef.current) scheduleRef.current();
    };
    const onPageHide = () => void flushRef.current(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      void flushRef.current(true);
    };
  }, []);

  // Hold − / + to repeat.
  const holdRef = useRef({ delay: 0, repeat: 0 });
  const stopHold = () => {
    window.clearTimeout(holdRef.current.delay);
    window.clearInterval(holdRef.current.repeat);
  };
  useEffect(() => () => {
    window.clearTimeout(holdRef.current.delay);
    window.clearInterval(holdRef.current.repeat);
  }, []);

  const startHold = (direction: 1 | -1) => (event: React.PointerEvent) => {
    event.preventDefault();
    stopHold();
    haptic('tap');
    setText(null);
    change(currentValue() + direction * 0.1);
    holdRef.current.delay = window.setTimeout(() => {
      holdRef.current.repeat = window.setInterval(() => change(currentValue() + direction * 0.1), 70);
    }, 420);
  };
  const onKeyStep = (direction: 1 | -1) => (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setText(null); change(currentValue() + direction * 0.1); }
  };

  const commitText = () => {
    if (text === null) return;
    const parsed = Number(text.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) change(parsed);
    setText(null);
  };

  const stepButton = (direction: 1 | -1) => (
    <button
      type="button"
      onPointerDown={startHold(direction)}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={onKeyStep(direction)}
      aria-label={direction === 1 ? '0,1 Kilogramm mehr' : '0,1 Kilogramm weniger'}
      className="weight-step shrink-0"
    >
      {direction === 1 ? <Plus size={22} strokeWidth={2.2} /> : <Minus size={22} strokeWidth={2.2} />}
    </button>
  );

  useEffect(() => () => window.clearTimeout(confirmTimerRef.current), []);

  // First tap arms the chip ("Löschen?"), a second one within 3 s deletes the weighing.
  async function pressMeasurement(entry: WeightMeasurement) {
    window.clearTimeout(confirmTimerRef.current);
    if (confirmId !== entry.id) {
      setConfirmId(entry.id);
      confirmTimerRef.current = window.setTimeout(() => setConfirmId(null), 3000);
      haptic('tap');
      return;
    }
    setConfirmId(null);
    try {
      await deleteWeight(entry.id);
      haptic('success');
    } catch { /* the list below is reloaded either way */ }
    onDeleted();
  }

  const offsetKg = (clothing ?? []).filter((item) => selected.has(item.id)).reduce((sum, item) => sum + item.weight_g, 0) / 1000;
  /** A new value is waiting to be saved: the card is hot and clothes can be taken off it. */
  const canPick = draft !== null;

  const hint = ((): { id: string; text: string; icon?: React.ReactNode; color?: string } => {
    if (status === 'saving') return { id: 'saving', text: 'Speichert…' };
    if (status === 'error') return { id: 'error', text: 'Nicht gespeichert · neuer Versuch folgt', color: '#fca5a5' };
    if (status === 'dirty') return { id: 'dirty', text: offsetKg > 0 ? `ohne ${offsetKg.toLocaleString('de-DE', { maximumFractionDigits: 2 })} kg Kleidung` : 'Speichert gleich von selbst' };
    if (status === 'saved' || savedToday) return { id: 'saved', text: `Heute gespeichert${todayEntries.length > 1 ? ` · ${todayEntries.length} Messungen` : ''}`, icon: <span className="-mr-0.5 flex" style={{ color: HOT }}><DrawnCheck size={12} /></span> };
    if (latest) return { id: 'latest', text: `Zuletzt gewogen am ${new Date(`${latest.date}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}` };
    return { id: 'first', text: 'Trag dein erstes Gewicht ein' };
  })();

  return (
    <section className="forge-anim forge-d2" aria-label="Gewicht eintragen">
      <div className="weight-card card-forge relative overflow-hidden px-3 pb-3 pt-4" data-hot={canPick} data-morning={morning}>
        {morning && <p className="flex items-center justify-center gap-1.5 pb-2.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: EMBER }}>
          <Scale size={12} />Erst die Waage
        </p>}
        <div className="flex items-center gap-2">
          {stepButton(-1)}
          <div className="min-w-0 flex-1 text-center">
            <div className="flex items-baseline justify-center gap-1">
              <input
                value={text ?? format(value)}
                onFocus={(event) => { setText(format(currentValue())); event.target.select(); }}
                onChange={(event) => setText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))}
                onBlur={commitText}
                onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
                inputMode="decimal"
                enterKeyHint="done"
                aria-label="Gewicht in Kilogramm"
                className="track-amount-input forge-number box-content bg-transparent px-1 text-center text-[44px] leading-none outline-none"
                style={{ width: fieldWidth(text ?? format(value)), color: canPick ? HOT : latest ? TEXT : FAINT, textShadow: canPick ? '0 0 18px rgba(255,170,60,0.5)' : 'none', transition: 'color 0.3s ease-out, text-shadow 0.3s ease-out' }}
              />
              <span className="text-[13px]" style={{ color: DIM }}>kg</span>
            </div>
            <div className="mt-1.5 h-4 text-[11.5px] leading-4 [&_.smart-swap>span]:gap-1.5" style={{ color: hint.color ?? DIM, transition: 'color 0.2s ease-out' }} aria-live="polite">
              <SwapLabel id={hint.id} text={hint.text} icon={hint.icon} />
            </div>
          </div>
          {stepButton(1)}
        </div>

        <Collapse open={todayEntries.length > 0}>
          <div className="flex flex-wrap justify-center gap-1.5 pt-3" role="group" aria-label="Messungen heute">
            {todayEntries.map((entry) => {
              const armed = confirmId === entry.id;
              return <button key={entry.id} type="button" onClick={() => void pressMeasurement(entry)}
                aria-label={armed ? 'Messung löschen' : `Messung ${entry.time ?? ''} ${format(entry.weight_kg)} Kilogramm, zum Löschen zweimal tippen`}
                className="weight-chip tap hit relative h-8 rounded-full px-3 text-[12px] tabular-nums" data-armed={armed}>
                <SwapLabel id={armed ? 'armed' : 'value'} text={armed ? 'Löschen?' : `${format(entry.weight_kg)} kg`}
                  icon={armed ? <Trash2 size={12} /> : entry.time ? <span style={{ color: FAINT }}>{entry.time}</span> : undefined} />
              </button>;
            })}
          </div>
        </Collapse>

        {clothing && <div className="mt-3.5 flex items-center gap-1 pt-3" style={{ borderTop: `1px solid ${HAIRLINE}` }}>
          <div className="flex min-w-0 flex-1 justify-around" role="group" aria-label="Kleidung abziehen">
            {clothing.map((item) => <button key={item.id} type="button" onClick={() => toggleClothing(item)} disabled={!canPick} aria-pressed={selected.has(item.id)}
              aria-label={`${item.name}, ${item.weight_g} g abziehen`} title={`${item.name} · ${item.weight_g} g`} className="weight-cloth">
              <span><ClothingIcon icon={item.icon} size={21} /></span>
            </button>)}
          </div>
          <button type="button" onClick={() => setEditorOpen(true)} aria-label="Kleidung bearbeiten" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: FAINT }}><Pencil size={16} /></button>
        </div>}
        {/* Countdown to the automatic save; restarts with every change. */}
        {status === 'dirty' && <span key={changeCount} className="weight-countdown absolute bottom-0 left-0 h-[3px]" style={{ background: 'linear-gradient(90deg, #ff7a1a, #ffd38f)', boxShadow: '0 0 8px rgba(255,140,40,0.7)', animationDuration: `${AUTOSAVE_MS}ms` }} aria-hidden="true" />}
      </div>
      {editorOpen && clothing && <ClothingEditorSheet
        items={clothing}
        onSaved={(items) => {
          onClothing(items);
          setSelected((current) => new Set(items.filter((item) => current.has(item.id)).map((item) => item.id)));
        }}
        onClose={() => setEditorOpen(false)}
      />}
    </section>
  );
}
