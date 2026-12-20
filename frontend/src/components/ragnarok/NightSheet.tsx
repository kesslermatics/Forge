import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useBackDismiss } from '../navigation';
import { NIGHT } from './theme';

/** A bottom sheet in night blue: the back gesture and Escape close it, the page behind stays still. */
export default function NightSheet({ label, title, onClose, children }: {
  label: string;
  title?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useBackDismiss(onClose);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, []);

  return createPortal(
    <div className="forge-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" style={{ background: 'rgba(2,5,12,0.62)' }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
        className="forge-sheet-panel relative max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] px-5 pb-8 pt-3 outline-none sm:rounded-[26px]"
        style={{ background: `linear-gradient(180deg, ${NIGHT.raised}, ${NIGHT.base} 40%)`, border: `1px solid ${NIGHT.line}`, color: NIGHT.text,
          boxShadow: '0 -24px 70px -20px rgba(0,0,0,0.9), inset 0 1px 0 rgba(156,195,255,0.08)' }}>
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full sm:hidden" style={{ background: 'rgba(214,226,245,0.18)' }} />
        <div className="mb-1 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">{title}</div>
          <button type="button" onClick={onClose} aria-label="Schließen" className="tap -mr-1 -mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full relative hit"
            style={{ color: NIGHT.dim }}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
