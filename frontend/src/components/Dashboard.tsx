import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import {
    getWeightHistory, getForgeHome, getForgeSessionStory, getForgeSessionStoryTexts, getConsistency,
    getTrackDay, getActiveForgeSession, getForgeToday, startForgeSession, completeForgeCourse, deleteForgeSession,
    getUiPreferences, listForgeProgressPhotos,
} from '../api/api';
import type {
    UserInfo, ForgeHome, ConsistencyData,
    WeightHistoryData, WeightHistoryEntry, WeightMeasurement, TrackDay, ForgeSession, ForgeToday, UiPreferences,
} from '../api/api';
import { UserRound } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import ForgeAlternativeStartSheet from './ForgeAlternativeStartSheet';
import WeightEntryCard from './WeightEntryCard';
import DayNoteCard from './DayNoteCard';
import { useWeeklyRecap } from './recap/useWeeklyRecap';
import ConsistencyDots from './home/ConsistencyDots';
import TrainingHero from './home/TrainingHero';
import NutritionToday from './home/NutritionToday';
import WeightGoalCard from './home/WeightGoalCard';
import SessionStoryPlayer from './sessionStory/SessionStoryPlayer';
import type { StoryCover } from './sessionStory/SessionStorySlides';
import { refreshNavStatus } from './nav/useNavStatus';
import PhotoCard from './home/PhotoCard';
import RagnarokCard from './home/RagnarokCard';
import HomeRank from './home/HomeRank';
import CraveInboxBanner from './track/CraveInboxBanner';

const ACCENT = '#ff9a3c';
const TEXT_DIM = 'rgba(242,236,226,0.45)';
/** Before noon an un-weighed morning puts the scale first (switch "Morgens zuerst wiegen"). */
const WEIGH_IN_UNTIL_HOUR = 12;
/** A progress photo older than this is due. */
const PHOTO_DUE_DAYS = 7;
const DEFAULT_PREFERENCES: UiPreferences = { photo_card_due_first: true, weigh_in_first_morning: true, ragnarok_enabled: true };

const berlinNow = () => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return { day: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')) };
};

type LayoutContext = { user: UserInfo | null; refreshUser: () => Promise<UserInfo> };

