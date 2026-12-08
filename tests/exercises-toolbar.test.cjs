'use strict';
/* THE EXERCISES PAGE'S TOOLBAR (refinement L3, Dec 2026).

   T1  one search field and ONE Filters control; none of the old chip rows, selects or filter controls are on the page.
   T2  the result line is real: "N exercises", "3 of N exercises" once narrowed, singular for a library of one.
   T3  the Filters badge counts the chosen filters and is absent at zero; the button's name says how many are on.
   T4  with filters on, the line under the search names them and has a Clear; Clear empties them and the badge goes.
   T5  "No exercises match" has a Clear filters button that brings the list back; an empty library says what it said.
   T6  the search text and the chosen filters survive leaving the page and coming back (ctx.state), as the old ones did.
   T7  nothing the old page offered is lost: "+ Exercise" is still on the toolbar, and the three data warnings still show.
   T8  a typed search keeps the field's 16px typing size: the field is the .gv-search class the stylesheet sizes. */
const assert = require('node:assert');
const S = require('./exercise-page-stub');
const F = require('../src/exercise-filter');
const page = require('../src/page-exercises');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n       ')); }
};

const LIB = [
  S.ex('Dumbbell Bench Press', { type: 'strength', muscles: ['chest', 'triceps'], equipment: 'dumbbells', unit: 'kg' }),
  S.ex('Push-ups', { type: 'strength', muscles: ['chest', 'triceps', 'core'], equipment: 'bodyweight', unit: 'reps' }),
  S.ex('Pull-ups', { type: 'strength', muscles: ['back', 'biceps'], equipment: 'bar', unit: 'reps' }),
  S.ex('Plank', { type: 'skill', muscles: ['core'], equipment: 'bodyweight', unit: 'seconds' }),
];
const draw = ctx => { const root = S.T.mkNode('div'); page.render(ctx, root); return root; };
const type = (root, q) => { const input = S.one(root, 'gv-search'); input.value = q; S.fire(input, 'input', { target: input }); };

check('T1 one search field and one Filters control; no chip rows, selects or other filter controls', () => {
  const root = draw(S.mkCtx(LIB));
  assert.strictEqual(S.all(root, 'gv-search').length, 1);
  assert.strictEqual(S.all(root, 'gv-exl-filters').length, 1);
  assert.strictEqual(S.all(root, 'gv-chip').length, 0, 'no chips on the page itself (they live in the sheet)');
  assert.strictEqual(S.all(root, 'gv-chips').length, 0);
  assert.strictEqual(S.flat(root).filter(n => n.tag === 'select').length, 0);
  assert.strictEqual(S.flat(root).filter(n => n.tag === 'details').length, 0);
  const filtersBtn = S.one(root, 'gv-exl-filters');
  assert.match(S.text(filtersBtn), /Filters/);
});

check('T2 the result line: whole library, narrowed, singular', () => {
  const ctx = S.mkCtx(LIB);
  const root = draw(ctx);
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '4 exercises');
  type(root, 'pull');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '1 of 4 exercises');
  type(root, 'zzz');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '0 of 4 exercises');
  const one = draw(S.mkCtx([LIB[0]]));
  assert.strictEqual(S.text(S.one(one, 'gv-exl-count')), '1 exercise');
  type(one, 'zzz');
  assert.strictEqual(S.text(S.one(one, 'gv-exl-count')), '0 of 1 exercise');
});

check('T3 the badge counts chosen filters and is absent at zero', () => {
  const ctx = S.mkCtx(LIB);
  let root = draw(ctx);
  assert.strictEqual(S.all(root, 'gv-exl-badge').length, 0, 'no badge at zero');
  assert.strictEqual(S.one(root, 'gv-exl-filters').attrs['aria-label'], 'Filters');
  ctx.state.exercisesUi.filters = F.toggleValue(F.toggleValue(ctx.state.exercisesUi.filters, 'type', 'strength'), 'muscle', 'chest');
  root = draw(ctx);
  assert.strictEqual(S.text(S.one(root, 'gv-exl-badge')), '2');
  assert.strictEqual(S.one(root, 'gv-exl-filters').attrs['aria-label'], 'Filters, 2 on');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '2 of 4 exercises');
});

