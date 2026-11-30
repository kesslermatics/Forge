import { fetchForgePlanImage } from '../../api/api';

/**
 * Training-day images, fetched once per app run and kept as object URLs: coming back to the plan
 * shows them at once instead of loading every card again. An upload or removal forgets the old one.
 */
const loaded = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

export const cachedPlanImage = (planId: string) => loaded.get(planId) ?? null;

export function loadPlanImage(planId: string): Promise<string> {
  const ready = loaded.get(planId);
  if (ready) return Promise.resolve(ready);
  let request = pending.get(planId);
  if (!request) {
    request = fetchForgePlanImage(planId)
      .then((blob) => { const url = URL.createObjectURL(blob); loaded.set(planId, url); return url; })
      .finally(() => pending.delete(planId));
    pending.set(planId, request);
  }
  return request;
}

/** After a new image or none: the next view loads it fresh. The old URL stays valid for images still on screen. */
export function forgetPlanImage(planId: string) {
  loaded.delete(planId);
  pending.delete(planId);
}
