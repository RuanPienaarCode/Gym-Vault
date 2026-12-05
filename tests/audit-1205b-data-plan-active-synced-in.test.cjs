'use strict';
/* Audit 5 Dec 2026, round 2, data lane — fix 2.

   setActivePlan walked the IN-MEMORY plan list. A main plan another device
   created, flagged `active: true`, and that synced in after this device loaded
   has no record in that list, so switching to another plan left it active:
   two active plans. It now also walks the notes in the Plans folder that have
   no record, with the same per-file rule applied to each note's current text.
   Everything is synthetic. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo } = loadSrc('data.js');
const { parseFrontmatter } = loadSrc('markdown.js');
const planParse = loadSrc('plan-parse.js');
const { check, run } = makeRunner();

const BODY = '## A (mon)\n\n- Push-ups | 3 x 10\n';
const rig = async files => {
  const v = makeVault(files);
  const io = makeIo(makePlugin(v));
  const data = await io.loadAll();
  return { v, io, data, by: n => data.plans.find(p => p.name === n) };
};
const activeOf = (v, n) => String(parseFrontmatter(v._disk.get(`Gym/Plans/${n}.md`)).fm.active);

check('2 a main plan synced in after load with `active: true` ends off when another plan is activated', async () => {
  const { v, io, data, by } = await rig([
    ['Gym/Plans/A.md', `---\nactive: true\n---\n${BODY}`],
    ['Gym/Plans/B.md', `---\nactive: false\n---\n${BODY}`],
  ]);
  v.externalWrite('Gym/Plans/Phone.md', `---\nactive: true\n---\n${BODY}`);   // not in data.plans
  assert.ok(!by('Phone'), 'the rig must leave Phone out of the loaded list');
  await io.setActivePlan(data.plans, by('B'));
  assert.deepStrictEqual(['A', 'B', 'Phone'].map(n => activeOf(v, n)), ['false', 'true', 'false']);
  assert.strictEqual(planParse.activePlanOf((await io.loadAll()).plans).name, 'B', 'two plans active, or Today does not follow the pick');
});

check('2 a null target switches the unknown synced-in plan off as well', async () => {
  const { v, io, data } = await rig([['Gym/Plans/A.md', `---\nactive: true\n---\n${BODY}`]]);
  v.externalWrite('Gym/Plans/Phone.md', `---\nactive: true\n---\n${BODY}`);
  await io.setActivePlan(data.plans, null);
  assert.deepStrictEqual(['A', 'Phone'].map(n => activeOf(v, n)), ['false', 'false']);
});

check('2 a synced-in note in a Plans subfolder, and one that is an add-on, follow the per-file rule (add-on untouched, body byte-identical)', async () => {
  const { v, io, data, by } = await rig([['Gym/Plans/A.md', `---\nactive: false\n---\n${BODY}`]]);
  const sub = `---\nactive: true\nweeks: 6\n---\n${BODY}\nMy prose.\n`;
  const addon = `---\nparallel: true\nactive: true\n---\n${BODY}`;
  v.externalWrite('Gym/Plans/Old/Sub.md', sub);
  v.externalWrite('Gym/Plans/Run.md', addon);
  await io.setActivePlan(data.plans, by('A'));
  const subNow = v._disk.get('Gym/Plans/Old/Sub.md');
  assert.strictEqual(String(parseFrontmatter(subNow).fm.active), 'false');
  assert.strictEqual(String(parseFrontmatter(subNow).fm.weeks), '6');
  assert.ok(subNow.endsWith(`${BODY}\nMy prose.\n`), 'the body was touched');
  assert.strictEqual(v._disk.get('Gym/Plans/Run.md'), addon, 'an add-on plan must be left alone');
  assert.strictEqual(activeOf(v, 'A'), 'true');
});

check('2 known plans behave as before: records updated, a note already right is not written, overlaps none', async () => {
  const { v, io, data, by } = await rig([
    ['Gym/Plans/A.md', `---\nactive: true\n---\n${BODY}`],
    ['Gym/Plans/B.md', `---\nactive: false\n---\n${BODY}`],
  ]);
  await io.setActivePlan(data.plans, by('B'));
  assert.strictEqual(String(by('A').fm.active), 'false');
  assert.strictEqual(String(by('B').fm.active), 'true');
  const snap = [...v._disk.entries()].join('|');
  await io.setActivePlan(data.plans, by('B'));
  assert.strictEqual([...v._disk.entries()].join('|'), snap, 'a note already right was changed');
  assert.deepStrictEqual(v.overlaps, []);
});

run('audit-1205b data plan active synced in');
