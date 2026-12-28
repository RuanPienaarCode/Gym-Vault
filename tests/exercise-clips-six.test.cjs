'use strict';
/* SIX MORE CLIPS, published as v4, with 24 pictures on a 4 x 6 sheet: Pull-ups, Push-ups, Kettlebell Swing, Kettlebell Push
   Press, Seated Cable Row and Turkish Get-Up. The rules every clip shares are in exercise-clips.test.cjs.

   C1  each clip's own shape: pictures, columns, rows, step, pause and still, wherever a picture is cut from a sheet
   C2  the 29 clips that were already there: shape, timing, still and address exactly as before
   C3  name to clip; look-alikes keep what they had
   C4  both bodies, both themes, the large sheet, from the v4 address
   C5  Pull-ups and Push-ups: the clip first, a button to the Muscle Map and back; the map when the clip cannot be had
   C6  Kettlebell Swing: ahead of the one-arm photos, in lists too; a picture of the user's own still wins
   (C7 and C8, the library and people's own notes: exercise-clips-six-library.test.cjs) */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, drawn, see, settle, frameOf, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { openMediaViewer } = require(path.join(H.SRC, 'media-viewer'));
const { SEED_EXERCISES } = require(path.join(H.SRC, 'seed'));

const REPO = 'https://raw.githubusercontent.com/RuanPienaarCode/gym-vault-clips/';
const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const BODIES = ['male', 'female'], THEMES = ['dark', 'light'];
/* name: [key, stepMs, dwellMs, still] */
const NEW = {
  'Pull-ups': ['pullup', 50, 205, 23],
  'Push-ups': ['pushup', 50, 205, 23],
  'Kettlebell Swing': ['swing', 50, 205, 23],
  'Kettlebell Push Press': ['pushpress', 50, 1150, 0],
  'Seated Cable Row': ['cablerow', 50, 205, 23],
  'Turkish Get-Up': ['getup', 200, 500, 15],
};
const note = (name, fm, body) => ({ name, fm: fm || {}, body: body || '', file: { path: `Gym/Exercises/${name}.md` } });
const keyFor = (name, fm) => { const c = C.clipFor(note(name, fm), () => 1); return c && c.key; };

check('C1 the six have 24 pictures, 4 across and 6 down, with their own step, pause and still', () => {
  for (const [name, [key, stepMs, dwellMs, still]] of Object.entries(NEW)) {
    const c = C.clipNamed(name);
    assert.ok(c, name);
    assert.deepStrictEqual([c.key, c.frames, c.cols, c.rows, c.stepMs, c.dwellMs, c.still, c.play], [key, 24, 4, 6, stepMs, dwellMs, still, 'there-and-back'], name);
    const seq = C.sequence(c);
    assert.strictEqual(seq.length, 46, name);
    assert.deepStrictEqual([seq[0], seq[23], seq[24], seq[45]], [0, 23, 22, 1], name);
    assert.strictEqual(C.holdMs(c, 22), stepMs, name);
    assert.strictEqual(C.holdMs(c, 23), stepMs + dwellMs, name);
    assert.strictEqual(C.holdMs(c, 11), stepMs, name + ': the middle of the sheet is not the far end');
    const s = C.sheetFor(c, {}, 'dark');
    assert.deepStrictEqual([s.width, s.height], [c.w * 4, c.h * 6], name);
    assert.deepStrictEqual(C.cell(s, 15), [3 * c.w, 3 * c.h], name);
    assert.deepStrictEqual(C.cell(s, 23), [3 * c.w, 5 * c.h], name);
  }
});

/* key: [stepMs, dwellMs, still, play, version], as published */
const BEFORE = `deadlift 105 150 11 tab v1|revlunge 105 150 11 tab v1|slbridge 105 150 11 tab v1|bandwalk 105 100 5 tab v1|deadbug 125 250 11 tab v1
suitcase 110 0 0 loop v1|boxsquat 105 150 11 tab v1|stepup 105 150 0 tab v1|sts 105 150 11 tab v1|calf 105 300 11 tab v1
sideplank 105 2500 11 tab v1|birddog 110 1500 11 tab v1|farmer 110 0 0 loop v1|rdl 105 150 11 tab v2|row 105 150 11 tab v2
press 105 150 11 tab v2|curl 105 150 11 tab v2|latraise 105 150 11 tab v2|plank 105 2500 11 tab v2|bulgarian 105 150 11 tab v2
chinup 105 150 11 tab v2|ohtri 105 150 11 tab v2|dips 105 150 11 tab v2|gobletsquat 105 150 11 tab v2|floorpress 105 600 0 tab v2
bbdeadlift 105 150 11 tab v3|bbbench 105 150 11 tab v3|bbsquat 105 150 11 tab v3|bbfloor 105 600 0 tab v3`.split(/[|\n]/).map(l => l.split(' '));

