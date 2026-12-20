import { useRef, useState } from 'react';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import type { ForgeSessionExercise, ForgeSessionSet } from '../../api/api';
import { BORDER, DIM, ACCENT, SET_ROW_COLUMNS, TEXT, formatKg, haptic, stepWeight } from './shared';
import { SparkBurst } from './ForgeFx';
import { useSwipe } from '../forge/useSwipe';

const SWIPE_DELETE_THRESHOLD = 96;

interface Props {
  set: ForgeSessionSet;
  label: string;
  exercise: ForgeSessionExercise;
  active: boolean;
  readOnly: boolean;
  pending: boolean;
  justChecked: boolean;
  /** Set was just checked off and finished the exercise or set a record: spark level 1–5, else null. */
  burst: number | null;
  weightDraft: string | undefined;
  onActivate: () => void;
  onWeightInput: (raw: string) => void;
  onWeightPick: (value: number) => void;
  onWeightBlur: () => void;
  onReps: (value: number | null) => void;
  onToggle: () => void;
  onDelete: () => void;
  onToggleType: () => void;
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={(event) => { event.stopPropagation(); haptic(5); onClick(); }}
    className="tap flex h-11 w-7 shrink-0 items-center justify-center rounded-lg disabled:opacity-25"
    style={{ color: DIM }}
  >{children}</button>;
}

/**
 * One set: weight and reps with small −/+ steppers. The coach target is the placeholder,
 * so checking an untouched set logs exactly the target.
 */
