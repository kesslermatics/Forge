import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Minus } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { fetchForgeProgressPhotoImage } from '../../api/api';
import type { MonthlyRecap } from './types';
import { CountUp } from './CountUp';
import { dayMonth, fmt, signed } from './format';

const scatter = (index: number, salt: number) => {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const EMBERS = Array.from({ length: 12 }, (_, index) => ({
  left: 6 + scatter(index, 1) * 88, rise: 360 + scatter(index, 2) * 380, drift: (scatter(index, 3) - 0.5) * 60,
  size: 2 + scatter(index, 4) * 2.5, duration: 4.5 + scatter(index, 5) * 3.5, delay: 0.8 + scatter(index, 6) * 3,
}));

/** The month's name is struck letter by letter and glows up; the three hooks follow. */
export function MonthCoverSlide({ recap }: { recap: MonthlyRecap }) {
  const reduce = useReducedMotion();
  const letters = [...recap.month.name];
  const settled = 0.35 + letters.length * 0.08;
  const words = recap.headline.split(/\s+/);
  return <div className="recap-slide overflow-hidden">
    <motion.div aria-hidden="true" className="pointer-events-none absolute inset-x-[-30%] bottom-[-35%] h-[85%] rounded-full"
      style={{ background: 'radial-gradient(closest-side, rgba(255,120,30,0.5), rgba(255,80,10,0.16) 55%, transparent)' }}
      initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: settled, duration: 2.4 }} />
    {!reduce && EMBERS.map((ember, index) => <motion.span key={index} aria-hidden="true" className="pointer-events-none absolute bottom-[6%] rounded-full"
      style={{ left: `${ember.left}%`, width: ember.size, height: ember.size, background: '#ffb35c', boxShadow: '0 0 6px 1px rgba(255,140,40,0.8)' }}
      initial={{ opacity: 0 }} animate={{ opacity: [0, 0.9, 0], y: -ember.rise, x: ember.drift }}
      transition={{ delay: ember.delay, duration: ember.duration, repeat: Infinity, ease: 'easeOut' }} />)}
    <div className="relative flex flex-1 flex-col">
      <motion.p className="text-[17px] font-medium" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>Dein Monat</motion.p>
      {/* One line whatever the month: the display face is about half an em wide per letter. */}
      <h1 className="recap-display mt-2 whitespace-nowrap" style={{ fontSize: `min(112px, ${Math.floor(176 / letters.length)}vw)` }} aria-label={recap.month.name}>
        {letters.map((letter, index) => <motion.span key={index} aria-hidden="true" className="inline-block"
          initial={{ y: -90, opacity: 0, color: '#3b342d' }}
          animate={{ y: 0, opacity: 1, color: ['#3b342d', '#8f2a0e', '#ff7a1a', '#ffd38f'] }}
          transition={{
            y: { delay: 0.3 + index * 0.08, duration: 0.28, ease: [0.55, 0, 1, 0.45] },
            opacity: { delay: 0.3 + index * 0.08, duration: 0.1 },
            color: { delay: settled, duration: 2.2, times: [0, 0.3, 0.65, 1] },
          }}>{letter}</motion.span>)}
      </h1>
      <motion.p className="recap-dim mt-1 text-[17px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: settled + 0.2 }}>{recap.month.year}</motion.p>
      <ul className="mt-8 grid items-baseline gap-x-3 gap-y-3" style={{ gridTemplateColumns: 'max-content 1fr' }}>
        {recap.hooks.slice(0, 3).map((hook, index) => <motion.li key={hook.label} className="col-span-2 grid grid-cols-subgrid items-baseline"
          initial={{ opacity: 0, scale: 1.6, x: -10 }} animate={{ opacity: 1, scale: 1, x: 0 }}
          transition={{ delay: settled + 0.6 + index * 0.45, type: 'spring', stiffness: 420, damping: 20 }} style={{ transformOrigin: 'left center' }}>
          <span className="recap-display text-[44px]" style={{ color: '#ffd38f' }}>{hook.value}</span>
          <span className="text-[16px] font-semibold leading-tight">{hook.label}</span>
        </motion.li>)}
      </ul>
      <h2 className="mt-auto text-[30px] font-semibold leading-[1.14] tracking-tight">
        {words.map((word, index) => <motion.span key={`${word}-${index}`} className="mr-[0.26em] inline-block"
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: settled + 2.2 + index * 0.12 }}>{word}</motion.span>)}
      </h2>
    </div>
  </div>;
}

