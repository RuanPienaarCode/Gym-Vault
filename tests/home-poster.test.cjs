'use strict';
/* THE PHONE HOME SCREEN (design/11-home-poster-days.html, approved 23 Dec 2026). Apex in a narrow pane draws
   Today as a poster (one title, short lines, ONE full-width button) and a clear order under it. Every other look
   and every wide pane keeps the Today it had. Driven through the real page-dashboard.render and scheduling rules. */
const assert = require('node:assert');
const h = require('./audit-1125-today-harness');
const { dates, controller, mkDay, mkPlan, renderToday, findAll, first, txt, buttons, buttonText, findButton, click, clsOf, byTag } = h;
const { WEEKDAYS, WEEKDAY_LABELS } = require('../src/constants');
const homeOf = () => require('../src/page-home');

let failed = 0;
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

const today = dates.todayISO();
const wk = dates.weekdayKey(today);
const other = n => WEEKDAYS[(WEEKDAYS.indexOf(wk) + n) % 7];
const A = 'A · Hinge, Lunge & Carry', B = 'B · Squat, Step & Anti-twist';
const ITEMS = [{ exercise: 'Kettlebell Deadlift', sets: 4, target: '8' }, { exercise: 'Dead Bug', sets: 3, target: '8/side' }];
const day = (w, name) => mkDay(w, name, ITEMS);
const main = (days, fm) => mkPlan('Functional Strength', days, Object.assign({ active: true }, fm));
const training = () => main([day(wk, A), day(other(3), B)]);
const resting = () => main([day(other(1), B)]);
const workout = (date, dayName, plan) => ({ name: `${date} ${dayName}`, fm: { date, day: dayName, plan: plan || 'Functional Strength' }, rows: [{ exercise: 'Dead Bug', set: 1, reps: 8 }], file: { path: `Gym/Workouts/${date} ${dayName}.md` } });
const LUNCH = { date: '2026-01-10', plan: 'Lunch Circuit · 30 Minutes', day: 'Lunch Circuit', startedAt: 1, entries: [] };

const home = (o = {}) => {
  const calls = { resume: 0 };
  const r = renderToday(Object.assign({}, o, {
    settings: Object.assign({ skin: 'apex', rewards: false }, o.settings || {}),
    overrides: Object.assign({
      isNarrow: () => true,
      describeDraft: () => controller.describeDraft((o.state || {}).logDraft),
      resumeDraft: () => { calls.resume++; },
    }, o.overrides || {}),
  }));
  r.resume = calls;
  r.home = first(r.root, 'gv-home');
  r.poster = first(r.root, 'gv-home-poster');
  return r;
};
const isBright = r => clsOf(r.poster).includes('is-bright');
const part = (r, cls) => { const n = first(r.poster, cls); return n ? txt(n).trim() : ''; };
/* the order the blocks are read in: the index of each class among the home's direct children */
const at = (r, cls) => r.home.children.findIndex(c => c.nodeType === 1 && (clsOf(c).includes(cls) || first(c, cls)));

/* ---------- who gets it ---------- */

check('W1 Apex in a narrow pane draws the poster; a wide pane and the other looks keep their Today', () => {
  assert.ok(home({ plans: [training()] }).poster, 'the phone home was not drawn');
  assert.ok(home({ plans: [training()], settings: { skin: undefined } }).poster, 'no saved style means Apex');
  for (const skin of ['lockin', 'calm', 'floor', 'editorial']) {
    const r = home({ plans: [training()], settings: { skin } });
    assert.ok(!r.home, `${skin} drew the Apex phone home`);
    assert.ok(first(r.root, 'gv-hero-today'), `${skin} lost its own hero`);
  }
  const wide = home({ plans: [training()], overrides: { isNarrow: () => false } });
  assert.ok(!wide.home && first(wide.root, 'gv-hero-today'), 'a wide Apex pane changed');
});

/* ---------- the poster ---------- */

