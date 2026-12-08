'use strict';
/* "HOW THIS PLAN RUNS" — THE SHEET (refinement L4, Dec 2026: contract A, A2).

   The Active switch and the three role rows left the plan page and the Plans cards; they live in one bottom sheet opened from the
   compact row under a plan's title. What is in it and every write it makes are page-plans.js's own (the very same setPlanOn and
   changeRole the inline controls called), so this guard pins:

     - the sheet is an Obsidian Modal dressed as a bottom sheet (container .gv-sheet-host, dialog .gv-sheet, wearing the live skin),
       that fills with the page's controls, rebuilds after a write (the page behind it was reloaded, its plan record replaced),
       and does nothing once closed;
     - saving Active and the role writes exactly what the inline controls wrote: setActivePlan(ctx.mainPlans(), plan | null) for a
       main plan, setPaused(plan, bool) for an add-on or backup, setPlanRole(plan, role);
     - the stylesheet seats it on the bottom of the pane in every skin (beating the host's own modal rules), square on top, rounded
       in Calm, clear of the home indicator.

   The sheet's markup is the real PlanRunModal in a fake DOM; sizes through tests/plan-css-probe.js. GV_STYLES_CSS points at a
   broken copy (mutation testing). */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { makeDocument, fire, flat, hasClass, obsidianStub, sheetOf } = require('./plans-dom-stub');
const cx = require('./css-cascade.js');
const probe = require('./plan-css-probe');

global.document = makeDocument();
global.document.querySelector = () => null; /* wearApp looks for the live app root; none here, so the default skin is worn */
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? obsidianStub : origLoad(req, ...rest));
const plansPage = require('../src/page-plans');
const { PlanRunModal } = require('../src/plan-run-sheet');
Module._load = origLoad;
const { todayISO, weekdayKey } = require('../src/dates');
const { WEEKDAYS } = require('../src/constants');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const KEY = weekdayKey(todayISO());
const wk = i => WEEKDAYS[(WEEKDAYS.indexOf(KEY) + i) % 7];
const flush = () => new Promise(r => setImmediate(r));

/* the four elements an Obsidian Modal owns, recording what is done to them */
function part() {
  const n = global.document.createElement('div');
  n.classes = new Set();
  n.addClass = c => { n.classes.add(c); n.classList.add(c); };
  n.removeClass = c => { n.classes.delete(c); };
  n.empty = () => { n.children = []; };
  n.setText = t => { n.children = [global.document.createTextNode(t)]; };
  return n;
}
function modalWith(opts) {
  const m = new PlanRunModal({}, opts);
  m.modalEl = part(); m.contentEl = part(); m.titleEl = part(); m.containerEl = part();
  return m;
}
const body = text => { const d = global.document.createElement('div'); d.append(global.document.createTextNode(text)); return d; };

check('the sheet is a Modal dressed as a bottom sheet: dialog .gv-sheet, container .gv-sheet-host, the live app\'s skin, a title and a body', () => {
  const m = modalWith({ title: 'How this plan runs', build: () => body('hello') });
  m.onOpen();
  assert.ok(m.modalEl.classes.has('gv-modal') && m.modalEl.classes.has('gv-sheet'));
  assert.ok(m.modalEl.classes.has('gv-sheet-plan'), 'the plan sheet names itself, so the exercise sheets\' header-hiding rules cannot reach it');
  assert.ok(m.modalEl.classes.has('gv-app'), 'wears the app (modals.wearApp): tokens, skin and accent come with it');
  assert.ok([...m.modalEl.classes].some(c => c.indexOf('gv-skin-') === 0), 'and a skin');
  assert.ok(m.containerEl.classes.has('gv-sheet-host'), 'the container is told to seat it at the bottom');
  assert.strictEqual(m.titleEl.textContent, 'How this plan runs');
  assert.strictEqual(m.contentEl.textContent, 'hello');
});

check('redraw() replaces the body with a freshly built one; after the sheet is closed it does nothing and the host class is gone', () => {
  let built = 0;
  const m = modalWith({ build: () => body(`build ${++built}`) });
  m.onOpen();
  m.redraw();
  assert.strictEqual(m.contentEl.textContent, 'build 2', 'one body at a time');
  assert.strictEqual(m.contentEl.children.length, 1);
  m.onClose();
  assert.strictEqual(m.containerEl.classes.has('gv-sheet-host'), false);
  assert.strictEqual(m.contentEl.children.length, 0);
  m.redraw();
  assert.strictEqual(built, 2, 'a write that finishes after the sheet was closed builds nothing');
  assert.strictEqual(m.contentEl.children.length, 0);
});

check('a missing title falls back to "How this plan runs"; a host without containerEl is tolerated', () => {
  const m = modalWith({ build: () => body('x') });
  m.containerEl = undefined;
  m.onOpen();
  assert.strictEqual(m.titleEl.textContent, 'How this plan runs');
  m.onClose();
});

/* ---------- the writes ---------- */

