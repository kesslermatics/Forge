import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Coins, Flame, Gavel } from 'lucide-react';
import Glutfront from './Glutfront';
import { fpHaptic, readSeen, totalOf, useBannerState, useCountUp, writeSeen } from './live';
import type { FpOrigin } from './live';
import { DIM, FAINT, GOLD, ME, ME_HOT, RIVAL, RIVAL_HOT, SEAM, TEXT, de, glowHex, shortDay } from './theme';

/**
 * The slim Feuerprobe strip on Home: both temperatures, the front and "+N heute". A tap opens the
 * Feuerprobe page. Funken earned since the strip was last seen arrive visibly: sparks fly in from the
 * card that earned them and the number counts up.
 */
export default function FeuerBanner() {
  const navigate = useNavigate();
  const reduce = Boolean(useReducedMotion());
  const { state, origin, clearOrigin } = useBannerState();
  const ref = useRef<HTMLButtonElement>(null);
  const [flash, setFlash] = useState(false);
  const [flight, setFlight] = useState<{ from: FpOrigin; to: FpOrigin; count: number } | null>(null);
  const [countFrom, setCountFrom] = useState<number | null>(null);
  const lastTotal = useRef<number | null>(null);

  const total = totalOf(state);
  const today = state?.me.standing?.today ?? 0;
  const shownToday = useCountUp(today, countFrom ?? today, reduce);

  // Reacts to a new server state (an external system): compares it with what this device showed last.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!state?.me.standing) return;
    const seen = readSeen();
    // The first time: from what this device last showed (same day), afterwards from the last load.
    const previous = lastTotal.current ?? (seen && seen.day === state.today ? seen.total : total);
    const gained = Math.max(0, total - previous);
    setCountFrom(Math.max(0, today - gained));
    const leader = state.duel?.leader ?? null;
    if (seen && seen.leader && leader && seen.leader !== leader) {
      setFlash(true);
      fpHaptic.lead();
      window.setTimeout(() => setFlash(false), 1300);
    }
    const rect = ref.current?.getBoundingClientRect();
    if (origin && rect && !reduce && gained > 0) {
      setFlight({ from: origin, to: { x: rect.left + rect.width * 0.3, y: rect.top + rect.height / 2 }, count: Math.min(10, Math.max(3, Math.round(gained / 5))) });
    }
    clearOrigin();
    lastTotal.current = total;
    writeSeen({ total, leader, day: state.today });
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!state) return <div className="forge-skeleton h-[62px] rounded-2xl" aria-hidden="true" />;

  const duel = state.duel;
  const me = state.me.standing;
  const open = () => { fpHaptic.tap(); navigate('/feuerprobe'); };
  const courtReady = state.courts_unseen > 0;
  // What is waiting for you, most important first: the Monatsbilanz, a stake to agree on, a verdict.
  const bilanzReady = Boolean(duel?.months?.[0] && !duel.months[0].seen);
  const stakeAsk = duel?.month?.prompt === 'antworten' ? `${duel.rival.name} schlägt einen Einsatz vor`
    : duel?.month?.prompt === 'festlegen' ? `Einsatz für ${duel.month.label.split(' ')[0]}?` : null;
  const notice = bilanzReady ? `Monatsbilanz ${duel?.months?.[0]?.label.split(' ')[0]} liegt bereit` : stakeAsk ?? (courtReady ? 'Urteil liegt bereit' : null);

  let body: React.ReactNode;
  if (!state.member && !duel) {
    body = <span className="flex items-center gap-3">
      <Flame size={18} style={{ color: ME }} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold" style={{ color: TEXT }}>Feuerprobe</span>
        <span className="block text-[11.5px]" style={{ color: DIM }}>{state.invite ? 'Dein Fehdehandschuh liegt aus' : 'Fehdehandschuh werfen und gegeneinander antreten'}</span>
      </span>
      <ChevronRight size={16} style={{ color: FAINT }} />
    </span>;
  } else if (!duel || !me) {
    body = <span className="flex items-center gap-3">
      <Temp value={me?.temperature ?? 20} glow={me?.glow ?? null} />
      <span className="min-w-0 flex-1">
        <span className="block h-2.5"><Glutfront share={1} rival={false} /></span>
        <span className="mt-1.5 block text-[11.5px]" style={{ color: DIM }}>{state.invite ? 'Fehdehandschuh liegt aus' : 'Fehdehandschuh werfen'}</span>
      </span>
      <ChevronRight size={16} style={{ color: FAINT }} />
    </span>;
  } else {
    const rival = duel.rival.standing;
    body = <span className="relative block">
      <span className="flex items-end justify-between gap-3">
        <Side name={state.me.name} value={me.temperature} glow={me.glow} color={ME_HOT} />
        <Side name={duel.rival.name} value={rival?.temperature ?? 20} glow={rival?.glow ?? null} color={RIVAL_HOT} right />
      </span>
      <span className="mt-2 flex items-center justify-between gap-2 text-[11.5px]">
        <span style={{ color: 'rgba(242,236,226,0.75)' }}>
          {!duel.running ? <>Start mit dem Abstich · {shortDay(duel.started_on)}</>
            : <><span className="forge-number" style={{ color: shownToday > 0 ? ME_HOT : DIM }}>+{de(shownToday)}</span> heute · {duel.leader === 'me' ? 'du führst' : duel.leader === 'rival' ? `${duel.rival.name} führt` : 'Gleichstand'}</>}
        </span>
        {notice && <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-full px-2 py-0.5 font-semibold" style={{ color: bilanzReady || stakeAsk ? GOLD : ME_HOT, background: 'rgba(10,8,6,0.45)' }}>{bilanzReady || stakeAsk ? <Coins size={12} className="shrink-0" /> : <Gavel size={12} className="shrink-0" />}<span className="truncate">{notice}</span></span>}
      </span>
    </span>;
  }

  // With a duel the strip is a small arena: both fires pressed together, the seam between them.
  const front = duel && me ? Math.max(0.08, Math.min(0.92, duel.running ? duel.share : 0.5)) : null;
  return <>
    <button ref={ref} type="button" onClick={open} aria-label="Feuerprobe öffnen"
      className="tap forge-anim relative block w-full overflow-hidden rounded-2xl px-4 py-3.5 text-left"
      style={{ background: front === null ? 'linear-gradient(90deg, rgba(255,154,60,0.07), rgba(255,247,235,0.025) 50%, rgba(111,159,232,0.06))' : '#0e0b09', border: '1px solid rgba(255,154,60,0.18)' }}>
      {front !== null && <>
        <span aria-hidden="true" className="absolute inset-y-0 left-0" style={{ width: `${front * 100}%`, background: 'linear-gradient(90deg, rgba(255,106,16,0.42), rgba(255,150,60,0.24) 75%, rgba(255,214,150,0.45))', transition: 'width 1.1s cubic-bezier(0.22,1,0.36,1)' }} />
        <span aria-hidden="true" className="absolute inset-y-0 right-0" style={{ width: `${(1 - front) * 100}%`, background: 'linear-gradient(270deg, rgba(62,122,226,0.42), rgba(110,159,232,0.22) 75%, rgba(200,222,255,0.42))', transition: 'width 1.1s cubic-bezier(0.22,1,0.36,1)' }} />
        <span aria-hidden="true" className={`absolute inset-y-0 w-[2px] -translate-x-1/2 ${flash ? 'fp-seam-flash' : ''}`} style={{ left: `${front * 100}%`, background: SEAM, boxShadow: `0 0 12px 3px ${SEAM}99`, transition: 'left 1.1s cubic-bezier(0.22,1,0.36,1)' }} />
        <span aria-hidden="true" className="fp-breathe absolute inset-y-0 w-10 -translate-x-1/2" style={{ left: `${front * 100}%`, background: `radial-gradient(closest-side, ${SEAM}44, transparent)` }} />
      </>}
      {body}
    </button>
    {flight && <SparkFlight from={flight.from} to={flight.to} count={flight.count} onDone={() => setFlight(null)} />}
  </>;
}

