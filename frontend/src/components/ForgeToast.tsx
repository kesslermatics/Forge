import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Undo2, X } from 'lucide-react';

const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.52)';

/** Training (ember), nutrition (gold), and something that went wrong. */
const TONES = {
  ember: { accent: '#ffa04d', background: '#2a2318', line: 'rgba(255,160,77,0.3)' },
  gold: { accent: '#efc062', background: 'linear-gradient(160deg, #2a2112, #1c160d)', line: 'rgba(239,192,98,0.3)' },
  error: { accent: '#fca5a5', background: '#2a2318', line: 'rgba(248,113,113,0.3)' },
} as const;

/** Dragged down further than this, or flicked, the toast goes. */
const DISMISS_PX = 40;
const DISMISS_VELOCITY = 0.4;

/**
 * Where toasts appear: above the tab bar (or above whatever `bottom` names), one below the other.
 * Every page uses this, so a toast always shows up in the same place.
 */
export function ToastArea({ bottom = 'calc(var(--forge-nav-h, 64px) + 16px)', children }: { bottom?: string; children: ReactNode }) {
  return <div className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4" style={{ bottom, transition: 'bottom 0.2s' }}>{children}</div>;
}

/**
 * One toast: what happened, optionally a line of detail, at most one action (usually "Rückgängig").
 * It can be swiped down to dismiss when `onDismiss` is given, and a thin bar runs down over
 * `duration` ms to show how long it stays. Screen readers announce it.
 */
export default function ForgeToast({ tone = 'ember', icon, title, detail, action, onDismiss, duration }: {
  tone?: keyof typeof TONES;
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  action?: { label: string; onClick: () => void; icon?: ReactNode };
  onDismiss?: () => void;
  duration?: number;
}) {
  const colors = TONES[tone];
  const cardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; samples: { y: number; t: number }[]; offset: number } | null>(null);

  const place = (offset: number, transition: string) => {
    const card = cardRef.current;
    if (!card) return;
    card.style.transition = transition;
    card.style.transform = offset ? `translateY(${offset}px)` : '';
    card.style.opacity = offset ? String(Math.max(0.2, 1 - offset / 120)) : '';
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onDismiss || (event.target instanceof Element && event.target.closest('button'))) return;
    drag.current = { y: event.clientY, samples: [{ y: event.clientY, t: performance.now() }], offset: 0 };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* not supported */ }
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const dy = event.clientY - state.y;
    // Down it follows the finger; up it barely gives (there is nowhere to go).
    state.offset = dy >= 0 ? dy : dy * 0.15;
    const now = performance.now();
    state.samples.push({ y: event.clientY, t: now });
    state.samples = state.samples.filter((sample) => now - sample.t <= 100);
    place(state.offset, 'none');
  };
  const onPointerEnd = () => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    const first = state.samples[0];
    const last = state.samples[state.samples.length - 1];
    const velocity = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
    if (onDismiss && (state.offset > DISMISS_PX || (velocity > DISMISS_VELOCITY && state.offset > 8))) {
      // It leaves the way it is pushed: down, and quicker than it came.
      place(160, 'transform 0.16s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.16s ease-out');
      window.setTimeout(onDismiss, 150);
    } else {
      place(0, 'transform 0.3s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.2s ease-out');
    }
  };

  return <div ref={cardRef} role="status" aria-live="polite"
    className="forge-toast pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-2xl py-2.5 pl-4 pr-2.5 shadow-2xl"
    style={{ background: colors.background, border: `1px solid ${colors.line}`, touchAction: onDismiss ? 'none' : undefined }}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
    {icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full">{icon}</span>}
    <span className="min-w-0 flex-1 py-0.5">
      <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug" style={{ color: TEXT }}>{title}</span>
      {detail && <span className="mt-0.5 block text-[11.5px] tabular-nums" style={{ color: DIM }}>{detail}</span>}
    </span>
    {action && <button type="button" onClick={action.onClick}
      className="tap relative hit flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold"
      style={{ color: colors.accent, border: `1px solid ${colors.accent}66` }}>{action.icon ?? <Undo2 size={14} />}{action.label}</button>}
    {onDismiss && !action && <button type="button" onClick={onDismiss} aria-label="Hinweis schließen"
      className="tap relative hit flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ color: DIM }}><X size={15} /></button>}
    {duration != null && <span aria-hidden="true" className="weight-countdown absolute bottom-0 left-0 h-[2px]"
      style={{ background: colors.accent, opacity: 0.6, animationDuration: `${duration}ms`, animationDirection: 'reverse' }} />}
  </div>;
}
