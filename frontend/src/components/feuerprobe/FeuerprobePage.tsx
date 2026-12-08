import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Check, ChevronRight, Coins, Copy, Flame, Gavel, Info, Loader2, Share2, Swords, X } from 'lucide-react';
import {
  createFeuerprobeInvite, endFeuerprobeDuel, getFeuerprobe, markFeuerprobeZunderSeen, revokeFeuerprobeInvite,
  sendFeuerprobeZunder, setFeuerprobeOpenCards, startFeuerprobe,
} from '../../api/api';
import type { FpCourt, FpDuel, FpLane, FpLanes, FpLine, FpMonthSummary, FpOrder, FpOrders, FpPerson, FpState } from '../../api/api';
import { useGoBack } from '../navigation';
import ConfirmDialog from '../ConfirmDialog';
import { FORGE_BUTTON } from '../forgeSession/shared';
import Glutfront from './Glutfront';
import LineRow from './LineRow';
import LineSheet from './LineSheet';
import CourtSheet from './CourtSheet';
import StakeCard from './StakeCard';
import MonthSheet from './MonthSheet';
import InfoSheet from './info/InfoSheet';
import { CHAPTER_FOR_RULE } from './info/chapters';
import { fpHaptic, loadBanner } from './live';
import { DIM, FAINT, GOLD, LINE, ME, ME_HOT, PANEL, RIVAL, SEAM, TEXT, de, glowHex, longDay, pct, shortDay, signed } from './theme';

const CHRONICLE_SEEN = 'feuerprobe-chronicle-seen';
const readNr = () => { try { return Number(localStorage.getItem(CHRONICLE_SEEN) ?? 0) || 0; } catch { return 0; } };
const message = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

/**
 * The Feuerprobe: both fires, the front between them, this week's Aufträge, the Bahnen, the Gerichte and
 * the latest Zunftbuch lines. Every block has a small ⓘ that opens its chapter of "So wird gerechnet".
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
  const [seenNr] = useState(readNr);
  const felt = useRef(false);
  const [params, setParams] = useSearchParams();
  const wantsZunder = params.get('zunder') === '1';

  const apply = useCallback((next: FpState) => { setState(next); loadBanner().catch(() => undefined); }, []);
  const load = useCallback(() => getFeuerprobe().then(setState).catch((caught: unknown) => setError(message(caught, 'Feuerprobe konnte nicht geladen werden.'))), []);
  useEffect(() => { void load(); }, [load]);

  // New own Aufträge or Bahn takes since the last visit get their haptic once; then remember what was seen.
  useEffect(() => {
    const lines = state?.chronicle;
    if (!lines?.length) return;
    const fresh = lines.filter((item) => item.nr > seenNr && item.own && item.funken > 0);
    if (!felt.current && seenNr > 0) {
      if (fresh.some((item) => item.rule === 'R-AUFTRAG')) fpHaptic.order();
      else if (fresh.some((item) => item.rule === 'R-BAHN')) fpHaptic.lane();
    }
    felt.current = true;
    try { localStorage.setItem(CHRONICLE_SEEN, String(Math.max(seenNr, ...lines.map((item) => item.nr)))); } catch { /* private mode */ }
  }, [state, seenNr]);

  // From the quick menu ("Zunder geben"): scroll to the sayings once the page is there.
  useEffect(() => {
    if (!wantsZunder || !state) return;
    document.getElementById('zunder')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setParams({}, { replace: true });
  }, [wantsZunder, state, setParams]);

  const explain = (chapter: string) => setInfo({ chapter, line: null });
  const court = state?.duel?.courts?.find((item) => item.id === courtId) ?? null;
  const bilanz = state?.duel?.months?.find((item) => item.id === monthId) ?? null;
  const latest = state?.duel?.months?.[0];

  if (!state && !error) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: ME }} /></div>;

  return <div className="space-y-4 forge-anim pb-6">
    <header className="flex items-center gap-2">
      <button type="button" onClick={goBack} aria-label="Zurück" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1">
        <h1 className="forge-display text-[34px] leading-none" style={{ color: TEXT }}>Feuerprobe</h1>
        {state?.duel && <p className="mt-1 truncate text-[12px]" style={{ color: DIM }}>gegen {state.duel.rival.name} seit {longDay(state.duel.started_on)}</p>}
      </div>
      <button type="button" onClick={() => setInfo({ chapter: null, line: null })} aria-label="So wird gerechnet" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><Info size={19} /></button>
      {state?.member && <button type="button" onClick={() => navigate('/feuerprobe/zunftbuch')} aria-label="Zunftbuch" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><BookOpen size={19} /></button>}
    </header>

    {error && <p role="alert" className="rounded-2xl px-4 py-3 text-[13px]" style={{ color: '#fca5a5', background: 'rgba(239,68,68,0.08)' }}>{error}</p>}

    {state?.duel?.month && <StakeCard month={state.duel.month} rival={state.duel.rival.name} onState={apply} />}
    {state?.duel && latest && !latest.seen && <BilanzReady summary={latest} onOpen={() => setMonthId(latest.id)} />}
    {state && !state.duel && <Lobby state={state} onState={apply} onError={setError} onExplain={explain} />}
    {state?.duel && !state.duel.running && <Pending duel={state.duel} />}
    {state?.duel && state.duel.running && <>
      <Fires state={state} duel={state.duel} onExplain={explain} />
      {state.duel.zunder.received && <ZunderReceived zunder={state.duel.zunder.received} rival={state.duel.rival.name} />}
      <Courts duel={state.duel} unseen={state.courts_unseen} onOpen={setCourtId} onExplain={explain} />
      <Orders mine={state.orders} theirs={state.duel.rival_orders} rival={state.duel.rival.name} onExplain={explain} />
      {state.duel.lanes && <Lanes lanes={state.duel.lanes} rival={state.duel.rival.name} onExplain={explain} />}
    </>}
    {state?.member && !!state.chronicle?.length && <Chronicle lines={state.chronicle} seenNr={seenNr} onOpen={setLine} onAll={() => navigate('/feuerprobe/zunftbuch')} onExplain={explain} />}
    {state?.duel?.running && state.duel.zunder.options.length > 0 && <ZunderSend duel={state.duel} onState={apply} onError={setError} />}
    {state?.duel && <Pakt duel={state.duel} onState={apply} onError={setError} onMonth={setMonthId} onExplain={explain} />}

    {line && <LineSheet line={line} onClose={() => setLine(null)} onExplain={(item) => { setLine(null); setInfo({ chapter: CHAPTER_FOR_RULE[item.rule] ?? null, line: item }); }} />}
    {bilanz && state?.duel && <MonthSheet summary={bilanz} rival={state.duel.rival.name} onClose={() => { setMonthId(null); void load(); loadBanner().catch(() => undefined); }} />}
    {court && <CourtSheet court={court} onClose={() => { setCourtId(null); void load(); loadBanner().catch(() => undefined); }} onState={apply} />}
    {info && <InfoSheet state={state} chapter={info.chapter} line={info.line} onClose={() => setInfo(null)} />}
  </div>;
}

