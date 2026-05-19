/**
 * .apkg import
 *
 * Format: ZIP containing collection.anki21 or collection.anki2 (SQLite).
 *
 * Anki2 schema:
 *   notes — id, flds (\x1f-separated), tags
 *
 * Platform split:
 *   Native — ankiDbReader.native.ts uses expo-sqlite + temp file
 *   Web    — ankiDbReader.web.ts uses sql.js (avoids expo-sqlite's
 *            single-SyncAccessHandle limitation on web OPFS)
 */
import JSZip from 'jszip';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { openAnkiDb } from './ankiDbReader';
import { getDb } from '../db/migrations';
import { randomUUID } from '../utils/uuid';

export type ImportProgress = (done: number, total: number) => void;

// ─── Public API ──────────────────────────────────────────────────────────────

export async function importApkgFromUri(
  uri: string,
  deckNameOverride?: string,
  onProgress?: ImportProgress
): Promise<{ deckId: string; cardCount: number }> {
  let buffer: ArrayBuffer;
  if (Platform.OS === 'web') {
    // Document picker returns a blob: URI on web; fetch handles it natively
    const res = await fetch(uri);
    if (!res.ok) throw new Error(`Failed to read file: ${res.status}`);
    buffer = await res.arrayBuffer();
  } else {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    buffer = base64ToArrayBuffer(base64);
  }
  return _import(buffer, deckNameOverride, onProgress);
}

export async function importApkgFromUrl(
  url: string,
  deckNameOverride?: string,
  onProgress?: ImportProgress
): Promise<{ deckId: string; cardCount: number }> {
  if (Platform.OS === 'web') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    return _import(await res.arrayBuffer(), deckNameOverride, onProgress);
  }
  const tmpPath = `${FileSystem.cacheDirectory}dl_${Date.now()}.apkg`;
  const dl = await FileSystem.downloadAsync(url, tmpPath);
  if (dl.status !== 200) throw new Error(`Download failed: HTTP ${dl.status}`);
  try {
    return await importApkgFromUri(tmpPath, deckNameOverride, onProgress);
  } finally {
    await FileSystem.deleteAsync(tmpPath, { idempotent: true });
  }
}

// ─── Core import ─────────────────────────────────────────────────────────────

async function _import(
  apkgBytes: ArrayBuffer,
  deckNameOverride?: string,
  onProgress?: ImportProgress
): Promise<{ deckId: string; cardCount: number }> {
  const zip = await JSZip.loadAsync(apkgBytes);

  const dbFile = zip.file('collection.anki21') ?? zip.file('collection.anki2');
  if (!dbFile) throw new Error('Invalid .apkg: no collection.anki2(1) found');

  const dbBytes = await dbFile.async('uint8array');
  const { db: importDb, cleanup } = await openAnkiDb(dbBytes);
  const appDb = await getDb();

  try {
    const deckName = await resolveDeckName(importDb, deckNameOverride);
    const deckId = randomUUID();

    await appDb.runAsync('INSERT INTO decks (id, name) VALUES (?, ?)', [deckId, deckName]);

    const modelFieldMap = await buildModelFieldMap(importDb);

    let inserted = 0;
    try {
      const notes = await importDb.getAllAsync<AnkiNote>(
        'SELECT id, mid, flds, tags FROM notes'
      );

      const total = notes.length;
      const now = Date.now();
      const CHUNK = 200;

      for (let i = 0; i < notes.length; i += CHUNK) {
        const chunk = notes.slice(i, i + CHUNK);
        await appDb.withTransactionAsync(async () => {
          for (const note of chunk) {
            const mapping = modelFieldMap[String(note.mid)] ?? { frontIdxs: [0], backIdxs: [1] };
            const fields = note.flds.split('\x1f');
            const front = pickFirstNonEmpty(fields, mapping.frontIdxs);
            const back = pickFirstNonEmpty(fields, mapping.backIdxs);
            if (!front && !back) continue;

            await appDb.runAsync(
              `INSERT OR IGNORE INTO cards
                 (id, deck_id, front, back, state, due)
               VALUES (?, ?, ?, ?, 'new', ?)`,
              [randomUUID(), deckId, front || back, front ? back : '', now]
            );
            inserted++;
          }
        });
        onProgress?.(Math.min(i + CHUNK, total), total);
      }
    } catch (e) {
      await appDb.runAsync('DELETE FROM decks WHERE id = ?', [deckId]).catch(() => {});
      throw e;
    }

    return { deckId, cardCount: inserted };
  } finally {
    await importDb.closeAsync();
    await cleanup();
  }
}

// ─── Deck name resolution ─────────────────────────────────────────────────────