export default function Dashboard() {
    const { user } = useOutletContext<LayoutContext>();
    const navigate = useNavigate();

    const [weightHistory, setWeightHistory] = useState<WeightHistoryEntry[]>([]);
    const [weightLatest, setWeightLatest] = useState<WeightMeasurement | null>(null);
    const [weightToday, setWeightToday] = useState<WeightMeasurement[]>([]);
    const [trackDay, setTrackDay] = useState<TrackDay | null>(null);
    const [trackFailed, setTrackFailed] = useState(false);
    const [forgeHome, setForgeHome] = useState<ForgeHome | null>(null);
    const [consistency, setConsistency] = useState<ConsistencyData | null>(null);
    const [weighInFirst, setWeighInFirst] = useState<boolean | null>(null);
    const [story, setStory] = useState<{ id: string; cover: StoryCover } | null>(null);
    const [forgeToday, setForgeToday] = useState<ForgeToday | null>(null);
    const [alternativePickerOpen, setAlternativePickerOpen] = useState(false);
    const [activeForgeSession, setActiveForgeSession] = useState<ForgeSession | null>(null);
    const [forgeError, setForgeError] = useState<string | null>(null);
    const [startingSession, setStartingSession] = useState(false);
    const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

    // The chart starts at the start date of the weight goal in the profile (last 90 days without one).
    const [weightGoal, setWeightGoal] = useState<WeightHistoryData['goal'] | null>(null);

    const refreshForgeDashboard = useCallback(() => {
        getForgeToday().then(setForgeToday).catch(() => { });
        getForgeHome().then(setForgeHome).catch(() => { });
        getActiveForgeSession().then(setActiveForgeSession).catch(() => { });
    }, []);

    // The two Home switches from the settings: they only change the order here, never any scoring.
    const [preferencesLoad] = useState(() => getUiPreferences().catch(() => DEFAULT_PREFERENCES));
    const [preferences, setPreferences] = useState<UiPreferences>(DEFAULT_PREFERENCES);
    const [latestPhoto, setLatestPhoto] = useState<string | null | undefined>(undefined);
    useEffect(() => {
        preferencesLoad.then(setPreferences);
        listForgeProgressPhotos(1).then((result) => setLatestPhoto(result.items[0]?.taken_on ?? null)).catch(() => setLatestPhoto(null));
    }, [preferencesLoad]);

    const weightRequest = useRef(0);
    const loadWeights = useCallback(() => {
        const request = ++weightRequest.current;
        Promise.all([getWeightHistory(), preferencesLoad]).then(([d, prefs]) => {
            if (request !== weightRequest.current) return; // a newer reload is already on its way
            setWeightHistory(d.entries); setWeightLatest(d.latest); setWeightToday(d.today); setWeightGoal(d.goal);
            // Decided once: saving the morning weight must not make the card jump away under the finger.
            setWeighInFirst((current) => current ?? (prefs.weigh_in_first_morning && d.today.length === 0 && berlinNow().hour < WEIGH_IN_UNTIL_HOUR));
        }).catch(() => { });
    }, [preferencesLoad]);

    useEffect(() => { loadWeights(); }, [loadWeights]);

    // A weighing saved by the entry card shows up right away; the chart and the day's list are reloaded.
    const handleWeightSaved = useCallback((entry: WeightMeasurement) => {
        setWeightLatest(previous => (!previous || entry.date >= previous.date ? entry : previous));
        loadWeights();
    }, [loadWeights]);

    const loadTrackDay = useCallback(() => {
        getTrackDay(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
            .then(setTrackDay).catch(() => setTrackFailed(true));
    }, []);
    // A goal accepted in the weekly recap changes today's targets.
    const recap = useWeeklyRecap(loadTrackDay);

    useEffect(() => {
        loadTrackDay();
        getConsistency().then(setConsistency).catch(() => { });
        refreshForgeDashboard();

        const berlinDay = () => new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(new Date());
        let observedDay = berlinDay();
        // Coming back fires both events; one reload is enough.
        let refreshedAt = Date.now();
        const refreshOnReturn = () => {
            if (Date.now() - refreshedAt < 1000) return;
            refreshedAt = Date.now();
            refreshForgeDashboard();
        };
        const refreshOnVisible = () => { if (document.visibilityState === 'visible') refreshOnReturn(); };
        const dayCheck = window.setInterval(() => {
            const currentDay = berlinDay();
            if (currentDay !== observedDay) {
                observedDay = currentDay;
                refreshForgeDashboard();
            }
        }, 60_000);
        window.addEventListener('focus', refreshOnReturn);
        document.addEventListener('visibilitychange', refreshOnVisible);
        return () => {
            window.clearInterval(dayCheck);
            window.removeEventListener('focus', refreshOnReturn);
            document.removeEventListener('visibilitychange', refreshOnVisible);
        };
    }, [refreshForgeDashboard, loadTrackDay]);

    const now = berlinNow();
    const greeting = now.hour < 11 ? 'Guten Morgen' : now.hour < 17 ? 'Servus' : 'Guten Abend';
    const morningWeighIn = weighInFirst === true;
    const loadStory = useMemo(() => (story ? () => getForgeSessionStory(story.id) : null), [story]);
    const loadStoryTexts = useMemo(() => (story ? () => getForgeSessionStoryTexts(story.id) : undefined), [story]);
    const closeStory = useCallback(() => setStory(null), []);
    const openStory = (sessionId: string) => {
        const done = forgeHome?.done_today.find((item) => item.id === sessionId);
        if (!done) return;
        setStory({ id: sessionId, cover: { name: done.name, volume: done.volume_kg, minutes: done.minutes, sets: done.sets, reps: 0, records: null, headline: '' } });
    };
    const homeRoutine = forgeToday?.routine ?? null;
    const availableTrainingPlans = forgeToday?.program?.routines
        .map((routine) => routine.plan)
        .filter((plan, index, plans) => plans.findIndex((candidate) => candidate.id === plan.id) === index) ?? [];
    // Empty and AI-composed sessions are always possible, so the card is shown once today's data is loaded.

    const handleStartRoutine = async (routine: NonNullable<ForgeToday['routine']>) => {
        if (startingSession) return;
        setStartingSession(true); setForgeError(null);
        try {
            if (routine.plan_type === 'course') {
                await completeForgeCourse(routine.id, forgeToday?.program?.id);
                setForgeToday(await getForgeToday());
                setAlternativePickerOpen(false);
                return;
            }
            const session = await startForgeSession(routine.id, forgeToday?.program?.id);
            setActiveForgeSession(session.status === 'active' ? session : null);
            setAlternativePickerOpen(false);
            navigate(`/forge/session/${session.id}?prepare=1`);
        } catch (caught: unknown) {
            setForgeError(caught instanceof Error ? caught.message : routine.plan_type === 'course' ? 'Kurs konnte nicht als erledigt markiert werden.' : 'Session konnte nicht gestartet werden.');
        } finally { setStartingSession(false); }
    };

    const handleDiscardForgeSession = async () => {
        if (!activeForgeSession || startingSession) return;
        setStartingSession(true); setForgeError(null);
        try {
            await deleteForgeSession(activeForgeSession.id);
            setActiveForgeSession(null);
            refreshNavStatus();
            refreshForgeDashboard();
        } catch (caught: unknown) {
            setForgeError(caught instanceof Error ? caught.message : 'Session konnte nicht verworfen werden.');
        } finally { setStartingSession(false); }
    };

    const weighIn = <WeightEntryCard latest={weightLatest} today={weightToday} onSaved={handleWeightSaved} onDeleted={loadWeights} />;
    const training = forgeToday ? <TrainingHero
        routine={homeRoutine}
        rotation={forgeToday.mode === 'rotation'}
        active={activeForgeSession}
        home={forgeHome}
        starting={startingSession}
        onStart={(routine) => void handleStartRoutine(routine)}
        onAlternative={() => setAlternativePickerOpen(true)}
        onContinue={() => activeForgeSession && navigate(`/forge/session/${activeForgeSession.id}`)}
        onDiscard={() => setDiscardDialogOpen(true)}
        onStory={openStory}
    /> : <div className="forge-skeleton h-[220px] rounded-3xl" aria-hidden="true" />;
    const nutrition = trackDay
        ? <NutritionToday day={trackDay} onGoals={() => navigate('/settings#tagesziele')} onTrack={() => navigate('/nutrition/track')} />
        : !trackFailed && <div className="forge-skeleton h-[212px] rounded-3xl" aria-hidden="true" />;
    // Once today's training is done, the day's food comes first again.
    const trainedToday = !activeForgeSession && Boolean(forgeHome?.done_today.length);
    const photoAge = latestPhoto ? Math.round((Date.parse(`${now.day}T12:00:00`) - Date.parse(`${latestPhoto}T12:00:00`)) / 86_400_000) : null;
    const photoDue = photoAge !== null && photoAge > PHOTO_DUE_DAYS && preferences.photo_card_due_first;
    const photos = latestPhoto !== undefined && <PhotoCard latest={latestPhoto} today={now.day} due={photoDue}
        onCamera={() => navigate('/forge/progress?camera=1')} onOpen={() => navigate('/forge/progress')} />;

    return (
        <div className="space-y-4">
            {/* ── Greeting ── */}
            <header className="forge-anim flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <p className="text-[13px]" style={{ color: TEXT_DIM }}>{greeting},</p>
                    <h1 className="forge-display mt-1 truncate text-[38px]" style={{ color: '#f2ece0' }}>
                        {user?.first_name || user?.username || '\u00a0'}
                    </h1>
                </div>
                {preferences.ranks_enabled !== false && <HomeRank />}
                {consistency && <ConsistencyDots data={consistency} />}
                {recap.headerButton}
                <button type="button" onClick={() => navigate('/settings')} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: ACCENT, background: 'rgba(255,154,60,0.10)', border: '1px solid rgba(255,154,60,0.18)' }} aria-label="Profil und Einstellungen öffnen"><UserRound size={19} /></button>
            </header>

            {/* A recipe sent from Crave waits right at the top until it is tracked or dismissed. */}
            <CraveInboxBanner />

            {recap.card}
            {recap.overlays}

            {photoDue && photos}

            {/* What is due now comes first: a running session, then the morning weigh-in, then the day. */}
            {activeForgeSession && training}
            {morningWeighIn && <WeightEntryCard latest={weightLatest} today={weightToday} onSaved={handleWeightSaved} onDeleted={loadWeights} morning />}
            {!activeForgeSession && !trainedToday && training}
            {nutrition}
            {trainedToday && training}
            {preferences.ragnarok_enabled !== false && <RagnarokCard />}
            {forgeError && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{forgeError}</div>}

            {weighInFirst === false && weighIn}
            {weightHistory.length > 0 && <WeightGoalCard entries={weightHistory} goal={weightGoal} today={now.day} onEditGoal={() => navigate('/settings#gewichtsziel')} />}
            {!photoDue && photos}

            <DayNoteCard />

            {alternativePickerOpen && <ForgeAlternativeStartSheet plans={availableTrainingPlans} suggestedPlanId={homeRoutine?.id ?? null} startingPlan={startingSession} onStartPlan={(plan) => void handleStartRoutine(plan)} onSessionCreated={(session) => { setActiveForgeSession(session); setAlternativePickerOpen(false); navigate(`/forge/session/${session.id}?prepare=1`); }} onClose={() => setAlternativePickerOpen(false)} />}
            <ConfirmDialog open={discardDialogOpen} busy={startingSession} destructive title="Aktive Session verwerfen?" description="Bereits eingetragene Sätze gehen verloren und können nicht wiederhergestellt werden." confirmLabel="Session verwerfen" onCancel={() => setDiscardDialogOpen(false)} onConfirm={() => { setDiscardDialogOpen(false); void handleDiscardForgeSession(); }} />
            {story && loadStory && <SessionStoryPlayer cover={story.cover} load={loadStory} loadTexts={loadStoryTexts} onClose={closeStory} />}
        </div>
    );
}

// end of file