check('P1 a training day not done: bright, long date, title without its label, Workout A, one full-width Start', async () => {
  const r = home({ plans: [training()] });
  assert.ok(isBright(r));
  assert.strictEqual(part(r, 'gv-home-date'), dates.fmtLong(today));
  assert.strictEqual(part(r, 'gv-home-title').replace(/\u00a0/g, ' '), 'Hinge, Lunge & Carry');
  assert.strictEqual(part(r, 'gv-home-lead'), 'Workout A');
  assert.match(part(r, 'gv-home-status'), /^2 exercises, about \d+ minutes\.$/);
  assert.strictEqual(buttons(r.poster).length, 1, 'ONE button on the poster');
  assert.strictEqual(buttonText(buttons(r.poster)[0]), 'Start workout');
  await click(buttons(r.poster)[0]);
  assert.strictEqual(r.calls.start[0][1].name, A);
});
check('P2 a training day done: dark, "Workout done", outlined button only, the next workout under it', async () => {
  const r = home({ plans: [training()], workouts: [workout(today, A)] });
  assert.ok(!isBright(r));
  assert.strictEqual(part(r, 'gv-home-title'), 'Workout done');
  assert.strictEqual(part(r, 'gv-home-lead'), 'Hinge, Lunge & Carry');
  assert.strictEqual(part(r, 'gv-home-status'), 'Logged for today. Nice work.');
  assert.ok(!first(r.home, 'gv-home-go'), 'a done day has no filled button');
  assert.strictEqual(buttonText(buttons(r.poster)[0]), 'Log another session');
  const next = first(r.home, 'gv-home-next');
  assert.match(txt(next), new RegExp(`Next up on ${WEEKDAY_LABELS[other(3)]}`));
  await click(findButton(next, /Start it now/));
  assert.strictEqual(r.calls.start[0][1].name, B);
});
check('P3 a rest day: dark, with an accent Start for the next workout and no second copy of it below', async () => {
  const r = home({ plans: [resting()] });
  assert.ok(!isBright(r));
  assert.strictEqual(part(r, 'gv-home-title'), 'Rest day');
  assert.strictEqual(part(r, 'gv-home-status'), `Next up on ${WEEKDAY_LABELS[other(1)]}: ${B}.`);
  const go = first(r.poster, 'gv-home-go');
  assert.strictEqual(buttonText(go), 'Start workout B');
  assert.ok(!first(r.home, 'gv-home-next'));
  await click(go);
  assert.strictEqual(r.calls.start[0][1].name, B);
  assert.ok(findButton(r.home, /Log a freestyle session/), 'freestyle stays reachable');
});
check('P4 a session logged from ANOTHER plan today does not turn the waiting workout dark', () => {
  const run = mkPlan('Trail', [day(wk, 'Easy Run')], { parallel: true });
  const r = home({ plans: [training(), run], workouts: [workout(today, 'Easy Run', 'Trail')] });
  assert.ok(isBright(r), 'the lifting is still waiting');
  const also = first(r.home, 'gv-home-also');
  assert.match(txt(also), /Logged for today/);
  assert.ok(!findButton(also, /Start/), 'a run already logged is not offered again');
});

check('P5 something ELSE logged today (freestyle, another day): named on a dark poster, today\'s own workout still offered with its list', async () => {
  for (const [w, named] of [[workout(today, B), 'Squat, Step & Anti-twist'], [{ name: 'x', fm: { date: today }, rows: [{ exercise: 'Dead Bug', set: 1, reps: 8 }], file: { path: 'Gym/Workouts/x.md' } }, 'Freestyle session']]) {
    const r = home({ plans: [training()], workouts: [w] });
    assert.ok(!isBright(r));
    assert.strictEqual(part(r, 'gv-home-lead'), named, 'never the workout that was not done');
    const own = first(r.home, 'gv-home-next');
    assert.match(txt(own), /On the plan today/);
    assert.match(txt(own), /Hinge, Lunge/);
    assert.ok(first(r.home, 'gv-home-list'), 'its list stays');
    await click(findButton(own, /Start it now/));
    assert.strictEqual(r.calls.start[0][1].name, A);
  }
});
check('P6 a day another plan\'s log already did in full is done, and says with what', () => {
  const { coverText } = require('../src/overlap');
  const run = mkPlan('Other', [day(other(2), 'Mixed')], { parallel: true });
  const log = workout(today, 'Mixed', 'Other');
  log.rows = ITEMS.map(it => ({ exercise: it.exercise, set: 1, reps: 8 }));
  log.fm.also_done = ITEMS.map(it => coverText('Functional Strength', A, it.exercise));
  const r = home({ plans: [training(), run], workouts: [log] });
  assert.ok(!isBright(r));
  assert.strictEqual(part(r, 'gv-home-lead'), 'Hinge, Lunge & Carry');
  assert.strictEqual(part(r, 'gv-home-status'), 'Done today with Other.');
  assert.ok(!first(r.home, 'gv-home-list'));
});

