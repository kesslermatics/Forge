import { useState } from 'react';
import type { ForgeProgressPhoto, ForgeProgressPhotoView } from '../../api/api';
import DateLine from '../form/DateLine';
import FormSheet from '../form/FormSheet';
import { Area, Group, Segment } from '../form/fields';
import { VIEWS, berlinToday } from './darkroom';

const VIEW_OPTIONS = VIEWS.map((item) => (item.value === 'other' ? { ...item, label: 'Sonst.' } : item));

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

  return <FormSheet title="Foto-Details" onClose={onClose} onSave={() => void save()} saving={saving} feedback={error ? { type: 'error', text: error } : null}>
    <div className="form-card"><DateLine label="Aufgenommen" value={takenOn} onChange={setTakenOn} max={berlinToday()} /></div>
    <Group title="Ansicht" plain><Segment label="Ansicht" options={VIEW_OPTIONS} value={view} onChange={setView} /></Group>
    <Group title="Notiz" plain><Area label="Notiz" value={note} onChange={setNote} maxLength={500} placeholder="z. B. morgens, nach Push-Tag" /></Group>
  </FormSheet>;
}
