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

interface AnkiModelField { name: string }
interface AnkiModelTemplate { qfmt: string; afmt: string }
interface AnkiModel { flds: AnkiModelField[]; tmpls: AnkiModelTemplate[] }

async function buildModelFieldMap(
  importDb: { getFirstAsync<T>(sql: string): Promise<T | null> }
): Promise<Record<string, { frontIdxs: number[]; backIdxs: number[]; pronounceIdxs: number[] }>> {
  const result: Record<string, { frontIdxs: number[]; backIdxs: number[]; pronounceIdxs: number[] }> = {};
  try {
    const col = await importDb.getFirstAsync<{ models: string }>('SELECT models FROM col LIMIT 1');
    if (!col?.models) return result;
    const models: Record<string, AnkiModel> = JSON.parse(col.models);
    for (const [id, model] of Object.entries(models)) {
      const fieldNames = model.flds.map((f) => f.name);
      const tmpl = model.tmpls[0];
      if (!tmpl) continue;

      const SKIP_FIELDS = /^(audio|sound|image|img|sid|version|sequence|source|metadata|type of sound|card name)/i;
      const SKIP_CONTENT_FIELDS = /audio|sound|image|img/i;
      const isSkippable = (idx: number) =>
        SKIP_FIELDS.test(fieldNames[idx]) || SKIP_CONTENT_FIELDS.test(fieldNames[idx]);

      // Extract fields referenced in templates (primary source of truth)
      const tmplFront = allTemplateFieldIdxs(tmpl.qfmt, fieldNames, -1).filter(i => !isSkippable(i));
      const tmplBackRaw = allTemplateFieldIdxs(tmpl.afmt, fieldNames, -1).filter(i => !isSkippable(i));
      const tmplBack = tmplBackRaw.filter(i => !tmplFront.includes(i));

      // Detect target-language fields (the language being studied)
      const targetLangIdx = fieldNames.findIndex((n) =>
        /^(russian|japanese|chinese|korean|german|french|spanish|arabic|hindi|kanji|hiragana|kana)/i.test(n) ||
        /accented|sentence[s]?$|^jlab-kanji$|^jlab-hiragana$/i.test(n)
      );

      // Detect native/explanation fields
      const nativeLangIdx = fieldNames.findIndex((n) =>
        /^(english|translation|meaning|definition|gloss|answer)$/i.test(n)
      );

      const frontIdxs: number[] = [];
      const backIdxs: number[] = [];
      const pushFront = (idx: number) => {
        if (idx !== -1 && !frontIdxs.includes(idx) && !isSkippable(idx)) frontIdxs.push(idx);
      };
      const pushBack = (idx: number) => {
        if (idx !== -1 && !backIdxs.includes(idx) && !isSkippable(idx)) backIdxs.push(idx);
      };

      // Strategy: if we can identify target vs native language fields,
      // put target language on FRONT (what user sees first) regardless
      // of what the Anki template says. This is "recognition" mode.
      if (targetLangIdx !== -1 && nativeLangIdx !== -1) {
        // Target language on front
        pushFront(targetLangIdx);
        // Add related target-language fields (sentences in target lang)
        for (const i of findRelatedTargetFields(fieldNames, targetLangIdx)) pushFront(i);
        // Native language + explanations on back
        pushBack(nativeLangIdx);
        for (const i of tmplBack) {
          if (!frontIdxs.includes(i)) pushBack(i);
        }
      } else {
        // Fall back to template-based extraction
        for (const i of tmplFront) pushFront(i);
        for (const i of tmplBack) pushBack(i);
      }

      // For Jlab-style decks: ListeningFront/ClozeFront are the real front content
      const jlabFront = fieldNames.findIndex(n => /^jlab-listeningfront$/i.test(n));
      const jlabKanji = fieldNames.findIndex(n => /^jlab-kanji$/i.test(n));
      const otherFront = fieldNames.findIndex(n => /^other-front$/i.test(n));
      const remarksFront = fieldNames.findIndex(n => /^remarksfr?ont$/i.test(n));
      const remarksBack = fieldNames.findIndex(n => /^remarksback$/i.test(n));

      if (jlabFront !== -1 || jlabKanji !== -1) {
        // Jlab deck — override everything
        frontIdxs.length = 0;
        backIdxs.length = 0;
        if (jlabKanji !== -1) pushFront(jlabKanji);
        else if (otherFront !== -1) pushFront(otherFront);
        if (jlabFront !== -1) pushFront(jlabFront);
        if (remarksBack !== -1) pushBack(remarksBack);
        if (remarksFront !== -1) pushBack(remarksFront);
        const jlabRemarks = fieldNames.findIndex(n => /^jlab-remarks$/i.test(n));
        if (jlabRemarks !== -1) pushBack(jlabRemarks);
      }

      // Phonetics deck detection: if fields are primarily pinyin/zhuyin/IPA
      const pinyinIdx = fieldNames.findIndex(n => /^pinyin(\s*\d)?$/i.test(n));
      const zhuyinIdx = fieldNames.findIndex(n => /^zhuyin(\s*\d)?$/i.test(n));
      const ipaIdx = fieldNames.findIndex(n => /^ipa(\s*\d)?$/i.test(n));

      if (pinyinIdx !== -1 && (zhuyinIdx !== -1 || ipaIdx !== -1)) {
        // Phonetics/ear-training deck — pinyin on front, zhuyin+IPA on back
        frontIdxs.length = 0;
        backIdxs.length = 0;
        pushFront(pinyinIdx);
        if (zhuyinIdx !== -1) pushBack(zhuyinIdx);
        if (ipaIdx !== -1) pushBack(ipaIdx);
        // For minimal pair decks, add additional pinyin/zhuyin/IPA sets
        fieldNames.forEach((n, i) => {
          if (i === pinyinIdx || i === zhuyinIdx || i === ipaIdx) return;
          if (/^pinyin\s*\d$/i.test(n)) pushFront(i);
          if (/^(zhuyin|ipa)\s*\d$/i.test(n)) pushBack(i);
        });
      }

      // Pronunciation hints
      const pronounceIdxs: number[] = [];
      const pronPatterns = [
        /^(pinyin|reading|romaji|furigana|pronunciation|音标|ipa)$/i,
        /pinyin|romaji|reading|hiragana|furigana/i,
      ];
      for (const pat of pronPatterns) {
        const idx = fieldNames.findIndex((n, i) => pat.test(n) && !frontIdxs.includes(i) && !backIdxs.includes(i));
        if (idx !== -1) { pronounceIdxs.push(idx); break; }
      }

      // Last-resort defaults
      if (frontIdxs.length === 0) pushFront(0);
      if (backIdxs.length === 0) pushBack(fieldNames.length > 1 ? 1 : 0);

      result[id] = { frontIdxs, backIdxs, pronounceIdxs };
    }
  } catch {}
  return result;
}

