import { useEffect, useRef, useState } from 'react';
import { getActiveForgeSession, getLatestRecap, listForgeProgressPhotos } from '../../api/api';
import type { ForgeSession } from '../../api/api';
import { loadPage } from '../../loading/usePageData';
import { homePage } from '../../loading/pages';

/** Pages fire this after they change something the tab bar shows (session discarded, photo taken, recap read). */
export const NAV_STATUS_EVENT = 'forge:nav-status';
export const refreshNavStatus = () => window.dispatchEvent(new Event(NAV_STATUS_EVENT));

const PHOTO_DUE_DAYS = 7;

export interface NavStatus {
  /** The session in progress, if any. */
  session: { id: string; name: string; startedAt: string } | null;
  /** A recap that has not been opened yet (it lives on the home screen). */
  recapNew: boolean;
  /** The last progress photo is more than a week old (only once there is a first one). */
  photoDue: boolean;
}

const berlinToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const running = (session: ForgeSession | null): NavStatus['session'] => (session && session.status === 'active' ? { id: session.id, name: session.name, startedAt: session.started_at } : null);
const photoOverdue = (latest: string | null | undefined) => Boolean(latest) && (Date.parse(`${berlinToday()}T12:00:00`) - Date.parse(`${latest}T12:00:00`)) / 86_400_000 > PHOTO_DUE_DAYS;

/** All three signs. Home has them in its own answer, elsewhere they are asked for one by one. */
async function readStatus(pathname: string): Promise<Partial<NavStatus>> {
  if (pathname === '/dashboard') {
    const home = await loadPage(homePage);
    if (!home.failed.length) return { session: running(home.active), recapNew: Boolean(home.recap && !home.recap.seen), photoDue: photoOverdue(home.latest_photo) };
  }
  const [session, recap, photos] = await Promise.allSettled([getActiveForgeSession(), getLatestRecap(), listForgeProgressPhotos(1)]);
  return {
    ...(session.status === 'fulfilled' ? { session: running(session.value) } : {}),
    ...(recap.status === 'fulfilled' ? { recapNew: Boolean(recap.value && !recap.value.seen) } : {}),
    ...(photos.status === 'fulfilled' ? { photoDue: photoOverdue(photos.value.items[0]?.taken_on) } : {}),
  };
}

/**
 * What the tab bar knows about the rest of the app. The session follows every page change; all of it
 * is refreshed when the app comes back to the foreground and when a page says so.
 */
export function useNavStatus(pathname: string): NavStatus {
  const [status, setStatus] = useState<NavStatus>({ session: null, recapNew: false, photoDue: false });
  const path = useRef(pathname);
  const complete = useRef(false);

  useEffect(() => {
    let cancelled = false;
    path.current = pathname;
    // The first time and on Home everything, on other pages only the session.
    const request = !complete.current || pathname === '/dashboard' ? readStatus(pathname) : getActiveForgeSession().then((session) => ({ session: running(session) }));
    request.then((next) => { if (cancelled) return; complete.current = true; setStatus((current) => ({ ...current, ...next })); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    const refresh = () => { readStatus(path.current).then((next) => setStatus((current) => ({ ...current, ...next }))).catch(() => undefined); };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(NAV_STATUS_EVENT, refresh);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(NAV_STATUS_EVENT, refresh); };
  }, []);

  return status;
}
