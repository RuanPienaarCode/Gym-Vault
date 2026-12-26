'use strict';
/* FETCHING AND KEEPING A CLIP SHEET (src/exercise-clip-store.js): downloaded once, on first need, into
   Gym/Attachments/Exercise clips; only a whole WebP of the right size is kept; a failure never leaves a file;
   "Download images for offline" takes one body in both themes, and only for exercises that show a clip. */
const assert = require('node:assert');
const Module = require('node:module');

let answer = null; const asked = [];
const stub = { normalizePath: p => p, requestUrl: async o => { asked.push(o.url); return answer(o.url); }, setIcon() {}, Notice: class {}, Modal: class {}, TFile: class {}, TFolder: class {} };
const load = Module._load;
Module._load = function (req, ...r) { return req === 'obsidian' ? stub : load.call(this, req, ...r); };

const C = require('../src/exercise-clips');
const S = require('../src/exercise-clip-store');

/* a WebP of exactly `n` bytes, as far as its header goes */
const webp = n => { const b = new Uint8Array(n); const v = new DataView(b.buffer); b.set([0x52, 0x49, 0x46, 0x46], 0); v.setUint32(4, n - 8, true); b.set([0x57, 0x45, 0x42, 0x50], 8); return b.buffer; };
const good = url => { const m = /\/([a-z]+)-(\w+)-(\w+)\.webp$/.exec(url); return { status: 200, headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(C.CLIPS[m[1]].bytes[`${m[2]}-${m[3]}`]) }; };

function vault() {
  const files = new Map(); const writes = [];
  const folder = path => ({ path, get children() { return [...files.values()].filter(f => f.path.slice(0, f.path.lastIndexOf('/')) === path); } });
  files.set('Gym', folder('Gym'));
  return {
    files, writes,
    getAbstractFileByPath: p => files.get(p) || null,
    createFolder: async p => { files.set(p, folder(p)); },
    createBinary: async (p, buf) => { if (files.has(p)) throw new Error('File already exists.'); writes.push(p); const f = { path: p, stat: { size: buf.byteLength } }; files.set(p, f); return f; },
    modifyBinary: async (f, buf) => { writes.push('modify ' + f.path); f.stat = { size: buf.byteLength }; },
    getResourcePath: f => 'app://' + f.path,
  };
}
const plugin = extra => ({ app: { vault: vault() }, settings: Object.assign({ gymFolder: 'Gym' }, extra || {}) });
const sheets = p => [...p.app.vault.files.keys()].filter(k => /\.webp$/.test(k));
const bug = C.clipNamed('Dead Bug');
const dark = C.sheetFor(bug, {}, 'dark');

const results = [];
const check = async (name, fn) => {
  asked.length = 0; answer = good; S.forgetFailures();
  const err = console.error; console.error = () => {};
  try { await fn(); results.push([name]); } catch (e) { results.push([name, e]); } finally { console.error = err; }
};

