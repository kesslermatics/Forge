import { useMemo } from 'react';
import type { SmartTrackItem } from '../../api/api';
import { markWords } from './sourceWords';

/** As the foods pop up below. */
const WORD_STAGGER_MS = 70;

/** The user's own text while it is read: light passes over it, then the words that were recognised light up. */
export default function ReadingText({ text, parsed, small = false }: { text: string; parsed: SmartTrackItem[] | null; small?: boolean }) {
  const words = useMemo(() => markWords(text, parsed?.map((item) => item.name) ?? []), [text, parsed]);
  return <p className={`smart-source ${small ? 'smart-source-small' : ''} ${parsed ? '' : 'smart-sweep'}`} data-read={Boolean(parsed)}>
    {parsed ? words.map((word, index) => word.food == null ? word.text
      : <span key={index} className="smart-word" style={{ animationDelay: `${word.food * WORD_STAGGER_MS}ms` }}>{word.text}</span>) : text}
  </p>;
}
