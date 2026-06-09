// Dump each seed deck's notetype: field names, template front/back refs,
// and a sample note — so we can see which decks the importer flips.
import JSZip from 'jszip';
import { decompress as zstd } from 'fzstd';
import initSqlJs from 'sql.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SEED = new URL('../seed/', import.meta.url).pathname;
const SQL = await initSqlJs();
const isZstd = (b) => b.length >= 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;
const only = process.argv[2]; // optional filename filter

function tmplFields(t) {
  const out = [];
  for (const m of (t || '').matchAll(/\{\{(?:[^}#/^]*?:)?([^}#/^]+?)\}\}/g)) {
    const n = m[1].trim();
    if (n !== 'FrontSide' && !out.includes(n)) out.push(n);
  }
  return out;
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
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📦', f);
    for (const m of Object.values(models)) {
      const fields = m.flds.map((x) => x.name);
      const t = m.tmpls[0] || {};
      console.log(`  notetype: "${m.name}"`);
      console.log(`  fields  : [${fields.map((n, i) => `${i}:${n}`).join(', ')}]`);
      console.log(`  qfmt→front refs: [${tmplFields(t.qfmt).join(', ')}]`);
      console.log(`  afmt→back  refs: [${tmplFields(t.afmt).join(', ')}]`);
      // sample note for this model
      const mid = Object.keys(models).find((k) => models[k] === m);
      const r = db.exec(`SELECT flds FROM notes WHERE mid=${mid} LIMIT 1`);
      if (r[0]) {
        const vals = r[0].values[0][0].split('\x1f').map((v) => v.replace(/<[^>]+>/g, '').replace(/\[sound:[^\]]*\]/g, '').slice(0, 40));
        console.log(`  sample  : ${fields.map((n, i) => `[${i}:${n}]="${vals[i] ?? ''}"`).join('  ')}`);
      }
    }
    db.close();
  } catch (e) {
    console.log('📦', f, 'ERR', e.message);
  }
}
