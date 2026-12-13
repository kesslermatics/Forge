/**
 * Ragnarök is the only place in Forge in night blue: the contrast says "here is the game". Embers and gold
 * stay the accents of the forge.
 */
export const NIGHT = {
  deep: '#060a14',
  base: '#0a1120',
  raised: '#0f182c',
  panel: 'rgba(12,19,36,0.92)',
  line: 'rgba(156,195,255,0.14)',
  lineStrong: 'rgba(156,195,255,0.26)',
  text: '#e8eef9',
  dim: 'rgba(214,226,245,0.58)',
  faint: 'rgba(214,226,245,0.34)',
  moon: '#9cc3ff',
  ember: '#ff9a3c',
  gold: '#f3c46b',
  goldDeep: '#c98a2e',
  rune: '#ffb35c',
  miss: 'rgba(214,226,245,0.22)',
  danger: '#f2a08a',
} as const;

import { apiUrl } from '../../api/api';

export const asset = (name: string) => `/ragnarok/${name}.webp`;
/** The picture of Walhall at its stage (1–8); the empty plot before the first stone. */
export const walhallImage = (stage: number) => (stage > 0 ? asset(`walhall-${Math.min(stage, 8)}`) : asset('bauplatz'));
/** A picture made while playing: the backend sends a signed path under /api, the preview a plain one. */
export const picture = (path: string) => (path.startsWith('/api/') ? apiUrl(path) : path);

/** German day and number formats. */
export const fmt = (value: number, digits = 0) =>
  new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);

export const signedXp = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${fmt(Math.abs(value), Math.abs(value) < 10 && value % 1 ? 1 : 0)}`;

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const dayLabel = (iso: string, today?: string) => {
  if (today && iso === today) return 'Heute';
  if (today) {
    const yesterday = new Date(`${today}T12:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    if (yesterday.toISOString().slice(0, 10) === iso) return 'Gestern';
  }
  const date = new Date(`${iso}T12:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()}.${date.getUTCMonth() + 1}.`;
};

export const shortDate = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  return `${date.getUTCDate()}.${date.getUTCMonth() + 1}.`;
};
