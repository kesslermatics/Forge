import { motion, useReducedMotion } from 'motion/react';
import { ScrollText } from 'lucide-react';
import type { RagnarokStage, RagnarokYear } from './types';
import { GoldIcon } from './Money';
import { NIGHT, fmt } from './theme';

/**
 * The head of the city: Schmiede stage and title, the XP bar to the next stage and this week's XP. When the
 * XP reach the next stage the bar glows full: the trial waits at the Runenstein.
 */
export default function Hud({ stage, shownXp, weekXp, onChronicle, onRunestone, trialWaiting, wallet, year, onWalhall, children }: {
  stage: RagnarokStage;
  shownXp: number;
  weekXp: number;
  onChronicle: () => void;
  onRunestone: () => void;
  trialWaiting: boolean;
  wallet?: { gold: number };
  year?: RagnarokYear;
  onWalhall?: () => void;
  children?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const span = stage.next ? stage.next - stage.floor : 1;
  const share = stage.next ? Math.max(0, Math.min(1, (shownXp - stage.floor) / span)) : 1;
  const full = Boolean(stage.next) && shownXp >= (stage.next ?? 0);
  return <div className="pointer-events-none absolute inset-x-0 top-0 z-[30]" style={{ paddingTop: 'max(env(safe-area-inset-top), 14px)',
    background: `linear-gradient(180deg, rgba(6,10,20,0.92) 0%, rgba(6,10,20,0.7) 55%, transparent 100%)` }}>
    <div className="mx-auto flex max-w-2xl items-start gap-3 px-5 pb-8">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon, opacity: 0.85 }}>
          Schmiede · Stufe {stage.stage} von 24
        </p>
        <h1 className="forge-display mt-0.5 truncate text-[34px] leading-[1.02]" style={{ color: NIGHT.text, textShadow: '0 2px 16px rgba(0,0,0,0.7)' }}>
          {stage.name}
        </h1>
        <div id="rg-xp-bar" className="relative mt-2.5 h-[7px] overflow-hidden rounded-full" style={{ background: 'rgba(156,195,255,0.12)' }}>
          <motion.div className="absolute inset-y-0 left-0 rounded-full" initial={false}
            animate={{ width: `${share * 100}%` }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 22 }}
            style={{ background: full ? `linear-gradient(90deg, ${NIGHT.goldDeep}, ${NIGHT.gold})` : `linear-gradient(90deg, #b8561a, ${NIGHT.ember})`,
              boxShadow: full ? `0 0 14px ${NIGHT.gold}` : `0 0 10px rgba(255,154,60,0.6)` }} />
          {full && !reduce && <span aria-hidden="true" className="rg-sheen absolute inset-0" />}
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[12px]" style={{ color: NIGHT.dim }}>
          <span className="forge-number">
            <span style={{ color: NIGHT.text }}>{fmt(shownXp)}</span>
            {stage.next ? <> / {fmt(stage.next)} XP</> : ' XP'}
          </span>
          {stage.next_name && !full && <span className="truncate">bis {stage.next_name}</span>}
          {full && trialWaiting && <button type="button" onClick={onRunestone} className="pointer-events-auto truncate font-semibold" style={{ color: NIGHT.gold }}>
            Prüfung am Runenstein
          </button>}
        </div>
        {wallet && <div className="mt-2 flex items-center gap-4 text-[13px]" style={{ color: NIGHT.dim }}>
          <span className="flex items-center gap-1.5" aria-label={`${wallet.gold} Gold`}>
            <GoldIcon size={17} />
            <motion.span key={wallet.gold} initial={reduce ? false : { scale: 1.35, color: NIGHT.gold }} animate={{ scale: 1, color: NIGHT.text }}
              className="forge-number text-[15px]">{fmt(wallet.gold)}</motion.span>
          </span>

        </div>}
        {year && <button type="button" onClick={onWalhall} aria-label="Walhall und Ragnarök" className="tap pointer-events-auto mt-1 block max-w-full truncate text-left text-[12.5px]" style={{ color: NIGHT.dim }}>
          Walhall <span className="forge-number" style={{ color: NIGHT.gold }}>{year.walhall}/{year.walhall_stages}</span>
          {' · '}×{year.wehrkraft.toFixed(2).replace('.', ',')}
          {' · '}{yearLine(year)}
        </button>}
        {children}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 pt-0.5">
        <button type="button" onClick={onChronicle} aria-label="Chronik öffnen"
          className="tap pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full relative hit"
          style={{ color: NIGHT.text, background: 'rgba(15,24,44,0.75)', border: `1px solid ${NIGHT.line}` }}>
          <ScrollText size={18} />
        </button>
        <p className="text-right text-[11px] leading-tight" style={{ color: NIGHT.dim }}>
          <span className="forge-number block text-[15px]" style={{ color: weekXp > 0 ? NIGHT.rune : NIGHT.dim }}>{weekXp > 0 ? '+' : ''}{fmt(weekXp)}</span>
          diese Woche
        </p>
      </div>
    </div>
  </div>;
}

function yearLine(year: RagnarokYear): string {
  if (year.season === 'ragnarok') return 'Ragnarök hat begonnen';
  if (year.season === 'julfrieden') return 'Julfrieden';
  if (year.season === 'vorbei') return 'Das Jahr ist vorbei';
  return year.weeks_left === 1 ? 'Ragnarök in einer Woche' : `noch ${year.weeks_left} Wochen`;
}
