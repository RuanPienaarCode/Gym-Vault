'use strict';
/* PLAYING A CLIP (src/exercise-clip-player.js), on a recording canvas and a fake clock: the frames drawn and when, what
   stops it, how many decoded sheets are held, and what happens when the sheet cannot be had. */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, imgs, drawn, see, theme, showWindow, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { mountClip, PATIENCE_MS } = require(path.join(H.SRC, 'exercise-clip-player'));

const bug = C.clipNamed('Dead Bug'), bridge = C.clipNamed('Side Plank'), walk = C.clipNamed("Farmer's Carry");
const make = (clip, extra) => {
  const host = new H.N('div'); H.docRoot().appendChild(host);
  const log = { ready: 0, fail: 0 };
  const vault = X.vault();
  const o = Object.assign({ clip, name: clip.name, plugin: { app: { vault }, settings: {} }, autoPlay: true, onReady: () => log.ready++, onFail: () => log.fail++ }, extra || {});
  return { host, log, vault: o.plugin.app.vault, stop: mountClip(host, o), o };
};
const frames = clip => drawn.map(d => X.frameOf(clip, d));
const canvas = m => m.host.querySelector('canvas');
/* play `n` steps from the still frame */
async function play(clip, n) {
  const m = make(clip); see(); await settle();
  const seq = C.sequence(clip); let i = seq.indexOf(clip.still);
  const want = [clip.still];
  for (let k = 0; k < n; k++) {
    H.advance(C.holdMs(clip, seq[i]) - 1);
    assert.strictEqual(drawn.length, k + 1, `frame ${seq[i]} is not cut short`);
    H.advance(1); i = (i + 1) % seq.length; want.push(seq[i]);
  }
  assert.deepStrictEqual(frames(clip), want);
  m.stop();
}

check('P1 there-and-back: 0 to 11 and back to 1, waiting at 11', () => play(bug, 30));
check('P2 loop: 0 to 11 and starts again, never backwards', () => { assert.strictEqual(walk.play, 'loop'); return play(walk, 30); });

check('P3 one canvas the size of one frame, named after the exercise', async () => {
  const m = make(bug); see(); await settle();
  const c = canvas(m);
  assert.strictEqual(c.getAttribute('role'), 'img');
  assert.strictEqual(c.getAttribute('aria-label'), 'Dead Bug');
  assert.deepStrictEqual([Number(c.getAttribute('width')), Number(c.getAttribute('height'))], [bug.w, bug.h]);
  assert.strictEqual(m.log.ready, 1);
  m.stop();
});

check('P4 nothing is fetched until it is on screen, and nothing is drawn until the sheet is here', async () => {
  const m = make(bug); await settle();
  assert.strictEqual(net.asked.length, 0);
  net.mode = 'wait'; see(); await settle();
  assert.strictEqual(net.asked.length, 1);
  assert.strictEqual(canvas(m), null, 'the caller\'s picture is still showing');
  assert.strictEqual(m.log.ready, 0);
  net.waiting[0](); await settle();
  assert.ok(canvas(m)); assert.strictEqual(m.log.ready, 1);
  m.stop();
});

check('P5 body from the setting, theme from the page, and it follows a theme change', async () => {
  const plugin = { app: { vault: X.vault() }, settings: { exerciseBody: 'female' } };
  const m = make(bug, { plugin }); see(); await settle();
  assert.ok(/female-dark/.test(drawn[drawn.length - 1][3]));
  theme(false); await settle();
  assert.ok(/female-light/.test(drawn[drawn.length - 1][3]));
  assert.strictEqual(m.log.ready, 1, 'ready once');
  assert.strictEqual(imgs.live.length, 1, 'the dark sheet was let go');
  m.stop();
  assert.strictEqual(X.observers.filter(o => o.connected).length, 0);
});

