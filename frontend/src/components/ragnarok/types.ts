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

export interface RagnarokGym {
  id: number;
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
  stage: RagnarokStage;
  arrived: RagnarokArrived;
  week_xp: number;
  ceremony: RagnarokCeremony | null;
  trial: RagnarokTrial | null;
  last_trial: RagnarokTrial | null;
  heid: RagnarokHeid;
  city: RagnarokCity;
  chronicle: RagnarokLine[];
}

export type RagnarokResponse = RagnarokState | { access: false };
