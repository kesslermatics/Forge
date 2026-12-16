import { motion, useReducedMotion } from 'motion/react';
import { CountUp } from '../recap/CountUp';
import { dayMonth, fmt, signed } from '../recap/format';
import { scatter } from '../recap/scatter';
import type { SessionStory, StoryBest, StoryExercise } from './types';
import { partsText, rowFrom } from '../forge/muscles';
import VolumeCurve from '../forge/VolumeCurve';

/** Impact of the hammer: the moment the number lands. */
const STRIKE = 0.62;

/** What the cover needs; known from the session itself before the story has loaded. */
export interface StoryCover {
  name: string;
  volume: number;
  minutes: number;
  sets: number;
  reps: number;
  /** Null while the story is still loading; the third fact waits for it. */
  records: number | null;
  headline: string;
  /** Seconds after the cover appeared that the story arrived; late facts keep the cover's timeline. */
  arrivedAfter?: number;
  /** Seconds after the cover appeared that the headline arrived (the LLM's texts follow the numbers). */
  headlineAfter?: number;
}

const sparksFor = (count: number) => Array.from({ length: count }, (_, index) => {
  const angle = (-172 + scatter(index, 1) * 164) * (Math.PI / 180);
  const reach = 70 + scatter(index, 2) * 190;
  return {
    x: Math.cos(angle) * reach,
    y: Math.sin(angle) * reach,
    fall: 60 + scatter(index, 3) * 130,
    size: 2 + scatter(index, 4) * 3,
    duration: 0.6 + scatter(index, 5) * 0.8,
  };
});

const EMBERS = Array.from({ length: 12 }, (_, index) => ({
  left: 8 + scatter(index, 6) * 84,
  rise: 380 + scatter(index, 7) * 360,
  drift: (scatter(index, 8) - 0.5) * 70,
  size: 2 + scatter(index, 9) * 2.5,
  duration: 4.5 + scatter(index, 10) * 3.5,
  delay: 1.1 + scatter(index, 11) * 3,
}));

const kg = (value: number) => fmt(value, value % 1 ? 1 : 0);
const formatBest = (best: StoryBest | null) => {
  if (!best) return '–';
  return best.weight_kg ? `${kg(best.weight_kg)}\u00a0×\u00a0${best.reps}` : `${best.reps}\u00a0Wdh.`;
};

/**
 * The moved load is struck like hot metal: it drops, the slide jolts, sparks fly (more with every record),
 * then the number glows from cold iron to yellow heat while the facts of the workout stamp in.
 */
