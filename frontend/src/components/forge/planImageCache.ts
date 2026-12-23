import { fetchForgePlanImage } from '../../api/api';
import type { ForgePlan } from '../../api/api';

export type PlanImage = Pick<ForgePlan, 'id' | 'name' | 'has_image' | 'image_ratio' | 'image_version'>;

/**
 * Training-day images, fetched once per app run and kept as object URLs: coming back to the plan
 * shows them at once instead of loading every card again. A new picture has a new version.
 */
const loaded = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const keyOf = (plan: PlanImage) => `${plan.id}:${plan.image_version ?? ''}`;

export const cachedPlanImage = (plan: PlanImage) => loaded.get(keyOf(plan)) ?? null;

export function loadPlanImage(plan: PlanImage): Promise<string> {
  const key = keyOf(plan);
  const ready = loaded.get(key);
  if (ready) return Promise.resolve(ready);
  let request = pending.get(key);
  if (!request) {
    request = fetchForgePlanImage(plan.id, plan.image_version)
      .then((blob) => { const url = URL.createObjectURL(blob); loaded.set(key, url); return url; })
      .finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return request;
}

/** Asks for the pictures together with the page that shows them. */
export const warmPlanImages = (plans: PlanImage[]) => plans.forEach((plan) => { if (plan.has_image) void loadPlanImage(plan).catch(() => undefined); });
