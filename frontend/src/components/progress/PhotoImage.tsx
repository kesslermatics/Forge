import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { ForgeProgressPhoto } from '../../api/api';
import { usePhotoUrls, wantPhoto } from './photoImages';
import { FAINT } from './darkroom';

/** One private picture in a place of fixed size. It is fetched when it comes near the screen, breathes until it is there, then fades in. */
export default function PhotoImage({ photo, alt = '', className = '', develop = false }: { photo: ForgeProgressPhoto; alt?: string; className?: string; /** Just taken: it develops like a print. */ develop?: boolean }) {
  const url = usePhotoUrls()[photo.id];
  const place = useRef<HTMLSpanElement>(null);
  const [atOnce] = useState(Boolean(url));
  useEffect(() => {
    const element = place.current;
    if (url || !element) return;
    if (!('IntersectionObserver' in window)) { wantPhoto(photo.id); return; }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { wantPhoto(photo.id); observer.disconnect(); } }, { rootMargin: '400px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [photo.id, url]);

  return <span ref={place} className={`relative block overflow-hidden ${className}`}>
    {url
      ? <img src={url} alt={alt} draggable={false} className={`h-full w-full object-contain ${develop ? 'photo-develop' : atOnce ? '' : 'photo-fade-in'}`} />
      : url === null
        ? <ImageOff size={16} className="absolute inset-0 m-auto" style={{ color: FAINT }} aria-label="Das Bild konnte nicht geladen werden" />
        : <span aria-hidden="true" className="page-breath absolute inset-0" />}
    {develop && <span aria-hidden="true" className="photo-safelight pointer-events-none absolute inset-0" />}
  </span>;
}
