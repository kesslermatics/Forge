import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Flame } from 'lucide-react';
import type { FpPerson } from '../../api/api';
import { fpHaptic, useCountUp } from './live';
import { DIM, FAINT, ME, ME_HOT, RIVAL, RIVAL_HOT, SEAM, TEXT, de, glowHex } from './theme';

const ARENA_SEEN = 'feuerprobe-arena-seen';
type Seen = { me: number; rival: number; leader: 'me' | 'rival' | null };
const readArena = (): Seen | null => { try { return JSON.parse(localStorage.getItem(ARENA_SEEN) ?? 'null') as Seen | null; } catch { return null; } };
const writeArena = (seen: Seen) => { try { localStorage.setItem(ARENA_SEEN, JSON.stringify(seen)); } catch { /* private mode */ } };

/** Stable pseudo-random numbers per spark, so the sparks don't jump on every render. */
const rand = (seed: number) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

/**
 * The arena: the whole top of the page is the duel. Your fire burns in from the left, the rival's
 * steel-blue from the right, and where they press against each other a white-hot seam throws sparks,
 * more the closer it is. On opening both fires slam together and meet where the front stands; a lead
 * change is stamped over the seam; a thrown Zunder flies across it.
 */
export default function Arena({ me, rival, share, leader, header, footer, center, throwKey = 0, clash = true }: {
  me: FpPerson;
  /** Without a rival (lobby) only your fire burns and the other side waits. */
  rival: FpPerson | null;
  /** Your share of the shared heat, 0 to 1. */
  share: number;
  leader: 'me' | 'rival' | null;
  header: ReactNode;
  footer?: ReactNode;
  center?: ReactNode;
  /** Increments when a Zunder was thrown: a spark crosses the seam. */
  throwKey?: number;
  clash?: boolean;
}) {
  const reduce = Boolean(useReducedMotion());
  const p = rival ? Math.max(0.06, Math.min(0.94, share)) : 1;
  const close = rival !== null && Math.abs(share - 0.5) < 0.06;
  const [seen] = useState(readArena);
  const [impact, setImpact] = useState(false);
  const [leadChange, setLeadChange] = useState(false);
  const fired = useRef(false);

  const myTemp = me.standing?.temperature ?? 20;
  const rivalTemp = rival?.standing?.temperature ?? 20;
  const shownMe = useCountUp(myTemp, seen ? seen.me : Math.max(20, myTemp - 60), reduce);
  const shownRival = useCountUp(rivalTemp, seen ? seen.rival : Math.max(20, rivalTemp - 60), reduce);

  // The clash on opening, then a lead change if the front moved past the middle since the last visit.
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const changed = Boolean(rival && seen?.leader && leader && seen.leader !== leader);
    const at = reduce || !clash ? 0 : 820;
    const timers = [
      window.setTimeout(() => { setImpact(true); if (rival && clash) fpHaptic.clash(); }, at),
      window.setTimeout(() => setImpact(false), at + 700),
    ];
    if (changed) timers.push(window.setTimeout(() => { setLeadChange(true); fpHaptic.lead(); }, at + 500));
    writeArena({ me: myTemp, rival: rivalTemp, leader });
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sparks = useMemo(() => Array.from({ length: close ? 22 : 12 }, (_, i) => ({
    y: 8 + rand(i) * 84, dx: (rand(i + 50) - 0.5) * 90, dy: -30 - rand(i + 90) * 70,
    t: 1.1 + rand(i + 130) * 1.4, d: rand(i + 170) * 2.4, size: 2 + rand(i + 210) * 2.5, hot: rand(i + 250) > 0.5,
  })), [close]);

  const width = (value: number) => `${value * 100}%`;
  const start = reduce || !clash ? undefined : { width: '0%' };
  const slam = { duration: 0.85, ease: [0.7, 0, 0.25, 1] as const };

  return <section className="relative -mx-4 -mt-6 overflow-hidden" style={{ minHeight: 'min(72dvh, 600px)', background: '#0e0b09' }} aria-label="Arena">
    {/* Your fire from the left, the rival's steel from the right. */}
    <motion.div aria-hidden="true" className="absolute inset-y-0 left-0" initial={start} animate={{ width: width(p) }} transition={slam}
      style={{ background: 'radial-gradient(120% 70% at 0% 55%, rgba(255,106,16,0.62), rgba(255,92,10,0.2) 55%, transparent 85%), linear-gradient(90deg, rgba(255,110,24,0.26), rgba(255,150,60,0.32) 70%, rgba(255,214,150,0.55))' }} />
    {rival && <motion.div aria-hidden="true" className="absolute inset-y-0 right-0" initial={start} animate={{ width: width(1 - p) }} transition={slam}
      style={{ background: 'radial-gradient(120% 70% at 100% 55%, rgba(62,122,226,0.6), rgba(60,110,210,0.18) 55%, transparent 85%), linear-gradient(270deg, rgba(70,120,220,0.24), rgba(110,159,232,0.3) 70%, rgba(200,222,255,0.5))' }} />}

    {/* The seam: white heat, breathing, throwing sparks. */}
    {rival && <motion.div aria-hidden="true" className="absolute inset-y-0" style={{ width: 0 }} initial={start ? { left: '50%', opacity: 0 } : undefined}
      animate={{ left: width(p), opacity: 1 }} transition={{ left: slam, opacity: { delay: reduce ? 0 : 0.7, duration: 0.2 } }}>
      <span className={`absolute inset-y-0 -translate-x-1/2 ${close ? 'fp-breathe-fast' : 'fp-breathe'}`} style={{ width: 90, background: `radial-gradient(closest-side, ${SEAM}55, transparent)` }} />
      <span className="absolute inset-y-0 -translate-x-1/2" style={{ width: 3, background: SEAM, boxShadow: `0 0 16px 5px ${SEAM}aa, 0 0 42px 10px rgba(255,190,120,0.35)` }} />
      {sparks.map((spark, i) => <span key={i} className="fp-spark absolute rounded-full" style={{
        top: `${spark.y}%`, left: -spark.size / 2, width: spark.size, height: spark.size,
        background: spark.hot ? '#fff3d6' : (i % 2 ? '#ffc070' : '#cfe0ff'), boxShadow: `0 0 6px ${spark.hot ? '#ffd38f' : '#9fc2ff'}`,
        ['--dx' as string]: `${spark.dx}px`, ['--dy' as string]: `${spark.dy}px`, ['--t' as string]: `${spark.t}s`, ['--d' as string]: `${spark.d}s`,
      }} />)}
      {impact && <Impact />}
      {throwKey > 0 && <Thrown key={throwKey} />}
    </motion.div>}
    {leadChange && <div className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex justify-center">
      <span className="fp-badge forge-display rounded-xl px-4 py-1.5 text-[24px]" style={{ color: leader === 'me' ? '#1d0f03' : '#081325', background: leader === 'me' ? ME_HOT : RIVAL_HOT, boxShadow: `0 0 30px ${leader === 'me' ? ME : RIVAL}` }}>Führungswechsel</span>
    </div>}

    {/* Pressed into the page: the arena fades into the page's own dark. */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-40" style={{ background: 'linear-gradient(transparent, #16130f)' }} />
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28" style={{ background: 'linear-gradient(rgba(10,8,6,0.55), transparent)' }} />

    <div className="relative z-10 flex min-h-[inherit] flex-col px-4 pb-8" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 18px)', minHeight: 'min(72dvh, 600px)' }}>
      {header}
      <div className="mt-8 flex items-start justify-between gap-3">
        <Fighter person={me} temp={shownMe} color={ME} hot={ME_HOT} />
        {rival ? <Fighter person={rival} temp={shownRival} color={RIVAL} hot={RIVAL_HOT} align="right" />
          : <div className="flex flex-col items-end text-right">
            <span className="forge-display text-[44px] leading-none" style={{ color: 'rgba(159,194,255,0.35)' }}>?</span>
            <span className="mt-2 text-[12.5px]" style={{ color: FAINT }}>noch kein Gegner</span>
          </div>}
      </div>
      <div className="flex flex-1 flex-col justify-center py-6">{center}</div>
      {rival && <LeaderLine leader={leader} share={share} rival={rival.name} />}
      {footer}
    </div>
  </section>;
}

