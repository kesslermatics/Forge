import { EASE_OUT, SHEET_EASE, reducedMotion } from './exitGhost';

/**
 * A sheet that comes out of the thing that was tapped, and goes back into it.
 *
 * The sheet keeps its size and is only moved and clipped: at first just a piece as large as the button shows, exactly
 * where the button is. While that piece opens up to the full sheet, the button's face fades and the content comes in.
 */

export interface SheetAnchor {
  element: HTMLElement;
  /** `button`: its face turns into the sheet and back. `place`: only a goal, the sheet melts into it when it closes. */
  kind: 'button' | 'place';
}

const GROW_MS = 440;
const SHRINK_MS = 320;

function rectOf(anchor: SheetAnchor | null): DOMRect | null {
  if (!anchor?.element.isConnected || reducedMotion()) return null;
  const rect = anchor.element.getBoundingClientRect();
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight ? rect : null;
}

/** The sheet, cut down to the anchor's rectangle. */
function pieceAt(panel: DOMRect, at: DOMRect, round: number) {
  const width = Math.min(at.width, panel.width);
  const height = Math.min(at.height, panel.height);
  const left = Math.min(Math.max(at.left - panel.left, 0), panel.width - width);
  return {
    left,
    frame: {
      transform: `translate(${at.left - panel.left - left}px, ${at.top - panel.top}px)`,
      clipPath: `inset(0px ${panel.width - left - width}px ${panel.height - height}px ${left}px round ${round}px)`,
    },
  };
}
// A little outside the panel, so its shadow and border are complete before the clip goes.
const WHOLE = { transform: 'translate(0px, 0px)', clipPath: 'inset(-40px -40px -40px -40px round 26px)' };

/** The corners of the piece: 16px, or those of a round button. */
const roundOf = (anchor: SheetAnchor, at: DOMRect) => anchor.kind === 'button' && at.height <= 40 ? at.height / 2 : 16;

/** A copy of the button's face that sits on the piece while it is small. */
function faceOf(anchor: SheetAnchor, rect: DOMRect, left: number): HTMLElement {
  const face = anchor.element.cloneNode(true) as HTMLElement;
  face.removeAttribute('data-basket-target');
  face.querySelectorAll('[data-basket-target]').forEach((node) => node.removeAttribute('data-basket-target'));
  face.setAttribute('aria-hidden', 'true');
  face.inert = true;
  face.classList.add('forge-exit-ghost');
  Object.assign(face.style, { position: 'absolute', top: '0px', left: `${left}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: '0', opacity: '0', pointerEvents: 'none', transition: 'none' });
  return face;
}

const contentOf = (panel: HTMLElement) => [...panel.children].filter((node): node is HTMLElement => node instanceof HTMLElement);

/** Opens the panel out of the anchor. Returns how to end that and show the anchor again; undefined if the sheet enters the usual way. */
export function growFrom(panel: HTMLElement, anchor: SheetAnchor | null): (() => void) | undefined {
  const at = rectOf(anchor);
  if (!anchor || !at) return undefined;
  panel.style.animation = 'none';
  const { left, frame } = pieceAt(panel.getBoundingClientRect(), at, roundOf(anchor, at));
  const animations = [
    panel.animate([frame, WHOLE], { duration: GROW_MS, easing: SHEET_EASE }),
    ...contentOf(panel).map((node) => node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 90, easing: 'ease-out', fill: 'backwards' })),
  ];
  const stop = () => animations.forEach((animation) => animation.cancel());
  if (anchor.kind !== 'button') return stop;
  const face = faceOf(anchor, at, left);
  panel.appendChild(face);
  const fade = face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-out' });
  const drop = () => face.remove();
  fade.finished.then(drop, drop);
  // The button has become the sheet, so it is not in its place while the sheet is open.
  const away = anchor.element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
  return () => { stop(); drop(); away.cancel(); };
}

/** The way back for the copy of a closing sheet; null if it has nowhere to go. */
export function shrinkInto(ghost: HTMLElement, anchor: SheetAnchor | null): Animation[] | null {
  const panel = ghost.querySelector<HTMLElement>('[data-sheet-panel]');
  const at = rectOf(anchor);
  if (!anchor || !panel || !at) return null;
  const { left, frame } = pieceAt(panel.getBoundingClientRect(), at, roundOf(anchor, at));
  const animations = [
    ghost.animate([{ backgroundColor: getComputedStyle(ghost).backgroundColor }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: SHRINK_MS - 40, easing: 'ease-out', fill: 'forwards' }),
    panel.animate([WHOLE, frame], { duration: SHRINK_MS, easing: SHEET_EASE, fill: 'forwards' }),
    ...contentOf(panel).map((node) => node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: EASE_OUT, fill: 'forwards' })),
  ];
  if (anchor.kind === 'button') {
    const face = faceOf(anchor, at, left);
    panel.appendChild(face);
    animations.push(
      face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 60, easing: 'ease-out', fill: 'both' }),
      anchor.element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: SHRINK_MS }),
    );
  } else {
    animations.push(panel.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: SHRINK_MS, easing: 'linear', fill: 'forwards' }));
  }
  return animations;
}
