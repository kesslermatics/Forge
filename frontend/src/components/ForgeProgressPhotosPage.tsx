import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, Film, Loader2, LockKeyhole, Plus, Undo2, X } from 'lucide-react';
import {
  createForgeProgressPhoto, deleteForgeProgressPhoto, fetchForgeProgressPhotoImage,
  listForgeProgressPhotos, updateForgeProgressPhoto,
} from '../api/api';
import type { ForgeProgressPhoto, ForgeProgressPhotoView } from '../api/api';
import ConfirmDialog from './ConfirmDialog';
import { haptic } from './navigation';
import { refreshNavStatus } from './nav/useNavStatus';
import ProgressCamera from './progress/ProgressCamera';
import CompareSlider from './progress/CompareSlider';
import PhotoViewer from './progress/PhotoViewer';
import PhotoDetailsSheet from './progress/PhotoDetailsSheet';
import Timelapse from './progress/Timelapse';
import { DIM, EMBER, EMBER_BUTTON, FAINT, LINE, PANEL, STEEL, TEXT, VIEWS, berlinToday, longDate, shortDate, viewLabel } from './progress/darkroom';

const LAST_VIEW_KEY = 'forge-progress-view';
const DAY_MS = 86_400_000;

const kg = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedKg = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${kg(Math.abs(value))} kg`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / DAY_MS);
const byNewest = (a: ForgeProgressPhoto, b: ForgeProgressPhoto) => b.taken_on.localeCompare(a.taken_on) || b.created_at.localeCompare(a.created_at);
const storedView = (): ForgeProgressPhotoView => {
  const value = localStorage.getItem(LAST_VIEW_KEY);
  return VIEWS.some((item) => item.value === value) ? value as ForgeProgressPhotoView : 'front';
};
function agoLabel(iso: string) {
  const days = daysBetween(iso, berlinToday());
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days < 14) return `vor ${days} Tagen`;
  if (days < 60) return `vor ${Math.round(days / 7)} Wochen`;
  return `vor ${Math.round(days / 30)} Monaten`;
}

/**
 * Progress, the darkroom: one tap opens the camera, the photo is saved the moment it is taken and
 * develops in the list. Below: before and after of one view, and the history by day.
 * Colours stay neutral so skin tones look true.
 */
export default function ForgeProgressPhotosPage() {
  const [photos, setPhotos] = useState<ForgeProgressPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const urlsRef = useRef(urls);
  const requested = useRef(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  // `?camera=1` (quick menu, app shortcut) opens the camera straight away.
  const [camera, setCamera] = useState<ForgeProgressPhotoView | null>(() => params.get('camera') ? storedView() : null);
  const [uploading, setUploading] = useState<{ url: string; view: ForgeProgressPhotoView } | null>(null);
  const [saved, setSaved] = useState<ForgeProgressPhoto | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [editing, setEditing] = useState<ForgeProgressPhoto | null>(null);
  const [deleting, setDeleting] = useState<ForgeProgressPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [compareView, setCompareView] = useState<ForgeProgressPhotoView | null>(null);
  const [pair, setPair] = useState<{ before: string; after: string } | null>(null);
  const [timelapse, setTimelapse] = useState(false);

  useEffect(() => { urlsRef.current = urls; }, [urls]);
  useEffect(() => { if (params.get('camera')) setParams({}, { replace: true }); }, [params, setParams]);
  useEffect(() => () => Object.values(urlsRef.current).forEach((url) => URL.revokeObjectURL(url)), []);

  useEffect(() => {
    listForgeProgressPhotos(100)
      .then((result) => { setPhotos([...result.items].sort(byNewest)); setTotal(result.total); })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Progress-Fotos konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, []);

  // Images are private and come through the API one by one; each is fetched once and kept.
  useEffect(() => {
    photos.filter((photo) => !requested.current.has(photo.id)).forEach((photo) => {
      requested.current.add(photo.id);
      fetchForgeProgressPhotoImage(photo.id)
        .then((blob) => { const url = URL.createObjectURL(blob); setUrls((current) => ({ ...current, [photo.id]: url })); })
        .catch(() => setError('Ein privates Bild konnte nicht geladen werden.'));
    });
  }, [photos]);

  const forget = (id: string) => {
    const url = urlsRef.current[id];
    if (url) URL.revokeObjectURL(url);
    setUrls((current) => { const next = { ...current }; delete next[id]; return next; });
  };

  const latestOf = (view: ForgeProgressPhotoView) => photos.find((photo) => photo.view === view);
  const ghost = (view: ForgeProgressPhotoView) => {
    const photo = latestOf(view);
    return photo && urls[photo.id] ? { url: urls[photo.id], date: photo.taken_on } : null;
  };

  const capture = async (file: File, view: ForgeProgressPhotoView) => {
    setCamera(null);
    setError(null);
    setSaved(null);
    localStorage.setItem(LAST_VIEW_KEY, view);
    const localUrl = URL.createObjectURL(file);
    setUploading({ url: localUrl, view });
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('taken_on', berlinToday());
      form.append('view', view);
      const created = await createForgeProgressPhoto(form);
      // The local copy is the same picture: no need to download it again.
      requested.current.add(created.id);
      setUrls((current) => ({ ...current, [created.id]: localUrl }));
      setPhotos((current) => [created, ...current].sort(byNewest));
      setTotal((current) => current + 1);
      setSaved(created);
      setFresh(created.id);
      setCompareView(view);
      setPair(null);
      haptic('success');
      refreshNavStatus();
    } catch (caught: unknown) {
      URL.revokeObjectURL(localUrl);
      setError(caught instanceof Error ? caught.message : 'Foto konnte nicht gespeichert werden.');
      haptic('warning');
    } finally {
      setUploading(null);
    }
  };

  const remove = async (photo: ForgeProgressPhoto) => {
    setBusy(true); setError(null);
    try {
      await deleteForgeProgressPhoto(photo.id);
      const rest = photos.filter((item) => item.id !== photo.id);
      setPhotos(rest);
      setTotal((current) => Math.max(0, current - 1));
      forget(photo.id);
      if (saved?.id === photo.id) setSaved(null);
      setPair(null);
      if (viewer !== null) setViewer(rest.length ? Math.min(viewer, rest.length - 1) : null);
      haptic('delete');
      refreshNavStatus();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Foto konnte nicht gelöscht werden.');
    } finally { setBusy(false); }
  };

  const saveDetails = async (photo: ForgeProgressPhoto, data: { taken_on: string; view: ForgeProgressPhotoView; note: string | null }) => {
    const updated = await updateForgeProgressPhoto(photo.id, data);
    const next = photos.map((item) => item.id === updated.id ? updated : item).sort(byNewest);
    setPhotos(next);
    if (saved?.id === updated.id) setSaved(updated);
    if (viewer !== null) setViewer(next.findIndex((item) => item.id === updated.id));
    setPair(null);
    setEditing(null);
  };

  // Before and after: one view, oldest to newest.
  const views = useMemo(() => VIEWS.filter((item) => photos.some((photo) => photo.view === item.value)), [photos]);
  const activeView = compareView && views.some((item) => item.value === compareView) ? compareView : photos[0]?.view ?? null;
  const series = useMemo(() => photos.filter((photo) => photo.view === activeView).reverse(), [photos, activeView]);
  const before = series.find((photo) => photo.id === pair?.before) ?? series[0];
  const after = series.find((photo) => photo.id === pair?.after) ?? series.at(-1);
  const step = (side: 'before' | 'after', by: number) => {
    if (!before || !after) return;
    const current = series.indexOf(side === 'before' ? before : after);
    const target = series[Math.min(series.length - 1, Math.max(0, current + by))];
    setPair({ before: side === 'before' ? target.id : before.id, after: side === 'after' ? target.id : after.id });
  };

  // The history by day, grouped by month.
  const months = useMemo(() => {
    const days = new Map<string, ForgeProgressPhoto[]>();
    photos.forEach((photo) => days.set(photo.taken_on, [...(days.get(photo.taken_on) ?? []), photo]));
    const grouped = new Map<string, Array<{ date: string; items: ForgeProgressPhoto[] }>>();
    [...days].forEach(([date, items]) => {
      const month = date.slice(0, 7);
      grouped.set(month, [...(grouped.get(month) ?? []), { date, items: items.sort((a, b) => VIEWS.findIndex((v) => v.value === a.view) - VIEWS.findIndex((v) => v.value === b.view)) }]);
    });
    return [...grouped];
  }, [photos]);
  const firstWeight = [...photos].reverse().find((photo) => photo.context.weight_kg != null)?.context.weight_kg ?? null;

  const today = berlinToday();
  const takenToday = new Set(photos.filter((photo) => photo.taken_on === today).map((photo) => photo.view));
  const nextView = saved ? VIEWS.find((item) => item.value !== 'other' && !takenToday.has(item.value)) : undefined;
  const last = photos[0];
  const oldest = photos.at(-1);

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: STEEL }} /></div>;

  return <div className="space-y-6 forge-anim pb-4">
    <header>
      <h1 className="forge-display text-[34px]" style={{ color: TEXT }}>Progress</h1>
      <p className="mt-0.5 text-[13px]" style={{ color: DIM }}>
        {total ? `${total} ${total === 1 ? 'Foto' : 'Fotos'} · seit ${new Date(`${oldest?.taken_on}T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}` : 'Dein Körper, Woche für Woche.'}
      </p>
    </header>

    {/* One tap to the camera. */}
    <section className="space-y-2">
      <button type="button" onClick={() => { haptic('tap'); setCamera(storedView()); }} disabled={Boolean(uploading)}
        className="tap flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-[16px] font-semibold disabled:opacity-60" style={{ ...EMBER_BUTTON, boxShadow: '0 10px 28px rgba(255,122,26,0.22)' }}>
        <Camera size={20} />Foto machen
      </button>
      <p className="flex items-center justify-center gap-1.5 text-[11.5px]" style={{ color: FAINT }}>
        <LockKeyhole size={11} />{last ? `Zuletzt ${agoLabel(last.taken_on)} · ` : ''}privat, nie an eine KI gesendet
      </p>
    </section>

    {error && <div className="flex items-start gap-3 rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>
      <span className="flex-1">{error}</span><button type="button" onClick={() => setError(null)} aria-label="Hinweis schließen" className="tap"><X size={15} /></button>
    </div>}

    {/* The photo that was just taken: saving, then developing, with undo. */}
    {(uploading || saved) && <SavedCard url={uploading?.url ?? (saved ? urls[saved.id] : undefined)} view={uploading?.view ?? saved!.view} saving={Boolean(uploading)}
      nextView={uploading ? undefined : nextView?.value}
      onChange={() => saved && setEditing(saved)} onUndo={() => saved && void remove(saved)} busy={busy}
      onNext={(view) => setCamera(view)} onDismiss={() => setSaved(null)} />}

    {!photos.length && !uploading && <EmptyState />}

    {/* Before and after. */}
    {activeView && series.length > 0 && <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="forge-display text-[24px]" style={{ color: TEXT }}>Vergleich</h2>
        {series.length >= 3 && <button type="button" onClick={() => setTimelapse(true)} className="tap flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold relative hit" style={{ color: STEEL, border: `1px solid ${LINE}` }}><Film size={14} />Zeitraffer</button>}
      </div>
      {views.length > 1 && <div className="grid gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Ansicht vergleichen" style={{ gridTemplateColumns: `repeat(${views.length}, minmax(0, 1fr))`, background: 'rgba(255,255,255,0.05)' }}>
        {views.map((item) => <button key={item.value} type="button" role="radio" aria-checked={activeView === item.value} onClick={() => { setCompareView(item.value); setPair(null); }}
          className="tap h-9 rounded-xl text-[12.5px] font-semibold relative hit" style={activeView === item.value ? { color: '#111', background: TEXT } : { color: DIM }}>{item.label}</button>)}
      </div>}

      {before && after && before.id !== after.id
        ? <>
          <CompareSlider key={`${before.id}-${after.id}`} before={{ url: urls[before.id], date: before.taken_on }} after={{ url: urls[after.id], date: after.taken_on }} aspect={after.width / after.height || 0.75} />
          <CompareFacts before={before} after={after} />
          <div className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
            <PickRow label="Vorher" photo={before} canBack={series.indexOf(before) > 0} canForward={series.indexOf(before) < series.indexOf(after) - 1} onStep={(by) => step('before', by)} />
            <PickRow label="Nachher" photo={after} canBack={series.indexOf(after) > series.indexOf(before) + 1} canForward={series.indexOf(after) < series.length - 1} onStep={(by) => step('after', by)} divider />
          </div>
        </>
        : <div className="rounded-2xl p-4 text-center" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
          {after && urls[after.id] && <img src={urls[after.id]} alt={`Progress-Foto ${viewLabel(after.view)}`} className="mx-auto max-h-72 rounded-xl object-contain" />}
          <p className="mt-3 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Ab dem zweiten Foto dieser Ansicht siehst du hier vorher und nachher übereinander.</p>
        </div>}
    </section>}

    {/* The history by day. */}
    {months.length > 0 && <section className="space-y-4">
      <h2 className="forge-display text-[24px]" style={{ color: TEXT }}>Verlauf</h2>
      {months.map(([month, days]) => <div key={month} className="space-y-2">
        <h3 className="px-1 text-[12px] font-semibold" style={{ color: STEEL }}>{new Date(`${month}-15T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h3>
        <div className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
          {days.map((day, row) => {
            const weight = day.items.find((photo) => photo.context.weight_kg != null)?.context.weight_kg ?? null;
            const change = weight != null && firstWeight != null && day.date !== oldest?.taken_on ? weight - firstWeight : null;
            return <div key={day.date} className="flex items-center gap-3 px-3 py-3" style={{ borderTop: row ? `1px solid ${LINE}` : 'none' }}>
              <div className="w-11 shrink-0 text-center">
                <p className="forge-number text-[20px] leading-none" style={{ color: TEXT }}>{Number(day.date.slice(8))}</p>
                <p className="mt-1 text-[11px]" style={{ color: DIM }}>{new Date(`${day.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short' })}</p>
              </div>
              <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
                {day.items.map((photo) => <button key={photo.id} type="button" onClick={() => setViewer(photos.indexOf(photo))} aria-label={`${viewLabel(photo.view)}, ${longDate(photo.taken_on)} ansehen`}
                  className="tap relative h-24 shrink-0 overflow-hidden rounded-xl" style={{ aspectRatio: `${photo.width / photo.height || 0.75}`, background: 'rgba(255,255,255,0.04)' }}>
                  {urls[photo.id]
                    ? <img src={urls[photo.id]} alt="" className={`h-full w-full object-contain ${fresh === photo.id ? 'photo-develop' : ''}`} />
                    : <Loader2 size={15} className="absolute inset-0 m-auto animate-spin" style={{ color: FAINT }} />}
                  {fresh === photo.id && <span aria-hidden="true" className="photo-safelight pointer-events-none absolute inset-0" />}
                  <span className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-3 text-left text-[10px] font-medium" style={{ color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,0.65))' }}>{viewLabel(photo.view)}</span>
                </button>)}
              </div>
              {weight != null && <div className="shrink-0 text-right">
                <p className="forge-number text-[14px]" style={{ color: TEXT }}>{kg(weight)} kg</p>
                {change != null && <p className="forge-number mt-0.5 text-[11.5px]" style={{ color: DIM }}>{signedKg(change)}</p>}
              </div>}
            </div>;
          })}
        </div>
      </div>)}
      {total > photos.length && <p className="text-center text-[11.5px]" style={{ color: FAINT }}>Die neuesten {photos.length} von {total} Fotos.</p>}
    </section>}

    {camera && <ProgressCamera initialView={camera} ghost={ghost} busy={Boolean(uploading)} onCapture={(file, view) => void capture(file, view)} onClose={() => setCamera(null)} />}
    {viewer !== null && <PhotoViewer photos={photos} urls={urls} index={viewer} onIndex={setViewer} onEdit={setEditing} onDelete={setDeleting} onClose={() => setViewer(null)} />}
    {editing && <PhotoDetailsSheet photo={editing} onSave={(data) => saveDetails(editing, data)} onClose={() => setEditing(null)} />}
    {timelapse && <Timelapse photos={series} urls={urls} onClose={() => setTimelapse(false)} />}
    <ConfirmDialog open={deleting !== null} busy={busy} destructive title="Foto löschen?"
      description={deleting ? `Das Foto vom ${longDate(deleting.taken_on)} wird dauerhaft gelöscht.` : ''} confirmLabel="Löschen"
      onCancel={() => setDeleting(null)} onConfirm={() => { const photo = deleting; setDeleting(null); if (photo) void remove(photo); }} />
  </div>;
}