export function SessionCoverSlide({ cover }: { cover: StoryCover }) {
  const reduce = useReducedMotion();
  // What arrives with the story keeps the cover's timeline instead of starting its entrance over.
  const late = (seconds: number) => Math.max(0.1, seconds - (cover.arrivedAfter ?? 0));
  const number = fmt(cover.volume);
  const sparks = sparksFor(26 + 12 * Math.min(cover.records ?? 0, 3));
  const headline = cover.headline || cover.name;
  const hooks: [string, string][] = [
    [fmt(cover.minutes), cover.minutes === 1 ? 'Minute' : 'Minuten'],
    [fmt(cover.sets), cover.sets === 1 ? 'Satz' : 'Sätze'],
  ];
  if (cover.records) hooks.push([fmt(cover.records), cover.records === 1 ? 'neuer Rekord' : 'neue Rekorde']);
  else if (cover.records === 0) hooks.push([fmt(cover.reps), 'Wiederholungen']);
  return <div className="recap-slide overflow-hidden">
    <motion.div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-[-30%] bottom-[-35%] h-[85%] rounded-full"
      style={{ background: 'radial-gradient(closest-side, rgba(255,120,30,0.55), rgba(255,80,10,0.18) 55%, transparent)' }}
      initial={{ opacity: 0, scale: 0.5 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: STRIKE, duration: 2.6, ease: 'easeOut' }}
    />
    {!reduce && EMBERS.map((ember, index) => <motion.span
      key={`ember-${index}`}
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[6%] rounded-full"
      style={{ left: `${ember.left}%`, width: ember.size, height: ember.size, background: '#ffb35c', boxShadow: '0 0 6px 1px rgba(255,140,40,0.8)' }}
      initial={{ opacity: 0, y: 0, x: 0 }}
      animate={{ opacity: [0, 0.95, 0], y: -ember.rise, x: ember.drift }}
      transition={{ delay: ember.delay, duration: ember.duration, repeat: Infinity, ease: 'easeOut' }}
    />)}

    <motion.div
      className="relative flex flex-1 flex-col"
      animate={reduce ? undefined : { x: [0, -8, 7, -4, 2, 0], y: [0, 5, -3, 2, 0, 0] }}
      transition={{ delay: STRIKE, duration: 0.42 }}
    >
      <motion.p className="text-[17px] font-medium" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>Training geschafft</motion.p>
      <div className="relative mt-3 self-start">
        <motion.h1
          className="recap-display"
          style={{ fontSize: `min(150px, ${Math.floor(150 / Math.max(3, number.length + 1))}vw)` }}
          initial={{ y: -170, scale: 1.25, opacity: 0, color: '#3b342d' }}
          animate={{ y: 0, scale: 1, opacity: 1, color: ['#3b342d', '#8f2a0e', '#ff7a1a', '#ffd38f'] }}
          transition={{
            y: { delay: 0.3, duration: STRIKE - 0.3, ease: [0.55, 0, 1, 0.45] },
            scale: { delay: 0.3, duration: STRIKE - 0.3, ease: [0.55, 0, 1, 0.45] },
            opacity: { delay: 0.3, duration: 0.12 },
            color: { delay: STRIKE + 0.1, duration: 2.5, times: [0, 0.3, 0.65, 1], ease: 'easeIn' },
          }}
        >{number}<span className="ml-2 text-[0.32em]">kg</span></motion.h1>
        {!reduce && <>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[80%] h-40 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: 'radial-gradient(closest-side, rgba(255,240,200,0.95), rgba(255,140,40,0.5) 45%, transparent)' }}
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: [0, 0.9, 0], scale: [0.3, 1.3, 1.7] }}
            transition={{ delay: STRIKE - 0.02, duration: 0.55, ease: 'easeOut' }}
          />
          <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[88%]">
            {sparks.map((spark, index) => <motion.span
              key={`spark-${index}`}
              className="absolute rounded-full"
              style={{ width: spark.size, height: spark.size, background: '#ffe2a8', boxShadow: '0 0 8px 2px rgba(255,150,40,0.9)' }}
              initial={{ opacity: 0, x: 0, y: 0 }}
              animate={{ opacity: [0, 1, 1, 0], x: spark.x, y: [0, spark.y, spark.y + spark.fall] }}
              transition={{ delay: STRIKE, duration: spark.duration, ease: 'easeOut', times: [0, 0.1, 0.6, 1] }}
            />)}
          </span>
        </>}
      </div>
      <motion.p className="recap-dim mt-3 text-[17px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.3, duration: 0.4 }}>
        bewegt in {cover.name}
      </motion.p>
      <ul className="mt-7 grid items-baseline gap-x-3 gap-y-3" style={{ gridTemplateColumns: 'max-content 1fr' }}>
        {hooks.map(([value, label], index) => <motion.li
          key={label}
          className="col-span-2 grid grid-cols-subgrid items-baseline"
          initial={{ opacity: 0, scale: 1.6, x: -10 }}
          animate={{ opacity: 1, scale: 1, x: 0 }}
          transition={{ delay: index < 2 ? 1.7 + index * 0.4 : late(2.5), type: 'spring', stiffness: 420, damping: 20 }}
          style={{ transformOrigin: 'left center' }}
        >
          <span className="recap-display text-[44px]" style={{ color: '#ffd38f' }}>{value}</span>
          <span className="text-[16px] font-semibold leading-tight">{label}</span>
        </motion.li>)}
      </ul>
      <h2 className="mt-auto text-[31px] font-semibold leading-[1.14] tracking-tight">
        {headline.split(/\s+/).map((word, index) => <motion.span
          key={`${word}-${index}`}
          className="mr-[0.26em] inline-block"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: Math.max(0.1, 3.2 - (cover.headlineAfter ?? cover.arrivedAfter ?? 0)) + index * 0.13, duration: 0.35 }}
        >{word}</motion.span>)}
      </h2>
    </motion.div>
  </div>;
}

