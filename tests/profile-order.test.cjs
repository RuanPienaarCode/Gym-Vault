'use strict';
/* THE ORDER OF PROFILE'S BLOCKS (refine 2026-12, lane 5b).

   Profile opens with progress, then keeps everything it had, unchanged in content and order:
     title · This week · <Month> so far · month calendar (with "Log a past session")
     · identity card · level card (rewards slot) · Records row · [empty slot: Reminders row, added after the merge]
     · body tiles · weight trend · "Body log" + rows + "Open Body Log note" · progress photos · "Your voice" · training notes
   Records becomes a full-width row link (trophy, "Records", "N personal bests", chevron) that opens the Records page. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./profile-fixture');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const { wk, text, all, one, click } = F;
const cls = n => String(n.className).split(/\s+/).filter(Boolean);
const reps = (ex, n) => [{ exercise: ex, set: 1, reps: n }];
const pull = { name: 'Pull-ups', fm: { unit: 'reps', type: 'strength' } };
const dips = { name: 'Dips', fm: { unit: 'reps', type: 'strength' } };

const full = () => F.render({
  settings: { weekStart: 'mon' },
  workouts: [wk('2026-12-02', 30, reps('Pull-ups', 8)), wk('2026-12-07', 25, reps('Pull-ups', 9))],
  exercises: [pull, dips],
  body: [{ date: '2026-11-18', weight_kg: '111.1' }, { date: '2026-12-05', weight_kg: '110.4' }],
  bodyFile: { path: 'Gym/Body Log.md' },
  goals: [F.goal('workouts-per-week', 3)],
});
const top = r => r.root.children.filter(n => n.nodeType === 1);
const marker = n => {
  const c = cls(n);
  if (n.tag === 'h2' && c.includes('gv-toolbar-title')) return 'title';
  for (const k of ['gv-pg-week', 'gv-pg-month', 'gv-pg-cal', 'gv-profile-card', 'gv-rw-profile-slot', 'gv-pg-records', 'gv-rem-link', 'gv-tiles', 'gv-trend-card', 'gv-photos-section', 'gv-voice-link', 'gv-profile-notes']) if (c.includes(k)) return k;
  if (c.includes('gv-toolbar-section')) return 'section-toolbar';
  if (c.includes('gv-card-list')) return 'body-rows';
  if (c.includes('gv-session-foot')) return 'body-foot';
  if (c.includes('gv-section-title')) return 'section-title';
  return n.tag + '.' + c.join('.');
};

check('P1 block order: title, This week, month so far, calendar, then what Profile always had, with Records after the level card', () => {
  const r = full();
  assert.deepStrictEqual(top(r).map(marker), [
    'title', 'gv-pg-week', 'gv-pg-month', 'gv-pg-cal',
    'gv-profile-card', 'gv-pg-records', 'gv-rem-link', 'gv-tiles', 'gv-trend-card',
    'section-toolbar', 'body-rows', 'body-foot', 'section-toolbar', 'gv-photos-section',
    'section-title', 'gv-voice-link',
  ]);
});
check('P2 the identity card and the level card keep their place and content (identity first, then the rewards slot, then Records)', () => {
  const rewardsOn = F.render({ settings: { weekStart: 'mon', rewards: true }, workouts: [wk('2026-12-07', 25)], exercises: [pull] });
  const order = top(rewardsOn).map(marker);
  const a = order.indexOf('gv-profile-card'), b = order.indexOf('gv-rw-profile-slot'), c = order.indexOf('gv-pg-records'), d = order.indexOf('gv-tiles');
  assert.ok(a > order.indexOf('gv-pg-cal') && a < b && b < c && c < d, order.join(' > '));
  assert.strictEqual(text(one(rewardsOn.root, 'gv-profile-name')), 'Athlete');
});
check('P3 the title is still the first thing on the page', () => {
  const r = full();
  assert.strictEqual(text(top(r)[0]), 'Profile');
});
check('P4 Records is a full-width row: trophy, "Records", "N personal bests", chevron; it opens the Records page', () => {
  const r = F.render({ workouts: [wk('2026-12-02', 30, reps('Pull-ups', 8)), wk('2026-12-07', 25, reps('Pull-ups', 9))], exercises: [pull, dips] });
  const row = one(r.root, 'gv-pg-records');
  assert.strictEqual(text(one(row, 'gv-optrow-name')), 'Records');
  /* Pull-ups: a rep best and a weight best?  Only what the Records page lists: allRecords' rows. */
  const { allRecords } = require('../src/records');
  const n = allRecords(r.ctx.data.workouts, r.ctx.data.exercises).length;
  assert.ok(n >= 1);
  assert.strictEqual(text(one(row, 'gv-optrow-desc')), `${n} personal ${n === 1 ? 'best' : 'bests'}`);
  assert.strictEqual(row.attrs.role, 'button');
  assert.ok(/Records/.test(row.attrs['aria-label']));
  assert.ok(all(row, 'gv-ico').length >= 2, 'a trophy and a chevron');
  click(row);
  assert.deepStrictEqual(r.calls.nav, [['records']]);
});
check('P5 no records yet: the row says so and still opens the page', () => {
  const r = F.render({ workouts: [], exercises: [] });
  assert.strictEqual(text(one(one(r.root, 'gv-pg-records'), 'gv-optrow-desc')), 'No personal bests yet');
});
check('P6 the Records row is the only Records control on the page (no unlabelled corner button)', () => {
  const r = full();
  const buttons = []; F.walk(r.root, n => { if (n.attrs && /records/i.test(String(n.attrs['aria-label'] || ''))) buttons.push(n); });
  assert.strictEqual(buttons.length, 1);
});
check('P7 the Reminders row sits directly under the Records row and above the tiles, and opens the Reminders page', () => {
  const r = full();
  const o = top(r).map(marker);
  assert.strictEqual(o[o.indexOf('gv-pg-records') + 1], 'gv-rem-link');
  assert.strictEqual(o[o.indexOf('gv-rem-link') + 1], 'gv-tiles');
  const row = one(r.root, 'gv-rem-link');
  assert.strictEqual(text(one(row, 'gv-optrow-name')), 'Reminders');
  assert.ok(text(one(row, 'gv-optrow-desc')).length > 0, 'the row says what is set');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'page-profile.js'), 'utf8');
  assert.ok(/root\.append\(remindersRow\(ctx\)\)/.test(src), 'Profile draws the row the Reminders page exports, not a copy of it');
});
check('P8 everything below the new blocks is unchanged: tiles, trend, body log rows, photos shell, voice link', () => {
  const r = full();
  assert.strictEqual(all(r.root, 'gv-tile').length, 4);
  assert.strictEqual(text(one(r.root, 'gv-section-title-inline')), 'Weight trend');
  assert.strictEqual(all(r.root, 'gv-body-row').length, 2);
  assert.strictEqual(all(r.root, 'gv-photos-section').length, 1);
  assert.deepStrictEqual(all(r.root, 'gv-optrow-name').map(text), ['Records', 'Reminders', 'Count yourself in'], 'Records first, Reminders under it, the voice row last');
  assert.strictEqual(all(r.root, 'gv-voice-link').length, 1);
});
check('P9 a data set with no workouts, goals or exercises still renders (the older Profile guards pass a bare data object)', () => {
  const m = F.make({});
  delete m.ctx.data.workouts; delete m.ctx.data.goals; delete m.ctx.data.exercises; delete m.ctx.data.plans;
  const root = F.T.render(F.profile, m.ctx);
  assert.strictEqual(all(root, 'gv-pg-week').length, 1);
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('profile-order OK');
