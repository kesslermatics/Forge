import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { THEMES } from './format';
import type { ThemeName } from './format';
import { SHEET_EASE, exitGhost, reducedMotion } from '../exitGhost';
import './recap.css';

/** Holding longer than this pauses instead of turning the page. */
const HOLD_MS = 220;
/** A pointer that moved further was a scroll, not a tap. */
const TAP_SLOP_PX = 10;
/** Strong ease-out: the slide moves at once and settles softly. */
const SLIDE_EASE = [0.23, 1, 0.32, 1] as const;

/** The page underneath comes back while the story fades. */
const playStoryExit = (ghost: HTMLElement) => [ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' })];

/** One page of a story; `duration` null waits for the user (e.g. a decision or a closing button). */
export type StorySlide = { id: string; label: string; theme: ThemeName; duration: number | null; node: ReactNode };

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest('button, a, input, textarea, [data-recap-interactive]'));

/**
 * Full-screen story: progress segments on top, a tap on the left third goes back, anywhere else forward,
 * holding pauses. Arrow keys and Escape work as well. Slides with a duration advance on their own.
 */
export default function StoryPlayer({ slides, title, onClose, startAt = 0, from = null }: {
  slides: StorySlide[];
  title: string;
  onClose: () => void;
  startAt?: number;
  /** The button that opened the story: the story grows out of it. */
  from?: DOMRect | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(() => Math.min(startAt, slides.length - 1));
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const pointer = useRef<{ x: number; y: number; timer: number; holding: boolean } | null>(null);
  const slide = slides[Math.min(index, slides.length - 1)];
  const theme = THEMES[slide.theme];
  const paused = held || hidden;

  const next = useCallback(() => setIndex((current) => Math.min(current + 1, slides.length - 1)), [slides.length]);
  const previous = useCallback(() => setIndex((current) => Math.max(current - 1, 0)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') previous();
      else if (event.key === 'Escape') onClose();
    };
    const onVisibility = () => setHidden(document.visibilityState === 'hidden');
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [next, previous, onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    if (from && !reducedMotion()) {
      node.animate([
        { clipPath: `inset(${from.top}px ${window.innerWidth - from.right}px ${window.innerHeight - from.bottom}px ${from.left}px round 16px)` },
        { clipPath: 'inset(0px 0px 0px 0px round 0px)' },
      ], { duration: 520, easing: SHEET_EASE });
      flash.current?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 560, easing: 'ease-out' });
    } else node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    return () => exitGhost(node, playStoryExit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where it came from only matters when it opens
  }, []);

  const onPointerDown = (event: React.PointerEvent) => {
    if (isInteractive(event.target)) return;
    const start = { x: event.clientX, y: event.clientY, holding: false, timer: 0 };
    start.timer = window.setTimeout(() => { start.holding = true; setHeld(true); }, HOLD_MS);
    pointer.current = start;
  };
  const endPointer = (event: React.PointerEvent, cancelled: boolean) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    window.clearTimeout(start.timer);
    setHeld(false);
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX;
    if (cancelled || start.holding || moved) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left + bounds.width * 0.3) previous();
    else next();
  };

  const style = {
    '--recap-bg': theme.bg, '--recap-fg': theme.fg, '--recap-dim': theme.dim, '--recap-accent': theme.accent,
  } as CSSProperties;

  return <MotionConfig reducedMotion="user">
    <div ref={root} className="recap-root" role="dialog" aria-modal="true" aria-label={title}>
      <div className="recap-stage" style={style}
        onPointerDown={onPointerDown}
        onPointerUp={(event) => endPointer(event, false)}
        onPointerCancel={(event) => endPointer(event, true)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="recap-progress" aria-hidden="true">
          {slides.map((item, position) => <span key={item.id}>
            {position < index || (position === index && item.duration == null)
              ? <i />
              : position === index
                ? <i key={`fill-${index}`} className="recap-fill" onAnimationEnd={next}
                  style={{ '--recap-duration': `${item.duration}ms`, animationPlayState: paused ? 'paused' : 'running' } as CSSProperties} />
                : null}
          </span>)}
        </div>
        <div className="absolute right-3 z-10" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 22px)' }}>
          <button type="button" className="recap-chrome-button" onClick={onClose} aria-label="Rückblick schließen"><X size={20} /></button>
        </div>
        <p className="sr-only" aria-live="polite">{`Seite ${index + 1} von ${slides.length}: ${slide.label}`}</p>

        {/* No initial={false}: it would also freeze every entrance animation on the first slide.
            The old slide leaves faster than the new one arrives, and blurs as it goes, so the two
            never read as one double image while they cross. */}
        <AnimatePresence>
          <motion.div
            key={slide.id}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(6px)', transition: { duration: 0.16, ease: SLIDE_EASE } }}
            transition={{ duration: 0.28, ease: SLIDE_EASE }}
          >{slide.node}</motion.div>
        </AnimatePresence>
      </div>
      {from && <span ref={flash} aria-hidden="true" className="recap-flash" />}
    </div>
  </MotionConfig>;
}