/** The moved load counts up, then becomes a pile of everyday objects and is set against last time. */
export function SessionVolumeSlide({ story }: { story: SessionStory }) {
  const { volume_kg: volume, comparison, previous, heaviest, week, session } = story;
  return <div className="recap-slide justify-between">
    <div>
      <p className="text-[17px] font-medium">Heute bewegt</p>
      <p className="recap-display mt-2 text-[88px]"><CountUp value={volume} delay={300} duration={1500} /> kg</p>
      {comparison && <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.9, type: 'spring', stiffness: 260, damping: 18 }}>
        <p className="mt-3 text-[19px] font-semibold">Das sind</p>
        <p className="recap-display recap-accent mt-1 text-[54px]">
          <CountUp value={comparison.count} delay={1900} duration={900} /> {comparison.count === 1 ? comparison.singular : comparison.plural}
        </p>
        <p className="recap-dim mt-1 text-[13px]">je etwa {fmt(comparison.unit_kg)}{'\u00a0'}kg</p>
      </motion.div>}
    </div>
    <motion.ul className="flex flex-col gap-3 text-[17px] leading-snug" initial="hidden" animate="shown"
      variants={{ shown: { transition: { delayChildren: 3.1, staggerChildren: 0.35 } } }}>
      {previous && <motion.li variants={{ hidden: { opacity: 0, x: -10 }, shown: { opacity: 1, x: 0 } }}>
        <span className="font-semibold">{signed(volume - previous.volume_kg)}{'\u00a0'}kg</span>
        <span className="recap-dim"> gegenüber dem letzten Mal ({dayMonth(previous.date)})</span>
      </motion.li>}
      {heaviest && <motion.li variants={{ hidden: { opacity: 0, x: -10 }, shown: { opacity: 1, x: 0 } }}>
        <span className="recap-dim">Schwerster Satz: </span>
        <span className="font-semibold">{heaviest.exercise}, {kg(heaviest.weight_kg)}{'\u00a0'}kg{'\u00a0'}×{'\u00a0'}{heaviest.reps}</span>
      </motion.li>}
      <motion.li variants={{ hidden: { opacity: 0, x: -10 }, shown: { opacity: 1, x: 0 } }}>
        <span className="font-semibold">{week.session_number}. Training</span><span className="recap-dim"> diese Woche</span>
        {session.cardio_minutes ? <span className="recap-dim">, dazu {session.cardio_minutes}{'\u00a0'}Min. Cardio</span> : null}
      </motion.li>
    </motion.ul>
  </div>;
}

const BADGE: Record<StoryExercise['verdict'], { color: string; text: (change: number | null) => string }> = {
  up: { color: '#8fe0b5', text: (change) => `▲ ${signed(change ?? 0, 1)}\u00a0%` },
  down: { color: '#ff9f6e', text: (change) => `▼ ${signed(change ?? 0, 1)}\u00a0%` },
  same: { color: 'rgba(227,237,243,0.7)', text: () => '= gehalten' },
  new: { color: '#ffd38f', text: () => 'neu' },
  none: { color: 'rgba(227,237,243,0.5)', text: () => '' },
};

/** Every exercise, its best set today against the best set last time; arrows stamp in one by one. */
export function ExercisesSlide({ story }: { story: SessionStory }) {
  const rows = story.exercises.filter((exercise) => exercise.verdict !== 'none');
  const stronger = rows.filter((exercise) => exercise.verdict === 'up').length;
  const compared = rows.filter((exercise) => exercise.verdict !== 'new').length;
  const dense = rows.length > 6;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-[1.08] tracking-tight">Gegen letztes Mal</h2>
    <p className="recap-dim mt-2 text-[14px]">Bester Satz heute, darunter der vom letzten Mal</p>
    <ul className={`mt-6 flex flex-col ${dense ? 'gap-2.5' : 'gap-4'}`}>
      {rows.map((exercise, index) => {
        const badge = BADGE[exercise.verdict];
        return <motion.li key={exercise.name} className="grid items-center gap-3" style={{ gridTemplateColumns: '1fr auto' }}
          initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + index * 0.22 }}>
          <div className="min-w-0">
            <p className={`${dense ? 'text-[15px]' : 'text-[17px]'} line-clamp-2 font-semibold leading-tight`}>{exercise.name}</p>
            <p className="recap-dim mt-0.5 text-[13px] tabular-nums">
              {exercise.last ? <>letztes Mal {formatBest(exercise.last)}</> : 'zum ersten Mal'}
            </p>
          </div>
          <div className="flex flex-col items-end">
            <span className={`recap-display ${dense ? 'text-[26px]' : 'text-[32px]'}`}>{formatBest(exercise.best)}</span>
            {badge.text(exercise.change_pct) && <motion.span
              className="mt-0.5 rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums"
              style={{ color: '#132330', background: badge.color }}
              initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.75 + index * 0.22, type: 'spring', stiffness: 460, damping: 18 }}
            >{badge.text(exercise.change_pct)}</motion.span>}
          </div>
        </motion.li>;
      })}
    </ul>
    {compared > 0 && <motion.p className="mt-auto pt-5 text-[19px] font-semibold leading-snug" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 + rows.length * 0.22 }}>
      {stronger === 0
        ? 'Heute ging es ums Halten. Auch das zählt.'
        : stronger === compared
          ? (compared === 1 ? 'Stärker als letztes Mal.' : `Alle ${compared} Übungen stärker als letztes Mal.`)
          : `${stronger} von ${compared} Übungen stärker als letztes Mal.`}
    </motion.p>}
  </div>;
}

