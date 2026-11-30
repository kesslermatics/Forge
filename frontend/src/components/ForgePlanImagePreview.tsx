import { useEffect, useState } from 'react';
import { fetchForgePlanImage } from '../api/api';
import type { ForgePlan } from '../api/api';

/**
 * `fit`: contain (whole image, letterboxed), cover (fills the frame, may crop) or natural (whole image at
 * its own proportions, height of the frame; `imageClassName` styles the image itself, e.g. its rounding).
 */
export default function ForgePlanImagePreview({ plan, className, fit = 'contain', imageClassName = '' }: { plan: ForgePlan; className: string; fit?: 'contain' | 'cover' | 'natural'; imageClassName?: string }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!plan.has_image) { setImageUrl(null); return; }
    let disposed = false;
    let objectUrl: string | null = null;
    setImageUrl(null);
    void fetchForgePlanImage(plan.id).then((blob) => {
      const createdUrl = URL.createObjectURL(blob);
      objectUrl = createdUrl;
      if (disposed) URL.revokeObjectURL(createdUrl);
      else setImageUrl(createdUrl);
    }).catch(() => {
      if (!disposed) setImageUrl(null);
    });
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [plan.id, plan.has_image]);

  if (!plan.has_image) return null;
  return <div className={`pointer-events-none shrink-0 overflow-hidden ${className}`}>
    {imageUrl && <img src={imageUrl} alt={`Bild für ${plan.name}`} className={`${fit === 'natural' ? 'h-full w-auto max-w-full' : `h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`} ${imageClassName}`} />}
  </div>;
}
