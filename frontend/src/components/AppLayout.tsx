import { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType, NavLink } from 'react-router-dom';
import { getMe, logoutUser, isAuthenticated, ApiError } from '../api/api';
import type { UserInfo } from '../api/api';
import { Loader2, Home, UtensilsCrossed, Camera, Dumbbell, MessageSquare } from 'lucide-react';
import { LanguageContext } from '../i18n';
import type { Lang } from '../i18n';
import { hasLeaveGuard, requestLeave } from './forge/leaveGuard';

const SAND = '#e8c58a';

const NAV_HEIGHT = 64;
const scrollPositions = new Map<string, number>();

/** New screens start at the top; going back restores where you were, like a native app. */
function ScrollManager() {
    const { key } = useLocation();
    const navigationType = useNavigationType();

    useEffect(() => {
        if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    }, []);

    // Layout effect: the listener is gone before the next screen's clamped scroll event fires.
    useLayoutEffect(() => {
        const save = () => scrollPositions.set(key, window.scrollY);
        window.addEventListener('scroll', save, { passive: true });
        return () => window.removeEventListener('scroll', save);
    }, [key]);

    useLayoutEffect(() => {
        if (navigationType === 'REPLACE') return; // query/date changes on the same screen keep their position
        const target = navigationType === 'POP' ? scrollPositions.get(key) ?? 0 : 0;
        if (target <= 0) { window.scrollTo(0, 0); return; }
        // Content may still be loading: retry for a moment until the page is tall enough.
        const started = performance.now();
        let frame = 0;
        const attempt = () => {
            window.scrollTo(0, target);
            if (Math.abs(window.scrollY - target) > 2 && performance.now() - started < 900) frame = requestAnimationFrame(attempt);
        };
        attempt();
        return () => cancelAnimationFrame(frame);
    }, [key, navigationType]);

    return null;
}

/**
 * Tracks the on-screen keyboard via the visual viewport. While it is open the tab bar hides and
 * `--forge-nav-h` becomes the keyboard height, so bottom bars (amount bar, toasts) ride above it.
 */
function useKeyboardInset() {
    const [keyboardOpen, setKeyboardOpen] = useState(false);
    useEffect(() => {
        const viewport = window.visualViewport;
        const root = document.documentElement;
        const update = () => {
            const inset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
            const open = inset > 120;
            setKeyboardOpen(open);
            root.style.setProperty('--forge-nav-h', `${open ? Math.round(inset) : NAV_HEIGHT}px`);
        };
        root.style.setProperty('--forge-nav-h', `${NAV_HEIGHT}px`);
        viewport?.addEventListener('resize', update);
        viewport?.addEventListener('scroll', update);
        return () => {
            viewport?.removeEventListener('resize', update);
            viewport?.removeEventListener('scroll', update);
            root.style.removeProperty('--forge-nav-h');
        };
    }, []);
    return keyboardOpen;
}

export default function AppLayout() {
    const navigate = useNavigate();
    const [user, setUser] = useState<UserInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [lang, setLang] = useState<Lang>('de');
    const keyboardOpen = useKeyboardInset();

    const refreshUser = async () => {
        const u = await getMe();
        setUser(u);
        setLang(u.language || 'de');
        return u;
    };

    useEffect(() => {
        if (!isAuthenticated()) { navigate('/login'); return; }
        refreshUser()
            .then(u => { setUser(u); setLoadFailed(false); })
            .catch((error: unknown) => {
                // Nur bei ungültigem/abgelaufenem Token ausloggen, nicht bei Netzwerk-/Serverfehlern.
                if (error instanceof ApiError && error.status === 401) { logoutUser(); navigate('/login'); }
                else setLoadFailed(true);
            })
            .finally(() => setLoading(false));
    }, [attempt]); // eslint-disable-line

    if (loadFailed && !user) return <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-6 text-center" style={{ background: '#16130f' }}>
        <p className="text-sm" style={{ color: 'rgba(255,247,235,0.6)' }}>Verbindung zum Server fehlgeschlagen.</p>
        <button className="tap px-5 py-2.5 rounded-xl text-sm font-semibold" style={{ background: SAND, color: '#16130f' }} onClick={() => { setLoadFailed(false); setLoading(true); setAttempt(a => a + 1); }}>Erneut versuchen</button>
    </div>;

    if (loading) return <div className="min-h-dvh flex items-center justify-center" style={{ background: '#16130f' }}><Loader2 className="w-7 h-7 animate-spin" style={{ color: SAND }} /></div>;

    return <LanguageContext.Provider value={lang}>
        <ScrollManager />
        <div className="min-h-dvh flex flex-col" style={{ background: '#16130f' }}>
            <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-6 pb-28"><Outlet context={{ user, refreshUser }} /></main>
            <nav className="fixed bottom-0 left-0 right-0 z-40" aria-hidden={keyboardOpen || undefined} style={{ background: 'rgba(22,19,15,0.92)', backdropFilter: 'blur(24px)', borderTop: '1px solid rgba(232,197,138,0.1)', transform: keyboardOpen ? 'translateY(110%)' : 'none', transition: 'transform 0.2s ease' }}>
                <div className="max-w-2xl mx-auto grid grid-cols-5 h-16"><Tab to="/dashboard" icon={<Home size={21} />} label="Home" /><Tab to="/forge" except="/forge/progress" icon={<Dumbbell size={21} />} label="Plan" /><Tab to="/chat" icon={<MessageSquare size={21} />} label="Coach" /><Tab to="/nutrition/track" activePrefix="/nutrition" icon={<UtensilsCrossed size={21} />} label="Ernährung" /><Tab to="/forge/progress" icon={<Camera size={21} />} label="Progress" /></div>
            </nav>
        </div>
    </LanguageContext.Provider>;
}

/**
 * `activePrefix`: the tab also counts as active on every page below this path (e.g. all nutrition pages).
 * `except`: pages below `to` that belong to another tab (Progress lives under /forge but is its own tab).
 */
function Tab({ to, icon, label, activePrefix, except }: { to: string; icon: React.ReactNode; label: string; activePrefix?: string; except?: string }) {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const underPrefix = activePrefix ? pathname === activePrefix || pathname.startsWith(`${activePrefix}/`) : false;
    return <NavLink to={to} onClick={(event) => { if (hasLeaveGuard()) { event.preventDefault(); requestLeave(() => navigate(to)); } }} className="relative flex flex-col items-center justify-center gap-1 tap">{({ isActive: linkActive }) => { const excluded = except ? pathname === except || pathname.startsWith(`${except}/`) : false; const isActive = (linkActive || underPrefix) && !excluded; return <><span style={{ color: isActive ? SAND : 'rgba(255,247,235,0.35)', transition: 'color 0.2s' }}>{icon}</span><span className="text-[10px] font-medium tracking-wide" style={{ color: isActive ? SAND : 'rgba(255,247,235,0.3)', transition: 'color 0.2s' }}>{label}</span>{isActive && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full" style={{ background: SAND }} />}</>; }}</NavLink>;
}
