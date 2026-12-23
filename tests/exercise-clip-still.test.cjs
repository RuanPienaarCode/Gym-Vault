'use strict';
/* A LIST SHOWS A STILL FROM THE CLIP WHEN THE EXERCISE HAS NO PICTURE: the exercise list, a plan's day, the plan cards, the
   workout builder and the swap sheet, on the real pages.

   L1  no picture and a stored sheet: the clip's still frame, the right body and theme, in every list
   L2  no picture and no stored sheet (or one cut short): the type icon, and nothing is ever downloaded
   L3  a sheet that will not draw: the icon, never a broken picture, and the next one still gets its turn
   L4  a note with its own picture is as it was, and no sheet is opened for it
   L5  memory: one sheet at a time, none held afterwards, and a sheet already drawn from is not opened again
   L6  the page turns dark or light while a list is open: the still follows; leaving the page stops that
   L7  a long list opens a sheet only for the rows near the screen */
const assert = require('node:assert');
const path = require('node:path');
const X = require('./clip-harness.js');
const { H, net, imgs, drawn, theme, settle, check } = X;
const C = require(path.join(H.SRC, 'exercise-clips'));
const { openBuilder } = require(path.join(H.SRC, 'workout-builder'));
/* Obsidian puts a sheet in the page before it opens; the shared stub does not. */
const { Modal } = require('obsidian'), open0 = Modal.prototype.open;
Modal.prototype.open = function () { this.modalEl.appendChild(this.contentEl); H.docRoot().appendChild(this.modalEl); open0.call(this); };

const OWN = 'https://example.invalid/own.jpg';
const SUIT = 'Kettlebell Suitcase Carry';
const PLAN = `## Day A (any)\n\n- ${SUIT} | 3 x 40\n- Plank | 2 x 30s\n`;
const lib = () => [H.ex(SUIT, { type: 'cardio' }), H.ex('Plank', { unit: 'seconds', image: OWN }), H.ex('Curl')];

/* Put sheets in the vault as the store keeps them: 'suitcase-male-dark'. `short` leaves that many bytes off the end. */
function keep(vault, names, short) {
  for (const n of names) {
    const [key, body, th] = n.split('-'), p = `Gym/Attachments/Exercise clips/${n}.${C.CLIPS_VERSION}.webp`;
    vault.files.set(p, { path: p, stat: { size: C.CLIPS[key].bytes[`${body}-${th}`] - (short || 0) } });
  }
}
let vaults = 0;
async function boot(o) {
  const vault = X.vault(), id = ++vaults;
  vault.getResourcePath = f => `app://vault-${id}/${f.path}`;   // Obsidian's address of a file is never another file's
  keep(vault, o.kept || [], o.short);
  const b = await H.boot({ exercises: o.exercises || lib(), planBody: o.plan || PLAN, settings: Object.assign({ skin: 'apex' }, o.settings || {}), app: { vault, metadataCache: { on: () => ({}), getFirstLinkpathDest: () => null } } });
  b.vault = vault;
  return b;
}
const one = (root, sel, re) => { const n = root.querySelectorAll(sel).find(x => re.test(x.textContent) || re.test(x.getAttribute('aria-label') || '')); assert.ok(n, `no ${sel} for ${re}`); return n; };

/* Each list: open it, and find the slot of the exercise named. */
const LISTS = {
  'exercise list': b => { b.ctx.nav('exercises'); return re => one(H.page(b.ctx), '.gv-exl-row', re).querySelector('.gv-exl-pic'); },
  'plan day': b => {
    b.ctx.nav('plans', { plan: 'Synthetic Plan' });
    const head = H.page(b.ctx).querySelectorAll('.gv-plan-rowhead')[0];
    if (!H.page(b.ctx).querySelector('.gv-plan-ex')) H.click(head);
    return re => one(H.page(b.ctx), '.gv-plan-ex', re).querySelector('.gv-plan-slot');
  },
  'workout builder': b => { const m = openBuilder(b.ctx, {}); return re => one(m.contentEl, '.gv-exl-row', re).querySelector('.gv-exl-pic'); },
};
const stillIn = slot => slot.querySelector('canvas');
/* the sheet frames read (a copy of the small picture has no address) */
const reads = () => drawn.filter(d => d[3]);
const iconShows = slot => !slot.querySelector('.gv-still-on') && !slot.classList.contains('gv-still-on') && !stillIn(slot) && !slot.querySelector('img');