function Fighter({ person, temp, color, hot, align = 'left' }: { person: FpPerson; temp: number; color: string; hot: string; align?: 'left' | 'right' }) {
  const standing = person.standing;
  const glow = glowHex(standing?.glow);
  return <div className={`min-w-0 max-w-[48%] ${align === 'right' ? 'text-right' : ''}`}>
    <p className="forge-display truncate text-[40px] leading-none" style={{ color: hot, textShadow: `0 0 24px ${color}aa` }}>{person.name}</p>
    <p className="mt-2 leading-none" style={{ color: TEXT }}>
      <span className="forge-number text-[40px]" style={{ textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>{de(temp)}</span>
      <span className="ml-1 text-[15px] font-semibold" style={{ color: DIM }}>°C</span>
    </p>
    <p className={`mt-2 flex items-center gap-1.5 text-[12.5px] leading-snug ${align === 'right' ? 'justify-end' : ''}`} style={{ color: 'rgba(242,236,226,0.75)' }}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: glow, boxShadow: `0 0 8px ${glow}` }} />
      <span>{standing?.glow ?? 'kalt'} · {standing?.rank.name ?? 'Lehrling'}</span>
    </p>
  </div>;
}

function LeaderLine({ leader, share, rival }: { leader: 'me' | 'rival' | null; share: number; rival: string }) {
  const text = leader === 'me' ? 'Du führst' : leader === 'rival' ? `${rival} führt` : 'Gleichstand';
  const color = leader === 'me' ? ME_HOT : leader === 'rival' ? RIVAL_HOT : SEAM;
  return <div className="mx-auto w-fit rounded-2xl px-5 py-2.5 text-center" style={{ background: 'rgba(10,8,6,0.42)', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,247,235,0.08)' }}>
    <p className="forge-display text-[30px] leading-none" style={{ color, textShadow: `0 0 22px ${leader === 'rival' ? RIVAL : ME}99` }}>{text}</p>
    <p className="mt-2 text-[13px]" style={{ color: DIM }}>
      <span className="forge-number" style={{ color: ME_HOT }}>{de(share * 100)} %</span>
      <span style={{ color: FAINT }}> der Glut · </span>
      <span className="forge-number" style={{ color: RIVAL_HOT }}>{de((1 - share) * 100)} %</span>
    </p>
  </div>;
}

/** The moment both fires meet: a white flash and a burst of sparks at the seam. */
function Impact() {
  return <>
    <span aria-hidden="true" className="fp-seam-flash absolute top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: `radial-gradient(closest-side, ${SEAM}, transparent)`, opacity: 0.85 }} />
    {Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      const reach = 50 + rand(i + 300) * 70;
      return <span key={i} className="fp-spark-once absolute top-1/2 h-1.5 w-1.5 rounded-full" style={{
        left: -3, background: i % 3 ? '#ffe2a8' : '#d8e6ff', boxShadow: '0 0 8px #fff3d6',
        ['--dx' as string]: `${Math.cos(angle) * reach}px`, ['--dy' as string]: `${Math.sin(angle) * reach}px`, ['--d' as string]: `${rand(i + 400) * 0.08}s`,
      }} />;
    })}
  </>;
}

/** A thrown Zunder: a burning ember crosses from your side to the rival's. */
function Thrown() {
  return <motion.span aria-hidden="true" className="absolute top-[46%] flex h-6 w-6 -translate-y-1/2 items-center justify-center"
    initial={{ x: -140, y: 30, opacity: 0, rotate: -40, scale: 0.7 }}
    animate={{ x: [-140, -20, 140], y: [30, -40, 10], opacity: [0, 1, 0], rotate: [-40, 20, 120], scale: [0.7, 1.2, 0.8] }}
    transition={{ duration: 1.1, ease: 'easeInOut' }}>
    <Flame size={22} color="#ffe2a8" style={{ filter: 'drop-shadow(0 0 8px #ff9a3c)' }} />
  </motion.span>;
}