check('C2 the 29 that were there: 12 pictures on 4 x 3, the same order, times, still and address', () => {
  assert.strictEqual(BEFORE.length, 29);
  assert.strictEqual(Object.keys(C.CLIPS).length, 35);
  const up = Array.from({ length: 12 }, (_, i) => i);
  for (const [key, stepMs, dwellMs, still, play, version] of BEFORE) {
    const c = C.CLIPS[key], loop = play === 'loop';
    assert.deepStrictEqual([c.stepMs, c.dwellMs, c.still, c.play, c.version], [+stepMs, +dwellMs, +still, loop ? 'loop' : 'there-and-back', version], key);
    assert.deepStrictEqual(C.sequence(c), loop ? up : up.concat(up.slice(1, -1).reverse()), key);
    assert.deepStrictEqual(up.map(f => C.holdMs(c, f)), up.map(f => +stepMs + (!loop && f === 11 ? +dwellMs : 0)), key);
    for (const b of BODIES) for (const t of THEMES) {
      const s = C.sheetFor(c, { exerciseBody: b }, t);
      assert.strictEqual(s.url, `${REPO}${version}/${key}-${b}-${t}.webp`);
      assert.deepStrictEqual([s.width, s.height], [c.w * 4, c.h * 3], key);
      assert.deepStrictEqual(up.map(f => C.cell(s, f)), up.map(f => [(f % 4) * c.w, Math.floor(f / 4) * c.h]), key);
    }
  }
});

check('C3 each of the six answers to its own name, and to the names the app already takes as the same exercise', () => {
  for (const [name, [key]] of Object.entries(NEW)) assert.strictEqual(keyFor(name), key, name);
  for (const name of ['Pull-up', 'Pullups', 'Pullup', ' pull-ups ']) assert.strictEqual(keyFor(name), 'pullup', name);
  assert.strictEqual(keyFor('Push-up'), 'pushup');
});

check('C3 the look-alikes keep what they had', () => {
  assert.strictEqual(keyFor('Chin-ups'), 'chinup');
  assert.strictEqual(keyFor('One-arm Dumbbell Row'), 'row');
  assert.strictEqual(keyFor('Standing Dumbbell Press'), 'press');
  for (const name of ['Pike Push-ups', 'Close-grip Push-ups', 'Handstand Push-ups', 'Explosive High Pull-ups', 'Scapular Pull-ups', 'Negative Pull-ups', 'Archer Pull-ups', 'Muscle-ups',
    'One-arm Kettlebell Swing', 'Kettlebell Swings', 'Kettlebell Row', 'Seated Row', 'Cable Row', 'Renegade Row', 'Inverted Rows', 'Push Press', 'Dumbbell Push Press', 'Kettlebell Press', 'Get-Up', 'Turkish Get Up', 'Pushups']) assert.strictEqual(C.clipNamed(name), null, name);
});

check('C4 both bodies and both themes, and a large dark sheet for full screen, all from v4', () => {
  for (const [name, [key]] of Object.entries(NEW)) {
    const c = C.clipNamed(name);
    for (const b of BODIES) for (const t of THEMES) {
      const s = C.sheetFor(c, { exerciseBody: b }, t);
      assert.strictEqual(s.url, `${REPO}v4/${key}-${b}-${t}.webp`);
      assert.ok(Number.isInteger(s.bytes) && s.bytes > 50000, s.file);
    }
    for (const b of BODIES) {
      const s = C.largeSheetFor(c, { exerciseBody: b });
      assert.ok(s, name);
      assert.strictEqual(s.url, `${REPO}v4/${key}-${b}-dark-large.webp`);
      assert.deepStrictEqual([s.width, s.height], [s.w * 4, s.h * 6], name);
      assert.ok(s.width * s.height < 16e6, s.file + ': an older iPhone may not draw more than 16 million pixels');
    }
  }
  assert.deepStrictEqual(Object.values(C.CLIPS).filter(c => c.version === 'v4').map(c => c.name).sort(), Object.keys(NEW).sort());
});

