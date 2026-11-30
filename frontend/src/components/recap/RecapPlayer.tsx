import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { MonthlyRecap, RecapProposal, WeeklyRecap } from './types';

type Decision = 'accepted' | 'kept';
import { THEMES } from './format';
import type { ThemeName } from './format';
import { CoachInsightSlide, CoverSlide, ProposalsSlide } from './StorySlides';
import { MusclesSlide, RecordsSlide, TrainingSlide } from './TrainingSlides';
import { EnergySlide, NutritionSlide, WeightSlide } from './BodySlides';
import { FoodSlide } from './FoodSlide';
import {
  MetabolismSlide, MonthBodySlide, MonthCoverSlide, MonthNumbersSlide, PatternsSlide, PhotosSlide, RetentionSlide, ReviewSlide, StrengthSlide,
} from './MonthSlides';
import './recap.css';

/** Holding longer than this pauses instead of turning the page. */
const HOLD_MS = 220;
/** A pointer that moved further was a scroll, not a tap. */
const TAP_SLOP_PX = 10;

type Slide = { id: string; label: string; theme: ThemeName; duration: number | null; node: ReactNode };

/** Reading time: a base plus about 45 ms per character, so long insights stay up longer. */
function coachSlides(coach: { title: string; body: string }[]): Slide[] {
  return coach.map((insight, index) => ({
    id: `coach-${index}`, label: 'Was mir aufgefallen ist', theme: 'ember' as const,
    duration: Math.min(16000, 3500 + (insight.title.length + insight.body.length) * 45),
    node: <CoachInsightSlide insight={insight} index={index} total={coach.length} />,
  }));
}

function buildWeekSlides(recap: WeeklyRecap, onDone: () => void, decisions: Record<string, Decision>, onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void): Slide[] {
  const slides: (Slide | false)[] = [
    { id: 'cover', label: 'Deine Woche', theme: 'iron', duration: 8000, node: <CoverSlide recap={recap} /> },
    { id: 'training', label: 'Training', theme: 'cherry', duration: 7500, node: <TrainingSlide recap={recap} /> },
    recap.records.length > 0 && { id: 'records', label: 'Bestwerte', theme: 'yellow', duration: 5000 + recap.records.length * 900, node: <RecordsSlide recap={recap} /> },
    recap.muscles.length > 0 && { id: 'muscles', label: 'Muskel-Balance', theme: 'steel', duration: 8000, node: <MusclesSlide recap={recap} /> },
    { id: 'nutrition', label: 'Ernährung', theme: 'sand', duration: 8500, node: <NutritionSlide recap={recap} /> },
    recap.food != null && recap.food.top_foods.length > 0 && { id: 'food', label: 'Wochenbon', theme: 'oak', duration: 9500, node: <FoodSlide recap={recap} /> },
    recap.weight.points.length > 1 && { id: 'weight', label: 'Gewicht', theme: 'slate', duration: 8000, node: <WeightSlide recap={recap} /> },
    { id: 'energy', label: 'Energiebilanz', theme: 'white', duration: 9500, node: <EnergySlide recap={recap} /> },
    ...coachSlides(recap.coach),
    { id: 'proposals', label: 'Für nächste Woche', theme: 'ember', duration: null, node: <ProposalsSlide recap={recap} decisions={decisions} onDone={onDone} onDecision={onDecision} /> },
  ];
  return slides.filter((slide): slide is Slide => Boolean(slide));
}

function buildMonthSlides(recap: MonthlyRecap, onDone: () => void, decisions: Record<string, Decision>, onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void): Slide[] {
  const slides: (Slide | false)[] = [
    { id: 'cover', label: recap.month.name, theme: 'iron', duration: 9000, node: <MonthCoverSlide recap={recap} /> },
    { id: 'numbers', label: 'Der Monat in Zahlen', theme: 'cherry', duration: 8000, node: <MonthNumbersSlide recap={recap} /> },
    recap.strength.length > 0 && { id: 'strength', label: 'Kraftkurven', theme: 'yellow', duration: 5500 + recap.strength.length * 900, node: <StrengthSlide recap={recap} /> },
    recap.muscles.length > 0 && { id: 'muscles', label: 'Muskelvolumen', theme: 'steel', duration: 8000, node: <MusclesSlide recap={recap} title="Ø Sätze pro Woche" /> },
    recap.body.points.length > 1 && { id: 'body', label: 'Gewicht', theme: 'slate', duration: 8000, node: <MonthBodySlide recap={recap} /> },
    recap.body.photos != null && { id: 'photos', label: 'Vorher, nachher', theme: 'slate', duration: 7500, node: <PhotosSlide recap={recap} /> },
    recap.retention.verdict !== 'unclear' && { id: 'retention', label: 'Muskeln gehalten?', theme: 'oak', duration: 7000, node: <RetentionSlide recap={recap} /> },
    { id: 'metabolism', label: 'Verbrauch', theme: 'white', duration: 9000, node: <MetabolismSlide recap={recap} /> },
    { id: 'patterns', label: 'Muster', theme: 'sand', duration: 8500, node: <PatternsSlide recap={recap} /> },
    (recap.review.items.length > 0 || Boolean(recap.review.summary)) && { id: 'review', label: 'Bilanz der Vorschläge', theme: 'ember', duration: 7000, node: <ReviewSlide recap={recap} /> },
    ...coachSlides(recap.coach),
    { id: 'proposals', label: 'Für nächsten Monat', theme: 'ember', duration: null, node: <ProposalsSlide recap={recap} title="Für nächsten Monat" decisions={decisions} onDone={onDone} onDecision={onDecision} /> },
  ];
  return slides.filter((slide): slide is Slide => Boolean(slide));
}

export type PlayableRecap = { kind: 'week'; recap: WeeklyRecap } | { kind: 'month'; recap: MonthlyRecap };

const EMPTY_DECISIONS: Record<string, Decision> = {};

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest('button, a, input, textarea, [data-recap-interactive]'));

/**
 * Full-screen weekly or monthly recap in the style of a story: progress segments on top, a tap on the left
 * third goes back, anywhere else forward, holding pauses. Arrow keys and Escape work as well.
 * Every slide but the last advances on its own; the last one waits for the proposals.
 */
export default function RecapPlayer({ playable, onClose, onDecision, decisions = EMPTY_DECISIONS, startAt = 0 }: {
  playable: PlayableRecap;
  onClose: () => void;
  onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void;
  /** Decisions already stored for this recap's proposals. */
  decisions?: Record<string, Decision>;
  startAt?: number;
}) {
  const slides = useMemo(() => playable.kind === 'month'
    ? buildMonthSlides(playable.recap, onClose, decisions, onDecision)
    : buildWeekSlides(playable.recap, onClose, decisions, onDecision), [playable, onClose, decisions, onDecision]);
  const title = playable.kind === 'month' ? `Monatsrückblick ${playable.recap.month.name}` : `Wochenrückblick, Woche ${playable.recap.week.number}`;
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
    <div className="recap-root" role="dialog" aria-modal="true" aria-label={title}>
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

        {/* No initial={false}: it would also freeze every entrance animation on the first slide. */}
        <AnimatePresence>
          <motion.div
            key={slide.id}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >{slide.node}</motion.div>
        </AnimatePresence>
      </div>
    </div>
  </MotionConfig>;
}
