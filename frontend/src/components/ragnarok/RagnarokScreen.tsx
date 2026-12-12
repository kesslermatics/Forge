import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import Ceremony from './Ceremony';
import Chronicle from './Chronicle';
import City from './City';
import HeidDialog from './HeidDialog';
import type { HeidPage } from './HeidDialog';
import Hud from './Hud';
import RuneSheet from './RuneSheet';
import XpFlight from './XpFlight';
import type { HeidPose, RagnarokDistrict, RagnarokHeid, RagnarokLine, RagnarokState, RagnarokStone } from './types';
import { NIGHT, fmt, shortDate } from './theme';

type Phase = 'welcome' | 'flight' | 'ceremony' | 'announce' | 'idle';
const ORDER: Phase[] = ['welcome', 'flight', 'ceremony', 'announce', 'idle'];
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
  { pose: 'prophezeit', text: 'Ringsum liegen die Viertel deiner Muskeln. Jede Übung, die du oft genug trainierst, legt dort einen Grundstein. Eines Tages stehen dort Gyms.' },
];

type Selection = { kind: 'stone'; stone: RagnarokStone; district: RagnarokDistrict } | { kind: 'schmiede' } | null;

/** The whole city screen from one state; RagnarokPage feeds it from the API, the preview with invented data. */
export default function RagnarokScreen({ state, bottom = 'var(--forge-nav-h, 64px)', onSeen, loadHeid, loadMore }: {
  state: RagnarokState;
  bottom?: string;
  onSeen?: (body: { booking_id?: number; stage?: number; welcomed?: boolean }) => void;
  loadHeid?: (trialId: number) => Promise<{ text: string; pose: HeidPose }>;
  loadMore?: (beforeId: number) => Promise<RagnarokLine[]>;
}) {
  const trial = state.trial;
  const needs = useCallback((phase: Phase) => {
    if (phase === 'welcome') return state.welcome;
    if (phase === 'flight') return state.arrived.groups.length > 0;
    if (phase === 'ceremony') return Boolean(state.ceremony);
    if (phase === 'announce') return Boolean(trial && !trial.pending_start && !announced().includes(trial.id));
    return true;
  }, [state, trial]);
  const firstPhase = ORDER.find(needs) ?? 'idle';
  const [phase, setPhase] = useState<Phase>(firstPhase);
  const [shownXp, setShownXp] = useState(state.arrived.groups.length ? state.arrived.xp_before : state.stage.xp);
  const [heid, setHeid] = useState<RagnarokHeid>(state.heid);
  const [rune, setRune] = useState(false);
  const [chronicle, setChronicle] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [heidTalk, setHeidTalk] = useState(false);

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
  const finishFlight = () => { setShownXp(state.stage.xp); onSeen?.({ booking_id: state.arrived.last_id }); advance('flight'); };
  const finishCeremony = () => { if (state.ceremony) onSeen?.({ stage: state.ceremony.to }); advance('ceremony'); };
  const finishAnnounce = () => { if (trial) markAnnounced(trial.id); setPhase('idle'); setRune(true); };

  const runeAlert = Boolean((trial && !trial.pending_start && !trial.progress?.done) || state.stage.waiting);
  const heidPages: HeidPage[] = [{ pose: heid.pose, text: heid.text, pending: heid.pending }];

  return <div className="fixed inset-x-0 top-0 overflow-hidden" style={{ bottom, background: NIGHT.deep, color: NIGHT.text }}>
    <City stageImage={state.stage.image} stageName={state.stage.name} districts={state.districts}
      selectedStone={selection?.kind === 'stone' ? selection.stone.id : null} trialOpen={Boolean(trial && !trial.pending_start)} runeAlert={runeAlert}
      heidPose={heid.pose} onStone={(stone, district) => setSelection({ kind: 'stone', stone, district })}
      onRunestone={() => setRune(true)} onHeid={() => setHeidTalk(true)} onSchmiede={() => setSelection({ kind: 'schmiede' })} />
    <Hud stage={state.stage} shownXp={shownXp} weekXp={state.week_xp} onChronicle={() => setChronicle(true)} onRunestone={() => setRune(true)}
      trialWaiting={Boolean(trial)} />
    {phase === 'flight' && <XpFlight arrived={state.arrived} onStep={(xp) => setShownXp((value) => value + xp)} onDone={finishFlight} />}

    {selection && <InfoCard onClose={() => setSelection(null)}>
      {selection.kind === 'stone' ? <StoneInfo stone={selection.stone} district={selection.district} /> : <ForgeInfo state={state} />}
    </InfoCard>}

    {phase === 'welcome' && <HeidDialog pages={[{ pose: 'gruesst', text: state.heid.text }, ...WELCOME_TOUR]} onClose={finishWelcome} closeLabel="Los geht's" />}
    {phase === 'ceremony' && state.ceremony && <Ceremony ceremony={state.ceremony} onDone={finishCeremony} />}
    {phase === 'announce' && <HeidDialog pages={heidPages} onClose={finishAnnounce} closeLabel="Zum Runenstein" />}
    {heidTalk && phase === 'idle' && <HeidDialog pages={heidPages} onClose={() => setHeidTalk(false)} closeLabel="Schließen" />}
    {rune && phase === 'idle' && <RuneSheet trial={trial} lastTrial={state.last_trial} stage={state.stage} heid={heid} onClose={() => setRune(false)} />}
    {chronicle && <Chronicle lines={state.chronicle} today={state.today} onMore={loadMore} onClose={() => setChronicle(false)} />}
  </div>;
}

function InfoCard({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return <div className="absolute inset-x-3 bottom-3 z-[32] mx-auto max-w-md rounded-[22px] px-5 py-4 forge-pop-up"
    style={{ background: NIGHT.panel, border: `1px solid ${NIGHT.line}`, boxShadow: '0 18px 50px rgba(0,0,0,0.65)', backdropFilter: 'blur(14px)' }}>
    <button type="button" onClick={onClose} aria-label="Schließen" className="tap absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full" style={{ color: NIGHT.dim }}>
      <X size={17} />
    </button>
    {children}
  </div>;
}

function StoneInfo({ stone, district }: { stone: RagnarokStone; district: RagnarokDistrict }) {
  return <>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Grundstein · {district.name}</p>
    <h3 className="forge-display mt-1 pr-8 text-[26px] leading-[1.05]">{stone.name}</h3>
    {stone.machine && <p className="text-[13px]" style={{ color: NIGHT.dim }}>{stone.machine}{stone.machines > 1 ? `, dein häufigstes von ${stone.machines} Geräten` : ''}</p>}
    <p className="mt-2.5 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      <span className="forge-number" style={{ color: NIGHT.text }}>{stone.sessions}</span> Einheiten, zuletzt am {shortDate(stone.last)}
      {stone.best && <> Bestwert <span className="forge-number" style={{ color: NIGHT.text }}>{stone.best}</span>
        {stone.e1rm ? <>, geschätztes Maximum <span className="forge-number" style={{ color: NIGHT.text }}>{fmt(stone.e1rm, 1)} kg</span></> : null}.</>}
    </p>
    <p className="mt-2 text-[12.5px]" style={{ color: NIGHT.faint }}>Auf diesem Stein wird bald ein Gym gegründet.</p>
  </>;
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
