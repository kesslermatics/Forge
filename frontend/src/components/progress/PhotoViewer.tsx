import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Dumbbell, MoreHorizontal, Pencil, Scale, Trash2, X } from 'lucide-react';
import type { ForgeProgressPhoto } from '../../api/api';
import { useBackDismiss } from '../navigation';
import { DIM, FAINT, LINE, TEXT, longDate, viewLabel } from './darkroom';
import PhotoImage from './PhotoImage';

const SWIPE_PX = 60;
/** px per ms: a quick flick is enough, however short. */
const FLICK = 0.35;
const kg = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** One photo at full size, never cropped. Its neighbours lie to both sides and follow the finger; the menu edits or deletes. */
export default function PhotoViewer({ photos, index, onIndex, onEdit, onDelete, onClose }: {
  photos: ForgeProgressPhoto[];
  index: number;
  onIndex: (index: number) => void;
  onEdit: (photo: ForgeProgressPhoto) => void;
  onDelete: (photo: ForgeProgressPhoto) => void;
  onClose: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ id: number; x: number; at: number } | null>(null);
  useBackDismiss(onClose);

  const photo = photos[index];
  if (!photo) return null;
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;
  const go = (step: number) => { setMenu(false); setDx(0); onIndex(Math.min(photos.length - 1, Math.max(0, index + step))); };

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (start.current || (event.target as Element).closest('button')) return;
    start.current = { id: event.pointerId, x: event.clientX, at: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const move = (event: ReactPointerEvent) => {
    if (start.current?.id !== event.pointerId) return;
    const delta = event.clientX - start.current.x;
    // Resist at the ends, so it is clear there is nothing more.
    setDx((delta > 0 && !hasPrev) || (delta < 0 && !hasNext) ? delta * 0.25 : delta);
  };
  const up = (event: ReactPointerEvent) => {
    if (start.current?.id !== event.pointerId) return;
    const speed = Math.abs(dx) / Math.max(1, event.timeStamp - start.current.at);
    start.current = null;
    setDragging(false);
    const far = event.type !== 'pointercancel' && (Math.abs(dx) >= SWIPE_PX || (Math.abs(dx) > 12 && speed > FLICK));
    if (far && dx < 0 && hasNext) go(1);
    else if (far && dx > 0 && hasPrev) go(-1);
    else setDx(0);
  };

  const workouts = photo.context.workout_names;
  return createPortal(<div className="photo-fade-in fixed inset-0 z-[45] flex flex-col bg-black" style={{ animationDuration: '0.2s' }} role="dialog" aria-modal="true" aria-label={`Foto vom ${longDate(photo.taken_on)}`}>
    <div className="relative flex items-center gap-2 px-3" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: TEXT, background: 'rgba(255,255,255,0.08)' }}><X size={20} /></button>
      <div className="min-w-0 flex-1 text-center">
        <p className="truncate text-[14px] font-semibold" style={{ color: TEXT }}>{longDate(photo.taken_on)}</p>
        <p className="text-[11.5px]" style={{ color: DIM }}>{viewLabel(photo.view)} · {photos.length - index} von {photos.length}</p>
      </div>
      <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Mehr" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: TEXT, background: 'rgba(255,255,255,0.08)' }}><MoreHorizontal size={20} /></button>
      {menu && <div className="forge-pop-up absolute right-3 top-full z-10 mt-2 w-52 overflow-hidden rounded-2xl" role="menu" style={{ background: '#1b1b1b', border: `1px solid ${LINE}`, boxShadow: '0 16px 40px rgba(0,0,0,0.6)', transformOrigin: 'top right' }}>
        <button type="button" role="menuitem" onClick={() => { setMenu(false); onEdit(photo); }} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left text-[14px]" style={{ color: TEXT }}><Pencil size={16} style={{ color: DIM }} />Details ändern</button>
        <button type="button" role="menuitem" onClick={() => { setMenu(false); onDelete(photo); }} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left text-[14px]" style={{ color: '#fca5a5', borderTop: `1px solid ${LINE}` }}><Trash2 size={16} />Löschen</button>
      </div>}
    </div>

    <div className="relative min-h-0 flex-1 touch-pan-y select-none overflow-hidden" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => setMenu(false)}>
      {/* Older photos are to the right: the list runs newest first. */}
      {photos.slice(Math.max(0, index - 1), index + 2).map((item) => {
        const place = photos.indexOf(item) - index;
        return <div key={item.id} aria-hidden={place !== 0} className="absolute inset-0 p-3" style={{ transform: `translateX(calc(${place * 100}% + ${dx}px))`, transition: dragging ? 'none' : 'transform 0.32s cubic-bezier(0.32, 0.72, 0, 1)' }}>
          <PhotoImage photo={item} alt={`${viewLabel(item.view)}, ${longDate(item.taken_on)}`} className="h-full w-full rounded-2xl" />
        </div>;
      })}
      {hasPrev && <button type="button" onClick={() => go(-1)} aria-label="Neueres Foto" className="tap absolute left-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full sm:flex" style={{ color: TEXT, background: 'rgba(0,0,0,0.5)' }}><ChevronLeft size={20} /></button>}
      {hasNext && <button type="button" onClick={() => go(1)} aria-label="Älteres Foto" className="tap absolute right-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full sm:flex" style={{ color: TEXT, background: 'rgba(0,0,0,0.5)' }}><ChevronRight size={20} /></button>}
    </div>

    {/* Always the same height, so the picture does not jump from one to the next. */}
    <div className="min-h-[74px] space-y-1.5 px-5 pt-1" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)' }}>
      {(photo.context.weight_kg != null || workouts.length > 0) && <p className="flex items-center gap-x-4 text-[13px]" style={{ color: DIM }}>
        {photo.context.weight_kg != null && <span className="flex shrink-0 items-center gap-1.5"><Scale size={14} style={{ color: FAINT }} /><span className="forge-number" style={{ color: TEXT }}>{kg(photo.context.weight_kg)} kg</span></span>}
        {workouts.length > 0 && <span className="flex min-w-0 items-center gap-1.5"><Dumbbell size={14} className="shrink-0" style={{ color: FAINT }} /><span className="truncate">{workouts.join(' · ')}</span></span>}
      </p>}
      {photo.note && <p className="text-[13px] leading-relaxed" style={{ color: 'rgba(242,240,236,0.78)' }}>{photo.note}</p>}
    </div>
  </div>, document.body);
}
