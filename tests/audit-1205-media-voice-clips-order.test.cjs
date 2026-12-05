'use strict';
/* Audit 5 Dec, fix 17b: an old loadClips call finishing LAST must not bring back an old voice take.

   Sequence: call A is mid-decode; the user re-records (sound.setClip + voiceClips.invalidate); call B
   reads the new file and finishes; then A finishes and used to write cache, fingerprint and
   sound.setClips(old map) over B's result, so the old take played again until the next reload.
   Drives the real voice-clips.js with decodes resolved by hand in reverse order. Synthetic buffers. */
const assert = require('node:assert');
const Module = require('node:module');
const stub = require('./plans-dom-stub.js');
const origLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'obsidian' ? stub.obsidianStub : origLoad.call(this, request, ...rest); };

const sound = require('../src/sound');
const decodes = [];
sound.decodeClip = bytes => new Promise(resolve => { decodes.push({ bytes, resolve }); });
const applied = [];
const realSetClips = sound.setClips;
sound.setClips = map => { applied.push(map); return realSetClips(map); };
const voiceClips = require('../src/voice-clips');

const tick = () => new Promise(r => setImmediate(r));
const entry = (key, mtime) => ({ key, file: { path: `Voice/${key}.wav`, stat: { mtime, size: 10 } } });
const io = listing => ({ listVoiceClips: async () => listing(), readVoiceClip: async f => f.stat.mtime });

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); }
};

(async () => {
  await check('a call that began before a re-record cannot overwrite the new take when it finishes last', async () => {
    let listing = [entry('seven', 1)];
    const reader = io(() => listing);
    const a = voiceClips.loadClips(reader);          // A: sees the OLD take (mtime 1)
    await tick();
    assert.strictEqual(decodes.length, 1, 'A is mid-decode');

    // the user re-records "seven": the recorder sets the clip, invalidates, the file's mtime moves
    sound.setClip('seven', { take: 'new' });
    voiceClips.invalidate();
    listing = [entry('seven', 2)];
    const b = voiceClips.loadClips(reader);          // B: sees the NEW take
    await tick();
    assert.strictEqual(decodes.length, 2);
    decodes[1].resolve({ take: 'new' });             // B finishes first
    await b;
    assert.strictEqual(applied.length, 1);
    assert.strictEqual(applied[0].get('seven').take, 'new');

    decodes[0].resolve({ take: 'old' });             // A finishes last
    const aMap = await a;
    assert.strictEqual(applied.length, 1, 'the stale call must not call sound.setClips');
    assert.strictEqual(sound.hasClip('seven'), true);
    assert.strictEqual(aMap.get('seven').take, 'new', 'and what it hands back is the current map, not its own');

    // the fingerprint is B's too: an unchanged folder is a no-op, nothing re-decodes
    const before = decodes.length;
    await voiceClips.loadClips(reader);
    assert.strictEqual(decodes.length, before, 'cache and fingerprint still belong to B');
  });

  await check('two overlapping calls with no re-record: only the latest applies', async () => {
    voiceClips.invalidate();
    applied.length = 0; decodes.length = 0;
    const listing = [entry('one', 5), entry('two', 5)];
    const reader = io(() => listing);
    const a = voiceClips.loadClips(reader); await tick();
    const b = voiceClips.loadClips(reader); await tick();
    // resolve every pending decode, newest first
    for (let i = 0; i < 6; i++) { for (const d of decodes.splice(0).reverse()) d.resolve({ from: 'x' }); await tick(); }
    await Promise.all([a, b]);
    assert.strictEqual(applied.length, 1, 'exactly one applied result');
  });

  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('audit-1205-media-voice-clips-order: all passed');
})();