/* ---------- the open session ---------- */

check('S1 an open session takes the poster: bright, its name once, how old it is, Resume', async () => {
  const r = home({ plans: [resting()], state: { logDraft: LUNCH } });
  assert.ok(isBright(r));
  assert.strictEqual(part(r, 'gv-home-title'), 'Lunch Circuit');
  assert.strictEqual(part(r, 'gv-home-lead'), 'Still open from 10 January' + (today.startsWith('2026') ? '' : ' 2026'));
  assert.strictEqual(part(r, 'gv-home-status'), 'Kept on this device. It saves to your vault when you finish.');
  assert.strictEqual(buttonText(buttons(r.poster)[0]), 'Resume');
  await click(buttons(r.poster)[0]);
  assert.strictEqual(r.resume.resume, 1);
  assert.match(txt(first(r.home, 'gv-home-next')), new RegExp(`Today is a rest day. Next up on ${WEEKDAY_LABELS[other(1)]}`));
});
check('S2 the title of an open session never repeats its words', () => {
  const t = d => homeOf().draftTitle(d);
  assert.strictEqual(t({ day: 'Lunch Circuit', plan: 'Lunch Circuit · 30 Minutes' }), 'Lunch Circuit');
  assert.strictEqual(t({ day: 'Lunch Circuit · Lunch Circuit · 30 Minutes', plan: '' }), 'Lunch Circuit');
  assert.strictEqual(t({ day: 'Lunch Circuit · 30 Minutes', plan: 'Lunch Circuit' }), 'Lunch Circuit');
  assert.strictEqual(t({ day: A, plan: 'Functional Strength' }), 'Hinge, Lunge & Carry');
  assert.strictEqual(t({ day: '', plan: 'Functional Strength · Rehab-safe' }), 'Functional Strength · Rehab-safe');
  assert.strictEqual(t({ day: '30 Minutes', plan: '' }), '30 Minutes', 'a name that is only a length is still a name');
  assert.strictEqual(t({}), 'Freestyle session');
});
check('S3 the open session is on the screen once: no pill on the phone home, the pill everywhere it was', () => {
  const pill = controller.showsSessionPill;
  assert.strictEqual(pill('dashboard', true, true), false, 'Today on the phone home');
  assert.strictEqual(pill('dashboard', true, false), true, 'Today in every other look, as before');
  for (const p of ['plans', 'history', 'goals', 'exercises']) assert.strictEqual(pill(p, true, true), true, p);
  assert.strictEqual(pill('plans', false, true), false);
  const r = home({ plans: [resting()], state: { logDraft: LUNCH } });
  assert.strictEqual(txt(r.home).split('Lunch Circuit').length - 1, 1, 'named once');
  assert.strictEqual(buttons(r.home).filter(b => /Resume/.test(buttonText(b))).length, 1);
});
check('S4 a training day with another session open: Resume on the poster, today\'s workout under it with its list', async () => {
  const r = home({ plans: [training()], state: { logDraft: LUNCH } });
  assert.strictEqual(part(r, 'gv-home-title'), 'Lunch Circuit');
  const next = first(r.home, 'gv-home-next');
  assert.match(txt(next), /^Today/);
  assert.match(txt(next).replace(/\u00a0/g, ' '), /Hinge, Lunge & Carry/);
  assert.ok(first(r.home, 'gv-home-list'));
  await click(findButton(next, /Start it now/));
  assert.strictEqual(r.calls.start[0][1].name, A, 'goes through ctx.start, which asks before replacing a draft');
});
check('S5 when the open session IS today\'s workout it is not offered a second time', () => {
  const r = home({ plans: [training()], state: { logDraft: { date: today, day: A, plan: 'Functional Strength', startedAt: 1, entries: [] } } });
  assert.strictEqual(part(r, 'gv-home-lead'), 'Started today');
  const next = first(r.home, 'gv-home-next');
  assert.ok(!/Hinge/.test(txt(next)), 'today\'s workout is offered again');
  assert.match(txt(next), /Next up on/);
});

