'use strict';
/* THE TWELVE CLIPS PUBLISHED AS v2, beside the thirteen of v1: which exercise plays which, from which address, and that
   nothing else changed. The rules every clip shares are in exercise-clips.test.cjs; here is the list itself.

   T1  each name plays its own clip: both bodies, both themes, from the v2 address
   T2  full screen: the large sheet in both bodies, or none for the four wide ones
   T3  the pictures the app supplied give way, however they were stored; the user's own picture wins
   T4  "Tricep Dips" and "Bench Dips" are one clip; "Straight-bar Dips" never has one
   T5  the thirteen keep their v1 address and the copies already on a device: nothing is downloaded again
   T6  a name that only shares a word with one of them shows no clip
   T7  on the real pages: the clip shows; when it cannot be had, what the exercise showed before; no large sheet is asked for
       where there is none */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, see, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const S = require(path.join(H.SRC, 'exercise-clip-store'));
const { SEED_EXERCISES } = require(path.join(H.SRC, 'seed'));
const { urlKey } = require(path.join(H.SRC, 'url-key'));
const { openMediaViewer } = require(path.join(H.SRC, 'media-viewer'));

const REPO = 'https://raw.githubusercontent.com/RuanPienaarCode/gym-vault-clips/';
const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
/* name: [key, has a large sheet, the folder its two starter pictures come from, their sizes] */
const NEW = {
  'Romanian Deadlift': ['rdl', true, 'Romanian_Deadlift', 59859, 57367],
  'One-arm Dumbbell Row': ['row', false, 'One-Arm_Dumbbell_Row', 70752, 71407],
  'Standing Dumbbell Press': ['press', true, 'Standing_Dumbbell_Press', 51603, 52825],
  'Dumbbell Curl': ['curl', true, 'Dumbbell_Bicep_Curl', 57223, 58066],
  'Lateral Raise': ['latraise', true, 'Side_Lateral_Raise', 57101, 56355],
  'Plank': ['plank', false, 'Plank', 43296, 43135],
  'Bulgarian Split Squat': ['bulgarian', true, 'Split_Squat_with_Dumbbells', 136429, 143547],
  'Chin-ups': ['chinup', true, 'Chin-Up', 45846, 45627],
  'Overhead Triceps Extension': ['ohtri', true, 'Seated_Triceps_Press', 59013, 60767],
  'Tricep Dips': ['dips', false, 'Bench_Dips', 58381, 58433],
  'Goblet Squat': ['gobletsquat', true, 'Goblet_Squat', 34299, 34362],
  'Dumbbell Floor Press': ['floorpress', false, 'Dumbbell_Floor_Press', 44549, 45309],
};
const OLD = {
  'Kettlebell Deadlift': 'deadlift', 'Reverse Lunge': 'revlunge', 'Single-leg Glute Bridge': 'slbridge', 'Band Lateral Walk': 'bandwalk',
  'Dead Bug': 'deadbug', 'Kettlebell Suitcase Carry': 'suitcase', 'Kettlebell Box Squat': 'boxsquat', 'Box Step-ups': 'stepup',
  'Single-leg Sit-to-Stand': 'sts', 'Single-leg Calf Raise': 'calf', 'Side Plank': 'sideplank', 'Bird Dog': 'birddog', "Farmer's Carry": 'farmer',
};
const BODIES = ['male', 'female'], THEMES = ['dark', 'light'];
const note = (name, image) => ({ name, fm: image === undefined ? {} : { image }, file: { path: `Gym/Exercises/${name}.md` } });
const pics = name => [0, 1].map(n => `${FED}${NEW[name][2]}/${n}.jpg`);

check('T1 each of the twelve plays its own clip, both bodies and both themes, from the v2 address', () => {
  for (const [name, [key]] of Object.entries(NEW)) {
    const c = C.clipFor(note(name));
    assert.ok(c, name); assert.strictEqual(c.key, key, name);
    for (const b of BODIES) for (const t of THEMES) {
      const s = C.sheetFor(c, { exerciseBody: b }, t);
      assert.strictEqual(s.url, `${REPO}v2/${key}-${b}-${t}.webp`);
      assert.ok(Number.isInteger(s.bytes) && s.bytes > 50000, s.file); assert.strictEqual(s.width, c.w * 4); assert.strictEqual(s.height, c.h * 3);
    }
  }
});

check('T2 full screen: a large sheet from v2 in both bodies, and none for row, plank, dips and floor press', () => {
  for (const [name, [key, large]] of Object.entries(NEW)) for (const b of BODIES) {
    const s = C.largeSheetFor(C.clipNamed(name) || {}, { exerciseBody: b });
    if (large) { assert.ok(s, name); assert.strictEqual(s.url, `${REPO}v2/${key}-${b}-dark-large.webp`); } else assert.strictEqual(s, null, name);
  }
});

