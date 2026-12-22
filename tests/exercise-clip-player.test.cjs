'use strict';
/* PLAYING A CLIP (src/exercise-clip-player.js), on a recording canvas and a fake clock: the frames drawn and when, what
   stops it, how many decoded sheets are held, and what happens when the sheet cannot be had. */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, imgs, drawn, see, theme, showWindow, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { mountClip } = require(path.join(H.SRC, 'exercise-clip-player'));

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

X.run('exercise clip player');
