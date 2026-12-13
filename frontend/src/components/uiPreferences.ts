import { useSyncExternalStore } from 'react';
import { getUiPreferences } from '../api/api';
import type { UiPreferences } from '../api/api';

/** The switches from the settings, shared by the navigation, Home and the training story. */
let current: UiPreferences | null = null;
let loading: Promise<UiPreferences | null> | null = null;
const listeners = new Set<() => void>();

export function publishPreferences(value: UiPreferences) {
  current = value;
  listeners.forEach((listener) => listener());
}

export function loadPreferences(): Promise<UiPreferences | null> {
  loading ??= getUiPreferences().then((value) => { publishPreferences(value); return value; }).catch(() => { loading = null; return null; });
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
