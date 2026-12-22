'use strict';
/* EXERCISE SWAPS, part 3: the swap on the session's draft, the copy kept on the device, and
   what the note says (swap.js, draft-store.js, overlap.js, rewards.js). Made-up plans. */
const assert = require('node:assert');
const S = require('../src/swap');
const D = require('../src/draft-store');
const O = require('../src/overlap');
const R = require('../src/rewards');
const F = require('./overlap-fixtures');
const { todayISO, startOfWeek } = require('../src/dates');

let failed = 0, n = 0;
const check = (name, fn) => { n++; try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); } };

const UNIT = { 'Goblet Squat': 'kg', 'Wall Sit': 'seconds', Plank: 'seconds' };
const set = o => ({ reps: '', weight_kg: '', seconds: '', done: false, touched: false, ...o });
/* page-log.makeEntry in small: the real one is used in swap-session.test. */
const make = (exercise, sets, target) => {
  const duration = UNIT[exercise] === 'seconds' || /\ds$/.test(target);
  return { exercise, target, duration, weighted: UNIT[exercise] === 'kg' || /@/.test(target), distance: false, sets: Array.from({ length: sets }, () => set({ reps: duration ? '' : target.replace(/\D.*$/, '') })) };
};
const draft = (sets, target, o) => ({ date: todayISO(), plan: 'Example Plan', day: 'Lower A', startedAt: 1, entries: [{ ...make('Goblet Squat', 1, target || '10 @ 20kg'), sets }, make('Plank', 2, '30s')], ...o });
const done = () => set({ reps: '10', weight_kg: '20', done: true });
const swap = (d, name, o) => S.applySwap(d, 0, { name, because: 'other', make, ...o });
const shape = d => d.entries.map(e => [e.exercise, e.sets.length, e.target]);

check('sets already done stay under the original; the rest go to the new exercise, right after it', () => {
  const d = draft([done(), set(), set()]);
  assert.strictEqual(swap(d, 'Bodyweight Squat'), 1);
  assert.deepStrictEqual(shape(d), [['Goblet Squat', 1, '10 @ 20kg'], ['Bodyweight Squat', 2, '10'], ['Plank', 2, '30s']]);
});
check('a swap before any set leaves nothing of the original', () => {
  const d = draft([set(), set()]);
  assert.strictEqual(swap(d, 'Bodyweight Squat'), 0); assert.deepStrictEqual(shape(d).map(x => x[0]), ['Bodyweight Squat', 'Plank']);
});
check('the old weight never comes along, not from the box and not from the target', () => {
  const d = draft([done(), set({ weight_kg: '20', reps: '10' })], '3 sets of 10 @ 20 kg slow');
  swap(d, 'Bodyweight Squat');
  const { target, sets } = d.entries[1];
  assert.ok(!/20|kg|@/.test(target), target); assert.deepStrictEqual(sets.map(s => s.weight_kg), ['']); assert.strictEqual(d.entries[1].weighted, false);
});
check('counted another way, the target is left blank', () => {
  const d = draft([set()]); swap(d, 'Wall Sit'); assert.strictEqual(d.entries[0].target, ''); assert.ok(d.entries[0].duration);
  const h = { ...draft([]), entries: [make('Plank', 2, '30s')] }; swap(h, 'Bodyweight Squat'); assert.strictEqual(h.entries[0].target, ''); assert.ok(!h.entries[0].duration);
});
check('no swap in a circuit on the clock, in a saved workout, or with no set left', () => {
  for (const [d, why] of [[draft([set()], '', { timed: {} }), 'timed'], [draft([set()], '', { editing: 'a.md' }), 'editing'], [draft([done()]), 'done']]) {
    const was = JSON.stringify(d); assert.strictEqual(swap(d, 'Bodyweight Squat'), -1, why); assert.strictEqual(JSON.stringify(d), was, why);
  }
});
check('undo gives the sets back, as long as no set of the new one is done', () => {
  for (const sets of [[done(), set({ reps: '10' })], [set(), set({ skipped: true })]]) {
    const d = draft(sets), was = JSON.stringify(d.entries); const at = swap(d, 'Bodyweight Squat');
    assert.ok(S.canUndo(d.entries[at])); assert.strictEqual(S.undoSwap(d, at), 0); assert.strictEqual(JSON.stringify(d.entries), was);
  }
  const d = draft([set()]); swap(d, 'Bodyweight Squat'); d.entries[0].sets[0].done = true;
  assert.ok(!S.canUndo(d.entries[0])); assert.strictEqual(S.undoSwap(d, 0), -1);
});
check('undo also takes back what the swap said about another plan', () => {
  const d = draft([set()], '', { overlap: [{ exercise: 'Plank', lines: [F.LINE] }] }); swap(d, 'Dead Bug');
  d.overlap.push({ exercise: 'Dead Bug', lines: ['Example Add-on > Core > Dead Bug'] }); d.both = ['Example Add-on > Core > Dead Bug', 'Example Add-on > Core > Side Plank'];
  S.undoSwap(d, 0); assert.deepStrictEqual(d.overlap, [{ exercise: 'Plank', lines: [F.LINE] }]); assert.deepStrictEqual(d.both, ['Example Add-on > Core > Side Plank']);
});
check('swapped twice, it still stands in for the plan\'s own exercise, and undo goes back to that', () => {
  const d = draft([set(), set()]), was = JSON.stringify(d.entries); swap(d, 'Bodyweight Squat', { because: 'pain' }); swap(d, 'Wall Sit');
  assert.deepStrictEqual([d.entries[0].swap.for, d.entries[0].swap.because], ['Goblet Squat', 'pain']);
  S.undoSwap(d, 0); assert.strictEqual(JSON.stringify(d.entries), was);
});
check('the swap survives the app being closed, also before any set is done, and can still be undone', () => {
  const d = draft([set(), set()]); const was = JSON.stringify(d.entries[0]); swap(d, 'Bodyweight Squat', { because: 'pain' });
  const back = D.restoreDraft(JSON.parse(JSON.stringify(D.snapshotDraft(d, 5) || null)), 5);
  assert.ok(back, 'nothing was kept'); assert.deepStrictEqual(shape(back), shape(d));
  assert.deepStrictEqual([back.entries[0].swap.for, back.entries[0].swap.because], ['Goblet Squat', 'pain']);
  S.undoSwap(back, 0); assert.deepStrictEqual(back.entries[0], JSON.parse(was));
});
check('a damaged swap on the device is dropped, never guessed at', () => {
  const d = draft([done()]);
  for (const bad of ['x', {}, { for: 3 }, []]) { d.entries[0].swap = bad; assert.ok(!('swap' in D.snapshotDraft(d, 5).draft.entries[0])); }
  d.entries[0].swap = { for: 'Goblet Squat', was: 'x', because: 7, more: 1 };
  assert.deepStrictEqual(D.snapshotDraft(d, 5).draft.entries[0].swap, { for: 'Goblet Squat', because: 'other' });
});
check('the note names each swap once, and only when there was one', () => {
  const d = draft([done(), set()]); assert.deepStrictEqual(S.noteList(d), {}); swap(d, 'Bodyweight Squat');
  assert.deepStrictEqual(S.noteList(d), { swapped: ['Goblet Squat > Bodyweight Squat'] });
});

