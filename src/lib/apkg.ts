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
import { decompress as zstdDecompress } from 'fzstd';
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

  // Anki package formats, newest first:
  //   collection.anki21b — zstd-compressed SQLite (Anki ≥ 2.1.50)
  //   collection.anki21  — plain SQLite (Anki 2.1.x)
  //   collection.anki2   — legacy SQLite. In new exports this is only a near-
  //                        empty STUB for old Anki, so it MUST be last.
  const dbFile =
    zip.file('collection.anki21b') ??
    zip.file('collection.anki21') ??
    zip.file('collection.anki2');
  if (!dbFile) throw new Error('Invalid .apkg: no collection database found');

  let dbBytes = await dbFile.async('uint8array');

  // Detect zstd by magic (0x28 B5 2F FD) rather than filename, then inflate
  // to a raw SQLite image expo-sqlite / sql.js can open.
  if (
    dbBytes.length >= 4 &&
    dbBytes[0] === 0x28 && dbBytes[1] === 0xb5 &&
    dbBytes[2] === 0x2f && dbBytes[3] === 0xfd
  ) {
    dbBytes = zstdDecompress(dbBytes);
  }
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
            const mapping = modelFieldMap[String(note.mid)] ?? { frontIdxs: [0], backIdxs: [1], pronounceIdxs: [] };
            const fields = note.flds.split('\x1f');
            let front = pickFirstNonEmpty(fields, mapping.frontIdxs);
            const pron = pickFirstNonEmpty(fields, mapping.pronounceIdxs);
            if (pron && front) front = front + '\n' + pron;
            const back = pickAndJoinBack(fields, mapping.backIdxs);
            if (!front && !back) continue;
            if (back && /^\d+$/.test(back.trim())) continue;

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

interface FieldMap { frontIdxs: number[]; backIdxs: number[]; pronounceIdxs: number[] }

// Anki templates disagree across decks on which side is "front", so we ignore
// them and enforce ONE direction: the language being studied on the front,
// English on the back. Detection is by actual note CONTENT script (Cyrillic /
// CJK = foreign → front) with name hints for Latin-vs-Latin decks (German).

const CJK_SCRIPT = /[　-鿿豈-﫿\u{20000}-\u{2FA1F}]/u;
const CYRILLIC_SCRIPT = /[Ѐ-ԯ]/;
function scriptOf(text: string): 'latin' | 'cyrillic' | 'cjk' {
  if (CJK_SCRIPT.test(text)) return 'cjk';
  if (CYRILLIC_SCRIPT.test(text)) return 'cyrillic';
  return 'latin';
}

// Field-name heuristics: structural/non-text fields to ignore, pronunciation
// readings to pull aside, and which side a Latin field belongs to.
const FIELD_SKIP = /audio|sound|image|img|^id$|sid|version|sequence|source|metadata|iknow|button|original.?order|length|^tag$|note ?id|language ?code|disclaimer|attribution|^formen$|reference|questionlink|^cases$|conjugation|declension|frequency|verb_type|infotype|infolabel/i;
const FIELD_PRON = /pinyin|romaji|furigana|^reading$|zhuyin|^ipa$|音标/i;
const FIELD_EN = /english|\(english\)|^en[_ ]|_en$|_e$|^base_e$|wort_en|translat|(^|[_ ])tra$|meaning|gloss|^answer$|^s\d+e$/i;

