'use strict';
/* Audit 5 Dec 2026, data lane — #4 and #5.

   #4  refreshSeedMedia and downloadMedia read a note, waited (the network, or
       just the read), then vault.modify()'d the whole OLD copy over it: an edit
       made meanwhile was lost. They now apply the image/video patch to the
       note's CURRENT text inside exclusive() + vault.process, recomputed from
       that text. A note whose image list no longer holds what was fetched is
       left alone.
   #5  requestUrl only rejects a non-2xx. A 200 "hotlink blocked" HTML page was
       saved as x.jpg and the note re-pointed at it for good. Only a response
       whose content-type (any header-key case) starts with image/ is kept; with
       no header the first bytes decide (JPEG, PNG, GIF, WEBP); anything else
       counts as failed and the note keeps its remote URL.
   Everything is synthetic. */
const assert = require('node:assert');
const { obsidianStub, loadSrc, makeVault, makePlugin, makeRunner, sleep } = require('./gym-fake-vault');

let respond = async () => { throw new Error('offline'); };
obsidianStub.requestUrl = async req => respond(req);
const { makeIo } = loadSrc('data.js');
const { parseFrontmatter } = loadSrc('markdown.js');
const { SEED_EXERCISES } = loadSrc('seed.js');
const { check, run } = makeRunner();

const JPEG = { headers: { 'Content-Type': 'image/jpeg' }, arrayBuffer: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer };
const EX = 'Gym/Exercises/Bench.md';
const URL_A = 'https://img.example/a.jpg';
const mk = (files, o) => { const v = makeVault(files, o); const plugin = makePlugin(v); return { v, plugin, io: makeIo(plugin) }; };
const imageOf = (v, p) => parseFrontmatter(v._disk.get(p)).fm.image;
const imagesOf = (v, p) => { const i = imageOf(v, p); return Array.isArray(i) ? i : i ? [i] : []; };

/* ------------------------------------------------------------------ #4 */
check('#4 downloadMedia: an edit appended to the note during the fetch survives', async () => {
  const { v, io } = mk([[EX, `---\ntype: strength\nimage: ${URL_A}\n---\nHow-to.\n`]]);
  respond = async () => {
    await sleep(3);
    v.externalWrite(EX, `---\ntype: strength\nmuscles: [chest]\nimage: ${URL_A}\n---\nHow-to.\n\nCue typed on the phone mid-download.\n`);
    return JPEG;
  };
  const out = await io.downloadMedia();
  const disk = v._disk.get(EX);
  assert.ok(disk.includes('Cue typed on the phone mid-download.'), `the body edit was erased:\n${disk}`);
  assert.deepStrictEqual(parseFrontmatter(disk).fm.muscles, ['chest'], `the frontmatter edit was erased:\n${disk}`);
  assert.ok(/^\[\[Attachments\/Bench\/.+\.jpg\]\]$/.test(String(imageOf(v, EX))), `the image was not re-pointed: ${JSON.stringify(imageOf(v, EX))}`);
  assert.strictEqual(out.patched, 1);
  assert.strictEqual(v.overlaps.length, 0);
});

