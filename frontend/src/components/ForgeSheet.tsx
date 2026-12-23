import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useBackDismiss } from './navigation';
import { EASE_OUT, SHEET_EASE, exitGhost, isDialogLayout, playSheetExit, reducedMotion } from './exitGhost';
import { growFrom, shrinkInto, type SheetAnchor } from './sheetMorph';

interface Props {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  closeOnBackdrop?: boolean;
  /** Full height on phones; the children own scrolling (e.g. sticky header and footer). */
  fullscreen?: boolean;
  /** `fuel`: a nutrition sheet, gold instead of ember (buttons, focus, border). */
  tone?: 'fuel';
  /**
   * Fixed header and footer around one scrolling part (marked with `data-sheet-scroll`), which the children bring
   * along. The sheet is as tall as they need and stays above the on-screen keyboard.
   */
  column?: boolean;
  /**
   * What the sheet grows out of, asked when it opens, and shrinks back into, asked again when it closes. Without one
   * (or when it is off screen) the sheet slides up from the bottom edge.
   */
  anchor?: () => SheetAnchor | null;
}

// Open sheets in stacking order: only the top one reacts to Escape and traps focus.
const openSheets: symbol[] = [];

/** Dragged further than this share of its height, the sheet closes when let go. */
const DISMISS_SHARE = 0.3;
/** A downward flick faster than this (px per ms) closes it too, however short. */
const DISMISS_VELOCITY = 0.5;
/** How dark the backdrop is behind an open sheet. */
const SHADE = 0.65;
/** Less than this is a browser bar moving, not a keyboard. */
const KEYBOARD_MIN = 120;

