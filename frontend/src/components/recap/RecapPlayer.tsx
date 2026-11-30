import { useMemo } from 'react';
import type { MonthlyRecap, RecapProposal, WeeklyRecap } from './types';
import StoryPlayer from './StoryPlayer';
import type { StorySlide } from './StoryPlayer';
import { CoachInsightSlide, CoverSlide, ProposalsSlide } from './StorySlides';
import { MusclesSlide, RecordsSlide, TrainingSlide } from './TrainingSlides';
import { EnergySlide, NutritionSlide, WeightSlide } from './BodySlides';
import { FoodSlide } from './FoodSlide';
import {
  MetabolismSlide, MonthBodySlide, MonthCoverSlide, MonthNumbersSlide, PatternsSlide, PhotosSlide, RetentionSlide, ReviewSlide, StrengthSlide,
} from './MonthSlides';

type Slide = StorySlide;
type Decision = 'accepted' | 'kept';

/** Reading time: a base plus about 45 ms per character, so long insights stay up longer. */
function coachSlides(coach: { title: string; body: string }[]): Slide[] {
  return coach.map((insight, index) => ({
    id: `coach-${index}`, label: 'Was mir aufgefallen ist', theme: 'ember' as const,
    duration: Math.min(16000, 3500 + (insight.title.length + insight.body.length) * 45),
    node: <CoachInsightSlide insight={insight} index={index} total={coach.length} />,
  }));
}

function buildWeekSlides(recap: WeeklyRecap, onDone: () => void, decisions: Record<string, Decision>, onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void): Slide[] {
  const slides: (Slide | false)[] = [
    { id: 'cover', label: 'Deine Woche', theme: 'iron', duration: 8000, node: <CoverSlide recap={recap} /> },
    { id: 'training', label: 'Training', theme: 'cherry', duration: 7500, node: <TrainingSlide recap={recap} /> },
    recap.records.length > 0 && { id: 'records', label: 'Bestwerte', theme: 'yellow', duration: 5000 + recap.records.length * 900, node: <RecordsSlide recap={recap} /> },
    recap.muscles.length > 0 && { id: 'muscles', label: 'Muskel-Balance', theme: 'steel', duration: 8000, node: <MusclesSlide recap={recap} /> },
    { id: 'nutrition', label: 'Ernährung', theme: 'sand', duration: 8500, node: <NutritionSlide recap={recap} /> },
    recap.food != null && recap.food.top_foods.length > 0 && { id: 'food', label: 'Wochenbon', theme: 'oak', duration: 9500, node: <FoodSlide recap={recap} /> },
    recap.weight.points.length > 1 && { id: 'weight', label: 'Gewicht', theme: 'slate', duration: 8000, node: <WeightSlide recap={recap} /> },
    { id: 'energy', label: 'Energiebilanz', theme: 'white', duration: 9500, node: <EnergySlide recap={recap} /> },
    ...coachSlides(recap.coach),
    { id: 'proposals', label: 'Für nächste Woche', theme: 'ember', duration: null, node: <ProposalsSlide recap={recap} decisions={decisions} onDone={onDone} onDecision={onDecision} /> },
  ];
  return slides.filter((slide): slide is Slide => Boolean(slide));
}

function buildMonthSlides(recap: MonthlyRecap, onDone: () => void, decisions: Record<string, Decision>, onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void): Slide[] {
  const slides: (Slide | false)[] = [
    { id: 'cover', label: recap.month.name, theme: 'iron', duration: 9000, node: <MonthCoverSlide recap={recap} /> },
    { id: 'numbers', label: 'Der Monat in Zahlen', theme: 'cherry', duration: 8000, node: <MonthNumbersSlide recap={recap} /> },
    recap.strength.length > 0 && { id: 'strength', label: 'Kraftkurven', theme: 'yellow', duration: 5500 + recap.strength.length * 900, node: <StrengthSlide recap={recap} /> },
    recap.muscles.length > 0 && { id: 'muscles', label: 'Muskelvolumen', theme: 'steel', duration: 8000, node: <MusclesSlide recap={recap} title="Ø Sätze pro Woche" /> },
    recap.body.points.length > 1 && { id: 'body', label: 'Gewicht', theme: 'slate', duration: 8000, node: <MonthBodySlide recap={recap} /> },
    recap.body.photos != null && { id: 'photos', label: 'Vorher, nachher', theme: 'slate', duration: 7500, node: <PhotosSlide recap={recap} /> },
    recap.retention.verdict !== 'unclear' && { id: 'retention', label: 'Muskeln gehalten?', theme: 'oak', duration: 7000, node: <RetentionSlide recap={recap} /> },
    { id: 'metabolism', label: 'Verbrauch', theme: 'white', duration: 9000, node: <MetabolismSlide recap={recap} /> },
    { id: 'patterns', label: 'Muster', theme: 'sand', duration: 8500, node: <PatternsSlide recap={recap} /> },
    (recap.review.items.length > 0 || Boolean(recap.review.summary)) && { id: 'review', label: 'Bilanz der Vorschläge', theme: 'ember', duration: 7000, node: <ReviewSlide recap={recap} /> },
    ...coachSlides(recap.coach),
    { id: 'proposals', label: 'Für nächsten Monat', theme: 'ember', duration: null, node: <ProposalsSlide recap={recap} title="Für nächsten Monat" decisions={decisions} onDone={onDone} onDecision={onDecision} /> },
  ];
  return slides.filter((slide): slide is Slide => Boolean(slide));
}

export type PlayableRecap = { kind: 'week'; recap: WeeklyRecap } | { kind: 'month'; recap: MonthlyRecap };

const EMPTY_DECISIONS: Record<string, Decision> = {};

/** The weekly or monthly recap as a story; the last slide waits for the proposals. */
export default function RecapPlayer({ playable, onClose, onDecision, decisions = EMPTY_DECISIONS, startAt = 0 }: {
  playable: PlayableRecap;
  onClose: () => void;
  onDecision?: (proposal: RecapProposal, accepted: boolean) => Promise<void> | void;
  /** Decisions already stored for this recap's proposals. */
  decisions?: Record<string, Decision>;
  startAt?: number;
}) {
  const slides = useMemo(() => playable.kind === 'month'
    ? buildMonthSlides(playable.recap, onClose, decisions, onDecision)
    : buildWeekSlides(playable.recap, onClose, decisions, onDecision), [playable, onClose, decisions, onDecision]);
  const title = playable.kind === 'month' ? `Monatsrückblick ${playable.recap.month.name}` : `Wochenrückblick, Woche ${playable.recap.week.number}`;
  return <StoryPlayer slides={slides} title={title} onClose={onClose} startAt={startAt} />;
}
