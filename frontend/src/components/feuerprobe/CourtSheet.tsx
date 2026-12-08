import { useEffect, useState } from 'react';
import { Gavel, ShieldCheck, ShieldAlert, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import { appealFeuerprobeCourt, markFeuerprobeCourtSeen } from '../../api/api';
import type { FpCourt, FpState, FpVerdict } from '../../api/api';
import ConfirmDialog from '../ConfirmDialog';
import { fpHaptic } from './live';
import { DIM, FAINT, LINE, ME, ME_HOT, RIVAL, SEAM, TEXT, de, longDay } from './theme';

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A verdict, opened like a story: the seal breaks (and is checked against the cards), the cards turn
 * over, the hammers strike. Both verdicts are shown; each person has one appeal per month.
 */
export default function CourtSheet({ court, onClose, onState }: { court: FpCourt; onClose: () => void; onState: (state: FpState) => void }) {
  const [sealOk, setSealOk] = useState<boolean | null>(null);
  const [appealing, setAppealing] = useState<'mine' | 'theirs' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const judged = court.status === 'geurteilt';

  // The first time a verdict opens it is felt: the seal breaks, then each of your hammers strikes
  // in time with its animation (VerdictBlock: start 1.6 s, cards 0.25 s apart, hammers 0.12 s apart).
  useEffect(() => {
    if (!judged || court.seen) return;
    const timers: number[] = [];
    if (court.kind === 'zwischen' && court.seal) timers.push(window.setTimeout(() => fpHaptic.seal(), 250));
    (court.mine?.cards ?? []).forEach((card, i) => {
      for (let j = 0; j < card.level; j += 1) timers.push(window.setTimeout(() => fpHaptic.hammer(), (1.6 + 0.3 + i * 0.25 + j * 0.12) * 1000 + 300));
    });
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [court.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (judged && !court.seen) markFeuerprobeCourtSeen(court.id).catch(() => undefined);
    if (judged && court.seal && court.nonce && court.cards && crypto?.subtle) {
      sha256(`${court.cards.map((c) => c.id).join(',')}|${court.nonce}`).then((hash) => setSealOk(hash === court.seal)).catch(() => setSealOk(null));
    }
  }, [court, judged]);

  const appeal = async (target: 'mine' | 'theirs') => {
    setBusy(true); setError(null);
    try { onState(await appealFeuerprobeCourt(court.id, target)); setAppealing(null); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Einspruch ging nicht durch.'); }
    finally { setBusy(false); }
  };

  return <ForgeSheet label={court.title} onClose={onClose} fullscreen>
    <header className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]" style={{ borderBottom: `1px solid ${LINE}` }}>
      <Gavel size={18} style={{ color: ME }} />
      <h2 className="forge-display min-w-0 flex-1 truncate text-[22px]" style={{ color: TEXT }}>{court.title}</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={19} /></button>
    </header>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
      {court.kind === 'zwischen' && court.seal && <Seal seal={court.seal} broken={judged} ok={sealOk} />}
      {!judged && <p className="text-[13.5px] leading-relaxed" style={{ color: DIM }}>
        {court.status === 'fehlgeschlagen' ? 'Der Zunftmeister konnte noch nicht urteilen. Er versucht es in Kürze wieder.'
          : court.status === 'in_arbeit' ? 'Der Zunftmeister berät gerade.'
          : `Das Urteil fällt nach dem Abstich am ${longDay(court.verdict_on)}.`}
      </p>}
      {court.cards && <div className="grid grid-cols-5 gap-1.5" style={{ perspective: 600 }}>
        {court.cards.map((card, i) => <div key={card.id} className={judged ? 'fp-flip' : ''} style={{ animationDelay: `${0.7 + i * 0.15}s` }}>
          <div className="flex h-24 flex-col justify-between rounded-xl p-1.5 text-center" style={{ background: 'linear-gradient(180deg, rgba(255,154,60,0.12), rgba(255,247,235,0.03))', border: '1px solid rgba(255,154,60,0.25)' }}>
            <span className="text-[9.5px] font-semibold" style={{ color: FAINT }}>{card.stack}</span>
            <span lang="de" className="forge-display text-[12.5px] leading-[1.05]" style={{ color: TEXT, hyphens: 'auto', overflowWrap: 'anywhere' }}>{card.name}</span>
            <span className="text-[9.5px]" style={{ color: card.with_d ? ME_HOT : 'transparent' }}>mal D</span>
          </div>
        </div>)}
      </div>}
      {judged && court.mine && <VerdictBlock verdict={court.mine} court={court} color={ME} delay={1.6} />}
      {judged && court.theirs && <VerdictBlock verdict={court.theirs} court={court} color={RIVAL} delay={2.0} />}
      {judged && <section className="rounded-2xl p-3.5" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
        <h3 className="text-[13px] font-semibold" style={{ color: TEXT }}>Einspruch</h3>
        {court.appeal ? <p className="mt-1 text-[12.5px]" style={{ color: DIM }}>
          {court.appeal.status === 'entschieden' ? `Entschieden: vorher ${de(court.appeal.before ?? 0, 1)}, jetzt ${de(court.appeal.after ?? 0, 1)} Funken.`
            : court.appeal.status === 'fehlgeschlagen' ? 'Der Zweitlauf kam noch nicht durch, er wird wiederholt.' : 'Eingelegt. Ein zweiter, unabhängiger Lauf entscheidet in Kürze.'}
        </p> : court.can_appeal ? <>
          <p className="mt-1 text-[12.5px]" style={{ color: DIM }}>Einmal pro Monat, bis 7 Tage nach dem Urteil. Ein zweiter, unabhängiger Lauf urteilt neu, nie der Besitzer.</p>
          <div className="mt-2.5 flex gap-2">
            <button type="button" onClick={() => setAppealing('mine')} className="tap flex-1 rounded-xl py-2 text-[12.5px] font-semibold" style={{ color: ME, background: 'rgba(255,154,60,0.1)' }}>Gegen mein Urteil</button>
            <button type="button" onClick={() => setAppealing('theirs')} className="tap flex-1 rounded-xl py-2 text-[12.5px] font-semibold" style={{ color: RIVAL, background: 'rgba(111,159,232,0.1)' }}>Gegen {court.theirs?.name ?? 'seins'}</button>
          </div>
        </> : <p className="mt-1 text-[12.5px]" style={{ color: FAINT }}>Für dieses Urteil nicht mehr möglich.</p>}
        {error && <p className="mt-2 text-[12px]" style={{ color: '#fca5a5' }}>{error}</p>}
      </section>}
    </div>
    <ConfirmDialog open={appealing !== null} busy={busy} title="Einspruch einlegen?"
      description={`Das ${appealing === 'mine' ? 'eigene' : 'gegnerische'} Urteil wird neu gefällt. Es kann besser oder schlechter ausfallen. Pro Monat gibt es nur einen Einspruch.`}
      confirmLabel="Einspruch einlegen" onCancel={() => setAppealing(null)} onConfirm={() => appealing && void appeal(appealing)} />
  </ForgeSheet>;
}

function Seal({ seal, broken, ok }: { seal: string; broken: boolean; ok: boolean | null }) {
  return <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
    <span className="relative h-12 w-12 shrink-0" aria-hidden="true">
      <span className={`absolute inset-y-0 left-0 w-1/2 overflow-hidden ${broken ? 'fp-seal-left' : ''}`}><span className="block h-12 w-12 rounded-full" style={{ background: 'radial-gradient(circle at 40% 35%, #c0392b, #7b1d14)', boxShadow: '0 0 12px rgba(192,57,43,0.6)' }} /></span>
      <span className={`absolute inset-y-0 right-0 w-1/2 overflow-hidden ${broken ? 'fp-seal-right' : ''}`}><span className="block h-12 w-12 -translate-x-1/2 rounded-full" style={{ background: 'radial-gradient(circle at 40% 35%, #c0392b, #7b1d14)' }} /></span>
      {broken && <span className="absolute inset-0 flex items-center justify-center">{ok === false ? <ShieldAlert size={22} color="#fca5a5" /> : <ShieldCheck size={22} color={ok ? '#8fe0b5' : FAINT} />}</span>}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-[12.5px]" style={{ color: TEXT }}>{broken ? (ok === null ? 'Siegel gebrochen' : ok ? 'Siegel gebrochen und geprüft: Karten und Siegel passen' : 'Siegel passt nicht zu den Karten') : 'Versiegeltes Los'}</span>
      <span className="block truncate font-mono text-[10.5px]" style={{ color: FAINT }}>Siegel {seal.slice(0, 16)}…</span>
    </span>
  </div>;
}

function VerdictBlock({ verdict, court, color, delay }: { verdict: FpVerdict; court: FpCourt; color: string; delay: number }) {
  const names = Object.fromEntries((court.cards ?? []).map((card) => [card.id, card.name]));
  return <section className="fp-term rounded-2xl p-3.5 font-mono" style={{ animationDelay: `${delay}s`, background: 'rgba(10,9,7,0.6)', border: `1px solid ${color}33` }}>
    <p className="text-[11.5px]" style={{ color }}>&gt; {court.kind === 'monat' ? 'ZUNFTGERICHT' : 'ZWISCHENGERICHT'} · Schmied: {verdict.name}{verdict.beiname ? ` · „${verdict.beiname}“` : ''}{verdict.appealed ? ' · nach Einspruch' : ''}</p>
    <ul className="mt-2.5 space-y-2.5">
      {verdict.cards.map((card, i) => <li key={card.card}>
        <div className="flex items-baseline gap-2">
          <span className="w-24 shrink-0 text-[11.5px] font-semibold uppercase" style={{ color: TEXT }}>{names[card.card] ?? card.card}</span>
          <Hammers level={card.level} color={color} delay={delay + 0.3 + i * 0.25} />
          <span className="ml-auto shrink-0 text-[12px]" style={{ color: TEXT }}>{de(card.funken, 1)}</span>
        </div>
        <p className="mt-0.5 pl-0.5 text-[11.5px] leading-relaxed" style={{ color: DIM, fontFamily: 'Inter, system-ui, sans-serif' }}>{card.reason}{card.note ? ` (${card.note})` : ''}</p>
        {card.evidence.length > 0 && <p className="text-[10.5px]" style={{ color: FAINT }}>Belege: {card.evidence.join(', ')}</p>}
      </li>)}
    </ul>
    {verdict.line && <p className="mt-3 text-[12px]" style={{ color }}>&gt; URTEIL <span style={{ color: TEXT, fontFamily: 'Inter, system-ui, sans-serif' }}>{verdict.line}</span></p>}
    <p className="mt-1 text-right text-[12px]" style={{ color: SEAM }}>= {de(verdict.total, 1)} Funken</p>
  </section>;
}

function Hammers({ level, color, delay }: { level: number; color: string; delay: number }) {
  return <span className="inline-flex gap-0.5" aria-label={`Stufe ${level} von 3`}>
    {[0, 1, 2].map((i) => <span key={i} className={i < level ? 'fp-hammer' : ''} style={{ animationDelay: `${delay + i * 0.12}s`, display: 'inline-block' }}>
      <span className="inline-block h-3 w-2 rounded-[2px]" style={{ background: i < level ? color : 'rgba(255,247,235,0.12)' }} />
    </span>)}
  </span>;
}
