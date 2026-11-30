import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import type { RecapRecord, WeeklyRecap } from './types';
import { CountUp } from './CountUp';
import { WEEKDAYS, fmt, formatMinutes, signed } from './format';

/** The week as seven days that light up one after another, then the moved load counts up. */
export function TrainingSlide({ recap }: { recap: WeeklyRecap }) {
  const { days, planned, volume_kg: volume, previous_volume_kg: previous, minutes, comparison } = recap.training;
  const trained = days.filter((day) => day.session).length;
  return <div className="recap-slide justify-between">
    <div>
      <h2 className="recap-display text-[96px]">{trained} von {planned}</h2>
      <p className="mt-3 text-[22px] font-semibold leading-tight">Trainings geschafft</p>
      <ol className="mt-9 grid grid-cols-7 gap-2" aria-label="Trainingstage">
        {days.map((day, index) => <li key={day.date} className="flex min-w-0 flex-col items-center gap-2">
          <motion.span
            className="flex aspect-square w-full items-center justify-center rounded-full"
            initial={{ scale: 0.7, backgroundColor: 'rgba(255,233,220,0.12)' }}
            animate={day.session
              ? { scale: [0.7, 1.18, 1], backgroundColor: 'rgba(255,185,138,1)' }
              : { scale: 1, backgroundColor: 'rgba(255,233,220,0.12)' }}
            transition={{ delay: 0.5 + index * 0.17, duration: 0.45 }}
            aria-label={`${WEEKDAYS[index]}: ${day.session ?? 'Ruhetag'}`}
          >
            {day.session && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 + index * 0.17 }}>
              <Check size={18} strokeWidth={3} color="#6a130f" />
            </motion.span>}
          </motion.span>
          <span className="text-[12px] font-semibold">{WEEKDAYS[index]}</span>
        </li>)}
      </ol>
      <ul className="mt-6 flex flex-col gap-1.5">
        {days.map((day, index) => day.session && <motion.li
          key={day.date}
          className="flex items-baseline gap-3 text-[16px]"
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.75 + index * 0.17 }}
        >
          <span className="recap-dim w-7 shrink-0 font-semibold">{WEEKDAYS[index]}</span>
          <span className="font-semibold">{day.session}</span>
        </motion.li>)}
      </ul>
    </div>
    <div>
      <p className="recap-display text-[78px]"><CountUp value={volume} delay={1900} duration={1500} /> kg</p>
      <p className="mt-2 text-[19px] font-semibold leading-snug">bewegt{comparison ? '. Das sind' : '.'}</p>
      {comparison && <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 3.1, type: 'spring', stiffness: 260, damping: 18 }}>
        <p className="recap-display recap-accent mt-1 text-[46px]">
          <CountUp value={comparison.count} delay={3100} duration={900} /> {comparison.count === 1 ? comparison.singular : comparison.plural}
        </p>
        <p className="recap-dim mt-1 text-[13px]">je etwa {fmt(comparison.unit_kg)}{'\u00a0'}kg</p>
      </motion.div>}
      <motion.p className="recap-dim mt-4 text-[15px] leading-relaxed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4.2 }}>
        {previous != null && <>{signed(volume - previous)}{'\u00a0'}kg gegenüber der Vorwoche. </>}
        {formatMinutes(minutes)} im Gym.
      </motion.p>
    </div>
  </div>;
}

/** New bests slam onto the slide like stamped metal. */
export function RecordsSlide({ recap }: { recap: { records: RecapRecord[] } }) {
  const records = recap.records;
  return <div className="recap-slide">
    <h2 className="recap-display text-[84px]">{records.length === 1 ? 'Ein neuer Bestwert' : `${records.length} neue Bestwerte`}</h2>
    <div className="mt-8 flex flex-col gap-4">
      {records.map((record, index) => <motion.article
        key={record.exercise}
        className="rounded-[20px] px-5 py-4"
        style={{ border: '2.5px solid var(--recap-fg)', background: 'rgba(255,244,194,0.35)' }}
        initial={{ scale: 1.6, opacity: 0, rotate: index % 2 ? -7 : 7 }}
        animate={{ scale: 1, opacity: 1, rotate: index % 2 ? -1.5 : 1.2 }}
        transition={{ type: 'spring', stiffness: 320, damping: 17, delay: 0.6 + index * 0.55 }}
      >
        <h3 className="text-[17px] font-semibold">{record.exercise}</h3>
        <p className="recap-display mt-1 text-[52px]">{fmt(record.weight_kg, record.weight_kg % 1 ? 1 : 0)} kg × {record.reps}</p>
        <p className="recap-dim mt-1 text-[14px]">
          Geschätztes Maximum {fmt(record.e1rm_kg, 1)} kg, {signed(record.e1rm_kg - record.previous_e1rm_kg, 1)} kg
        </p>
      </motion.article>)}
    </div>
  </div>;
}