check('P6 still: only the still frame is drawn, and the sheet is let go', async () => {
  const m = make(bug, { autoPlay: false }); see(); await settle(); H.advance(20000);
  assert.deepStrictEqual(frames(bug), [bug.still]);
  assert.strictEqual(imgs.live.length, 0, 'no decoded sheet is kept for a still picture');
  assert.strictEqual(H.timers.size, 0);
  m.stop();
});

check('P7 off screen or in a hidden window: paused, the sheet let go, and it carries on afterwards', async () => {
  const m = make(bug); see(); await settle();
  for (const [away, back] of [[() => see(false), () => see()], [() => showWindow(false), () => showWindow(true)]]) {
    const before = drawn.length;
    away(); H.advance(20000); await settle();
    assert.strictEqual(drawn.length, before); assert.strictEqual(H.timers.size, 0); assert.strictEqual(imgs.live.length, 0);
    back(); await settle(); H.advance(1000);
    assert.ok(drawn.length > before);
  }
  assert.strictEqual(net.asked.length, 1, 'the kept file is used again');
  m.stop();
});

check('P8 stop() leaves nothing behind, even with a download running', async () => {
  const m = make(bug); see(); await settle();
  m.stop(); await settle();
  assert.strictEqual(H.timers.size, 0); assert.strictEqual(imgs.live.length, 0);
  assert.strictEqual(X.ios.filter(i => i.connected).length, 0);
  assert.strictEqual((H.docListeners.visibilitychange || []).length, 0);
  net.mode = 'wait';
  const n = make(bridge); see(); await settle(); n.stop(); net.waiting[0](); await settle();
  assert.strictEqual(n.log.ready + n.log.fail, 0); assert.strictEqual(imgs.live.length, 0);
});

check('P9 a card taken off the page ends itself', async () => {
  const m = make(bug); see(); await settle();
  m.host.remove(); H.advance(3000); await settle();
  assert.strictEqual(H.timers.size, 0); assert.strictEqual(imgs.live.length, 0);
});

check('P10 offline: it says so once, and draws nothing', async () => {
  net.mode = 'fail';
  const m = make(bug); see(); await settle(); see(false); see(); await settle();
  assert.strictEqual(m.log.fail, 1); assert.strictEqual(m.log.ready, 0); assert.strictEqual(canvas(m), null);
  assert.strictEqual(H.timers.size, 0);
});

check('P10b no answer at all: it gives up once, keeps the late sheet for next time, and does not wait when nobody is looking', async () => {
  net.mode = 'wait';
  const m = make(bug); H.advance(PATIENCE_MS * 2); assert.strictEqual(m.log.fail, 0, 'off screen nothing was asked for');
  see(); await settle(); H.advance(PATIENCE_MS - 1); assert.strictEqual(m.log.fail, 0);
  H.advance(1); assert.strictEqual(m.log.fail, 1); assert.strictEqual(H.timers.size, 0);
  net.waiting[0](); await settle(); assert.strictEqual(m.log.ready, 0, 'it does not take the photo away again'); assert.strictEqual(imgs.live.length, 0);
  const n = make(bug, { plugin: m.o.plugin }); see(); await settle(); assert.strictEqual(n.log.ready, 1); assert.strictEqual(net.asked.length, 1); n.stop();
  /* a sheet that came while the card was scrolled away is no failure */
  const p = make(bridge); see(); await settle(); see(false); net.waiting[1](); await settle(); H.advance(PATIENCE_MS * 2);
  assert.strictEqual(p.log.fail, 0); see(); await settle(); assert.strictEqual(p.log.ready, 1); p.stop();
});

