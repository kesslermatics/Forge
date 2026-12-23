import { useSyncExternalStore } from 'react';
import { getUiPreferences } from '../api/api';
import type { UiPreferences } from '../api/api';
import { fromHome } from '../loading/pages';

/** The switches from the settings, shared by the navigation, Home and the training story. */
const STORE_KEY = 'forge.preferences';
/** The switches of the last visit, so the tab bar has its tabs from the first moment. */
function remembered(): UiPreferences | null {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as UiPreferences | null; } catch { return null; }
}
let current: UiPreferences | null = remembered();
let loading: Promise<UiPreferences | null> | null = null;
const listeners = new Set<() => void>();

export function publishPreferences(value: UiPreferences) {
  if (JSON.stringify(value) === JSON.stringify(current)) return;
  current = value;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch { /* storage unavailable */ }
  listeners.forEach((listener) => listener());
}

export function loadPreferences(): Promise<UiPreferences | null> {
  loading ??= fromHome((home) => home.preferences, getUiPreferences).then((value) => { publishPreferences(value); return value; }).catch(() => { loading = null; return null; });
  return loading;
}

export function usePreferences(): UiPreferences | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    void loadPreferences();
    return () => { listeners.delete(listener); };
  }, () => current);
}

/** Ragnarök is on unless it was switched off in the settings. */
export const ragnarokOn = (preferences: UiPreferences | null) => preferences?.ragnarok_enabled !== false;
export const ranksOn = (preferences: UiPreferences | null) => preferences?.ranks_enabled !== false;
