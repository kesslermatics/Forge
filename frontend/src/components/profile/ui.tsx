import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { DIM, EMBER, EMBER_BORDER, FAINT, TEXT } from '../forge/workshop';

export const LINE = 'rgba(255,247,235,0.07)';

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
