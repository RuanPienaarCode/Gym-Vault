'use strict';
/* THE LIVE SET HAS ONE PRIMARY AND THREE EQUAL WAYS OF MOVING ON (refinement L2, 8 Dec 2026).

   Before: "Later", a bare 9.5px "Skip" and two small skip buttons shared the header row with the set
   counter (Floor, Editorial, Calm) or sat in the poster sheet beside the sound button and the gear;
   Done / Tick set was one filled button among several controls. Now, in every skin:

     the header row  close, [counter | move chip], song, sound, gear        (44px buttons)
     the actions     Later | Skip set | Skip exercise   equal width, one row, 44px, words, never wrapped
     the primary     Tick set (Done in Floor, Editorial and Calm), 52px, full width, BELOW the actions;
                     the ONLY filled button

   The verbs are the code's own ("Tick set" in Apex and Lock In, "Done" elsewhere; live-chrome.js
   tickCopy); the buttons do exactly what they did (the cases below click each one). Without a next
   exercise there is no "Later" and the other two share the row.

   Real controller and real screens (tests/live-session-harness.js), then the stylesheet resolved per
   skin, theme and width (tests/css-cascade.js). */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const cx = require('./css-cascade.js');
const C = require('./session-chain.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const SKINS = ['apex', 'lockin', 'calm', 'floor', 'editorial'];
const PLAN = '## D (any)\n\n- Push-ups | 3 x 10\n- Goblet Squat | 1 x 8 @ 20kg\n- Plank | 1 x 45s\n';
const ONE = '## D (any)\n\n- Push-ups | 3 x 10\n';
const label = n => (n.getAttribute('aria-label') || n.textContent).trim();

async function guided(skin, body) {
  const b = await H.boot({ planBody: body || PLAN, settings: { skin, guideRestSeconds: 90 } });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
}
const pageOf = b => H.page(b.ctx);
const q = (b, sel) => pageOf(b).querySelector(sel);
const qa = (b, sel) => pageOf(b).querySelectorAll(sel);
const inside = (root, sel) => (root ? root.querySelector(sel) : null);
/* a filled button: the app's own primary (.gv-btn without .gv-btn-ghost, or the slab .gv-btn-go) */
const filled = b => qa(b, 'button').filter(x => {
  const c = x.classList;
  return (c.contains('gv-btn-go')) || (c.contains('gv-btn') && !c.contains('gv-btn-ghost') && !c.contains('gv-btn-danger-ghost'));
});
/* document order: does `a` come before `z` under `root`? (the fake DOM matches one compound selector, so walk) */
const order = (root, a, z) => {
  const seq = [];
  const walk = n => { seq.push(n); for (const c of n.childNodes) if (c.nodeType === 1) walk(c); };
  walk(root);
  return seq.indexOf(a) !== -1 && seq.indexOf(a) < seq.indexOf(z);
};

(async () => {
  /* ---------- the DOM: every skin, every kind of set ---------- */
  for (const skin of SKINS) {
    const primaryLabel = skin === 'apex' || skin === 'lockin' ? 'Tick set' : 'Done';

    await check(`${skin}: the reps set is a header row, three equal actions, and one primary under them`, async () => {
      const b = await guided(skin);
      const actions = q(b, '.gv-session-actions');
      assert.ok(actions, 'there is one actions group');
      assert.strictEqual(qa(b, '.gv-session-actions').length, 1, 'and only one');
      assert.strictEqual(actions.getAttribute('role'), 'group');
      assert.deepStrictEqual(actions.querySelectorAll('button').map(label), ['Do Push-ups later', 'Skip this set', 'Skip this exercise'], 'Later, Skip set, Skip exercise, labelled as before');
      assert.deepStrictEqual(actions.querySelectorAll('button').map(x => x.textContent.trim()), ['Later', 'Skip set', 'Skip exercise'], 'in words, with no bare "Skip" label between them');
      assert.ok(actions.querySelectorAll('button').every(x => x.classList.contains('gv-btn-ghost')), 'all three are secondaries (not filled)');
      assert.ok(!q(b, '.gv-session-skip-kicker'), 'the bare "Skip" kicker is gone');
      assert.ok(!inside(q(b, '.gv-session-top'), '.gv-session-skip'), 'none of them is in the header row');

      const primary = H.byText(pageOf(b), 'Done');
      assert.strictEqual(primary.textContent.trim(), primaryLabel, `the primary keeps the code's verb, "${primaryLabel}"`);
      assert.ok(order(pageOf(b), actions, primary), 'the primary is BELOW the actions');
      assert.deepStrictEqual(filled(b).map(x => x.textContent.trim()), [primaryLabel], 'it is the ONLY filled button on the screen');
    });

    await check(`${skin}: sound and the gear are in the header row, not on the floor`, async () => {
      const b = await guided(skin);
      const top = q(b, '.gv-session-top');
      const tools = inside(top, '.gv-session-tools');
      assert.ok(tools, 'the header has a tools group');
      assert.deepStrictEqual(tools.querySelectorAll('button').map(label), ['Mute count-back', 'Counter settings'], 'sound, then the counter gear');
      const sound = H.byLabel(pageOf(b), 'Mute count-back');
      H.click(sound);
      assert.ok(H.byLabel(pageOf(b), 'Unmute count-back') || sound.getAttribute('aria-label') === 'Unmute count-back', 'the toggle still toggles');
      const floorHost = q(b, '.gv-live-sheet') || q(b, '.gv-session-rcbar');
      assert.ok(floorHost, 'fixture: the floor');
      assert.ok(!inside(floorHost, '[aria-label="Mute count-back"]') && !inside(floorHost, '[aria-label="Unmute count-back"]') && !inside(floorHost, '[aria-label="Counter settings"]'), 'neither is down on the floor too');
    });

    await check(`${skin}: Skip exercise, Skip set and Later still do what they did`, async () => {
      let b = await guided(skin);
      H.click(H.byLabel(pageOf(b), 'Skip this exercise'));
      assert.strictEqual(b.ctx.state.session.pos.entryIndex, 1, 'Skip exercise moves to the next exercise');
      b = await guided(skin);
      H.click(H.byLabel(pageOf(b), 'Skip this set'));
      assert.ok(b.ctx.state.session.pos.setIndex === 1 || b.ctx.state.session.phase === 'resting', 'Skip set moves past the set');
      b = await guided(skin);
      H.click(H.byLabel(pageOf(b), 'Do Push-ups later'));
      assert.notStrictEqual(q(b, '.gv-live-name') ? q(b, '.gv-live-name').textContent : q(b, '.gv-session-exname').textContent, 'Push-ups', 'Later puts the exercise behind the next one');
    });

    await check(`${skin}: with nothing to put it behind there is no Later, and the other two share the row`, async () => {
      const b = await guided(skin, ONE);
      const row = q(b, '.gv-session-actions');
      assert.deepStrictEqual(row.querySelectorAll('button').map(x => x.textContent.trim()), ['Skip set', 'Skip exercise']);
    });

    await check(`${skin}: the hold has the same row, the same header and no filled button`, async () => {
      const b = await guided(skin, '## D (any)\n\n- Plank | 2 x 45s\n- Squats | 1 x 8\n');
      assert.deepStrictEqual(q(b, '.gv-session-actions').querySelectorAll('button').map(x => x.textContent.trim()), ['Later', 'Skip set', 'Skip exercise']);
      assert.deepStrictEqual(inside(q(b, '.gv-session-top'), '.gv-session-tools').querySelectorAll('button').map(label), ['Mute count-back'], 'sound is in the header (a hold has no counter gear)');
      assert.ok(filled(b).length <= 1, `at most one filled button, got ${filled(b).map(x => x.textContent.trim())}`);
    });
  }

  /* ---------- the stylesheet ---------- */
  const rules = cx.load();
  const built = {};
  for (const skin of SKINS) built[skin] = await guided(skin);

  for (const skin of SKINS) {
    for (const theme of ['dark', 'light']) {
      for (const phone of [false, true]) {
        await check(`${skin}/${theme}${phone ? '/phone' : ''}: the actions are one equal-width row of 44px+ words at 15px+, the primary is 52px+`, () => {
          const b = built[skin];
          const page = pageOf(b);
          const o = { skin, theme, phone };
          const group = page.querySelector('.gv-session-actions');
          const gd = C.resolved(page, group, 'display', o, rules);
          assert.strictEqual(gd && gd.value, 'flex', 'the group is a flex row');
          const wrap = C.resolved(page, group, 'flex-wrap', o, rules);
          assert.ok(!wrap || wrap.value === 'nowrap', 'and does not wrap to a second row');
          const flexes = [];
          for (const btn of group.querySelectorAll('button')) {
            const fx = C.resolved(page, btn, 'flex', o, rules);
            assert.ok(fx && /^1 1 0/.test(fx.value), `${btn.textContent.trim()}: flex is 1 1 0 (equal widths), got ${fx && fx.value}`);
            flexes.push(fx.value);
            assert.ok(C.px(page, btn, 'min-height', o, rules) >= 44, `${btn.textContent.trim()}: at least 44px tall`);
            assert.ok(C.px(page, btn, 'font-size', o, rules) >= 15, `${btn.textContent.trim()}: at least 15px`);
            const ws = C.resolved(page, btn, 'white-space', o, rules);
            assert.ok(ws && ws.value === 'nowrap', `${btn.textContent.trim()}: never wraps (white-space: nowrap), got ${ws && ws.value}`);
          }
          assert.strictEqual(new Set(flexes).size, 1, 'all three share one flex value');
          const primary = H.byText(page, 'Done');
          assert.ok(C.px(page, primary, 'min-height', o, rules) >= 52, `the primary is at least 52px tall, got ${C.px(page, primary, 'min-height', o, rules)}`);
          const w = C.resolved(page, primary, 'width', o, rules);
          assert.ok(w && w.value === '100%', `the primary is full width, got ${w && w.value}`);
        });

        await check(`${skin}/${theme}${phone ? '/phone' : ''}: every button in the header row is 44px`, () => {
          const b = built[skin];
          const page = pageOf(b);
          const o = { skin, theme, phone };
          const row = page.querySelector('.gv-session-top-row');
          for (const btn of row.querySelectorAll('button')) {
            const wd = C.px(page, btn, 'width', o, rules), ht = C.px(page, btn, 'height', o, rules);
            assert.ok(wd >= 44 && ht >= 44, `${label(btn)}: ${wd} x ${ht}`);
          }
        });
      }
    }
  }

  /* the 320 and 375 rows must hold three labels: the guard for the arithmetic behind that is the pictures
     (apex dark 320, calm 320, apex 375: nothing clipped); here, only the padding that was clipping is pinned */
  await check('apex: the slab button padding is the narrow one (it was 14px a side, which clipped "Skip exercise" at 320)', () => {
    const page = pageOf(built.apex);
    const btn = page.querySelector('.gv-session-actions').querySelectorAll('button').pop();
    const o = { skin: 'apex', theme: 'dark', phone: true };
    const left = C.resolved(page, btn, 'padding', o, rules);
    assert.ok(left && /^0 4px/.test(left.value), `padding is ${left && left.value}`);
  });

  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  const failed = results.filter(([, e]) => e);
  if (failed.length) { console.error(`${failed.length} of ${results.length} live set actions cases failed`); process.exit(1); }
  console.log(`live set actions OK (${results.length} cases)`);
  process.exit(0);
})();
