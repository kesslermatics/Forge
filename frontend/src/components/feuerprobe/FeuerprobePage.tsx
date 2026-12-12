import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, Coins, Copy, Crown, Dumbbell, Flame, Gavel, Info, Loader2, Scale, Share2, Swords, UtensilsCrossed, X,
} from 'lucide-react';
import {
  createFeuerprobeInvite, endFeuerprobeDuel, getFeuerprobe, markFeuerprobeZunderSeen, revokeFeuerprobeInvite,
  sendFeuerprobeZunder, setFeuerprobeOpenCards, startFeuerprobe,
} from '../../api/api';
import type { FpCourt, FpDuel, FpLane, FpLanes, FpLine, FpMonthSummary, FpMuscleWeekRow, FpOrder, FpOrders, FpState } from '../../api/api';
import { partsText } from '../forge/muscles';
import VolumeCurve from '../forge/VolumeCurve';
import { useGoBack } from '../navigation';
import ConfirmDialog from '../ConfirmDialog';
import ForgeSheet from '../ForgeSheet';
import { FORGE_BUTTON } from '../forgeSession/shared';
import Arena from './Arena';
import LineSheet from './LineSheet';
import CourtSheet from './CourtSheet';
import StakeCard from './StakeCard';
import MonthSheet from './MonthSheet';
import InfoSheet from './info/InfoSheet';
import { CHAPTER_FOR_RULE } from './info/chapters';
import { fpHaptic, loadBanner } from './live';
import { DIM, FAINT, GOLD, LINE, ME, ME_HOT, RIVAL, RIVAL_HOT, SEAM, TEXT, de, longDay, shortDay, signed } from './theme';

