/** What each page loads, in one place: the page itself and the press that leads to it ask for the same thing. */
import {
  getForgeExerciseHistory, getForgeExercises, getForgeHistoryOverview, getForgeMachineProfiles, getForgePlanOverview, getForgePlans, getForgePrograms, getForgeSession, getForgeToday,
  getFoodDetail, getGoals, getGoogleHealthStatus, getHome, getHomeRagnarok, getMealSlots, getMe, getNutritionInbox, getNutritionOverview, getPendingUsers, getRagnarok, getRanks, getRecentFoods, getSmartTrackSettings,
  getTrackDay, getTrackDayEntries, getUiPreferences, listForgeProgressPhotos, listPersonalApiKeys,
} from '../api/api';
import type {
  FoodSource, ForgeExercise, ForgeMachineProfile, ForgePlan, ForgePlanOverview, ForgeProgram, ForgeSession, GoalsData, GoogleHealthStatus, HomeAnswer, InboxRecipe, MealSlot, PendingUser,
  PersonalApiKey, RagnarokSummary, RankOverview, SmartTrackSettings, TrackDay, TrackEntry, UiPreferences,
} from '../api/api';
import { loadPage } from './usePageData';
import type { PageSource } from './usePageData';
import { warmPlanImages } from '../components/forge/planImageCache';
import { berlinToday } from '../components/track/trackUtils';

/**
 * How long an answer may be shown again without asking. Everything the user does in the app and every return from the
 * background ends it earlier (loading/fresh), so this only limits what other devices change while Forge is open.
 */
const DAILY_MS = 3 * 60_000;
const STRUCTURE_MS = 10 * 60_000;

const page = <T,>(key: string, load: () => Promise<T>, keepMs = DAILY_MS, changedBy?: RegExp): PageSource<T> => ({ key, load, keepMs, changedBy });
/** An extra: without it the page still works. */
const extra = <T,>(request: Promise<T>): Promise<T | null> => request.catch(() => null);

/* ── Home ── */

export interface HomeData extends HomeAnswer {
  /** The creature of the week; undefined while its own answer is still on its way (its place is kept). */
  beast?: RagnarokSummary | null;
}

const RAGNAROK_KEY = 'forge.ragnarok';
/** Home is not held up by the creature for longer than this. */
const BEAST_PATIENCE_MS = 350;

async function loadHome(): Promise<HomeData> {
  // Known from the last visit: both answers are asked for side by side.
  const expected = localStorage.getItem(RAGNAROK_KEY) === '1' ? getHomeRagnarok().catch(() => null) : null;
  const home = await getHome();
  try { if (home.ragnarok) localStorage.setItem(RAGNAROK_KEY, '1'); else localStorage.removeItem(RAGNAROK_KEY); } catch { /* storage unavailable */ }
  if (!home.ragnarok) return { ...home, beast: null };
  const late = new Promise<undefined>((resolve) => { window.setTimeout(() => resolve(undefined), BEAST_PATIENCE_MS); });
  return { ...home, beast: await Promise.race([expected ?? getHomeRagnarok().catch(() => null), late]) };
}

export const homePage = page<HomeData>('home', loadHome);

/** On Home the shared answer already holds it; elsewhere it is asked for by itself. */
export async function fromHome<T>(pick: (home: HomeData) => T | null, request: () => Promise<T>): Promise<T> {
  const { pathname } = window.location;
  if (pathname !== '/' && pathname !== '/dashboard') return request();
  return pick(await loadPage(homePage)) ?? request();
}

/* ── Nutrition ── */

/** Addresses whose writes change what was eaten or how the day is divided. */
const FOOD_WRITES = /^\/api\/(nutrition|goals|briefing\/chat|recaps)/;

export interface FoodDay { day: TrackDay; slots: MealSlot[]; entries: TrackEntry[]; inbox: InboxRecipe[] }

export const foodDayPage = (date: string) => page<FoodDay>(`food:${date}`, async () => {
  const [day, slots, entries, inbox] = await Promise.all([
    getTrackDay(date), getMealSlots(), getTrackDayEntries(date),
    getNutritionInbox().catch(() => ({ items: [] as InboxRecipe[] })),
  ]);
  return { day, slots: slots.items, entries: entries.items, inbox: inbox.items };
}, DAILY_MS, FOOD_WRITES);

