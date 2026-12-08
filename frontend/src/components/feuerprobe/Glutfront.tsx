import { ME, ME_HOT, RIVAL, RIVAL_HOT, SEAM } from './theme';

/**
 * Two fires pushing against each other: your share of the shared heat from the left, the rival's from
 * the right, a white-hot seam between. The seam breathes every 4 seconds (faster when it is close),
 * glowing Funken that are still provisional light your edge, a lead change flashes the seam.
 */
export default function Glutfront({ share, glimmend = false, size = 'small', flash = false, rival = true }: {
  /** Your share, 0 to 1. */
  share: number;
  glimmend?: boolean;
  size?: 'small' | 'large';
  flash?: boolean;
  /** Without a rival only your own fire is shown. */
  rival?: boolean;
}) {
  const p = Math.max(0.02, Math.min(0.98, rival ? share : 1));
  const height = size === 'large' ? 22 : 10;
  const close = Math.abs(share - 0.5) < 0.05;
  return <div className="relative w-full" style={{ height }} role="img"
    aria-label={rival ? `Glutfront: dein Anteil ${Math.round(share * 100)} Prozent` : 'Dein Feuer'}>
    <div className="absolute inset-0 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.05)' }}>
      <div className="absolute inset-y-0 left-0" style={{ width: `${p * 100}%`, background: `linear-gradient(90deg, ${ME}55, ${ME} 70%, ${ME_HOT})`, transition: 'width 1.1s cubic-bezier(0.22, 1, 0.36, 1)' }} />
      {rival && <div className="absolute inset-y-0 right-0" style={{ width: `${(1 - p) * 100}%`, background: `linear-gradient(270deg, ${RIVAL}55, ${RIVAL} 70%, ${RIVAL_HOT})`, transition: 'width 1.1s cubic-bezier(0.22, 1, 0.36, 1)' }} />}
      {glimmend && <div className="fp-glimmer absolute inset-y-0 left-0 rounded-full" style={{ width: `${p * 100}%`, boxShadow: `inset 0 0 0 1.5px ${ME_HOT}` }} />}
    </div>
    {rival && <div className="absolute top-1/2" style={{ left: `${p * 100}%`, transform: 'translate(-50%, -50%)', transition: 'left 1.1s cubic-bezier(0.22, 1, 0.36, 1)' }}>
      <div className={close ? 'fp-breathe-fast' : 'fp-breathe'} style={{ width: size === 'large' ? 18 : 10, height: height + 10, borderRadius: 999, background: `radial-gradient(closest-side, ${SEAM}cc, transparent)`, position: 'absolute', left: '50%', top: '50%', translate: '-50% -50%' }} />
      <div className={flash ? 'fp-seam-flash' : undefined} style={{ width: 3, height: height + 6, borderRadius: 3, background: SEAM, boxShadow: `0 0 10px 2px ${SEAM}88` }} />
    </div>}
  </div>;
}
