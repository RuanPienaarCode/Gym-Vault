'use strict';
/* "DUPLICATE THIS PLAN" (refinement 5d, part 1: the plan page's three-dots menu).

   D1  nothing is written until the menu item is tapped: drawing the page and opening the menu touch no note.
   D2  the tap makes ONE new note beside the original through the plan-creating writer: one `create`, no `modify`, no
       `process`, no trash; the original is byte-identical afterwards.
   D3  the name is "<name> copy"; a taken name moves on to "copy 2", "copy 3" (case-insensitively, as the vault is) and an
       existing note is never overwritten.
   D4  the copy is never a second main plan: a main plan's copy says `active: false`, an add-on's or backup's copy is
       `paused: true` with no `active` line (the rule the library install already follows); it is not starred and does not
       claim the library `source`. The original's role and state are untouched. Exactly one plan is active after.
   D5  the body is the original's own text, and the frontmatter keys the app does not model keep their lines.
   D6  the app then opens the copy's page IN EDIT MODE (ctx.state.plansUi.editing) through ctx.nav.
   D7  a note that cannot be read (undownloaded) makes no copy and says so.
   D8  copyName keeps the whole name inside the 200-character file name cap, so the copy can never collapse onto the original.

   Drives the real page-plans.js, data.js and plan-parse.js over the fake vault (tests/gym-fake-vault.js). */
const assert = require('node:assert');
const Module = require('node:module');
const { makeDocument, fire, flat, hasClass, obsidianStub } = require('./plans-dom-stub');
const FV = require('./gym-fake-vault');

const menus = [];
class Menu {
  constructor() { this.items = []; menus.push(this); }
  addItem(cb) {
    const it = { title: '', icon: '', fn: null };
    const api = { setTitle: t => { it.title = t; return api; }, setIcon: i => { it.icon = i; return api; }, onClick: f => { it.fn = f; return api; } };
    cb(api); this.items.push(it); return this;
  }
  showAtMouseEvent() {}
  showAtPosition() {}
}
global.document = makeDocument();
const stub = { ...obsidianStub, Menu };
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? stub : origLoad(req, ...rest));
/* data.js needs the vault classes (TFile / TFolder / Notice) the fake vault defines. */
Object.assign(stub, { TFile: FV.TFile, TFolder: FV.TFolder, Notice: FV.Notice, normalizePath: FV.obsidianStub.normalizePath, requestUrl: FV.obsidianStub.requestUrl });
const { makeIo } = require('../src/data');
const plansPage = require('../src/page-plans');
const { copyName, duplicateFm } = require('../src/workout-builder-logic');
const { parseFrontmatter } = require('../src/markdown');
const { activePlanOf, mainPlansOf } = require('../src/plan-parse');

const { check, run } = FV.makeRunner();

const BODY = 'At-home strength.\n\n## A Pull (mon)\n\n- Pull-ups | 5 x submax\n- Dead Hang | 2 x 30-45s\n';
const MAIN = `---\nactive: true\nfavourite: true\nsource: 7\nladder: 3\nmy_key: keep me # comment\n---\n${BODY}`;
const ADDON = `---\nparallel: true\npaused: false\n---\n${BODY}`;
const PATH = n => `Gym/Plans/${n}.md`;

async function setup(files, planName, opts) {
  const v = FV.makeVault([['Gym/Profile.md', '---\nname: T\n---\n'], ...files], opts);
  const plugin = FV.makePlugin(v);
  const io = makeIo(plugin);
  const calls = { nav: [], notices: [] };
  const ctx = {
    app: plugin.app, plugin, io, data: await io.loadAll(),
    state: { params: { plan: planName } }, settings: {},
    nav: (...a) => calls.nav.push(a), rerender() {}, notice: m => calls.notices.push(m),
    openFile() {}, backTo: f => f, back() {}, start() {}, startAlt() {}, startLog() {},
    activePlan: () => activePlanOf(ctx.data.plans), mainPlans: () => mainPlansOf(ctx.data.plans),
  };
  ctx.reload = async () => { ctx.data = await io.loadAll(); };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  const more = flat(root).find(n => n.nodeType === 1 && hasClass(n, 'gv-plan-more'));
  more.getBoundingClientRect = () => ({ left: 0, bottom: 0 });
  menus.length = 0;
  fire(more, 'click', { clientX: 1, clientY: 1 });
  const item = menus[0].items.find(i => i.title === 'Duplicate this plan');
  return { v, ctx, calls, item, titles: menus[0].items.map(i => i.title) };
}
const writes = v => v._log.filter(([k]) => k !== 'EXTERNAL-write');

check('D1 the menu offers "Duplicate this plan" and opening it writes nothing', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  assert.ok(s.item, `no Duplicate this plan in the menu: ${s.titles.join(' | ')}`);
  assert.strictEqual(s.item.icon, 'copy');
  await FV.sleep(30);   // anything started by drawing the page or opening the menu has landed by now
  assert.deepStrictEqual(writes(s.v), [], 'drawing the page and opening the menu must not touch a note');
  assert.strictEqual(s.v._disk.size, 2);
});

