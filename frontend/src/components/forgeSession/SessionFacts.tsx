import type { ForgeSession } from '../../api/api';
import { DIM } from './shared';

const HOT = '#ffd38f';

/** What was moved, in the same three numbers Home shows after the workout. */
export default function SessionFacts({ session, now, className = '' }: { session: ForgeSession; now: number; className?: string }) {
  const done = session.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed);
  const working = done.filter((set) => set.set_type === 'working');
  const volume = Math.round(working.reduce((sum, set) => sum + Math.max(0, set.actual_weight_kg ?? 0) * (set.actual_reps ?? 0), 0));
  const end = session.completed_at ? new Date(session.completed_at).getTime() : now;
  const minutes = Math.max(0, Math.round((end - new Date(session.started_at).getTime()) / 60_000));
  const facts: [string, string][] = [[`${volume.toLocaleString('de-DE')} kg`, 'bewegt'], [String(working.length), working.length === 1 ? 'Satz' : 'Sätze'], [String(minutes), 'Min.']];
  return <dl className={`flex flex-wrap gap-x-5 gap-y-1 ${className}`}>
    {facts.map(([value, label]) => <div key={label} className="flex items-baseline gap-1.5"><dd className="forge-number text-[20px]" style={{ color: HOT }}>{value}</dd><dt className="text-[12px]" style={{ color: DIM }}>{label}</dt></div>)}
  </dl>;
}
