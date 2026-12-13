/** The shape of GET /api/ragnarok (backend/app/services/ragnarok/service.py). */

export type HeidPose = 'gruesst' | 'zeigt' | 'prophezeit' | 'jubelt' | 'mahnt' | 'gruebelt' | 'liest' | 'verneigt' | 'lacht' | 'wartet';

export interface RagnarokStage {
  stage: number;
  name: string;
  title: string;
  image: string;
  xp: number;
  floor: number;
  next: number | null;
  next_name: string | null;
  next_title: boolean;
  waiting: boolean;
  max: boolean;
}

export interface RagnarokLine {
  id: number;
  day: string;
  rule: string;
  rule_name: string;
  title: string;
  xp: number;
  kind: 'regel' | 'korrektur' | 'storno' | 'info';
  calc: string;
  reason: string;
  flags: string[];
}

export interface RagnarokArrived {
  xp_before: number;
  xp: number;
  last_id: number;
  groups: { rule: string; label: string; xp: number; lines: number }[];
}

export interface TrialDay { date: string; state: 'ok' | 'miss' | 'open' | 'future' }

export interface RagnarokTrial {
  id: number;
  stage: number;
  stage_name: string;
  title_trial: boolean;
  new_title: string | null;
  attempt: number;
  area: 'training' | 'ernaehrung' | 'waage';
  area_label: string;
  template: string;
  task: string;
  hint: string;
  instant: boolean;
  starts_at: string;
  starts_on: string;
  starts_weekday: string;
  due_on: string;
  due_weekday: string;
  days_left: number;
  pending_start: boolean;
  status: 'offen' | 'bestanden' | 'verfehlt';
  progress: {
    done?: boolean;
    have?: number;
    need?: number;
    text?: string;
    days?: TrialDay[] | null;
    missing?: string;
    seen?: string | null;
  };
  decided_on: string | null;
}

export interface RagnarokHeid { pose: HeidPose; text: string; pending: boolean; trial_id: number | null }

export type Care = { state: 'aktiv' | 'ruhend' | 'staubig'; days: number | null; last?: string };

export interface RagnarokHeart {
  id: number;
  key: string;
  name: string;
  area: string;
  area_label: string;
  /** Training days with a new best since the city was founded. */
  level: number;
  last_record: string | null;
  care: Care;
  best: string | null;
  machine: string | null;
  image: string | null;
  image_status: 'none' | 'pending' | 'ready' | 'failed';
}

export type GymProfile = 'eisenkeller' | 'formen' | 'zirkel' | 'freiluft' | 'allround';

export interface GymEconomy {
  guests_per_day: number;
  gold_per_day: number;
  stored: number;
  capacity: number;
  stars: number | null;
  shared: boolean;
  likes: Partial<Record<ResidentType, number>>;
}

export interface GymReview { id: number; guest: string; kind: ResidentType; kind_label: string; stars: number; text: string; date: string; new: boolean }

export interface BarProduct {
  key: string;
  name: string;
  brand?: string | null;
  days?: number;
  last?: string;
  category: string;
  portion?: number;
  kcal?: number;
  protein?: number;
  sugar?: number;
  fiber?: number;
  line: string;
  fresh: boolean;
  fits: Partial<Record<ResidentType, number>>;
  on_bars?: number[];
  /** Its own picture, drawn the first time it goes on a bar; until then the category picture. */
  image?: string | null;
  image_pending?: boolean;
}

export interface CatalogueItem { key: string; name: string; line: string; likes: string[] }
/** What a purchase brings this gym a day and what it costs: six weeks of that (prices by use). */
export interface Offer { price: number; gain: number }

export interface RagnarokGym {
  id: number;
  /** Lost to a creature: no guests, no gold until one of its Herzstücke is trained. */
  ruined?: boolean;
  district: string;
  district_name: string;
  plot: number;
  name: string;
  profile: GymProfile | null;
  profile_label: string | null;
  opened: boolean;
  image: string | null;
  image_status: 'none' | 'pending' | 'ready' | 'failed';
  capacity: number;
  hearts: RagnarokHeart[];
  level: number;
  building?: boolean;
  extension?: number;
  next_extension?: { stage: number; gold: number; gain?: number } | null;
  offers?: Record<string, Offer>;
  equipment?: { key: string; name: string; line: string }[];
  equipment_capacity?: number;
  bar?: BarProduct[];
  bar_capacity?: number;
  bar_fit?: number;
  economy?: GymEconomy;
  reviews?: GymReview[];
  reviews_new?: number;
}