const CHRONICLE_SEEN = 'feuerprobe-chronicle-seen';
const readNr = () => { try { return Number(localStorage.getItem(CHRONICLE_SEEN) ?? 0) || 0; } catch { return 0; } };
const message = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);
const daysUntil = (iso: string, today: string) => Math.round((Date.parse(`${iso}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86_400_000);

/**
 * The Feuerprobe. The top of the page is the arena: both fires pressing against each other with the
 * white-hot seam between. Below it, calm: this week's Aufträge, the Bahnen as small tugs of war, the
 * Gericht, the fight log down the middle seam and the Pakt at the end.
 */
export default function FeuerprobePage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/dashboard');
  const [state, setState] = useState<FpState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ chapter: string | null; line: FpLine | null } | null>(null);
  const [line, setLine] = useState<FpLine | null>(null);
  const [courtId, setCourtId] = useState<string | null>(null);
  const [monthId, setMonthId] = useState<string | null>(null);
  const [zunderOpen, setZunderOpen] = useState(false);
  const [throwKey, setThrowKey] = useState(0);
  const [seenNr] = useState(readNr);
  const felt = useRef(false);
  const [params, setParams] = useSearchParams();
  const wantsZunder = params.get('zunder') === '1';

  // From the quick menu ("Zunder geben"): the throw opens as soon as the duel is loaded.
  const askZunder = useRef(wantsZunder);
  const apply = useCallback((next: FpState) => { setState(next); loadBanner().catch(() => undefined); }, []);
  const load = useCallback(() => getFeuerprobe().then((next) => {
    setState(next);
    if (askZunder.current) {
      askZunder.current = false;
      if (next.duel?.running && next.duel.zunder.options.length && !next.duel.zunder.sent_today) setZunderOpen(true);
    }
  }).catch((caught: unknown) => setError(message(caught, 'Feuerprobe konnte nicht geladen werden.'))), []);
  useEffect(() => { void load(); }, [load]);

  // New own Aufträge or Bahn takes since the last visit get their haptic once; then remember what was seen.
  useEffect(() => {
    const lines = state?.chronicle;
    if (!lines?.length) return;
    const fresh = lines.filter((item) => item.nr > seenNr && item.own && item.funken > 0);
    if (!felt.current && seenNr > 0) {
      const at = window.setTimeout(() => {
        if (fresh.some((item) => item.rule === 'R-AUFTRAG')) fpHaptic.order();
        else if (fresh.some((item) => item.rule === 'R-BAHN')) fpHaptic.lane();
      }, 1700);
      felt.current = true;
      try { localStorage.setItem(CHRONICLE_SEEN, String(Math.max(seenNr, ...lines.map((item) => item.nr)))); } catch { /* private mode */ }
      return () => window.clearTimeout(at);
    }
    felt.current = true;
    try { localStorage.setItem(CHRONICLE_SEEN, String(Math.max(seenNr, ...lines.map((item) => item.nr)))); } catch { /* private mode */ }
  }, [state, seenNr]);

  useEffect(() => { if (wantsZunder && state) setParams({}, { replace: true }); }, [wantsZunder, state, setParams]);

  const explain = (chapter: string) => setInfo({ chapter, line: null });
  const court = state?.duel?.courts?.find((item) => item.id === courtId) ?? null;
  const bilanz = state?.duel?.months?.find((item) => item.id === monthId) ?? null;
  const latest = state?.duel?.months?.[0];

  if (!state && !error) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: ME }} /></div>;
  if (!state) return <p role="alert" className="mt-6 rounded-2xl px-4 py-3 text-[13px]" style={{ color: '#fca5a5', background: 'rgba(239,68,68,0.08)' }}>{error}</p>;

  const duel = state.duel;
  const header = <header className="flex items-center gap-2">
    <GlassButton label="Zurück" onClick={goBack}><ArrowLeft size={19} /></GlassButton>
    <h1 className="forge-display min-w-0 flex-1 truncate text-[24px]" style={{ color: TEXT, textShadow: '0 2px 12px rgba(0,0,0,0.5)' }}>Feuerprobe</h1>
    <GlassButton label="So wird gerechnet" onClick={() => setInfo({ chapter: null, line: null })}><Info size={18} /></GlassButton>
    {state.member && <GlassButton label="Zunftbuch" onClick={() => navigate('/feuerprobe/zunftbuch')}><BookOpen size={18} /></GlassButton>}
  </header>;

  const thrown = async (text: string) => {
    try {
      apply(await sendFeuerprobeZunder(text));
      setZunderOpen(false);
      fpHaptic.throw();
      setThrowKey((key) => key + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) { setError(message(caught, 'Zunder ging nicht raus.')); setZunderOpen(false); }
  };

  return <div className="space-y-7 pb-8">
    {duel?.running ? <Arena me={state.me} rival={duel.rival} share={duel.share} leader={duel.leader} header={header} throwKey={throwKey}
      center={<ArenaCenter state={state} duel={duel} onThrow={() => { fpHaptic.tap(); setZunderOpen(true); }} />}
      footer={<ArenaFooter state={state} duel={duel} onExplain={explain} />} />
      : duel ? <Arena me={state.me} rival={duel.rival} share={0.5} leader={null} header={header} clash={false}
        center={<p className="mx-auto max-w-[260px] text-center text-[14px] leading-relaxed" style={{ color: TEXT, textShadow: '0 2px 10px rgba(0,0,0,0.6)' }}>
          Angenommen. Gezählt wird ab dem Abstich am <span style={{ color: SEAM }}>{longDay(duel.started_on)}</span>. Bis dahin: tracken, wiegen, schmieden.
        </p>} />
        : <Arena me={state.me} rival={null} share={1} leader={null} header={header} clash={false}
          center={<LobbyCenter state={state} onState={apply} onError={setError} />} />}

    {error && <p role="alert" className="rounded-2xl px-4 py-3 text-[13px]" style={{ color: '#fca5a5', background: 'rgba(239,68,68,0.08)' }}>{error}</p>}

    {duel?.month && <StakeCard month={duel.month} rival={duel.rival.name} onState={apply} />}
    {duel && latest && !latest.seen && <BilanzReady summary={latest} onOpen={() => setMonthId(latest.id)} />}
    {!duel && <Gauntlet state={state} onState={apply} onError={setError} />}

    {duel?.running && <>
      {duel.history.length > 1 && <FrontHistory history={duel.history} onExplain={() => explain('glutfront')} />}
      <Court duel={duel} today={state.today} onOpen={setCourtId} onExplain={explain} />
      <Week mine={state.orders} theirs={duel.rival_orders} rival={duel.rival.name} onExplain={explain} />
      {state.muscle_week && <MuscleWeek mine={state.muscle_week.mine} theirs={state.muscle_week.theirs} rival={duel.rival.name} onExplain={explain} />}
      {duel.lanes && <Lanes lanes={duel.lanes} rival={duel.rival.name} onExplain={explain} />}
    </>}
    {state.member && !!state.chronicle?.length && <FightLog lines={state.chronicle} rival={duel?.rival.name ?? 'Gegner'} seenNr={seenNr} onOpen={setLine} onAll={() => navigate('/feuerprobe/zunftbuch')} onExplain={explain} />}
    {duel && <Pakt duel={duel} onState={apply} onError={setError} onMonth={setMonthId} onExplain={explain} />}

    {zunderOpen && duel && <ZunderSheet duel={duel} onThrow={thrown} onClose={() => setZunderOpen(false)} />}
    {line && <LineSheet line={line} onClose={() => setLine(null)} onExplain={(item) => { setLine(null); setInfo({ chapter: CHAPTER_FOR_RULE[item.rule] ?? null, line: item }); }} />}
    {bilanz && duel && <MonthSheet summary={bilanz} rival={duel.rival.name} onClose={() => { setMonthId(null); void load(); loadBanner().catch(() => undefined); }} />}
    {court && <CourtSheet court={court} onClose={() => { setCourtId(null); void load(); loadBanner().catch(() => undefined); }} onState={apply} />}
    {info && <InfoSheet state={state} chapter={info.chapter} line={info.line} onClose={() => setInfo(null)} />}
  </div>;
}

function GlassButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-label={label} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
    style={{ color: TEXT, background: 'rgba(10,8,6,0.35)', border: '1px solid rgba(255,247,235,0.12)', backdropFilter: 'blur(10px)' }}>{children}</button>;
}

/** A heading with its chapter of "So wird gerechnet". */
function Heading({ title, chapter, onExplain, right }: { title: string; chapter?: string; onExplain?: (chapter: string) => void; right?: ReactNode }) {
  return <div className="mb-2.5 flex items-center gap-2 px-1">
    <h2 className="forge-display min-w-0 flex-1 truncate text-[22px]" style={{ color: TEXT }}>{title}</h2>
    {right}
    {chapter && onExplain && <button type="button" onClick={() => onExplain(chapter)} aria-label={`${title} erklärt`} className="tap -mr-1.5 flex h-9 w-9 items-center justify-center rounded-full" style={{ color: FAINT }}><Info size={16} /></button>}
  </div>;
}

/* ── Inside the arena ─────────────────────────────────────────────────────── */

function ArenaCenter({ state, duel, onThrow }: { state: FpState; duel: FpDuel; onThrow: () => void }) {
  const received = duel.zunder.received;
  const marked = useRef(false);
  useEffect(() => {
    if (!received || received.seen || marked.current) return;
    marked.current = true;
    markFeuerprobeZunderSeen().catch(() => undefined);
  }, [received]);
  const canThrow = duel.zunder.options.length > 0 && !duel.zunder.sent_today;
  return <div className="flex items-end justify-between gap-3">
    <div className="min-w-0 flex-1">
      {canThrow ? <button type="button" onClick={onThrow} className="tap flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold"
        style={{ color: '#1d0f03', background: `linear-gradient(135deg, ${ME}, ${ME_HOT})`, boxShadow: `0 6px 20px -6px ${ME}` }}>
        <Flame size={15} />Zunder werfen
      </button> : duel.zunder.sent_today && <p className="text-[12px]" style={{ color: 'rgba(255,226,180,0.7)' }}>Dein Zunder für heute ist geflogen.</p>}
      {state.me.standing && state.me.standing.glimmend > 0 && <p className="mt-2 text-[12px]" style={{ color: 'rgba(255,226,180,0.75)' }}><span className="forge-number fp-glimmer">{de(state.me.standing.glimmend, 1)}</span> Funken glimmen noch</p>}
    </div>
    {received && <figure className={`max-w-[62%] rounded-2xl rounded-br-md px-3.5 py-2.5 ${received.seen ? '' : 'fp-badge'}`}
      style={{ background: 'rgba(14,24,44,0.72)', border: `1px solid ${RIVAL}66`, backdropFilter: 'blur(8px)', rotate: received.seen ? '0deg' : undefined }}>
      <blockquote className="text-[13.5px] leading-snug" style={{ color: TEXT }}>„{received.message}“</blockquote>
      <figcaption className="mt-1 text-right text-[11px]" style={{ color: RIVAL_HOT }}>{duel.rival.name} · {shortDay(received.day)}</figcaption>
    </figure>}
  </div>;
}

function ArenaFooter({ state, duel, onExplain }: { state: FpState; duel: FpDuel; onExplain: (c: string) => void }) {
  const me = state.me.standing;
  return <div className="mt-5 grid grid-cols-3 gap-2 text-center">
    <Stat label="heute" value={me ? signed(me.today, 1) : '–'} color={me && me.today > 0 ? ME_HOT : TEXT} onClick={() => onExplain('temperatur')} />
    <Stat label="Führungstage" value={<><span style={{ color: ME_HOT }}>{duel.lead_days.me}</span><span style={{ color: FAINT }}> : </span><span style={{ color: RIVAL_HOT }}>{duel.lead_days.rival}</span></>} onClick={() => onExplain('fuehrungstage')} />
    <Stat label={me?.rank.next_name ? `bis ${me.rank.next_name}` : 'Rang'} value={me?.rank.to_next != null ? de(me.rank.to_next) : (me?.rank.name ?? '–')} onClick={() => onExplain('rang')} />
  </div>;
}

function Stat({ label, value, color = TEXT, onClick }: { label: string; value: ReactNode; color?: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="tap rounded-2xl px-2 py-2.5" style={{ background: 'rgba(10,8,6,0.38)', border: '1px solid rgba(255,247,235,0.08)', backdropFilter: 'blur(8px)' }}>
    <span className="forge-number block text-[19px] leading-tight" style={{ color }}>{value}</span>
    <span className="mt-0.5 block text-[11px]" style={{ color: DIM }}>{label}</span>
  </button>;
}

/* ── Without a running duel ───────────────────────────────────────────────── */

function LobbyCenter({ state, onState, onError }: { state: FpState; onState: (s: FpState) => void; onError: (e: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true); onError(null);
    try { onState(await startFeuerprobe()); fpHaptic.clash(); } catch (caught) { onError(message(caught, 'Start ging nicht.')); } finally { setBusy(false); }
  };
  return <div className="max-w-[300px]">
    <h2 className="forge-display text-[34px] leading-[1.05]" style={{ color: TEXT, textShadow: '0 2px 16px rgba(0,0,0,0.5)' }}>Wer brennt heißer?</h2>
    <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: 'rgba(242,236,226,0.8)' }}>
      Training, Essen und Waage bringen Funken, gemessen an deinen eigenen Zielen. Zu zweit drücken zwei Feuer gegeneinander.
    </p>
    {!state.member ? <>
      <button type="button" disabled={busy} onClick={() => void start()} className="tap mt-4 flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[14.5px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>
        {busy ? <Loader2 size={17} className="animate-spin" /> : <Flame size={17} />} Feuer entfachen
      </button>
      <p className="mt-2 text-[11.5px]" style={{ color: FAINT }}>Zählt ab dem Abstich am {longDay(state.first_scoring_day)}.</p>
    </> : state.me.started_on && state.me.started_on > state.today
      ? <p className="mt-3 text-[12.5px]" style={{ color: DIM }}>Deine ersten Funken zählen ab dem {longDay(state.me.started_on)}.</p> : null}
  </div>;
}

function Gauntlet({ state, onState, onError }: { state: FpState; onState: (s: FpState) => void; onError: (e: string | null) => void }) {
  const [stake, setStake] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const invite = state.invite;
  const link = invite ? `${window.location.origin}/feuerprobe/einladung/${invite.token}` : '';

  const reload = async () => onState(await getFeuerprobe());
  const create = async () => {
    setBusy(true); onError(null);
    try { await createFeuerprobeInvite(stake.trim() || null); await reload(); fpHaptic.gauntlet(); } catch (caught) { onError(message(caught, 'Fehdehandschuh ging nicht raus.')); } finally { setBusy(false); }
  };
  const revoke = async () => {
    setBusy(true); onError(null);
    try { await revokeFeuerprobeInvite(); await reload(); setRevoking(false); } catch (caught) { onError(message(caught, 'Zurückziehen ging nicht.')); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); fpHaptic.tap(); window.setTimeout(() => setCopied(false), 1800); } catch { onError('Kopieren ging nicht. Link bitte von Hand markieren.'); }
  };
  const share = async () => {
    const text = `${state.me.name} wirft dir den Fehdehandschuh hin.${invite?.stake ? ` Einsatz: ${invite.stake}` : ''}`;
    try { if (navigator.share) { await navigator.share({ title: 'Feuerprobe', text, url: link }); return; } } catch { return; /* cancelled */ }
    await copy();
  };

  return <section>
    <Heading title="Fehdehandschuh" />
    {invite ? <div className="fp-row-in relative overflow-hidden rounded-3xl p-4" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.16), rgba(111,159,232,0.1))', border: '1px solid rgba(255,154,60,0.3)' }}>
      <Swords size={56} aria-hidden="true" className="pointer-events-none absolute -right-2 -top-2 opacity-15" style={{ color: ME_HOT }} />
      <p className="text-[14px] font-semibold" style={{ color: TEXT }}>Liegt aus bis {longDay(invite.expires_at.slice(0, 10))}</p>
      <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Wer den Link öffnet und annimmt, steht dir gegenüber.{invite.stake ? <> Einsatz: <span style={{ color: GOLD }}>{invite.stake}</span></> : null}</p>
      <div className="mt-3.5 flex gap-2">
        <button type="button" onClick={() => void share()} className="tap flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-bold" style={FORGE_BUTTON}><Share2 size={16} /> Hinwerfen</button>
        <button type="button" onClick={() => void copy()} aria-label="Link kopieren" className="tap flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: ME_HOT, background: 'rgba(10,8,6,0.35)' }}>{copied ? <Check size={17} /> : <Copy size={17} />}</button>
        <button type="button" onClick={() => setRevoking(true)} aria-label="Zurückziehen" className="tap flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: DIM, background: 'rgba(10,8,6,0.35)' }}><X size={17} /></button>
      </div>
    </div> : <div className="space-y-3 px-1">
      <p className="text-[13.5px] leading-relaxed" style={{ color: DIM }}>Fordere jemanden heraus. Das Duell beginnt mit dem Abstich nach der Annahme. Den Einsatz legt ihr jeden Monat neu fest, wer im Monat mehr Funken sammelt, gewinnt ihn.</p>
      <label className="block">
        <span className="text-[12px] font-semibold" style={{ color: FAINT }}>Einsatz für den ersten Monat (optional)</span>
        <input value={stake} maxLength={300} onChange={(event) => setStake(event.target.value)} placeholder="z. B. Verlierer zahlt das Steak"
          className="mt-1.5 h-12 w-full rounded-2xl px-3.5 text-[15px] outline-none" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}` }} />
      </label>
      <button type="button" disabled={busy} onClick={() => void create()} className="tap flex h-13 w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>
        {busy ? <Loader2 size={17} className="animate-spin" /> : <Swords size={17} />} Fehdehandschuh werfen
      </button>
    </div>}
    <ConfirmDialog open={revoking} busy={busy} destructive title="Zurückziehen?" description="Der Link wird ungültig. Du kannst jederzeit einen neuen werfen."
      confirmLabel="Zurückziehen" onCancel={() => setRevoking(false)} onConfirm={() => void revoke()} />
  </section>;
}

