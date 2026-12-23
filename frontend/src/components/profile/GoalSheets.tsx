import { useState } from 'react';
import { saveGoals } from '../../api/api';
import type { GoalsData, GoalsInput } from '../../api/api';
import DateLine from '../form/DateLine';
import FormSheet from '../form/FormSheet';
import type { Feedback } from '../form/FormSheet';
import { useLast } from '../form/useLast';
import { Area, Group, NumberLine } from '../form/fields';
import Collapse from '../track/Collapse';
import { DIM, FAINT, HOT } from '../forge/workshop';
import { kg, numberText, parseNumber } from './format';

const MAX_RULES = 2000;
const DAY_MS = 86_400_000;

type SheetProps = { goals: GoalsData; onSaved: (goals: GoalsData) => void; onClose: () => void };

function useSave({ onSaved, onClose }: SheetProps) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const fail = (text: string) => setFeedback({ type: 'error', text });
  const save = async (payload: GoalsInput) => {
    if (!Object.keys(payload).length) { onClose(); return; }
    setSaving(true); setFeedback(null);
    try { onSaved(await saveGoals(payload)); }
    catch (caught: unknown) { fail(caught instanceof Error ? caught.message : 'Ziele konnten nicht gespeichert werden.'); setSaving(false); }
  };
  return { saving, feedback, fail, save };
}

