import { useState } from 'react';
import { ChevronRight, Trash2, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import type { TrackEntry } from '../../api/api';
import { FormFeedback } from '../form/FormSheet';
import ActionButton from './ActionButton';
import AmountInput from './AmountInput';
import { MacroPills } from './shared';
import { DIM, SAND, TEXT, fmt, parseAmount, scaled, toAmountInput } from './trackUtils';

interface Props {
  entry: TrackEntry;
  onSave: (amount: number) => Promise<void>;
  onDelete: () => void;
  onOpenFood: () => void;
  onClose: () => void;
}

export default function EntryEditSheet({ entry, onSave, onDelete, onOpenFood, onClose }: Props) {
  const [value, setValue] = useState(toAmountInput(entry.amount));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = parseAmount(value);
  const preview = (field: 'kcal' | 'protein' | 'carbs' | 'fat') => scaled(entry.per_100[field], amount ?? 0) ?? 0;

  const save = async () => {
    if (amount == null) return;
    setSaving(true); setError(null);
    try { await onSave(amount); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Speichern fehlgeschlagen.'); setSaving(false); }
  };

  return <ForgeSheet tone="fuel" label={`${entry.name} bearbeiten`} onClose={onClose}>
    <div className="p-1">
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onOpenFood} className="tap min-w-0 text-left">
          <h2 className="text-[18px] font-semibold leading-snug" style={{ color: TEXT }}>{entry.name}</h2>
          <p className="mt-0.5 flex items-center gap-1 text-[12px]" style={{ color: DIM }}>{entry.brand ? `${entry.brand} · ` : ''}Produkt ansehen<ChevronRight size={12} /></p>
        </button>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full relative hit" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><X size={18} /></button>
      </div>
      <div className="mt-4"><AmountInput value={value} unit={entry.unit} onChange={setValue} /></div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <p className="text-[32px] font-light leading-none tabular-nums" style={{ color: TEXT }}>{fmt(preview('kcal'))}<span className="ml-1 text-[13px]" style={{ color: DIM }}>kcal</span></p>
      </div>
      <div className="mt-3"><MacroPills totals={{ protein: preview('protein'), carbs: preview('carbs'), fat: preview('fat') }} /></div>
      <div className="mt-5"><FormFeedback feedback={error ? { type: 'error', text: error } : null} /></div>
      <div className="flex gap-2">
        <button type="button" onClick={onDelete} aria-label="Eintrag löschen" className="tap flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.09)' }}><Trash2 size={18} /></button>
        <div className="min-w-0 flex-1"><ActionButton id={saving ? 'saving' : 'save'} label={saving ? 'Speichert …' : 'Speichern'} working={saving} disabled={amount == null || (!saving && amount === entry.amount)} onClick={() => void save()} /></div>
      </div>
      <p className="mt-3 text-center text-[10px]" style={{ color: DIM }}>Werte aus dem Stand beim Tracken · <span style={{ color: SAND }}>{fmt(entry.per_100.kcal)} kcal / 100 {entry.unit}</span></p>
    </div>
  </ForgeSheet>;
}
