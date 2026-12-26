'use strict';
/* THE WORKOUT BUILDER WRITES NOTHING BEFORE ITS LAST CONFIRM (refinement 5d, items 3, 4, 7, 9).

   N1  the Plans page draws "Build a workout"; drawing it and opening the builder write nothing; Review is disabled at 0.
   N2  a row's + is a toggle: aria-pressed and the tray follow every tap, the tray says "N exercises · M sets", Review counts.
   N3  every step before the last confirm (choosing, the name, a dose in all three target kinds, the plan and the day)
       writes nothing, and the typing fields sit in the scrolling body, not in the pinned bar.
   N4  Cancel with a chosen tray asks ONCE ("Discard this workout?", the app's ConfirmModal) and leaves the builder open;
       answering Cancel keeps the tray; answering Discard closes it. Nothing is written either way.
   N5  Cancel with nothing chosen closes at once, with no question.
   N6  "Save to plan" writes ONE `process` of the chosen note whose added text is exactly the previewed block; then the
       builder closes and the plan page opens on that plan with the new day open.
   N7  a name the plan already has on that weekday (letter case folded): the Save step says so, its confirm is disabled,
       "Change the name" is offered; another weekday clears it. Nothing is written.
   N8  the list does not build its pictures eagerly: a row's picture is built only when its slot nears the screen.
   N9  "A one-off session" writes nothing and hands the exercises to the session log with no plan behind them.
   Drives the real page-plans.js + workout-builder.js + data.js over the fake vault (tests/builder-stub.js). */
const assert = require('node:assert');
const B = require('./builder-stub');
const { S, FV } = B;
const P = require('../src/plan-parse');
const { parseFrontmatter } = require('../src/markdown');

const { check, run } = FV.makeRunner();

const PATH = 'Gym/Plans/Main.md';
const PLAN = '---\nactive: true\n---\nIntro.\n\n## A Pull (mon)\n\n- Pull-ups | 5 x submax\n- Dead Hang | 2 x 30-45s\n\n## B Legs (wed)\n\n- Goblet Squat | 3 x 10\n';
const settle = () => FV.sleep(15);
/* the live line: read from its children (the stub keeps a textContent='' reset as its whole text, a browser does not) */
const pv = m => (B.q(m, 'gv-wb-pv')[0].children || []).map(S.text).join('');

async function openFromPlans(files) {
  const s = await B.setup(files || [[PATH, PLAN]]);
  const entry = S.all(s.root, 'gv-wb-entry');
  assert.strictEqual(entry.length, 1, 'the Plans page has one "Build a workout"');
  assert.match(S.text(entry[0]), /Build a workout/);
  S.click(entry[0]);
  const m = B.lastBuilder();
  assert.ok(m && m.isOpen, 'the builder opened');
  return { ...s, m };
}
const review = m => B.q(m, 'gv-wb-review')[0];
const primary = m => B.q(m, 'gv-wb-primary')[0];
const cancel = m => B.btnText(m, /^\s*Cancel\s*$/);

check('N1 drawing the page and opening the builder write nothing; Review is disabled with nothing chosen', async () => {
  const s = await openFromPlans();
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
  assert.strictEqual(review(s.m).disabled, true);
  assert.match(S.text(B.q(s.m, 'gv-wb-totals')[0]), /Nothing chosen/);
  assert.strictEqual(B.q(s.m, 'gv-wb-row').length, 4, 'every exercise has a row');
});

check('N2 + is a toggle with aria-pressed; the tray and Review follow it', async () => {
  const s = await openFromPlans();
  const b = B.pick(s.m, 'Pull-ups');
  assert.strictEqual(b.attrs['aria-pressed'], 'true');
  S.click(b);
  assert.strictEqual(b.attrs['aria-pressed'], 'false', 'a second tap takes it out');
  assert.strictEqual(review(s.m).disabled, true);
  S.click(b);
  B.pick(s.m, 'Dead Hang');
  assert.strictEqual(b.attrs['aria-pressed'], 'true');
  assert.deepStrictEqual(s.m.tray.map(e => e.name), ['Pull-ups', 'Dead Hang']);
  assert.strictEqual(S.text(B.q(s.m, 'gv-wb-totals')[0]), '2 exercises · 6 sets');
  assert.strictEqual(B.q(s.m, 'gv-wb-chip').length, 2, 'the strip shows each chosen exercise');
  assert.strictEqual(review(s.m).disabled, false);
  assert.strictEqual(review(s.m).attrs['aria-label'], 'Review 2 exercises');
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
});

