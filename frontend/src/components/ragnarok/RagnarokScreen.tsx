import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BeastAftermath, BeastBar, BeastSheet } from './Beast';
import { WalhallSheet } from './Walhall';
import { PauseNote, PauseSheet } from './Pause';
import Ceremony, { GymOpening } from './Ceremony';
import Chronicle from './Chronicle';
import City from './City';
import type { PlotTap } from './City';
import { FoundSheet, GymSheet } from './GymSheets';
import type { GymActions } from './GymSheets';
import HeidDialog from './HeidDialog';
import { HEID_TOPICS, nextTopic } from './heidTopics';
import type { HeidTopic } from './heidTopics';
import NightSheet from './NightSheet';
import type { HeidPage } from './HeidDialog';
import Hud from './Hud';
import { haptic } from '../navigation';
import RuneSheet from './RuneSheet';
import XpFlight from './XpFlight';
import type { HeidPose, RagnarokDistrict, RagnarokHeid, RagnarokLine, RagnarokState } from './types';
import { NIGHT, fmt, picture, shortDate } from './theme';

type Phase = 'welcome' | 'flight' | 'ceremony' | 'announce' | 'tutorial' | 'idle';
const ORDER: Phase[] = ['welcome', 'flight', 'ceremony', 'announce', 'tutorial', 'idle'];
const ANNOUNCED_KEY = 'forge-ragnarok-announced';

function announced(): number[] {
  try { return JSON.parse(localStorage.getItem(ANNOUNCED_KEY) ?? '[]') as number[]; } catch { return []; }
}
function markAnnounced(id: number) {
  try { localStorage.setItem(ANNOUNCED_KEY, JSON.stringify([...announced().filter((item) => item !== id), id].slice(-20))); } catch { /* private mode */ }
}

const WELCOME_TOUR: HeidPage[] = [
  { pose: 'zeigt', text: 'In der Mitte steht deine Schmiede. Sie wächst Stufe um Stufe, vom Amboss auf dem Baumstumpf bis zur Schmiede der Götter.' },
  { pose: 'liest', text: 'Reicht die Glut für eine neue Stufe, ritze ich dir eine Prüfung in den Runenstein. Taten, keine Worte. Bestehst du sie, steigst du auf.' },
  { pose: 'prophezeit', text: 'Ringsum liegen die Viertel der Stadt. Auf ihren Plätzen gründest du Gyms, und deine Lieblingsübungen werden darin zu Herzstücken, die mit jedem Bestwert wachsen.' },
];

type Selection = { kind: 'schmiede' } | null;
type Sheet = { kind: 'found'; district: RagnarokDistrict; plot: number } | { kind: 'gym'; gymId: number } | null;
const OPENED_KEY = 'forge-ragnarok-opened';

function openedSeen(): number[] {
  try { return JSON.parse(localStorage.getItem(OPENED_KEY) ?? '[]') as number[]; } catch { return []; }
}
function markOpened(id: number) {
  try { localStorage.setItem(OPENED_KEY, JSON.stringify([...openedSeen().filter((item) => item !== id), id].slice(-40))); } catch { /* private mode */ }
}

export interface CityActions {
  found: (district: string, plot: number) => Promise<number>;
  place: (gymId: number, exerciseKey: string) => Promise<void>;
  takeDown: (heartId: number) => Promise<void>;
  collect: (gymId: number) => Promise<number>;
  upgrade: (gymId: number) => Promise<void>;
  buy: (gymId: number, item: string) => Promise<void>;
  removeItem: (gymId: number, item: string) => Promise<void>;
  barPlace: (gymId: number, stapleKey: string) => Promise<void>;
  barRemove: (gymId: number, stapleKey: string) => Promise<void>;
  seenReviews: (gymId: number) => Promise<void>;
  seenBeast?: (fightId: number, damage: number) => Promise<void>;
  buildWalhall?: () => Promise<void>;
  pause?: (on: boolean) => Promise<void>;
}

