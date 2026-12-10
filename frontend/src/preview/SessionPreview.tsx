import { useCallback, useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import SessionIntro from '../components/forgeSession/SessionIntro';
import ForgeSessionLoader from '../components/ForgeSessionLoader';
import { applyCoachingEvent, initialCoachingProgress } from '../components/forgeSession/coachingProgress';
import type { CoachingProgress } from '../components/forgeSession/coachingProgress';
import type { ForgeCoachingStreamEvent } from '../api/api';
import { RecordStrike, SparkBurst } from '../components/forgeSession/ForgeFx';
import type { RecordHit } from '../components/forgeSession/ForgeFx';
import { BURST_HAPTICS, burstLevel, heatColor } from '../components/forgeSession/heat';
import { haptic } from '../components/forgeSession/shared';
import SessionStoryPlayer from '../components/sessionStory/SessionStoryPlayer';
import { MOCK_COVER, MOCK_INTRO, MOCK_STORY } from './sessionMock';

const SETS = 3;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A plausible preparation: the real step events with invented timing (about 11 s). */
const PREPARATION: [number, ForgeCoachingStreamEvent][] = [
  [300, { type: 'step', id: 'profiles', status: 'active' }],
  [900, { type: 'step', id: 'profiles', status: 'done', detail: '5 Übungen, 2 Geräteprofile' }],
  [1000, { type: 'step', id: 'nutrition', status: 'active' }],
  [1600, { type: 'step', id: 'nutrition', status: 'done', detail: 'Ø 1.720 kcal, 142 g Protein' }],
  [1700, { type: 'step', id: 'history', status: 'active' }],
  [2600, { type: 'step', id: 'history', status: 'done', detail: '14 Trainings ausgewertet' }],
  [2700, { type: 'step', id: 'ai', status: 'active' }],
  [2700, { type: 'ai', phase: 'thinking', attempt: 1 }],
  ...Array.from({ length: 10 }, (_, index): [number, ForgeCoachingStreamEvent] => [6200 + index * 400, {
    type: 'ai', phase: 'writing', attempt: 1, done_exercises: Math.floor((index + 1) / 2), total_exercises: 5, done_sets: Math.round(((index + 1) * 17) / 10), total_sets: 17,
  }]),
  [10300, { type: 'step', id: 'ai', status: 'done' }],
  [10400, { type: 'step', id: 'save', status: 'active' }],
  [11000, { type: 'step', id: 'save', status: 'done' }],
];

function LoaderDemo({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState<CoachingProgress>(() => initialCoachingProgress(Date.now()));
  useEffect(() => {
    const timers = PREPARATION.map(([at, event]) => setTimeout(() => setProgress((current) => applyCoachingEvent(current, event, Date.now())), at));
    timers.push(setTimeout(onDone, 11600));
    return () => timers.forEach(clearTimeout);
  }, [onDone]);
  return <ForgeSessionLoader preparing progress={progress} name={MOCK_INTRO.name} />;
}

/** /preview/session: the workout effects with an invented session, to tune intro, sparks, record stamp and story. */
export default function SessionPreview() {
  const [mode, setMode] = useState<'loader' | 'intro' | 'story' | 'story-offline' | null>(null);
  const [done, setDone] = useState<boolean[][]>(() => MOCK_INTRO.exercises.map(() => Array(SETS).fill(false)));
  const [burst, setBurst] = useState<{ key: string; level: number } | null>(null);
  const [record, setRecord] = useState<RecordHit | null>(null);
  const [recordNext, setRecordNext] = useState(false);

  // Like the server: the numbers come quickly without texts, the coach's texts about 2 s later.
  const loadStory = useCallback(() => wait(300).then(() => ({ ...MOCK_STORY, headline: '', coach: '', comparison: null, texts_pending: true })), []);
  const loadStoryTexts = useCallback(() => wait(2000).then(() => ({ headline: MOCK_STORY.headline, coach: MOCK_STORY.coach, comparison: MOCK_STORY.comparison })), []);
  const failStory = useCallback(() => wait(800).then(() => Promise.reject(new Error('offline'))), []);
  const close = useCallback(() => setMode(null), []);
  const toIntro = useCallback(() => setMode('intro'), []);

  const total = done.flat().length;
  const progress = done.flat().filter(Boolean).length / total;

  const check = (exercise: number, set: number) => {
    if (done[exercise][set]) return;
    const next = done.map((row, index) => (index === exercise ? row.map((value, position) => value || position === set) : row));
    setDone(next);
    haptic(12);
    const finished = next[exercise].every(Boolean);
    const level = Math.max(finished ? burstLevel(next.filter((row) => row.every(Boolean)).length, next.length) : 0, recordNext ? 3 : 0);
    const key = `${exercise}-${set}`;
    if (recordNext) {
      setRecord({ id: key, exercise: MOCK_INTRO.exercises[exercise], weight_kg: 82.5, reps: 6, e1rm_kg: 99, previous_e1rm_kg: 96.3 });
      setTimeout(() => setRecord((current) => (current?.id === key ? null : current)), 2700);
      setRecordNext(false);
    }
    if (level) {
      setBurst({ key, level });
      setTimeout(() => setBurst((current) => (current?.key === key ? null : current)), 2000);
      setTimeout(() => haptic(BURST_HAPTICS[level]), 60);
    }
  };

  if (mode === 'loader') return <LoaderDemo onDone={toIntro} />;
  if (mode === 'intro') return <SessionIntro {...MOCK_INTRO} onStart={close} />;
  if (mode === 'story' || mode === 'story-offline') {
    return <SessionStoryPlayer cover={MOCK_COVER} load={mode === 'story' ? loadStory : failStory} loadTexts={loadStoryTexts} onClose={close} />;
  }

  return <main className="min-h-dvh px-5 py-8" style={{ background: '#16130f', color: '#f2ece0' }}>
    <div className="mx-auto max-w-md">
      <h1 className="text-[26px] font-semibold tracking-tight">Training-Effekte</h1>
      <p className="mt-2 text-[14px] leading-relaxed" style={{ color: 'rgba(242,236,224,0.6)' }}>
        Erfundenes Training. Hake Sätze ab: jede fertige Übung sprüht Funken, mit jeder weiteren heftiger.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {([['loader', 'Laden + Intro'], ['intro', 'Intro'], ['story', 'Story'], ['story-offline', 'Story offline']] as const).map(([id, label]) => <button key={id} type="button"
          className="tap h-11 rounded-xl text-[13px] font-semibold" style={{ background: 'rgba(232,197,138,0.1)', border: '1px solid rgba(232,197,138,0.25)' }}
          onClick={() => setMode(id)}>{label}</button>)}
      </div>

      <div className="mt-6 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,247,235,0.07)' }}>
        <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: `linear-gradient(90deg, ${heatColor(0.2)}, ${heatColor(0.15 + progress * 0.85)})`, boxShadow: `0 0 ${4 + progress * 12}px ${heatColor(progress, 0.2 + progress * 0.45)}`, transition: 'width 0.5s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.5s' }} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={() => setRecordNext((value) => !value)} className="tap h-10 flex-1 rounded-xl text-[13px] font-semibold"
          style={recordNext ? { background: '#ffd38f', color: '#1d0f03' } : { border: '1px solid rgba(255,170,80,0.4)', color: '#ffd38f' }}>
          {recordNext ? 'Nächster Satz ist ein Rekord' : 'Nächsten Satz als Rekord'}
        </button>
        <button type="button" aria-label="Zurücksetzen" onClick={() => setDone(MOCK_INTRO.exercises.map(() => Array(SETS).fill(false)))} className="tap flex h-10 w-10 items-center justify-center rounded-xl" style={{ border: '1px solid rgba(232,197,138,0.2)' }}><RotateCcw size={16} /></button>
      </div>

      <ol className="mt-4 flex flex-col gap-3">
        {MOCK_INTRO.exercises.map((name, exercise) => {
          const heat = done[exercise].filter(Boolean).length / SETS;
          return <li key={name} className="rounded-2xl p-4" style={{
            background: 'rgba(255,247,235,0.03)',
            border: `1px solid ${heat > 0 ? heatColor(0.25 + heat * 0.6, 0.35 + heat * 0.35) : 'rgba(232,197,138,0.15)'}`,
            boxShadow: heat > 0 ? `0 0 ${Math.round(heat * (14 + progress * 26))}px -6px ${heatColor(0.3 + heat * 0.55, 0.45)}` : 'none',
            transition: 'border-color 0.6s, box-shadow 0.6s',
          }}>
            <p className="text-[15px] font-semibold">{name}</p>
            <div className="mt-3 flex gap-2">
              {done[exercise].map((checked, set) => <div key={set} className="relative">
                <button type="button" onClick={() => check(exercise, set)} aria-label={`Satz ${set + 1} abhaken`}
                  className="tap flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{ background: checked ? '#e8c58a' : 'rgba(255,247,235,0.06)', color: checked ? '#16130f' : 'rgba(242,236,226,0.52)', border: '1px solid rgba(255,247,235,0.1)' }}>
                  <Check size={20} strokeWidth={2.6} />
                </button>
                {burst?.key === `${exercise}-${set}` && <SparkBurst level={burst.level} />}
              </div>)}
            </div>
          </li>;
        })}
      </ol>
    </div>
    {record && <RecordStrike key={record.id} record={record} />}
  </main>;
}
