'use strict';
/* THE LIVE SET IS READ AT ARM'S LENGTH (refinement L2, 8 Dec 2026).

   Mid-set the phone is on the floor or in a hand a metre away, and the lines that mattered
   (the set counter at 12, the PB figures at 12-13, the field labels at 12, the rest label at 12)
   could not be read from there. Every line of the live screens, the set, the weighted set, the
   hold and the rest, is now at the 15 token or larger, in every skin, both themes, wide and phone.

   The only text allowed under 15 is a TRUE UPPERCASE CAPTION: it sits at no less than 12, it is
   uppercase by its own rule, and it is on the short list below, each with the reason. Anything
   else under 15 fails, named with the rule that set it.

   Two halves, so a failure says which:
     1  the REAL screens (tests/live-session-harness.js drives the real controller and the real
        guided session) are walked, and every element that carries text gets the chain of its
        ancestors, which is what the cascade needs;
     2  tests/css-cascade.js resolves font-size and text-transform for that chain over the real
        stylesheet (specificity, then source order), per skin, theme and width.

   Numerals that fit their box (the big count, the rest clock, the dial figure) size themselves by
   the box, not by the scale: they are display figures, not lines to read, and keep their fit logic
   (tests/rc-fit.test.cjs and friends). They are skipped by class, named below. Typing fields are not
   text nodes; their 16px is pinned by tests/ios-input-zoom.test.cjs. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const cx = require('./css-cascade.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

/* A true uppercase caption: <= 12 is allowed here and only here. */
const CAPTIONS = {
  'gv-pb-target-kicker': 'Apex "PB target": a kicker over a 32px figure, on a slab, uppercase by design (live-chrome.js)',
};
/* Fit-to-box numerals and decorative figures: not lines to read. */
const NUMERALS = new Set([
  'gv-session-count', 'gv-rc-count', 'gv-timed-count', 'gv-session-rest-clock', 'gv-dial-value', 'gv-live-weightval',
]);
const FLOOR_PX = 15;

const SKINS = ['apex', 'lockin', 'calm', 'floor', 'editorial'];
const PLAN = '## D (any)\n\n- Push-ups | 3 x 10\n- Goblet Squat | 1 x 8 @ 20kg\n- Plank | 1 x 45s\n';

async function guided(skin) {
  const b = await H.boot({ planBody: PLAN, settings: { skin, soundMode: 'silent', guideRestSeconds: 90 } });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
}
const skipExercise = b => H.click(H.byLabel(H.page(b.ctx), 'Skip this exercise'));

/* The screens, in the order a person meets them. Each returns the page node to walk. */
const SCREENS = [
  ['the reps set', async skin => { const b = await guided(skin); return H.page(b.ctx); }],
  ['the weighted set', async skin => { const b = await guided(skin); skipExercise(b); H.advance(6000); return H.page(b.ctx); }],
  ['the hold', async skin => { const b = await guided(skin); skipExercise(b); H.advance(6000); skipExercise(b); H.advance(6000); return H.page(b.ctx); }],
  ['the rest', async skin => {
    const b = await guided(skin);
    const zone = H.page(b.ctx).querySelector('.gv-session-zone');
    for (let i = 0; i < 4; i++) { H.tapZone(zone); H.advance(800); }
    H.click(H.byText(H.page(b.ctx), 'Done'));
    assert.strictEqual(b.ctx.state.session.phase, 'resting', 'fixture: the rest screen');
    return H.page(b.ctx);
  }],
];

