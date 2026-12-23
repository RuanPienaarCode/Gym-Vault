'use strict';
/* Workout setup on a phone in Apex (design/12-roomy-screens.html, screen 2): the number is the hero, the switches say On or
   Off, and Start sits in the fixed bar with one line about what it starts. The real controller and page. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');

const MOVES = ['Arm Circles', 'Cat-Cow', 'Hip Openers', 'Leg Swings', 'Calf Stretch', 'Child Pose', 'Spine Twist'];
const EXERCISES = [H.ex('Push-ups'), H.ex('Goblet Squat', { unit: 'kg' }), H.ex('Run', { unit: 'km', type: 'cardio' }), ...MOVES.map(m => H.ex(m, { type: 'mobility', equipment: 'bodyweight' }))];
const BODY = '## Squat, step & anti-twist (thu)\n\n- Push-ups | 3 x 10\n- Goblet Squat | 3 x 8\n\n## Varied (fri)\n\n- Push-ups | 3 x 10\n- Goblet Squat | 1 x 8\n\n## Long run (sat)\n\n- Run | 1 x 30 min\n\n## Empty (sun)\n';
async function setup(o = {}) {
  const b = await H.boot({ exercises: o.exercises || EXERCISES, planBody: BODY, workouts: [], settings: { guideMode: 'timed', guideMinutes: 25, ...o.settings } });
  b.ctx.isNarrow = () => o.narrow !== false;
  const plan = b.ctx.data.plans[0];
  b.ctx.startGuided(plan, plan.model.days[o.day || 0]);
  return { ...b, page: () => H.page(b.ctx) };
}
const row = (page, label) => page.querySelectorAll('[role=switch]').concat(page.querySelectorAll('button')).find(n => (n.getAttribute('aria-label') || '').startsWith(label));
const slide = (page, v) => { const r = page.querySelector('.gv-dial-range'); r.value = String(v); H.fire(r, 'input', { target: r }); };
const bar = page => page.querySelector('.gv-setup-bar');
const flat = n => n.textContent.replace(/\s+/g, ' ');

test('back, plan, title, the two ways, the number, the slider, then Minutes or Rounds, in that order', async () => {
  const page = (await setup()).page();
  assert.match(flat(page), /^Synthetic PlanSquat, step & anti-twistRepsTimed circuit25MinutesRoundsExtras, not loggedWarm-up/);
  assert.match(page.querySelector('button').getAttribute('aria-label'), /^Back to /);
  assert.equal(page.querySelectorAll('.gv-dial-readout .gv-tm-by').length, 0, 'the choice is under the slider, not under the number');
  assert.equal(page.querySelector('.gv-room-title').textContent, 'Squat, step & anti-twist');
});

test('the switches say On or Off, start where the settings say, and flip on a tap', async () => {
  const b = await setup();
  for (const [name, on] of [['Warm-up', false], ['Cool-down', false], ['Shuffle', false], ['Transitions', true]]) {
    const r = row(b.page(), name);
    assert.equal(r.getAttribute('role'), 'switch', name);
    assert.equal(r.getAttribute('aria-checked'), String(on), name);
    assert.match(r.textContent, on ? /On$/ : /Off$/, name);
  }
  H.click(row(b.page(), 'Shuffle'));
  assert.match(row(b.page(), 'Shuffle').textContent, /On$/);
  assert.equal(b.ctx.state.setupUi.shuffle, true);
});

test('a warm-up is one short line, and names every move once it is on', async () => {
  const b = await setup();
  assert.match(row(b.page(), 'Warm-up').textContent, /4 moves, starting with Arm Circles/);
  assert.match(row(b.page(), 'Cool-down').textContent, /3 moves, starting with Calf Stretch/);
  H.click(row(b.page(), 'Warm-up'));
  assert.match(row(b.page(), 'Warm-up').textContent, /Arm Circles, Cat-Cow, Hip Openers, Leg Swings/);
});

test('no mobility moves: the two switches are off, say why and cannot be tapped', async () => {
  const page = (await setup({ exercises: EXERCISES.slice(0, 2) })).page();
  const off = page.querySelectorAll('[aria-disabled=true]');
  assert.equal(off.length, 2);
  for (const r of off) assert.match(r.textContent, /No mobility exercises in your library yet\. Add one and this switches on\.Off$/);
});

test('timing is a row in words that opens its sheet', async () => {
  const page = (await setup()).page(), n = H.modals.length;
  const t = row(page, 'Timing');
  assert.match(t.textContent, /Timing\d+ seconds work, \d+ seconds between/);
  H.click(t);
  assert.equal(H.modals.length, n + 1);
});

test('the bar: rounds and intervals in one line, the minutes on Start; the slider moves all of it and its line fills', async () => {
  const page = (await setup()).page();
  assert.match(bar(page).textContent, /^\d+ rounds, \d+ intervalsStart \d+ minutes$/);
  const range = page.querySelector('.gv-dial-range'), before = bar(page).textContent;
  assert.equal(Number(range.style._p['--gv-dial-fill']).toFixed(3), ((25 - 5) / 85).toFixed(3));
  slide(page, 90);
  assert.equal(page.querySelector('.gv-dial-value').textContent, '90');
  assert.equal(Number(range.style._p['--gv-dial-fill']), 1);
  assert.notEqual(bar(page).textContent, before);
});

test('rounds: the number and slider count rounds', async () => {
  const b = await setup();
  H.click(H.byText(b.page(), 'Rounds'));
  const page = b.page();
  assert.match(page.querySelector('.gv-dial-range').getAttribute('aria-label'), /rounds/);
  H.click(H.byLabel(page, 'One round more'));
  assert.equal(page.querySelector('.gv-dial-value').textContent, String(b.ctx.state.setupUi.rounds));
});

test('Reps: sets, the rest between them, and the same bar', async () => {
  const b = await setup({ settings: { guideMode: 'reps' } });
  const page = b.page();
  assert.equal(page.querySelector('.gv-dial-value').textContent, '3');
  assert.match(page.textContent, /3sets/);
  assert.match(page.textContent, /Rest between sets/);
  assert.equal(bar(page).textContent, '2 exercises, 6 sets, you set the paceStart session');
  H.click(H.byLabel(page, 'One more set of every exercise'));
  assert.equal(bar(page).textContent, '2 exercises, 8 sets, you set the paceStart session');
  assert.ok(H.byText(page, 'Back to the plan'));
  H.click(H.byLabel(page, 'Longer rest between sets'));
  assert.equal(b.ctx.state.setupUi.rest, b.settings.guideRestSeconds + 15);
});

test('Reps on a day whose counts differ says Mixed and why, in a sentence', async () => {
  const page = (await setup({ day: 1, settings: { guideMode: 'reps' } })).page();
  assert.equal(page.querySelector('.gv-dial-value').textContent, 'Mixed');
  assert.match(page.textContent, /The plan varies\. This sets both to the same number\./);
});

test('a run has minutes only; an empty day cannot be started', async () => {
  const run = (await setup({ day: 2 })).page();
  assert.equal(run.querySelectorAll('.gv-tm-by').length, 0);
  assert.match(run.textContent, /minutes/);
  const none = (await setup({ day: 3 })).page();
  assert.equal(bar(none).textContent, 'Nothing on this day yet. Add an exercise to the plan first.Nothing to start');
  assert.equal(bar(none).querySelector('button').disabled, true);
});

test('Start starts the session', async () => {
  const b = await setup();
  H.click(bar(b.page()).querySelector('button'));
  assert.equal(b.ctx.state.page, 'session');
  assert.ok(b.ctx.state.logDraft.timed);
});

test('a wide pane and the other looks keep their page', async () => {
  assert.equal((await setup({ narrow: false })).page().querySelectorAll('.gv-room').length, 0);
  assert.equal((await setup({ settings: { skin: 'floor' } })).page().querySelectorAll('.gv-room').length, 0);
});