/**
 * The muscle groups of today on their weekly volume curve: the week before in grey, today's sets in the
 * accent colour on top. Each dot starts where the week stood before the workout and travels along the curve
 * to where it stands now. The curve flattens, so it shows at a glance where today's sets still counted a lot.
 */
export function WeekMusclesSlide({ story }: { story: SessionStory }) {
  const muscles = story.muscles.slice(0, 8).map((muscle) => ({ ...muscle, ...rowFrom({ muscle: muscle.muscle, sets: muscle.week, group: muscle.group, parts: muscle.parts }), today: muscle.today, before: Math.max(0, muscle.week - muscle.today) }));
  const reached = muscles.find((muscle) => muscle.before < 10 && muscle.week >= 10);
  const short = muscles.filter((muscle) => muscle.zone === 'wenig').sort((a, b) => a.week - b.week)[0];
  const full = muscles.find((muscle) => muscle.zone === 'gesättigt');
  const pctText = (share: number) => `${Math.round(share * 100)} %`;
  return <div className="recap-slide">
    <h2 className="text-[32px] font-semibold leading-[1.08] tracking-tight">Diese Woche bisher</h2>
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium" aria-label="Legende">
      <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: 'rgba(238,241,242,0.5)' }} />vorher</li>
      <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--recap-accent)' }} />heute</li>
      <li className="recap-dim flex items-center gap-1.5">die Kurve flacht ab: erste Sätze zählen am meisten</li>
    </ul>
    <ul className="mt-5 flex flex-col gap-3.5">
      {muscles.map((muscle, index) => {
        const delay = 0.4 + index * 0.12;
        return <motion.li key={muscle.muscle} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.4 }}
          aria-label={`${muscle.muscle}: ${kg(muscle.before)} Sätze vorher, ${kg(muscle.today)} heute, ${muscle.zone}`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[16px] font-semibold">{muscle.muscle}</span>
            <span className="text-[14px] tabular-nums">
              <span className="recap-accent font-bold">+{kg(muscle.today)}</span>
              <span className="recap-dim"> → {kg(muscle.week)} Sätze · {pctText(muscle.share)}</span>
            </span>
          </div>
          <div className="mt-1"><VolumeCurve sets={muscle.week} from={muscle.before} width={300} height={30} color="var(--recap-accent)" track="rgba(238,241,242,0.2)" growDelay={delay + 0.35} /></div>
          {muscle.parts.length > 0 && <p className="recap-dim truncate text-[12px]">{partsText(muscle.parts)}</p>}
        </motion.li>;
      })}
    </ul>
    {(reached || short || full) && <motion.p className="mt-auto pt-5 text-[19px] font-semibold leading-snug" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 + muscles.length * 0.12 + 0.8 }}>
      {reached
        ? <>{reached.muscle} ist mit heute im starken Bereich angekommen.</>
        : short
          ? <>{short.muscle}: {kg(short.week)} {short.week === 1 ? 'Satz' : 'Sätze'} diese Woche, jeder weitere bringt hier noch {pctText(short.next_gain)}.</>
          : full && <>{full.muscle} ist diese Woche gesättigt: ein Satz mehr brächte nur noch {pctText(full.next_gain)}.</>}
    </motion.p>}
  </div>;
}

/** The coach's word on this workout and the way out. */
export function SessionFinishSlide({ coach, name, onDone }: { coach: string; name: string; onDone: () => void }) {
  return <div className="recap-slide">
    <p className="recap-dim text-[16px] font-medium">{coach ? 'Dein Coach' : name}</p>
    <motion.h2 className="mt-5 text-[30px] font-semibold leading-[1.18] tracking-tight" style={{ color: 'var(--recap-accent)' }}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.5 }}>
      {coach || 'Eingetragen, gespeichert, abgehakt. Gute Arbeit.'}
    </motion.h2>
    <div className="mt-auto" data-recap-interactive>
      <button type="button" className="recap-button w-full" style={{ background: '#f2ece0', color: '#16130f' }} onClick={onDone}>Fertig</button>
    </div>
  </div>;
}