check('C5/C6 a Muscle Map by name gives way for Pull-ups and Push-ups only; the note\'s own map and picture still win', () => {
  for (const name of ['Pull-ups', 'Push-ups', 'Kettlebell Swing', 'Turkish Get-Up']) {
    const seed = SEED_EXERCISES.find(e => e.name === name);
    assert.strictEqual(keyFor(name, { image: seed.image }), NEW[name][0], name + ': the starter photos give way');
    for (const own of ['Photos/me.jpg', 'https://example.invalid/me.jpg', ['Photos/me.jpg'].concat(seed.image)]) assert.strictEqual(C.clipFor(note(name, { image: own }), () => 1234), null, `${name}: ${own}`);
  }
  assert.strictEqual(keyFor('Pull-ups', { motion: 'pull-up' }), null, 'a map the note asks for itself');
  assert.strictEqual(keyFor('Push-ups', { motion: 'squat' }), null);
  assert.strictEqual(keyFor('Chin-ups', { motion: 'pull-up' }), null);
  assert.strictEqual(C.clipFor(note('Bodyweight Squat')), null);
});

check('C6 starter photos stored for offline use, by their exact size, are still the starter\'s', () => {
  for (const [name, dir, sizes] of [['Pull-ups', 'Pullups', [42281, 40018]], ['Push-ups', 'Pushups', [66786, 64283]], ['Kettlebell Swing', 'One-Arm_Kettlebell_Swings', [35521, 35451]], ['Turkish Get-Up', 'Kettlebell_Turkish_Get-Up_Squat_style', [36960, 36787]]]) {
    const paths = [0, 1].map(i => `Gym/Attachments/${name}/${i}.jpg`);
    assert.strictEqual(C.clipFor(note(name, { image: paths }), v => sizes[v === paths[0] ? 0 : 1]).key, NEW[name][0], name);
    assert.strictEqual(C.clipFor(note(name, { image: paths }), () => 12), null, name);
    assert.ok(C.CLIPS[NEW[name][0]].stock.some(([u]) => u === `${FED}${dir}/0.jpg`), name);
  }
});