export type ResidentType = 'arbeiter' | 'aeltere' | 'studenten' | 'haendler' | 'krieger';

export interface RagnarokDistrict {
  key: string;
  name: string;
  open: boolean;
  opens_with: string | null;
  residents: Partial<Record<ResidentType, number>>;
  plots: { plot: number; gym: RagnarokGym | null }[];
}

export interface ReadyExercise {
  key: string;
  name: string;
  sessions: number;
  area: string;
  area_label: string;
  load: 'frei' | 'maschine' | 'koerper' | 'andere';
  compound: boolean;
  machine: string | null;
  machines: number;
  best: string | null;
  placed_in: number | null;
  level: number;
}

export interface RagnarokCity {
  districts: RagnarokDistrict[];
  gyms: RagnarokGym[];
  places: { total: number; used: number; next_title: string | null };
  hearts_per_gym: number;
  ready: ReadyExercise[];
  wallet?: { gold: number; record_days?: number; passed_trials?: number };
  year?: RagnarokYear;
  found_cost?: number;
  catalogue?: CatalogueItem[];
  recipes?: BarProduct[];
  resident_labels?: Record<ResidentType, string>;
}

export interface RagnarokCeremony {
  from: number;
  to: number;
  name: string;
  title: string;
  new_title: boolean;
  from_image: string;
  to_image: string;
  task: string | null;
  unlocks?: string[];
}

export interface RagnarokState {
  access: true;
  player: { name: string };
  started_on: string;
  today: string;
  welcome: boolean;
  /** Heid's explanations already shown (Phase 7). */
  tutorials_seen?: string[];
  stage: RagnarokStage;
  arrived: RagnarokArrived;
  week_xp: number;
  ceremony: RagnarokCeremony | null;
  trial: RagnarokTrial | null;
  last_trial: RagnarokTrial | null;
  heid: RagnarokHeid;
  city: RagnarokCity;
  chronicle: RagnarokLine[];
  beast?: RagnarokBeastView | null;
  pause?: { since: string } | null;
}

/** The year 2027: Walhall as the goal, the Wehrkraft of the city and Ragnarök in three waves from 15 November. */
export interface RagnarokYear {
  season: 'prolog' | 'jahr' | 'ragnarok' | 'julfrieden' | 'vorbei';
  walhall: number;
  walhall_stages: number;
  walhall_next: number | null;
  wehrkraft: number;
  forecast: number;
  ragnarok_start: string;
  year_end: string;
  weeks_left: number;
  waves: { name: string; start: string; end: string; factor: number; outcome: 'offen' | 'gewonnen' | 'verloren' | 'verschont' | null; beats: boolean }[];
  won_waves: number;
}

export interface BeastHit { label: string; damage: number; crit: boolean; day: string }

export interface BestiaryEntry {
  name: string | null;
  mythology: string | null;
  epithet: string | null;
  lore: string | null;
  image: string | null;
  image_pending: boolean;
  week: string;
  outcome?: 'offen' | 'gewonnen' | 'verloren' | 'verschont';
  hp?: number;
}

/** The creature of the week (Phase 5) and this player's fight against it. */
export interface RagnarokBeastView extends BestiaryEntry {
  id: number;
  district: string;
  district_name: string;
  district_acc: string;
  hp: number;
  damage: number;
  power?: number;
  wave?: number | null;
  seen_damage: number;
  hits: BeastHit[];
  starts_on: string;
  ends_on: string;
  days_left: number;
  outcome: 'offen' | 'gewonnen' | 'verloren' | 'verschont';
  paused?: boolean;
  loot_gold: number;
  loot_iron: number;
  bestiary: BestiaryEntry[];
  previous: { name: string | null; outcome: string; district_name: string; district_acc: string; loot_gold: number; loot_iron: number } | null;
}

export type RagnarokResponse = RagnarokState | { access: false };
