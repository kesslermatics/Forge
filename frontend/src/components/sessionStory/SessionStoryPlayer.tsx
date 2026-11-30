import { useEffect, useMemo, useRef, useState } from 'react';
import StoryPlayer from '../recap/StoryPlayer';
import type { StorySlide } from '../recap/StoryPlayer';
import { RecordsSlide } from '../recap/TrainingSlides';
import { ExercisesSlide, SessionCoverSlide, SessionFinishSlide, SessionVolumeSlide, WeekMusclesSlide } from './SessionStorySlides';
import type { StoryCover } from './SessionStorySlides';
import type { SessionStory } from './types';

const COVER_MS = 7000;

function buildSlides(cover: StoryCover, story: SessionStory | null, state: 'loading' | 'ready' | 'failed', onDone: () => void): StorySlide[] {
  // While the story loads the cover waits; it then plays its full time.
  const slides: (StorySlide | false)[] = [
    { id: 'cover', label: 'Training geschafft', theme: 'iron', duration: state === 'loading' ? null : COVER_MS, node: <SessionCoverSlide cover={cover} /> },
  ];
  if (story) {
    slides.push(
      { id: 'volume', label: 'Heute bewegt', theme: 'cherry', duration: 7000, node: <SessionVolumeSlide story={story} /> },
      story.records.length > 0 && { id: 'records', label: 'Neue Rekorde', theme: 'yellow', duration: 4500 + story.records.length * 900, node: <RecordsSlide recap={story} /> },
      story.exercises.some((exercise) => exercise.verdict !== 'none') && { id: 'exercises', label: 'Gegen letztes Mal', theme: 'steel', duration: 4500 + story.exercises.length * 700, node: <ExercisesSlide story={story} /> },
      story.muscles.length > 0 && { id: 'muscles', label: 'Diese Woche bisher', theme: 'slate', duration: 7500, node: <WeekMusclesSlide story={story} /> },
    );
  }
  if (state !== 'loading') {
    slides.push({ id: 'finish', label: 'Fertig', theme: 'ember', duration: null, node: <SessionFinishSlide coach={story?.coach ?? ''} name={cover.name} onDone={onDone} /> });
  }
  return slides.filter((slide): slide is StorySlide => Boolean(slide));
}

/**
 * The story after a workout. The cover is drawn from the session at once; the rest follows as soon as
 * the story is loaded. Without it (offline, server error) the cover leads straight to the closing slide.
 */
export default function SessionStoryPlayer({ cover, load, onClose }: {
  cover: StoryCover;
  load: () => Promise<SessionStory>;
  onClose: () => void;
}) {
  const [story, setStory] = useState<SessionStory | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const [arrivedAfter, setArrivedAfter] = useState(0);
  const openedAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    openedAt.current = performance.now();
    const arrived = () => setArrivedAfter((performance.now() - openedAt.current) / 1000);
    load().then((loaded) => { if (!cancelled) { arrived(); setStory(loaded); setState('ready'); } })
      .catch(() => { if (!cancelled) { arrived(); setState('failed'); } });
    return () => { cancelled = true; };
  }, [load]);

  // The cover keeps the numbers it struck first; only the records and the headline arrive with the story.
  const [shownCover] = useState(cover);
  const slides = useMemo(() => buildSlides(
    story ? { ...shownCover, reps: story.session.reps, records: story.records.length, headline: story.headline || shownCover.headline, arrivedAfter }
      : state === 'failed' ? { ...shownCover, records: 0, arrivedAfter } : shownCover,
    story, state, onClose,
  ), [shownCover, story, state, onClose, arrivedAfter]);

  return <StoryPlayer slides={slides} title={`Trainings-Story ${cover.name}`} onClose={onClose} />;
}
