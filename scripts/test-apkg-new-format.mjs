// Synthesize an Anki ≥2.1.50 package (zstd .anki21b + empty .anki2 stub),
// then run the FIXED import file-selection + zstd path against it.
import JSZip from 'jszip';
import { decompress as zstdDecompress } from 'fzstd';
import initSqlJs from 'sql.js';
import { readFileSync } from 'node:fs';
import { zstdCompressSync } from 'node:zlib';

const SQL = await initSqlJs();

// 1. Grab a real old-format DB to use as the "real" collection payload.
const zipOld = await JSZip.loadAsync(readFileSync(new URL('../seed/Russian_Sentences_Part_2.apkg', import.meta.url).pathname));
const realDb = await zipOld.file('collection.anki2').async('uint8array');

// 2. Build a STUB anki2 (schema present but NO notes table) — what new Anki
//    ships for backward-compat. This is what the OLD code wrongly opened.
const stub = new SQL.Database();
stub.run('CREATE TABLE col (id INTEGER PRIMARY KEY)');
const stubBytes = stub.export();
stub.close();

// 3. zstd-compress the real DB → collection.anki21b
const anki21b = zstdCompressSync(Buffer.from(realDb));

// 4. Assemble the synthetic new-format .apkg
const pkg = new JSZip();
pkg.file('collection.anki21b', anki21b);
pkg.file('collection.anki2', stubBytes);
pkg.file('media', '{}');
const apkgBytes = await pkg.generateAsync({ type: 'uint8array' });
console.log(`synthetic .apkg built: ${apkgBytes.length} bytes (anki21b=${anki21b.length} zstd, anki2 stub=${stubBytes.length})\n`);

// ── Run the FIXED logic (mirror of src/lib/apkg.ts) ──────────────────────────
const isZstd = (b) => b.length >= 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;

const zip = await JSZip.loadAsync(apkgBytes);
const dbFile =
  zip.file('collection.anki21b') ?? zip.file('collection.anki21') ?? zip.file('collection.anki2');
console.log('picked file        :', dbFile.name);

let bytes = await dbFile.async('uint8array');
console.log('zstd-compressed?   :', isZstd(bytes));
if (isZstd(bytes)) bytes = zstdDecompress(bytes);
console.log('decompressed bytes :', bytes.length);

const db = new SQL.Database(bytes);
const n = db.exec('SELECT COUNT(*) FROM notes')[0].values[0][0];
db.close();
console.log('notes table count  :', n);

console.log(n > 0 ? '\n✅ PASS — fixed path reads notes from zstd .anki21b' : '\n❌ FAIL');

// ── Prove the OLD logic failed on the same file ──────────────────────────────
const oldPick = zip.file('collection.anki21') ?? zip.file('collection.anki2');
const oldDb = new SQL.Database(await oldPick.async('uint8array'));
try {
  oldDb.exec('SELECT COUNT(*) FROM notes');
  console.log('OLD logic          : unexpectedly worked');
} catch (e) {
  console.log(`OLD logic          : "${e.message}"  ← your reported error`);
}
oldDb.close();