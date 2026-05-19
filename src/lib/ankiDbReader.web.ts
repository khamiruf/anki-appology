// Web: uses sql.js (pure-WASM SQLite, no OPFS) to avoid the single-SyncAccessHandle
// limitation in expo-sqlite's web implementation.
// Requires: npm install sql.js
// Metro serves the .wasm file as an asset (wasm is in assetExts in metro.config.js).

export interface AnkiDbReader {
  getAllAsync<T>(sql: string): Promise<T[]>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
  closeAsync(): Promise<void>;
}

export async function openAnkiDb(
  bytes: Uint8Array
): Promise<{ db: AnkiDbReader; cleanup: () => Promise<void> }> {
  // Dynamic import so sql.js is never bundled on native
  const initSqlJs = (await import('sql.js')).default;
  // Metro resolves this .wasm asset to a served URL
  // @ts-ignore — wasm treated as asset module
  const wasmUrl: string = require('sql.js/dist/sql-wasm.wasm');
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const sqlDb = new SQL.Database(bytes);

  const db: AnkiDbReader = {
    async getAllAsync<T>(sql: string): Promise<T[]> {
      const result = sqlDb.exec(sql);
      if (!result[0]) return [];
      const { columns, values } = result[0];
      return values.map((row) =>
        Object.fromEntries(columns.map((col, i) => [col, row[i]])) as unknown as T
      );
    },

    async getFirstAsync<T>(sql: string): Promise<T | null> {
      const result = sqlDb.exec(sql);
      if (!result[0]?.values[0]) return null;
      const { columns, values } = result[0];
      return Object.fromEntries(
        columns.map((col, i) => [col, values[0][i]])
      ) as unknown as T;
    },

    async closeAsync(): Promise<void> {
      sqlDb.close();
    },
  };

  return { db, cleanup: async () => {} };
}
