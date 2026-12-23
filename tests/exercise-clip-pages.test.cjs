'use strict';
/* WHERE A CLIP SHOWS: the set screen, the exercise page, the full-screen viewer, the library preview and the offline
   button, on the real pages. An exercise without a clip, and one with the user's own picture, stay as they were. */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, imgs, drawn, see, theme, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { openMediaViewer } = require(path.join(H.SRC, 'media-viewer'));

const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const STOCK = [FED + 'Dead_Bug/0.jpg', FED + 'Dead_Bug/1.jpg'];
const OWN = ['https://example.invalid/0.jpg', 'https://example.invalid/1.jpg'];
const PLAN = '## Day A (any)\n\n- Dead Bug | 3 x 10\n- Plank | 2 x 30s\n';
const lib = image => [H.ex('Dead Bug', image ? { image } : {}), H.ex('Plank', { unit: 'seconds', image: OWN }), H.ex('Side Plank', { unit: 'seconds' })];
const boot = async (settings, image, plan) => H.boot({ exercises: lib(image), planBody: plan || PLAN, settings: Object.assign({ skin: 'apex' }, settings || {}), app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
const live = async (settings, image, plan) => {
  const b = await boot(settings, image, plan);
  const p = b.ctx.activePlan();
  b.ctx.startGuided(p, p.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
};
const q = (b, s) => H.page(b.ctx).querySelector(s);
const qa = (b, s) => H.page(b.ctx).querySelectorAll(s);
const timersLeft = () => H.liveIntervals();
const vq = s => H.modals[H.modals.length - 1].contentEl.querySelector(s);
const vlabel = l => H.byLabel(H.modals[H.modals.length - 1].contentEl, l);

for (const skin of ['apex', 'lockin', 'floor', 'editorial', 'calm']) {
  check(`S1 set screen (${skin}): an empty frame, never the photo, then the clip in the same frame`, async () => {
    net.mode = 'wait';
    const b = await live({ skin }, STOCK); see(); await settle();
    const frame = q(b, '.gv-session-frame');
    assert.strictEqual(frame.querySelectorAll('img').length, 0, 'no photo while it loads');
    assert.ok(frame.querySelector('.gv-clip-wait'), 'a quiet box');
    assert.strictEqual(frame.querySelector('canvas'), null);
    assert.ok(!frame.classList.contains('gv-clip-on'));
    net.waiting.forEach(f => f()); await settle();
    assert.strictEqual(q(b, '.gv-session-frame'), frame, 'the same frame, so nothing moves');
    assert.strictEqual(frame.querySelector('canvas').getAttribute('aria-label'), 'Dead Bug');
    assert.ok(frame.classList.contains('gv-clip-on'));
    b.ctx.nav('dashboard'); await settle();
    assert.strictEqual(imgs.live.length, 0); assert.strictEqual(X.ios.filter(i => i.connected).length, 0);
  });
}

check('S2 set screen, offline: today\'s cross-fading photos, and no second try on the next set', async () => {
  net.mode = 'fail';
  const b = await live(null, STOCK); see(); await settle();
  assert.strictEqual(qa(b, '.gv-session-frame').length, 1);
  assert.strictEqual(qa(b, '.gv-session-cycle-img').length, 2, 'exactly the photo frame there is today');
  assert.strictEqual(net.asked.length, 1);
  b.ctx.rerender(); see(); await settle();
  assert.strictEqual(qa(b, '.gv-session-cycle-img').length, 2); assert.strictEqual(net.asked.length, 1);
  b.ctx.nav('dashboard');
});

check('S3 set screen, no photo in the note: a quiet placeholder that stays put when the clip fails', async () => {
  net.mode = 'fail';
  const b = await live(); see(); await settle();
  assert.ok(q(b, '.gv-session-frame .gv-clip-wait') || q(b, '.gv-clip-wait')); assert.strictEqual(q(b, 'canvas'), null);
  b.ctx.nav('dashboard');
});

check('S4 the user\'s own picture, and an exercise without a clip: nothing fetched, the photos as today', async () => {
  for (const [image, plan] of [[OWN, PLAN], [STOCK, '## Day A (any)\n\n- Plank | 2 x 30s\n']]) {
    const b = await live(null, image, plan); see(); await settle();
    assert.strictEqual(qa(b, '.gv-session-cycle-img').length, 2);
    assert.strictEqual(q(b, 'canvas'), null); assert.strictEqual(q(b, '.gv-clip-wait'), null);
    assert.strictEqual(net.asked.length, 0);
    b.ctx.nav('dashboard');
  }
});

check('S5 a redrawn set keeps the picture up and leaves one clip running', async () => {
  const b = await live(null, STOCK); see(); await settle(); H.advance(500);
  for (let i = 0; i < 3; i++) { b.ctx.rerender(); assert.ok(q(b, '.gv-session-frame').classList.contains('gv-clip-on'), 'no flash of the photo'); see(); await settle(); }
  assert.strictEqual(X.ios.filter(i => i.connected).length, 1); assert.strictEqual(imgs.live.length, 1);
  b.ctx.nav('dashboard'); await settle(); assert.strictEqual(imgs.live.length, 0);
});

check('S6 reduced motion, Calm motion and "Animate exercise images" off: the still frame', async () => {
  for (const [settings, reduced] of [[{ animateMedia: false }], [{ quietMotion: true }], [{}, true]]) {
    if (reduced) X.reduceMotion();
    drawn.length = 0;
    const b = await live(settings, STOCK); see(); await settle(); H.advance(5000);
    const clip = C.clipNamed('Dead Bug');
    assert.deepStrictEqual(drawn.map(d => X.frameOf(clip, d)), [clip.still], JSON.stringify(settings));
    b.ctx.nav('dashboard');
  }
});

check('S7 a tap opens the viewer on the movement, dark even on a light page', async () => {
  theme(false);
  const b = await live(null, STOCK); see(); await settle();
  assert.ok(/male-light/.test(drawn[drawn.length - 1][3]));
  H.click(q(b, '.gv-session-frame')); await settle();
  assert.strictEqual(H.modals.length, 1);
  assert.strictEqual(vq('.gv-mv-tag').textContent, 'Movement');
  assert.ok(vq('.gv-mv-stage').classList.contains('gv-mv-is-clip'));
  assert.ok(!vq('.gv-mv-stage').classList.contains('gv-mv-is-map'), 'the dark mat stays');
  assert.ok(/male-dark/.test(drawn[drawn.length - 1][3]));
  assert.strictEqual(vq('canvas').getAttribute('aria-label'), 'Dead Bug');
  H.modals[0].close(); b.ctx.nav('dashboard'); await settle();
  assert.strictEqual(imgs.live.length, 0);
});

const viewer = (extra, frames) => openMediaViewer({}, Object.assign({ name: 'Dead Bug', frames: frames || STOCK.map((src, i) => ({ src, tag: i ? 'finish' : 'start' })), skin: 'apex', accent: 'lime', settings: {},
  clip: { plugin: { app: { vault: X.vault() }, settings: {} }, clip: C.clipNamed('Dead Bug') } }, extra || {}));

check('V1 viewer: photos and back, play, pause and step; closing ends it', async () => {
  const m = viewer(); await settle();
  H.click(vlabel('Show the original photos'));
  await settle();
  assert.strictEqual(imgs.live.length, 0); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start'); assert.strictEqual(vq('canvas'), null);
  assert.ok(!vq('.gv-mv-stage').classList.contains('gv-mv-is-clip'));
  H.click(vlabel('Show the movement')); await settle();
  assert.ok(vq('canvas'));
  H.click(vlabel('Pause animation')); const n = drawn.length; H.advance(3000); assert.strictEqual(drawn.length, n);
  H.click(vlabel('Next frame')); assert.strictEqual(drawn.length, n + 1);
  H.click(vlabel('Play animation')); H.advance(1000); assert.ok(drawn.length > n + 1);
  m.close(); await settle(); assert.strictEqual(imgs.live.length, 0); assert.strictEqual(timersLeft(), 0);
});

check('V2 viewer, while the clip loads: no photo, the photos still one tap away; then the clip', async () => {
  net.mode = 'wait';
  const m = viewer(); await settle();
  const clipOnly = () => { assert.strictEqual(vq('.gv-mv-tag').textContent, 'Movement'); assert.ok(vq('.gv-mv-stage').classList.contains('gv-mv-is-clip'), 'the photos are hidden'); };
  clipOnly(); H.advance(3000); clipOnly();
  assert.strictEqual(H.liveIntervals(), 0, 'the photos are not cycling behind it');
  for (const l of ['Previous frame', 'Next frame']) assert.strictEqual(vlabel(l).disabled, true, 'nothing to step yet');
  H.click(vlabel('Show the original photos')); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start');
  assert.ok(!vq('.gv-mv-stage').classList.contains('gv-mv-is-clip'));
  H.advance(1200); assert.strictEqual(vq('.gv-mv-tag').textContent, 'finish', 'they animate');
  H.click(vlabel('Show the movement')); clipOnly(); await settle();
  H.fire(m.modalEl, 'keydown', { key: 'ArrowRight' });
  net.waiting.forEach(f => f()); await settle();
  assert.ok(vq('canvas')); clipOnly(); assert.ok(vlabel('Pause animation'), 'an arrow key while it loaded did not pause it'); assert.strictEqual(vlabel('Next frame').disabled, false);
  assert.strictEqual(H.liveIntervals(), 0, 'the photos stopped');
  m.close();
});

check('V2b viewer, no clip to be had: the photos stay; with no photos it says so', async () => {
  net.mode = 'fail'; let m = viewer(); await settle();
  assert.strictEqual(m.mode, 'photos'); assert.strictEqual(vq('.gv-mv-mode'), null, 'no button to a clip that is not there');
  assert.strictEqual(vq('.gv-mv-tag').textContent, 'start'); m.close();
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  m = viewer(null, []); await settle();
  assert.ok(/unavailable offline/.test(vq('.gv-mv-stage').textContent)); m.close();
});

check('V2e viewer, however the clip fails: a photo or the line that says there is none, never a blank stage', async () => {
  const S = require(path.join(H.SRC, 'exercise-clip-store')), { PATIENCE_MS } = require(path.join(H.SRC, 'exercise-clip-player'));
  const kill = i => H.fire(vq('.gv-mv-stage').querySelectorAll('.gv-mv-img')[i], 'error');
  const fails = {
    'at once': async () => { net.mode = 'fail'; const m = viewer(); await settle(); return m; },
    'never answers': async () => { net.mode = 'wait'; const m = viewer(); await settle(); H.advance(PATIENCE_MS); await settle(); return m; },
    'will not decode': async () => { imgs.mode = 'broken'; const m = viewer(); await settle(); return m; },
    'after it played': async () => { const m = viewer(); await settle(); assert.ok(vq('canvas')); X.showWindow(false); m.map.plugin.app.vault.files.clear(); net.mode = 'fail'; X.showWindow(true); await settle(); return m; },
    'on switching back to it': async () => { const m = viewer({ start: 'photos' }); await settle(); net.mode = 'fail'; H.click(vlabel('Show the movement')); await settle(); return m; },
    'after the first photo died': async () => { net.mode = 'wait'; const m = viewer(); await settle(); kill(0); net.mode = 'fail'; net.waiting.forEach(f => f()); await settle(); return m; },
    'after every photo died': async () => { net.mode = 'wait'; const m = viewer(); await settle(); kill(0); kill(0); net.mode = 'fail'; net.waiting.forEach(f => f()); await settle(); return m; },
    'with no photos': async () => { net.mode = 'fail'; const m = viewer(null, []); await settle(); return m; },
  };
  for (const [how, run] of Object.entries(fails)) {
    S.forgetFailures(); net.mode = 'ok'; imgs.mode = 'ok'; net.waiting.length = 0;
    const m = await run(), stage = vq('.gv-mv-stage');
    assert.strictEqual(m.mode, 'photos', how); assert.ok(!stage.classList.contains('gv-mv-is-clip'), how + ': the photos are not hidden');
    assert.strictEqual(vq('canvas'), null, how);
    const on = stage.querySelectorAll('.gv-mv-img').filter(i => i.classList.contains('gv-mv-on')).length, says = /unavailable offline/.test(stage.textContent);
    assert.strictEqual(on + (says ? 1 : 0), 1, how); m.close(); await settle();
  }
});

check('V2f clip and photos both stalled: the line that says so, in the viewer, the page and the preview; a photo that comes after all replaces it', async () => {
  const { PATIENCE_MS } = require(path.join(H.SRC, 'exercise-clip-player')), { PHOTO_WAIT_MS } = require(path.join(H.SRC, 'media-cycle'));
  const { forgetFailures } = require(path.join(H.SRC, 'exercise-clip-store'));
  const says = n => /unavailable offline/.test(n.textContent);
  net.mode = 'wait';
  for (const extra of [null, { start: 'photos' }]) {
    forgetFailures(); const m = viewer(extra); await settle(); if (!extra) H.advance(PATIENCE_MS);
    const stage = vq('.gv-mv-stage');
    H.advance(PHOTO_WAIT_MS - 1); assert.ok(!says(stage), 'a moment to load first'); H.advance(1); assert.ok(says(stage));
    H.fire(stage.querySelectorAll('.gv-mv-img')[0], 'load'); assert.ok(!says(stage)); m.close(); assert.strictEqual(H.timers.size, 0);
  }
  forgetFailures(); const quick = viewer({ start: 'photos' }); H.fire(vq('.gv-mv-img'), 'load'); H.advance(PHOTO_WAIT_MS * 2); assert.ok(!says(vq('.gv-mv-stage'))); quick.close();
  /* paused, with the photo on screen stalled and the other one here: that one shows */
  X.reduceMotion(); let half = viewer({ start: 'photos' }); H.fire(vq('.gv-mv-stage').querySelectorAll('.gv-mv-img')[1], 'load'); H.advance(PHOTO_WAIT_MS);
  assert.strictEqual(vq('.gv-mv-tag').textContent, 'finish'); half.close();
  half = viewer({ start: 'photos' }); H.advance(PHOTO_WAIT_MS); H.click(vlabel('Show the movement')); H.click(vlabel('Show the original photos'));
  assert.ok(!says(vq('.gv-mv-stage')), 'a new moment to load'); H.advance(PHOTO_WAIT_MS); assert.ok(says(vq('.gv-mv-stage')));
  H.fire(vq('.gv-mv-stage').querySelectorAll('.gv-mv-img')[1], 'load'); assert.strictEqual(vq('.gv-mv-tag').textContent, 'finish'); half.close();
  H.win.matchMedia = () => ({ matches: false });
  const b = await boot(null, STOCK);
  b.ctx.nav('exercise', { exercise: 'Dead Bug' }); see(); await settle();
  const pv = sheet(b); see(); await settle();
  H.advance(PATIENCE_MS + PHOTO_WAIT_MS);
  for (const n of [q(b, '.gv-clip-stage'), pv.contentEl]) {
    assert.ok(says(n)); const img = n.querySelectorAll('img')[1]; H.fire(img, 'load'); assert.ok(!says(n)); assert.notStrictEqual(img.style.display, 'none');
    n.querySelectorAll('img').forEach(i => H.fire(i, 'error')); assert.ok(says(n), 'and when they fail'); assert.strictEqual(n.textContent.match(/unavailable/g).length, 1);
  }
  pv.close(); b.ctx.nav('dashboard');
});

check('V2c viewer, the photos will not load: never a blank stage, and the clip is unharmed', async () => {
  const kill = () => H.modals[H.modals.length - 1].contentEl.querySelectorAll('.gv-mv-img').forEach(i => H.fire(i, 'error'));
  const says = () => /unavailable offline/.test(vq('.gv-mv-stage').textContent);
  let m = viewer({ start: 'photos' }); await settle(); kill();
  assert.ok(says());
  H.click(vlabel('Show the movement')); await settle();
  assert.ok(!says()); assert.ok(!vq('.gv-mv-stage').classList.contains('gv-mv-stage-empty')); assert.ok(vq('canvas')); m.close();
  m = viewer(); await settle(); kill();
  assert.ok(!says(), 'the clip is showing'); assert.ok(vq('canvas'));
  H.click(vlabel('Show the original photos')); assert.ok(says()); m.close();
});

check('V2d the switch never goes grey while a clip loads; when it goes away under the focus, the viewer takes the focus', async () => {
  net.mode = 'wait';
  const m = viewer({ start: 'photos' }); let on = null; m.modalEl.focus = () => { on = 'viewer'; };
  const n = vlabel('Show the movement');
  try {
    H.document.activeElement = n; H.click(n); await settle();
    assert.ok(!n.disabled); assert.strictEqual(on, null, 'it keeps the focus');
    net.mode = 'fail'; net.waiting.forEach(f => f()); await settle();
    assert.strictEqual(vq('.gv-mv-mode'), null); assert.strictEqual(on, 'viewer', 'so the keys still work');
  } finally { H.document.activeElement = null; }
  assert.strictEqual(vq('.gv-mv-tag').textContent, 'start'); m.close();
});

check('V3 viewer under reduced motion opens on the still frame; Play still works', async () => {
  X.reduceMotion();
  const m = viewer(); await settle(); H.advance(3000);
  assert.strictEqual(drawn.length, 1);
  H.click(vlabel('Play animation')); H.advance(1000); assert.ok(drawn.length > 2); m.close();
});

check('E1 exercise page: the clip with its key, photos one tap away, nothing left behind', async () => {
  const b = await boot(null, STOCK); b.ctx.nav('exercise', { exercise: 'Dead Bug' });
  const stage = q(b, '.gv-clip-stage');
  assert.strictEqual(stage.querySelectorAll('img').length, 0, 'no photo while it loads');
  see(); await settle();
  assert.ok(stage.querySelector('canvas')); assert.ok(q(b, '.gv-clip-card').classList.contains('gv-clip-on'));
  assert.ok(/Main muscles/.test(q(b, '.gv-clip-legend').textContent) && /Helping muscles/.test(q(b, '.gv-clip-legend').textContent));
  H.click(stage); await settle(); assert.strictEqual(vq('.gv-mv-tag').textContent, 'Movement'); H.modals.pop().close();
  H.click(qa(b, 'button').find(x => /Photos/.test(x.textContent))); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start'); H.modals.pop().close();
  b.ctx.nav('exercise', { exercise: 'Side Plank' }); see(); await settle();
  assert.strictEqual(qa(b, 'canvas').length, 1); assert.strictEqual(imgs.live.length, 1);
  b.ctx.nav('dashboard'); await settle(); assert.strictEqual(imgs.live.length, 0); assert.strictEqual(X.ios.filter(i => i.connected).length, 0);
});

check('E1b exercise page: no box inside the card, in any style', () => {
  const cx = require('./css-cascade.js'), rules = cx.load();
  for (const skin of ['apex', 'lockin', 'floor', 'editorial', 'calm']) for (const theme of ['theme-dark', 'theme-light']) {
    const chain = cx.chainOf([`body.${theme}`, `div.gv-app.gv-skin-${skin}`, 'main.gv-page', 'div.gv-mm-block', 'div.gv-card.gv-clip-card', 'div.gv-media-frame.gv-clip-stage[role=button]']);
    assert.strictEqual(cx.declarationsFor(chain, ['border'], rules)[0].decl.value, '0', `${skin} ${theme}`);
  }
});
check('E2 exercise page: offline keeps the photos; own picture and no clip are today\'s page', async () => {
  net.mode = 'fail';
  let b = await boot(null, STOCK); b.ctx.nav('exercise', { exercise: 'Dead Bug' }); see(); await settle();
  assert.strictEqual(q(b, '.gv-clip-stage').querySelectorAll('img').length, 2); assert.ok(!q(b, '.gv-clip-card').classList.contains('gv-clip-on'));
  b.ctx.nav('dashboard'); net.asked.length = 0;
  b = await boot(null, OWN);
  for (const n of ['Dead Bug', 'Plank']) { b.ctx.nav('exercise', { exercise: n }); see(); await settle(); assert.strictEqual(q(b, '.gv-clip-card'), null); assert.strictEqual(qa(b, '.gv-media-img').length, 2); }
  assert.strictEqual(net.asked.length, 0);
});

check('E3 exercise page: a video in the note is still there', async () => {
  const b = await boot(null, STOCK); b.ctx.data.exercises[0].fm.video = 'https://example.invalid/a.mp4';
  b.ctx.nav('exercise', { exercise: 'Dead Bug' });
  assert.strictEqual(qa(b, 'video').length, 1); b.ctx.nav('dashboard');
  /* and today's page does not build a second player it never shows (each one fetches) */
  b.ctx.data.exercises[0].fm.image = OWN;
  const make = H.document.createElement; let videos = 0;
  H.document.createElement = t => { if (t === 'video') videos++; return make(t); };
  try { b.ctx.nav('exercise', { exercise: 'Dead Bug' }); } finally { H.document.createElement = make; }
  assert.strictEqual(videos, 1);
});

check('E4 a clip that was showing and then cannot be had leaves the photos, not both', async () => {
  const b = await boot(null, STOCK); b.ctx.nav('exercise', { exercise: 'Dead Bug' }); see(); await settle();
  assert.ok(q(b, '.gv-clip-stage canvas') || q(b, '.gv-clip-stage').querySelector('canvas'));
  net.mode = 'fail'; theme(false); await settle();
  assert.strictEqual(q(b, 'canvas'), null); assert.ok(!q(b, '.gv-clip-card').classList.contains('gv-clip-on'));
  b.ctx.nav('dashboard');
});

check('L1 library preview: an icon while it loads, the clip, and "No pictures yet." only when there is none', async () => {
  const { previewClip } = require(path.join(H.SRC, 'exercise-clip-ui'));
  const b = await boot(); const ex = b.ctx.data.exercises[0];
  const host = () => { const n = new H.N('div'); H.docRoot().appendChild(n); return n; };
  let n = host(), stop = previewClip(b.ctx, ex, n);
  assert.ok(!/No pictures/.test(n.textContent)); see(); await settle(); assert.ok(n.querySelector('canvas')); stop();
  net.mode = 'fail'; b.ctx.app.vault.files.clear();
  n = host(); stop = previewClip(b.ctx, ex, n); see(); await settle(); assert.ok(/No pictures yet/.test(n.textContent)); stop();
  assert.strictEqual(previewClip(b.ctx, b.ctx.data.exercises[1], host()), null);
});

/* The library's quick preview, the real sheet. */
const { openPreview } = require(path.join(H.SRC, 'exercise-preview-sheet'));
const sheet = (b, i) => { const m = openPreview(b.ctx.app, { ctx: b.ctx, ex: b.ctx.data.exercises[i || 0], line: 'Core', onOpenExercise() {} }); if (!H.modals.includes(m)) H.modals.push(m); return m; };
const photosIn = m => m.contentEl.querySelectorAll('img').length;

check('L2 preview sheet: with a clip it shows only the clip, before and after it loads', async () => {
  net.mode = 'wait';
  const b = await boot(null, STOCK), m = sheet(b); see(); await settle();
  assert.strictEqual(photosIn(m), 0, 'no photo while it loads');
  const stage = m.contentEl.querySelector('.gv-clip-stage'); assert.ok(stage, 'a box of the clip\'s size');
  net.waiting.forEach(f => f()); await settle();
  assert.strictEqual(m.contentEl.querySelector('.gv-clip-stage'), stage); assert.ok(stage.querySelector('canvas'));
  assert.strictEqual(photosIn(m), 0); m.close(); await settle(); assert.strictEqual(imgs.live.length, 0);
});

check('L3 preview sheet: the photos when the clip cannot be had, and a line when they cannot either', async () => {
  net.mode = 'fail';
  const b = await boot(null, STOCK), m = sheet(b); see(); await settle();
  assert.strictEqual(photosIn(m), 2); assert.strictEqual(m.contentEl.querySelector('canvas'), null);
  m.contentEl.querySelectorAll('img').forEach(i => H.fire(i, 'error'));
  assert.ok(/unavailable offline/.test(m.contentEl.textContent)); m.close();
  const again = sheet(b); assert.strictEqual(photosIn(again), 2, 'straight to the photos just after a failure'); again.close();
});

check('L4 preview sheet: the user\'s own pictures, and an exercise without a clip, as before', async () => {
  const b = await boot(null, OWN);
  for (const i of [0, 1]) { const m = sheet(b, i); see(); await settle(); assert.strictEqual(m.contentEl.querySelectorAll('.gv-pv-img').length, 2); assert.strictEqual(m.contentEl.querySelector('.gv-clip-stage'), null); m.close(); }
  assert.strictEqual(net.asked.length, 0);
});

check('L5 a download that never answers does not leave an empty box: the photos, everywhere', async () => {
  const { PATIENCE_MS } = require(path.join(H.SRC, 'exercise-clip-player'));
  const { forgetFailures } = require(path.join(H.SRC, 'exercise-clip-store'));
  net.mode = 'wait';
  let b = await boot(null, STOCK); let m = sheet(b); see(); await settle();
  H.advance(PATIENCE_MS - 1); assert.strictEqual(photosIn(m), 0); H.advance(1); assert.strictEqual(photosIn(m), 2); m.close();
  forgetFailures(); b.ctx.nav('exercise', { exercise: 'Dead Bug' }); see(); await settle();
  H.advance(PATIENCE_MS); assert.strictEqual(q(b, '.gv-clip-stage').querySelectorAll('img').length, 2);
  H.click(q(b, '.gv-clip-stage')); await settle(); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start', 'a tap on those photos opens them, with no second wait'); H.modals.pop().close();
  forgetFailures(); H.click(q(b, '.gv-clip-stage')); await settle(); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start', 'nor later, nor for the other theme'); H.modals.pop().close();
  forgetFailures(); m = viewer(); await settle();
  H.advance(PATIENCE_MS); assert.strictEqual(m.mode, 'photos'); assert.strictEqual(vq('.gv-mv-tag').textContent, 'start'); m.close();
  b.ctx.nav('dashboard'); forgetFailures();
  b = await live(null, STOCK); see(); await settle(); H.advance(PATIENCE_MS);
  assert.strictEqual(qa(b, '.gv-session-cycle-img').length, 2);
  b.ctx.rerender(); assert.strictEqual(qa(b, '.gv-session-cycle-img').length, 2, 'and the next set does not wait again');
  b.ctx.nav('dashboard'); net.waiting.forEach(f => f()); await settle(); assert.strictEqual(imgs.live.length, 0);
});

check('G10 full screen holds one large sheet, and closing lets it go: while it plays, downloads or decodes', async () => {
  const lift = C.clipNamed('Kettlebell Deadlift'); assert.ok(C.LARGE.deadlift, 'with the real list');
  const held = () => imgs.live.map(i => (/-large\./.test(i.src) ? 'large' : 'usual'));
  const make = H.document.createElement; let decoding = null;
  const open = plugin => { openMediaViewer(plugin.app, { name: lift.name, frames: [], skin: 'apex', settings: plugin.settings, clip: { plugin, clip: lift } }); return H.modals[H.modals.length - 1]; };
  const fresh = () => ({ settings: { gymFolder: 'Gym', animateMedia: true }, app: { vault: X.vault() } });
  try {
    let plugin = fresh(), m = open(plugin); await settle();
    assert.deepStrictEqual(held(), ['large'], 'the usual one went when the large one came');
    m.close(); await settle(); assert.deepStrictEqual(held(), []);

    plugin = fresh(); net.mode = 'wait'; m = open(plugin); await settle(); net.waiting.shift()(); await settle();
    assert.deepStrictEqual(held(), ['usual']); assert.strictEqual(net.waiting.length, 1, 'the large one is on its way');
    m.close(); await settle(); assert.deepStrictEqual(held(), []);
    net.waiting.shift()(); await settle(); assert.deepStrictEqual(held(), [], 'it came after closing');

    net.mode = 'ok'; const n = drawn.length;
    H.document.createElement = t => { const x = make(t); if (t === 'img') x.decode = () => (/-large\./.test(x.src) ? new Promise(ok => { decoding = ok; }) : Promise.resolve()); return x; };
    m = open(plugin); await settle(); assert.ok(decoding, 'the large one is decoding');
    m.close(); await settle(); decoding(); await settle();
    assert.deepStrictEqual(held(), []); assert.ok(!drawn.slice(n).some(d => /-large\./.test(d[3])), 'and it was never drawn');
    assert.strictEqual(H.timers.size, 0);
  } finally { H.document.createElement = make; }
});

check('G8 a large sheet is fetched only by the movement in full screen, never by a page or the photos', async () => {
  X.madeUpLarge(C.clipNamed('Dead Bug'));
  const large = () => net.asked.filter(u => /-large\./.test(u));
  const b = await live(null, STOCK); see(); await settle();
  b.ctx.nav('exercise', { exercise: 'Dead Bug' }); see(); await settle();
  const m = viewer({ start: 'photos' }); await settle();
  assert.deepStrictEqual(large(), []);
  H.click(vlabel('Show the movement')); await settle();
  assert.strictEqual(large().length, 1); assert.ok(imgs.live.some(i => /-large\./.test(i.src)));
  H.click(vlabel('Show the original photos')); await settle(); assert.ok(!imgs.live.some(i => /-large\./.test(i.src)));
  m.close(); b.ctx.nav('dashboard'); await settle(); assert.strictEqual(imgs.live.length, 0);
});

check('O1 "Download images for offline" adds the clips to what it reports', async () => {
  const { downloadForOffline } = require(path.join(H.SRC, 'exercise-clip-store'));
  const plugin = { app: { vault: X.vault() }, settings: { exerciseBody: 'female' } };
  const io = { downloadMedia: async () => ({ saved: 2, patched: 1, failed: 0 }), loadAll: async () => ({ exercises: lib(STOCK) }) };
  assert.deepStrictEqual(await downloadForOffline(plugin, io), { saved: 2, patched: 1, failed: 0, clips: 4 });
  assert.ok(net.asked.every(u => /-female-(dark|light)\.webp$/.test(u)));
  net.mode = 'fail';
  assert.deepStrictEqual(await downloadForOffline({ app: { vault: X.vault() }, settings: {} }, io), { saved: 2, patched: 1, failed: 4, clips: 0 });
});

X.run('exercise clip pages');
