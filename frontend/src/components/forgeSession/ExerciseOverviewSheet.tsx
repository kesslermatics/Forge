import { Check } from 'lucide-react';
import type { ForgeSessionExercise } from '../../api/api';
import FormSheet from '../form/FormSheet';
import SortableList, { DragHandle } from '../forge/SortableList';
import { ACCENT, BORDER, DIM, TEXT, exerciseDone } from './shared';

interface Props {
  exercises: ForgeSessionExercise[];
  activeIndex: number;
  readOnly: boolean;
  onJump: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onClose: () => void;
}

/** All exercises of the session: tap one to go there, pull it by its grip to do it earlier or later. */
export default function ExerciseOverviewSheet({ exercises, activeIndex, readOnly, onJump, onMove, onClose }: Props) {
  const row = (exercise: ForgeSessionExercise, index: number, { place }: { place: number }) => {
    const done = exerciseDone(exercise);
    const completed = exercise.sets.filter((set) => set.completed).length;
    const current = index === activeIndex;
    return <div className="flex items-center rounded-2xl pr-1" style={{ background: current ? '#2a1e14' : '#201a15', boxShadow: `inset 0 0 0 1px ${current ? `${ACCENT}66` : BORDER}` }}>
      <button type="button" onClick={() => onJump(index)} aria-current={current || undefined} className="tap flex min-h-[62px] min-w-0 flex-1 items-center gap-3 rounded-2xl py-2 pl-3 text-left">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[14px] font-semibold tabular-nums" style={{ color: done ? '#16130f' : ACCENT, background: done ? ACCENT : 'rgba(255,160,77,0.1)' }}>{done ? <Check size={17} strokeWidth={2.6} /> : place + 1}</span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium" style={{ color: TEXT }}>{exercise.name}</span>
          <span className="mt-0.5 block truncate text-[12px]" style={{ color: DIM }}>{completed} von {exercise.sets.length} Sätzen{exercise.machine_profile_name ? ` · ${exercise.machine_profile_name}` : ''}</span>
        </span>
      </button>
      {!readOnly && exercises.length > 1 && <DragHandle label={exercise.name} />}
    </div>;
  };
  return <FormSheet label="Übungsübersicht" title="Übungen" onClose={onClose} intro={readOnly || exercises.length < 2 ? undefined : 'Am Griff ziehen ändert die Reihenfolge. Beim Beenden kannst du sie in den Plan übernehmen.'}>
    <SortableList className="space-y-2 pb-1" items={exercises} getKey={(exercise) => exercise.id} disabled={readOnly} onReorder={onMove} renderItem={row} />
  </FormSheet>;
}
