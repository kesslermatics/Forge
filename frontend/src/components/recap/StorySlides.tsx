import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { RecapProposal, WeeklyRecap } from './types';
import { fmt, weekRange } from './format';
import { scatter } from './scatter';

/** Impact of the hammer: the moment the week number lands. */
const STRIKE = 0.62;


const SPARKS = Array.from({ length: 30 }, (_, index) => {
  const angle = (-170 + scatter(index, 1) * 160) * (Math.PI / 180);
  const reach = 70 + scatter(index, 2) * 170;
  return {
    x: Math.cos(angle) * reach,
    y: Math.sin(angle) * reach,
    fall: 60 + scatter(index, 3) * 120,
    size: 2 + scatter(index, 4) * 3,
    duration: 0.6 + scatter(index, 5) * 0.7,
  };
});

const EMBERS = Array.from({ length: 14 }, (_, index) => ({
  left: 8 + scatter(index, 6) * 84,
  rise: 380 + scatter(index, 7) * 360,
  drift: (scatter(index, 8) - 0.5) * 70,
  size: 2 + scatter(index, 9) * 2.5,
  duration: 4.5 + scatter(index, 10) * 3.5,
  delay: 1.1 + scatter(index, 11) * 3,
}));

/** "4 Trainings, 2 Bestwerte und 0,34 kg leichter." */
function teaser(recap: WeeklyRecap) {
  const trained = recap.training.days.filter((day) => day.session).length;
  const records = recap.records.length;
  const rate = recap.weight.rate_kg_per_week;
  const parts = [trained === 1 ? 'Ein Training' : `${trained} Trainings`];
  if (records) parts.push(records === 1 ? 'ein Bestwert' : `${records} Bestwerte`);
  if (recap.weight.points.length > 1) {
    parts.push(Math.abs(rate) < 0.05 ? 'Gewicht gehalten' : `${fmt(Math.abs(rate), 2)}\u00a0kg ${rate < 0 ? 'leichter' : 'schwerer'}`);
  }
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]}.` : `${parts[0]}.`;
}

/**
 * The week number is struck like hot metal: it drops, the slide jolts, sparks fly, then the
 * number glows from cold iron to yellow heat while embers drift up and the headline follows.
 */
export function CoverSlide({ recap }: { recap: WeeklyRecap }) {
  const reduce = useReducedMotion();
  const words = recap.headline.split(/\s+/);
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
      <motion.p className="text-[17px] font-medium" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>Deine Woche</motion.p>
      <div className="relative self-start">
        <motion.h1
          className="recap-display mt-1 text-[clamp(170px,56vw,260px)]"
          initial={{ y: -170, scale: 1.25, opacity: 0, color: '#3b342d' }}
          animate={{ y: 0, scale: 1, opacity: 1, color: ['#3b342d', '#8f2a0e', '#ff7a1a', '#ffd38f'] }}
          transition={{
            y: { delay: 0.3, duration: STRIKE - 0.3, ease: [0.55, 0, 1, 0.45] },
            scale: { delay: 0.3, duration: STRIKE - 0.3, ease: [0.55, 0, 1, 0.45] },
            opacity: { delay: 0.3, duration: 0.12 },
            color: { delay: STRIKE + 0.1, duration: 2.5, times: [0, 0.3, 0.65, 1], ease: 'easeIn' },
          }}
        >{recap.week.number}</motion.h1>
        {!reduce && <>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[78%] h-40 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: 'radial-gradient(closest-side, rgba(255,240,200,0.95), rgba(255,140,40,0.5) 45%, transparent)' }}
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: [0, 0.9, 0], scale: [0.3, 1.3, 1.7] }}
            transition={{ delay: STRIKE - 0.02, duration: 0.55, ease: 'easeOut' }}
          />
          <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[86%]">
            {SPARKS.map((spark, index) => <motion.span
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
      <motion.p className="recap-dim mt-2 text-[17px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.3, duration: 0.4 }}>
        {weekRange(recap.week.start, recap.week.end)}
      </motion.p>
      {recap.hooks.length
        ? <ul className="mt-7 grid items-baseline gap-x-3 gap-y-3" style={{ gridTemplateColumns: 'max-content 1fr' }}>
          {recap.hooks.slice(0, 3).map((hook, index) => <motion.li
            key={hook.label}
            className="col-span-2 grid grid-cols-subgrid items-baseline"
            initial={{ opacity: 0, scale: 1.6, x: -10 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            transition={{ delay: 1.7 + index * 0.45, type: 'spring', stiffness: 420, damping: 20 }}
            style={{ transformOrigin: 'left center' }}
          >
            <span className="recap-display text-[44px]" style={{ color: '#ffd38f' }}>{hook.value}</span>
            <span className="text-[16px] font-semibold leading-tight">{hook.label}</span>
          </motion.li>)}
        </ul>
        : <motion.p className="mt-6 text-[19px] font-semibold leading-snug" style={{ color: '#ffd38f' }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5 }}>{teaser(recap)}</motion.p>}

      <h2 className="mt-auto text-[31px] font-semibold leading-[1.14] tracking-tight">
        {words.map((word, index) => <motion.span
          key={`${word}-${index}`}
          className="mr-[0.26em] inline-block"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.4 + index * 0.13, duration: 0.35 }}
        >{word}</motion.span>)}
      </h2>
    </motion.div>
  </div>;
}

/** One coach insight per slide, so even long ones stay readable on a phone. */
export function CoachInsightSlide({ insight, index, total }: { insight: { title: string; body: string }; index: number; total: number }) {
  return <div className="recap-slide">
    <p className="recap-dim text-[16px] font-medium">Was mir aufgefallen ist{total > 1 ? ` (${index + 1} von ${total})` : ''}</p>
    <motion.h2 className="mt-5 text-[32px] font-semibold leading-[1.12] tracking-tight" style={{ color: 'var(--recap-accent)' }}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.5 }}>
      {insight.title}
    </motion.h2>
    <motion.p className="mt-6 text-[19px] leading-[1.55]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9, duration: 0.6 }}>
      {insight.body}
    </motion.p>
  </div>;
}

type Decision = 'accepted' | 'kept';

/** Strong ease-out: moves at once, settles softly. */
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function ProposalCard({ proposal, decision, busy, error, onDecide }: {
  proposal: RecapProposal; decision: Decision | undefined; busy: boolean; error: string | null; onDecide: (decision: Decision) => void;
}) {
  // Which button was pressed, so only that one shows the spinner while the decision is saved.
  const [pressed, setPressed] = useState<Decision | null>(null);
  const choose = (choice: Decision) => { setPressed(choice); onDecide(choice); };
  const spinner = (choice: Decision) => busy && pressed === choice ? <Loader2 size={16} strokeWidth={2.5} className="animate-spin" aria-hidden="true" /> : null;
  return <motion.article
    className="rounded-[20px] p-5"
    style={{ background: 'rgba(232,197,138,0.08)', border: '1px solid rgba(232,197,138,0.22)' }}
    initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
  >
    <p className="recap-dim text-[14px]">{proposal.label}</p>
    <div className="mt-1 flex items-baseline gap-3">
      <span className="recap-display text-[30px]" style={{ textDecoration: decision === 'kept' ? 'none' : 'line-through', opacity: decision === 'kept' ? 1 : 0.45 }}>{proposal.from}</span>
      <span aria-hidden="true" className="recap-dim text-[20px]">›</span>
      <span className="recap-display text-[44px]" style={{ color: 'var(--recap-accent)', opacity: decision === 'kept' ? 0.4 : 1 }}>{proposal.to}</span>
    </div>
    <p className="mt-3 text-[15px] leading-[1.55]">{proposal.reason}</p>
    {/* The answer takes the buttons' exact height (48px), so nothing below jumps when they go. */}
    {decision
      ? <motion.p className="mt-4 flex h-12 items-center gap-2 text-[14px] font-semibold" style={{ color: 'var(--recap-accent)' }} role="status"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE_OUT }}>
        <motion.span className="flex" initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.4, bounce: 0.3 }}>
          <Check size={16} strokeWidth={3} />
        </motion.span>
        {decision === 'accepted' ? `Übernommen: ${proposal.to}` : `Bleibt bei ${proposal.from}`}
      </motion.p>
      : <div className="mt-4 grid grid-cols-2 gap-2" data-recap-interactive aria-busy={busy}>
        <button type="button" disabled={busy} className="recap-button disabled:opacity-50" style={{ background: 'var(--recap-accent)', color: '#16130f' }} onClick={() => choose('accepted')}>{spinner('accepted')}Übernehmen</button>
        <button type="button" disabled={busy} className="recap-button disabled:opacity-50" style={{ border: '1px solid rgba(242,236,224,0.25)' }} onClick={() => choose('kept')}>{spinner('kept')}Behalten</button>
      </div>}
    {error && <p className="mt-3 text-[13.5px] leading-snug" style={{ color: '#fca5a5' }} role="alert">{error}</p>}
  </motion.article>;
}

/** The only slide that waits: proposals to accept or keep, then the focus for the coming week. */
export function ProposalsSlide({ recap, title = 'Für nächste Woche', decisions: initialDecisions = {}, onDecision, onDone }: {
  recap: {
    proposals: RecapProposal[];
    focus: string[];
    no_change?: string | null;
    /** Weekly recaps only: without a reason text, thin data explains why nothing changes. */
    energy?: WeeklyRecap['energy'];
  };
  title?: string;
  /** Decisions already stored for this recap. */
  decisions?: Record<string, Decision>;
  /** Applies the decision; a rejected promise keeps the card open and shows the message. */
  onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void;
  onDone: () => void;
}) {
  const [decisions, setDecisions] = useState<Record<string, Decision>>(initialDecisions);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const unsure = recap.energy != null && (recap.energy.expenditure_kcal == null || recap.energy.confidence === 'low');
  const noChange = recap.no_change ?? (unsure
    ? 'Deine Ziele bleiben, bis dein Verbrauch sicher geschätzt ist. Vorher wäre jede Anpassung geraten.'
    : 'Deine Ziele passen zu dem, was dein Körper gerade macht. Es bleibt alles, wie es ist.');
  const decide = async (proposal: RecapProposal, decision: Decision) => {
    setBusy(proposal.id);
    setErrors((current) => ({ ...current, [proposal.id]: '' }));
    try {
      await onDecision?.(proposal, decision === 'accepted');
      setDecisions((current) => ({ ...current, [proposal.id]: decision }));
    } catch (caught: unknown) {
      setErrors((current) => ({ ...current, [proposal.id]: caught instanceof Error ? caught.message : 'Das hat nicht geklappt. Versuch es noch einmal.' }));
    } finally {
      setBusy(null);
    }
  };
  return <div className="recap-slide overflow-y-auto" data-recap-scroll>
    <h2 className="text-[34px] font-semibold leading-[1.08] tracking-tight">{title}</h2>
    <div className="mt-7 flex flex-col gap-4">
      {recap.proposals.length
        ? recap.proposals.map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} decision={decisions[proposal.id]}
          busy={busy === proposal.id} error={errors[proposal.id] || null} onDecide={(decision) => void decide(proposal, decision)} />)
        : <motion.p className="text-[19px] leading-snug" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>{noChange}</motion.p>}
    </div>
    {recap.focus.length > 0 && <motion.section className="mt-9" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
      <h3 className="text-[17px] font-semibold">Darauf achtest du</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {recap.focus.map((item) => <li key={item} className="flex gap-3 text-[15.5px] leading-snug">
          <span aria-hidden="true" className="mt-[7px] h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--recap-accent)' }} />{item}
        </li>)}
      </ul>
    </motion.section>}
    <div className="mt-auto pt-8" data-recap-interactive>
      <button type="button" className="recap-button w-full" style={{ background: '#f2ece0', color: '#16130f' }} onClick={onDone}>Fertig</button>
    </div>
  </div>;
}
