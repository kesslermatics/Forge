import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getRagnarok, getRagnarokChronicle, getRagnarokHeid, markRagnarokSeen } from '../../api/api';
import RagnarokScreen from './RagnarokScreen';
import type { RagnarokResponse } from './types';
import UnderConstruction from './UnderConstruction';
import { NIGHT } from './theme';

/** /ragnarok: loads the city (the backend reconciles the Spielprotokoll on every visit) and shows it. */
export default function RagnarokPage() {
  const [data, setData] = useState<RagnarokResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    getRagnarok().then((result) => { if (alive) { setData(result); setError(null); } })
      .catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : 'Die Stadt ließ sich nicht laden.'); });
    return () => { alive = false; };
  }, [attempt]);

  const onSeen = useCallback((body: { booking_id?: number; stage?: number; welcomed?: boolean }) => { void markRagnarokSeen(body).catch(() => undefined); }, []);
  const loadHeid = useCallback((trialId: number) => getRagnarokHeid(trialId), []);
  const loadMore = useCallback(async (beforeId: number) => (await getRagnarokChronicle(beforeId)).lines, []);

  if (error) return <div className="fixed inset-x-0 top-0 flex flex-col items-center justify-center gap-4 px-8 text-center"
    style={{ bottom: 'var(--forge-nav-h, 64px)', background: NIGHT.deep, color: NIGHT.dim }}>
    <p className="text-[14px]">{error}</p>
    <button type="button" onClick={() => { setError(null); setAttempt((value) => value + 1); }} className="tap rounded-full px-5 py-2.5 text-[14px] font-semibold"
      style={{ color: '#1d0f03', background: `linear-gradient(135deg, ${NIGHT.ember}, ${NIGHT.gold})` }}>Erneut versuchen</button>
  </div>;
  if (!data) return <div className="fixed inset-x-0 top-0 flex items-center justify-center" style={{ bottom: 'var(--forge-nav-h, 64px)', background: NIGHT.deep }}>
    <Loader2 className="h-7 w-7 animate-spin" style={{ color: NIGHT.moon }} />
  </div>;
  if (!data.access) return <UnderConstruction />;
  return <RagnarokScreen state={data} onSeen={onSeen} loadHeid={loadHeid} loadMore={loadMore} />;
}
