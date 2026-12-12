import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { haptic, useBackDismiss } from '../navigation';
import Rune, { OTHALA } from './Rune';
import type { RagnarokCeremony } from './types';
import { NIGHT, asset } from './theme';

/**
 * A stage-up in full screen: the rune stamp lands on the trial, the old Schmiede sinks into the embers and the
 * new one rises, sparks fly, the new name is struck in. One tap at the end closes it.
 */
export default function Ceremony({ ceremony, onDone }: { ceremony: RagnarokCeremony; onDone: () => void }) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState(reduce ? 3 : 0);
  useBackDismiss(onDone);
  useEffect(() => {
    if (reduce) { haptic('goal'); return; }
    const timers = [
      window.setTimeout(() => { setPhase(1); haptic('scan'); }, 650),
      window.setTimeout(() => { setPhase(2); haptic('goal'); }, 1500),
      window.setTimeout(() => setPhase(3), 2500),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [reduce]);
  const sparks = useMemo(() => Array.from({ length: 26 }, (_, index) => ({
    x: Math.cos(index * 2.4) * (90 + (index % 5) * 34), y: -120 - (index % 7) * 36, delay: (index % 9) * 0.05, size: 3 + (index % 3) * 2,
  })), []);

  return createPortal(<div role="dialog" aria-modal="true" aria-label={`Aufstieg: ${ceremony.name}`} className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-6 text-center"
    style={{ background: `radial-gradient(70% 55% at 50% 55%, #1c2a45 0%, ${NIGHT.deep} 75%)` }} onClick={() => { if (phase >= 3) onDone(); }}>
    <motion.p initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
      className="text-[12px] font-semibold uppercase tracking-[0.26em]" style={{ color: ceremony.new_title ? NIGHT.gold : NIGHT.moon }}>
      {ceremony.new_title ? 'Ein neuer Titel' : 'Aufstieg'}
    </motion.p>
    {ceremony.task && <motion.div initial={{ opacity: 0 }} animate={{ opacity: phase >= 2 ? 0 : 1 }} className="relative mt-3 text-[15px]" style={{ color: NIGHT.dim }}>
      {ceremony.task}
      <motion.span aria-hidden="true" initial={{ scale: 2.6, opacity: 0, rotate: -18 }} animate={phase >= 1 ? { scale: 1, opacity: 1, rotate: -8 } : undefined}
        transition={{ type: 'spring', stiffness: 420, damping: 16 }}
        className="absolute -right-10 -top-5 flex h-14 w-14 items-center justify-center rounded-full"
        style={{ border: `2px solid ${NIGHT.rune}`, boxShadow: `0 0 22px rgba(255,154,60,0.45)` }}><Rune index={OTHALA} size={30} color={NIGHT.rune} glow={NIGHT.ember} /></motion.span>
    </motion.div>}

    <div className="relative mt-6 h-[min(52dvh,380px)] w-full max-w-[420px]">
      <motion.img src={asset(ceremony.from_image)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain object-bottom"
        initial={{ opacity: 1, scale: 1 }} animate={phase >= 2 ? { opacity: 0, scale: 0.92, filter: 'brightness(2) blur(3px)' } : { opacity: 1 }}
        transition={{ duration: 0.6 }} />
      <motion.img src={asset(ceremony.to_image)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain object-bottom"
        initial={{ opacity: 0, scale: 0.85, y: 24 }} animate={phase >= 2 ? { opacity: 1, scale: 1, y: 0 } : undefined}
        transition={{ type: 'spring', stiffness: 120, damping: 14 }}
        style={{ filter: 'drop-shadow(0 0 40px rgba(255,154,60,0.35)) drop-shadow(0 30px 40px rgba(0,0,0,0.6))' }} />
      {phase >= 2 && !reduce && sparks.map((spark, index) => <motion.span key={index} aria-hidden="true" className="absolute left-1/2 top-[62%] rounded-full"
        initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: spark.x, y: spark.y, opacity: 0 }} transition={{ duration: 1.3, delay: spark.delay, ease: 'easeOut' }}
        style={{ width: spark.size, height: spark.size, background: index % 3 ? NIGHT.ember : NIGHT.gold, boxShadow: `0 0 8px ${NIGHT.ember}` }} />)}
    </div>

    <motion.h1 initial={{ opacity: 0, scale: 1.3 }} animate={phase >= 2 ? { opacity: 1, scale: 1 } : undefined} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      className="forge-display mt-4 text-[48px] leading-none" style={{ color: NIGHT.text, textShadow: `0 0 30px rgba(255,154,60,0.45)` }}>
      {ceremony.name}
    </motion.h1>
    {ceremony.unlocks && ceremony.unlocks.length > 0 && <motion.div initial={{ opacity: 0, y: 6 }} animate={phase >= 3 ? { opacity: 1, y: 0 } : undefined}
      className="mt-4 space-y-1 text-[15px] font-semibold" style={{ color: NIGHT.gold }}>
      {ceremony.unlocks.map((line) => <p key={line}>{line}</p>)}
    </motion.div>}
    <motion.p initial={{ opacity: 0 }} animate={{ opacity: phase >= 3 ? 1 : 0 }} className="mt-3 text-[14px]" style={{ color: NIGHT.dim }}>
      Deine Schmiede ist gewachsen. Antippen zum Weitermachen.
    </motion.p>
  </div>, document.body);
}

/** A gym opens: its house rises out of the shell, sparks fly, the name is struck in. */
export function GymOpening({ name, image, onDone }: { name: string; image: string; onDone: () => void }) {
  const reduce = useReducedMotion();
  useBackDismiss(onDone);
  useEffect(() => { haptic('goal'); }, []);
  const sparks = useMemo(() => Array.from({ length: 20 }, (_, index) => ({
    x: Math.cos(index * 2.1) * (80 + (index % 4) * 30), y: -90 - (index % 6) * 30, delay: 0.5 + (index % 7) * 0.05, size: 3 + (index % 3) * 2,
  })), []);
  return createPortal(<div role="dialog" aria-modal="true" aria-label={`Eröffnung: ${name}`} onClick={onDone}
    className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-6 text-center"
    style={{ background: `radial-gradient(70% 55% at 50% 55%, #1c2a45 0%, ${NIGHT.deep} 75%)` }}>
    <p className="text-[12px] font-semibold uppercase tracking-[0.26em]" style={{ color: NIGHT.gold }}>Eröffnung</p>
    <div className="relative mt-6 h-[min(48dvh,360px)] w-full max-w-[400px]">
      <motion.img src={asset('rohbau')} alt="" className="absolute inset-0 h-full w-full object-contain object-bottom"
        initial={{ opacity: 1 }} animate={{ opacity: 0, scale: 0.94 }} transition={{ duration: reduce ? 0 : 0.6, delay: reduce ? 0 : 0.4 }} />
      <motion.img src={image} alt="" className="absolute inset-0 h-full w-full object-contain object-bottom"
        initial={reduce ? false : { opacity: 0, scale: 0.85, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 120, damping: 14, delay: reduce ? 0 : 0.5 }}
        style={{ filter: 'drop-shadow(0 0 40px rgba(255,154,60,0.35)) drop-shadow(0 30px 40px rgba(0,0,0,0.6))' }} />
      {!reduce && sparks.map((spark, index) => <motion.span key={index} aria-hidden="true" className="absolute left-1/2 top-[62%] rounded-full"
        initial={{ x: 0, y: 0, opacity: 0 }} animate={{ x: spark.x, y: spark.y, opacity: [0, 1, 0] }} transition={{ duration: 1.3, delay: spark.delay, ease: 'easeOut' }}
        style={{ width: spark.size, height: spark.size, background: index % 3 ? NIGHT.ember : NIGHT.gold, boxShadow: `0 0 8px ${NIGHT.ember}` }} />)}
    </div>
    <motion.h1 initial={reduce ? false : { opacity: 0, scale: 1.2 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: reduce ? 0 : 0.9 }}
      className="forge-display mt-4 text-[40px] leading-none" style={{ color: NIGHT.text, textShadow: '0 0 30px rgba(255,154,60,0.45)' }}>{name}</motion.h1>
    <p className="mt-3 text-[14px]" style={{ color: NIGHT.dim }}>Dein Gym hat geöffnet. Antippen zum Weitermachen.</p>
  </div>, document.body);
}