/* Every element with text of its own, with the chain of ancestors under main.gv-page. */
function textNodes(page) {
  const out = [];
  const desc = n => ({ tag: n.tag, classes: new Set([...n.classList]), attrs: Object.assign({}, n.attrs), state: {} });
  const walk = (n, chain) => {
    const mine = chain.concat([desc(n)]);
    const own = n.childNodes.filter(c => c.nodeType === 3 && c.text.trim()).map(c => c.text.trim()).join(' ');
    if (own && !['script', 'style', 'svg', 'path', 'input', 'textarea'].includes(n.tag)) out.push({ text: own, chain: mine, node: n });
    for (const c of n.childNodes) if (c.nodeType === 1 && c.tag !== 'svg') walk(c, mine);
  };
  for (const c of page.childNodes) if (c.nodeType === 1) walk(c, []);
  return out;
}
/* The stylesheet value an element would have, walking up for the properties that inherit. */
function inherited(chain, prop, rules) {
  for (let end = chain.length; end >= 1; end--) {
    const hit = cx.declarationsFor(chain.slice(0, end), [prop], rules)[0];
    if (hit && hit.decl.value !== 'inherit') return { value: hit.decl.value, rule: hit.rule };
  }
  return null;
}
const label = e => [e.tag, ...e.classes].join('.');

(async () => {
  const rules = cx.load();
  const seen = new Map();            /* skin -> screen -> [{text, chain}] */
  for (const skin of SKINS) {
    for (const [name, build] of SCREENS) {
      await check(`${skin}: ${name} draws text`, async () => {
        const page = await build(skin);
        const nodes = textNodes(page);
        assert.ok(nodes.length >= 4, `fixture: ${name} in ${skin} has only ${nodes.length} text nodes`);
        seen.set(`${skin}/${name}`, nodes);
      });
    }
  }

  let measured = 0;
  for (const skin of SKINS) {
    for (const theme of ['dark', 'light']) {
      for (const phone of [false, true]) {
        await check(`${skin}/${theme}${phone ? '/phone' : ''}: nothing read mid-set is under ${FLOOR_PX}px`, () => {
          const bad = [];
          for (const [name] of SCREENS) {
            for (const t of seen.get(`${skin}/${name}`) || []) {
              if (t.chain.some(e => e.classes.has('gv-session-count') || [...e.classes].some(k => NUMERALS.has(k)))) continue;
              const inner = t.chain;
              const full = cx.appChain({ theme, skin, narrow: phone, host: phone ? ['is-phone', 'is-mobile'] : [] }, ...inner.map(e => e));
              /* not drawn at all (display:none on the element or an ancestor): not read */
              let drawn = true;
              for (let end = 5; end <= full.length; end++) { const d = cx.computed(full.slice(0, end), 'display', rules); if (d && d.value === 'none') drawn = false; }
              if (!drawn) continue;
              const f = cx.computed(full, 'font-size', rules);
              let size;
              if (!f) size = 16;                       /* nothing in the plugin sets it: the host's body size (16 on a phone) */
              else {
                try { size = cx.pxOf(f.value, phone ? 414 : 900, { chain: f.chain, rules }); }
                catch (e) { bad.push(`${name}: "${t.text.slice(0, 30)}" has a font-size the guard cannot read (${f.value}): ${e.message}`); continue; }
              }
              measured++;
              if (size >= FLOOR_PX) continue;
              const cap = inner.map(e => [...e.classes].find(k => CAPTIONS[k])).find(Boolean);
              const tt = inherited(full, 'text-transform', rules);
              if (cap && size >= 12 && tt && tt.value === 'uppercase') continue;
              bad.push(`${name}: "${t.text.slice(0, 30)}" is ${size}px (${label(inner[inner.length - 1])}, from ${f ? f.rule.selector : 'host'})`);
            }
          }
          assert.deepStrictEqual(bad, [], `\n   ${bad.join('\n   ')}`);
        });
      }
    }
  }

  await check('the guard measured a real number of lines (it is not passing on an empty walk)', () => {
    assert.ok(measured > 500, `only ${measured} measurements`);
  });

  /* NEGATIVE CONTROL: the check must fail when a mid-set rule is put back to 12. Run it with
     GV_STYLES_CSS pointing at a copy that has the set counter at 12 (see the L2 report). */

  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  const failed = results.filter(([, e]) => e);
  if (failed.length) { console.error(`${failed.length} of ${results.length} live set readable cases failed`); process.exit(1); }
  console.log(`live set readable OK (${results.length} cases, ${measured} measured lines)`);
  process.exit(0);
})();
