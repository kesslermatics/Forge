import { useState } from 'react';
import StoryPlayer from '../components/recap/StoryPlayer';
import RankUpSlide from '../components/sessionStory/RankUpSlide';
import RankStrip from '../components/ranks/RankStrip';
import type { ForgeSessionSet, RankEvent, RankExercise, RankThreshold } from '../api/api';
import { TIERS } from '../components/ranks/rankMath';
import '../components/recap/recap.css';

/** /preview/raenge: the rank strip in training and the story page with the explosion, with invented data. */
const NAMES = TIERS.map(([key]) => key);
const LABELS = ['Eisen', 'Bronze', 'Silber', 'Gold', 'Platin', 'Diamant', 'Meister'];
const step = (division: number) => division >= 21
  ? { division: 21, tier: 'legende', tier_name: 'Legende', step: 0, label: 'Legende' }
  : { division, tier: NAMES[Math.floor(division / 3)], tier_name: LABELS[Math.floor(division / 3)], step: division % 3 + 1, label: `${LABELS[Math.floor(division / 3)]} ${['I', 'II', 'III'][division % 3]}` };
// Rumänisches Kreuzheben, 63 kg: limits from about 37 kg (Eisen I) to 224 kg (Legende), log-spaced like the real table.
const thresholds: RankThreshold[] = Array.from({ length: 22 }, (_, i) => ({ ...step(i), value: Math.round(36.75 * (128 / 21) ** (i / 21) * 10) / 10 }));
const row: RankExercise = {
  exercise_id: 'x', name: 'Rumänisches Kreuzheben', equipment: 'barbell', reference: 'romanian-deadlift', reference_name: 'Rumänisches Kreuzheben',
  approximate: false, kind: 'free', unit: 'total', reading: null, reason: null, suspect: null, scale: { factor: 1, offset: 0 }, thresholds,
  rank: { ...step(10), percent: 42, live_division: 10, falling: false, below_since: null },
  best: { weight: 70, reps: 8, date: '2026-12-10', e1rm: 88.7 },
  next: { ...step(11), table_value: 92.4, reps_at_weight: { weight: 70, reps: 10 }, weight_at_reps: { 5: 80.5, 8: 73, 10: 69.5 } },
};
const set = (weight: number, reps: number, completed: boolean): ForgeSessionSet => ({ id: `${weight}-${reps}`, position: 0, set_type: 'working', actual_weight_kg: weight, actual_reps: reps, completed } as ForgeSessionSet);
const EVENTS: RankEvent[] = [
  { exercise_id: 'a', name: 'Schrägbankdrücken', from: step(14), to: step(15), percent: 51.2, first: false },
  { exercise_id: 'b', name: 'Langhantel-Rudern', from: step(13), to: step(14), percent: 61.0, first: false },
  { exercise_id: 'c', name: 'Shrugs', from: step(13), to: step(14), percent: 60.3, first: false },
];

export default function RanksPreview() {
  const [view, setView] = useState(() => new URLSearchParams(window.location.search).get('view') ?? 'strip');
  const [heavy, setHeavy] = useState(false);
  if (view === 'story') return <StoryPlayer title="Vorschau" onClose={() => setView('strip')} slides={[{ id: 'ranks', label: 'Neuer Rang', theme: 'night', duration: null, node: <RankUpSlide events={EVENTS} /> }]} />;
  return <div style={{ background: '#100d0a', minHeight: '100dvh', paddingTop: 24 }}>
    <RankStrip row={row} todaySets={[set(70, 8, true), set(75, heavy ? 10 : 6, heavy)]} live />
    <RankStrip row={{ ...row, name: 'Kurzhantel-Curl', rank: null, thresholds: undefined, suspect: 'Trägst du hier beide Hanteln zusammen ein? Dann stell es in der Übung auf „beide zusammen“.' }} todaySets={[]} live onReading={() => undefined} />
    <div className="flex gap-3 px-4 pt-4">
      <button type="button" className="tap rounded-xl px-3 py-2 text-[13px]" style={{ color: '#ff9a3c', border: '1px solid #ff9a3c55' }} onClick={() => setHeavy(true)}>Satz 75 × 10 abhaken</button>
      <button type="button" className="tap rounded-xl px-3 py-2 text-[13px]" style={{ color: '#ff9a3c', border: '1px solid #ff9a3c55' }} onClick={() => setView('story')}>Story zeigen</button>
    </div>
  </div>;
}
