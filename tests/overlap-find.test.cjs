'use strict';
/* THE SAME EXERCISE IN TWO PLANS, part 1: when it is said, and what "Do it once" asks for.
   src/overlap.js over the real day rule (controller.resolveDaysOn). Made-up plans. */
const assert = require('node:assert');
const V = require('./gym-fake-vault.js');
const F = require('./overlap-fixtures');
const O = require('../src/overlap');
const { resolveDaysOn, parallelPlansOf } = V.loadSrc('controller.js');
const { todayISO, addDays } = require('../src/dates');
const t = V.makeRunner();

const T = todayISO();
const UNITS = { plank: 'seconds', 'easy run': 'km', 'goblet squat': 'kg' };
const unitOf = n => UNITS[n.trim().toLowerCase()] || 'reps';
/* Start `plan`'s first day, with these plans in the vault. */
const find = (plans, plan, o) => O.findOverlaps({
  plan, day: plan.model.days[0], today: T, workouts: [], unitOf, held: () => '',
  entries: resolveDaysOn(F.wkToday(), plans.find(p => p.fm.active === 'true'), parallelPlansOf(plans)), ...o,
});
const merged = (a, b, o) => {
  const main = F.MAIN(a), add = F.ADDON(b);
  const [x] = find([main, add], main, o);
  assert.ok(x, 'no overlap found');
  return x;
};
const once = (a, b, o) => { const x = merged(a, b, o); return [x.sets, x.target]; };

t.check('an exercise in the main plan and an add-on today is found, from either side', () => {
  const main = F.MAIN(), add = F.ADDON();
  const a = find([main, add], main), b = find([main, add], add);
  assert.deepStrictEqual(a.map(x => [x.name, x.pending, x.mine, x.others.map(y => [y.plan, y.day, y.dose, y.line])]),
    [['Plank', true, '3 × 40s', [['Example Add-on', 'Core', '2 × 30s', F.LINE]]]]);
  assert.deepStrictEqual(b.map(x => [x.name, x.others[0].line]), [['Plank', 'Example Plan > Lower A > Plank']]);
});
t.check('case and spaces do not hide the same exercise', () => {
  assert.deepStrictEqual(once('- Plank | 3 x 40s', '-  PLANK | 2 x 30s'), [3, '30s']);
});
t.check('different exercise with the same muscles does not warn', () => {
  const main = F.MAIN('- Goblet Squat | 3 x 10'), add = F.ADDON('- Split Squat | 2 x 10\n- Side Plank | 2 x 30s');
  assert.deepStrictEqual(find([main, add], main), []);
  assert.strictEqual(find([main, F.ADDON('- Goblet Squat | 2 x 10')], main).length, 1, 'the same one does');
});
t.check('paused add-on does not warn, when it is the other plan or the one started', () => {
  const main = F.MAIN(), add = F.ADDON();
  assert.strictEqual(find([main, add], main).length, 1, 'it does while it is on');
  add.fm.paused = 'true';
  assert.deepStrictEqual(find([main, add], main), []);
  assert.deepStrictEqual(find([main, add], add), []);
  assert.deepStrictEqual(find([main, add], main, { workouts: [F.note(T, 'Example Add-on', 'Core', F.rows('Plank', 2, { seconds: '30' }))], plans: [main, add] }), []);
});
t.check('add-on "any day" section warns when started', () => {
  const main = F.MAIN(), add = F.ADDON(null, 'any');
  assert.deepStrictEqual(find([main, add], main), [], 'not on its own: nobody said it is for today');
  assert.deepStrictEqual(find([main, add], add).map(x => x.others[0].line), ['Example Plan > Lower A > Plank']);
});
t.check('two add-ons with no main plan warn too', () => {
  const a = F.ADDON(), b = F.ADDON('- Plank | 4 x 20s', null, 'Second Add-on');
  assert.deepStrictEqual(find([a, b], a).map(x => [x.sets, x.target]), [[4, '20s']]);
});
t.check('starting the second plan after the first is logged offers to count it', () => {
  const main = F.MAIN(), add = F.ADDON();
  const w = F.note(T, 'Example Plan', 'Lower A', F.rows('Plank', 3, { seconds: '40' }));
  const [x] = find([main, add], add, { workouts: [w] });
  assert.deepStrictEqual([x.pending, x.note, x.doneSets, x.counted, x.line, x.others[0].plan], [false, w, 3, false, F.LINE, 'Example Plan']);
  w.fm.also_done = [F.LINE];
  assert.strictEqual(find([main, add], add, { workouts: [w] })[0].counted, true);
});
t.check('a second go at the same plan is not told its exercises are done', () => {
  const main = F.MAIN(), add = F.ADDON();
  assert.strictEqual(find([main, add], add).length, 1, 'the first go is told');
  const workouts = [F.note(T, 'Example Plan', 'Lower A', F.rows('Plank', 3, { seconds: '40' }), [F.LINE]), F.note(T, 'Example Add-on', 'Core', F.rows('Dead Bug', 2, { reps: '8' }))];
  assert.deepStrictEqual(find([main, add], add, { workouts }), []);
  assert.deepStrictEqual(find([main, add], main, { workouts }), []);
});
t.check('a session logged on another day, or with no set of it, is not "already done"', () => {
  const main = F.MAIN(), add = F.ADDON();
  const yesterday = F.note(addDays(T, -1), 'Example Plan', 'Lower A', F.rows('Plank', 3, { seconds: '40' }));
  assert.strictEqual(find([main, add], add, { workouts: [yesterday] })[0].pending, true);
  const other = F.note(T, 'Example Plan', 'Lower A', F.rows('Goblet Squat', 3, { reps: '10' }));
  assert.deepStrictEqual(find([main, add], add, { workouts: [other] }), [], 'that plan is finished for today and left Plank out');
});
t.check('freestyle and past-date logs do not warn', () => {
  const main = F.MAIN(), add = F.ADDON();
  assert.strictEqual(find([main, add], main).length, 1);
  assert.deepStrictEqual(find([main, add], main, { plan: null }), []);
  assert.deepStrictEqual(find([main, add], main, { day: null }), []);
  assert.deepStrictEqual(find([main, add], main, { date: addDays(T, -1) }), []);
  assert.strictEqual(find([main, add], main, { date: T }).length, 1, 'today by name is today');
});
t.check('a written rest day does not warn, on either side', () => {
  const rest = F.plan('Example Plan', `## Rest day (${F.wkToday()})\n\n- Plank | 1 x 30s\n`, { active: 'true' });
  const add = F.ADDON(), work = F.MAIN('- Plank | 1 x 30s');
  assert.strictEqual(find([work, add], add).length, 1, 'the same line on a training day does');
  assert.deepStrictEqual(find([rest, add], add), []);
  assert.deepStrictEqual(find([rest, add], rest), []);
});

