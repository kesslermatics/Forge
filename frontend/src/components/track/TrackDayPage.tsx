import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, ChevronDown, ChevronLeft, ChevronRight, Loader2, Plus, Settings2 } from 'lucide-react';
import {
  createMealSlot, deleteTrackEntry, updateTrackEntry,
  type MealSlot, type TrackEntry,
} from '../../api/api';
import PageLoad from '../../loading/PageLoad';
import { foodDayPage, warmOn } from '../../loading/pages';
import type { FoodDay } from '../../loading/pages';
import { loadPage, usePageData } from '../../loading/usePageData';
import { useQuickWrites } from './quickAdd';
import { haptic } from '../navigation';
import MealSlotsSheet from './MealSlotsSheet';
import EntryEditSheet from './EntryEditSheet';
import { DayBudgetCard } from './Budget';
import { MacroPills, SlotIcon } from './shared';
import Collapse from './Collapse';
import CraveInboxBanner from './CraveInboxBanner';
import { BORDER, CARBS, DIM, FAINT, FAT, GOLD_METAL, ON_GOLD, PROTEIN, SAND, SLOT_SUGGESTIONS, TEXT, berlinToday, clearTrackFlash, dayLabel, fmt, fmtAmount, isValidIsoDate, shiftDate, timeLabel } from './trackUtils';

interface FeedGroup { id: string; name: string; kcal: number; entries: TrackEntry[] }

/** Entries grouped by meal in the user's slot order; food without a meal comes last. */
function feedGroups(slots: MealSlot[], entries: TrackEntry[]): FeedGroup[] {
  const groups: FeedGroup[] = [...slots.map((slot) => ({ id: slot.id, name: slot.name, kcal: 0, entries: [] as TrackEntry[] })),
  { id: 'unassigned', name: 'Ohne Mahlzeit', kcal: 0, entries: [] }];
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const entry of entries) {
    const group = byId.get(entry.slot_id ?? 'unassigned') ?? byId.get('unassigned')!;
    group.entries.push(entry);
    group.kcal += entry.kcal;
  }
  return groups.filter((group) => group.entries.length > 0);
}

/** Thin protein/carbs/fat bar, weighted by energy. */
function MacroBar({ entry }: { entry: TrackEntry }) {
  const parts = [
    { value: entry.protein * 4, color: PROTEIN },
    { value: entry.carbs * 4, color: CARBS },
    { value: entry.fat * 9, color: FAT },
  ];
  const total = parts.reduce((acc, part) => acc + part.value, 0) || 1;
  return <span className="mt-1.5 flex h-1 w-16 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.07)' }} aria-hidden="true">
    {parts.map((part, index) => <span key={index} style={{ width: `${(part.value / total) * 100}%`, background: part.color }} />)}
  </span>;
}

/** Way to the evaluations (weeks, macros, top foods) at the end of the tracking page. */
function StatsLink({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="card-forge tap flex w-full items-center gap-3 p-3.5 text-left">
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ color: SAND, background: 'rgba(239,192,98,0.1)' }}><BarChart3 size={19} /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold" style={{ color: TEXT }}>Statistik</span>
      <span className="mt-0.5 block text-[12px]" style={{ color: DIM }}>Wochen, Makros, Mahlzeiten, Top-Lebensmittel</span>
    </span>
    <ChevronRight size={16} className="shrink-0" style={{ color: DIM }} />
  </button>;
}

/** The shape of the page before it was ever open: the budget, then the meals. */
const FIRST_CARDS = [176, 98, 98, 98];

export default function TrackDayPage() {
  const [params, setParams] = useSearchParams();
  const date = isValidIsoDate(params.get('date')) ? params.get('date')! : berlinToday();
  const page = usePageData(foodDayPage(date));
  // A product added from this page's edit sheet has no meal page to show its toast.
  useEffect(() => { clearTrackFlash(); }, []);
  // The day before is the one looked at next: it is there before the arrow is pressed.
  const shown = page.data?.day.date === date;
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => { void loadPage(foodDayPage(shiftDate(date, -1))).catch(() => undefined); }, 800);
    return () => window.clearTimeout(timer);
  }, [shown, date]);

  const setDate = (value: string) => { haptic('tap'); setParams(value === berlinToday() ? {} : { date: value }, { replace: true }); };

  return <div className="fuel space-y-4 pb-6">
    <header className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold" style={{ color: SAND }}>Ernährung</p>
        <h1 className="forge-display truncate text-[32px]" style={{ color: TEXT }}>{dayLabel(date)}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => setDate(shiftDate(date, -1))} aria-label="Vorheriger Tag" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: SAND, background: 'rgba(255,247,235,0.05)' }}><ChevronLeft size={19} /></button>
        <button type="button" onClick={() => setDate(shiftDate(date, 1))} disabled={date >= berlinToday()} aria-label="Nächster Tag" className="tap flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25 relative hit" style={{ color: SAND, background: 'rgba(255,247,235,0.05)' }}><ChevronRight size={19} /></button>
      </div>
    </header>
    <Collapse open={date !== berlinToday()}><button type="button" onClick={() => setDate(berlinToday())} className="tap -mt-2 text-[12px] font-medium" style={{ color: SAND }}>Zu heute springen</button></Collapse>
    <PageLoad id="food" data={page.data} error={page.error} onRetry={page.retry} cards={FIRST_CARDS}>
      {(loaded) => <DayBody data={loaded} date={loaded.day.date} change={page.update} reload={page.reload} />}
    </PageLoad>
  </div>;
}

