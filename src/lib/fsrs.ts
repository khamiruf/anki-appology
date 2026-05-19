import { createEmptyCard, fsrs, generatorParameters, Rating as FsrsRating, State as FsrsState } from 'ts-fsrs';
import type { Grade } from 'ts-fsrs';
import type { Card, Rating } from '../types';

const params = generatorParameters({ enable_fuzz: true });
const f = fsrs(params);

const RATING_MAP: Record<Rating, Grade> = {
  again: FsrsRating.Again,
  hard: FsrsRating.Hard,
  good: FsrsRating.Good,
  easy: FsrsRating.Easy,
};

const STATE_MAP: Record<number, Card['state']> = {
  [FsrsState.New]: 'new',
  [FsrsState.Learning]: 'learning',
  [FsrsState.Review]: 'review',
  [FsrsState.Relearning]: 'relearning',
};

export function scheduleCard(card: Card, rating: Rating): Partial<Card> {
  const stateNum =
    card.state === 'new' ? FsrsState.New
    : card.state === 'learning' ? FsrsState.Learning
    : card.state === 'review' ? FsrsState.Review
    : FsrsState.Relearning;

  const fsrsCard = {
    due: new Date(card.due || Date.now()),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: stateNum,
    last_review: card.last_review ? new Date(card.last_review) : new Date(),
  };

  const grade = RATING_MAP[rating];
  const schedulingCards = f.repeat(fsrsCard as any, new Date());
  const next = schedulingCards[grade].card;

  return {
    state: STATE_MAP[next.state as number] ?? 'learning',
    due: next.due.getTime(),
    stability: next.stability,
    difficulty: next.difficulty,
    elapsed_days: next.elapsed_days,
    scheduled_days: next.scheduled_days,
    reps: next.reps,
    lapses: next.lapses,
    last_review: Date.now(),
  };
}

export function newFsrsCard() {
  return createEmptyCard(new Date());
}
