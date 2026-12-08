import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { haptic } from '../navigation';
import { hasLeaveGuard, requestLeave } from '../forge/leaveGuard';
import { AnvilIcon, CoachIcon, FuelIcon, HearthIcon } from './navIcons';
import { totalOf, useBannerState } from '../feuerprobe/live';
import { de } from '../feuerprobe/theme';
import QuickMenu from './QuickMenu';
import { TABS, markTabSwitch, rememberPath, rememberedPath, tabOf } from './tabs';
import type { TabDef, TabId } from './tabs';
import { useNavStatus } from './useNavStatus';

const LONG_PRESS_MS = 420;
const MOVE_TOLERANCE_PX = 10;
const IDLE = 'rgba(255,247,235,0.38)';
const LIVE = '#ffb35c';

const ICONS: Record<TabId, (props: { active: boolean }) => React.ReactNode> = {
  home: HearthIcon, plan: AnvilIcon, coach: CoachIcon, fuel: FuelIcon,
};

function elapsed(startedAt: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** The running clock of a session in the tab label. */
function LiveClock({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  return <>{elapsed(startedAt, now)}</>;
}

/**
 * The tab bar. Each area lights up in its own colour and a glowing bar slides to the active tab.
 * A running session turns "Plan" into the live training with its clock. Tapping the open tab goes to
 * its start or scrolls up, a tab remembers where you were, and a long press opens a quick menu.
 */
export default function BottomNav({ hidden }: { hidden: boolean }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const status = useNavStatus(pathname);
  const reduce = useReducedMotion();
  const [menu, setMenu] = useState<{ tab: TabDef; x: number } | null>(null);
  const current = tabOf(pathname);
  const plus = useHomePlus(pathname);
  const { state: fp } = useBannerState();

  useEffect(() => { rememberPath(pathname); }, [pathname]);

  const open = (tab: TabDef) => {
    haptic('tap');
    markTabSwitch();
    const live = tab.id === 'plan' && status.session ? `/forge/session/${status.session.id}` : null;
    if (live) {
      if (pathname === live) window.scrollTo({ top: 0, behavior: 'smooth' });
      else navigate(live);
      return;
    }
    if (current?.id === tab.id) {
      if (pathname === tab.root) window.scrollTo({ top: 0, behavior: 'smooth' });
      else navigate(tab.root);
      return;
    }
    const target = rememberedPath(tab);
    // Through the tab's start page, so the back button inside the tab leads there.
    if (target !== tab.root) navigate(tab.root);
    navigate(target);
  };
  const press = (tab: TabDef) => {
    if (hasLeaveGuard()) requestLeave(() => open(tab));
    else open(tab);
  };

  return <>
    <nav className="fixed bottom-0 left-0 right-0 z-40" aria-label="Hauptnavigation" aria-hidden={hidden || undefined}
      style={{ background: 'rgba(16,14,11,0.94)', backdropFilter: 'blur(24px)', borderTop: '1px solid rgba(255,255,255,0.06)', transform: hidden ? 'translateY(110%)' : 'none', transition: 'transform 0.2s ease' }}>
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-4">
        {TABS.map((tab) => {
          const live = tab.id === 'plan' && status.session !== null;
          const active = current?.id === tab.id;
          const color = live ? LIVE : tab.color;
          const dot = !active && tab.id === 'home' && (status.recapNew || status.photoDue || (fp?.courts_unseen ?? 0) > 0 || Boolean(fp?.duel?.month?.prompt) || Boolean(fp?.duel?.months?.[0] && !fp.duel.months[0].seen));
          return <TabButton key={tab.id} tab={tab} active={active} live={live} color={color} dot={dot} reduce={Boolean(reduce)} plus={tab.id === 'home' ? plus : null}
            label={live && status.session ? <LiveClock startedAt={status.session.startedAt} /> : tab.label}
            ariaLabel={`${live ? 'Training läuft, zurück zum Training' : tab.label}${dot ? ', neu' : ''}`}
            onPress={() => press(tab)} onLongPress={(x) => { haptic('basket'); setMenu({ tab, x }); }} />;
        })}
      </div>
    </nav>
    {menu && <QuickMenu tab={menu.tab.id} color={menu.tab.id === 'plan' && status.session ? LIVE : menu.tab.color} anchorX={menu.x}
      session={status.session} onClose={() => setMenu(null)} />}
  </>;
}

/**
 * Funken earned away from Home (food, a finished session) make the Home icon glow and show "+N" for a
 * moment. Home itself has the banner for that.
 */
function useHomePlus(pathname: string) {
  const { state } = useBannerState();
  const total = state?.me.standing ? totalOf(state) : null;
  const [seen, setSeen] = useState<number | null>(total);
  const [plus, setPlus] = useState<{ value: number; at: number } | null>(null);
  if (total !== seen) {
    // Adjusting state while rendering (not in an effect): React's pattern for reacting to new props.
    setSeen(total);
    const onHome = pathname === '/dashboard' || pathname.startsWith('/dashboard/');
    if (seen !== null && total !== null && total - seen >= 0.5 && !onHome) setPlus({ value: total - seen, at: (plus?.at ?? 0) + 1 });
  }
  useEffect(() => {
    if (!plus) return;
    const timer = window.setTimeout(() => setPlus(null), 2300);
    return () => window.clearTimeout(timer);
  }, [plus]);
  return plus;
}

function TabButton({ tab, active, live, color, dot, reduce, plus, label, ariaLabel, onPress, onLongPress }: {
  tab: TabDef; active: boolean; live: boolean; color: string; dot: boolean; reduce: boolean; plus: { value: number; at: number } | null;
  label: React.ReactNode; ariaLabel: string; onPress: () => void; onLongPress: (x: number) => void;
}) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const ref = useRef<HTMLButtonElement>(null);
  const Icon = ICONS[tab.id];
  const lit = active || live;

  const centre = () => { const rect = ref.current?.getBoundingClientRect(); return rect ? rect.left + rect.width / 2 : window.innerWidth / 2; };
  const fire = () => { if (fired.current) return; fired.current = true; onLongPress(centre()); };
  const cancel = () => { window.clearTimeout(timer.current); origin.current = null; };
  const down = (event: ReactPointerEvent) => {
    fired.current = false;
    origin.current = { x: event.clientX, y: event.clientY };
    timer.current = window.setTimeout(fire, LONG_PRESS_MS);
  };
  const move = (event: ReactPointerEvent) => {
    if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > MOVE_TOLERANCE_PX) cancel();
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return <button ref={ref} type="button" aria-label={ariaLabel} aria-current={active ? 'page' : undefined} aria-haspopup="menu"
    onPointerDown={down} onPointerMove={move} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
    onContextMenu={(event) => { event.preventDefault(); cancel(); fire(); }}
    onClick={() => { if (fired.current) { fired.current = false; return; } onPress(); }}
    className="relative flex select-none flex-col items-center justify-center gap-1" style={{ WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' }}>
    {active && <motion.span layoutId="nav-ember" aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-0 bottom-0"
      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}>
      <span className="absolute left-1/2 top-0 h-[3px] w-8 -translate-x-1/2 rounded-b-full" style={{ background: color, boxShadow: `0 0 12px ${color}, 0 0 4px ${color}` }} />
      <span className="absolute inset-0" style={{ background: `radial-gradient(60% 70% at 50% 0%, ${color}24, transparent 75%)` }} />
    </motion.span>}
    <span key={plus?.at} className={`relative ${live ? 'nav-live' : ''} ${plus ? 'fp-icon-glow' : ''}`} style={{ color: lit || plus ? color : IDLE, transition: 'color 0.25s', filter: active ? `drop-shadow(0 0 6px ${color}66)` : undefined }}>
      <Icon active={lit || Boolean(plus)} />
      {plus && <span aria-live="polite" className="fp-plus forge-number pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold" style={{ color: '#ffd38f', textShadow: '0 0 8px rgba(255,154,60,0.8)' }}>+{de(plus.value)}</span>}
      {dot && <span aria-hidden="true" className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full" style={{ background: tab.color, boxShadow: `0 0 6px ${tab.color}`, border: '1.5px solid #100e0b' }} />}
    </span>
    <span className={`relative text-[10px] font-medium tracking-wide ${live ? 'forge-number' : ''}`} style={{ color: lit ? color : 'rgba(255,247,235,0.32)', transition: 'color 0.25s' }}>{label}</span>
  </button>;
}
