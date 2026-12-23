import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import ActionButton, { DrawnCheck } from '../track/ActionButton';
import { useHeightGlide } from '../track/glide';
import { EMBER, HOT, TEXT } from '../forge/workshop';

export type AiPhase = 'write' | 'work' | 'done';
/** Shorter than this says nothing. */
export const AI_MIN = 3;

/**
 * Tell the AI what to do, in the place where it happens. The words stay where they were written while light runs
 * over them, the button turns into the work, and in the end one line says what came out.
 */
export default function AiPrompt({ label, placeholder, action, working, text, onText, phase, onRun, result, back, error, maxLength = 2000, focus = false, plain = false }: {
  label: string;
  placeholder: string;
  /** The button before and during the work. */
  action: string;
  working: string;
  text: string;
  onText: (text: string) => void;
  phase: AiPhase;
  onRun: () => void;
  /** What came out, in one or two sentences. */
  result?: ReactNode;
  /** The way back from the result (undo, describe it differently). */
  back?: { label: string; onClick: () => void };
  error?: string | null;
  maxLength?: number;
  focus?: boolean;
  /** Without the card around it. */
  plain?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useHeightGlide(card, phase === 'done' ? 'done' : 'write');
  useEffect(() => { if (focus) field.current?.focus({ preventScroll: true }); }, [focus]);
  const run = () => { if (text.trim().length < AI_MIN) { field.current?.focus(); return; } field.current?.blur(); onRun(); };

  return <div ref={card} className={plain ? 'ai-prompt' : 'ai-prompt ai-prompt-card'} data-phase={phase}>
    {phase === 'done' ? <div className="smart-value flex items-start gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}><DrawnCheck size={14} /></span>
      <p className="min-w-0 flex-1 self-center text-[13px] leading-relaxed" style={{ color: TEXT }}>{result}</p>
      {back && <button type="button" onClick={back.onClick} className="tap hit relative -my-1 flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold" style={{ color: HOT, background: 'rgba(255,154,60,0.12)' }}><RotateCcw size={13} />{back.label}</button>}
    </div> : <>
      <div className="flex gap-2.5">
        <Sparkles size={17} className="mt-[5px] shrink-0" style={{ color: EMBER }} />
        {phase === 'work' ? <p className="smart-source smart-sweep ai-words">{text}</p>
          : <textarea ref={field} aria-label={label} value={text} onChange={(event) => onText(event.target.value)} maxLength={maxLength} rows={2} placeholder={placeholder} className="smart-source smart-field ai-words"
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); run(); } }} />}
      </div>
      {error && <p role="alert" className="mt-2 text-[12.5px] leading-snug" style={{ color: '#fca5a5' }}>{error}</p>}
      <div className="mt-3"><ActionButton tone="ember" id={phase} label={phase === 'work' ? working : action} progress={phase === 'work' ? 0 : 1} working={phase === 'work'} disabled={phase === 'write' && text.trim().length < AI_MIN} onClick={run} /></div>
      <p className="sr-only" role="status">{phase === 'work' ? working : ''}</p>
    </>}
  </div>;
}
