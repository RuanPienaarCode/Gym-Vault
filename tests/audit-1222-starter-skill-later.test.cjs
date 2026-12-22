'use strict';
/* AUDIT 22 DEC 2026, #17: "L-sit & Dragon Flag" was prescribed from week one, while
   its own cue says "add only once toes-to-bar is solid". It leaves the prescribed
   work, stays in the library, and the plan names it as a later step.
   A vault that already has the plan keeps its note exactly as it is. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');
const { makeIo } = loadSrc('data.js');
const P = loadSrc('plan-parse.js');
const { SEED_PLAN, SEED_RUN_PLAN, SEED_REST_PLAN, SEED_EXERCISES, SEED_GOALS } = loadSrc('seed.js');
const { check, run } = makeRunner();

const SKILL = 'L-sit & Dragon Flag';
const model = P.parsePlanBody(SEED_PLAN.body);
const legs = model.days.find(d => d.weekday === 'thu');

check('#17 no starter plan prescribes it', () => {
  for (const plan of [SEED_PLAN, SEED_RUN_PLAN, SEED_REST_PLAN]) {
    const items = P.parsePlanBody(plan.body).days.flatMap(d => d.items.map(i => i.exercise));
    assert.ok(!items.some(x => /l-sit|dragon flag/i.test(x)), `${plan.name}: ${items.join(', ')}`);
  }
});
check('#17 nothing replaces it: the leg day is the four exercises that were beside it', () => {
  assert.deepStrictEqual(legs.items.map(i => i.exercise),
    ['Romanian Deadlift', 'Bulgarian Split Squat', 'Pistol Squat Progression', 'Toes-to-bar Ladder']);
});
check('#17 it stays in the library, cue and all', () => {
  const ex = SEED_EXERCISES.find(e => e.name === SKILL);
  assert.ok(ex);
  assert.match(ex.note, /add only once toes-to-bar is solid/);
});
check('#17 the leg day names it as a later step, once toes-to-bar is solid', () => {
  const said = (legs.notes || []).join(' ');
  assert.match(said, /later/i);
  assert.match(said, /once toes-to-bar is solid/i);
  assert.ok(said.includes(SKILL), `the name matches the library's: ${said}`);
});
check('#16 #17 setting up again leaves an existing plan and goal note alone', async () => {
  const goal = SEED_GOALS.find(g => g.name === '50 Box Jumps');
  const planPath = `Gym/Plans/${SEED_PLAN.name}.md`, goalPath = `Gym/Goals/${goal.name}.md`;
  const planText = `---\nactive: true\n---\n## Legs (thu)\n\n- ${SKILL} | 3 x holds\n`;
  const goalText = '---\nmetric: exercise-reps\nexercise: Box Jumps\ntarget: 50\n---\nMy own words.\n';
  const v = makeVault([[planPath, planText], [goalPath, goalText]]);
  await makeIo(makePlugin(v)).scaffold();
  assert.strictEqual(v._disk.get(planPath), planText);
  assert.strictEqual(v._disk.get(goalPath), goalText);
});

run('audit-1222-starter-skill-later');
