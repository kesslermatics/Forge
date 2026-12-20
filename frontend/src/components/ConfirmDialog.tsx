import { useEffect, useLayoutEffect, useRef } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { BackDismiss } from './navigation';
import { exitGhost, playDialogExit } from './exitGhost';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  destructive?: boolean;
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onCancel, busy = false, destructive = false }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => cancelRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); onCancel(); return; }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocus.current?.focus();
    };
  }, [open, busy, onCancel]);


  // Leaving: a copy of the dialog fades and sinks a little while the page is usable again.
  useLayoutEffect(() => {
    if (!open) return;
    const root = dialogRef.current?.parentElement ?? null;
    return () => exitGhost(root, playDialogExit);
  }, [open]);

  if (!open) return null;
  return <div className="fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center" role="presentation">
    <BackDismiss onClose={() => { if (!busy) onCancel(); }} />
    <button type="button" tabIndex={-1} aria-label="Dialog schließen" disabled={busy} onClick={onCancel} className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm" />
    <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="forge-confirm-title" aria-describedby="forge-confirm-description" className="forge-confirm-dialog relative z-10 w-full max-w-sm rounded-[24px] p-5"
      style={{ background: '#1d1916', border: `1px solid ${destructive ? 'rgba(248,113,113,0.22)' : 'rgba(255,154,60,0.22)'}`, boxShadow: '0 24px 60px -16px rgba(0,0,0,0.85)' }}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: destructive ? '#fca5a5' : '#ff9a3c', background: destructive ? 'rgba(248,113,113,0.14)' : 'rgba(255,154,60,0.12)' }}><AlertTriangle size={18} /></div>
        <div className="min-w-0 flex-1">
          <h2 id="forge-confirm-title" className="text-[17px] font-semibold" style={{ color: '#f2ece0' }}>{title}</h2>
          <p id="forge-confirm-description" className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.62)' }}>{description}</p>
        </div>
        <button type="button" onClick={onCancel} disabled={busy} className="tap -mr-1 -mt-1 p-1 disabled:opacity-40 relative hit" aria-label="Abbrechen" style={{ color: 'rgba(242,236,226,0.45)' }}><X size={17} /></button>
      </div>
      <div className="mt-5 flex gap-2">
        <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="tap h-12 flex-1 rounded-2xl text-[14px] font-medium disabled:opacity-50" style={{ color: 'rgba(242,236,226,0.75)', background: 'rgba(255,247,235,0.06)' }}>Abbrechen</button>
        <button type="button" onClick={onConfirm} disabled={busy} className="tap flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold disabled:opacity-50"
          style={destructive ? { color: '#fff1f2', background: 'rgba(220,38,38,0.85)' } : { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' }}>
          {busy ? <><Loader2 size={15} className="animate-spin" />Einen Moment …</> : confirmLabel}
        </button>
      </div>
    </div>
  </div>;
}
