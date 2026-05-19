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
  const tmpPath = `${FileSystem.cacheDirectory}anki_import_${Date.now()}.db`;

  await FileSystem.writeAsStringAsync(tmpPath, uint8ArrayToBase64(bytes), {
    encoding: FileSystem.EncodingType.Base64,
  });

  // FileSystem URIs contain URL-encoded chars; SQLite C lib needs decoded plain path
  const db = await SQLite.openDatabaseAsync(
    decodeURIComponent(tmpPath.replace(/^file:\/\//, ''))
  );

  return {
    db: {
      getAllAsync: (sql) => db.getAllAsync(sql),
      getFirstAsync: (sql) => db.getFirstAsync(sql),
      closeAsync: () => db.closeAsync(),
    },
    cleanup: async () => {
      await FileSystem.deleteAsync(tmpPath, { idempotent: true });
    },
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
