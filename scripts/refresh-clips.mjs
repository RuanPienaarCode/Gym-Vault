/* THE SIZES OF THE MOVING CLIPS, measured from the finished files and written to src/exercise-clip-sizes.js.

     node scripts/refresh-clips.mjs <folder of clips> [another folder]             write the sizes
     node scripts/refresh-clips.mjs <folder of clips> [another folder] --check     say what differs, change nothing

   A folder holds <key>-<male|female>-<dark|light>.webp and, for some clips, <key>-<male|female>-dark-large.webp; the large
   ones may be in a folder of their own. The folders together must hold every clip once, as it is now: a clip's `version` is
   not looked at, and a file name found twice is taken from the last folder. clips.json (listing every clip) is read from
   the first folder or the one above it. Everything is checked first (whole files, 4 x 3 frames, all sheets of a clip alike,
   large = 1.5 times, same play and timing as the code) and on any fault nothing is written. Afterwards: npm run build. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { CLIPS } = createRequire(import.meta.url)('../src/exercise-clips.js');
const VARIANTS = ['male-dark', 'male-light', 'female-dark', 'female-light'], BODIES = ['male', 'female'];

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const outAt = args.indexOf('--out');   // for the test
const out = outAt < 0 ? join(root, 'src', 'exercise-clip-sizes.js') : args[outAt + 1];
const folders = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));

const faults = [];
const stopOnFaults = () => { if (faults.length) { console.error(faults.join('\n') + '\nNothing was written.'); process.exit(1); } };
if (!folders.length) faults.push('Which folder? node scripts/refresh-clips.mjs <folder of clips> [another folder] [--check]');
for (const f of folders) if (!existsSync(f)) faults.push(`${f}: no such folder`);
stopOnFaults();

const files = new Map(folders.flatMap(f => readdirSync(f).filter(n => n.endsWith('.webp')).map(n => [n, join(f, n)])));
const listAt = [join(folders[0], 'clips.json'), join(folders[0], '..', 'clips.json')].find(existsSync);
if (!listAt) faults.push(`${folders[0]}: no clips.json in it or above it`);
stopOnFaults();
const list = JSON.parse(readFileSync(listAt, 'utf8'));

/* [width, height] from a WebP's header, or null. */
function shape(b) {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  return null;
}
/* One sheet's { w, h, bytes }, or null with the fault noted. */
function measure(name, { cols, rows }) {
  const no = why => { faults.push(`${name}: ${why}`); return null; };
  if (!files.has(name)) return no('missing');
  const b = readFileSync(files.get(name));
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) return no('not a whole WebP');
  const s = shape(b);
  if (!s || s[0] % cols || s[1] % rows) return no(`${s ? s.join(' x ') : 'unknown size'}, not ${cols} x ${rows} whole frames`);
  return { w: s[0] / cols, h: s[1] / rows, bytes: b.length };
}
/* A clip's sheets as one entry; they must share one frame size. */
function entry(names, clip) {
  const got = names.map(([id, name]) => [id, name, measure(name, clip)]);
  if (got.some(g => !g[2])) return null;
  const { w, h } = got[0][2];
  for (const [, name, m] of got) if (m.w !== w || m.h !== h) faults.push(`${name}: frames of ${m.w} x ${m.h}, but ${got[0][1]} has ${w} x ${h}`);
  return { w, h, bytes: Object.fromEntries(got.map(([id, , m]) => [id, m.bytes])) };
}

for (const k of Object.keys(list)) if (!CLIPS[k]) faults.push(`${k}: in clips.json, but src/exercise-clips.js has no such clip`);
const usual = {}, large = {};
for (const [k, c] of Object.entries(CLIPS)) {
  const l = list[k];
  if (!l) { faults.push(`${k}: not in clips.json`); continue; }
  for (const f of ['frames', 'cols', 'rows']) if (l[f] !== undefined && l[f] !== c[f]) faults.push(`${k}: ${f} is ${l[f]} in clips.json and ${c[f]} in src/exercise-clips.js`);
  for (const f of ['name', 'play', 'stepMs', 'dwellMs', 'still']) if (l[f] !== c[f]) faults.push(`${k}: ${f} is ${l[f]} in clips.json and ${c[f]} in src/exercise-clips.js`);
  const u = entry(VARIANTS.map(v => [v, `${k}-${v}.webp`]), c);
  if (!u) continue;
  if (u.w !== l.w || u.h !== l.h) faults.push(`${k}: frames of ${u.w} x ${u.h}, but clips.json says ${l.w} x ${l.h}`);
  usual[k] = u;
  const names = BODIES.map(b => [b, `${k}-${b}-dark-large.webp`]);
  if (!names.some(([, n]) => files.has(n))) continue;
  const g = entry(names, c);
  if (!g) continue;
  if (Math.abs(g.w - u.w * 1.5) > 1 || Math.abs(g.h - u.h * 1.5) > 1) faults.push(`${k}: large frames of ${g.w} x ${g.h}, not 1.5 times ${u.w} x ${u.h}`);
  large[k] = g;
}
for (const n of files.keys()) if (/large/.test(n) && !Object.keys(CLIPS).some(k => BODIES.some(b => n === `${k}-${b}-dark-large.webp`))) faults.push(`${n}: a large sheet no clip would use`);
stopOnFaults();

const line = ([k, e]) => `  ${k}: { w: ${e.w}, h: ${e.h}, bytes: { ${Object.entries(e.bytes).map(([id, n]) => `${/\W/.test(id) ? `'${id}'` : id}: ${n}`).join(', ')} } },\n`;
const table = t => Object.entries(t).map(line).join('');
const text = `'use strict';
/* WRITTEN BY scripts/refresh-clips.mjs from the finished clips. Do not edit: run it again.
   w, h: one frame, in pixels. bytes: each sheet's exact size, which is how a cut-off download is told from a whole one.
   LARGE: the 1.5 times larger dark sheets, for full screen only; a clip that is not in it has one size. */

const USUAL = {
${table(usual)}};

const LARGE = {
${table(large)}};

module.exports = { USUAL, LARGE };
`;

const now = existsSync(out) ? readFileSync(out, 'utf8') : '';
const found = `${Object.keys(usual).length} clips, ${Object.keys(large).length} of them with a large sheet`;
if (now === text) console.log(`${basename(out)} is right: ${found}.`);
else if (checkOnly) {
  const a = now.split('\n'), b = text.split('\n');
  console.error(`${basename(out)} does not match these clips:\n` + [...a.filter(l => !b.includes(l)).map(l => '- in the code: ' + l.trim()), ...b.filter(l => !a.includes(l)).map(l => '+ in the folder: ' + l.trim())].join('\n'));
  process.exit(1);
} else { writeFileSync(out, text); console.log(`Wrote ${basename(out)}: ${found}. Now: npm run build`); }
