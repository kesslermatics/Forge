/**
 * Feuerprobe look: your fire in ember, the rival in "Anlassblau" (the blue of tempered steel), the seam
 * between both in white heat. Numbers stay in Inter, words may use the display type.
 */
export const ME = '#ff9a3c';
export const ME_HOT = '#ffd38f';
export const RIVAL = '#6f9fe8';
export const RIVAL_HOT = '#b9d2ff';
export const SEAM = '#fff6dc';
export const TEXT = '#f2ece0';
export const DIM = 'rgba(242,236,226,0.55)';
export const FAINT = 'rgba(242,236,226,0.34)';
export const LINE = 'rgba(255,247,235,0.07)';
export const PANEL = { background: 'rgba(255,247,235,0.03)', border: '1px solid rgba(255,154,60,0.14)' } as const;
export const GOLD = '#efc062';

/** Glow colour names of the temperature (rules.GLOW) and how they look. */
const GLOW_HEX: Record<string, string> = {
  Dunkelrot: '#8b1e12', Kirschrot: '#c0281b', Hellrot: '#e8432a', Orange: '#ff8a2a', Gelb: '#ffc23d',
  Hellgelb: '#ffe27a', 'Weißglut': '#fff6dc', Schmelzpunkt: '#ffffff',
};
export const GLOW_STEPS: [number, string][] = [
  [550, 'Dunkelrot'], [750, 'Kirschrot'], [850, 'Hellrot'], [950, 'Orange'], [1050, 'Gelb'], [1200, 'Hellgelb'], [1300, 'Weißglut'], [1538, 'Schmelzpunkt'],
];
export const glowHex = (name: string | null | undefined) => (name && GLOW_HEX[name]) || '#5b4636';
export const glowOf = (temperature: number) => {
  let name: string | null = null;
  for (const [threshold, label] of GLOW_STEPS) if (temperature >= threshold) name = label;
  return name;
};

/** 1.538 · 0,6 · −0,34 (real minus sign). */
export function de(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '–';
  const text = Math.abs(value).toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (value < 0 && Number(Math.abs(value).toFixed(decimals)) !== 0 ? '−' : '') + text;
}
export const signed = (value: number, decimals = 0) => `${value > 0 ? '+' : value === 0 ? '±' : ''}${de(value, decimals)}`;
export const pct = (share: number, decimals = 0) => `${de(share * 100, decimals)} %`;

const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
export const shortDay = (iso: string) => { const [, m, d] = iso.split('-'); return `${d}.${m}.`; };
export const longDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${d}. ${MONTHS[m - 1]} ${y}`; };
export const weekday = (iso: string) => ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${iso}T12:00:00`).getDay()];
export const clock = (iso: string | null) => iso
  ? new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso))
  : '';

export const RULE_LABEL: Record<string, string> = {
  'R-SATZ': 'Sätze', 'R-PR': 'Rekorde', 'R-TRACK': 'Tracken', 'R-KCAL': 'Kalorien', 'R-PROT': 'Protein', 'R-WIEG': 'Wiegen',
  'R-TREND': 'Wochentrend', 'R-MEIL': 'Meilensteine', 'R-AUFTRAG': 'Aufträge', 'R-BAHN': 'Bahnen', 'G-ZWISCHEN': 'Zwischengericht', 'G-MONAT': 'Monatsgericht',
};
export const STATUS_LABEL: Record<string, string> = { glimmend: 'glimmend', glut: 'Glut', ausgesetzt: 'ausgesetzt', storniert: 'storniert' };
export const STATUS_COLOR: Record<string, string> = { glimmend: ME_HOT, glut: ME, ausgesetzt: '#f2b05e', storniert: 'rgba(242,236,226,0.34)' };
