import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, Film, LockKeyhole, Plus, Undo2, X } from 'lucide-react';
import { createForgeProgressPhoto, deleteForgeProgressPhoto, updateForgeProgressPhoto } from '../api/api';
import type { ForgeProgressPhoto, ForgeProgressPhotoView } from '../api/api';
import PageLoad from '../loading/PageLoad';
import { photosPage } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import ConfirmDialog from './ConfirmDialog';
import { haptic, useGoBack } from './navigation';
import { refreshNavStatus } from './nav/useNavStatus';
import PageHead from './forge/PageHead';
import { Segment } from './form/fields';
import Collapse from './track/Collapse';
import SwapLabel from './track/SwapLabel';
import ProgressCamera from './progress/ProgressCamera';
import CompareSlider from './progress/CompareSlider';
import PhotoImage from './progress/PhotoImage';
import PhotoViewer from './progress/PhotoViewer';
import PhotoDetailsSheet from './progress/PhotoDetailsSheet';
import Timelapse from './progress/Timelapse';
import { dropPhoto, putPhoto, usePhotoUrls, wantPhoto } from './progress/photoImages';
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

/** The photo on its way into the album: first only the local picture, then the stored one. */
interface Tray { url: string | null; view: ForgeProgressPhotoView; photo: ForgeProgressPhoto | null }

/**
 * Progress, the darkroom: one tap opens the camera, the photo is saved the moment it is taken and
 * develops in the list. Below: before and after of one view, and the history by day.
 * Colours stay neutral so skin tones look true.
 */