/* ---- the one target ---- */
t.check('default uses more sets and the easier like-for-like value', () => {
  assert.deepStrictEqual(once('- Plank | 3 x 40s', '- Plank | 2 x 30s'), [3, '30s']);
  assert.deepStrictEqual(once('- Push-ups | 3 x 12', '- Push-ups | 4 x 8'), [4, '8']);
  assert.deepStrictEqual(once('- Push-ups | 3 x 8-12', '- Push-ups | 3 x 10-15'), [3, '8-12']);
  assert.deepStrictEqual(once('- Plank | 2 x 1 min', '- Plank | 2 x 45s'), [2, '45s']);
  assert.deepStrictEqual(once('- Plank | 2 x 45', '- Plank | 2 x 1 min'), [2, '45'], 'a bare number of an exercise timed in seconds');
  assert.deepStrictEqual(once('- Easy Run | 5 km', '- Easy Run | 3 km'), [null, '3 km'], 'no set count is invented for a run');
  assert.deepStrictEqual(once('- Push-ups | 10', '- Push-ups | 5 x 10'), [5, '10'], 'no count means the usual three');
  assert.deepStrictEqual(once('- Lunge | 3 x 10 each side', '- Lunge | 3 x 8 each side'), [3, '8 each side']);
});
t.check('the easier weight and the easier reps are each taken', () => {
  assert.deepStrictEqual(once('- Goblet Squat | 3 x 8 @ 24kg', '- Goblet Squat | 3 x 10 @ 20kg'), [3, '8 @ 20kg']);
});
t.check('kg and lb targets compare correctly', () => {
  assert.deepStrictEqual(once('- Goblet Squat | 3 x 10 @ 20kg', '- Goblet Squat | 3 x 10 @ 35lb'), [3, '10 @ 35lb'], '35 lb is under 16 kg');
  assert.deepStrictEqual(once('- Goblet Squat | 3 x 10 @ 20 kg', '- Goblet Squat | 3 x 10 @ 45 lbs'), [3, '10 @ 20 kg'], '45 lb is a little over 20 kg');
});
t.check('targets that cannot be compared show both, mine first and chosen', () => {
  const cant = (a, b) => { const x = merged(a, b); return [x.sets, x.target, x.options]; };
  assert.deepStrictEqual(cant('- Push-ups | 3 x as many as you can', '- Push-ups | 4 x 12'), [4, null, ['as many as you can', '12']]);
  assert.deepStrictEqual(cant('- Push-ups | 3 x 30s', '- Push-ups | 3 x 12')[2], ['30s', '12'], 'time and reps');
  assert.deepStrictEqual(cant('- Push-ups | 3 x 65% max', '- Push-ups | 3 x 12')[2], ['65% max', '12']);
  assert.deepStrictEqual(cant('- Lunge | 3 x 10 each side', '- Lunge | 3 x 12')[2], ['10 each side', '12']);
  assert.deepStrictEqual(cant('- Goblet Squat | 3 x 10 @ 20kg', '- Goblet Squat | 3 x 8')[2], ['10 @ 20kg', '8'], 'one with a weight, one without');
  assert.deepStrictEqual(O.defaultChoice(merged('- Push-ups | 3 x submax', '- Push-ups | 4 x 12')), { once: true, pick: 0 });
  assert.deepStrictEqual(once('- Push-ups | 3 x submax', '- Push-ups | 4 x Submax'), [4, 'submax'], 'the same words are the same target');
});
/* Health Bot's answer of 22 Dec 2026: one plan's lines, kept whole. Before that, the easiest
   target was used for every set, warm-up or not. */