export default function SetRow({
  set, label, exercise, active, readOnly, pending, justChecked, burst, weightDraft,
  onActivate, onWeightInput, onWeightPick, onWeightBlur, onReps, onToggle, onDelete, onToggleType,
}: Props) {
  const [leaving, setLeaving] = useState(false);
  const [armed, setArmed] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const warmup = set.set_type === 'warmup';
  const weightValue = weightDraft ?? (set.actual_weight_kg != null ? formatKg(set.actual_weight_kg) : '');
  const currentWeight = set.actual_weight_kg ?? set.target_weight_kg;
  const currentReps = set.actual_reps ?? set.target_reps;
  const bodyweight = exercise.equipment === 'none';
  const locked = readOnly || pending;
  const canSwipe = !locked;
  const weightDown = stepWeight(exercise, currentWeight, -1);
  const weightUp = stepWeight(exercise, currentWeight, 1);

  // Swipes may start anywhere on the row (also on fields and steppers); taps are unaffected because a
  // swipe only begins after a clear horizontal movement. A quick flick to the left deletes too.
  const swipe = useSwipe(surfaceRef, {
    direction: -1,
    threshold: SWIPE_DELETE_THRESHOLD,
    enabled: canSwipe,
    leave: true,
    onMove: (distance) => { if (stripRef.current) stripRef.current.style.opacity = distance > 0 ? '1' : '0'; },
    onArmed: (value) => { setArmed(value); if (value) haptic(8); },
    onDone: () => { haptic(15); setLeaving(true); },
    onCommit: onDelete,
  });

  const fieldStyle = { background: 'rgba(255,247,235,0.045)', border: '1px solid rgba(255,247,235,0.09)' };

  return <div className={`relative overflow-hidden rounded-2xl ${leaving ? 'forge-row-leave' : 'forge-row-enter'}`}>
    {canSwipe && <div ref={stripRef} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-end gap-2 pr-5 text-[12px] font-semibold" style={{ background: armed ? 'rgba(220,38,38,0.85)' : 'rgba(220,38,38,0.35)', color: '#fff1f2', opacity: 0, transition: 'background-color 0.15s' }}><Trash2 size={16} />Löschen</div>}
    <div
      ref={surfaceRef}
      {...swipe}
      onClick={() => { if (!active && !readOnly) onActivate(); }}
      className={`relative ${set.completed ? 'forge-set-done' : ''} ${justChecked ? 'forge-set-check' : ''}`}
      style={{
        touchAction: 'pan-y',
        // The set at work is the iron in the fire: a glowing ember edge shows where to continue.
        background: active && !set.completed ? 'linear-gradient(90deg, rgba(255,122,26,0.09), rgba(255,122,26,0.03))' : 'rgba(30,26,20,0.98)',
        border: `1px solid ${active && !set.completed ? 'rgba(255,140,50,0.6)' : BORDER}`,
        boxShadow: active && !set.completed ? '0 0 16px -5px rgba(255,122,26,0.55), inset 0 0 14px rgba(255,122,26,0.06)' : 'none',
        borderRadius: 16,
      }}
    >
      <div className="grid items-center gap-1.5 px-2 py-2" style={{ gridTemplateColumns: SET_ROW_COLUMNS }}>
        <button
          type="button"
          data-noswipe
          disabled={locked}
          onClick={(event) => { event.stopPropagation(); onToggleType(); }}
          aria-label={warmup ? 'Aufwärmsatz – tippen für Arbeitssatz' : `Arbeitssatz ${label} – tippen für Aufwärmsatz`}
          className="tap flex h-9 w-9 items-center justify-center rounded-xl text-[13px] font-semibold disabled:opacity-70 relative hit"
          style={{ color: warmup ? DIM : ACCENT, background: warmup ? 'rgba(255,247,235,0.07)' : 'rgba(255,160,77,0.08)', border: `1px solid ${warmup ? 'rgba(255,247,235,0.12)' : 'rgba(255,160,77,0.26)'}` }}
        >{warmup ? 'W' : label}</button>

        <div data-noswipe className="flex min-w-0 items-center rounded-xl" style={fieldStyle}>
          <StepButton label="Gewicht eine Stufe runter" disabled={locked || weightDown == null} onClick={() => { if (weightDown != null) onWeightPick(weightDown); }}><Minus size={14} /></StepButton>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Gewicht in kg</span>
            <input
              value={weightValue}
              disabled={locked}
              inputMode="decimal"
              enterKeyHint="next"
              onFocus={onActivate}
              onChange={(event) => onWeightInput(event.target.value)}
              onBlur={onWeightBlur}
              placeholder={set.target_weight_kg != null ? formatKg(set.target_weight_kg) : bodyweight ? 'BW' : 'kg'}
              className="h-11 w-full min-w-0 bg-transparent text-center text-[15px] pointer-coarse:text-[16px] font-semibold tabular-nums outline-none placeholder:font-medium placeholder:text-[rgba(242,236,226,0.4)]"
              style={{ color: TEXT }}
            />
          </label>
          <StepButton label="Gewicht eine Stufe hoch" disabled={locked || weightUp == null} onClick={() => { if (weightUp != null) onWeightPick(weightUp); }}><Plus size={14} /></StepButton>
        </div>

        <div data-noswipe className="flex min-w-0 items-center rounded-xl" style={fieldStyle}>
          <StepButton label="Eine Wiederholung weniger" disabled={locked || !currentReps || currentReps <= 1} onClick={() => onReps(Math.max(1, (currentReps ?? 1) - 1))}><Minus size={14} /></StepButton>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Wiederholungen</span>
            <input
              value={set.actual_reps ?? ''}
              disabled={locked}
              inputMode="numeric"
              enterKeyHint="done"
              onFocus={onActivate}
              onChange={(event) => {
                const raw = event.target.value.replace(/\D/g, '').slice(0, 3);
                onReps(raw ? Math.min(200, Number(raw)) : null);
              }}
              placeholder={set.target_reps != null ? String(set.target_reps) : 'Wdh.'}
              className="h-11 w-full min-w-0 bg-transparent text-center text-[15px] pointer-coarse:text-[16px] font-semibold tabular-nums outline-none placeholder:font-medium placeholder:text-[rgba(242,236,226,0.4)]"
              style={{ color: TEXT }}
            />
          </label>
          <StepButton label="Eine Wiederholung mehr" disabled={locked || (currentReps ?? 0) >= 200} onClick={() => onReps(Math.min(200, (currentReps ?? 0) + 1))}><Plus size={14} /></StepButton>
        </div>

        <div className="relative justify-self-end">
          <button
            type="button"
            data-noswipe
            disabled={locked}
            onClick={(event) => { event.stopPropagation(); onToggle(); }}
            aria-pressed={set.completed}
            aria-label={set.completed ? 'Satz wieder öffnen' : 'Satz abhaken'}
            className="tap flex h-11 w-11 items-center justify-center rounded-xl disabled:opacity-50"
            style={{ background: set.completed ? ACCENT : 'rgba(255,247,235,0.06)', color: set.completed ? '#16130f' : DIM, border: `1px solid ${set.completed ? ACCENT : 'rgba(255,247,235,0.1)'}` }}
          ><Check size={20} strokeWidth={2.6} /></button>
          {burst != null && <SparkBurst level={burst} />}
        </div>
      </div>
      {pending && <span className="sr-only">Wird gespeichert</span>}
    </div>
    {/* Without a swipe (keyboard, screen reader) a set can be deleted too. */}
    {canSwipe && <button type="button" className="sr-only" onClick={() => { haptic(15); setLeaving(true); window.setTimeout(onDelete, 170); }}>
      {warmup ? 'Aufwärmsatz löschen' : `Satz ${label} löschen`}
    </button>}
  </div>;
}