export default function ForgeSheet({ label, onClose, children, closeOnBackdrop = true, fullscreen = false, tone, column = false, anchor }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const scrollTop = useRef(0);
  /** Closed by a drag: the sheet has already slid away, so no exit copy is needed. */
  const draggedAway = useRef(false);
  const anchorRef = useRef(anchor);
  useEffect(() => { onCloseRef.current = onClose; anchorRef.current = anchor; }, [onClose, anchor]);
  // The phone's back button closes the sheet instead of leaving the page.
  useBackDismiss(onClose);

  useEffect(() => {
    const id = Symbol(label);
    openSheets.push(id);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const focusable = () => [...(panel?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])];
    // Runs inside the tap that opened the sheet, so a marked text field also brings up the phone's keyboard.
    const wanted = panel?.querySelector<HTMLElement>('[data-autofocus]');
    if (wanted) wanted.focus({ preventScroll: true });
    else if (!fullscreen && !column) focusable()[0]?.focus({ preventScroll: true });
    else panel?.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== id) return;
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable(); if (!items.length) return;
      const first = items[0]; const last = items.at(-1)!;
      // The focused field can disappear with a step of the sheet: the next Tab starts inside again, not on the page.
      if (!panel?.contains(document.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = openSheets.indexOf(id);
      if (index >= 0) openSheets.splice(index, 1);
      if (!openSheets.length) document.body.style.overflow = previousOverflow;
      previous?.focus({ preventScroll: true });
    };
  }, [fullscreen, column, label]);

  // Entering from an anchor: the tapped button itself turns into the sheet.
  // Leaving: however the sheet was closed, a copy goes back there (or slides down) while the page is usable again.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    const showAnchor = panel ? growFrom(panel, anchorRef.current?.() ?? null) : undefined;
    return () => {
      const inner = panel?.querySelector<HTMLElement>('[data-sheet-scroll]');
      const scroll = inner ? { selector: '[data-sheet-scroll]', top: inner.scrollTop } : { selector: '[data-sheet-panel]', top: scrollTop.current };
      showAnchor?.();
      if (!draggedAway.current) exitGhost(root, (ghost) => shrinkInto(ghost, anchorRef.current?.() ?? null) ?? playSheetExit(ghost), scroll);
    };
  }, []);

  // The keyboard covers the bottom of the screen, where the sheet stands: it moves up by as much and gets lower.
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!column || !viewport || !root || !panel) return;
    let lifted = 0;
    const update = () => {
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      const next = covered > KEYBOARD_MIN ? covered : 0;
      const moved = next - lifted;
      lifted = next;
      root.style.paddingBottom = next ? `${next}px` : '';
      if (next) {
        panel.style.setProperty('--sheet-max', `${Math.round(viewport.height) - 12}px`);
        panel.style.setProperty('--sheet-foot', '12px');
      } else {
        panel.style.removeProperty('--sheet-max');
        panel.style.removeProperty('--sheet-foot');
      }
      if (Math.abs(moved) > 24 && !reducedMotion()) panel.animate([{ translate: `0 ${moved}px` }, { translate: '0 0' }], { duration: 260, easing: EASE_OUT });
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => { viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update); };
  }, [column]);

  // Drag down to close (phones). The sheet follows the finger 1:1 and the backdrop fades with it;
  // when let go it closes if it went far or fast enough, otherwise it springs back. Only from the
  // top of its content, so scrolling inside the sheet keeps working.
  useEffect(() => {
    const panel = panelRef.current;
    const shade = rootRef.current;
    if (!panel || !shade || fullscreen || !closeOnBackdrop) return;
    let start: { x: number; y: number } | null = null;
    let dragging = false;
    let offset = 0;
    let samples: { y: number; t: number }[] = [];
    const scrolled = (target: EventTarget | null) => {
      for (let node = target instanceof HTMLElement ? target : null; node && node !== panel; node = node.parentElement) {
        if (node.scrollTop > 0) return true;
      }
      return panel.scrollTop > 0;
    };
    const onStart = (event: TouchEvent) => {
      start = null;
      if (event.touches.length !== 1 || isDialogLayout()) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input[type="range"], [data-sheet-nodrag]') || scrolled(event.target)) return;
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY };
      dragging = false;
      samples = [{ y: touch.clientY, t: performance.now() }];
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      if (!dragging) return;
      dragging = false;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const velocity = first && last && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      if (offset > panel.offsetHeight * DISMISS_SHARE || (velocity > DISMISS_VELOCITY && offset > 0)) {
        draggedAway.current = true;
        panel.style.transition = `transform 0.26s ${EASE_OUT}`;
        panel.style.transform = 'translateY(100%)';
        shade.style.transition = 'background-color 0.26s ease-out';
        shade.style.backgroundColor = 'rgba(0,0,0,0)';
        window.setTimeout(() => onCloseRef.current(), 240);
      } else {
        panel.style.transition = `transform 0.4s ${SHEET_EASE}`;
        panel.style.transform = '';
        shade.style.transition = 'background-color 0.3s ease-out';
        shade.style.backgroundColor = '';
      }
      offset = 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      // A second finger ends the drag where it is.
      if (event.touches.length !== 1) { onEnd(); return; }
      const touch = event.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { start = null; return; } // sideways: not for the sheet
        if (dy < -6) { start = null; return; } // upwards: the content scrolls
        if (dy < 6) return;
        dragging = true;
        panel.style.transition = 'none';
        shade.style.transition = 'none';
      }
      event.preventDefault(); // the sheet moves, not the page
      const now = performance.now();
      samples.push({ y: touch.clientY, t: now });
      samples = samples.filter((sample) => now - sample.t <= 100);
      // Above its resting place it only gives a little, like a rubber band.
      offset = dy >= 0 ? dy : dy * 0.15;
      panel.style.transform = `translateY(${offset}px)`;
      // The backdrop fades as the sheet goes, linked to the same distance.
      shade.style.backgroundColor = `rgba(0,0,0,${(SHADE * (1 - Math.min(1, Math.max(0, offset) / panel.offsetHeight))).toFixed(3)})`;
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: false });
    panel.addEventListener('touchend', onEnd);
    panel.addEventListener('touchcancel', onEnd);
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', onEnd);
    };
  }, [fullscreen, closeOnBackdrop]);

  return createPortal(
    <div ref={rootRef} data-sheet-backdrop className="forge-sheet-shade fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      style={{ backgroundColor: `rgba(0,0,0,${SHADE})` }}
      onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose(); }}>
      <div
        ref={panelRef}
        data-sheet-panel
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onScroll={(event) => { scrollTop.current = event.currentTarget.scrollTop; }}
        className={`${tone ?? ''} ${fullscreen
          ? 'forge-sheet-panel flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden outline-none sm:h-[88dvh] sm:rounded-[26px]'
          : column
            ? 'forge-sheet-panel relative flex max-h-[var(--sheet-max,88dvh)] w-full max-w-lg flex-col overflow-hidden rounded-t-[26px] pt-2.5 outline-none sm:rounded-[26px]'
            : 'forge-sheet-panel max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[26px] p-4 pt-2.5 outline-none sm:rounded-[26px]'}`}
        style={{
          background: '#1a1714',
          border: fullscreen ? undefined : `1px solid ${tone === 'fuel' ? 'rgba(239,192,98,0.2)' : 'rgba(255,247,235,0.09)'}`,
          boxShadow: '0 -20px 60px -20px rgba(0,0,0,0.8)',
          // Above the home indicator on phones without a home button.
          ...(fullscreen ? {} : { paddingBottom: `${column ? 'var(--sheet-foot, ' : ''}calc(1rem + env(safe-area-inset-bottom, 0px))${column ? ')' : ''}` }),
        }}
      >
        {/* The grab line of a sheet on phones: drag it (or the sheet) down to close. */}
        {!fullscreen && <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-10 shrink-0 rounded-full sm:hidden" style={{ background: 'rgba(255,247,235,0.16)' }} />}
        {children}
      </div>
    </div>,
    document.body,
  );
}
