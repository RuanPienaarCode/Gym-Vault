/* WHOLE-APP REVIEW HARNESS (design review, Dec 2026). Throwaway, untracked.
   Mounts the REAL controller.mountApp against an in-memory vault, fed by the
   REAL io.scaffold() (src/seed.js) plus a few weeks of invented sample sessions.
   Everything is synthetic. Silent: soundMode 'silent', speechSynthesis and
   AudioContext are stubbed before any src/ module loads. */

/* ---- device stubs (never make a noise) ---- */
(function () {
  const fakeSS = { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false };
  Object.defineProperty(window, 'speechSynthesis', { value: fakeSS, configurable: true });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  const node = () => ({ connect() { return node(); }, disconnect() {}, start() {}, stop() {}, gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { value: 0, setValueAtTime() {} }, type: '', buffer: null, onended: null });
  const AC = function () { this.state = 'running'; this.currentTime = 0; this.destination = {}; };
  AC.prototype = { createOscillator: node, createGain: node, createBufferSource: node, createBuffer: () => ({}), decodeAudioData: async () => ({}), resume: async () => {}, close: async () => {}, suspend: async () => {} };
  window.AudioContext = AC; window.webkitAudioContext = AC;
  try { Object.defineProperty(navigator, 'vibrate', { value: () => true, configurable: true }); } catch (e) {}
  try { Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => ({ release: async () => {}, addEventListener() {} }) }, configurable: true }); } catch (e) {}
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
})();

/* ---- Obsidian's HTMLElement extensions ---- */
const EP = Element.prototype;
EP.addClass = function (...c) { this.classList.add(...c); return this; };
EP.removeClass = function (...c) { this.classList.remove(...c); return this; };
EP.toggleClass = function (c, on) { this.classList.toggle(c, on); return this; };
EP.hasClass = function (c) { return this.classList.contains(c); };
EP.empty = function () { this.textContent = ''; return this; };
EP.setText = function (t) { this.textContent = t; return this; };
EP.setAttr = function (k, v) { this.setAttribute(k, v); return this; };
const mk = (parent, tag, o) => {
  o = typeof o === 'string' ? { cls: o } : (o || {});
  const n = document.createElement(tag);
  if (o.cls) n.className = Array.isArray(o.cls) ? o.cls.join(' ') : o.cls;
  if (o.text != null) n.textContent = o.text;
  if (o.attr) for (const k of Object.keys(o.attr)) n.setAttribute(k, o.attr[k]);
  if (o.type) n.type = o.type;
  if (o.href) n.href = o.href;
  parent.append(n);
  return n;
};
EP.createDiv = function (o) { return mk(this, 'div', o); };
EP.createSpan = function (o) { return mk(this, 'span', o); };
EP.createEl = function (tag, o) { return mk(this, tag, o); };

const { TFile, TFolder } = require('obsidian');
const { makeIo } = require('../src/data');
const { mountApp } = require('../src/controller');
const { DEFAULT_SETTINGS } = require('../src/constants');
const { todayISO, startOfWeek } = require('../src/dates');