check('T4 with filters on the line names them and Clear empties them', () => {
  const ctx = S.mkCtx(LIB);
  draw(ctx);
  ctx.state.exercisesUi.filters = F.toggleValue(F.toggleValue(F.emptyFilters(), 'muscle', 'back'), 'kit', 'bar');
  const root = draw(ctx);
  assert.strictEqual(S.text(S.one(root, 'gv-exl-sum')), 'Back, Pull-up bar');
  S.click(S.one(root, 'gv-exl-clear'));
  assert.deepStrictEqual(ctx.state.exercisesUi.filters, F.emptyFilters());
  assert.strictEqual(S.all(root, 'gv-exl-badge').length, 0);
  assert.strictEqual(S.all(root, 'gv-exl-clear').length, 0, 'no Clear when nothing is on');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '4 exercises');
});

check('T5 no match: the plain words and a Clear filters button; an empty library keeps its own wording', () => {
  const ctx = S.mkCtx(LIB);
  draw(ctx);
  ctx.state.exercisesUi.filters = F.toggleValue(F.toggleValue(F.emptyFilters(), 'type', 'cardio'), 'muscle', 'chest');
  const root = draw(ctx);
  const none = S.one(root, 'gv-exl-none');
  assert.match(S.text(none), /No exercises match/);
  const reset = S.one(root, 'gv-exl-reset');
  assert.strictEqual(S.text(reset), 'Clear filters');
  S.click(reset);
  assert.strictEqual(S.all(root, 'gv-exl-none').length, 0);
  assert.strictEqual(S.all(root, 'gv-exl-row').length, 4, 'the whole list is back');
  const empty = draw(S.mkCtx([]));
  assert.match(S.text(empty), /No exercises yet — add one\./);
  assert.strictEqual(S.all(empty, 'gv-exl-row').length, 0);
});

check('T5b a search with no filters offers Clear search, and clearing it empties the field', () => {
  const root = draw(S.mkCtx(LIB));
  type(root, 'zzz');
  const reset = S.one(root, 'gv-exl-reset');
  assert.strictEqual(S.text(reset), 'Clear search');
  S.click(reset);
  assert.strictEqual(S.one(root, 'gv-search').value, '');
  assert.strictEqual(S.all(root, 'gv-exl-row').length, 4);
});

check('T6 the search and the filters survive leaving the page and coming back', () => {
  const ctx = S.mkCtx(LIB);
  let root = draw(ctx);
  type(root, 'up');
  ctx.state.exercisesUi.filters = F.toggleValue(F.emptyFilters(), 'muscle', 'back');
  root = draw(ctx);                                    // the page drawn again with the same ctx.state
  assert.strictEqual(S.one(root, 'gv-search').attrs.value, 'up');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '1 of 4 exercises');
  assert.deepStrictEqual(S.all(root, 'gv-exl-name').map(S.text), ['Pull-ups']);
});

check('T7 nothing is lost: + Exercise is still on the toolbar, and the data warnings still draw', () => {
  const ctx = S.mkCtx(LIB);
  ctx.data.duplicateExercises = ['Gym/Exercises/A/Dup.md'];
  ctx.data.missingExercises = [{ name: 'Ghost', plans: ['P'], goals: [] }];
  ctx.data.foldedHeadings = [{ heading: 'Extra', plan: 'P', day: 'Mon' }];
  const root = draw(ctx);
  const bar = S.one(root, 'gv-toolbar');
  assert.ok(S.all(bar, 'gv-btn').some(b => /Exercise/.test(S.text(b)) && !/Filters/.test(S.text(b))), '+ Exercise is on the toolbar');
  assert.strictEqual(S.all(root, 'gv-warn-line').length, 3);
});

check('T8 the search is the stylesheet-sized .gv-search input of type search', () => {
  const root = draw(S.mkCtx(LIB));
  const s = S.one(root, 'gv-search');
  assert.strictEqual(s.tag, 'input');
  assert.strictEqual(s.attrs.type, 'search');
  assert.ok(s.attrs['aria-label']);
});

check('the Filters button opens the filter sheet on the page\'s current filters and search', () => {
  const ctx = S.mkCtx(LIB);
  const root = draw(ctx);
  type(root, 'up');
  const before = S.opened.length;
  S.click(S.one(root, 'gv-exl-filters'));
  assert.strictEqual(S.opened.length, before + 1);
  const sheet = S.opened[S.opened.length - 1];
  assert.strictEqual(sheet.o.q, 'up');
  assert.strictEqual(sheet.o.exercises().length, 4);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('exercises toolbar OK');
