import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import type { RecapMuscle, RecapRecord, WeeklyRecap } from './types';
import { ZONE_COLORS, partsText, rowFrom } from '../forge/muscles';
import VolumeCurve from '../forge/VolumeCurve';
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

const CURVE_TRACK = 'rgba(227,237,243,0.22)';
const pctText = (share: number) => `${Math.round(share * 100)} %`;

/**
 * Every muscle group on its volume curve, most-trained first: the curve flattens, so the first sets of
 * a group bring the most and beyond about 16 a week hardly anything. Below each group the parts that
 * were trained. The group lowest on its curve is called out against the most saturated one.
 */
export function MusclesSlide({ recap, title = 'Wo deine Sätze hingingen' }: { recap: { muscles: RecapMuscle[] }; title?: string }) {
  const rows = recap.muscles.map(rowFrom).sort((a, b) => b.sets - a.sets);
  const low = rows.filter((row) => row.zone === 'wenig').sort((a, b) => a.sets - b.sets);
  const top = rows[0];
  const worst = low[0];
  const revealAt = 0.5 + rows.length * 0.07 + 0.5;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-[1.08] tracking-tight">{title}</h2>
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium" aria-label="Legende">
      {(Object.keys(ZONE_COLORS) as (keyof typeof ZONE_COLORS)[]).map((zone) => <li key={zone} className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: ZONE_COLORS[zone] }} />{zone}
      </li>)}
    </ul>
    <ul className="mt-4 flex flex-col gap-[6px]">
      {rows.map((row, index) => <motion.li
        key={row.muscle}
        className="grid items-center gap-x-3"
        style={{ gridTemplateColumns: '96px 1fr 36px' }}
        initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + index * 0.07, duration: 0.4 }}
        aria-label={`${row.muscle}: ${fmt(row.sets, row.sets % 1 ? 1 : 0)} Sätze, ${row.zone}${row.parts.length ? `, ${partsText(row.parts)}` : ''}`}
      >
        <span className="truncate text-[15px] font-medium" style={{ opacity: row.sets ? 1 : 0.65 }}>{row.muscle}</span>
        <VolumeCurve sets={row.sets} width={170} height={26} track={CURVE_TRACK} />
        <span className="text-right text-[14px] font-bold tabular-nums" style={{ color: ZONE_COLORS[row.zone] }}>{fmt(row.sets, row.sets % 1 ? 1 : 0)}</span>
        {row.parts.length > 0 && <span className="recap-dim col-start-1 col-end-4 -mt-0.5 truncate text-[11.5px]">{partsText(row.parts)}</span>}
      </motion.li>)}
    </ul>
    <div className="mt-auto pt-4">
      {worst && top && worst !== top && <motion.p className="text-[19px] font-semibold leading-snug" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: revealAt }}>
        {worst.muscle}: {worst.sets === 0 ? 'diese Woche kein Satz' : `${fmt(worst.sets, worst.sets % 1 ? 1 : 0)} ${worst.sets === 1 ? 'Satz' : 'Sätze'}`}.
        {' '}Ein Satz mehr bringt hier {pctText(worst.next_gain)}, bei {top.muscle} nur noch {pctText(top.next_gain)}.
        {low.length > 1 && <span className="recap-dim font-normal"> {low.length - 1 === 1 ? 'Eine weitere Gruppe hat' : `${low.length - 1} weitere Gruppen haben`} kaum Sätze.</span>}
      </motion.p>}
    </div>
  </div>;
}
