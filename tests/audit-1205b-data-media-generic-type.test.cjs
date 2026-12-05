'use strict';
/* Audit 5 Dec 2026, round 2, data lane — fix 1.

   isImageResponse (downloadMedia) rejected every content-type that did not
   start with image/, so a CDN or object store that serves a real picture as
   application/octet-stream (or binary/octet-stream, application/binary) was
   refused although the bytes were a JPEG. A MISSING or GENERIC type now falls
   through to the magic bytes (JPEG, PNG, GIF, WEBP); a SPECIFIC non-image type
   (text/html, application/json) still fails whatever the bytes look like.
   Everything is synthetic. */
const assert = require('node:assert');
const { obsidianStub, loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

let respond = async () => { throw new Error('offline'); };
obsidianStub.requestUrl = async req => respond(req);
const { makeIo } = loadSrc('data.js');
const { check, run } = makeRunner();

const EX = 'Gym/Exercises/Bench.md';
const URL_A = 'https://img.example/a.jpg';
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]).buffer;
const HTML_BYTES = new TextEncoder().encode('<!doctype html><title>blocked</title>').buffer;
const download = async res => {
  const v = makeVault([[EX, `---\nimage: ${URL_A}\n---\nbody\n`]]);
  const io = makeIo(makePlugin(v));
  respond = async () => res;
  const out = await io.downloadMedia();
  return { out, files: [...v._disk.keys()].filter(k => k.startsWith('Gym/Attachments/')) };
};
const quiet = fn => async () => { const e = console.error; console.error = () => {}; try { await fn(); } finally { console.error = e; } };

check('1 a generic content-type with real image bytes is kept (octet-stream, binary/octet-stream, application/binary, with a parameter, any case)', async () => {
  for (const ct of ['application/octet-stream', 'binary/octet-stream', 'application/binary', 'Application/Octet-Stream', 'application/octet-stream; charset=binary']) {
    const { out, files } = await download({ headers: { 'Content-Type': ct }, arrayBuffer: JPEG_BYTES });
    assert.strictEqual(out.saved, 1, `${ct}: ${JSON.stringify(out)}`);
    assert.strictEqual(files.length, 1, ct);
  }
});

check('1 a generic content-type: PNG, GIF and WEBP bytes are accepted too', async () => {
  const bytes = {
    png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a],
    gif: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
    webp: [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50],
  };
  for (const [kind, arr] of Object.entries(bytes)) {
    const { out } = await download({ headers: { 'content-type': 'application/octet-stream' }, arrayBuffer: new Uint8Array(arr).buffer });
    assert.strictEqual(out.saved, 1, `${kind}: ${JSON.stringify(out)}`);
  }
});

check('1 a generic content-type with bytes that are NOT an image (HTML, empty) still fails', quiet(async () => {
  for (const buf of [HTML_BYTES, new ArrayBuffer(0)]) {
    const { out, files } = await download({ headers: { 'content-type': 'application/octet-stream' }, arrayBuffer: buf });
    assert.strictEqual(out.failed, 1, JSON.stringify(out));
    assert.deepStrictEqual(files, []);
  }
}));

check('1 a specific non-image type still fails even when the bytes are a JPEG (text/html, application/json, application/octet-stream-like names)', quiet(async () => {
  for (const ct of ['text/html; charset=utf-8', 'application/json', 'application/pdf', 'application/octet-streamed']) {
    const { out, files } = await download({ headers: { 'Content-Type': ct }, arrayBuffer: JPEG_BYTES });
    assert.strictEqual(out.failed, 1, `${ct}: ${JSON.stringify(out)}`);
    assert.deepStrictEqual(files, [], ct);
  }
}));

check('1 an image/* type is kept without looking at the bytes', async () => {
  const { out } = await download({ headers: { 'content-type': 'image/webp' }, arrayBuffer: new ArrayBuffer(4) });
  assert.strictEqual(out.saved, 1);
});

run('audit-1205b data media generic type');
