import type { MonthlyRecap, WeeklyRecap } from '../components/recap/types';
import type { SessionStory, SessionStoryTexts } from '../components/sessionStory/types';
import type { HeidPose, RagnarokLine, RagnarokResponse } from '../components/ragnarok/types';
import { forget } from '../loading/fresh';

/**
 * API utility for communicating with the FastAPI backend.
 */

const API_URL = import.meta.env.VITE_API_URL || 'https://forge.kesslermatics.com/api';
/** A path the backend returns (e.g. a signed picture link) as a full URL. */
export const apiUrl = (path: string) => `${API_URL}${path}`;

/* ── Token helpers ──────────────────────────────────────── */

export const getToken  = (): string | null => localStorage.getItem('token');
export const setToken  = (t: string): void => { localStorage.setItem('token', t); };
/** Signing out also clears what this device remembers about the account (name, switches). */
export const removeToken = (): void        => { ['token', 'forge.name', 'forge.preferences', 'forge.ragnarok'].forEach((key) => localStorage.removeItem(key)); forget(); };
export const isAuthenticated = (): boolean => getToken() !== null;

/* ── Generic request ────────────────────────────────────── */

/** Shown when the request never reached the server (offline, dead zone in the gym, DNS). */
const OFFLINE_MESSAGE = 'Keine Verbindung zu Forge. Prüf dein Internet und versuch es nochmal.';

/** A German sentence for a failed response that carries no message of its own. */
function statusMessage(status: number): string {
  if (status === 401) return 'Du bist nicht mehr angemeldet. Bitte melde dich neu an.';
  if (status === 403) return 'Dafür fehlt dir die Berechtigung.';
  if (status === 404) return 'Das gibt es nicht mehr. Lade die Seite neu.';
  if (status === 409) return 'Das wurde gerade an anderer Stelle geändert. Lade die Seite neu und versuch es nochmal.';
  if (status === 413) return 'Die Datei ist zu groß.';
  if (status === 422) return 'Bitte prüf deine Eingaben.';
  if (status === 429) return 'Gerade zu viele Anfragen. Warte kurz und versuch es nochmal.';
  if (status >= 500) return 'Forge ist gerade nicht erreichbar. Versuch es in einer Minute nochmal.';
  return 'Das hat nicht geklappt. Versuch es nochmal.';
}

/**
 * The server's own message (Forge writes them in German). FastAPI's automatic input checks are
 * English ("Field required"), so those become one German sentence; a validator's own text
 * ("Value error, …") is kept without the prefix.
 */
function apiErrorMessage(payload: unknown, status: number): string {
  const fallback = statusMessage(status);
  if (!payload || typeof payload !== 'object') return fallback;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const own = detail
      .map((item) => item && typeof item === 'object' && typeof (item as { msg?: unknown }).msg === 'string' ? (item as { msg: string }).msg : '')
      .filter((message) => message.startsWith('Value error, '))
      .map((message) => message.slice('Value error, '.length));
    return own.length ? own.join(' · ') : statusMessage(422);
  }
  return fallback;
}

