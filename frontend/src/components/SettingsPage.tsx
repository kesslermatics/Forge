import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { ArrowLeft, Camera, Check, ChefHat, Copy, Flame, Globe, HeartPulse, KeyRound, LogOut, Medal, Repeat, Ruler, Scale, ScrollText, Swords, Target, TrendingUp, UserRound } from 'lucide-react';
import { publishPreferences } from './uiPreferences';
import type { ReactNode } from 'react';
import { getGoals, getGoogleHealthStatus, getUiPreferences, listPersonalApiKeys, logoutUser, updateLanguage, updateUiPreferences, updateUserProfile } from '../api/api';
import type { GoalsData, GoogleHealthStatus, PersonalApiKey, UiPreferences, UserInfo } from '../api/api';
import { useLanguage } from '../i18n';
import type { Lang } from '../i18n';
import { useGoBack } from './navigation';
import { DIM, EMBER, FAINT, HOT, TEXT } from './forge/workshop';
import { Row, Section } from './profile/ui';
import { dayMonth, kg } from './profile/format';
import { DailyTargetsSheet, RulesSheet, WeightGoalSheet } from './profile/GoalSheets';
import { ApiKeysSheet, CraveSheet, GoogleHealthSheet, PersonSheet } from './profile/AccountSheets';
import ConfirmDialog from './ConfirmDialog';
import PendingAccounts from './profile/PendingAccounts';
import TrackingSection from './profile/TrackingSection';

type LayoutContext = { user: UserInfo | null; refreshUser: () => Promise<UserInfo> };
type Sheet = 'person' | 'weight' | 'targets' | 'rules' | 'health' | 'keys' | 'crave' | null;

/** Links from the rest of the app open the matching sheet directly. */
const HASH_SHEETS: Record<string, Sheet> = { '#gewichtsziel': 'weight', '#tagesziele': 'targets', '#regeln': 'rules' };
const GOOGLE_OUTCOMES: Record<string, string> = {
    connected: 'Google Health ist verbunden.',
    declined: 'Die Google-Verbindung wurde nicht bestätigt.',
    invalid_state: 'Die Google-Verbindung ist abgelaufen. Bitte starte sie erneut.',
    failed: 'Google Health konnte nicht verbunden werden.',
};

/**
 * The profile: everything at a glance as rows with their current values; each opens a small sheet to
 * change it. Workshop look like the plan, numbers in Inter, the name in the display type.
 */
