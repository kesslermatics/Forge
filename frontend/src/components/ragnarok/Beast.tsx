import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { GoldIcon } from './Money';
import NightSheet from './NightSheet';
import type { BeastHit, RagnarokBeastView } from './types';
import { NIGHT, fmt, picture, shortDate } from './theme';

const BLOOD = '#e0573a';

/** The creature of the week, huge and half transparent behind the district it attacks; it flinches when a hit lands. */
export function BeastBehind({ beast, flinch, style }: { beast: RagnarokBeastView; flinch: number; style: React.CSSProperties }) {
  if (!beast.image || beast.outcome !== 'offen') return null;
  return <img key={flinch} src={picture(beast.image)} alt="" draggable={false} aria-hidden="true"
    className={`pointer-events-none object-contain object-bottom ${flinch ? 'rg-flinch' : 'rg-beast'}`}
    style={{ ...style, opacity: 0.66, filter: 'saturate(0.85) brightness(0.9) drop-shadow(0 0 50px rgba(224,87,58,0.35))',
      maskImage: 'linear-gradient(180deg, #000 60%, transparent 98%)', WebkitMaskImage: 'linear-gradient(180deg, #000 60%, transparent 98%)' }} />;
}

function who(beast: { name: string | null }) {
  return beast.name ?? 'Ein Schatten';
}

/**
 * Its life under the head of the city. On a visit the hits since the last one are played: the bar runs down, the
 * hits rise one after another, a Bestwert shakes the screen.
 */