/* ---- in-memory vault (browser port of tests/gym-fake-vault.js) ---- */
function makeVault() {
  const byPath = new Map(), disk = new Map(), cache = new Map(), folders = new Map();
  const mkFolder = p => {
    if (folders.has(p)) return folders.get(p);
    const f = new TFolder(); f.path = p; f.children = []; f.parent = null; f.name = p.split('/').pop();
    folders.set(p, f); byPath.set(p, f);
    const slash = p.lastIndexOf('/');
    if (slash > 0) { const par = mkFolder(p.slice(0, slash)); par.children.push(f); f.parent = par; }
    return f;
  };
  const addFile = (p, data) => {
    const dir = mkFolder(p.slice(0, p.lastIndexOf('/')));
    const f = new TFile();
    f.path = p; f.name = p.split('/').pop();
    f.extension = f.name.indexOf('.') >= 0 ? f.name.split('.').pop() : '';
    f.basename = f.name.replace(/\.[^.]+$/, '');
    f.parent = dir; f.stat = { size: String(data).length, mtime: 0, ctime: 0 };
    dir.children.push(f); byPath.set(p, f); disk.set(p, data); cache.set(p, data);
    return f;
  };
  mkFolder('Gym');
  const exists = p => { const lp = p.toLowerCase(); for (const k of byPath.keys()) if (k.toLowerCase() === lp) return true; return false; };
  const v = {
    getAbstractFileByPath: p => byPath.get(p) || null,
    getFileByPath: p => (byPath.get(p) instanceof TFile ? byPath.get(p) : null),
    getFolderByPath: p => (byPath.get(p) instanceof TFolder ? byPath.get(p) : null),
    cachedRead: async f => cache.get(f.path) || '',
    read: async f => disk.get(f.path),
    readBinary: async f => disk.get(f.path),
    createFolder: async p => { mkFolder(p); },
    create: async (p, t) => { if (exists(p)) throw new Error('File already exists.'); addFile(p, t); },
    createBinary: async (p, d) => { if (exists(p)) throw new Error('File already exists.'); addFile(p, d); },
    modify: async (f, t) => { disk.set(f.path, t); cache.set(f.path, t); },
    modifyBinary: async (f, d) => { disk.set(f.path, d); },
    process: async (f, fn) => { const n = fn(disk.get(f.path)); disk.set(f.path, n); cache.set(f.path, n); return n; },
    trash: async f => { byPath.delete(f.path); disk.delete(f.path); if (f.parent) f.parent.children = f.parent.children.filter(c => c !== f); },
    getResourcePath: f => 'app://local/' + f.path,
    on: () => ({}),
    adapter: {
      exists: async p => exists(p), read: async p => disk.get(p),
      stat: async p => (disk.has(p) ? { type: 'file', size: String(disk.get(p)).length, mtime: 0, ctime: 0 } : null),
      write: async (p, t) => { disk.set(p, t); }, process: async (p, fn) => { const n = fn(disk.get(p)); disk.set(p, n); return n; },
    },
  };
  return v;
}

/* ---- invented sample sessions (obviously sample numbers) ---- */
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const row = (exercise, set, reps, weight_kg, seconds, distance_km) => ({ exercise, set, reps: reps ?? '', weight_kg: weight_kg ?? '', seconds: seconds ?? '', note: '', distance_km: distance_km ?? '' });
function sampleSessions(today) {
  const mon = startOfWeek(today, 'mon');
  const out = [];
  const A = 'A · Pull Priority', B = 'B · Push + Volume', C = 'C · Legs, Hinge & Core';
  for (let w = 6; w >= 0; w--) {
    const base = addDays(mon, -7 * w);
    const gain = 6 - w; // sample progress
    const sessions = [
      [addDays(base, 0), A, [
        ...[1, 2, 3, 4, 5].map(i => row('Pull-ups', i, 5 + Math.floor(gain / 2) - (i > 3 ? 1 : 0))),
        ...[1, 2, 3].map(i => row('Inverted Rows', i, 8 + (i === 3 ? -1 : 0))),
        ...[1, 2, 3].map(i => row('Straight-bar Dips', i, 5 + Math.floor(gain / 3))),
        row('Dead Hang', 1, '', '', 30 + gain * 2), row('Dead Hang', 2, '', '', 28 + gain * 2)]],
      [addDays(base, 2), B, [
        ...[1, 2, 3, 4, 5].map(i => row('Straight-bar Dips', i, 6 + Math.floor(gain / 3))),
        ...[1, 2, 3].map(i => row('Push-ups', i, 12 + gain)),
        row('Plank', 1, '', '', 50 + gain * 3), row('Plank', 2, '', '', 45 + gain * 3)]],
      [addDays(base, 3), C, [
        ...[1, 2, 3].map(i => row('Romanian Deadlift', i, 8, 20 + gain * 2.5)),
        ...[1, 2, 3].map(i => row('Bulgarian Split Squat', i, 8, 8 + gain)),
        ...[1, 2, 3].map(i => row('Pistol Squat Progression', i, 3)),
        row('L-sit & Dragon Flag', 1, '', '', 10 + gain), row('L-sit & Dragon Flag', 2, '', '', 9 + gain)]],
    ];
    if (w % 2 === 0) sessions.push([addDays(base, 5), 'Long Trail Run', [row('Long Trail Run', 1, '', '', 3600 + gain * 120, 6 + gain * 0.5)], 'Trail Base — Road to 15km']);
    for (const [date, day, rows, plan] of sessions) {
      if (date > today) continue;
      out.push({ date, plan: plan || 'Get Over The Bar', day, duration_min: 28 + (gain % 4) * 3, rows });
    }
  }
  return out;
}

