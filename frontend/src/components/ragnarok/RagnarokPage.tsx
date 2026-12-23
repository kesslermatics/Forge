import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buyRagnarokItem, collectRagnarokGold, foundRagnarokGym, getRagnarok, getRagnarokChronicle, getRagnarokHeid, markRagnarokSeen, placeRagnarokBar,
  placeRagnarokHeart, removeRagnarokBar, removeRagnarokItem, buildRagnarokWalhall, setRagnarokPause, seenRagnarokBeast, seenRagnarokReviews, takeDownRagnarokHeart, upgradeRagnarokGym,
} from '../../api/api';
import RagnarokScreen from './RagnarokScreen';
import type { CityActions } from './RagnarokScreen';
import type { RagnarokResponse } from './types';
import UnderConstruction from './UnderConstruction';
import { NIGHT } from './theme';
import { peekFresh } from '../../loading/fresh';
import { ragnarokPage } from '../../loading/pages';
import { loadPage } from '../../loading/usePageData';

/** /ragnarok: loads the city (the backend reconciles the Spielprotokoll on every visit) and shows it. */
export default function RagnarokPage() {
  const [data, setData] = useState<RagnarokResponse | null>(() => peekFresh<RagnarokResponse>(ragnarokPage.key) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    loadPage(ragnarokPage).then((result) => { if (alive) { setData(result); setError(null); } })
      .catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : 'Die Stadt ließ sich nicht laden.'); });
    return () => { alive = false; };
  }, [attempt]);

  const onSeen = useCallback((body: { booking_id?: number; stage?: number; welcomed?: boolean; tutorial?: string }) => { void markRagnarokSeen(body).catch(() => undefined); }, []);
  const loadHeid = useCallback((trialId: number) => getRagnarokHeid(trialId), []);
  const loadMore = useCallback(async (beforeId: number) => (await getRagnarokChronicle(beforeId)).lines, []);
  const reload = useCallback(async () => { setData(await getRagnarok()); }, []);
  const actions = useMemo<CityActions>(() => ({
    found: async (district, plot) => { const { id } = await foundRagnarokGym(district, plot); await reload(); return id; },
    place: async (gymId, key) => { await placeRagnarokHeart(gymId, key); await reload(); },
    takeDown: async (heartId) => { await takeDownRagnarokHeart(heartId); await reload(); },
    collect: async (gymId) => { const { gold } = await collectRagnarokGold(gymId); await reload(); return gold; },
    upgrade: async (gymId) => { await upgradeRagnarokGym(gymId); await reload(); },
    buy: async (gymId, item) => { await buyRagnarokItem(gymId, item); await reload(); },
    removeItem: async (gymId, item) => { await removeRagnarokItem(gymId, item); await reload(); },
    barPlace: async (gymId, key) => { await placeRagnarokBar(gymId, key); await reload(); },
    barRemove: async (gymId, key) => { await removeRagnarokBar(gymId, key); await reload(); },
    seenReviews: async (gymId) => { await seenRagnarokReviews(gymId); await reload(); },
    seenBeast: async (fightId, damage) => { await seenRagnarokBeast(fightId, damage); },
    buildWalhall: async () => { await buildRagnarokWalhall(); await reload(); },
    pause: async (on) => { await setRagnarokPause(on); await reload(); },
  }), [reload]);

  // While a house or a device is being made, look again every few seconds until it stands.
  useEffect(() => {
    if (!data?.access) return;
    const pending = data.city.gyms.some((gym) => (gym.opened && gym.image_status === 'pending')
      || gym.hearts.some((heart) => heart.image_status === 'pending') || (gym.bar ?? []).some((product) => product.image_pending))
      || Boolean(data.beast?.image_pending);
    if (!pending) return;
    const timer = window.setTimeout(() => { void reload().catch(() => undefined); }, 8000);
    return () => window.clearTimeout(timer);
  }, [data, reload]);

  if (error) return <div className="fixed inset-x-0 top-0 flex flex-col items-center justify-center gap-4 px-8 text-center"
    style={{ bottom: 'var(--forge-nav-h, 64px)', background: NIGHT.deep, color: NIGHT.dim }}>
    <p className="text-[14px]">{error}</p>
    <button type="button" onClick={() => { setError(null); setAttempt((value) => value + 1); }} className="tap rounded-full px-5 py-2.5 text-[14px] font-semibold"
      style={{ color: '#1d0f03', background: `linear-gradient(135deg, ${NIGHT.ember}, ${NIGHT.gold})` }}>Erneut versuchen</button>
  </div>;
  if (!data) return <div className="fixed inset-x-0 top-0 flex items-center justify-center" style={{ bottom: 'var(--forge-nav-h, 64px)', background: NIGHT.deep }}>
    <span role="status" aria-label="Die Stadt wird geladen" className="ragnarok-moon" style={{ color: NIGHT.moon }} />
  </div>;
  if (!data.access) return <UnderConstruction />;
  return <RagnarokScreen state={data} onSeen={onSeen} loadHeid={loadHeid} loadMore={loadMore} actions={actions} />;
}
