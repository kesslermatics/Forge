import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ChevronsLeftRight } from 'lucide-react';
import type { ForgeProgressPhoto } from '../../api/api';
import { shortDate } from './darkroom';
import PhotoImage from './PhotoImage';

/**
 * Before and after in one frame: drag anywhere on the image to move the seam. Both photos are shown
 * whole (contain), never cropped, on the same dark ground.
 */
export default function CompareSlider({ before, after }: { before: ForgeProgressPhoto; after: ForgeProgressPhoto }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState(false);

  const moveTo = (clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    setSplit(Math.min(98, Math.max(2, ((clientX - rect.left) / rect.width) * 100)));
  };
  const down = (event: ReactPointerEvent<HTMLDivElement>) => { event.currentTarget.setPointerCapture(event.pointerId); setDragging(true); moveTo(event.clientX); };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => { if (dragging) moveTo(event.clientX); };
  const up = () => setDragging(false);

  return <div ref={frameRef} className="relative mx-auto w-full touch-pan-y select-none overflow-hidden rounded-2xl bg-black"
    style={{ aspectRatio: `${after.width / after.height || 0.75}`, maxHeight: '68dvh', cursor: 'ew-resize' }}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    role="slider" aria-label="Vorher und nachher vergleichen" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)} tabIndex={0}
    onKeyDown={(event) => { if (event.key === 'ArrowLeft') setSplit((value) => Math.max(2, value - 5)); if (event.key === 'ArrowRight') setSplit((value) => Math.min(98, value + 5)); }}>
    <PhotoImage key={after.id} photo={after} alt={`Nachher: ${shortDate(after.taken_on)}`} className="h-full w-full" />
    <span className="absolute inset-0 bg-black" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}><PhotoImage key={before.id} photo={before} alt={`Vorher: ${shortDate(before.taken_on)}`} className="h-full w-full" /></span>

    {/* The seam with its handle. */}
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2" style={{ left: `${split}%`, background: 'rgba(255,255,255,0.85)', boxShadow: '0 0 12px rgba(0,0,0,0.6)' }} />
    <span aria-hidden="true" className="pointer-events-none absolute top-1/2 flex h-10 w-10 items-center justify-center rounded-full"
      style={{ left: `${split}%`, color: '#111', background: '#f2f0ec', boxShadow: '0 4px 18px rgba(0,0,0,0.55)', transform: `translate(-50%, -50%) scale(${dragging ? 1.1 : 1})`, transition: 'transform 0.16s cubic-bezier(0.23, 1, 0.32, 1)' }}>
      <ChevronsLeftRight size={18} />
    </span>

    <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ color: '#f2f0ec', background: 'rgba(0,0,0,0.6)' }}>{shortDate(before.taken_on)}</span>
    <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ color: '#f2f0ec', background: 'rgba(0,0,0,0.6)' }}>{shortDate(after.taken_on)}</span>
  </div>;
}