function Delta({ value, previous, unit = '', decimals = 0 }: { value: number; previous: number | null | undefined; unit?: string; decimals?: number }) {
  if (previous == null || previous === 0) return null;
  return <span className="recap-dim text-[13px]">{signed(value - previous, decimals)}{unit} zum Vormonat</span>;
}

/** The month in four numbers that count up, with the change to the month before. */
export function MonthNumbersSlide({ recap }: { recap: MonthlyRecap }) {
  const n = recap.numbers;
  const tiles = [
    { value: n.sessions, label: 'Trainings', previous: n.previous?.sessions, unit: '' },
    { value: n.volume_kg, label: 'kg bewegt', previous: n.previous?.volume_kg, unit: '\u00a0kg' },
    { value: n.tracked_days, label: `von ${n.days_in_month} Tagen getrackt`, previous: null, unit: '' },
    { value: n.avg_kcal, label: 'kcal im Schnitt', previous: n.previous?.avg_kcal, unit: '\u00a0kcal' },
  ];
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-tight tracking-tight">Der Monat in Zahlen</h2>
    <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8">
      {tiles.map((tile, index) => <motion.div key={tile.label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 + index * 0.35 }}>
        <p className="recap-display text-[54px]"><CountUp value={tile.value} delay={400 + index * 350} /></p>
        <p className="mt-1 text-[15px] font-semibold leading-tight">{tile.label}</p>
        <Delta value={tile.value} previous={tile.previous} unit={tile.unit} />
      </motion.div>)}
    </div>
    <motion.div className="mt-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.3 }}>
      {n.comparison && <p className="text-[19px] font-semibold leading-snug">
        Das bewegte Gewicht entspricht <span className="recap-accent">{fmt(n.comparison.count)} {n.comparison.count === 1 ? n.comparison.singular : n.comparison.plural}</span>.
      </p>}
      {n.best_week && <p className="recap-dim mt-3 text-[15px] leading-relaxed">
        Stärkste Woche: ab {dayMonth(n.best_week.start)} mit {n.best_week.sessions} Trainings und {fmt(n.best_week.volume_kg)}{'\u00a0'}kg.
      </p>}
    </motion.div>
  </div>;
}

function Sparkline({ points, delay }: { points: { e1rm_kg: number }[]; delay: number }) {
  const values = points.map((point) => point.e1rm_kg);
  const low = Math.min(...values) - 1;
  const high = Math.max(...values) + 1;
  const width = 150;
  const height = 46;
  const path = values.map((value, index) => `${index ? 'L' : 'M'}${((index / Math.max(values.length - 1, 1)) * width).toFixed(1)},${(height - ((value - low) / (high - low)) * height).toFixed(1)}`).join(' ');
  return <svg viewBox={`-3 -3 ${width + 6} ${height + 6}`} className="h-[52px] w-[150px] overflow-visible" aria-hidden="true">
    <motion.path d={path} fill="none" stroke="var(--recap-fg)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay, duration: 1.2, ease: 'easeInOut' }} />
  </svg>;
}

/** The estimated 1RM of the most trained lifts over the month, each line drawing itself. */
export function StrengthSlide({ recap }: { recap: MonthlyRecap }) {
  return <div className="recap-slide">
    <h2 className="recap-display text-[76px]">Kraftkurven</h2>
    <p className="mt-2 text-[16px] font-semibold">Geschätztes Maximum pro Einheit, deine meisttrainierten Übungen</p>
    <ul className="mt-8 flex flex-col gap-6">
      {recap.strength.map((curve, index) => <motion.li key={curve.exercise} className="flex items-center justify-between gap-4"
        initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + index * 0.5 }}>
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold">{curve.exercise}</p>
          <p className="recap-display mt-1 text-[38px]">{fmt(curve.end_kg, 1)}{'\u00a0'}kg</p>
          <p className="text-[14px] font-bold">{signed(curve.change_pct, 1)}{'\u00a0'}% im Monat</p>
        </div>
        <Sparkline points={curve.points} delay={0.6 + index * 0.5} />
      </motion.li>)}
    </ul>
  </div>;
}