/** fetch, but a network failure becomes a German message. A cancelled request stays an AbortError. */
async function send(input: string, init?: RequestInit): Promise<Response> {
  // A write ends what the pages remember (loading/fresh): before it, and again for answers that crossed it.
  const written = init?.method && init.method !== 'GET' ? input.slice(API_URL.length) : null;
  if (written) forget(written);
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(OFFLINE_MESSAGE, 0);
  } finally {
    if (written) forget(written);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await send(`${API_URL}${endpoint}`, { ...options, headers });
  if (!res.ok) {
    const payload: unknown = await res.json().catch(() => null);
    throw new ApiError(apiErrorMessage(payload, res.status), res.status);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

async function apiBlob(endpoint: string, cache: RequestCache = 'no-store'): Promise<Blob> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await send(`${API_URL}${endpoint}`, { headers, cache });
  if (!res.ok) {
    const payload: unknown = await res.json().catch(() => null);
    throw new Error(apiErrorMessage(payload, res.status));
  }
  return res.blob();
}

/* ── Auth endpoints ─────────────────────────────────────── */

export const registerUser = (username: string, password: string) =>
  apiRequest<{ message: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

export const loginUser = async (username: string, password: string) => {
  const data = await apiRequest<{ access_token: string; token_type: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  setToken(data.access_token);
  return data;
};

export const logoutUser = () => { removeToken(); };

/* ── User endpoints ─────────────────────────────────────── */

export interface UserInfo {
  id: string;
  username: string;
  has_google_health: boolean;
  first_name: string | null;
  height_cm: number | null;
  language: 'de' | 'en';
  training_plan: string[] | null;
  /** The coach suggests heavier weights; the user confirms them after warming up. */
  confirm_weight_increases: boolean;
  /** Warm-up sets keep last time's weight and reps; the coach never changes them. */
  fixed_warmups: boolean;
  /** Approves new accounts (ADMIN_USERS). */
  is_admin?: boolean;
  /** E-mail of the Crave account when the username is not that e-mail; Crave sends recipes to it. */
  crave_email?: string | null;
}

/* ── Admin: new accounts wait for approval ─────────────── */
export interface PendingUser { id: string; username: string; first_name: string | null; created_at: string | null }
export const getPendingUsers = () => apiRequest<PendingUser[]>('/api/admin/pending-users', { cache: 'no-store' });
export const approveUser = (id: string) => apiRequest<{ ok: boolean }>(`/api/admin/users/${id}/approve`, { method: 'POST' });
export const deleteWaitingUser = (id: string) => apiRequest<void>(`/api/admin/users/${id}`, { method: 'DELETE' });

export const getMe = () => apiRequest<UserInfo>('/user/me');

export interface PersonalApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedPersonalApiKey extends PersonalApiKey {
  api_key: string;
}

export const listPersonalApiKeys = () =>
  apiRequest<{ items: PersonalApiKey[] }>('/user/api-keys');

export const createPersonalApiKey = (name: string) =>
  apiRequest<CreatedPersonalApiKey>('/user/api-keys', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });

export const revokePersonalApiKey = (id: string) =>
  apiRequest<void>(`/user/api-keys/${id}`, { method: 'DELETE' });

export const updateLanguage = (language: 'de' | 'en') =>
  apiRequest<{ message: string; language: string }>('/user/language', {
    method: 'POST',
    body: JSON.stringify({ language }),
  });

export const updateUserProfile = (data: { first_name?: string | null; height_cm?: number | null; confirm_weight_increases?: boolean; fixed_warmups?: boolean; crave_email?: string | null }) =>
  apiRequest<{ message: string; first_name: string | null; height_cm: number | null; crave_email?: string | null }>('/user/profile', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export interface GoogleHealthStatus {
  configured: boolean;
  connected: boolean;
  status: 'not_connected' | 'connected' | 'reauthorization_required' | string;
  last_error: string | null;
  last_exported_at: string | null;
  failed_exports: number;
}

export const getGoogleHealthStatus = () => apiRequest<GoogleHealthStatus>('/user/google-health');
export const startGoogleHealthConnection = () =>
  apiRequest<{ authorization_url: string }>('/user/google-health/connect', { method: 'POST' });
export const disconnectGoogleHealth = () =>
  apiRequest<GoogleHealthStatus>('/user/google-health', { method: 'DELETE' });

/* ── Coaching endpoints ─────────────────────────────────── */

export interface ExerciseHistory {
  date: string;
  best_set: string;
  e1rm: number;
  volume_kg: number;
}

export interface ExerciseReview {
  name: string;
  muscle_group: string;
  best_set: string;
  total_volume_kg: number;
  estimated_1rm: number;
  rank: string;
  rank_index: number;
  rank_percentile: string;
  rank_next: string;
  rank_next_target: string;
  trend: 'up' | 'down' | 'stable' | 'new';
  is_pr: boolean;
  pr_type: '1rm' | 'volume' | 'both' | 'none';
  history: ExerciseHistory[];
  feedback: string;
  next_target: string;
}

export interface LastSession {
  title: string;
  date: string;
  duration_min: number | null;
  overall_feedback: string;
  exercises: ExerciseReview[];
}

export interface NextSession {
  title: string;
  reasoning: string;
  focus_muscles: string[];
  suggested_exercises: string[];
}

export interface SessionReviewData {
  last_session: LastSession | null;
  next_session: NextSession | null;
}

/* ── Workout picker + tips ──────────────────────────────── */

export interface WorkoutListItem {
  index: number;
  title: string;
  date: string;
  duration_min: number | null;
  exercise_names: string[];
}

export interface SetTarget {
  set_number: number;
  weight_kg: number;
  reps: number;
  note: string;
}

export interface ExerciseTarget {
  name: string;
  progression_status?: 'INCREASE_WEIGHT' | 'KEEP_PROGRESSING' | 'STAGNATED' | 'REGRESSED' | 'FIRST_SESSION';
  set_targets: SetTarget[];
  reasoning: string;
}

export interface NewExerciseSuggestion {
  name: string;
  why: string;
  suggested_sets_reps: string;
}

export interface WorkoutTips {
  workout_title: string;
  nutrition_context: string;
  exercise_targets: ExerciseTarget[];
  new_exercises_to_try: NewExerciseSuggestion[];
  general_advice: string;
}

export const getWorkoutList = () =>
  apiRequest<WorkoutListItem[]>('/api/briefing/workouts');


/* ── Workout Reviews (pre-generated by scheduler) ──────── */

export interface WorkoutReviewItem {
  id: string;
  hevy_workout_id: string;
  workout_name: string;
  workout_date: string;
  is_read: boolean;
  has_review: boolean;
  has_tips: boolean;
  review_data: SessionReviewData | null;
  tips_data: WorkoutTips | null;
  created_at: string;
}





/* ── Training Plan ──────────────────────────────────────── */

export const getTrainingPlan = () =>
  apiRequest<{ message: string; training_plan: string[] }>('/user/training-plan');

export const saveTrainingPlan = (workout_names: string[]) =>
  apiRequest<{ message: string; training_plan: string[] }>('/user/training-plan', {
    method: 'POST',
    body: JSON.stringify({ workout_names }),
  });

/* ── AI Coach Chat ──────────────────────────────────────── */

/* ── AI Coach Chat ──────────────────────────────────────── */

export interface ChatAgentDetail {
  type: 'tool' | 'thinking' | 'summary';
  text?: string;
  label?: string;
  tool?: string;
  round?: number;
  call?: number;
  status?: 'completed' | 'error';
}

export interface ChatMessage {
  id?: string;
  sequence?: number;
  role: 'user' | 'assistant';
  content: string;
  status?: 'completed' | 'aborted' | 'error';
  agent_details?: ChatAgentDetail[];
  created_at?: string | null;
}

export interface ChatConversation {
  id: string;
  title: string;
  summary: string | null;
  created_at: string | null;
  updated_at: string | null;
  message_count: number;
  messages?: ChatMessage[];
}

export interface ChatStreamEvent {
  type: 'round_started' | 'tool_started' | 'tool_finished' | 'thinking' | 'summary_started' | 'summary_finished' | 'completed' | 'error';
  round?: number;
  max_rounds?: number;
  tool?: string;
  label?: string;
  text?: string;
  call?: number;
  max_calls?: number;
  message?: ChatMessage | string;
  conversation?: ChatConversation;
}

// A fresh, private conversation is created whenever the Coach page opens.
// Deliberately no list, rename, or delete API is exposed: there is no chat history UI.
export const createChatConversation = () =>
  apiRequest<ChatConversation>('/api/briefing/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({}),
  });

export const streamChatMessage = async (
  conversationId: string,
  message: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
  messageId?: string,
): Promise<void> => {
  const token = getToken();
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await send(`${API_URL}/api/briefing/chat/conversations/${conversationId}/messages/stream`, {
    method: 'POST',
    headers,
    body: JSON.stringify(messageId ? { message, message_id: messageId } : { message }),
    signal,
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new Error(apiErrorMessage(payload, response.status));
  }
  if (!response.body) throw new Error('Der Chat-Stream ist nicht verfügbar.');
  // The coach may have changed the plan while it was answering.
  try { await readEventStream(response.body, onEvent); } finally { forget(); }
};

/** One chunk of a stream; a connection that drops midway becomes a German message, a cancel stays an AbortError. */
async function readChunk(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<ReadableStreamReadResult<Uint8Array>> {
  try {
    return await reader.read();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Die Verbindung ist abgebrochen. Versuch es nochmal.', 0);
  }
}

/** Parses a server-sent-events body (`data: {json}` blocks) and hands each event to `onEvent`. */
async function readEventStream<T>(body: ReadableStream<Uint8Array>, onEvent: (event: T) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const consume = (block: string) => {
    const data = block.split(/\r?\n/)
      .filter(line => line.startsWith('data: '))
      .map(line => line.slice(6))
      .join('');
    if (!data) return;
    onEvent(JSON.parse(data) as T);
  };

  while (true) {
    const { done, value } = await readChunk(reader);
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    blocks.forEach(consume);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
}


/* ── Weight History ─────────────────────────────────────── */

export interface WeightHistoryEntry {
  date: string;
  weight_kg: number;
}

/** One stored weighing; a day can have several. `time` is the Berlin time of day (HH:MM). */
export interface WeightMeasurement extends WeightHistoryEntry {
  id: string;
  time: string | null;
}

export interface WeightHistoryData {
  /** One value per day: the mean of that day's measurements. */
  entries: WeightHistoryEntry[];
  /** Today's single measurements, oldest first. */
  today: WeightMeasurement[];
  /** Newest measurement overall, independent of the requested window. */
  latest: WeightMeasurement | null;
  start_weight: number | null;
  current_weight: number | null;
  /** Weight goal from the profile (all null when unset). */
  goal: { start_kg: number | null; start_date: string | null; target_kg: number | null; target_date: string | null };
  count: number;
}

/** `keepalive` lets the request finish while the app is being closed or sent to the background. */
export const saveWeight = (weightKg: number, date: string, keepalive = false) =>
  apiRequest<WeightMeasurement>('/api/briefing/weight', {
    method: 'PUT',
    body: JSON.stringify({ weight_kg: weightKg, date }),
    keepalive,
  });

export const deleteWeight = (id: string) =>
  apiRequest<void>(`/api/briefing/weight/${encodeURIComponent(id)}`, { method: 'DELETE' });

export interface ClothingItem { id: string; name: string; weight_g: number; icon: string }
export type ClothingItemInput = Omit<ClothingItem, 'id'> & { id?: string };

/** Things worn while weighing; the list is fixed per user and subtracted on tap. */
export const getWeightClothing = () => apiRequest<{ items: ClothingItem[] }>('/api/briefing/weight-clothing');
export const saveWeightClothing = (items: ClothingItemInput[]) =>
  apiRequest<{ items: ClothingItem[] }>('/api/briefing/weight-clothing', { method: 'PUT', body: JSON.stringify({ items }) });

export const getWeightHistory = (startDate: string | null = null, days = 90) => {
  const params = startDate
    ? `start_date=${encodeURIComponent(startDate)}`
    : `days=${days}`;
  return apiRequest<WeightHistoryData>(`/api/briefing/weight-history?${params}`);
};

/* ── Progressive Overload ───────────────────────────── */

export interface ExerciseProgressDataPoint {
  date: string;
  best_set: string;
  e1rm: number;
  volume: number;
  sets: number;
  reps: number;
  muscle_group: string;
}

export interface ExerciseProgress {
  name: string;
  muscle_group: string;
  data_points: ExerciseProgressDataPoint[];
  sessions_count: number;
  first_e1rm: number;
  latest_e1rm: number;
  peak_e1rm: number;
  change_percent: number;
}

export const getProgressiveOverload = () =>
  apiRequest<ExerciseProgress[]>('/api/briefing/progressive-overload');

export interface ConsistencyDay {
  date: string;
  training: boolean;
  nutrition: boolean;
}

export interface ConsistencyData {
  days: ConsistencyDay[];
  nutrition_streak_days: number;
  training_streak_weeks: number;
  training_sessions_this_week: number;
  training_weekly_goal: number;
}

export const getConsistency = () =>
  apiRequest<ConsistencyData>('/api/briefing/consistency');

/** Training facts for the home screen (`GET /api/forge/home`). */
export interface ForgeHome {
  today: string;
  /** Sessions completed today. */
  done_today: { id: string; name: string; volume_kg: number; sets: number; minutes: number; records: number }[];
  /**
   * Muscle groups not yet fully charged after the last sessions, most drained first: charge in percent
   * (100 minus the fatigue left), effective sets of the last 48 h, hours until charged again.
   */
  recovery: { muscle: string; charge: number; sets_48h: number; last_date: string; full_in_hours: number }[];
}

export const getForgeHome = () => apiRequest<ForgeHome>('/api/forge/home', { cache: 'no-store' });

/* ── Native food tracking ───────────────────────────── */

/** `estimate`: no catalog food, the values were estimated from a text or photo and live in the diary only. */
export type FoodSource = 'bls' | 'off' | 'estimate';
export type FoodUnit = 'g' | 'ml';

export interface TrackMacros {
  kcal: number; protein: number; carbs: number; fat: number;
  sugar: number; fiber: number; saturated: number; salt: number;
}

export interface MealSlot { id: string; name: string; position: number }

export interface MealSlotDay extends MealSlot { totals: TrackMacros; entry_count: number }

/** Daily targets; null until the user has set them. */
export interface NutritionGoals { kcal: number; protein: number; carbs: number; fat: number; sugar: number | null; salt: number | null; fiber: number | null }

export interface TrackDay {
  date: string;
  totals: TrackMacros;
  goals: NutritionGoals | null;
  entry_count: number;
  slots: MealSlotDay[];
  unassigned: { totals: TrackMacros; entry_count: number };
}

export interface FoodSummary {
  source: FoodSource;
  source_id: string;
  name: string;
  brand: string | null;
  unit: FoodUnit;
  kcal: number | null; protein: number | null; carbs: number | null; fat: number | null;
  serving_g: number | null;
  serving_label: string | null;
  package_g?: number | null;
  quantity_label?: string | null;
  tracked_count: number;
  default_amount: number;
  /** A habit of this meal (or of this time of day); only set by getRecentFoods. */
  suggested?: boolean;
}

export interface FoodNutrient { k: string; l: string; u: string; v: number; g: string }

export interface FoodServing { label: string; detail: string | null; amount: number }

export interface FoodDetail extends FoodSummary {
  name_alt: string | null;
  sugar: number | null; fiber: number | null; saturated: number | null; salt: number | null;
  nutrients: FoodNutrient[];
  ingredients: string | null;
  allergens: string[];
  quality: 'ok' | 'incomplete' | 'suspect';
  servings: FoodServing[];
  attribution: string;
  trackable: boolean;
}

export interface TrackEntry extends Omit<TrackMacros, 'sugar' | 'fiber' | 'saturated' | 'salt'> {
  id: string;
  date: string;
  slot_id: string | null;
  source: FoodSource;
  source_id: string;
  name: string;
  brand: string | null;
  unit: FoodUnit;
  amount: number;
  sugar: number | null; fiber: number | null; saturated: number | null; salt: number | null;
  per_100: Record<keyof TrackMacros, number | null>;
  logged_at: string;
}

export const getMealSlots = () => apiRequest<{ items: MealSlot[] }>('/api/nutrition/slots');
export const createMealSlot = (name: string) =>
  apiRequest<MealSlot>('/api/nutrition/slots', { method: 'POST', body: JSON.stringify({ name }) });
export const renameMealSlot = (id: string, name: string) =>
  apiRequest<MealSlot>(`/api/nutrition/slots/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
export const reorderMealSlots = (slotIds: string[]) =>
  apiRequest<{ items: MealSlot[] }>('/api/nutrition/slots/order', { method: 'PUT', body: JSON.stringify({ slot_ids: slotIds }) });
export const deleteMealSlot = (id: string) =>
  apiRequest<void>(`/api/nutrition/slots/${id}`, { method: 'DELETE' });

export const getTrackDay = (date: string) =>
  apiRequest<TrackDay>(`/api/nutrition/day?date=${encodeURIComponent(date)}`);
export interface OverviewTotals { kcal: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; salt: number }
export interface OverviewWeekDay { date: string; kcal: number; logged: boolean; goal_kcal: number | null; future: boolean }
export interface OverviewDay {
  date: string; kcal: number; protein: number; carbs: number; fat: number; fiber: number; logged: boolean;
  goal_kcal: number | null; goal_protein: number | null; goal_fiber: number | null;
}
export interface OverviewWeek { start: string; avg_kcal: number | null; logged_days: number; avg_weight_kg: number | null }
export interface OverviewMeal { name: string; kcal: number }
export interface OverviewFood { source: FoodSource; source_id: string; name: string; brand: string | null; count: number; avg_kcal: number }
export interface NutritionOverview {
  today: { date: string; totals: OverviewTotals; goals: NutritionGoals | null };
  week: OverviewWeekDay[];
  streak_days: number;
  /** Last 30 days, oldest first. */
  days: OverviewDay[];
  /** Last 8 Monday-based weeks, oldest first. */
  weeks: OverviewWeek[];
  weight_kg: number | null;
  meals: Record<'7' | '30', OverviewMeal[]>;
  top_foods: Record<'7' | '30', OverviewFood[]>;
}
export const getNutritionOverview = () => apiRequest<NutritionOverview>('/api/nutrition/overview');

export const getTrackEntries = (date: string, slotId: string | null) =>
  apiRequest<{ items: TrackEntry[]; totals: TrackMacros }>(
    `/api/nutrition/entries?date=${encodeURIComponent(date)}${slotId ? `&slot_id=${slotId}` : '&unassigned=true'}`);
/** Every entry of the day, across all meals. */
export const getTrackDayEntries = (date: string) =>
  apiRequest<{ items: TrackEntry[]; totals: TrackMacros }>(`/api/nutrition/entries?date=${encodeURIComponent(date)}`);
/** An estimated food per 100 g/ml. Sent along when it is tracked, because no catalog knows it. */
export interface EstimatedFood {
  name: string; brand: string | null; unit: FoodUnit;
  kcal: number; protein: number; carbs: number; fat: number;
  sugar: number | null; fiber: number | null; saturated: number | null; salt: number | null;
}
/** `food` only for the source `estimate`. */
export interface TrackFood { source: FoodSource; source_id: string; amount: number; food?: EstimatedFood }
export const createTrackEntry = (data: { date: string; slot_id: string | null } & TrackFood) =>
  apiRequest<TrackEntry>('/api/nutrition/entries', { method: 'POST', body: JSON.stringify(data) });
export const updateTrackEntry = (id: string, amount: number) =>
  apiRequest<TrackEntry>(`/api/nutrition/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ amount }) });
export const deleteTrackEntry = (id: string) =>
  apiRequest<void>(`/api/nutrition/entries/${id}`, { method: 'DELETE' });

/** Where the user is tracking: the meal (null = "Ohne Mahlzeit") and the day. Drives habit suggestions and default amounts. */
export interface TrackContext { slotId: string | null; date: string }
const contextQuery = (context?: TrackContext) => {
  const params = new URLSearchParams();
  if (context?.slotId) params.set('slot_id', context.slotId);
  if (context?.date) params.set('date', context.date);
  return params.toString();
};
export const getRecentFoods = (context?: TrackContext) =>
  apiRequest<RecentFoods>(`/api/nutrition/recent?${contextQuery(context)}`);
/** `basis`: suggestions come from this meal's history ("meal") or, without any, from the time of day ("time"). */
export interface RecentFoods { items: FoodSummary[]; basis: 'meal' | 'time' | null }

/* ── Free-text tracking ("100g Hähnchen von Lidl, 200g Kartoffeln") ── */

export interface SmartTrackItem {
  index: number;
  name: string;
  brand: string | null;
  /** The model's amount in g/ml; null when it gave none (the product's data decides then). */
  amount: number | null;
  unit: FoodUnit;
  /** The amount was guessed by the model ("eine Banane", "bisschen Öl"). */
  estimated: boolean;
  /** "eine Mozzarella" = 1 package, "2 Riegel" = 2 servings; sized from the product once it is chosen. */
  portion: 'packung' | 'portion' | null;
  count: number | null;
}

/** How much of an item would be tracked as a given product. */
export interface SmartTrackAmount {
  amount: number;
  estimated: boolean;
  /** Where the amount comes from, e.g. "1 Packung", "½ Packung", "2 Portionen", "wie zuletzt". */
  amount_note: string | null;
}

/** A food offered as choice (a catalog product or the estimate), with the amount it would be tracked with. */
export interface SmartTrackOption extends SmartTrackAmount, Pick<FoodSummary, 'source' | 'source_id' | 'name' | 'brand' | 'unit' | 'kcal' | 'protein' | 'carbs' | 'fat'> {
  servings: FoodServing[];
  /** Only for an estimate. */
  sugar?: number | null; fiber?: number | null; saturated?: number | null; salt?: number | null;
}

/**
 * How sure the match is: `found` (confident pick), `estimate` (no fitting product, the estimated values count),
 * `unsure` (a pick to check), `open` (candidates, no pick), `not_found`, `error`. The first alternative is the pick.
 */
export type SmartTrackStatus = 'found' | 'estimate' | 'unsure' | 'open' | 'not_found' | 'error';

export type SmartTrackEvent =
  /** `min_kcal`: the kcal floor this run uses. */
  | { type: 'parsed'; items: SmartTrackItem[]; min_kcal: number }
  | ({
    type: 'item'; index: number; status: SmartTrackStatus;
    /** Below the user's kcal floor (salt, spices): left out of the list. */
    skipped: boolean;
    /** kcal of the first alternative at its amount. */
    kcal: number | null;
    alternatives: SmartTrackOption[];
  } & SmartTrackAmount)
  | { type: 'done' }
  | { type: 'error'; message: string };

/**
 * `weigh_state`: what a stated weight means for foods that are cooked before eating (rice, pasta, meat, ...).
 * `min_kcal`: foods below this many kcal are left out (0 = keep everything).
 */
export interface SmartTrackSettings { weigh_state: 'raw' | 'cooked'; min_kcal: number }
export const getSmartTrackSettings = () => apiRequest<SmartTrackSettings>('/api/nutrition/smart-track/settings');
export const updateSmartTrackSettings = (data: SmartTrackSettings) =>
  apiRequest<SmartTrackSettings>('/api/nutrition/smart-track/settings', { method: 'PUT', body: JSON.stringify(data) });

export const streamSmartTrack = async (
  data: { text?: string; image?: string },
  onEvent: (event: SmartTrackEvent) => void,
  signal?: AbortSignal,
): Promise<void> => {
  const token = getToken();
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await send(`${API_URL}/api/nutrition/smart-track`, { method: 'POST', headers, body: JSON.stringify(data), signal });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new Error(apiErrorMessage(payload, response.status));
  }
  if (!response.body) throw new Error('Der Stream ist nicht verfügbar.');
  await readEventStream(response.body, onEvent);
};

/** The text of a dictated meal. The recording is not kept. */
export const transcribeMeal = (recording: Blob, signal?: AbortSignal) => {
  const form = new FormData();
  form.append('audio', recording, 'diktat');
  return apiRequest<{ text: string }>('/api/nutrition/transcribe', { method: 'POST', body: form, signal });
};

/* ── Recipes sent from Crave, waiting to be tracked ── */

export interface CraveIngredient { name: string; amount: number | null; unit: string }
export interface InboxRecipe {
  id: string;
  source: 'crave';
  title: string;
  /** The ingredient amounts are for this many portions. */
  servings: number;
  /** Chosen in Crave when sending; preselects the portions eaten. */
  portions: number;
  ingredients: CraveIngredient[];
  /** Small JPEG data URL of the dish, if the recipe has a picture. */
  image: string | null;
  created_at: string | null;
}
export const getNutritionInbox = () => apiRequest<{ items: InboxRecipe[] }>('/api/nutrition/inbox', { cache: 'no-store' });
export const removeNutritionInbox = (id: string) => apiRequest<void>(`/api/nutrition/inbox/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const searchFoods = (query: string, context?: TrackContext, signal?: AbortSignal) =>
  apiRequest<{ query: string; items: FoodSummary[] }>(`/api/nutrition/search?q=${encodeURIComponent(query)}&${contextQuery(context)}`, { signal });
const slotQuery = (slotId?: string | null) => (slotId ? `?slot_id=${encodeURIComponent(slotId)}` : '');
export const lookupBarcode = (code: string, slotId?: string | null) =>
  apiRequest<FoodDetail>(`/api/nutrition/barcode/${encodeURIComponent(code)}${slotQuery(slotId)}`);
export const getFoodDetail = (source: FoodSource, sourceId: string, slotId?: string | null) =>
  apiRequest<FoodDetail>(`/api/nutrition/foods/${source}/${encodeURIComponent(sourceId)}${slotQuery(slotId)}`);
/** Saves the user's own name and brand for a catalog food (permanent, survives catalog syncs). */
export const updateFoodNames = (source: FoodSource, sourceId: string, data: { name: string; brand: string | null }) =>
  apiRequest<FoodDetail>(`/api/nutrition/foods/${source}/${encodeURIComponent(sourceId)}`, { method: 'PUT', body: JSON.stringify(data) });

/* ── Native Forge planning ─────────────────────────────── */

export type ForgeEquipment = 'none' | 'barbell' | 'dumbbell' | 'kettlebell' | 'cable' | 'machine' | 'other';
export type ForgeSetType = 'warmup' | 'working';

export type ForgeLoadingSystem = 'selectorized' | 'plate_loaded' | 'fixed' | 'other' | 'unknown';
export type ForgeLoadBasis = 'displayed_total' | 'per_side' | 'unknown';

export interface ForgeMachineProfile {
  id: string;
  name: string;
  model: string | null;
  notes: string | null;
  loading_system: ForgeLoadingSystem;
  load_basis: ForgeLoadBasis;
  available_weights_kg: number[];
  exercise_ids: string[];
}

export interface ForgeMachineProfileInput {
  id?: string;
  name: string;
  model?: string | null;
  notes?: string | null;
  loading_system?: ForgeLoadingSystem;
  load_basis?: ForgeLoadBasis;
  available_weights_kg?: number[];
  exercise_ids?: string[];
}

export interface ForgeLastPerformance {
  completed_at: string;
  machine_profile_id: string | null;
  machine_profile_name: string | null;
  sets: Array<{
    position: number;
    set_type: ForgeSetType;
    actual_weight_kg: number | null;
    actual_reps: number;
  }>;
}

export interface ForgeExercise {
  id: string;
  name: string;
  icon: string;
  equipment: ForgeEquipment;
  primary_muscle_group: string;
  secondary_muscle_groups: string[];
  machine_profiles: ForgeMachineProfile[];
  available_machine_profiles: ForgeMachineProfile[];
  last_performance?: ForgeLastPerformance | null;
  /** Ranks: the weight is entered for one side/dumbbell or both together. */
  load_reading?: 'single' | 'combined' | null;
}

export interface ForgeExerciseInput {
  name: string;
  icon: string;
  equipment: ForgeEquipment;
  primary_muscle_group: string;
  secondary_muscle_groups: string[];
  machine_profile_ids: string[];
}

export interface ForgeExerciseHistorySet {
  position: number;
  set_type: ForgeSetType;
  actual_weight_kg: number | null;
  actual_reps: number | null;
  completed: boolean;
  note: string | null;
}

export interface ForgeExerciseHistorySession {
  id: string;
  name: string;
  completed_at: string;
  started_at: string;
  machine_profile_id: string | null;
  machine_profile_name: string | null;
  session_note?: string | null;
  sets: ForgeExerciseHistorySet[];
}

export interface ForgeExerciseHistory {
  exercise: ForgeExercise;
  sessions: ForgeExerciseHistorySession[];
}

export interface ForgePlanSet {
  id: string;
  position: number;
  set_type: ForgeSetType;
  previous_weight_kg: number | null;
  previous_reps: number | null;
  current_weight_kg: number | null;
  current_reps: number | null;
  coach_suggested_weight_kg: number | null;
  coach_suggested_reps: number | null;
  note: string | null;
}

export interface ForgePlanSetInput {
  set_type: ForgeSetType;
  previous_weight_kg?: number | null;
  previous_reps?: number | null;
  current_weight_kg?: number | null;
  current_reps?: number | null;
  coach_suggested_weight_kg?: number | null;
  coach_suggested_reps?: number | null;
  note?: string | null;
}

export interface ForgePlanExercise {
  id: string;
  position: number;
  notes: string | null;
  exercise: ForgeExercise;
  machine_profile: ForgeMachineProfile | null;
  sets: ForgePlanSet[];
}

export interface ForgePlanExerciseInput {
  exercise_id: string;
  machine_profile_id?: string | null;
  notes?: string | null;
  sets: ForgePlanSetInput[];
}

export type ForgePlanType = 'workout' | 'course';

export interface ForgePlan {
  id: string;
  name: string;
  description: string | null;
  plan_type: ForgePlanType;
  default_duration_minutes: number | null;
  position: number;
  has_image: boolean;
  /** Width by height of the picture: its place is kept before it is there. */
  image_ratio?: number | null;
  /** Changes with the picture. */
  image_version?: string | null;
  exercises: ForgePlanExercise[];
}

export interface ForgePlanInput {
  name: string;
  description?: string | null;
  plan_type: ForgePlanType;
  default_duration_minutes?: number | null;
  position: number;
  exercises: ForgePlanExerciseInput[];
}

export const getForgeMachineProfiles = () => apiRequest<ForgeMachineProfile[]>('/api/forge/machine-profiles');
export const createForgeMachineProfile = (data: ForgeMachineProfileInput) =>
  apiRequest<ForgeMachineProfile>('/api/forge/machine-profiles', { method: 'POST', body: JSON.stringify(data) });
export const updateForgeMachineProfile = (id: string, data: ForgeMachineProfileInput) =>
  apiRequest<ForgeMachineProfile>(`/api/forge/machine-profiles/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteForgeMachineProfile = (id: string) =>
  apiRequest<void>(`/api/forge/machine-profiles/${id}`, { method: 'DELETE' });

export const getForgeExercises = () => apiRequest<ForgeExercise[]>('/api/forge/exercises');
export const getForgeExerciseHistory = (id: string, machineProfileId?: string | null) => {
  const query = machineProfileId ? `?machine_profile_id=${encodeURIComponent(machineProfileId)}` : '';
  return apiRequest<ForgeExerciseHistory>(`/api/forge/exercises/${id}/history${query}`);
};
export const createForgeExercise = (data: ForgeExerciseInput) =>
  apiRequest<ForgeExercise>('/api/forge/exercises', { method: 'POST', body: JSON.stringify(data) });
export const updateForgeExercise = (id: string, data: ForgeExerciseInput) =>
  apiRequest<ForgeExercise>(`/api/forge/exercises/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteForgeExercise = (id: string) =>
  apiRequest<void>(`/api/forge/exercises/${id}`, { method: 'DELETE' });
export const generateForgeExerciseDraft = (instructions: string, allowed_icons: string[]) =>
  apiRequest<{ draft: ForgeExerciseInput & { duplicate_of?: string | null } }>('/api/forge/drafts/exercise', {
    method: 'POST', body: JSON.stringify({ instructions, allowed_icons }),
  });

/** Structure-only view of a training-day exercise used by the editor and the AI rework. */
export interface ForgePlanStructureExercise {
  exercise_id: string;
  machine_profile_id: string | null;
  warmup_sets: number;
  working_sets: number;
  notes: string | null;
}

export interface ForgePlanEditDraft {
  name: string;
  description: string | null;
  summary: string;
  exercises: ForgePlanStructureExercise[];
}

/** Ask the AI to rework an unsaved plan structure; nothing is persisted. */
export const generateForgePlanEditDraft = (data: { instructions: string; name: string; description: string | null; exercises: ForgePlanStructureExercise[] }) =>
  apiRequest<{ draft: ForgePlanEditDraft }>('/api/forge/drafts/plan-edit', { method: 'POST', body: JSON.stringify(data) });

export const getForgePlans = () => apiRequest<ForgePlan[]>('/api/forge/plans');

/** How each training day has been going, and the program check (`GET /api/forge/plan-overview`). */
/** A best set: weight (null = bodyweight) × reps, its estimated 1RM and the day. */
export interface ForgeBestSet { weight_kg: number | null; reps: number; e1rm_kg: number | null; date: string }

export interface ForgePlanOverview {
  days: Record<string, { last_date: string | null; sessions: number; volumes: { date: string; volume_kg: number }[]; records_28d: number }>;
  /** Per library exercise: best set ever (by estimated 1RM) and the best set of the last session. */
  exercises: Record<string, { record: ForgeBestSet | null; last: ForgeBestSet | null }>;
  program_check: null | {
    mode: ForgeProgramMode;
    /** Sessions per week the check assumes (weekly plan: scheduled days; rotation: trained over four weeks). */
    sessions_per_week: number;
    /** Every counted muscle group: sets per week, the point on the volume curve and the parts trained. */
    muscles: ForgeMuscleRow[];
  };
}
/** One muscle group's week (see components/forge/muscles.ts): sets, curve share, the next set's gain, zone, parts. */
export interface ForgeMuscleRow {
  group: string;
  muscle: string;
  sets: number;
  share: number;
  next_gain: number;
  zone: 'wenig' | 'wirksam' | 'stark' | 'gesättigt';
  parts: { part: string; label: string; sets: number }[];
}
export const getForgePlanOverview = () => apiRequest<ForgePlanOverview>('/api/forge/plan-overview', { cache: 'no-store' });

/** The training archive (`GET /api/forge/history-overview`): sessions newest first, records newest first. */
export interface ForgeHistoryOverview {
  sessions: { id: string; name: string; plan_id: string | null; date: string; minutes: number; volume_kg: number; sets: number; records: number }[];
  records: { date: string; session_id: string; exercise: string; weight_kg: number | null; reps: number; e1rm_kg: number; previous_e1rm_kg: number }[];
}
export const getForgeHistoryOverview = () => apiRequest<ForgeHistoryOverview>('/api/forge/history-overview', { cache: 'no-store' });
export const createForgePlan = (data: ForgePlanInput) =>
  apiRequest<ForgePlan>('/api/forge/plans', { method: 'POST', body: JSON.stringify(data) });
export const updateForgePlan = (id: string, data: ForgePlanInput) =>
  apiRequest<ForgePlan>(`/api/forge/plans/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteForgePlan = (id: string) =>
  apiRequest<void>(`/api/forge/plans/${id}`, { method: 'DELETE' });
export const uploadForgePlanImage = (id: string, form: FormData) =>
  apiRequest<ForgePlan>(`/api/forge/plans/${id}/image`, { method: 'PUT', body: form });
export const deleteForgePlanImage = (id: string) =>
  apiRequest<ForgePlan>(`/api/forge/plans/${id}/image`, { method: 'DELETE' });
/** With its version in the address the device keeps the picture. */
export const fetchForgePlanImage = (id: string, version?: string | null) =>
  (version ? apiBlob(`/api/forge/plans/${id}/image?v=${version}`, 'default') : apiBlob(`/api/forge/plans/${id}/image`));
export const generateForgePlanDraft = (instructions: string, exercise_ids: string[], base_plan_id?: string) =>
  apiRequest<{ draft: ForgePlanInput }>('/api/forge/drafts/plan', {
    method: 'POST', body: JSON.stringify({ instructions, exercise_ids, base_plan_id: base_plan_id ?? null }),
  });


/* ── Native Forge programs and live sessions ───────────── */

export type ForgeProgramMode = 'rotation' | 'weekly';

export interface ForgeProgramRoutine {
  id: string;
  position: number;
  weekdays: number[];
  plan: ForgePlan;
}

export interface ForgeProgram {
  id: string;
  name: string;
  mode: ForgeProgramMode;
  is_active: boolean;
  rotation_cursor: number;
  routines: ForgeProgramRoutine[];
}

export interface ForgeProgramInput {
  name: string;
  mode: ForgeProgramMode;
  is_active: boolean;
  routines: Array<{ plan_id: string; weekdays: number[] }>;
}

export interface ForgeToday {
  mode: ForgeProgramMode | null;
  program: ForgeProgram | null;
  routine: ForgePlan | null;
  options: ForgePlan[];
  message: string;
}

export interface ForgeSessionSet {
  id: string;
  position: number;
  set_type: ForgeSetType;
  target_weight_kg: number | null;
  target_reps: number | null;
  actual_weight_kg: number | null;
  actual_reps: number | null;
  coach_suggested_weight_kg: number | null;
  coach_suggested_reps: number | null;
  completed: boolean;
  note: string | null;
}

export interface ForgeSessionSetInput {
  set_type: ForgeSetType;
  target_weight_kg?: number | null;
  target_reps?: number | null;
  actual_weight_kg?: number | null;
  actual_reps?: number | null;
  completed: boolean;
  note?: string | null;
}

export interface ForgeSessionSetUpdateInput {
  set_type?: ForgeSetType;
  actual_weight_kg?: number | null;
  actual_reps?: number | null;
  completed?: boolean;
  note?: string | null;
  position?: number;
}

/** Server-side evidence snapshot persisted with coaching; the UI does not read it. */
export type ForgeCoachEvidence = Record<string, unknown>;

export interface ForgeSessionCoachGuidance {
  progression_status: 'INCREASE_WEIGHT' | 'KEEP_PROGRESSING' | 'STAGNATED' | 'REGRESSED' | 'FIRST_SESSION';
  rationale: string;
}

/** A heavier weight the coach suggests, decided by the user after warming up (profile setting). */
export interface ForgeWeightIncrease {
  weight_kg: number;
  reps: number | null;
  from_weight_kg: number;
  from_reps: number | null;
  status: 'open' | 'accepted' | 'declined';
}

export interface ForgeSessionCoachDecision {
  session_exercise_id: string;
  recommendation: string;
  evidence_refs: string[];
  increase?: ForgeWeightIncrease | null;
}

export interface ForgeSessionStartCoaching {
  coaching_source?: 'ai' | 'fallback';
  headline: string;
  session_focus: string;
  exercise_decisions: ForgeSessionCoachDecision[];
  coach_evidence: ForgeCoachEvidence;
}

export interface ForgeSessionAdditionCoaching {
  recommendation: string;
  evidence_refs: string[];
  increase?: ForgeWeightIncrease | null;
  coach_evidence: ForgeCoachEvidence;
}

export interface ForgeSessionExercise {
  id: string;
  source_exercise_id: string | null;
  source_plan_exercise_id: string | null;
  machine_profile_id: string | null;
  name: string;
  icon: string;
  equipment: ForgeEquipment;
  primary_muscle_group: string;
  secondary_muscle_groups: string[];
  machine_profile_name: string | null;
  machine_profile_snapshot: (Omit<ForgeMachineProfile, 'exercise_ids'> & { snapshot_quality?: 'best_available_current' }) | null;
  notes: string | null;
  /** Free-text note the user writes during the workout. */
  session_note: string | null;
  coach_guidance: ForgeSessionCoachGuidance | null;
  addition_coaching: ForgeSessionAdditionCoaching | null;
  position: number;
  sets: ForgeSessionSet[];
}

export type ForgeSessionActionType =
  | 'adjust_sets' | 'add_set' | 'add_exercise' | 'replace_exercise' | 'remove_exercise'
  | 'reorder_exercises' | 'set_machine_profile' | 'create_machine_profile' | 'set_session_note'
  // legacy single-action proposals
  | 'adjust_set';

export interface ForgeSessionAction {
  id?: string;
  type: ForgeSessionActionType;
  title: string;
  payload: Record<string, unknown>;
}

/** New agent replies carry {actions, tools_used}; older messages hold one bare action. */
export type ForgeSessionProposal = { actions: ForgeSessionAction[]; tools_used?: string[] } | ForgeSessionAction;

export interface ForgeSessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  proposed_action: ForgeSessionProposal | null;
  action_status: 'pending' | 'applied' | 'dismissed' | null;
  created_at: string;
}

export interface ForgeSession {
  id: string;
  program_id: string | null;
  source_plan_id: string | null;
  name: string;
  status: 'active' | 'completed';
  started_at: string;
  completed_at: string | null;
  start_coaching: ForgeSessionStartCoaching | null;
  /** Free-text wish behind an AI-composed session. */
  user_request?: string | null;
  /** Routine description, or the AI's description for composed sessions. */
  description?: string | null;
  /** Closing-page note for the whole workout. */
  training_note?: string | null;
  cardio_done?: boolean;
  cardio_minutes?: number | null;
  exercises: ForgeSessionExercise[];
  messages: ForgeSessionMessage[];
}

export interface ForgeSessionSummary {
  id: string;
  name: string;
  status: 'completed';
  source_plan_id: string | null;
  started_at: string;
  completed_at: string;
  duration_seconds: number;
  completed_sets: number;
  total_sets: number;
}

export const getForgePrograms = () => apiRequest<ForgeProgram[]>('/api/forge/programs');
export const createForgeProgram = (data: ForgeProgramInput) =>
  apiRequest<ForgeProgram>('/api/forge/programs', { method: 'POST', body: JSON.stringify(data) });
export const updateForgeProgram = (id: string, data: ForgeProgramInput) =>
  apiRequest<ForgeProgram>(`/api/forge/programs/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteForgeProgram = (id: string) =>
  apiRequest<void>(`/api/forge/programs/${id}`, { method: 'DELETE' });
export const getForgeToday = () => apiRequest<ForgeToday>('/api/forge/today', { cache: 'no-store' });

/** Start a session from hand-picked exercises (no routine); coaching runs as usual afterwards. */
export const startForgeCustomSession = (exercise_ids: string[], name?: string | null) =>
  apiRequest<ForgeSession>('/api/forge/sessions/custom', { method: 'POST', body: JSON.stringify({ exercise_ids, name: name ?? null }) });
/** Let the AI compose a session from the library for a free-text wish, then start it. */
export const startForgeAiSession = (prompt: string) =>
  apiRequest<ForgeSession>('/api/forge/sessions/ai', { method: 'POST', body: JSON.stringify({ prompt }) });
export const startForgeSession = (plan_id: string, program_id?: string | null) =>
  apiRequest<ForgeSession>('/api/forge/sessions', { method: 'POST', body: JSON.stringify({ plan_id, program_id: program_id ?? null }) });
export const completeForgeCourse = (planId: string, program_id?: string | null) =>
  apiRequest<ForgeSession>(`/api/forge/plans/${planId}/complete-course`, { method: 'POST', body: JSON.stringify({ program_id: program_id ?? null }) });
export const getActiveForgeSession = () => apiRequest<ForgeSession | null>('/api/forge/sessions/active');
export const listForgeSessions = (limit = 50, offset = 0) =>
  apiRequest<ForgeSessionSummary[]>(`/api/forge/sessions?limit=${limit}&offset=${offset}`);
export const getForgeSession = (id: string) => apiRequest<ForgeSession>(`/api/forge/sessions/${id}`);
export const generateForgeSessionStartCoaching = (id: string, force = false) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${id}/start-coaching${force ? '?force=true' : ''}`, { method: 'POST' });

export type ForgeCoachingStepId = 'profiles' | 'nutrition' | 'history' | 'ai' | 'save';
export type ForgeCoachingStreamEvent =
  | { type: 'step'; id: ForgeCoachingStepId; status: 'active' | 'done'; detail?: string }
  | { type: 'ai'; phase: 'thinking'; attempt: number }
  | { type: 'ai'; phase: 'writing'; attempt: number; done_exercises: number; total_exercises: number; done_sets: number; total_sets: number }
  | { type: 'retry'; attempt: number; reason: 'validation' | 'provider' }
  | { type: 'completed'; session: ForgeSession }
  | { type: 'error'; message: string };

/** Streams the real preparation steps of the session briefing and resolves with the prepared session. */
export const streamForgeSessionStartCoaching = async (
  id: string,
  onEvent: (event: ForgeCoachingStreamEvent) => void,
  signal?: AbortSignal,
): Promise<ForgeSession> => {
  const token = getToken();
  const headers = new Headers({ Accept: 'text/event-stream' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await send(`${API_URL}/api/forge/sessions/${id}/start-coaching/stream`, { method: 'POST', headers, signal });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new Error(apiErrorMessage(payload, response.status));
  }
  if (!response.body) throw new Error('Der Fortschritts-Stream ist nicht verfügbar.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const outcome: { session: ForgeSession | null; failure: string | null } = { session: null, failure: null };
  const consume = (block: string) => {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('');
    if (!data) return;
    const event = JSON.parse(data) as ForgeCoachingStreamEvent;
    if (event.type === 'completed') outcome.session = event.session;
    if (event.type === 'error') outcome.failure = event.message;
    onEvent(event);
  };
  while (true) {
    const { done, value } = await readChunk(reader);
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    blocks.forEach(consume);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
  forget();
  if (outcome.failure) throw new Error(outcome.failure);
  if (!outcome.session) throw new Error('Die Vorbereitung wurde unterbrochen.');
  return outcome.session;
};
export const deleteForgeSession = (id: string) =>
  apiRequest<void>(`/api/forge/sessions/${id}`, { method: 'DELETE' });
export const addForgeSessionExercise = (sessionId: string, data: { exercise_id?: string; name?: string; machine_profile_id?: string | null; notes?: string | null; sets: ForgeSessionSetInput[] }) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises`, { method: 'POST', body: JSON.stringify(data) });
/** Accept the coach's heavier weight for the open working sets, or keep last time's. */
export const decideForgeWeightIncrease = (sessionId: string, sessionExerciseId: string, accept: boolean) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}/weight-increase`, { method: 'POST', body: JSON.stringify({ accept }) });
export const generateForgeSessionExerciseAdditionCoaching = (sessionId: string, sessionExerciseId: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}/addition-coaching`, { method: 'POST' });
export const updateForgeSessionSet = (sessionId: string, setId: string, data: ForgeSessionSetUpdateInput) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/sets/${setId}`, { method: 'PATCH', body: JSON.stringify(data) });
export const addForgeSessionSet = (sessionId: string, sessionExerciseId: string, data: ForgeSessionSetInput) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}/sets`, { method: 'POST', body: JSON.stringify(data) });
export const deleteForgeSessionSet = (sessionId: string, setId: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/sets/${setId}`, { method: 'DELETE' });
export const deleteForgeSessionExercise = (sessionId: string, sessionExerciseId: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}`, { method: 'DELETE' });
export interface ForgePlanChanges {
  has_changes: boolean;
  can_apply: boolean;
  changes: Array<{ kind: string; label: string; detail: string }>;
}

export const getForgeSessionPlanChanges = (sessionId: string) =>
  apiRequest<ForgePlanChanges>(`/api/forge/sessions/${sessionId}/plan-changes`);
export const completeForgeSession = (sessionId: string, apply_plan_changes: boolean) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/complete`, {
    method: 'POST', body: JSON.stringify({ apply_plan_changes }),
  });
