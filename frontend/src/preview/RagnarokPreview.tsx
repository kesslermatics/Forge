import { useState } from 'react';
import RagnarokScreen from '../components/ragnarok/RagnarokScreen';
import type { CityActions } from '../components/ragnarok/RagnarokScreen';
import UnderConstruction from '../components/ragnarok/UnderConstruction';
import { NIGHT } from '../components/ragnarok/theme';
import { SCENARIOS } from './ragnarokMock';

const BAR = 52;
const wait = () => new Promise<void>((resolve) => { window.setTimeout(resolve, 300); });
/** The preview's buttons do nothing but wait a moment; collecting shows a made-up amount. */
const ACTIONS: CityActions = {
  found: async () => { await wait(); return 3; }, place: wait, takeDown: wait, collect: async () => { await wait(); return 182; },
  upgrade: wait, buy: wait, removeItem: wait, barPlace: wait, barRemove: wait, seenReviews: wait,
};

/** /preview/ragnarok: the city in its states with invented data. The bar at the bottom switches the state. */
export default function RagnarokPreview() {
  const keys = [...Object.keys(SCENARIOS), 'bau'];
  const [current, setCurrent] = useState(() => new URLSearchParams(window.location.search).get('state') ?? 'days');
  const [run, setRun] = useState(0);
  const choose = (key: string) => {
    // Announcements are shown once per trial; the preview wants to see them again.
    try { localStorage.removeItem('forge-ragnarok-announced'); } catch { /* private mode */ }
    setCurrent(key);
    setRun((value) => value + 1);
    const url = new URL(window.location.href);
    url.searchParams.set('state', key);
    window.history.replaceState(window.history.state, '', url);
  };
  const scenario = SCENARIOS[current];
  return <div style={{ background: NIGHT.deep, minHeight: '100dvh' }}>
    {scenario ? <RagnarokScreen key={`${current}-${run}`} state={scenario.state} bottom={`${BAR}px`} loadMore={async () => []} actions={ACTIONS} />
      : <UnderConstruction bottom={`${BAR}px`} />}
    <nav aria-label="Zustände" className="fixed inset-x-0 bottom-0 z-[80] flex items-center gap-5 overflow-x-auto px-4"
      style={{ height: BAR, background: '#05080f', borderTop: `1px solid ${NIGHT.line}`, scrollbarWidth: 'none' }}>
      {keys.map((key) => <button key={key} type="button" onClick={() => choose(key)} className="shrink-0 py-2 text-[12.5px] font-medium"
        style={{ color: key === current ? NIGHT.text : NIGHT.faint, borderBottom: `2px solid ${key === current ? NIGHT.ember : 'transparent'}` }}>
        {key === 'bau' ? 'Im Bau' : SCENARIOS[key].label}
      </button>)}
    </nav>
  </div>;
}
