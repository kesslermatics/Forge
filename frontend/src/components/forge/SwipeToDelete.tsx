import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useSwipe } from './useSwipe';

const THRESHOLD = 96;
const vibrate = (pattern: number) => { try { navigator.vibrate?.(pattern); } catch { /* unsupported */ } };

/** Swipe a row to the left to delete it; a quick flick is enough. Vertical movement keeps scrolling the page. */
export default function SwipeToDelete({ onDelete, disabled = false, label = 'Entfernen', children }: {
  onDelete: () => void; disabled?: boolean; label?: string; children: React.ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipe(rowRef, {
    direction: -1,
    threshold: THRESHOLD,
    enabled: !disabled,
    leave: true,
    ignore: '[data-noswipe], input, textarea',
    // The red strip shows as soon as the row moves; written directly, no render per move.
    onMove: (distance) => { if (stripRef.current) stripRef.current.style.opacity = distance > 0 ? '1' : '0'; },
    onArmed: (value) => { setArmed(value); if (value) vibrate(8); },
    onDone: () => vibrate(15),
    onCommit: onDelete,
  });

  return <div className="relative overflow-hidden rounded-2xl">
    {!disabled && <div ref={stripRef} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-end gap-2 pr-5 text-[12px] font-semibold"
      style={{ background: armed ? 'rgba(220,38,38,0.85)' : 'rgba(220,38,38,0.35)', color: '#fff1f2', opacity: 0, transition: 'background-color 0.15s' }}><Trash2 size={16} />{label}</div>}
    {/* Positioned, so the row lies above the (invisible) strip and gets every touch, also at rest. */}
    <div ref={rowRef} {...swipe} className="relative" style={{ touchAction: 'pan-y' }}>{children}</div>
  </div>;
}
