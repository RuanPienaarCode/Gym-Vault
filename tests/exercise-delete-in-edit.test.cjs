'use strict';
/* DELETE MOVED FROM THE ROW TO THE EDIT FORM, BEHIND THE SAME CONFIRMATION (refinement L3, Dec 2026).

   D1  the edit form ends with a Delete button (warning style); the Add form has none.
   D2  tapping it asks first, with the title and message the row's Delete always used; nothing is trashed yet, and
       Cancel trashes nothing and leaves the form open.
   D3  only the confirm trashes the note, once, through ctx.io.trash (the path the row used), then reloads; the edit form
       closes itself as it does.
   D4  the confirmation still tells the whole truth (history keeps its rows; the Add-exercise dropdown will not offer it).
   D5  the list page has no Delete anywhere, and the exercise page's Edit button still opens this same form. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./exercise-page-stub');
const page = require('../src/page-exercises');

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};
const tick = () => new Promise(r => setImmediate(r));

const PULL = S.ex('Pull-ups', { type: 'strength', muscles: ['back'], equipment: 'bar', unit: 'reps' });
const open = () => {
  const ctx = S.mkCtx([PULL]);
  S.Setting.all = [];
  const before = S.opened.length;
  page.editExercise(ctx, PULL);
  const form = S.opened[before];
  const deleteSetting = S.Setting.all.find(s => s.name === 'Delete this exercise');
  return { ctx, form, deleteSetting };
};
const askForDelete = ({ deleteSetting, form }) => {
  const before = S.opened.length;
  S.Setting.all = [];
  deleteSetting.buttons[0]._click();
  return { confirm: S.opened[before], settings: S.Setting.all.slice(), form };
};

(async () => {
  await check('D1 the edit form ends with a warning-styled Delete; the Add form has none', async () => {
    const { deleteSetting } = open();
    assert.ok(deleteSetting, 'the edit form has a delete row');
    assert.strictEqual(deleteSetting.buttons.length, 1);
    assert.strictEqual(deleteSetting.buttons[0].label, 'Delete');
    assert.strictEqual(deleteSetting.buttons[0].warning, true);
    /* last: after the fields and after Save */
    const form = S.Setting.all;
    assert.strictEqual(form[form.length - 1], deleteSetting, 'the last row of the form');
    const save = form.find(s => s.buttons && s.buttons[0].label === 'Save');
    assert.ok(save && form.indexOf(save) < form.indexOf(deleteSetting), 'Delete sits under Save');
    /* the Add form */
    const ctx = S.mkCtx([PULL]);
    S.Setting.all = [];
    const root = S.T.mkNode('div'); page.render(ctx, root);
    const addBtn = S.all(S.one(root, 'gv-toolbar'), 'gv-btn').find(b => /Exercise/.test(S.text(b)) && !/Filters/.test(S.text(b)));
    S.click(addBtn);
    assert.ok(!S.Setting.all.some(s => s.name === 'Delete this exercise'), 'no Delete on a new exercise');
  });

  await check('D2 Delete asks first, with the old title and message; nothing is trashed; Cancel keeps the form', async () => {
    const o = open();
    const { confirm, settings } = askForDelete(o);
    assert.ok(confirm, 'a confirmation opened');
    assert.deepStrictEqual(o.ctx.trashed, [], 'nothing trashed by the first tap');
    assert.strictEqual(o.ctx.reloads, 0);
    assert.strictEqual(confirm.t, 'Delete exercise?');
    assert.match(confirm.m, /^"Pull-ups" will be deleted, following your Obsidian "Deleted files" setting\./);
    const buttons = settings.flatMap(s => s.buttons || []);
    assert.deepStrictEqual(buttons.map(b => b.label), ['Cancel', 'Delete']);
    assert.strictEqual(buttons[1].warning, true);
    buttons[0]._click();                                  // Cancel
    await tick();
    assert.deepStrictEqual(o.ctx.trashed, [], 'Cancel trashes nothing');
    assert.strictEqual(o.ctx.reloads, 0);
    assert.ok(!o.form.closed, 'and the edit form is still open');
  });

  await check('D3 only the confirm trashes the note, once, through ctx.io.trash, then reloads; the form closes', async () => {
    const o = open();
    const { settings } = askForDelete(o);
    const buttons = settings.flatMap(s => s.buttons || []);
    buttons[1]._click();                                  // Delete (confirm)
    await tick(); await tick();
    assert.deepStrictEqual(o.ctx.trashed, ['Gym/Exercises/Pull-ups.md']);
    assert.strictEqual(o.ctx.reloads, 1);
    assert.strictEqual(o.form.closed, true, 'the edit form closed');
  });

  await check('D4 the confirmation still says what survives and what quietly changes', async () => {
    const o = open();
    const { confirm } = askForDelete(o);
    assert.match(confirm.m, /Logged history keeps its rows/);
    assert.match(confirm.m, /plan/i);
    assert.match(confirm.m, /dropdown/i);
    assert.ok(confirm.m.length < 330);
  });

  await check('D5 the list page has no Delete; the exercise page\'s Edit opens this form', async () => {
    const ctx = S.mkCtx([PULL]);
    const root = S.T.mkNode('div'); page.render(ctx, root);
    assert.ok(!S.flat(root).some(n => n.tag === 'button' && /delete/i.test(String(n.attrs['aria-label'] || '') + S.text(n))));
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'page-exercise-detail.js'), 'utf8');
    assert.match(src, /onclick: \(\) => editExercise\(ctx, ex\)/, 'the exercise page Edit calls editExercise');
    assert.strictEqual(page.editExercise.name, 'openEdit');
    /* and Edit really builds the form that carries Delete (D1) */
    assert.ok(open().deleteSetting);
  });

  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('exercise delete in edit OK');
})();
