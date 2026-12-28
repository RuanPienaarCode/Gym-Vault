'use strict';
/* scripts/refresh-clips.mjs: writes src/exercise-clip-sizes.js from a folder of finished clips, and with --check says what
   differs. On a made-up folder of WebP headers: the clips themselves are not in this repo. With GYM_CLIPS set to the real
   folder (or folders, comma-separated) it also checks the sizes in the code against those files. */
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('../src/exercise-clips');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'refresh-clips.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
const run = (...a) => { const r = spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' }); return { ok: r.status === 0, said: r.stdout + r.stderr }; };

/* a WebP of `n` bytes that says it is w x h, in each of the three ways a WebP can */
function webp(w, h, n, kind) {
  const b = Buffer.alloc(n);
  b.write('RIFF', 0); b.writeUInt32LE(n - 8, 4); b.write('WEBP', 8);
  b.write(kind, 12);
  if (kind === 'VP8X') { b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); }
  if (kind === 'VP8L') { b[20] = 0x2f; b.writeUInt32LE(((w - 1) | ((h - 1) << 14)) >>> 0, 21); }
  if (kind === 'VP8 ') { b.writeUInt16LE(w, 26); b.writeUInt16LE(h, 28); }
  return b;
}
/* a whole folder: every clip a little bigger than today, and one large pair */
function folder(name) {
  const dir = path.join(tmp, name, 'clips'); fs.mkdirSync(dir, { recursive: true });
  const list = {}; let n = 1000;
  for (const [k, c] of Object.entries(C.CLIPS)) {
    const w = c.w + 2, h = c.h + 4, { cols = 4, rows = 3, frames = 12 } = c;
    list[k] = { name: c.name, w, h, cols, rows, frames, play: c.play, stepMs: c.stepMs, dwellMs: c.dwellMs, still: c.still };
    for (const v of ['male-dark', 'male-light', 'female-dark', 'female-light']) fs.writeFileSync(path.join(dir, `${k}-${v}.webp`), webp(w * cols, h * rows, n += 2, ['VP8X', 'VP8L', 'VP8 '][n % 3]));
  }
  const d = list.deadlift;
  for (const b of ['male', 'female']) fs.writeFileSync(path.join(dir, `deadlift-${b}-dark-large.webp`), webp(Math.round(d.w * 1.5) * 4, Math.round(d.h * 1.5) * 3, n += 2, 'VP8X'));
  const json = path.join(tmp, name, 'clips.json');
  fs.writeFileSync(json, JSON.stringify(list));
  return { dir, list, json, out: path.join(tmp, name, 'sizes.js'), save: () => fs.writeFileSync(json, JSON.stringify(list)) };
}
const load = f => { delete require.cache[require.resolve(f)]; return require(f); };

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + e.stack); } };

check('N1 writes every frame size and byte size, usual and large, and --check is then happy', () => {
  const f = folder('good'), r = run(f.dir, '--out', f.out);
  assert.ok(r.ok, r.said);
  const { USUAL, LARGE } = load(f.out);
  assert.deepStrictEqual(Object.keys(USUAL), Object.keys(C.CLIPS));
  for (const k of Object.keys(USUAL)) {
    assert.deepStrictEqual([USUAL[k].w, USUAL[k].h], [f.list[k].w, f.list[k].h]);
    for (const v of Object.keys(USUAL[k].bytes)) assert.strictEqual(USUAL[k].bytes[v], fs.statSync(path.join(f.dir, `${k}-${v}.webp`)).size);
  }
  assert.deepStrictEqual(Object.keys(LARGE), ['deadlift']);
  assert.strictEqual(LARGE.deadlift.bytes.female, fs.statSync(path.join(f.dir, 'deadlift-female-dark-large.webp')).size);
  assert.ok(run(f.dir, '--out', f.out, '--check').ok);
});

check('N2 --check names what differs, exits non-zero, and changes nothing', () => {
  const f = folder('stale'); run(f.dir, '--out', f.out);
  const before = fs.readFileSync(f.out, 'utf8');
  const p = path.join(f.dir, 'farmer-female-light.webp');
  fs.writeFileSync(p, webp(f.list.farmer.w * 4, f.list.farmer.h * 3, 5000, 'VP8X'));
  const r = run(f.dir, '--out', f.out, '--check');
  assert.ok(!r.ok); assert.ok(/farmer/.test(r.said), r.said); assert.ok(!/birddog/.test(r.said), r.said);
  assert.strictEqual(fs.readFileSync(f.out, 'utf8'), before);
});

check('N3 a folder that is not right is refused, and nothing is written', () => {
  const cases = {
    missing: [f => fs.unlinkSync(path.join(f.dir, 'calf-male-dark.webp')), /calf-male-dark/],
    cut: [f => { const p = path.join(f.dir, 'calf-male-dark.webp'); fs.writeFileSync(p, fs.readFileSync(p).subarray(0, 900)); }, /calf-male-dark/],
    shape: [f => fs.writeFileSync(path.join(f.dir, 'calf-male-dark.webp'), webp(403, 300, 2000, 'VP8X')), /calf-male-dark/],
    size: [f => { f.list.calf.w += 1; f.save(); }, /calf/],
    timing: [f => { f.list.calf.stepMs += 5; f.save(); }, /calf.*stepMs/],
    halfLarge: [f => fs.unlinkSync(path.join(f.dir, 'deadlift-male-dark-large.webp')), /deadlift-male-dark-large/],
    wrongLarge: [f => { for (const b of ['male', 'female']) fs.writeFileSync(path.join(f.dir, `deadlift-${b}-dark-large.webp`), webp(400, 300, 2000, 'VP8X')); }, /deadlift.*large/],
    newClip: [f => { f.list.burpee = f.list.calf; f.save(); }, /burpee: in clips/],
    strayLarge: [f => fs.writeFileSync(path.join(f.dir, 'burpee-male-dark-large.webp'), webp(400, 300, 2000, 'VP8X')), /burpee/],
  };
  for (const [k, [spoil, says]] of Object.entries(cases)) {
    const f = folder(k); spoil(f);
    const r = run(f.dir, '--out', f.out);
    assert.ok(!r.ok, k); assert.ok(says.test(r.said), k + ': ' + r.said); assert.ok(!fs.existsSync(f.out), k);
  }
});

check('N4 the large ones may sit in a folder of their own', () => {
  const f = folder('two'), big = path.join(tmp, 'two', 'large'); fs.mkdirSync(big);
  for (const b of ['male', 'female']) fs.renameSync(path.join(f.dir, `deadlift-${b}-dark-large.webp`), path.join(big, `deadlift-${b}-dark-large.webp`));
  assert.ok(run(f.dir, big, '--out', f.out).ok); assert.deepStrictEqual(Object.keys(load(f.out).LARGE), ['deadlift']);
});

if (process.env.GYM_CLIPS) check('N5 the sizes in the code are those of the real clips', () => { const r = run(...process.env.GYM_CLIPS.split(','), '--check'); assert.ok(r.ok, r.said); });

fs.rmSync(tmp, { recursive: true, force: true });
if (failed) process.exit(1);
console.log('refresh clips OK');
