import { SlidersHorizontal, X } from 'lucide-react';
import type { ForgeEquipment } from '../../api/api';
import MuscleGlyph from './MuscleGlyph';
import { muscleLabel } from './labels';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, TEXT } from './workshop';

/** Filter toggle that sits inside the search row; glows while a filter is set. */
export function FilterButton({ open, active, onClick }: { open: boolean; active: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-expanded={open} aria-label="Filter" className="tap relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
    style={{ color: active || open ? '#1d0f03' : EMBER, background: active || open ? 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' : 'rgba(255,154,60,0.08)', border: `1px solid ${EMBER_BORDER}` }}>
    <SlidersHorizontal size={18} />
  </button>;
}

function Row({ selected, label, icon, onClick }: { selected: boolean; label: string; icon?: React.ReactNode; onClick: () => void }) {
  return <button type="button" role="radio" aria-checked={selected} onClick={onClick}
    className="tap flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px]"
    style={{ color: selected ? HOT : TEXT, background: selected ? 'rgba(255,154,60,0.1)' : 'transparent' }}>
    {icon}<span className="min-w-0 flex-1 truncate">{label}</span>
    {selected && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: EMBER }} />}
  </button>;
}

/** Muscle group and equipment as two plain lists instead of chips; a second tap clears the choice. */
export function FilterPanel({ muscles, equipment, muscle, equipmentValue, onMuscle, onEquipment }: {
  muscles: string[];
  equipment: { value: ForgeEquipment; label: string }[];
  muscle: string;
  equipmentValue: string;
  onMuscle: (value: string) => void;
  onEquipment: (value: string) => void;
}) {
  return <div className="forge-expand grid grid-cols-2 gap-3 rounded-2xl p-2.5" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>
    <div role="radiogroup" aria-label="Muskelgruppe">
      <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Muskel</p>
      {muscles.map((item) => <Row key={item} selected={muscle === item} label={muscleLabel(item)} icon={<MuscleGlyph primary={item} size={24} />} onClick={() => onMuscle(muscle === item ? '' : item)} />)}
    </div>
    <div role="radiogroup" aria-label="Ausrüstung">
      <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: EMBER }}>Ausrüstung</p>
      {equipment.map((item) => <Row key={item.value} selected={equipmentValue === item.value} label={item.label} onClick={() => onEquipment(equipmentValue === item.value ? '' : item.value)} />)}
    </div>
  </div>;
}

/** One line under the search: what is filtered and how many match, with a way to clear it. */
export function FilterSummary({ parts, count, onClear }: { parts: string[]; count: number; onClear: () => void }) {
  if (!parts.length) return null;
  return <div className="flex items-center gap-2 px-1 text-[12.5px]">
    <span className="min-w-0 flex-1 truncate" style={{ color: DIM }}><span style={{ color: HOT }}>{parts.join(' · ')}</span> · {count} {count === 1 ? 'Übung' : 'Übungen'}</span>
    <button type="button" onClick={onClear} className="tap flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] relative hit" style={{ color: FAINT }}><X size={13} />Filter löschen</button>
  </div>;
}