function Side({ name, value, glow, color, right = false }: { name: string; value: number; glow: string | null; color: string; right?: boolean }) {
  const dot = glowHex(glow);
  return <span className={`min-w-0 ${right ? 'text-right' : ''}`}>
    <span className="forge-display block truncate text-[19px] leading-none" style={{ color, textShadow: '0 1px 10px rgba(0,0,0,0.5)' }}>{name}</span>
    <span className={`mt-1 flex items-center gap-1.5 ${right ? 'justify-end' : ''}`}>
      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: dot, boxShadow: `0 0 6px ${dot}` }} />
      <span className="forge-number text-[17px] leading-none" style={{ color: TEXT }}>{de(value)}<span className="ml-0.5 text-[10.5px] font-medium" style={{ color: DIM }}>°C</span></span>
    </span>
  </span>;
}

function Temp({ value, glow, rival = false }: { value: number; glow: string | null; rival?: boolean }) {
  const color = glowHex(glow);
  return <span className="flex shrink-0 items-center gap-1.5">
    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}`, outline: `1.5px solid ${rival ? RIVAL : ME}`, outlineOffset: 1.5 }} />
    <span className="forge-number text-[14px]" style={{ color: TEXT }}>{de(value)}<span className="ml-0.5 text-[10.5px] font-medium" style={{ color: DIM }}>°C</span></span>
  </span>;
}

/** A few sparks fly from where Funken were earned into the banner. */
function SparkFlight({ from, to, count, onDone }: { from: FpOrigin; to: FpOrigin; count: number; onDone: () => void }) {
  useEffect(() => { const timer = window.setTimeout(onDone, 1500); return () => window.clearTimeout(timer); }, [onDone]);
  return createPortal(<div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60]">
    {Array.from({ length: count }, (_, index) => {
      const spread = (index - count / 2) * 9;
      return <motion.span key={index} className="absolute h-1.5 w-1.5 rounded-full"
        style={{ left: 0, top: 0, background: ME_HOT, boxShadow: `0 0 8px ${ME}, 0 0 3px #fff` }}
        initial={{ x: from.x + spread * 0.4, y: from.y, opacity: 0, scale: 0.6 }}
        animate={{ x: [from.x + spread * 0.4, (from.x + to.x) / 2 + spread, to.x], y: [from.y, Math.min(from.y, to.y) - 60 - Math.abs(spread), to.y], opacity: [0, 1, 0.2], scale: [0.6, 1.2, 0.5] }}
        transition={{ duration: 0.95, delay: index * 0.05, ease: 'easeInOut' }} />;
    })}
  </div>, document.body);
}
