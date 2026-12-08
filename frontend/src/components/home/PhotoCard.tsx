import { Camera, ChevronRight, Images } from 'lucide-react';

const STEEL = '#c3ccd2';
const TEXT = '#f2ece0';
const DIM = 'rgba(242,236,226,0.52)';

/** Whole days between two Berlin calendar days (``YYYY-MM-DD``). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / 86_400_000);

/**
 * Progress on Home: how long ago the last photo was and one tap to the camera. Never the photo itself,
 * because Home is sometimes shown to others. Due (older than a week) it gets a dot.
 */
export default function PhotoCard({ latest, today, due, onCamera, onOpen }: {
  /** Day of the latest photo, null without any. */
  latest: string | null;
  today: string;
  due: boolean;
  onCamera: () => void;
  onOpen: () => void;
}) {
  const days = latest ? daysBetween(latest, today) : null;
  const text = days === null ? 'Noch kein Fortschrittsfoto' : days <= 0 ? 'Letztes Foto heute' : days === 1 ? 'Letztes Foto gestern' : `Letztes Foto vor ${days} Tagen`;
  return <section className="card-forge forge-anim flex items-center gap-3 p-3.5" aria-label="Fortschrittsfotos">
    <button type="button" onClick={onOpen} className="tap flex min-w-0 flex-1 items-center gap-3 text-left">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: STEEL, background: 'rgba(195,204,210,0.09)' }}>
        <Images size={18} />
        {due && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full" style={{ background: STEEL, boxShadow: `0 0 6px ${STEEL}`, border: '1.5px solid #100e0b' }} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold" style={{ color: TEXT }}>Fortschritt</span>
        <span className="block truncate text-[12px]" style={{ color: due ? STEEL : DIM }}>{text}{due ? ' · fällig' : ''}</span>
      </span>
      <ChevronRight size={16} style={{ color: DIM }} />
    </button>
    <button type="button" onClick={onCamera} aria-label="Foto machen" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: '#15110d', background: STEEL }}>
      <Camera size={19} />
    </button>
  </section>;
}
