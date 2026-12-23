import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Hammer, History, ListChecks, Trash2, Trophy, X } from 'lucide-react';
import { deleteForgeSession, getForgeSessionStory, getForgeSessionStoryTexts } from '../api/api';
import type { ForgeHistoryOverview } from '../api/api';
import PageLoad from '../loading/PageLoad';
import { historyPage, warmOn } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import type { PageData } from '../loading/usePageData';
import { useGoBack } from './navigation';
import ConfirmDialog from './ConfirmDialog';
import ChoiceChips from './forge/ChoiceChips';
import PageHead from './forge/PageHead';
import Collapse from './track/Collapse';
import { useHeightGlide, useRowGlide } from './track/glide';
import SessionStoryPlayer from './sessionStory/SessionStoryPlayer';
import type { StoryCover } from './sessionStory/SessionStorySlides';
import { heatColor } from './forgeSession/heat';
import { DIM, EMBER, EMBER_BORDER, FAINT, HOT, OPTIMAL, TEXT, UNDER } from './forge/workshop';

type Session = ForgeHistoryOverview['sessions'][number];
type RecordSet = ForgeHistoryOverview['records'][number];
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
 * trained days glow by volume, and every session with its records folded inside.
 */
export default function ForgeHistoryPage() {
  const goBack = useGoBack('/forge');
  const page = usePageData(historyPage);
  const count = page.data?.sessions.length;
  return <div className="space-y-4">
    <PageHead title="Verlauf" onBack={goBack} sub={count === undefined ? null : `${count} ${count === 1 ? 'Training' : 'Trainings'}`} />
    <PageLoad id="history" data={page.data} error={page.error} onRetry={page.retry} cards={[36, 430, 24, 72, 72, 72]} className="space-y-4">
      {(data) => (data.sessions.length ? <Archive data={data} page={page} />
        : <div className="card-forge p-8 text-center"><History className="mx-auto" size={23} style={{ color: EMBER }} /><p className="mt-3 text-[14px] font-medium" style={{ color: TEXT }}>Noch kein Verlauf</p><p className="mt-1 text-[12.5px]" style={{ color: DIM }}>Abgeschlossene Trainings erscheinen hier.</p></div>)}
    </PageLoad>
  </div>;
}