/** What a meal usually holds, below its search field. */
export const recentFoods = (slotId: string | null, date: string) => page(`recent:${slotId ?? 'unassigned'}:${date}`, () => getRecentFoods({ slotId, date }), DAILY_MS, FOOD_WRITES);
export const foodPage = (source: FoodSource, id: string, slotId: string | null) => page(`food-detail:${source}:${id}:${slotId ?? ''}`, () => getFoodDetail(source, id, slotId), STRUCTURE_MS, FOOD_WRITES);

export const foodStatsPage = page('food-stats', getNutritionOverview, DAILY_MS, FOOD_WRITES);

/* ── Training ── */

/** Addresses whose writes change plans, exercises, machines or finished sessions. */
const TRAINING_WRITES = /^\/api\/(forge|briefing\/chat)/;

export interface PlanData { plans: ForgePlan[]; programs: ForgeProgram[]; overview: ForgePlanOverview | null }
export const planPage = page<PlanData>('plan', async () => {
  const [plans, programs, overview] = await Promise.all([getForgePlans(), getForgePrograms(), extra(getForgePlanOverview())]);
  warmPlanImages(plans);
  return { plans: [...plans].sort((a, b) => a.position - b.position), programs, overview };
}, STRUCTURE_MS, TRAINING_WRITES);

/** What is up next, for the quick menu. */
export const nextTraining = page('next-training', getForgeToday, DAILY_MS, TRAINING_WRITES);

export const exerciseList = page('exercises', getForgeExercises, STRUCTURE_MS, TRAINING_WRITES);

/** The machines alone, for the forms that link them. */
export const profileList = page('machine-list', getForgeMachineProfiles, STRUCTURE_MS, TRAINING_WRITES);

export interface TrainingDayData extends PlanData { exercises: ForgeExercise[] }
/** Every training day comes from the same two answers, so opening a second one is instant. */
export const trainingDayPage = page<TrainingDayData>('training-day', async () => {
  const [plan, exercises] = await Promise.all([loadPage(planPage), loadPage(exerciseList)]);
  return { ...plan, exercises };
}, STRUCTURE_MS, TRAINING_WRITES);

export interface LibraryData { exercises: ForgeExercise[]; plans: ForgePlan[]; overview: ForgePlanOverview | null; profiles: number | null }
export const libraryPage = page<LibraryData>('library', async () => {
  const [plan, exercises, profiles] = await Promise.all([loadPage(planPage), loadPage(exerciseList), extra(loadPage(profileList))]);
  return { exercises, plans: plan.plans, overview: plan.overview, profiles: profiles?.length ?? null };
}, STRUCTURE_MS, TRAINING_WRITES);

export interface MachinesData { profiles: ForgeMachineProfile[]; exercises: ForgeExercise[] }
export const machinesPage = page<MachinesData>('machines', async () => {
  const [profiles, exercises] = await Promise.all([loadPage(profileList), loadPage(exerciseList)]);
  return { profiles, exercises };
}, STRUCTURE_MS, TRAINING_WRITES);

export interface SessionData { session: ForgeSession; exercises: ForgeExercise[]; profiles: ForgeMachineProfile[]; ranks: RankOverview | null }
/** The ranks stand above the sets; they are waited for this long, so they do not push the sets down later. */
const RANKS_PATIENCE_MS = 600;
/** A workout with what its sheets need. Kept only for the tap that leads there: the coach writes into it as well. */
export const sessionPage = (id: string) => page<SessionData>(`session:${id}`, async () => {
  const late = new Promise<null>((resolve) => { window.setTimeout(() => resolve(null), RANKS_PATIENCE_MS); });
  const ranked = extra(getRanks());
  const [session, exercises, profiles] = await Promise.all([getForgeSession(id), loadPage(exerciseList), loadPage(profileList)]);
  return { session, exercises, profiles, ranks: await Promise.race([ranked, late]) };
}, 10_000);

