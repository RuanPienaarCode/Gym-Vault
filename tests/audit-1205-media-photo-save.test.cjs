'use strict';
/* Audit 5 Dec, fixes 7 and 18: a progress photo is not lost, and never saved empty.

   7.  commit() called onCaptured and closed the modal at once; page-profile's handler only showed a
       Notice when the save failed, so the shot was gone. Now onCaptured may return a promise: false
       (or a rejection) keeps the modal open on the review screen with the bytes and a retry button;
       true or undefined (a caller that does not report) closes, as before.
   18. toJpegBytes turned a 0x0 canvas / WebKit's bare "data:," into an empty buffer that was saved as
       a 0-byte .jpg. It now throws 'could not encode the photo', and both call sites catch it.

   Drives the real photo-capture.js and page-profile.js over the shared DOM stub. Synthetic bytes. */
const assert = require('node:assert');
const { mkNode, stub } = require('./f3-stub.js');

const notices = [];
stub.Notice = class { constructor(msg) { notices.push(String(msg)); } };
const urls = { made: 0, revoked: [] };
URL.createObjectURL = () => `blob:fake-${++urls.made}`;
URL.revokeObjectURL = u => { urls.revoked.push(u); };

/* canvas stub: the encoded result is chosen by the test */
let encoded = 'data:,';
const baseCreate = global.document.createElement;
global.document.createElement = tag => {
  const n = baseCreate(tag);
  if (tag === 'canvas') { n.getContext = () => ({ drawImage() {} }); n.toDataURL = () => encoded; }
  return n;
};

const { PhotoCaptureModal, toJpegBytes } = require('../src/photo-capture');

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); }
};
const tick = () => new Promise(r => setImmediate(r));
const walk = (n, out = []) => { for (const c of n.children || []) { if (c.nodeType === 1) { out.push(c); walk(c, out); } } return out; };
const byTag = (root, tag) => walk(root).filter(n => n.tag === tag);
const byClass = (root, cls) => walk(root).filter(n => String(n.className).split(/\s+/).includes(cls));
const buttonLabelled = (root, text) => byTag(root, 'button').find(b => b.textContent.includes(text));

/* a modal with just enough Obsidian chrome: contentEl, modalEl, close() */
function open(opts) {
  const m = new PhotoCaptureModal({}, Object.assign({ pose: 'standing' }, opts));
  m.contentEl = mkNode('div');
  m.contentEl.isConnected = true;
  m.modalEl = { addClass() {} };
  m.closes = 0;
  m.close = () => { m.closes++; m.onClose(); };
  m.onOpen();
  return m;
}
const BYTES = new Uint8Array([1, 2, 3, 4]).buffer;

