import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { RotateCw } from 'lucide-react';
import { measureShape, readShape, stackShape, writeShape } from './shape';
import type { Shape } from './shape';

/** An answer faster than this shows the page without a placeholder in between. */
const PATIENCE_MS = 120;
const FADE_MS = 200;
/** The shape is noted once the page has come to rest. */
const SETTLE_MS = 900;

const pageWidth = () => Math.min(window.innerWidth, 672) - 32;

/** The remembered boxes. `leaving` fades them out over the finished page. */
export function Skeleton({ shape, leaving = false }: { shape: Shape; leaving?: boolean }) {
  return <div data-skeleton aria-hidden="true" className="page-ghost" data-leaving={leaving || undefined} style={{ height: leaving ? undefined : shape.height }}>
    {shape.boxes.map(([x, y, width, height, radius, kind], index) => <span key={index} className={kind === 0 ? 'page-ghost-card' : 'page-ghost-line'}
      style={{ left: `${x / 10}%`, top: y, width: `${width / 10}%`, height, borderRadius: radius }} />)}
  </div>;
}

interface Props<T> {
  /** Name under which the shape of this page is remembered. */
  id: string;
  data: T | undefined;
  error?: string | null;
  onRetry?: () => void;
  /** Heights of the cards for the very first visit. */
  cards: number[];
  children: (data: T) => ReactNode;
  className?: string;
  /** Show the placeholder without waiting: nothing else is on the screen yet. */
  eager?: boolean;
}

/**
 * The part of a page that needs data. It appears once, complete: until then the shape of the last visit holds every
 * place, then both cross-fade. After that nothing on the page moves by itself.
 */
export default function PageLoad<T>({ id, data, error, onRetry, cards, children, className = '', eager = false }: Props<T>) {
  // Leafing to another day or item: the page before stays, dimmed, until the next one is complete.
  const [held, setHeld] = useState<T | undefined>(data);
  if (data !== undefined && data !== held) setHeld(data);
  const shown = data ?? (error ? undefined : held);
  const loading = shown === undefined && !error;
  const content = useRef<HTMLDivElement>(null);
  const [shape] = useState<Shape>(() => readShape(id, pageWidth()) ?? stackShape(pageWidth(), cards));
  // waiting: nothing shown yet · ghost: the placeholder · leaving: it fades over the page · done
  const [phase, setPhase] = useState<'waiting' | 'ghost' | 'leaving' | 'done'>(loading ? (eager ? 'ghost' : 'waiting') : 'done');
  if (!loading && phase === 'ghost') setPhase('leaving');
  if (!loading && phase === 'waiting') setPhase('done');
  if (loading && (phase === 'done' || phase === 'leaving')) setPhase('waiting');

  useEffect(() => {
    if (phase !== 'waiting' && phase !== 'leaving') return;
    const timer = window.setTimeout(() => setPhase(phase === 'waiting' ? 'ghost' : 'done'), phase === 'waiting' ? PATIENCE_MS : FADE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useLayoutEffect(() => {
    if (phase !== 'leaving') return;
    content.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }, [phase]);

  // Notes the shape for the next visit, when nobody is waiting for anything.
  useEffect(() => {
    if (data === undefined || error) return;
    let idle = 0;
    const timer = window.setTimeout(() => {
      const note = () => { if (content.current && window.scrollY < window.innerHeight) writeShape(id, measureShape(content.current)); };
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(note, { timeout: 2000 });
      else note();
    }, SETTLE_MS);
    return () => { window.clearTimeout(timer); if (idle) window.cancelIdleCallback(idle); };
  }, [id, data, error]);

  return <div className="page-load" aria-busy={data === undefined && !error || undefined} style={loading ? { minHeight: shape.height } : undefined}>
    {shown !== undefined && <div ref={content} data-still data-held={data === undefined || undefined} className={className}>{children(shown)}</div>}
    {error && <div className="forge-fade-in flex flex-col items-center gap-3 rounded-3xl px-5 py-12 text-center" role="alert">
      <p className="max-w-[300px] text-[14px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.72)' }}>{error}</p>
      {onRetry && <button type="button" onClick={onRetry} className="tap flex h-11 items-center gap-2 rounded-full px-5 text-[13.5px] font-semibold" style={{ color: '#ffb35c', background: 'rgba(255,154,60,0.09)', border: '1px solid rgba(255,154,60,0.22)' }}><RotateCw size={15} />Nochmal laden</button>}
    </div>}
    {(phase === 'ghost' || phase === 'leaving') && <Skeleton shape={shape} leaving={phase === 'leaving'} />}
  </div>;
}