check('N3 the name, a dose in each target kind, the plan and the day: nothing is written; the fields scroll with the body', async () => {
  const s = await openFromPlans();
  const none = async what => { await settle(); assert.deepStrictEqual(B.writes(s.v), [], what); };
  B.pick(s.m, 'Pull-ups'); B.pick(s.m, 'Inverted Rows'); B.pick(s.m, 'Dead Hang');
  S.click(review(s.m));
  assert.strictEqual(s.m.step, 'review');
  assert.strictEqual(primary(s.m).disabled, true, 'a new day needs a name');
  const name = B.q(s.m, 'gv-wb-nameinput')[0];
  B.type(name, 'Upper pull');
  assert.strictEqual(primary(s.m).disabled, false);
  const within = (node, cls) => { for (let x = node; x; x = x.parent) if (S.hasClass(x, cls)) return true; return false; };
  assert.ok(within(name, 'gv-wb-body') && !within(name, 'gv-wb-foot'), 'the name field is in the scrolling body');
  await none('typing the name');
  /* reps */
  S.click(B.btnLabelled(s.m, 'Dose of Pull-ups'));
  S.click(B.btnLabelled(s.m, 'More sets of Pull-ups'));
  S.click(B.btnLabelled(s.m, 'More reps (to)'));
  assert.match(pv(s.m), /- Pull-ups \| 4 x 8-13/);
  await none('a reps dose');
  /* seconds */
  S.click(B.btnLabelled(s.m, 'Dose of Dead Hang'));
  assert.strictEqual(B.q(s.m, 'gv-wb-ed').length, 1, 'one dose open at a time');
  S.click(B.btnLabelled(s.m, 'More seconds (to)'));
  assert.match(pv(s.m), /- Dead Hang \| 3 x 30-35s/);
  await none('a seconds dose');
  /* free text */
  S.click(B.btnLabelled(s.m, 'Dose of Inverted Rows'));
  S.click(B.S.flat(s.m.contentEl).find(n => n.tag === 'button' && S.hasClass(n, 'gv-segmented-btn') && S.text(n) === 'Free text'));
  const free = B.q(s.m, 'gv-wb-free')[0];
  assert.ok(within(free, 'gv-wb-body') && !within(free, 'gv-wb-foot'), 'the free-text field is in the scrolling body');
  B.type(free, 'a | b');
  assert.strictEqual(primary(s.m).disabled, true, 'a | in a target is refused');
  B.type(free, '10 @ 16kg');
  assert.match(pv(s.m), /- Inverted Rows \| 3 x 10 @ 16kg/);
  await none('a free-text dose');
  /* save step: plan and day */
  S.click(primary(s.m));
  assert.strictEqual(s.m.step, 'save');
  assert.match(S.text(B.q(s.m, 'gv-wb-kicker')[0]), /Upper pull · 3 exercises · 10 sets/);
  const sel = B.q(s.m, 'gv-wb-select')[0];
  sel.value = 'Main'; S.fire(sel, 'change');
  S.click(B.btnLabelled(s.m, 'Friday'));
  assert.strictEqual(s.m.weekday, 'fri');
  assert.strictEqual(S.text(B.q(s.m, 'gv-wb-file')[0]), '## Upper pull (fri)\n\n- Pull-ups | 4 x 8-13\n- Inverted Rows | 3 x 10 @ 16kg\n- Dead Hang | 3 x 30-35s');
  await none('choosing the plan and the day');
});

check('N4 Cancel with a tray asks once and keeps the builder open; Discard closes it; nothing is written', async () => {
  const s = await openFromPlans();
  B.pick(s.m, 'Pull-ups');
  const before = S.opened.length;
  S.click(cancel(s.m));
  assert.strictEqual(S.opened.length, before + 1, 'one question');
  const ask = B.lastOpened();
  assert.strictEqual(ask.t, 'Discard this workout?');
  assert.strictEqual(s.m.isOpen, true, 'the builder is still open while it asks');
  const [no, yes] = S.Setting.all[S.Setting.all.length - 1].buttons;
  no._click();
  assert.strictEqual(s.m.isOpen, true);
  assert.deepStrictEqual(s.m.tray.map(e => e.name), ['Pull-ups'], 'answering Cancel keeps what was chosen');
  S.click(cancel(s.m));
  S.Setting.all[S.Setting.all.length - 1].buttons[1]._click();
  assert.deepStrictEqual([no.label, yes.label], ['Cancel', 'Discard']);
  assert.strictEqual(s.m.isOpen, false, 'Discard closes it');
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
});

check('N5 Cancel with nothing chosen closes at once', async () => {
  const s = await openFromPlans();
  const before = S.opened.length;
  S.click(cancel(s.m));
  assert.strictEqual(S.opened.length, before, 'no question');
  assert.strictEqual(s.m.isOpen, false);
});

