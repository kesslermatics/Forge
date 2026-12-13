import { useState } from 'react';
import StoryPlayer from '../components/recap/StoryPlayer';
import RankUpSlide from '../components/sessionStory/RankUpSlide';
import RankStrip from '../components/ranks/RankStrip';
import RanksSheet from '../components/ranks/RanksSheet';
import Emblem from '../components/ranks/Emblem';
import type { ForgeSessionSet, RankEvent, RankExercise, RankOverview, RankThreshold } from '../api/api';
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

const ranked = (name: string, division: number, percent: number, weight: number, reps: number): RankExercise => ({
  ...row, exercise_id: name, name, rank: { ...step(division), percent, live_division: division, falling: false, below_since: null }, best: { weight, reps, date: '2026-12-10', e1rm: 0 },
});
const OVERVIEW: RankOverview = {
  enabled: true, sex: 'm', bodyweight: 63.3, source: '', comparison: 'Nutzer von Strength Level, die ihre Werte selbst eintragen: eher Trainierende als die Gesamtbevölkerung.',
  overall: { ...step(13), percent: 52.4, count: 8 }, mapping_pending: false,
  exercises: [ranked('Schrägbank-Curl (KH)', 14, 63.9, 16, 8), ranked('Langhantel-Rudern', 13, 60.0, 62.5, 8), ranked('Shrugs', 13, 59.4, 90, 6),
    ranked('Schrägbankdrücken', 13, 55.7, 60, 5), ranked('Bizeps-Curl (KH)', 12, 53.9, 16, 7), ranked('Trizepsdrücken', 12, 54.4, 40, 6),
    ranked('Rumänisches Kreuzheben', 4, 29.7, 65, 6), ranked('EZ-Curl', 3, 23.1, 22.5, 8),
    { ...row, exercise_id: 'z', name: 'Cable Crunch', rank: null, reason: 'Für diese Übung gibt es keine Normtabelle.', reference: 'x' }],
};

export default function RanksPreview() {
  const [view, setView] = useState(() => new URLSearchParams(window.location.search).get('view') ?? 'strip');
  const [heavy, setHeavy] = useState(false);
  if (view === 'home') return <div style={{ background: '#100d0a', minHeight: '100dvh', padding: 20 }}>
    <header className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1"><p className="text-[13px]" style={{ color: 'rgba(242,236,226,0.55)' }}>Guten Abend,</p><h1 className="forge-display mt-1 truncate text-[38px]" style={{ color: '#f2ece0' }}>Robert</h1></div>
      <button type="button" className="tap flex shrink-0 flex-col items-center" onClick={() => setView('sheet')}><Emblem tier="platin" step={2} size={46} /><span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: '#bfe0f2' }}>Platin II</span></button>
      <span className="flex h-11 w-24 items-center justify-center rounded-full text-[11px]" style={{ color: 'rgba(242,236,226,0.5)', border: '1px dashed rgba(255,154,60,0.3)' }}>Streak</span>
    </header>
  </div>;
  if (view === 'sheet') return <RanksSheet data={OVERVIEW} onClose={() => setView('home')} />;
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
