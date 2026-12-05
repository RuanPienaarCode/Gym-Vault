'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #12: BACKGROUNDING THE APP LOST THE COUNT ON SCREEN.

   The controller keeps the draft on the device when the view is hidden (visibilitychange
   / pagehide), but the live tap count (sess.counter) and a running hold (sess.hold) are
   on the session object, not the draft: iOS evicting the app mid-set lost them. The
   session page now registers ctx.state.parkLive / unparkLive; the controller parks the
   live figure on its set (the same `set.parked` Later uses) before the write.

   Parking ticks nothing and does not end the session. Coming back on the same mounted
   screen takes the parked copy off again, so the live count is not counted twice.

   Drives the REAL controller and the REAL guided screen with one storage shared by two
   boots (a relaunch). Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const { undo } = require('../src/rep-counter');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0; H.notices.length = 0; H.modals.length = 0;
  H.document.visibilityState = 'visible';
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PUSH = '## D (any)\n\n- Push-ups | 2 x 15\n';
const PLANK = '## D (any)\n\n- Plank | 1 x 60s\n';
const opts = (storage, planBody) => ({ storage, planBody, workouts: [], settings: { skin: 'floor', soundMode: 'silent', guideRestSeconds: 0 } });
async function start(storage, planBody) {
  const a = await H.boot(opts(storage, planBody));
  const plan = a.ctx.activePlan(); a.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(a.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  return a;
}
const pg = b => H.page(b.ctx);
const taps = (b, n) => { const z = pg(b).querySelector('.gv-session-zone'); for (let i = 0; i < n; i++) { H.tapZone(z); H.advance(800); } };
const set0 = b => b.ctx.state.logDraft.entries[0].sets[0];
const fireVisibility = state => {
  H.document.visibilityState = state;
  for (const fn of (H.docListeners.visibilitychange || []).slice()) fn();
};
const hide = () => fireVisibility('hidden');
const show = () => fireVisibility('visible');
const stored = storage => JSON.parse(storage.raw.get('gym-app-draft'));

(async () => {
  await check('#12a 12 taps, app hidden and evicted: the relaunch resumes the counter at 12, nothing ticked', async () => {
    const storage = H.makeStorage();
    const a = await start(storage, PUSH);
    H.advance(6000); taps(a, 12);
    hide();
    assert.deepStrictEqual(set0(a).parked, { reps: 12 }, 'the count was not parked on hide');
    assert.strictEqual(set0(a).done, false, 'hiding must not tick the set');
    assert.strictEqual(set0(a).touched, false, 'nor mark it typed');
    assert.ok(a.ctx.state.logDraft, 'the session did not end');
    assert.deepStrictEqual(stored(storage).draft.entries[0].sets[0].parked, { reps: 12 }, 'the stored copy lacks the count');
    H.killProcess(); H.document.visibilityState = 'visible';
    const b = await H.boot(opts(storage, PUSH));
    b.ctx.resumeDraft(); b.ctx.enterGuided();
    H.advance(6000);
    assert.strictEqual(H.countText(b.ctx), '12', `the counter reads ${H.countText(b.ctx)}`);
    taps(b, 3); H.click(H.byText(pg(b), 'Done'));
    assert.strictEqual(set0(b).reps, '15');
  });

  await check('#12b hidden then visible on the same screen: the count carries on once, never twice', async () => {
    const a = await start(H.makeStorage(), PUSH);
    H.advance(6000); taps(a, 12);
    hide(); show();
    assert.strictEqual(set0(a).parked, undefined, 'the copy parked on hide is still on the set');
    assert.strictEqual(H.countText(a.ctx), '12');
    taps(a, 3);
    H.click(H.byText(pg(a), 'Done'));
    assert.strictEqual(set0(a).reps, '15', 'carried on from 12');
    assert.strictEqual(set0(a).parked, undefined);
    /* and a second set: save with a count on screen after a hide/show round trip */
    H.advance(6000); taps(a, 7);
    hide(); show();
    H.click(H.byLabel(pg(a), 'End session'));
    await H.modals.at(-1).opts.onSave();
    assert.deepStrictEqual(a.saved[0].rows.map(r => r.reps), ['15', '7'], `saved ${JSON.stringify(a.saved[0].rows)}`);
  });

  await check('#12c the count undone to 0 after a hide/show is not resurrected by the stale parked copy', async () => {
    const a = await start(H.makeStorage(), PUSH);
    H.advance(6000); taps(a, 2);
    hide(); show();
    assert.strictEqual(set0(a).parked, undefined);
    /* what the counter menu's "Undo a rep" does (it lives in a closed menu here) */
    const sess = a.ctx.state.session;
    sess.counter = undo(undo(sess.counter));
    assert.strictEqual(sess.counter.count, 0, 'fixture');
    H.click(H.byLabel(pg(a), 'End session'));
    await H.modals.at(-1).opts.onSave();
    assert.strictEqual(a.saved.length, 0, `saved ${JSON.stringify(a.saved)}: a count that was undone came back`);
  });

  await check('#12d a running hold, hidden and evicted: back paused at its seconds, flagged away (no record)', async () => {
    const storage = H.makeStorage();
    const a = await start(storage, PLANK);
    H.advance(5420 + 20000);
    assert.strictEqual(H.countText(a.ctx), '20s', 'fixture: a 20 s hold running');
    hide();
    const p = set0(a).parked;
    assert.ok(p && p.seconds >= 20 && p.seconds <= 21, `parked ${JSON.stringify(p)}`);
    assert.strictEqual(p.away, true, 'a hold running unwatched must claim nothing');
    assert.strictEqual(set0(a).done, false);
    H.killProcess(); H.document.visibilityState = 'visible';
    const b = await H.boot(opts(storage, PLANK));
    b.ctx.resumeDraft(); b.ctx.enterGuided();
    const s = b.ctx.state.session;
    assert.ok(s.hold && s.hold.paused, 'comes back paused');
    assert.ok(H.byLabel(pg(b), 'Resume'));
    assert.ok(/^2[01]s$/.test(H.countText(b.ctx)), `the hold reads ${H.countText(b.ctx)}`);
  });

  await check('#12e nothing live, or not on the guided screen: hiding parks nothing and does not throw', async () => {
    const a = await start(H.makeStorage(), PUSH);
    H.advance(6000);
    hide(); show();
    assert.strictEqual(set0(a).parked, undefined, 'nothing was counted');
    a.ctx.nav('dashboard');
    assert.strictEqual(a.ctx.state.parkLive, null, 'the hook outlives its page');
    hide(); show();
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-background-park OK');
})();
