import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { SHEET_EASE, reducedMotion } from '../exitGhost';

const LONG_PRESS_MS = 380;
const MOVE_TOLERANCE = 8;
/** This close to the edge of the visible list it scrolls along. */
const EDGE = 72;
const SETTLE = { duration: 260, easing: SHEET_EASE } as const;

interface Props<T> {
  items: T[];
  getKey: (item: T) => string;
  onReorder: (from: number, to: number) => void;
  /** `place`: where the row would stand if the finger let go now. */
  renderItem: (item: T, index: number, state: { dragging: boolean; place: number }) => ReactNode;
  disabled?: boolean;
  className?: string;
}

interface Rect { top: number; height: number }
/** What moves: the page, or the sheet the list lies in. */
interface Scroller { top: () => number; by: (px: number) => void; from: () => number; to: () => number }
interface Lift { from: number; to: number; y: number; scroll: number; offset: number; rects: Rect[]; gap: number; element: HTMLElement; scroller: Scroller }

const vibrate = (pattern: number) => {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
};

function scrollerOf(element: HTMLElement): Scroller {
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) {
      const box = node;
      return { top: () => box.scrollTop, by: (px) => { box.scrollTop += px; }, from: () => box.getBoundingClientRect().top, to: () => box.getBoundingClientRect().bottom };
    }
  }
  return { top: () => window.scrollY, by: (px) => window.scrollBy(0, px), from: () => 0, to: () => window.innerHeight };
}

/**
 * Vertical list sorted by dragging. A `DragHandle` lifts its row at once; anywhere else a long press does, so taps,
 * swipes and scrolling still reach the row. The row follows the finger, the others make room, and on letting go
 * everything glides to its place. Elements marked with ``data-nodrag`` (inputs, steppers) never start a drag.
 */