for (const [where, open] of Object.entries(LISTS)) {
  check(`L1 ${where}: the still frame of the stored sheet`, async () => {
    const b = await boot({ kept: ['suitcase-male-dark'] }), slot = open(b); await settle();
    assert.ok(stillIn(slot(/Suitcase/)), 'a picture in the slot');
    assert.strictEqual(reads().length, 1);
    assert.match(reads()[0][3], /suitcase-male-dark\./);
    assert.strictEqual(X.frameOf(C.CLIPS.suitcase, reads()[0]), C.CLIPS.suitcase.still);
    assert.strictEqual(net.asked.length, 0);
  });
  check(`L2 ${where}: no stored sheet, or half of one: the icon, and no download`, async () => {
    for (const o of [{}, { kept: ['suitcase-male-dark'], short: 9 }, { kept: ['suitcase-male-light', 'suitcase-female-dark'] }]) {
      const b = await boot(o), slot = open(b); await settle();
      assert.ok(iconShows(slot(/Suitcase/)), JSON.stringify(o));
      assert.strictEqual(net.asked.length, 0); assert.strictEqual(reads().length, 0);
    }
  });
  check(`L3 ${where}: a sheet that will not draw leaves the icon`, async () => {
    for (const mode of ['broken', 'short']) {
      imgs.mode = mode;
      const b = await boot({ kept: ['suitcase-male-dark'] }), slot = open(b); await settle();
      assert.ok(iconShows(slot(/Suitcase/)), mode); assert.strictEqual(imgs.live.length, 0); assert.strictEqual(net.asked.length, 0);
    }
  });
  check(`L4 ${where}: a note's own picture is as it was`, async () => {
    const b = await boot({ kept: ['suitcase-male-dark'], exercises: [H.ex(SUIT, { image: OWN }), H.ex('Plank', { image: OWN })] }), slot = open(b); await settle();
    assert.strictEqual(slot(/Suitcase/).querySelector('img').getAttribute('src'), OWN);
    assert.strictEqual(stillIn(slot(/Suitcase/)), null); assert.strictEqual(reads().length, 0);
  });
  check(`L6 ${where}: the still follows the page's theme, and goes back to the icon for a theme with no sheet`, async () => {
    const b = await boot({ kept: ['suitcase-male-dark', 'suitcase-male-light'] }), slot = open(b); await settle();
    theme(false); await settle();
    assert.match(reads().pop()[3], /suitcase-male-light\./); assert.strictEqual(slot(/Suitcase/).querySelectorAll('canvas').length, 1);
    b.vault.files.delete(`Gym/Attachments/Exercise clips/suitcase-male-dark.${C.CLIPS_VERSION}.webp`);
    theme(true); await settle(); assert.ok(iconShows(slot(/Suitcase/)));
  });
}

check('L1 the other body, on a light page', async () => {
  theme(false);
  const b = await boot({ kept: ['suitcase-female-light', 'suitcase-male-light'], settings: { exerciseBody: 'female' } }), slot = LISTS['exercise list'](b); await settle();
  assert.ok(stillIn(slot(/Suitcase/))); assert.match(reads()[0][3], /suitcase-female-light\./);
});

check('L1 a plan card: a note\'s picture first, whatever the order; with none in the plan, the first still', async () => {
  const card = b => { b.ctx.nav('plans'); return one(H.page(b.ctx), '.gv-plan-card', /Synthetic/).querySelector('.gv-plan-slot'); };
  let b = await boot({ kept: ['suitcase-male-dark'] }), slot = card(b); await settle();
  assert.ok(slot.querySelector('img'), 'Plank\'s own picture, as before'); assert.strictEqual(stillIn(slot), null);
  b = await boot({ kept: ['suitcase-male-dark'], exercises: [H.ex(SUIT), H.ex('Plank')], plan: `## Day A (any)\n\n- Plank | 3 x 10\n- ${SUIT} | 3 x 40\n` }); slot = card(b); await settle();
  assert.ok(stillIn(slot)); assert.strictEqual(slot.querySelector('img'), null);
  b = await boot({ exercises: [H.ex(SUIT), H.ex('Plank')] }); slot = card(b); await settle(); assert.ok(iconShows(slot));
});

check('L1 the swap sheet: an offered exercise with no picture shows its still', async () => {
  const E = (n, d) => H.ex(n, { pattern: 'trunk', difficulty: d, explosive: false });
  const b = await boot({ kept: ['sideplank-male-dark'], exercises: [E('Dead Bug', 1), E('Side Plank', 2), E('Bird Dog', 1)] });
  const { openSwap } = require(path.join(H.SRC, 'swap-ui'));
  const entry = { exercise: 'Dead Bug', sets: [{ done: false }] };
  openSwap({ ctx: b.ctx, draft: { date: '2026-12-01', entries: [entry] }, entry, because: 'other', onDone() {} }); await settle();
  const m = H.modals.filter(x => x.modalEl && x.modalEl._cls.has('gv-sheet-swap')).pop();
  assert.ok(stillIn(one(m.contentEl, '.gv-swap-row', /Side Plank/))); assert.ok(iconShows(one(m.contentEl, '.gv-swap-row', /Bird Dog/)));
  assert.strictEqual(net.asked.length, 0);
  m.close(); assert.strictEqual(X.observers.filter(o => o.connected).length, 0);
});

