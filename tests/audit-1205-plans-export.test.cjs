'use strict';
/* AUDIT 5 DEC 2026 — the export.

   #2 (privacy): buildSummary printed the profile's free text under "## Athlete"
   with no gate, and the seed profile asks people to list injury history there.
   The Goals table and the JSON goals[] also printed the latest body weight for
   a `body-weight` goal with the body switch off. The profile text now needs
   includeHealth; a body-weight goal's Now / Progress (summary) and current /
   progress / start_value (JSON) need includeBody.

   #9: a set with seconds AND reps/weight (timed circuits save both) printed
   only `45s`. Every figure the set has is printed now. */
const assert = require('node:assert');
const { buildSummary, buildCsv, buildJson } = require('../src/export');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message).split('\n').join('\n       ')}`); }
};

const NOTES = 'Made-up sprocket note from 2022, avoid purple dumbbells.';
const data = {
  profile: { fm: { name: 'Sam Example' }, body: NOTES },
  body: [{ date: '2026-11-01', weight_kg: '115.9' }, { date: '2026-12-01', weight_kg: '111.3' }],
  exercises: [], plans: [],
  goals: [{ name: 'Lean out', fm: { metric: 'body-weight', target: 108, direction: 'decrease', start_value: '119.7' } }],
  workouts: [],
};
const base = { today: '2026-12-05', days: 0 };
const OFF = { ...base, includeBody: false, includeHealth: false };
const BODY_ONLY = { ...base, includeBody: true, includeHealth: false };
const ALL = { ...base, includeBody: true, includeHealth: true };

check('#2 both switches off: neither the profile text nor the body weight is in the summary', () => {
  const out = buildSummary(data, OFF);
  assert.ok(!out.includes('sprocket'), 'the profile free text (injury history) was exported with health data off');
  assert.ok(!out.includes('111.3'), 'the latest body weight was exported with the body switch off');
  assert.ok(!out.includes('115.9') && !out.includes('119.7'));
  assert.match(out, /\| Lean out \| body-weight \| — \| 108 \| — \|/, 'Now and Progress print a dash');
});

check('#2 both switches off: neither is in the JSON; the CSV never carried them', () => {
  const json = buildJson(data, OFF);
  assert.ok(!json.includes('sprocket') && !json.includes('111.3') && !json.includes('119.7'), 'JSON leaked the profile text or a body weight');
  const g = JSON.parse(json).goals[0];
  assert.strictEqual(g.current, null);
  assert.strictEqual(g.progress, null);
  assert.ok(!('start_value' in g));
  assert.strictEqual(g.target, 108, 'the goal itself is still exported');
  const csv = buildCsv(data, OFF);
  assert.ok(!csv.includes('sprocket') && !csv.includes('111.3'));
});

check('#2 body switch on, health off: the weight shows, the profile text still does not', () => {
  const out = buildSummary(data, BODY_ONLY);
  assert.ok(out.includes('111.3'), 'the weight is wanted when the body switch is on');
  assert.match(out, /\| Lean out \| body-weight \| 111\.3 \| 108 \| \d+% \|/);
  assert.ok(!out.includes('sprocket'), 'the profile text is health data: it needs includeHealth');
  const g = JSON.parse(buildJson(data, BODY_ONLY)).goals[0];
  assert.strictEqual(g.current, 111.3);
  assert.strictEqual(g.start_value, '119.7');
});

check('#2 both switches on: the profile text appears', () => {
  const out = buildSummary(data, ALL);
  assert.ok(out.includes(NOTES));
  assert.ok(out.includes('111.3'));
});

const sets = rows => ({ ...data, goals: [], workouts: [{ name: 'w', fm: { date: '2026-12-04', day: 'Circuit' }, rows }] });
const lineOf = (rows, ex) => buildSummary(sets(rows), ALL).split('\n').find(l => l.startsWith(`- ${ex}:`));

check('#9 reps and seconds: both are printed ("15 · 45s")', () => {
  assert.strictEqual(lineOf([{ exercise: 'Burpees', set: '1', reps: '15', seconds: '45' }], 'Burpees'), '- Burpees: 15 · 45s');
});
check('#9 reps, weight and seconds: "8×16kg · 30s"', () => {
  assert.strictEqual(lineOf([{ exercise: 'Swings', set: '1', reps: '8', weight_kg: '16', seconds: '30' }], 'Swings'), '- Swings: 8×16kg · 30s');
});
check('#9 seconds only stays "45s"; a distance set stays as it was', () => {
  assert.strictEqual(lineOf([{ exercise: 'Plank', set: '1', seconds: '45' }], 'Plank'), '- Plank: 45s');
  assert.strictEqual(lineOf([{ exercise: 'Run', set: '1', distance_km: '5', seconds: '1500' }], 'Run'), '- Run: 5 km in 25 min');
  assert.strictEqual(lineOf([{ exercise: 'Pull-ups', set: '1', reps: '8' }, { exercise: 'Pull-ups', set: '2', reps: '6', weight_kg: '10' }], 'Pull-ups'), '- Pull-ups: 8, 6×10kg');
});

if (failed) { console.log(`audit-1205 export: ${failed} FAILED`); process.exit(1); }
console.log('audit-1205 export OK');