/** The month's weight trend and the change from first to last day. */
export function MonthBodySlide({ recap }: { recap: MonthlyRecap }) {
  const { points, change_kg: change, goal, projection } = recap.body;
  const values = points.flatMap((point) => [point.trend_kg, ...(point.kg != null ? [point.kg] : [])]);
  const low = Math.min(...values) - 0.2;
  const high = Math.max(...values) + 0.2;
  const width = 320;
  const height = 190;
  const x = (index: number) => (index / Math.max(points.length - 1, 1)) * width;
  const y = (kg: number) => height - ((kg - low) / (high - low)) * height;
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.trend_kg).toFixed(1)}`).join(' ');
  return <div className="recap-slide">
    <p className="recap-display text-[120px]">{signed(change, 1)}</p>
    <p className="mt-2 text-[19px] font-semibold">kg im {recap.month.name}</p>
    <svg viewBox={`-6 -10 ${width + 12} ${height + 20}`} className="mt-10 w-full overflow-visible" role="img" aria-label={`Gewichtstrend im ${recap.month.name}`}>
      {points.map((point, index) => point.kg != null && <motion.circle key={point.date} cx={x(index)} cy={y(point.kg)} r={2.8} fill="var(--recap-fg)"
        initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} transition={{ delay: 0.3 + index * 0.015 }} />)}
      <motion.path d={path} fill="none" stroke="var(--recap-accent)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 1.8, ease: 'easeInOut' }} />
    </svg>
    <motion.div className="mt-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.8 }}>
      {goal && projection && <p className="text-[19px] font-semibold leading-snug">
        Bei diesem Tempo erreichst du {fmt(goal.target_kg, 1)}{'\u00a0'}kg zwischen dem {dayMonth(projection.earliest)} und dem {dayMonth(projection.latest)}.
      </p>}
      {goal && <p className="recap-dim mt-2 text-[15px]">Dein Zieldatum ist der {dayMonth(goal.target_date)}.</p>}
    </motion.div>
  </div>;
}

function PrivatePhoto({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl: string | null = null;
    fetchForgeProgressPhotoImage(id).then((blob) => { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }).catch(() => setFailed(true));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  if (failed) return <div className="flex h-full w-full items-center justify-center text-[13px] recap-dim">Foto nicht geladen</div>;
  return url ? <img src={url} alt={alt} className="h-full w-full object-cover" draggable={false} /> : <div className="forge-skeleton h-full w-full" />;
}

/** First and last progress photo of the month; the later one wipes over the earlier one. */
export function PhotosSlide({ recap }: { recap: MonthlyRecap }) {
  const photos = recap.body.photos;
  if (!photos) return null;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-tight tracking-tight">Vorher, nachher</h2>
    <div className="relative mt-6 flex-1 overflow-hidden rounded-[22px]" style={{ background: 'rgba(238,241,242,0.06)' }}>
      <div className="absolute inset-0"><PrivatePhoto id={photos.first.id} alt={`Fortschrittsfoto vom ${dayMonth(photos.first.date)}`} /></div>
      <motion.div className="absolute inset-0" initial={{ clipPath: 'inset(0 0 0 100%)' }} animate={{ clipPath: 'inset(0 0 0 50%)' }}
        transition={{ delay: 1.4, duration: 1.6, ease: [0.65, 0, 0.35, 1] }}>
        <PrivatePhoto id={photos.last.id} alt={`Fortschrittsfoto vom ${dayMonth(photos.last.date)}`} />
      </motion.div>
      <motion.span aria-hidden="true" className="absolute inset-y-0 w-[3px]" style={{ background: 'var(--recap-accent)' }}
        initial={{ left: '100%' }} animate={{ left: '50%' }} transition={{ delay: 1.4, duration: 1.6, ease: [0.65, 0, 0.35, 1] }} />
    </div>
    <div className="mt-3 grid grid-cols-2 text-[14px] font-semibold">
      <span>{dayMonth(photos.first.date)}</span>
      <span className="text-right">{dayMonth(photos.last.date)}</span>
    </div>
  </div>;
}

const VERDICT = {
  kept: 'Du hast abgenommen und deine Kraft gehalten. Ein gutes Zeichen, dass dein Defizit die Muskeln schont.',
  gained: 'Deine Kraft ist gestiegen. Was auch immer die Waage macht: Du baust auf, nicht ab.',
  losing: 'Deine Kraft sinkt, während das Gewicht fällt. Achte auf Protein und Schlaf oder überlege ein kleineres Defizit.',
  stable: 'Gewicht und Kraft sind stabil geblieben.',
  unclear: 'Für eine Aussage über deine Kraft fehlen in diesem Monat genug Einheiten derselben Übungen.',
} as const;

function Trend({ value, unit, decimals, label, delay, goodWhenDown = false }: { value: number | null; unit: string; decimals: number; label: string; delay: number; goodWhenDown?: boolean }) {
  const Icon = value == null || Math.abs(value) < 0.05 ? Minus : value > 0 ? ArrowUp : ArrowDown;
  const good = value != null && (goodWhenDown ? value < 0 : value > 0);
  return <motion.div initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay, type: 'spring', stiffness: 300, damping: 18 }}
    className="flex flex-col items-center gap-2 rounded-[22px] px-4 py-6" style={{ background: 'rgba(246,234,214,0.07)' }}>
    <Icon size={40} strokeWidth={2.6} style={{ color: good ? '#8fe0b5' : 'var(--recap-fg)' }} />
    <p className="recap-display text-[46px]">{value == null ? '–' : `${signed(value, decimals)}${unit}`}</p>
    <p className="text-[14px] font-semibold">{label}</p>
  </motion.div>;
}

/** Weight against strength: two arrows and what they say together. */
export function RetentionSlide({ recap }: { recap: MonthlyRecap }) {
  const r = recap.retention;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-tight tracking-tight">Muskeln gehalten?</h2>
    <div className="mt-8 grid grid-cols-2 gap-3">
      <Trend value={r.weight_change_kg} unit={'\u00a0kg'} decimals={1} label="Gewicht" delay={0.5} goodWhenDown={recap.phase === 'cut'} />
      <Trend value={r.strength_change_pct} unit={'\u00a0%'} decimals={1} label="Kraft" delay={1.1} />
    </div>
    <motion.p className="mt-auto text-[21px] font-semibold leading-snug" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2 }}>
      {VERDICT[r.verdict]}
    </motion.p>
  </div>;
}

/** The smoothed expenditure week by week against what was eaten, and whether it dropped more than the lost weight explains. */
export function MetabolismSlide({ recap }: { recap: MonthlyRecap }) {
  const m = recap.metabolism;
  const weeks = m.weeks.filter((week) => week.expenditure_kcal != null || week.intake_kcal != null);
  if (m.current_kcal == null || weeks.length < 2) {
    return <div className="recap-slide justify-center">
      <h2 className="recap-display text-[72px]">Verbrauch</h2>
      <p className="mt-6 text-[19px] leading-snug">{m.missing ?? 'Für einen Verlauf fehlen noch Daten.'}</p>
    </div>;
  }
  const values = weeks.flatMap((week) => [week.expenditure_kcal, week.intake_kcal]).filter((value): value is number => value != null);
  const low = Math.min(...values) - 100;
  const high = Math.max(...values) + 100;
  const width = 320;
  const height = 180;
  const x = (index: number) => (index / Math.max(weeks.length - 1, 1)) * width;
  const y = (value: number) => height - ((value - low) / (high - low)) * height;
  const line = weeks.map((week, index) => week.expenditure_kcal == null ? null : `${x(index).toFixed(1)},${y(week.expenditure_kcal).toFixed(1)}`)
    .filter(Boolean).map((point, index) => `${index ? 'L' : 'M'}${point}`).join(' ');
  return <div className="recap-slide">
    <p className="text-[16px] font-semibold">Dein Verbrauch am Tag</p>
    <p className="recap-display mt-2 text-[96px]">≈ <CountUp value={m.current_kcal} delay={300} /></p>
    {m.uncertainty_kcal != null && <p className="recap-dim text-[15px]">±{fmt(m.uncertainty_kcal)}{'\u00a0'}kcal</p>}
    <svg viewBox={`-8 -10 ${width + 16} ${height + 34}`} className="mt-8 w-full overflow-visible" role="img" aria-label="Verbrauch und Essen pro Woche">
      {weeks.map((week, index) => week.intake_kcal != null && <motion.circle key={`i-${week.end}`} cx={x(index)} cy={y(week.intake_kcal)} r={5} fill="var(--recap-fg)"
        initial={{ opacity: 0 }} animate={{ opacity: 0.35 }} transition={{ delay: 0.6 + index * 0.1 }} />)}
      <motion.path d={line} fill="none" stroke="var(--recap-accent)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 1.6 }} />
      {weeks.map((week, index) => <text key={`t-${week.end}`} x={x(index)} y={height + 26} textAnchor="middle" fontSize="12" fill="var(--recap-fg)" opacity={0.6}>
        {new Date(`${week.end}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}
      </text>)}
    </svg>
    <p className="recap-dim mt-2 text-[13px]">Linie: geschätzter Verbrauch, Punkte: was du im Schnitt gegessen hast</p>
    <motion.p className="mt-auto text-[18px] font-semibold leading-snug" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.6 }}>
      {m.adaptation == null
        ? 'Ob dein Stoffwechsel sich anpasst, lässt sich erst mit zwei sicheren Monatswerten sagen.'
        : m.adaptation.possible
          ? `Dein Verbrauch ist um ${fmt(-m.adaptation.unexplained_kcal)}\u00a0kcal stärker gesunken, als dein Gewichtsverlust erklärt. Das kann eine Anpassung sein.`
          : 'Dein Verbrauch hat sich so entwickelt, wie es dein Gewicht erwarten lässt. Kein Hinweis auf eine Anpassung.'}
    </motion.p>
  </div>;
}

