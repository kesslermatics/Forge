import { useCallback, useEffect, useRef } from 'react';

/**
 * Pan and zoom over the city like a strategy game: drag with one finger, pinch with two, the wheel or a
 * double tap on desktop. The camera lives in a ref and writes the transform directly, so moving the map
 * never re-renders React. A drag that ends on a building does not count as a tap on it.
 */
export interface Camera { x: number; y: number; s: number }

interface Options {
  worldWidth: number;
  worldHeight: number;
  focus: { x: number; y: number };
  initialScale: number;
  maxScale?: number;
  onChange?: (camera: Camera) => void;
}

const TAP_TOLERANCE = 8;
const FRICTION = 0.92;

export function useCamera({ worldWidth, worldHeight, focus, initialScale, maxScale = 1.5, onChange }: Options) {
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera>({ x: 0, y: 0, s: initialScale });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; lastDistance: number | null; velocity: { x: number; y: number }; lastTime: number }>({
    moved: 0, lastDistance: null, velocity: { x: 0, y: 0 }, lastTime: 0,
  });
  const dragged = useRef(false);
  const inertia = useRef(0);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const minScale = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return 0.2;
    return Math.min(box.width / worldWidth, box.height / worldHeight) * 0.95;
  }, [worldHeight, worldWidth]);

  const apply = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect();
    const cam = camera.current;
    if (box) {
      cam.s = Math.min(maxScale, Math.max(minScale(), cam.s));
      // Keep some of the world on screen: the edges may come in up to half the screen, no further.
      const w = worldWidth * cam.s;
      const h = worldHeight * cam.s;
      const slackX = box.width * 0.45;
      const slackY = box.height * 0.45;
      cam.x = w + 2 * slackX < box.width ? (box.width - w) / 2 : Math.min(slackX, Math.max(box.width - w - slackX, cam.x));
      cam.y = h + 2 * slackY < box.height ? (box.height - h) / 2 : Math.min(slackY, Math.max(box.height - h - slackY, cam.y));
    }
    if (world.current) world.current.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.s})`;
    onChangeRef.current?.(cam);
  }, [maxScale, minScale, worldHeight, worldWidth]);

  /** Zoom by ``factor`` around the screen point (px, py) relative to the viewport. */
  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    const cam = camera.current;
    const next = Math.min(maxScale, Math.max(minScale(), cam.s * factor));
    const ratio = next / cam.s;
    cam.x = px - (px - cam.x) * ratio;
    cam.y = py - (py - cam.y) * ratio;
    cam.s = next;
    apply();
  }, [apply, maxScale, minScale]);

  /** Bring a world point to the centre of the screen, optionally at a new scale, with a short glide. */
  const centreOn = useCallback((point: { x: number; y: number }, scale?: number, animate = true) => {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
    window.cancelAnimationFrame(inertia.current);
    const from = { ...camera.current };
    const s = scale ?? from.s;
    const to = { s, x: box.width / 2 - point.x * s, y: box.height / 2 - point.y * s };
    if (!animate) { camera.current = to; apply(); return; }
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / 420);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.current = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease, s: from.s + (to.s - from.s) * ease };
      apply();
      if (t < 1) inertia.current = window.requestAnimationFrame(step);
    };
    inertia.current = window.requestAnimationFrame(step);
  }, [apply]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    centreOn(focus, initialScale, false);

    const local = (event: { clientX: number; clientY: number }) => {
      const box = element.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const onDown = (event: PointerEvent) => {
      window.cancelAnimationFrame(inertia.current);
      pointers.current.set(event.pointerId, local(event));
      if (pointers.current.size === 1) {
        dragged.current = false;
        gesture.current = { moved: 0, lastDistance: null, velocity: { x: 0, y: 0 }, lastTime: performance.now() };
      }
    };
    const onMove = (event: PointerEvent) => {
      const previous = pointers.current.get(event.pointerId);
      if (!previous) return;
      const point = local(event);
      pointers.current.set(event.pointerId, point);
      const cam = camera.current;
      if (pointers.current.size === 1) {
        const dx = point.x - previous.x;
        const dy = point.y - previous.y;
        gesture.current.moved += Math.hypot(dx, dy);
        if (gesture.current.moved > TAP_TOLERANCE) dragged.current = true;
        const now = performance.now();
        const dt = Math.max(1, now - gesture.current.lastTime);
        gesture.current.velocity = { x: dx / dt * 16, y: dy / dt * 16 };
        gesture.current.lastTime = now;
        cam.x += dx;
        cam.y += dy;
        apply();
      } else if (pointers.current.size === 2) {
        dragged.current = true;
        const [a, b] = [...pointers.current.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (gesture.current.lastDistance) zoomAt(distance / gesture.current.lastDistance, mid.x, mid.y);
        gesture.current.lastDistance = distance;
      }
    };
    const onUp = (event: PointerEvent) => {
      if (!pointers.current.has(event.pointerId)) return;
      pointers.current.delete(event.pointerId);
      gesture.current.lastDistance = null;
      if (pointers.current.size === 0 && dragged.current) {
        let { x: vx, y: vy } = gesture.current.velocity;
        if (performance.now() - gesture.current.lastTime > 80) return;
        const glide = () => {
          vx *= FRICTION; vy *= FRICTION;
          camera.current.x += vx; camera.current.y += vy;
          apply();
          if (Math.hypot(vx, vy) > 0.3) inertia.current = window.requestAnimationFrame(glide);
        };
        inertia.current = window.requestAnimationFrame(glide);
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = local(event);
      zoomAt(Math.exp(-event.deltaY * 0.0015), point.x, point.y);
    };
    const onDouble = (event: MouseEvent) => {
      const point = local(event);
      zoomAt(1.6, point.x, point.y);
    };
    // A drag that ends on a building must not open it.
    const onClick = (event: MouseEvent) => {
      if (dragged.current) { event.stopPropagation(); event.preventDefault(); dragged.current = false; }
    };
    const onResize = () => apply();
    element.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('dblclick', onDouble);
    element.addEventListener('click', onClick, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(inertia.current);
      element.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('dblclick', onDouble);
      element.removeEventListener('click', onClick, true);
      window.removeEventListener('resize', onResize);
    };
    // The focus point only matters for the first frame.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { viewport, world, camera, centreOn, zoomAt };
}
