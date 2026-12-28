'use strict';
/* THE FOUR BARBELL LIFTS: in the built-in library, each with its own clip published as v3. The rules every clip shares are in
   exercise-clips.test.cjs; here is what is particular to these four.

   B1  each name plays its own clip: both bodies, both themes, from the v3 address
   B2  full screen: a large sheet for the squat and the deadlift, none for the two presses
   B3  no picture of their own: the clip; the user's own picture or a muscle map wins
   B4  a name that only looks like one of them shows what it showed before
   B7  on the real pages: the clip; when it cannot be had, what a note without a picture shows    The library entries and people's own notes (B5, B6) are in barbell-library.test.cjs. */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, see, settle, drawn, frameOf, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { openMediaViewer } = require(path.join(H.SRC, 'media-viewer'));

const REPO = 'https://raw.githubusercontent.com/RuanPienaarCode/gym-vault-clips/';
const BODIES = ['male', 'female'], THEMES = ['dark', 'light'];
/* name: [key, has a large sheet] */
const NEW = {
  'Barbell Deadlift': ['bbdeadlift', true],
  'Barbell Bench Press': ['bbbench', false],
  'Barbell Squat': ['bbsquat', true],
  'Barbell Floor Press': ['bbfloor', false],
};
const note = (name, fm) => ({ name, fm: fm || {}, file: { path: `Gym/Exercises/${name}.md` } });

check('B1 each plays its own clip, both bodies and both themes, from the v3 address', () => {
  for (const [name, [key]] of Object.entries(NEW)) {
    const c = C.clipFor(note(name));
    assert.ok(c, name); assert.strictEqual(c.key, key, name);
    for (const b of BODIES) for (const t of THEMES) {
      const s = C.sheetFor(c, { exerciseBody: b }, t);
      assert.strictEqual(s.url, `${REPO}v3/${key}-${b}-${t}.webp`);
      assert.ok(Number.isInteger(s.bytes) && s.bytes > 50000, s.file);
    }
  }
  assert.deepStrictEqual(Object.values(C.CLIPS).filter(c => c.version === 'v3').map(c => c.name).sort(), Object.keys(NEW).sort(), 'and no other clip moved to v3');
  assert.strictEqual(C.CLIPS.bbfloor.still, 0, 'the floor press starts at the top: its still is frame 0');
});

check('B2 full screen: a large sheet in both bodies for the squat and the deadlift, none for the presses', () => {
  for (const [name, [key, large]] of Object.entries(NEW)) for (const b of BODIES) {
    const s = C.largeSheetFor(C.clipNamed(name) || {}, { exerciseBody: b });
    if (large) { assert.ok(s, name); assert.strictEqual(s.url, `${REPO}v3/${key}-${b}-dark-large.webp`); } else assert.strictEqual(s, null, name);
  }
});

check('B3 a note with no picture shows the clip; the user\'s own picture or muscle map comes first', () => {
  for (const [name, [key]] of Object.entries(NEW)) {
    for (const fm of [{}, { image: '' }, { image: [] }, { image: null }]) assert.strictEqual((C.clipFor(note(name, fm)) || {}).key, key, name);
    for (const own of ['Photos/me.jpg', `[[Attachments/${name}/${name} 2026-12-01.jpg]]`, 'https://example.invalid/me.jpg', 'Gym/Attachments/x/0.jpg']) assert.strictEqual(C.clipFor(note(name, { image: own }), () => 1234), null, `${name}: ${own}`);
    assert.strictEqual(C.clipFor(note(name, { motion: 'squat' })), null, name);
  }
});

check('B4 the look-alikes keep exactly what they had', () => {
  const had = { 'Kettlebell Deadlift': 'deadlift', 'Romanian Deadlift': 'rdl', 'Goblet Squat': 'gobletsquat', 'Dumbbell Floor Press': 'floorpress' };
  for (const [name, key] of Object.entries(had)) assert.strictEqual(C.clipNamed(name).key, key, name);
  for (const name of ['Bodyweight Squat', 'Deadlift', 'Squat', 'Bench Press', 'Floor Press', 'Barbell Press', 'Barbell Row', 'Barbell Romanian Deadlift', 'Barbell Front Squat', 'Barbell Box Squat', 'Incline Barbell Bench Press', 'Kettlebell Floor Press']) assert.strictEqual(C.clipNamed(name), null, name);
});

const boot = () => H.boot({ exercises: Object.keys(NEW).map(n => H.ex(n)), planBody: '## Day A (any)\n\n- Barbell Squat | 3 x 5\n',
  settings: { skin: 'apex' }, app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
const open = async (b, name) => { b.ctx.nav('exercise', { exercise: name }); see(); await settle(); return H.page(b.ctx); };

check('B7 the exercise page shows each clip', async () => {
  const b = await boot();
  for (const name of Object.keys(NEW)) {
    const c = (await open(b, name)).querySelector('.gv-clip-stage').querySelector('canvas');
    assert.ok(c, name); assert.strictEqual(c.getAttribute('aria-label'), name);
  }
  b.ctx.nav('dashboard');
});

check('B7 a clip that cannot be had: the type icon in its box, then the page as a note without a picture has it', async () => {
  net.mode = 'fail';
  const b = await boot();
  for (const name of Object.keys(NEW)) {
    const first = await open(b, name);
    assert.strictEqual(first.querySelectorAll('canvas').length, 0, name);
    assert.strictEqual(first.querySelectorAll('img').length, 0, name + ': no broken picture');
    assert.ok(first.querySelector('.gv-clip-wait').children.length, name + ': something fills the box');
    b.ctx.nav('dashboard');
    assert.strictEqual((await open(b, name)).querySelector('.gv-clip-card'), null, name);
  }
  b.ctx.nav('dashboard');
});

check('B7 reduced motion: the floor press holds its top, frame 0; the others their frame 11', async () => {
  X.reduceMotion();
  const b = await boot();
  for (const name of Object.keys(NEW)) {
    drawn.length = 0;
    await open(b, name);
    assert.ok(drawn.length, name);
    assert.strictEqual(frameOf(C.clipNamed(name), drawn[drawn.length - 1]), name === 'Barbell Floor Press' ? 0 : 11, name);
  }
  b.ctx.nav('dashboard');
});

check('B7 full screen asks for a large sheet only where there is one', async () => {
  for (const [name, [key, large]] of Object.entries(NEW)) {
    net.asked.length = 0;
    const plugin = { settings: { gymFolder: 'Gym', animateMedia: true }, app: { vault: X.vault() } }, clip = C.clipNamed(name); assert.ok(clip, name);
    openMediaViewer(plugin.app, { name, frames: [], skin: 'apex', settings: plugin.settings, clip: { plugin, clip } }); await settle();
    const m = H.modals.pop();
    assert.ok(m.contentEl.querySelector('canvas'), name);
    assert.deepStrictEqual(net.asked, [`${REPO}v3/${key}-male-dark.webp`].concat(large ? `${REPO}v3/${key}-male-dark-large.webp` : []), name);
    m.close(); await settle();
  }
});

X.run('exercise clips barbell');
