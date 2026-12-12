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

export interface RagnarokStone {
  id: string;
  name: string;
  machine: string | null;
  /** On how many machines the exercise was trained; the best is that of the most used one. */
  machines: number;
  sessions: number;
  last: string;
  best: string | null;
  e1rm: number | null;
  group: string;
}

export interface RagnarokDistrict { key: string; name: string; groups: string[]; stones: RagnarokStone[] }

export interface RagnarokCeremony {
  from: number;
  to: number;
  name: string;
  title: string;
  new_title: boolean;
  from_image: string;
  to_image: string;
  task: string | null;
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
  districts: RagnarokDistrict[];
  chronicle: RagnarokLine[];
}

export type RagnarokResponse = RagnarokState | { access: false };
