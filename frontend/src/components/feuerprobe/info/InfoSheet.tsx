import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, X } from 'lucide-react';
import ForgeSheet from '../../ForgeSheet';
import type { FpLine, FpState } from '../../../api/api';
import { DIM, FAINT, LINE, ME, TEXT } from '../theme';
import { CHAPTERS } from './chapters';
import { Steps } from './parts';
import type { Chapter } from './chapters';

const GROUPS: Chapter['group'][] = ['Grundlagen', 'Spielstand', 'Training', 'Ernährung', 'Waage', 'Duell'];

/**
 * "So wird gerechnet": a full-screen sheet with the table of contents and one chapter at a time, swiped
 * through like pages. Opened from a Zunftbuch line it starts in that line's chapter with its numbers.
 */
export default function InfoSheet({ state, chapter: initial, line = null, onClose }: {
  state: FpState | null; chapter?: string | null; line?: FpLine | null; onClose: () => void;
}) {
  const [current, setCurrent] = useState<string | null>(initial ?? null);
  const index = CHAPTERS.findIndex((item) => item.id === current);
  const chapter = index >= 0 ? CHAPTERS[index] : null;
  const start = useRef<{ x: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const go = (id: string | null) => { setCurrent(id); scroller.current?.scrollTo({ top: 0 }); };
  const down = (event: ReactPointerEvent) => { start.current = { x: event.clientX, y: event.clientY }; };
  const up = (event: ReactPointerEvent) => {
    const from = start.current;
    start.current = null;
    if (!from || !chapter || (event.target as HTMLElement).closest('input, button')) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.5) {
      const next = CHAPTERS[index + (dx < 0 ? 1 : -1)];
      if (next) go(next.id);
    }
  };

  return <ForgeSheet label="So wird gerechnet" onClose={onClose} fullscreen>
    <header className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(12px,env(safe-area-inset-top))]" style={{ borderBottom: `1px solid ${LINE}` }}>
      {chapter
        ? <button type="button" onClick={() => go(null)} aria-label="Inhaltsverzeichnis" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: ME }}><ArrowLeft size={19} /></button>
        : <span className="w-10" />}
      <h2 className="forge-display min-w-0 flex-1 truncate text-center text-[22px]" style={{ color: TEXT }}>{chapter ? chapter.title : 'So wird gerechnet'}</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={19} /></button>
    </header>
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-4" onPointerDown={down} onPointerUp={up}>
      {chapter ? <ChapterView key={chapter.id} chapter={chapter} state={state} line={line && line.rule && chapter.id === initial ? line : null} />
        : <Toc onOpen={go} />}
    </div>
    {chapter && <footer className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]" style={{ borderTop: `1px solid ${LINE}` }}>
      <PageButton chapter={CHAPTERS[index - 1]} dir="prev" onGo={go} />
      <span className="forge-number text-[12px]" style={{ color: FAINT }}>{index + 1} / {CHAPTERS.length}</span>
      <PageButton chapter={CHAPTERS[index + 1]} dir="next" onGo={go} />
    </footer>}
  </ForgeSheet>;
}

function PageButton({ chapter, dir, onGo }: { chapter: Chapter | undefined; dir: 'prev' | 'next'; onGo: (id: string) => void }) {
  if (!chapter) return <span className="w-28" />;
  return <button type="button" onClick={() => onGo(chapter.id)} className={`tap flex w-32 items-center gap-1 text-[12.5px] ${dir === 'next' ? 'justify-end text-right' : ''}`} style={{ color: DIM }}>
    {dir === 'prev' && <ChevronLeft size={15} />}<span className="truncate">{chapter.title}</span>{dir === 'next' && <ChevronRight size={15} />}
  </button>;
}

function Toc({ onOpen }: { onOpen: (id: string) => void }) {
  return <div className="space-y-5">
    <p className="text-[13.5px] leading-relaxed" style={{ color: DIM }}>Jeder Wert der Feuerprobe, erklärt wie in der Schule: erst in einem Satz, dann als Formel, dann mit deinen eigenen Zahlen. Bei den meisten kannst du am Regler selbst ausprobieren, was passiert.</p>
    {GROUPS.map((group) => <section key={group}>
      <h3 className="mb-1.5 px-1 text-[12px] font-semibold" style={{ color: ME }}>{group}</h3>
      <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
        {CHAPTERS.filter((item) => item.group === group).map((item, i) => <button key={item.id} type="button" onClick={() => onOpen(item.id)}
          className="tap flex w-full items-center gap-3 px-4 py-3 text-left" style={{ borderTop: i ? `1px solid ${LINE}` : 'none' }}>
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px]" style={{ color: TEXT }}>{item.title}</span>
            <span className="line-clamp-1 block text-[12px]" style={{ color: FAINT }}>{item.sentence}</span>
          </span>
          <ChevronRight size={15} style={{ color: FAINT }} />
        </button>)}
      </div>
    </section>)}
  </div>;
}

function ChapterView({ chapter, state, line }: { chapter: Chapter; state: FpState | null; line: FpLine | null }) {
  const ctx = { state, line };
  const mine = chapter.mine?.(ctx) ?? null;
  const steps = mine ?? chapter.example ?? null;
  const Try = chapter.Try;
  return <article className="space-y-5">
    <Block title="In einem Satz"><p className="text-[15.5px] leading-relaxed" style={{ color: TEXT }}>{chapter.sentence}</p></Block>
    {chapter.formula && <Block title="Die Formel">{chapter.formula()}<p className="mt-1.5 text-[11.5px]" style={{ color: FAINT }}>Tipp auf ein Zeichen: es leuchtet in der Legende auf.</p></Block>}
    {chapter.visual && <Block title={chapter.formula ? 'So sieht es aus' : 'So funktioniert es'}>{chapter.visual(ctx)}</Block>}
    {steps && <Block title={mine ? (line ? `Mit den Zahlen von Zeile #${line.nr}` : 'Mit deinen Zahlen') : 'Beispiel'}>
      <Steps lines={steps} />
    </Block>}
    {Try && <Block title="Probier's aus"><div className="rounded-2xl p-4" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}><Try ctx={ctx} /></div></Block>}
    {chapter.why && <Block title="Warum so?"><p className="text-[14px] leading-relaxed" style={{ color: DIM }}>{chapter.why}</p></Block>}
  </article>;
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section>
    <h3 className="forge-display mb-2 text-[18px]" style={{ color: ME }}>{title}</h3>
    {children}
  </section>;
}