/* ── Below the arena ─────────────────────────────────────────────────────── */

/** Your share over the duel, one point per settled day: ember above the middle, steel below. */
function FrontHistory({ history, onExplain }: { history: { day: string; share: number }[]; onExplain: () => void }) {
  const width = 320; const height = 64; const mid = height / 2;
  const points = history.map((item, i) => [i / Math.max(1, history.length - 1) * width, mid - (item.share - 0.5) * height * 1.6] as const);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${Math.max(2, Math.min(height - 2, y)).toFixed(1)}`).join(' ');
  const area = `${line} L${width},${mid} L0,${mid} Z`;
  return <button type="button" onClick={onExplain} className="tap -mt-3 block w-full text-left" aria-label="Verlauf der Glutfront erklärt">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-16 w-full" role="img" aria-label="Verlauf der Glutfront">
      <defs>
        <clipPath id="fp-up"><rect x="0" y="0" width={width} height={mid} /></clipPath>
        <clipPath id="fp-down"><rect x="0" y={mid} width={width} height={mid} /></clipPath>
      </defs>
      <path d={area} fill={`${ME}40`} clipPath="url(#fp-up)" />
      <path d={area} fill={`${RIVAL}40`} clipPath="url(#fp-down)" />
      <line x1="0" x2={width} y1={mid} y2={mid} stroke="rgba(255,246,220,0.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <path d={line} fill="none" stroke={ME_HOT} strokeWidth="2" clipPath="url(#fp-up)" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={line} fill="none" stroke={RIVAL_HOT} strokeWidth="2" clipPath="url(#fp-down)" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    <span className="mt-1 flex justify-between px-0.5 text-[11px]" style={{ color: FAINT }}><span>{shortDay(history[0].day)}</span><span>Verlauf der Front</span><span>{shortDay(history[history.length - 1].day)}</span></span>
  </button>;
}

/** The Gericht in one line: a verdict waiting glows; otherwise when the next one falls. */
function Court({ duel, today, onOpen, onExplain }: { duel: FpDuel; today: string; onOpen: (id: string) => void; onExplain: (c: string) => void }) {
  const [older, setOlder] = useState(false);
  const list = [...(duel.courts ?? [])].sort((a, b) => b.verdict_on.localeCompare(a.verdict_on));
  const ready = list.find((court) => court.status === 'geurteilt' && !court.seen);
  const past = list.filter((court) => court !== ready && court.status === 'geurteilt');
  const next = duel.next_court;
  const nextIn = next ? daysUntil(next.zwischen, today) : null;
  return <section>
    <Heading title="Gericht" chapter="gerichte" onExplain={onExplain} />
    {ready && <button type="button" onClick={() => { fpHaptic.tap(); onOpen(ready.id); }} className="tap fp-pulse-glow mb-2 flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
      style={{ background: 'linear-gradient(120deg, rgba(255,122,26,0.18), rgba(255,247,235,0.03))' }}>
      <Gavel size={20} style={{ color: ME_HOT }} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold" style={{ color: TEXT }}>Urteil liegt bereit</span>
        <span className="block text-[12px]" style={{ color: DIM }}>{ready.title} · {shortDay(ready.period_start)}–{shortDay(ready.period_end)}</span>
      </span>
      <ChevronRight size={18} style={{ color: ME_HOT }} />
    </button>}
    {next && <div className="flex items-baseline justify-between gap-3 rounded-2xl px-4 py-3" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
      <span className="text-[13.5px]" style={{ color: TEXT }}>Nächstes Zwischengericht</span>
      <span className="text-[13px]" style={{ color: DIM }}>{nextIn !== null && nextIn > 0 ? <>in <span className="forge-number" style={{ color: ME_HOT }}>{nextIn}</span> {nextIn === 1 ? 'Tag' : 'Tagen'}</> : 'heute'}</span>
    </div>}
    {next && <p className="mt-1.5 px-1 text-[11.5px]" style={{ color: FAINT }}>Monatsgericht am {longDay(next.monat)}</p>}
    {past.length > 0 && <>
      <button type="button" onClick={() => setOlder(!older)} aria-expanded={older} className="tap mt-2 flex items-center gap-1 px-1 text-[12.5px]" style={{ color: DIM }}>
        Frühere Urteile · {past.length}<ChevronDown size={14} style={{ transform: older ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {older && <div className="forge-expand mt-1.5 overflow-hidden rounded-2xl" style={{ border: `1px solid ${LINE}` }}>
        {past.slice(0, 6).map((item, i) => <CourtRow key={item.id} court={item} first={i === 0} onOpen={onOpen} />)}
      </div>}
    </>}
  </section>;
}

function CourtRow({ court, first, onOpen }: { court: FpCourt; first: boolean; onOpen: (id: string) => void }) {
  return <button type="button" onClick={() => onOpen(court.id)} className="tap flex w-full items-center gap-3 px-4 py-3 text-left" style={{ borderTop: first ? 'none' : `1px solid ${LINE}` }}>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[13.5px]" style={{ color: TEXT }}>{court.title}</span>
      <span className="block text-[11.5px]" style={{ color: FAINT }}>{shortDay(court.period_start)}–{shortDay(court.period_end)}</span>
    </span>
    {court.mine && court.theirs && <span className="forge-number shrink-0 text-[14px]"><span style={{ color: ME_HOT }}>{de(court.mine.total)}</span><span style={{ color: FAINT }}> : </span><span style={{ color: RIVAL_HOT }}>{de(court.theirs.total)}</span></span>}
  </button>;
}

const AREA_ICON: Record<FpOrder['area'], ReactNode> = { training: <Dumbbell size={16} />, ernaehrung: <UtensilsCrossed size={16} />, waage: <Scale size={16} /> };
const progressOf = (order: FpOrder) => {
  if (order.done) return 1;
  const match = order.progress?.match(/(\d+[.,]?\d*)\s*von\s*(\d+[.,]?\d*)/);
  if (!match) return null;
  const [done, total] = [Number(match[1].replace(',', '.')), Number(match[2].replace(',', '.'))];
  return total > 0 ? Math.min(1, done / total) : null;
};

/**
 * This week's sets per muscle group on the curve: steep where the next set still brings a lot, flat
 * where it hardly adds anything. With open cards the rival's sets stand beside. Below, where the next
 * set is worth the most.
 */
function MuscleWeek({ mine, theirs, rival, onExplain }: { mine: FpMuscleWeekRow[]; theirs: FpMuscleWeekRow[] | null; rival: string; onExplain: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const total = mine.reduce((sum, row) => sum + row.funken, 0);
  const best = [...mine].sort((a, b) => b.next_funken - a.next_funken).slice(0, 2);
  const theirsBy = new Map((theirs ?? []).map((row) => [row.group, row]));
  return <section>
    <Heading title="Sätze der Woche" chapter="saetze" onExplain={onExplain}
      right={<span className="text-[13px] font-semibold tabular-nums" style={{ color: ME_HOT }}>{de(total, 0)} Funken</span>} />
    <div className="rounded-2xl px-3.5 py-3" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
      <p className="text-[12.5px] leading-snug" style={{ color: DIM }}>
        Der nächste Satz bringt am meisten bei {best.map((row) => `${row.muscle} (+${de(row.next_funken, 1)})`).join(' und ')}.
      </p>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap mt-1.5 flex items-center gap-1 text-[12px] font-medium" style={{ color: ME }}>
        {open ? 'Weniger' : 'Alle Muskelgruppen'}<ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {open && <ul className="forge-expand mt-2 flex flex-col gap-2">
        {theirs && <li className="grid items-center gap-x-2.5 text-[10.5px]" style={{ gridTemplateColumns: '88px 1fr 34px 34px', color: FAINT }}>
          <span /><span /><span className="text-right">du</span><span className="truncate text-right" style={{ color: RIVAL_HOT }}>{rival}</span>
        </li>}
        {mine.map((row) => {
          const other = theirsBy.get(row.group);
          return <li key={row.group} className="grid items-center gap-x-2.5" style={{ gridTemplateColumns: theirs ? '88px 1fr 34px 34px' : '88px 1fr 34px' }}
            aria-label={`${row.muscle}: ${de(row.sets, 1)} Sätze, ${de(row.funken, 1)} Funken, nächster Satz plus ${de(row.next_funken, 1)}${other ? `; ${rival} ${de(other.sets, 1)} Sätze` : ''}`}>
            <span className="truncate text-[12.5px]" style={{ color: row.sets ? TEXT : DIM }}>{row.muscle}</span>
            <VolumeCurve sets={row.sets} width={140} height={24} animate={false} />
            <span className="text-right text-[12px] font-semibold tabular-nums" style={{ color: row.sets ? ME_HOT : FAINT }}>{de(row.sets, 1)}</span>
            {theirs && <span className="text-right text-[12px] tabular-nums" style={{ color: other?.sets ? RIVAL_HOT : FAINT }}>{de(other?.sets ?? 0, 1)}</span>}
            {row.parts.length > 0 && <span className="col-start-2 col-end-5 truncate text-[10.5px]" style={{ color: FAINT }}>{partsText(row.parts)}</span>}
          </li>;
        })}
      </ul>}
    </div>
  </section>;
}

/** This week's Aufträge with their progress; the rival's week as one line of dots. */
function Week({ mine, theirs, rival, onExplain }: { mine?: FpOrders; theirs?: FpOrders; rival: string; onExplain: (c: string) => void }) {
  const [rivalOpen, setRivalOpen] = useState(false);
  const items = mine?.items ?? [];
  const waiting = !items.length && mine?.first_week && mine.week && mine.first_week > mine.week;
  const theirsItems = theirs?.items ?? [];
  return <section>
    <Heading title="Diese Woche" chapter="auftraege" onExplain={onExplain} />
    {items.length ? <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
      {items.map((order, i) => <OrderRow key={order.area} order={order} first={i === 0} />)}
    </div> : <p className="px-1 text-[13px]" style={{ color: DIM }}>{waiting && mine?.first_week ? `Die ersten Aufträge kommen am ${longDay(mine.first_week)}.` : 'Diese Woche gibt es keine Aufträge.'}</p>}
    {theirsItems.length > 0 && <>
      <button type="button" onClick={() => setRivalOpen(!rivalOpen)} aria-expanded={rivalOpen} className="tap mt-2 flex w-full items-center gap-2.5 px-1 py-1.5 text-left">
        <span className="text-[12.5px] font-semibold" style={{ color: RIVAL_HOT }}>{rival}</span>
        <span className="flex gap-1">{theirsItems.map((order) => <span key={order.area} className="h-2.5 w-2.5 rounded-full" style={order.done ? { background: RIVAL, boxShadow: `0 0 6px ${RIVAL}` } : { border: `1.5px solid ${order.decided ? FAINT : RIVAL}` }} />)}</span>
        <span className="min-w-0 flex-1 text-[12px]" style={{ color: DIM }}>{theirsItems.filter((order) => order.done).length} von {theirsItems.length} erfüllt</span>
        <ChevronDown size={14} style={{ color: FAINT, transform: rivalOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {rivalOpen && <ul className="forge-expand space-y-1 px-1 pb-1">{theirsItems.map((order) => <li key={order.area} className="flex items-baseline gap-2 text-[12.5px]">
        <span className="w-[72px] shrink-0" style={{ color: FAINT }}>{order.area_label}</span>
        <span className="min-w-0 flex-1" style={{ color: DIM }}>{order.text}</span>
        <span className="shrink-0" style={{ color: order.done ? RIVAL_HOT : FAINT }}>{order.done ? 'erfüllt' : order.decided ? 'verfehlt' : 'offen'}</span>
      </li>)}</ul>}
    </>}
  </section>;
}

function OrderRow({ order, first }: { order: FpOrder; first: boolean }) {
  const progress = progressOf(order);
  const failed = order.decided && !order.done;
  return <div className="px-4 py-3.5" style={{ borderTop: first ? 'none' : `1px solid ${LINE}`, opacity: failed ? 0.55 : 1 }}>
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0" style={{ color: order.done ? ME_HOT : DIM }}>{order.done ? <Check size={16} strokeWidth={2.6} /> : AREA_ICON[order.area]}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] leading-snug" style={{ color: TEXT, textDecoration: failed ? 'line-through' : 'none' }}>{order.text}</span>
        <span className="mt-0.5 block text-[12px]" style={{ color: DIM }}>{order.area_label}{order.progress && !order.done ? ` · ${order.progress}` : ''}{order.done && order.decided_on ? ` · erfüllt am ${shortDay(order.decided_on)}` : ''}</span>
      </span>
      <span className="forge-number shrink-0 text-[13.5px]" style={{ color: order.done ? ME_HOT : DIM }}>{order.funken !== null ? signed(order.funken, 1) : `bis ${de(order.potential, 1)}`}</span>
    </div>
    {progress !== null && !failed && <div className="ml-7 mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.07)' }}>
      <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: order.done ? `linear-gradient(90deg, ${ME}, ${ME_HOT})` : `linear-gradient(90deg, ${ME}88, ${ME})`, boxShadow: order.done ? `0 0 10px ${ME}` : 'none', transition: 'width 0.8s cubic-bezier(0.22,1,0.36,1)' }} />
    </div>}
  </div>;
}

/** Where the seam of one Bahn stands: who is stronger and by how much (exaggerated so it reads). */
const lanePosition = (lane: FpLane) => {
  if (lane.mine == null || lane.theirs == null) return lane.mine != null ? 0.75 : lane.theirs != null ? 0.25 : 0.5;
  const diff = (lane.mine - lane.theirs) / Math.max(lane.mine, lane.theirs, 0.01);
  return 0.5 + Math.max(-0.4, Math.min(0.4, diff * 4));
};

/** Each Bahn as its own small tug of war. */
function Lanes({ lanes, rival, onExplain }: { lanes: FpLanes; rival: string; onExplain: (c: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!lanes.lanes.length && !lanes.waiting.length && !lanes.excluded.length) return null;
  return <section>
    <Heading title="Bahnen" chapter="bahnen" onExplain={onExplain} />
    <div className="space-y-2">
      {lanes.lanes.map((lane) => {
        const expanded = open === lane.id;
        const pos = lanePosition(lane);
        return <div key={lane.id} className="rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
          <button type="button" onClick={() => { fpHaptic.tap(); setOpen(expanded ? null : lane.id); }} aria-expanded={expanded} className="tap block w-full px-4 pb-3 pt-3 text-left">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium" style={{ color: TEXT }}>{lane.title}</span>
              {lane.holder && <span className="flex shrink-0 items-center gap-1 text-[11.5px]" style={{ color: lane.holder === 'me' ? ME_HOT : RIVAL_HOT }}><Crown size={12} />{lane.holder === 'me' ? 'deine' : rival}</span>}
              {!lane.live && <span className="shrink-0 text-[11.5px]" style={{ color: FAINT }}>ab nächstem Monat</span>}
            </span>
            <span className="mt-2.5 flex items-center gap-2.5">
              <span className="forge-number w-11 shrink-0 text-[14px]" style={{ color: lane.leader === 'me' ? ME_HOT : DIM }}>{de(lane.mine, 2)}</span>
              <span className="relative h-2 flex-1 rounded-full" style={{ background: 'rgba(255,247,235,0.06)' }}>
                <span className="absolute inset-y-0 left-0 rounded-l-full" style={{ width: `${pos * 100}%`, background: `linear-gradient(90deg, ${ME}33, ${ME})`, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
                <span className="absolute inset-y-0 right-0 rounded-r-full" style={{ width: `${(1 - pos) * 100}%`, background: `linear-gradient(270deg, ${RIVAL}33, ${RIVAL})`, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
                <span className="absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${pos * 100}%`, background: SEAM, boxShadow: `0 0 8px 2px ${SEAM}99`, transition: 'left 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
              </span>
              <span className="forge-number w-11 shrink-0 text-right text-[14px]" style={{ color: lane.leader === 'rival' ? RIVAL_HOT : DIM }}>{de(lane.theirs, 2)}</span>
            </span>
          </button>
          {expanded && <div className="forge-expand space-y-1.5 px-4 pb-3.5 text-[12.5px] leading-relaxed" style={{ color: DIM }}>
            <p><span style={{ color: ME_HOT }}>Du:</span> {lane.my_exercise} · <span style={{ color: RIVAL_HOT }}>{rival}:</span> {lane.their_exercise}</p>
            {lane.holder && <p>Hält die Bahn seit dem Monatsschluss: <span style={{ color: lane.holder === 'me' ? ME_HOT : RIVAL_HOT }}>{lane.holder === 'me' ? 'du' : rival}</span> (<span className="forge-number">{de(lane.prev_mine, 2)}</span> : <span className="forge-number">{de(lane.prev_theirs, 2)}</span>).{lane.mine === null && lane.theirs === null ? ' Diesen Monat hat noch keiner gehoben.' : ''}</p>}
            {lane.needed && <p>Zum Übernehmen brauchst du ein e1RM von <span className="forge-number" style={{ color: TEXT }}>{de(lane.needed.e1rm, 1)} kg</span>{lane.needed.examples.length ? `, etwa ${lane.needed.examples.join(' oder ')}` : ''}.</p>}
            {lane.reasoning && <p style={{ color: FAINT }}>{lane.reasoning}</p>}
          </div>}
        </div>;
      })}
    </div>
    {lanes.waiting.length > 0 && <p className="mt-2.5 px-1 text-[12.5px] leading-relaxed" style={{ color: DIM }}>Ab dem Monatsschluss: {lanes.waiting.map((pair) => `${pair.mine} gegen ${pair.theirs}`).join(', ')}.</p>}
    {lanes.excluded.length > 0 && <details className="mt-1.5 px-1 text-[12px]" style={{ color: FAINT }}>
      <summary className="tap cursor-pointer">{lanes.excluded.length} Paar{lanes.excluded.length === 1 ? '' : 'e'} nicht vergleichbar</summary>
      <ul className="mt-1 space-y-1">{lanes.excluded.map((item) => <li key={item.title}><span style={{ color: DIM }}>{item.title}:</span> {item.reasoning}</li>)}</ul>
    </details>}
  </section>;
}