function findRelatedTargetFields(fieldNames: string[], targetIdx: number): number[] {
  const targetName = fieldNames[targetIdx].toLowerCase();
  const related: number[] = [];
  const SKIP = /^(audio|sound|image|img|sid|version|sequence|source|metadata)$/i;

  // Find sentence fields in same language family
  if (/russian|accented/i.test(targetName)) {
    fieldNames.forEach((n, i) => {
      if (i !== targetIdx && /^sentences?$/i.test(n) && !SKIP.test(n)) related.push(i);
    });
  }
  if (/japanese|kanji|hiragana/i.test(targetName)) {
    fieldNames.forEach((n, i) => {
      if (i !== targetIdx && /kanji|hiragana|kana|^other-front$/i.test(n) && !SKIP.test(n)) related.push(i);
    });
  }
  return related;
}

function allTemplateFieldIdxs(template: string, fieldNames: string[], skipIdx: number): number[] {
  const result: number[] = [];
  // Match {{FieldName}}, {{type:FieldName}}, {{furigana:FieldName}}, etc.
  for (const match of template.matchAll(/\{\{(?:[^}#/^]*?:)?([^}#/^]+?)\}\}/g)) {
    const name = match[1].trim();
    if (name === 'FrontSide') continue;
    const idx = fieldNames.indexOf(name);
    if (idx === -1) continue;
    if (idx === skipIdx) continue;
    if (/^(audio|sound|image|img|sid)$/i.test(fieldNames[idx])) continue;
    if (!result.includes(idx)) result.push(idx);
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
