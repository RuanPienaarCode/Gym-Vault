/* node review-run.mjs  — drives headless Chrome over CDP (port 8991), page server on 8990.
   Writes PNGs + measurements.json to OUT. Usage: node review-run.mjs [filterRegex] */
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { measure } from './review-measure.mjs';

const OUT = '/Users/Ruan/Dev/Obsidian Plugins/gym-vault/design/refine-2026-12/current';
mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:8990/_preview/review-app.html';
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;

const SCREENS = {
  today: { page: 'dashboard' }, plans: { page: 'plans' }, plan: { page: 'planpage' }, browse: { page: 'browse' },
  exercises: { page: 'exercises' }, exercise: { page: 'exercisepage' },
  'setup-guided': { page: 'setup', mode: 'reps' }, 'setup-timed': { page: 'setup', mode: 'timed' },
  'live-set': { page: 'session', mode: 'reps' }, 'timed-screen': { page: 'timed', mode: 'timed' },
  log: { page: 'log' }, history: { page: 'history' }, records: { page: 'records' }, running: { page: 'running' },
  goals: { page: 'goals' }, profile: { page: 'profile' },
};
const jobs = [];
const add = (screen, skin, theme, width, height) => jobs.push({ screen, skin, theme, width, height });
for (const s of Object.keys(SCREENS)) add(s, 'apex', 'dark', 414, 896);
for (const s of ['today', 'plans', 'plan', 'exercises', 'exercise', 'setup-guided', 'setup-timed']) { add(s, 'apex', 'light', 414, 896); add(s, 'calm', 'light', 414, 896); }
for (const s of ['today', 'exercises', 'setup-guided', 'setup-timed']) add(s, 'apex', 'dark', 375, 667);

const targets = await (await fetch('http://localhost:8991/json/list')).json();
let ws;
async function connect() {
  const t = await (await fetch('http://localhost:8991/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  ws.id = 0; ws.pending = new Map();
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && ws.pending.has(d.id)) { ws.pending.get(d.id)(d); ws.pending.delete(d.id); } });
  return t;
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++ws.id; ws.pending.set(id, d => d.error ? rej(new Error(method + ': ' + JSON.stringify(d.error))) : res(d.result)); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr, awaitP = false) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: awaitP }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = existsSync(`${OUT}/measurements.json`) ? JSON.parse(readFileSync(`${OUT}/measurements.json`, 'utf8')) : { meta: {}, screens: {}, failed: {} };
results.meta = { harness: '_preview/review-app.html', dpr: 2, generated: new Date().toISOString(), note: 'Sample data only. Pane height equals viewport height.' };
const t = await connect();
await send('Page.enable'); await send('Runtime.enable');

for (const j of jobs) {
  const key = `${j.screen}-${j.skin}-${j.theme}-${j.width}`;
  if (filter && !filter.test(key)) continue;
  const q = new URLSearchParams({ ...SCREENS[j.screen], skin: j.skin, theme: j.theme, width: j.width, height: j.height, accent: 'lime' });
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: j.width, height: j.height, deviceScaleFactor: 2, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: j.theme }] });
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: `${BASE}?${q}` });
    let ok = false, fail = null;
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      const st = await ev('JSON.stringify({d:!!window.__done,f:window.__fail||null})');
      const o = JSON.parse(st);
      if (o.f) { fail = o.f; break; }
      if (o.d) { ok = true; break; }
    }
    if (!ok) throw new Error(fail || 'timeout waiting for mount');
    await sleep(500);
    const errs = await ev('JSON.stringify(window.__errs||[])');
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: j.width, height: j.height, scale: 1 } });
      writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, 'base64'));
    };
    const m = JSON.parse(await ev(`JSON.stringify((${measure.toString()})())`));
    m.errors = JSON.parse(errs);
    await shot(key);
    m.files = [`${key}.png`];
    /* scrolled frame */
    const dims = JSON.parse(await ev(`(()=>{const p=document.querySelector('.gv-page');return JSON.stringify({sh:p.scrollHeight,ch:p.clientHeight})})()`));
    m.scroll = dims;
    if (dims.sh > dims.ch + 40) {
      const max = dims.sh - dims.ch;
      const to = Math.min(max, Math.round(dims.ch * 0.85));
      await ev(`document.querySelector('.gv-page').scrollTop=${to}`); await sleep(400);
      await shot(key + '-scroll'); m.files.push(`${key}-scroll.png`);
      m.scrollFrameTop = to;
      await ev(`document.querySelector('.gv-page').scrollTop=${max}`); await sleep(400);
      const bottom = JSON.parse(await ev(`JSON.stringify((${measure.toString()})())`));
      m.atBottom = { covered: bottom.covered, stickyBars: bottom.stickyBars, nav: bottom.nav, outsideViewport: bottom.outsideViewport, lastBlockBottomToPageBottom: bottom.lastBlockBottomToPageBottom };
    }
    results.screens[key] = m; delete results.failed[key];
    console.log('ok  ', key, 'fonts', m.distinct.fontSizes, 'small taps', m.tapTargets.under44, 'classes', (m.rootClasses || []).join(' '));
  } catch (e) {
    results.failed[key] = String(e.message || e).slice(0, 600);
    console.log('FAIL', key, results.failed[key].slice(0, 200));
  }
}
writeFileSync(`${OUT}/measurements.json`, JSON.stringify(results, null, 1));
await fetch(`http://localhost:8991/json/close/${t.id}`);
process.exit(0);
