'use strict';
/* "ADD FROM LIBRARY" ON AN OPENED DAY (refinement 5d, items 3 and 8).

   A1  an opened day has "Add from library" beside "Add exercise"; it opens the builder for THAT day (no name field, no Save
       step: the workout is the day) and opening it writes nothing.
   A2  the confirm appends the chosen lines to the end of THAT day through the path "Add exercise" takes (page-plans addItem,
       then one saveSerial -> io.savePlan): one savePlan, one `process`, nothing else. For a note already in the editor's
       own layout every other byte is unchanged; the other days read exactly as before.
   A3  nothing is written before the confirm, whatever is chosen and dosed on the way.
   A4  a note changed outside the app since the page loaded is not overwritten (savePlan's own refusal): the note keeps the
       outside text, the builder stays open on what was chosen.
   A5  the edit-mode day card has "Add from library" too, and it adds to that card's day.
   Drives the real page-plans.js + workout-builder.js + data.js over the fake vault (tests/builder-stub.js). */
const assert = require('node:assert');
const B = require('./builder-stub');
const { S, FV } = B;
const P = require('../src/plan-parse');
const { parseFrontmatter, serializeFrontmatter } = require('../src/markdown');

const { check, run } = FV.makeRunner();

const PATH = 'Gym/Plans/Main.md';
/* In the plan editor's own layout (A2 checks that first), so a save through it changes only what was added. */
const PLAN = '---\nactive: true\n---\n\nIntro.\n\n## A Pull (mon)\n\n- Pull-ups | 5 x submax\n- Dead Hang | 2 x 30-45s\n\n## B Legs (wed)\n\n- Goblet Squat | 3 x 10\n';
const settle = () => FV.sleep(40);

async function openDayBuilder(opts) {
  const s = await B.setup([[PATH, PLAN]], { plan: 'Main' });
  if (opts && opts.editing) {
    s.ctx.state.plansUi = { plan: 'Main', editing: true, open: null };
    s.root = S.T.mkNode('div');
    B.plansPage.render(s.ctx, s.root);
  } else {
    const head = S.all(s.root, 'gv-plan-rowhead').find(h => /A Pull/.test(S.text(h)));
    S.click(head);
  }
  const lib = S.all(s.root, 'gv-wb-fromlib');
  assert.ok(lib.length >= 1, 'the day has "Add from library"');
  const btn = opts && opts.editing ? lib[0] : lib.find(b => /A Pull/.test(b.attrs['aria-label'])) || lib[0];
  const savePlan = s.io.savePlan;
  s.saves = [];
  s.io.savePlan = rec => { s.saves.push(rec.name); return savePlan(rec); };
  S.click(btn);
  return { ...s, m: B.lastBuilder(), btn };
}

check('A1 "Add from library" sits beside "Add exercise" and opens the builder for that day; nothing is written', async () => {
  const s = await openDayBuilder();
  const row = s.btn.parent;
  assert.ok(S.hasClass(row, 'gv-wb-addrow'));
  assert.deepStrictEqual(row.children.map(S.text).map(t => t.trim()), ['Add exercise', 'Add from library']);
  assert.strictEqual(s.btn.attrs['aria-label'], 'Add exercises from the library to A Pull');
  assert.ok(s.m && s.m.isOpen && s.m.dayMode);
  assert.match(S.text(B.q(s.m, 'gv-wb-kicker')[0]), /Add to A Pull/);
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
});

