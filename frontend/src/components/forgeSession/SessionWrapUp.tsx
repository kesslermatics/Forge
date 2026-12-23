import type { Ref } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { ForgePlanChanges, ForgeSession } from '../../api/api';
import { Area, Group, Segment, SwitchLine } from '../form/fields';
import ActionButton from '../track/ActionButton';
import Collapse from '../track/Collapse';
import SessionFacts from './SessionFacts';
import { DIM, FAINT, TEXT, exerciseDone } from './shared';

const CARDIO_MINUTES = ['10', '15', '20', '30', '45', '60'].map((value) => ({ value, label: value }));
const PLAN_CHOICES = [{ value: 'today', label: 'Nur heute' }, { value: 'plan', label: 'Ab jetzt immer' }] as const;

interface Props {
  session: ForgeSession;
  now: number;
  /** A running workout, with everything that belongs to finishing it. */
  active: boolean;
  /** Note and cardio can be changed (running, or corrected afterwards). */
  editable: boolean;
  finishing: boolean;
  /** What was done differently from the plan, once known. */
  changes: ForgePlanChanges | null;
  intoPlan: boolean;
  finishButton: Ref<HTMLButtonElement>;
  onIntoPlan: (intoPlan: boolean) => void;
  onJump: (index: number) => void;
  onNoteChange: (value: string) => void;
  onNoteBlur: () => void;
  onCardio: (done: boolean, minutes: number | null) => void;
  onFinish: () => void;
  onDiscard: () => void;
}

/**
 * The page after the last exercise, and the only way a workout ends: what is still open, what else there is to say
 * about it, whether the plan should follow, and one button. The story grows out of that button.
 */
export default function SessionWrapUp({ session, now, active, editable, finishing, changes, intoPlan, finishButton, onIntoPlan, onJump, onNoteChange, onNoteBlur, onCardio, onFinish, onDiscard }: Props) {
  const sets = session.exercises.flatMap((exercise) => exercise.sets);
  const openSets = sets.filter((set) => !set.completed).length;
  const open = session.exercises.map((exercise, index) => ({ exercise, index })).filter(({ exercise }) => !exerciseDone(exercise));
  const cardio = Boolean(session.cardio_done);
  const minutes = session.cardio_minutes ?? null;
  const note = session.training_note?.trim() ?? '';

  if (!editable) {
    return <section className="card-forge px-5 py-4" aria-label="Notiz zum Training">
      <h2 className="forge-display text-[26px]" style={{ color: TEXT }}>Notiz</h2>
      <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed" style={{ color: note ? TEXT : DIM }}>{note || 'Zu diesem Training hast du nichts notiert.'}</p>
      {cardio && <p className="mt-3 text-[13px]" style={{ color: DIM }}>Dazu {minutes ? `${minutes} Minuten Cardio` : 'Cardio'}.</p>}
    </section>;
  }

  const headline = sets.length === 0 ? 'Noch keine Übung' : openSets === 0 ? 'Alle Sätze drin' : openSets === sets.length ? 'Noch kein Satz drin' : openSets === 1 ? 'Noch 1 Satz offen' : `Noch ${openSets} Sätze offen`;

  return <section className="space-y-7 px-1 pt-1" aria-label="Abschluss">
    {active && <div>
      <h2 className="forge-display text-[40px]" style={{ color: openSets === 0 && sets.length > 0 ? '#ffd38f' : TEXT }}>{headline}</h2>
      <SessionFacts session={session} now={now} className="mt-3" />
    </div>}

    {active && open.length > 0 && <Group title="Noch offen" hint="Offene Sätze zählen nicht mit. Du kannst trotzdem beenden.">
      {open.map(({ exercise, index }) => {
        const done = exercise.sets.filter((set) => set.completed).length;
        return <button key={exercise.id} type="button" onClick={() => onJump(index)} className="form-line w-full text-left">
          <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px]" style={{ color: TEXT }}>{exercise.name}</span></span>
          <span className="shrink-0 text-[13px] tabular-nums" style={{ color: DIM }}>{done} von {exercise.sets.length}</span>
          <ChevronRight size={16} className="shrink-0" style={{ color: FAINT }} />
        </button>;
      })}
    </Group>}

    <Group title="Dazu gemacht">
      <SwitchLine label="Cardio" hint="Laufband, Rad, Crosstrainer: erklärt dem Coach die längere Zeit." on={cardio} onChange={(on) => onCardio(on, on ? minutes : null)} />
      <Collapse open={cardio}>
        <div className="flex items-center gap-3 px-4 pb-4">
          <div className="min-w-0 flex-1"><Segment small label="Dauer in Minuten" options={CARDIO_MINUTES} value={minutes === null ? null : String(minutes)} onChange={(value) => onCardio(true, minutes === Number(value) ? null : Number(value))} /></div>
          <span className="shrink-0 text-[12.5px]" style={{ color: DIM }}>Min.</span>
        </div>
      </Collapse>
    </Group>

    <Group plain title="Notiz" hint="Dein Coach liest sie bei den nächsten Trainings mit.">
      <Area label="Notiz zum Training" value={session.training_note ?? ''} onChange={onNoteChange} onBlur={onNoteBlur} maxLength={2000} placeholder="Wenig geschlafen, Studio voll, Schulter zwickt …" />
    </Group>

    {active && <div>
      <Collapse open={Boolean(changes?.has_changes)}>
        {changes && <div className="pb-7">
          <Group title="Anders als im Plan" hint={!changes.can_apply ? 'Das lässt sich gerade nicht in den Plan übernehmen.' : intoPlan ? 'Übungen, Reihenfolge und Anzahl der Sätze gelten ab jetzt auch im Plan.' : 'Dein Plan bleibt, wie er ist.'}>
            {changes.changes.map((change, index) => <div key={`${change.kind}-${index}`} className="form-line">
              <span className="min-w-0 flex-1 py-1"><span className="block text-[14.5px] leading-snug" style={{ color: TEXT }}>{change.label}</span><span className="mt-0.5 block text-[12px] leading-snug" style={{ color: DIM }}>{change.detail}</span></span>
            </div>)}
            {changes.can_apply && <div className="px-3 pb-3 pt-1"><Segment label="Gilt das auch im Plan?" options={PLAN_CHOICES} value={intoPlan ? 'plan' : 'today'} onChange={(value) => onIntoPlan(value === 'plan')} /></div>}
          </Group>
        </div>}
      </Collapse>
      <ActionButton ref={finishButton} tone="ember" id={finishing ? 'finishing' : 'finish'} label={finishing ? 'Wird gespeichert …' : 'Training beenden'} icon={finishing ? undefined : <Check size={18} strokeWidth={2.6} />} working={finishing} onClick={onFinish} />
      <button type="button" onClick={onDiscard} disabled={finishing} className="tap mx-auto mt-3 flex h-11 items-center justify-center rounded-full px-5 text-[13px] font-medium disabled:opacity-40" style={{ color: '#fca5a5' }}>Training verwerfen</button>
    </div>}
  </section>;
}