(async () => {
  await check('K1 downloaded once, kept, and marked as our own write', async () => {
    const p = plugin();
    assert.strictEqual(S.keptSheet(p, dark), null);
    const f = await S.fetchSheet(p, dark);
    assert.ok(/^Gym\/Attachments\/Exercise clips\/deadbug-male-dark\..*webp$/.test(f.path), f.path);
    assert.strictEqual(S.keptSheet(p, dark), f);
    assert.ok(p._ownWrites.has(f.path), 'the watcher must not reload the page for it');
    await S.fetchSheet(p, dark);
    assert.strictEqual(asked.length, 1);
  });
  await check('K2 two views asking at once share one download', async () => {
    const p = plugin();
    const [a, b] = await Promise.all([S.fetchSheet(p, dark), S.fetchSheet(p, dark)]);
    assert.strictEqual(a, b); assert.strictEqual(asked.length, 1);
  });
  await check('K3 an HTML page, a cut-off file, a wrong size and an error are all refused, and leave no file', async () => {
    const bad = {
      html: () => ({ headers: { 'content-type': 'text/html' }, arrayBuffer: webp(dark.bytes) }),
      notWebp: () => ({ headers: { 'content-type': 'image/webp' }, arrayBuffer: new ArrayBuffer(dark.bytes) }),
      cut: () => ({ headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(dark.bytes).slice(0, 5000) }),
      other: () => ({ headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(dark.bytes + 2) }),
      offline: () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); },
    };
    for (const k of Object.keys(bad)) {
      const p = plugin(); answer = bad[k]; S.forgetFailures();
      await assert.rejects(S.fetchSheet(p, dark), undefined, k);
      assert.deepStrictEqual(sheets(p), [], k);
    }
  });
  await check('K4 after a failure it does not ask again on every set, and does ask again later', async () => {
    const p = plugin(); answer = () => { throw new Error('offline'); };
    await assert.rejects(S.fetchSheet(p, dark));
    assert.strictEqual(S.recentlyFailed(p, dark), true);
    await assert.rejects(S.fetchSheet(p, dark));
    assert.strictEqual(asked.length, 1);
    const now = Date.now; Date.now = () => now() + S.RETRY_MS + 1;
    try {
      assert.strictEqual(S.recentlyFailed(p, dark), false);
      answer = good; await S.fetchSheet(p, dark);
    } finally { Date.now = now; }
    assert.strictEqual(sheets(p).length, 1);
  });
  await check('K5 a kept file of the wrong size (a sync cut short) is not used; it is fetched again in place', async () => {
    const p = plugin();
    const f = await S.fetchSheet(p, dark);
    f.stat = { size: 10 };
    assert.strictEqual(S.keptSheet(p, dark), null);
    await S.fetchSheet(p, dark);
    assert.strictEqual(sheets(p).length, 1);
    assert.strictEqual(S.keptSheet(p, dark), f);
  });
  await check('K5b the folders may be there under another letter case: kept in them, and found again', async () => {
    const p = plugin(), v = p.app.vault;
    await v.createFolder('Gym/attachments');
    const make = v.createFolder, save = v.createBinary, parent = q => { if (!v.files.has(q.slice(0, q.lastIndexOf('/')))) throw new Error('ENOENT ' + q); };
    v.createFolder = async q => { parent(q); return make(q); }; v.createBinary = async (q, b) => { parent(q); return save(q, b); };
    const f = await S.fetchSheet(p, dark);
    assert.ok(/^Gym\/attachments\/Exercise clips\/deadbug/.test(f.path), f.path);
    assert.ok(p._ownWrites.has(f.path)); assert.strictEqual(S.keptSheet(p, dark), f);
    await S.fetchSheet(p, dark); assert.strictEqual(asked.length, 1);
  });
  await check('K6 offline download: one body, both themes, only the exercises that show a clip', async () => {
    const p = plugin({ exerciseBody: 'female' });
    const was = C.LARGE.farmer; C.LARGE.farmer = { w: 434, h: 1028, bytes: { male: 2000, female: 2002 } };   // never the large ones
    const list = [{ name: 'Dead Bug', fm: {} }, { name: 'Side Plank', fm: { image: 'Photos/mine.jpg' } }, { name: 'Wall Sit', fm: {} }, { name: "Farmer's Carry", fm: {} }];
    const r = await S.downloadClips(p, list);
    assert.deepStrictEqual(asked.map(u => u.split('/').pop()).sort(), ['deadbug-female-dark.webp', 'deadbug-female-light.webp', 'farmer-female-dark.webp', 'farmer-female-light.webp']);
    assert.deepStrictEqual(r, { saved: 4, failed: 0 });
    assert.deepStrictEqual(await S.downloadClips(p, list), { saved: 0, failed: 0 });
    if (was) C.LARGE.farmer = was; else delete C.LARGE.farmer;
  });
  await check('K6b a large sheet is checked and kept by the same rules, beside the usual one', async () => {
    const p = plugin(), was = C.LARGE.deadbug; C.LARGE.deadbug = { w: 893, h: 467, bytes: { male: 2000, female: 2002 } };
    try {
      const big = C.largeSheetFor(bug, {});
      answer = () => ({ headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(dark.bytes) });
      await assert.rejects(S.fetchSheet(p, big)); assert.strictEqual(S.recentlyFailed(p, big), true); assert.strictEqual(S.recentlyFailed(p, dark), false);
      answer = u => (/large/.test(u) ? { headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(2000) } : good(u));
      S.forgetFailures(); await S.fetchSheet(p, big); await S.fetchSheet(p, dark);
      assert.strictEqual(sheets(p).length, 2);
    } finally { if (was) C.LARGE.deadbug = was; else delete C.LARGE.deadbug; }
  });
  await check('K7 the button tries again even right after a failure, and counts what failed', async () => {
    const p = plugin(); answer = () => { throw new Error('offline'); };
    assert.deepStrictEqual(await S.downloadClips(p, [{ name: 'Dead Bug', fm: {} }]), { saved: 0, failed: 2 });
    answer = good;
    assert.deepStrictEqual(await S.downloadClips(p, [{ name: 'Dead Bug', fm: {} }]), { saved: 2, failed: 0 });
  });
  for (const [n, e] of results) if (e) console.error('  FAIL ' + n + '\n       ' + e.stack); else console.log('  ok   ' + n);
  if (results.some(r => r[1])) process.exit(1);
  console.log('exercise clip store OK');
})();
