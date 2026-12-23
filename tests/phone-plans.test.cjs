'use strict';
/* Training plans on a phone in Apex (design/12-roomy-screens.html, screen 5): search, the main plan as the bright card,
   add-ons as rows, then adding, then every plan. The real controller and page. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');
const { parsePlanBody } = require('../src/plan-parse');
const { addDays, todayISO, weekdayKey } = require('../src/dates');
const { WEEKDAY_LABELS } = require('../src/constants');

const today = weekdayKey(todayISO()), next = weekdayKey(addDays(todayISO(), 1));
const plan = (name, day, wk, fm) => ({ name, fm: fm || {}, file: { path: `Gym/Plans/${name}.md` }, model: parsePlanBody(`## ${day} (${wk})\n\n- Push-ups | 2 x 10\n`) });
const MAIN = plan('Functional Strength', 'Squat, step & anti-twist', next, { active: 'true' });
const BACK = plan('Rehab back', 'Stage 1, Calm it down', 'any', { parallel: 'true' });
const NECK = plan('Rehab neck', 'Neck care', next, { parallel: 'true' });
const REST = plan('Easy days', 'Rest & Recovery', 'any', { fallback: 'true' });
const OFF = plan('Rehab knee', 'Knee care', 'any', { parallel: 'true', paused: 'true' });
const OTHER = plan('Trail Base', 'Tempo run', 'sat', { active: 'false' });
async function plans(list, o = {}) {
  const b = await H.boot({ data: { plans: list }, ...o }), calls = [];
  b.ctx.isNarrow = () => o.narrow !== false;
  for (const k of ['start', 'startAlt', 'startLog']) b.ctx[k] = (p, d) => calls.push([k, p.name, d.name]);
  b.ctx.nav('plans');
  return { ...b, calls, page: H.page(b.ctx) };
}
const labels = page => page.querySelectorAll('.gv-room-label').map(n => n.textContent);
const press = (root, label) => H.click(H.byLabel(root, label));
const type = (page, q) => { const i = page.querySelector('input'); i.value = q; H.fire(i, 'input', { target: i }); };
const front = page => page.querySelector('.gv-room-front');

test('search, main plan, add-ons, backup, add more, all plans: in that order', async () => {
  const { page } = await plans([OTHER, MAIN, BACK, REST, OFF]);
  assert.match(page.textContent, /^Training plans/);
  assert.equal(page.querySelectorAll('.is-bright').length, 1);
  assert.equal(page.querySelector('.is-bright').textContent, `Main plan, next on ${WEEKDAY_LABELS[next]}Squat, step & anti-twistFunctional StrengthStart workoutLog manually`);
  assert.deepEqual(labels(page), ['Add-ons, any day', 'Backup, any day', 'Add more', 'All plans']);
  assert.equal(page.querySelectorAll('.gv-plan-card').length, 5, 'every plan is still listed, paused ones too');
  assert.match(page.textContent, /Paused/);
  assert.ok(page.querySelector('.gv-plan-help'), 'How plans work stays');
  assert.equal(page.querySelectorAll('.gv-plan-fav').length, 5, 'and the stars');
});

test('a main plan with a day today says so', async () => {
  const { page } = await plans([plan('P', 'Pull', today, { active: 'true' })]);
  assert.match(page.querySelector('.is-bright').textContent, /^Main plan, today/);
});

test('Start and Log manually on the card and on every add-on; a rest plan logs recovery', async () => {
  const { page, calls } = await plans([MAIN, BACK, REST]);
  press(page, 'Start Squat, step & anti-twist');
  press(page, 'Log manually: Squat, step & anti-twist');
  press(page, 'Start Stage 1, Calm it down');
  press(page, 'Log manually: Stage 1, Calm it down');
  press(page, 'Log recovery: Rest & Recovery');
  assert.deepEqual(calls, [
    ['start', 'Functional Strength', 'Squat, step & anti-twist'], ['startAlt', 'Functional Strength', 'Squat, step & anti-twist'],
    ['start', 'Rehab back', 'Stage 1, Calm it down'], ['startAlt', 'Rehab back', 'Stage 1, Calm it down'],
    ['startLog', 'Easy days', 'Rest & Recovery']]);
  assert.equal(H.byLabel(page, 'Start Rest & Recovery'), undefined, 'there is nothing to start in it');
});

test('a rest-only main plan logs recovery from the bright card', async () => {
  const { page, calls } = await plans([plan('Off week', 'Rest', 'any', { active: 'true' })]);
  assert.match(page.querySelector('.is-bright').textContent, /Log recovery$/);
  press(page, 'Log recovery: Rest');
  assert.deepEqual(calls, [['startLog', 'Off week', 'Rest']]);
});

test('add-ons on different days each say their own', async () => {
  const { page } = await plans([MAIN, BACK, NECK]);
  assert.equal(labels(page)[0], 'Add-ons');
  const subs = page.querySelectorAll('.gv-room-inuse').map(r => r.textContent);
  assert.match(subs[0], /Stage 1, Calm it down, any day/);
  assert.match(subs[1], new RegExp(`Neck care, next on ${WEEKDAY_LABELS[next]}`));
});

test('the main plan and an add-on open their own page; Browse, New plan and Build a workout are there', async () => {
  const b = await plans([MAIN, BACK]);
  press(b.page, 'Open Functional Strength');
  assert.equal(b.ctx.state.params.plan, 'Functional Strength');
  b.ctx.nav('plans', {});
  press(H.page(b.ctx), 'Open Rehab back');
  assert.equal(b.ctx.state.params.plan, 'Rehab back');
  b.ctx.nav('plans', {});
  const page = H.page(b.ctx), n = H.modals.length;
  H.click(H.byText(page, 'New plan'));
  assert.equal(H.modals.length, n + 1);
  assert.ok(H.byLabel(page, 'Build a workout'));
  H.click(H.byText(page, 'Browse'));
  assert.equal(b.ctx.state.page, 'browse');
});

test('typing goes straight to the plans that match, by plan or day name; nothing found says so', async () => {
  const { page } = await plans([MAIN, BACK, OTHER]);
  type(page, 'tempo');
  assert.equal(front(page).hidden, true);
  assert.deepEqual(page.querySelectorAll('.gv-plan-name-text').map(n => n.textContent), ['Trail Base']);
  type(page, 'zzz');
  assert.match(page.textContent, /No plan matches “zzz”\./);
  type(page, '');
  assert.equal(front(page).hidden, false);
  assert.equal(page.querySelectorAll('.gv-plan-card').length, 3);
});

test('no main plan on says so; no plans at all still offers the ways to add one', async () => {
  const { page } = await plans([BACK]);
  assert.equal(page.querySelectorAll('.is-bright').length, 0);
  assert.match(page.textContent, /No main plan is on\./);
  const none = (await plans([])).page;
  assert.match(none.textContent, /No plans yet\./);
  assert.deepEqual(labels(none), ['Add more']);
  for (const t of ['Browse', 'New plan']) assert.ok(H.byText(none, t), t);
});

test('a wide pane and the other looks keep their page', async () => {
  assert.equal((await plans([MAIN], { narrow: false })).page.querySelectorAll('.gv-room').length, 0);
  assert.equal((await plans([MAIN], { settings: { skin: 'calm' } })).page.querySelectorAll('.gv-room').length, 0);
});

test('the Filters line steps aside while a search is typed, unless a filter is on: that hides plans, so it stays named', async () => {
  const ex = (name, muscles, equipment) => ({ name, body: '', fm: { unit: 'reps', type: 'strength', muscles, equipment }, file: { path: `Gym/Exercises/${name}.md` } });
  const using = (name, move) => ({ ...plan(name, 'Day', 'any'), model: parsePlanBody(`## Day (any)\n\n- ${move} | 2 x 10\n`) });
  const b = await plans([using('Before work', 'Push-ups'), using('Before bed', 'Goblet Squat')],
    { exercises: [ex('Push-ups', ['chest'], 'bodyweight'), ex('Goblet Squat', ['legs'], 'kettlebell')] });
  const fold = () => H.page(b.ctx).querySelector('.gv-plan-filters');
  assert.ok(fold(), 'fixture: there is something to filter by');
  type(b.page, 'before');
  assert.equal(fold().hidden, true);
  type(b.page, ' ');
  assert.equal(fold().hidden, false, 'back with an empty box');
  b.ctx.state.plansListUi.focus = 'legs';
  b.ctx.rerender();
  type(H.page(b.ctx), 'before');
  assert.equal(!!fold().hidden, false);
  assert.match(fold().textContent, /1 on/);
});