check('#4 downloadMedia: an image added to the list during the fetch is kept, the fetched one is localized', async () => {
  const { v, io } = mk([[EX, `---\nimage: ${URL_A}\n---\nbody\n`]]);
  respond = async () => {
    v.externalWrite(EX, `---\nimage:\n  - ${URL_A}\n  - https://img.example/new.png\n---\nbody\n`);
    return JPEG;
  };
  await io.downloadMedia();
  const list = imagesOf(v, EX);
  assert.strictEqual(list.length, 2, JSON.stringify(list));
  assert.ok(/^\[\[Attachments\/Bench\//.test(list[0]), JSON.stringify(list));
  assert.strictEqual(list[1], 'https://img.example/new.png');
});

check('#4 downloadMedia: a list that no longer holds the fetched URL is left alone', async () => {
  const { v, io } = mk([[EX, `---\nimage: ${URL_A}\n---\nbody\n`]]);
  const replaced = '---\nimage: https://img.example/other.jpg\n---\nbody, edited.\n';
  respond = async () => { v.externalWrite(EX, replaced); return JPEG; };
  const out = await io.downloadMedia();
  assert.strictEqual(v._disk.get(EX), replaced, 'the note was rewritten although its image list had changed');
  assert.strictEqual(out.patched, 0);
});

check('#4 refreshSeedMedia: an edit that lands between the read and the save survives', async () => {
  const seed = SEED_EXERCISES.find(e => e.name === 'Pull-ups');
  const p = 'Gym/Exercises/Pull-ups.md';
  const { v, io } = mk([[p, '---\ntype: strength\n---\nMy own coaching notes.\n']]);
  const read = v.cachedRead;
  let fired = false;
  v.cachedRead = async f => {
    const text = await read(f);
    if (f.path === p && !fired) { fired = true; v.externalWrite(p, '---\ntype: strength\nmuscles: [back]\n---\nMy own coaching notes.\n\nAdded a minute ago.\n'); }
    return text;
  };
  const n = await io.refreshSeedMedia();
  const disk = v._disk.get(p);
  assert.strictEqual(n, 1);
  assert.ok(disk.includes('Added a minute ago.'), `the edit made after the read was erased:\n${disk}`);
  assert.deepStrictEqual(parseFrontmatter(disk).fm.muscles, ['back']);
  assert.deepStrictEqual(parseFrontmatter(disk).fm.image, seed.image, 'the seed image was not applied');
});

check('#4 refreshSeedMedia: a user-set image (changed after the read) is not overwritten', async () => {
  const p = 'Gym/Exercises/Pull-ups.md';
  const { v, io } = mk([[p, '---\ntype: strength\n---\nbody\n']]);
  const read = v.cachedRead;
  v.cachedRead = async f => {
    const text = await read(f);
    if (f.path === p) v.externalWrite(p, '---\ntype: strength\nimage: Gym/Attachments/mine.jpg\n---\nbody\n');
    return text;
  };
  await io.refreshSeedMedia();
  assert.strictEqual(parseFrontmatter(v._disk.get(p)).fm.image, 'Gym/Attachments/mine.jpg', 'the user\'s own image was replaced by the seed');
});

/* ------------------------------------------------------------------ #5 */
const download = async (res, text = `---\nimage: ${URL_A}\n---\nbody\n`) => {
  const { v, io } = mk([[EX, text]]);
  respond = async () => res;
  const out = await io.downloadMedia();
  const files = [...v._disk.keys()].filter(k => k.startsWith('Gym/Attachments/'));
  return { v, out, files };
};
const quiet = fn => async () => { const e = console.error; console.error = () => {}; try { await fn(); } finally { console.error = e; } };

check('#5 a 200 HTML "hotlink blocked" body is not saved: failed, and the note keeps the remote URL', quiet(async () => {
  const html = new TextEncoder().encode('<!doctype html><title>blocked</title>').buffer;
  const { v, out, files } = await download({ headers: { 'content-type': 'text/html; charset=utf-8' }, arrayBuffer: html, text: '<html>' });
  assert.deepStrictEqual(files, [], `a file was saved: ${files}`);
  assert.strictEqual(out.failed, 1);
  assert.strictEqual(out.saved, 0);
  assert.strictEqual(out.patched, 0);
  assert.strictEqual(imageOf(v, EX), URL_A);
}));

check('#5 a non-image content-type fails even when the bytes look like a JPEG (the header wins)', quiet(async () => {
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer;
  const { files, out } = await download({ headers: { 'Content-Type': 'application/json' }, arrayBuffer: jpegBytes });
  assert.deepStrictEqual(files, []);
  assert.strictEqual(out.failed, 1);
}));

check('#5 the header key is matched in any case, and image/png etc. are kept', async () => {
  for (const key of ['Content-Type', 'content-type', 'CONTENT-TYPE']) {
    const { out, files } = await download({ headers: { [key]: 'image/png' }, arrayBuffer: new ArrayBuffer(4) });
    assert.strictEqual(out.saved, 1, `${key}: ${JSON.stringify(out)}`);
    assert.strictEqual(files.length, 1);
  }
});

check('#5 no content-type header: JPEG, PNG, GIF and WEBP magic bytes are accepted', async () => {
  const bytes = {
    jpeg: [0xff, 0xd8, 0xff, 0xe0, 0, 0],
    png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a],
    gif: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
    webp: [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50],
  };
  for (const [kind, arr] of Object.entries(bytes)) {
    const { out } = await download({ headers: {}, arrayBuffer: new Uint8Array(arr).buffer });
    assert.strictEqual(out.saved, 1, `${kind} was refused: ${JSON.stringify(out)}`);
  }
  const noHeaders = await download({ arrayBuffer: new Uint8Array(bytes.png).buffer });
  assert.strictEqual(noHeaders.out.saved, 1, 'a response with no headers object at all must sniff too');
});

check('#5 no content-type header and not image bytes (HTML, RIFF that is not WEBP, empty): failed', quiet(async () => {
  const cases = {
    html: new TextEncoder().encode('<html>nope</html>').buffer,
    wav: new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]).buffer,
    empty: new ArrayBuffer(0),
  };
  for (const [kind, buf] of Object.entries(cases)) {
    const { out, files } = await download({ headers: {}, arrayBuffer: buf });
    assert.strictEqual(out.failed, 1, `${kind}: ${JSON.stringify(out)}`);
    assert.deepStrictEqual(files, [], kind);
  }
}));

check('#5 one blocked image among good ones: the good ones are localized, the blocked one stays remote', quiet(async () => {
  const text = `---\nimage:\n  - ${URL_A}\n  - https://img.example/blocked.jpg\n---\nbody\n`;
  const { v, io } = mk([[EX, text]]);
  respond = async req => (req.url.endsWith('blocked.jpg')
    ? { headers: { 'content-type': 'text/html' }, arrayBuffer: new ArrayBuffer(8) }
    : JPEG);
  const out = await io.downloadMedia();
  assert.deepStrictEqual({ saved: out.saved, failed: out.failed, patched: out.patched }, { saved: 1, failed: 1, patched: 1 });
  const list = imagesOf(v, EX);
  assert.ok(/^\[\[Attachments\/Bench\//.test(list[0]), JSON.stringify(list));
  assert.strictEqual(list[1], 'https://img.example/blocked.jpg');
}));

run('audit-1205 data media');
