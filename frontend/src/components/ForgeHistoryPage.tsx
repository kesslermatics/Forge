import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Hammer, History, Loader2, MoreHorizontal, Trash2, Trophy, X } from 'lucide-react';
import { deleteForgeSession, getForgeHistoryOverview, getForgeSessionStory, getForgeSessionStoryTexts } from '../api/api';
import type { ForgeHistoryOverview } from '../api/api';
import { useGoBack } from './navigation';
import ConfirmDialog from './ConfirmDialog';
import ForgeSheet from './ForgeSheet';
import SessionStoryPlayer from './sessionStory/SessionStoryPlayer';
import type { StoryCover } from './sessionStory/SessionStorySlides';
import { heatColor } from './forgeSession/heat';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, OPTIMAL, TEXT, UNDER } from './forge/workshop';

type Session = ForgeHistoryOverview['sessions'][number];
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (key: string) => new Date(`${key}-15T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const shiftMonth = (key: string, by: number) => {
  const date = new Date(`${key}-15T12:00:00`);
  date.setMonth(date.getMonth() + by);
  return date.toISOString().slice(0, 7);
};
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const tonnes = (kg: number) => (kg >= 10000 ? `${(kg / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} t` : `${kg.toLocaleString('de-DE')} kg`);
const hours = (minutes: number) => (minutes >= 60 ? `${(minutes / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })} h` : `${minutes} Min.`);
const kg = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: value % 1 ? 2 : 0 });

function totals(sessions: Session[]) {
  return {
    count: sessions.length,
    volume: sessions.reduce((sum, item) => sum + item.volume_kg, 0),
    minutes: sessions.reduce((sum, item) => sum + item.minutes, 0),
    records: sessions.reduce((sum, item) => sum + item.records, 0),
  };
}

function Delta({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const change = ((now - before) / before) * 100;
  if (Math.abs(change) < 1) return <span style={{ color: FAINT }}>wie Vormonat</span>;
  return <span style={{ color: change > 0 ? OPTIMAL : UNDER }}>{change > 0 ? '+' : '−'}{Math.round(Math.abs(change))} %</span>;
}

/**
 * The training archive. A month at a time: its numbers against the month before, a calendar in which
 * trained days glow by volume, the records set, and every session with the way back into its story.
 */
export default function ForgeHistoryPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/forge');
  const [data, setData] = useState<ForgeHistoryOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [menu, setMenu] = useState<Session | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [story, setStory] = useState<{ id: string; cover: StoryCover } | null>(null);

  useEffect(() => {
    getForgeHistoryOverview()
      .then((loaded) => { setData(loaded); if (loaded.sessions[0]) setMonth(monthKey(loaded.sessions[0].date)); })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Verlauf konnte nicht geladen werden.'));
  }, []);

  const planNames = useMemo(() => {
    const names = new Map<string, string>();
    (data?.sessions ?? []).forEach((session) => { if (session.plan_id && !names.has(session.plan_id)) names.set(session.plan_id, session.name); });
    return [...names];
  }, [data]);
  const filtered = useMemo(() => (data?.sessions ?? []).filter((session) => !plan || session.plan_id === plan), [data, plan]);
  const inMonth = filtered.filter((session) => monthKey(session.date) === month);
  const before = filtered.filter((session) => monthKey(session.date) === shiftMonth(month, -1));
  const now = totals(inMonth);
  const prior = totals(before);
  const listed = day ? inMonth.filter((session) => session.date === day) : inMonth;
  const records = (data?.records ?? []).filter((record) => monthKey(record.date) === month && (!plan || filtered.some((session) => session.id === record.session_id)));
  const months = useMemo(() => [...new Set((data?.sessions ?? []).map((session) => monthKey(session.date)))].sort(), [data]);
  const earliest = months[0] ?? month;
  const latest = new Date().toISOString().slice(0, 7);

  // Calendar: Monday-first grid of the month; a day's heat is its volume against the heaviest day of the month.
  const calendar = useMemo(() => {
    const first = new Date(`${month}-01T12:00:00`);
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    const volumeByDay = new Map<string, number>();
    inMonth.forEach((session) => volumeByDay.set(session.date, (volumeByDay.get(session.date) ?? 0) + session.volume_kg));
    const max = Math.max(1, ...volumeByDay.values());
    return { lead, days: Array.from({ length: daysIn }, (_, index) => {
      const iso = `${month}-${String(index + 1).padStart(2, '0')}`;
      const volume = volumeByDay.get(iso) ?? 0;
      return { iso, number: index + 1, heat: volume ? 0.35 + (volume / max) * 0.65 : 0, trained: volumeByDay.has(iso) };
    }) };
  }, [month, inMonth]);
  const today = new Date().toISOString().slice(0, 10);

  const changeMonth = (by: number) => { setMonth((current) => shiftMonth(current, by)); setDay(null); };
  const loadStory = useCallback(() => getForgeSessionStory(story?.id ?? ''), [story?.id]);
  const loadStoryTexts = useCallback(() => getForgeSessionStoryTexts(story?.id ?? ''), [story?.id]);
  const remove = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteForgeSession(pendingDelete.id);
      setData((current) => current && { sessions: current.sessions.filter((item) => item.id !== pendingDelete.id), records: current.records.filter((item) => item.session_id !== pendingDelete.id) });
      setPendingDelete(null);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gelöscht werden.');
    } finally { setBusy(false); }
  };

  if (!data && !error) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;

  return <div className="space-y-4 forge-anim">
    <header className="flex items-center gap-3">
      <button type="button" onClick={goBack} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Zurück" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1">
        <h1 className="forge-display text-[34px]" style={{ color: TEXT }}>Verlauf</h1>
        <p className="text-[12px] tabular-nums" style={{ color: DIM }}>{data?.sessions.length ?? 0} abgeschlossene Trainings</p>
      </div>
    </header>
    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    {data && !data.sessions.length && <div className="card-forge p-8 text-center"><History className="mx-auto" size={23} style={{ color: EMBER }} /><p className="mt-3 text-[14px] font-medium" style={{ color: TEXT }}>Noch kein Verlauf</p><p className="mt-1 text-[12px]" style={{ color: DIM }}>Abgeschlossene Trainings erscheinen hier.</p></div>}

    {data && data.sessions.length > 0 && <>
      {planNames.length > 1 && <div className="rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
        <button type="button" onClick={() => setPlanOpen(!planOpen)} aria-expanded={planOpen} className="tap flex min-h-11 w-full items-center gap-2 px-4 text-left text-[13px]">
          <span style={{ color: DIM }}>Trainingstag:</span><span className="min-w-0 flex-1 truncate font-medium" style={{ color: HOT }}>{plan ? planNames.find(([id]) => id === plan)?.[1] : 'Alle'}</span>
          <ChevronDown size={16} style={{ color: DIM, transform: planOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
        </button>
        {planOpen && <div className="forge-expand pb-1.5" role="radiogroup" aria-label="Trainingstag">
          {[[null, 'Alle'] as [string | null, string], ...planNames].map(([id, name]) => {
            const selected = plan === id;
            return <button key={id ?? 'all'} type="button" role="radio" aria-checked={selected} onClick={() => { setPlan(id); setPlanOpen(false); setDay(null); }}
              className="tap flex min-h-11 w-full items-center gap-3 px-4 text-left text-[13px]" style={{ color: selected ? HOT : TEXT }}>
              <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ border: `1.5px solid ${selected ? EMBER : 'rgba(242,236,226,0.3)'}` }}>{selected && <span className="h-2 w-2 rounded-full" style={{ background: EMBER }} />}</span>{name}
            </button>;
          })}
        </div>}
      </div>}

      {/* The month: numbers against the month before, then the glowing calendar. */}
      <section className="rounded-[22px] p-4" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.1), rgba(255,247,235,0.02) 70%)', border: `1px solid ${EMBER_BORDER}` }}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => changeMonth(-1)} disabled={month <= earliest} aria-label="Vorheriger Monat" className="tap flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ChevronLeft size={19} /></button>
          <h2 className="forge-display min-w-0 flex-1 text-center text-[26px] capitalize" style={{ color: TEXT }}>{monthLabel(month)}</h2>
          <button type="button" onClick={() => changeMonth(1)} disabled={month >= latest} aria-label="Nächster Monat" className="tap flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25 relative hit" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ChevronRight size={19} /></button>
        </div>
        <dl className="mt-4 grid grid-cols-4 gap-2">
          {[
            ['Trainings', String(now.count), now.count, prior.count],
            ['Volumen', tonnes(now.volume), now.volume, prior.volume],
            ['Zeit', hours(now.minutes), now.minutes, prior.minutes],
            ['Rekorde', String(now.records), now.records, prior.records],
          ].map(([label, value, current, previous]) => <div key={label as string} className="min-w-0">
            <dt className="text-[10.5px]" style={{ color: DIM }}>{label}</dt>
            <dd className="forge-number mt-1 truncate text-[17px]" style={{ color: label === 'Rekorde' && Number(current) > 0 ? HOT : TEXT }}>{value}</dd>
            <dd className="mt-0.5 text-[10.5px] tabular-nums"><Delta now={current as number} before={previous as number} /></dd>
          </div>)}
        </dl>
        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center" role="grid" aria-label="Kalender">
          {WEEKDAYS.map((label) => <span key={label} className="text-[10px] font-medium" style={{ color: FAINT }}>{label}</span>)}
          {Array.from({ length: calendar.lead }, (_, index) => <span key={`lead-${index}`} />)}
          {calendar.days.map((cell) => <button key={cell.iso} type="button" disabled={!cell.trained} onClick={() => setDay(day === cell.iso ? null : cell.iso)}
            aria-label={`${cell.number}.${cell.trained ? ', trainiert' : ''}`} aria-pressed={day === cell.iso}
            className="tap flex aspect-square items-center justify-center rounded-[9px] text-[11.5px] font-semibold tabular-nums"
            style={{
              color: cell.trained ? (cell.heat > 0.75 ? '#2a1205' : '#fff1dc') : 'rgba(242,236,226,0.35)',
              background: cell.trained ? `linear-gradient(160deg, ${heatColor(cell.heat, 0.95)}, ${heatColor(cell.heat * 0.8, 0.7)})` : 'rgba(255,247,235,0.03)',
              boxShadow: cell.trained ? `0 0 ${6 + cell.heat * 10}px ${heatColor(cell.heat, 0.35)}` : 'none',
              border: day === cell.iso ? '2px solid #ffd38f' : cell.iso === today ? '1px solid rgba(255,211,143,0.6)' : '1px solid transparent',
            }}>{cell.number}</button>)}
        </div>
      </section>

      {records.length > 0 && <section aria-label="Rekorde">
        <h2 className="mb-2 flex items-center gap-1.5 px-1 text-[16px] font-semibold" style={{ color: TEXT }}><Trophy size={16} style={{ color: EMBER }} />Rekorde im {monthLabel(month).split(' ')[0]}</h2>
        <ul className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
          {records.map((record, index) => <li key={`${record.session_id}-${record.exercise}`} className="flex items-center gap-3 px-4 py-3" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,154,60,0.04)' }}>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug" style={{ color: TEXT }}>{record.exercise}</span>
              <span className="block text-[11.5px] tabular-nums" style={{ color: DIM }}>{dayLabel(record.date)} · Maximum {kg(record.e1rm_kg)} kg (+{kg(Math.round((record.e1rm_kg - record.previous_e1rm_kg) * 10) / 10)})</span>
            </span>
            <span className="forge-number shrink-0 text-[17px]" style={{ color: HOT }}>{record.weight_kg ? `${kg(record.weight_kg)} × ${record.reps}` : `${record.reps} Wdh.`}</span>
          </li>)}
        </ul>
      </section>}

      <section aria-label="Trainings">
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="text-[16px] font-semibold" style={{ color: TEXT }}>{day ? dayLabel(day) : 'Trainings'}</h2>
          {day && <button type="button" onClick={() => setDay(null)} className="tap flex items-center gap-1 text-[12px]" style={{ color: FAINT }}><X size={13} />ganzer Monat</button>}
        </div>
        {listed.length ? <ul className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
          {listed.map((session, index) => <li key={session.id} className="flex items-center" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
            <button type="button" onClick={() => navigate(`/forge/session/${session.id}`)} className="tap flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
              <span className="w-[58px] shrink-0 text-[11.5px] leading-tight" style={{ color: DIM }}>{dayLabel(session.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="forge-display line-clamp-2 text-[20px]" style={{ color: TEXT }}>{session.name}</span>
                <span className="block text-[11.5px] tabular-nums" style={{ color: DIM }}>{session.minutes} Min. · {tonnes(session.volume_kg)} · {session.sets} Sätze</span>
              </span>
              {session.records > 0 && <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold" style={{ color: EMBER }} aria-label={`${session.records} Rekorde`}><Trophy size={13} />{session.records}</span>}
            </button>
            <button type="button" onClick={() => setMenu(session)} aria-label={`Aktionen für ${session.name}`} className="tap flex h-12 w-11 shrink-0 items-center justify-center" style={{ color: DIM }}><MoreHorizontal size={18} /></button>
          </li>)}
        </ul> : <p className="rounded-2xl p-6 text-center text-[12.5px]" style={{ color: DIM, border: `1px dashed ${EMBER_BORDER}` }}>In diesem Monat kein Training.</p>}
      </section>
    </>}

    {menu && <ForgeSheet label="Aktionen" onClose={() => setMenu(null)}>
      <div className="flex items-center justify-between pb-3"><p className="min-w-0 truncate text-[15px] font-semibold" style={{ color: TEXT }}>{menu.name} · {dayLabel(menu.date)}</p><button type="button" onClick={() => setMenu(null)} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={18} /></button></div>
      <div className="space-y-1.5">
        <button type="button" onClick={() => { setStory({ id: menu.id, cover: { name: menu.name, volume: menu.volume_kg, minutes: menu.minutes, sets: menu.sets, reps: 0, records: null, headline: '' } }); setMenu(null); }}
          className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${EMBER_BORDER}`, color: TEXT }}><Hammer size={18} style={{ color: EMBER }} /><span className="text-[14px] font-medium">Trainings-Story ansehen</span></button>
        <button type="button" onClick={() => { setPendingDelete(menu); setMenu(null); }}
          className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${EMBER_BORDER}`, color: '#fca5a5' }}><Trash2 size={18} /><span className="text-[14px] font-medium">Training löschen</span></button>
      </div>
    </ForgeSheet>}

    <ConfirmDialog open={Boolean(pendingDelete)} busy={busy} destructive title="Training löschen?" description={pendingDelete ? `„${pendingDelete.name}“ vom ${dayLabel(pendingDelete.date)} wird dauerhaft aus dem Verlauf entfernt.` : ''} confirmLabel="Löschen" onCancel={() => setPendingDelete(null)} onConfirm={() => void remove()} />
    {story && <SessionStoryPlayer cover={story.cover} load={loadStory} loadTexts={loadStoryTexts} onClose={() => setStory(null)} />}
  </div>;
}
