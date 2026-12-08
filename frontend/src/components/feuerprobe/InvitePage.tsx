import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Coins, Loader2, Swords } from 'lucide-react';
import { acceptFeuerprobeInvite, previewFeuerprobeInvite } from '../../api/api';
import type { FpInvitePreview } from '../../api/api';
import { FORGE_BUTTON } from '../forgeSession/shared';
import { fpHaptic, loadBanner } from './live';
import { DIM, FAINT, GOLD, ME, ME_HOT, RIVAL, RIVAL_HOT, SEAM, TEXT, longDay } from './theme';

const CLOSED: Record<Exclude<FpInvitePreview['state'], 'offen'>, string> = {
  zurueckgezogen: 'Dieser Fehdehandschuh wurde zurückgezogen.',
  angenommen: 'Dieser Fehdehandschuh wurde schon angenommen.',
  abgelaufen: 'Dieser Fehdehandschuh ist abgelaufen. Bitte um einen neuen.',
  eigene: 'Das ist dein eigener Fehdehandschuh. Schick den Link an die Person, die du herausforderst.',
  schon_im_duell: 'Du stehst schon in einem Duell. Erst wenn es endet, kannst du ein neues annehmen.',
};

/**
 * A thrown gauntlet, as a ceremony: the challenger's steel-blue presses down from above, the gauntlet
 * drops onto the seam, your fire waits below. Taking it up lets both fires slam together with a
 * heavy double blow; then the arena opens.
 */
