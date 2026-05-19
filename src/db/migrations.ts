import * as SQLite from 'expo-sqlite';

const G = globalThis as typeof globalThis & { __ankiDb?: SQLite.SQLiteDatabase };
let _db: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return _db;
  // HMR: same JS context, reuse existing handle.
  if (G.__ankiDb) { _db = G.__ankiDb; return _db; }

  // OPFS createSyncAccessHandle is exclusive. On hard reload the previous
  // handle lingers ~200–500 ms before the browser releases it. Retry.
  let lastErr: unknown;
  for (let i = 0; i < 10; i++) {
    try {
      _db = await SQLite.openDatabaseAsync('ankiappology.db');
      await migrate(_db);
      G.__ankiDb = _db;
      return _db;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    }
  }
  throw lastErr;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL;').catch(() => {
    // WAL not supported on web (OPFS)
  });
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS decks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
    );

    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'new',
      due INTEGER NOT NULL DEFAULT 0,
      stability REAL NOT NULL DEFAULT 0,
      difficulty REAL NOT NULL DEFAULT 0,
      elapsed_days INTEGER NOT NULL DEFAULT 0,
      scheduled_days INTEGER NOT NULL DEFAULT 0,
      reps INTEGER NOT NULL DEFAULT 0,
      lapses INTEGER NOT NULL DEFAULT 0,
      last_review INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_cards_deck_id ON cards(deck_id);
    CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(due);
  `);
}
