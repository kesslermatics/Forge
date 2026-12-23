import { useState, type ReactNode } from 'react';

interface Label { id: string; text: string; icon?: ReactNode }

/**
 * A label that changes in place: the old one blurs away while the new one comes in. The same `id` with another text
 * (a running count) just updates.
 */
export default function SwapLabel({ id, text, icon, align = 'center', wrap = false }: Label & { align?: 'center' | 'start'; wrap?: boolean }) {
  const [shown, setShown] = useState<{ now: Label; old: Label | null }>({ now: { id, text, icon }, old: null });
  if (shown.now.id !== id) setShown({ now: { id, text, icon }, old: shown.now });
  else if (shown.now.text !== text) setShown({ ...shown, now: { id, text, icon } });
  const { old } = shown;
  return <span className="smart-swap" data-align={align}>
    <span key={id} className={old ? 'smart-swap-in' : undefined}>{icon}<span className={wrap ? 'min-w-0' : 'truncate'}>{text}</span></span>
    {old && <span key={`old-${old.id}`} className="smart-swap-out" aria-hidden="true" onAnimationEnd={() => setShown((current) => ({ ...current, old: null }))}>{old.icon}<span className="truncate">{old.text}</span></span>}
  </span>;
}
