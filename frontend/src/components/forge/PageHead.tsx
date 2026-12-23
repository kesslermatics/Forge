import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { DIM, EMBER, TEXT } from './workshop';

/** Top of a training sub-page: there from the first moment, whatever still has to be loaded below. */
export default function PageHead({ title, sub, onBack, children }: { title: string; /** One line; its place is kept while it is not known. */ sub?: string | null; onBack: () => void; children?: ReactNode }) {
  return <header className="flex items-center gap-3">
    <button type="button" onClick={onBack} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Zurück" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
    <div className="min-w-0 flex-1">
      <h1 className="forge-display truncate text-[34px]" style={{ color: TEXT }}>{title}</h1>
      {sub !== undefined && <p className="h-[18px] text-[12px] leading-[18px] tabular-nums" style={{ color: DIM }}>{sub && <span className="forge-fade-in">{sub}</span>}</p>}
    </div>
    {children}
  </header>;
}
