'use strict';
/* Audit 5 Dec, fix 8: RepCounterModal never leaves a second devicemotion listener running.

   Old behaviour: a non-'listening' status (the silent-sensor 'nosensor' timeout) cleared this.motion
   but not this._stopMotion, so the listener stayed attached; tapping Motion again started another and
   `.then(stop => this._stopMotion = stop)` overwrote the first stop without calling it. Every rep was
   counted twice and one listener outlived the modal. The same overwrite happened when the sensitivity
   picker restarted detection while a permission prompt was still open.

   Drives the real modal against a fake motion-source (module-cache stub) that keeps a live-listener
   set, so "how many listeners are attached" is a number. Synthetic data only. */
const assert = require('node:assert');
const { mkNode } = require('./f3-stub.js');

const live = new Set();
const calls = [];
let manual = false;       // when true, each start's promise is resolved by the test
const fake = {
  motionAvailable: () => true,
  startMotionCounter(opts) {
    const call = { opts, listener: {}, stops: 0, resolve: null };
    calls.push(call);
    live.add(call.listener);
    const stop = () => { call.stops++; live.delete(call.listener); };
    if (manual) return new Promise(r => { call.resolve = () => r(stop); });
    return Promise.resolve(stop);
  },
};
const msPath = require.resolve('../src/motion-source');
require.cache[msPath] = { id: msPath, filename: msPath, loaded: true, exports: fake };

const { RepCounterModal } = require('../src/rep-counter-modal');
const tick = () => new Promise(r => setImmediate(r));
const make = () => { calls.length = 0; live.clear(); const m = new RepCounterModal({}, { exerciseName: 'Synthetic', onMotionPref() {}, onSensitivity() {} }); m.contentEl = mkNode('div'); return m; };

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); }
};

(async () => {
  await check('a failed status releases its listener; tapping Motion again leaves exactly one', async () => {
    manual = false;
    const m = make();
    m.toggleMotion(); await tick();
    assert.strictEqual(live.size, 1, 'first start attaches one listener');
    calls[0].opts.onStatus('nosensor');
    assert.strictEqual(m.motion, false);
    assert.strictEqual(calls[0].stops, 1, 'the nosensor fallback must call the first stop');
    assert.strictEqual(live.size, 0);
    m.toggleMotion(); await tick();
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(live.size, 1, 'only one listener may be live after the second tap');
    m.onClose(); // modal close must release it
    assert.strictEqual(live.size, 0, 'no listener outlives the modal');
  });

  await check('overlapping starts (sensitivity picked during the permission prompt) end with one listener', async () => {
    manual = true;
    const m = make();
    m.toggleMotion();                 // start #1, prompt still open
    m.pickSensitivity('high');        // restart: start #2
    assert.strictEqual(calls.length, 2);
    calls[0].resolve(); await tick();
    calls[1].resolve(); await tick();
    assert.strictEqual(live.size, 1, 'the earlier start must be stopped when the later one takes over');
    assert.strictEqual(calls[0].stops, 1);
    m.onClose();
    assert.strictEqual(live.size, 0);
    manual = false;
  });

  await check('toggle off while the prompt is open still stops the late sensor (existing guard kept)', async () => {
    manual = true;
    const m = make();
    m.toggleMotion();
    m.toggleMotion();                 // off
    calls[0].resolve(); await tick();
    assert.strictEqual(live.size, 0);
    manual = false;
  });

  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('audit-1205-media-motion-listener: all passed');
})();
