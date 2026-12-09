'use strict';
/* Shared fixture for the lane-5b Profile guards (not a test: no .test.cjs suffix). Freezes "now" at Tuesday 8 Dec 2026,
   10:00 local, BEFORE any src module is loaded, so the week (7-13 Dec on a Monday start) and the month are the same on
   every day the suite runs. Requiring this file installs the DOM + obsidian stub (f3-stub) too. */
const RealDate = Date;
const FIXED = new RealDate(2026, 11, 8, 10, 0, 0).getTime();
global.Date = class extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
};
const T = require('./f3-stub');
const profile = require('../src/page-profile');

const TODAY = '2026-12-08';
const wk = (date, duration, rows, extra) => ({
  name: `${date} ${(extra && extra.day) || 'A'}-${Math.round(Math.random() * 1e6)}`,
  file: { path: `Gym/Workouts/${date}.md` },
  fm: Object.assign({ date, plan: 'Plan', day: 'A' }, duration === undefined ? {} : { duration_min: duration }, extra || {}),
  rows: rows || [],
});
const goal = (metric, target) => ({ name: `${metric} ${target}`, file: { path: `Gym/Goals/${metric}.md` }, fm: { metric, target } });
const plan = (days, fm) => ({ name: 'Main', fm: Object.assign({ active: 'true' }, fm || {}), model: { days } });
const day = (name, weekday) => ({ name, weekday, items: [{ exercise: 'Push-ups' }] });

function make(o) {
  o = o || {};
  const calls = { nav: [], startLog: [], reload: 0 };
  const ctx = {
    data: {
      profile: { fm: {}, body: '' }, body: o.body || [], bodyFile: o.bodyFile || null,
      workouts: o.workouts || [], goals: o.goals || [], exercises: o.exercises || [], plans: o.plans || [],
    },
    settings: Object.assign({ weekStart: 'mon', rewards: false }, o.settings || {}),
    state: o.state || {}, app: {}, notice() {}, reload() { calls.reload++; }, openFile() {},
    nav: (...a) => calls.nav.push(a),
    startLog: (...a) => calls.startLog.push(a),
    activePlan: () => (o.plan === undefined ? null : o.plan),
    io: { listPhotos: async () => [] },
  };
  return { ctx, calls };
}
const render = o => { const m = make(o); const root = T.render(profile, m.ctx); return Object.assign(m, { root }); };
const text = n => String(n.textContent).replace(/\s+/g, ' ').trim();
const click = n => (n.listeners.click || []).forEach(fn => fn({ stopPropagation() {}, preventDefault() {}, target: { closest: () => null } }));
/* A class is on `className` (el()) or on the `class` attribute (an SVG node: the stub does not map one onto the other). */
const hasCls = (n, cls) => `${n.className} ${(n.attrs && n.attrs.class) || ''}`.split(/\s+/).includes(cls);
const all = (n, cls, out) => { out = out || []; for (const c of n.children || []) { if (c.nodeType !== 1) continue; if (hasCls(c, cls)) out.push(c); all(c, cls, out); } return out; };
const one = (n, cls) => { const h = all(n, cls); if (h.length !== 1) throw new Error(`expected one .${cls}, got ${h.length}`); return h[0]; };
const walk = (n, fn) => { for (const c of n.children || []) { if (c.nodeType !== 1) continue; fn(c); walk(c, fn); } };

module.exports = { T, profile, TODAY, wk, goal, plan, day, make, render, text, click, all, one, walk };
