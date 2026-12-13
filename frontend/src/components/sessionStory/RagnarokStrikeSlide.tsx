import { motion, useReducedMotion } from 'motion/react';
import type { RagnarokStrike } from '../../api/api';
import { fmt, picture } from '../ragnarok/theme';

const BLOOD = '#e0573a';
const GOLD = '#f3c46b';

/** The page of the training story in night blue: what this session did to the creature of the week. */
export default function RagnarokStrikeSlide({ strike }: { strike: RagnarokStrike }) {
  const reduce = useReducedMotion();
  const name = strike.beast.name ?? 'Das Wesen';
  const share = (value: number) => `${Math.max(0, Math.min(1, (strike.hp - value) / Math.max(1, strike.hp))) * 100}%`;
  return <div className="recap-slide overflow-hidden" style={{ color: 'var(--recap-fg)' }}>
    {strike.beast.image && <motion.img src={picture(strike.beast.image)} alt="" aria-hidden="true"
      className="pointer-events-none absolute right-[-12%] top-[6%] h-[46%] w-auto object-contain"
      initial={reduce ? false : { opacity: 0, y: 20 }} animate={{ opacity: strike.fell ? 0.35 : 0.8, y: 0, x: reduce ? 0 : [0, 8, -6, 4, 0] }}
      transition={{ duration: 0.9, delay: 0.2 }} style={{ filter: strike.fell ? 'grayscale(1)' : 'drop-shadow(0 0 30px rgba(224,87,58,0.35))' }} />}
    <p className="relative text-[12px] font-semibold uppercase tracking-[0.22em]" style={{ color: BLOOD }}>Ragnarök · Wesen der Woche</p>
    <h2 className="forge-display relative mt-2 max-w-[70%] text-[44px] leading-[0.95]">{name}</h2>
    {strike.beast.epithet && <p className="relative mt-1 max-w-[65%] text-[15px]" style={{ color: 'var(--recap-dim)' }}>{strike.beast.epithet}</p>}

    <div className="mt-auto">
      <p className="text-[15px]" style={{ color: 'var(--recap-dim)' }}>Dein Training heute</p>
      <motion.p className="forge-number text-[72px] leading-none" style={{ color: strike.fell ? GOLD : 'var(--recap-accent)' }}
        initial={reduce ? false : { scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.45, delay: 0.5 }}>
        −{fmt(Math.round(strike.damage))}
      </motion.p>
      <div className="mt-4 h-[9px] overflow-hidden rounded-full" style={{ background: 'rgba(224,87,58,0.16)' }}>
        <motion.div className="h-full rounded-full" initial={{ width: share(strike.before) }} animate={{ width: share(strike.after) }}
          transition={{ duration: reduce ? 0 : 1.2, delay: reduce ? 0 : 0.9, ease: 'easeOut' }}
          style={{ background: `linear-gradient(90deg, #8f2a1c, ${BLOOD})` }} />
      </div>
      <p className="mt-2 text-[14px]" style={{ color: 'var(--recap-dim)' }}>
        {strike.fell ? <span style={{ color: GOLD }}>{name} ist gefallen. Beute: {fmt(strike.beast.loot_gold)} Gold und {strike.beast.loot_iron} Eisen.</span>
          : strike.outcome === 'gewonnen' ? `${name} war schon besiegt.`
          : <>Noch <span className="forge-number" style={{ color: 'var(--recap-fg)' }}>{fmt(Math.max(0, strike.hp - strike.after))}</span> Leben · greift {strike.beast.district_acc} an · {strike.beast.days_left === 1 ? 'letzter Tag' : `noch ${strike.beast.days_left} Tage`}</>}
      </p>
      <ul className="mt-5 space-y-1.5">
        {strike.hits.slice(0, 5).map((hit, index) => <motion.li key={hit.label} className="flex items-baseline justify-between gap-3 text-[15px]"
          initial={reduce ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduce ? 0 : 1.2 + index * 0.25 }}>
          <span className="min-w-0 truncate" style={{ color: 'var(--recap-dim)' }}>{hit.label}</span>
          <span className="forge-number shrink-0" style={{ color: hit.crit ? GOLD : 'var(--recap-fg)' }}>{fmt(Math.round(hit.damage))}</span>
        </motion.li>)}
      </ul>
      {strike.hearts.length > 0 && <p className="mt-4 text-[14px]" style={{ color: GOLD }}>
        {strike.hearts.map((heart) => `${heart.name} steigt auf Stufe ${heart.level}`).join(' · ')}
      </p>}
    </div>
  </div>;
}
