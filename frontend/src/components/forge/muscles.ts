/**
 * Muscle catalogue, the same as the backend's (app/services/muscles.py): parts say precisely what an
 * exercise trains, groups are what gets counted. Tokens stay English; the UI shows German labels.
 * A set counts 1 for the primary muscle's group and ½ for every other group named among the
 * secondary muscles, a group never more than 1 per set. Weekly sets per group sit on a curve with
 * diminishing returns: share = 1 − e^(−sets / 8).
 */

export const GROUPS = {
  Chest: 'Brust', Back: 'Rücken', Shoulders: 'Schultern', Biceps: 'Bizeps', Triceps: 'Trizeps',
  Quadriceps: 'Quadrizeps', Hamstrings: 'Beinbeuger', Glutes: 'Gesäß & Hüfte', Calves: 'Waden', Abs: 'Bauch',
} as const;
export type MuscleGroup = keyof typeof GROUPS;

const INFO_GROUPS: Record<string, string> = { Forearms: 'Unterarme' };
const OTHER: Record<string, string> = { 'Full Body': 'Ganzkörper', Other: 'Sonstiges' };

/** part → [group, short label within the group] */
export const PARTS: Record<string, [MuscleGroup, string]> = {
  'Upper Chest': ['Chest', 'oben'],
  'Mid Chest': ['Chest', 'Mitte/unten'],
  Lats: ['Back', 'Latissimus'],
  'Upper Back': ['Back', 'oberer Rücken'],
  'Lower Back': ['Back', 'unterer Rücken'],
  Traps: ['Back', 'Nacken'],
  'Front Delts': ['Shoulders', 'vorne'],
  'Side Delts': ['Shoulders', 'seitlich'],
  'Rear Delts': ['Shoulders', 'hinten'],
  'Biceps Long Head': ['Biceps', 'langer Kopf'],
  'Biceps Short Head': ['Biceps', 'kurzer Kopf'],
  Brachialis: ['Biceps', 'Brachialis'],
  'Triceps Long Head': ['Triceps', 'langer Kopf'],
  'Triceps Lateral Head': ['Triceps', 'seitlicher/mittlerer Kopf'],
  'Rectus Femoris': ['Quadriceps', 'gerader Schenkelmuskel'],
  Vasti: ['Quadriceps', 'übrige Köpfe'],
  'Hamstrings Hip': ['Hamstrings', 'über die Hüfte'],
  'Hamstrings Knee': ['Hamstrings', 'über das Knie'],
  'Gluteus Maximus': ['Glutes', 'großer Gesäßmuskel'],
  'Gluteus Medius': ['Glutes', 'mittlerer Gesäßmuskel'],
  Adductors: ['Glutes', 'Adduktoren'],
  Gastrocnemius: ['Calves', 'Zwillingswadenmuskel'],
  Soleus: ['Calves', 'Schollenmuskel'],
  'Rectus Abdominis': ['Abs', 'gerade'],
  Obliques: ['Abs', 'seitlich'],
};

/** Every token in editor order: each group followed by its parts, then forearms and the rest. */
export const TOKENS: string[] = [
  ...(Object.keys(GROUPS) as MuscleGroup[]).flatMap((group) => [group, ...Object.keys(PARTS).filter((part) => PARTS[part][0] === group)]),
  ...Object.keys(INFO_GROUPS), ...Object.keys(OTHER),
];

const ALIASES: Record<string, string> = {
  rücken: 'Back', back: 'Back', trapez: 'Traps', nacken: 'Traps', latissimus: 'Lats', lat: 'Lats',
  schultern: 'Shoulders', brust: 'Chest', bizeps: 'Biceps', trizeps: 'Triceps', waden: 'Calves', bauch: 'Abs',
};
const BY_LOWER = new Map(TOKENS.map((token) => [token.toLowerCase(), token]));

