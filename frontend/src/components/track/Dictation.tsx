import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { Mic } from 'lucide-react';
import { transcribeMeal } from '../../api/api';
import { haptic } from '../navigation';
import SwapLabel from './SwapLabel';
import { tidySpoken } from './dictation';
import { closeMicrophone, microphoneError, openMicrophone, record, willAskForMicrophone, type Take } from './recorder';

const BARS = 24;
/** Shorter than this is a tap, not a sentence. */
const TAP_MS = 300;
/** People let go with their last syllable, so the recording runs on for a moment. */
const TAIL_MS = 220;
const MAX_MS = 60_000;
/** Opening the microphone takes this long only when the browser is asking for it. */
const ASKING_MS = 1200;

export interface DictationNote { text: string; tone: 'hint' | 'error' }

const HOLD: DictationNote = { text: 'Zum Sprechen gedrückt halten. Beim Loslassen steht es im Text.', tone: 'hint' };
const READY: DictationNote = { text: 'Das Mikrofon ist bereit. Halte den Knopf gedrückt und sprich.', tone: 'hint' };
const NOTHING: DictationNote = { text: 'Ich habe nichts gehört. Halte den Knopf, solange du sprichst.', tone: 'hint' };
const failed = (text: string): DictationNote => ({ text, tone: 'error' });

const LABELS = { opening: 'Moment…', asking: 'Erlaube das Mikrofon', listening: 'Ich höre zu', writing: 'Ich schreibe mit…' };
type Phase = 'idle' | keyof typeof LABELS;

/**
 * The microphone beside the gold button: hold it and speak, let go and the words are in the text field. While it is
 * held, a strip with the user's voice slides out of it over the gold button. Needs a `.smart-actions` around it.
 */