/** The story after a workout: numbers from the session and its history, at once (texts only when already written). */
export const getForgeSessionStory = (sessionId: string) =>
  apiRequest<SessionStory>(`/api/forge/sessions/${sessionId}/story`, { cache: 'no-store' });
/** The coach's texts of the story; waits for the LLM the first time, cached afterwards. */
export const getForgeSessionStoryTexts = (sessionId: string) =>
  apiRequest<SessionStoryTexts>(`/api/forge/sessions/${sessionId}/story/texts`, { cache: 'no-store' });
export const sendForgeSessionChat = (sessionId: string, message: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/chat`, { method: 'POST', body: JSON.stringify({ message }) });
export const applyForgeSessionAction = (sessionId: string, message_id: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/actions/apply`, { method: 'POST', body: JSON.stringify({ message_id }) });
export const dismissForgeSessionAction = (sessionId: string, message_id: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/actions/dismiss`, { method: 'POST', body: JSON.stringify({ message_id }) });

export interface ForgeSessionUpdateInput { training_note?: string | null; cardio_done?: boolean; cardio_minutes?: number | null }
export const updateForgeSession = (sessionId: string, data: ForgeSessionUpdateInput) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}`, { method: 'PATCH', body: JSON.stringify(data) });
export const updateForgeSessionExercise = (sessionId: string, sessionExerciseId: string, data: { machine_profile_id?: string | null; notes?: string | null; session_note?: string | null }) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}`, { method: 'PATCH', body: JSON.stringify(data) });
export const replaceForgeSessionExercise = (sessionId: string, sessionExerciseId: string, exercise_id: string) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercises/${sessionExerciseId}/replace`, { method: 'POST', body: JSON.stringify({ exercise_id }) });
export const reorderForgeSessionExercises = (sessionId: string, session_exercise_ids: string[]) =>
  apiRequest<ForgeSession>(`/api/forge/sessions/${sessionId}/exercise-order`, { method: 'PUT', body: JSON.stringify({ session_exercise_ids }) });