/* ---- the weekly quest ---- */
const week = startOfWeek(todayISO(), 'mon');
const quest = (plans, workouts) => R.questFor({ daysOn: wk => plans.flatMap(p => p.model.days.filter(d => d.weekday === wk).map(day => ({ plan: p, day }))), exercises: [], workouts, today: todayISO(), weekStart: 'mon' });
const swapped = (w, ...lines) => { w.fm.swapped = lines; return w; };
check('weekly quest: a swapped set counts for the plan exercise it replaced', () => {
  assert.ok(week);
  const plan = F.MAIN('- Goblet Squat | 3 x 10');
  const rows = F.rows('Goblet Squat', 1, { reps: '10' }).concat(F.rows('Bodyweight Squat', 2, { reps: '10' }));
  assert.strictEqual(quest([plan], [F.note(todayISO(), 'Example Plan', 'Lower A', rows)]).done, 10, 'without the line it is some other exercise');
  assert.strictEqual(quest([plan], [swapped(F.note(todayISO(), 'Example Plan', 'Lower A', rows), 'Goblet Squat > Bodyweight Squat')]).done, 30);
});
check('weekly quest in reps: a hold in place of reps counts the reps it replaced', () => {
  const q = quest([F.MAIN('- Goblet Squat | 3 x 10')], [swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Wall Sit', 2, { seconds: '45' })), 'Goblet Squat > Wall Sit')]);
  assert.deepStrictEqual([q.kind, q.done], ['reps', 20]);
});
check('weekly quest: a swapped-in exercise done once for two plans is asked for once', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Dead Bug | 2 x 30s')];
  const w = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3, { reps: '8' }), ['Example Add-on > Core > Dead Bug']), 'Plank > Dead Bug');
  const q = quest(plans, [w]); assert.deepStrictEqual([q.done, q.target], [3, 3]);
});