const mkDay = (name, weekday) => ({ name, weekday, notes: [], items: [{ exercise: 'Push-ups', sets: 3, target: '10' }], parts: [] });
const mkPlan = (name, fm) => ({ name, file: { path: `Gym/Plans/${name}.md` }, fm: { ...fm }, model: { intro: [], days: [mkDay('A', wk(1))] } });
const MAIN = mkPlan('Main One', { active: true });
const MAIN_OFF = mkPlan('Main Two', { active: false });
const ADDON = mkPlan('Add One', { parallel: true });

function rig(plan, all) {
  const plans = all || [MAIN, MAIN_OFF, ADDON];
  const calls = { active: [], paused: [], role: [], reload: 0 };
  const ctx = {
    data: { plans: plans.slice(), exercises: [], workouts: [], goals: [] }, app: {}, state: { params: { plan: plan.name } }, settings: { weekStart: KEY },
    io: {
      setActivePlan: async (list, target) => { calls.active.push([list.map(p => p.name), target && target.name]); },
      setPaused: async (p, on) => { calls.paused.push([p.name, on]); return true; },
      setPlanRole: async (p, r) => { calls.role.push([p.name, r]); return true; },
      setFavourite: async () => true,
    },
    nav() {}, rerender() {}, notice() {}, start() {}, startAlt() {}, startLog() {}, openFile() {}, backTo: f => f, back() {},
    reload: async () => { calls.reload++; if (typeof rig.onReload === 'function') rig.onReload(ctx); },
    activePlan: () => (ctx.data.plans.find(p => p.fm.active === true || String(p.fm.active) === 'true') || null),
    mainPlans: () => ctx.data.plans.filter(p => !p.fm.parallel && !p.fm.fallback),
  };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  return { ctx, calls, root };
}
const stopEvt = () => ({ target: { closest: () => null }, stopPropagation() {} });
const sheetBody = m => m.contentEl.children[0];
const sw = b => flat(b).find(x => x.attrs && x.attrs.role === 'switch');
const radios = b => flat(b).filter(x => x.attrs && x.attrs.role === 'radio');

check('tapping the compact row opens the sheet: the row is the only way in, the sheet titled "How this plan runs"', () => {
  const { root } = rig(MAIN);
  const m = sheetOf(root);
  assert.strictEqual(m.titleEl.textContent, 'How this plan runs');
  assert.ok(sw(sheetBody(m)), 'the Active switch');
  assert.strictEqual(radios(sheetBody(m)).length, 3, 'and the three role rows');
});

check('Active, saved from the sheet: a main plan -> setActivePlan(ctx.mainPlans(), plan | null); an add-on -> setPaused(plan, bool)', async () => {
  const off = rig(MAIN); fire(sw(sheetBody(sheetOf(off.root))), 'click', stopEvt());
  const on = rig(MAIN_OFF); fire(sw(sheetBody(sheetOf(on.root))), 'click', stopEvt());
  const add = rig(ADDON); fire(sw(sheetBody(sheetOf(add.root))), 'click', stopEvt());
  await flush();
  assert.deepStrictEqual(off.calls.active, [[['Main One', 'Main Two'], null]], 'switching the active main plan off: nobody is active');
  assert.deepStrictEqual(on.calls.active, [[['Main One', 'Main Two'], 'Main Two']], 'switching a main plan on: it is the one');
  assert.deepStrictEqual(add.calls.paused, [['Add One', true]], 'an add-on is paused, never handed to setActivePlan');
  assert.strictEqual(add.calls.active.length, 0);
  assert.ok(off.calls.reload >= 1 && add.calls.reload >= 1, 'the page behind is reloaded after the write');
});

check('the role, saved from the sheet: setPlanRole(plan, role), once, and only for a row that is not already the role', async () => {
  const r = rig(MAIN);
  const rows = radios(sheetBody(sheetOf(r.root)));
  fire(rows[0], 'click', stopEvt());
  await flush();
  assert.deepStrictEqual(r.calls.role, [], 'the row already pressed is not a change');
  fire(rows[2], 'click', stopEvt());
  await flush();
  assert.deepStrictEqual(r.calls.role, [['Main One', 'fallback']]);
});

check('after a write the sheet is drawn again from the NEW record (the page was reloaded, the old plan object is stale)', async () => {
  const r = rig(ADDON);
  const m = sheetOf(r.root);
  const before = sheetBody(m);
  assert.deepStrictEqual(radios(before).map(x => x.attrs['aria-checked']), ['false', 'true', 'false']);
  assert.strictEqual(sw(before).attrs['aria-checked'], 'true');
  rig.onReload = ctx => { ctx.data.plans = [MAIN, MAIN_OFF, mkPlan('Add One', { parallel: true, paused: true })]; };
  fire(sw(before), 'click', stopEvt());
  await flush(); await flush();
  rig.onReload = null;
  const after = sheetBody(m);
  assert.notStrictEqual(after, before, 'a fresh body, not the stale one');
  assert.strictEqual(m.contentEl.children.length, 1);
  assert.strictEqual(sw(after).attrs['aria-checked'], 'false', 'now paused: the switch says so');
  assert.ok(/^Inactive/.test(sw(after).textContent), sw(after).textContent);
});

