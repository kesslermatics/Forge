import { NIGHT, asset } from './theme';

/** What everyone else sees while Ragnarök is being built. */
export default function UnderConstruction({ bottom = 'var(--forge-nav-h, 64px)' }: { bottom?: string }) {
  return <div className="fixed inset-x-0 top-0 flex flex-col items-center justify-end overflow-hidden px-8 pb-[14dvh] text-center"
    style={{ bottom, background: NIGHT.deep, color: NIGHT.text }}>
    <div aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: `url(${asset('kulisse')})`, backgroundSize: 'cover', backgroundPosition: 'center 25%', opacity: 0.75 }} />
    <div aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 30%, ${NIGHT.deep} 78%)` }} />
    <img src={asset('schmiede-01')} alt="" className="relative w-[min(70vw,300px)] opacity-90" style={{ filter: 'drop-shadow(0 24px 30px rgba(0,0,0,0.7))' }} />
    <p className="relative mt-6 text-[11px] font-semibold uppercase tracking-[0.28em]" style={{ color: NIGHT.moon }}>Im Bau</p>
    <h1 className="forge-display relative mt-1 text-[44px] leading-none">Ragnarök</h1>
    <p className="relative mt-3 max-w-xs text-[14.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
      Hier entsteht eine Stadt, die mit deinem Training wächst. Bald geht es los.
    </p>
  </div>;
}
