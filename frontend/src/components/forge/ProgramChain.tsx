import type { ReactNode } from 'react';
import { Check, Play, Trophy } from 'lucide-react';
import type { ForgePlan, ForgePlanOverview, ForgeProgram } from '../../api/api';
import { warmOn } from '../../loading/pages';
import ForgePlanImagePreview from '../ForgePlanImagePreview';
import { FORGE_BUTTON } from '../forgeSession/shared';
import { estimateMinutes, relativeDays } from './labels';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT } from './workshop';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
/** Monday = 0, like the program's weekdays. */
const todayIndex = () => (new Date().getDay() + 6) % 7;

type Stats = ForgePlanOverview['days'][string] | undefined;
interface DayProps {
  plan: ForgePlan;
  stats: Stats;
  starting: boolean;
  /** Something is being started: the other days wait. */
  busy: boolean;
  onOpen: () => void;
  onStart: () => void;
}

const isCourse = (plan: ForgePlan) => plan.plan_type === 'course';

function factsOf(plan: ForgePlan) {
  if (isCourse(plan)) return `Kurs · ${plan.default_duration_minutes} Min.`;
  const rows = plan.exercises.map((entry) => ({
    warmups: entry.sets.filter((set) => set.set_type === 'warmup').length,
    workings: entry.sets.filter((set) => set.set_type === 'working').length,
  }));
  return `${plan.exercises.length} Übungen · ${estimateMinutes(rows)} Min.`;
}
const lastOf = (stats: Stats) => relativeDays(stats?.last_date ? `${stats.last_date}T12:00:00` : null);

function Records({ stats }: { stats: Stats }) {
  const count = stats?.records_28d ?? 0;
  if (!count) return null;
  return <span className="inline-flex shrink-0 items-center gap-1 font-semibold" style={{ color: EMBER }} aria-label={`${count} Rekorde in 4 Wochen`} title="Rekorde in 4 Wochen"><Trophy size={12} />{count}</span>;
}

/** The day whose turn it is: the only card of the list, with its picture and the start. */
function NextDay({ plan, stats, starting, busy, when, onOpen, onStart }: DayProps & { when: string }) {
  const last = lastOf(stats);
  return <article className="overflow-hidden rounded-[22px] p-3.5" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.17), rgba(255,247,235,0.025) 75%)', border: '1px solid rgba(255,154,60,0.42)', boxShadow: '0 0 30px -12px rgba(255,122,26,0.65)' }}>
    <button type="button" onClick={onOpen} {...warmOn(`/forge/days/${plan.id}`)} className="tap flex w-full items-center gap-3.5 text-left">
      {plan.has_image && <ForgePlanImagePreview plan={plan} fit="natural" className="flex h-[104px] max-w-[96px] items-center" imageClassName="rounded-[10px]" />}
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>{when}</span>
        <span className="forge-display mt-0.5 line-clamp-2 text-[28px]" style={{ color: HOT }}>{plan.name}</span>
        <span className="mt-1 block text-[12.5px] tabular-nums" style={{ color: DIM }}>{factsOf(plan)}</span>
        <span className="mt-0.5 flex items-center gap-2.5 text-[12.5px] tabular-nums" style={{ color: DIM }}>{last ? `Zuletzt ${last}` : 'Noch nie trainiert'}<Records stats={stats} /></span>
      </span>
    </button>
    <button type="button" onClick={onStart} aria-busy={starting || undefined} disabled={busy && !starting} className="tap forge-start mt-3.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14.5px] font-semibold disabled:opacity-50" style={FORGE_BUTTON}>
      {isCourse(plan) ? <Check size={17} strokeWidth={2.6} /> : <Play size={15} fill="currentColor" />}{isCourse(plan) ? 'Als erledigt markieren' : 'Training starten'}
    </button>
  </article>;
}