async function resolveDeckName(
  importDb: {
    getFirstAsync<T>(sql: string): Promise<T | null>;
    getAllAsync<T>(sql: string): Promise<T[]>;
  },
  override?: string
): Promise<string> {
  if (override) return override;

  // When the .apkg contains a nested deck tree (Anki separates levels with
  // "::"), we want the COMMON ROOT, not an arbitrary leaf like "1::Foo::7".
  const candidates: string[] = [];

  try {
    const rows = await importDb.getAllAsync<{ name: string }>(
      "SELECT name FROM decks WHERE id != 1"
    );
    for (const r of rows) if (r?.name) candidates.push(r.name);
  } catch {}

  try {
    const col = await importDb.getFirstAsync<{ decks: string }>(
      'SELECT decks FROM col LIMIT 1'
    );
    if (col?.decks) {
      const map: Record<string, { id: string; name: string }> = JSON.parse(col.decks);
      for (const d of Object.values(map)) {
        if (String(d.id) !== '1' && d.name) candidates.push(d.name);
      }
    }
  } catch {}

  if (candidates.length === 0) return 'Imported Deck';

  // Common path prefix across all decks. If every deck starts with
  // "Russian Sentences::…", we want "Russian Sentences".
  const split = candidates.map((n) => n.split('::'));
  const commonPrefix: string[] = [];
  outer: for (let i = 0; i < split[0].length; i++) {
    const seg = split[0][i];
    for (let j = 1; j < split.length; j++) {
      if (split[j][i] !== seg) break outer;
    }
    commonPrefix.push(seg);
  }
  if (commonPrefix.length > 0) return commonPrefix.join('::');

  // No common root — pick the shortest path (likeliest top-level deck).
  return candidates.reduce((a, b) =>
    a.split('::').length <= b.split('::').length ? a : b
  );
}

// ─── Model field mapping ──────────────────────────────────────────────────────

interface AnkiModelField { name: string }
interface AnkiModelTemplate { qfmt: string; afmt: string }
interface AnkiModel { flds: AnkiModelField[]; tmpls: AnkiModelTemplate[] }

async function buildModelFieldMap(
  importDb: { getFirstAsync<T>(sql: string): Promise<T | null> }
): Promise<Record<string, { frontIdxs: number[]; backIdxs: number[] }>> {
  const result: Record<string, { frontIdxs: number[]; backIdxs: number[] }> = {};
  try {
    const col = await importDb.getFirstAsync<{ models: string }>('SELECT models FROM col LIMIT 1');
    if (!col?.models) return result;
    const models: Record<string, AnkiModel> = JSON.parse(col.models);
    for (const [id, model] of Object.entries(models)) {
      const fieldNames = model.flds.map((f) => f.name);
      const tmpl = model.tmpls[0];
      if (!tmpl) continue;

      const frontIdxs: number[] = [];
      const backIdxs: number[] = [];
      const pushFront = (idx: number) => {
        if (idx !== -1 && !frontIdxs.includes(idx)) frontIdxs.push(idx);
      };
      const pushBack = (idx: number) => {
        if (idx !== -1 && !backIdxs.includes(idx)) backIdxs.push(idx);
      };
      const allMatching = (re: RegExp) =>
        fieldNames.map((n, i) => (re.test(n) ? i : -1)).filter((i) => i !== -1);

      // Named *front / *back (e.g. llamafront/llamaback, Front, Frente).
      pushFront(fieldNames.findIndex((n) => /^(front|frente)$/i.test(n)));
      pushFront(fieldNames.findIndex((n) => /front$/i.test(n)));
      pushBack(fieldNames.findIndex((n) => /^(back|verso)$/i.test(n)));
      pushBack(fieldNames.findIndex((n) => /back$/i.test(n)));

      // Lingo Llama: real content lives in sentence pairs (s1raw/s1trans …)
      // and infocontent. llamafront/llamaback are populated only for intro
      // and section-header notes, so fall back to these for the rest.
      for (const i of allMatching(/^s\d+raw$/i)) pushFront(i);
      for (const i of allMatching(/^s\d+trans$/i)) pushBack(i);
      pushBack(fieldNames.findIndex((n) => /^infocontent$/i.test(n)));

      // Template-derived
      pushFront(firstFieldIdx(tmpl.qfmt, fieldNames, -1));
      pushBack(firstFieldIdx(tmpl.afmt, fieldNames, frontIdxs[0] ?? -1));

      // Last-resort defaults so we never end up with an empty list
      pushFront(0);
      pushBack(fieldNames.length > 1 ? 1 : 0);

      result[id] = { frontIdxs, backIdxs };
    }
  } catch {}
  return result;
}

function firstFieldIdx(template: string, fieldNames: string[], skipIdx: number): number {
  for (const match of template.matchAll(/\{\{([^}#/^]+?)\}\}/g)) {
    const name = match[1].trim();
    if (name === 'FrontSide') continue;
    const idx = fieldNames.indexOf(name);
    if (idx === -1) continue;
    if (idx === skipIdx) continue;
    if (/audio|sound|sid$/i.test(name)) continue;
    return idx;
  }
  return -1;
}

function pickFirstNonEmpty(fields: string[], idxs: number[]): string {
  for (const i of idxs) {
    const v = stripHtml(fields[i] ?? '').trim();
    if (v) return v;
  }
  return '';
}

// ─── HTML stripping ───────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\[sound:[^\]]*\]/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

// ─── Encoding helpers ─────────────────────────────────────────────────────────

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface AnkiNote {
  id: number;
  mid: number;
  flds: string;
  tags: string;
}
