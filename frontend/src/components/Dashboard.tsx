import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import {
    getWeightHistory, getForgeSessionStory, getForgeSessionStoryTexts, getTrackDay,
    startForgeSession, completeForgeCourse, deleteForgeSession,
} from '../api/api';
import type { HomePlan, UserInfo, WeightMeasurement } from '../api/api';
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
import Collapse from './track/Collapse';
import { useRowGlide } from './track/glide';
import { berlinToday } from './track/trackUtils';
import PageLoad from '../loading/PageLoad';
import { homePage } from '../loading/pages';
import type { HomeData } from '../loading/pages';
import { usePageData } from '../loading/usePageData';

const ACCENT = '#ff9a3c';
const TEXT_DIM = 'rgba(242,236,226,0.45)';
/** Before noon an un-weighed morning puts the scale first (switch "Morgens zuerst wiegen"). */
const WEIGH_IN_UNTIL_HOUR = 12;
/** A progress photo older than this is due. */
const PHOTO_DUE_DAYS = 7;
/** Typical heights on Home, for a device that has never shown it. */
const FIRST_CARDS = [220, 262, 160, 150, 230];

const berlinHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

type LayoutContext = { user: UserInfo | null; refreshUser: () => Promise<UserInfo>; name: string };
type Change = (next: (current: HomeData) => HomeData) => void;

export default function Dashboard() {
    const { name } = useOutletContext<LayoutContext>();
    const navigate = useNavigate();
    const { data: home, error, retry, update, reload } = usePageData(homePage);

    // A goal accepted in the weekly recap changes today's targets.
    const recap = useWeeklyRecap(home?.recap ?? null, useCallback(() => {
        getTrackDay(berlinToday()).then((day) => update((current) => ({ ...current, day }))).catch(() => undefined);
    }, [update]));

    // Back in the app, or a new day while it stayed open: everything is asked for again, quietly.
    useEffect(() => {
        let observedDay = berlinToday();
        let refreshedAt = Date.now();
        const refresh = () => {
            // Coming back fires both events; one reload is enough.
            if (document.visibilityState !== 'visible' || Date.now() - refreshedAt < 1000) return;
            refreshedAt = Date.now();
            void reload();
        };
        const dayCheck = window.setInterval(() => {
            if (berlinToday() === observedDay) return;
            observedDay = berlinToday();
            void reload();
        }, 60_000);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(dayCheck);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [reload]);

    const hour = berlinHour();
    const greeting = hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Servus' : 'Guten Abend';

    return (
        <div className="space-y-4">
            {/* ── Greeting: stands from the first moment, its signs on the right come with the page ── */}
            <header className="flex min-h-[66px] items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <p className="text-[13px]" style={{ color: TEXT_DIM }}>{greeting},</p>
                    <h1 className="forge-display mt-1 truncate text-[38px]" style={{ color: '#f2ece0' }}>{name || '\u00a0'}</h1>
                </div>
                {home && <div className="forge-fade-in flex shrink-0 items-center gap-3">
                    {home.preferences?.ranks_enabled !== false && <HomeRank data={home.ranks} />}
                    {home.consistency && <ConsistencyDots data={home.consistency} />}
                    {recap.headerButton}
                </div>}
                <button type="button" onClick={() => navigate('/settings')} className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: ACCENT, background: 'rgba(255,154,60,0.10)', border: '1px solid rgba(255,154,60,0.18)' }} aria-label="Profil und Einstellungen öffnen"><UserRound size={19} /></button>
            </header>

            <PageLoad id="home" data={home} error={error} onRetry={retry} cards={FIRST_CARDS}>
                {(loaded) => <HomeBody key={loaded.date} home={loaded} change={update} reload={reload} recapCard={recap.card} />}
            </PageLoad>
            {recap.overlays}
        </div>
    );
}