/** Any other day: one calm line that opens it, and a key to start it anyway. */
function DayLine({ plan, stats, starting, busy, onOpen, onStart, faded = false }: DayProps & { faded?: boolean }) {
  const last = lastOf(stats);
  return <div className="flex items-center gap-2">
    <button type="button" onClick={onOpen} {...warmOn(`/forge/days/${plan.id}`)} className="tap flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-1.5 text-left">
      {plan.has_image && <ForgePlanImagePreview plan={plan} fit="cover" className={`h-[52px] w-[39px] rounded-[8px] ${faded ? 'opacity-55' : ''}`} />}
      <span className="min-w-0 flex-1">
        <span className="forge-display line-clamp-1 pb-[2px] text-[21px]" style={{ color: faded ? DIM : TEXT }}>{plan.name}</span>
        <span className="mt-0.5 flex items-center gap-2 text-[12px] tabular-nums" style={{ color: DIM }}><span className="truncate">{factsOf(plan)}{last ? ` · ${last}` : ''}</span><Records stats={stats} /></span>
      </span>
    </button>
    <button type="button" onClick={onStart} aria-busy={starting || undefined} disabled={busy && !starting} aria-label={isCourse(plan) ? `${plan.name} als erledigt markieren` : `${plan.name} starten`}
      className="tap forge-start flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ color: HOT, background: 'rgba(255,154,60,0.09)', border: `1px solid ${EMBER_BORDER}` }}>
      {isCourse(plan) ? <Check size={17} strokeWidth={2.4} /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
    </button>
  </div>;
}

type Tone = 'next' | 'done' | 'waiting' | 'rest';
const MARK: Record<Tone, React.CSSProperties> = {
  next: { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)', boxShadow: '0 0 14px rgba(255,140,40,0.65)' },
  done: { color: DIM, background: '#2a241c', border: '1px solid rgba(255,247,235,0.12)' },
  waiting: { color: TEXT, background: '#211b14', border: `1px solid ${EMBER_BORDER}` },
  rest: { color: FAINT, background: '#1b1711', border: '1px solid rgba(255,247,235,0.07)' },
};

/** A link of the chain: the mark on the line and what belongs to it. */
function Link({ mark, tone, children }: { mark: ReactNode; tone: Tone; children: ReactNode }) {
  return <li className="grid grid-cols-[28px_minmax(0,1fr)] items-center gap-3 py-1" aria-current={tone === 'next' ? 'step' : undefined}>
    <span className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums" style={MARK[tone]}>{mark}</span>
    {children}
  </li>;
}

interface Props {
  program: ForgeProgram;
  days: ForgePlanOverview['days'] | undefined;
  /** The place in the list that is being started. */
  startingKey: string | null;
  onOpen: (plan: ForgePlan) => void;
  onStart: (plan: ForgePlan, key: string) => void;
}

/**
 * The program as one chain, every day exactly once at its place: what is done this round has cooled down, the next
 * day glows as a card with its start, the rest waits. A weekly plan runs from Monday to Sunday, rest days included.
 */
export default function ProgramChain({ program, days, startingKey, onOpen, onStart }: Props) {
  const day = (plan: ForgePlan, key: string): DayProps => ({
    plan, stats: days?.[plan.id], starting: startingKey === key, busy: startingKey !== null,
    onOpen: () => onOpen(plan), onStart: () => onStart(plan, key),
  });
  const line = <span aria-hidden="true" className="absolute bottom-5 left-[13.5px] top-5 w-px" style={{ background: 'linear-gradient(rgba(255,154,60,0.45), rgba(255,154,60,0.1))' }} />;

  if (program.mode === 'weekly') {
    const today = todayIndex();
    const week = WEEKDAYS.map((_, weekday) => program.routines.find((routine) => (routine.weekdays ?? []).includes(weekday))?.plan ?? null);
    const todayIso = new Date().toLocaleDateString('sv-SE');
    const trainedToday = (plan: ForgePlan) => days?.[plan.id]?.last_date === todayIso;
    const next = [0, 1, 2, 3, 4, 5, 6].map((offset) => (today + offset) % 7).find((weekday) => week[weekday] && !(weekday === today && trainedToday(week[weekday]!)));
    return <ol className="relative" aria-label="Trainingswoche">
      {line}
      {week.map((plan, weekday) => {
        const key = `day-${weekday}`;
        const tone: Tone = weekday === next ? 'next' : !plan ? 'rest' : weekday === today && trainedToday(plan) ? 'done' : 'waiting';
        return <Link key={key} mark={tone === 'done' ? <Check size={13} strokeWidth={2.6} /> : WEEKDAYS[weekday]} tone={tone}>
          {plan ? (tone === 'next' ? <NextDay {...day(plan, key)} when={weekday === today ? 'Heute' : `Am ${WEEKDAY_NAMES[weekday]}`} /> : <DayLine {...day(plan, key)} faded={tone === 'done'} />)
            : <p className="flex min-h-9 items-center text-[13px]" style={{ color: FAINT }}>Ruhetag{weekday === today && <span className="ml-2 text-[11px] font-semibold" style={{ color: DIM }}>heute</span>}</p>}
        </Link>;
      })}
    </ol>;
  }

  const next = program.routines.length ? program.rotation_cursor % program.routines.length : 0;
  return <ol className="relative" aria-label="Reihenfolge der Trainingstage">
    {program.routines.length > 1 && line}
    {program.routines.map((routine, index) => {
      const tone: Tone = index === next ? 'next' : index < next ? 'done' : 'waiting';
      return <Link key={routine.id} mark={tone === 'done' ? <Check size={13} strokeWidth={2.6} /> : index + 1} tone={tone}>
        {tone === 'next' ? <NextDay {...day(routine.plan, routine.id)} when="Als Nächstes" /> : <DayLine {...day(routine.plan, routine.id)} faded={tone === 'done'} />}
      </Link>;
    })}
  </ol>;
}

/** Days that are not part of the program (or all of them, while there is none). */
export function LooseDays({ plans, days, startingKey, onOpen, onStart }: Omit<Props, 'program'> & { plans: ForgePlan[] }) {
  return <ul className="divide-y divide-[rgba(255,154,60,0.12)]">
    {plans.map((plan) => <li key={plan.id}><DayLine plan={plan} stats={days?.[plan.id]} starting={startingKey === plan.id} busy={startingKey !== null} onOpen={() => onOpen(plan)} onStart={() => onStart(plan, plan.id)} /></li>)}
  </ul>;
}