check('L3 one sheet that never answers does not hold up the rest', async () => {
  const b = await boot({ kept: ['deadbug-male-dark', 'sideplank-male-dark'], exercises: [H.ex('Dead Bug'), H.ex('Side Plank')] });
  const make = H.document.createElement;
  H.document.createElement = t => { const n = make(t); if (t === 'img') { H.document.createElement = make; Object.defineProperty(n, 'onload', { get: () => null, set() {} }); } return n; };
  const slot = LISTS['exercise list'](b); await settle();
  assert.strictEqual(reads().length, 0, 'still waiting for the first');
  H.advance(11000); await settle();
  assert.ok(iconShows(slot(/Dead Bug/))); assert.ok(stillIn(slot(/Side Plank/)));
});

check('L5 one sheet in memory at a time, none afterwards, and a second visit opens none', async () => {
  const names = Object.values(C.CLIPS);
  const b = await boot({ kept: names.map(c => `${c.key}-male-dark`), exercises: names.map(c => H.ex(c.name)) });
  let most = 0; const push = imgs.live.push; imgs.live.push = function (x) { const n = push.call(this, x); most = Math.max(most, n); return n; };
  try {
    b.ctx.nav('exercises'); for (let i = 0; i < 10; i++) await settle();
    assert.strictEqual(H.page(b.ctx).querySelectorAll('canvas').length, names.length);
    assert.strictEqual(most, 1); assert.strictEqual(imgs.live.length, 0);
    const before = reads().length; assert.strictEqual(before, names.length);
    b.ctx.nav('dashboard'); b.ctx.nav('exercises');
    assert.strictEqual(H.page(b.ctx).querySelectorAll('canvas').length, names.length, 'there at once: a redraw does not flicker'); await settle();
    assert.strictEqual(reads().length, before);
    for (const c of H.page(b.ctx).querySelectorAll('canvas')) assert.ok(Math.max(+c.getAttribute('width'), +c.getAttribute('height')) <= 216, 'a small picture, not a full frame');
  } finally { delete imgs.live.push; }
});

check('L5 a page left before its turn opens nothing', async () => {
  const b = await boot({ kept: ['suitcase-male-dark'] });
  b.ctx.nav('exercises'); b.ctx.nav('dashboard'); await settle();
  assert.strictEqual(reads().length, 0); assert.strictEqual(imgs.live.length, 0);
});

check('L6 leaving a list stops watching the theme', async () => {
  const b = await boot({ kept: ['suitcase-male-dark'] });
  for (const go of [['exercises'], ['plans', { plan: 'Synthetic Plan' }], ['plans']]) {
    b.ctx.nav(...go); await settle(); b.ctx.rerender(); await settle();
    assert.ok(X.observers.filter(o => o.connected).length <= 1, 'a redraw does not add one');
    b.ctx.nav('dashboard'); await settle();
    assert.strictEqual(X.observers.filter(o => o.connected).length, 0, go[0]);
  }
});

check('L7 only the rows near the screen open a sheet; a plan\'s day waits the same way', async () => {
  const seen = [];
  global.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.nodes = []; seen.push(this); } observe(n) { this.nodes.push(n); } unobserve(n) { this.nodes = this.nodes.filter(x => x !== n); } disconnect() { this.nodes = []; } };
  try {
    for (const where of ['exercise list', 'plan day']) {
      drawn.length = 0;
      const b = await boot({ kept: ['suitcase-male-dark', 'deadbug-male-light'], settings: { exerciseBody: 'male' } }), slot = LISTS[where](b); await settle();
      assert.strictEqual(stillIn(slot(/Suitcase/)), null, `${where}: nothing yet`);
      const io = seen.find(i => i.nodes.includes(slot(/Suitcase/))); assert.ok(io, `${where}: watched`);
      io.cb([{ target: slot(/Suitcase/), isIntersecting: true }]); await settle();
      assert.ok(stillIn(slot(/Suitcase/)), where);
    }
  } finally { delete global.IntersectionObserver; }
});

/* ---- from the review ---- */
const SEARCH = {
  'workout builder': () => { const m = H.modals[H.modals.length - 1]; return q => { m.q = q; m.refreshList(); }; },
  'exercise list': b => { const n = H.page(b.ctx).querySelector('.gv-search'); return q => { n.value = q; H.fire(n, 'input'); }; },
};
for (const where of Object.keys(SEARCH)) check(`R1 ${where}: a row searched away before its turn, or while the theme turned, is right when it comes back`, async () => {
  const b = await boot({ kept: ['suitcase-male-dark'] }), slot = LISTS[where](b), search = SEARCH[where](b);
  search('zzz'); await settle(); assert.strictEqual(reads().length, 0);
  search(''); await settle(); assert.ok(stillIn(slot(/Suitcase/)));
  keep(b.vault, ['suitcase-male-light']); search('zzz'); theme(false); search(''); await settle();
  assert.ok(stillIn(slot(/Suitcase/))); assert.match(reads().pop()[3], /suitcase-male-light\./);
});

