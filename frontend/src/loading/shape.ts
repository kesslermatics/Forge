/**
 * The shape of a page as it last looked: only boxes, never a value. The next visit shows them while the data is on
 * its way, so the placeholder has the same cards in the same places as the page that follows.
 */

/** x and width in thousandths of the page's width, y and height in px, corner radius, kind (0 card, 1 content). */
export type ShapeBox = [x: number, y: number, width: number, height: number, radius: number, kind: 0 | 1];
export interface Shape { width: number; height: number; boxes: ShapeBox[] }

const PREFIX = 'forge.shape.';
const MAX_BOXES = 90;
/** Below the fold nobody sees the placeholder. */
const SCREENS = 1.3;
/** Another window size has another layout. */
const WIDTH_TOLERANCE = 12;

export function readShape(id: string, width: number): Shape | null {
  try {
    const shape = JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null') as Shape | null;
    return shape && Array.isArray(shape.boxes) && shape.boxes.length > 0 && Math.abs(shape.width - width) <= WIDTH_TOLERANCE ? shape : null;
  } catch { return null; }
}

export function writeShape(id: string, shape: Shape): void {
  if (!shape.boxes.length) return;
  try { localStorage.setItem(PREFIX + id, JSON.stringify(shape)); } catch { /* storage unavailable */ }
}

/** Stacked cards for a page that was never open on this device. */
export function stackShape(width: number, heights: number[], gap = 16): Shape {
  let y = 0;
  const boxes = heights.map((height): ShapeBox => { const box: ShapeBox = [0, y, 1000, height, 22, 0]; y += height + gap; return box; });
  return { width, height: Math.max(0, y - gap), boxes };
}

const transparent = (color: string) => color === 'transparent' || /,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color);

/** Walks the visible part of the page: surfaces become cards, texts and pictures become bars. */
export function measureShape(root: HTMLElement): Shape {
  const frame = root.getBoundingClientRect();
  const limit = window.innerHeight * SCREENS;
  const boxes: ShapeBox[] = [];
  const add = (rect: { left: number; top: number; width: number; height: number }, radius: number, kind: 0 | 1) => {
    const y = rect.top - frame.top;
    if (boxes.length >= MAX_BOXES || y > limit || rect.width < 6 || rect.height < 4) return;
    const x = Math.max(0, rect.left - frame.left);
    const width = Math.min(rect.width, frame.width - x);
    if (width < 6) return;
    boxes.push([Math.round(x / frame.width * 1000), Math.round(y), Math.round(width / frame.width * 1000), Math.round(rect.height), Math.round(Math.min(radius, rect.height / 2)), kind]);
  };
  const walk = (element: Element) => {
    if (boxes.length >= MAX_BOXES || element.hasAttribute('data-skeleton')) return;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.opacity === '0' || style.position === 'fixed' || (element.getAttribute('aria-hidden') === 'true' && style.position === 'absolute')) return;
    if (element instanceof SVGElement || element instanceof HTMLImageElement || element instanceof HTMLCanvasElement) {
      // Small signs disappear in the placeholder; a chart or a picture keeps its place.
      if (rect.width >= 40 && rect.height >= 24) add(rect, 10, 1);
      return;
    }
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) { add(rect, 10, 1); return; }
    const radius = parseFloat(style.borderTopLeftRadius) || 0;
    const surface = !transparent(style.backgroundColor) || style.backgroundImage !== 'none' || (parseFloat(style.borderTopWidth) > 0 && !transparent(style.borderTopColor) && radius > 0);
    if (surface) {
      // A button is one piece, whatever is written on it.
      if (element instanceof HTMLButtonElement && rect.height < 64) { add(rect, radius, 1); return; }
      if (rect.width >= 120 && rect.height >= 40) add(rect, radius, 0);
      else { add(rect, radius, 1); return; }
    }
    for (const node of element.childNodes) {
      if (node instanceof Element) { walk(node); continue; }
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // One bar per line of text, as high as its letters.
      for (const line of range.getClientRects()) {
        const height = Math.max(6, line.height * 0.56);
        add({ left: line.left, top: line.top + (line.height - height) / 2, width: line.width, height }, 5, 1);
      }
    }
  };
  for (const child of root.children) walk(child);
  return { width: Math.round(frame.width), height: Math.round(frame.height), boxes };
}
