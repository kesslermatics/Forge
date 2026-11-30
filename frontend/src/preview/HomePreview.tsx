import { useState } from 'react';
import { UserRound } from 'lucide-react';
import type { ConsistencyData, ForgeHome, ForgePlan, ForgeSession, TrackDay, WeightHistoryData, WeightHistoryEntry } from '../api/api';
import ConsistencyDots from '../components/home/ConsistencyDots';
import TrainingHero from '../components/home/TrainingHero';
import NutritionToday from '../components/home/NutritionToday';
import WeightGoalCard from '../components/home/WeightGoalCard';

/** Invented data only; this page never touches the API. */
// The chart marks the real today, so the invented days are laid out around it.
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const day = (offset: number) => {
  const date = new Date(`${TODAY}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const ROUTINE = {
  id: 'plan-push', name: 'Push A', description: 'Brust, Schultern, Trizeps. Schwer starten, sauber halten.', plan_type: 'workout',
  default_duration_minutes: 70, position: 0, has_image: false, exercises: Array.from({ length: 5 }, (_, index) => ({ id: `e${index}` })),
} as unknown as ForgePlan;

const ACTIVE = {
  id: 's-live', name: 'Push A', status: 'active',
  exercises: [{ sets: [true, true, true, false].map((completed) => ({ completed })) }, { sets: [true, false, false].map((completed) => ({ completed })) }],
} as unknown as ForgeSession;

/** Fourteen days of dots: tracked almost daily, trained three to four times a week. */
const consistency = (trainedToday: boolean): ConsistencyData => ({
  days: Array.from({ length: 14 }, (_, index) => ({ date: day(index - 13), nutrition: index !== 5, training: [1, 3, 5, 8, 10].includes(index) || (index === 13 && trainedToday) })),
  nutrition_streak_days: 8, training_streak_weeks: 6, training_sessions_this_week: 2, training_weekly_goal: 4,
});

const PLAN: ForgeHome['plan'] = {
  plan_id: 'plan-push',
  last: { date: day(-7), volume_kg: 8015, minutes: 68 },
  in_reach: [
    { exercise: 'Bankdrücken', record: { weight_kg: 82.5, reps: 6, e1rm_kg: 99, date: day(-21) }, last: { weight_kg: 80, reps: 7, e1rm_kg: 98.7, date: day(-7) }, beat: { weight_kg: 80, reps: 8 }, closeness: 0.997 },
    { exercise: 'Schulterdrücken an der Maschine', record: { weight_kg: 50, reps: 10, e1rm_kg: 66.7, date: day(-7) }, last: { weight_kg: 50, reps: 10, e1rm_kg: 66.7, date: day(-7) }, beat: { weight_kg: 50, reps: 11 }, closeness: 1 },
  ],
};

const RECOVERY: ForgeHome['recovery'] = [
  { muscle: 'Brust', charge: 38, sets_48h: 9, last_date: day(-1), full_in_hours: 50 },
  { muscle: 'Trizeps', charge: 46, sets_48h: 7.5, last_date: day(-1), full_in_hours: 40 },
  { muscle: 'Schultern', charge: 64, sets_48h: 4.5, last_date: day(-1), full_in_hours: 25 },
  { muscle: 'Rücken', charge: 83, sets_48h: 0, last_date: day(-3), full_in_hours: 9 },
];

type TrainingState = 'morning' | 'active' | 'done' | 'rest';
type WeightState = 'on_track' | 'behind' | 'almost';

const TRAINING: Record<TrainingState, { label: string; home: ForgeHome; routine: ForgePlan | null; active: ForgeSession | null; kcal: number }> = {
  morning: { label: 'Morgens, Trainingstag', home: { today: TODAY, plan: PLAN, done_today: [], recovery: RECOVERY }, routine: ROUTINE, active: null, kcal: 420 },
  active: { label: 'Training läuft', home: { today: TODAY, plan: PLAN, done_today: [], recovery: RECOVERY }, routine: ROUTINE, active: ACTIVE, kcal: 1180 },
  done: { label: 'Nach dem Training', home: { today: TODAY, plan: PLAN, done_today: [{ id: 's-done', name: 'Push A', volume_kg: 8460, sets: 17, minutes: 71, records: 2 }], recovery: RECOVERY }, routine: ROUTINE, active: null, kcal: 1730 },
  rest: { label: 'Ruhetag', home: { today: TODAY, plan: null, done_today: [], recovery: RECOVERY }, routine: null, active: null, kcal: 1890 },
};

/** Sixty days of morning weights: a steady trend plus water swings, deterministic. */
function weights(startKg: number, perWeek: number, todaySpike = 0): WeightHistoryEntry[] {
  return Array.from({ length: 60 }, (_, index) => {
    const offset = index - 59;
    const swing = Math.sin(index * 1.7) * 0.35 + Math.sin(index * 0.45) * 0.2 + (offset === 0 ? todaySpike : 0);
    return { date: day(offset), weight_kg: Math.round((startKg + (perWeek / 7) * index + swing) * 10) / 10 };
  }).filter((_, index) => index % 9 !== 4);
}

const WEIGHT: Record<WeightState, { label: string; entries: WeightHistoryEntry[]; goal: WeightHistoryData['goal'] }> = {
  on_track: { label: 'Auf Kurs', entries: weights(76.2, -0.45, 0.6), goal: { start_kg: 76.5, start_date: day(-60), target_kg: 70, target_date: day(40) } },
  behind: { label: 'Hinter dem Plan', entries: weights(76.2, -0.2), goal: { start_kg: 76.5, start_date: day(-60), target_kg: 70, target_date: day(40) } },
  almost: { label: 'Kurz vorm Ziel', entries: weights(73.6, -0.4), goal: { start_kg: 76.5, start_date: day(-120), target_kg: 69.5, target_date: day(30) } },
};

const trackDay = (kcal: number): TrackDay => ({
  totals: { kcal, protein: kcal * 0.075, carbs: kcal * 0.1, fat: kcal * 0.032, sugar: kcal * 0.02, fiber: kcal * 0.012, saturated: 8, salt: kcal * 0.0025 },
  goals: { kcal: 1800, protein: 145, carbs: 170, fat: 58, sugar: 50, salt: 6, fiber: 30 },
} as unknown as TrackDay);

function Tabs<T extends string>({ options, value, onChange }: { options: Record<T, { label: string }>; value: T; onChange: (value: T) => void }) {
  return <div className="flex flex-wrap gap-1.5">
    {(Object.keys(options) as T[]).map((key) => <button key={key} type="button" onClick={() => onChange(key)}
      className="tap rounded-full px-3 py-1.5 text-[12px] font-semibold"
      style={key === value ? { background: '#ffd38f', color: '#1d0f03' } : { border: '1px solid rgba(232,197,138,0.25)', color: '#f2ece0' }}>{options[key].label}</button>)}
  </div>;
}

/** /preview/home: the redesigned home screen in its states, with invented data. */
export default function HomePreview() {
  const [training, setTraining] = useState<TrainingState>('morning');
  const [weight, setWeight] = useState<WeightState>('on_track');
  const scenario = TRAINING[training];
  const body = WEIGHT[weight];
  const noop = () => undefined;
  const weighIn = <div className="card-forge p-4 text-[13px]" style={{ color: 'rgba(242,236,226,0.6)' }}>Gewicht eintragen (Eingabe wie bisher)</div>;
  const morning = training === 'morning';
  const trainingCard = <TrainingHero routine={scenario.routine} rotation={false} active={scenario.active} home={scenario.home} starting={false}
    onStart={noop} onAlternative={noop} onContinue={noop} onDiscard={noop} onStory={noop} />;
  const done = training === 'done';

  return <main className="min-h-dvh px-4 pb-16 pt-6" style={{ background: '#16130f', color: '#f2ece0' }}>
    <div className="mx-auto max-w-md space-y-4">
      <div className="space-y-2 rounded-2xl p-3" style={{ background: 'rgba(255,247,235,0.03)' }}>
        <Tabs options={TRAINING} value={training} onChange={setTraining} />
        <Tabs options={WEIGHT} value={weight} onChange={setWeight} />
      </div>
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px]" style={{ color: 'rgba(242,236,226,0.45)' }}>{morning ? 'Guten Morgen' : 'Servus'},</p>
          <h1 className="forge-display mt-1 truncate pb-0.5 text-[38px] leading-[1.02]">Alex</h1>
        </div>
        <ConsistencyDots data={consistency(training === 'done')} />
        <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ color: '#e8c58a', background: 'rgba(232,197,138,0.10)' }}><UserRound size={19} /></span>
      </header>
      {scenario.active && trainingCard}
      {morning && weighIn}
      {!scenario.active && !done && trainingCard}
      <NutritionToday day={trackDay(scenario.kcal)} onGoals={noop} onTrack={noop} />
      {done && trainingCard}
      {!morning && weighIn}
      <WeightGoalCard entries={body.entries} goal={body.goal} today={TODAY} onEditGoal={noop} />
    </div>
  </main>;
}