check('P10c only time spent looking counts, away and back is a new visit, a page redrawn meanwhile is not, and a stuck download is asked for again', async () => {
  net.mode = 'wait';
  const m = make(bug); see(); await settle(); H.advance(PATIENCE_MS - 1000);
  for (const [away, back] of [[() => see(false), () => see()], [() => showWindow(false), () => showWindow(true)]]) {
    away(); H.advance(PATIENCE_MS * 3); await settle(); assert.strictEqual(m.log.fail, 0, 'nobody is looking'); back(); await settle();
  }
  H.advance(PATIENCE_MS - 1); assert.strictEqual(m.log.fail, 0); H.advance(1); assert.strictEqual(m.log.fail, 1); m.stop();
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  const clock = {}; let a = make(bug, { clock, plugin: m.o.plugin }); see(); await settle();
  assert.strictEqual(net.asked.length, 2, 'a new try, not the stuck one');
  for (let i = 0; i < 2; i++) { H.advance(4000); a.stop(); a = make(bug, { clock, plugin: m.o.plugin }); see(); await settle(); }
  H.advance(PATIENCE_MS - 8001); assert.strictEqual(a.log.fail, 0); H.advance(1); assert.strictEqual(a.log.fail, 1); a.stop();
  /* the other theme's sheet is another download, with its own time */
  const t = make(walk); see(); await settle(); H.advance(PATIENCE_MS - 1); theme(false); await settle();
  H.advance(PATIENCE_MS - 1); assert.strictEqual(t.log.fail, 0); H.advance(1); assert.strictEqual(t.log.fail, 1); t.stop();
  net.waiting.forEach(f => f()); await settle(); assert.strictEqual(imgs.live.length, 0);
});

check('P10d a download that failed late does not leave the next try short of time', async () => {
  const S = require(path.join(H.SRC, 'exercise-clip-store')), clock = {};
  net.mode = 'wait'; const m = make(bug, { clock }); see(); await settle(); H.advance(PATIENCE_MS - 1000);
  net.mode = 'fail'; net.waiting.shift()(); await settle(); assert.strictEqual(m.log.fail, 1); m.stop(); S.forgetFailures();
  net.mode = 'wait'; const n = make(bug, { clock, plugin: m.o.plugin }); see(); await settle(); H.advance(PATIENCE_MS - 1);
  assert.strictEqual(n.log.fail, 0); net.waiting.shift()(); await settle(); assert.strictEqual(n.log.ready, 1); n.stop();
});

check('P10e a given-up download that fails, or lands, after a newer one was kept does not hide the clip', async () => {
  const S = require(path.join(H.SRC, 'exercise-clip-store')), sheet = C.sheetFor(bug, {}, 'dark');
  for (const late of ['fail', 'ok']) {
    const plugin = { app: { vault: X.vault() }, settings: {} }, create = plugin.app.vault.createBinary;
    plugin.app.vault.createBinary = async (p, b) => { if (plugin.app.vault.files.has(p)) throw new Error('File already exists.'); return create(p, b); };
    net.mode = 'wait'; net.waiting.length = 0;
    const old = S.fetchSheet(plugin, sheet); await settle(); S.giveUpOn(plugin, sheet); S.forgetFailures();
    if (late === 'fail') { net.mode = 'ok'; await S.fetchSheet(plugin, sheet); net.mode = 'fail'; net.waiting[0](); assert.ok(await old); }
    else { const b = S.fetchSheet(plugin, sheet); await settle(); net.waiting.forEach(f => f()); assert.ok(await old); assert.ok(await b); }
    assert.ok(S.keptSheet(plugin, sheet)); assert.strictEqual(S.recentlyFailed(plugin, sheet), false, late);
  }
});

check('P10f coming back later is a new visit with the full time, whatever became of the download meanwhile', async () => {
  const S = require(path.join(H.SRC, 'exercise-clip-store'));
  for (const meanwhile of ['still going', 'failed']) {
    net.waiting.length = 0; S.forgetFailures();
    const clock = {}; net.mode = 'wait'; const m = make(bug, { clock }); see(); await settle(); H.advance(PATIENCE_MS - 500); m.stop();
    if (meanwhile === 'failed') { net.mode = 'fail'; net.waiting.shift()(); await settle(); net.mode = 'wait'; }
    H.advance(70000); S.forgetFailures();
    const n = make(bug, { clock, plugin: m.o.plugin }); see(); await settle(); H.advance(PATIENCE_MS - 1);
    assert.strictEqual(n.log.fail, 0, meanwhile); net.waiting.forEach(f => f()); await settle(); assert.strictEqual(n.log.ready, 1, meanwhile); n.stop();
  }
});

