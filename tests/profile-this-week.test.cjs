'use strict';
/* PROFILE "THIS WEEK" CARD (refine 2026-12, lane 5b).

   CONTRACT (agreed before the code):
     progress.weekCard({ workouts, goals, today, weekStart })
        -> { start, end, label: '7 to 13 Dec',
             workouts: { value, target|null, toGo, met, over, pct }, minutes: { same }, untimed }
        workouts = sessions of the week (stats.sessionsInWeek's count); minutes = sum of saved duration_min
        (stats.sessionTotals); the targets come ONLY from the user's own `workouts-per-week` / `minutes-per-week` goals
        (the first with a positive whole target); no goal -> target null. Nothing falls back to the plan.
     The card (.gv-pg-week): "This week · 7 to 13 Dec", a "Goals" link top right (opens the Goals page), then two columns.
        With a goal: an SVG ring (.gv-pg-ring) filled to value/target, the figure in its centre, the name, and
        "of 3 · 2 to go" ("of 3 · done", "of 3 · done +1" when passed). With no goal: the plain figure (no ring) and a quiet
        "Set a goal" link to the Goals page. One quiet line says how many of the week's sessions had no time saved. */
const assert = require('node:assert');
const F = require('./profile-fixture');
const { weekCard } = require('../src/progress');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const { wk, goal, text, all, one, click } = F;

const week = () => F.render({ workouts: [wk('2026-12-07', 30), wk('2026-12-08', 26)], goals: [] });
const col = (r, which) => one(one(r.root, 'gv-pg-week'), `gv-pg-col-${which}`);

