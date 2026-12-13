import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import type { ResidentType } from './types';
import { asset } from './theme';

/**
 * The people of a neighbourhood: they walk across its square, stop and look around, and now and then two of them
 * meet and talk. Every figure has a standing and a walking picture; walking bobs and sways in step, standing
 * breathes. The movement is a CSS transition between points, so React only renders when a figure picks a new aim.
 */
const VARIANTS = 3;
const SPEED = 26;              // world px per second
const HEIGHT = 78;             // figure height in world px

interface Walker {
  id: number;
  type: ResidentType;
  variant: number;
  x: number;
  y: number;
  moving: number;              // seconds of the current walk (0 = standing)
  facing: 1 | -1;
  talking: boolean;
  inside: boolean;
}

/** A random point on the open square of a plate (its front half and middle), relative to the plate's centre. */
function spot(random: () => number, half: { w: number; h: number }): { x: number; y: number } {
  for (let i = 0; i < 20; i += 1) {
    const x = (random() * 2 - 1) * half.w * 0.78;
    const y = (random() * 1.6 - 0.45) * half.h * 0.8;
    if (Math.abs(x) / (half.w * 0.8) + Math.abs(y) / (half.h * 0.8) <= 1) return { x, y };
  }
  return { x: 0, y: half.h * 0.2 };
}

function seeded(seed: number) {
  let value = seed % 2147483647 || 1;
  return () => { value = (value * 16807) % 2147483647; return (value - 1) / 2147483646; };
}

export default function Residents({ district, mix, centre, half, count, doors = [] }: {
  district: string;
  mix: Partial<Record<ResidentType, number>>;
  centre: { x: number; y: number };
  half: { w: number; h: number };
  count: number;
  /** Doors of open gyms with guests (relative to the plate's centre): now and then someone goes in. */
  doors?: { x: number; y: number }[];
}) {
  const reduce = useReducedMotion();
  const random = useMemo(() => seeded([...district].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7)), [district]);
  const [walkers, setWalkers] = useState<Walker[]>(() => {
    const types = Object.entries(mix) as [ResidentType, number][];
    return Array.from({ length: count }, (_, index) => {
      let pick = random();
      const type = types.find(([, share]) => (pick -= share) <= 0)?.[0] ?? types[0][0];
      const start = spot(random, half);
      return { id: index, type, variant: 1 + Math.floor(random() * VARIANTS), x: start.x, y: start.y, moving: 0, facing: random() < 0.5 ? 1 : -1, talking: false, inside: false };
    });
  });
  const timers = useRef<number[]>([]);
  const current = useRef(walkers);
  const doorsRef = useRef(doors);
  useEffect(() => { doorsRef.current = doors; }, [doors]);
  useEffect(() => { current.current = walkers; }, [walkers]);

  useEffect(() => {
    if (reduce) return undefined;
    const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
    const update = (id: number, change: Partial<Walker>) => setWalkers((all) => all.map((w) => (w.id === id ? { ...w, ...change } : w)));
    const walkTo = (id: number, aim: { x: number; y: number }, then: () => void) => {
      const w = current.current.find((item) => item.id === id);
      if (!w) return;
      const seconds = Math.max(1.2, Math.hypot(aim.x - w.x, aim.y - w.y) / SPEED);
      update(id, { x: aim.x, y: aim.y, moving: seconds, facing: aim.x >= w.x ? 1 : -1, talking: false });
      later(() => { update(id, { moving: 0 }); then(); }, seconds * 1000);
    };
    const wander = (id: number) => {
      later(() => {
        const w = current.current.find((item) => item.id === id);
        if (w?.talking) { wander(id); return; }
        // A guest: walk to a gym's door, go in for a while, come out again.
        if (doorsRef.current.length && random() < 0.28) {
          const door = doorsRef.current[Math.floor(random() * doorsRef.current.length)];
          walkTo(id, door, () => {
            update(id, { inside: true });
            later(() => { update(id, { inside: false }); wander(id); }, 7000 + random() * 9000);
          });
          return;
        }
        walkTo(id, spot(random, half), () => wander(id));
      }, 1500 + random() * 5000);
    };
    const meet = () => {
      // Two people meet in the middle between them, face each other and talk for a moment.
      later(() => {
        const all = current.current;
        if (all.length >= 2) {
          const a = all[Math.floor(random() * all.length)];
          const others = all.filter((w) => w.id !== a.id);
          const b = others[Math.floor(random() * others.length)];
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          let arrived = 0;
          const talk = () => {
            arrived += 1;
            if (arrived < 2) return;
            update(a.id, { talking: true, facing: 1 });
            update(b.id, { talking: true, facing: -1 });
            later(() => { update(a.id, { talking: false }); update(b.id, { talking: false }); }, 7000);
          };
          walkTo(a.id, { x: mid.x - 22, y: mid.y }, talk);
          walkTo(b.id, { x: mid.x + 22, y: mid.y }, talk);
        }
        meet();
      }, 14000 + random() * 12000);
    };
    current.current.forEach((w) => wander(w.id));
    meet();
    const pending = timers.current;
    return () => { pending.forEach((timer) => window.clearTimeout(timer)); };
    // The loops are set up once; they read the walkers through the ref.
  }, [reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  return <>
    {walkers.map((w) => {
      const pose = w.moving ? 'geht' : 'steht';
      return <div key={w.id} aria-hidden="true" className="pointer-events-none absolute left-0 top-0"
        style={{
          transform: `translate3d(${centre.x + w.x}px, ${centre.y + w.y - HEIGHT}px, 0)`,
          transition: w.moving ? `transform ${w.moving}s linear, opacity 0.6s` : 'opacity 0.6s',
          zIndex: Math.round(centre.y + w.y), width: 1, height: HEIGHT, opacity: w.inside ? 0 : 1,
        }}>
        <span className="absolute left-[-15px] top-[calc(100%-6px)] h-[10px] w-[30px] rounded-[50%]" style={{ background: 'rgba(0,0,0,0.45)', filter: 'blur(2px)' }} />
        <span className="absolute bottom-0 left-0 block" style={{ transform: `translateX(-50%) scaleX(${w.facing})` }}>
          <img src={asset(`bewohner-${w.type}-${w.variant}-${pose}`)} alt="" draggable={false}
            className={`block h-[78px] w-auto max-w-none origin-bottom ${w.moving ? 'rg-walk' : 'rg-idle'}`} />
        </span>
        {w.talking && <span className="rg-chat absolute bottom-[86px] left-1/2 -translate-x-1/2 rounded-full px-2 text-[15px] leading-[22px]"
          style={{ background: 'rgba(232,238,249,0.92)', color: '#0a1120' }}>…</span>}
      </div>;
    })}
  </>;
}
