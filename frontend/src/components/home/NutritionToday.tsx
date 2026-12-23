import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, Plus, Target, UtensilsCrossed } from 'lucide-react';
import type { TrackDay } from '../../api/api';
import { haptic } from '../navigation';
import { MacroPills } from '../track/shared';
import { CARBS, DIM, FAT, GOLD_LIGHT, GOLD_METAL, ON_GOLD, PROTEIN, SAND, TEXT } from '../track/trackUtils';
import { FIBER, OVER, SALT, SUGAR, TRACK } from '../nutrition/overviewUtils';
import { useDayInGoal } from '../track/moments';
import { DayGoalBadge } from '../track/shared';
import Dictation, { type DictationNote } from '../track/Dictation';
import RollingNumber from '../track/RollingNumber';
import { tidySpoken } from '../track/dictation';
import { useQuickAdd, useQuickWrites } from '../track/quickAdd';
import { canRecord } from '../track/recorder';
import QuickAddPanel from './QuickAddPanel';
import QuickTextSheet from './QuickTextSheet';

const MID = 'rgba(242,236,226,0.72)';
/** Above this share of the calorie goal the bar turns copper. */
const OVER_SHARE = 1.05;
const HINT_MS = 8000;
const HOW = 'Gedrückt halten und sagen, was du gegessen hast, zum Beispiel „morgens 50 g Haferflocken, mittags ein Döner“.';

function MacroBar({ label, current, goal, color, limit = false, decimals = 0 }: { label: string; current: number; goal: number; color: string; limit?: boolean; decimals?: number }) {
  const share = goal > 0 ? Math.min(current / goal, 1) : 0;
  const over = limit && current > goal;
  return <div>
    <div className="mb-1 flex items-baseline justify-between">
      <span className="text-[11px]" style={{ color: DIM }}>{label}</span>
      <span className="text-[11px] tabular-nums" style={{ color: MID }}>
        <span style={{ color: over ? OVER : undefined }}>{current.toFixed(decimals)}</span><span style={{ color: DIM }}>{limit ? ' von max. ' : '/'}{goal}g</span>
      </span>
    </div>
    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: TRACK }}>
      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: over ? OVER : color, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
    </div>
  </div>;
}

const ignore = () => undefined;