/** The fight log down the middle seam: your bookings on the left, the rival's on the right. */
function FightLog({ lines, rival, seenNr, onOpen, onAll, onExplain }: { lines: FpLine[]; rival: string; seenNr: number; onOpen: (line: FpLine) => void; onAll: () => void; onExplain: (c: string) => void }) {
  return <section>
    <Heading title="Kampfbuch" chapter="zunftbuch" onExplain={onExplain} />
    <div className="relative py-1">
      <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2" style={{ background: `linear-gradient(${ME}55, ${SEAM}55, ${RIVAL}55)` }} />
      {lines.slice(0, 8).map((item, i) => {
        const fresh = seenNr > 0 && item.nr > seenNr;
        const color = item.own ? ME_HOT : RIVAL_HOT;
        const struck = item.status === 'storniert';
        return <button key={item.nr} type="button" onClick={() => onOpen(item)} className={`tap relative grid w-full grid-cols-2 gap-6 py-2 text-left ${fresh ? 'fp-row-in' : ''}`} style={{ animationDelay: `${Math.min(i, 6) * 0.06}s` }}
          aria-label={`${item.own ? 'Du' : rival}: ${item.title}, ${signed(item.funken, 1)} Funken`}>
          <span aria-hidden="true" className="absolute left-1/2 top-[18px] h-2.5 w-2.5 -translate-x-1/2 rounded-full" style={{ background: item.own ? ME : RIVAL, boxShadow: fresh ? `0 0 10px ${item.own ? ME : RIVAL}` : 'none', border: '2px solid #16130f' }} />
          <span className={item.own ? 'text-right' : 'col-start-2'}>
            <span className={`forge-number block text-[16px] leading-tight ${item.status === 'glimmend' ? 'fp-glimmer' : ''}`} style={{ color: item.funken < 0 ? '#fca5a5' : color }}>{signed(item.funken, 1)}</span>
            <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug" style={{ color: TEXT, textDecoration: struck ? 'line-through' : 'none', opacity: struck ? 0.6 : 1 }}>{item.title}</span>
            <span className="block text-[11px]" style={{ color: FAINT }}>{shortDay(item.day)}{item.status === 'glimmend' ? ' · glimmt' : ''}</span>
          </span>
        </button>;
      })}
    </div>
    <button type="button" onClick={onAll} className="tap mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-[13.5px] font-semibold" style={{ color: ME_HOT, background: 'rgba(255,154,60,0.07)' }}><BookOpen size={15} /> Ganzes Zunftbuch</button>
  </section>;
}

