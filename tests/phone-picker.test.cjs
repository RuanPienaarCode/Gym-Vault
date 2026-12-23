'use strict';
/* "Choose another workout" on a phone in Apex (design/12-roomy-screens.html, screen 1): one bright card for the next
   workout, then "Also in use" and "Other plans" as rows. Every other look keeps the list tests/audit-1125-today-picker
   pins. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./audit-1125-today-harness');
const { pickerRows, WorkoutPickerModal } = H.picker;

const P = (name, days, fm) => H.mkPlan(name, days, fm);
const main = P('Functional Strength', [H.mkDay('thu', 'Squat, step & anti-twist'), H.mkDay('sat', 'Hinge')], { active: 'true' });
const add = P('Rehab · Lower back', [H.mkDay('any', 'Stage 1, Calm it down')], { parallel: 'true' });
const other = P('Trail Base', [H.mkDay('sat', 'Tempo run')], { active: 'false' });
const all = [other, add, main];
const open = (plans, active, key, calls = []) => {
  const m = new WorkoutPickerModal({}, { rows: pickerRows(plans, active, key), phone: true, onStart: (p, d) => calls.push([p.name, d.name]) });
  m.open();
  return m;
};
const labels = m => H.findAll(m.contentEl, 'gv-room-label').map(H.txt);
const starts = m => H.buttons(m.contentEl).map(b => b.attrs['aria-label']).filter(l => /^Start /.test(l || ''));
const type = (m, q) => { const i = H.byTag(m.contentEl, 'input')[0]; i.value = q; for (const fn of i.listeners.input) fn({ target: i }); };

test('title, close and a search box, then one bright card and two headed lists', () => {
  const m = open(all, main, 'wed');
  assert.match(H.txt(m.contentEl), /^Choose a workout/);
  assert.equal(H.byTag(m.contentEl, 'input').length, 1, 'search is there however few plans there are');
  assert.equal(H.findAll(m.contentEl, 'is-bright').length, 1);
  assert.match(H.txt(H.first(m.contentEl, 'is-bright')), /^Next up on Thursday.*Squat, step & anti-twist.*Functional Strength.*Start workout/);
  assert.deepEqual(labels(m), ['Also in use', 'Other plans']);
  assert.deepEqual(starts(m), ['Start Squat, step & anti-twist: Functional Strength', 'Start Stage 1, Calm it down: Rehab · Lower back', 'Start Tempo run: Trail Base']);
  assert.match(H.txt(m.contentEl), /Tempo run, Saturday/, 'a day that is not today is still named');
});

test('the close button closes and starts nothing', async () => {
  const calls = [], m = open(all, main, 'wed', calls);
  await H.click(H.buttons(m.contentEl).find(b => b.attrs['aria-label'] === 'Close'));
  assert.ok(m.closed);
  assert.deepEqual(calls, []);
});

test('the card and a row each start their own plan and day, once', async () => {
  for (const [label, want] of [[/Functional/, ['Functional Strength', 'Squat, step & anti-twist']], [/Trail Base/, ['Trail Base', 'Tempo run']]]) {
    const calls = [], m = open(all, main, 'wed', calls);
    await H.click(H.buttons(m.contentEl).find(b => label.test(b.attrs['aria-label'] || '')));
    assert.ok(m.closed);
    assert.deepEqual(calls, [want]);
  }
});

test('a workout planned for today says so', () => {
  assert.match(H.txt(H.first(open(all, main, 'thu').contentEl, 'is-bright')), /^Today/);
});

test('with no main plan nothing is bright and the list is headed "In use"', () => {
  const m = open([other, add], null, 'wed');
  assert.equal(H.findAll(m.contentEl, 'is-bright').length, 0);
  assert.deepEqual(labels(m), ['In use', 'Other plans']);
});

test('search filters by plan or day, and says when nothing matches', () => {
  const m = open(all, main, 'wed');
  type(m, 'tempo');
  assert.deepEqual(starts(m), ['Start Tempo run: Trail Base']);
  type(m, 'zzz');
  assert.deepEqual(starts(m), []);
  assert.match(H.txt(m.contentEl), /No workout matches “zzz”\./);
  type(m, '');
  assert.equal(starts(m).length, 3);
});

test('only a phone in Apex asks for it', () => {
  const m = new WorkoutPickerModal({}, { rows: pickerRows(all, main, 'wed'), onStart() {} });
  m.open();
  assert.equal(H.findAll(m.contentEl, 'gv-room').length, 0);
});