check('N6 Save to plan: one process write, the previewed block appended; then the plan page with the new day open', async () => {
  const s = await openFromPlans();
  B.pick(s.m, 'Pull-ups'); B.pick(s.m, 'Dead Hang');
  S.click(review(s.m));
  B.type(B.q(s.m, 'gv-wb-nameinput')[0], 'Upper pull');
  S.click(primary(s.m));
  S.click(B.btnLabelled(s.m, 'Thursday'));
  const shown = S.text(B.q(s.m, 'gv-wb-file')[0]) + '\n';
  await settle();
  assert.deepStrictEqual(B.writes(s.v), [], 'still nothing before the confirm');
  await s.m.confirmSave();
  assert.deepStrictEqual(B.writes(s.v), [['process', PATH]]);
  const after = s.v._disk.get(PATH);
  assert.strictEqual(after, PLAN + '\n' + shown, 'the note as it was, a blank line, and the block the Save step showed');
  assert.strictEqual(s.m.isOpen, false);
  const days = P.parsePlanBody(parseFrontmatter(after).body).days;
  assert.deepStrictEqual(s.ctx.state.plansUi, { plan: 'Main', editing: false, open: days.length - 1 });
  assert.deepStrictEqual(s.calls.nav, [['plans', { plan: 'Main' }]]);
});

check('N7 a day with that name on that weekday: refused before the write, with a way to change the name', async () => {
  const s = await openFromPlans();
  B.pick(s.m, 'Pull-ups');
  S.click(review(s.m));
  B.type(B.q(s.m, 'gv-wb-nameinput')[0], 'a PULL');
  S.click(primary(s.m));
  S.click(B.btnLabelled(s.m, 'Monday'));
  assert.match(S.text(B.q(s.m, 'gv-wb-warn')[0]), /already has/);
  assert.strictEqual(primary(s.m).disabled, true);
  assert.notStrictEqual(B.q(s.m, 'gv-wb-changename')[0].style.display, 'none', '"Change the name" is offered');
  await s.m.confirmSave();
  await settle();
  assert.deepStrictEqual(B.writes(s.v), [], 'the confirm does nothing while the clash stands');
  S.click(B.btnLabelled(s.m, 'Tuesday'));
  assert.strictEqual(S.text(B.q(s.m, 'gv-wb-warn')[0]), '');
  assert.strictEqual(primary(s.m).disabled, false);
});

check('N8 the list builds a row\'s picture only when its slot nears the screen', async () => {
  const watched = [];
  global.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(n) { watched.push({ n, io: this }); }
    unobserve() {}
    disconnect() {}
  };
  try {
    const files = [[PATH, PLAN], ['Gym/Exercises/Ring Row.md', '---\ntype: strength\nmuscles: [back]\nunit: reps\nimage: https://example.com/ring-row-0.jpg\n---\n']];
    const s = await openFromPlans(files);
    const imgs = () => S.flat(s.m.contentEl).filter(n => n.tag === 'img');
    assert.strictEqual(imgs().length, 0, 'no picture is built when the list is drawn');
    assert.ok(watched.length >= 5, 'every slot is watched instead');
    for (const w of [...watched]) w.io.cb([{ target: w.n, isIntersecting: true }]);   // each by the observer that watches it: the plan card behind the builder has its own
    assert.ok(imgs().length > 0, 'the observer builds the picture of a slot that came near');
    assert.ok(imgs().every(i => /ring-row/.test(i.attrs.src)), 'only the exercise that has a picture gets one');
  } finally { delete global.IntersectionObserver; }
});

check('N9 a one-off writes nothing and goes to the session log with these exercises and no plan', async () => {
  const s = await openFromPlans();
  B.pick(s.m, 'Pull-ups'); B.pick(s.m, 'Goblet Squat');
  S.click(review(s.m));
  B.type(B.q(s.m, 'gv-wb-nameinput')[0], 'Quick one');
  S.click(primary(s.m));
  S.click(B.S.flat(s.m.contentEl).find(n => n.attrs && n.attrs.role === 'radio' && /one-off/.test(S.text(n))));
  assert.strictEqual(S.text(primary(s.m)), 'Start session');
  S.click(primary(s.m));
  await settle();
  assert.deepStrictEqual(B.writes(s.v), []);
  assert.strictEqual(s.m.isOpen, false);
  assert.strictEqual(s.calls.starts.length, 1);
  const [plan, day] = s.calls.starts[0];
  assert.strictEqual(plan, null);
  assert.strictEqual(day.name, 'Quick one');
  assert.deepStrictEqual(day.items.map(i => [i.exercise, i.sets, i.target]), [['Pull-ups', 3, '8-12'], ['Goblet Squat', 3, '8-12']]);
});

run('builder no early write');
