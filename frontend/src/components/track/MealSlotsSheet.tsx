import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createMealSlot, deleteMealSlot, renameMealSlot, reorderMealSlots, type MealSlot } from '../../api/api';
import ConfirmDialog from '../ConfirmDialog';
import FormSheet from '../form/FormSheet';
import { Group } from '../form/fields';
import SortableList, { DragHandle } from '../forge/SortableList';
import { haptic } from '../navigation';
import Collapse from './Collapse';
import { useRowGlide } from './glide';
import { SlotIcon } from './shared';
import { DIM, FAINT, SAND, SLOT_SUGGESTIONS, TEXT } from './trackUtils';

interface Props {
  slots: MealSlot[];
  onChange: (slots: MealSlot[]) => void;
  /** A change has arrived on the server. */
  onStored: () => void;
  onClose: () => void;
}

/** How the day is divided: every name is a field, the grip sorts, a tap on a suggestion adds. All of it counts at once. */
export default function MealSlotsSheet({ slots, onChange, onStored, onClose }: Props) {
  const [name, setName] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<MealSlot | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const glide = useRowGlide(list);
  // One after another, so a quick second change never overtakes the first.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  const taken = new Set(slots.map((slot) => slot.name.toLowerCase()));
  const suggestions = SLOT_SUGGESTIONS.filter((item) => !taken.has(item.toLowerCase()));

  /** Shown already; stored in the background and put back if that fails. */
  const store = (request: () => Promise<unknown>, before: MealSlot[]) => {
    setError(null);
    waiting.current += 1;
    chain.current = chain.current.then(request).then(() => {
      waiting.current -= 1;
      if (!waiting.current) onStored();
    }, (caught: unknown) => {
      waiting.current -= 1;
      haptic('warning');
      onChange(before);
      setError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
    });
  };

  const add = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || adding) return;
    setAdding(trimmed); setError(null);
    try {
      const created = await createMealSlot(trimmed);
      haptic('success');
      setFresh(created.id);
      onChange([...slots, created]);
      setName('');
      onStored();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
    } finally { setAdding(null); }
  };

  const rename = (slot: MealSlot, value: string) => {
    const trimmed = value.trim();
    if (!trimmed || trimmed === slot.name) return;
    onChange(slots.map((item) => (item.id === slot.id ? { ...item, name: trimmed } : item)));
    store(() => renameMealSlot(slot.id, trimmed), slots);
  };

  const reorder = (from: number, to: number) => {
    const next = [...slots];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next.map((slot, position) => ({ ...slot, position })));
    store(() => reorderMealSlots(next.map((slot) => slot.id)), slots);
  };

  const remove = (slot: MealSlot) => {
    haptic('delete');
    glide();
    onChange(slots.filter((item) => item.id !== slot.id));
    store(() => deleteMealSlot(slot.id), slots);
  };

  return <>
    <FormSheet tone="fuel" label="Mahlzeiten bearbeiten" title="Mahlzeiten" onClose={onClose} feedback={error ? { type: 'error', text: error } : null}>
      <div>
        <div ref={list} className="relative">
          <SortableList className="space-y-2" items={slots} getKey={(slot) => slot.id} onReorder={reorder}
            renderItem={(slot) => <div className={`flex items-center rounded-2xl pl-3.5 pr-1 ${slot.id === fresh ? 'forge-row-enter' : ''}`} style={{ background: '#211c14', boxShadow: 'inset 0 0 0 1px rgba(239,192,98,0.14)' }}>
              <span className="shrink-0" style={{ color: SAND }}><SlotIcon name={slot.name} size={17} /></span>
              <NameField key={slot.name} slot={slot} onSave={(value) => rename(slot, value)} />
              <button type="button" data-nodrag onClick={() => setToDelete(slot)} aria-label={`${slot.name} löschen`} className="tap hit relative flex h-11 w-9 shrink-0 items-center justify-center rounded-xl" style={{ color: FAINT }}><Trash2 size={16} /></button>
              {slots.length > 1 && <DragHandle label={slot.name} />}
            </div>} />
        </div>
        {!slots.length && <p className="py-3 text-center text-[13px]" style={{ color: DIM }}>Womit teilst du deinen Tag ein?</p>}
        <p className="mt-2.5 px-1 text-[12px] leading-relaxed" style={{ color: FAINT }}>Tipp auf einen Namen, um ihn zu ändern{slots.length > 1 ? ', und zieh am Griff für die Reihenfolge' : ''}.</p>
      </div>

      <div>
        <Group title="Neue Mahlzeit">
          <div className="form-line pr-1.5">
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="z. B. Pre-Workout" aria-label="Name der neuen Mahlzeit" enterKeyHint="done" autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[rgba(242,236,226,0.28)]" style={{ color: TEXT }}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void add(name); } }} />
            <button type="button" onClick={() => void add(name)} disabled={!name.trim() || adding !== null} aria-label="Mahlzeit anlegen" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ color: SAND, background: 'rgba(239,192,98,0.12)', transition: 'opacity 0.2s ease-out, transform 0.16s cubic-bezier(0.23, 1, 0.32, 1)' }}><Plus size={18} /></button>
          </div>
        </Group>
        <Collapse open={suggestions.length > 0}><div className="flex flex-wrap gap-2 pt-3">{suggestions.map((item) => <button key={item} type="button" disabled={adding !== null} onClick={() => void add(item)} className="tap hit relative flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px]"
          style={{ color: TEXT, background: 'rgba(255,247,235,0.05)', opacity: adding === item ? 0.45 : 1 }}><Plus size={13} style={{ color: SAND }} />{item}</button>)}</div></Collapse>
      </div>
    </FormSheet>
    <ConfirmDialog open={toDelete !== null} destructive title={`„${toDelete?.name ?? ''}“ löschen?`} description="Was du darin getrackt hast, bleibt im Tagebuch und steht dann unter „Ohne Mahlzeit“." confirmLabel="Löschen" onCancel={() => setToDelete(null)} onConfirm={() => { const slot = toDelete; setToDelete(null); if (slot) remove(slot); }} />
  </>;
}

/** The name itself is the field; it is stored on leaving it. */
function NameField({ slot, onSave }: { slot: MealSlot; onSave: (name: string) => void }) {
  const [value, setValue] = useState(slot.name);
  return <input data-nodrag value={value} onChange={(event) => setValue(event.target.value)} maxLength={60} aria-label={`Name von ${slot.name}`} enterKeyHint="done" autoComplete="off"
    onBlur={() => { if (value.trim()) onSave(value); else setValue(slot.name); }}
    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
    className="h-[54px] min-w-0 flex-1 select-text bg-transparent pl-3 text-[16px] font-medium outline-none" style={{ color: TEXT, caretColor: SAND }} />;
}
