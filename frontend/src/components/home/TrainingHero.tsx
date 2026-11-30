import { Dumbbell, Flame, Hammer, Loader2, Moon, Trophy } from 'lucide-react';
import type { ForgeHome, ForgePlan, ForgeSession } from '../../api/api';
import ForgePlanImagePreview from '../ForgePlanImagePreview';
import { heatColor } from '../forgeSession/heat';
import { FORGE_BUTTON } from '../forgeSession/shared';

const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.52)';
const BORDER = 'rgba(232,197,138,0.12)';
const HOT = '#ffd38f';

const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: value % 1 ? 1 : 0 });
const set = (weight: number | null, reps: number) => (weight ? `${kg(weight)} × ${reps}` : `${reps} Wdh.`);
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const weekday = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');

function Label({ children, color = '#ffb35c' }: { children: React.ReactNode; color?: string }) {
  return <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color }}>{children}</p>;
}

/** A training in progress: the card glows as hot as the session is far. */
function ActiveCard({ session, onContinue, onDiscard, busy }: { session: ForgeSession; onContinue: () => void; onDiscard: () => void; busy: boolean }) {
  const sets = session.exercises.flatMap((exercise) => exercise.sets);
  const done = sets.filter((item) => item.completed).length;
  const progress = sets.length ? done / sets.length : 0;
  return <section className="card-forge forge-anim forge-d1 p-5" aria-label="Laufendes Training" style={{
    borderColor: heatColor(0.35 + progress * 0.5, 0.6), boxShadow: `0 0 ${14 + progress * 26}px -8px ${heatColor(0.4 + progress * 0.5, 0.6)}`,
  }}>
    <Label><Flame size={12} />Läuft gerade</Label>
    <h2 className="forge-display mt-2 text-[34px]" style={{ color: heatColor(0.75 + progress * 0.25) }}>{session.name}</h2>
    <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.07)' }}>
      <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: `linear-gradient(90deg, ${heatColor(0.2)}, ${heatColor(0.15 + progress * 0.85)})` }} />
    </div>
    <p className="mt-2 text-[12px] tabular-nums" style={{ color: DIM }}>{done}/{sets.length} Sätze · sicher gespeichert</p>
    <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
      <button type="button" onClick={onContinue} className="tap flex h-12 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold" style={FORGE_BUTTON}><Dumbbell size={16} />Fortsetzen</button>
      <button type="button" onClick={onDiscard} disabled={busy} className="tap h-12 rounded-xl px-4 text-[12px] font-medium disabled:opacity-50" style={{ color: DIM, border: `1px solid ${BORDER}` }}>Verwerfen</button>
    </div>
  </section>;
}

