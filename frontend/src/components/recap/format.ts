/** One heat colour of metal per slide: cold iron, cherry red, yellow heat, quenched steel, white heat. */
export const THEMES = {
  iron: { bg: '#100d0a', fg: '#f2ece0', dim: 'rgba(242,236,224,0.62)', accent: '#ff8a2a' },
  cherry: { bg: '#6a130f', fg: '#ffe9dc', dim: 'rgba(255,233,220,0.68)', accent: '#ffb98a' },
  yellow: { bg: '#ff9d23', fg: '#1d0f03', dim: 'rgba(29,15,3,0.66)', accent: '#5a2400' },
  steel: { bg: '#132330', fg: '#e3edf3', dim: 'rgba(227,237,243,0.64)', accent: '#ffb38a' },
  sand: { bg: '#e8c58a', fg: '#1f160b', dim: 'rgba(31,22,11,0.66)', accent: '#8a3f0c' },
  slate: { bg: '#21282c', fg: '#eef1f2', dim: 'rgba(238,241,242,0.62)', accent: '#8fd6b0' },
  oak: { bg: '#2b1d13', fg: '#f6ead6', dim: 'rgba(246,234,214,0.62)', accent: '#e8c58a' },
  white: { bg: '#fff2da', fg: '#1d130a', dim: 'rgba(29,19,10,0.64)', accent: '#d2500c' },
  ember: { bg: '#16130f', fg: '#f2ece0', dim: 'rgba(242,236,224,0.62)', accent: '#e8c58a' },
  night: { bg: '#0a1120', fg: '#e8eef9', dim: 'rgba(214,226,245,0.62)', accent: '#ff9a3c' },
} as const;

export type ThemeName = keyof typeof THEMES;

const MINUS = '−';

export const fmt = (value: number, decimals = 0) =>
  value.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace('-', MINUS);

/** Always with a sign, using a real minus. */
export const signed = (value: number, decimals = 0) => `${value > 0 ? '+' : value < 0 ? '' : '±'}${fmt(value, decimals)}`;

export const dayMonth = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });

export const weekRange = (start: string, end: string) => {
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${end}T12:00:00`);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${dayMonth(end)}`;
  return `${dayMonth(start)} – ${dayMonth(end)}`;
};

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export const formatMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours}\u00a0Std. ${rest}\u00a0Min.` : `${rest}\u00a0Min.`;
};

export const monthYear = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