async function buildFixture(settings) {
  const vault = makeVault();
  const plugin = {
    app: { vault, fileManager: null, metadataCache: { getFirstLinkpathDest: () => null, on: () => ({}), initialized: true }, workspace: { on: () => ({}), getLeaf: () => ({ openFile() {} }) } },
    settings, manifest: { id: 'gym-app' }, _lastWrite: 0, saveSettings: async () => {}, forEachView() {},
  };
  const io = makeIo(plugin);
  await io.scaffold();
  const today = todayISO();
  for (const s of sampleSessions(today)) await io.saveWorkout(s);
  await io.appendBodyRow({ date: addDays(today, -40), weight_kg: 84.2, waist_cm: 90 });
  await io.appendBodyRow({ date: addDays(today, -20), weight_kg: 83.1, waist_cm: 89 });
  await io.appendBodyRow({ date: addDays(today, -3), weight_kg: 82.4, waist_cm: 88 });
  const data = await io.loadAll();
  await io.saveProfile({ name: 'Sample Athlete', birth_year: '1990', height_cm: '180', sex: 'male' }, data.profile.body);
  return { plugin, vault };
}

class FakeView {
  constructor(plugin) {
    this.plugin = plugin;
    this.contentEl = document.createElement('div');
    this.contentEl.className = 'view-content';
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'workspace-leaf-content';
    this.containerEl.append(this.contentEl);
  }
  registerEvent() {} registerDomEvent() {}
}

/* page param -> route. */
async function mount(opts) {
  const q = Object.assign({ skin: 'apex', accent: 'lime', theme: 'dark', width: 414, height: 896, page: 'dashboard', mode: 'reps' }, opts);
  document.body.className = `is-mobile is-phone theme-${q.theme}`;
  const host = document.getElementById('host');
  host.style.width = q.width + 'px'; host.style.height = q.height + 'px';
  const settings = Object.assign({}, DEFAULT_SETTINGS, {
    skin: q.skin, accent: q.accent, soundMode: 'silent', onboarded: true, planRepo: 'https://raw.githubusercontent.com/RuanPienaarCode/gym_plans/main',
    guideMode: q.mode === 'timed' ? 'timed' : 'reps',
  });
  const { plugin } = await buildFixture(settings);
  const view = new FakeView(plugin);
  const wrapper = document.createElement('div');
  wrapper.className = 'workspace-leaf-content'; wrapper.style.cssText = 'width:100%;height:100%';
  wrapper.append(view.contentEl); host.append(wrapper);
  view.containerEl = wrapper;
  const ctl = mountApp(view);
  await ctl.start();
  window.__ctl = ctl;
  const ctx = ctl.ctx;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(150);
  const page = q.page;
  const plans = ctx.data.plans;
  const main = plans.find(p => p.name === 'Get Over The Bar');
  if (page === 'planpage') ctx.nav('plans', { plan: q.plan || 'Get Over The Bar' }, { reset: true });
  else if (page === 'exercisepage') ctx.nav('exercise', { exercise: q.exercise || 'Pull-ups' }, { reset: true });
  else if (page === 'setup' || page === 'session' || page === 'timed') {
    ctx.startGuided(main, main.model.days[0]);
    await wait(100);
    if (page !== 'setup') {
      const btn = [...host.querySelectorAll('button')].find(b => /^\s*(start|let's go|begin)/i.test(b.textContent));
      if (!btn) throw new Error('no Start button on setup page: ' + [...host.querySelectorAll('button')].map(b => b.textContent.trim()).join('|'));
      btn.click();
      await wait(page === 'timed' ? 4500 : 5500);
    }
  } else if (page === 'log') {
    ctx.startLog(main, main.model.days[0]);
  } else if (page !== 'dashboard') ctx.nav(page, null, { reset: true });
  await wait(600);
  /* wait for images */
  const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    const imgs = [...host.querySelectorAll('img')];
    if (imgs.every(i => i.complete)) break;
    await wait(200);
  }
  host.scrollTop = 0;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); /* programmatic heading focus ring is a harness artefact */
  return { ctx, host, root: view.contentEl, errors: (window.__errs || []) };
}
window.__mount = mount;
window.__errs = [];
window.addEventListener('error', e => window.__errs.push(String(e.message)));
const ce = console.error;
console.error = (...a) => { window.__errs.push(a.map(String).join(' ')); ce.apply(console, a); };
