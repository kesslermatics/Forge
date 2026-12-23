import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Check, ChefHat, ChevronRight, Copy, Dumbbell, Flame, Globe, HeartPulse, House, KeyRound, LogOut, Salad, ScrollText, Swords, UserPlus } from 'lucide-react';
import { logoutUser, updateLanguage, updateUiPreferences, updateUserProfile } from '../api/api';
import type { GoalsData, UiPreferences, UserInfo, WeightGoal } from '../api/api';
import { useLanguage } from '../i18n';
import type { Lang } from '../i18n';
import PageLoad from '../loading/PageLoad';
import { profilePage } from '../loading/pages';
import type { ProfileData } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import { publishPreferences } from './uiPreferences';
import { useGoBack } from './navigation';
import { FormFeedback } from './form/FormSheet';
import type { Feedback } from './form/FormSheet';
import { Segment } from './form/fields';
import { heatColor } from './forgeSession/heat';
import { DIM, FAINT, HOT, TEXT } from './forge/workshop';
import PageHead from './forge/PageHead';
import { useSmartSettings } from './track/useSmartTrack';
import { Row, Section } from './profile/ui';
import { dayMonth, kg } from './profile/format';
import { DailyTargetsSheet, RulesSheet, WeightGoalSheet } from './profile/GoalSheets';
import { ApiKeysSheet, CraveSheet, GoogleHealthSheet, PersonSheet } from './profile/AccountSheets';
import { GameSheet, HomeSheet, TrackingSheet, TrainingSheet } from './profile/SettingSheets';
import ConfirmDialog from './ConfirmDialog';
import PendingAccounts from './profile/PendingAccounts';

type LayoutContext = { user: UserInfo | null; refreshUser: () => Promise<UserInfo> };
type Sheet = 'person' | 'weight' | 'targets' | 'rules' | 'training' | 'tracking' | 'home' | 'game' | 'health' | 'crave' | 'keys' | null;

/** Links from the rest of the app open the matching sheet directly. */
const HASH_SHEETS: Record<string, Sheet> = { '#gewichtsziel': 'weight', '#tagesziele': 'targets', '#regeln': 'rules' };
const GOOGLE_OUTCOMES: Record<string, string> = {
  connected: 'Google Health ist verbunden.',
  declined: 'Die Google-Verbindung wurde nicht bestätigt.',
  invalid_state: 'Die Google-Verbindung ist abgelaufen. Bitte starte sie erneut.',
  failed: 'Google Health konnte nicht verbunden werden.',
};
const UNSAVED: Feedback = { type: 'error', text: 'Die Einstellung konnte nicht gespeichert werden.' };

/**
 * The profile: you and your goals on top, below that one line per topic with what is set right now. A line opens a
 * small sheet with the switches and what they do.
 */
export default function SettingsPage() {
  const { user, refreshUser } = useOutletContext<LayoutContext>();
  const goBack = useGoBack('/dashboard');
  const page = usePageData(profilePage);
  return <div className="space-y-6 pb-4">
    <PageHead title="Profil" onBack={goBack} />
    <PageLoad id="profile" data={user ? page.data : undefined} error={page.error} onRetry={page.retry} cards={[72, 210, 236, 178, 178]} className="space-y-6">
      {(data) => user && <Profile user={user} refreshUser={refreshUser} data={data} update={page.update} />}
    </PageLoad>
  </div>;
}

