import { useEffect, useState } from 'react';
import { cachedPlanImage, loadPlanImage } from './forge/planImageCache';
import type { ForgePlan } from '../api/api';

/**
 * `fit`: contain (whole image, letterboxed), cover (fills the frame, may crop) or natural (whole image at
 * its own proportions, height of the frame; `imageClassName` styles the image itself, e.g. its rounding).
 */
export default function ForgePlanImagePreview({ plan, className, fit = 'contain', imageClassName = '' }: { plan: ForgePlan; className: string; fit?: 'contain' | 'cover' | 'natural'; imageClassName?: string }) {
  // Shown at once when this image was loaded before in this app run.
  const [fetched, setFetched] = useState<{ id: string; url: string } | null>(null);
  const imageUrl = plan.has_image ? (fetched?.id === plan.id ? fetched.url : cachedPlanImage(plan.id)) : null;

  useEffect(() => {
    if (!plan.has_image || cachedPlanImage(plan.id)) return;
    let disposed = false;
    loadPlanImage(plan.id).then((url) => { if (!disposed) setFetched({ id: plan.id, url }); }).catch(() => undefined);
    return () => { disposed = true; };
  }, [plan.id, plan.has_image]);

  if (!plan.has_image) return null;
  return <div className={`pointer-events-none shrink-0 overflow-hidden ${className}`}>
    {imageUrl && <img src={imageUrl} alt={`Bild für ${plan.name}`} className={`${fit === 'natural' ? 'h-full w-auto max-w-full' : `h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`} ${imageClassName}`} />}
  </div>;
}
