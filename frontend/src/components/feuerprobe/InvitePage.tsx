import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, Swords } from 'lucide-react';
import { acceptFeuerprobeInvite, previewFeuerprobeInvite } from '../../api/api';
import type { FpInvitePreview } from '../../api/api';
import { FORGE_BUTTON } from '../forgeSession/shared';
import { fpHaptic, loadBanner } from './live';
import { DIM, FAINT, GOLD, ME, PANEL, RIVAL, TEXT, longDay } from './theme';

const CLOSED: Record<Exclude<FpInvitePreview['state'], 'offen'>, string> = {
  zurueckgezogen: 'Dieser Fehdehandschuh wurde zurückgezogen.',
  angenommen: 'Dieser Fehdehandschuh wurde schon angenommen.',
  abgelaufen: 'Dieser Fehdehandschuh ist abgelaufen. Bitte um einen neuen.',
  eigene: 'Das ist dein eigener Fehdehandschuh. Schick den Link an die Person, die du herausforderst.',
  schon_im_duell: 'Du stehst schon in einem Duell. Erst wenn es endet, kannst du ein neues annehmen.',
};

/** A thrown gauntlet: who challenges, the stake, accept. The duel starts with the next Abstich. */
export default function InvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<FpInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    previewFeuerprobeInvite(token)
      .then((result) => { if (alive) setPreview(result); })
      .catch((caught: unknown) => { if (alive) setError(caught instanceof Error ? caught.message : 'Einladung nicht gefunden.'); });
    return () => { alive = false; };
  }, [token]);

  const accept = async () => {
    setBusy(true); setError(null);
    try {
      await acceptFeuerprobeInvite(token);
      fpHaptic.lead();
      loadBanner().catch(() => undefined);
      navigate('/feuerprobe', { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Annehmen ging nicht.');
      setBusy(false);
    }
  };

  return <div className="flex min-h-[70vh] flex-col justify-center forge-anim">
    <section className="rounded-3xl p-6 text-center" style={PANEL}>
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full" style={{ background: `linear-gradient(135deg, ${RIVAL}33, ${ME}33)` }}><Swords size={28} style={{ color: ME }} /></span>
      {!preview && !error && <Loader2 className="mx-auto mt-6 animate-spin" style={{ color: ME }} />}
      {preview && <>
        <p className="mt-4 text-[13px]" style={{ color: DIM }}>Fehdehandschuh von</p>
        <h1 className="forge-display text-[32px] leading-tight" style={{ color: TEXT }}>{preview.from}</h1>
        {preview.stake && <p className="mt-3 text-[14px]" style={{ color: DIM }}>Einsatz für den ersten Monat: <span style={{ color: GOLD }}>{preview.stake}</span></p>}
        {preview.state === 'offen' ? <>
          <p className="mt-4 text-[13px] leading-relaxed" style={{ color: DIM }}>
            Jeder sammelt Funken gegen die eigenen Ziele. Wer heißer brennt, schiebt die Glutfront. Das Duell beginnt mit dem nächsten Abstich um 4 Uhr.
          </p>
          <button type="button" disabled={busy} onClick={() => void accept()} className="tap mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>
            {busy ? <Loader2 size={17} className="animate-spin" /> : <Swords size={17} />} Annehmen
          </button>
          <p className="mt-2 text-[11.5px]" style={{ color: FAINT }}>Gültig bis {longDay(preview.expires_at.slice(0, 10))}</p>
        </> : <p className="mt-4 text-[13.5px] leading-relaxed" style={{ color: TEXT }}>{CLOSED[preview.state]}</p>}
      </>}
      {error && <p role="alert" className="mt-4 text-[13px]" style={{ color: '#fca5a5' }}>{error}</p>}
      <button type="button" onClick={() => navigate('/feuerprobe', { replace: true })} className="tap mt-4 text-[12.5px]" style={{ color: FAINT }}>Zur Feuerprobe</button>
    </section>
  </div>;
}
