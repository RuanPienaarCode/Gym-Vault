'use strict';
/* Shared by the workout-builder guards that drive the REAL flow (builder-no-early-write, builder-add-to-day). Not a test
   (no .test.cjs suffix). The real page-plans.js, workout-builder.js and data.js over the fake vault (tests/gym-fake-vault.js),
   drawn into exercise-page-stub's DOM, whose Modal records what it opened and runs onOpen/onClose like the host does.
   Everything is synthetic. */
const S = require('./exercise-page-stub');
const FV = require('./gym-fake-vault');

/* data.js reads the vault classes from 'obsidian' when it loads: the fake vault's, so its instanceof checks hold. */
Object.assign(S.T.stub, { TFile: FV.TFile, TFolder: FV.TFolder, Notice: FV.Notice, normalizePath: FV.obsidianStub.normalizePath, requestUrl: FV.obsidianStub.requestUrl });
S.T.stub.Menu = class { addItem() { return this; } showAtMouseEvent() {} showAtPosition() {} };

const { makeIo } = require('../src/data');
const plansPage = require('../src/page-plans');
const builder = require('../src/workout-builder');
const { activePlanOf, mainPlansOf } = require('../src/plan-parse');

const EX = (name, fm) => [`Gym/Exercises/${name}.md`, `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join('\n')}\n---\n`];
const EXERCISES = [
  EX('Pull-ups', { type: 'strength', muscles: ['back', 'biceps'], equipment: 'bar', unit: 'reps' }),
  EX('Inverted Rows', { type: 'strength', muscles: ['back'], equipment: 'bar', unit: 'reps' }),
  EX('Dead Hang', { type: 'skill', muscles: ['forearms'], equipment: 'bar', unit: 'seconds' }),
  EX('Goblet Squat', { type: 'strength', muscles: ['quads'], equipment: 'kettlebell', unit: 'kg' }),
];

/* A ctx the plan page and the builder can run on, over a vault holding `files` (plus a profile and the exercises). */
async function setup(files, opts) {
  const o = opts || {};
  const v = FV.makeVault([['Gym/Profile.md', '---\nname: T\n---\n'], ...EXERCISES, ...files], o.vault);
  const plugin = FV.makePlugin(v);
  const io = makeIo(plugin);
  const calls = { nav: [], notices: [], starts: [] };
  const ctx = {
    app: plugin.app, plugin, io, data: await io.loadAll(),
    state: { params: o.plan ? { plan: o.plan } : {} }, settings: { skin: 'apex' },
    nav: (...a) => calls.nav.push(a), rerender() {}, notice: m => calls.notices.push(m),
    openFile() {}, backTo: f => f, back() {}, start() {}, startAlt() {},
    startLog: (...a) => calls.starts.push(a), startGuided() {},
    activePlan: () => activePlanOf(ctx.data.plans), mainPlans: () => mainPlansOf(ctx.data.plans),
  };
  ctx.reload = async () => { ctx.data = await io.loadAll(); };
  const root = S.T.mkNode('div');
  plansPage.render(ctx, root);
  return { v, plugin, io, ctx, calls, root };
}

/* The writes the vault saw (an outside edit made by the test itself is not the app's). */
const writes = v => v._log.filter(([k]) => !/^EXTERNAL/.test(k));

/* The dialog most recently opened, and the builder's own pieces in it. */
const lastOpened = () => S.opened[S.opened.length - 1];
const lastBuilder = () => [...S.opened].reverse().find(m => m instanceof builder.WorkoutBuilderModal);
const q = (m, cls) => S.all(m.contentEl, cls);
const btnLabelled = (m, label) => S.flat(m.contentEl).find(n => n.tag === 'button' && n.attrs && n.attrs['aria-label'] === label);
const btnText = (m, re) => S.flat(m.contentEl).find(n => n.tag === 'button' && re.test(S.text(n)));
const pick = (m, name) => { const b = btnLabelled(m, `Add ${name} to the workout`); if (!b) throw new Error(`no row for ${name}`); S.click(b); return b; };
const type = (input, value) => { input.value = value; S.fire(input, 'input'); };

module.exports = { S, FV, setup, writes, lastOpened, lastBuilder, q, btnLabelled, btnText, pick, type, builder, plansPage };
