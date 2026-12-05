'use strict';
/* AUDIT 5 DEC 2026 (round 2), SESSION lane: "MOST REPS 0".

   A history row with reps "0" (a set that was logged and not done) printed "Most reps 0" on
   the log card and the guided live set. A best of 0 is no best, the way stats.setWeight
   treats 0 kg as no load: that line is left out, and a 0 never prints beside a weight
   ("0 × 60 kg"). The row itself still reads as what it was in the Last line. Pure. */
const assert = require('node:assert');
const Module = require('node:module');

const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? {
  setIcon: () => {}, Notice: class {}, Modal: class {}, Setting: class {}, ItemView: class {},
  Plugin: class {}, PluginSettingTab: class {}, TFile: class {}, normalizePath: p => p,
} : origLoad(req, ...rest));
const R = require('../src/recap');

const row = (exercise, o) => Object.assign({ exercise, set: 1, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const wk = (date, rows) => ({ name: date, fm: { date }, file: { path: `Gym/Workouts/${date}.md` }, rows });
const lines = (workouts, name) => R.recapLines(R.exerciseRecap(workouts, name), 'reps');
const labels = ls => ls.map(l => l.label);

const results = [];
const check = (name, fn) => { try { fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

check('#6a a row with reps "0" leaves the Most reps line out', () => {
  const ls = lines([wk('2026-11-01', [row('Push-ups', { reps: '0' })])], 'Push-ups');
  assert.ok(!labels(ls).includes('Most reps'), `lines: ${JSON.stringify(ls)}`);
  assert.ok(!ls.some(l => /^Most reps/.test(l.label)));
  assert.strictEqual(R.exerciseRecap([wk('2026-11-01', [row('Push-ups', { reps: '0' })])], 'Push-ups').mostReps, null);
});

check('#6b zero never beats a real best, and a real best still prints', () => {
  const ls = lines([wk('2026-11-01', [row('Push-ups', { reps: '12' })]), wk('2026-11-08', [row('Push-ups', { reps: '0' })])], 'Push-ups');
  const most = ls.find(l => l.label === 'Most reps');
  assert.ok(most, 'Most reps went missing');
  assert.strictEqual(most.text, '12');
});

check('#6c a weighted row with 0 reps reads "60 kg", never "0 × 60 kg"', () => {
  const ls = lines([wk('2026-11-01', [row('Bench Press', { reps: '0', weight_kg: '60' })])], 'Bench Press');
  const best = ls.find(l => l.label === 'Best');
  assert.ok(best, `lines: ${JSON.stringify(ls)}`);
  assert.strictEqual(best.text, '60 kg');
  assert.ok(!labels(ls).includes('Most reps'));
});

check('#6d control: a set of 8 reps at 60 kg still reads "8 × 60 kg" in Best and Most reps', () => {
  const ls = lines([wk('2026-11-01', [row('Bench Press', { reps: '8', weight_kg: '60' })])], 'Bench Press');
  assert.strictEqual(ls.find(l => l.label === 'Best').text, '8 × 60 kg');
  assert.strictEqual(ls.find(l => l.label === 'Most reps').text, '8 × 60 kg');
});

let failed = 0;
for (const [name, err] of results) {
  if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
}
if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
console.log('audit-1205b-session-recap-zero OK');