/** The whole city screen from one state; RagnarokPage feeds it from the API, the preview with invented data. */
export default function RagnarokScreen({ state, bottom = 'var(--forge-nav-h, 64px)', onSeen, loadHeid, loadMore, actions }: {
  state: RagnarokState;
  bottom?: string;
  onSeen?: (body: { booking_id?: number; stage?: number; welcomed?: boolean; tutorial?: string }) => void;
  loadHeid?: (trialId: number) => Promise<{ text: string; pose: HeidPose }>;
  loadMore?: (beforeId: number) => Promise<RagnarokLine[]>;
  actions?: CityActions;
}) {
  const trial = state.trial;
  // One of Heid's explanations per visit, the first that matters now and was not shown yet.
  const [topic] = useState(() => nextTopic(state, state.tutorials_seen ?? []));
  const needs = useCallback((phase: Phase) => {
    if (phase === 'welcome') return state.welcome;
    if (phase === 'flight') return state.arrived.groups.length > 0;
    if (phase === 'ceremony') return Boolean(state.ceremony);
    if (phase === 'announce') return Boolean(trial && !trial.pending_start && !announced().includes(trial.id));
    if (phase === 'tutorial') return Boolean(topic);
    return true;
  }, [state, trial, topic]);
  const firstPhase = ORDER.find(needs) ?? 'idle';
  const [phase, setPhase] = useState<Phase>(firstPhase);
  const [shownXp, setShownXp] = useState(state.arrived.groups.length ? state.arrived.xp_before : state.stage.xp);
  const [heid, setHeid] = useState<RagnarokHeid>(state.heid);
  const [rune, setRune] = useState(false);
  const [chronicle, setChronicle] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ id: number; name: string; image: string } | null>(null);
  const [beastOpen, setBeastOpen] = useState(false);
  const [walhallOpen, setWalhallOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [flinch, setFlinch] = useState(0);
  const [quaking, setQuaking] = useState(false);
  const onBeastHit = useCallback((crit: boolean) => {
    setFlinch((value) => value + 1);
    if (crit) { setQuaking(true); window.setTimeout(() => setQuaking(false), 480); haptic('success'); }
  }, []);
  const beastFightId = state.beast?.id;
  const seenBeast = actions?.seenBeast;
  const onBeastSeen = useCallback((damage: number) => {
    if (beastFightId && seenBeast) void seenBeast(beastFightId, damage).catch(() => undefined);
  }, [beastFightId, seenBeast]);

  // A gym whose house is ready and that was not celebrated yet opens in full screen (once).
  useEffect(() => {
    if (phase !== 'idle' || opening || sheet) return;
    const fresh = state.city.gyms.find((gym) => gym.opened && gym.image && !openedSeen().includes(gym.id));
    if (fresh?.image) setOpening({ id: fresh.id, name: fresh.name, image: picture(fresh.image) });
  }, [phase, opening, sheet, state.city.gyms]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try { await work(); return true; } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Das hat nicht geklappt.');
      return false;
    } finally { setBusy(false); }
  };
  const onPlot = (tap: PlotTap) => {
    setActionError(null);
    setSheet(tap.gym ? { kind: 'gym', gymId: tap.gym.id } : { kind: 'found', district: tap.district, plot: tap.plot });
  };
  const sheetGym = sheet?.kind === 'gym' ? state.city.gyms.find((gym) => gym.id === sheet.gymId) ?? null : null;
  const gymActions = (gymId: number): GymActions => ({
    place: (key) => run(async () => { await actions?.place(gymId, key); }),
    takeDown: (heartId) => run(async () => { await actions?.takeDown(heartId); }),
    collect: () => run(async () => { await actions?.collect(gymId); }),
    upgrade: () => run(async () => { await actions?.upgrade(gymId); }),
    buy: (item) => run(async () => { await actions?.buy(gymId, item); }),
    removeItem: (item) => run(async () => { await actions?.removeItem(gymId, item); }),
    barPlace: (key) => run(async () => { await actions?.barPlace(gymId, key); }),
    barRemove: (key) => run(async () => { await actions?.barRemove(gymId, key); }),
    seenReviews: () => { void actions?.seenReviews(gymId).catch(() => undefined); },
  });
  const [heidTalk, setHeidTalk] = useState(false);
  const [asked, setAsked] = useState<HeidTopic | null>(null);

  const advance = useCallback((from: Phase) => {
    const next = ORDER.slice(ORDER.indexOf(from) + 1).find(needs) ?? 'idle';
    setPhase(next);
  }, [needs]);

  // Heid's announcement is written by the LLM on first sight; her own line stands until it arrives.
  useEffect(() => {
    if (!state.heid.pending || !state.heid.trial_id || !loadHeid) return;
    let alive = true;
    loadHeid(state.heid.trial_id).then((written) => { if (alive) setHeid({ ...state.heid, text: written.text, pose: written.pose, pending: false }); })
      .catch(() => { if (alive) setHeid({ ...state.heid, pending: false }); });
    return () => { alive = false; };
  }, [loadHeid, state.heid]);

  const finishWelcome = () => { onSeen?.({ welcomed: true }); advance('welcome'); };
  const finishTutorial = () => { if (topic) onSeen?.({ tutorial: topic.key }); advance('tutorial'); };
  const finishFlight = () => { setShownXp(state.stage.xp); onSeen?.({ booking_id: state.arrived.last_id }); advance('flight'); };
  const finishCeremony = () => { if (state.ceremony) onSeen?.({ stage: state.ceremony.to }); advance('ceremony'); };
  const finishAnnounce = () => { if (trial) markAnnounced(trial.id); setPhase('idle'); setRune(true); };

  const runeAlert = Boolean((trial && !trial.pending_start && !trial.progress?.done) || state.stage.waiting);
  const heidPages: HeidPage[] = [{ pose: heid.pose, text: heid.text, pending: heid.pending }];

  return <div className={`fixed inset-x-0 top-0 overflow-hidden ${quaking ? 'rg-quake' : ''}`} style={{ bottom, background: NIGHT.deep, color: NIGHT.text }}>
    <City stageImage={state.stage.image} stageName={state.stage.name} city={state.city} beast={state.beast} flinch={flinch} onWalhall={() => setWalhallOpen(true)}
      trialOpen={Boolean(trial && !trial.pending_start)} runeAlert={runeAlert} heidPose={heid.pose} onPlot={onPlot}
      onCollect={actions ? (gym) => actions.collect(gym.id) : undefined}
      onRunestone={() => setRune(true)} onHeid={() => setHeidTalk(true)} onSchmiede={() => setSelection({ kind: 'schmiede' })} />
    <Hud stage={state.stage} shownXp={shownXp} weekXp={state.week_xp} onChronicle={() => setChronicle(true)} onRunestone={() => setRune(true)}
      trialWaiting={Boolean(trial)} wallet={state.city.wallet} year={state.city.year} onWalhall={() => setWalhallOpen(true)}>
      {state.pause ? <PauseNote since={state.pause.since} onOpen={() => setPauseOpen(true)} /> : <>
        {state.beast && <BeastBar beast={state.beast} play={phase === 'idle'} onOpen={() => setBeastOpen(true)} onHit={onBeastHit} onSeen={onBeastSeen} />}
        {state.beast && <BeastAftermath beast={state.beast} />}
      </>}
    </Hud>
    {phase === 'flight' && <XpFlight arrived={state.arrived} onStep={(xp) => setShownXp((value) => value + xp)} onDone={finishFlight} />}

    {selection && <InfoCard onClose={() => setSelection(null)}><ForgeInfo state={state} /></InfoCard>}
    {sheet?.kind === 'found' && <FoundSheet district={sheet.district} city={state.city} busy={busy} error={actionError} onClose={() => setSheet(null)}
      onFound={() => void run(async () => {
        if (!actions) return;
        const id = await actions.found(sheet.district.key, sheet.plot);
        setSheet({ kind: 'gym', gymId: id });
      })} />}
    {sheetGym && <GymSheet gym={sheetGym} city={state.city} busy={busy} error={actionError} onClose={() => setSheet(null)} actions={gymActions(sheetGym.id)} />}
    {opening && phase === 'idle' && <GymOpening name={opening.name} image={opening.image} onDone={() => { markOpened(opening.id); setOpening(null); }} />}

    {phase === 'welcome' && <HeidDialog pages={[{ pose: 'gruesst', text: state.heid.text }, ...WELCOME_TOUR]} onClose={finishWelcome} closeLabel="Los geht's" />}
    {phase === 'ceremony' && state.ceremony && <Ceremony ceremony={state.ceremony} onDone={finishCeremony} />}
    {phase === 'announce' && <HeidDialog pages={heidPages} onClose={finishAnnounce} closeLabel="Zum Runenstein" />}
    {phase === 'tutorial' && topic && <HeidDialog pages={topic.pages} onClose={finishTutorial} closeLabel="Verstanden" />}
    {heidTalk && phase === 'idle' && <AskHeid text={heid.text} onAsk={(chosen) => { setHeidTalk(false); setAsked(chosen); }} onClose={() => setHeidTalk(false)}
      onPause={() => { setHeidTalk(false); setPauseOpen(true); }} paused={Boolean(state.pause)} />}
    {asked && <HeidDialog pages={asked.pages} onClose={() => setAsked(null)} closeLabel="Danke, Heid" />}
    {rune && phase === 'idle' && <RuneSheet trial={trial} lastTrial={state.last_trial} stage={state.stage} heid={heid} onClose={() => setRune(false)} />}
    {beastOpen && state.beast && <BeastSheet beast={state.beast} onClose={() => setBeastOpen(false)} onPause={() => { setBeastOpen(false); setPauseOpen(true); }} />}
    {pauseOpen && <PauseSheet since={state.pause?.since ?? null} busy={busy} error={actionError} onClose={() => setPauseOpen(false)}
      onPause={(on) => void run(async () => { await actions?.pause?.(on); setPauseOpen(false); })} />}
    {walhallOpen && state.city.year && <WalhallSheet year={state.city.year} city={state.city} busy={busy} error={actionError} onClose={() => setWalhallOpen(false)}
      onBuild={() => void run(async () => { await actions?.buildWalhall?.(); })} />}
    {chronicle && <Chronicle lines={state.chronicle} today={state.today} onMore={loadMore} onClose={() => setChronicle(false)} />}
  </div>;
}