check('R2 plan cards a search threw away are left alone when the theme turns', async () => {
  const b = await boot({ kept: ['suitcase-male-dark', 'suitcase-male-light'], exercises: [H.ex(SUIT), H.ex('Plank')] });
  b.ctx.nav('plans'); await settle();
  const search = H.page(b.ctx).querySelectorAll('input').find(n => /plans/i.test(n.getAttribute('aria-label') || n.getAttribute('placeholder') || '')), gone = H.page(b.ctx).querySelector('.gv-plan-slot');
  for (const q of ['s', 'sy', 'syn']) { search.value = q; H.fire(search, 'input'); } await settle();
  assert.strictEqual(gone.isConnected, false); assert.ok(stillIn(H.page(b.ctx).querySelector('.gv-plan-slot')));
  theme(false); await settle(); const before = drawn.length;
  theme(true); await settle(); assert.strictEqual(drawn.length - before, 1, 'one copy for the one card in the page');
});

check('R3 a sheet that hangs in a list does not stop the exercise page from opening it afresh', async () => {
  const b = await boot({ kept: ['deadbug-male-dark'], exercises: [H.ex('Dead Bug')] });
  const make = H.document.createElement;
  H.document.createElement = t => { const n = make(t); if (t === 'img') { H.document.createElement = make; Object.defineProperty(n, 'onload', { get: () => null, set() {} }); } return n; };
  LISTS['exercise list'](b); await settle(); assert.strictEqual(imgs.live.length, 1);
  H.advance(11000); await settle(); assert.strictEqual(imgs.live.length, 0, 'let go at once');
  b.ctx.nav('exercise', { exercise: 'Dead Bug' }); X.see(); await settle();
  assert.ok(H.page(b.ctx).querySelector('.gv-clip-stage canvas') || H.page(b.ctx).querySelectorAll('canvas').length, 'the clip plays'); assert.strictEqual(net.asked.length, 0);
});

check('R4 a plan card opened with no sheet for this theme finds one when the theme turns', async () => {
  const b = await boot({ kept: ['sideplank-male-light'], exercises: [H.ex(SUIT), H.ex('Side Plank')], plan: `## Day A (any)\n\n- ${SUIT} | 3 x 40\n- Side Plank | 3 x 10\n` });
  b.ctx.nav('plans'); const slot = () => one(H.page(b.ctx), '.gv-plan-card', /Synthetic/).querySelector('.gv-plan-slot'); await settle();
  assert.ok(iconShows(slot())); theme(false); await settle(); assert.ok(stillIn(slot()));
});

check('R5 a sheet that will not draw is not opened again on every redraw, and is tried again later', async () => {
  const b = await boot({ kept: ['suitcase-male-dark'] }); let opened = 0;
  const push = imgs.live.push; imgs.live.push = function (x) { opened++; return push.call(this, x); };
  try {
    imgs.mode = 'broken'; const slot = LISTS['exercise list'](b); await settle(); assert.strictEqual(opened, 1);
    for (let i = 0; i < 3; i++) { b.ctx.rerender(); await settle(); } assert.strictEqual(opened, 1);
    imgs.mode = 'ok'; H.advance(61000); b.ctx.rerender(); await settle(); assert.ok(stillIn(slot(/Suitcase/)));
  } finally { delete imgs.live.push; }
});

check('R6 a bad sheet several slots wait for is opened once, not once for each', async () => {
  const day = d => `## Day ${d} (any)\n\n- ${SUIT} | 3 x 40\n- ${SUIT} | 2 x 40\n- ${SUIT} | 1 x 40\n`;
  const b = await boot({ kept: ['suitcase-male-dark'], exercises: [H.ex(SUIT)], plan: day('A') }); let opened = 0;
  const push = imgs.live.push; imgs.live.push = function (x) { opened++; return push.call(this, x); };
  try { imgs.mode = 'broken'; LISTS['plan day'](b); await settle(); assert.strictEqual(H.page(b.ctx).querySelectorAll('.gv-plan-ex').length, 3); assert.strictEqual(opened, 1); } finally { delete imgs.live.push; }
});

check('R7 the theme turning there and back before the first sheet is open leaves one still', async () => {
  const b = await boot({ kept: ['suitcase-male-dark', 'suitcase-male-light'] }), slot = LISTS['exercise list'](b);
  theme(false); theme(true); await settle();
  assert.strictEqual(slot(/Suitcase/).querySelectorAll('canvas').length, 1);
});

X.run('clip stills in lists');
