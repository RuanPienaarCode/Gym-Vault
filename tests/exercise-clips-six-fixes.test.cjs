'use strict';
/* Three faults the release audit and its follow-up found in the six clips.

   F1  the viewer's bar: a name that the buttons would cut off gets the row to itself with the close button, the picture
       buttons on the next, and two lines if even that is too narrow; a name that fits, and a viewer with no clip, as before
   F2  the exercise page of Pull-ups does not load its video until it is asked for
   F3  under the viewer nothing moves, whichever of its two pictures it is showing */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, drawn, see, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { openMediaViewer } = require(path.join(H.SRC, 'media-viewer'));
const { motionFor } = require(path.join(H.SRC, 'motion-library'));
const { SEED_EXERCISES } = require(path.join(H.SRC, 'seed'));

const seed = n => SEED_EXERCISES.find(e => e.name === n) || {};
const exercises = () => ['Pull-ups', 'Push-ups', 'Kettlebell Swing'].map(n => H.ex(n, Object.assign({ image: seed(n).image }, seed(n).video ? { video: seed(n).video } : {})));
const boot = () => H.boot({ exercises: exercises(), planBody: '## Day A (any)\n\n- Pull-ups | 3 x 5\n', settings: { skin: 'apex' },
  app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
const q = (b, s) => H.page(b.ctx).querySelector(s);
const open = async (b, name) => { b.ctx.nav('exercise', { exercise: name }); see(); await settle(); };
const top = () => H.modals[H.modals.length - 1].contentEl;
const byText = (root, text) => root.querySelectorAll('button').find(x => x.textContent.trim() === text);
const frames = [{ src: 'https://example.invalid/0.jpg', tag: 'start' }, { src: 'https://example.invalid/1.jpg', tag: 'finish' }];

/* ---- F1 ---- */
/* The fake page has no layout: say how wide the name is, and how much room it has on one row and with the buttons below. */
const room = { name: 0, row: 999, stacked: 999 };
const isTitle = n => n.classList && n.classList.contains('gv-mv-title');
Object.defineProperty(H.N.prototype, 'scrollWidth', { configurable: true, get() { return isTitle(this) ? Math.round(Math.max(room.name, this.clientWidth)) : 0; } });   // whole pixels, as a browser gives them
/* the unrounded widths: the box, and the text itself through a Range */
const box = H.N.prototype.getBoundingClientRect;
H.N.prototype.getBoundingClientRect = function () { return isTitle(this) ? { width: this.clientWidth } : box.call(this); };
H.document.createRange = () => { let n; return { selectNodeContents: x => { n = x; }, getBoundingClientRect: () => ({ width: isTitle(n) ? room.name : 0 }) }; };
Object.defineProperty(H.N.prototype, 'clientWidth', { configurable: true, get() { return !isTitle(this) ? 0 : this.parentNode.classList.contains('gv-mv-bar-stack') ? room.stacked : room.row; } });
const phone = name => Object.assign(room, { name, row: 8, stacked: 238 });
const viewer = async (name, over) => {
  const ex = H.ex(name), clip = C.clipNamed(name);
  openMediaViewer({}, Object.assign({ name, frames, settings: {}, clip: clip ? { plugin: { settings: {}, app: { vault: X.vault() } }, clip } : null,
    muscleMap: motionFor(ex) ? { ex, motion: motionFor(ex) } : null }, over || {}));
  await settle();
  return top().querySelector('.gv-mv-bar');
};
const order = bar => bar.children.map(n => (isTitle(n) ? 'name' : n.classList.contains('gv-mv-close') ? 'close' : n.classList.contains('gv-clip-switch') ? 'swap' : 'mode'));
const stacked = bar => bar.classList.contains('gv-mv-bar-stack');
const wraps = bar => bar.classList.contains('gv-mv-bar-wrap');
const resize = () => [...(H.windowListeners.resize || [])].forEach(f => f());
const close = () => H.modals.pop().close();

check('F1 two buttons and a name that would be cut: close stays beside the name, the two go below, in that order', async () => {
  for (const name of ['Pull-ups', 'Push-ups']) {
    phone(111);
    const bar = await viewer(name);
    assert.ok(stacked(bar) && !wraps(bar), name);
    assert.deepStrictEqual(order(bar), ['name', 'close', 'swap', 'mode'], name);
    close();
  }
});

check('F1 one button, or none, and a cut name: the same rule, and a second line when the row is still too narrow', async () => {
  phone(223);
  let bar = await viewer('Kettlebell Swing');
  assert.deepStrictEqual(order(bar), ['name', 'close', 'mode']);
  assert.ok(stacked(bar) && !wraps(bar));
  close();
  phone(286); room.row = 238;
  bar = await viewer('Kettlebell Push Press', { frames: [] });
  assert.deepStrictEqual(order(bar), ['name', 'close']);
  assert.ok(!stacked(bar) && wraps(bar), 'nothing to move down');
  close();
});

check('F1 a name that fits is left on one row, and a viewer with no clip is never touched', async () => {
  Object.assign(room, { name: 100, row: 300, stacked: 500 });
  let bar = await viewer('Pull-ups');
  assert.ok(!stacked(bar) && !wraps(bar));
  assert.deepStrictEqual(order(bar), ['name', 'swap', 'mode', 'close']);
  close();
  phone(400);
  bar = await viewer('Pull-ups', { clip: null });
  assert.ok(!stacked(bar) && !wraps(bar), 'the Muscle Map and photos: as before');
  assert.deepStrictEqual(order(bar), ['name', 'mode', 'close']);
  close();
});

check('F1 a name too wide by less than a pixel still draws an ellipsis, so it counts as cut', async () => {
  Object.assign(room, { name: 100.4, row: 100, stacked: 238 });
  const bar = await viewer('Pull-ups');
  assert.ok(stacked(bar));
  close();
});

check('F1 turning the phone puts it back, keeping the keys on the close button; closing stops listening', async () => {
  phone(111);
  const bar = await viewer('Pull-ups'), x = bar.querySelector('.gv-mv-close');
  let focused = 0; x.focus = () => { focused++; };
  H.document.activeElement = x;
  Object.assign(room, { row: 500 });
  resize();
  assert.deepStrictEqual(order(bar), ['name', 'swap', 'mode', 'close']);
  assert.ok(!stacked(bar));
  assert.ok(focused > 0);
  H.document.activeElement = null;
  const listening = H.windowListeners.resize.length;
  close();
  assert.strictEqual(H.windowListeners.resize.length, listening - 1);
});

check('F1 photos ticking over do not move the close button: it is refitted only when the buttons change', async () => {
  phone(111);
  const bar = await viewer('Pull-ups'), x = bar.querySelector('.gv-mv-close');
  H.click(top().querySelectorAll('.gv-mv-mode').find(b => !b.classList.contains('gv-clip-switch')));
  let focused = 0; x.focus = () => { focused++; };
  H.document.activeElement = x;
  H.advance(5000);
  assert.strictEqual(focused, 0);
  H.document.activeElement = null;
  close();
});

check('F1 a clip that fails takes its button, and the bar settles again', async () => {
  X.net.mode = 'fail';
  Object.assign(room, { name: 111, row: 120, stacked: 238 });   // room for the name beside one button
  const realRow = Object.getOwnPropertyDescriptor(H.N.prototype, 'clientWidth');
  Object.defineProperty(H.N.prototype, 'clientWidth', { configurable: true, get() {
    return !isTitle(this) ? 0 : this.parentNode.classList.contains('gv-mv-bar-stack') ? 238 : this.parentNode.querySelector('.gv-clip-switch') ? 8 : 120; } });
  try {
    const bar = await viewer('Pull-ups');
    await settle();
    assert.strictEqual(bar.querySelector('.gv-clip-switch'), null);
    assert.deepStrictEqual(order(bar), ['name', 'mode', 'close']);
    assert.ok(!stacked(bar));
    close();
  } finally { Object.defineProperty(H.N.prototype, 'clientWidth', realRow); }
});

/* ---- F2 ---- */
check('F2 the Pull-ups page loads no video until Video is pressed, and drops it again', async () => {
  Object.assign(room, { name: 0, row: 999, stacked: 999 });
  const b = await boot();
  await open(b, 'Pull-ups');
  assert.ok(q(b, '.gv-clip-card'));
  assert.strictEqual(H.page(b.ctx).querySelector('video'), null);
  const btn = byText(H.page(b.ctx), 'Video');
  assert.ok(btn && btn.classList.contains('gv-btn'));
  H.click(btn);
  assert.strictEqual(H.page(b.ctx).querySelector('video').getAttribute('src'), seed('Pull-ups').video);
  H.click(byText(H.page(b.ctx), 'Hide video'));
  assert.strictEqual(H.page(b.ctx).querySelector('video'), null);
  await open(b, 'Push-ups');
  assert.strictEqual(byText(H.page(b.ctx), 'Video'), undefined, 'no video, no button');
  b.ctx.nav('dashboard');
});

/* ---- F3 ---- */
/* everything the Muscle Map draws is in the attributes of its nodes */
const snapshot = n => JSON.stringify(n.attrs || n.text) + (n.childNodes || []).map(snapshot).join('');
const swap = async () => { H.click(top().querySelector('.gv-clip-switch')); see(); await settle(); };

check('F3 a page clip behind the viewer stays still on the clip, the Muscle Map and the photos, and goes on afterwards', async () => {
  const b = await boot();
  await open(b, 'Pull-ups');
  H.click(q(b, '.gv-clip-stage')); see(); await settle();
  const still = what => { drawn.length = 0; H.advance(3000); assert.strictEqual(drawn.filter(d => !top().contains(d[0])).length, 0, what); };
  still('viewer clip');
  await swap(); still('viewer Muscle Map');
  H.click(top().querySelectorAll('.gv-mv-mode').find(x => !x.classList.contains('gv-clip-switch'))); still('viewer photos');
  drawn.length = 0;
  close(); see(); await settle(); H.advance(3000);
  assert.ok(drawn.length > 0, 'the page clip plays again');
  b.ctx.nav('dashboard');
});

check('F3 the set screen\'s clip stays still under the viewer\'s Muscle Map', async () => {
  const b = await boot();
  const p = b.ctx.activePlan();
  b.ctx.startGuided(p, p.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000); see(); await settle();
  H.click(q(b, '.gv-session-frame')); await settle();
  await swap();
  drawn.length = 0; H.advance(3000);
  assert.strictEqual(drawn.length, 0);
  close(); b.ctx.nav('dashboard');
});

check('F3 the page\'s Muscle Map stays still under the viewer\'s clip, and goes on afterwards', async () => {
  const b = await boot();
  await open(b, 'Pull-ups');
  H.click(H.byLabel(H.page(b.ctx), 'Show the muscle map')); see(); await settle();
  const card = q(b, '.gv-mm-card');
  const moves = () => { const seen = new Set(); for (let i = 0; i < 8; i++) { seen.add(snapshot(card)); H.advance(350); } return seen.size > 1; };
  assert.ok(moves(), 'the page map is moving before the viewer opens');
  H.click(card.querySelector('.gv-mm-stage')); see(); await settle();
  assert.ok(!moves(), 'under the viewer\'s map');
  await swap();
  assert.ok(top().querySelector('canvas'));
  assert.ok(!moves(), 'under the viewer\'s clip');
  close();
  assert.ok(moves(), 'and on again');
  b.ctx.nav('dashboard');
});

X.run('exercise clips six, fixes');