/** Today's routine with what there is to beat: the same session last time and records one small step away. */
function PlannedCard({ routine, label, plan, starting, onStart, onAlternative }: {
  routine: ForgePlan; label: string; plan: ForgeHome['plan']; starting: boolean; onStart: () => void; onAlternative: () => void;
}) {
  const course = routine.plan_type === 'course';
  const meta = course
    ? `Kurs · ${routine.default_duration_minutes} Min. · ohne Tracking`
    : `${routine.exercises.length} Übungen${routine.default_duration_minutes ? ` · ca. ${routine.default_duration_minutes} Min.` : ''}`;
  const last = plan?.last;
  const inReach = plan?.in_reach ?? [];
  return <section className="card-forge forge-anim forge-d1 relative overflow-hidden p-5" aria-label="Training heute" style={{ borderColor: 'rgba(255,154,60,0.28)' }}>
    <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(255,122,26,0.16), transparent)' }} />
    <div className="relative flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <Label><Hammer size={12} />{label}</Label>
        <h2 className="forge-display mt-2 text-[36px]" style={{ color: HOT }}>{routine.name}</h2>
        {routine.description?.trim() && <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.72)' }}>{routine.description.trim()}</p>}
        <p className="mt-1.5 text-[12px]" style={{ color: DIM }}>{meta}</p>
      </div>
      {routine.has_image && <ForgePlanImagePreview plan={routine} className="h-16 w-16 shrink-0 rounded-xl" />}
    </div>

    {!course && (last || inReach.length > 0) && <div className="relative mt-4 rounded-2xl p-3.5" style={{ background: 'rgba(255,122,26,0.06)', border: '1px solid rgba(255,154,60,0.18)' }}>
      {last && <p className="text-[12.5px] leading-snug" style={{ color: 'rgba(242,236,226,0.78)' }}>
        <span style={{ color: DIM }}>Zu schlagen · {weekday(last.date)}, {shortDate(last.date)}: </span>
        <span className="font-semibold tabular-nums" style={{ color: TEXT }}>{kg(last.volume_kg)} kg</span>
        {last.minutes > 0 && <span style={{ color: DIM }}> in {last.minutes} Min.</span>}
      </p>}
      {inReach.length > 0 && <>
        <p className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] ${last ? 'mt-3' : ''}`} style={{ color: '#ffb35c' }}><Trophy size={11} />Rekord in Reichweite</p>
        <ul className="mt-1.5 flex flex-col gap-2">
          {inReach.map((item) => <li key={item.exercise} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="line-clamp-2 text-[13.5px] font-semibold leading-snug" style={{ color: TEXT }}>{item.exercise}</p>
              <p className="text-[11.5px] tabular-nums" style={{ color: DIM }}>Rekord {set(item.record.weight_kg, item.record.reps)} · zuletzt {set(item.last.weight_kg, item.last.reps)}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="forge-display text-[24px]" style={{ color: HOT, textShadow: '0 0 12px rgba(255,170,60,0.45)' }}>{set(item.beat.weight_kg, item.beat.reps)}</p>
              <p className="text-[10.5px]" style={{ color: '#ffb35c' }}>wäre Rekord</p>
            </div>
          </li>)}
        </ul>
      </>}
    </div>}

    <button type="button" onClick={onStart} disabled={starting} className="tap relative mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:opacity-70" style={FORGE_BUTTON}>
      {starting ? <Loader2 size={16} className="animate-spin" /> : <Dumbbell size={16} />}{course ? 'Kurs als erledigt markieren' : 'Training starten'}
    </button>
    <button type="button" onClick={onAlternative} disabled={starting} className="tap relative mt-1.5 w-full rounded-xl py-2.5 text-[11.5px] font-medium" style={{ color: DIM, border: `1px solid ${BORDER}` }}>Alternatives Training</button>
  </section>;
}

/** After training: what was forged today and the way back into its story. */
function DoneCard({ done, onStory, onAlternative }: { done: ForgeHome['done_today']; onStory: (id: string) => void; onAlternative: () => void }) {
  const last = done[done.length - 1];
  const volume = done.reduce((sum, item) => sum + item.volume_kg, 0);
  const records = done.reduce((sum, item) => sum + item.records, 0);
  const facts: [string, string][] = [[`${kg(volume)} kg`, 'bewegt'], [String(done.reduce((sum, item) => sum + item.sets, 0)), 'Sätze'], [String(done.reduce((sum, item) => sum + item.minutes, 0)), 'Min.']];
  return <section className="card-forge forge-anim forge-d1 p-5" aria-label="Heute trainiert" style={{ borderColor: 'rgba(255,200,97,0.35)', boxShadow: '0 0 30px -12px rgba(255,170,60,0.45)' }}>
    <Label color={HOT}><Hammer size={12} />Heute geschmiedet</Label>
    <h2 className="forge-display mt-2 text-[34px]" style={{ color: TEXT }}>{done.map((item) => item.name).join(' + ')}</h2>
    <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
      {facts.map(([value, label]) => <div key={label} className="flex items-baseline gap-1.5"><dd className="forge-display text-[24px]" style={{ color: HOT }}>{value}</dd><dt className="text-[12px]" style={{ color: DIM }}>{label}</dt></div>)}
      {records > 0 && <div className="flex items-baseline gap-1.5"><dd className="forge-display text-[24px]" style={{ color: '#ffb35c', textShadow: '0 0 12px rgba(255,140,40,0.6)' }}>{records}</dd><dt className="text-[12px]" style={{ color: '#ffb35c' }}>{records === 1 ? 'Rekord' : 'Rekorde'}</dt></div>}
    </dl>
    <button type="button" onClick={() => onStory(last.id)} className="tap mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold" style={{ color: HOT, background: 'linear-gradient(160deg, #3a1d0c, #1d120a)', border: '1px solid rgba(255,170,80,0.4)' }}><Hammer size={16} />Trainings-Story ansehen</button>
    <button type="button" onClick={onAlternative} className="tap mt-1.5 w-full rounded-xl py-2.5 text-[11.5px] font-medium" style={{ color: DIM, border: `1px solid ${BORDER}` }}>Noch ein Training</button>
  </section>;
}

const STEEL = '#9cc4dc';

/** A rest day as cooling steel: which muscles are still recovering from the last sessions, and which are ready. */
function RestCard({ recovery, onAlternative }: { recovery: ForgeHome['recovery']; onAlternative: () => void }) {
  const recovering = recovery.filter((item) => item.ready_in_hours > 0);
  const ready = recovery.filter((item) => item.ready_in_hours === 0);
  return <section className="card-forge forge-anim forge-d1 p-5" aria-label="Ruhetag" style={{ background: 'linear-gradient(160deg, rgba(19,35,48,0.75), rgba(19,35,48,0.3))', borderColor: 'rgba(156,196,220,0.22)' }}>
    <Label color={STEEL}><Moon size={12} />Ruhetag</Label>
    <h2 className="forge-display mt-2 text-[34px]" style={{ color: '#e3edf3' }}>Das Eisen kühlt ab</h2>
    <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'rgba(227,237,243,0.7)' }}>Muskeln wachsen in der Pause, nicht im Training.</p>
    {recovering.length > 0 && <ul className="mt-4 flex flex-col gap-3" aria-label="Erholt sich noch">
      {recovering.map((item) => {
        const share = item.hours_ago / (item.hours_ago + item.ready_in_hours);
        return <li key={item.muscle}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="font-semibold" style={{ color: '#e3edf3' }}>{item.muscle}</span>
            <span className="tabular-nums" style={{ color: 'rgba(227,237,243,0.6)' }}>{kg(item.sets)} Sätze am {weekday(item.date)} · noch ca. {item.ready_in_hours} h</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(227,237,243,0.08)' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(6, share * 100)}%`, background: `linear-gradient(90deg, ${STEEL}, #8fe0b5)` }} />
          </div>
        </li>;
      })}
    </ul>}
    <p className="mt-4 text-[12.5px] leading-relaxed" style={{ color: 'rgba(227,237,243,0.7)' }}>
      {ready.length > 0
        ? <><span className="font-semibold" style={{ color: '#8fe0b5' }}>Wieder bereit: </span>{ready.map((item) => item.muscle).join(', ')}</>
        : recovering.length === 0 ? 'Alles erholt. Ein guter Tag für einen Spaziergang oder lockeres Cardio.' : null}
    </p>
    {recovery.length > 0 && <p className="mt-2 text-[10.5px]" style={{ color: 'rgba(227,237,243,0.4)' }}>Faustregel: 36–72 Stunden je nach Satzzahl.</p>}
    <button type="button" onClick={onAlternative} className="tap mt-4 w-full rounded-xl py-2.5 text-[12px] font-medium" style={{ color: 'rgba(227,237,243,0.75)', border: '1px solid rgba(156,196,220,0.25)' }}>Trotzdem trainieren</button>
  </section>;
}

