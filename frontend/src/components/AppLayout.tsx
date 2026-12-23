import { Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { getMe, logoutUser, isAuthenticated, ApiError } from '../api/api';
import type { UserInfo } from '../api/api';
import { Loader2 } from 'lucide-react';
import { LanguageContext } from '../i18n';
import type { Lang } from '../i18n';
import BottomNav from './nav/BottomNav';
import { isTabSwitch } from './nav/tabs';
import { fetchPagesAhead } from '../lazyPage';

const EMBER = '#ff9a3c';

const NAV_HEIGHT = 64;
/** The tab bar plus the home-indicator strip of phones without a home button (0 on most Androids). */
const NAV_RESTING = `calc(${NAV_HEIGHT}px + env(safe-area-inset-bottom, 0px))`;
const scrollPositions = new Map<string, number>();

/**
 * After a tab press the new page appears without its entrance fade (see `isTabSwitch`): everything
 * that shows up within the first moment is marked to skip it. Later content keeps its animation.
 */
const SKIP_WINDOW_MS = 1200;
function TabSwitchMarker() {
    const { key } = useLocation();
    useLayoutEffect(() => {
        const main = document.querySelector('main');
        if (!main || !isTabSwitch()) return;
        const skip = (root: Element) => {
            if (root.classList.contains('forge-anim')) root.classList.add('forge-anim-skip');
            root.querySelectorAll('.forge-anim').forEach((element) => element.classList.add('forge-anim-skip'));
        };
        skip(main);
        // Runs before the next paint, so content arriving with the page's data never starts faded.
        // A loading spinner often turns into the page in the same element, so class changes count too.
        const observer = new MutationObserver((records) => records.forEach((record) => {
            if (record.type === 'attributes' && record.target instanceof Element && record.target.classList.contains('forge-anim') && !record.target.classList.contains('forge-anim-skip')) record.target.classList.add('forge-anim-skip');
            record.addedNodes.forEach((node) => { if (node instanceof Element) skip(node); });
        }));
        observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        const stop = window.setTimeout(() => observer.disconnect(), SKIP_WINDOW_MS);
        return () => { window.clearTimeout(stop); observer.disconnect(); };
    }, [key]);
    return null;
}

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
            root.style.setProperty('--forge-nav-h', open ? `${Math.round(inset)}px` : NAV_RESTING);
        };
        root.style.setProperty('--forge-nav-h', NAV_RESTING);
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
    const { pathname } = useLocation();

    // The other tabs' code follows once the first screen had the line to itself.
    useEffect(() => {
        const timer = window.setTimeout(() => void fetchPagesAhead(), 2500);
        return () => window.clearTimeout(timer);
    }, []);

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
        <button className="tap px-5 py-2.5 rounded-xl text-sm font-semibold" style={{ background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)', color: '#1d0f03' }} onClick={() => { setLoadFailed(false); setLoading(true); setAttempt(a => a + 1); }}>Erneut versuchen</button>
    </div>;

    if (!isAuthenticated()) return <Navigate to="/login" replace />;

    // Pages load their own data at once, side by side with the account. Only the settings show the account itself.
    if (loading && pathname.startsWith('/settings')) return <div className="min-h-dvh flex items-center justify-center" style={{ background: '#16130f' }}><Loader2 className="w-7 h-7 animate-spin" style={{ color: EMBER }} /></div>;

    return <LanguageContext.Provider value={lang}>
        <ScrollManager />
        <TabSwitchMarker />
        <div className="min-h-dvh flex flex-col" style={{ background: '#16130f' }}>
            <main className="flex-1 w-full max-w-2xl mx-auto px-4" style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top, 0px))', paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))' }}><Suspense fallback={null}><Outlet context={{ user, refreshUser }} /></Suspense></main>
            <BottomNav hidden={keyboardOpen} />
        </div>
    </LanguageContext.Provider>;
}
