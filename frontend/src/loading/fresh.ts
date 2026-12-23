/**
 * Answers that are still true: asked for once, shared by everyone who needs them now, and kept for a short while.
 *
 * Every write of this app throws away what it may have changed (`forget`), so nothing shown from here is older than
 * the user's own last action. It never shows an old value and swaps it later.
 */
interface Entry {
  promise: Promise<unknown>;
  value: unknown;
  ready: boolean;
  at: number;
  keepMs: number;
  changedBy: RegExp | null;
}

const entries = new Map<string, Entry>();

export interface FreshOptions {
  keepMs: number;
  /** Only writes to these addresses can change the answer; without it every write does. */
  changedBy?: RegExp;
}

const usable = (entry: Entry | undefined): entry is Entry => entry !== undefined && (!entry.ready || Date.now() - entry.at < entry.keepMs);

/** The answer for `key`: the known one, the one already on its way, or a new request. A failure is not kept. */
export function loadFresh<T>(key: string, request: () => Promise<T>, { keepMs, changedBy }: FreshOptions): Promise<T> {
  const known = entries.get(key);
  if (usable(known)) return known.promise as Promise<T>;
  const entry: Entry = { promise: Promise.resolve(), value: undefined, ready: false, at: 0, keepMs, changedBy: changedBy ?? null };
  const answer = request().then(
    (value) => { entry.value = value; entry.ready = true; entry.at = Date.now(); return value; },
    (error: unknown) => { if (entries.get(key) === entry) entries.delete(key); throw error; },
  );
  entry.promise = answer;
  entries.set(key, entry);
  return answer;
}

/** The answer if it is already there, for drawing the page at once. */
export function peekFresh<T>(key: string): T | undefined {
  const known = entries.get(key);
  return usable(known) && known.ready ? known.value as T : undefined;
}

/** What the page knows after its own change. */
export function putFresh<T>(key: string, value: T, { keepMs, changedBy }: FreshOptions): void {
  entries.set(key, { promise: Promise.resolve(value), value, ready: true, at: Date.now(), keepMs, changedBy: changedBy ?? null });
}

/** Something was written at `address` (without one: anything may have changed). Requests on their way are not reused either. */
export function forget(address?: string): void {
  for (const [key, entry] of entries) {
    if (address === undefined || entry.changedBy === null || entry.changedBy.test(address)) entries.delete(key);
  }
}

export const dropFresh = (key: string): void => { entries.delete(key); };

/** Back in the app after it was in the background: other devices and the night may have changed everything. */
export function forgetOnReturn(): void {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') forget(); });
}
