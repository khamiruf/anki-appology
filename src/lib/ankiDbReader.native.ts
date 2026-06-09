import * as FileSystem from 'expo-file-system/legacy';
import * as SQLite from 'expo-sqlite';

export interface AnkiDbReader {
  getAllAsync<T>(sql: string): Promise<T[]>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
  closeAsync(): Promise<void>;
}

export async function openAnkiDb(
  bytes: Uint8Array
): Promise<{ db: AnkiDbReader; cleanup: () => Promise<void> }> {
  const name = `anki_import_${Date.now()}.db`;
  const writeUri = `${FileSystem.cacheDirectory}${name}`;

  await FileSystem.writeAsStringAsync(writeUri, uint8ArrayToBase64(bytes), {
    encoding: FileSystem.EncodingType.Base64,
  });

  // expo-sqlite joins (directory, databaseName) via createDatabasePath, which
  // strips any leading slash off databaseName. Passing an absolute path as the
  // name re-roots it under defaultDatabaseDirectory, so it opens an empty DB
  // elsewhere → "no such table: notes". Pass filename + directory separately.
  // FileSystem URIs are URL-encoded; the SQLite C lib needs a decoded path.
  const directory = decodeURIComponent(
    (FileSystem.cacheDirectory ?? '').replace(/^file:\/\//, '')
  );
  const db = await SQLite.openDatabaseAsync(name, undefined, directory);

  return {
    db: {
      getAllAsync: (sql) => db.getAllAsync(sql),
      getFirstAsync: (sql) => db.getFirstAsync(sql),
      closeAsync: () => db.closeAsync(),
    },
    cleanup: async () => {
      await FileSystem.deleteAsync(writeUri, { idempotent: true });
    },
  };
}

// Chunked base64 — per-byte string concat is O(n²) on Hermes and chokes on
// large decks (50k+ notes = tens of MB). Encode in 32 KB slices instead.
function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(binary);
}
