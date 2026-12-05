'use strict';
/* AUDIT 5 DEC 2026, round 2 — photo-capture.
   commit() awaits onCaptured and keeps the modal on a retry screen when the save
   fails. But Escape / X while the save was in flight closed the modal (onClose
   clears the screen and revokes the preview), and a save that then failed lost the
   bytes. close() now defers while a save is in flight: success closes, failure
   stays open on the retry screen. Nothing in flight closes at once, and the host
   Modal.close runs exactly once. Uses the REAL close() over a stub Modal base. */
const assert = require('node:assert');
const { mkNode, stub } = require('./f3-stub.js');

stub.Notice = class {};
let superCloses = 0;
stub.Modal = class { close() { superCloses++; this.onClose(); } };
URL.createObjectURL = () => 'blob:fake';
URL.revokeObjectURL = () => {};
Object.defineProperty(global, 'navigator', { value: {}, configurable: true });

const { PhotoCaptureModal } = require('../src/photo-capture');

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); }
};
const tick = () => new Promise(r => setImmediate(r));
const walk = (n, out = []) => { for (const c of n.children || []) { if (c.nodeType === 1) { out.push(c); walk(c, out); } } return out; };
const buttonLabelled = (root, text) => walk(root).filter(n => n.tag === 'button').find(b => b.textContent.includes(text));
const BYTES = new Uint8Array([1, 2, 3]).buffer;

function open(onCaptured) {
  superCloses = 0;
  const m = new PhotoCaptureModal({}, { pose: 'standing', onCaptured });
  m.contentEl = mkNode('div'); m.contentEl.isConnected = true;
  m.modalEl = { addClass() {} };
  m.onOpen();
  return m;
}

(async () => {
  await check('a close while a save is in flight is deferred; the save then FAILS -> still open on the retry screen with the bytes', async () => {
    let release;
    const m = open(() => new Promise(r => { release = r; }));
    m.commit(BYTES);
    m.close();                                   // Escape / X
    assert.strictEqual(superCloses, 0, 'must not close while saving');
    assert.strictEqual(m.closed, false);
    release(false);
    await tick();
    assert.strictEqual(superCloses, 0, 'a failed save keeps the modal open');
    assert.strictEqual(m.closed, false);
    assert.strictEqual(m.pending && m.pending.bytes, BYTES, 'the bytes survive');
    assert.ok(buttonLabelled(m.contentEl, 'Try saving again'), 'retry screen is showing');
  });

  await check('a rejected save behaves the same', async () => {
    let fail;
    const m = open(() => new Promise((_, rej) => { fail = rej; }));
    m.commit(BYTES); m.close();
    fail(new Error('disk full'));
    await tick();
    assert.strictEqual(superCloses, 0);
    assert.ok(m.pending && m.pending.bytes === BYTES);
  });

  await check('a close deferred during a save that SUCCEEDS closes, exactly once (even if asked twice)', async () => {
    let release;
    const m = open(() => new Promise(r => { release = r; }));
    m.commit(BYTES); m.close(); m.close();
    release(true);
    await tick();
    assert.strictEqual(superCloses, 1);
    assert.strictEqual(m.closed, true);
  });

  await check('after a failed save the deferred request is spent: the next close (nothing in flight) closes at once', async () => {
    let release;
    const m = open(() => new Promise(r => { release = r; }));
    m.commit(BYTES); m.close(); release(false); await tick();
    assert.strictEqual(superCloses, 0);
    m.close();
    assert.strictEqual(superCloses, 1);
  });

  await check('a normal close with nothing in flight closes at once, once', () => {
    const m = open(() => true);
    m.close();
    assert.strictEqual(superCloses, 1);
    assert.strictEqual(m.closed, true);
  });

  await check('a save that succeeds with no close request closes once (no double close)', async () => {
    const m = open(async () => true);
    m.commit(BYTES);
    await tick();
    assert.strictEqual(superCloses, 1);
  });

  if (failed) { console.error(`audit-1205b parse photo-close: ${failed} FAILED`); process.exit(1); }
  console.log('audit-1205b parse photo-close OK');
})();
