import { useSyncExternalStore } from 'react';
import { fetchForgeProgressPhotoImage, getToken } from '../../api/api';

/** Address of each picture in memory; null when it could not be loaded. */
export type PhotoUrls = Readonly<Record<string, string | null>>;

/**
 * The private pictures, fetched once per app run and only when something shows them. They live in memory alone and go
 * with the account.
 */
let urls: PhotoUrls = {};
let owner: string | null = null;
const pending = new Set<string>();
const listeners = new Set<() => void>();

function set(id: string, url: string | null | undefined): void {
  const { [id]: before, ...rest } = urls;
  if (before && before !== url) URL.revokeObjectURL(before);
  urls = url === undefined ? rest : { ...rest, [id]: url };
  listeners.forEach((listener) => listener());
}

export function clearPhotos(): void {
  Object.values(urls).forEach((url) => { if (url) URL.revokeObjectURL(url); });
  urls = {};
  pending.clear();
  listeners.forEach((listener) => listener());
}

/** Fetches the picture unless it is there or on its way. */
export function wantPhoto(id: string | undefined): void {
  const token = getToken();
  if (token !== owner) { if (owner) clearPhotos(); owner = token; }
  if (!id || urls[id] || pending.has(id)) return;
  pending.add(id);
  fetchForgeProgressPhotoImage(id)
    .then((blob) => { if (getToken() === token) set(id, URL.createObjectURL(blob)); })
    .catch(() => set(id, null))
    .finally(() => pending.delete(id));
}

/** The picture is already here: it was just taken. */
export const putPhoto = (id: string, url: string): void => set(id, url);
export const dropPhoto = (id: string): void => set(id, undefined);

export function usePhotoUrls(): PhotoUrls {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => urls);
}