/** Start and target weight with their dates. The start date is also where the weight chart begins. */
export function WeightGoalSheet(props: SheetProps) {
  const { goals: { weight }, onClose } = props;
  const [startKg, setStartKg] = useState(numberText(weight.start_kg));
  const [startDate, setStartDate] = useState(weight.start_date ?? '');
  const [targetKg, setTargetKg] = useState(numberText(weight.target_kg));
  const [targetDate, setTargetDate] = useState(weight.target_date ?? '');
  const { saving, feedback, fail, save } = useSave(props);

  const submit = () => {
    const start = parseNumber(startKg); const target = parseNumber(targetKg);
    if (Number.isNaN(start) || Number.isNaN(target)) { fail('Bitte nur Zahlen eingeben.'); return; }
    const payload: GoalsInput = {};
    if (startKg !== numberText(weight.start_kg) || startDate !== (weight.start_date ?? '')) {
      if ((start === null) !== !startDate) { fail('Startgewicht und Startdatum gehören zusammen.'); return; }
      payload.start_weight_kg = start; payload.start_date = startDate || null;
    }
    if (targetKg !== numberText(weight.target_kg)) payload.target_weight_kg = target;
    if (targetDate !== (weight.target_date ?? '')) payload.target_date = targetDate || null;
    void save(payload);
  };

  // What the goal means, while it is being set.
  const target = parseNumber(targetKg);
  const [now] = useState(() => Date.now());
  const weeks = targetDate ? (Date.parse(`${targetDate}T12:00:00`) - now) / DAY_MS / 7 : 0;
  const toGo = target != null && !Number.isNaN(target) && weight.current_kg != null ? target - weight.current_kg : null;
  const plan = toGo != null && weeks >= 1 && Math.abs(toGo) >= 0.1 ? { toGo, weeks: Math.round(weeks), rate: Math.abs(toGo) / weeks } : null;
  const shown = useLast(plan, plan !== null);

  return <FormSheet title="Gewichtsziel" onClose={onClose} onSave={submit} saving={saving} feedback={feedback}
    intro={weight.current_kg != null ? <>Aktuell wiegst du <span className="forge-number" style={{ color: HOT }}>{kg(weight.current_kg)} kg</span>.</> : undefined}>
    <Group title="Start" hint="Hier beginnt auch deine Gewichtskurve.">
      <NumberLine label="Gewicht" unit="kg" value={startKg} onChange={setStartKg} placeholder="64" />
      <DateLine label="Datum" value={startDate} onChange={setStartDate} clearLabel="Kein Datum" />
    </Group>
    <div>
      <Group title="Ziel">
        <NumberLine label="Gewicht" unit="kg" value={targetKg} onChange={setTargetKg} placeholder="60" />
        <DateLine label="Datum" value={targetDate} onChange={setTargetDate} clearLabel="Kein Datum" />
      </Group>
      <Collapse open={plan !== null}>{shown && <p className="px-1 pt-2.5 text-[13px] leading-relaxed" style={{ color: DIM }}>
        Noch <b className="forge-number" style={{ color: HOT }}>{kg(Math.abs(shown.toGo))} kg</b> {shown.toGo < 0 ? 'runter' : 'rauf'} in {shown.weeks} {shown.weeks === 1 ? 'Woche' : 'Wochen'}, also <b className="forge-number" style={{ color: HOT }}>{shown.rate.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg</b> pro Woche.
      </p>}</Collapse>
    </div>
  </FormSheet>;
}

const TARGETS = [
  { key: 'kcal', label: 'Kalorien', unit: 'kcal' }, { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Kohlenhydrate', unit: 'g' }, { key: 'fat', label: 'Fett', unit: 'g' },
] as const;
const LIMITS = [
  { key: 'sugar', label: 'Zucker höchstens', unit: 'g' }, { key: 'salt', label: 'Salz höchstens', unit: 'g' },
  { key: 'fiber', label: 'Ballaststoffe mindestens', unit: 'g' },
] as const;
type TargetKey = (typeof TARGETS)[number]['key'] | (typeof LIMITS)[number]['key'];

/** Calories and macros for every day from today on; sugar, salt and fiber are optional limits. */
export function DailyTargetsSheet(props: SheetProps) {
  const { goals, onClose } = props;
  const [initial] = useState(() => Object.fromEntries([...TARGETS, ...LIMITS].map(({ key }) => [key, numberText(goals.nutrition?.[key])])) as Record<TargetKey, string>);
  const [values, setValues] = useState(initial);
  const { saving, feedback, fail, save } = useSave(props);
  const parsed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, parseNumber(value)])) as Record<TargetKey, number | null>;

  const submit = () => {
    if (Object.values(parsed).some((value) => Number.isNaN(value))) { fail('Bitte nur Zahlen eingeben.'); return; }
    if (Object.keys(values).every((key) => values[key as TargetKey] === initial[key as TargetKey])) { void save({}); return; }
    if (TARGETS.some(({ key }) => parsed[key] === null)) { fail('Kalorien, Protein, Kohlenhydrate und Fett gehören zusammen.'); return; }
    void save({ kcal: parsed.kcal!, protein: parsed.protein!, carbs: parsed.carbs!, fat: parsed.fat!, sugar: parsed.sugar, salt: parsed.salt, fiber: parsed.fiber });
  };
  const set = (key: TargetKey) => (value: string) => setValues((current) => ({ ...current, [key]: value }));
  // The three macros carry energy of their own; it should come close to the calories above.
  const energy = parsed.protein && parsed.carbs && parsed.fat ? Math.round(parsed.protein * 4 + parsed.carbs * 4 + parsed.fat * 9) : 0;

  return <FormSheet title="Tagesziele" onClose={onClose} onSave={submit} saving={saving} feedback={feedback} intro="Gelten ab heute. Frühere Tage behalten ihre damaligen Ziele.">
    <Group title="Jeden Tag" hint={energy ? `Protein, Kohlenhydrate und Fett ergeben zusammen ${energy.toLocaleString('de-DE')} kcal.` : ' '}>
      {TARGETS.map((target) => <NumberLine key={target.key} label={target.label} unit={target.unit} value={values[target.key]} onChange={set(target.key)} placeholder="–" />)}
    </Group>
    <Group title="Grenzen" aside={<span className="text-[12px]" style={{ color: FAINT }}>optional</span>}>
      {LIMITS.map((limit) => <NumberLine key={limit.key} label={limit.label} unit={limit.unit} value={values[limit.key]} onChange={set(limit.key)} placeholder="–" />)}
    </Group>
  </FormSheet>;
}

/** Free-text rules the coach knows and keeps to. */
export function RulesSheet(props: SheetProps) {
  const { goals, onClose } = props;
  const [rules, setRules] = useState(goals.nutrition_rules ?? '');
  const { saving, feedback, save } = useSave(props);
  return <FormSheet label="Ernährungsregeln" title="Deine Regeln" onClose={onClose} saving={saving} feedback={feedback} intro="Der Coach kennt sie und hält sich daran."
    onSave={() => void save(rules !== (goals.nutrition_rules ?? '') ? { nutrition_rules: rules } : {})}>
    <div>
      <Area label="Ernährungsregeln" value={rules} rows={5} maxLength={MAX_RULES} onChange={setRules} placeholder="z. B. kein Alkohol unter der Woche, abends wenig Kohlenhydrate, samstags Cheat-Meal" />
      {rules.length > MAX_RULES * 0.8 && <p className="mt-1.5 text-right text-[11.5px] tabular-nums" style={{ color: FAINT }}>{rules.length} / {MAX_RULES}</p>}
    </div>
  </FormSheet>;
}