const STATUS = {
  under: { color: '#ff9f6e', label: 'unter dem Minimum' },
  working: { color: 'rgba(227,237,243,0.55)', label: 'wirksam' },
  optimal: { color: '#8fe0b5', label: 'optimaler Bereich' },
} as const;

const statusOf = (muscle: WeeklyRecap['muscles'][number]): keyof typeof STATUS =>
  muscle.sets < muscle.mev ? 'under' : muscle.sets >= muscle.mav_low && muscle.sets > 0 ? 'optimal' : 'working';

/**
 * Every muscle group, most-trained first, coloured by where its weekly sets land: under the minimum
 * for growth, working, or in the productive range. The biggest gap is called out below.
 */
export function MusclesSlide({ recap, title = 'Wo deine Sätze hingingen' }: { recap: { muscles: WeeklyRecap['muscles'] }; title?: string }) {
  const muscles = [...recap.muscles].sort((a, b) => b.sets - a.sets || b.mev - a.mev);
  const scale = Math.max(10, ...muscles.map((muscle) => muscle.sets)) * 1.12;
  const below = muscles.filter((muscle) => muscle.sets < muscle.mev).sort((a, b) => (a.sets - a.mev) - (b.sets - b.mev));
  const worst = below[0];
  const revealAt = 0.5 + muscles.length * 0.07 + 0.5;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-[1.08] tracking-tight">{title}</h2>
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium" aria-label="Legende">
      {Object.values(STATUS).map((status) => <li key={status.label} className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: status.color }} />{status.label}
      </li>)}
    </ul>
    <ul className="mt-5 flex flex-col gap-[7px]">
      {muscles.map((muscle, index) => {
        const status = statusOf(muscle);
        return <li key={muscle.muscle} className="grid items-center gap-3" style={{ gridTemplateColumns: '96px 1fr' }}>
          <span className="truncate text-[15px] font-medium" style={{ opacity: muscle.sets ? 1 : 0.65 }}>{muscle.muscle}</span>
          <div className="flex h-[25px] items-center gap-2" aria-label={`${muscle.sets} Sätze, ${STATUS[status].label}`}>
            {muscle.sets > 0 && <motion.span
              className="h-full rounded-r-[5px] rounded-l-[2px]"
              style={{ background: STATUS[status].color }}
              initial={{ width: 0 }}
              animate={{ width: `${(muscle.sets / scale) * 100}%` }}
              transition={{ delay: 0.5 + index * 0.07, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />}
            <motion.span
              className="text-[14px] font-bold tabular-nums"
              style={{ color: status === 'under' ? STATUS.under.color : 'var(--recap-fg)' }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 + index * 0.07 }}
            >{fmt(muscle.sets, muscle.sets % 1 ? 1 : 0)}</motion.span>
          </div>
        </li>;
      })}
    </ul>
    <div className="mt-auto pt-5">
      {worst && <motion.p className="text-[19px] font-semibold leading-snug" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: revealAt }}>
        {worst.sets === 0
          ? <>{worst.muscle}: diese Woche kein einziger Satz, für Muskelaufbau braucht es mindestens {fmt(worst.mev)}. </>
          : <>{worst.muscle}: {fmt(worst.sets, worst.sets % 1 ? 1 : 0)} {worst.sets === 1 ? 'Satz' : 'Sätze'}, für Muskelaufbau braucht es mindestens {fmt(worst.mev)}. </>}
        {below.length > 1 && <span className="recap-dim font-normal">{below.length - 1 === 1 ? 'Eine weitere Gruppe liegt' : `${below.length - 1} weitere Gruppen liegen`} unter dem Minimum.</span>}
      </motion.p>}
    </div>
  </div>;
}