const WARM = '- Goblet Squat | 1 x 5 @ 12kg\n- Goblet Squat | 3 x 8 @ 24kg';
const linesOf = (day, list, c) => O.dayFor(day, list, c).items.map(i => [i.exercise, i.sets, i.target]);
t.check('a plan with a warm-up line and heavier sets: both plans\' lines are shown, mine first and chosen', () => {
  const x = merged(WARM, '- Goblet Squat | 3 x 10 @ 20kg');
  assert.deepStrictEqual([x.target, x.options], [null, ['1 × 5 @ 12kg + 3 × 8 @ 24kg', '3 × 10 @ 20kg']]);
  assert.deepStrictEqual(x.blocks.map(b => [b.plan, b.lines]), [['Example Plan', ['1 × 5 @ 12kg', '3 × 8 @ 24kg']], ['Example Add-on', ['3 × 10 @ 20kg']]]);
  assert.deepStrictEqual(O.defaultChoice(x), { once: true, pick: 0 });
  assert.strictEqual(x.why, 'The sets are not all alike, so you pick one plan’s lines.');
  assert.strictEqual(merged('- Goblet Squat | 3 x 10 @ 20kg', WARM).blocks.length, 2, 'and when it is the other plan that has them');
});
t.check('one plan\'s lines are used as written: in order, never merged, wherever they stand', () => {
  const main = F.MAIN('- Goblet Squat | 1 x 5 @ 12kg\n- Plank | 3 x 40s\n- Goblet Squat | 3 x 8 @ 24kg'), add = F.ADDON('- Goblet Squat | 1 x 6 @ 10kg\n- Goblet Squat | 2 x 10 @ 20kg');
  const day = main.model.days[0], list = find([main, add], main), pick = i => ({ [list[0].key]: { once: true, pick: i } });
  assert.deepStrictEqual(linesOf(day, list, pick(0)), [['Goblet Squat', 1, '5 @ 12kg'], ['Plank', 3, '40s'], ['Goblet Squat', 3, '8 @ 24kg']]);
  assert.deepStrictEqual(linesOf(day, list, pick(1)), [['Goblet Squat', 1, '6 @ 10kg'], ['Goblet Squat', 2, '10 @ 20kg'], ['Plank', 3, '40s']]);
  assert.strictEqual(O.draftOverlap(list, pick(1)).length, 1, 'and it counts for both');
});
t.check('two lines with the same target are still one block', () => {
  assert.deepStrictEqual(once('- Plank | 2 x 40s\n- Goblet Squat | 3 x 10\n- Plank | 1 x 40s', '- Plank | 2 x 30s'), [3, '30s']);
});
t.check('on hold, one plan\'s lines are suggested only when they are clearly easier', () => {
  const held = () => 'pain 4', at = (a, b) => { const x = merged(a, b, { held }); return [x.suggested, O.defaultChoice(x).pick, x.why]; };
  const easier = 'Goblet Squat is on hold after pain 4, so the easier plan’s lines are suggested.';
  const neither = 'Goblet Squat is on hold after pain 4. Neither plan is clearly easier, so none is picked for you.';
  assert.deepStrictEqual(at(WARM, '- Goblet Squat | 1 x 5 @ 10kg\n- Goblet Squat | 2 x 8 @ 20kg'), [1, 1, easier]);
  assert.deepStrictEqual(at('- Goblet Squat | 2 x 5 @ 12kg', WARM), [0, 0, easier], 'fewer sets, each no harder');
  assert.deepStrictEqual(at(WARM, '- Goblet Squat | 3 x 10 @ 20kg'), [null, null, neither], 'lighter, but more reps');
  assert.deepStrictEqual(at(WARM, '- Goblet Squat | 5 x 5 @ 12kg'), [null, null, neither], 'lighter, but more sets');
  assert.deepStrictEqual(at(WARM, '- Goblet Squat | 1 x submax'), [null, null, neither], 'words nobody can weigh');
  assert.deepStrictEqual(at(WARM, '- Goblet Squat | 1 x 5'), [null, null, neither], 'no weight written is not a light one');
  assert.strictEqual(merged(WARM, '- Goblet Squat | 1 x 5 @ 10kg').suggested, null, 'not on hold: nothing to suggest');
  assert.strictEqual(O.isReady([merged(WARM, '- Goblet Squat | 3 x 10 @ 20kg', { held })], {}), false, 'and the session waits for the pick');
});
t.check('the same lines in both plans are kept as they are written', () => {
  const lines = '- Goblet Squat | 1 x 5 @ 12kg\n- Goblet Squat | 3 x 8 @ 24kg';
  const main = F.MAIN(lines), add = F.ADDON(lines), list = find([main, add], main);
  assert.strictEqual(list[0].why, 'Both plans ask for the same.');
  assert.deepStrictEqual(O.dayFor(main.model.days[0], list, {}).items.map(i => [i.sets, i.target]), [[1, '5 @ 12kg'], [3, '8 @ 24kg']]);
  assert.strictEqual(O.draftOverlap(list, {}).length, 1);
});
t.check('a distance in metres is not called reps', () => {
  assert.strictEqual(merged('- Goblet Squat | 3 x 40m', '- Goblet Squat | 3 x 20m').why, 'The same sets, with the lower target.');
  assert.deepStrictEqual(once('- Goblet Squat | 3 x 40m', '- Goblet Squat | 3 x 20m'), [3, '20m']);
});
t.check('on hold never suggests the harder target', () => {
  const held = () => 'pain 4';
  const x = merged('- Plank | 3 x 40s', '- Plank | 2 x 30s', { held });
  assert.deepStrictEqual([x.target, x.why], ['30s', 'Plank is on hold after pain 4, so this is the easier target.']);
  const cant = merged('- Push-ups | 3 x submax', '- Push-ups | 4 x 12', { held });
  assert.deepStrictEqual(O.defaultChoice(cant), { once: true, pick: null }, 'nobody can say which is harder, so none is suggested');
  assert.strictEqual(O.isReady([cant], {}), false, 'and the session waits for the pick');
  assert.strictEqual(O.isReady([cant], { [cant.key]: { once: true, pick: 1 } }), true);
  assert.strictEqual(O.isReady([cant], { [cant.key]: { once: false, pick: null } }), true);
});
t.check('the card says in one sentence how the target was found', () => {
  assert.strictEqual(merged('- Plank | 3 x 40s', '- Plank | 2 x 30s').why, 'The most sets of the two, for the shorter time.');
  assert.strictEqual(merged('- Plank | 3 x 40s', '- Plank | 3 x 40s').why, 'Both plans ask for the same.');
  assert.strictEqual(merged('- Goblet Squat | 3 x 8 @ 24kg', '- Goblet Squat | 3 x 10 @ 20kg').why, 'The same sets, with fewer reps, at the lighter weight.');
  assert.strictEqual(merged('- Push-ups | 3 x submax', '- Push-ups | 4 x 12').why, 'These two can’t be compared, so you pick the target.');
});

