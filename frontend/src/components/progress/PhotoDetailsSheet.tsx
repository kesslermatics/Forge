import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ForgeProgressPhoto, ForgeProgressPhotoView } from '../../api/api';
import ForgeSheet from '../ForgeSheet';
import { DIM, EMBER_BUTTON, LINE, TEXT, VIEWS, berlinToday } from './darkroom';

/** Date, view and note of one photo; everything else about a photo is automatic. */
export default function PhotoDetailsSheet({ photo, onSave, onClose }: {
  photo: ForgeProgressPhoto;
  onSave: (data: { taken_on: string; view: ForgeProgressPhotoView; note: string | null }) => Promise<void>;
  onClose: () => void;
}) {
  const [takenOn, setTakenOn] = useState(photo.taken_on);
  const [view, setView] = useState(photo.view);
  const [note, setNote] = useState(photo.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true); setError(null);
    try { await onSave({ taken_on: takenOn, view, note: note.trim() || null }); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Details konnten nicht gespeichert werden.'); setSaving(false); }
  };

  return <ForgeSheet label="Foto-Details" onClose={onClose}>
    <div className="space-y-4" style={{ background: 'transparent' }}>
      <h2 className="forge-display text-[24px]" style={{ color: TEXT }}>Details</h2>
      <label className="block">
        <span className="text-[12px] font-medium" style={{ color: DIM }}>Datum</span>
        <input type="date" max={berlinToday()} value={takenOn} onChange={(event) => setTakenOn(event.target.value)}
          className="mt-1.5 h-12 w-full rounded-2xl bg-transparent px-3.5 text-[15px] pointer-coarse:text-[16px] outline-none" style={{ color: TEXT, border: `1px solid ${LINE}`, colorScheme: 'dark' }} />
      </label>
      <div>
        <span className="text-[12px] font-medium" style={{ color: DIM }}>Ansicht</span>
        <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Ansicht" style={{ background: 'rgba(255,255,255,0.05)' }}>
          {VIEWS.map((item) => <button key={item.value} type="button" role="radio" aria-checked={view === item.value} onClick={() => setView(item.value)}
            className="tap h-10 rounded-xl text-[13px] font-semibold relative hit" style={view === item.value ? { color: '#111', background: TEXT } : { color: DIM }}>{item.value === 'other' ? 'Sonst.' : item.label}</button>)}
        </div>
      </div>
      <label className="block">
        <span className="text-[12px] font-medium" style={{ color: DIM }}>Notiz</span>
        <textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="z. B. morgens, nach Push-Tag"
          className="mt-1.5 w-full resize-none rounded-2xl bg-transparent px-3.5 py-3 text-[14px] pointer-coarse:text-[16px] outline-none" style={{ color: TEXT, border: `1px solid ${LINE}` }} />
      </label>
      {error && <p className="text-[12.5px]" style={{ color: '#fca5a5' }}>{error}</p>}
      <div className="flex gap-2 pb-[env(safe-area-inset-bottom,0px)]">
        <button type="button" onClick={onClose} className="tap h-12 flex-1 rounded-2xl text-[14px] font-semibold" style={{ color: DIM, background: 'rgba(255,255,255,0.05)' }}>Abbrechen</button>
        <button type="button" onClick={() => void save()} disabled={saving} className="tap flex h-12 flex-[2] items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold disabled:opacity-60" style={EMBER_BUTTON}>
          {saving && <Loader2 size={16} className="animate-spin" />}Speichern
        </button>
      </div>
    </div>
  </ForgeSheet>;
}
