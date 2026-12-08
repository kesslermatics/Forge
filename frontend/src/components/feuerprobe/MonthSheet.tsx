import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { Coins, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import { markFeuerprobeMonthSeen } from '../../api/api';
import type { FpMonthSummary } from '../../api/api';
import { fpHaptic, useCountUp } from './live';
import { DIM, FAINT, GOLD, LINE, ME, ME_HOT, RIVAL, SEAM, TEXT, de } from './theme';

/**
 * The Monatsbilanz, told like a story: both month totals count up side by side, then the winner and
 * what the stake means, then lead days, the Monatsgericht and the Beinamen.
 */
export default function MonthSheet({ summary, rival, onClose }: { summary: FpMonthSummary; rival: string; onClose: () => void }) {
  const reduce = Boolean(useReducedMotion());
  const mine = useCountUp(summary.mine ?? 0, 0, reduce);
  const theirs = useCountUp(summary.theirs ?? 0, 0, reduce);
  const marked = useRef(false);
  useEffect(() => {
    if (summary.seen || marked.current) return;
    marked.current = true;
    markFeuerprobeMonthSeen(summary.id).catch(() => undefined);
    // The totals land, then the verdict is stamped: a festive pattern for a win, one blow otherwise.
    window.setTimeout(() => fpHaptic.land(), reduce ? 0 : 1400);
    window.setTimeout(() => (summary.winner === 'me' ? fpHaptic.lead() : fpHaptic.hammer()), reduce ? 0 : 1600);
  }, [summary, reduce]);

  const total = Math.max(1, (summary.mine ?? 0) + (summary.theirs ?? 0));
  const share = (summary.mine ?? 0) / total;
  const name = summary.label.split(' ')[0];
  const verdict = summary.winner === 'me' ? `Du gewinnst den ${name}` : summary.winner === 'rival' ? `${rival} gewinnt den ${name}` : 'Gleichstand';
  const stakeLine = !summary.stake ? 'Kein Einsatz in diesem Monat.'
    : summary.winner === 'me' ? `${rival} löst ein: ${summary.stake}`
    : summary.winner === 'rival' ? `Du löst ein: ${summary.stake}`
    : `Gleichstand: der Einsatz „${summary.stake}“ entfällt.`;
  const delay = (seconds: number) => ({ animationDelay: `${reduce ? 0 : seconds}s` });

  return <ForgeSheet label={`Monatsbilanz ${summary.label}`} onClose={onClose} fullscreen>
    <header className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]" style={{ borderBottom: `1px solid ${LINE}` }}>
      <h2 className="forge-display min-w-0 flex-1 truncate text-[22px]" style={{ color: TEXT }}>{summary.label} · abgeschlossen</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={19} /></button>
    </header>
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-6">
      <p className="text-[13px]" style={{ color: DIM }}>Funken im {name}{summary.days ? `, ${summary.days} Tage` : ''}</p>
      <div className="grid grid-cols-2 gap-4">
        <div><p className="text-[13px] font-semibold" style={{ color: ME }}>Du</p><p className="forge-number text-[38px] leading-tight" style={{ color: TEXT }}>{de(mine)}</p></div>
        <div className="text-right"><p className="text-[13px] font-semibold" style={{ color: RIVAL }}>{rival}</p><p className="forge-number text-[38px] leading-tight" style={{ color: TEXT }}>{de(theirs)}</p></div>
      </div>
      <div className="relative h-3 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.05)' }} aria-hidden="true">
        <div className="absolute inset-y-0 left-0" style={{ width: `${(reduce ? share : (summary.mine ? mine / total : 0)) * 100}%`, background: `linear-gradient(90deg, ${ME}66, ${ME})` }} />
        <div className="absolute inset-y-0 right-0" style={{ width: `${(reduce ? 1 - share : (summary.theirs ? theirs / total : 0)) * 100}%`, background: `linear-gradient(270deg, ${RIVAL}66, ${RIVAL})` }} />
      </div>

      <section className="fp-slam text-center" style={delay(1.5)}>
        <p className="forge-display text-[30px] leading-tight" style={{ color: summary.winner === 'me' ? ME_HOT : summary.winner === 'rival' ? RIVAL : SEAM }}>{verdict}</p>
        <p className="mt-2 inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-[14px]" style={{ color: summary.stake ? GOLD : DIM, background: summary.stake ? 'rgba(239,192,98,0.1)' : 'transparent' }}>
          {summary.stake && <Coins size={16} />}{stakeLine}
        </p>
      </section>

      <dl className="fp-term grid grid-cols-3 gap-2 text-center" style={delay(2.1)}>
        {[
          ['Führungstage', summary.lead_days.me, summary.lead_days.rival, 0],
          ['Monatsgericht', summary.court.mine, summary.court.theirs, 1],
        ].map(([title, a, b, decimals]) => <div key={String(title)} className="col-span-3 flex items-baseline justify-between rounded-2xl px-3.5 py-2.5" style={{ background: 'rgba(255,247,235,0.03)' }}>
          <dt className="text-[12.5px]" style={{ color: DIM }}>{title}</dt>
          <dd className="text-[15px]"><span className="forge-number" style={{ color: ME }}>{a == null ? '–' : de(Number(a), Number(decimals))}</span><span style={{ color: FAINT }}> : </span><span className="forge-number" style={{ color: RIVAL }}>{b == null ? '–' : de(Number(b), Number(decimals))}</span></dd>
        </div>)}
      </dl>
      {(summary.beiname.mine || summary.beiname.theirs) && <section className="fp-term space-y-1.5" style={delay(2.5)}>
        <p className="text-[12px] font-semibold" style={{ color: FAINT }}>Beinamen des Zunftmeisters</p>
        {summary.beiname.mine && <p className="text-[15px]" style={{ color: TEXT }}><span style={{ color: ME }}>Du:</span> „{summary.beiname.mine}“</p>}
        {summary.beiname.theirs && <p className="text-[15px]" style={{ color: TEXT }}><span style={{ color: RIVAL }}>{rival}:</span> „{summary.beiname.theirs}“</p>}
      </section>}
      <p className="text-[11.5px] leading-relaxed" style={{ color: FAINT }}>
        Die Bilanz zählt alle Funken vom ersten bis zum letzten Tag des Monats, mit Gerichten und Bahnen. Die Glutfront läuft einfach weiter.
      </p>
    </div>
  </ForgeSheet>;
}
