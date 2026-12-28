'use strict';
/* What the clip guards need on top of live-session-harness.js: a canvas that records what was drawn on it, images that
   load when told to, an IntersectionObserver and a class observer that fire when told to, and a vault with a download that
   answers, waits or fails. Not a *.test.cjs, so the runner does not execute it. */
const path = require('node:path');
const Module = require('node:module');
const H = require('./live-session-harness.js');

/* ---- the network ---- */
const net = { asked: [], mode: 'ok', large: 'ok', waiting: [] };   // large: 'fail' fails only the large sheets
const webp = n => { const b = new Uint8Array(n); const v = new DataView(b.buffer); b.set([0x52, 0x49, 0x46, 0x46], 0); v.setUint32(4, n - 8, true); b.set([0x57, 0x45, 0x42, 0x50], 8); return b.buffer; };
/* a sheet's frame size and length, from its address or its vault path */
const isLarge = s => /-large\./.test(s);
function sizeOf(s) {
  const { CLIPS, LARGE } = require(path.join(H.SRC, 'exercise-clips'));
  const [, key, body, theme] = /([a-z]+)-(male|female)-(dark|light)/.exec(s);
  const big = isLarge(s) ? LARGE[key] : null, c = big || CLIPS[key];
  const { cols = 4, rows = 3 } = CLIPS[key];
  return { w: c.w, h: c.h, cols, rows, bytes: big ? big.bytes[body] : c.bytes[`${body}-${theme}`] };
}
const orig = Module._load;
let host = null;
Module._load = function (req, ...r) {
  const m = orig.call(this, req, ...r);
  if (req === 'obsidian' && !host) {
    host = m;
    m.requestUrl = async o => {
      net.asked.push(o.url);
      if (net.mode === 'wait') await new Promise(ok => net.waiting.push(ok));
      if (net.mode === 'fail') throw new Error('net::ERR_INTERNET_DISCONNECTED');
      if (isLarge(o.url) && net.large === 'fail') throw new Error('HTTP 404');
      return { status: 200, headers: { 'content-type': 'image/webp' }, arrayBuffer: webp(sizeOf(o.url).bytes) };
    };
  }
  return m;
};
require('obsidian');

/* ---- images and canvases ---- */
const imgs = { mode: 'ok', live: [] };   // live: sheets with a src, i.e. held in memory
const drawn = [];                        // [canvas, sx, sy, src]
const isSheet = s => /\.webp$/.test(s || '');
const make = H.document.createElement;
H.document.createElement = tag => {
  const n = make(tag);
  if (tag === 'canvas') n.getContext = () => ({ clearRect() {}, drawImage: (img, sx, sy) => drawn.push([n, sx, sy, img.src]) });
  if (tag === 'img') {
    let src = '';
    Object.defineProperty(n, 'src', { get: () => src, set: v => {
      src = v;
      const i = imgs.live.indexOf(n); if (i >= 0) imgs.live.splice(i, 1);
      if (!isSheet(v)) return;
      imgs.live.push(n);
      Promise.resolve().then(() => {
        if (n.src !== v) return;
        if (imgs.mode === 'broken' || (imgs.mode === 'large broken' && isLarge(v))) { if (n.onerror) n.onerror(); return; }
        const c = sizeOf(v);
        n.naturalWidth = c.w * c.cols; n.naturalHeight = c.h * c.rows - (imgs.mode === 'short' ? 1 : 0);
        if (n.onload) n.onload();
      });
    } });
  }
  return n;
};

/* ---- what is on screen, and the page's theme ---- */
const ios = [];
H.win.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; this.connected = true; ios.push(this); }
  observe(n) { this.node = n; }
  disconnect() { this.connected = false; }
};
const see = on => ios.filter(i => i.connected).forEach(i => i.cb([{ isIntersecting: on !== false, target: i.node }]));
const observers = [];
H.win.MutationObserver = class {
  constructor(cb) { this.cb = cb; this.connected = false; observers.push(this); }
  observe() { this.connected = true; }
  disconnect() { this.connected = false; }
};
const body = new H.N('body');
H.document.body = body;
const theme = dark => { body.classList.toggle('theme-dark', dark); observers.filter(o => o.connected).forEach(o => o.cb([])); };
const showWindow = on => { H.document.visibilityState = on ? 'visible' : 'hidden'; [...(H.docListeners.visibilitychange || [])].forEach(f => f()); };

/* ---- a vault that stores what is written ---- */
function vault() {
  const files = new Map(); const folder = p => ({ path: p, children: [] });
  files.set('Gym', folder('Gym'));
  return {
    files, on: () => ({}),
    getAbstractFileByPath: p => files.get(p) || null, getFileByPath: p => files.get(p) || null,
    createFolder: async p => { files.set(p, folder(p)); },
    createBinary: async (p, buf) => { const f = { path: p, stat: { size: buf.byteLength } }; files.set(p, f); return f; },
    modifyBinary: async (f, buf) => { f.stat = { size: buf.byteLength }; },
    getResourcePath: f => 'app://' + f.path,
  };
}

const settle = async () => { for (let i = 0; i < 12; i++) await H.flush(); };
const reset = () => {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0;
  H.document.visibilityState = 'visible'; H.win.matchMedia = () => ({ matches: false });
  net.asked.length = 0; net.mode = 'ok'; net.large = 'ok'; net.waiting.length = 0; imgs.mode = 'ok'; imgs.live.length = 0;
  drawn.length = 0; ios.length = 0; observers.length = 0; body.className = 'theme-dark';
  require(path.join(H.SRC, 'exercise-clip-store')).forgetFailures();
  if (real) { const { LARGE } = require(path.join(H.SRC, 'exercise-clips')); for (const k of Object.keys(LARGE)) delete LARGE[k]; Object.assign(LARGE, real); real = null; }
};
/* Give clips a made-up large sheet, 1.5 times the size, for this one case; the real list comes back after it. */
let real = null;
function madeUpLarge(...clips) {
  const { LARGE } = require(path.join(H.SRC, 'exercise-clips'));
  if (!real) real = Object.assign({}, LARGE);
  for (const k of Object.keys(LARGE)) delete LARGE[k];
  for (const c of clips) LARGE[c.key] = { w: Math.round(c.w * 1.5), h: Math.round(c.h * 1.5), bytes: { male: 2000, female: 2002 } };
}
const reduceMotion = () => { H.win.matchMedia = q => ({ matches: /reduce/.test(q) }); };
/* the frame a recorded draw shows */
const frameOf = (clip, d) => { const c = sizeOf(d[3]); return (d[2] / c.h) * c.cols + d[1] / c.w; };

/* run the cases in order, report, exit non-zero on a failure */
const cases = [];
const check = (name, fn) => cases.push([name, fn]);
async function run(title) {
  let failed = 0;
  for (const [name, fn] of cases) {
    reset();
    const err = console.error; console.error = () => {};
    let bad = null;
    try { await fn(); } catch (e) { bad = e; } finally { console.error = err; }
    if (bad) { failed++; console.error('  FAIL ' + name + '\n       ' + bad.stack); } else console.log('  ok   ' + name);
  }
  if (failed) process.exit(1);
  console.log(title + ' OK');
}

module.exports = { H, net, imgs, drawn, ios, observers, see, theme, showWindow, vault, settle, reduceMotion, madeUpLarge, frameOf, check, run };
