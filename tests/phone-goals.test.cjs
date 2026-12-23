'use strict';
/* Goals on a phone in Apex (design/12-roomy-screens.html, screen 4): in progress first, then reached, each a full-width
   card. The real controller and page. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');
const { addDays, todayISO, fmtShort } = require('../src/dates');

const goal = (name, fm) => ({ name, fm: { metric: 'exercise-reps', direction: 'increase', ...fm }, file: { path: `Gym/Goals/${name}.md`, stat: { ctime: 0 } } });
const GOALS = [
  goal('10 push-ups', { exercise: 'Push-ups', target: 10 }),
  goal('20 push-ups challenge', { exercise: 'Push-ups', target: 20, challenge: 'weekly', started: addDays(todayISO(), -15) }),
  goal('Squat 80', { metric: 'exercise-weight', exercise: 'Goblet Squat', target: 80 }),
  goal('Typo', { exercise: 'Pusj-ups', target: 5, deadline: addDays(todayISO(), 12) }),
  goal('Four a week', { metric: 'workouts-per-week', target: 4 }),
];
async function goals(o = {}) {
  const b = await H.boot({ goals: GOALS, ...o });
  b.ctx.isNarrow = () => o.narrow !== false;
  b.ctx.nav('goals');
  return { ...b, page: H.page(b.ctx) };
}
const cards = page => page.querySelectorAll('.gv-room-goal');
const card = (page, name) => cards(page).find(c => c.querySelector('.gv-room-goal-name').textContent === name);
const press = (c, text) => H.click(H.byText(c, text));

test('New goal and Challenge, then In progress, then Reached', async () => {
  const { page } = await goals();
  assert.match(page.textContent, /^GoalsNew goalChallengeIn progress/);
  assert.deepEqual(page.querySelectorAll('.gv-room-label').map(n => n.textContent), ['In progress', 'Reached']);
  assert.equal(cards(page).length, GOALS.length);
  assert.equal(cards(page)[GOALS.length - 1].querySelector('.gv-room-goal-name').textContent, '10 push-ups', 'the reached one is last');
});

test('a card: name, what is measured, the number and a bar that says how far', async () => {
  const { page } = await goals();
  const c = card(page, '20 push-ups challenge');
  assert.match(c.textContent, /^20 push-ups challengePush-ups, best reps in a set12 of 20/);
  const bar = c.querySelector('.gv-room-bar');
  assert.equal(bar.getAttribute('role'), 'progressbar');
  assert.equal(bar.getAttribute('aria-valuenow'), '60');
  assert.match(c.textContent, /Week 3\. /);
  assert.ok(!/ [·—] /.test(c.textContent), c.textContent);
});

test('Start only on a challenge; Open note, Edit and Delete on every card', async () => {
  const { page } = await goals();
  for (const c of cards(page)) {
    const name = c.querySelector('.gv-room-goal-name').textContent;
    assert.deepEqual(c.querySelectorAll('button').map(b => b.textContent), [...(/challenge/.test(name) ? ['Start'] : []), 'Open note', 'Edit', 'Delete'], name);
  }
  assert.ok(H.byLabel(page, 'Start 20 push-ups challenge'));
  assert.ok(H.byLabel(page, 'Delete Squat 80'), 'five Deletes on one page say which');
});

test('no number yet says what to do; an exercise that is not there says so; days left stay', async () => {
  const { page } = await goals();
  assert.match(card(page, 'Squat 80').textContent, /— of 80Log a workout to start tracking\./);
  const typo = card(page, 'Typo').textContent;
  assert.match(typo, /Pusj-ups/);
  assert.ok(!/Log a workout/.test(typo), typo);
  assert.match(typo, new RegExp(`12 days left, ${fmtShort(addDays(todayISO(), 12))}`));
});

test('a tap on a card opens its exercise, or its note when it has none; the buttons do their own thing', async () => {
  const b = await goals(), opened = [];
  b.ctx.openFile = f => opened.push(f.path);
  press(card(b.page, '10 push-ups'), 'Open note');
  H.click(card(b.page, 'Four a week'));
  assert.deepEqual(opened, ['Gym/Goals/10 push-ups.md', 'Gym/Goals/Four a week.md']);
  assert.equal(b.ctx.state.page, 'goals');
  press(card(b.page, '10 push-ups'), 'Edit');
  assert.equal(H.modals[H.modals.length - 1].opts.title, 'Edit 10 push-ups');
  press(card(b.page, '10 push-ups'), 'Delete');
  const ask = H.modals[H.modals.length - 1];
  assert.equal(ask.opts.title, 'Delete goal?');
  assert.match(ask.opts.message, /^"10 push-ups" will be deleted/);
  press(b.page, 'New goal');
  assert.equal(H.modals[H.modals.length - 1].opts.title, 'New goal');
  H.click(card(b.page, '10 push-ups'));
  assert.equal(b.ctx.state.page, 'exercise');
});

test('only the headings that have cards; no goals at all is one line under the two buttons', async () => {
  const { page } = await goals({ goals: [GOALS[0]] });
  assert.deepEqual(page.querySelectorAll('.gv-room-label').map(n => n.textContent), ['Reached']);
  assert.match((await goals({ goals: [] })).page.textContent, /^GoalsNew goalChallengeNo goals yet\./);
});

test('a wide pane and the other looks keep their page', async () => {
  assert.equal((await goals({ narrow: false })).page.querySelectorAll('.gv-room').length, 0);
  assert.equal((await goals({ settings: { skin: 'lockin' } })).page.querySelectorAll('.gv-room').length, 0);
});
