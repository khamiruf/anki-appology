import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { getDb } from '../db/migrations';
import { importApkgFromUri } from './apkg';

// Bundled seed decks. Part_2 is imported eagerly (small, fast).
// Part_3 is imported in background after app loads.
const SEED_DECKS = {
  eager: [
    require('../../seed/Russian_Sentences.apkg'),
  ],
  background: [
    require('../../seed/Russian_Sentences_Part_2.apkg'),
  ],
};

async function deckExists(name: string): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) as n FROM decks WHERE name = ?',
    [name]
  );
  return (row?.n ?? 0) > 0;
}

async function importAsset(module: number, deckName: string): Promise<void> {
  if (await deckExists(deckName)) return;
  const [asset] = await Asset.loadAsync(module);
  if (!asset.localUri) throw new Error(`Asset not available locally: ${deckName}`);
  await importApkgFromUri(asset.localUri, deckName);
}

/** Import Part_2 synchronously — call before showing first screen. */
export async function seedEager(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await importAsset(SEED_DECKS.eager[0], 'Russian Sentences');
  } catch (e) {
    // Non-fatal — app works without seed decks
    console.warn('[seed] eager import failed:', e);
  }
}

/** Import Part_3 in background — call after first screen renders. */
export function seedBackground(): void {
  if (Platform.OS === 'web') return;
  (async () => {
    // Small delay so the main thread is free to render
    await new Promise((r) => setTimeout(r, 2000));
    try {
      await importAsset(SEED_DECKS.background[0], 'Russian Sentences');
    } catch (e) {
      console.warn('[seed] background import failed:', e);
    }
  })();
}
