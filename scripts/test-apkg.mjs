import JSZip from 'jszip';
import { decompress as zstd } from 'fzstd';
import initSqlJs from 'sql.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SEED = new URL('../seed/', import.meta.url).pathname;
const SQL = await initSqlJs();

const isZstd = (b) => b.length >= 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;

for (const f of readdirSync(SEED).filter((n) => n.endsWith('.apkg')).sort()) {
  const out = [f.slice(0, 42).padEnd(43)];
  try {
    const zip = await JSZip.loadAsync(readFileSync(join(SEED, f)));
    const names = Object.keys(zip.files).filter((n) => n.startsWith('collection'));
    const picked =
      zip.file('collection.anki21b') ?? zip.file('collection.anki21') ?? zip.file('collection.anki2');
    let bytes = await picked.async('uint8array');
    const z = isZstd(bytes);
    if (z) bytes = zstd(bytes);
    const db = new SQL.Database(bytes);
    let notes = '?';
    try {
      const r = db.exec('SELECT COUNT(*) FROM notes');
      notes = r[0].values[0][0];
    } catch (e) {
      notes = 'NO notes table';
    }
    // schema check: does col.models JSON hold data, or is it new-schema tables?
    let modelSrc = '-';
    try {
      const m = db.exec("SELECT models FROM col LIMIT 1");
      const json = m[0]?.values[0][0];
      modelSrc = json && json.length > 5 ? 'col.models' : 'EMPTY';
    } catch { modelSrc = 'no col'; }
    let hasNotetypes = false;
    try { db.exec('SELECT 1 FROM notetypes LIMIT 1'); hasNotetypes = true; } catch {}
    db.close();
    out.push(`zip=[${names.join(',')}]`.padEnd(46));
    out.push(`${z ? 'zstd' : 'raw '}`);
    out.push(`notes=${String(notes).padEnd(15)}`);
    out.push(`models=${modelSrc}${hasNotetypes ? '+notetypes' : ''}`);
    console.log(out.join(' '));
  } catch (e) {
    console.log(out.join(' '), 'ERR', e.message);
  }
}
