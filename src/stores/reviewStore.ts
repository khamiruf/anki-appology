import { create } from 'zustand';
import { getDb } from '../db/migrations';
import { scheduleCard } from '../lib/fsrs';
import type { Card, Rating } from '../types';

interface ReviewStore {
  queue: Card[];
  currentIndex: number;
  sessionTotal: number;
  reviewed: number;
  loading: boolean;

  loadQueue: (deckId: string, limit?: number) => Promise<void>;
  rateCard: (rating: Rating) => Promise<void>;
  currentCard: () => Card | null;
  progress: () => number;
}

export const useReviewStore = create<ReviewStore>((set, get) => ({
  queue: [],
  currentIndex: 0,
  sessionTotal: 0,
  reviewed: 0,
  loading: false,

  currentCard: () => {
    const { queue, currentIndex } = get();
    return queue[currentIndex] ?? null;
  },

  progress: () => {
    const { reviewed, sessionTotal } = get();
    if (sessionTotal === 0) return 0;
    return reviewed / sessionTotal;
  },

  loadQueue: async (deckId, limit = 20) => {
    set({ loading: true });
    try {
      const db = await getDb();
      const now = Date.now();

      // New cards + due cards
      const newCards = await db.getAllAsync<Card>(
        `SELECT * FROM cards WHERE deck_id = ? AND state = 'new' ORDER BY rowid LIMIT ?`,
        [deckId, Math.ceil(limit / 2)]
      );
      const dueCards = await db.getAllAsync<Card>(
        `SELECT * FROM cards WHERE deck_id = ? AND state != 'new' AND due <= ? ORDER BY due LIMIT ?`,
        [deckId, now, Math.floor(limit / 2)]
      );

      const queue = shuffle([...newCards, ...dueCards]);
      set({ queue, currentIndex: 0, sessionTotal: queue.length, reviewed: 0 });
    } finally {
      set({ loading: false });
    }
  },

  rateCard: async (rating) => {
    const { queue, currentIndex } = get();
    const card = queue[currentIndex];
    if (!card) return;

    const updates = scheduleCard(card, rating);
    const db = await getDb();

    await db.runAsync(
      `UPDATE cards SET
        state = ?, due = ?, stability = ?, difficulty = ?,
        elapsed_days = ?, scheduled_days = ?, reps = ?, lapses = ?, last_review = ?
       WHERE id = ?`,
      [
        updates.state!, updates.due!, updates.stability!, updates.difficulty!,
        updates.elapsed_days!, updates.scheduled_days!, updates.reps!, updates.lapses!,
        updates.last_review!, card.id,
      ]
    );

    set((s) => ({
      currentIndex: s.currentIndex + 1,
      reviewed: s.reviewed + 1,
    }));
  },
}));

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