export default function SortableList<T>({ items, getKey, onReorder, renderItem, disabled = false, className }: Props<T>) {
  // Only the places are state; the lifted row itself is moved directly, without rendering the list again.
  const [places, setPlaces] = useState<{ from: number; to: number; shift: number } | null>(null);
  const lift = useRef<Lift | null>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const pointerY = useRef(0);
  const suppressClick = useRef(false);
  /** Where every row was when the finger let go (or an arrow key was pressed). */
  const before = useRef<{ tops: Map<string, number>; focus: string | null } | null>(null);
  const lifted = places !== null;

  const note = (focus: string | null) => { before.current = { focus, tops: new Map([...rows.current].map(([key, row]) => [key, row.getBoundingClientRect().top])) }; };

  // After the change every row glides from where it was seen last to where it belongs now.
  useLayoutEffect(() => {
    const last = before.current;
    if (!last) return;
    before.current = null;
    if (last.focus) rows.current.get(last.focus)?.querySelector<HTMLElement>('[data-drag-handle]')?.focus({ preventScroll: true });
    if (reducedMotion()) return;
    rows.current.forEach((row, key) => {
      const from = last.tops.get(key);
      const moved = from === undefined ? 0 : from - row.getBoundingClientRect().top;
      if (Math.abs(moved) > 1) row.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], SETTLE);
    });
  });

  const targetOf = ({ from, rects, offset }: Lift) => {
    const own = rects[from];
    // The leading edge decides: a tall row does not have to be pulled across all of a short one.
    const top = own.top + offset;
    const bottom = top + own.height;
    let to = from;
    rects.forEach((rect, index) => {
      const middle = rect.top + rect.height / 2;
      if (index > from && bottom > middle) to = Math.max(to, index);
      if (index < from && top < middle) to = Math.min(to, index);
    });
    return to;
  };

  const move = (y: number) => {
    const current = lift.current;
    if (!current) return;
    current.offset = y - current.y + current.scroller.top() - current.scroll;
    current.element.style.transform = `translateY(${current.offset}px)`;
    const to = targetOf(current);
    if (to === current.to) return;
    current.to = to;
    vibrate(5);
    setPlaces((state) => state && { ...state, to });
  };

  // While dragging nothing else moves: not the page, not the sheet. Near the edges the list scrolls on purpose.
  useEffect(() => {
    if (!lifted) return;
    const hold = (event: TouchEvent) => { event.preventDefault(); event.stopPropagation(); };
    document.addEventListener('touchmove', hold, { passive: false, capture: true });
    let frame = 0;
    const tick = () => {
      const scroller = lift.current?.scroller;
      if (scroller) {
        const y = pointerY.current;
        const over = y < scroller.from() + EDGE ? y - scroller.from() - EDGE : y > scroller.to() - EDGE ? y - scroller.to() + EDGE : 0;
        if (over) { scroller.by(Math.sign(over) * Math.ceil(Math.min(EDGE, Math.abs(over)) / 7)); move(y); }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { document.removeEventListener('touchmove', hold, { capture: true }); cancelAnimationFrame(frame); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `move` only reads refs
  }, [lifted]);

  const cancelPress = () => { if (press.current) window.clearTimeout(press.current.timer); press.current = null; };
  useEffect(() => cancelPress, []);

  const raise = (index: number, element: HTMLElement, pointerId: number) => {
    const scroller = scrollerOf(element);
    const scroll = scroller.top();
    const rects = items.map((item): Rect => {
      const rect = rows.current.get(getKey(item))?.getBoundingClientRect();
      return { top: rect?.top ?? 0, height: rect?.height ?? 0 };
    });
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].top - rects[0].height) : 0;
    try { element.setPointerCapture(pointerId); } catch { /* pointer already gone */ }
    lift.current = { from: index, to: index, y: pointerY.current, scroll, offset: 0, rects, gap, element, scroller };
    vibrate(15);
    setPlaces({ from: index, to: index, shift: rects[index].height + gap });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>, index: number) => {
    const target = event.target as HTMLElement;
    if (disabled || lift.current || !event.isPrimary || items.length < 2 || event.button !== 0) return;
    const handle = target.closest('[data-drag-handle]') !== null;
    if (!handle && target.closest('[data-nodrag]')) return;
    const element = event.currentTarget;
    const { pointerId, clientX: x, clientY: y } = event;
    pointerY.current = y;
    if (handle) { raise(index, element, pointerId); return; }
    press.current = { x, y, timer: window.setTimeout(() => { press.current = null; raise(index, element, pointerId); }, LONG_PRESS_MS) };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    pointerY.current = event.clientY;
    if (lift.current) { move(event.clientY); return; }
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) cancelPress();
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    cancelPress();
    const current = lift.current;
    if (!current || !event.isPrimary) return;
    lift.current = null;
    note(null);
    current.element.style.transform = '';
    // The click that follows belongs to the drag, not to the row.
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 60);
    setPlaces(null);
    if (current.to !== current.from) { vibrate(8); onReorder(current.from, current.to); }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, index: number) => {
    if (disabled || !(event.target as HTMLElement).closest('[data-drag-handle]')) return;
    const to = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : -1;
    if (to < 0 || to >= items.length) return;
    event.preventDefault();
    note(getKey(items[index]));
    onReorder(index, to);
  };

  const shiftOf = (index: number) => {
    if (!places) return undefined;
    const { from, to, shift } = places;
    if (from < to && index > from && index <= to) return `translateY(${-shift}px)`;
    if (to < from && index >= to && index < from) return `translateY(${shift}px)`;
    return undefined;
  };

  const placeOf = (index: number) => {
    if (!places) return index;
    const { from, to } = places;
    if (index === from) return to;
    return from < to && index > from && index <= to ? index - 1 : to < from && index >= to && index < from ? index + 1 : index;
  };

  return <div className={className} data-sorting={lifted || undefined}>
    {items.map((item, index) => {
      const key = getKey(item);
      const dragging = places?.from === index;
      return <div
        key={key}
        data-row={key}
        ref={(element) => { if (element) rows.current.set(key, element); else rows.current.delete(key); }}
        className={`forge-sortable-item ${dragging ? 'is-dragging' : ''}`}
        style={dragging ? undefined : { transform: shiftOf(index) }}
        onPointerDown={(event) => onPointerDown(event, index)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={(event) => onKeyDown(event, index)}
        onContextMenu={(event) => { if (!(event.target as HTMLElement).closest('input, textarea')) event.preventDefault(); }}
        onClickCapture={(event) => { if (suppressClick.current) { suppressClick.current = false; event.stopPropagation(); event.preventDefault(); } }}
      >
        {renderItem(item, index, { dragging, place: placeOf(index) })}
      </div>;
    })}
  </div>;
}

/** The grip of a row: pull it and the row comes along at once. The arrow keys move it too. */
export function DragHandle({ label, className = '' }: { label: string; className?: string }) {
  return <button type="button" data-drag-handle data-sheet-nodrag aria-label={`${label} verschieben, mit den Pfeiltasten hoch und runter`} className={`drag-handle ${className}`}><GripVertical size={18} aria-hidden="true" /></button>;
}