export const canonicalMuscle = (value: string | null | undefined, fallback = 'Other') => {
  const key = (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return BY_LOWER.get(key) ?? ALIASES[key] ?? fallback;
};

export const groupOf = (token: string): string => PARTS[token]?.[0] ?? token;
export const isCounted = (group: string): group is MuscleGroup => group in GROUPS;
export const partsOf = (group: string) => Object.keys(PARTS).filter((part) => PARTS[part][0] === group);

export const groupLabel = (group: string) => (GROUPS as Record<string, string>)[group] ?? INFO_GROUPS[group] ?? OTHER[group] ?? group;
/** 'Trizeps · langer Kopf' for a part, 'Trizeps' for a group. */
export const fullMuscleLabel = (token: string | null | undefined) => {
  if (!token) return 'Sonstiges';
  const canonical = canonicalMuscle(token, token);
  const part = PARTS[canonical];
  return part ? `${GROUPS[part[0]]} · ${part[1]}` : groupLabel(canonical);
};
export const partLabel = (token: string) => PARTS[token]?.[1] ?? 'allgemein';

/** What one set adds per counted group: the primary's group 1, other named groups ½, never more than 1. */
export function groupContributions(primary: string, secondaries: string[] = []): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  const main = groupOf(canonicalMuscle(primary, ''));
  if (isCounted(main)) out.set(main, 1);
  secondaries.forEach((value) => {
    const group = groupOf(canonicalMuscle(value, ''));
    if (isCounted(group) && !out.has(group)) out.set(group, 0.5);
  });
  return out;
}

export type MusclePart = { part: string; label: string; sets: number };

/** Sets per group and part, e.g. for one week of a plan. */
export class MuscleTally {
  groups = new Map<MuscleGroup, number>();
  parts = new Map<string, number>();

  add(primary: string, secondaries: string[], sets: number) {
    if (sets <= 0) return;
    groupContributions(primary, secondaries).forEach((weight, group) => this.groups.set(group, (this.groups.get(group) ?? 0) + weight * sets));
    const seen = new Set<string>();
    [[canonicalMuscle(primary, ''), 1] as const, ...secondaries.map((value) => [canonicalMuscle(value, ''), 0.5] as const)].forEach(([token, weight]) => {
      if (!token || seen.has(token) || !isCounted(groupOf(token))) return;
      seen.add(token);
      this.parts.set(token, (this.parts.get(token) ?? 0) + weight * sets);
    });
  }

  breakdown(group: string): MusclePart[] {
    return [...this.parts].filter(([token, sets]) => groupOf(token) === group && sets > 0)
      .map(([part, sets]) => ({ part, label: partLabel(part), sets: half(sets) }))
      .sort((a, b) => Number(a.part === group) - Number(b.part === group) || b.sets - a.sets);
  }
}

// ── the curve ────────────────────────────────────────────────────────────────────

export const VOLUME_SCALE = 8;
export type VolumeZone = 'wenig' | 'wirksam' | 'stark' | 'gesättigt';

export const volumeShare = (sets: number) => 1 - Math.exp(-Math.max(sets, 0) / VOLUME_SCALE);
export const nextSetGain = (sets: number) => volumeShare(sets + 1) - volumeShare(sets);
export const volumeZone = (sets: number): VolumeZone => (sets < 4 ? 'wenig' : sets < 10 ? 'wirksam' : sets < 16 ? 'stark' : 'gesättigt');

/** Colours of the four zones on the curve, shared by plan check, recap, story and Feuerprobe. */
export const ZONE_COLORS: Record<VolumeZone, string> = {
  wenig: '#ff9f6e',
  wirksam: '#ffb35c',
  stark: '#8fe0b5',
  gesättigt: '#cfd9e0',
};

export const ZONE_TEXT: Record<VolumeZone, string> = {
  wenig: 'wenig: jeder Satz bringt viel',
  wirksam: 'wirksam',
  stark: 'stark',
  gesättigt: 'gesättigt: mehr bringt kaum noch etwas',
};

const half = (value: number) => Math.round(value * 2) / 2;

export type MuscleRow = { group: string; muscle: string; sets: number; share: number; next_gain: number; zone: VolumeZone; parts: MusclePart[] };

export function groupRows(tally: MuscleTally): MuscleRow[] {
  return (Object.keys(GROUPS) as MuscleGroup[]).map((group) => {
    const sets = tally.groups.get(group) ?? 0;
    return { group, muscle: GROUPS[group], sets: half(sets), share: volumeShare(sets), next_gain: nextSetGain(sets), zone: volumeZone(sets), parts: tally.breakdown(group) };
  });
}

/** A row from the server, also from before the curve (old recaps only had sets and landmarks). */
export function rowFrom(row: { muscle: string; sets: number; group?: string; parts?: MusclePart[] }): MuscleRow {
  return {
    group: row.group ?? row.muscle, muscle: row.muscle, sets: row.sets, share: volumeShare(row.sets),
    next_gain: nextSetGain(row.sets), zone: volumeZone(row.sets), parts: row.parts ?? [],
  };
}

export const partsText = (parts: MusclePart[]) => parts.map((part) => `${part.label} ${String(part.sets).replace('.', ',')}`).join(' · ');