/** The cards of the day. Which one comes first is decided once, from the complete answer; saving something never reorders them. */
function HomeBody({ home, change, reload, recapCard }: { home: HomeData; change: Change; reload: () => Promise<void>; recapCard: React.ReactNode }) {
    const navigate = useNavigate();
    const today = home.date;
    const { active, facts, weights, training } = home;
    const [first] = useState(() => {
        const age = home.latest_photo ? Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${home.latest_photo}T12:00:00`)) / 86_400_000) : null;
        return {
            weighIn: home.preferences?.weigh_in_first_morning !== false && home.weights !== null && home.weights.today.length === 0 && berlinHour() < WEIGH_IN_UNTIL_HOUR,
            photo: age !== null && age > PHOTO_DUE_DAYS && home.preferences?.photo_card_due_first !== false,
        };
    });
    const [story, setStory] = useState<{ id: string; cover: StoryCover; from: DOMRect } | null>(null);
    const [alternativePickerOpen, setAlternativePickerOpen] = useState(false);
    const [forgeError, setForgeError] = useState<string | null>(null);
    const [startingSession, setStartingSession] = useState(false);
    const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    const beforeMove = useRowGlide(list);

    const weightRequest = useRef(0);
    const loadWeights = useCallback(() => {
        const request = ++weightRequest.current;
        getWeightHistory().then((next) => {
            if (request === weightRequest.current) change((current) => ({ ...current, weights: next })); // else a newer reload is on its way
        }).catch(() => undefined);
    }, [change]);
    // A weighing saved by the entry card shows up right away; the chart and the day's list are reloaded.
    const handleWeightSaved = useCallback((entry: WeightMeasurement) => {
        change((current) => (current.weights && (!current.weights.latest || entry.date >= current.weights.latest.date) ? { ...current, weights: { ...current.weights, latest: entry } } : current));
        loadWeights();
    }, [change, loadWeights]);

    const loadStory = useMemo(() => (story ? () => getForgeSessionStory(story.id) : null), [story]);
    const loadStoryTexts = useMemo(() => (story ? () => getForgeSessionStoryTexts(story.id) : undefined), [story]);
    const closeStory = useCallback(() => setStory(null), []);
    const openStory = (sessionId: string, from: DOMRect) => {
        const done = facts?.done_today.find((item) => item.id === sessionId);
        if (!done) return;
        setStory({ id: sessionId, from, cover: { name: done.name, volume: done.volume_kg, minutes: done.minutes, sets: done.sets, reps: 0, records: null, headline: '' } });
    };
    const plans = training?.plans ?? [];
    const routine = plans.find((plan) => plan.id === training?.routine_id) ?? null;

    const handleStartRoutine = async (plan: HomePlan) => {
        if (startingSession) return;
        setStartingSession(true); setForgeError(null);
        try {
            if (plan.plan_type === 'course') {
                await completeForgeCourse(plan.id, training?.program_id ?? undefined);
                setAlternativePickerOpen(false);
                beforeMove();
                await reload();
                return;
            }
            const session = await startForgeSession(plan.id, training?.program_id ?? undefined);
            setAlternativePickerOpen(false);
            navigate(`/forge/session/${session.id}?prepare=1`);
        } catch (caught: unknown) {
            setForgeError(caught instanceof Error ? caught.message : plan.plan_type === 'course' ? 'Kurs konnte nicht als erledigt markiert werden.' : 'Das Training konnte nicht gestartet werden.');
        } finally { setStartingSession(false); }
    };

    const handleDiscardForgeSession = async () => {
        if (!active || startingSession) return;
        setStartingSession(true); setForgeError(null);
        try {
            await deleteForgeSession(active.id);
            beforeMove();
            change((current) => ({ ...current, active: null }));
            refreshNavStatus();
            await reload();
        } catch (caught: unknown) {
            setForgeError(caught instanceof Error ? caught.message : 'Das Training konnte nicht verworfen werden.');
        } finally { setStartingSession(false); }
    };

    const weighIn = weights && <WeightEntryCard latest={weights.latest} today={weights.today} onSaved={handleWeightSaved} onDeleted={loadWeights} morning={first.weighIn}
        clothing={home.clothing?.items ?? null} onClothing={(items) => change((current) => ({ ...current, clothing: { items } }))} />;
    const trainingCard = <TrainingHero
        routine={routine}
        rotation={training?.mode === 'rotation'}
        active={active}
        home={facts}
        starting={startingSession}
        onStart={(plan) => void handleStartRoutine(plan)}
        onAlternative={() => setAlternativePickerOpen(true)}
        onContinue={() => active && navigate(`/forge/session/${active.id}`)}
        onDiscard={() => setDiscardDialogOpen(true)}
        onStory={openStory}
    />;
    const photos = <PhotoCard latest={home.latest_photo} today={today} due={first.photo}
        onCamera={() => navigate('/forge/progress?camera=1')} onOpen={() => navigate('/forge/progress')} />;
    // Once today's training is done, the day's food comes first again.
    const trainedToday = !active && Boolean(facts?.done_today.length);

    // What is due now comes first: a photo, a running session, the morning weigh-in, then the day.
    const cards: [key: string, card: React.ReactNode][] = [
        ['recap', recapCard],
        ['photo', first.photo && photos],
        ['training', active && trainingCard],
        ['weigh-in', first.weighIn && weighIn],
        ['training', !active && !trainedToday && trainingCard],
        ['nutrition', home.day && <NutritionToday day={home.day} onGoals={() => navigate('/settings#tagesziele')} onTrack={() => navigate('/nutrition/track')} />],
        ['training', trainedToday && trainingCard],
        ['ragnarok', home.ragnarok && home.preferences?.ragnarok_enabled !== false && home.beast !== null && <RagnarokCard summary={home.beast} />],
        ['weigh-in', !first.weighIn && weighIn],
        ['weight-goal', weights && weights.entries.length > 0 && <WeightGoalCard entries={weights.entries} goal={weights.goal} today={today} onEditGoal={() => navigate('/settings#gewichtsziel')} />],
        ['photo', !first.photo && photos],
        ['note', <DayNoteCard day={today} initial={home.note?.text ?? ''} />],
    ];

    return <>
        {/* A recipe sent from Crave waits right at the top until it is tracked or dismissed. */}
        <CraveInboxBanner initial={{ items: home.inbox?.items ?? [], slots: home.day?.slots ?? [] }} />
        <Collapse open={Boolean(forgeError)}><div className="pb-4"><p role="alert" className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{forgeError}</p></div></Collapse>
        <div ref={list} className="space-y-4">
            {cards.filter(([, card]) => card).map(([key, card]) => <div key={key} data-row={key}>{card}</div>)}
        </div>

        {alternativePickerOpen && <ForgeAlternativeStartSheet plans={plans} suggestedPlanId={routine?.id ?? null} startingPlan={startingSession} onStartPlan={(plan) => void handleStartRoutine(plan)} onSessionCreated={(session) => { setAlternativePickerOpen(false); navigate(`/forge/session/${session.id}?prepare=1`); }} onClose={() => setAlternativePickerOpen(false)} />}
        <ConfirmDialog open={discardDialogOpen} busy={startingSession} destructive title="Training verwerfen?" description="Bereits eingetragene Sätze gehen verloren und können nicht wiederhergestellt werden." confirmLabel="Verwerfen" onCancel={() => setDiscardDialogOpen(false)} onConfirm={() => { setDiscardDialogOpen(false); void handleDiscardForgeSession(); }} />
        {story && loadStory && <SessionStoryPlayer cover={story.cover} from={story.from} load={loadStory} loadTexts={loadStoryTexts} onClose={closeStory} />}
    </>;
}
