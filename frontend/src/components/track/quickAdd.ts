import { createContext, useContext, useEffect, useRef } from 'react';
import type { MealSlot, SmartTrackItem, SmartTrackOption } from '../../api/api';
import type { BasketItem, SmartLeftover } from './basketStore';

/** One food of what was said or typed, with its place in the diary. */
export interface QuickRow {
  /** Its position in the sentence. */
  key: string;
  /** Its diary entry. */
  id: string;
  date: string;
  slotId: string | null;
  said: SmartTrackItem;
  /** Neither of the two: still being looked up. */
  item?: BasketItem;
  leftover?: SmartLeftover;
}

/** `reading`: being recognised, `saving`: on its way into the diary, `done`: it is in there and can be corrected. */
export type QuickStage = 'idle' | 'reading' | 'saving' | 'done' | 'failed';

export interface QuickAdd {
  stage: QuickStage;
  /** What was said; null when there is nothing to show. */
  text: string | null;
  parsed: SmartTrackItem[] | null;
  rows: QuickRow[];
  slots: MealSlot[];
  minKcal: number;
  error: string | null;
  /** Counts up whenever the diary has changed. */
  writes: number;
  say: (text: string, slots: MealSlot[]) => void;
  /** After a failure: once more from where it stopped. */
  again: () => void;
  /** After a failure: leave it. */
  discard: () => void;
  /** Takes everything of this sentence out of the diary again. */
  undo: () => void;
  /** Everything is right; the result goes. */
  close: () => void;
  setAmount: (row: QuickRow, amount: number) => void;
  swap: (row: QuickRow, option: SmartTrackOption, keepAmount: boolean) => void;
  confirm: (row: QuickRow) => void;
  move: (row: QuickRow, slotId: string) => void;
  /** One of the candidates for a food that had no pick. */
  take: (row: QuickRow, option: SmartTrackOption) => void;
  remove: (row: QuickRow) => void;
  /** The result is on the screen as long as somebody watches; otherwise a toast tells about it. */
  watch: () => () => void;
}

export const QuickAddContext = createContext<QuickAdd | null>(null);

/** Null outside the app's layout (the preview pages). */
export const useQuickAdd = () => useContext(QuickAddContext);

/** Calls `onWrite` when a quickly added food has just changed the diary. */
export function useQuickWrites(onWrite: () => void) {
  const writes = useQuickAdd()?.writes ?? 0;
  const seen = useRef(writes);
  const handler = useRef(onWrite);
  useEffect(() => { handler.current = onWrite; });
  useEffect(() => {
    if (writes === seen.current) return;
    seen.current = writes;
    handler.current();
  }, [writes]);
}
