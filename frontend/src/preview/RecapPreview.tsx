import { useState } from 'react';
import RecapPlayer from '../components/recap/RecapPlayer';
import type { PlayableRecap } from '../components/recap/RecapPlayer';
import { MONTH_SCENARIO, RECAP_SCENARIOS } from './recapMock';

const SCENARIOS: { id: string; name: string; playable: PlayableRecap }[] = [
  ...RECAP_SCENARIOS.map((item) => ({ id: item.id, name: item.name, playable: { kind: 'week' as const, recap: item.recap } })),
  { id: MONTH_SCENARIO.id, name: MONTH_SCENARIO.name, playable: { kind: 'month', recap: MONTH_SCENARIO.recap } },
];

/** /preview/recap: plays the weekly recap with invented sample weeks, to tune slides and motion. */
export default function RecapPreview() {
  const [scenario, setScenario] = useState<number | null>(null);
  const [run, setRun] = useState(0);
  const [log, setLog] = useState<string[]>([]);

  if (scenario != null) {
    return <RecapPlayer
      key={run}
      playable={SCENARIOS[scenario].playable}
      onClose={() => setScenario(null)}
      onDecision={(proposal, accepted) => setLog((items) => [`${proposal.label}: ${accepted ? 'übernommen' : 'behalten'}`, ...items].slice(0, 6))}
    />;
  }

  return <main className="min-h-dvh px-6 py-10" style={{ background: '#16130f', color: '#f2ece0' }}>
    <div className="mx-auto max-w-md">
      <h1 className="text-[26px] font-semibold tracking-tight">Rückblicke</h1>
      <p className="mt-2 text-[14px] leading-relaxed" style={{ color: 'rgba(242,236,224,0.6)' }}>
        Erfundene Beispielwochen und ein Beispielmonat. Tippen rechts blättert weiter, links zurück, Gedrückthalten pausiert.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        {SCENARIOS.map((item, index) => <button key={item.id} type="button"
          className="tap rounded-2xl px-5 py-4 text-left"
          style={{ background: 'rgba(232,197,138,0.08)', border: '1px solid rgba(232,197,138,0.2)' }}
          onClick={() => { setScenario(index); setRun((value) => value + 1); }}>
          <span className="block text-[16px] font-semibold">{item.name}</span>
          <span className="mt-1 block text-[13px]" style={{ color: 'rgba(242,236,224,0.6)' }}>{item.playable.recap.headline}</span>
        </button>)}
      </div>
      {log.length > 0 && <ul className="mt-8 text-[13px]" style={{ color: 'rgba(242,236,224,0.6)' }}>{log.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    </div>
  </main>;
}
