import type { ReactNode } from 'react';
import { ChevronRight, Loader2, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import { DIM, EMBER, EMBER_BORDER, FAINT, TEXT } from '../forge/workshop';
import { FORGE_BUTTON } from '../forgeSession/shared';

export const LINE = 'rgba(255,247,235,0.07)';
export const INPUT = 'h-12 w-full rounded-2xl px-3.5 text-[15px] pointer-coarse:text-[16px] outline-none';
export const INPUT_STYLE = { color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}`, colorScheme: 'dark' } as const;

export type Feedback = { type: 'success' | 'error'; text: string } | null;

/** A group of rows under a small heading. */
export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <section id={id} className="scroll-mt-4 space-y-1.5">
    <h2 className="px-1 text-[12px] font-semibold" style={{ color: EMBER }}>{title}</h2>
    <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>{children}</div>
  </section>;
}

/** One line with its current value; tapping opens where it is changed. */
export function Row({ icon, label, value, detail, onClick, divider = true, danger = false, trailing }: {
  icon: ReactNode; label: string; value?: ReactNode; detail?: ReactNode; onClick?: () => void; divider?: boolean; danger?: boolean; trailing?: ReactNode;
}) {
  const body = <>
    <span className="shrink-0" style={{ color: danger ? '#f87171' : EMBER }}>{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="shrink-0 text-[14.5px]" style={{ color: danger ? '#fca5a5' : TEXT }}>{label}</span>
        {value != null && <span className="min-w-0 truncate text-right text-[14px]" style={{ color: DIM }}>{value}</span>}
      </span>
      {detail && <span className="mt-0.5 block text-[12px] leading-snug" style={{ color: FAINT }}>{detail}</span>}
    </span>
    {trailing ?? (onClick && !danger && <ChevronRight size={16} className="shrink-0" style={{ color: FAINT }} />)}
  </>;
  const style = { borderTop: divider ? `1px solid ${LINE}` : 'none' };
  return onClick
    ? <button type="button" onClick={onClick} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={style}>{body}</button>
    : <div className="flex w-full items-center gap-3 px-4 py-3.5" style={style}>{body}</div>;
}

/** The frame of every edit sheet: title, content, and the save button at the end. */
export function EditSheet({ label, title, intro, onClose, onSave, saving, saveLabel = 'Speichern', feedback, children }: {
  label: string; title: string; intro?: ReactNode; onClose: () => void; onSave?: () => void; saving?: boolean; saveLabel?: string; feedback?: Feedback; children: ReactNode;
}) {
  return <ForgeSheet label={label} onClose={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); onSave?.(); }} className="space-y-4 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="forge-display text-[26px]" style={{ color: TEXT }}>{title}</h2>
          {intro && <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>{intro}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap -mr-1 flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={19} /></button>
      </div>
      {children}
      {feedback && <p role="status" className="rounded-xl px-3.5 py-2.5 text-[12.5px]" style={{ color: feedback.type === 'success' ? '#8fe0b5' : '#fca5a5', background: feedback.type === 'success' ? 'rgba(143,224,181,0.08)' : 'rgba(248,113,113,0.1)' }}>{feedback.text}</p>}
      {onSave && <button type="submit" disabled={saving} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold disabled:opacity-60" style={FORGE_BUTTON}>
        {saving && <Loader2 size={16} className="animate-spin" />}{saveLabel}
      </button>}
    </form>
  </ForgeSheet>;
}

export function Field({ label, unit, hint, children }: { label: string; unit?: string; hint?: string; children: ReactNode }) {
  return <label className="block">
    <span className="text-[12px] font-medium" style={{ color: DIM }}>{label}{unit && <span style={{ color: FAINT }}> · {unit}</span>}</span>
    <span className="mt-1.5 block">{children}</span>
    {hint && <span className="mt-1 block text-[11.5px]" style={{ color: FAINT }}>{hint}</span>}
  </label>;
}
