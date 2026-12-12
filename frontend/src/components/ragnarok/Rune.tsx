/**
 * Elder Futhark runes drawn as strokes: the app's fonts have no rune glyphs, and drawn lines glow better anyway.
 * Index 0–7 are the day runes of a trial (ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ), 8 is ᛟ (othala, the stamp of a passed trial).
 */
const STROKES: string[] = [
  'M4 2v16M4 6l6-4M4 11l6-4',          // ᚠ fehu
  'M3 18V2l6 4v12',                    // ᚢ uruz
  'M4 2v16M4 6l5 4-5 4',               // ᚦ thurisaz
  'M4 2v16M4 2l6 4M4 8l6 4',           // ᚨ ansuz
  'M4 18V2l5 4-5 4 6 8',               // ᚱ raidho
  'M9 3 3 10l6 7',                     // ᚲ kaunan
  'M2 3l8 14M10 3 2 17',               // ᚷ gebo
  'M4 18V2l5 4-5 4',                   // ᚹ wunjo
  'M6 2l4 5-7 10M6 2 2 7l7 10',        // ᛟ othala
];

export default function Rune({ index, size = 20, color = 'currentColor', glow }: { index: number; size?: number; color?: string; glow?: string }) {
  return <svg width={size * 0.6} height={size} viewBox="0 0 12 20" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" style={glow ? { filter: `drop-shadow(0 0 4px ${glow})` } : undefined}>
    <path d={STROKES[index % STROKES.length]} />
  </svg>;
}

export const OTHALA = 8;
