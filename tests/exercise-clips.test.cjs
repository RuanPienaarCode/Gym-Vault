'use strict';
/* THE MOVING EXERCISE CLIPS: which exercise has one, which sheet it plays, in what order, and whose picture wins.
   Pure rules (src/exercise-clips.js); the download is exercise-clip-store.test.cjs, the playing exercise-clip-player.test.cjs. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/exercise-clips');
const { urlKey } = require('../src/url-key');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + e.message); } };
const ex = (name, image) => ({ name, fm: image === undefined ? {} : { image }, file: { path: `Gym/Exercises/${name}.md` } });
const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

check('R1 thirty-five exercises, each with four sheets and a still frame inside the sheet', () => {
  const keys = Object.keys(C.CLIPS);
  assert.strictEqual(keys.length, 35);
  for (const k of keys) {
    const c = C.CLIPS[k];
    assert.deepStrictEqual(Object.keys(c.bytes).sort(), ['female-dark', 'female-light', 'male-dark', 'male-light'], k);
    assert.ok(c.still >= 0 && c.still < c.frames && c.w > 0 && c.h > 0 && c.stepMs > 0, k);
    assert.ok(c.play === 'loop' || c.play === 'there-and-back', k);
  }
});

check('R2 there-and-back plays 0 to 11 and back to 1; loop plays 0 to 11 and starts again', () => {
  assert.deepStrictEqual(C.sequence({ play: 'there-and-back', frames: 12 }), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepStrictEqual(C.sequence({ play: 'loop', frames: 12 }), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

check('R3 the wait is added at frame 11 only, and never on a loop', () => {
  const c = { play: 'there-and-back', stepMs: 105, dwellMs: 150, frames: 12 };
  assert.strictEqual(C.holdMs(c, 11), 255);
  assert.strictEqual(C.holdMs(c, 10), 105);
  assert.strictEqual(C.holdMs(c, 0), 105);
  assert.strictEqual(C.holdMs({ play: 'loop', stepMs: 110, dwellMs: 90, frames: 12 }, 11), 110);
});

check('R4 frames sit left to right, then down', () => {
  const c = { w: 100, h: 50, cols: 4 };
  assert.deepStrictEqual(C.cell(c, 0), [0, 0]);
  assert.deepStrictEqual(C.cell(c, 3), [300, 0]);
  assert.deepStrictEqual(C.cell(c, 4), [0, 50]);
  assert.deepStrictEqual(C.cell(c, 11), [300, 100]);
});

check('R5 a clip is found by the exercise name, whatever its case, spacing or apostrophe', () => {
  assert.strictEqual(C.clipNamed('Dead Bug').key, 'deadbug');
  assert.strictEqual(C.clipNamed('  dead   bug ').key, 'deadbug');
  assert.strictEqual(C.clipNamed("Farmer's Carry").key, 'farmer');
  assert.strictEqual(C.clipNamed('Farmer\u2019s Carry').key, 'farmer');
  for (const n of ['Bodyweight Squat', 'Pike Push-ups', 'Scapular Pull-ups', 'Wall Sit', '', null, 'constructor', '__proto__']) assert.strictEqual(C.clipNamed(n), null, String(n));
});

check('R6 body from the setting (unset means male), theme as asked: the sheet, its address and its size', () => {
  const c = C.clipNamed('Dead Bug');
  assert.strictEqual(C.sheetFor(c, {}, 'dark').file, 'deadbug-male-dark.webp');
  assert.strictEqual(C.sheetFor(c, undefined, 'light').file, 'deadbug-male-light.webp');
  assert.strictEqual(C.sheetFor(c, { exerciseBody: 'female' }, 'light').file, 'deadbug-female-light.webp');
  assert.strictEqual(C.sheetFor(c, { exerciseBody: 'nonsense' }, 'dark').file, 'deadbug-male-dark.webp');
  const s = C.sheetFor(c, { exerciseBody: 'female' }, 'dark');
  assert.strictEqual(s.url, `${C.CLIPS_BASE}/v1/deadbug-female-dark.webp`);
  assert.strictEqual(s.bytes, c.bytes['female-dark']);
  assert.ok(/^https:\/\//.test(C.CLIPS_BASE), 'https only');
});

check('R6b the larger sheet: dark, in the body in use, its own file and size; none for a clip that has none', () => {
  const c = C.clipNamed("Farmer's Carry"), was = C.LARGE.farmer;
  delete C.LARGE.farmer;
  try {
    assert.strictEqual(C.largeSheetFor(c, {}), null);
    C.LARGE.farmer = { w: 434, h: 1028, bytes: { male: 2000, female: 2002 } };
    assert.deepStrictEqual(C.largeSheetFor(c, { exerciseBody: 'female' }), { file: 'farmer-female-dark-large.webp', version: 'v1', url: `${C.CLIPS_BASE}/v1/farmer-female-dark-large.webp`, bytes: 2002, w: 434, h: 1028, cols: 4, width: 1736, height: 3084 });
    assert.strictEqual(C.largeSheetFor(c, {}).bytes, 2000);
  } finally { if (was) C.LARGE.farmer = was; else delete C.LARGE.farmer; }
});

check('R6c every large sheet listed is its clip at 1.5 times the size, for both bodies, so nothing shifts when it takes over', () => {
  for (const [k, l] of Object.entries(C.LARGE)) {
    const c = C.CLIPS[k];
    assert.ok(c, k);
    assert.ok(Math.abs(l.w - c.w * 1.5) <= 1 && Math.abs(l.h - c.h * 1.5) <= 1, `${k}: ${l.w}x${l.h}`);
    assert.deepStrictEqual(Object.keys(l.bytes).sort(), ['female', 'male'], k);
    for (const n of Object.values(l.bytes)) assert.ok(Number.isInteger(n) && n > 12, k);
  }
});

check('R7 no picture, a starter picture or a library picture: the clip shows', () => {
  assert.ok(C.clipFor(ex('Side Plank')));
  assert.ok(C.clipFor(ex('Dead Bug', [FED + 'Dead_Bug/0.jpg', FED + 'Dead_Bug/1.jpg'])));
  assert.ok(C.clipFor(ex('Single-leg Sit-to-Stand', ['https://upload.wikimedia.org/wikipedia/commons/8/88/Exercise_Chair_Squat.png'])));
});

check('R8 the user\'s own picture comes first: no clip, even beside a starter picture', () => {
  assert.strictEqual(C.clipFor(ex('Dead Bug', 'Photos/me.jpg')), null);
  assert.strictEqual(C.clipFor(ex('Dead Bug', '[[Attachments/Dead Bug/Dead Bug 2026-12-01.jpg]]')), null);
  assert.strictEqual(C.clipFor(ex('Dead Bug', 'https://example.test/mine.jpg')), null);
  assert.strictEqual(C.clipFor(ex('Dead Bug', [FED + 'Dead_Bug/0.jpg', 'Photos/me.jpg'])), null);
});

check('R9 a starter picture that "Download images" stored is still a starter picture', () => {
  const kept = u => `[[Attachments/Dead Bug/${urlKey(u)}.jpg]]`;
  assert.ok(C.clipFor(ex('Dead Bug', [kept(FED + 'Dead_Bug/0.jpg'), kept(FED + 'Dead_Bug/1.jpg')])));
  assert.ok(C.clipFor(ex('Dead Bug', `Gym/Attachments/Dead Bug/${urlKey(FED + 'Dead_Bug/0.jpg')}.jpg`)), 'the older absolute path');
  assert.ok(C.clipFor(ex('Dead Bug', `[[${urlKey(FED + 'Dead_Bug/0.jpg')}.jpg]]`)), 'the short link Obsidian may write after a move');
  assert.strictEqual(C.clipFor(ex('Dead Bug', '[[me.jpg]]')), null);
  assert.strictEqual(C.clipFor(ex('Dead Bug', kept('https://example.test/mine.jpg'))), null, 'a downloaded picture from the user\'s own link is theirs');
});

check('R10 the first versions stored it as 0.jpg: only the exact starter file counts, by size', () => {
  const size = n => () => n;
  const e = ex('Dead Bug', 'Gym/Attachments/Dead Bug/0.jpg');
  const right = C.clipNamed('Dead Bug').stock[0][1];
  assert.ok(C.clipFor(e, size(right)));
  assert.strictEqual(C.clipFor(e, size(right + 1)), null);
  assert.strictEqual(C.clipFor(e, size(null)), null);
  assert.strictEqual(C.clipFor(e), null);
});

check('R11 a note that opts in to the muscle map keeps the map', () => {
  assert.strictEqual(C.clipFor({ name: 'Kettlebell Box Squat', fm: { motion: 'squat' } }), null);
  assert.ok(C.clipFor({ name: 'Kettlebell Box Squat', fm: { motion: 'nope' } }));
});

check('R12 the clips themselves are not in the repo', () => {
  const root = path.join(__dirname, '..');
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => (f.name === 'node_modules' || f.name === '.git' ? [] : f.isDirectory() ? walk(path.join(d, f.name)) : [f.name]));
  assert.deepStrictEqual(walk(root).filter(n => /-(male|female)-(dark|light)(-large)?\.webp$/.test(n)), []);
});

if (failed) process.exit(1);
console.log('exercise clips OK');