/** The photo just taken. It develops in the tray while the upload finishes; undo removes it again. */
function SavedCard({ url, view, saving, nextView, busy, onChange, onUndo, onNext, onDismiss }: {
  url?: string; view: ForgeProgressPhotoView; saving: boolean; nextView?: ForgeProgressPhotoView; busy: boolean;
  onChange: () => void; onUndo: () => void; onNext: (view: ForgeProgressPhotoView) => void; onDismiss: () => void;
}) {
  return <section className="photo-fade-in overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }} aria-live="polite">
    <div className="flex gap-3 p-3">
      <div className="relative h-28 w-[84px] shrink-0 overflow-hidden rounded-xl bg-black">
        {url && <img src={url} alt="" className="photo-develop h-full w-full object-contain" />}
        <span aria-hidden="true" className="photo-safelight pointer-events-none absolute inset-0" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-2">
          <p className="flex-1 text-[15px] font-semibold" style={{ color: TEXT }}>{saving ? 'Wird entwickelt …' : 'Gespeichert'}</p>
          {!saving && <button type="button" onClick={onDismiss} aria-label="Schließen" className="tap -m-1 p-1 relative hit" style={{ color: FAINT }}><X size={16} /></button>}
        </div>
        <p className="mt-0.5 text-[12.5px]" style={{ color: DIM }}>{viewLabel(view)} · heute</p>
        {!saving && <div className="mt-auto flex gap-2 pt-2">
          <button type="button" onClick={onChange} className="tap h-9 rounded-xl px-3 text-[12.5px] font-semibold relative hit" style={{ color: TEXT, background: 'rgba(255,255,255,0.07)' }}>Ändern</button>
          <button type="button" onClick={onUndo} disabled={busy} className="tap flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-50 relative hit" style={{ color: DIM, background: 'rgba(255,255,255,0.04)' }}><Undo2 size={13} />Rückgängig</button>
        </div>}
        {saving && <Loader2 size={16} className="mt-auto animate-spin" style={{ color: FAINT }} />}
      </div>
    </div>
    {nextView && <button type="button" onClick={() => onNext(nextView)} className="tap flex w-full items-center gap-2 px-4 py-3 text-left text-[13px] font-medium" style={{ color: EMBER, borderTop: `1px solid ${LINE}` }}>
      <Plus size={15} />{viewLabel(nextView)} auch noch?
    </button>}
  </section>;
}

