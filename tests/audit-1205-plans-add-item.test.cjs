'use strict';
/* AUDIT 5 DEC 2026 — Add exercise (page-plans.js openAddItem).

   #10: onSubmit stored `target: v.target.trim()` raw, while the edit row peels a
   leading "N x" off a typed target. Sets 3 + Target "4 x 10" wrote
   `- Dips | 3 x 4 x 10`. Add now peels the same way, and the SAME rule wins:
   the count typed into Target replaces the Sets box. A target with no leading
   count leaves the Sets box in charge.

   Drives the REAL page-plans.js over the fake vault; only FormModal is swapped
   for a capture so the form's onSubmit can be called with typed values. */
const assert = require('node:assert');
const { makeDocument, fire, byTag, hasClass } = require('./plans-dom-stub');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

global.document = makeDocument();
const { makeIo } = loadSrc('data.js');
const modals = loadSrc('modals.js');
const captured = [];
modals.FormModal = class { constructor(app, opts) { this.opts = opts; captured.push(this); } open() {} };
const pagePlans = loadSrc('page-plans.js');

const PLAN = 'Gym/Plans/Test Plan.md';
const TEXT = '---\nactive: true\n---\n## Push (mon)\n\n- Pull-ups | 3 x 8\n';

async function submit(values) {
  const v = makeVault([
    ['Gym/Profile.md', '---\nname: T\n---\n'],
    ['Gym/Exercises/Pull-ups.md', '---\nunit: reps\n---\n'],
    ['Gym/Exercises/Dips.md', '---\nunit: reps\n---\n'],
    [PLAN, TEXT],
  ]);
  const io = makeIo(makePlugin(v));
  const page = { root: null };
  const ctx = {
    app: {}, io, data: await io.loadAll(),
    state: { params: { plan: 'Test Plan' }, plansUi: { plan: 'Test Plan', editing: true } },
    nav() {}, openFile() {}, startGuided() {}, backTo: f => f, back() {}, notice() {},
    mainPlans: () => ctx.data.plans,
  };
  ctx.rerender = () => { page.root = document.createElement('div'); pagePlans.render(ctx, page.root); };
  ctx.reload = async () => { ctx.data = await io.loadAll(); ctx.rerender(); };
  ctx.rerender();
  const add = byTag(page.root, 'button').find(b => hasClass(b, 'gv-add-line'));
  assert.ok(add, 'the Add exercise button was not found');
  captured.length = 0;
  fire(add, 'click', {});
  assert.strictEqual(captured.length, 1, 'Add exercise should open the form');
  await captured[0].opts.onSubmit({ exercise: 'Dips', ...values });
  return v._disk.get(PLAN).split('\n').filter(l => l.startsWith('- Dips'));
}

const { check, run } = makeRunner();

check('#10 Sets 3 + Target "4 x 10" writes `4 x 10`, not `3 x 4 x 10` (the typed count wins)', async () => {
  assert.deepStrictEqual(await submit({ sets: '3', target: '4 x 10' }), ['- Dips | 4 x 10']);
});
check('#10 a target with no leading count keeps the Sets box', async () => {
  assert.deepStrictEqual(await submit({ sets: '3', target: '8-12' }), ['- Dips | 3 x 8-12']);
});
check('#10 a bare typed count ("5 x") is the sets, with no target', async () => {
  assert.deepStrictEqual(await submit({ sets: '3', target: '5 x' }), ['- Dips | 5 x']);
});
check('#10 an empty Sets box and a typed "4 x 10" still gives 4 x 10; both empty gives a bare name', async () => {
  assert.deepStrictEqual(await submit({ sets: '', target: '4 x 10' }), ['- Dips | 4 x 10']);
  assert.deepStrictEqual(await submit({ sets: '', target: '' }), ['- Dips']);
});

run('audit-1205 add item');