check('T3 the app\'s own pictures give way: as links, as "Download images" keeps them, and as the first versions kept them', () => {
  for (const [name, [key, , , ...sizes]] of Object.entries(NEW)) {
    const urls = pics(name), dir = `Gym/Attachments/${name}/`, shows = (image, sizeOf) => (C.clipFor(note(name, image), sizeOf) || {}).key;
    assert.deepStrictEqual(C.CLIPS[key] && C.CLIPS[key].stock, urls.map((u, i) => [u, sizes[i]]), name);
    assert.strictEqual(shows(urls), key, name);
    assert.strictEqual(shows(urls.map(u => `${dir}${urlKey(u)}.jpg`)), key, name);
    const first = [`${dir}0.jpg`, `${dir}1.jpg`], sizeOf = v => sizes[Number(/(\d)\.jpg/.exec(v)[1])];
    assert.strictEqual(shows(first, sizeOf), key, name);
    assert.strictEqual(shows(first, v => sizeOf(v) + 1), undefined, name + ': another picture under that name is the user\'s');
    assert.strictEqual(shows(first, () => null), undefined, name);
  }
});

check('T3 the pictures listed are the ones the starter notes have', () => {
  for (const name of Object.keys(NEW)) {
    const seed = SEED_EXERCISES.find(e => e.name === name);
    if (seed && seed.image) assert.deepStrictEqual(C.clipNamed(name).stock.map(s => s[0]), seed.image, name);
  }
});

check('T3 the user\'s own picture comes first, even beside a starter picture; so does a muscle map', () => {
  for (const name of Object.keys(NEW)) {
    assert.ok(C.clipFor(note(name)), name);
    for (const own of ['Photos/me.jpg', `[[Attachments/${name}/${name} 2026-12-01.jpg]]`, 'https://example.invalid/me.jpg', [pics(name)[0], 'Photos/me.jpg']]) assert.strictEqual(C.clipFor(note(name, own)), null, `${name}: ${own}`);
    assert.strictEqual(C.clipFor({ name, fm: { motion: 'squat' } }), null, name);
  }
});

check('T4 bench dips under either name; dips on a bar never', () => {
  const dips = C.clipNamed('Tricep Dips');
  assert.ok(dips); assert.strictEqual(C.clipNamed('Bench Dips'), dips); assert.strictEqual(C.clipNamed('  bench  DIPS '), dips);
  assert.ok(C.clipFor(note('Bench Dips', pics('Tricep Dips'))));
  const bar = SEED_EXERCISES.find(e => e.name === 'Straight-bar Dips'); assert.ok(bar && bar.image.length);
  for (const image of [undefined, bar.image, pics('Tricep Dips')]) assert.strictEqual(C.clipFor(note('Straight-bar Dips', image)), null);
  for (const n of ['Dips', 'Bar Dips', 'Parallel Bar Dips', 'Straight Bar Dips', 'Ring Dips']) assert.strictEqual(C.clipNamed(n), null, n);
});

check('T5 the thirteen keep their v1 address, usual and large', () => {
  for (const [name, key] of Object.entries(OLD)) {
    const c = C.clipNamed(name); assert.strictEqual(c.key, key);
    for (const b of BODIES) {
      for (const t of THEMES) assert.strictEqual(C.sheetFor(c, { exerciseBody: b }, t).url, `${REPO}v1/${key}-${b}-${t}.webp`);
      const l = C.largeSheetFor(c, { exerciseBody: b });
      if (l) assert.strictEqual(l.url, `${REPO}v1/${key}-${b}-dark-large.webp`);
    }
  }
});

check('T5 a copy already on the device is used as it is, offline too; a new clip is kept beside it as v2', async () => {
  const plugin = { app: { vault: X.vault() }, settings: { gymFolder: 'Gym' } }, files = plugin.app.vault.files, dir = 'Gym/Attachments/Exercise clips/';
  net.mode = 'fail';
  for (const name of Object.keys(OLD)) {
    const c = C.clipNamed(name), sheets = THEMES.map(t => C.sheetFor(c, {}, t)).concat(C.largeSheetFor(c, {}) || []);
    for (const s of sheets) {
      const p = dir + s.file.replace('.webp', '.v1.webp');
      files.set(p, { path: p, stat: { size: s.bytes } });
      assert.strictEqual((await S.fetchSheet(plugin, s)).path, p);
    }
  }
  assert.deepStrictEqual(net.asked, [], 'nothing is downloaded again');
  net.mode = 'ok';
  const plank = C.sheetFor(C.clipNamed('Plank'), {}, 'dark');
  assert.strictEqual((await S.fetchSheet(plugin, plank)).path, dir + 'plank-male-dark.v2.webp');
  assert.deepStrictEqual(net.asked, [`${REPO}v2/plank-male-dark.webp`]);
});