/* ---- the pages ---- */
const exercises = () => Object.keys(NEW).concat('Chin-ups').map(n => { const seed = SEED_EXERCISES.find(e => e.name === n) || {}; return H.ex(n, { image: seed.image }); });
const boot = (settings, plan) => H.boot({ exercises: exercises(), planBody: plan || '## Day A (any)\n\n- Pull-ups | 3 x 5\n',
  settings: Object.assign({ skin: 'apex' }, settings || {}), app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
const q = (b, s) => H.page(b.ctx).querySelector(s);
const button = (root, label) => H.byLabel(root, label);
const open = async (b, name) => { b.ctx.nav('exercise', { exercise: name }); see(); await settle(); };
const top = () => H.modals[H.modals.length - 1].contentEl;

check('C1 the exercise page plays each new clip at its own pace, and holds its far end', async () => {
  const b = await boot();
  for (const [name, [, stepMs, dwellMs]] of Object.entries(NEW)) {
    const c = C.clipNamed(name);
    drawn.length = 0;
    await open(b, name);
    assert.ok(q(b, '.gv-clip-stage canvas, .gv-clip-stage').querySelector('canvas'), name);
    const last = () => frameOf(c, drawn[drawn.length - 1]);
    const seq = C.sequence(c), from = seq.indexOf(c.still);   // it starts on the still and goes on from there
    assert.strictEqual(last(), c.still, name);
    for (let i = from; i < from + seq.length; i++) {
      const hold = stepMs + (seq[i % seq.length] === 23 ? dwellMs : 0), next = seq[(i + 1) % seq.length];
      H.advance(hold - 1); assert.strictEqual(last(), seq[i % seq.length], `${name}: held on picture ${seq[i % seq.length]}`);
      H.advance(1); assert.strictEqual(last(), next, `${name}: on to picture ${next}`);
    }
    b.ctx.nav('dashboard');
  }
});

check('C1 reduced motion holds each new clip on its still', async () => {
  X.reduceMotion();
  const b = await boot();
  for (const [name, [, , , still]] of Object.entries(NEW)) {
    drawn.length = 0;
    await open(b, name);
    H.advance(5000);
    assert.deepStrictEqual(drawn.map(d => frameOf(C.clipNamed(name), d)), [still], name);
    b.ctx.nav('dashboard');
  }
});

check('C5 exercise page: the clip, a button to the Muscle Map, and the way back', async () => {
  const b = await boot();
  for (const name of ['Pull-ups', 'Push-ups']) {
    await open(b, name);
    assert.ok(q(b, '.gv-clip-stage').querySelector('canvas'), name);
    assert.strictEqual(q(b, '.gv-mm-card'), null, name + ': one picture at a time');
    const to = button(H.page(b.ctx), 'Show the muscle map');
    assert.ok(to, name); assert.ok(to.classList.contains('gv-clip-switch') && to.classList.contains('gv-btn'));
    H.click(to); await settle();
    assert.ok(q(b, '.gv-mm-card'), name); assert.strictEqual(q(b, '.gv-clip-card'), null, name);
    const back = button(H.page(b.ctx), 'Show the 3D clip');
    H.click(back); see(); await settle();
    assert.ok(q(b, '.gv-clip-stage').querySelector('canvas'), name); assert.strictEqual(q(b, '.gv-mm-card'), null, name);
    b.ctx.nav('dashboard'); await settle();
    assert.strictEqual(X.imgs.live.length, 0, name); assert.strictEqual(H.liveIntervals(), 0, name);
  }
  await open(b, 'Kettlebell Swing');
  assert.strictEqual(button(H.page(b.ctx), 'Show the muscle map'), undefined, 'no map for the swing, no button');
  b.ctx.nav('dashboard');
});

check('C5 exercise page: a clip that cannot be had leaves the Muscle Map, with no button to it', async () => {
  net.mode = 'fail';
  const b = await boot();
  for (const name of ['Pull-ups', 'Push-ups']) {
    await open(b, name);
    for (const turn of ['at once', 'on the next visit']) {
      assert.ok(q(b, '.gv-mm-card'), `${name} ${turn}`);
      assert.strictEqual(q(b, '.gv-clip-card'), null, `${name} ${turn}`);
      assert.strictEqual(button(H.page(b.ctx), 'Show the 3D clip'), undefined, `${name} ${turn}`);
      b.ctx.nav('dashboard'); await open(b, name);
    }
    b.ctx.nav('dashboard');
  }
});

check('C5 the viewer: clip, Muscle Map and back, and the Photos button beside them', async () => {
  const b = await boot();
  await open(b, 'Pull-ups');
  H.click(q(b, '.gv-clip-stage')); await settle();
  assert.strictEqual(top().querySelector('canvas').getAttribute('aria-label'), 'Pull-ups');
  H.click(button(top(), 'Show the muscle map')); await settle();
  assert.strictEqual(top().querySelector('.gv-mv-tag').textContent, 'Muscle map');
  assert.ok(top().querySelector('.gv-mv-stage').classList.contains('gv-mv-is-map'));
  H.click(button(top(), 'Show the original photos'));
  assert.strictEqual(top().querySelector('.gv-mv-tag').textContent, 'view 1');
  H.click(button(top(), 'Show the 3D clip')); await settle();
  assert.strictEqual(top().querySelector('.gv-mv-tag').textContent, 'Movement');
  assert.ok(top().querySelector('canvas'));
  H.modals.pop().close(); b.ctx.nav('dashboard');
});

check('C5 the viewer: a clip that fails there turns into the Muscle Map', async () => {
  net.mode = 'fail';
  const plugin = { settings: {}, app: { vault: X.vault() } }, ex = H.ex('Pull-ups');
  const motion = require(path.join(H.SRC, 'motion-library')).motionFor(ex);
  const m = openMediaViewer({}, { name: 'Pull-ups', frames: [], settings: {}, clip: { plugin, clip: C.clipNamed('Pull-ups') }, muscleMap: { ex, motion } });
  await settle();
  assert.strictEqual(top().querySelector('.gv-mv-tag').textContent, 'Muscle map');
  assert.strictEqual(button(top(), 'Show the 3D clip'), undefined);
  H.modals.pop(); m.close();
});

const live = async b => {
  const p = b.ctx.activePlan();
  b.ctx.startGuided(p, p.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  see(); await settle();
};

check('C5 the set screen: the clip, and the Muscle Map one tap further; the map in the frame when the clip cannot be had', async () => {
  let b = await boot();
  await live(b);
  assert.ok(q(b, '.gv-session-frame').querySelector('canvas'));
  assert.strictEqual(q(b, '.gv-session-mmframe'), null);
  H.click(q(b, '.gv-session-frame')); await settle();
  assert.ok(button(top(), 'Show the muscle map'));
  H.modals.pop().close(); b.ctx.nav('dashboard');
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  net.mode = 'fail';
  b = await boot();
  await live(b);
  assert.ok(q(b, '.gv-session-mmframe'), 'the map, as today');
  assert.strictEqual(H.page(b.ctx).querySelectorAll('.gv-session-frame').length, 1);
  b.ctx.nav('dashboard'); H.advance(5000); await settle();   // the set screen's clip lets go at its next step
  assert.strictEqual(X.imgs.live.length, 0);
});

check('C5 the library preview: the clip, and a button to the Muscle Map and back', async () => {
  const b = await boot();
  const { openPreview } = require(path.join(H.SRC, 'exercise-preview-sheet'));
  const m = openPreview(b.ctx.app, { ctx: b.ctx, ex: H.ex('Push-ups') });
  see(); await settle();
  assert.ok(m.contentEl.querySelector('canvas'));
  H.click(button(m.contentEl, 'Show the muscle map')); await settle();
  assert.ok(m.contentEl.querySelector('.gv-pv-map')); assert.strictEqual(m.contentEl.querySelector('.gv-clip-stage'), null);
  H.click(button(m.contentEl, 'Show the 3D clip')); see(); await settle();
  assert.ok(m.contentEl.querySelector('canvas')); assert.strictEqual(m.contentEl.querySelector('.gv-pv-map'), null);
  m.close(); b.ctx.nav('dashboard');
});

check('C5 the library preview: a clip that fails, with no photos and no map, still says so', async () => {
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  net.mode = 'fail';
  const b = await boot();
  const { openPreview } = require(path.join(H.SRC, 'exercise-preview-sheet'));
  for (const name of ['Kettlebell Swing', 'Dead Bug']) {
    const m = openPreview(b.ctx.app, { ctx: b.ctx, ex: H.ex(name) });
    see(); await settle();
    assert.ok(m.contentEl.textContent.includes('No pictures yet.'), name);
    m.close();
  }
  b.ctx.nav('dashboard');
});

/* sheets already on the device, as the store keeps them */
const keep = (vault, key) => { const p = `Gym/Attachments/Exercise clips/${key}-male-dark.v4.webp`; vault.files.set(p, { path: p, stat: { size: C.CLIPS[key].bytes['male-dark'] } }); };

check('C6 lists: the swing shows the clip\'s still over the one-arm photo, once its sheet is here', async () => {
  const b = await boot();
  const slot = name => { b.ctx.nav('exercises'); return H.page(b.ctx).querySelectorAll('.gv-exl-row').find(r => r.textContent.includes(name)).querySelector('.gv-exl-pic'); };
  let pic = slot('Kettlebell Swing'); await settle();
  assert.ok(pic.querySelector('img'), 'no sheet yet: the photo'); assert.strictEqual(pic.querySelector('canvas'), null);
  keep(b.ctx.app.vault, 'swing'); keep(b.ctx.app.vault, 'pullup');
  b.ctx.nav('dashboard'); pic = slot('Kettlebell Swing'); await settle();
  assert.ok(pic.querySelector('canvas'), 'the still'); assert.ok(pic.querySelector('.gv-still-on').querySelector('img'), 'the photo under it, which styles.css hides');
  assert.strictEqual(frameOf(C.CLIPS.swing, drawn.filter(d => d[3]).pop()), 23);
  assert.ok(slot('Pull-ups').querySelector('img'), 'the others keep their photo, as every clip does');
  assert.strictEqual(net.asked.length, 0);
  b.ctx.nav('dashboard');
});

check('C6 lists: the swing falls back to its photo when the theme turns to one with no sheet here', async () => {
  const b = await boot();
  keep(b.ctx.app.vault, 'swing');
  b.ctx.nav('exercises');
  const pic = H.page(b.ctx).querySelectorAll('.gv-exl-row').find(r => r.textContent.includes('Kettlebell Swing')).querySelector('.gv-exl-pic');
  await settle();
  assert.ok(pic.querySelector('canvas'));
  X.theme(false); await settle();
  assert.strictEqual(pic.querySelector('canvas'), null);
  assert.ok(pic.querySelector('img'), 'the photo, not a bare icon');
  b.ctx.nav('dashboard');
});

check('C6 lists: a swing row built before its sheet arrived takes the still when it is refreshed', async () => {
  const b = await boot();
  b.ctx.nav('exercises');
  const pic = H.page(b.ctx).querySelectorAll('.gv-exl-row').find(r => r.textContent.includes('Kettlebell Swing')).querySelector('.gv-exl-pic');
  await settle();
  assert.strictEqual(pic.querySelector('canvas'), null);
  keep(b.ctx.app.vault, 'swing');
  X.theme(true); await settle();   // the redraw a theme change or a returning row asks for
  assert.ok(pic.querySelector('canvas'));
  b.ctx.nav('dashboard');
});

check('C6 plan cards: a photo that fails under the still leaves the type icon, never an empty box', async () => {
  const b = await H.boot({ exercises: [H.ex('Kettlebell Swing', { image: SEED_EXERCISES.find(e => e.name === 'Kettlebell Swing').image })],
    planBody: '## Day A (any)\n\n- Kettlebell Swing | 3 x 10\n',
    settings: { skin: 'apex' }, app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
  keep(b.ctx.app.vault, 'swing');
  b.ctx.nav('plans'); see(); await settle();
  const slot = H.page(b.ctx).querySelector('.gv-plan-card').querySelector('.gv-plan-slot');
  H.fire(slot.querySelector('img'), 'error');
  X.theme(false); await settle();
  assert.strictEqual(slot.querySelector('canvas'), null);
  assert.ok(slot.querySelector('.gv-ico'));
  b.ctx.nav('dashboard');
});

check('C6 plan cards: the swing keeps the card, with its still over its own photo', async () => {
  const own = 'https://example.com/squat.jpg';
  const b = await H.boot({ exercises: [H.ex('Kettlebell Swing', { image: SEED_EXERCISES.find(e => e.name === 'Kettlebell Swing').image }), H.ex('Goblet Squat', { image: own })],
    planBody: '## Day A (any)\n\n- Kettlebell Swing | 3 x 10\n- Goblet Squat | 3 x 8\n',
    settings: { skin: 'apex' }, app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
  keep(b.ctx.app.vault, 'swing');
  b.ctx.nav('plans'); see(); await settle();
  const slot = H.page(b.ctx).querySelector('.gv-plan-card').querySelector('.gv-plan-slot');
  assert.ok(slot.querySelector('canvas'), 'the swing still');
  assert.ok(!String((slot.querySelector('img') || { getAttribute: () => '' }).getAttribute('src')).includes('squat'), 'never the next exercise\'s photo');
  b.ctx.nav('dashboard');
});

check('C5 the viewer: from the Muscle Map, Photos and back returns to the Muscle Map', async () => {
  const b = await boot();
  await open(b, 'Push-ups');
  H.click(button(H.page(b.ctx), 'Show the muscle map')); await settle();
  const photos = H.page(b.ctx).querySelectorAll('button').find(x => x.textContent.trim() === 'Photos');
  assert.ok(photos, H.page(b.ctx).querySelectorAll('button').map(x => x.textContent).join('|'));
  H.click(photos); await settle();
  H.click(top().querySelectorAll('.gv-mv-mode').find(x => !x.classList.contains('gv-clip-switch'))); await settle();
  assert.strictEqual(top().querySelector('.gv-mv-tag').textContent, 'Muscle map');
  H.modals.pop().close(); b.ctx.nav('dashboard');
});

check('C5 the library preview: once the clip has failed, the map offers no button to it', async () => {
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  net.mode = 'fail';
  const b = await boot();
  const { openPreview } = require(path.join(H.SRC, 'exercise-preview-sheet'));
  const m = openPreview(b.ctx.app, { ctx: b.ctx, ex: H.ex('Pull-ups', { image: SEED_EXERCISES.find(e => e.name === 'Pull-ups').image }) });
  see(); await settle();
  H.click(button(m.contentEl, 'Show the muscle map')); await settle();
  assert.ok(m.contentEl.querySelector('.gv-pv-map'));
  assert.strictEqual(button(m.contentEl, 'Show the 3D clip'), undefined);
  m.close(); b.ctx.nav('dashboard');
});

check('C5 a clip that fails while it has the keys leaves them on the Muscle Map, not nowhere', async () => {
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  net.mode = 'fail';
  const b = await boot();
  b.ctx.nav('exercise', { exercise: 'Pull-ups' });
  /* the fake page's focus() does nothing: record the calls, and say where the keys are */
  const stage = q(b, '.gv-clip-stage'), proto = Object.getPrototypeOf(stage), real = proto.focus, focused = [];
  proto.focus = function () { focused.push(this); };
  H.document.activeElement = stage;
  try {
    see(); await settle();
    assert.ok(focused.includes(q(b, '.gv-mm-stage')));
  } finally { proto.focus = real; H.document.activeElement = null; }
  b.ctx.nav('dashboard');
});

X.run('exercise clips six');