/** Today's food on the home screen, in the calm gold of the nutrition pages: the calories fill up, then the macros. */
export default function NutritionToday({ day, onGoals, onTrack, onEaten }: {
  day: TrackDay;
  onGoals: () => void;
  onTrack: () => void;
  /** Something said or typed here has changed the diary. */
  onEaten?: () => void;
}) {
  const quick = useQuickAdd();
  const [canSpeak] = useState(canRecord);
  const [note, setNote] = useState<DictationNote | null>(null);
  const voice = canSpeak && quick !== null;
  const busy = quick?.stage === 'reading' || quick?.stage === 'saving';
  /** The text the open sheet starts with; null while it is closed. */
  const [typing, setTyping] = useState<string | null>(null);
  /** A text that was typed and not sent is still there the next time. */
  const draft = useRef('');
  const chat = useRef<HTMLButtonElement>(null);
  useQuickWrites(() => onEaten?.());
  useEffect(() => {
    if (note?.tone !== 'hint') return;
    const timer = window.setTimeout(() => setNote(null), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [note]);
  const goals = day.goals ?? null;
  const kcal = Math.round(day.totals.kcal);
  const share = goals ? day.totals.kcal / (goals.kcal || 1) : 0;
  const left = goals ? Math.round(goals.kcal - day.totals.kcal) : 0;
  const over = share > OVER_SHARE;
  const inGoal = useDayInGoal(day.date, day.totals, goals);
  return <section className="card-forge forge-anim forge-d1 relative overflow-hidden p-5" aria-label="Ernährung heute" style={{ borderColor: inGoal.reached ? `${SAND}66` : 'rgba(239,192,98,0.18)', background: 'linear-gradient(180deg, rgba(239,192,98,0.055), rgba(255,247,235,0.02) 60%)' }}>
    {inGoal.sweep && <span aria-hidden="true" className="track-gold-sweep pointer-events-none absolute inset-0" />}
    <div className="smart-actions quick-actions -mt-1 mb-2.5" data-voice={voice}>
      <div className="flex h-10 min-w-0 items-center gap-2">
        <p className="flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: SAND }}><UtensilsCrossed size={12} className="shrink-0 max-[379px]:hidden" />Ernährung<span className="max-[429px]:hidden">heute</span></p>
        <button type="button" onClick={onTrack} className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-[12px] font-semibold relative hit" style={{ color: ON_GOLD, background: GOLD_METAL }}>
          <Plus size={15} />Tracken
        </button>
        {quick && <button ref={chat} type="button" aria-label="Essen eintippen" aria-haspopup="dialog" aria-disabled={busy || undefined}
          onClick={() => { if (busy) return; haptic('tap'); setNote(null); setTyping(draft.current); }} className="quick-chat tap hit relative"><MessageSquareText size={18} /></button>}
      </div>
      {voice && <Dictation active={!busy} hint={HOW} onNote={setNote} onBusy={ignore} onText={(spoken) => quick.say(tidySpoken(spoken), day.slots)} />}
    </div>

    <div className="flex items-end justify-between gap-3">
      <p className="forge-number min-w-0 whitespace-nowrap text-[40px]" style={{ color: TEXT }}>
        <RollingNumber value={kcal} />
        <span className="ml-1.5 text-[14px] font-normal tracking-normal" style={{ color: DIM }}>{goals ? <>/ {goals.kcal.toLocaleString('de-DE')}<span className="max-[379px]:hidden"> kcal</span></> : 'kcal'}</span>
      </p>
      {inGoal.reached ? <DayGoalBadge /> : <button type="button" onClick={onGoals} className="tap mb-0.5 flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11.5px] tabular-nums relative hit" style={{ color: goals ? (over ? OVER : GOLD_LIGHT) : SAND, background: 'rgba(239,192,98,0.08)' }}>
        <Target size={12} />{goals ? (left >= 0 ? `${left.toLocaleString('de-DE')} übrig` : `${(-left).toLocaleString('de-DE')} drüber`) : 'Ziele festlegen'}
      </button>}
    </div>

    {goals ? <>
      <div className="mb-5 mt-3 h-2 overflow-hidden rounded-full" style={{ background: TRACK }}>
        <div className="h-full rounded-full" style={{
          width: `${Math.min(share, 1) * 100}%`,
          background: over ? OVER : `linear-gradient(90deg, ${SAND}, ${GOLD_LIGHT})`,
          transition: 'width 1s cubic-bezier(0.22,1,0.36,1)',
        }} />
      </div>
      {quick && <QuickAddPanel quick={quick} note={note} className="pb-5" />}
      <div className="space-y-3">
        <MacroBar label="Protein" current={day.totals.protein} goal={goals.protein} color={PROTEIN} />
        <MacroBar label="Carbs" current={day.totals.carbs} goal={goals.carbs} color={CARBS} />
        <MacroBar label="Fett" current={day.totals.fat} goal={goals.fat} color={FAT} />
        {goals.sugar != null && <MacroBar label="Zucker" current={day.totals.sugar} goal={goals.sugar} color={SUGAR} limit />}
        {goals.salt != null && <MacroBar label="Salz" current={day.totals.salt} goal={goals.salt} color={SALT} limit decimals={1} />}
        {goals.fiber != null && <MacroBar label="Ballaststoffe" current={day.totals.fiber ?? 0} goal={goals.fiber} color={FIBER} />}
      </div>
    </> : <>{quick && <QuickAddPanel quick={quick} note={note} className="pt-4" />}<div className="mt-4"><MacroPills totals={day.totals} /></div></>}
    {quick && typing !== null && <QuickTextSheet draft={typing} anchor={() => chat.current && { element: chat.current, kind: 'button' }} onDraft={(text) => { draft.current = text; }}
      onSend={(text) => { draft.current = ''; setTyping(null); quick.say(text, day.slots); }} onClose={() => setTyping(null)} />}
  </section>;
}