// Returns trimmed text only if the field carries real content (not empty,
// pure number/punctuation, or a bare URL).
function contentText(html: string): string | null {
  const t = stripHtml(html);
  if (!t) return null;
  if (/^[\d\s.,;:!?'"()\-]+$/.test(t)) return null;
  if (/^https?:\/\//.test(t)) return null;
  return t;
}

async function buildModelFieldMap(importDb: {
  getFirstAsync<T>(sql: string): Promise<T | null>;
  getAllAsync<T>(sql: string): Promise<T[]>;
}): Promise<Record<string, FieldMap>> {
  const result: Record<string, FieldMap> = {};
  let models: Record<string, { flds: { name: string }[] }>;
  try {
    const col = await importDb.getFirstAsync<{ models: string }>('SELECT models FROM col LIMIT 1');
    if (!col?.models) return result;
    models = JSON.parse(col.models);
  } catch {
    return result;
  }

  for (const [mid, model] of Object.entries(models)) {
    try {
      const fieldNames = model.flds.map((f) => f.name);
      const n = fieldNames.length;

      // Sample notes to learn each field's dominant script + whether it holds content.
      let samples: { flds: string }[] = [];
      try {
        samples = await importDb.getAllAsync<{ flds: string }>(
          `SELECT flds FROM notes WHERE mid = ${mid} LIMIT 25`
        );
      } catch {}

      const vote = Array.from({ length: n }, () => ({ cjk: 0, cyrillic: 0, latin: 0, content: 0 }));
      for (const s of samples) {
        const parts = s.flds.split('\x1f');
        for (let i = 0; i < n; i++) {
          const t = contentText(parts[i] ?? '');
          if (!t) continue;
          vote[i].content++;
          vote[i][scriptOf(t)]++;
        }
      }

      const isContent = (i: number) => vote[i].content > 0 && !FIELD_SKIP.test(fieldNames[i]);
      const fieldScript = (i: number): 'latin' | 'cyrillic' | 'cjk' => {
        const v = vote[i];
        if (v.cjk >= v.cyrillic && v.cjk >= v.latin && v.cjk > 0) return 'cjk';
        if (v.cyrillic >= v.latin && v.cyrillic > 0) return 'cyrillic';
        return 'latin';
      };

      const allIdx = Array.from({ length: n }, (_, i) => i);
      const content = allIdx.filter(isContent);
      const pronounceIdxs = content.filter(
        (i) => FIELD_PRON.test(fieldNames[i]) && !/accented/i.test(fieldNames[i])
      );
      const core = content.filter((i) => !pronounceIdxs.includes(i));

      // Target = the non-Latin script present in this notetype's content.
      const targetScript = core.some((i) => fieldScript(i) === 'cyrillic')
        ? 'cyrillic'
        : core.some((i) => fieldScript(i) === 'cjk')
          ? 'cjk'
          : 'latin';

      let frontIdxs: number[];
      let backIdxs: number[];
      if (targetScript !== 'latin') {
        // Foreign script on front, Latin (English / translation) on back.
        frontIdxs = core.filter((i) => fieldScript(i) === targetScript);
        backIdxs = core.filter((i) => fieldScript(i) !== targetScript);
      } else {
        // Latin vs Latin (e.g. German↔English) — split by name hints.
        backIdxs = core.filter((i) => FIELD_EN.test(fieldNames[i]));
        frontIdxs = core.filter((i) => !backIdxs.includes(i));
        if (frontIdxs.length === 0 || backIdxs.length === 0) {
          frontIdxs = core.slice(0, 1);
          backIdxs = core.slice(1);
        }
      }

      if (frontIdxs.length === 0) frontIdxs = core.slice(0, 1);
      if (backIdxs.length === 0) backIdxs = core.filter((i) => !frontIdxs.includes(i));
      if (frontIdxs.length === 0) frontIdxs = [0];
      if (backIdxs.length === 0) backIdxs = [n > 1 ? 1 : 0];

      result[mid] = { frontIdxs, backIdxs, pronounceIdxs };
    } catch {
      result[mid] = { frontIdxs: [0], backIdxs: [1], pronounceIdxs: [] };
    }
  }
  return result;
}

function pickFirstNonEmpty(fields: string[], idxs: number[]): string {
  for (const i of idxs) {
    const v = stripHtml(fields[i] ?? '').trim();
    if (v) return v;
  }
  return '';
}

function pickAndJoinBack(fields: string[], idxs: number[], maxParts: number = 2): string {
  const parts: string[] = [];
  for (const i of idxs) {
    const v = stripHtml(fields[i] ?? '').trim();
    if (v && parts.length < maxParts) parts.push(v);
  }
  return parts.join('\n\n');
}

// ─── HTML stripping ───────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\[sound:[^\]]*\]/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\bEOL\b/g, '\n')
    .replace(/\bMOS\b/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/  +/g, ' ')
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