(async () => {
  /* ---- 18: toJpegBytes ---- */
  await check('18: a blank "data:," encode throws instead of returning an empty buffer', () => {
    encoded = 'data:,';
    assert.throws(() => toJpegBytes({}, 640, 480), /could not encode the photo/);
  });
  await check('18: a 0x0 source throws', () => {
    encoded = 'data:image/jpeg;base64,/9j/AA==';
    assert.throws(() => toJpegBytes({}, 0, 480), /could not encode the photo/);
    assert.throws(() => toJpegBytes({}, 640, 0), /could not encode the photo/);
  });
  await check('18: a real encode still returns its bytes', () => {
    encoded = 'data:image/jpeg;base64,/9j/AA==';
    const buf = toJpegBytes({}, 640, 480);
    assert.deepStrictEqual([...new Uint8Array(buf)], [0xff, 0xd8, 0xff, 0x00]);
  });

  /* ---- 18: the two call sites ---- */
  const liveNav = { mediaDevices: { getUserMedia: () => new Promise(() => {}) } };
  await check('18: live shoot with a blank encode shows a Notice, keeps the camera, does not save', async () => {
    Object.defineProperty(global, 'navigator', { value: liveNav, configurable: true });
    encoded = 'data:,';
    notices.length = 0;
    let saved = 0;
    const m = open({ onCaptured: () => { saved++; } });
    const video = byClass(m.contentEl, 'gv-photo-video')[0];
    video.videoWidth = 640; video.videoHeight = 480;
    let stopped = 0;
    m.stream = { getTracks: () => [{ stop() { stopped++; } }] };
    buttonLabelled(m.contentEl, 'Take photo').click();
    assert.strictEqual(saved, 0, 'nothing may be saved');
    assert.strictEqual(m.closes, 0);
    assert.strictEqual(stopped, 0, 'the camera stays live for another try');
    assert.ok(notices.some(t => /could not encode the photo/.test(t)), 'a Notice must say why');
  });

  await check('18: handoff with a blank image revokes its object URL, shows a Notice, does not save', async () => {
    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    encoded = 'data:,';
    notices.length = 0; urls.revoked.length = 0; urls.made = 0;
    global.Image = class { set src(v) { this._src = v; Promise.resolve().then(() => this.onload()); } get naturalWidth() { return 0; } get naturalHeight() { return 0; } };
    let saved = 0;
    const m = open({ onCaptured: () => { saved++; } });
    const input = byTag(m.contentEl, 'input')[0];
    input.files = [{}];
    input.listeners.change[0]();
    await tick();
    assert.strictEqual(saved, 0);
    assert.strictEqual(m.closes, 0);
    assert.deepStrictEqual(urls.revoked, ['blob:fake-1'], 'the picked file\'s object URL must be revoked');
    assert.ok(notices.some(t => /could not encode the photo/.test(t)));
    delete global.Image;
  });

  /* ---- 7: commit contract ---- */
  await check('7: onCaptured resolving false keeps the shot on a review screen with a retry', async () => {
    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    let calls = 0, outcome = false;
    const seen = [];
    const m = open({ onCaptured: async (bytes, date) => { calls++; seen.push(bytes); return outcome; } });
    m.commit(BYTES);
    await tick();
    assert.strictEqual(m.closes, 0, 'the modal must stay open when the save failed');
    assert.strictEqual(m.pending && m.pending.bytes, BYTES, 'the bytes are kept');
    const retry = buttonLabelled(m.contentEl, 'Try saving again');
    assert.ok(retry, 'the review screen offers a retry');
    assert.ok(buttonLabelled(m.contentEl, 'Retake'), 'and a retake');
    outcome = true;
    retry.click();
    await tick();
    assert.strictEqual(calls, 2);
    assert.strictEqual(seen[1], BYTES, 'the retry saves the very same bytes');
    assert.strictEqual(m.closes, 1, 'closes once the save succeeds');
  });

  await check('7: onCaptured rejecting is treated as a failed save', async () => {
    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    const m = open({ onCaptured: () => Promise.reject(new Error('disk full')) });
    m.commit(BYTES);
    await tick();
    assert.strictEqual(m.closes, 0);
    assert.ok(m.pending && m.pending.bytes === BYTES);
  });

  await check('7: a caller whose onCaptured returns undefined (sync or async) still closes', async () => {
    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    const a = open({ onCaptured: () => {} });
    a.commit(BYTES);
    assert.strictEqual(a.closes, 1, 'a non-promise result closes immediately, as before');
    const b = open({ onCaptured: async () => {} });
    b.commit(BYTES);
    await tick();
    assert.strictEqual(b.closes, 1);
    const c = open({ onCaptured: async () => true });
    c.commit(BYTES);
    await tick();
    assert.strictEqual(c.closes, 1);
  });

  await check('7: a second commit while one is saving is ignored (no double save)', async () => {
    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    let calls = 0, release;
    const m = open({ onCaptured: () => { calls++; return new Promise(r => { release = () => r(true); }); } });
    m.commit(BYTES); m.commit(BYTES);
    assert.strictEqual(calls, 1);
    release(); await tick();
    assert.strictEqual(m.closes, 1);
  });

  /* ---- 7: page-profile's handler ---- */
  await check('7: page-profile\'s handler resolves false on a failed save and true on a good one', async () => {
    const real = require('../src/photo-capture');
    const Orig = real.PhotoCaptureModal;
    let captured = null;
    // page-profile destructures PhotoCaptureModal at load, so patch before it is required
    real.PhotoCaptureModal = class { constructor(app, o) { captured = o; } open() {} };
    delete require.cache[require.resolve('../src/page-profile')];
    const profile = require('../src/page-profile');
    real.PhotoCaptureModal = Orig;

    let failSave = true, listed = 0;
    const msgs = [];
    const ctx = {
      data: { profile: { fm: {}, body: '' }, body: [], bodyFile: null },
      settings: {}, state: {}, app: {}, nav() {}, notice: m => msgs.push(m), reload() {}, openFile() {},
      io: {
        listPhotos: async () => { listed++; return []; },
        photoSrc: () => '',
        savePhoto: async () => { if (failSave) throw new Error('disk full'); },
      },
    };
    const mk = global.document.createElement;
    global.document.createElement = tag => { const n = mk(tag); n.isConnected = true; return n; };
    const root = mkNode('div');
    profile.render(ctx, root);
    global.document.createElement = mk;
    await tick();
    const first = buttonLabelled(root, 'First photo');
    assert.ok(first, 'the photos section painted');
    first.click();
    assert.ok(captured && typeof captured.onCaptured === 'function');

    assert.strictEqual(await captured.onCaptured(BYTES, '2026-12-05'), false, 'failed save -> false');
    assert.ok(msgs.some(m => /could not save that photo/.test(m)));
    failSave = false;
    assert.strictEqual(await captured.onCaptured(BYTES, '2026-12-05'), true, 'good save -> true');
    assert.ok(msgs.some(m => /progress photo saved/.test(m)));
    // a repaint that throws AFTER a good save is not a failed save (a retry would write the photo twice)
    ctx.io.listPhotos = async () => { throw new Error('list failed'); };
    assert.strictEqual(await captured.onCaptured(BYTES, '2026-12-05'), true);
  });

  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('audit-1205-media-photo-save: all passed');
})();
