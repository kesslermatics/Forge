import { useEffect, useState } from 'react';
import { cachedPlanImage, loadPlanImage } from './forge/planImageCache';
import type { PlanImage } from './forge/planImageCache';

/** Kept free for a picture whose size is not known (portrait, like the cards people make for their days). */
const USUAL_RATIO = 0.75;

/**
 * `fit`: contain (whole image, letterboxed), cover (fills the frame, may crop) or natural (whole image at
 * its own proportions, height of the frame; `imageClassName` styles the image itself, e.g. its rounding).
 * The place is taken from the start, the picture fades in on it.
 */
export default function ForgePlanImagePreview({ plan, className, fit = 'contain', imageClassName = '' }: { plan: PlanImage; className: string; fit?: 'contain' | 'cover' | 'natural'; imageClassName?: string }) {
  const version = `${plan.id}:${plan.image_version ?? ''}`;
  // Shown at once when this image was loaded before in this app run.
  const [fetched, setFetched] = useState<{ of: string; url: string } | null>(null);
  const imageUrl = plan.has_image ? (fetched?.of === version ? fetched.url : cachedPlanImage(plan)) : null;

  useEffect(() => {
    if (!plan.has_image || cachedPlanImage(plan)) return;
    let disposed = false;
    loadPlanImage(plan).then((url) => { if (!disposed) setFetched({ of: version, url }); }).catch(() => undefined);
    return () => { disposed = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` names the picture
  }, [version, plan.has_image]);

  if (!plan.has_image) return null;
  const picture = imageUrl && <img src={imageUrl} alt="" className={`h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain'} ${fetched?.of === version ? 'forge-fade-in' : ''} ${imageClassName}`} />;
  return <div className={`pointer-events-none shrink-0 overflow-hidden ${className}`}>
    {fit === 'natural' ? <div className="h-full max-w-full" style={{ aspectRatio: plan.image_ratio ?? USUAL_RATIO }}>{picture}</div> : picture}
  </div>;
}
