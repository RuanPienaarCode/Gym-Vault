'use strict';
/* THE DOSE AND ITS NOTE (plan-parse.splitDose): "1 x 10 (slow, gentle on the shoulder)" is shown on a phone as the dose
   "1 × 10" and, under it, "Slow, gentle on the shoulder". For showing only: the plan's own line is never changed. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { splitDose, rxLabel, parsePlanBody, serializePlanBody } = require('../src/plan-parse');

const of = rhs => splitDose(parsePlanBody(`## A (any)\n\n- X | ${rhs}\n`).days[0].items[0]);

test('a trailing note in brackets comes off the dose', () => {
  assert.deepEqual(of('1 x 10 (slow, gentle on the shoulder)'), { dose: '1 × 10', note: 'Slow, gentle on the shoulder' });
  assert.deepEqual(of('1 x 5 min (easy, getting brisker)'), { dose: '1 × 5 min', note: 'Easy, getting brisker' });
  assert.deepEqual(of('3 x 40 m (each side)'), { dose: '3 × 40 m', note: 'Each side' });
  assert.deepEqual(of('30s (30s rest (no more), smooth)'), { dose: '30s', note: '30s rest (no more), smooth' });
  assert.deepEqual(of('3 x 10+ (to failure)'), { dose: '3 × 10+', note: 'To failure' });
  assert.deepEqual(of('3 x max (strict)'), { dose: '3 × max', note: 'Strict' });
  assert.deepEqual(of('3 x 10 (20 lbs each side)'), { dose: '3 × 10', note: '20 lbs each side' });
});

test('two trailing notes both come off, in the order they were written', () => {
  assert.deepEqual(of('3 x 10 (slow) (each side)'), { dose: '3 × 10', note: 'Slow, each side' });
});

test('brackets that are not a trailing note stay in the dose, whole', () => {
  for (const rhs of ['3 x 5 (60kg)', '3 x 10 (20 lbs)', '3 x 30 (sec)', '3 x 8 (reps)', '3 x 1 (8 to 10 reps)', '1 x 5 (90 seconds)', '3 x 10 (8-12)', '3 x (8-12) then hold', '3 x 10 (per side) @ 20kg', '3 x (as many as you can)', '(warm up)',
    '1 x 10 (slow', '1 x 10 slow)', '1 x 10 )slow(', '3 x 10 ()', '3 x 5 @ (something light)', '3 x 8-12', '30 s', '2 x']) {
    const it = parsePlanBody(`## A (any)\n\n- X | ${rhs}\n`).days[0].items[0];
    assert.deepEqual(splitDose(it), { dose: rxLabel(it), note: '' }, rhs);
  }
  assert.deepEqual(of('3 x 5 (60kg) (slow)'), { dose: '3 × 5 (60kg)', note: 'Slow' });
});

test('no dose at all: nothing to show', () => {
  assert.deepEqual(splitDose({ exercise: 'X', sets: null, target: '' }), { dose: '', note: '' });
  assert.deepEqual(splitDose({ exercise: 'X', sets: null }), { dose: '', note: '' });
});

test('reading it changes neither the item nor what is written back', () => {
  const body = '## A (any)\n\n- X | 1 x 10 (slow, gentle on the shoulder)\n';
  const model = parsePlanBody(body), before = JSON.stringify(model);
  splitDose(model.days[0].items[0]);
  assert.equal(JSON.stringify(model), before);
  assert.equal(serializePlanBody(model).trim(), body.trim());
});