/** The budget of the day and its meals. */
function DayBody({ data, date, change, reload }: { data: FoodDay; date: string; change: (next: (current: FoodDay) => FoodDay) => void; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const { day, slots, entries } = data;
  const [error, setError] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [editing, setEditing] = useState<TrackEntry | null>(null);
  // Meals whose foods are unfolded on this page.
  const [unfolded, setUnfolded] = useState<Set<string>>(() => new Set());
  const toggleMeal = (id: string) => {
    haptic('tap');
    setUnfolded((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  };
  const slotUrl = (slotId: string) => `/nutrition/track/${slotId}${date === berlinToday() ? '' : `?date=${date}`}`;
  const openSlot = (slotId: string) => { haptic('tap'); navigate(slotUrl(slotId)); };

  const quickCreate = async (name: string) => {
    setCreating(name); setError(null);
    try {
      const created = await createMealSlot(name);
      haptic('success');
      change((current) => ({ ...current, slots: [...current.slots, created] }));
      await reload();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Mahlzeit konnte nicht angelegt werden.');
    } finally { setCreating(null); }
  };

  const removeEntry = async (entry: TrackEntry) => {
    setEditing(null);
    change((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== entry.id) }));
    try { await deleteTrackEntry(entry.id); haptic('delete'); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Löschen fehlgeschlagen.'); }
    void reload();
  };

  // Something said on Home arrives while this page is already open.
  useQuickWrites(() => void reload());

  const groups = feedGroups(slots, entries);
  const foodsOf = new Map(groups.map((group) => [group.id, group.entries]));
  // One card per meal, plus "Ohne Mahlzeit" when something was tracked without one.
  const meals = [
    ...day.slots.map((slot) => ({ id: slot.id, name: slot.name, totals: slot.totals, count: slot.entry_count })),
    ...(day.unassigned.entry_count > 0 ? [{ id: 'unassigned', name: 'Ohne Mahlzeit', totals: day.unassigned.totals, count: day.unassigned.entry_count }] : []),
  ];

  return <>
    <CraveInboxBanner initial={{ items: data.inbox, slots }} />
    <Collapse open={Boolean(error)}><div className="pb-4"><p role="alert" className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p></div></Collapse>
    <div className="space-y-4">
      <DayBudgetCard date={date} totals={day.totals} goals={day.goals} entryCount={day.entry_count} />

      {slots.length > 0 ? <section className="space-y-2">
        {meals.map((meal, index) => {
          const foods = foodsOf.get(meal.id) ?? [];
          const open = unfolded.has(meal.id);
          return <div key={meal.id} className="card-forge forge-anim overflow-hidden" style={{ animationDelay: `${0.08 + index * 0.04}s` }}>
            <button type="button" onClick={() => openSlot(meal.id)} {...warmOn(slotUrl(meal.id))} className="tap flex w-full items-center gap-3 p-3.5 text-left">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ color: SAND, background: 'rgba(239,192,98,0.1)' }}><SlotIcon name={meal.id === 'unassigned' ? '' : meal.name} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold" style={{ color: TEXT }}>{meal.name}</span>
                {meal.count ? <span className="mt-1 block"><MacroPills compact totals={meal.totals} /></span>
                  : <span className="mt-0.5 block text-[12px]" style={{ color: DIM }}>Noch nichts getrackt</span>}
              </span>
              <span className="shrink-0 text-right">
                {meal.count ? <span className="block text-[16px] font-semibold tabular-nums" style={{ color: TEXT }}>{fmt(meal.totals.kcal)}<span className="ml-0.5 text-[10px] font-normal" style={{ color: DIM }}>kcal</span></span>
                  : <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ color: ON_GOLD, background: GOLD_METAL }}><Plus size={16} /></span>}
              </span>
              {meal.count > 0 && <ChevronRight size={16} className="shrink-0" style={{ color: DIM }} />}
            </button>
            {foods.length > 0 && <>
              <button type="button" onClick={() => toggleMeal(meal.id)} aria-expanded={open}
                className="tap flex w-full items-center justify-center gap-1 py-2 text-[11.5px] font-medium" style={{ color: DIM, borderTop: `1px solid ${BORDER}` }}>
                {foods.length} Lebensmittel
                <ChevronDown size={14} style={{ color: SAND, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
              </button>
              {/* Timeline: a hairline links the foods of one meal. */}
              <Collapse open={open}><ul className="relative pb-2">
                <span className="absolute bottom-4 left-[29px] top-1 w-px" style={{ background: `linear-gradient(${SAND}55, ${SAND}08)` }} aria-hidden="true" />
                {foods.map((entry) => <li key={entry.id}>
                  <button type="button" onClick={() => { haptic('tap'); setEditing(entry); }} className="tap relative flex w-full items-start gap-3 py-2 pl-[25px] pr-4 text-left">
                    <span className="relative z-10 mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: '#1d1913', border: `2px solid ${SAND}` }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium" style={{ color: TEXT }}>{entry.name}</span>
                      <span className="mt-0.5 block truncate text-[11.5px] tabular-nums" style={{ color: DIM }}>
                        {fmtAmount(entry.amount)} {entry.unit}{entry.brand ? ` · ${entry.brand}` : ''}
                      </span>
                      <MacroBar entry={entry} />
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[14px] font-semibold tabular-nums" style={{ color: TEXT }}>{fmt(entry.kcal)}<span className="ml-0.5 text-[10px] font-normal" style={{ color: DIM }}>kcal</span></span>
                      <span className="mt-0.5 block text-[10.5px] tabular-nums" style={{ color: FAINT }}>{timeLabel(entry.logged_at)}</span>
                    </span>
                  </button>
                </li>)}
              </ul></Collapse>
            </>}
          </div>;
        })}
        <div className="flex justify-center pt-1">
          <button type="button" onClick={() => { haptic('tap'); setManageOpen(true); }} className="tap flex h-10 items-center gap-2 rounded-full px-4 text-[12px] font-medium relative hit" style={{ color: DIM, border: `1px solid ${BORDER}` }}><Settings2 size={14} style={{ color: SAND }} />Mahlzeiten bearbeiten</button>
        </div>
        <StatsLink onClick={() => { haptic('tap'); navigate('/nutrition'); }} />
      </section> : <section className="card-forge forge-anim forge-d2 p-5">
        <h2 className="text-[17px] font-semibold" style={{ color: TEXT }}>Wie teilst du deinen Tag ein?</h2>
        <p className="mt-1 text-[12px] leading-relaxed" style={{ color: DIM }}>Lege deine Mahlzeiten einmal an, zum Beispiel Frühstück oder Pre-Workout. Du kannst sie jederzeit umbenennen oder löschen.</p>
        <div className="mt-4 flex flex-wrap gap-2">{SLOT_SUGGESTIONS.map((item) => <button key={item} type="button" disabled={creating !== null} onClick={() => void quickCreate(item)} className="tap flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] disabled:opacity-50 relative hit" style={{ color: TEXT, background: 'rgba(255,247,235,0.05)', border: `1px solid ${BORDER}` }}>{creating === item ? <Loader2 size={13} className="animate-spin" style={{ color: SAND }} /> : <span style={{ color: SAND }}><SlotIcon name={item} size={14} /></span>}{item}</button>)}</div>
        <button type="button" onClick={() => setManageOpen(true)} className="tap mt-3 text-[12px] font-medium" style={{ color: SAND }}>Eigene Mahlzeit anlegen</button>
      </section>}
      {slots.length === 0 && <StatsLink onClick={() => { haptic('tap'); navigate('/nutrition'); }} />}
    </div>

    {manageOpen && <MealSlotsSheet slots={slots} onChange={(next) => change((current) => ({ ...current, slots: next }))} onStored={() => void reload()} onClose={() => setManageOpen(false)} />}
    {editing && <EntryEditSheet
      entry={editing}
      onClose={() => setEditing(null)}
      onOpenFood={() => {
        setEditing(null);
        navigate(`/nutrition/food/${editing.source}/${encodeURIComponent(editing.source_id)}?slot=${editing.slot_id ?? 'unassigned'}${date === berlinToday() ? '' : `&date=${date}`}`, { replace: true });
      }}
      onDelete={() => void removeEntry(editing)}
      onSave={async (amount) => {
        const updated = await updateTrackEntry(editing.id, amount);
        haptic('success');
        change((current) => ({ ...current, entries: current.entries.map((item) => item.id === updated.id ? updated : item) }));
        setEditing(null);
        void reload();
      }}
    />}
  </>;
}
