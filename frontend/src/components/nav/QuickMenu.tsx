import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Camera, ChevronRight, Dumbbell, History, Images, ListTree, MessageSquare, UtensilsCrossed } from 'lucide-react';
import { startForgeSession } from '../../api/api';
import type { ForgeToday, MealSlot } from '../../api/api';
import { foodDayPage, nextTraining } from '../../loading/pages';
import { peekFresh } from '../../loading/fresh';
import { loadPage } from '../../loading/usePageData';
import type { FoodDay } from '../../loading/pages';
import { berlinToday } from '../track/trackUtils';
import { haptic, useBackDismiss } from '../navigation';
import type { TabId } from './tabs';

const TEXT = '#f2efe9';
const DIM = 'rgba(242,239,233,0.55)';
const LINE = 'rgba(255,255,255,0.07)';

const COACH_QUESTIONS = ['Wie war meine Woche?', 'Wie lief mein letztes Training?', 'Was kann ich heute noch essen?'];

const SLOTS_KEY = 'forge.slot-count';
const expectedSlots = () => Number(localStorage.getItem(SLOTS_KEY)) || 4;

type Row = { key: string; label: string; detail?: string; icon: React.ReactNode; strong?: boolean; run: () => void | Promise<void> };

/**
 * Long press on a tab: the two or three things you most often want there, one tap away.
 * Starting a training is a row here, never the long press itself, so a slip cannot start a session.
 */
export default function QuickMenu({ tab, color, anchorX, session, onClose }: {
  tab: TabId;
  color: string;
  /** Horizontal centre of the pressed tab, in px. */
  anchorX: number;
  session: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  // null: asked for and not there.
  const [today, setToday] = useState<ForgeToday | null | undefined>(() => peekFresh<ForgeToday>(nextTraining.key));
  const [slots, setSlots] = useState<MealSlot[] | null>(() => peekFresh<FoodDay>(foodDayPage(berlinToday()).key)?.slots ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useBackDismiss(onClose);

  useEffect(() => {
    if (tab === 'plan' && !session) loadPage(nextTraining).then(setToday).catch(() => setToday(null));
    if (tab === 'fuel') loadPage(foodDayPage(berlinToday())).then((food) => setSlots(food.slots)).catch(() => setSlots([]));
  }, [tab, session]);

  // The target replaces the menu's own history entry, so back leads to the page the menu was opened on.
  const go = (to: string) => { navigate(to, { replace: true }); onClose(); };

  const rows: Row[] = [];
  if (tab === 'home') {
    // A running session lives on Home; progress too: the photo rows.
    if (session) rows.push({ key: 'continue', label: 'Training fortsetzen', detail: session.name, icon: <Dumbbell size={17} />, strong: true, run: () => go(`/forge/session/${session.id}`) });
    rows.push({ key: 'camera', label: 'Foto machen', icon: <Camera size={17} />, strong: !session, run: () => go('/forge/progress?camera=1') });
    rows.push({ key: 'photos', label: 'Alle Fotos', icon: <Images size={17} />, run: () => go('/forge/progress') });
  }
  if (tab === 'plan') {
    if (!session && today?.routine && today.routine.plan_type !== 'course') {
      const routine = today.routine;
      rows.push({
        key: 'start', label: `${routine.name} starten`, detail: today.mode === 'rotation' ? 'Als Nächstes' : 'Heute dran', icon: <Dumbbell size={17} />, strong: true,
        run: async () => {
          setBusy('start'); setError(null);
          try {
            const started = await startForgeSession(routine.id, today.program?.id);
            haptic('success');
            go(`/forge/session/${started.id}?prepare=1`);
          } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : 'Training konnte nicht gestartet werden.');
            setBusy(null);
          }
        },
      });
    }
    rows.push({ key: 'exercises', label: 'Übungen', icon: <ListTree size={17} />, run: () => go('/forge/exercises') });
    rows.push({ key: 'history', label: 'Verlauf', icon: <History size={17} />, run: () => go('/forge/history') });
  }
  if (tab === 'coach') COACH_QUESTIONS.forEach((question) => rows.push({ key: question, label: question, icon: <MessageSquare size={17} />, run: () => go(`/chat?ask=${encodeURIComponent(question)}`) }));
  if (tab === 'fuel') {
    (slots ?? []).forEach((slot) => rows.push({ key: slot.id, label: slot.name, detail: 'eintragen', icon: <UtensilsCrossed size={17} />, run: () => go(`/nutrition/track/${slot.id}`) }));
    rows.push({ key: 'stats', label: 'Statistik', icon: <BarChart3 size={17} />, run: () => go('/nutrition') });
  }
  // What is still on its way comes in at the top: the rows below keep their place under the finger.
  const waiting = tab === 'plan' && !session && today === undefined ? 1 : tab === 'fuel' && !slots ? expectedSlots() : 0;
  useEffect(() => { if (tab === 'fuel' && slots?.length) try { localStorage.setItem(SLOTS_KEY, String(slots.length)); } catch { /* storage unavailable */ } }, [tab, slots]);

  const width = Math.min(276, window.innerWidth - 20);
  const left = Math.min(window.innerWidth - width - 10, Math.max(10, anchorX - width / 2));

  return createPortal(<>
    <div className="forge-fade-in fixed inset-0 z-[41]" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onClose} aria-hidden="true" />
    <div role="menu" aria-label="Schnellzugriff" className="forge-pop-up fixed z-[42] overflow-hidden rounded-2xl"
      style={{ left, width, bottom: 'calc(74px + env(safe-area-inset-bottom, 0px))', background: '#1a1815', border: `1px solid ${LINE}`, boxShadow: `0 18px 50px rgba(0,0,0,0.6), 0 0 0 1px ${color}22` }}>
      <div className="h-[3px]" style={{ background: color, boxShadow: `0 0 14px ${color}` }} />
      {Array.from({ length: waiting }, (_, index) => <div key={index} aria-hidden="true" className="flex h-[62px] items-center gap-3 px-4" style={{ borderTop: index ? `1px solid ${LINE}` : 'none' }}>
        <span className="page-breath h-[17px] w-[17px] rounded-full" /><span className="space-y-2"><span className="page-breath block h-3 w-32 rounded" /><span className="page-breath block h-2.5 w-16 rounded" /></span>
      </div>)}
      {rows.map((row, index) => <button key={row.key} type="button" role="menuitem" disabled={busy !== null} onClick={() => { haptic('tap'); void row.run(); }}
        className={`tap flex w-full items-center gap-3 px-4 text-left ${row.detail ? 'h-[62px]' : 'min-h-[52px] py-3'}`} style={{ borderTop: index || waiting ? `1px solid ${LINE}` : 'none' }}>
        <span style={{ color: row.strong ? color : DIM }}>{row.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[14px] font-medium leading-snug" style={{ color: row.strong ? color : TEXT }}>{busy === row.key ? 'Wird vorbereitet …' : row.label}</span>
          {row.detail && <span className="block truncate text-[11.5px]" style={{ color: DIM }}>{row.detail}</span>}
        </span>
        <ChevronRight size={15} style={{ color: 'rgba(242,239,233,0.25)' }} />
      </button>)}
      {error && <p className="px-4 pb-3 text-[12px]" style={{ color: '#fca5a5' }}>{error}</p>}
    </div>
  </>, document.body);
}
