import type { ForgeProgressPhotoView } from '../../api/api';

/**
 * "Dunkelkammer": the progress pages stay neutral so skin tones look true, with cool steel for
 * structure and a little ember only where you act.
 */
export const TEXT = '#f2f0ec';
export const DIM = 'rgba(236,236,232,0.55)';
export const FAINT = 'rgba(236,236,232,0.35)';
export const STEEL = '#c3ccd2';
export const LINE = 'rgba(195,204,210,0.16)';
export const PANEL = 'rgba(255,255,255,0.03)';
export const EMBER = '#ff9a3c';
export const EMBER_BUTTON = { color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)' } as const;

export const VIEWS: Array<{ value: ForgeProgressPhotoView; label: string }> = [
  { value: 'front', label: 'Vorne' }, { value: 'side', label: 'Seite' },
  { value: 'back', label: 'Hinten' }, { value: 'other', label: 'Sonstiges' },
];
export const viewLabel = (view: ForgeProgressPhotoView) => VIEWS.find((item) => item.value === view)?.label ?? view;

export const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: '2-digit' });
/** Today in Berlin, the day the app tracks in. */
export const berlinToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