check('P11 a stored sheet that will not decode, or has the wrong shape, is fetched once more, then given up', async () => {
  for (const mode of ['broken', 'short']) {
    net.asked.length = 0; imgs.mode = mode;
    const m = make(bug); see(); await settle();
    assert.strictEqual(net.asked.length, 2, mode); assert.strictEqual(m.log.fail, 1, mode); assert.strictEqual(imgs.live.length, 0, mode);
    const n = make(bug, { plugin: m.o.plugin }); see(); await settle();
    assert.strictEqual(net.asked.length, 2, 'and not again straight away');
    assert.strictEqual(n.log.fail, 1);
    require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  }
});

check('P12 the full-screen one always takes the dark sheet, and rests the one under it', async () => {
  theme(false);
  const under = make(bug); see(); await settle();
  assert.ok(/male-light/.test(drawn[drawn.length - 1][3]));
  const top = make(bug, { exclusive: true, theme: 'dark', plugin: under.o.plugin }); await settle();
  assert.ok(/male-dark/.test(drawn[drawn.length - 1][3]));
  assert.strictEqual(imgs.live.length, 1, 'one sheet in memory');
  theme(true); await settle(); theme(false); await settle();
  assert.ok(/male-dark/.test(drawn[drawn.length - 1][3]), 'a theme change does not reach it');
  drawn.length = 0; H.advance(2000);
  assert.ok(drawn.length && drawn.every(d => d[0] === canvas(top)));
  top.stop(); await settle(); H.advance(2000);
  assert.strictEqual(drawn[drawn.length - 1][0], canvas(under), 'and it wakes again');
  under.stop();
});

check('P13 pause freezes the frame, step walks the frames and wraps, play goes on from there', async () => {
  const m = make(bug, { exclusive: true, theme: 'dark' }); await settle();
  m.stop.setPlaying(false); assert.strictEqual(m.stop.isPlaying(), false);
  drawn.length = 0; H.advance(5000); assert.strictEqual(drawn.length, 0);
  const seq = C.sequence(bug), at = seq.indexOf(bug.still);
  m.stop.step(1); m.stop.step(-1); m.stop.step(-1);
  assert.deepStrictEqual(frames(bug), [1, 0, -1].map(d => seq[(at + d + seq.length) % seq.length]));
  m.stop.setPlaying(true); H.advance(C.holdMs(bug, seq[(at - 1 + seq.length) % seq.length]));
  assert.strictEqual(drawn.length, 4);
  m.stop();
});

check('P14 a redrawn page carries on: same canvas at once, same place in the movement', async () => {
  const clock = {};
  const a = make(bug, { clock }); see(); await settle(); H.advance(700);
  const last = drawn[drawn.length - 1], c = canvas(a);
  a.stop();
  const b = make(bug, { clock, plugin: a.o.plugin });
  assert.strictEqual(canvas(b), c, 'no flash of the photo between two sets'); assert.strictEqual(b.log.ready, 1);
  see(); await settle();
  assert.strictEqual(X.frameOf(bug, drawn[drawn.length - 1]), X.frameOf(bug, last));
  b.stop();
  a.o.plugin.settings.exerciseBody = 'female';
  const d = make(bug, { clock, plugin: a.o.plugin });
  assert.strictEqual(canvas(d), null, 'never the wrong body');
  d.stop();
});

check('P15 no IntersectionObserver: a still picture, never an animation nobody can pause', async () => {
  const IO = H.win.IntersectionObserver; delete H.win.IntersectionObserver;
  try { const m = make(bug); await settle(); H.advance(5000); assert.deepStrictEqual(frames(bug), [bug.still]); m.stop(); } finally { H.win.IntersectionObserver = IO; }
});

