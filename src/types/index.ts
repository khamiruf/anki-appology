export type CardState = 'new' | 'learning' | 'review' | 'relearning';

export interface Deck {
  id: string;
  name: string;
  description?: string;
  cardCount: number;
  newCount: number;
  dueCount: number;
  createdAt: number;
}

export interface Card {
  id: string;
  deckId: string;
  front: string;
  back: string;
  // FSRS fields
  state: CardState;
  due: number;        // Unix ms
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review: number;
}

export type Rating = 'again' | 'hard' | 'good' | 'easy';
