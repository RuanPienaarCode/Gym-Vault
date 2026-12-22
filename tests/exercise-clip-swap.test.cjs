'use strict';
/* CLIPS AND SWAPS: after an exercise is swapped, the set screen and full screen show the movement of the exercise that came
   in, never the one that left; and the swap list and the pain check work with a clip on screen. Real controller, pages and
   sheets, made-up plan. */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, imgs, drawn, see, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { PainSheet } = require(path.join(H.SRC, 'pain-ui'));

const OWN = ['https://example.invalid/0.jpg', 'https://example.invalid/1.jpg'];
const EX = [H.ex('Dead Bug', { pattern: 'trunk', difficulty: 1, explosive: false }), H.ex('Side Plank', { unit: 'seconds', pattern: 'trunk', difficulty: 2, explosive: false }),
  H.ex('Plank', { unit: 'seconds', image: OWN, pattern: 'trunk', difficulty: 2, explosive: false }), H.ex('Bird Dog', { pattern: 'trunk', difficulty: 1, explosive: false })];
const page = b => H.page(b.ctx);
const btn = (root, re) => root.querySelectorAll('button').find(x => re.test(x.textContent.trim()) || re.test(x.getAttribute('aria-label') || ''));
const tap = (root, re) => { const n = btn(root, re); assert.ok(n, `no button ${re} in "${root.textContent}"`); H.click(n); };
const sheet = () => H.modals.filter(m => m.modalEl && m.modalEl._cls.has('gv-sheet-swap')).pop();
const pain = () => H.modals.filter(m => m instanceof PainSheet).pop();
const pick = name => { const r = sheet().contentEl.querySelectorAll('.gv-swap-row').find(x => x.querySelector('.gv-swap-name').textContent === name); assert.ok(r, name + ' is offered'); H.click(r); };
const show = async () => { see(); await settle(); };
/* what the set screen shows: the clip's sheet by its last drawing, or null */
const showing = b => { const f = page(b).querySelector('.gv-session-frame'), c = f && f.querySelector('canvas'); if (!c) return null; const d = drawn.filter(x => x[0] === c).pop(); return [c.getAttribute('aria-label'), /([a-z]+)-male-dark/.exec(d[3])[1]]; };
async function start(plan, skin) {
  const b = await H.boot({ exercises: EX, planBody: `## Day A (any)\n\n- ${plan || 'Dead Bug'} | 3 x 10\n- Bird Dog | 2 x 10\n`,
    settings: { skin: skin || 'apex', soundMode: 'silent', rewards: false }, app: { vault: X.vault(), metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
  const p = b.ctx.activePlan(); b.ctx.startGuided(p, p.model.days[0]);
  H.click(page(b).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim()))); H.advance(6000); await show();
  return b;
}
const end = async b => { b.ctx.nav('dashboard'); await settle(); assert.strictEqual(imgs.live.length, 0); assert.strictEqual(X.ios.filter(i => i.connected).length, 0); };

for (const skin of ['apex', 'floor']) check(`X1 (${skin}) a clip for a clip: the new movement, from its own still place, and Undo brings the first one back`, async () => {
  const b = await start('Dead Bug', skin); assert.deepStrictEqual(showing(b), ['Dead Bug', 'deadbug']);
  H.advance(700); assert.notStrictEqual(X.frameOf(C.CLIPS.deadbug, drawn[drawn.length - 1]), C.CLIPS.deadbug.still, 'it is moving');
  tap(page(b), /^See swaps$/); await show();
  pick('Side Plank'); drawn.length = 0; await show();
  assert.deepStrictEqual(showing(b), ['Side Plank', 'sideplank']);
  assert.strictEqual(X.frameOf(C.CLIPS.sideplank, drawn[0]), C.CLIPS.sideplank.still, 'not at the old clip\'s place');
  assert.ok(drawn.every(d => /sideplank/.test(d[3])), 'the old one is never drawn again'); assert.strictEqual(imgs.live.length, 1);
  tap(page(b), /^Undo/); await show(); assert.deepStrictEqual(showing(b), ['Dead Bug', 'deadbug']);
  await end(b);
});

check('X2 a clip for an exercise with its own pictures: the clip goes, those pictures show; and the other way round', async () => {
  const b = await start(); tap(page(b), /^See swaps$/); pick('Plank'); await show();
  assert.strictEqual(showing(b), null); assert.strictEqual(page(b).querySelectorAll('.gv-session-cycle-img').length, 2); assert.strictEqual(imgs.live.length, 0);
  tap(page(b), /^Undo/); await show(); assert.deepStrictEqual(showing(b), ['Dead Bug', 'deadbug']);
  await end(b);
  const c = await start('Plank'); assert.strictEqual(showing(c), null);
  tap(page(c), /^See swaps$/); pick('Side Plank'); await show(); assert.deepStrictEqual(showing(c), ['Side Plank', 'sideplank']);
  await end(c);
});

check('X3 the first clip arrives only after the swap: it is not shown', async () => {
  net.mode = 'wait';
  const b = await start(); assert.strictEqual(net.waiting.length, 1); assert.strictEqual(showing(b), null);
  tap(page(b), /^See swaps$/); await show(); pick('Side Plank'); await show();
  net.waiting[0](); await settle(); assert.strictEqual(showing(b), null, 'still waiting for its own');
  net.waiting[net.waiting.length - 1](); await settle(); assert.deepStrictEqual(showing(b), ['Side Plank', 'sideplank']);
  await end(b);
});

check('X4 full screen after a swap plays the new movement', async () => {
  const b = await start(); tap(page(b), /^See swaps$/); pick('Side Plank'); await show();
  H.click(page(b).querySelector('.gv-session-frame')); await settle();
  const m = H.modals[H.modals.length - 1], c = m.contentEl.querySelector('canvas');
  assert.strictEqual(m.contentEl.querySelector('.gv-mv-title').textContent, 'Side Plank'); assert.strictEqual(c.getAttribute('aria-label'), 'Side Plank');
  assert.ok(/sideplank/.test(drawn.filter(d => d[0] === c).pop()[3]));
  m.close(); await end(b);
});

check('X5 the swap list opens and closes over a clip: nothing downloaded for its rows, one clip still up', async () => {
  const b = await start(); const asked = net.asked.length;
  tap(page(b), /^See swaps$/); await show();
  assert.ok(sheet().contentEl.querySelectorAll('.gv-swap-row').length >= 2); assert.strictEqual(net.asked.length, asked);
  sheet().close(); await show();
  assert.deepStrictEqual(showing(b), ['Dead Bug', 'deadbug']); assert.strictEqual(imgs.live.length, 1);
  await end(b);
});

check('X6 the pain check after a skip: the next exercise\'s clip is up, the question is answered, and a swap from it shows the right movement', async () => {
  const b = await start('Side Plank'); tap(page(b), /^Skip this exercise$/); await show();
  assert.deepStrictEqual(showing(b), ['Bird Dog', 'birddog']);
  tap(page(b), /Felt pain in/); await show();
  assert.ok(pain()); assert.deepStrictEqual(showing(b), ['Bird Dog', 'birddog'], 'the clip stays under the sheet');
  tap(pain().contentEl, /^Not sure where$/); tap(pain().contentEl, /^7/); await settle();
  tap(pain().contentEl, /^See swaps$/); await show();
  assert.strictEqual((b.ctx.state.logDraft.pain || []).map(r => r.exercise + r.score).join(), 'Side Plank7');
  pick('Dead Bug'); await show();
  assert.deepStrictEqual(showing(b), ['Dead Bug', 'deadbug']); assert.strictEqual(imgs.live.length, 1);
  await end(b);
});

X.run('exercise clips and swaps');