/* ---- the larger sheet, full screen only ---- */
const LARGE = /-large\./;
const heldNow = () => imgs.live.map(i => (LARGE.test(i.src) ? 'large' : 'usual'));
const full = (clip, extra) => make(clip, Object.assign({ exclusive: true, theme: 'dark' }, extra || {}));
const size = c => [Number(c.getAttribute('width')), Number(c.getAttribute('height'))];

check('G1 full screen: the usual clip plays, then the large sheet takes over in the same canvas, on the same frame and beat', async () => {
  X.madeUpLarge(walk);
  net.mode = 'wait';
  const m = full(walk); await settle();
  assert.strictEqual(net.asked.length, 1, 'the usual one first'); assert.ok(!LARGE.test(net.asked[0]));
  net.waiting[0](); await settle();
  assert.strictEqual(net.asked.length, 2); assert.ok(/farmer-male-dark-large\.webp$/.test(net.asked[1]));
  H.advance(walk.stepMs * 3 + 60); assert.deepStrictEqual(frames(walk), [0, 1, 2, 3], 'playing while it downloads');
  const c = canvas(m); assert.deepStrictEqual(heldNow(), ['usual']);
  net.waiting[1](); await settle();
  assert.strictEqual(canvas(m), c); assert.strictEqual(m.log.ready, 1);
  assert.deepStrictEqual(size(c), [Math.round(walk.w * 1.5), Math.round(walk.h * 1.5)]);
  assert.deepStrictEqual(frames(walk), [0, 1, 2, 3, 3], 'the frame that was showing, sharper');
  assert.deepStrictEqual(heldNow(), ['large'], 'and only that sheet is held');
  H.advance(walk.stepMs - 61); assert.strictEqual(drawn.length, 5); H.advance(1);
  assert.deepStrictEqual(frames(walk).slice(4), [3, 4], 'the next frame comes when it was due');
  m.stop(); await settle(); assert.deepStrictEqual(heldNow(), []); assert.strictEqual(H.timers.size, 0);
});

check('G2 there-and-back keeps its order and its wait at the far end on the large sheet', async () => {
  X.madeUpLarge(bug);
  const m = full(bug); await settle(); drawn.length = 0;
  const seq = C.sequence(bug); let i = seq.indexOf(bug.still);
  for (let k = 0; k < 25; k++) { H.advance(C.holdMs(bug, seq[i]) - 1); assert.strictEqual(drawn.length, k); H.advance(1); i = (i + 1) % seq.length; assert.strictEqual(frames(bug)[k], seq[i]); }
  assert.ok(drawn.every(d => LARGE.test(d[3]))); m.stop();
});

check('G3 anywhere but full screen, and for a clip without one, no large sheet is asked for', async () => {
  X.madeUpLarge(walk);
  let m = make(walk); see(); await settle(); H.advance(3000); m.stop();
  m = full(bug); await settle(); m.stop();
  assert.ok(net.asked.length === 2 && !net.asked.some(u => LARGE.test(u)), net.asked.join());
});

check('G4 no large sheet to be had: the usual clip plays on, and it is not asked for again straight away', async () => {
  for (const how of ['fail', 'broken']) {
    X.madeUpLarge(walk); net.asked.length = drawn.length = 0; net.large = how === 'fail' ? 'fail' : 'ok'; imgs.mode = how === 'broken' ? 'large broken' : 'ok';
    const m = full(walk); await settle(); H.advance(2000); await settle();
    const asked = net.asked.filter(u => LARGE.test(u)).length;
    assert.strictEqual(asked, how === 'fail' ? 1 : 2, how + ': a stored file that will not draw is fetched once more');
    assert.strictEqual(m.log.fail, 0); assert.ok(m.stop.isPlaying()); assert.ok(drawn.length > 10); assert.deepStrictEqual(heldNow(), ['usual']);
    assert.deepStrictEqual(size(canvas(m)), [walk.w, walk.h]); m.stop();
    const n = full(walk, { plugin: m.o.plugin }); await settle(); assert.strictEqual(net.asked.filter(u => LARGE.test(u)).length, asked); assert.ok(canvas(n)); n.stop();
    assert.deepStrictEqual(heldNow(), []);
    require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  }
});