export default function SettingsPage() {
    const { user, refreshUser } = useOutletContext<LayoutContext>();
    const navigate = useNavigate();
    const location = useLocation();
    const goBack = useGoBack('/dashboard');
    const { lang } = useLanguage();
    const [goals, setGoals] = useState<GoalsData | null>(null);
    const [health, setHealth] = useState<GoogleHealthStatus | null>(null);
    const [keys, setKeys] = useState<PersonalApiKey[] | null>(null);
    const [sheet, setSheet] = useState<Sheet>(() => HASH_SHEETS[location.hash] ?? null);
    const [notice, setNotice] = useState<string | null>(() => {
        const outcome = new URLSearchParams(location.search).get('google_health');
        return outcome ? GOOGLE_OUTCOMES[outcome] ?? GOOGLE_OUTCOMES.failed : null;
    });
    const [copied, setCopied] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const [preferences, setPreferences] = useState<UiPreferences | null>(null);

    useEffect(() => {
        getGoals().then(setGoals).catch(() => undefined);
        getGoogleHealthStatus().then(setHealth).catch(() => undefined);
        listPersonalApiKeys().then((result) => setKeys(result.items)).catch(() => setKeys([]));
        getUiPreferences().then(setPreferences).catch(() => undefined);
        if (location.search.includes('google_health')) window.history.replaceState(window.history.state, '', window.location.pathname);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // The old link to the goals still scrolls there.
    useEffect(() => {
        if (location.hash === '#ziele' && goals) document.getElementById('ziele')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, [location.hash, goals]);

    // Only the order on Home changes, never any scoring. Shown at once, put back if saving fails.
    const changePreference = async (patch: Partial<UiPreferences>) => {
        const before = preferences;
        if (before) setPreferences({ ...before, ...patch });
        try { const saved = await updateUiPreferences(patch); setPreferences(saved); publishPreferences(saved); }
        catch { setPreferences(before); setNotice('Die Einstellung konnte nicht gespeichert werden.'); }
    };

    const changeLanguage = async (next: Lang) => {
        if (next === lang) return;
        try { await updateLanguage(next); localStorage.setItem('lang', next); await refreshUser(); }
        catch { setNotice('Sprache konnte nicht geändert werden.'); }
    };
    // Shown at once, saved in the background; a failure puts it back.
    const [confirmIncreases, setConfirmIncreases] = useState<boolean | null>(null);
    const confirmMode = confirmIncreases ?? Boolean(user?.confirm_weight_increases);
    const changeIncreaseMode = async (confirm: boolean) => {
        if (confirm === confirmMode) return;
        setConfirmIncreases(confirm);
        try { await updateUserProfile({ confirm_weight_increases: confirm }); await refreshUser(); }
        catch { setConfirmIncreases(!confirm); setNotice('Einstellung konnte nicht gespeichert werden.'); }
    };
    const [warmupsFixed, setWarmupsFixed] = useState<boolean | null>(null);
    const fixedWarmups = warmupsFixed ?? Boolean(user?.fixed_warmups);
    const changeFixedWarmups = async (fixed: boolean) => {
        setWarmupsFixed(fixed);
        try { await updateUserProfile({ fixed_warmups: fixed }); await refreshUser(); }
        catch { setWarmupsFixed(!fixed); setNotice('Einstellung konnte nicht gespeichert werden.'); }
    };
    const copyId = async () => {
        if (!user) return;
        try { await navigator.clipboard.writeText(user.id); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* not allowed */ }
    };
    const goalsSaved = (next: GoalsData) => { setGoals(next); setSheet(null); };

    const name = user?.first_name?.trim() || user?.username || '';
    const weight = goals?.weight;
    const targets = goals?.nutrition;
    const liveKeys = keys?.filter((key) => !key.revoked_at).length ?? 0;
    const healthValue = !health ? '…' : !health.configured ? 'nicht eingerichtet' : health.connected ? 'verbunden' : health.status === 'reauthorization_required' ? 'neu verbinden' : 'aus';

    return <div className="space-y-6 forge-anim pb-4">
        <header className="flex items-center gap-3">
            <button type="button" onClick={goBack} aria-label="Zurück" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
            <h1 className="forge-display text-[30px]" style={{ color: TEXT }}>Profil</h1>
        </header>

        {/* Who you are, at a glance. */}
        <button type="button" onClick={() => setSheet('person')} className="tap flex w-full items-center gap-4 text-left">
            <span className="forge-display flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full text-[34px]"
                style={{ color: HOT, background: 'radial-gradient(circle at 50% 35%, rgba(255,154,60,0.28), rgba(255,154,60,0.06) 70%)', boxShadow: '0 0 0 2px rgba(255,154,60,0.45), 0 0 30px -6px rgba(255,140,40,0.55)' }}>
                {name.charAt(0).toUpperCase() || '?'}
            </span>
            <span className="min-w-0 flex-1">
                <span className="forge-display block truncate text-[30px]" style={{ color: TEXT }}>{name}</span>
                <span className="block truncate text-[13px]" style={{ color: DIM }}>@{user?.username}{user?.height_cm ? ` · ${user.height_cm} cm` : ''}</span>
            </span>
        </button>

        {notice && <p role="status" className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: notice.includes('verbunden.') ? '#8fe0b5' : '#fca5a5', background: notice.includes('verbunden.') ? 'rgba(143,224,181,0.08)' : 'rgba(248,113,113,0.1)' }}>{notice}</p>}

        <Section title="Über dich">
            <Row divider={false} icon={<UserRound size={18} />} label="Vorname" value={user?.first_name || 'nicht gesetzt'} onClick={() => setSheet('person')} />
            <Row icon={<Ruler size={18} />} label="Größe" value={user?.height_cm ? <span className="forge-number">{user.height_cm} cm</span> : 'nicht gesetzt'} onClick={() => setSheet('person')} />
        </Section>

        <Section id="ziele" title="Ziele">
            <Row divider={false} icon={<Target size={18} />} label="Gewicht"
                value={weight?.target_kg != null ? <span className="forge-number">{weight.start_kg != null ? `${kg(weight.start_kg)} → ` : ''}{kg(weight.target_kg)} kg</span> : 'nicht gesetzt'}
                detail={weight?.target_kg != null ? [weight.target_date ? `bis ${dayMonth(weight.target_date)}` : null, weight.kg_to_go != null ? `noch ${kg(Math.abs(weight.kg_to_go))} kg` : null].filter(Boolean).join(' · ') : undefined}
                onClick={goals ? () => setSheet('weight') : undefined} />
            <Row icon={<Flame size={18} />} label="Tagesziele"
                value={targets ? <span className="forge-number">{targets.kcal.toLocaleString('de-DE')} kcal</span> : 'nicht gesetzt'}
                detail={targets ? `${targets.protein} g Protein · ${targets.carbs} g KH · ${targets.fat} g Fett` : undefined}
                onClick={goals ? () => setSheet('targets') : undefined} />
            <Row icon={<ScrollText size={18} />} label="Regeln für den Coach"
                value={goals?.nutrition_rules?.trim() ? undefined : 'keine'}
                detail={goals?.nutrition_rules?.trim() ? <span className="line-clamp-2">{goals.nutrition_rules}</span> : undefined}
                onClick={goals ? () => setSheet('rules') : undefined} />
        </Section>

        <TrackingSection onError={setNotice} />

        <Section title="Training">
            <div className="px-4 py-3.5">
                <div className="flex items-center gap-3">
                    <span className="shrink-0" style={{ color: EMBER }}><TrendingUp size={18} /></span>
                    <span className="min-w-0 flex-1 text-[14.5px]" style={{ color: TEXT }}>Mehr Gewicht</span>
                    <span className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5" role="radiogroup" aria-label="Mehr Gewicht" style={{ background: 'rgba(255,247,235,0.06)' }}>
                        {([[false, 'Direkt'], [true, 'Fragen']] as const).map(([value, label]) => <button key={label} type="button" role="radio" aria-checked={confirmMode === value} onClick={() => void changeIncreaseMode(value)}
                            className="tap h-8 rounded-[10px] px-3 text-[12.5px] font-semibold relative hit" style={confirmMode === value ? { color: '#1d0f03', background: EMBER } : { color: DIM }}>{label}</button>)}
                    </span>
                </div>
                <p className="mt-2 pl-[30px] text-[12px] leading-snug" style={{ color: FAINT }}>
                    {confirmMode
                        ? 'Der Coach schlägt mehr Gewicht vor, du entscheidest nach dem Aufwärmen. Bis dahin steht das Gewicht vom letzten Mal drin.'
                        : 'Der Coach setzt mehr Gewicht direkt als Ziel, sobald du so weit bist.'}
                </p>
            </div>
            <SwitchRow icon={<Repeat size={18} />} label="Aufwärmsätze fest"
                detail={fixedWarmups
                    ? 'Gewicht und Wiederholungen bleiben wie beim letzten Mal, der Coach ändert sie nicht. Änderst du selbst etwas, gilt das ab dem nächsten Training.'
                    : 'Der Coach wählt das Aufwärmgewicht passend zu deinen Arbeitssätzen, mit 8 und 6 Wiederholungen.'}
                value={user ? fixedWarmups : undefined} onChange={(value) => void changeFixedWarmups(value)} />
        </Section>

        <Section title="Verbindungen">
            <Row divider={false} icon={<HeartPulse size={18} />} label="Google Health"
                value={<span className="inline-flex items-center gap-2">{health?.connected && <span className="h-2 w-2 rounded-full" style={{ background: '#8fe0b5', boxShadow: '0 0 8px rgba(143,224,181,0.7)' }} />}{healthValue}</span>}
                onClick={health ? () => setSheet('health') : undefined} />
            <Row icon={<ChefHat size={18} />} label="Crave" value={user?.crave_email || (user?.username.includes('@') ? user.username : 'nicht verbunden')}
                detail="Rezepte aus Crave tracken" onClick={user ? () => setSheet('crave') : undefined} />
            <Row icon={<KeyRound size={18} />} label="API-Schlüssel" value={keys ? (liveKeys ? `${liveKeys} aktiv` : 'keine') : '…'} detail="Für MCP und andere Agenten" onClick={keys ? () => setSheet('keys') : undefined} />
        </Section>

        <Section title="Home">
            <SwitchRow divider={false} icon={<Camera size={18} />} label="Fotokarte nach oben, wenn ein Foto fällig ist"
                detail="Ist das letzte Foto älter als 7 Tage, rückt die Karte nach oben und bekommt einen Punkt."
                value={preferences?.photo_card_due_first} onChange={(value) => void changePreference({ photo_card_due_first: value })} />
            <SwitchRow icon={<Scale size={18} />} label="Morgens zuerst wiegen"
                detail="Vor 12 Uhr steht die Waage oben, solange heute noch nicht gewogen wurde."
                value={preferences?.weigh_in_first_morning} onChange={(value) => void changePreference({ weigh_in_first_morning: value })} />
        </Section>

        <Section title="Ragnarök">
            <SwitchRow divider={false} icon={<Swords size={18} />} label="Ragnarök spielen"
                detail="Aus: kein Ragnarök-Tab, keine Karte auf Home und keine Seite in der Story nach dem Training. Deine Stadt bleibt erhalten."
                value={preferences?.ragnarok_enabled} onChange={(value) => void changePreference({ ragnarok_enabled: value })} />
        </Section>

        <Section title="Ränge">
            <SwitchRow divider={false} icon={<Medal size={18} />} label="Ränge zeigen"
                detail="Pro Übung ein Rang von Eisen bis Legende, verglichen mit anderen Trainierenden deines Geschlechts und Körpergewichts. Im Training und in der Story."
                value={preferences?.ranks_enabled} onChange={(value) => void changePreference({ ranks_enabled: value })} />
            <Row divider icon={<UserRound size={18} />} label="Kraftnormen für" trailing={
                <span className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5" role="radiogroup" aria-label="Kraftnormen für" style={{ background: 'rgba(255,247,235,0.06)' }}>
                    {([['m', 'Männer'], ['w', 'Frauen']] as const).map(([value, text]) => <button key={value} type="button" role="radio" aria-checked={(preferences?.strength_sex ?? 'm') === value}
                        onClick={() => void changePreference({ strength_sex: value })}
                        className="tap h-8 rounded-[10px] px-3 text-[12.5px] font-semibold relative hit" style={(preferences?.strength_sex ?? 'm') === value ? { color: '#1d0f03', background: EMBER } : { color: DIM }}>{text}</button>)}
                </span>} />
        </Section>

        {user?.is_admin && <PendingAccounts />}

        <Section title="App">
            <Row divider={false} icon={<Globe size={18} />} label="Sprache" trailing={
                <span className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl p-0.5" role="radiogroup" aria-label="Sprache" style={{ background: 'rgba(255,247,235,0.06)' }}>
                    {(['de', 'en'] as Lang[]).map((item) => <button key={item} type="button" role="radio" aria-checked={lang === item} onClick={() => void changeLanguage(item)}
                        className="tap h-8 rounded-[10px] px-3 text-[12.5px] font-semibold relative hit" style={lang === item ? { color: '#1d0f03', background: EMBER } : { color: DIM }}>{item === 'de' ? 'Deutsch' : 'English'}</button>)}
                </span>} />
        </Section>

        <Section title="Konto">
            <Row divider={false} icon={<UserRound size={18} />} label="Benutzername" value={user?.username} />
            <Row icon={copied ? <Check size={18} /> : <Copy size={18} />} label="Account-ID" value={<span className="font-mono text-[11.5px]">{copied ? 'kopiert' : user?.id.slice(0, 8)}</span>} onClick={() => void copyId()} trailing={<span />} />
            <Row icon={<LogOut size={18} />} label="Abmelden" danger onClick={() => setLeaving(true)} />
        </Section>

        <p className="text-center text-[11px]" style={{ color: FAINT }}>Forge · deine Daten bleiben in deinem Konto</p>

        {sheet === 'person' && user && <PersonSheet user={user} onSaved={refreshUser} onClose={() => setSheet(null)} />}
        {sheet === 'weight' && goals && <WeightGoalSheet goals={goals} onSaved={goalsSaved} onClose={() => setSheet(null)} />}
        {sheet === 'targets' && goals && <DailyTargetsSheet goals={goals} onSaved={goalsSaved} onClose={() => setSheet(null)} />}
        {sheet === 'rules' && goals && <RulesSheet goals={goals} onSaved={goalsSaved} onClose={() => setSheet(null)} />}
        {sheet === 'health' && health && <GoogleHealthSheet status={health} onChanged={(next) => { setHealth(next); void refreshUser(); }} onClose={() => setSheet(null)} />}
        {sheet === 'crave' && user && <CraveSheet user={user} onSaved={refreshUser} onClose={() => setSheet(null)} />}
        {sheet === 'keys' && keys && <ApiKeysSheet keys={keys} onKeys={setKeys} onClose={() => setSheet(null)} />}
        <ConfirmDialog open={leaving} title="Abmelden?" description="Du kannst dich jederzeit wieder anmelden." confirmLabel="Abmelden"
            onCancel={() => setLeaving(false)} onConfirm={() => { logoutUser(); navigate('/login'); }} />
    </div>;
}

/** A setting that is on or off: the whole row switches. */
function SwitchRow({ icon, label, detail, value, onChange, divider = true }: {
    icon: ReactNode; label: string; detail: string; value: boolean | undefined; onChange: (value: boolean) => void; divider?: boolean;
}) {
    const on = value === true;
    return <button type="button" role="switch" aria-checked={on} disabled={value === undefined} onClick={() => onChange(!on)}
        className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left disabled:opacity-50" style={{ borderTop: divider ? '1px solid rgba(255,247,235,0.06)' : 'none' }}>
        <span className="shrink-0" style={{ color: EMBER }}>{icon}</span>
        <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] leading-snug" style={{ color: TEXT }}>{label}</span>
            <span className="mt-0.5 block text-[12px] leading-snug" style={{ color: FAINT }}>{detail}</span>
        </span>
        <span aria-hidden="true" className="relative h-6 w-10 shrink-0 rounded-full transition-colors" style={{ background: on ? EMBER : 'rgba(255,247,235,0.12)' }}>
            <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all" style={{ left: on ? 18 : 2 }} />
        </span>
    </button>;
}
