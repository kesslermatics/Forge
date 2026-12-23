import { useCallback, useEffect, useState } from 'react';
import { dropFresh, loadFresh, peekFresh, putFresh } from './fresh';
import type { FreshOptions } from './fresh';

/** Everything one page needs, loaded together. */
export interface PageSource<T> extends FreshOptions {
  key: string;
  load: () => Promise<T>;
}

export const loadPage = <T,>(source: PageSource<T>): Promise<T> => loadFresh(source.key, source.load, source);

export interface PageData<T> {
  /** Undefined only until the first answer. */
  data: T | undefined;
  error: string | null;
  retry: () => void;
  /** Asks again and swaps the answer in quietly; a failure keeps what is there. */
  reload: () => Promise<void>;
  /** The page changed its own data; it is remembered for the next visit. */
  update: (next: T | ((current: T) => T)) => void;
}

/**
 * The data of a page: there at once when it is still fresh (the press on the tab already asked for it), otherwise
 * after one request. `source.key` decides what belongs together; the caller may build a new object every render.
 */
export function usePageData<T>(source: PageSource<T>): PageData<T> {
  const { key } = source;
  const [state, setState] = useState<{ key: string; data: T | undefined; error: string | null; own?: boolean }>(() => ({ key, data: peekFresh<T>(key), error: null }));
  const [attempt, setAttempt] = useState(0);
  if (state.key !== key) setState({ key, data: peekFresh<T>(key), error: null });

  useEffect(() => {
    let active = true;
    loadPage(source)
      .then((data) => { if (active) setState((current) => (current.key === key && current.data !== undefined ? current : { key, data, error: null })); })
      .catch((caught: unknown) => { if (active) setState((current) => (current.key === key && current.data !== undefined ? current : { key, data: undefined, error: caught instanceof Error ? caught.message : 'Das konnte nicht geladen werden.' })); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `source` is described completely by its key
  }, [key, attempt]);

  const retry = useCallback(() => { setState((current) => ({ ...current, error: null })); setAttempt((value) => value + 1); }, []);
  const reload = useCallback(async () => {
    dropFresh(key);
    const data = await loadPage(source).catch(() => undefined);
    if (data !== undefined) setState((current) => (current.key === key ? { key, data, error: null } : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const update = useCallback((next: T | ((current: T) => T)) => {
    setState((current) => {
      if (current.key !== key || current.data === undefined) return current;
      const data = typeof next === 'function' ? (next as (value: T) => T)(current.data) : next;
      return { ...current, data, own: true };
    });
  }, [key]);

  // Only the page's own changes are put back: an answer from before somebody else's write must not return.
  const { data, own } = state;
  useEffect(() => {
    if (own && data !== undefined && state.key === key) putFresh(key, data, source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, own]);

  return { data: state.key === key ? data : undefined, error: state.key === key ? state.error : null, retry, reload, update };
}
