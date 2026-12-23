/** Puts dictated words into the text field the way somebody would have typed them. */

const UNITS: Record<string, string> = { gramm: 'g', kilogramm: 'kg', kilo: 'kg', milliliter: 'ml', liter: 'l' };
const LINKS = 'und|mit|plus|dazu|sowie|noch';

/** "50 Gramm Haferflocken." -> "50 g Haferflocken" */
export function tidySpoken(spoken: string): string {
  return spoken.replace(/\s+/g, ' ').trim()
    .replace(/(\d)\s?(Kilogramm|Gramm|Kilo|Milliliter|Liter)(?![\p{L}])/giu, (_, digit: string, unit: string) => `${digit} ${UNITS[unit.toLowerCase()]}`)
    .replace(/[.\s]+$/, '');
}

/** `text` with the spoken words at its end, and where they start. */
export function addSpoken(text: string, spoken: string, limit: number): { text: string; from: number } {
  const words = tidySpoken(spoken);
  if (!words) return { text, from: text.length };
  if (!text.trim()) return { text: words.slice(0, limit), from: 0 };
  // A new line was started on purpose.
  const written = /\n\s*$/.test(text) ? text.replace(/[^\S\n]+$/, '') : text.trimEnd();
  const linked = /[\n,;:.!?+(]$/.test(written) || new RegExp(`(^|\\s)(${LINKS})$`, 'i').test(written) || new RegExp(`^(${LINKS})\\s`, 'i').test(words);
  const start = written.endsWith('\n') ? written : `${written}${linked ? ' ' : ', '}`;
  // Speech recognition starts every recording like a sentence.
  const added = written.endsWith('\n') || /[.!?]$/.test(written) ? words : words.replace(new RegExp(`^(${LINKS}|eine?[nrms]?)(?=\\s)`, 'i'), (word) => word.toLowerCase());
  return { text: `${start}${added}`.slice(0, limit), from: Math.min(start.length, limit) };
}
