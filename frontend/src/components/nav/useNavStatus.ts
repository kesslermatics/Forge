import { useEffect, useState } from 'react';
import { getActiveForgeSession, getLatestRecap, listForgeProgressPhotos } from '../../api/api';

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

/**
 * What the tab bar knows about the rest of the app. The session follows every page change; all of it
 * is refreshed when the app comes back to the foreground and when a page says so.
 */
export function useNavStatus(pathname: string): NavStatus {
  const [status, setStatus] = useState<NavStatus>({ session: null, recapNew: false, photoDue: false });

  useEffect(() => {
    let cancelled = false;
    getActiveForgeSession()
      .then((session) => { if (!cancelled) setStatus((current) => ({ ...current, session: session && session.status === 'active' ? { id: session.id, name: session.name, startedAt: session.started_at } : null })); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    const refresh = (withSession: boolean) => {
      getLatestRecap().then((recap) => setStatus((current) => ({ ...current, recapNew: Boolean(recap && !recap.seen) }))).catch(() => undefined);
      listForgeProgressPhotos(1).then((result) => {
        const latest = result.items[0]?.taken_on;
        const age = latest ? (Date.parse(`${berlinToday()}T12:00:00`) - Date.parse(`${latest}T12:00:00`)) / 86_400_000 : 0;
        setStatus((current) => ({ ...current, photoDue: Boolean(latest) && age > PHOTO_DUE_DAYS }));
      }).catch(() => undefined);
      if (withSession) getActiveForgeSession()
        .then((session) => setStatus((current) => ({ ...current, session: session && session.status === 'active' ? { id: session.id, name: session.name, startedAt: session.started_at } : null })))
        .catch(() => undefined);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(true); };
    const onEvent = () => refresh(true);
    refresh(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(NAV_STATUS_EVENT, onEvent);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(NAV_STATUS_EVENT, onEvent); };
  }, []);

  return status;
}