/** What was lifted before. Checking sets does not change it, only a finished, corrected or deleted workout does. */
export const liftedBefore = (id: string, machine: string | null) =>
  page(`lifted:${id}:${machine ?? ''}`, () => getForgeExerciseHistory(id, machine), STRUCTURE_MS, /^\/api\/forge\/sessions\/[^/]+(\/complete)?$/);

export const historyPage = page('history', getForgeHistoryOverview, STRUCTURE_MS, TRAINING_WRITES);
export const exerciseHistoryPage = (id: string, machine: string | null) =>
  page(`exercise:${id}:${machine ?? 'all'}`, () => getForgeExerciseHistory(id, machine), STRUCTURE_MS, TRAINING_WRITES);
export const photosPage = page('photos', () => listForgeProgressPhotos(100), STRUCTURE_MS, /^\/api\/(forge\/progress|briefing\/weight)/);

/** The city. Kept only from the press until it opens: every visit settles what happened since. */
export const ragnarokPage = page('ragnarok', getRagnarok, 10_000);

/* ── Profile ── */

export interface ProfileData {
  goals: GoalsData | null;
  health: GoogleHealthStatus | null;
  keys: PersonalApiKey[];
  preferences: UiPreferences | null;
  tracking: SmartTrackSettings | null;
  /** Accounts waiting to be let in; null for everyone who does not decide that. */
  waiting: PendingUser[] | null;
}
export const profilePage = page<ProfileData>('profile', async () => {
  // Who is asking decides whether there is a list of new accounts.
  const waiting = getMe().then((me) => (me.is_admin ? getPendingUsers() : null));
  const [goals, health, keys, preferences, tracking, pending] = await Promise.all([
    getGoals(), extra(getGoogleHealthStatus()), extra(listPersonalApiKeys()), extra(getUiPreferences()), extra(getSmartTrackSettings()), extra(waiting),
  ]);
  return { goals, health, keys: keys?.items ?? [], preferences, tracking, waiting: pending };
});

/* ── Ahead of the tap ── */

function mealOf(path: string): { slotId: string | null; date: string } | null {
  const { pathname, searchParams } = new URL(path, window.location.origin);
  const slot = /^\/nutrition\/track\/([^/]+)$/.exec(pathname)?.[1];
  return slot ? { slotId: slot === 'unassigned' ? null : slot, date: searchParams.get('date') ?? berlinToday() } : null;
}

function sourceOf(path: string): PageSource<unknown> | null {
  const meal = mealOf(path);
  if (meal) return foodDayPage(meal.date);
  const { pathname, searchParams } = new URL(path, window.location.origin);
  if (pathname === '/dashboard') return homePage;
  if (pathname === '/forge') return planPage;
  if (pathname === '/forge/exercises') return libraryPage;
  if (pathname === '/forge/machine-profiles') return machinesPage;
  if (pathname === '/forge/history') return historyPage;
  if (pathname === '/forge/progress') return photosPage;
  if (pathname.startsWith('/forge/days/')) return trainingDayPage;
  const session = /^\/forge\/session\/([^/]+)$/.exec(pathname);
  if (session) return sessionPage(session[1]);
  const exercise = /^\/forge\/exercises\/([^/]+)\/history$/.exec(pathname);
  if (exercise) return exerciseHistoryPage(exercise[1], null);
  if (pathname === '/nutrition/track') return foodDayPage(searchParams.get('date') ?? berlinToday());
  if (pathname === '/nutrition') return foodStatsPage;
  if (pathname === '/settings') return profilePage;
  if (pathname === '/ragnarok') return ragnarokPage;
  return null;
}

/** Asks for the page while the finger is still on the way up: by the time it opens, the answer is often there. */
export function warm(path: string): void {
  const source = sourceOf(path);
  if (source) void loadPage(source).catch(() => undefined);
  const meal = mealOf(path);
  if (meal) void loadPage(recentFoods(meal.slotId, meal.date)).catch(() => undefined);
}
/** For a control that leads to `path`. */
export const warmOn = (path: string) => ({ onPointerDown: () => warm(path) });
