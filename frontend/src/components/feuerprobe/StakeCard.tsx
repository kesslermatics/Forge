import { useState } from 'react';
import { Coins, Loader2 } from 'lucide-react';
import { acceptFeuerprobeStake, declineFeuerprobeStake, proposeFeuerprobeStake, skipFeuerprobeStake } from '../../api/api';
import type { FpMonth, FpState } from '../../api/api';
import { FORGE_BUTTON } from '../forgeSession/shared';
import { DIM, FAINT, GOLD, LINE, RIVAL, TEXT, longDay } from './theme';

const message = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

/**
 * The stake of the month, asked at its start: propose one (the other accepts or declines), answer a
 * proposal, or go without. Only in the first three days; afterwards the month plays for what was agreed.
 */
export default function StakeCard({ month, rival, onState }: { month: FpMonth; rival: string; onState: (state: FpState) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = month.open && month.status === 'vorgeschlagen' && month.mine;
  if (!month.prompt && !waiting) return null;

  const run = async (key: string, action: () => Promise<FpState>) => {
    setBusy(key); setError(null);
    try { onState(await action()); setText(''); } catch (caught) { setError(message(caught, 'Ging nicht durch.')); } finally { setBusy(null); }
  };
  const spin = (key: string) => (busy === key ? <Loader2 size={15} className="animate-spin" /> : null);

  return <section className="fp-glow-in rounded-3xl p-4" aria-label={`Einsatz für ${month.label}`}
    style={{ background: 'linear-gradient(160deg, rgba(239,192,98,0.12), rgba(255,247,235,0.03) 60%)', border: '1px solid rgba(239,192,98,0.3)' }}>
    <div className="flex items-center gap-2">
      <Coins size={18} style={{ color: GOLD }} />
      <h2 className="forge-display flex-1 text-[21px]" style={{ color: TEXT }}>
        {month.prompt === 'antworten' ? `${rival} schlägt einen Einsatz vor` : waiting ? 'Dein Vorschlag liegt aus' : `Einsatz für ${month.label}?`}
      </h2>
    </div>

    {month.prompt === 'antworten' && <>
      <p className="mt-3 text-[17px] leading-snug" style={{ color: GOLD }}>„{month.stake}“</p>
      <p className="mt-1.5 text-[12.5px]" style={{ color: DIM }}>Wer im {month.label.split(' ')[0]} mehr Funken sammelt, gewinnt. Antworten bis {longDay(month.until)}.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy !== null} onClick={() => void run('accept', acceptFeuerprobeStake)} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>{spin('accept')} Annehmen</button>
        <button type="button" disabled={busy !== null} onClick={() => void run('decline', declineFeuerprobeStake)} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold disabled:opacity-60" style={{ color: TEXT, background: 'rgba(255,247,235,0.06)' }}>{spin('decline')} Ablehnen</button>
      </div>
      <p className="mt-2 text-[11.5px]" style={{ color: FAINT }}>Nach dem Ablehnen kannst du selbst etwas vorschlagen.</p>
    </>}

    {waiting && <>
      <p className="mt-3 text-[17px] leading-snug" style={{ color: GOLD }}>„{month.stake}“</p>
      <p className="mt-1.5 text-[12.5px]" style={{ color: DIM }}>Wartet auf {rival}, bis {longDay(month.until)}. Ohne Antwort gilt der Monat ohne Einsatz.</p>
      <button type="button" disabled={busy !== null} onClick={() => void run('withdraw', declineFeuerprobeStake)} className="tap mt-3 flex h-10 items-center gap-2 rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-60" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}>{spin('withdraw')} Zurückziehen</button>
    </>}

    {month.prompt === 'festlegen' && <>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: DIM }}>
        Wer im {month.label.split(' ')[0]} mehr Funken sammelt, gewinnt ihn. Festlegen geht bis {longDay(month.until)}, danach steht der Monat.
      </p>
      {month.declined && !month.declined.by_me && <p className="mt-2 text-[12.5px]" style={{ color: RIVAL }}>{rival} hat „{month.declined.text}“ abgelehnt.</p>}
      {month.declined && month.declined.by_me && !month.declined.own && <p className="mt-2 text-[12.5px]" style={{ color: FAINT }}>Du hast „{month.declined.text}“ abgelehnt.</p>}
      <input value={text} maxLength={300} onChange={(event) => setText(event.target.value)} placeholder="z. B. Verlierer zahlt den Döner"
        aria-label="Einsatz" className="mt-3 h-11 w-full rounded-xl px-3 text-[14px] outline-none" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}` }} />
      <div className="mt-2.5 flex gap-2">
        <button type="button" disabled={busy !== null || !text.trim()} onClick={() => void run('propose', () => proposeFeuerprobeStake(text.trim()))} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-bold disabled:opacity-50" style={FORGE_BUTTON}>{spin('propose')} Vorschlagen</button>
        <button type="button" disabled={busy !== null} onClick={() => void run('skip', skipFeuerprobeStake)} className="tap flex h-11 items-center justify-center gap-2 rounded-2xl px-4 text-[13.5px] font-semibold disabled:opacity-60" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}>{spin('skip')} Ohne Einsatz</button>
      </div>
    </>}
    {error && <p role="alert" className="mt-2 text-[12px]" style={{ color: '#fca5a5' }}>{error}</p>}
  </section>;
}
