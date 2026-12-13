import type { BarProduct, RagnarokCity, RagnarokDistrict, RagnarokGym, RagnarokHeart, RagnarokLine, RagnarokState, RagnarokTrial, ReadyExercise } from '../components/ragnarok/types';

/** Invented data only; /preview/ragnarok never touches the API. */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const day = (offset: number) => {
  const date = new Date(`${TODAY}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const weekday = (iso: string) => ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][new Date(`${iso}T12:00:00Z`).getUTCDay()];

const B = '/ragnarok/beispiel';
const OPEN_ORDER = ['markt', 'hafen', 'gelehrte', 'altstadt', 'krieger', 'bauern'];
const META: Record<string, { name: string; residents: RagnarokDistrict['residents'] }> = {
  markt: { name: 'Markt', residents: { haendler: 0.6, arbeiter: 0.2, aeltere: 0.2 } },
  hafen: { name: 'Hafen', residents: { arbeiter: 0.6, haendler: 0.2, krieger: 0.2 } },
  gelehrte: { name: 'Gelehrtenviertel', residents: { studenten: 0.7, aeltere: 0.15, haendler: 0.15 } },
  altstadt: { name: 'Altstadt', residents: { aeltere: 0.6, haendler: 0.2, studenten: 0.2 } },
  krieger: { name: 'Kriegerviertel', residents: { krieger: 0.7, arbeiter: 0.3 } },
  bauern: { name: 'Bauernland', residents: { arbeiter: 0.5, aeltere: 0.5 } },
};
const TITLES = ['Knecht', 'Bonde', 'Drengr', 'Hersir', 'Jarl', 'König', 'Einherjer', 'Ase'];
const PLACES = [1, 2, 3, 3, 4, 5, 6, 7];

const ready = (key: string, name: string, sessions: number, area: string, area_label: string, load: ReadyExercise['load'], best: string, level = 0): ReadyExercise =>
  ({ key, name, sessions, area, area_label, load, compound: true, machine: null, machines: 1, best, placed_in: null, level });

const READY: ReadyExercise[] = [
  ready('bank', 'Bankdrücken', 14, 'brust', 'Brust', 'frei', '62,5 kg × 8', 3),
  ready('schraeg', 'Schrägbankdrücken mit Kurzhanteln', 11, 'brust', 'Brust', 'frei', '24,0 kg × 10', 2),
  ready('latzug', 'Latzug', 13, 'ruecken', 'Rücken', 'maschine', '57,5 kg × 10', 4),
  ready('klimmzug', 'Klimmzüge', 7, 'ruecken', 'Rücken', 'koerper', '9 Wiederholungen', 2),
  ready('seitheben', 'Seitheben am Kabel', 10, 'schultern', 'Schultern', 'maschine', '7,5 kg × 14', 5),
  ready('curls', 'Bizepscurls mit Kurzhanteln', 8, 'arme', 'Arme', 'frei', '14,0 kg × 10', 1),
  ready('trizeps', 'Trizepsdrücken am Kabel', 9, 'arme', 'Arme', 'maschine', '27,5 kg × 12', 2),
  ready('beinpresse', 'Beinpresse', 12, 'beine', 'Beine', 'maschine', '140 kg × 10', 1),
];

const heart = (id: number, key: string, image: string | null, level: number, care: RagnarokHeart['care'], last_record: string | null = day(-2)): RagnarokHeart => {
  const item = READY.find((r) => r.key === key)!;
  return { id, key, name: item.name, area: item.area, area_label: item.area_label, level, last_record: level ? last_record : null, care, best: item.best, machine: null,
    image, image_status: image ? 'ready' : 'pending' };
};

const gym = (id: number, district: string, plot: number, hearts: RagnarokHeart[], opened: { name: string; profile: RagnarokGym['profile']; label: string; image: string | null } | null): RagnarokGym => ({
  id, district, district_name: META[district].name, plot, name: opened ? opened.name : `Rohbau ${district === 'markt' ? 'am Markt' : `im ${META[district].name}`}`,
  profile: opened?.profile ?? null, profile_label: opened?.label ?? null, opened: Boolean(opened), image: opened?.image ?? null,
  image_status: opened ? (opened.image ? 'ready' : 'pending') : 'none', capacity: 3, hearts, level: hearts.reduce((sum, h) => sum + h.level, 0),
});

const CATALOGUE: RagnarokCity['catalogue'] = [
  ['kreide', 'Kreidestation', 150, 'Arbeiter und Krieger greifen gern fester zu.'], ['dehnen', 'Dehnecke', 150, 'Ältere und Studenten dehnen sich hier gern.'],
  ['spiegel', 'Spiegelwand', 200, 'Studenten wollen sehen, was wächst.'], ['laufband', 'Laufbänder', 250, 'Ältere und Händler laufen sich warm.'],
  ['boxsack', 'Boxsack', 250, 'Krieger lassen hier Dampf ab.'], ['reck', 'Reckgerüst', 300, 'Klimmzüge und Dips für Studenten und Krieger.'],
  ['kamin', 'Kaminecke', 300, 'Händler bleiben gern noch auf ein Gespräch.'], ['massage', 'Massagebank', 350, 'Ältere und Händler lassen sich durchkneten.'],
  ['zirkel', 'Zirkelring', 400, 'Der Zirkel, auf den die Älteren warten.'], ['plattform', 'Heberplattform', 450, 'Eine echte Plattform für schwere Lasten.'],
  ['trophaeen', 'Trophäenwand', 500, 'Zeigt allen, was hier geleistet wird.'], ['sauna', 'Sauna', 600, 'Alle kommen ein bisschen lieber.'],
].map(([key, name, , line]) => ({ key: key as string, name: name as string, line: line as string, likes: [] }));
const OFFERS = { kreide: { price: 380, gain: 9 }, plattform: { price: 590, gain: 14 }, boxsack: { price: 250, gain: 6 }, sauna: { price: 340, gain: 8 } };

const product = (key: string, name: string, category: string, line: string, days: number, fresh: boolean, fits: BarProduct['fits']): BarProduct =>
  ({ key, name, category, line, days, fresh, fits, last: day(fresh ? -1 : -20) });
const RECIPES: BarProduct[] = [
  product('off:whey', 'Whey Protein Vanille', 'shake', '30 g · 118 kcal · 24 g Protein', 41, true, { krieger: 1, arbeiter: 0.6, studenten: 1 }),
  product('bls:skyr', 'Skyr natur', 'quark', '250 g · 158 kcal · 28 g Protein', 33, true, { krieger: 1, aeltere: 0.7, studenten: 1 }),
  product('bls:hafer', 'Haferflocken zart', 'hafer', '60 g · 222 kcal · 8 g Protein', 29, true, { aeltere: 0.9, arbeiter: 0.6 }),
  product('bls:banane', 'Banane', 'obst', '120 g · 112 kcal · 1 g Protein', 22, false, { studenten: 1, aeltere: 0.5 }),
  product('off:riegel', 'Protein Riegel Cookie', 'riegel', '45 g · 180 kcal · 16 g Protein', 12, false, { krieger: 0.9, studenten: 1 }),
  product('bls:haehnchen', 'Hähnchenbrustfilet', 'fleisch', '180 g · 196 kcal · 42 g Protein', 18, true, { krieger: 1, arbeiter: 0.9 }),
];
const REVIEWS: RagnarokGym['reviews'] = [
  { id: 1, guest: 'Bjarne', kind: 'arbeiter', kind_label: 'Arbeiter', stars: 5, text: 'Endlich ein Latzug, an dem man sich nicht schämen muss. Die Bank ächzt, ich auch. Perfekt.', date: day(0), new: true },
  { id: 2, guest: 'Händlerin Ingrid', kind: 'haendler', kind_label: 'Händler', stars: 3, text: 'Solide Eisen, aber wo setzt man sich danach hin? Eine Kaminecke, und ich bringe meine Kundschaft mit.', date: day(-1), new: false },
  { id: 3, guest: 'Schildmaid Brynja', kind: 'krieger', kind_label: 'Krieger', stars: 4, text: 'Die Klimmzugstation verstaubt langsam. Trotzdem: Der Skyr an der Theke hat mich gerettet.', date: day(-2), new: false },
];

const IRON = gym(1, 'hafen', 0, [
  heart(11, 'bank', `${B}/geraet-bankdruecken.webp`, 3, { state: 'aktiv', days: 1 }),
  heart(12, 'latzug', `${B}/geraet-latzug.webp`, 4, { state: 'aktiv', days: 3 }),
  heart(13, 'klimmzug', `${B}/geraet-klimmzuege.webp`, 2, { state: 'ruhend', days: 14 }),
], { name: 'Eisenkeller am Hafen', profile: 'eisenkeller', label: 'Eisenkeller', image: `${B}/gym-eisenkeller.webp` });
Object.assign(IRON, {
  extension: 2, next_extension: { stage: 3, gold: 2900, gain: 69 }, offers: OFFERS, capacity: 4,
  equipment: [{ key: 'kreide', name: 'Kreidestation', line: 'Arbeiter und Krieger greifen gern fester zu.' }], equipment_capacity: 3,
  bar: [RECIPES[0], RECIPES[1]], bar_capacity: 3, bar_fit: 0.72,
  economy: { guests_per_day: 41, gold_per_day: 126, stored: 182, capacity: 252, stars: 4.2, shared: false, likes: { arbeiter: 1.25, haendler: 0.4, krieger: 1.2 } },
  reviews: REVIEWS, reviews_new: 1,
});
const FORMS = gym(2, 'gelehrte', 1, [
  heart(21, 'seitheben', `${B}/geraet-seitheben.webp`, 5, { state: 'aktiv', days: 2 }),
  heart(22, 'curls', null, 1, { state: 'staubig', days: 26 }),
  heart(23, 'trizeps', null, 0, { state: 'aktiv', days: 4 }),
], { name: 'Halle der Formen im Gelehrtenviertel', profile: 'formen', label: 'Halle der Formen', image: `${B}/gym-formen.webp` });
Object.assign(FORMS, {
  extension: 1, next_extension: { stage: 2, gold: 1300, gain: 31 }, offers: OFFERS, equipment: [], equipment_capacity: 2, bar: [], bar_capacity: 2, bar_fit: 0,
  economy: { guests_per_day: 19, gold_per_day: 38, stored: 76, capacity: 76, stars: null, shared: false, likes: { studenten: 1.0, aeltere: 0.4, haendler: 0.6 } },
  reviews: [], reviews_new: 0,
});
const SHELL = gym(3, 'markt', 0, [heart(31, 'schraeg', null, 2, { state: 'aktiv', days: 1 }), heart(32, 'beinpresse', `${B}/geraet-latzug.webp`, 1, { state: 'aktiv', days: 5 })], null);
const BUILDING = gym(4, 'altstadt', 1, [], { name: 'Zirkelhaus in der Altstadt', profile: 'zirkel', label: 'Zirkelhaus', image: null });

export function makeCity(stage: number, gyms: RagnarokGym[]): RagnarokCity {
  const title = Math.floor((Math.min(Math.max(stage, 1), 24) - 1) / 3);
  const open = OPEN_ORDER.slice(0, Math.min(6, 2 + title));
  const placed = new Map(gyms.flatMap((g) => g.hearts.map((h) => [h.key, g.id] as const)));
  const nextIndex = PLACES.findIndex((value, index) => index > title && value > PLACES[title]);
  return {
    districts: OPEN_ORDER.map((key, index) => ({
      key, name: META[key].name, open: open.includes(key), opens_with: index < 2 ? null : TITLES[index - 1], residents: META[key].residents,
      plots: [0, 1].map((plot) => ({ plot, gym: gyms.find((g) => g.district === key && g.plot === plot) ?? null })),
    })),
    gyms, places: { total: PLACES[title], used: gyms.length, next_title: nextIndex >= 0 ? TITLES[nextIndex] : null }, hearts_per_gym: 3,
    ready: READY.map((item) => ({ ...item, placed_in: placed.get(item.key) ?? null })),
    wallet: { gold: gyms.length ? 6400 : 0 },
    found_cost: gyms.length >= 2 ? 4000 : 1000,
    year: { season: 'jahr', walhall: gyms.length ? 2 : 0, walhall_stages: 8, walhall_next: gyms.length ? 30000 : 13000, wehrkraft: gyms.length ? 1.21 : 1, forecast: 0, ragnarok_start: '2027-11-15', year_end: '2027-12-31', weeks_left: 41, waves: [{ name: 'Fenrir', start: '2027-11-15', end: '2027-11-21', factor: 1.6, outcome: null, beats: false }, { name: 'Jörmungandr', start: '2027-11-22', end: '2027-11-28', factor: 1.9, outcome: null, beats: false }, { name: 'Surtr', start: '2027-11-29', end: '2027-12-05', factor: 2.3, outcome: null, beats: false }], won_waves: 0 },
    catalogue: CATALOGUE, recipes: RECIPES,
  };
}

const line = (id: number, offset: number, rule: string, rule_name: string, title: string, xp: number, calc: string, reason: string, kind: RagnarokLine['kind'] = 'regel', flags: string[] = []): RagnarokLine =>
  ({ id, day: day(offset), rule, rule_name, title, xp, kind, calc, reason, flags });

export const CHRONICLE: RagnarokLine[] = [
  line(31, 0, 'R-WIEG', 'Wiegen', 'Wiegen', 7.1, 'Serie 9 Tage → 5 · (1 + 0,5 · ln(1 + 9 : 7)) = 7,1', 'einmal pro Tag, ein Joker pro Woche'),
  line(30, 0, 'R-PR', 'Bestwert', 'Bestwert · Bankdrücken', 40, '62,5 kg × 8 = e1RM 79,2 gegen 76,7 (+3,3 %) · M 1,30 → 20 · 2,00', 'neuer Bestwert'),
  line(29, 0, 'R-SATZ', 'Sätze', 'Sätze · Push A', 112.4, 'Brust 0→9: 40,3; Schultern 0→6: 31,1; Trizeps 0→6: 31,1; Bizeps 0→1,5: 10,3', 'Wochenzähler je Muskelgruppe auf der Kurve 60 · (1 − e^(−Sätze : 8))'),
  line(28, -1, 'R-PROT', 'Protein', 'Protein', 30, '148 / 131,2 g erreicht → 30', 'Ziel zählt zwischen 1,6 und 2,2 g pro kg'),
  line(27, -1, 'R-KCAL', 'Kalorien', 'Kalorien', 30, '1.742 / 1.800 kcal (−3,2 %), im Band → 30', 'Band Diät: −10 bis +5 %'),
  line(26, -1, 'R-TRACK', 'Tracken', 'Tracken', 5, '1.742 kcal ≥ 1.000 → 5', 'Tag vollständig getrackt'),
  line(25, -1, 'R-SATZ', 'Sätze', 'Korrektur · Sätze · Pull A', -4.2, 'bisher 88,0 → 83,8', 'Korrektur zu #19: neu 83,8 statt 88,0', 'korrektur'),
  line(24, -2, 'R-TREND', 'Wochentrend', 'Wochentrend', 41.8, 'Soll −0,38 kg/Woche, Ist −0,31 → Treffer 0,92 · Sicherheit 0,76 → 60 · 0,92 · 0,76', 'Woche 07.12.–13.12.'),
  line(23, -2, 'R-PR', 'Bestwert', 'Bestwert · Klimmzüge', 34.6, '9 Wiederholungen = Wdh. 9 gegen 8 (+12,5 %) · M 1,73 → 20 · 1,73', 'neuer Bestwert'),
];

const STAGE = (stage: number, name: string, xp: number, floor: number, next: number | null, nextName: string | null, extra: Partial<RagnarokState['stage']> = {}) => ({
  stage, name, title: name.split(' ')[0], image: `schmiede-${String(stage).padStart(2, '0')}`, xp, floor, next, next_name: nextName,
  next_title: false, waiting: next !== null && xp >= next, max: stage >= 24, ...extra,
});

const trial = (overrides: Partial<RagnarokTrial>): RagnarokTrial => ({
  id: 7, stage: 3, stage_name: 'Knecht III', title_trial: false, new_title: null, attempt: 1, area: 'ernaehrung', area_label: 'Ernährung',
  template: 'protein_tage', task: 'An 5 Tagen das Proteinziel', hint: 'Ein Tag zählt, wenn er vollständig getrackt ist und das Proteinziel erreicht; entschieden um 4 Uhr früh.',
  instant: false, starts_at: `${day(-3)}T19:12:00+01:00`, starts_on: day(-3), starts_weekday: weekday(day(-3)), due_on: day(4), due_weekday: weekday(day(4)),
  days_left: 4, pending_start: false, status: 'offen',
  progress: { done: false, have: 2, need: 5, text: '2 von 5 Tagen', missing: '3 Tage mit Proteinziel', seen: null,
    days: [-3, -2, -1, 0, 1, 2, 3, 4].map((offset) => ({ date: day(offset), state: offset < 0 ? (offset === -2 ? 'miss' : 'ok') : offset === 0 ? 'open' : 'future' })) },
  decided_on: null, ...overrides,
});

const base = (overrides: Partial<RagnarokState>): RagnarokState => ({
  access: true, player: { name: 'Robert' }, started_on: day(-9), today: day(0), welcome: false,
  stage: STAGE(3, 'Knecht III', 1012, 868, 2119, 'Bonde I', { next_title: true }),
  arrived: { xp_before: 1012, xp: 0, last_id: 31, groups: [] }, week_xp: 432, ceremony: null, trial: null, last_trial: null,
  heid: { pose: 'wartet', text: 'Sammle Taten, Schmied. Wenn die Glut reicht, ritze ich dir die nächste Prüfung in den Stein.', pending: false, trial_id: null },
  city: makeCity((overrides.stage ?? { stage: 3 }).stage, [SHELL]), chronicle: CHRONICLE, ...overrides,
});

export const SCENARIOS: Record<string, { label: string; state: RagnarokState }> = {
  welcome: { label: 'Erster Besuch', state: base({
    welcome: true, started_on: day(0), stage: STAGE(1, 'Knecht I', 0, 0, 189, 'Knecht II'), week_xp: 0, chronicle: [], city: makeCity(1, []),
    heid: { pose: 'gruesst', text: 'Willkommen in der Schmiedestadt. Ich bin Heid, ich lese die Runen. Jede Tat von heute an nährt die Glut deiner Schmiede: Sätze, Bestwerte, Essen, die Waage.', pending: false, trial_id: null },
  }) },
  arrive: { label: 'XP kommen an', state: base({
    stage: STAGE(3, 'Knecht III', 1171, 868, 2119, 'Bonde I', { next_title: true }),
    arrived: { xp_before: 1012, xp: 159.5, last_id: 31, groups: [{ rule: 'R-SATZ', label: 'Sätze', xp: 112.4, lines: 1 }, { rule: 'R-PR', label: 'Bestwert', xp: 40, lines: 1 }, { rule: 'R-WIEG', label: 'Wiegen', xp: 7.1, lines: 1 }] },
  }) },
  days: { label: 'Prüfung: Tage', state: base({
    stage: STAGE(2, 'Knecht II', 912, 189, 868, 'Knecht III'), trial: trial({}),
    heid: { pose: 'zeigt', text: 'Muskeln wachsen nicht aus Rauch, Schmied. Nähre dich an mehreren Tagen so, wie der Stein es verlangt, und er wird nachgeben.', pending: false, trial_id: 7 },
  }) },
  sets: { label: 'Prüfung: Sätze', state: base({
    stage: STAGE(5, 'Bonde II', 4410, 3449, 4204, 'Bonde III'),
    trial: trial({ id: 8, stage: 6, stage_name: 'Bonde III', area: 'training', area_label: 'Training', template: 'saetze_gruppe', task: '10 Sätze Waden',
      hint: 'Hauptmuskel zählt ganz, Hilfsmuskel halb. Nur Training ab jetzt.', instant: true, progress: { done: false, have: 4, need: 10, text: '4 von 10 Sätzen', days: null, missing: '6 Sätze Waden' } }),
    heid: { pose: 'zeigt', text: 'Die Runen zeigen mir eine Lücke in deiner Rüstung: die Waden. Schließ sie, ehe der Stein dich weiterlässt.', pending: false, trial_id: 8 },
  }) },
  title: { label: 'Titelprüfung', state: base({
    stage: STAGE(3, 'Knecht III', 2240, 868, 2119, 'Bonde I', { next_title: true }),
    trial: trial({ id: 9, stage: 4, stage_name: 'Bonde I', title_trial: true, new_title: 'Bonde', template: 'protein_serie', task: '7 Tage in Folge das Proteinziel',
      progress: { done: false, have: 3, need: 7, text: '3 in Folge', missing: 'die Serie beim Protein',
        days: [-3, -2, -1, 0, 1, 2, 3, 4].map((offset) => ({ date: day(offset), state: offset < 0 ? 'ok' : offset === 0 ? 'open' : 'future' })) } }),
    heid: { pose: 'prophezeit', text: 'Der Titel Bonde ruft. Eine Kette ohne Lücke verlangt er, Glied um Glied beim Protein. Reißt sie, knüpfst du neu.', pending: false, trial_id: 9 },
  }) },
  record: { label: 'Prüfung: Bestwert', state: base({
    stage: STAGE(7, 'Drengr I', 7300, 6806, 8869, 'Drengr II'),
    trial: trial({ id: 10, stage: 8, stage_name: 'Drengr II', area: 'training', area_label: 'Training', template: 'bestwert', task: 'Neuer Bestwert: Latzug',
      hint: 'Zu schlagen: geschätztes Maximum 76,7 kg.', instant: true, progress: { done: false, have: 74.7, need: 76.7, text: 'noch nicht übertroffen', days: null, missing: 'der Bestwert', seen: '55,0 kg × 11' } }),
    heid: { pose: 'zeigt', text: 'Der Stein verlangt einen neuen Bestwert am Latzug. Zieh, was du nie gezogen hast, und die Runen glühen.', pending: false, trial_id: 10 },
  }) },
  retry: { label: 'Nachprüfung wartet', state: base({
    trial: trial({ id: 11, attempt: 2, pending_start: true, starts_on: day(2), starts_weekday: weekday(day(2)), due_on: day(9), due_weekday: weekday(day(9)), days_left: 9, progress: {} }),
    last_trial: trial({ id: 7, status: 'verfehlt', decided_on: day(-1) }),
    heid: { pose: 'liest', text: `Ruh dich aus. Bald ritze ich die Nachprüfung in den Stein. Ab ${weekday(day(2))} steht sie dort.`, pending: false, trial_id: null },
  }) },
  ceremony: { label: 'Aufstieg', state: base({
    stage: STAGE(4, 'Bonde I', 2290, 2119, 3449, 'Bonde II'),
    ceremony: { from: 3, to: 4, name: 'Bonde I', title: 'Bonde', new_title: true, from_image: 'schmiede-03', to_image: 'schmiede-04', task: '7 Tage in Folge das Proteinziel' },
    heid: { pose: 'jubelt', text: 'Der Stein hat sich geneigt. Deine Schmiede wächst, und mit ihr dein Name.', pending: false, trial_id: null },
  }) },
  gyms: { label: 'Gyms', state: base({ stage: STAGE(7, 'Drengr I', 9900, 9733, 13660, 'Drengr II'), week_xp: 590, city: makeCity(7, [IRON, FORMS, SHELL]) }) },
  late: { label: 'König I', state: base({ stage: STAGE(16, 'König I', 76800, 76220, 87102, 'König II'), week_xp: 811, city: makeCity(16, [IRON, FORMS, SHELL, BUILDING]) }) },
  divine: { label: 'Ase III', state: base({ stage: STAGE(24, 'Ase III', 190200, 187229, null, null), week_xp: 640, city: makeCity(24, [IRON, FORMS, SHELL, BUILDING]),
    heid: { pose: 'verneigt', text: 'Du hast die Schmiede der Götter errichtet. Ich verneige mich, Schmied.', pending: false, trial_id: null } }) },
};
