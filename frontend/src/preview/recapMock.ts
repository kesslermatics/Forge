import type { MonthlyRecap, RecapMuscle, RecapWeightPoint, WeeklyRecap } from '../components/recap/types';

/** Invented sample weeks for the recap preview; no real account data. */

/** Weekly hard-set landmarks as in the backend (MEV, MAV low, MAV high), German labels. */
const LANDMARKS: Record<string, [number, number, number]> = {
  Brust: [8, 12, 20], Rücken: [8, 14, 22], Latissimus: [8, 14, 22], Schultern: [8, 16, 22],
  Bizeps: [8, 14, 20], Trizeps: [6, 10, 14], Quadrizeps: [8, 12, 18], Beinbeuger: [6, 10, 16],
  Gesäß: [0, 4, 12], Waden: [8, 12, 16], Bauch: [0, 16, 20], Trapez: [0, 12, 20],
};

const muscles = (sets: Record<string, number>): RecapMuscle[] =>
  Object.entries(LANDMARKS).map(([muscle, [mev, mavLow, mavHigh]]) => ({ muscle, sets: sets[muscle] ?? 0, mev, mav_low: mavLow, mav_high: mavHigh }));

function weightSeries(end: string, days: number, startKg: number, ratePerWeek: number, skipEvery = 0, seed = 7): RecapWeightPoint[] {
  let state = seed;
  const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
  let water = 0;
  const last = new Date(`${end}T12:00:00`);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(last);
    date.setDate(last.getDate() - (days - 1 - index));
    const trend = startKg + (ratePerWeek / 7) * index;
    water = 0.55 * water + (random() - 0.5) * 0.7;
    const skipped = skipEvery > 0 && index % skipEvery !== 0;
    return {
      date: date.toISOString().slice(0, 10),
      kg: skipped ? null : Math.round((trend + water) * 10) / 10,
      trend_kg: Math.round(trend * 100) / 100,
    };
  });
}

const week = { number: 48, start: '2026-11-23', end: '2026-11-29' };
const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];

