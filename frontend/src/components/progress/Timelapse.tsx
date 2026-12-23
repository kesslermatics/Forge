import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, X } from 'lucide-react';
import type { ForgeProgressPhoto } from '../../api/api';
import { useBackDismiss } from '../navigation';
import { DIM, EMBER, TEXT, longDate, viewLabel } from './darkroom';
import { usePhotoUrls, wantPhoto } from './photoImages';

const FRAME_MS = 650;
const HOLD_LAST_MS = 1800;

/** A flipbook of one view, oldest to newest, with the weight of each day. Loops, holding on the latest. */
export default function Timelapse({ photos, onClose }: { photos: ForgeProgressPhoto[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const urls = usePhotoUrls();
  useBackDismiss(onClose);

  useEffect(() => { photos.forEach((photo) => wantPhoto(photo.id)); }, [photos]);

  // It turns the page once the next picture is there.
  const last = index === photos.length - 1;
  const ready = urls[photos[last ? 0 : index + 1].id] !== undefined;
  useEffect(() => {
    if (!playing || !ready || photos.length < 2) return;
    const timeout = window.setTimeout(() => setIndex(last ? 0 : index + 1), last ? HOLD_LAST_MS : FRAME_MS);
    return () => window.clearTimeout(timeout);
  }, [index, last, playing, ready, photos.length]);

  const photo = photos[index];
  const first = photos[0];
  const delta = photo.context.weight_kg != null && first.context.weight_kg != null && index > 0 ? photo.context.weight_kg - first.context.weight_kg : null;

  return createPortal(<div className="fixed inset-0 z-[80] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Zeitraffer">
    <div className="flex items-center gap-3 px-3" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: TEXT, background: 'rgba(255,255,255,0.08)' }}><X size={20} /></button>
      <span className="flex-1 text-[13px] font-medium" style={{ color: DIM }}>Zeitraffer · {viewLabel(photo.view)}</span>
    </div>
    <div className="relative min-h-0 flex-1 p-3">
      {urls[photo.id] === undefined && <span aria-hidden="true" className="page-breath absolute inset-3 rounded-2xl" />}
      {/* All frames stay mounted so the flip never waits for a decode. */}
      {photos.map((item, at) => urls[item.id] && <img key={item.id} src={urls[item.id]!} alt={at === index ? `Foto vom ${longDate(item.taken_on)}` : ''} aria-hidden={at !== index}
        className="absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)] rounded-2xl object-contain" style={{ opacity: at === index ? 1 : 0, transition: 'opacity 0.12s ease-out' }} />)}
    </div>
    <div className="space-y-3 px-4 pt-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)' }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold" style={{ color: TEXT }}>{longDate(photo.taken_on)}</span>
        <span className="forge-number text-[14px]" style={{ color: DIM }}>
          {photo.context.weight_kg != null ? `${photo.context.weight_kg.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg` : ''}
          {delta != null && <span style={{ color: EMBER }}> · {delta > 0 ? '+' : delta < 0 ? '−' : '±'}{Math.abs(delta).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Abspielen'} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: '#111', background: TEXT }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        <input type="range" min={0} max={photos.length - 1} value={index} aria-label="Bild wählen"
          onChange={(event) => { setPlaying(false); setIndex(Number(event.target.value)); }} className="flex-1 accent-[#ff9a3c]" />
        <span className="forge-number w-12 text-right text-[12px]" style={{ color: DIM }}>{index + 1}/{photos.length}</span>
      </div>
    </div>
  </div>, document.body);
}