check('T6 no other exercise starts or stops showing a clip', () => {
  const v3 = ['Barbell Deadlift', 'Barbell Bench Press', 'Barbell Squat', 'Barbell Floor Press'];   // exercise-clips-barbell.test.cjs
  const v4 = ['Pull-ups', 'Push-ups', 'Kettlebell Swing', 'Kettlebell Push Press', 'Seated Cable Row', 'Turkish Get-Up'];   // exercise-clips-six.test.cjs
  const should = new Set([...Object.keys(OLD), ...Object.keys(NEW), ...v3, ...v4]);
  assert.strictEqual(Object.keys(C.CLIPS).length, 35);
  for (const e of SEED_EXERCISES) assert.strictEqual(!!C.clipNamed(e.name), should.has(e.name), e.name);
  /* names in the plan library that share a word with a clip */
  for (const n of ['Alternating Push-up Plank', 'Bear Plank to Inchworm & T-spine Rotation', 'Plank Hip Rotation', 'Bodyweight Squat', 'Jump Squat', 'Pistol Squat Progression', 'Spanish Squat', 'Double Kettlebell Front Squat',
    'Kettlebell Narrow Squat', 'Kettlebell Row', 'Renegade Row', 'Inverted Rows', 'Rowing Machine', 'Kettlebell Press', 'Kettlebell Floor Press', 'Dumbbell Push Press', 'Dumbbell Front Raise', 'Dumbbell Floor Fly',
    'Kettlebell Curl', 'Hammer Curls', 'McGill Curl-up', 'Leg Curl', 'Chin Tucks', 'Calf Raises', 'Kettlebell Single-leg Deadlift', 'Kettlebell Suitcase Deadlift', 'Dumbbell Tricep Kickback', 'Negative Pull-ups', 'Hanging Knee Raise']) assert.strictEqual(C.clipNamed(n), null, n);
});

const PLAN = '## Day A (any)\n\n- Tricep Dips | 3 x 10\n- Straight-bar Dips | 3 x 5\n';
const boot = () => H.boot({ exercises: Object.keys(NEW).concat('Straight-bar Dips').map(n => H.ex(n, { image: NEW[n] ? pics(n) : [FED + 'Parallel_Bar_Dip/0.jpg', FED + 'Parallel_Bar_Dip/1.jpg'] })), planBody: PLAN,
  settings: { skin: 'apex' }, app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
const open = async (b, name) => { b.ctx.nav('exercise', { exercise: name }); see(); await settle(); return H.page(b.ctx); };

check('T7 the exercise page shows each of the twelve, and dips on a bar keep their photos', async () => {
  const b = await boot();
  for (const name of Object.keys(NEW)) {
    const c = (await open(b, name)).querySelector('.gv-clip-stage').querySelector('canvas');
    assert.ok(c, name); assert.strictEqual(c.getAttribute('aria-label'), name);
  }
  net.asked.length = 0;
  const page = await open(b, 'Straight-bar Dips');
  assert.strictEqual(page.querySelector('.gv-clip-card'), null); assert.strictEqual(page.querySelectorAll('.gv-media-img').length, 2); assert.deepStrictEqual(net.asked, []);
  b.ctx.nav('dashboard');
});

check('T7 a clip that cannot be had (the address is not there yet): the photos, for every one of the twelve', async () => {
  net.mode = 'fail';
  const b = await boot();
  for (const name of Object.keys(NEW)) {
    const page = await open(b, name);
    assert.strictEqual(page.querySelector('.gv-clip-stage').querySelector('canvas'), null, name);
    assert.deepStrictEqual(page.querySelector('.gv-clip-stage').querySelectorAll('img').map(i => i.getAttribute('src')), pics(name), name);
  }
  b.ctx.nav('dashboard');
});

check('T7 full screen asks for a large sheet only where there is one', async () => {
  for (const [name, [key, large]] of Object.entries(NEW)) {
    net.asked.length = 0;
    const plugin = { settings: { gymFolder: 'Gym', animateMedia: true }, app: { vault: X.vault() } }, clip = C.clipNamed(name); assert.ok(clip, name);
    openMediaViewer(plugin.app, { name, frames: [], skin: 'apex', settings: plugin.settings, clip: { plugin, clip } }); await settle();
    const m = H.modals.pop();
    assert.ok(m.contentEl.querySelector('canvas'), name);
    assert.deepStrictEqual(net.asked, [`${REPO}v2/${key}-male-dark.webp`].concat(large ? `${REPO}v2/${key}-male-dark-large.webp` : []), name);
    m.close(); await settle();
  }
});

X.run('exercise clips v2');