export const refreshForgePlanCoachTargets = (planId: string) =>
  apiRequest<ForgePlan>(`/api/forge/plans/${planId}/coach-targets`, { method: 'POST' });


/* ── Private Forge progress photos ───────────────────── */

export type ForgeProgressPhotoView = 'front' | 'side' | 'back' | 'other';

export interface ForgeProgressPhotoContext {
  weight_kg: number | null;
  workout_names: string[];
}

export interface ForgeProgressPhoto {
  id: string;
  taken_on: string;
  view: ForgeProgressPhotoView;
  note: string | null;
  byte_size: number;
  width: number;
  height: number;
  created_at: string;
  updated_at: string | null;
  context: ForgeProgressPhotoContext;
}

export interface ForgeProgressPhotoList {
  items: ForgeProgressPhoto[];
  total: number;
}

export const listForgeProgressPhotos = (limit = 50, offset = 0) =>
  apiRequest<ForgeProgressPhotoList>(`/api/forge/progress-photos?limit=${limit}&offset=${offset}`);
export const createForgeProgressPhoto = (form: FormData) =>
  apiRequest<ForgeProgressPhoto>('/api/forge/progress-photos', { method: 'POST', body: form });
export const updateForgeProgressPhoto = (id: string, data: { taken_on?: string; view?: ForgeProgressPhotoView; note?: string | null }) =>
  apiRequest<ForgeProgressPhoto>(`/api/forge/progress-photos/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteForgeProgressPhoto = (id: string) =>
  apiRequest<void>(`/api/forge/progress-photos/${id}`, { method: 'DELETE' });
export const fetchForgeProgressPhotoImage = (id: string) =>
  apiBlob(`/api/forge/progress-photos/${id}/image`);

/* ── Goals and day note ─────────────────────────────── */

export interface WeightGoal {
  start_kg: number | null;
  start_date: string | null;
  target_kg: number | null;
  target_date: string | null;
  current_kg: number | null;
  current_date: string | null;
  kg_to_go: number | null;
  days_left: number | null;
  required_rate_kg_per_week: number | null;
}

export interface GoalsData {
  weight: WeightGoal;
  nutrition: (NutritionGoals & { valid_from: string }) | null;
  nutrition_rules: string | null;
}

/** Every field is optional: only the fields that are sent change. Daily targets apply from today on. */
export interface GoalsInput {
  start_weight_kg?: number | null;
  start_date?: string | null;
  target_weight_kg?: number | null;
  target_date?: string | null;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  sugar?: number | null;
  salt?: number | null;
  fiber?: number | null;
  nutrition_rules?: string | null;
}

export const getGoals = () => apiRequest<GoalsData>('/api/goals');
export const saveGoals = (data: GoalsInput) =>
  apiRequest<GoalsData>('/api/goals', { method: 'PUT', body: JSON.stringify(data) });

export const getDayNote = (date: string) =>
  apiRequest<{ date: string; text: string | null }>(`/api/day-note?date=${encodeURIComponent(date)}`);
/** `keepalive` lets the request finish while the app is being closed or sent to the background. */
export const saveDayNote = (date: string, text: string, keepalive = false) =>
  apiRequest<{ date: string; text: string | null }>('/api/day-note', {
    method: 'PUT',
    body: JSON.stringify({ date, text }),
    keepalive,
  });

/* ── Weekly recaps ──────────────────────────────────────── */

export type RecapDecision = 'accepted' | 'kept';

interface StoredRecapBase {
  id: string;
  period_start: string;
  seen: boolean;
  /** Decisions already made on the recap's proposals, by proposal id. */
  decisions: Record<string, RecapDecision>;
}

export type StoredRecap =
  | (StoredRecapBase & { kind: 'week'; recap: WeeklyRecap })
  | (StoredRecapBase & { kind: 'month'; recap: MonthlyRecap });

export interface RecapSummary {
  id: string;
  kind: 'week' | 'month';
  period_start: string;
  /** "Woche 48" or "November 2026". */
  label: string;
  headline: string | null;
  seen: boolean;
}

export const getLatestRecap = () => apiRequest<StoredRecap | null>('/api/recaps/latest', { cache: 'no-store' });
export const listRecaps = () => apiRequest<RecapSummary[]>('/api/recaps', { cache: 'no-store' });
export const getRecap = (id: string) => apiRequest<StoredRecap>(`/api/recaps/${encodeURIComponent(id)}`);
export const markRecapSeen = (id: string) => apiRequest<StoredRecap>(`/api/recaps/${encodeURIComponent(id)}/seen`, { method: 'POST' });
export const decideRecapProposal = (id: string, proposalId: string, accepted: boolean) =>
  apiRequest<StoredRecap>(`/api/recaps/${encodeURIComponent(id)}/proposals/${encodeURIComponent(proposalId)}`, {
    method: 'POST',
    body: JSON.stringify({ accepted }),
  });

/* ── Home preferences (ordering only, never scoring) ───── */

export interface UiPreferences {
  photo_card_due_first: boolean; weigh_in_first_morning: boolean; ragnarok_enabled: boolean;
  /** Ranks per exercise in training and in the story. */
  ranks_enabled?: boolean;
  /** Which strength standards the ranks use. */
  strength_sex?: 'm' | 'w';
}
export const getUiPreferences = () => apiRequest<UiPreferences>('/api/preferences', { cache: 'no-store' });
export const updateUiPreferences = (data: Partial<UiPreferences>) =>
  apiRequest<UiPreferences>('/api/preferences', { method: 'PATCH', body: JSON.stringify(data) });

/* ── Ranks per exercise (docs/raenge-konzept.md) ────────── */

export interface RankStep { division: number; tier: string; tier_name: string; step: number; label: string }
export interface RankThreshold extends RankStep { value: number }
export interface RankExercise {
  exercise_id: string; name: string; equipment: string;
  reference: string | null; reference_name: string | null; approximate: boolean;
  kind: 'free' | 'bodyweight' | 'machine' | 'cable' | null; unit: 'total' | 'per_hand' | 'per_side' | 'added' | null;
  reading: 'single' | 'combined' | null; reason: string | null; suspect: string | null;
  /** What the user logs becomes the table's unit as (weight + offset) · factor. */
  scale?: { factor: number; offset: number };
  thresholds?: RankThreshold[];
  rank: (RankStep & { percent: number; live_division: number; falling: boolean; below_since: string | null }) | null;
  best?: { weight: number; reps: number; date: string; e1rm: number };
  next?: RankStep & { table_value: number; reps_at_weight: { weight: number; reps: number } | null; weight_at_reps: Record<string, number> };
}
export interface RankOverview {
  enabled: boolean; sex: 'm' | 'w'; bodyweight: number | null; source: string; comparison: string;
  /** The average rank: the mean 'stronger than' of all ranked exercises. */
  overall: (RankStep & { percent: number; count: number }) | null;
  exercises: RankExercise[]; mapping_pending: boolean;
}
export interface RankEvent { exercise_id: string; name: string; from: RankStep | null; to: RankStep; percent: number; first: boolean }
export const getRanks = () => apiRequest<RankOverview>('/api/forge/ranks', { cache: 'no-store' });
export const getSessionRanks = (sessionId: string) => apiRequest<{ events: RankEvent[] }>(`/api/forge/ranks/session/${sessionId}`, { cache: 'no-store' });
export const setRankReading = (exerciseId: string, reading: 'single' | 'combined' | null) =>
  apiRequest<{ ok: boolean }>(`/api/forge/ranks/${exerciseId}/reading`, { method: 'PUT', body: JSON.stringify({ reading }) });

/* ── Ragnarök (docs/spiel-konzept.md) ───────────────────── */

export const getRagnarok = () =>
  apiRequest<RagnarokResponse>('/api/ragnarok', { cache: 'no-store' });
export const markRagnarokSeen = (body: { booking_id?: number; stage?: number; welcomed?: boolean; tutorial?: string }) =>
  apiRequest<{ ok: boolean }>('/api/ragnarok/seen', { method: 'POST', body: JSON.stringify(body) });
export const getRagnarokChronicle = (beforeId?: number) =>
  apiRequest<{ lines: RagnarokLine[] }>(`/api/ragnarok/chronicle${beforeId ? `?before_id=${beforeId}` : ''}`);
export const getRagnarokHeid = (trialId: number) =>
  apiRequest<{ text: string; pose: HeidPose; model: string | null }>(`/api/ragnarok/trials/${trialId}/heid`);
export const foundRagnarokGym = (district: string, plot: number) =>
  apiRequest<{ id: number }>('/api/ragnarok/gyms', { method: 'POST', body: JSON.stringify({ district, plot }) });
export const placeRagnarokHeart = (gymId: number, exerciseKey: string) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/hearts`, { method: 'POST', body: JSON.stringify({ exercise_key: exerciseKey }) });
export const takeDownRagnarokHeart = (heartId: number) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/hearts/${heartId}`, { method: 'DELETE' });
export const collectRagnarokGold = (gymId: number) =>
  apiRequest<{ gold: number; wallet: number }>(`/api/ragnarok/gyms/${gymId}/collect`, { method: 'POST' });
export const upgradeRagnarokGym = (gymId: number) => apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/upgrade`, { method: 'POST' });
export const buyRagnarokItem = (gymId: number, item: string) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/equipment`, { method: 'POST', body: JSON.stringify({ item }) });
export const removeRagnarokItem = (gymId: number, item: string) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/equipment/${item}`, { method: 'DELETE' });
export interface RagnarokSummary {
  access: boolean;
  beast?: {
    id: number; name: string | null; epithet: string | null; image: string | null; image_pending: boolean; hp: number; damage: number;
    days_left: number; district_acc: string; outcome: 'offen' | 'gewonnen' | 'verloren' | 'verschont'; loot_gold: number; loot_iron: number;
    previous: { name: string | null; outcome: string; district_acc: string; loot_gold: number; loot_iron: number } | null;
  } | null;
  gold_ready?: number;
  ruined?: string[];
  new_reviews?: number;
  trial_waiting?: boolean;
  pause?: { since: string } | null;
}
export interface RagnarokStrike {
  beast: { name: string | null; epithet: string | null; mythology: string | null; image: string | null; district_acc: string; days_left: number; loot_gold: number; loot_iron: number };
  hp: number; before: number; after: number; damage: number;
  hits: { label: string; damage: number; crit: boolean }[];
  fell: boolean; outcome: 'offen' | 'gewonnen' | 'verloren';
  hearts: { name: string; level: number }[];
}
export const getRagnarokSummary = () => apiRequest<RagnarokSummary>('/api/ragnarok/summary', { cache: 'no-store' });
export const getRagnarokStrike = (sessionId: string) => apiRequest<{ strike: RagnarokStrike | null }>(`/api/ragnarok/strike/${sessionId}`, { cache: 'no-store' });
export const buildRagnarokWalhall = () => apiRequest<{ walhall: number }>('/api/ragnarok/walhall', { method: 'POST' });
export const setRagnarokPause = (on: boolean) => apiRequest<{ ok: boolean }>('/api/ragnarok/pause', { method: 'POST', body: JSON.stringify({ on }) });
export const seenRagnarokBeast = (fightId: number, damage: number) =>
  apiRequest<{ ok: boolean }>('/api/ragnarok/beast/seen', { method: 'POST', body: JSON.stringify({ fight_id: fightId, damage }) });
