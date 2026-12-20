import { useState } from 'react';
import { saveGoals } from '../../api/api';
import type { GoalsData, GoalsInput } from '../../api/api';
import { EditSheet, Field, INPUT, INPUT_STYLE } from './ui';
import { kg, numberText, parseNumber } from './format';
import type { Feedback } from './ui';
import { FAINT } from '../forge/workshop';

const MAX_RULES = 2000;

type SheetProps = { goals: GoalsData; onSaved: (goals: GoalsData) => void; onClose: () => void };

function useSave(onSaved: (goals: GoalsData) => void) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const save = async (payload: GoalsInput) => {
    if (!Object.keys(payload).length) { setFeedback({ type: 'success', text: 'Nichts geändert.' }); return; }
    setSaving(true); setFeedback(null);
    try { onSaved(await saveGoals(payload)); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Ziele konnten nicht gespeichert werden.' }); setSaving(false); }
  };
  return { saving, feedback, setFeedback, save };
}

/** Start and target weight with their dates. The start date is also where the weight chart begins. */
export function WeightGoalSheet({ goals, onSaved, onClose }: SheetProps) {
  const weight = goals.weight;
  const [startKg, setStartKg] = useState(numberText(weight.start_kg));
  const [startDate, setStartDate] = useState(weight.start_date ?? '');
  const [targetKg, setTargetKg] = useState(numberText(weight.target_kg));
  const [targetDate, setTargetDate] = useState(weight.target_date ?? '');
  const { saving, feedback, setFeedback, save } = useSave(onSaved);

  const submit = () => {
    const start = parseNumber(startKg); const target = parseNumber(targetKg);
    if (Number.isNaN(start) || Number.isNaN(target)) { setFeedback({ type: 'error', text: 'Bitte nur Zahlen eingeben.' }); return; }
    const payload: GoalsInput = {};
    if (startKg !== numberText(weight.start_kg) || startDate !== (weight.start_date ?? '')) {
      if ((start === null) !== !startDate) { setFeedback({ type: 'error', text: 'Startgewicht und Startdatum gehören zusammen.' }); return; }
      payload.start_weight_kg = start; payload.start_date = startDate || null;
    }
    if (targetKg !== numberText(weight.target_kg)) payload.target_weight_kg = target;
    if (targetDate !== (weight.target_date ?? '')) payload.target_date = targetDate || null;
    void save(payload);
  };

  const rate = weight.required_rate_kg_per_week;
  return <EditSheet label="Gewichtsziel" title="Gewichtsziel" onClose={onClose} onSave={submit} saving={saving} feedback={feedback}
    intro={weight.current_kg != null && weight.kg_to_go != null
      ? <>Aktuell <span className="forge-number">{kg(weight.current_kg)} kg</span>, noch <span className="forge-number">{kg(Math.abs(weight.kg_to_go))} kg</span>{rate != null && <>, also <span className="forge-number">{kg(Math.abs(rate))} kg</span> pro Woche</>}.</>
      : 'Der Startpunkt ist auch der Beginn deiner Gewichtskurve.'}>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Start" unit="kg"><input inputMode="decimal" value={startKg} onChange={(event) => setStartKg(event.target.value)} placeholder="z. B. 64" className={INPUT} style={INPUT_STYLE} /></Field>
      <Field label="am"><input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={INPUT} style={INPUT_STYLE} /></Field>
      <Field label="Ziel" unit="kg"><input inputMode="decimal" value={targetKg} onChange={(event) => setTargetKg(event.target.value)} placeholder="z. B. 60" className={INPUT} style={INPUT_STYLE} /></Field>
      <Field label="bis"><input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className={INPUT} style={INPUT_STYLE} /></Field>
    </div>
  </EditSheet>;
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
export function DailyTargetsSheet({ goals, onSaved, onClose }: SheetProps) {
  const initial = Object.fromEntries([...TARGETS, ...LIMITS].map(({ key }) => [key, numberText(goals.nutrition?.[key])])) as Record<TargetKey, string>;
  const [values, setValues] = useState(initial);
  const { saving, feedback, setFeedback, save } = useSave(onSaved);

  const submit = () => {
    const parsed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, parseNumber(value)])) as Record<TargetKey, number | null>;
    if (Object.values(parsed).some((value) => Number.isNaN(value))) { setFeedback({ type: 'error', text: 'Bitte nur Zahlen eingeben.' }); return; }
    if (Object.keys(values).every((key) => values[key as TargetKey] === initial[key as TargetKey])) { void save({}); return; }
    if (TARGETS.some(({ key }) => parsed[key] === null)) { setFeedback({ type: 'error', text: 'Kalorien, Protein, Kohlenhydrate und Fett gehören zusammen.' }); return; }
    void save({ kcal: parsed.kcal!, protein: parsed.protein!, carbs: parsed.carbs!, fat: parsed.fat!, sugar: parsed.sugar, salt: parsed.salt, fiber: parsed.fiber });
  };

  const input = (key: TargetKey, placeholder?: string) => <input inputMode="decimal" value={values[key]} placeholder={placeholder}
    onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} className={INPUT} style={INPUT_STYLE} />;

  return <EditSheet label="Tagesziele" title="Tagesziele" onClose={onClose} onSave={submit} saving={saving} feedback={feedback}
    intro="Gelten ab heute. Frühere Tage behalten ihre damaligen Ziele.">
    <div className="grid grid-cols-2 gap-3">
      {TARGETS.map((target) => <Field key={target.key} label={target.label} unit={target.unit}>{input(target.key)}</Field>)}
    </div>
    <p className="pt-1 text-[12px] leading-snug" style={{ color: FAINT }}>Optional, in Gramm: Zucker und Salz als Obergrenze, Ballaststoffe als Minimum.</p>
    <div className="grid grid-cols-3 gap-3">
      {LIMITS.map((limit) => <Field key={limit.key} label={limit.label.split(' ')[0]}>{input(limit.key, limit.key === 'fiber' ? 'min.' : 'max.')}</Field>)}
    </div>
  </EditSheet>;
}

/** Free-text rules the coach knows and keeps to. */
export function RulesSheet({ goals, onSaved, onClose }: SheetProps) {
  const [rules, setRules] = useState(goals.nutrition_rules ?? '');
  const { saving, feedback, save } = useSave(onSaved);
  return <EditSheet label="Ernährungsregeln" title="Deine Regeln" onClose={onClose} saving={saving} feedback={feedback}
    onSave={() => void save(rules !== (goals.nutrition_rules ?? '') ? { nutrition_rules: rules } : {})}
    intro="Der Coach kennt sie und hält sich daran.">
    <textarea value={rules} rows={6} maxLength={MAX_RULES} onChange={(event) => setRules(event.target.value.slice(0, MAX_RULES))} aria-label="Ernährungsregeln"
      placeholder="z. B. kein Alkohol unter der Woche, abends wenig Kohlenhydrate, samstags Cheat-Meal"
      className="w-full resize-none rounded-2xl px-3.5 py-3 text-[15px] pointer-coarse:text-[16px] leading-relaxed outline-none" style={INPUT_STYLE} />
    <p className="text-right text-[11px]" style={{ color: FAINT }}>{rules.length} / {MAX_RULES}</p>
  </EditSheet>;
}
