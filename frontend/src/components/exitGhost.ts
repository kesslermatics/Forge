/**
 * Exit animations for overlays whose parent simply stops rendering them (sheets, dialogs).
 *
 * Right before the overlay leaves the DOM a visual copy takes its place, slides or fades out and
 * removes itself. The copy is inert and lets every tap through, so the page underneath can be used
 * at once. Call it from a layout-effect cleanup with the overlay's root element captured while it
 * was mounted.
 */

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Wide screens show sheets as centred dialogs, phones as sheets from the bottom edge. */
export const isDialogLayout = () => window.matchMedia('(min-width: 640px)').matches;

/** Strong ease-out: moves at once, settles softly. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** The iOS sheet curve: very steep start, gentle landing. */
export const SHEET_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

export function exitGhost(root: HTMLElement | null, play: (ghost: HTMLElement) => (Animation | undefined)[], scroll?: { selector: string; top: number }) {
  if (!root || reducedMotion()) return;
  const ghost = root.cloneNode(true) as HTMLElement;
  // After the commit: if the overlay is still on screen this was no real close (React's strict mode
  // runs effects twice in development), so nothing is shown.
  queueMicrotask(() => {
    if (root.isConnected) return;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.style.pointerEvents = 'none';
    ghost.classList.add('forge-exit-ghost');
    document.body.appendChild(ghost);
    if (scroll?.top) {
      const scroller = ghost.querySelector<HTMLElement>(scroll.selector);
      if (scroller) scroller.scrollTop = scroll.top;
    }
    const animations = play(ghost).filter((animation): animation is Animation => Boolean(animation));
    const remove = () => ghost.remove();
    Promise.all(animations.map((animation) => animation.finished)).then(remove, remove);
    window.setTimeout(remove, 800);
  });
}

/** A sheet: slides back down on phones, fades on wide screens; the backdrop fades with it. */
export const playSheetExit = (ghost: HTMLElement) => {
  const dialog = isDialogLayout();
  const panel = ghost.querySelector<HTMLElement>('[data-sheet-panel]');
  return [
    // The ghost itself is the backdrop: its colour fades, the panel keeps full opacity on phones.
    ghost.animate([{ backgroundColor: getComputedStyle(ghost).backgroundColor }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: dialog ? 160 : 280, easing: 'ease-out', fill: 'forwards' }),
    panel?.animate(dialog
      ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(0.98)' }]
      : [{ transform: 'translateY(0)' }, { transform: 'translateY(100%)' }],
    { duration: dialog ? 160 : 280, easing: dialog ? EASE_OUT : SHEET_EASE, fill: 'forwards' }),
  ];
};

/** A dialog: the card sinks a little and fades, the backdrop fades. Shorter than its entrance. */
export const playDialogExit = (ghost: HTMLElement) => {
  const card = ghost.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  return [
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' }),
    card?.animate([{ transform: 'none' }, { transform: 'translateY(8px) scale(0.98)' }], { duration: 180, easing: EASE_OUT, fill: 'forwards' }),
  ];
};
