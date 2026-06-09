// Prototype + validate the NEW field-mapping rule: foreign on front, English
// on back, consistently. Detect by content script (Cyrillic/CJK = foreign),
// with name hints for Latin-vs-Latin decks (German). Run against all seeds.
import JSZip from 'jszip';
import { decompress as zstd } from 'fzstd';
import initSqlJs from 'sql.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SEED = new URL('../seed/', import.meta.url).pathname;
const SQL = await initSqlJs();
const isZstd = (b) => b.length >= 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;
const only = process.argv[2];

const CJK = /[　-鿿豈-﫿\u{20000}-\u{2FA1F}]/u;
const CYR = /[Ѐ-ӿԀ-ԯ]/;
const detectScript = (t) => (CJK.test(t) ? 'cjk' : CYR.test(t) ? 'cyrillic' : 'latin');

const strip = (h) => (h || '').replace(/<[^>]+>/g, ' ').replace(/\[sound:[^\]]*\]/g, '').replace(/&nbsp;/g, ' ').trim();

const NAME_SKIP = /audio|sound|image|img|^id$|sid|version|sequence|source|metadata|iknow|button|original.?order|length|^tag$|note ?id|language ?code|disclaimer|attribution|^formen$|reference|questionlink|^cases$|conjugation|declension|frequency|verb_type|infotype|infolabel/i;
const NAME_PRON = /pinyin|romaji|furigana|^reading$|zhuyin|^ipa$|音标|hiragana(?!.*cloze)/i;
const NAME_EN = /english|\(english\)|^en[_ ]|_en$|_e$|^base_e$|wort_en|translat|(^|[_ ])tra$|meaning|gloss|^answer$|^s\d+e$/i;
const NAME_FOREIGN = /_de$|_d$|german|deutsch|^de_|wort_de|satz|full_d|base_[da]$|audio_text_d|russian|accented|kanji|^word$|sentence(?! \(english\))/i;

const contentText = (text) => {
  const t = strip(text);
  if (!t) return null;
  if (/^[\d\s.,;:!?'"()\-]+$/.test(t)) return null; // pure number/punct
  if (/^https?:\/\//.test(t)) return null;
  return t;
};

function mapModel(fieldNames, samples) {
  const n = fieldNames.length;
  // dominant script + a representative text per field across samples
  const scriptVote = Array.from({ length: n }, () => ({ cjk: 0, cyrillic: 0, latin: 0, content: 0 }));
  for (const flds of samples) {
    const parts = flds.split('\x1f');
    for (let i = 0; i < n; i++) {
      const t = contentText(parts[i]);
      if (!t) continue;
      scriptVote[i].content++;
      scriptVote[i][detectScript(t)]++;
    }
  }
  const isContent = (i) => scriptVote[i].content > 0 && !NAME_SKIP.test(fieldNames[i]);
  const fieldScript = (i) => {
    const v = scriptVote[i];
    if (v.cjk >= v.cyrillic && v.cjk >= v.latin && v.cjk > 0) return 'cjk';
    if (v.cyrillic >= v.latin && v.cyrillic > 0) return 'cyrillic';
    return 'latin';
  };

  const content = [...Array(n).keys()].filter(isContent);
  const pron = content.filter((i) => NAME_PRON.test(fieldNames[i]) && !/accented/i.test(fieldNames[i]));
  const core = content.filter((i) => !pron.includes(i));

  // target script = the non-latin script present in core fields
  const hasCyr = core.some((i) => fieldScript(i) === 'cyrillic');
  const hasCjk = core.some((i) => fieldScript(i) === 'cjk');
  const targetScript = hasCyr ? 'cyrillic' : hasCjk ? 'cjk' : 'latin';

  let front = [], back = [];
  if (targetScript !== 'latin') {
    front = core.filter((i) => fieldScript(i) === targetScript);
    back = core.filter((i) => fieldScript(i) !== targetScript); // latin = english/translation
  } else {
    // Latin vs Latin (German, etc.) — decide by name hints
    const en = core.filter((i) => NAME_EN.test(fieldNames[i]));
    front = core.filter((i) => !en.includes(i) && (NAME_FOREIGN.test(fieldNames[i]) || true) && !NAME_EN.test(fieldNames[i]));
    back = en;
    // if name hints failed to split, fall back to first=front, rest=back
    if (front.length === 0 || back.length === 0) {
      front = core.slice(0, 1);
      back = core.slice(1);
    }
  }
  if (front.length === 0) front = core.slice(0, 1);
  if (back.length === 0) back = core.filter((i) => !front.includes(i));
  return { front, back, pron };
}

for (const f of readdirSync(SEED).filter((n) => n.endsWith('.apkg')).sort()) {
  if (only && !f.toLowerCase().includes(only.toLowerCase())) continue;
  try {
    const zip = await JSZip.loadAsync(readFileSync(join(SEED, f)));
    const file = zip.file('collection.anki21b') ?? zip.file('collection.anki21') ?? zip.file('collection.anki2');
    let bytes = await file.async('uint8array');
    if (isZstd(bytes)) bytes = zstd(bytes);
    const db = new SQL.Database(bytes);
    const models = JSON.parse(db.exec('SELECT models FROM col LIMIT 1')[0].values[0][0]);
    console.log('\n📦', f);
    for (const [mid, m] of Object.entries(models)) {
      const fieldNames = m.flds.map((x) => x.name);
      const r = db.exec(`SELECT flds FROM notes WHERE mid=${mid} LIMIT 25`);
      if (!r[0]) continue;
      const samples = r[0].values.map((row) => row[0]);
      const { front, back, pron } = mapModel(fieldNames, samples);
      const s0 = samples[0].split('\x1f');
      const show = (idxs) => idxs.map((i) => strip(s0[i]).slice(0, 32)).filter(Boolean).join(' | ') || '∅';
      console.log(`  "${m.name}"`);
      console.log(`     FRONT [${front.map((i) => fieldNames[i]).join(',')}] = ${show(front)}`);
      console.log(`     BACK  [${back.map((i) => fieldNames[i]).join(',')}] = ${show(back)}`);
      if (pron.length) console.log(`     pron  [${pron.map((i) => fieldNames[i]).join(',')}]`);
    }
    db.close();
  } catch (e) {
    console.log('📦', f, 'ERR', e.message);
  }
}