/**
 * The training card on the home screen, in four states: a session in progress, today's routine with what
 * there is to beat, what was forged today, or a rest day with the recovery of the muscles.
 */
export default function TrainingHero({ routine, rotation, active, home, starting, onStart, onAlternative, onContinue, onDiscard, onStory }: {
  routine: ForgePlan | null;
  /** In rotation mode the routine is "next", not "today". */
  rotation: boolean;
  active: ForgeSession | null;
  home: ForgeHome | null;
  starting: boolean;
  onStart: (routine: ForgePlan) => void;
  onAlternative: () => void;
  onContinue: () => void;
  onDiscard: () => void;
  onStory: (sessionId: string) => void;
}) {
  if (active) return <ActiveCard session={active} onContinue={onContinue} onDiscard={onDiscard} busy={starting} />;
  if (home?.done_today.length) return <DoneCard done={home.done_today} onStory={onStory} onAlternative={onAlternative} />;
  if (routine) return <PlannedCard routine={routine} label={rotation ? 'Als Nächstes' : 'Heute dran'} plan={home?.plan?.plan_id === routine.id ? home.plan : null} starting={starting} onStart={() => onStart(routine)} onAlternative={onAlternative} />;
  return <RestCard recovery={home?.recovery ?? []} onAlternative={onAlternative} />;
}
