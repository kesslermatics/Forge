import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Camera, ChevronRight, Dumbbell, Flame, History, Images, ListTree, Loader2, MessageSquare, Swords, UtensilsCrossed } from 'lucide-react';
import { getForgeToday, getMealSlots, startForgeSession } from '../../api/api';
import type { ForgeToday, MealSlot } from '../../api/api';
import { haptic, useBackDismiss } from '../navigation';
import type { TabId } from './tabs';
import { useBannerState } from '../feuerprobe/live';

const TEXT = '#f2efe9';
const DIM = 'rgba(242,239,233,0.55)';
const LINE = 'rgba(255,255,255,0.07)';

const COACH_QUESTIONS = ['Wie war meine Woche?', 'Wie lief mein letztes Training?', 'Was kann ich heute noch essen?'];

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
  const [today, setToday] = useState<ForgeToday | null>(null);
  const [slots, setSlots] = useState<MealSlot[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { state: fp } = useBannerState();
  useBackDismiss(onClose);

  useEffect(() => {
    if (tab === 'plan' && !session) getForgeToday().then(setToday).catch(() => undefined);
    if (tab === 'fuel') getMealSlots().then((result) => setSlots(result.items)).catch(() => setSlots([]));
  }, [tab, session]);

  // The target replaces the menu's own history entry, so back leads to the page the menu was opened on.
  const go = (to: string) => { navigate(to, { replace: true }); onClose(); };

  const rows: Row[] = [];
  if (tab === 'home') {
    // Progress lives on Home now: the photo rows, then the Feuerprobe.
    rows.push({ key: 'camera', label: 'Foto machen', icon: <Camera size={17} />, strong: true, run: () => go('/forge/progress?camera=1') });
    rows.push({ key: 'photos', label: 'Alle Fotos', icon: <Images size={17} />, run: () => go('/forge/progress') });
    rows.push({ key: 'feuerprobe', label: 'Feuerprobe', icon: <Flame size={17} />, run: () => go('/feuerprobe') });
    const duel = fp?.duel;
    if (duel?.running) rows.push({
      key: 'zunder', label: 'Zunder geben', detail: duel.zunder.sent_today ? 'Heute schon gegeben' : `an ${duel.rival.name}`, icon: <Swords size={17} />,
      run: () => go('/feuerprobe?zunder=1'),
    });
  }
  if (tab === 'plan') {
    if (session) rows.push({ key: 'continue', label: 'Training fortsetzen', detail: session.name, icon: <Dumbbell size={17} />, strong: true, run: () => go(`/forge/session/${session.id}`) });
    else if (today?.routine && today.routine.plan_type !== 'course') {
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
  const loading = (tab === 'plan' && !session && !today) || (tab === 'fuel' && !slots);

  const width = Math.min(276, window.innerWidth - 20);
  const left = Math.min(window.innerWidth - width - 10, Math.max(10, anchorX - width / 2));

  return createPortal(<>
    <div className="forge-fade-in fixed inset-0 z-[41]" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onClose} aria-hidden="true" />
    <div role="menu" aria-label="Schnellzugriff" className="forge-pop-up fixed z-[42] overflow-hidden rounded-2xl"
      style={{ left, width, bottom: 74, background: '#1a1815', border: `1px solid ${LINE}`, boxShadow: `0 18px 50px rgba(0,0,0,0.6), 0 0 0 1px ${color}22` }}>
      <div className="h-[3px]" style={{ background: color, boxShadow: `0 0 14px ${color}` }} />
      {rows.map((row, index) => <button key={row.key} type="button" role="menuitem" disabled={busy !== null} onClick={() => { haptic('tap'); void row.run(); }}
        className="tap flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-60" style={{ borderTop: index ? `1px solid ${LINE}` : 'none' }}>
        <span style={{ color: row.strong ? color : DIM }}>{busy === row.key ? <Loader2 size={17} className="animate-spin" /> : row.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[14px] font-medium leading-snug" style={{ color: row.strong ? color : TEXT }}>{row.label}</span>
          {row.detail && <span className="block truncate text-[11.5px]" style={{ color: DIM }}>{row.detail}</span>}
        </span>
        <ChevronRight size={15} style={{ color: 'rgba(242,239,233,0.25)' }} />
      </button>)}
      {loading && <div className="flex justify-center py-3" style={{ borderTop: `1px solid ${LINE}` }}><Loader2 size={16} className="animate-spin" style={{ color: DIM }} /></div>}
      {error && <p className="px-4 pb-3 text-[12px]" style={{ color: '#fca5a5' }}>{error}</p>}
    </div>
  </>, document.body);
}