function Archive({ data, page }: { data: ForgeHistoryOverview; page: PageData<ForgeHistoryOverview> }) {
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(data.sessions[0].date));
  /** Where the shown month came from: 1 from the right (later), -1 from the left. */
  const [from, setFrom] = useState<1 | -1 | 0>(0);
  const [day, setDay] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [story, setStory] = useState<{ id: string; cover: StoryCover; from: DOMRect } | null>(null);
  const card = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const keepRows = useRowGlide(list);
  useHeightGlide(card, month);

  const planNames = useMemo(() => {
    const names = new Map<string, string>();
    data.sessions.forEach((session) => { if (session.plan_id && !names.has(session.plan_id)) names.set(session.plan_id, session.name); });
    return [...names];
  }, [data]);
  const filtered = useMemo(() => data.sessions.filter((session) => !plan || session.plan_id === plan), [data, plan]);
  const inMonth = useMemo(() => filtered.filter((session) => monthKey(session.date) === month), [filtered, month]);
  const now = totals(inMonth);
  const prior = totals(filtered.filter((session) => monthKey(session.date) === shiftMonth(month, -1)));
  const listed = day ? inMonth.filter((session) => session.date === day) : inMonth;
  const recordsBySession = useMemo(() => {
    const result = new Map<string, RecordSet[]>();
    data.records.forEach((record) => result.set(record.session_id, [...(result.get(record.session_id) ?? []), record]));
    return result;
  }, [data]);
  const earliest = useMemo(() => data.sessions.reduce((first, session) => (monthKey(session.date) < first ? monthKey(session.date) : first), month), [data, month]);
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

  const changeMonth = (by: 1 | -1) => { setFrom(by); setMonth((current) => shiftMonth(current, by)); setDay(null); setOpen(null); };
  const chooseDay = (iso: string) => { keepRows(); setOpen(null); setDay(day === iso ? null : iso); };
  const loadStory = useCallback(() => getForgeSessionStory(story?.id ?? ''), [story?.id]);
  const loadStoryTexts = useCallback(() => getForgeSessionStoryTexts(story?.id ?? ''), [story?.id]);
  const remove = async () => {
    if (!pendingDelete) return;
    setBusy(true); setError(null);
    try {
      await deleteForgeSession(pendingDelete.id);
      keepRows();
      page.update((current) => ({ sessions: current.sessions.filter((item) => item.id !== pendingDelete.id), records: current.records.filter((item) => item.session_id !== pendingDelete.id) }));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gelöscht werden.');
    } finally { setPendingDelete(null); setBusy(false); }
  };

  return <>
    {planNames.length > 1 && <ChoiceChips label="Trainingstag" value={plan} onChange={(value) => { keepRows(); setPlan(value); setDay(null); setOpen(null); }}
      options={[{ id: null as string | null, name: 'Alle' }, ...planNames.map(([id, name]) => ({ id: id as string | null, name }))]} />}
    {error && <p role="alert" className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}

    {/* The month: numbers against the month before, then the glowing calendar. */}
    <section ref={card} className="overflow-hidden rounded-[22px] p-4" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.1), rgba(255,247,235,0.02) 70%)', border: `1px solid ${EMBER_BORDER}` }}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => changeMonth(-1)} disabled={month <= earliest} aria-label="Vorheriger Monat" className="tap hit relative flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ChevronLeft size={19} /></button>
        <h2 className="forge-display min-w-0 flex-1 text-center text-[26px] capitalize" style={{ color: TEXT }}>{monthLabel(month)}</h2>
        <button type="button" onClick={() => changeMonth(1)} disabled={month >= latest} aria-label="Nächster Monat" className="tap hit relative flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ChevronRight size={19} /></button>
      </div>
      <div key={month} className={from ? 'month-in' : undefined} style={{ '--from': `${from * 26}px` } as React.CSSProperties}>
        <dl className="mt-4 grid grid-cols-4 gap-2">
          {[
            ['Trainings', String(now.count), now.count, prior.count],
            ['Volumen', tonnes(now.volume), now.volume, prior.volume],
            ['Zeit', hours(now.minutes), now.minutes, prior.minutes],
            ['Rekorde', String(now.records), now.records, prior.records],
          ].map(([label, value, current, previous]) => <div key={label as string} className="min-w-0">
            <dt className="text-[10.5px]" style={{ color: DIM }}>{label}</dt>
            <dd className="forge-number mt-1 truncate text-[17px]" style={{ color: label === 'Rekorde' && Number(current) > 0 ? HOT : TEXT }}>{value}</dd>
            <dd className="mt-0.5 h-4 text-[10.5px] tabular-nums"><Delta now={current as number} before={previous as number} /></dd>
          </div>)}
        </dl>
        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center" role="group" aria-label="Kalender">
          {WEEKDAYS.map((label) => <span key={label} className="text-[10px] font-medium" style={{ color: FAINT }}>{label}</span>)}
          {Array.from({ length: calendar.lead }, (_, index) => <span key={`lead-${index}`} />)}
          {calendar.days.map((cell) => <button key={cell.iso} type="button" disabled={!cell.trained} onClick={() => chooseDay(cell.iso)}
            aria-label={`${cell.number}.${cell.trained ? ', trainiert' : ''}`} aria-pressed={day === cell.iso}
            className="tap flex aspect-square items-center justify-center rounded-[9px] text-[11.5px] font-semibold tabular-nums"
            style={{
              color: cell.trained ? (cell.heat > 0.75 ? '#2a1205' : '#fff1dc') : 'rgba(242,236,226,0.35)',
              background: cell.trained ? `linear-gradient(160deg, ${heatColor(cell.heat, 0.95)}, ${heatColor(cell.heat * 0.8, 0.7)})` : 'rgba(255,247,235,0.03)',
              boxShadow: cell.trained ? `0 0 ${6 + cell.heat * 10}px ${heatColor(cell.heat, 0.35)}` : 'none',
              border: day === cell.iso ? '2px solid #ffd38f' : cell.iso === today ? '1px solid rgba(255,211,143,0.6)' : '1px solid transparent',
            }}>{cell.number}</button>)}
        </div>
      </div>
    </section>

    <section aria-label="Trainings">
      <div className="mb-2 flex h-9 items-center justify-between px-1">
        <h2 className="text-[16px] font-semibold" style={{ color: TEXT }}>{day ? dayLabel(day) : 'Trainings'}</h2>
        {day && <button type="button" onClick={() => chooseDay(day)} className="tap hit forge-fade-in relative flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium" style={{ color: HOT, background: 'rgba(255,154,60,0.08)' }}><X size={13} />Ganzer Monat</button>}
      </div>
      {listed.length ? <ul ref={list} className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${EMBER_BORDER}` }}>
        {listed.map((session, index) => <SessionRow key={session.id} session={session} records={recordsBySession.get(session.id) ?? []} first={index === 0} open={open === session.id}
          onToggle={() => setOpen(open === session.id ? null : session.id)}
          onStory={(from) => setStory({ id: session.id, from, cover: { name: session.name, volume: session.volume_kg, minutes: session.minutes, sets: session.sets, reps: 0, records: null, headline: '' } })}
          onDelete={() => setPendingDelete(session)} />)}
      </ul> : <p className="rounded-2xl p-6 text-center text-[12.5px]" style={{ color: DIM, border: `1px dashed ${EMBER_BORDER}` }}>In diesem Monat kein Training.</p>}
    </section>

    <ConfirmDialog open={Boolean(pendingDelete)} busy={busy} destructive title="Training löschen?" description={pendingDelete ? `„${pendingDelete.name}“ vom ${dayLabel(pendingDelete.date)} wird dauerhaft aus dem Verlauf entfernt.` : ''} confirmLabel="Löschen" onCancel={() => setPendingDelete(null)} onConfirm={() => void remove()} />
    {story && <SessionStoryPlayer cover={story.cover} from={story.from} load={loadStory} loadTexts={loadStoryTexts} onClose={() => setStory(null)} />}
  </>;
}

/** One session: the line with its numbers, unfolded with its records and what can be done with it. */
function SessionRow({ session, records, first, open, onToggle, onStory, onDelete }: { session: Session; records: RecordSet[]; first: boolean; open: boolean; onToggle: () => void; onStory: (from: DOMRect) => void; onDelete: () => void }) {
  const navigate = useNavigate();
  const action = 'tap flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[13px] font-semibold';
  return <li data-row={session.id} style={{ borderTop: first ? 'none' : `1px solid ${EMBER_BORDER}`, background: open ? 'rgba(255,154,60,0.05)' : 'rgba(255,247,235,0.02)', transition: 'background-color 0.2s ease-out' }}>
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
      <span className="w-[54px] shrink-0 text-[11.5px] leading-tight" style={{ color: DIM }}>{dayLabel(session.date)}</span>
      <span className="min-w-0 flex-1">
        <span className="forge-display line-clamp-2 text-[20px]" style={{ color: open ? HOT : TEXT }}>{session.name}</span>
        <span className="block text-[11.5px] tabular-nums" style={{ color: DIM }}>{session.minutes} Min. · {tonnes(session.volume_kg)} · {session.sets} Sätze</span>
      </span>
      {session.records > 0 && <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold" style={{ color: EMBER }} aria-label={`${session.records} Rekorde`}><Trophy size={13} />{session.records}</span>}
      <ChevronDown size={17} className="shrink-0" style={{ color: DIM, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)' }} />
    </button>
    <Collapse open={open}><div className="px-4 pb-4">
      {records.length > 0 && <ul className="mb-3 space-y-2" aria-label="Rekorde">
        {records.map((record) => <li key={record.exercise} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,154,60,0.07)' }}>
          <Trophy size={14} className="shrink-0" style={{ color: EMBER }} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[13px] font-semibold leading-snug" style={{ color: TEXT }}>{record.exercise}</span>
            <span className="block text-[11.5px] tabular-nums" style={{ color: DIM }}>Maximum {kg(record.e1rm_kg)} kg (+{kg(Math.round((record.e1rm_kg - record.previous_e1rm_kg) * 10) / 10)})</span>
          </span>
          <span className="forge-number shrink-0 text-[16px]" style={{ color: HOT }}>{record.weight_kg ? `${kg(record.weight_kg)} × ${record.reps}` : `${record.reps} Wdh.`}</span>
        </li>)}
      </ul>}
      <div className="flex gap-2">
        <button type="button" {...warmOn(`/forge/session/${session.id}`)} onClick={() => navigate(`/forge/session/${session.id}`)} className={action} style={{ color: HOT, background: 'rgba(255,154,60,0.12)' }}><ListChecks size={16} />Alle Sätze</button>
        <button type="button" onClick={(event) => onStory(event.currentTarget.getBoundingClientRect())} className={action} style={{ color: HOT, background: 'rgba(255,154,60,0.12)' }}><Hammer size={16} />Story</button>
        <button type="button" onClick={onDelete} aria-label="Training löschen" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.09)' }}><Trash2 size={16} /></button>
      </div>
    </div></Collapse>
  </li>;
}
