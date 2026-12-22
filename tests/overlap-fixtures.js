'use strict';
/* Shared made-up plans for the overlap tests. Not a test itself. */
const path = require('node:path');
const { parsePlanBody } = require('../src/plan-parse');
const { weekdayKey, todayISO } = require('../src/dates');

const row = (exercise, set, o) => Object.assign({ exercise, set: String(set), reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const rows = (exercise, n, o) => Array.from({ length: n }, (_, i) => row(exercise, i + 1, o));
const plan = (name, body, fm) => ({ name, fm: fm || {}, file: { path: `Gym/Plans/${name}.md` }, model: parsePlanBody(body) });
const note = (date, planName, day, list, also) => ({
  name: `${date} ${day}`, fm: Object.assign({ date, plan: planName, day }, also ? { also_done: also } : {}), rows: list, pain: [], file: { path: `Gym/Workouts/${date} ${day}.md` },
});
const wkToday = () => weekdayKey(todayISO());
/* The main plan and the add-on, both on today's weekday, both with Plank. */
const MAIN = (lines, day) => plan('Example Plan', `## Lower A (${day || wkToday()})\n\n${lines || '- Goblet Squat | 3 x 10\n- Plank | 3 x 40s'}\n`, { active: 'true' });
const ADDON = (lines, day, name) => plan(name || 'Example Add-on', `## Core (${day || wkToday()})\n\n${lines || '- Plank | 2 x 30s\n- Dead Bug | 2 x 8'}\n`, { parallel: 'true' });
const LINE = 'Example Add-on > Core > Plank';
module.exports = { path, row, rows, plan, note, wkToday, MAIN, ADDON, LINE };
