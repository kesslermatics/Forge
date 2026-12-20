import { motion } from 'motion/react';
import type { WeeklyRecap } from './types';
import { CountUp } from './CountUp';
import { WEEKDAYS, dayMonth, fmt, signed } from './format';

/** A day counts as on target within ±10 % of the calorie goal. */
const ON_TARGET = 0.1;

export function NutritionSlide({ recap }: { recap: WeeklyRecap }) {
  const { days, target_kcal: target, avg_kcal: average, protein_g: protein, protein_per_kg: perKg } = recap.nutrition;
  const top = Math.max(target * 1.3, ...days.map((day) => day ?? 0));
  const onTarget = days.filter((day) => day != null && Math.abs(day - target) <= target * ON_TARGET).length;
  const tracked = days.filter((day) => day != null).length;
  return <div className="recap-slide">
    <p className="recap-display text-[104px]"><CountUp value={average} delay={300} /></p>
    <p className="mt-2 text-[19px] font-semibold">kcal am Tag im Schnitt, dein Ziel waren {fmt(target)}</p>

    <div className="relative mt-10 min-h-[200px] flex-1" aria-label={`An ${onTarget} von ${tracked} Tagen im Ziel`}>
      <span className="absolute left-0 right-0 border-t-2 border-dashed" style={{ bottom: `${(target / top) * 100}%`, borderColor: 'rgba(31,22,11,0.45)' }} />
      <div className="absolute inset-0 grid grid-cols-7 items-end gap-2.5">
        {days.map((day, index) => {
          const over = day != null && day > target * (1 + ON_TARGET);
          return <div key={WEEKDAYS[index]} className="flex h-full flex-col items-center justify-end">
            {day == null
              ? <span className="w-full rounded-lg border-2 border-dashed" style={{ height: '18%', borderColor: 'rgba(31,22,11,0.35)' }} title="Nicht vollständig getrackt" />
              : <motion.span
                className="w-full rounded-t-lg rounded-b-sm"
                // The bar has its final height from the start and is uncovered from below: no layout work per frame.
                style={{ height: `${(day / top) * 100}%`, background: over ? 'var(--recap-accent)' : 'var(--recap-fg)' }}
                initial={{ clipPath: 'inset(100% 0 0 0)' }}
                animate={{ clipPath: 'inset(0% 0 0 0)' }}
                transition={{ delay: 1 + index * 0.1, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />}
          </div>;
        })}
      </div>
    </div>
    <div className="mt-2 grid grid-cols-7 gap-2.5 text-center text-[12px] font-semibold">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>

    <motion.p className="mt-6 text-[19px] leading-snug" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2 }}>
      An <strong>{onTarget} von {tracked}</strong> getrackten Tagen im Ziel. {fmt(protein)}{'\u00a0'}g Protein am Tag, das sind {fmt(perKg, 1)}{'\u00a0'}g pro Kilo.
    </motion.p>

  </div>;
}

/** The trend line draws itself through the dimmed daily weigh-ins. */
export function WeightSlide({ recap }: { recap: WeeklyRecap }) {
  const { points, rate_kg_per_week: rate, planned_rate_kg_per_week: planned, goal, projection } = recap.weight;
  const values = points.flatMap((point) => [point.trend_kg, ...(point.kg != null ? [point.kg] : [])]);
  const low = Math.min(...values) - 0.2;
  const high = Math.max(...values) + 0.2;
  const width = 320;
  const height = 200;
  const x = (index: number) => (index / Math.max(points.length - 1, 1)) * width;
  const y = (kg: number) => height - ((kg - low) / (high - low)) * height;
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.trend_kg).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  // Under 50 g a week the trend is indistinguishable from standing still.
  const movingToward = goal != null && Math.abs(rate) >= 0.05 && Math.sign(goal.target_kg - last.trend_kg) === Math.sign(rate);
  return <div className="recap-slide">
    <p className="recap-display text-[120px]">{signed(rate, 2)}</p>
    <p className="mt-2 text-[19px] font-semibold">kg pro Woche{planned != null && <span className="recap-dim font-normal">, geplant waren {signed(planned, 2)}</span>}</p>

    <svg viewBox={`-6 -10 ${width + 12} ${height + 20}`} className="mt-10 w-full overflow-visible" role="img" aria-label={`Gewichtstrend der letzten ${Math.round(points.length / 7)} Wochen, zuletzt ${fmt(last.trend_kg, 1)} kg`}>
      {points.map((point, index) => point.kg != null && <motion.circle
        key={point.date} cx={x(index)} cy={y(point.kg)} r={2.6} fill="var(--recap-fg)"
        initial={{ opacity: 0 }} animate={{ opacity: 0.28 }} transition={{ delay: 0.3 + index * 0.012 }}
      />)}
      <motion.path
        d={path} fill="none" stroke="var(--recap-accent)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 1.8, ease: 'easeInOut' }}
      />
      <motion.g initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 2.6, type: 'spring' }} style={{ transformOrigin: `${x(points.length - 1)}px ${y(last.trend_kg)}px` }}>
        <circle cx={x(points.length - 1)} cy={y(last.trend_kg)} r={7} fill="var(--recap-accent)" />
        <text x={x(points.length - 1)} y={y(last.trend_kg) + 34} textAnchor="end" fill="var(--recap-fg)" fontSize="20" fontWeight="700"
          stroke="var(--recap-bg)" strokeWidth={7} strokeLinejoin="round" paintOrder="stroke">{fmt(last.trend_kg, 1)} kg</text>
      </motion.g>
    </svg>

    <motion.div className="mt-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.1 }}>
      {goal && projection && <p className="text-[20px] font-semibold leading-snug">
        Bei diesem Tempo erreichst du {fmt(goal.target_kg, 1)}{'\u00a0'}kg zwischen dem {dayMonth(projection.earliest)} und dem {dayMonth(projection.latest)}.
      </p>}
      {goal && !projection && <p className="text-[20px] font-semibold leading-snug">
        {movingToward
          ? <>Für eine Prognose bis {fmt(goal.target_kg, 1)}{'\u00a0'}kg ist dein Tempo noch zu unsicher.</>
          : <>Bei diesem Tempo kommst du deinem Ziel von {fmt(goal.target_kg, 1)}{'\u00a0'}kg gerade nicht näher.</>}
      </p>}
      {goal && <p className="recap-dim mt-2 text-[15px]">Dein Zieldatum ist der {dayMonth(goal.target_date)}.</p>}
    </motion.div>
  </div>;
}