function InfoCard({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return <div className="absolute inset-x-3 bottom-3 z-[32] mx-auto max-w-md rounded-[22px] px-5 py-4 forge-pop-up"
    style={{ background: NIGHT.panel, border: `1px solid ${NIGHT.line}`, boxShadow: '0 18px 50px rgba(0,0,0,0.65)', backdropFilter: 'blur(14px)' }}>
    <button type="button" onClick={onClose} aria-label="Schließen" className="tap absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full hit" style={{ color: NIGHT.dim }}>
      <X size={17} />
    </button>
    {children}
  </div>;
}

function ForgeInfo({ state }: { state: RagnarokState }) {
  const { stage } = state;
  return <>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Schmiede · Stufe {stage.stage} von 24</p>
    <h3 className="forge-display mt-1 pr-8 text-[26px] leading-[1.05]">{stage.name}</h3>
    <p className="mt-2 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      {stage.max ? 'Die höchste Stufe. Mehr gibt es nicht zu bauen.' : <>
        <span className="forge-number" style={{ color: NIGHT.text }}>{fmt(stage.xp)} XP</span> gesammelt.
        {' '}{stage.waiting ? `Die Glut reicht für ${stage.next_name}: Die Prüfung wartet am Runenstein.` : `${stage.next_name} bei ${fmt(stage.next ?? 0)} XP, danach eine ${stage.next_title ? 'Titelprüfung' : 'Prüfung'}.`}
      </>}
    </p>
    <p className="mt-2 text-[12.5px]" style={{ color: NIGHT.faint }}>Gegründet am {shortDate(state.started_on)}.</p>
  </>;
}

