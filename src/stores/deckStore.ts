import { create } from 'zustand';
import { getDb } from '../db/migrations';
import type { Deck } from '../types';

interface DeckStore {
  decks: Deck[];
  loading: boolean;
  loadDecks: () => Promise<void>;
  deleteDeck: (id: string) => Promise<void>;
  clearAllDecks: () => Promise<void>;
}

export const useDeckStore = create<DeckStore>((set) => ({
  decks: [],
  loading: false,

  loadDecks: async () => {
    set({ loading: true });
    try {
      const db = await getDb();
      const rows = await db.getAllAsync<{
        id: string;
        name: string;
        description: string;
        created_at: number;
        card_count: number;
        new_count: number;
        due_count: number;
      }>(`
        SELECT
          d.id, d.name, d.description, d.created_at,
          COUNT(c.id) AS card_count,
          SUM(CASE WHEN c.state = 'new' THEN 1 ELSE 0 END) AS new_count,
          SUM(CASE WHEN c.state != 'new' AND c.due <= ? THEN 1 ELSE 0 END) AS due_count
        FROM decks d
        LEFT JOIN cards c ON c.deck_id = d.id
        GROUP BY d.id
        ORDER BY d.created_at DESC
      `, [Date.now()]);

      set({
        decks: rows.map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          cardCount: r.card_count,
          newCount: r.new_count ?? 0,
          dueCount: r.due_count ?? 0,
          createdAt: r.created_at,
        })),
      });
    } finally {
      set({ loading: false });
    }
  },

  deleteDeck: async (id) => {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cards WHERE deck_id = ?', [id]);
      await db.runAsync('DELETE FROM decks WHERE id = ?', [id]);
    });
    set((s) => ({ decks: s.decks.filter((d) => d.id !== id) }));
  },

  clearAllDecks: async () => {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cards');
      await db.runAsync('DELETE FROM decks');
    });
    set({ decks: [] });
  },
}));
