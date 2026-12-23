import { useCallback, useState } from 'react';
import { Hammer } from 'lucide-react';
import { decideRecapProposal, getRecap, markRecapSeen } from '../../api/api';
import type { StoredRecap } from '../../api/api';
import { BackDismiss } from '../navigation';
import RecapPlayer from './RecapPlayer';
import { ArchiveSheet, RecapCard } from './RecapHomeParts';
import type { RecapProposal } from './types';
import { refreshNavStatus } from '../nav/useNavStatus';

/**
 * Weekly and monthly recaps on the home screen: a glowing card while the newest one is unseen, afterwards
 * only the header button (`RecapHeaderButton`) that opens the archive. Playing a recap marks it seen.
 */
export function useWeeklyRecap(newest: StoredRecap | null, onGoalsChanged?: () => void) {
  // What was changed here (seen, decided) counts until the page itself brings a newer state.
  const [changed, setChanged] = useState<{ from: StoredRecap | null; now: StoredRecap } | null>(null);
  const latest = changed && changed.from === newest ? changed.now : newest;
  const setLatest = useCallback((stored: StoredRecap) => {
    if (newest?.id === stored.id) setChanged({ from: newest, now: stored });
  }, [newest]);
  const [playing, setPlaying] = useState<StoredRecap | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [changedGoals, setChangedGoals] = useState(false);

  const play = useCallback((stored: StoredRecap) => {
    setPlaying(stored);
    if (!stored.seen) {
      markRecapSeen(stored.id).then((seen) => { setLatest(seen); refreshNavStatus(); }).catch(() => { });
    }
  }, [setLatest]);

  const openById = useCallback(async (id: string) => {
    setOpening(true);
    try {
      const stored = await getRecap(id);
      setArchiveOpen(false);
      play(stored);
    } finally { setOpening(false); }
  }, [play]);

  const onDecision = useCallback(async (proposal: RecapProposal, accepted: boolean) => {
    if (!playing) return;
    const stored = await decideRecapProposal(playing.id, proposal.id, accepted);
    setLatest(stored);
    if (accepted) setChangedGoals(true);
  }, [playing, setLatest]);

  const close = useCallback(() => {
    setPlaying(null);
    if (changedGoals) { setChangedGoals(false); onGoalsChanged?.(); }
  }, [changedGoals, onGoalsChanged]);

  const card = latest && !latest.seen
    ? <RecapCard stored={latest} opening={opening} onOpen={() => play(latest)} />
    : null;

  const headerButton = latest
    ? <button type="button" onClick={() => setArchiveOpen(true)} aria-label="Rückblicke öffnen"
      className="tap relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
      style={{ color: '#ffb35c', background: 'rgba(255,140,40,0.12)', border: '1px solid rgba(255,160,80,0.28)' }}>
      <Hammer size={18} />
      {!latest.seen && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full" style={{ background: '#ffd38f', boxShadow: '0 0 6px rgba(255,160,60,0.9)' }} />}
    </button>
    : null;

  const overlays = <>
    {archiveOpen && <ArchiveSheet onOpen={(id) => void openById(id)} onClose={() => setArchiveOpen(false)} />}
    {playing && <>
      <BackDismiss onClose={close} />
      <RecapPlayer key={playing.id} playable={playing.kind === 'month' ? { kind: 'month', recap: playing.recap } : { kind: 'week', recap: playing.recap }} decisions={playing.decisions} onDecision={onDecision} onClose={close} />
    </>}
  </>;

  return { card, headerButton, overlays };
}
