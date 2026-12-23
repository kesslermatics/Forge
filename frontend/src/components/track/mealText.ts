import { useCallback, useState } from 'react';
import { reducedMotion } from '../exitGhost';
import { addSpoken } from './dictation';

export const MAX_TEXT = 4000;

/** What is written into the text field of a food sheet, by hand or by voice. */
export interface MealText {
  text: string;
  /** Where the words that were just dictated start, while they light up. */
  fresh: number | null;
  /** How often something was dictated. */
  dictated: number;
  write: (text: string) => void;
  /** Adds spoken words at the end and returns the whole text. */
  dictate: (spoken: string) => string;
  /** The dictated words are just text from now on. */
  settle: () => void;
}

export function useMealText(initial: string): MealText {
  const [text, setText] = useState(initial);
  const [fresh, setFresh] = useState<number | null>(null);
  const [dictated, setDictated] = useState(0);
  const settle = useCallback(() => setFresh(null), []);
  return {
    text, fresh, dictated, settle,
    write: (value) => { setText(value); setFresh(null); },
    dictate: (spoken) => {
      const next = addSpoken(text, spoken, MAX_TEXT);
      setText(next.text);
      setFresh(reducedMotion() ? null : next.from);
      setDictated((count) => count + 1);
      return next.text;
    },
  };
}