/* ---- two plans ---- */
const overlaps = (workouts, o) => O.findOverlaps({ plan: F.ADDON(), day: F.ADDON().model.days[0], entries: [{ plan: F.MAIN(), day: F.MAIN().model.days[0] }], workouts, today: todayISO(), unitOf: () => 'seconds', held: () => '', ...o });
check('swapped partway: one saved set of the shared exercise counts it for both plans; its name in the draft stays', () => {
  const d = { ...draft([]), entries: [{ ...make('Plank', 3, '30s') }], overlap: [{ exercise: 'Plank', lines: [F.LINE] }] };
  d.entries[0].sets[0] = set({ seconds: '30', done: true }); S.applySwap(d, 0, { name: 'Dead Bug', because: 'pain', make });
  assert.deepStrictEqual(d.overlap, [{ exercise: 'Plank', lines: [F.LINE] }]);
  assert.deepStrictEqual(O.alsoDone(d, F.rows('Plank', 1).concat(F.rows('Dead Bug', 2))), [F.LINE]);
  assert.deepStrictEqual(O.alsoDone(d, F.rows('Dead Bug', 3)), [], 'swapped before any set: not done for the other plan');
});
check('swapped before any set: the second plan is asked again, and does it unless told otherwise', () => {
  const w = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3)), 'Plank > Dead Bug');
  const x = overlaps([w]).find(y => y.name === 'Plank');
  assert.ok(x && x.swapped, 'Plank is asked about'); assert.deepStrictEqual(O.defaultChoice(x), { once: false, pick: null });
  const day = F.ADDON().model.days[0];
  assert.deepStrictEqual(O.dayFor(day, [x], {}).items.map(i => i.exercise), ['Plank', 'Dead Bug']);
  assert.deepStrictEqual(O.dayFor(day, [x], { [x.key]: { once: true, pick: null } }).items.map(i => i.exercise), ['Dead Bug']);
  assert.deepStrictEqual([O.linesToCount([x], { [x.key]: { once: true, pick: null } }), O.draftOverlap([x], {}), O.draftBoth([x], {})], [[], [], []], 'and it is never marked done');
});
check('swapped because of a stop: the second plan leaves it out unless told otherwise', () => {
  const w = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3)), 'Plank > Dead Bug');
  const x = overlaps([w], { held: () => 'pain 7', stop: () => true }).find(y => y.name === 'Plank');
  assert.deepStrictEqual(O.defaultChoice(x), { once: true, pick: null });
});
check('not asked again once the second plan has its own log, or when some of it was done', () => {
  const w = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3)), 'Plank > Dead Bug');
  assert.ok(!overlaps([w, F.note(todayISO(), 'Example Add-on', 'Core', F.rows('Dead Bug', 2))]).some(y => y.swapped));
  const part = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Plank', 1).concat(F.rows('Dead Bug', 2))), 'Plank > Dead Bug');
  const x = overlaps([part]).find(y => y.name === 'Plank'); assert.ok(x && !x.swapped && !x.pending);
});
check('swapped again for something else: what was chosen about other plans for the first one goes', () => {
  const d = draft([set(), set()], undefined, { overlap: [{ exercise: 'Plank', lines: [F.LINE] }] }); swap(d, 'Bodyweight Squat');
  d.overlap.push({ exercise: 'Bodyweight Squat', lines: ['Example Add-on > Core > Bodyweight Squat'] }); d.both = ['Example Add-on > Core > Bodyweight Squat'];
  swap(d, 'Wall Sit'); assert.deepStrictEqual([d.overlap, d.both], [[{ exercise: 'Plank', lines: [F.LINE] }], []]);
});
check('but it stays when a set of the first one was done', () => {
  const d = draft([set(), set()]); swap(d, 'Bodyweight Squat'); d.overlap = [{ exercise: 'Bodyweight Squat', lines: ['Example Add-on > Core > Bodyweight Squat'] }];
  d.entries[0].sets[0].done = true; d.entries[0].sets[0].reps = '10'; swap(d, 'Wall Sit'); assert.strictEqual(d.overlap.length, 1);
});
check('"Do both", then swapped before any set: the second plan is still asked again', () => {
  const w = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3)), 'Plank > Dead Bug'); w.fm.do_both = [F.LINE];
  assert.ok(overlaps([w]).some(y => y.name === 'Plank' && y.swapped));
  const part = swapped(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Plank', 1).concat(F.rows('Dead Bug', 2))), 'Plank > Dead Bug'); part.fm.do_both = [F.LINE];
  assert.ok(!overlaps([part]).some(y => y.name === 'Plank'), 'some of it was done: both was the answer');
});
console.log(failed ? `swap-draft: ${failed} of ${n} FAILED` : `swap-draft OK (${n} cases)`);
if (failed) process.exitCode = 1;