/** Eaten against burned: two bars grow, then the difference locks in between them. */
export function EnergySlide({ recap }: { recap: WeeklyRecap }) {
  const energy = recap.energy;
  if (energy.expenditure_kcal == null) {
    return <div className="recap-slide justify-center">
      <h2 className="recap-display text-[76px]">Noch keine sichere Bilanz</h2>
      <p className="mt-6 text-[19px] leading-snug">{energy.missing}</p>
      <p className="recap-dim mt-4 text-[15px] leading-relaxed">
        Dein Verbrauch wird aus dem berechnet, was du isst und wie sich dein Gewicht dabei bewegt. Dafür braucht es ein paar Wochen mit vollständig getrackten Tagen und Wiegungen am Morgen.
      </p>
    </div>;
  }
  const expenditure = energy.expenditure_kcal;
  const uncertainty = energy.uncertainty_kcal ?? 0;
  const difference = energy.intake_kcal - expenditure;
  const top = Math.max(energy.intake_kcal, expenditure + uncertainty) * 1.04;
  const bar = (value: number) => `${(value / top) * 100}%`;
  const confidenceText = energy.confidence === 'high'
    ? `Die Schätzung ist sicher, sie schwankt um etwa ±${fmt(uncertainty)} kcal.`
    : energy.confidence === 'medium'
      ? `Die Schätzung ist noch unscharf, etwa ±${fmt(uncertainty)} kcal. Mit jeder Woche wird sie genauer.`
      : `Die Schätzung ist grob, etwa ±${fmt(uncertainty)} kcal. Ziele ändern wir darauf noch nicht.`;
  return <div className="recap-slide">
    <h2 className="text-[30px] font-semibold leading-tight tracking-tight">Deine Energiebilanz</h2>

    <div className="mt-10 flex flex-col gap-7">
      <div>
        <p className="text-[15px] font-medium">Gegessen</p>
        <div className="relative mt-2 h-12">
          <motion.span className="absolute inset-y-0 left-0 rounded-r-xl" style={{ width: bar(energy.intake_kcal), background: 'var(--recap-fg)' }} initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ delay: 0.5, duration: 1, ease: [0.22, 1, 0.36, 1] }} />
        </div>
        <p className="recap-display mt-2 text-[44px]"><CountUp value={energy.intake_kcal} delay={500} /></p>
      </div>
      <div>
        <p className="text-[15px] font-medium">Verbraucht</p>
        <div className="relative mt-2 h-12">
          <motion.span className="absolute inset-y-0 left-0 rounded-r-xl" style={{ width: bar(expenditure), background: 'var(--recap-accent)' }} initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ delay: 1.2, duration: 1, ease: [0.22, 1, 0.36, 1] }} />
          {uncertainty > 0 && <motion.span
            className="absolute inset-y-0 rounded-sm"
            style={{ left: bar(expenditure - uncertainty), width: bar(2 * uncertainty), background: 'repeating-linear-gradient(135deg, rgba(29,19,10,0.32) 0 3px, transparent 3px 7px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.3 }}
            aria-hidden="true"
          />}
        </div>
        <p className="mt-2 flex items-baseline gap-3"><span className="recap-display text-[44px]">≈ <CountUp value={expenditure} delay={1200} /></span>{uncertainty > 0 && <span className="recap-dim text-[15px] font-medium">±{fmt(uncertainty)}</span>}</p>
      </div>
    </div>

    <motion.div className="mt-auto" initial={{ opacity: 0, scale: 1.25 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 2.6, type: 'spring', stiffness: 240, damping: 16 }} style={{ transformOrigin: 'left bottom' }}>
      <p className="recap-display recap-accent text-[64px]">{signed(difference)} kcal</p>
      <p className="mt-1 text-[18px] font-semibold">{difference < 0 ? 'Defizit' : 'Überschuss'} pro Tag</p>
    </motion.div>
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.6 }}>
      {energy.expected_rate_kg_per_week != null && <p className="mt-4 text-[16px] leading-snug">
        Das sollte {signed(energy.expected_rate_kg_per_week, 2)}{'\u00a0'}kg pro Woche bewegen. Deine Waage zeigt {signed(energy.actual_rate_kg_per_week, 2)}{'\u00a0'}kg.
      </p>}
      <p className="recap-dim mt-2 text-[14px] leading-relaxed">{confidenceText}</p>
    </motion.div>
  </div>;
}
