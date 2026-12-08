import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Coins, Flame, Gavel } from 'lucide-react';
import Glutfront from './Glutfront';
import { fpHaptic, readSeen, totalOf, useBannerState, useCountUp, writeSeen } from './live';
import type { FpOrigin } from './live';
import { DIM, FAINT, GOLD, ME, ME_HOT, RIVAL, TEXT, de, glowHex, shortDay } from './theme';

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
    body = <span className="block">
      <span className="flex items-center gap-2.5">
        <Temp value={me.temperature} glow={me.glow} />
        <span className="min-w-0 flex-1"><Glutfront share={duel.share} glimmend={me.glimmend > 0} flash={flash} /></span>
        <Temp value={rival?.temperature ?? 20} glow={rival?.glow ?? null} rival />
      </span>
      <span className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
        <span style={{ color: DIM }}>
          {!duel.running ? <>Start mit dem Abstich · {shortDay(duel.started_on)}</>
            : <><span className="forge-number" style={{ color: shownToday > 0 ? ME_HOT : DIM }}>+{de(shownToday)}</span> heute</>}
        </span>
        {notice
          ? <span className="inline-flex min-w-0 items-center gap-1 truncate font-semibold" style={{ color: bilanzReady || stakeAsk ? GOLD : ME_HOT }}>{bilanzReady || stakeAsk ? <Coins size={12} className="shrink-0" /> : <Gavel size={12} className="shrink-0" />}<span className="truncate">{notice}</span></span>
          : <span className="truncate" style={{ color: FAINT }}>{duel.rival.name}</span>}
      </span>
    </span>;
  }

  return <>
    <button ref={ref} type="button" onClick={open} aria-label="Feuerprobe öffnen"
      className="tap forge-anim block w-full rounded-2xl px-3.5 py-3 text-left"
      style={{ background: 'linear-gradient(90deg, rgba(255,154,60,0.07), rgba(255,247,235,0.025) 50%, rgba(111,159,232,0.06))', border: '1px solid rgba(255,154,60,0.14)' }}>
      {body}
    </button>
    {flight && <SparkFlight from={flight.from} to={flight.to} count={flight.count} onDone={() => setFlight(null)} />}
  </>;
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
