import { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import FormSheet from './form/FormSheet';
import { useLast } from './form/useLast';
import Collapse from './track/Collapse';
import { useRowGlide } from './track/glide';
import { DIM, EMBER, TEXT } from './forge/workshop';
import { saveWeightClothing, type ClothingItem } from '../api/api';
import { haptic } from './navigation';
import { CLOTHING_ICONS, CLOTHING_ICON_KEYS, type ClothingIconKey } from './clothingIcons';
import ClothingIcon from './ClothingIcon';

const MAX_ITEMS = 6;

interface Row { key: string; id?: string; name: string; weight: string; icon: ClothingIconKey }

interface Props {
  items: ClothingItem[];
  onSaved: (items: ClothingItem[]) => void;
  onClose: () => void;
}

/** Define what is subtracted from the scale: name, weight in grams and an icon with preview. */
export default function ClothingEditorSheet({ items, onSaved, onClose }: Props) {
  const counter = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const keepRows = useRowGlide(list);
  const [rows, setRows] = useState<Row[]>(() => items.map((item) => ({
    key: item.id, id: item.id, name: item.name, weight: String(item.weight_g), icon: item.icon as ClothingIconKey,
  })));
  const [openIcon, setOpenIcon] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = (key: string, changes: Partial<Row>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...changes } : row));
  const add = () => {
    counter.current += 1;
    const key = `new-${counter.current}`;
    setRows((current) => [...current, { key, name: '', weight: '', icon: 'shirt' }]);
    setOpenIcon(null);
  };
  const remove = (key: string) => { keepRows(); setRows((current) => current.filter((row) => row.key !== key)); setOpenIcon(null); };

  const save = async () => {
    const payload = rows.map((row) => ({ id: row.id, name: row.name.trim(), weight_g: Number(row.weight.replace(',', '.')), icon: row.icon }));
    if (payload.some((item) => !item.name)) { setError('Jeder Eintrag braucht einen Namen.'); return; }
    if (payload.some((item) => !Number.isFinite(item.weight_g) || item.weight_g < 1 || item.weight_g > 5000)) { setError('Das Gewicht muss zwischen 1 und 5000 g liegen.'); return; }
    setSaving(true); setError(null);
    try {
      const saved = await saveWeightClothing(payload.map((item) => ({ ...item, weight_g: Math.round(item.weight_g) })));
      haptic('success');
      onSaved(saved.items);
      onClose();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Speichern fehlgeschlagen.');
      setSaving(false);
    }
  };

  const shownIcon = useLast(openIcon, openIcon !== null);

  return <FormSheet title="Kleidung beim Wiegen" intro="Angetippt wird ihr Gewicht vom Wert der Waage abgezogen." onClose={onClose} onSave={() => void save()} saving={saving} feedback={error ? { type: 'error', text: error } : null}>
    <div ref={list} className="form-card">
      {rows.map((row, index) => <div key={row.key} data-row={row.key} className={row.id ? undefined : 'forge-fade-in'}>
        <div className="form-line !gap-2 !px-3">
          <button type="button" onClick={() => setOpenIcon(openIcon === row.key ? null : row.key)} aria-expanded={openIcon === row.key} aria-pressed={openIcon === row.key} aria-label={`Bild wählen, aktuell ${CLOTHING_ICONS[row.icon].label}`} className="weight-cloth shrink-0">
            <span><ClothingIcon icon={row.icon} size={20} /></span>
          </button>
          <input value={row.name} onChange={(event) => patch(row.key, { name: event.target.value.slice(0, 24) })} placeholder="Name" aria-label={`Name ${index + 1}`} className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[rgba(242,236,226,0.28)]" style={{ color: TEXT }} />
          <label className="flex shrink-0 items-baseline gap-1">
            <input value={row.weight} onChange={(event) => patch(row.key, { weight: event.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="0" aria-label={`Gewicht in Gramm ${index + 1}`} className="forge-number w-[52px] bg-transparent text-right text-[18px] outline-none placeholder:text-[rgba(242,236,226,0.28)]" style={{ color: TEXT }} />
            <span className="text-[12.5px]" style={{ color: DIM }}>g</span>
          </label>
          <button type="button" onClick={() => remove(row.key)} aria-label={`${row.name || 'Eintrag'} löschen`} className="tap hit relative -mr-1.5 flex h-10 w-9 shrink-0 items-center justify-center rounded-full" style={{ color: DIM }}><X size={16} /></button>
        </div>
        <Collapse open={openIcon === row.key}>{shownIcon === row.key && <div className="grid grid-cols-6 justify-items-center gap-y-1 px-3 pb-3 pt-1" role="radiogroup" aria-label="Bild">
          {CLOTHING_ICON_KEYS.map((key) => <button key={key} type="button" role="radio" aria-checked={row.icon === key} aria-pressed={row.icon === key} aria-label={CLOTHING_ICONS[key].label} title={CLOTHING_ICONS[key].label}
            onClick={() => { patch(row.key, { icon: key }); setOpenIcon(null); haptic('tap'); }} className="weight-cloth"><span><ClothingIcon icon={key} size={20} /></span></button>)}
        </div>}</Collapse>
      </div>)}
      {rows.length < MAX_ITEMS && <button type="button" onClick={add} className="form-line w-full text-left text-[14px] font-medium" style={{ color: EMBER }}><span className="flex w-11 justify-center"><Plus size={18} /></span>Kleidungsstück hinzufügen</button>}
    </div>
  </FormSheet>;
}