/** Average calories per weekday against the goal, plus recovery patterns that hold up statistically. */
export function PatternsSlide({ recap }: { recap: MonthlyRecap }) {
  const p = recap.patterns;
  const top = Math.max(p.target_kcal * 1.25, ...p.weekdays.map((day) => day.avg_kcal ?? 0));
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-tight tracking-tight">Deine Muster</h2>
    <div className="relative mt-8 h-[180px]">
      {p.target_kcal > 0 && <span className="absolute left-0 right-0 border-t-2 border-dashed" style={{ bottom: `${(p.target_kcal / top) * 100}%`, borderColor: 'rgba(31,22,11,0.45)' }} />}
      <div className="absolute inset-0 grid grid-cols-7 items-end gap-2.5">
        {p.weekdays.map((day, index) => <div key={day.day} className="flex h-full flex-col justify-end">
          {day.avg_kcal != null && <motion.span className="w-full rounded-t-lg rounded-b-sm" style={{ background: index >= 4 ? 'var(--recap-accent)' : 'var(--recap-fg)' }}
            initial={{ height: 0 }} animate={{ height: `${(day.avg_kcal / top) * 100}%` }} transition={{ delay: 0.5 + index * 0.1, duration: 0.7 }} />}
        </div>)}
      </div>
    </div>
    <div className="mt-2 grid grid-cols-7 gap-2.5 text-center text-[12px] font-semibold">{p.weekdays.map((day) => <span key={day.day}>{day.day}</span>)}</div>
    <motion.div className="mt-7 flex flex-col gap-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.8 }}>
      {p.weekend_gap_kcal != null && <p className="text-[18px] font-semibold leading-snug">
        {Math.abs(p.weekend_gap_kcal) < 100
          ? 'Wochenende und Wochentage unterscheiden sich kaum. Sehr konstant.'
          : `Von Freitag bis Sonntag isst du im Schnitt ${fmt(Math.abs(p.weekend_gap_kcal))}\u00a0kcal ${p.weekend_gap_kcal > 0 ? 'mehr' : 'weniger'} pro Tag als unter der Woche.`}
      </p>}
      {p.insights.map((insight) => <div key={insight.label}>
        <p className="text-[15px] font-bold">{insight.label}</p>
        <p className="mt-1 text-[15px] leading-snug">{insight.detail}</p>
      </div>)}
    </motion.div>
  </div>;
}