check('G5 closed or hidden while it downloads: it is kept, not decoded; the next time it is not downloaded again', async () => {
  X.madeUpLarge(walk);
  net.mode = 'wait';
  const m = full(walk); await settle(); net.waiting.shift()(); await settle(); assert.ok(LARGE.test(net.asked[1]));
  const decoded = []; const make0 = H.document.createElement;
  H.document.createElement = t => { const n = make0(t); if (t === 'img') decoded.push(n); return n; };
  try {
    showWindow(false); net.waiting.shift()(); await settle();
    assert.strictEqual(decoded.length, 0); assert.deepStrictEqual(heldNow(), []);
    showWindow(true); await settle(); assert.deepStrictEqual(heldNow(), ['large']);
    m.stop(); assert.deepStrictEqual(heldNow(), []); assert.strictEqual(net.asked.length, 2);
  } finally { H.document.createElement = make0; }
  net.mode = 'ok';
  const n = full(walk, { plugin: m.o.plugin }); await settle(); assert.deepStrictEqual(heldNow(), ['large']); assert.strictEqual(net.asked.length, 2);
  n.stop(); assert.deepStrictEqual(heldNow(), []);
});

check('G6 back from a hidden window it opens the large sheet alone; if that has gone, the usual clip', async () => {
  X.madeUpLarge(walk);
  const m = full(walk); await settle(); assert.deepStrictEqual(heldNow(), ['large']);
  showWindow(false); assert.deepStrictEqual(heldNow(), []); drawn.length = 0;
  showWindow(true); await settle(); H.advance(300); assert.ok(drawn.length && drawn.every(d => LARGE.test(d[3])));
  showWindow(false); for (const k of [...m.vault.files.keys()]) if (LARGE.test(k)) m.vault.files.delete(k);
  net.mode = 'fail'; drawn.length = 0; showWindow(true); await settle(); H.advance(300);
  assert.ok(drawn.length && drawn.every(d => !LARGE.test(d[3]))); assert.strictEqual(m.log.fail, 0); assert.deepStrictEqual(size(canvas(m)), [walk.w, walk.h]);
  assert.deepStrictEqual(heldNow(), ['usual']); m.stop();
});

check('G7 paused: the frame on show gets sharper and stays put; the body is the one in use', async () => {
  X.madeUpLarge(walk);
  const m = full(walk, { autoPlay: false, plugin: { app: { vault: X.vault() }, settings: { exerciseBody: 'female' } } }); await settle(); H.advance(5000);
  assert.deepStrictEqual(frames(walk), [walk.still, walk.still]); assert.ok(/farmer-female-dark-large/.test(drawn[1][3])); assert.strictEqual(H.timers.size, 0); m.stop();
});

check('G9 the large sheet arrives while the usual one is being fetched again: the late one is not decoded beside it', async () => {
  X.madeUpLarge(walk); net.mode = 'wait';
  const m = full(walk); await settle(); net.waiting.shift()(); await settle();   // the usual one is up, the large one on its way
  showWindow(false); for (const k of [...m.vault.files.keys()]) if (/farmer/.test(k)) m.vault.files.delete(k);
  showWindow(true); await settle(); assert.strictEqual(net.waiting.length, 2);
  net.waiting[0](); await settle(); assert.deepStrictEqual(heldNow(), ['large']);
  let decoded = 0; const make0 = H.document.createElement;
  H.document.createElement = t => { if (t === 'img') decoded++; return make0(t); };
  try { net.waiting[1](); await settle(); } finally { H.document.createElement = make0; }
  assert.strictEqual(decoded, 0); assert.deepStrictEqual(heldNow(), ['large']); m.stop();
});

X.run('exercise clip player');