function Profile({ user, refreshUser, data, update }: { user: UserInfo; refreshUser: () => Promise<UserInfo>; data: ProfileData; update: (next: (current: ProfileData) => ProfileData) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang } = useLanguage();
  const { goals, health, keys, preferences, waiting } = data;
  const [sheet, setSheet] = useState<Sheet>(() => HASH_SHEETS[location.hash] ?? null);
  const [notice, setNotice] = useState<Feedback>(() => {
    const outcome = new URLSearchParams(location.search).get('google_health');
    return outcome ? { type: outcome === 'connected' ? 'success' : 'error', text: GOOGLE_OUTCOMES[outcome] ?? GOOGLE_OUTCOMES.failed } : null;
  });
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const tracking = useSmartSettings(data.tracking);
  const put = (patch: Partial<ProfileData>) => update((current) => ({ ...current, ...patch }));
  const open = (next: Sheet) => { setNotice(null); setSheet(next); };
  const close = () => setSheet(null);

  useEffect(() => {
    if (window.location.search.includes('google_health')) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  // Everything below is shown at once and put back if saving fails.
  const changePreference = async (patch: Partial<UiPreferences>) => {
    if (!preferences) return;
    setNotice(null);
    put({ preferences: { ...preferences, ...patch } });
    try { const saved = await updateUiPreferences(patch); put({ preferences: saved }); publishPreferences(saved); }
    catch { put({ preferences }); setNotice(UNSAVED); }
  };
  const [ahead, setAhead] = useState<Partial<Pick<UserInfo, 'confirm_weight_increases' | 'fixed_warmups'>>>({});
  const training = { confirm_weight_increases: user.confirm_weight_increases, fixed_warmups: user.fixed_warmups, ...ahead };
  const changeTraining = async (patch: typeof ahead) => {
    setNotice(null);
    const before = training;
    setAhead((current) => ({ ...current, ...patch }));
    try { await updateUserProfile(patch); await refreshUser(); }
    catch { setAhead(before); setNotice(UNSAVED); }
  };
  const changeLanguage = async (next: Lang) => {
    if (next === lang) return;
    setNotice(null);
    try { await updateLanguage(next); localStorage.setItem('lang', next); await refreshUser(); }
    catch { setNotice({ type: 'error', text: 'Sprache konnte nicht geändert werden.' }); }
  };
  const copyId = async () => {
    try { await navigator.clipboard.writeText(user.id); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* not allowed */ }
  };
  const goalsSaved = (next: GoalsData) => { put({ goals: next }); close(); };

  const name = user.first_name?.trim() || user.username;
  const targets = goals?.nutrition;
  const rules = goals?.nutrition_rules?.trim();
  const liveKeys = keys.filter((key) => !key.revoked_at).length;
  const ragnarok = preferences?.ragnarok_enabled !== false;
  const ranks = preferences?.ranks_enabled !== false;
  const homeMoves = [preferences?.weigh_in_first_morning && 'Waage', preferences?.photo_card_due_first && 'Foto'].filter(Boolean).join(' und ');

  return <>
    <button type="button" onClick={() => open('person')} className="tap flex w-full items-center gap-4 text-left" aria-label={`${name}, Name und Größe ändern`}>
      <span className="forge-display flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full text-[34px]"
        style={{ color: HOT, background: 'radial-gradient(circle at 50% 35%, rgba(255,154,60,0.28), rgba(255,154,60,0.06) 70%)', boxShadow: '0 0 0 2px rgba(255,154,60,0.45), 0 0 30px -6px rgba(255,140,40,0.55)' }}>
        {name.charAt(0).toUpperCase() || '?'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="forge-display block truncate pb-0.5 text-[30px]" style={{ color: TEXT }}>{name}</span>
        <span className="block truncate text-[13px]" style={{ color: DIM }}>@{user.username} · {user.height_cm ? `${user.height_cm} cm` : 'Größe fehlt noch'}</span>
      </span>
      <ChevronRight size={16} className="mr-4 shrink-0" style={{ color: FAINT }} />
    </button>

    <div className="empty:hidden"><FormFeedback feedback={sheet ? null : notice} /></div>
    {waiting && <PendingAccounts users={waiting} onUsers={(users) => put({ waiting: users })} />}

    {goals && <Section id="ziele" title="Ziele">
      <WeightGoalRow goal={goals.weight} onOpen={() => open('weight')} />
      <Row icon={<Flame size={18} />} label="Tagesziele" value={targets ? <span className="forge-number" style={{ color: TEXT }}>{targets.kcal.toLocaleString('de-DE')} kcal</span> : 'nicht gesetzt'}
        detail={targets ? `${targets.protein} g Protein · ${targets.carbs} g KH · ${targets.fat} g Fett` : undefined} onClick={() => open('targets')} />
      <Row icon={<ScrollText size={18} />} label="Regeln für den Coach" value={rules ? undefined : 'keine'} detail={rules ? <span className="line-clamp-2">{rules}</span> : undefined} onClick={() => open('rules')} />
    </Section>}

    <Section title="Einstellungen">
      <Row divider={false} icon={<Dumbbell size={18} />} label="Training" value={training.confirm_weight_increases ? 'fragt vor mehr Gewicht' : 'steigert direkt'} onClick={() => open('training')} />
      {tracking.settings && <Row icon={<Salad size={18} />} label="Ernährung tracken" value={`${tracking.settings.weigh_state === 'raw' ? 'roh' : 'gekocht'}${tracking.settings.min_kcal ? `, ab ${tracking.settings.min_kcal} kcal` : ''}`} onClick={() => open('tracking')} />}
      {preferences && <Row icon={<House size={18} />} label="Home" value={homeMoves ? `${homeMoves} zuerst` : 'feste Reihenfolge'} onClick={() => open('home')} />}
      {preferences && <Row icon={<Swords size={18} />} label="Ragnarök und Ränge" value={ragnarok && ranks ? 'an' : ragnarok ? 'ohne Ränge' : ranks ? 'nur Ränge' : 'aus'} onClick={() => open('game')} />}
    </Section>

    <Section title="Verbindungen">
      <Row divider={false} icon={<HeartPulse size={18} />} label="Google Health"
        value={<span className="inline-flex items-center gap-2">{health?.connected && <span className="h-2 w-2 rounded-full" style={{ background: '#8fe0b5', boxShadow: '0 0 8px rgba(143,224,181,0.7)' }} />}
          {!health ? 'nicht erreichbar' : !health.configured ? 'nicht eingerichtet' : health.connected ? 'verbunden' : health.status === 'reauthorization_required' ? 'neu verbinden' : 'aus'}</span>}
        onClick={health ? () => open('health') : undefined} />
      <Row icon={<ChefHat size={18} />} label="Crave" value={user.crave_email || (user.username.includes('@') ? user.username : 'nicht verbunden')} onClick={() => open('crave')} />
      <Row icon={<KeyRound size={18} />} label="API-Schlüssel" value={liveKeys ? `${liveKeys} aktiv` : 'keine'} onClick={() => open('keys')} />
    </Section>

    <Section title="App und Konto">
      <Row divider={false} icon={<Globe size={18} />} label="Sprache" trailing={
        <span className="-my-1.5 w-[172px]"><Segment small label="Sprache" value={lang} onChange={(next) => void changeLanguage(next)} options={[{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }]} /></span>} />
      {waiting?.length === 0 && <Row icon={<UserPlus size={18} />} label="Neue Konten" value="niemand wartet" />}
      <Row icon={copied ? <Check size={18} /> : <Copy size={18} />} label="Account-ID" value={<span className="font-mono text-[11.5px]">{copied ? 'kopiert' : user.id.slice(0, 8)}</span>} onClick={() => void copyId()} trailing={<span />} />
      <Row icon={<LogOut size={18} />} label="Abmelden" danger onClick={() => setLeaving(true)} />
    </Section>

    {sheet === 'person' && <PersonSheet user={user} onSaved={refreshUser} onClose={close} />}
    {sheet === 'weight' && goals && <WeightGoalSheet goals={goals} onSaved={goalsSaved} onClose={close} />}
    {sheet === 'targets' && goals && <DailyTargetsSheet goals={goals} onSaved={goalsSaved} onClose={close} />}
    {sheet === 'rules' && goals && <RulesSheet goals={goals} onSaved={goalsSaved} onClose={close} />}
    {sheet === 'training' && <TrainingSheet asks={training.confirm_weight_increases} fixedWarmups={training.fixed_warmups} feedback={notice} onClose={close}
      onAsks={(asks) => void changeTraining({ confirm_weight_increases: asks })} onFixedWarmups={(fixed) => void changeTraining({ fixed_warmups: fixed })} />}
    {sheet === 'tracking' && tracking.settings && <TrackingSheet settings={tracking.settings} onChange={(next) => { tracking.change(next); put({ tracking: next }); }} feedback={tracking.error ? { type: 'error', text: tracking.error } : null} onClose={close} />}
    {sheet === 'home' && preferences && <HomeSheet preferences={preferences} onChange={(patch) => void changePreference(patch)} feedback={notice} onClose={close} />}
    {sheet === 'game' && preferences && <GameSheet preferences={preferences} onChange={(patch) => void changePreference(patch)} feedback={notice} onClose={close} />}
    {sheet === 'health' && health && <GoogleHealthSheet status={health} onChanged={(next) => { put({ health: next }); void refreshUser(); }} onClose={close} />}
    {sheet === 'crave' && <CraveSheet user={user} onSaved={refreshUser} onClose={close} />}
    {sheet === 'keys' && <ApiKeysSheet keys={keys} onKeys={(next) => put({ keys: next })} onClose={close} />}
    <ConfirmDialog open={leaving} title="Abmelden?" description="Du kannst dich jederzeit wieder anmelden." confirmLabel="Abmelden"
      onCancel={() => setLeaving(false)} onConfirm={() => { logoutUser(); navigate('/login'); }} />
  </>;
}

/** The way from start to target as the same bar of metal as on Home. */
function WeightGoalRow({ goal, onOpen }: { goal: WeightGoal; onOpen: () => void }) {
  const { start_kg: start, current_kg: current, target_kg: target } = goal;
  const reached = goal.kg_to_go != null && (goal.kg_to_go === 0 || (start != null && target != null && current != null && (target < start ? current <= target : current >= target)));
  const progress = start != null && target != null && current != null && start !== target ? Math.min(1, Math.max(0, (current - start) / (target - start))) : null;
  return <button type="button" onClick={onOpen} className="tap block w-full px-4 py-4 text-left">
    <span className="flex items-baseline justify-between gap-3">
      <span className="text-[14.5px]" style={{ color: TEXT }}>Gewicht</span>
      <span className="flex items-center gap-3 text-[14px]" style={{ color: DIM }}>
        {target == null ? 'Ziel festlegen' : reached ? <span style={{ color: HOT }}>Ziel erreicht</span> : goal.kg_to_go != null ? <span>noch <span className="forge-number" style={{ color: TEXT }}>{kg(Math.abs(goal.kg_to_go))} kg</span></span> : <span className="forge-number">{kg(target)} kg</span>}
        <ChevronRight size={16} className="shrink-0 self-center" style={{ color: FAINT }} />
      </span>
    </span>
    {progress != null && target != null && <>
      <span className="mt-3 block h-2.5 rounded-[4px]" style={{ background: 'rgba(242,236,224,0.07)', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.6)' }}>
        <span className="block h-full rounded-[4px]" style={{ width: `${Math.max(2, progress * 100)}%`, background: `linear-gradient(90deg, ${heatColor(0.15)}, ${heatColor(0.2 + progress * 0.8)})`, boxShadow: `0 0 ${6 + progress * 12}px ${heatColor(0.3 + progress * 0.6, 0.3 + progress * 0.3)}` }} />
      </span>
      <span className="mt-2 flex justify-between text-[12px] tabular-nums" style={{ color: FAINT }}>
        <span>{kg(start!)} kg</span><span>{kg(target)} kg{goal.target_date ? ` bis ${dayMonth(goal.target_date)}` : ''}</span>
      </span>
    </>}
  </button>;
}