check('D2 the tap makes one new note through the plan writer; the original is byte-identical; no modify or process', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  await s.item.fn();
  assert.deepStrictEqual(writes(s.v), [['create', PATH('Test Plan copy')]]);
  assert.strictEqual(s.v._disk.get(PATH('Test Plan')), MAIN, 'the original is byte-identical');
  assert.strictEqual(s.v._disk.size, 3);
});

check('D3 the name is "<name> copy", then "copy 2", "copy 3"; a case-only clash counts; nothing is overwritten', async () => {
  const taken = 'taken: ignore me\n';
  const s = await setup([[PATH('Test Plan'), MAIN], [PATH('Test Plan copy'), taken], [PATH('test plan COPY 2'), taken]], 'Test Plan');
  await s.item.fn();
  assert.deepStrictEqual(writes(s.v), [['create', PATH('Test Plan copy 3')]]);
  assert.strictEqual(s.v._disk.get(PATH('Test Plan copy')), taken);
  assert.strictEqual(s.v._disk.get(PATH('test plan COPY 2')), taken);
  assert.strictEqual(s.v._disk.get(PATH('Test Plan')), MAIN);
  const again = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  await again.item.fn();
  assert.ok(again.v._disk.has(PATH('Test Plan copy')), 'the first copy is plain "copy"');
});

check('D3 a name the vault index does not list yet (a fresh sync) is skipped, not an error', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan', { unindexed: [[PATH('Test Plan copy'), 'on disk only\n']] });
  await s.item.fn();
  assert.ok(s.v._disk.has(PATH('Test Plan copy 2')), 'moved on to copy 2');
  assert.strictEqual(s.v._disk.get(PATH('Test Plan copy')), 'on disk only\n');
  assert.deepStrictEqual(s.calls.notices, []);
});

check('D4 a main plan\'s copy is `active: false`, not starred, no library source; the original is untouched; one active plan', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  await s.item.fn();
  const copy = parseFrontmatter(s.v._disk.get(PATH('Test Plan copy')));
  assert.strictEqual(String(copy.fm.active), 'false');
  assert.ok(!('favourite' in copy.fm), 'a copy is not starred');
  assert.ok(!('source' in copy.fm), 'a copy does not claim the library entry (Browse would open the copy)');
  assert.ok(!('parallel' in copy.fm) && !('paused' in copy.fm));
  const fresh = await s.ctx.io.loadAll();
  assert.strictEqual(fresh.plans.filter(p => String(p.fm.active) === 'true').length, 1, 'exactly one active plan');
  assert.strictEqual(activePlanOf(fresh.plans).name, 'Test Plan', 'Today still follows the original');
  assert.strictEqual(String(fresh.plans.find(p => p.name === 'Test Plan').fm.active), 'true');
});

check('D4 an add-on\'s copy is an add-on that is paused, with no active line', async () => {
  const s = await setup([[PATH('Add On'), ADDON]], 'Add On');
  await s.item.fn();
  const copy = parseFrontmatter(s.v._disk.get(PATH('Add On copy')));
  assert.strictEqual(String(copy.fm.parallel), 'true');
  assert.strictEqual(String(copy.fm.paused), 'true');
  assert.ok(!('active' in copy.fm));
  assert.strictEqual(s.v._disk.get(PATH('Add On')), ADDON);
});

check('D5 the body is the original\'s own text and unmodelled frontmatter lines are kept as written', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  await s.item.fn();
  const text = s.v._disk.get(PATH('Test Plan copy'));
  assert.strictEqual(parseFrontmatter(text).body, parseFrontmatter(MAIN).body);
  assert.ok(text.includes('\nmy_key: keep me # comment\n'), 'the key the app does not model is kept, comment and all');
  assert.ok(text.includes('\nladder: 3\n'));
});

check('D6 the copy opens in edit mode', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan');
  await s.item.fn();
  assert.deepStrictEqual(s.ctx.state.plansUi, { plan: 'Test Plan copy', editing: true, open: null });
  assert.deepStrictEqual(s.calls.nav, [['plans', { plan: 'Test Plan copy' }]]);
  assert.ok(s.ctx.data.plans.some(p => p.name === 'Test Plan copy'), 'the page was reloaded so the copy exists when it opens');
});

check('D7 a note that cannot be read makes no copy and says so', async () => {
  const s = await setup([[PATH('Test Plan'), MAIN]], 'Test Plan', { emptyRead: [PATH('Test Plan')] });
  await s.item.fn();
  assert.deepStrictEqual(writes(s.v), []);
  assert.strictEqual(s.calls.notices.length, 1);
  assert.deepStrictEqual(s.calls.nav, []);
});

check('D8 copyName and duplicateFm: the cap and the rule', () => {
  assert.strictEqual(copyName('Plan', 1), 'Plan copy');
  assert.strictEqual(copyName('Plan', 2), 'Plan copy 2');
  const long = 'x'.repeat(200);
  for (const n of [1, 2, 10]) {
    const c = copyName(long, n);
    assert.ok(c.length <= 200 && c !== long && /copy( \d+)?$/.test(c), `n=${n}: ${c.length}`);
  }
  assert.deepStrictEqual({ ...duplicateFm({ active: true }) }, { active: false });
  assert.deepStrictEqual({ ...duplicateFm({ fallback: true, active: 'true' }) }, { fallback: true, paused: true });
});

run('plan duplicate');