export default function Dictation({ active, hint = HOLD.text, onText, onNote, onBusy }: {
  /** The text field is there to be filled. */
  active: boolean;
  /** For somebody who only taps the button. */
  hint?: string;
  onText: (spoken: string) => void;
  /** Something to tell the user; null clears it. */
  onNote: (note: DictationNote | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [{ phase, label }, setShown] = useState<{ phase: Phase; label: keyof typeof LABELS }>({ phase: 'idle', label: 'opening' });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const barsRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const handlers = useRef({ hint, onText, onNote, onBusy });
  useEffect(() => { handlers.current = { hint, onText, onNote, onBusy }; });

  /** Counts up with every recording and when the sheet closes: what belongs to an older one is dropped. */
  const run = useRef(0);
  const held = useRef(false);
  const busy = useRef(false);
  const take = useRef<Take | null>(null);
  const startedAt = useRef(0);
  const limit = useRef(0);
  const request = useRef<AbortController | null>(null);

  const show = useCallback((next: Phase) => {
    setShown((current) => ({ phase: next, label: next === 'idle' ? current.label : next }));
    if (next !== 'listening' && ringRef.current) ringRef.current.style.transform = '';
    if (next !== 'listening') barsRef.current?.querySelectorAll('i').forEach((bar) => { bar.style.transform = ''; });
  }, []);

  const finish = useCallback((note: DictationNote | null) => {
    busy.current = false;
    held.current = false;
    show('idle');
    handlers.current.onBusy(false);
    handlers.current.onNote(note);
  }, [show]);

  const release = useCallback(async () => {
    if (!held.current) return;
    held.current = false;
    window.clearTimeout(limit.current);
    const current = take.current;
    if (!current) return; // the microphone is still opening: press() sees that nobody holds it any more
    take.current = null;
    if (performance.now() - startedAt.current < TAP_MS) { current.cancel(); finish({ ...HOLD, text: handlers.current.hint }); return; }
    const id = run.current;
    haptic('tap');
    show('writing');
    await new Promise((resolve) => window.setTimeout(resolve, TAIL_MS));
    if (run.current !== id) { current.cancel(); return; }
    const recording = await current.stop();
    if (run.current !== id) return;
    if (!recording) { finish(NOTHING); return; }
    const controller = new AbortController();
    request.current = controller;
    try {
      const { text } = await transcribeMeal(recording, controller.signal);
      if (run.current !== id) return;
      if (!tidySpoken(text)) { finish(NOTHING); return; }
      finish(null);
      handlers.current.onText(text);
    } catch (error) {
      if (run.current === id) finish(failed(error instanceof Error ? error.message : 'Das konnte ich gerade nicht umwandeln.'));
    }
  }, [finish, show]);

  const press = async () => {
    if (busy.current) return;
    const id = ++run.current;
    busy.current = true;
    held.current = true;
    handlers.current.onBusy(true);
    handlers.current.onNote(null);
    show('opening');
    const levels = new Array<number>(BARS).fill(0);
    const hear = (level: number) => {
      levels.shift();
      levels.push(level);
      barsRef.current?.querySelectorAll('i').forEach((bar, index) => { bar.style.transform = `scaleY(${(0.12 + 0.88 * levels[index]).toFixed(3)})`; });
      if (ringRef.current) ringRef.current.style.transform = `scale(${(1 + 0.5 * level).toFixed(3)})`;
      const seconds = Math.floor((performance.now() - startedAt.current) / 1000);
      if (clockRef.current) clockRef.current.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };
    if (clockRef.current) clockRef.current.textContent = '0:00';
    const pressedAt = performance.now();
    const asks = await willAskForMicrophone();
    if (run.current !== id) return;
    const asking = window.setTimeout(() => { if (run.current === id) show('asking'); }, asks ? 0 : ASKING_MS);
    let stream: MediaStream | null = null;
    try {
      stream = await openMicrophone();
      window.clearTimeout(asking);
      if (run.current !== id) { closeMicrophone(stream); return; }
      // Answering the browser's question means letting go, and not every phone reports that.
      const asked = asks ?? performance.now() - pressedAt > ASKING_MS;
      if (asked || !held.current) { closeMicrophone(stream); finish(asked ? READY : { ...HOLD, text: handlers.current.hint }); return; }
      startedAt.current = performance.now();
      take.current = record(stream, hear);
      limit.current = window.setTimeout(() => { void release(); }, MAX_MS);
      haptic('tap');
      show('listening');
    } catch (error) {
      window.clearTimeout(asking);
      if (stream) closeMicrophone(stream);
      if (run.current === id) finish(failed(microphoneError(error)));
    }
  };

  // Without this a long press selects text, opens a menu or takes the keyboard away from the text field.
  useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    const stay = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    button.addEventListener('touchstart', stay, { passive: false });
    return () => button.removeEventListener('touchstart', stay);
  }, []);

  // Whatever takes the app away from under the finger ends the recording like letting go.
  useEffect(() => {
    if (phase !== 'listening') return;
    const away = () => { void release(); };
    window.addEventListener('blur', away);
    document.addEventListener('visibilitychange', away);
    return () => { window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', away); };
  }, [phase, release]);

  useEffect(() => () => {
    run.current += 1;
    held.current = false;
    busy.current = false;
    window.clearTimeout(limit.current);
    take.current?.cancel();
    take.current = null;
    request.current?.abort();
  }, []);

  const on = phase !== 'idle';
  const isKey = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter';
  return <>
    <div className="smart-voice" data-on={on} aria-hidden="true">
      <SwapLabel id={label} text={LABELS[label]} align="start" />
      <span ref={barsRef} className="smart-voice-bars" data-live={phase === 'listening'}>{Array.from({ length: BARS }, (_, index) => <i key={index} />)}</span>
      <span ref={clockRef} className="smart-voice-clock" data-live={phase === 'listening'}>0:00</span>
      {phase === 'writing' && <span className="smart-action-sheen" />}
    </div>
    <button ref={buttonRef} type="button" className="smart-mic" data-sheet-nodrag data-phase={phase} inert={!active} aria-busy={phase === 'writing' || undefined}
      aria-label="Gedrückt halten und sprechen"
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        void press();
      }}
      onPointerUp={() => { void release(); }} onPointerCancel={() => { void release(); }}
      onMouseDown={(event) => event.preventDefault()} onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => { if (isKey(event)) { event.preventDefault(); if (!event.repeat) void press(); } }}
      onKeyUp={(event) => { if (isKey(event)) { event.preventDefault(); void release(); } }}
      onBlur={() => { void release(); }}
      // Screen readers cannot hold a button: there the first click starts and the second one ends.
      onClick={(event: MouseEvent) => { if (event.detail === 0) void (held.current ? release() : press()); }}>
      <span ref={ringRef} className="smart-mic-ring" aria-hidden="true" />
      <span className="smart-mic-face"><Mic size={21} strokeWidth={2.2} /></span>
    </button>
    <p className="sr-only" role="status">{on ? LABELS[phase] : ''}</p>
  </>;
}