function CompareFacts({ before, after }: { before: ForgeProgressPhoto; after: ForgeProgressPhoto }) {
  const days = daysBetween(before.taken_on, after.taken_on);
  const delta = before.context.weight_kg != null && after.context.weight_kg != null ? after.context.weight_kg - before.context.weight_kg : null;
  const span = days >= 60 ? `${Math.round(days / 30)} Monate` : days >= 14 ? `${Math.round(days / 7)} Wochen` : `${days} ${days === 1 ? 'Tag' : 'Tage'}`;
  return <div className="flex items-baseline justify-center gap-5">
    <p className="text-center"><span className="forge-number block text-[20px]" style={{ color: TEXT }}>{span}</span><span className="text-[11.5px]" style={{ color: DIM }}>dazwischen</span></p>
    {delta != null && <p className="text-center"><span className="forge-number block text-[20px]" style={{ color: TEXT }}>{signedKg(delta)}</span><span className="text-[11.5px]" style={{ color: DIM }}>Gewicht</span></p>}
  </div>;
}

function PickRow({ label, photo, canBack, canForward, onStep, divider = false }: {
  label: string; photo: ForgeProgressPhoto; canBack: boolean; canForward: boolean; onStep: (by: number) => void; divider?: boolean;
}) {
  return <div className="flex items-center gap-2 px-2 py-1.5" style={{ borderTop: divider ? `1px solid ${LINE}` : 'none' }}>
    <button type="button" onClick={() => onStep(-1)} disabled={!canBack} aria-label={`${label}: älteres Foto`} className="tap flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25 relative hit" style={{ color: TEXT }}><ChevronLeft size={18} /></button>
    <div className="min-w-0 flex-1 text-center">
      <p className="text-[11px]" style={{ color: DIM }}>{label}</p>
      <p className="text-[13.5px] font-semibold" style={{ color: TEXT }}>{shortDate(photo.taken_on)}{photo.context.weight_kg != null && <span className="forge-number font-normal" style={{ color: DIM }}> · {kg(photo.context.weight_kg)} kg</span>}</p>
    </div>
    <button type="button" onClick={() => onStep(1)} disabled={!canForward} aria-label={`${label}: neueres Foto`} className="tap flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25 relative hit" style={{ color: TEXT }}><ChevronRight size={18} /></button>
  </div>;
}

function EmptyState() {
  return <section className="rounded-2xl p-5" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
    <h2 className="text-[16px] font-semibold" style={{ color: TEXT }}>Dein erstes Foto</h2>
    <ul className="mt-3 space-y-2 text-[13px] leading-relaxed" style={{ color: DIM }}>
      <li>Gleicher Spiegel, gleiches Licht, am besten morgens.</li>
      <li>Ab dem zweiten Foto liegt das letzte als Geist über der Kamera, damit du genauso stehst.</li>
      <li>Gewicht und Trainings des Tages hängt Forge automatisch an.</li>
    </ul>
  </section>;
}