export const RECAP_SCENARIOS: { id: string; name: string; recap: WeeklyRecap }[] = [
  {
    id: 'on-track',
    name: 'Diät läuft',
    recap: {
      week,
      phase: 'cut',
      headline: 'Die Woche, in der die Bank fiel.',
      hooks: [
        { value: '49', label: 'Eisbären gestemmt' },
        { value: '+2,8 kg', label: 'mehr Maximalkraft im Bankdrücken' },
        { value: '9×', label: 'Skyr. Du weißt, was du willst.' },
      ],
      training: {
        days: days.map((date, index) => ({ date, session: ['Push', null, 'Pull', null, 'Beine', 'Push', null][index] })),
        planned: 4,
        volume_kg: 21840,
        previous_volume_kg: 20310,
        minutes: 262,
        comparison: { count: 49, singular: 'Eisbär', plural: 'Eisbären', unit_kg: 450 },
      },
      records: [
        { exercise: 'Bankdrücken', weight_kg: 77.5, reps: 6, e1rm_kg: 93, previous_e1rm_kg: 90.2 },
        { exercise: 'Rudern am Kabel', weight_kg: 64, reps: 10, e1rm_kg: 85.3, previous_e1rm_kg: 83.2 },
      ],
      muscles: muscles({ Brust: 14, Rücken: 12, Latissimus: 10, Schultern: 11, Bizeps: 8, Trizeps: 9, Quadrizeps: 9, Beinbeuger: 5, Gesäß: 6, Bauch: 3, Trapez: 4 }),
      nutrition: {
        days: [1830, 1760, 1905, 1690, 1810, 2240, 1770],
        target_kcal: 1800,
        avg_kcal: 1858,
        protein_g: 146,
        protein_per_kg: 2.2,
      },
      food: {
        top_foods: [
          { name: 'Skyr', times: 9, kcal: 1080 }, { name: 'Haferflocken', times: 7, kcal: 2590 }, { name: 'Banane', times: 6, kcal: 630 },
          { name: 'Hähnchenbrust', times: 5, kcal: 1150 }, { name: 'Reis gekocht', times: 4, kcal: 1240 },
        ],
        biggest_meal: { meal: 'Abendessen', date: '2026-11-28', kcal: 1120 },
        protein_source: { name: 'Skyr', protein_g: 214 },
        latest_entry: { name: 'Erdnüsse', date: '2026-11-27', time: '23:41' },
        new_foods: 3,
        streak_days: 21,
        week_kcal: 13006,
      },
      weight: {
        points: weightSeries('2026-11-30', 56, 68.6, -0.34),
        rate_kg_per_week: -0.34,
        planned_rate_kg_per_week: -0.35,
        goal: { target_kg: 64, target_date: '2027-03-01' },
        projection: { earliest: '2027-02-14', latest: '2027-03-12' },
      },
      energy: {
        intake_kcal: 1858,
        expenditure_kcal: 2236,
        uncertainty_kcal: 96,
        confidence: 'high',
        expected_rate_kg_per_week: -0.34,
        actual_rate_kg_per_week: -0.34,
        missing: null,
      },
      coach: [
        { title: 'Das Defizit kommt genau so an, wie es soll', body: 'Seit acht Wochen verlierst du gut ein Drittel Kilo pro Woche, und deine Kraft steigt trotzdem. Bankdrücken liegt drei Kilo über dem Stand vom Oktober.' },
        { title: 'Der Samstag kostet dich einen Tag', body: 'Mit 2.240 kcal lag der Samstag deutlich über dem Rest der Woche. Das ist bei dir das dritte Wochenende in Folge, eingepreist ist es im Tempo aber schon.' },
      ],
      proposals: [],
      focus: ['Waden kamen diese Woche gar nicht vor: drei Sätze Wadenheben am Beintag reichen für den Anfang.', 'Beinbeuger: ein Satz mehr, du liegst knapp unter dem Minimum.', 'Weiter jeden Morgen wiegen, die Schätzung ist gerade sehr sicher.'],
    },
  },
  {
    id: 'plateau',
    name: 'Plateau trotz Defizit',
    recap: {
      week,
      phase: 'cut',
      headline: 'Die Waage steht, obwohl du sauber isst.',
      hooks: [
        { value: '6 von 6', label: 'getrackten Tagen im Kalorienziel' },
        { value: '±0', label: 'auf der Waage, seit drei Wochen' },
        { value: '7×', label: 'Haferflocken zum Frühstück' },
      ],
      training: {
        days: days.map((date, index) => ({ date, session: ['Oberkörper', null, 'Unterkörper', null, 'Oberkörper', null, null][index] })),
        planned: 4,
        volume_kg: 15620,
        previous_volume_kg: 16980,
        minutes: 178,
        comparison: { count: 33, singular: 'Konzertflügel', plural: 'Konzertflügel', unit_kg: 480 },
      },
      records: [],
      muscles: muscles({ Brust: 10, Rücken: 6, Bizeps: 6, Latissimus: 7, Schultern: 8, Trizeps: 7, Quadrizeps: 8, Beinbeuger: 6, Gesäß: 6, Waden: 8, Trapez: 2 }),
      nutrition: {
        days: [1790, 1810, null, 1770, 1840, 1880, 1760],
        target_kcal: 1800,
        avg_kcal: 1808,
        protein_g: 132,
        protein_per_kg: 2.0,
      },
      food: {
        top_foods: [
          { name: 'Haferflocken', times: 7, kcal: 2590 }, { name: 'Magerquark', times: 6, kcal: 810 }, { name: 'Apfel', times: 6, kcal: 520 },
          { name: 'Putenbrust', times: 4, kcal: 760 }, { name: 'Vollkornbrot', times: 4, kcal: 980 },
        ],
        biggest_meal: { meal: 'Mittagessen', date: '2026-11-26', kcal: 940 },
        protein_source: { name: 'Magerquark', protein_g: 186 },
        latest_entry: { name: 'Proteinriegel', date: '2026-11-29', time: '22:15' },
        new_foods: 1,
        streak_days: 47,
        week_kcal: 10850,
      },
      weight: {
        points: weightSeries('2026-11-30', 56, 66.4, -0.04, 0, 11),
        rate_kg_per_week: -0.04,
        planned_rate_kg_per_week: -0.36,
        goal: { target_kg: 62, target_date: '2027-02-07' },
        projection: null,
      },
      energy: {
        intake_kcal: 1808,
        expenditure_kcal: 1851,
        uncertainty_kcal: 88,
        confidence: 'high',
        expected_rate_kg_per_week: -0.04,
        actual_rate_kg_per_week: -0.04,
        missing: null,
      },
      coach: [
        { title: 'Dein Verbrauch ist gesunken, nicht deine Disziplin', body: 'Du triffst dein Ziel an fast jedem Tag. Dein Verbrauch liegt aber nur noch bei etwa 1.850 kcal, vor sechs Wochen waren es rund 2.050. Mit dem leichteren Körper und weniger Schritten ist das normal.' },
        { title: 'Es ist kein Wasser-Ausreißer', body: 'Das Plateau hält seit drei Wochen, deine Tagesnotizen zeigen keine Restaurantbesuche oder Krankheit. Darum reicht Abwarten diesmal nicht.' },
      ],
      proposals: [
        { id: 'kcal', kind: 'kcal', label: 'Kalorienziel pro Tag', from: '1.800', to: '1.700', reason: 'Bei einem Verbrauch von etwa 1.850 kcal bringen 1.700 kcal wieder rund 0,15 kg pro Woche. Mehr auf einmal kürzen würde deine Kraft gefährden, darum nur 100 kcal.' },
        { id: 'date', kind: 'target_date', label: 'Zieldatum', from: '7. Feb.', to: '14. März', reason: 'Selbst mit 1.700 kcal schaffst du 62 kg bis Februar nur mit einem Tempo, das dich Muskeln kosten würde. Fünf Wochen mehr halten das Defizit moderat.' },
      ],
      focus: ['Rücken seit drei Wochen unter dem Minimum: Rudern als Satz-Puffer im Oberkörper-Tag.', 'Schritte im Blick behalten, sie sind im November um ein Viertel gefallen.'],
    },
  },
  {
    id: 'thin-data',
    name: 'Dünne Datenlage',
    recap: {
      week,
      phase: 'cut',
      headline: 'Ein guter Anfang, aber dein Coach sieht noch zu wenig.',
      hooks: [
        { value: '126', label: 'Waschmaschinen gestemmt' },
        { value: '+2,7 kg', label: 'mehr Maximalkraft in der Kniebeuge' },
        { value: '4 von 7', label: 'Tagen vollständig getrackt' },
      ],
      training: {
        days: days.map((date, index) => ({ date, session: ['Ganzkörper', null, null, 'Ganzkörper', null, null, null][index] })),
        planned: 3,
        volume_kg: 9480,
        previous_volume_kg: null,
        minutes: 104,
        comparison: { count: 126, singular: 'Waschmaschine', plural: 'Waschmaschinen', unit_kg: 75 },
      },
      records: [{ exercise: 'Kniebeuge', weight_kg: 70, reps: 8, e1rm_kg: 88.7, previous_e1rm_kg: 86 }],
      muscles: muscles({ Brust: 6, Rücken: 6, Latissimus: 4, Schultern: 4, Bizeps: 2, Trizeps: 3, Quadrizeps: 6, Beinbeuger: 4, Gesäß: 4 }),
      nutrition: {
        days: [1650, null, 1900, null, 1720, null, 2100],
        target_kcal: 1800,
        avg_kcal: 1843,
        protein_g: 118,
        protein_per_kg: 1.8,
      },
      food: {
        top_foods: [{ name: 'Müsli', times: 3, kcal: 1260 }, { name: 'Pizza Margherita', times: 2, kcal: 1700 }, { name: 'Banane', times: 2, kcal: 210 }],
        biggest_meal: { meal: 'Abendessen', date: '2026-11-29', kcal: 1340 },
        protein_source: { name: 'Hähnchen', protein_g: 92 },
        latest_entry: null,
        new_foods: 9,
        streak_days: 2,
        week_kcal: 7372,
      },
      weight: {
        points: weightSeries('2026-11-30', 28, 65.2, -0.2, 4, 3),
        rate_kg_per_week: -0.2,
        planned_rate_kg_per_week: -0.36,
        goal: { target_kg: 62, target_date: '2027-02-07' },
        projection: null,
      },
      energy: {
        intake_kcal: 1843,
        expenditure_kcal: null,
        uncertainty_kcal: null,
        confidence: null,
        expected_rate_kg_per_week: null,
        actual_rate_kg_per_week: -0.2,
        missing: 'Diese Woche gab es vier vollständig getrackte Tage und zwei Wiegungen. Für eine Schätzung braucht es mindestens die Hälfte der letzten vier Wochen.',
      },
      coach: [
        { title: 'Ohne Daten kein Urteil', body: 'Ob dein Ziel passt, lässt sich erst sagen, wenn du ein paar Wochen fast täglich trackst und dich morgens wiegst. Bis dahin ändere ich nichts.' },
      ],
      proposals: [],
      focus: ['Jeden Morgen nach dem Aufstehen wiegen.', 'Auch die Tage tracken, die nicht perfekt laufen. Gerade die zählen für die Bilanz.'],
    },
  },
];

