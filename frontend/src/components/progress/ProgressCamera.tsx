import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChangeEvent } from 'react';
import { Camera, Ghost, ImageIcon, Loader2, SwitchCamera, Timer, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ForgeProgressPhotoView } from '../../api/api';
import { useBackDismiss } from '../navigation';
import { captureFrame, prepareFile } from './encodeImage';
import { DIM, EMBER, TEXT, VIEWS, shortDate } from './darkroom';

type Facing = 'environment' | 'user';
const TIMERS = [0, 3, 10] as const;
const GHOST_OPACITY = 0.36;

const vibrate = (pattern: number | number[]) => { try { navigator.vibrate?.(pattern); } catch { /* unsupported */ } };

/**
 * The progress camera. Rear camera first (mirror photos); the last photo of the chosen view lies over
 * the live image as a ghost, so pose and distance match every time. Self-timer 3 or 10 s, gallery
 * import, and the phone's own camera when the browser camera is not available.
 */
export default function ProgressCamera({ initialView, ghost, busy, onCapture, onClose }: {
  initialView: ForgeProgressPhotoView;
  /** Image URL and date of the latest photo of a view, if there is one. */
  ghost: (view: ForgeProgressPhotoView) => { url: string; date: string } | null;
  busy: boolean;
  onCapture: (file: File, view: ForgeProgressPhotoView) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const tickRef = useRef<number | undefined>(undefined);
  const [view, setView] = useState(initialView);
  const [facing, setFacing] = useState<Facing>('environment');
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(0);
  const [ghostOn, setGhostOn] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [flash, setFlash] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // The phone's back button closes the camera instead of leaving the page.
  useBackDismiss(onClose);

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      setReady(false);
      if (!navigator.mediaDevices?.getUserMedia) { setFailed('Dieser Browser kann die Kamera hier nicht öffnen.'); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
        setFailed(null);
      } catch {
        if (!cancelled) setFailed('Kein Zugriff auf die Kamera. Erlaube ihn in den Einstellungen oder nutz die Kamera des Handys.');
      }
    };
    void start();
    return () => { cancelled = true; };
  }, [facing]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.clearInterval(tickRef.current); streamRef.current?.getTracks().forEach((track) => track.stop()); document.body.style.overflow = previousOverflow; };
  }, []);

  const shoot = async () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    setFlash((value) => value + 1);
    vibrate(18);
    try { onCapture(await captureFrame(video), view); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Foto konnte nicht aufgenommen werden.'); }
  };

  const press = () => {
    if (busy || count !== null) return;
    if (!timer) { void shoot(); return; }
    let left: number = timer;
    setCount(left);
    vibrate(8);
    tickRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) { window.clearInterval(tickRef.current); setCount(null); void shoot(); return; }
      setCount(left);
      vibrate(left <= 3 ? 14 : 6);
    }, 1000);
  };

  const fromFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try { onCapture(await prepareFile(file), view); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Bild konnte nicht gelesen werden.'); }
  };

  const shadow = ghostOn ? ghost(view) : null;
  const mirrored = facing === 'user';

  return createPortal(<div className="fixed inset-0 z-[80] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Progress-Foto aufnehmen">
    <input ref={nativeRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => void fromFile(event)} />
    <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={(event) => void fromFile(event)} />

    <div className="relative min-h-0 flex-1 overflow-hidden">
      {!failed && <video ref={videoRef} playsInline muted onLoadedData={() => setReady(true)} className="absolute inset-0 h-full w-full object-cover" style={{ transform: mirrored ? 'scaleX(-1)' : undefined }} />}
      {/* The ghost: the last photo of this view over the live image. */}
      {shadow && !failed && <img src={shadow.url} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover" style={{ opacity: GHOST_OPACITY, transform: mirrored ? 'scaleX(-1)' : undefined }} />}
      {!ready && !failed && <Loader2 size={28} className="absolute inset-0 m-auto animate-spin" style={{ color: DIM }} />}

      {failed && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 text-center">
        <Camera size={30} style={{ color: DIM }} />
        <p className="text-[14px] leading-relaxed" style={{ color: TEXT }}>{failed}</p>
        <button type="button" onClick={() => nativeRef.current?.click()} className="tap flex h-12 items-center gap-2 rounded-2xl px-5 text-[14px] font-semibold" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><Camera size={17} />Kamera des Handys öffnen</button>
      </div>}

      {/* Top controls over the image. */}
      <div className="absolute inset-x-0 top-0 flex items-center gap-2 px-3 pb-6" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)', background: 'linear-gradient(rgba(0,0,0,0.55), transparent)' }}>
        <button type="button" onClick={onClose} aria-label="Kamera schließen" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: TEXT, background: 'rgba(0,0,0,0.4)' }}><X size={20} /></button>
        <span className="min-w-0 flex-1 truncate text-center text-[11.5px]" style={{ color: 'rgba(255,255,255,0.75)' }}>
          {shadow ? `Geist: ${shortDate(shadow.date)}` : ghostOn ? 'Noch kein Foto dieser Ansicht' : ''}
        </span>
        <button type="button" onClick={() => setGhostOn(!ghostOn)} aria-pressed={ghostOn} aria-label="Letztes Foto einblenden" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: ghostOn ? EMBER : TEXT, background: 'rgba(0,0,0,0.4)' }}><Ghost size={19} /></button>
        <button type="button" onClick={() => setTimer(TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length])} aria-label={`Selbstauslöser ${timer ? `${timer} Sekunden` : 'aus'}`} className="tap flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2.5 text-[12px] font-semibold" style={{ color: timer ? EMBER : TEXT, background: 'rgba(0,0,0,0.4)' }}>
          <Timer size={18} />{timer ? `${timer}s` : ''}
        </button>
      </div>

      {/* Self-timer: the remaining seconds glow in the middle. */}
      <AnimatePresence>
        {count !== null && <motion.span key={count} className="forge-display pointer-events-none absolute inset-0 m-auto flex items-center justify-center text-[150px]"
          style={{ color: '#ffd38f', textShadow: '0 0 40px rgba(255,140,40,0.8)' }}
          initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ duration: 0.3 }}>{count}</motion.span>}
      </AnimatePresence>
      {flash > 0 && <motion.span key={flash} aria-hidden="true" className="pointer-events-none absolute inset-0 bg-white" initial={{ opacity: 0.85 }} animate={{ opacity: 0 }} transition={{ duration: 0.35 }} />}
      {error && <p className="absolute inset-x-4 bottom-4 rounded-xl px-3 py-2 text-center text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(0,0,0,0.7)' }}>{error}</p>}
    </div>

    <div className="space-y-4 px-4 pt-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)', background: '#0b0b0b' }}>
      <div className="grid grid-cols-4 gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Ansicht" style={{ background: 'rgba(255,255,255,0.06)' }}>
        {VIEWS.map((item) => <button key={item.value} type="button" role="radio" aria-checked={view === item.value} onClick={() => setView(item.value)}
          className="tap h-9 rounded-xl text-[12.5px] font-semibold relative hit" style={view === item.value ? { color: '#111', background: TEXT } : { color: DIM }}>{item.value === 'other' ? 'Sonst.' : item.label}</button>)}
      </div>
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => galleryRef.current?.click()} aria-label="Aus der Galerie" className="tap flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: TEXT, background: 'rgba(255,255,255,0.08)' }}><ImageIcon size={20} /></button>
        <button type="button" onClick={press} disabled={busy || (!ready && !failed) || Boolean(failed)} aria-label="Foto aufnehmen"
          className="tap relative flex h-[78px] w-[78px] items-center justify-center rounded-full disabled:opacity-50" style={{ border: '4px solid rgba(255,255,255,0.9)' }}>
          <span className="h-[60px] w-[60px] rounded-full" style={{ background: count !== null ? 'linear-gradient(135deg, #ff7a1a, #ffd38f)' : '#fff', transition: 'background 0.2s' }} />
          {busy && <Loader2 size={24} className="absolute animate-spin" style={{ color: '#111' }} />}
        </button>
        <button type="button" onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')} disabled={Boolean(failed)} aria-label="Kamera wechseln" className="tap flex h-12 w-12 items-center justify-center rounded-2xl disabled:opacity-40" style={{ color: TEXT, background: 'rgba(255,255,255,0.08)' }}><SwitchCamera size={20} /></button>
      </div>
    </div>
  </div>, document.body);
}