export default function InvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const reduce = Boolean(useReducedMotion());
  const [preview, setPreview] = useState<FpInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(false);

  useEffect(() => {
    let alive = true;
    previewFeuerprobeInvite(token)
      .then((result) => { if (alive) setPreview(result); })
      .catch((caught: unknown) => { if (alive) setError(caught instanceof Error ? caught.message : 'Einladung nicht gefunden.'); });
    return () => { alive = false; };
  }, [token]);

  const accept = async () => {
    setBusy(true); setError(null);
    fpHaptic.tap();
    try {
      await acceptFeuerprobeInvite(token);
      setTaken(true);
      window.setTimeout(() => fpHaptic.gauntlet(), reduce ? 0 : 520);
      loadBanner().catch(() => undefined);
      window.setTimeout(() => navigate('/feuerprobe', { replace: true }), reduce ? 300 : 1500);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Annehmen ging nicht.');
      setBusy(false);
    }
  };

  const open = preview?.state === 'offen';
  const ease = [0.7, 0, 0.25, 1] as const;
  return <section className="relative -mx-4 -mt-6 overflow-hidden" style={{ minHeight: 'calc(100dvh - 64px)', background: '#0e0b09' }}>
    {/* The challenger's steel from above, your fire from below; taking up the gauntlet slams them together. */}
    <motion.div aria-hidden="true" className="absolute inset-x-0 top-0" initial={reduce ? false : { height: '0%' }} animate={{ height: taken ? '50%' : '46%' }} transition={{ duration: taken ? 0.55 : 1.1, ease }}
      style={{ background: 'radial-gradient(90% 80% at 50% 0%, rgba(62,122,226,0.62), rgba(60,110,210,0.16) 60%, transparent 90%), linear-gradient(180deg, rgba(70,120,220,0.18), rgba(200,222,255,0.35))', maskImage: taken ? 'none' : 'linear-gradient(black 55%, transparent)', WebkitMaskImage: taken ? 'none' : 'linear-gradient(black 55%, transparent)' }} />
    <motion.div aria-hidden="true" className="absolute inset-x-0 bottom-0" initial={reduce ? false : { height: '0%' }} animate={{ height: taken ? '50%' : '22%' }} transition={{ duration: taken ? 0.55 : 1.1, ease }}
      style={{ background: 'radial-gradient(90% 80% at 50% 100%, rgba(255,106,16,0.62), rgba(255,92,10,0.16) 60%, transparent 90%), linear-gradient(0deg, rgba(255,110,24,0.2), rgba(255,214,150,0.4))', maskImage: taken ? 'none' : 'linear-gradient(0deg, black 45%, transparent)', WebkitMaskImage: taken ? 'none' : 'linear-gradient(0deg, black 45%, transparent)' }} />
    {taken && <motion.div aria-hidden="true" className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2" initial={{ opacity: 0, scaleX: 0.2 }} animate={{ opacity: [0, 1, 0.8], scaleX: 1 }} transition={{ delay: reduce ? 0 : 0.45, duration: 0.5 }}
      style={{ background: SEAM, boxShadow: `0 0 30px 10px ${SEAM}bb, 0 0 80px 30px rgba(255,190,120,0.35)` }} />}

    <div className="relative z-10 flex flex-col items-center px-6 text-center" style={{ minHeight: 'calc(100dvh - 64px)', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 48px)', paddingBottom: 28 }}>
      {!preview && !error && <Loader2 className="mt-24 animate-spin" style={{ color: ME }} />}
      {preview && <>
        <p className="text-[13px] font-medium" style={{ color: 'rgba(220,232,255,0.8)' }}>Fehdehandschuh von</p>
        <h1 className="forge-display mt-1 text-[58px] leading-none" style={{ color: RIVAL_HOT, textShadow: `0 0 30px ${RIVAL}` }}>{preview.from}</h1>
        {preview.stake && <p className="mt-4 inline-flex max-w-full items-center gap-2 rounded-2xl px-3.5 py-2 text-[14px]" style={{ color: GOLD, background: 'rgba(10,8,6,0.45)', border: '1px solid rgba(239,192,98,0.3)', backdropFilter: 'blur(8px)' }}>
          <Coins size={16} className="shrink-0" /><span className="min-w-0">{preview.stake}</span>
        </p>}

        {/* The gauntlet lands on the seam. */}
        <div className="flex flex-1 items-center justify-center py-8">
          <span className={reduce ? '' : 'fp-drop'}>
            <motion.span className="flex h-28 w-28 items-center justify-center rounded-full"
              animate={taken ? { scale: [1, 1.25, 0], rotate: [0, -12, 30], opacity: [1, 1, 0] } : undefined} transition={{ duration: 0.6, ease: 'easeIn' }}
              style={{ background: 'radial-gradient(circle at 50% 40%, rgba(255,246,220,0.28), rgba(10,8,6,0.6) 70%)', border: `1px solid ${SEAM}55`, boxShadow: `0 0 50px -6px ${SEAM}99` }}>
              <Swords size={52} strokeWidth={1.6} style={{ color: SEAM, filter: `drop-shadow(0 0 10px ${ME})` }} />
            </motion.span>
          </span>
        </div>

        {open ? <div className="w-full max-w-sm">
          {!taken && <p className="text-[13.5px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.82)' }}>
            Jeder sammelt Funken gegen die eigenen Ziele. Wer heißer brennt, schiebt die Front. Los geht es mit dem nächsten Abstich um 4 Uhr.
          </p>}
          {taken ? <p className="forge-display text-[38px] leading-none" style={{ color: ME_HOT, textShadow: `0 0 26px ${ME}` }}>Angenommen</p>
            : <button type="button" disabled={busy} onClick={() => void accept()} className="tap mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[16px] font-bold disabled:opacity-60" style={{ ...FORGE_BUTTON, boxShadow: `0 10px 34px -8px ${ME}` }}>
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Swords size={18} />} Fehdehandschuh aufheben
            </button>}
          {!taken && <p className="mt-2.5 text-[11.5px]" style={{ color: FAINT }}>Liegt aus bis {longDay(preview.expires_at.slice(0, 10))}</p>}
        </div> : <p className="max-w-sm text-[14px] leading-relaxed" style={{ color: TEXT }}>{CLOSED[preview.state as Exclude<FpInvitePreview['state'], 'offen'>]}</p>}
      </>}
      {error && <p role="alert" className="mt-24 text-[13.5px]" style={{ color: '#fca5a5' }}>{error}</p>}
      {!taken && <button type="button" onClick={() => navigate('/feuerprobe', { replace: true })} className="tap mt-4 text-[12.5px]" style={{ color: DIM }}>Zur Feuerprobe</button>}
    </div>
  </section>;
}