export default function ForgeProgressPhotosPage() {
  const page = usePageData(photosPage);
  const goBack = useGoBack('/dashboard');
  const photos = useMemo(() => [...(page.data?.items ?? [])].sort(byNewest), [page.data]);
  const total = page.data?.total ?? 0;
  const urls = usePhotoUrls();
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  // `?camera=1` (quick menu, app shortcut) opens the camera straight away.
  const [camera, setCamera] = useState<ForgeProgressPhotoView | null>(() => params.get('camera') ? storedView() : null);
  const [tray, setTray] = useState<Tray | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [editing, setEditing] = useState<ForgeProgressPhoto | null>(null);
  const [deleting, setDeleting] = useState<ForgeProgressPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [compareView, setCompareView] = useState<ForgeProgressPhotoView | null>(null);
  const [pair, setPair] = useState<{ before: string; after: string } | null>(null);
  const [timelapse, setTimelapse] = useState(false);
  const saving = tray !== null && tray.photo === null;

  useEffect(() => { if (params.get('camera')) setParams({}, { replace: true }); }, [params, setParams]);

  const change = (next: (items: ForgeProgressPhoto[]) => ForgeProgressPhoto[], by = 0) => {
    // Taken before the album was there: ask for it again, now with the new photo.
    if (!page.data) { void page.reload(); return; }
    page.update((current) => ({ ...current, items: next(current.items), total: Math.max(0, current.total + by) }));
  };

  const latestOf = (view: ForgeProgressPhotoView) => photos.find((photo) => photo.view === view);
  // The camera lays the last photo of a view over the live image.
  useEffect(() => { if (camera) VIEWS.forEach((item) => wantPhoto(photos.find((photo) => photo.view === item.value)?.id)); }, [camera, photos]);
  const ghost = (view: ForgeProgressPhotoView) => {
    const photo = latestOf(view);
    const url = photo && urls[photo.id];
    return url ? { url, date: photo.taken_on } : null;
  };
  const openCamera = (view = storedView()) => { haptic('tap'); setError(null); setCamera(view); };

  const capture = async (file: File, view: ForgeProgressPhotoView) => {
    setCamera(null);
    setError(null);
    localStorage.setItem(LAST_VIEW_KEY, view);
    const localUrl = URL.createObjectURL(file);
    setTray({ url: localUrl, view, photo: null });
    setTrayOpen(true);
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('taken_on', berlinToday());
      form.append('view', view);
      const created = await createForgeProgressPhoto(form);
      // The local copy is the same picture: no need to download it again.
      putPhoto(created.id, localUrl);
      change((items) => [created, ...items], 1);
      setTray({ url: localUrl, view, photo: created });
      setFresh(created.id);
      setCompareView(view);
      setPair(null);
      haptic('success');
      refreshNavStatus();
    } catch (caught: unknown) {
      setTrayOpen(false);
      setError(caught instanceof Error ? caught.message : 'Foto konnte nicht gespeichert werden.');
      haptic('warning');
    }
  };

  const remove = async (photo: ForgeProgressPhoto) => {
    setBusy(true); setError(null);
    try {
      await deleteForgeProgressPhoto(photo.id);
      const left = photos.length - 1;
      change((items) => items.filter((item) => item.id !== photo.id), -1);
      if (tray?.photo?.id === photo.id) setTrayOpen(false);
      setPair(null);
      if (viewer !== null) setViewer(left ? Math.min(viewer, left - 1) : null);
      window.setTimeout(() => dropPhoto(photo.id), 400);
      haptic('delete');
      refreshNavStatus();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Foto konnte nicht gelöscht werden.');
    } finally { setBusy(false); }
  };

  const saveDetails = async (photo: ForgeProgressPhoto, data: { taken_on: string; view: ForgeProgressPhotoView; note: string | null }) => {
    const updated = await updateForgeProgressPhoto(photo.id, data);
    const next = photos.map((item) => item.id === updated.id ? updated : item).sort(byNewest);
    change(() => next);
    setTray((current) => (current?.photo?.id === updated.id ? { ...current, view: updated.view, photo: updated } : current));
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
  const nextView = tray?.photo ? VIEWS.find((item) => item.value !== 'other' && !takenToday.has(item.value)) : undefined;
  const last = photos[0];
  const oldest = photos.at(-1);
  const sub = !page.data ? null : total ? `${total} ${total === 1 ? 'Foto' : 'Fotos'} seit ${new Date(`${oldest?.taken_on}T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}` : 'Dein Körper, Woche für Woche';

  return <div className="space-y-6 pb-4">
    <PageHead title="Fortschritt" sub={sub} onBack={goBack} />

    <PageLoad id="photos" data={page.data} error={page.error} onRetry={page.retry} cards={[56, 420, 300]}>
      {() => <>
        {photos.length > 0 && <section className="space-y-2">
          <button type="button" onClick={() => openCamera()} disabled={saving}
            className="tap flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-[16px] font-semibold disabled:opacity-60" style={{ ...EMBER_BUTTON, boxShadow: '0 10px 28px rgba(255,122,26,0.22)' }}>
            <Camera size={20} />Foto machen
          </button>
          <p className="flex items-center justify-center gap-1.5 text-[11.5px]" style={{ color: FAINT }}><LockKeyhole size={11} />{last ? `Zuletzt ${agoLabel(last.taken_on)} · ` : ''}privat, nie an eine KI gesendet</p>
        </section>}

        <Collapse open={error !== null}>{error && <div role="alert" className="mt-6 flex items-start gap-3 rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>
          <span className="flex-1">{error}</span><button type="button" onClick={() => setError(null)} aria-label="Hinweis schließen" className="tap hit relative"><X size={15} /></button>
        </div>}</Collapse>

        {/* The photo that was just taken: saving, then developing, with undo. */}
        <Collapse open={trayOpen}>{tray && <div className={photos.length || error ? 'pt-6' : ''}><SavedCard tray={tray} nextView={nextView?.value} busy={busy}
          onChange={() => tray.photo && setEditing(tray.photo)} onUndo={() => tray.photo && void remove(tray.photo)}
          onNext={openCamera} onDismiss={() => setTrayOpen(false)} /></div>}</Collapse>

        {!photos.length && !trayOpen && <FirstPhoto onCamera={() => openCamera()} />}

        {/* Before and after. */}
        {activeView && series.length > 0 && <section className="space-y-3 pt-6">
          <div className="flex min-h-10 items-center justify-between gap-3">
            <h2 className="forge-display text-[24px]" style={{ color: TEXT }}>Vergleich</h2>
            {series.length >= 3 && <button type="button" onClick={() => setTimelapse(true)} className="tap hit relative flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold" style={{ color: STEEL, border: `1px solid ${LINE}` }}><Film size={14} />Zeitraffer</button>}
          </div>
          {views.length > 1 && <Segment tone="steel" label="Ansicht vergleichen" value={activeView} options={views} onChange={(view) => { setCompareView(view); setPair(null); }} />}

          {before && after && before.id !== after.id
            ? <>
              <CompareSlider key={activeView} before={before} after={after} />
              <CompareFacts before={before} after={after} />
              <div className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
                <PickRow label="Vorher" photo={before} canBack={series.indexOf(before) > 0} canForward={series.indexOf(before) < series.indexOf(after) - 1} onStep={(by) => step('before', by)} />
                <PickRow label="Nachher" photo={after} canBack={series.indexOf(after) > series.indexOf(before) + 1} canForward={series.indexOf(after) < series.length - 1} onStep={(by) => step('after', by)} divider />
              </div>
            </>
            : after && <div className="rounded-2xl p-4 text-center" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
              <span className="mx-auto block max-h-72 overflow-hidden rounded-xl" style={{ aspectRatio: `${after.width / after.height || 0.75}` }}><PhotoImage key={after.id} photo={after} alt={`Foto ${viewLabel(after.view)}`} className="h-full w-full" /></span>
              <p className="mt-3 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Ab dem zweiten Foto dieser Ansicht siehst du hier vorher und nachher übereinander.</p>
            </div>}
        </section>}

        {/* The history by day. */}
        {months.length > 0 && <section className="space-y-4 pt-8">
          <h2 className="forge-display text-[24px]" style={{ color: TEXT }}>Verlauf</h2>
          {months.map(([month, days]) => <div key={month} className="space-y-2">
            <h3 className="px-1 text-[12px] font-semibold" style={{ color: STEEL }}>{new Date(`${month}-15T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h3>
            <div className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }}>
              {days.map((day, row) => {
                const weight = day.items.find((photo) => photo.context.weight_kg != null)?.context.weight_kg ?? null;
                const delta = weight != null && firstWeight != null && day.date !== oldest?.taken_on ? weight - firstWeight : null;
                return <div key={day.date} className="flex items-center gap-3 px-3 py-3" style={{ borderTop: row ? `1px solid ${LINE}` : 'none' }}>
                  <div className="w-11 shrink-0 text-center">
                    <p className="forge-number text-[20px] leading-none" style={{ color: TEXT }}>{Number(day.date.slice(8))}</p>
                    <p className="mt-1 text-[11px]" style={{ color: DIM }}>{new Date(`${day.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short' })}</p>
                  </div>
                  <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
                    {day.items.map((photo) => <button key={photo.id} type="button" onClick={() => setViewer(photos.indexOf(photo))} aria-label={`${viewLabel(photo.view)}, ${longDate(photo.taken_on)} ansehen`}
                      className="tap relative h-24 shrink-0 overflow-hidden rounded-xl" style={{ aspectRatio: `${photo.width / photo.height || 0.75}` }}>
                      <PhotoImage photo={photo} className="h-full w-full" develop={fresh === photo.id} />
                      <span className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-3 text-left text-[10px] font-medium" style={{ color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,0.65))' }}>{viewLabel(photo.view)}</span>
                    </button>)}
                  </div>
                  {weight != null && <div className="shrink-0 text-right">
                    <p className="forge-number text-[14px]" style={{ color: TEXT }}>{kg(weight)} kg</p>
                    {delta != null && <p className="forge-number mt-0.5 text-[11.5px]" style={{ color: DIM }}>{signedKg(delta)}</p>}
                  </div>}
                </div>;
              })}
            </div>
          </div>)}
          {total > photos.length && <p className="text-center text-[11.5px]" style={{ color: FAINT }}>Die neuesten {photos.length} von {total} Fotos.</p>}
        </section>}
      </>}
    </PageLoad>

    {camera && <ProgressCamera initialView={camera} ghost={ghost} busy={saving} onCapture={(file, view) => void capture(file, view)} onClose={() => setCamera(null)} />}
    {viewer !== null && <PhotoViewer photos={photos} index={viewer} onIndex={setViewer} onEdit={setEditing} onDelete={setDeleting} onClose={() => setViewer(null)} />}
    {editing && <PhotoDetailsSheet photo={editing} onSave={(data) => saveDetails(editing, data)} onClose={() => setEditing(null)} />}
    {timelapse && <Timelapse photos={series} onClose={() => setTimelapse(false)} />}
    <ConfirmDialog open={deleting !== null} busy={busy} destructive title="Foto löschen?"
      description={deleting ? `Das Foto vom ${longDate(deleting.taken_on)} wird dauerhaft gelöscht.` : ''} confirmLabel="Löschen"
      onCancel={() => setDeleting(null)} onConfirm={() => { const photo = deleting; setDeleting(null); if (photo) void remove(photo); }} />
  </div>;
}

/** The photo just taken. It develops in the tray while the upload finishes; undo removes it again. */
function SavedCard({ tray, nextView, busy, onChange, onUndo, onNext, onDismiss }: {
  tray: Tray; nextView?: ForgeProgressPhotoView; busy: boolean;
  onChange: () => void; onUndo: () => void; onNext: (view: ForgeProgressPhotoView) => void; onDismiss: () => void;
}) {
  const saved = tray.photo !== null;
  return <section className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${LINE}` }} aria-live="polite">
    <div className="flex gap-3 p-3">
      <div className="relative h-28 w-[84px] shrink-0 overflow-hidden rounded-xl bg-black">
        {tray.url && <img key={tray.url} src={tray.url} alt="" className="photo-develop h-full w-full object-contain" />}
        <span aria-hidden="true" className="photo-safelight pointer-events-none absolute inset-0" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-2">
          <p className="flex-1 text-[15px] font-semibold" style={{ color: TEXT }}><SwapLabel align="start" id={saved ? 'saved' : 'saving'} text={saved ? 'Gespeichert' : 'Wird entwickelt …'} /></p>
          <button type="button" onClick={onDismiss} disabled={!saved} aria-label="Schließen" className="tap hit relative -m-1 p-1 disabled:opacity-0" style={{ color: FAINT, transition: 'opacity 0.2s ease-out' }}><X size={16} /></button>
        </div>
        <p className="mt-0.5 text-[12.5px]" style={{ color: DIM }}>{viewLabel(tray.view)} · {tray.photo && tray.photo.taken_on !== berlinToday() ? shortDate(tray.photo.taken_on) : 'heute'}</p>
        {/* The places are there from the start; only the light goes on once it is saved. */}
        <div className="mt-auto flex gap-2 pt-2" style={{ opacity: saved ? 1 : 0, transition: 'opacity 0.24s ease-out' }} inert={!saved}>
          <button type="button" onClick={onChange} className="tap hit relative h-9 rounded-xl px-3 text-[12.5px] font-semibold" style={{ color: TEXT, background: 'rgba(255,255,255,0.07)' }}>Ändern</button>
          <button type="button" onClick={onUndo} disabled={busy} className="tap hit relative flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-50" style={{ color: DIM, background: 'rgba(255,255,255,0.04)' }}><Undo2 size={13} />Rückgängig</button>
        </div>
      </div>
    </div>
    <Collapse open={saved && nextView !== undefined}>{nextView && <button type="button" onClick={() => onNext(nextView)} className="tap flex w-full items-center gap-2 px-4 py-3 text-left text-[13px] font-medium" style={{ color: EMBER, borderTop: `1px solid ${LINE}` }}>
      <Plus size={15} />{viewLabel(nextView)} auch noch?
    </button>}</Collapse>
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

/** Before the first photo: the viewfinder is already open, with the outline that will later show the last pose. */
function FirstPhoto({ onCamera }: { onCamera: () => void }) {
  return <section>
    <div className="photo-finder">
      <svg viewBox="0 0 200 250" aria-hidden="true" className="absolute inset-0 h-full w-full" fill="none" stroke="rgba(195,204,210,0.5)" strokeWidth="1.4" strokeDasharray="4 5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="100" cy="62" rx="15.5" ry="19.5" />
        <path d="M93 80 C93 88 91 91 84 94 C73 98 63 99 59 109 C55 120 54 134 51 150 C49 162 46 172 45 184 M107 80 C107 88 109 91 116 94 C127 98 137 99 141 109 C145 120 146 134 149 150 C151 162 154 172 155 184" />
        <path d="M57 186 C60 170 64 156 67 142 C68 136 69 130 70 124 C72 140 75 152 75 164 C75 178 69 188 67 204 C65 220 66 236 67 250 M143 186 C140 170 136 156 133 142 C132 136 131 130 130 124 C128 140 125 152 125 164 C125 178 131 188 133 204 C135 220 134 236 133 250" />
        <path d="M97 250 C98 238 99 226 100 216 C101 226 102 238 103 250" />
      </svg>
      <i /><i /><i /><i />
      <button type="button" onClick={onCamera} aria-label="Erstes Foto machen" className="tap absolute inset-x-0 bottom-7 mx-auto flex h-14 w-fit items-center gap-2.5 rounded-full px-6 text-[16px] font-semibold" style={{ ...EMBER_BUTTON, boxShadow: '0 10px 30px rgba(0,0,0,0.5), 0 0 34px rgba(255,122,26,0.3)' }}><Camera size={20} />Erstes Foto</button>
    </div>
    <p className="mx-auto mt-5 max-w-[330px] text-center text-[13.5px] leading-relaxed" style={{ color: DIM }}>Gleicher Spiegel, gleiches Licht, am besten morgens. Beim nächsten Mal liegt dieses Foto durchscheinend über der Kamera, damit du genauso stehst.</p>
    <p className="mt-4 flex items-center justify-center gap-1.5 text-[11.5px]" style={{ color: FAINT }}><LockKeyhole size={11} />Privat, nie an eine KI gesendet</p>
  </section>;
}
