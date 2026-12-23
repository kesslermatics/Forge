import { useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import ActionButton from '../track/ActionButton';
import Collapse from '../track/Collapse';
import { DIM, TEXT } from '../forge/workshop';

export type Feedback = { type: 'success' | 'error'; text: string } | null;

/** What a form has to say, right above its button. The words stay while the line folds away. */
export function FormFeedback({ feedback }: { feedback: Feedback }) {
  const [shown, setShown] = useState(feedback);
  if (feedback && feedback !== shown) setShown(feedback);
  return <Collapse open={feedback !== null}>
    {shown && <p role={shown.type === 'error' ? 'alert' : 'status'} className="mb-3 rounded-xl px-3.5 py-2.5 text-[12.5px] leading-snug" style={{ color: shown.type === 'success' ? '#8fe0b5' : '#fca5a5', background: shown.type === 'success' ? 'rgba(143,224,181,0.08)' : 'rgba(248,113,113,0.1)' }}>{shown.text}</p>}
  </Collapse>;
}

/**
 * The one frame of every form: title and close at the top, the fields scrolling in between, the button always in
 * reach at the bottom, above the keyboard too.
 */
export default function FormSheet({ label, title, intro, onClose, onSave, saving = false, saveLabel = 'Speichern', savingLabel = 'Speichert …', saveIcon, disabled = false, feedback = null, tone, children }: {
  label?: string;
  title: string;
  intro?: ReactNode;
  onClose: () => void;
  onSave?: () => void;
  saving?: boolean;
  saveLabel?: string;
  savingLabel?: string;
  saveIcon?: ReactNode;
  disabled?: boolean;
  feedback?: Feedback;
  /** Gold on the food pages. */
  tone?: 'fuel';
  children: ReactNode;
}) {
  return <ForgeSheet label={label ?? title} onClose={onClose} column tone={tone}>
    <form noValidate onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); if (!saving) onSave?.(); }} className="flex min-h-0 flex-col">
      <header className="flex shrink-0 items-start gap-3 px-4 pb-4">
        <div className="min-w-0 flex-1">
          <h2 className="forge-display line-clamp-2 text-[27px]" style={{ color: TEXT }}>{title}</h2>
          {intro && <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>{intro}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap hit relative -mr-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}><X size={18} /></button>
      </header>
      <div data-sheet-scroll className="smart-body min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 pb-5">{children}</div>
      <footer className={`shrink-0 px-4 ${onSave ? 'pt-3' : ''}`}>
        <FormFeedback feedback={feedback} />
        {onSave && <ActionButton type="submit" tone={tone === 'fuel' ? undefined : 'ember'} id={saving ? 'saving' : saveLabel} label={saving ? savingLabel : saveLabel} icon={saving ? undefined : saveIcon} working={saving} disabled={disabled} />}
      </footer>
    </form>
  </ForgeSheet>;
}