/** "Frag Heid": her current words, then everything she can explain. */
function AskHeid({ text, onAsk, onClose, onPause, paused }: { text: string; onAsk: (topic: HeidTopic) => void; onClose: () => void; onPause: () => void; paused: boolean }) {
  return <NightSheet label="Frag Heid" onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Heid, die Seherin</p>
    <h2 className="forge-display mt-1 text-[28px] leading-[1.05]">Frag mich</h2>
  </>}>
    <p className="mt-2 text-[14.5px] italic leading-relaxed" style={{ color: NIGHT.dim }}>„{text}“</p>
    <ul className="mt-4 divide-y" style={{ borderColor: NIGHT.line }}>
      {HEID_TOPICS.map((item) => <li key={item.key} style={{ borderColor: NIGHT.line }}>
        <button type="button" onClick={() => onAsk(item)} className="tap flex w-full items-center justify-between gap-3 py-3 text-left text-[15px]">
          <span>{item.title}</span><span aria-hidden="true" style={{ color: NIGHT.faint }}>›</span>
        </button>
      </li>)}
      <li style={{ borderColor: NIGHT.line }}>
        <button type="button" onClick={onPause} className="tap flex w-full items-center justify-between gap-3 py-3 text-left text-[15px]" style={{ color: NIGHT.moon }}>
          <span>{paused ? 'Pause beenden' : 'Krank oder im Urlaub? Pause'}</span><span aria-hidden="true" style={{ color: NIGHT.faint }}>›</span>
        </button>
      </li>
    </ul>
  </NightSheet>;
}