export const placeRagnarokBar = (gymId: number, stapleKey: string) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/bar`, { method: 'POST', body: JSON.stringify({ staple_key: stapleKey }) });
export const removeRagnarokBar = (gymId: number, stapleKey: string) =>
  apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/bar?staple_key=${encodeURIComponent(stapleKey)}`, { method: 'DELETE' });
export const seenRagnarokReviews = (gymId: number) => apiRequest<{ ok: boolean }>(`/api/ragnarok/gyms/${gymId}/reviews-seen`, { method: 'POST' });

/* ── Home ───────────────────────────────────────────────── */

/** A training day as Home needs it: name and size, without its exercises. */
export interface HomePlan {
  id: string;
  name: string;
  description: string | null;
  plan_type: ForgePlanType;
  default_duration_minutes: number | null;
  has_image: boolean;
  /** Width by height of the picture: its place is kept before it is there. */
  image_ratio?: number | null;
  /** Changes with the picture. */
  image_version?: string | null;
  exercise_count: number;
}

/** Everything the home screen shows (`GET /api/home`). A part that could not be loaded is null and leaves its card out. */
export interface HomeAnswer {
  date: string;
  me: UserInfo | null;
  preferences: UiPreferences | null;
  training: { mode: ForgeProgramMode | null; program_id: string | null; routine_id: string | null; plans: HomePlan[] } | null;
  active: ForgeSession | null;
  facts: ForgeHome | null;
  weights: WeightHistoryData | null;
  clothing: { items: ClothingItem[] } | null;
  day: TrackDay | null;
  inbox: { items: InboxRecipe[] } | null;
  consistency: ConsistencyData | null;
  recap: StoredRecap | null;
  ranks: RankOverview | null;
  note: { date: string; text: string | null } | null;
  latest_photo: string | null;
  /** The creature of the week has a card. */
  ragnarok: boolean;
  failed: string[];
}

interface EarlyAnswers { token: string; home: Promise<Response>; ragnarok?: Promise<Response> }
declare global { interface Window { __forgeEarly?: EarlyAnswers } }

/** index.html asks for Home before the app itself has loaded; its answers are used once. */
async function early<T>(which: 'home' | 'ragnarok'): Promise<T | null> {
  const answers = window.__forgeEarly;
  const answer = answers?.token === getToken() ? answers?.[which] : undefined;
  if (answers) delete answers[which as 'ragnarok'];
  const response = await answer?.catch(() => null);
  return response?.ok ? response.json() as Promise<T> : null;
}

export const getHome = async (): Promise<HomeAnswer> => await early<HomeAnswer>('home') ?? apiRequest<HomeAnswer>('/api/home', { cache: 'no-store' });
export const getHomeRagnarok = async (): Promise<RagnarokSummary> => await early<RagnarokSummary>('ragnarok') ?? getRagnarokSummary();