function BilanzReady({ summary, onOpen }: { summary: FpMonthSummary; onOpen: () => void }) {
  return <button type="button" onClick={() => { fpHaptic.tap(); onOpen(); }} className="tap fp-glow-in flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
    style={{ background: 'linear-gradient(160deg, rgba(239,192,98,0.16), rgba(255,247,235,0.03))', border: '1px solid rgba(239,192,98,0.38)' }}>
    <Coins size={20} style={{ color: GOLD }} />
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold" style={{ color: TEXT }}>Monatsbilanz {summary.label}</span>
      <span className="block text-[12px]" style={{ color: DIM }}>liegt bereit{summary.stake ? ' · mit Einsatz' : ''}</span>
    </span>
    <ChevronRight size={17} style={{ color: GOLD }} />
  </button>;
}

const STAKE_STATUS: Record<string, string> = { steht: 'steht', vorgeschlagen: 'vorgeschlagen', offen: 'noch offen', ohne: 'ohne Einsatz' };

/** The pact, quiet at the end: stake, past months, open cards and leaving the duel. */
function Pakt({ duel, onState, onError, onMonth, onExplain }: { duel: FpDuel; onState: (s: FpState) => void; onError: (e: string | null) => void; onMonth: (id: string) => void; onExplain: (c: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const setOpenCards = async (value: boolean) => {
    if (value === duel.open_cards.mine) return;
    setBusy(true); onError(null);
    try { onState(await setFeuerprobeOpenCards(value)); fpHaptic.tap(); } catch (caught) { onError(message(caught, 'Ging nicht.')); } finally { setBusy(false); }
  };
  const end = async () => {
    setBusy(true); onError(null);
    try { onState(await endFeuerprobeDuel()); setEnding(false); } catch (caught) { onError(message(caught, 'Beenden ging nicht.')); } finally { setBusy(false); }
  };
  const month = duel.month;
  const row = 'flex w-full items-center gap-3 px-4 py-3.5 text-left';
  return <section>
    <Heading title="Pakt" chapter="einsatz" onExplain={onExplain} />
    <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${LINE}` }}>
      {month && <div className={row}>
        <Coins size={17} className="shrink-0" style={{ color: month.status === 'steht' ? GOLD : FAINT }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px]" style={{ color: TEXT }}>Einsatz {month.label.split(' ')[0]}</span>
          <span className="block text-[12.5px]" style={{ color: month.status === 'steht' ? GOLD : DIM }}>{month.stake && (month.status === 'steht' || month.status === 'vorgeschlagen') ? `„${month.stake}“ · ${STAKE_STATUS[month.status]}` : STAKE_STATUS[month.status]}</span>
        </span>
      </div>}
      {(duel.months ?? []).map((item) => <button key={item.id} type="button" onClick={() => onMonth(item.id)} className={`tap ${row}`} style={{ borderTop: `1px solid ${LINE}` }}>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px]" style={{ color: TEXT }}>{item.label}</span>
          <span className="block truncate text-[12px]" style={{ color: item.winner === 'me' ? ME_HOT : item.winner === 'rival' ? RIVAL_HOT : FAINT }}>
            {item.winner === 'me' ? 'gewonnen' : item.winner === 'rival' ? 'verloren' : 'Gleichstand'}{item.stake ? ` · „${item.stake}“` : ''}
          </span>
        </span>
        <span className="forge-number shrink-0 text-[14px]"><span style={{ color: ME_HOT }}>{de(item.mine ?? 0)}</span><span style={{ color: FAINT }}> : </span><span style={{ color: RIVAL_HOT }}>{de(item.theirs ?? 0)}</span></span>
        <ChevronRight size={15} className="shrink-0" style={{ color: FAINT }} />
      </button>)}
      <div className={row} style={{ borderTop: `1px solid ${LINE}` }}>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px]" style={{ color: TEXT }}>Kraftwerte zeigen</span>
          <span className="block text-[12px] leading-snug" style={{ color: DIM }}>{duel.rival.name} {duel.open_cards.mine ? 'sieht' : 'sieht nicht'} deine Werte in den Bahnen. {duel.open_cards.theirs ? 'Umgekehrt ja.' : 'Umgekehrt noch nicht.'}</span>
        </span>
        <span className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5" role="radiogroup" aria-label="Kraftwerte zeigen" style={{ background: 'rgba(255,247,235,0.06)' }}>
          {([[false, 'Verdeckt'], [true, 'Offen']] as const).map(([value, label]) => <button key={label} type="button" role="radio" aria-checked={duel.open_cards.mine === value} disabled={busy} onClick={() => void setOpenCards(value)}
            className="tap h-8 rounded-[10px] px-2.5 text-[12px] font-semibold disabled:opacity-60" style={duel.open_cards.mine === value ? { color: '#1d0f03', background: ME } : { color: DIM }}>{label}</button>)}
        </span>
      </div>
      <button type="button" onClick={() => setEnding(true)} className={`tap ${row}`} style={{ borderTop: `1px solid ${LINE}`, color: '#fca5a5' }}>
        <X size={17} className="shrink-0" /><span className="text-[14px]">Duell beenden</span>
      </button>
    </div>
    <ConfirmDialog open={ending} busy={busy} destructive title="Duell beenden?"
      description={`Das Duell mit ${duel.rival.name} endet sofort für euch beide. Deine Funken, Temperatur und dein Rang bleiben.`}
      confirmLabel="Beenden" onCancel={() => setEnding(false)} onConfirm={() => void end()} />
  </section>;
}

/** Pick one saying and throw it across the seam (one per day). */
function ZunderSheet({ duel, onThrow, onClose }: { duel: FpDuel; onThrow: (text: string) => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  return <ForgeSheet label="Zunder werfen" onClose={onClose}>
    <div className="space-y-3 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="forge-display text-[26px]" style={{ color: TEXT }}>Zunder werfen</h2>
          <p className="mt-0.5 text-[12.5px]" style={{ color: DIM }}>Ein Spruch pro Tag fliegt rüber zu {duel.rival.name}.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Schließen" className="tap -mr-1 flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={19} /></button>
      </div>
      <div className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${LINE}` }}>
        {duel.zunder.options.map((option, i) => <button key={option} type="button" disabled={busy !== null} onClick={() => { setBusy(option); void onThrow(option).finally(() => setBusy(null)); }}
          className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left disabled:opacity-60" style={{ borderTop: i ? `1px solid ${LINE}` : 'none' }}>
          <span className="min-w-0 flex-1 text-[14.5px] leading-snug" style={{ color: TEXT }}>„{option}“</span>
          {busy === option ? <Loader2 size={16} className="shrink-0 animate-spin" style={{ color: ME }} /> : <Flame size={16} className="shrink-0" style={{ color: ME }} />}
        </button>)}
      </div>
    </div>
  </ForgeSheet>;
}