/* ---------- the order ---------- */

check('S6 an open session of the NEXT workout is on the screen once, and no button offers to start it over', () => {
  for (const o of [{ plans: [resting()] }, { plans: [training()], workouts: [workout(today, A)] }]) {
    const r = home({ ...o, state: { logDraft: { date: today, plan: 'Functional Strength', day: B, startedAt: 1, entries: [] } } });
    assert.ok(findButton(r.poster, /Resume/));
    assert.ok(!first(r.home, 'gv-home-next'));
    const over = buttons(r.home).filter(b => String(b.getAttribute('aria-label') || '').includes(B));
    assert.deepStrictEqual(over.map(buttonText), [], 'a button that would start the open one again');
  }
  const own = home({ plans: [training()], state: { logDraft: { date: today, plan: 'Functional Strength', day: A, startedAt: 1, entries: [] } } });
  assert.match(txt(first(own.home, 'gv-home-next')), /Squat, Step/, 'the next workout is still offered');
});

check('O1 poster, list, also today, other ways in, level, plan, week, the rest', () => {
  const run = mkPlan('Trail', [day(wk, 'Easy Run')], { parallel: true });
  const w = [workout(dates.addDays(today, -7), A)];
  const r = home({ plans: [training(), run], workouts: w });
  const order = ['gv-home-poster', 'gv-home-list', 'gv-home-also', 'gv-home-ways', 'gv-slot-level', 'gv-home-plan', 'gv-week', 'gv-slot-quest', 'gv-week-progress', 'gv-tiles'];
  const idx = order.map(c => at(r, c));
  assert.ok(idx.every(i => i >= 0), JSON.stringify(order.map((c, i) => [c, idx[i]])));
  assert.deepStrictEqual(idx, [...idx].sort((a, b) => a - b), JSON.stringify(order.map((c, i) => [c, idx[i]])));
  assert.ok(!first(r.home, 'gv-hero-badge'), 'the streak is not on the poster');
});
check('O2 with a session open the next workout comes straight after the poster', () => {
  const r = home({ plans: [training()], state: { logDraft: LUNCH } });
  assert.strictEqual(at(r, 'gv-home-poster'), 0);
  assert.strictEqual(at(r, 'gv-home-next'), 1);
  assert.ok(at(r, 'gv-home-list') > 1);
});
check('O3 Also today has its own outlined button', async () => {
  const run = mkPlan('Trail', [day(wk, 'Easy Run')], { parallel: true });
  const r = home({ plans: [training(), run] });
  const also = first(r.home, 'gv-home-also');
  assert.match(txt(also), /^Also today, about \d+ minutes/);
  assert.ok(!first(also, 'gv-home-go'));
  await click(findButton(also, /Start run/));
  assert.strictEqual(r.calls.start[0][1].name, 'Easy Run');
  await click(findButton(also, /Log manually/));
  assert.strictEqual(r.calls.startAlt[0][1].name, 'Easy Run');
});

/* ---------- the folded list ---------- */

