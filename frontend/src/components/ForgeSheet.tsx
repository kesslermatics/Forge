import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';
import { useBackDismiss } from './navigation';

interface Props {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  closeOnBackdrop?: boolean;
  /** Full height on phones; the children own scrolling (e.g. sticky header and footer). */
  fullscreen?: boolean;
  /** `fuel`: a nutrition sheet, gold instead of ember (buttons, focus, border). */
  tone?: 'fuel';
}

// Open sheets in stacking order: only the top one reacts to Escape and traps focus.
const openSheets: symbol[] = [];

export default function ForgeSheet({ label, onClose, children, closeOnBackdrop = true, fullscreen = false, tone }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  // The phone's back button closes the sheet instead of leaving the page.
  useBackDismiss(onClose);

  useEffect(() => {
    const id = Symbol(label);
    openSheets.push(id);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const focusable = () => [...(panel?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])];
    if (!fullscreen) focusable()[0]?.focus();
    else panel?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== id) return;
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable(); if (!items.length) return;
      const first = items[0]; const last = items.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = openSheets.indexOf(id);
      if (index >= 0) openSheets.splice(index, 1);
      if (!openSheets.length) document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [fullscreen, label]);

  return createPortal(
    <div className="forge-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose(); }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`${tone ?? ''} ${fullscreen
          ? 'forge-sheet-panel flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden outline-none sm:h-[88dvh] sm:rounded-[26px]'
          : 'forge-sheet-panel max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] p-4 pt-2.5 outline-none sm:rounded-[26px]'}`}
        style={{ background: '#1a1714', border: fullscreen ? undefined : `1px solid ${tone === 'fuel' ? 'rgba(239,192,98,0.2)' : 'rgba(255,247,235,0.09)'}`, boxShadow: '0 -20px 60px -20px rgba(0,0,0,0.8)' }}
      >
        {/* The grab line of a sheet on phones. */}
        {!fullscreen && <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-10 rounded-full sm:hidden" style={{ background: 'rgba(255,247,235,0.16)' }} />}
        {children}
      </div>
    </div>,
    document.body,
  );
}
