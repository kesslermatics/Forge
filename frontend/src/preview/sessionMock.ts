import type { SessionStory } from '../components/sessionStory/types';
import type { StoryCover } from '../components/sessionStory/SessionStorySlides';

/** Invented workout for /preview/session; no real data. */
export const MOCK_STORY: SessionStory = {
  session: { id: 'preview', name: 'Push A', date: '2026-11-30', duration_min: 71, cardio_minutes: 15, exercises: 5, sets: 17, reps: 148 },
  week: { start: '2026-11-30', session_number: 1 },
  volume_kg: 8460,
  previous: { date: '2026-11-23', volume_kg: 8015, duration_min: 68 },
  heaviest: { exercise: 'Bankdrücken', weight_kg: 82.5, reps: 6 },
  records: [
    { exercise: 'Bankdrücken', weight_kg: 82.5, reps: 6, e1rm_kg: 99, previous_e1rm_kg: 96.3 },
    { exercise: 'Schulterdrücken an der Maschine', weight_kg: 50, reps: 10, e1rm_kg: 66.7, previous_e1rm_kg: 65.3 },
  ],
  exercises: [
    { name: 'Bankdrücken', sets: [{ weight_kg: 82.5, reps: 6 }, { weight_kg: 80, reps: 7 }, { weight_kg: 80, reps: 6 }], best: { weight_kg: 82.5, reps: 6, e1rm_kg: 99 }, last: { weight_kg: 80, reps: 6, e1rm_kg: 96, date: '2026-11-23' }, verdict: 'up', change_pct: 3.1 },
    { name: 'Schrägbankdrücken mit Kurzhanteln', sets: [{ weight_kg: 28, reps: 10 }, { weight_kg: 28, reps: 9 }, { weight_kg: 28, reps: 8 }], best: { weight_kg: 28, reps: 10, e1rm_kg: 37.3 }, last: { weight_kg: 28, reps: 10, e1rm_kg: 37.3, date: '2026-11-23' }, verdict: 'same', change_pct: 0 },
    { name: 'Schulterdrücken an der Maschine', sets: [{ weight_kg: 50, reps: 10 }, { weight_kg: 50, reps: 9 }, { weight_kg: 45, reps: 11 }], best: { weight_kg: 50, reps: 10, e1rm_kg: 66.7 }, last: { weight_kg: 50, reps: 9, e1rm_kg: 65, date: '2026-11-23' }, verdict: 'up', change_pct: 2.6 },
    { name: 'Seitheben am Kabel', sets: [{ weight_kg: 7.5, reps: 14 }, { weight_kg: 7.5, reps: 12 }, { weight_kg: 7.5, reps: 11 }, { weight_kg: 5, reps: 15 }], best: { weight_kg: 7.5, reps: 14, e1rm_kg: 11 }, last: { weight_kg: 7.5, reps: 15, e1rm_kg: 11.3, date: '2026-11-23' }, verdict: 'down', change_pct: -2.2 },
    { name: 'Dips', sets: [{ weight_kg: null, reps: 14 }, { weight_kg: null, reps: 12 }, { weight_kg: null, reps: 10 }, { weight_kg: null, reps: 9 }], best: { weight_kg: null, reps: 14, e1rm_kg: null }, last: null, verdict: 'new', change_pct: null },
  ],
  muscles: [
    { muscle: 'Brust', today: 6, week: 6, mev: 8, mav_low: 12, mav_high: 20 },
    { muscle: 'Schultern', today: 7, week: 13, mev: 8, mav_low: 16, mav_high: 22 },
    { muscle: 'Trizeps', today: 7, week: 11, mev: 6, mav_low: 10, mav_high: 14 },
  ],
  comparison: { count: 17, singular: 'Klavier', plural: 'Klaviere', unit_kg: 500 },
  headline: 'Bankdrücken bricht die 99',
  coach: 'Zwei Rekorde trotz 15 Minuten Cardio vorher. Beim Seitheben ging es leicht runter: nächstes Mal 7,5 kg halten und auf 15 Wiederholungen gehen.',
};

export const MOCK_COVER: StoryCover = {
  name: 'Push A', volume: 8460, minutes: 71, sets: 17, reps: 148, records: null, headline: '',
};

export const MOCK_INTRO = {
  name: 'Push A',
  headline: 'Heute holst du dir die 82,5 auf der Bank.',
  focus: 'Letzte Woche gingen 80 kg sauber für 6. Erster Arbeitssatz mit 82,5 kg, danach zurück auf 80 kg. Seitheben locker halten, die Schulter hatte zuletzt gezwickt.',
  exercises: ['Bankdrücken', 'Schrägbankdrücken mit Kurzhanteln', 'Schulterdrücken an der Maschine', 'Seitheben am Kabel', 'Dips'],
};
