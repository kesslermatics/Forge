import { NIGHT } from './theme';

/** A gold coin with a rune, drawn so it stays crisp at every size. */
export function GoldIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="8.6" fill="#d9a441" stroke="#8a5a14" strokeWidth="1.4" />
    <circle cx="10" cy="10" r="6.2" fill="none" stroke="#f6d27a" strokeWidth="1" opacity="0.8" />
    <path d="M8 6.2v7.6M8 6.2l3.4 2.2L8 10.6l3.8 3.2" fill="none" stroke="#7a4a0c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** An iron ingot: what bests and passed trials bring. */
export function IronIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
    <path d="M3 13.5 6 7h8l3 6.5Z" fill="#8c9bb0" stroke="#3d4757" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M6 7h8l-1.2 2.4H7.2Z" fill="#c4d0de" opacity="0.9" />
    <path d="M3 13.5h14" stroke="#3d4757" strokeWidth="1.3" strokeLinecap="round" />
  </svg>;
}

/** Five stars, filled as far as the rating goes. */
export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  return <span className="inline-flex gap-[2px] align-[-1px]" aria-label={`${value.toLocaleString('de-DE', { maximumFractionDigits: 1 })} von 5 Sternen`}>
    {[1, 2, 3, 4, 5].map((index) => {
      const fill = Math.max(0, Math.min(1, value - index + 1));
      return <svg key={index} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
        <defs><linearGradient id={`rg-star-${index}-${Math.round(fill * 10)}`}>
          <stop offset={`${fill * 100}%`} stopColor={NIGHT.gold} /><stop offset={`${fill * 100}%`} stopColor="rgba(214,226,245,0.18)" />
        </linearGradient></defs>
        <path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L10 14.7l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7Z" fill={`url(#rg-star-${index}-${Math.round(fill * 10)})`} />
      </svg>;
    })}
  </span>;
}