check('L1 the list is folded, holds every exercise with its sets and the plan\'s notes, and is remembered', () => {
  const state = {};
  const plan = training(); plan.model.days[0].notes = ['Warm up for five minutes.'];
  const r = home({ plans: [plan], state });
  const d = first(r.home, 'gv-home-list');
  assert.strictEqual(d.tag, 'details');
  assert.strictEqual(d.attrs.open, undefined, 'closed to begin with');
  assert.match(txt(byTag(d, 'summary')[0]), /See the workout/);
  assert.match(txt(d), /Kettlebell Deadlift/);
  assert.match(txt(d), /4 × 8/);
  assert.match(txt(d), /Warm up for five minutes\./);
  d.open = true; for (const fn of d.listeners.toggle) fn();
  assert.strictEqual(r.ctx.state.todayMoreOpen, true);
  const again = home({ plans: [plan], state: { todayMoreOpen: true } });
  assert.strictEqual(first(again.home, 'gv-home-list').attrs.open, '', 'a redraw closed it');
});
check('L2 a rest day written in the plan keeps its list and Log recovery', async () => {
  const plan = main([day(wk, 'Rest & Recovery'), day(other(2), B)]);
  const r = home({ plans: [plan] });
  assert.ok(!isBright(r));
  assert.strictEqual(part(r, 'gv-home-title').replace(/\u00a0/g, ' '), 'Rest & Recovery');
  assert.match(txt(first(r.home, 'gv-home-list')), /Dead Bug/);
  await click(findButton(r.home, /Log recovery/));
  assert.strictEqual(r.calls.startLog[0][1].name, 'Rest & Recovery');
  assert.strictEqual(buttonText(first(r.poster, 'gv-home-go')), 'Start workout B');
});

/* ---------- plans ---------- */

check('N1 no plan at all: No plan yet, Go to Plans, freestyle', async () => {
  const r = home({ plans: [] });
  assert.strictEqual(part(r, 'gv-home-title'), 'No plan yet');
  await click(findButton(r.poster, /Go to Plans/));
  assert.strictEqual(r.calls.nav[0][0], 'plans');
  await click(findButton(r.home, /Log a freestyle session/));
  assert.deepStrictEqual(r.calls.startLog[0], [null, null]);
});
check('N2 every main plan off: one Choose a plan', () => {
  const r = home({ plans: [main([day(other(1), B)], { active: false }), mkPlan('Two', [day(other(1), A)], { active: false })], overrides: { activePlan: () => null, activePlanIsImplicit: () => false } });
  assert.strictEqual(part(r, 'gv-home-title').replace(/\u00a0/g, ' '), 'Nothing planned today');
  assert.strictEqual(buttons(r.home).filter(b => /Choose a plan/.test(buttonText(b))).length, 1);
});
check('N3 an implicit plan says so and can be made active; the plan name is the switch', () => {
  const r = home({ plans: [training()], overrides: { activePlanIsImplicit: () => true } });
  assert.ok(findButton(r.home, /Make it active/));
  const swap = first(r.home, 'gv-home-plan');
  assert.match(txt(swap), /Functional Strength/);
  assert.match(swap.attrs['aria-label'], /Switch plan/);
});

/* ---------- the level and the streak ---------- */

check('V1 rewards off: the streak still has its place; a streak of 0 draws none', () => {
  const r = home({ plans: [training()], workouts: [workout(dates.addDays(today, -7), A), workout(dates.addDays(today, -14), A)] });
  assert.match(txt(first(r.home, 'gv-slot-level')), /2\s*week streak/);
  const none = home({ plans: [training()] });
  assert.ok(!first(none.home, 'gv-home-streak'));
});

/* ---------- the title's size ---------- */

check('T1 the title steps down by what fits, and never by cutting the name', () => {
  const fit = homeOf().titleFit;
  for (const t of ['Rest day', 'Workout done', 'Lunch Circuit', 'Easy Run']) assert.strictEqual(fit(t), 'is-72', t);
  for (const t of ['Hinge, Lunge & Carry', 'Squat, Step & Anti-twist', 'Nothing planned today']) assert.strictEqual(fit(t), 'is-44', t);
  assert.strictEqual(fit('Hinge, Lunge & Carry with an extra long finisher for grip and posture work every single week'), 'is-32');
});

(async () => {
  for (const [name, fn] of checks) {
    try { await fn(); console.log('  ok   ' + name); }
    catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
  }
  if (failed) { console.error(failed + ' home-poster check(s) failed'); process.exit(1); }
  console.log('home-poster: all checks passed');
})();