const monthWeights = weightSeries('2026-11-30', 30, 67.6, -0.32, 0, 5);

/** An invented month for the monthly recap preview. */
export const MONTH_SCENARIO: { id: string; name: string; recap: MonthlyRecap } = {
  id: 'month',
  name: 'Monatsrückblick November',
  recap: {
    month: { year: 2026, month: 11, name: 'November', start: '2026-11-01', end: '2026-11-30' },
    phase: 'cut',
    headline: 'Der Monat, in dem die Kraft blieb und das Gewicht ging.',
    hooks: [
      { value: '+4,8 %', label: 'mehr Maximalkraft im Bankdrücken' },
      { value: '6', label: 'Pottwale gestemmt' },
      { value: '27 von 30', label: 'Tagen vollständig getrackt' },
    ],
    numbers: {
      sessions: 15, volume_kg: 88420, minutes: 1010, tracked_days: 27, days_in_month: 30, avg_kcal: 1846,
      previous: { sessions: 13, volume_kg: 79600, avg_kcal: 1990 },
      best_week: { start: '2026-11-16', sessions: 4, volume_kg: 24680 },
      comparison: { count: 6, singular: 'Pottwal', plural: 'Pottwale', unit_kg: 15000 },
    },
    strength: [
      { exercise: 'Bankdrücken', points: [80.1, 81.0, 80.6, 82.2, 82.9, 83.4, 84.0].map((v, i) => ({ date: `2026-11-${String(3 + i * 4).padStart(2, '0')}`, e1rm_kg: v })), start_kg: 80.1, end_kg: 84.0, change_pct: 4.8 },
      { exercise: 'Kniebeuge', points: [101, 102.5, 101.8, 103.6, 104.1, 104.9].map((v, i) => ({ date: `2026-11-${String(4 + i * 5).padStart(2, '0')}`, e1rm_kg: v })), start_kg: 101, end_kg: 104.9, change_pct: 3.9 },
      { exercise: 'Rudern am Kabel', points: [78.2, 78.0, 77.6, 78.4, 77.9].map((v, i) => ({ date: `2026-11-${String(5 + i * 6).padStart(2, '0')}`, e1rm_kg: v })), start_kg: 78.1, end_kg: 77.9, change_pct: -0.3 },
    ],
    muscles: muscles({ Brust: 13, Rücken: 11.5, Latissimus: 9, Schultern: 10, Bizeps: 7.5, Trizeps: 8, Quadrizeps: 10.5, Beinbeuger: 5.5, Gesäß: 6, Waden: 2, Bauch: 3, Trapez: 4 }),
    body: {
      points: monthWeights, change_kg: -1.3, rate_kg_per_week: -0.32,
      goal: { target_kg: 64, target_date: '2027-03-01' }, projection: { earliest: '2027-02-14', latest: '2027-03-12' }, photos: null,
    },
    retention: { weight_change_kg: -1.3, strength_change_pct: 2.8, verdict: 'kept' },
    metabolism: {
      weeks: [2310, 2290, 2280, 2265, 2250, 2245, 2236, 2230].map((value, index) => ({
        end: new Date(Date.UTC(2026, 9, 12 + index * 7)).toISOString().slice(0, 10), expenditure_kcal: value, intake_kcal: [1890, 1920, 1810, 1870, 1850, 1790, 1880, 1846][index],
      })),
      current_kcal: 2230, uncertainty_kcal: 98, confidence: 'high',
      adaptation: { change_kcal: -60, explained_by_weight_kcal: -29, unexplained_kcal: -31, possible: false }, missing: null,
    },
    patterns: {
      weekdays: [1790, 1760, 1810, 1770, 1980, 2140, 1960].map((value, index) => ({ day: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][index], avg_kcal: value })),
      target_kcal: 1800, weekend_gap_kcal: 238,
      insights: [{ label: 'Schlaf und Kraft', detail: 'Nach weniger als 6,5 Stunden Schlaf lag deine Trainingsleistung bei 96, nach mindestens 7,5 Stunden bei 103 (100 = dein Trend).' }],
    },
    review: {
      items: [{ week: 46, label: 'Kalorienziel pro Tag', from: '1.900', to: '1.800', decision: 'accepted' }, { week: 48, label: 'Zieldatum', from: '7. Feb.', to: '1. März', decision: 'kept' }],
      summary: 'Die 100 kcal weniger aus Woche 46 haben gewirkt: seitdem fällt dein Trend wieder mit gut 0,3 kg pro Woche. Das Zieldatum hast du behalten, das Tempo spricht eher für Anfang März.',
    },
    coach: [
      { title: 'Deine Kraft trägt die Diät', body: 'Bankdrücken und Kniebeuge sind trotz 1,3 kg weniger gestiegen. Das spricht dafür, dass du kaum Muskeln verlierst. Dein Protein von 2,1 g pro Kilo hilft dabei.' },
      { title: 'Freitag bis Sonntag', body: 'Am Wochenende isst du gut 240 kcal mehr am Tag. Das kostet dich etwa 0,1 kg pro Woche, ist aber im Tempo schon eingepreist.' },
    ],
    proposals: [
      { id: 'target_date', kind: 'target_date', label: 'Zieldatum', from: '7. Feb.', to: '28. Feb.', reason: 'Dein Tempo ist seit zwei Monaten stabil und zeigt auf Ende Februar bis Mitte März. Ein Zieldatum, das dazu passt, nimmt den Druck raus, ohne dass du langsamer wirst.' },
    ],
    no_change: null,
    focus: ['Waden: zwei Sätze Wadenheben an jedem Beintag, im November kamen sie kaum vor.', 'Schlaf vor schweren Einheiten: mindestens 7,5 Stunden.'],
  },
};
