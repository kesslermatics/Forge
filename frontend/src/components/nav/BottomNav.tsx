import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';
import { haptic } from '../navigation';
import { hasLeaveGuard, requestLeave } from '../forge/leaveGuard';
import { AnvilIcon, CoachIcon, FuelIcon, HearthIcon, RagnarokIcon } from './navIcons';
import QuickMenu from './QuickMenu';
import { TABS, markTabSwitch, rememberPath, rememberedPath, tabOf } from './tabs';
import type { TabDef, TabId } from './tabs';
import { useNavStatus } from './useNavStatus';
import { ragnarokOn, usePreferences } from '../uiPreferences';
import { warm } from '../../loading/pages';

const LONG_PRESS_MS = 420;
const MOVE_TOLERANCE_PX = 10;
const IDLE = 'rgba(255,247,235,0.38)';
const LIVE = '#ffb35c';

const ICONS: Record<TabId, (props: { active: boolean }) => React.ReactNode> = {
  home: HearthIcon, plan: AnvilIcon, game: RagnarokIcon, coach: CoachIcon, fuel: FuelIcon,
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
 * A running session lives on Home: the tab glows and shows its clock, the session page counts as Home,
 * and Home opens the home screen with the session on top. Plan keeps leading to the plans. Tapping the
 * open tab goes to its start or scrolls up, a tab remembers where you were, and a long press opens a
 * quick menu.
 */
export default function BottomNav({ hidden }: { hidden: boolean }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const status = useNavStatus(pathname);
  const preferences = usePreferences();
  const reduce = useReducedMotion();
  const [menu, setMenu] = useState<{ tab: TabDef; x: number } | null>(null);
  const livePath = status.session ? `/forge/session/${status.session.id}` : null;
  const current = livePath && pathname === livePath ? TABS.find((tab) => tab.id === 'home') ?? null : tabOf(pathname);

  useEffect(() => { rememberPath(pathname); }, [pathname]);

  const open = (tab: TabDef) => {
    haptic('tap');
    markTabSwitch();
    if (current?.id === tab.id) {
      if (pathname === tab.root) window.scrollTo({ top: 0, behavior: 'smooth' });
      else navigate(tab.root);
      return;
    }
    // During a session Home opens the home screen itself, where the session waits on top.
    const target = tab.id === 'home' && status.session ? tab.root : rememberedPath(tab);
    // Through the tab's start page, so the back button inside the tab leads there.
    if (target !== tab.root) navigate(tab.root);
    navigate(target);
  };
  const prepare = (tab: TabDef) => { if (current?.id !== tab.id) warm(tab.id === 'home' && status.session ? tab.root : rememberedPath(tab)); };
  const press = (tab: TabDef) => {
    if (hasLeaveGuard()) requestLeave(() => open(tab));
    else open(tab);
  };

  const tabs = TABS.filter((tab) => tab.id !== 'game' || ragnarokOn(preferences));
  // The Ragnarök tab shows its own emblem instead of the bar.
  const emberIndex = tabs.findIndex((tab) => tab.id === current?.id && tab.id !== 'game');
  const emberColor = emberIndex >= 0 ? (tabs[emberIndex].id === 'home' && status.session ? LIVE : tabs[emberIndex].color) : LIVE;
  return <>
    <nav className="fixed bottom-0 left-0 right-0 z-40" aria-label="Hauptnavigation" aria-hidden={hidden || undefined}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', background: 'rgba(16,14,11,0.94)', backdropFilter: 'blur(24px)', borderTop: '1px solid rgba(255,255,255,0.06)', transform: hidden ? 'translateY(110%)' : 'none', transition: 'transform 0.2s ease' }}>
      <div className="relative mx-auto grid h-16 max-w-2xl" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {/* The glowing bar slides to the active tab: a plain transform, so it stays smooth while the
            new page is loading (a layout animation would run on the busy main thread). */}
        {emberIndex >= 0 && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0"
          style={{ width: `${100 / tabs.length}%`, transform: `translateX(${emberIndex * 100}%)`, transition: reduce ? 'none' : 'transform 0.32s cubic-bezier(0.23, 1, 0.32, 1)' }}>
          <span className="absolute inset-x-2 inset-y-0">
            <span className="absolute left-1/2 top-0 h-[3px] w-8 -translate-x-1/2 rounded-b-full" style={{ background: emberColor, boxShadow: `0 0 12px ${emberColor}, 0 0 4px ${emberColor}`, transition: 'background-color 0.25s, box-shadow 0.25s' }} />
            <span className="absolute inset-0" style={{ background: `radial-gradient(60% 70% at 50% 0%, ${emberColor}24, transparent 75%)` }} />
          </span>
        </span>}
        {tabs.map((tab) => {
          const live = tab.id === 'home' && status.session !== null;
          const active = current?.id === tab.id;
          const color = live ? LIVE : tab.color;
          const dot = !active && tab.id === 'home' && (status.recapNew || status.photoDue);
          if (tab.id === 'game') return <GameEmblem key={tab.id} active={active} color={tab.color} onPress={() => press(tab)} />;
          return <TabButton key={tab.id} tab={tab} active={active} live={live} color={color} dot={dot}
            label={live && status.session ? <LiveClock startedAt={status.session.startedAt} /> : tab.label}
            ariaLabel={`${live ? 'Home, Training läuft' : tab.label}${dot ? ', neu' : ''}`}
            onTouch={() => prepare(tab)} onPress={() => press(tab)} onLongPress={(x) => { haptic('basket'); setMenu({ tab, x }); }} />;
        })}
      </div>
    </nav>
    {menu && <QuickMenu tab={menu.tab.id} color={menu.tab.id === 'home' && status.session ? LIVE : menu.tab.color} anchorX={menu.x}
      session={status.session} onClose={() => setMenu(null)} />}
  </>;
}

function TabButton({ tab, active, live, color, dot, label, ariaLabel, onTouch, onPress, onLongPress }: {
  tab: TabDef; active: boolean; live: boolean; color: string; dot: boolean;
  label: React.ReactNode; ariaLabel: string;
  /** The finger went down: the page can already be asked for. */
  onTouch: () => void;
  onPress: () => void; onLongPress: (x: number) => void;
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
    onTouch();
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
    <span className={`relative ${live ? 'nav-live' : ''}`} style={{ color: lit ? color : IDLE, transition: 'color 0.25s', filter: active ? `drop-shadow(0 0 6px ${color}66)` : undefined }}>
      <Icon active={lit} />
      {dot && <span aria-hidden="true" className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full" style={{ background: tab.color, boxShadow: `0 0 6px ${tab.color}`, border: '1.5px solid #100e0b' }} />}
    </span>
    <span className={`relative text-[10px] font-medium tracking-wide ${live ? 'forge-number' : ''}`} style={{ color: lit ? color : 'rgba(255,247,235,0.32)', transition: 'color 0.25s' }}>{label}</span>
  </button>;
}

/**
 * Ragnarök in the middle of the bar: a raised round emblem in night blue with the city's skyline and the
 * forge glow, so the game reads as its own place. It has no quick menu.
 */
function GameEmblem({ active, color, onPress }: { active: boolean; color: string; onPress: () => void }) {
  return <button type="button" aria-label="Ragnarök" aria-current={active ? 'page' : undefined} onClick={onPress}
    className="relative flex select-none flex-col items-center justify-end gap-1 pb-[7px]" style={{ WebkitTapHighlightColor: 'transparent' }}>
    <span className={`absolute left-1/2 top-[-17px] flex h-[54px] w-[54px] -translate-x-1/2 items-center justify-center rounded-full ${active ? '' : 'rg-emblem-idle'}`}
      style={{
        background: 'radial-gradient(circle at 50% 35%, #1a2a4a 0%, #0b1324 70%)',
        border: `1.5px solid ${active ? 'rgba(255,179,92,0.75)' : 'rgba(156,195,255,0.35)'}`,
        boxShadow: active ? '0 0 0 4px rgba(16,14,11,0.94), 0 0 22px rgba(255,154,60,0.55), inset 0 0 14px rgba(255,154,60,0.25)'
          : '0 0 0 4px rgba(16,14,11,0.94), 0 6px 18px rgba(0,0,0,0.5), inset 0 0 10px rgba(156,195,255,0.12)',
        color: active ? '#ffb35c' : '#c9dbff', transition: 'box-shadow 0.25s, border-color 0.25s, color 0.25s',
      }}>
      <RagnarokIcon active={active} />
    </span>
    <span className="relative text-[10px] font-medium tracking-wide" style={{ color: active ? color : 'rgba(255,247,235,0.32)', transition: 'color 0.25s' }}>Ragnarök</span>
  </button>;
}