/* ---- the session that starts ---- */
t.check('"do it once" starts with the one target; "do both" keeps both plans as written', () => {
  const main = F.MAIN(), add = F.ADDON();
  const day = main.model.days[0], before = JSON.stringify(day);
  const list = find([main, add], main), key = list[0].key;
  const items = c => O.dayFor(day, list, c).items.map(i => [i.exercise, i.sets, i.target]);
  assert.deepStrictEqual(items({}), [['Goblet Squat', 3, '10'], ['Plank', 3, '30s']]);
  assert.deepStrictEqual(items({ [key]: { once: false, pick: null } }), [['Goblet Squat', 3, '10'], ['Plank', 3, '40s']]);
  assert.deepStrictEqual(O.draftOverlap(list, {}), [{ exercise: 'Plank', lines: [F.LINE] }]);
  assert.deepStrictEqual(O.draftOverlap(list, { [key]: { once: false, pick: null } }), []);
  assert.strictEqual(JSON.stringify(day), before, 'the plan in memory is never changed');
});
t.check('the picked target is the one the session starts with', () => {
  const main = F.MAIN('- Push-ups | 3 x submax'), add = F.ADDON('- Push-ups | 4 x 12');
  const list = find([main, add], main);
  assert.deepStrictEqual(O.dayFor(main.model.days[0], list, { [list[0].key]: { once: true, pick: 1 } }).items.map(i => [i.sets, i.target]), [[4, '12']]);
});
t.check('what is already done is left out, unless it is done again', () => {
  const main = F.MAIN(), add = F.ADDON();
  const w = F.note(T, 'Example Plan', 'Lower A', F.rows('Plank', 3, { seconds: '40' }));
  const list = find([main, add], add, { workouts: [w] }), key = list[0].key;
  assert.deepStrictEqual(O.dayFor(add.model.days[0], list, {}).items.map(i => i.exercise), ['Dead Bug']);
  assert.deepStrictEqual(O.linesToCount(list, {}), [{ note: w, lines: [F.LINE] }]);
  const again = { [key]: { once: false, pick: null } };
  assert.deepStrictEqual(O.dayFor(add.model.days[0], list, again).items.map(i => i.exercise), ['Plank', 'Dead Bug']);
  assert.deepStrictEqual(O.linesToCount(list, again), []);
  w.fm.also_done = [F.LINE];
  assert.deepStrictEqual(O.linesToCount(find([main, add], add, { workouts: [w] }), {}), [], 'nothing to write twice');
});
t.check('"do both" is remembered for the day: the second plan does not ask again', () => {
  const main = F.MAIN(), add = F.ADDON(), third = F.ADDON('- Plank | 4 x 20s', null, 'Second Add-on'), list = find([main, add], main);
  const both = { [list[0].key]: { once: false, pick: null } };
  assert.deepStrictEqual(O.draftBoth(list, both), [F.LINE]);
  assert.deepStrictEqual(O.draftBoth(list, {}), []);
  const w = F.note(T, 'Example Plan', 'Lower A', F.rows('Plank', 3, { seconds: '40' }));
  assert.strictEqual(find([main, add], add, { workouts: [w] }).length, 1, 'without it, it asks');
  w.fm.do_both = [F.LINE];
  assert.deepStrictEqual(find([main, add], add, { workouts: [w] }), []);
  w.fm.do_both = [F.LINE, 'Second Add-on > Core > Plank'];
  assert.deepStrictEqual(find([main, add, third], add, { workouts: [w] }), [], 'nor about the third plan the answer was for');
  w.fm.date = addDays(T, -1);
  assert.strictEqual(find([main, add], add, { workouts: [w] }).length, 1, 'only for that day');
});
t.run('overlap-find');