function Section({ id, title, chapter, onExplain, right, children }: { id?: string; title: string; chapter?: string; onExplain?: (chapter: string) => void; right?: ReactNode; children: ReactNode }) {
  return <section id={id} className="scroll-mt-4 rounded-3xl p-4" style={PANEL}>
    <div className="mb-3 flex items-center gap-2">
      <h2 className="forge-display min-w-0 flex-1 truncate text-[21px]" style={{ color: TEXT }}>{title}</h2>
      {right}
      {chapter && onExplain && <button type="button" onClick={() => onExplain(chapter)} aria-label={`${title} erklärt`} className="tap -mr-1.5 flex h-9 w-9 items-center justify-center rounded-full" style={{ color: FAINT }}><Info size={16} /></button>}
    </div>
    {children}
  </section>;
}

/* ── Without a duel: take part, throw down the gauntlet ─────────────────────────────── */

function Lobby({ state, onState, onError, onExplain }: { state: FpState; onState: (s: FpState) => void; onError: (e: string | null) => void; onExplain: (c: string) => void }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true); onError(null);
    try { onState(await startFeuerprobe()); } catch (caught) { onError(message(caught, 'Start ging nicht.')); } finally { setBusy(false); }
  };
  return <>
    {state.member ? <Section title="Dein Feuer" chapter="temperatur" onExplain={onExplain}>
      <PersonBlock person={state.me} color={ME} />
      {state.me.started_on && state.me.started_on > state.today && <p className="mt-3 text-[12.5px]" style={{ color: DIM }}>Deine ersten Funken zählen ab dem {longDay(state.me.started_on)}.</p>}
    </Section> : <section className="rounded-3xl p-5" style={PANEL}>
      <Flame size={26} style={{ color: ME }} />
      <h2 className="forge-display mt-2 text-[26px] leading-tight" style={{ color: TEXT }}>Wer brennt heißer?</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: DIM }}>
        Training, Ernährung und Waage bringen Funken. Gemessen wird an deinen eigenen Zielen, nicht an Kilos oder Kalorien des anderen.
        Zu zweit schieben sich zwei Feuer gegeneinander, und der Zunftmeister richtet alle zwei Wochen.
      </p>
      <button type="button" disabled={busy} onClick={() => void start()} className="tap mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14.5px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>
        {busy ? <Loader2 size={17} className="animate-spin" /> : <Flame size={17} />} Allein anfeuern
      </button>
      <p className="mt-2 text-center text-[11.5px]" style={{ color: FAINT }}>Zählt ab dem nächsten Abstich, also ab dem {longDay(state.first_scoring_day)}.</p>
    </section>}
    <Gauntlet state={state} onState={onState} onError={onError} />
  </>;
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
    try { await createFeuerprobeInvite(stake.trim() || null); await reload(); } catch (caught) { onError(message(caught, 'Fehdehandschuh ging nicht raus.')); } finally { setBusy(false); }
  };
  const revoke = async () => {
    setBusy(true); onError(null);
    try { await revokeFeuerprobeInvite(); await reload(); setRevoking(false); } catch (caught) { onError(message(caught, 'Zurückziehen ging nicht.')); } finally { setBusy(false); }
  };
  const share = async () => {
    const text = `${state.me.name} wirft dir den Fehdehandschuh hin.${invite?.stake ? ` Einsatz: ${invite.stake}` : ''}`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Feuerprobe', text, url: link }); return; }
    } catch { return; /* cancelled */ }
    await copy();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { onError('Kopieren ging nicht. Link bitte von Hand markieren.'); }
  };

  return <section className="rounded-3xl p-4" style={PANEL}>
    <div className="flex items-center gap-2">
      <Swords size={19} style={{ color: ME }} />
      <h2 className="forge-display flex-1 text-[21px]" style={{ color: TEXT }}>Fehdehandschuh</h2>
    </div>
    {invite ? <>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: DIM }}>Liegt bereit bis {longDay(invite.expires_at.slice(0, 10))}. Wer den Link öffnet und annimmt, steht dir gegenüber.{invite.stake ? <> Einsatz: <span style={{ color: TEXT }}>{invite.stake}</span></> : null}</p>
      <p className="mt-3 truncate rounded-xl px-3 py-2 font-mono text-[11.5px] select-all" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)' }}>{link}</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => void share()} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-[13.5px] font-bold" style={FORGE_BUTTON}><Share2 size={16} /> Teilen</button>
        <button type="button" onClick={() => void copy()} aria-label="Link kopieren" className="tap flex h-11 w-12 items-center justify-center rounded-2xl" style={{ color: ME, background: 'rgba(255,154,60,0.1)' }}>{copied ? <Check size={17} /> : <Copy size={17} />}</button>
        <button type="button" onClick={() => setRevoking(true)} aria-label="Zurückziehen" className="tap flex h-11 w-12 items-center justify-center rounded-2xl" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><X size={17} /></button>
      </div>
    </> : <>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: DIM }}>Fordere jemanden heraus. Das Duell beginnt mit dem Abstich nach der Annahme. Einen Einsatz legt ihr jeden Monat neu fest, wer im Monat mehr Funken sammelt, gewinnt ihn.</p>
      <label className="mt-3 block">
        <span className="text-[11.5px] font-semibold" style={{ color: FAINT }}>Einsatz für den ersten Monat (optional)</span>
        <input value={stake} maxLength={300} onChange={(event) => setStake(event.target.value)} placeholder="z. B. Verlierer zahlt das Steak"
          className="mt-1 h-11 w-full rounded-xl px-3 text-[14px] outline-none" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}` }} />
      </label>
      <button type="button" disabled={busy} onClick={() => void create()} className="tap mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14.5px] font-bold disabled:opacity-60" style={FORGE_BUTTON}>
        {busy ? <Loader2 size={17} className="animate-spin" /> : <Swords size={17} />} Fehdehandschuh werfen
      </button>
    </>}
    <ConfirmDialog open={revoking} busy={busy} destructive title="Zurückziehen?" description="Der Link wird ungültig. Du kannst jederzeit einen neuen werfen."
      confirmLabel="Zurückziehen" onCancel={() => setRevoking(false)} onConfirm={() => void revoke()} />
  </section>;
}

function Pending({ duel }: { duel: FpDuel }) {
  return <section className="rounded-3xl p-5 text-center" style={PANEL}>
    <Swords size={26} className="mx-auto" style={{ color: ME }} />
    <h2 className="forge-display mt-2 text-[24px]" style={{ color: TEXT }}>Angenommen</h2>
    <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: DIM }}>
      Du gegen {duel.rival.name}. Gezählt wird ab dem Abstich, also ab dem {longDay(duel.started_on)}. Bis dahin: Essen tracken, wiegen, schmieden.
    </p>
  </section>;
}

/* ── The duel: both fires and the front ─────────────────────────────────────── */

function PersonBlock({ person, color, align = 'left' }: { person: FpPerson; color: string; align?: 'left' | 'right' }) {
  const standing = person.standing;
  const glow = glowHex(standing?.glow);
  const temperature = standing?.temperature ?? 0;
  const ring = Math.min(1, temperature / 1538);
  return <div className={`flex min-w-0 items-center gap-3 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
    <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(${glow} ${ring * 360}deg, rgba(255,247,235,0.07) 0)`, boxShadow: temperature >= 850 ? `0 0 18px -4px ${glow}` : 'none' }}>
      <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full text-[18px] font-bold" style={{ background: '#15110d', color }}>{person.name.slice(0, 1).toUpperCase()}</span>
    </span>
    <span className="min-w-0">
      <span className="block truncate text-[14px] font-semibold" style={{ color }}>{person.name}</span>
      <span className="forge-number block text-[19px] leading-tight" style={{ color: TEXT }}>{de(temperature)} °C</span>
      <span className="block truncate text-[11.5px]" style={{ color: DIM }}>{standing?.glow ?? 'kalt'} · {standing?.rank.name ?? 'Lehrling'}</span>
    </span>
  </div>;
}

function Fires({ state, duel, onExplain }: { state: FpState; duel: FpDuel; onExplain: (c: string) => void }) {
  const me = state.me.standing;
  const glimmend = (me?.glimmend ?? 0) > 0;
  return <section className="rounded-3xl p-4" style={PANEL}>
    <div className="flex items-start justify-between gap-3">
      <button type="button" onClick={() => onExplain('temperatur')} className="tap min-w-0 flex-1 text-left"><PersonBlock person={state.me} color={ME} /></button>
      <button type="button" onClick={() => onExplain('temperatur')} className="tap min-w-0 flex-1"><PersonBlock person={duel.rival} color={RIVAL} align="right" /></button>
    </div>
    <button type="button" onClick={() => onExplain('glutfront')} className="tap mt-5 block w-full text-left" aria-label="Glutfront erklärt">
      <Glutfront share={duel.share} size="large" glimmend={glimmend} />
      <span className="mt-2 flex items-baseline justify-between text-[12.5px]">
        <span className="forge-number" style={{ color: ME }}>{pct(duel.share)}</span>
        <span style={{ color: duel.leader === 'me' ? ME_HOT : duel.leader === 'rival' ? RIVAL : SEAM }}>
          {duel.leader === 'me' ? 'Du führst' : duel.leader === 'rival' ? `${duel.rival.name} führt` : 'Gleichstand'}
        </span>
        <span className="forge-number" style={{ color: RIVAL }}>{pct(1 - duel.share)}</span>
      </span>
    </button>
    {duel.history.length > 1 && <FrontHistory history={duel.history} />}
    <button type="button" onClick={() => onExplain('fuehrungstage')} className="tap mt-3 flex w-full items-center justify-between rounded-2xl px-3 py-2.5" style={{ background: 'rgba(255,247,235,0.03)' }}>
      <span className="text-[12.5px]" style={{ color: DIM }}>Führungstage</span>
      <span className="text-[14px]"><span className="forge-number" style={{ color: ME }}>{duel.lead_days.me}</span><span style={{ color: FAINT }}> : </span><span className="forge-number" style={{ color: RIVAL }}>{duel.lead_days.rival}</span></span>
    </button>
    {me && <div className="mt-2 flex items-center justify-between px-1 text-[11.5px]" style={{ color: FAINT }}>
      <span>Heute <span className="forge-number" style={{ color: TEXT }}>{signed(me.today, 1)}</span> Funken{glimmend ? <> · <span className="forge-number" style={{ color: ME_HOT }}>{de(me.glimmend, 1)}</span> glimmen noch</> : null}</span>
      {me.rank.next_name && me.rank.to_next !== null && <button type="button" onClick={() => onExplain('rang')} className="tap">{me.rank.next_name} in <span className="forge-number">{de(me.rank.to_next)}</span></button>}
    </div>}
  </section>;
}

/** Your share over the duel, one point per settled day: above the middle line you led. */
function FrontHistory({ history }: { history: { day: string; share: number }[] }) {
  const width = 300; const height = 44;
  const points = history.map((item, i) => [i / Math.max(1, history.length - 1) * width, (1 - item.share) * height] as const);
  const path = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return <figure className="mt-4">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-11 w-full" role="img" aria-label="Verlauf der Glutfront">
      <defs><clipPath id="fp-top"><rect x="0" y="0" width={width} height={height / 2} /></clipPath><clipPath id="fp-bottom"><rect x="0" y={height / 2} width={width} height={height / 2} /></clipPath></defs>
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="rgba(255,247,235,0.12)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
      <path d={path} fill="none" stroke={ME} strokeWidth="2" clipPath="url(#fp-top)" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={path} fill="none" stroke={RIVAL} strokeWidth="2" clipPath="url(#fp-bottom)" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    <figcaption className="mt-0.5 flex justify-between text-[10.5px]" style={{ color: FAINT }}><span>{shortDay(history[0].day)}</span><span>{shortDay(history[history.length - 1].day)}</span></figcaption>
  </figure>;
}

/* ── Gerichte ─────────────────────────────────────────────────────── */

const COURT_STATUS: Record<FpCourt['status'], string> = { versiegelt: 'versiegelt', in_arbeit: 'berät', geurteilt: 'Urteil', fehlgeschlagen: 'wird wiederholt' };

function Courts({ duel, unseen, onOpen, onExplain }: { duel: FpDuel; unseen: number; onOpen: (id: string) => void; onExplain: (c: string) => void }) {
  const list = [...(duel.courts ?? [])].sort((a, b) => b.verdict_on.localeCompare(a.verdict_on));
  return <Section title="Gerichte" chapter="gerichte" onExplain={onExplain}
    right={unseen > 0 ? <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: '#1d0f03', background: ME }}>{unseen} neu</span> : undefined}>
    {duel.next_court && <p className="text-[12.5px]" style={{ color: DIM }}>
      Nächstes Zwischengericht am {longDay(duel.next_court.zwischen)}, Monatsgericht am {longDay(duel.next_court.monat)}.
    </p>}
    {list.length > 0 && <ul className="mt-3 space-y-1.5">
      {list.slice(0, 4).map((court) => {
        const fresh = court.status === 'geurteilt' && !court.seen;
        return <li key={court.id}>
          <button type="button" onClick={() => onOpen(court.id)} className={`tap flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${fresh ? 'fp-glow-in' : ''}`}
            style={{ background: fresh ? 'rgba(255,154,60,0.1)' : 'rgba(255,247,235,0.03)', border: `1px solid ${fresh ? 'rgba(255,154,60,0.35)' : 'transparent'}` }}>
            <Gavel size={17} style={{ color: fresh ? ME : FAINT }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px]" style={{ color: TEXT }}>{court.title}</span>
              <span className="block text-[11.5px]" style={{ color: DIM }}>{shortDay(court.period_start)}–{shortDay(court.period_end)} · {fresh ? 'Urteil liegt bereit' : COURT_STATUS[court.status]}</span>
            </span>
            {court.status === 'geurteilt' && court.mine && court.theirs && <span className="shrink-0 text-right text-[12.5px]">
              <span className="forge-number" style={{ color: ME }}>{de(court.mine.total)}</span><span style={{ color: FAINT }}> : </span><span className="forge-number" style={{ color: RIVAL }}>{de(court.theirs.total)}</span>
            </span>}
          </button>
        </li>;
      })}
    </ul>}
  </Section>;
}

/* ── Aufträge ─────────────────────────────────────────────────────── */

function Orders({ mine, theirs, rival, onExplain }: { mine?: FpOrders; theirs?: FpOrders; rival: string; onExplain: (c: string) => void }) {
  const items = mine?.items ?? [];
  const waiting = !items.length && mine?.first_week && mine.week && mine.first_week > mine.week;
  return <Section title="Aufträge der Woche" chapter="auftraege" onExplain={onExplain}>
    {items.length ? <ul className="space-y-2">{items.map((order) => <OrderRow key={order.area} order={order} />)}</ul>
      : <p className="text-[12.5px]" style={{ color: DIM }}>{waiting && mine?.first_week ? `Die ersten Aufträge kommen am ${longDay(mine.first_week)}, mit der ersten vollen Woche.` : 'Diese Woche gibt es keine Aufträge.'}</p>}
    {!!theirs?.items.length && <div className="mt-3 rounded-2xl px-3 py-2.5" style={{ background: 'rgba(111,159,232,0.06)' }}>
      <p className="text-[11.5px] font-semibold" style={{ color: RIVAL }}>{rival}</p>
      <ul className="mt-1 space-y-1">{theirs.items.map((order) => <li key={order.area} className="flex items-baseline gap-2 text-[12px]">
        <span className="w-16 shrink-0" style={{ color: FAINT }}>{order.area_label}</span>
        <span className="min-w-0 flex-1 truncate" style={{ color: DIM }}>{order.text}</span>
        <span className="shrink-0" style={{ color: order.done ? RIVAL : FAINT }}>{order.done ? 'erfüllt' : order.decided ? 'verfehlt' : 'offen'}</span>
      </li>)}</ul>
    </div>}
  </Section>;
}

function OrderRow({ order }: { order: FpOrder }) {
  const color = order.done ? ME : order.decided ? FAINT : TEXT;
  return <li className={`rounded-2xl px-3 py-2.5 ${order.done ? 'fp-stamp' : ''}`} style={{ background: order.done ? 'rgba(255,154,60,0.08)' : 'rgba(255,247,235,0.03)' }}>
    <div className="flex items-baseline gap-2">
      <span className="text-[11.5px] font-semibold" style={{ color: FAINT }}>{order.area_label}</span>
      <span className="ml-auto forge-number text-[12.5px]" style={{ color: order.done ? ME : DIM }}>
        {order.funken !== null ? `${signed(order.funken, 1)} Funken` : `bis ${de(order.potential, 1)} Funken`}
      </span>
    </div>
    <p className="mt-0.5 text-[13.5px] leading-snug" style={{ color, textDecoration: order.decided && !order.done ? 'line-through' : 'none' }}>{order.text}</p>
    {order.progress && <p className="mt-0.5 text-[11.5px]" style={{ color: DIM }}>{order.progress}</p>}
    {order.done && <p className="mt-0.5 text-[11.5px] font-semibold" style={{ color: ME }}>Erfüllt{order.decided_on ? ` am ${shortDay(order.decided_on)}` : ''}</p>}
  </li>;
}

/* ── Bahnen ─────────────────────────────────────────────────────── */

/** "live · Halter: Matti · du liegst vorn": last month's holder, then who is ahead this month. */
function laneStatus(lane: FpLane, rival: string): string {
  const parts = [lane.live ? 'live' : 'ab nächstem Monat live'];
  if (lane.holder) parts.push(`Halter: ${lane.holder === 'me' ? 'du' : rival}`);
  if (lane.leader) parts.push(lane.leader === 'me' ? 'du liegst vorn' : `${rival} liegt vorn`);
  return parts.join(' · ');
}

function Lanes({ lanes, rival, onExplain }: { lanes: FpLanes; rival: string; onExplain: (c: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!lanes.lanes.length && !lanes.waiting.length && !lanes.excluded.length) return null;
  return <Section title="Bahnen" chapter="bahnen" onExplain={onExplain}>
    {lanes.lanes.length > 0 && <ul className="space-y-1.5">{lanes.lanes.map((lane) => {
      const expanded = open === lane.id;
      return <li key={lane.id} className="rounded-2xl" style={{ background: 'rgba(255,247,235,0.03)' }}>
        <button type="button" onClick={() => setOpen(expanded ? null : lane.id)} aria-expanded={expanded} className="tap flex w-full items-center gap-2 px-3 py-2.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px]" style={{ color: TEXT }}>{lane.title}</span>
            <span className="block truncate text-[11.5px]" style={{ color: DIM }}>{laneStatus(lane, rival)}</span>
          </span>
          <span className="shrink-0 text-right text-[13px]">
            <span className="forge-number" style={{ color: lane.leader === 'me' ? ME : DIM }}>{de(lane.mine, 2)}</span>
            <span style={{ color: FAINT }}> : </span>
            <span className="forge-number" style={{ color: lane.leader === 'rival' ? RIVAL : DIM }}>{de(lane.theirs, 2)}</span>
          </span>
        </button>
        {expanded && <div className="forge-expand space-y-1.5 px-3 pb-3 text-[12px] leading-relaxed" style={{ color: DIM }}>
          <p><span style={{ color: ME }}>Du:</span> {lane.my_exercise} · <span style={{ color: RIVAL }}>{rival}:</span> {lane.their_exercise}</p>
          {lane.holder && <p>Halter seit dem Monatsschluss: <span style={{ color: lane.holder === 'me' ? ME : RIVAL }}>{lane.holder === 'me' ? 'du' : rival}</span> (<span className="forge-number">{de(lane.prev_mine, 2)}</span> : <span className="forge-number">{de(lane.prev_theirs, 2)}</span>).{lane.mine === null && lane.theirs === null ? ' Diesen Monat hat noch keiner gehoben.' : ''}</p>}
          {lane.needed && <p>Zum Übernehmen brauchst du ein e1RM von <span className="forge-number" style={{ color: TEXT }}>{de(lane.needed.e1rm, 1)} kg</span>{lane.needed.examples.length ? `, etwa ${lane.needed.examples.join(' oder ')}` : ''}.</p>}
          {lane.reasoning && <p style={{ color: FAINT }}>{lane.reasoning}</p>}
        </div>}
      </li>;
    })}</ul>}
    {lanes.waiting.length > 0 && <p className="mt-3 text-[12px] leading-relaxed" style={{ color: DIM }}>
      Wartet auf den Monatsschluss: {lanes.waiting.map((pair) => `${pair.mine} gegen ${pair.theirs}`).join(', ')}.
    </p>}
    {lanes.excluded.length > 0 && <details className="mt-2 text-[12px]" style={{ color: FAINT }}>
      <summary className="tap cursor-pointer">{lanes.excluded.length} Paar{lanes.excluded.length === 1 ? '' : 'e'} nicht vergleichbar</summary>
      <ul className="mt-1 space-y-1">{lanes.excluded.map((item) => <li key={item.title}><span style={{ color: DIM }}>{item.title}:</span> {item.reasoning}</li>)}</ul>
    </details>}
  </Section>;
}

/* ── Chronik, Zunder, Pakt ─────────────────────────────────────────────── */

function Chronicle({ lines, seenNr, onOpen, onAll, onExplain }: { lines: FpLine[]; seenNr: number; onOpen: (line: FpLine) => void; onAll: () => void; onExplain: (c: string) => void }) {
  return <Section title="Chronik" chapter="zunftbuch" onExplain={onExplain}>
    <div className="-mx-4 overflow-hidden">
      {lines.map((item, i) => <div key={item.nr} className={seenNr > 0 && item.nr > seenNr ? 'fp-stamp' : ''} style={{ animationDelay: `${Math.min(i, 6) * 0.06}s` }}>
        <LineRow line={item} onOpen={onOpen} first={i === 0} />
      </div>)}
    </div>
    <button type="button" onClick={onAll} className="tap mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl text-[13px] font-semibold" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><BookOpen size={15} /> Ganzes Zunftbuch</button>
  </Section>;
}

function ZunderReceived({ zunder, rival }: { zunder: { message: string; day: string; seen: boolean }; rival: string }) {
  const marked = useRef(false);
  useEffect(() => {
    if (zunder.seen || marked.current) return;
    marked.current = true;
    markFeuerprobeZunderSeen().catch(() => undefined);
  }, [zunder.seen]);
  return <div className={`flex items-start gap-3 rounded-3xl px-4 py-3 ${zunder.seen ? '' : 'fp-glow-in'}`} style={{ background: 'rgba(111,159,232,0.07)', border: '1px solid rgba(111,159,232,0.2)' }}>
    <Flame size={18} className="mt-0.5 shrink-0" style={{ color: RIVAL }} />
    <p className="min-w-0 flex-1 text-[13.5px] leading-snug" style={{ color: TEXT }}>
      <span className="block text-[11.5px] font-semibold" style={{ color: RIVAL }}>Zunder von {rival} · {shortDay(zunder.day)}</span>
      {zunder.message}
    </p>
  </div>;
}

function ZunderSend({ duel, onState, onError }: { duel: FpDuel; onState: (s: FpState) => void; onError: (e: string | null) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const send = async (text: string) => {
    setBusy(text); onError(null);
    try { onState(await sendFeuerprobeZunder(text)); fpHaptic.tap(); } catch (caught) { onError(message(caught, 'Zunder ging nicht raus.')); } finally { setBusy(null); }
  };
  return <Section id="zunder" title="Zunder geben">
    <p className="-mt-1 mb-2.5 text-[12px]" style={{ color: DIM }}>Ein Spruch pro Tag an {duel.rival.name}.</p>
    <div className="flex flex-wrap gap-1.5">
      {duel.zunder.options.map((option) => <button key={option} type="button" disabled={busy !== null} onClick={() => void send(option)}
        className="tap rounded-2xl px-3 py-2 text-left text-[12.5px] disabled:opacity-60" style={{ color: TEXT, background: 'rgba(255,154,60,0.08)', border: '1px solid rgba(255,154,60,0.16)' }}>
        {busy === option ? <Loader2 size={13} className="inline animate-spin" /> : null} {option}
      </button>)}
    </div>
  </Section>;
}

const STAKE_STATUS: Record<string, string> = { steht: 'steht', vorgeschlagen: 'vorgeschlagen', offen: 'noch offen', ohne: 'ohne Einsatz' };

function BilanzReady({ summary, onOpen }: { summary: FpMonthSummary; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="tap fp-glow-in flex w-full items-center gap-3 rounded-3xl px-4 py-3.5 text-left"
    style={{ background: 'linear-gradient(160deg, rgba(239,192,98,0.14), rgba(255,247,235,0.03))', border: '1px solid rgba(239,192,98,0.35)' }}>
    <Coins size={20} style={{ color: GOLD }} />
    <span className="min-w-0 flex-1">
      <span className="forge-display block text-[19px]" style={{ color: TEXT }}>Monatsbilanz {summary.label}</span>
      <span className="block text-[12px]" style={{ color: DIM }}>liegt bereit{summary.stake ? ' · mit Einsatz' : ''}</span>
    </span>
    <ChevronRight size={17} style={{ color: GOLD }} />
  </button>;
}

function Pakt({ duel, onState, onError, onMonth, onExplain }: { duel: FpDuel; onState: (s: FpState) => void; onError: (e: string | null) => void; onMonth: (id: string) => void; onExplain: (c: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const toggle = async () => {
    setBusy(true); onError(null);
    try { onState(await setFeuerprobeOpenCards(!duel.open_cards.mine)); } catch (caught) { onError(message(caught, 'Ging nicht.')); } finally { setBusy(false); }
  };
  const end = async () => {
    setBusy(true); onError(null);
    try { onState(await endFeuerprobeDuel()); setEnding(false); } catch (caught) { onError(message(caught, 'Beenden ging nicht.')); } finally { setBusy(false); }
  };
  const month = duel.month;
  return <Section title="Pakt" chapter="einsatz" onExplain={onExplain}>
    {month && <div className="rounded-2xl px-3 py-2.5" style={{ background: 'rgba(255,247,235,0.03)' }}>
      <p className="text-[11.5px] font-semibold" style={{ color: FAINT }}>Einsatz {month.label}</p>
      <p className="mt-0.5 text-[14px]" style={{ color: month.status === 'steht' ? GOLD : DIM }}>
        {month.status === 'steht' || month.status === 'vorgeschlagen' ? `„${month.stake}“ · ${STAKE_STATUS[month.status]}` : STAKE_STATUS[month.status]}
      </p>
      {!month.open && month.status !== 'steht' && <p className="mt-0.5 text-[11.5px]" style={{ color: FAINT }}>Der nächste Einsatz wird am Monatsanfang festgelegt.</p>}
    </div>}
    {!!duel.months?.length && <ul className="mt-2 space-y-1">
      {duel.months.map((item) => <li key={item.id}>
        <button type="button" onClick={() => onMonth(item.id)} className="tap block w-full rounded-xl px-3 py-2 text-left text-[12.5px]" style={{ background: 'rgba(255,247,235,0.02)' }}>
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate" style={{ color: TEXT }}>{item.label}</span>
            <span className="shrink-0"><span className="forge-number" style={{ color: ME }}>{de(item.mine ?? 0)}</span><span style={{ color: FAINT }}> : </span><span className="forge-number" style={{ color: RIVAL }}>{de(item.theirs ?? 0)}</span></span>
          </span>
          <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: item.winner === 'me' ? ME_HOT : item.winner === 'rival' ? RIVAL : FAINT }}>
            {item.winner === 'me' ? 'gewonnen' : item.winner === 'rival' ? 'verloren' : 'Gleichstand'}{item.stake ? ` · „${item.stake}“` : ' · ohne Einsatz'}
          </span>
        </button>
      </li>)}
    </ul>}
    <button type="button" role="switch" aria-checked={duel.open_cards.mine} disabled={busy} onClick={() => void toggle()} className="tap mt-3 flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left disabled:opacity-60" style={{ background: 'rgba(255,247,235,0.03)' }}>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px]" style={{ color: TEXT }}>Offene Karten</span>
        <span className="block text-[11.5px] leading-snug" style={{ color: DIM }}>{duel.rival.name} sieht deine Kraftwerte in den Bahnen. {duel.open_cards.theirs ? 'Umgekehrt sind die Karten offen.' : 'Umgekehrt noch nicht.'}</span>
      </span>
      <span className="relative h-6 w-10 shrink-0 rounded-full transition-colors" style={{ background: duel.open_cards.mine ? ME : 'rgba(255,247,235,0.12)' }}>
        <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all" style={{ left: duel.open_cards.mine ? 18 : 2 }} />
      </span>
    </button>
    <button type="button" onClick={() => setEnding(true)} className="tap mt-3 text-[12.5px]" style={{ color: FAINT }}>Duell beenden</button>
    <ConfirmDialog open={ending} busy={busy} destructive title="Duell beenden?"
      description={`Das Duell mit ${duel.rival.name} endet sofort für euch beide. Deine Funken, Temperatur und dein Rang bleiben.`}
      confirmLabel="Beenden" onCancel={() => setEnding(false)} onConfirm={() => void end()} />
  </Section>;
}