check('T1 no goal: both columns are plain figures with a quiet "Set a goal" link and no ring', () => {
  const r = week();
  const card = one(r.root, 'gv-pg-week');
  assert.strictEqual(all(card, 'gv-pg-ring').length, 0, 'a ring with no target would say 0%');
  assert.strictEqual(text(one(col(r, 'workouts'), 'gv-pg-num')), '2');
  assert.strictEqual(text(one(col(r, 'minutes'), 'gv-pg-num')), '56');
  assert.strictEqual(text(one(col(r, 'workouts'), 'gv-pg-name')), 'Workouts');
  assert.strictEqual(text(one(col(r, 'minutes'), 'gv-pg-name')), 'Minutes');
  for (const which of ['workouts', 'minutes']) {
    const set = all(col(r, which), 'gv-pg-set');
    assert.strictEqual(set.length, 1, which);
    assert.strictEqual(text(set[0]), 'Set a goal');
    click(set[0]);
  }
  assert.deepStrictEqual(r.calls.nav.map(a => a[0]), ['goals', 'goals']);
});
check('T2 a workouts goal of 3 with 2 done: a ring, "of 3 · 1 to go"; minutes still plain with its own link', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 30), wk('2026-12-08', 26)], goals: [goal('workouts-per-week', 3)] });
  const c = col(r, 'workouts');
  assert.strictEqual(all(c, 'gv-pg-ring').length, 1);
  assert.strictEqual(text(one(c, 'gv-pg-num')), '2');
  assert.strictEqual(text(one(c, 'gv-pg-sub')), 'of 3 · 1 to go');
  assert.strictEqual(all(c, 'gv-pg-set').length, 0, 'the goal exists: no "Set a goal" here');
  assert.strictEqual(all(col(r, 'minutes'), 'gv-pg-ring').length, 0);
  assert.strictEqual(all(col(r, 'minutes'), 'gv-pg-set').length, 1);
});
check('T3 a minutes goal of 90 with 56 saved: a ring, "of 90 · 34 to go"; workouts plain with its link', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 30), wk('2026-12-08', 26)], goals: [goal('minutes-per-week', 90)] });
  const c = col(r, 'minutes');
  assert.strictEqual(text(one(c, 'gv-pg-num')), '56');
  assert.strictEqual(text(one(c, 'gv-pg-sub')), 'of 90 · 34 to go');
  assert.strictEqual(all(c, 'gv-pg-ring').length, 1);
  assert.strictEqual(all(col(r, 'workouts'), 'gv-pg-ring').length, 0);
  assert.strictEqual(all(col(r, 'workouts'), 'gv-pg-set').length, 1);
});
check('T4 both goals: two rings, no "Set a goal" anywhere', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 30)], goals: [goal('workouts-per-week', 3), goal('minutes-per-week', 90)] });
  const card = one(r.root, 'gv-pg-week');
  assert.strictEqual(all(card, 'gv-pg-ring').length, 2);
  assert.strictEqual(all(card, 'gv-pg-set').length, 0);
});
check('T5 the ring is filled to value/target (56 of 90 = 62%), capped at a full circle, and is plain SVG with no animation', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 30), wk('2026-12-08', 26)], goals: [goal('minutes-per-week', 90), goal('workouts-per-week', 1)] });
  const arc = (c) => { const f = one(c, 'gv-pg-ring-fill'); const circ = 2 * Math.PI * Number(f.attrs.r); return Number(f.attrs['stroke-dasharray'].split(' ')[0]) / circ; };
  assert.ok(Math.abs(arc(col(r, 'minutes')) - 56 / 90) < 0.005, String(arc(col(r, 'minutes'))));
  assert.ok(Math.abs(arc(col(r, 'workouts')) - 1) < 0.005, 'two sessions against a goal of one is a full ring, not more');
  const ring = one(col(r, 'minutes'), 'gv-pg-ring');
  assert.strictEqual(ring.tag, 'svg');
  assert.ok(/56 of 90 minutes/.test(ring.attrs['aria-label']), ring.attrs['aria-label']);
  const kinds = new Set(); F.walk(ring, n => kinds.add(n.tag));
  assert.ok(![...kinds].some(t => /^animate/.test(t)), 'no SMIL animation');
});
check('T6 met and passed read "done" and "done +1", never "4 of 3"', () => {
  const ws = [wk('2026-12-07', 10), wk('2026-12-08', 10), wk('2026-12-09', 10), wk('2026-12-10', 10)];
  const r = F.render({ workouts: ws.slice(0, 3), goals: [goal('workouts-per-week', 3)] });
  assert.strictEqual(text(one(col(r, 'workouts'), 'gv-pg-sub')), 'of 3 · done');
  const over = F.render({ workouts: ws, goals: [goal('workouts-per-week', 3)] });
  assert.strictEqual(text(one(col(over, 'workouts'), 'gv-pg-sub')), 'of 3 · done +1');
  assert.strictEqual(text(one(col(over, 'workouts'), 'gv-pg-num')), '4', 'the centre keeps the real count');
});
check('T7 sessions with no saved time add nothing to minutes and are named in one quiet line (singular and plural)', () => {
  const one1 = F.render({ workouts: [wk('2026-12-07', 30), wk('2026-12-08')], goals: [] });
  assert.strictEqual(text(one(one(one1.root, 'gv-pg-week'), 'gv-pg-note')), '1 session had no time saved');
  assert.strictEqual(text(one(col(one1, 'minutes'), 'gv-pg-num')), '30');
  assert.strictEqual(text(one(col(one1, 'workouts'), 'gv-pg-num')), '2', 'a session with no time still counts as a workout');
  const two = F.render({ workouts: [wk('2026-12-07'), wk('2026-12-08', 0), wk('2026-12-09', 20)], goals: [] });
  assert.strictEqual(text(one(one(two.root, 'gv-pg-week'), 'gv-pg-note')), '2 sessions had no time saved');
  const none = F.render({ workouts: [wk('2026-12-07', 30)], goals: [] });
  assert.strictEqual(all(one(none.root, 'gv-pg-week'), 'gv-pg-note').length, 0, 'every session timed: no line');
  const empty = F.render({ workouts: [], goals: [] });
  assert.strictEqual(all(one(empty.root, 'gv-pg-week'), 'gv-pg-note').length, 0, 'an empty week has no untimed sessions');
});
check('T8 only THIS week: last week, next week, a weekly-challenge go and an undated note do not count', () => {
  const ws = [wk('2026-12-06', 99), wk('2026-12-14', 99), wk('2026-12-08', 11, [], { kind: 'challenge' }), wk('2026-12-07', 30)];
  ws.push({ name: 'undated', file: { path: 'x.md' }, fm: { duration_min: 70 }, rows: [] });
  const r = F.render({ workouts: ws, goals: [] });
  assert.strictEqual(text(one(col(r, 'workouts'), 'gv-pg-num')), '1');
  assert.strictEqual(text(one(col(r, 'minutes'), 'gv-pg-num')), '30');
});
check('T9 the header names the week and has a Goals link that opens the Goals page', () => {
  const r = week();
  const card = one(r.root, 'gv-pg-week');
  assert.strictEqual(text(one(card, 'gv-pg-label')), 'This week · 7 to 13 Dec');
  const link = one(card, 'gv-pg-goals');
  assert.strictEqual(link.tag, 'button');
  assert.strictEqual(text(link), 'Goals');
  click(link);
  assert.deepStrictEqual(r.calls.nav, [['goals']]);
});
check('T10 the week starts where Settings says: a Saturday start reads "5 to 11 Dec" and moves the sessions with it', () => {
  const r = F.render({ settings: { weekStart: 'sat' }, workouts: [wk('2026-12-05', 20), wk('2026-12-12', 99)], goals: [] });
  assert.strictEqual(text(one(one(r.root, 'gv-pg-week'), 'gv-pg-label')), 'This week · 5 to 11 Dec');
  assert.strictEqual(text(one(col(r, 'minutes'), 'gv-pg-num')), '20');
});
check('T11 no health data is invented: the card has two columns and no steps / distance / heart slot', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 30)], goals: [goal('workouts-per-week', 3), goal('minutes-per-week', 90)] });
  const card = one(r.root, 'gv-pg-week');
  assert.strictEqual(all(card, 'gv-pg-col').length, 2);
  assert.ok(!/steps|distance|calories|heart/i.test(text(card)), text(card));
});
check('T12 progress.weekCard: targets come only from the two goals, never from the plan; a zero or junk target is no goal', () => {
  const o = { workouts: [], today: '2026-12-08', weekStart: 'mon' };
  assert.strictEqual(weekCard(Object.assign({ goals: [] }, o)).workouts.target, null);
  assert.strictEqual(weekCard(Object.assign({ goals: [goal('workouts-per-week', 0), goal('minutes-per-week', 'x')] }, o)).workouts.target, null);
  assert.strictEqual(weekCard(Object.assign({ goals: [goal('workouts-per-week', 0), goal('minutes-per-week', 'x')] }, o)).minutes.target, null);
  const c = weekCard(Object.assign({ goals: [goal('workouts-per-week', 4), goal('workouts-per-week', 9), goal('body-weight', 80)] }, o));
  assert.strictEqual(c.workouts.target, 4, 'the first goal with a target, as weekProgress picks');
  assert.strictEqual(c.workouts.toGo, 4);
  assert.strictEqual(c.label, '7 to 13 Dec');
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('profile-this-week OK');