check('source: the sheet module builds DOM only through the host Modal (no innerHTML, no Node/Electron APIs), and uses wearApp', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'plan-run-sheet.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(src));
  assert.ok(!/require\(['"](fs|path|child_process|electron|os)['"]\)|\bprocess\./.test(src));
  assert.ok(/wearApp\(this\.modalEl\)/.test(src));
  assert.ok(!/\(\?<[=!]/.test(src), 'no regex lookbehind');
});

/* ---------- the stylesheet ---------- */

const HOST_RULES = ['.is-phone .modal-container .modal', '.is-mobile .modal', '.modal-container .modal', '.modal-container.mod-dim .modal'];
const sheet = (skin, theme, extra) => probe.chain({ skin, theme, phone: true, narrow: true }, ...(extra || []));
const dialog = (skin, theme, ...inner) => cx.chainOf([
  'body.theme-' + theme + '.is-mobile.is-phone', 'div.modal-container.gv-sheet-host',
  'div.modal.gv-modal.gv-sheet.gv-sheet-plan.gv-app.gv-skin-' + skin + '.gv-accent-lime', ...inner]);

check('the container seats the sheet on the bottom, and the dialog out-ranks the host\'s own modal rules', () => {
  for (const skin of SKINS) {
    const host = cx.chainOf(['body.theme-dark.is-mobile.is-phone', 'div.modal-container.gv-sheet-host']);
    assert.strictEqual(probe.value(host, 'align-items'), 'flex-end', skin);
  }
  const ours = cx.specificity(cx.parseSelector('.modal-container.gv-sheet-host .modal.gv-sheet'));
  for (const h of HOST_RULES) {
    assert.ok(cx.compareSpec(ours, cx.specificity(cx.parseSelector(h))) > 0, `beats the host's ${h}: ${cx.fmtSpec(ours)} vs ${cx.fmtSpec(cx.specificity(cx.parseSelector(h)))}`);
  }
});

check('the dialog is the pane\'s width (a 560px column at most), flush to the bottom, square on top (rounded in Calm), clear of the home indicator', () => {
  for (const skin of SKINS) for (const theme of ['light', 'dark']) {
    const d = dialog(skin, theme);
    assert.strictEqual(probe.value(d, 'width'), '100%', `${skin}/${theme}`);
    assert.strictEqual(probe.len(d, 'max-width'), 560, `${skin}/${theme}`);
    assert.strictEqual(probe.len(d, 'margin'), 0, `${skin}/${theme}`);
    assert.strictEqual(probe.value(d, 'max-height'), '85%', `${skin}/${theme}: never taller than the pane`);
    assert.strictEqual(probe.value(d, 'overflow-y'), 'auto', `${skin}/${theme}: scrolls inside itself`);
    const radius = probe.value(d, 'border-radius');
    if (skin === 'calm') assert.strictEqual(radius, '12px 12px 0 0', 'Calm rounds the top');
    else assert.strictEqual(radius, '0', `${skin}: square`);
    const pad = probe.box(d, 'padding');
    assert.strictEqual(pad[2], 24, `${skin}: 24 + env(safe-area-inset-bottom) under the controls (a probe stands where the inset is 0)`);
    assert.ok(/env\(safe-area-inset-bottom/.test(cx.computed(d, 'padding', probe.rules).value), `${skin}: the home indicator is added`);
    assert.strictEqual(probe.value(d, 'box-shadow'), 'none', `${skin}: no shadow, no glow`);
    assert.strictEqual(probe.value(d, 'background'), probe.value(d, '--gv-bg'), `${skin}/${theme}: the sheet is the page's own paper`);
  }
});

check('the title is the app\'s own (display face, 24 token, clear of the host\'s 44px close button); Calm sets it in sentence case', () => {
  for (const skin of SKINS) {
    const title = dialog(skin, 'dark', 'div.modal-title');
    assert.strictEqual(probe.len(title, 'font-size'), 24, skin);
    assert.strictEqual(probe.len(title, 'padding-right'), 44, skin);
    assert.strictEqual(probe.value(title, 'text-transform'), skin === 'calm' ? 'none' : 'uppercase', skin);
  }
});

check('the controls inside the sheet carry no page margins: the sheet\'s own padding is the only air', () => {
  const c = dialog('apex', 'dark', 'div.modal-content', 'div.gv-plan-controls');
  assert.strictEqual(probe.len(c, 'margin'), 0);
  assert.strictEqual(probe.len(c, 'gap'), 16);
  assert.strictEqual(probe.value(dialog('apex', 'dark', 'div.modal-content', 'div.gv-plan-controls', 'div.gv-plan-roles', 'button.gv-card.gv-optrow.gv-plan-roleopt'), 'min-height'), '56px', 'a role row is a 56px target');
});

(async () => {
  let failed = 0, n = 0;
  for (const [name, fn] of checks) {
    try { await fn(); n++; console.log(`  ok   ${name}`); }
    catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
  }
  if (failed) { console.log(`plan run sheet: ${failed} of ${checks.length} guard(s) FAILED`); process.exitCode = 1; }
  else console.log(`plan run sheet OK (${n} checks)`);
})();