export function BeastBar({ beast, play, onOpen, onHit, onSeen }: {
  beast: RagnarokBeastView;
  play: boolean;
  onOpen: () => void;
  onHit: (crit: boolean) => void;
  onSeen: (damage: number) => void;
}) {
  const reduce = useReducedMotion();
  const fresh = beast.outcome !== 'verloren' && beast.damage > beast.seen_damage + 0.05;
  const [shown, setShown] = useState(fresh ? beast.seen_damage : beast.damage);
  const [hit, setHit] = useState<BeastHit | null>(null);
  const [finished, setFinished] = useState(!fresh);
  const done = useRef(false);
  const callbacks = useRef({ onHit, onSeen });
  useEffect(() => { callbacks.current = { onHit, onSeen }; }, [onHit, onSeen]);

  useEffect(() => {
    if (!play || done.current) return;
    done.current = true;
    const { onHit: hitNow, onSeen: seenNow } = callbacks.current;
    if (!fresh || reduce) { setFinished(true); if (fresh) seenNow(beast.damage); return; }
    // The newest hits that make up the difference, oldest first.
    const queue: BeastHit[] = [];
    let rest = beast.damage - beast.seen_damage;
    for (const item of [...beast.hits].reverse()) {
      if (rest <= 0.05) break;
      queue.unshift({ ...item, damage: Math.min(item.damage, rest) });
      rest -= item.damage;
    }
    let total = beast.seen_damage;
    const timers = queue.map((item, index) => window.setTimeout(() => {
      total += item.damage;
      setShown(total);
      setHit(item);
      hitNow(item.crit);
    }, 500 + index * 650));
    timers.push(window.setTimeout(() => { setHit(null); setFinished(true); seenNow(beast.damage); }, 900 + queue.length * 650));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- played once per visit; later reloads only move the bar
  }, [play]);

  const left = Math.max(0, beast.hp - (finished ? beast.damage : shown));
  const share = Math.max(0, Math.min(1, left / Math.max(1, beast.hp)));
  const fallen = beast.outcome === 'gewonnen';
  return <button type="button" onClick={onOpen} className="tap pointer-events-auto relative mt-3 block w-full max-w-sm text-left"
    aria-label={`${who(beast)}: ${fallen ? 'besiegt' : `noch ${fmt(left)} Leben`}`}>
    <div className="flex items-baseline justify-between gap-3">
      <p className="min-w-0 truncate text-[13px]">
        <span className="forge-display text-[15px] uppercase tracking-[0.08em]" style={{ color: fallen ? NIGHT.gold : NIGHT.text }}>{who(beast)}</span>
        {beast.epithet && <span style={{ color: NIGHT.dim }}> · {beast.epithet}</span>}
      </p>
      <span className="shrink-0 text-[11.5px]" style={{ color: NIGHT.dim }}>
        {fallen ? 'besiegt' : beast.outcome === 'verschont' ? 'weitergezogen' : beast.days_left === 1 ? 'letzter Tag' : `noch ${beast.days_left} Tage`}
      </span>
    </div>
    <div className="relative mt-1.5 h-[7px] overflow-hidden rounded-full" style={{ background: 'rgba(224,87,58,0.14)' }}>
      <motion.div className="absolute inset-y-0 left-0 rounded-full" initial={false} animate={{ width: `${share * 100}%` }}
        transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
        style={{ background: fallen ? NIGHT.goldDeep : `linear-gradient(90deg, #8f2a1c, ${BLOOD})`, boxShadow: share > 0 ? '0 0 10px rgba(224,87,58,0.45)' : undefined }} />
    </div>
    <p className="mt-1 text-[11.5px]" style={{ color: NIGHT.dim }}>
      {fallen ? <>Beute: {fmt(beast.loot_gold)} Gold</>
        : <><span className="forge-number" style={{ color: NIGHT.text }}>{fmt(left)}</span> Leben · greift {beast.district_acc} an</>}
    </p>
    <AnimatePresence>
      {hit && <motion.p key={`${hit.label}-${shown}`} className="pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap text-right text-[13px] font-semibold"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}
        style={{ color: hit.crit ? NIGHT.gold : NIGHT.rune, textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>
        −{fmt(Math.round(hit.damage))} · {hit.label}
      </motion.p>}
    </AnimatePresence>
  </button>;
}

/** Its page: who it is, what it attacks, every hit so far, and the Bestiarium of the creatures before it. */
export function BeastSheet({ beast, onClose, onPause }: { beast: RagnarokBeastView; onClose: () => void; onPause?: () => void }) {
  const fallen = beast.outcome === 'gewonnen';
  const left = Math.max(0, beast.hp - beast.damage);
  return <NightSheet label={who(beast)} onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: BLOOD }}>
      {beast.wave ? `Ragnarök · Welle ${beast.wave} von 3` : `Wesen der Woche${beast.mythology ? ` · ${beast.mythology}` : ''}`}
    </p>
    <h2 className="forge-display mt-1 text-[30px] leading-[1.05]">{who(beast)}</h2>
    {beast.epithet && <p className="text-[14px]" style={{ color: NIGHT.dim }}>{beast.epithet}</p>}
  </>}>
    <div className="relative mx-auto mt-2 flex h-56 w-full items-end justify-center">
      {beast.image
        ? <img src={picture(beast.image)} alt="" className="max-h-full w-auto object-contain" style={{ filter: fallen ? 'grayscale(0.9) brightness(0.7)' : undefined }} />
        : <p className="rg-building-up self-center text-[13px]" style={{ color: NIGHT.dim }}>Es nimmt gerade Gestalt an …</p>}
    </div>
    {beast.lore && <p className="mt-3 text-[14.5px] leading-relaxed" style={{ color: NIGHT.text }}>{beast.lore}</p>}
    <p className="mt-4 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      {fallen
        ? <>Besiegt. Die Beute liegt schon in deiner Schatzkammer: <span style={{ color: NIGHT.gold }}>{fmt(beast.loot_gold)} Gold</span>.{beast.wave ? '' : ' Das nächste Wesen kommt am Montag.'}</>
        : <>Es greift <span style={{ color: NIGHT.text }}>{beast.district_acc}</span> an. Fällt es nicht bis {shortDate(beast.ends_on)}, liegen die Gyms dort in Trümmern,
          bis du eins ihrer Herzstücke wieder trainierst. Noch <span className="forge-number" style={{ color: NIGHT.text }}>{fmt(left)}</span> von {fmt(beast.hp)} Leben.</>}
    </p>
    <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: NIGHT.faint }}>
      Jeder XP ist ein Treffer: Sätze, Bestwerte, Essen, Protein, Wiegen und dein Trend. Sätze an Herzstücken treffen härter,
      {beast.power && beast.power > 1 ? ` und deine Wehrkraft ×${beast.power.toFixed(2).replace('.', ',')} verstärkt jeden Treffer.` : ' und mit jedem Ausbau wächst deine Wehrkraft.'}
    </p>
    {onPause && beast.outcome === 'offen' && <button type="button" onClick={onPause} className="tap mt-3 text-[13px]" style={{ color: NIGHT.moon }}>
      Krank oder im Urlaub? Stadt pausieren ›
    </button>}

    {beast.hits.length > 0 && <section className="mt-5">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Treffer</h3>
      <ul className="mt-2 divide-y" style={{ borderColor: NIGHT.line }}>
        {[...beast.hits].reverse().map((item, index) => <li key={index} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]" style={{ borderColor: NIGHT.line }}>
          <span className="min-w-0 truncate" style={{ color: NIGHT.dim }}>{shortDate(item.day)} · {item.label}</span>
          <span className="forge-number shrink-0" style={{ color: item.crit ? NIGHT.gold : NIGHT.text }}>{fmt(Math.round(item.damage))}</span>
        </li>)}
      </ul>
    </section>}

    {beast.bestiary.length > 0 && <section className="mt-6">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Bestiarium</h3>
      <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">
        {beast.bestiary.map((entry) => <div key={entry.week} className="text-center">
          <div className="flex h-24 items-end justify-center">
            {entry.image && <img src={picture(entry.image)} alt="" className="max-h-full w-auto object-contain"
              style={{ filter: entry.outcome === 'gewonnen' ? 'drop-shadow(0 0 12px rgba(243,196,107,0.45))' : 'grayscale(1) brightness(0.55)' }} />}
          </div>
          <p className="forge-display mt-1 text-[13px] leading-tight" style={{ color: entry.outcome === 'gewonnen' ? NIGHT.gold : NIGHT.dim }}>{entry.name}</p>
          <p className="text-[11px]" style={{ color: NIGHT.faint }}>{entry.outcome === 'gewonnen' ? 'besiegt' : entry.outcome === 'verschont' ? 'weitergezogen' : 'entkommen'}</p>
        </div>)}
      </div>
    </section>}
  </NightSheet>;
}

/** How the last fight ended, for a few days under the bar. */
export function BeastAftermath({ beast }: { beast: RagnarokBeastView }) {
  const previous = beast.previous;
  if (!previous || previous.outcome === 'offen') return null;
  if (previous.outcome === 'verschont') return <p className="mt-1.5 text-[11.5px]" style={{ color: NIGHT.dim }}>{previous.name} ist während deiner Pause weitergezogen.</p>;
  return <p className="mt-1.5 text-[11.5px]" style={{ color: previous.outcome === 'gewonnen' ? NIGHT.gold : NIGHT.danger }}>
    {previous.outcome === 'gewonnen'
      ? <><GoldIcon size={12} /> {previous.name} besiegt: {fmt(previous.loot_gold)} Gold</>
      : <>{previous.name} hat {previous.district_acc} verwüstet. Trainiere dort ein Herzstück, dann steht alles wieder.</>}
  </p>;
}