/** What became of the month's weekly proposals. */
export function ReviewSlide({ recap }: { recap: MonthlyRecap }) {
  const { items, summary } = recap.review;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-tight tracking-tight">Was aus den Vorschlägen wurde</h2>
    <ul className="mt-7 flex flex-col gap-3">
      {items.map((item, index) => <motion.li key={`${item.week}-${item.label}`} className="flex items-center gap-3 rounded-2xl px-4 py-3"
        style={{ background: 'rgba(232,197,138,0.08)' }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + index * 0.3 }}>
        <span className="recap-dim w-16 shrink-0 text-[13px]">{item.week ? `Woche ${item.week}` : ''}</span>
        <span className="min-w-0 flex-1 text-[15px] font-semibold">{item.label}: {item.from} <ArrowRight size={13} className="inline" /> {item.to}</span>
        <span className="shrink-0 text-[13px] font-semibold" style={{ color: item.decision === 'accepted' ? '#8fe0b5' : 'var(--recap-dim)' }}>
          {item.decision === 'accepted' ? <><Check size={13} className="mr-1 inline" />übernommen</> : item.decision === 'kept' ? 'behalten' : 'offen'}
        </span>
      </motion.li>)}
    </ul>
    {summary && <motion.p className="mt-auto text-[18px] leading-snug" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 + items.length * 0.3 }}>{summary}</motion.p>}
  </div>;
}