check('A2 the lines land at the end of THAT day by one savePlan; every other byte of the note is unchanged', async () => {
  const model = P.parsePlanBody(parseFrontmatter(PLAN).body);
  assert.strictEqual(serializeFrontmatter(parseFrontmatter(PLAN).fm) + '\n' + P.serializePlanBody(model), PLAN, 'precondition: the fixture is in the editor\'s own layout');
  const s = await openDayBuilder();
  B.pick(s.m, 'Inverted Rows'); B.pick(s.m, 'Dead Hang');
  S.click(B.q(s.m, 'gv-wb-review')[0]);
  assert.strictEqual(B.q(s.m, 'gv-wb-nameinput').length, 0, 'no name: the workout is the day');
  const go = B.q(s.m, 'gv-wb-primary')[0];
  assert.strictEqual(S.text(go).trim(), 'Add 2 exercises');
  S.click(go);
  await settle();
  assert.deepStrictEqual(s.saves, ['Main'], 'one save, through io.savePlan (the Add exercise path)');
  assert.deepStrictEqual(B.writes(s.v), [['process', PATH]]);
  const want = PLAN.replace('- Dead Hang | 2 x 30-45s\n', '- Dead Hang | 2 x 30-45s\n- Inverted Rows | 3 x 8-12\n- Dead Hang | 3 x 30s\n');
  assert.strictEqual(s.v._disk.get(PATH), want);
  const days = P.parsePlanBody(parseFrontmatter(s.v._disk.get(PATH)).body).days;
  assert.deepStrictEqual(days.map(d => [d.name, d.items.length]), [['A Pull', 4], ['B Legs', 1]]);
  assert.strictEqual(s.m.isOpen, false, 'saved: the builder closes');
});

check('A3 choosing and dosing write nothing; only the confirm does', async () => {
  const s = await openDayBuilder();
  B.pick(s.m, 'Pull-ups');
  S.click(B.q(s.m, 'gv-wb-review')[0]);
  S.click(B.btnLabelled(s.m, 'Dose of Pull-ups'));
  S.click(B.btnLabelled(s.m, 'More sets of Pull-ups'));
  S.click(B.S.flat(s.m.contentEl).find(n => n.tag === 'button' && S.hasClass(n, 'gv-segmented-btn') && S.text(n) === 'Free text'));
  B.type(B.q(s.m, 'gv-wb-free')[0], 'submax');
  S.click(B.btnLabelled(s.m, 'Move Pull-ups up'));
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
  assert.deepStrictEqual(s.saves, []);
});

check('A4 a note changed outside since the load is not overwritten; the builder stays open on its tray', async () => {
  const s = await openDayBuilder();
  B.pick(s.m, 'Inverted Rows');
  S.click(B.q(s.m, 'gv-wb-review')[0]);
  const outside = PLAN + '\nAdded on the other phone.\n';
  s.v.externalWrite(PATH, outside);
  S.click(B.q(s.m, 'gv-wb-primary')[0]);
  await settle();
  assert.strictEqual(s.v._disk.get(PATH), outside, 'the outside edit stands');
  /* savePlan refuses INSIDE vault.process, by handing back the text it found: one process call, the same bytes. */
  assert.deepStrictEqual(B.writes(s.v), [['process', PATH]]);
  assert.deepStrictEqual(s.saves, ['Main']);
  assert.strictEqual(s.m.isOpen, true);
  assert.deepStrictEqual(s.m.tray.map(e => e.name), ['Inverted Rows']);
  assert.strictEqual(B.q(s.m, 'gv-wb-primary')[0].disabled, false, 'it can be tried again');
});

check('A5 the edit-mode day card adds to its own day', async () => {
  const s = await openDayBuilder({ editing: true });
  assert.ok(s.m.dayMode);
  assert.strictEqual(s.m.o.day.name, 'A Pull', 'the first card is A Pull');
  B.pick(s.m, 'Goblet Squat');
  S.click(B.q(s.m, 'gv-wb-review')[0]);
  S.click(B.q(s.m, 'gv-wb-primary')[0]);
  await settle();
  const days = P.parsePlanBody(parseFrontmatter(s.v._disk.get(PATH)).body).days;
  assert.deepStrictEqual(days[0].items.map(i => i.exercise), ['Pull-ups', 'Dead Hang', 'Goblet Squat']);
  assert.deepStrictEqual(days[1].items.map(i => i.exercise), ['Goblet Squat']);
});

run('builder add to day');
