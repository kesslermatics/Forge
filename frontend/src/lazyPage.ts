import { lazy } from 'react';
import type { ComponentType } from 'react';

type Loader = () => Promise<{ default: ComponentType }>;

const RELOAD_KEY = 'forge-chunk-reload';
const RELOAD_PAUSE_MS = 30_000;
const waiting: Loader[] = [];
let fetchingAhead = false;

/** A page whose code is loaded when it is opened. `ahead` also fetches it in the background once Home stands. */
export function lazyPage(load: Loader, ahead = false) {
  if (ahead) waiting.push(load);
  return lazy(load);
}

/** Fetches the code of the main pages one after the other, so a tab opens without a wait. */
export async function fetchPagesAhead(): Promise<void> {
  if (fetchingAhead) return;
  fetchingAhead = true;
  while (waiting.length) await waiting.shift()!().catch(() => undefined);
  fetchingAhead = false;
}

/**
 * After a deploy an app that is still open asks for page files that no longer exist. Opening such a page
 * reloads the app once, which brings the new version at the same address. Fetching ahead never reloads.
 */
export function reloadOnMissingPage(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (fetchingAhead) return;
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < RELOAD_PAUSE_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  });
}
