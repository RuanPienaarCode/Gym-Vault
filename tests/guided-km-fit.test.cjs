'use strict';
/* EDITORIAL'S GUIDED KM FIELD (fix/editorial-guided-km), after fix/log-320-leftovers.

   That fix gave the LOG screen's km box room for six characters in Editorial
   (24px Anton: "100.25" is 60.9px of type), as a rule scoped to `.gv-log-set`.
   The guided screen draws the same field (page-session.js distanceBody) and its
   own comment in styles.css says the two renderers match px-for-px; it was left
   at the 66px narrow box (58px of room), so "100.25" was still cut there.
   Measured in Chromium with Obsidian's app.css: log km box 73.2px, guided 66px.

   The rule is now one rule for the km class, wherever it is drawn, and the guided
   km field carries that class. Its minutes field and the weight field do not.

   The chains below are built from the classes the real renderers put on the DOM
   (the live harness), not typed by hand, so a renderer that drops the class fails
   here too.

   Named cases:
     K1  the guided km field carries the log km box's class; the minutes field does not
     K2  in Editorial, light and dark, the guided km field gets the log km box's min-width
     K3  outside Editorial the guided km field is as it was (no min-width)
     K4  the guided minutes field and the guided weight field are unchanged in every style */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const THEMES = ['light', 'dark'];
const PHONE = ['is-mobile', 'is-phone'];
const all = cx.load();
const WIDTH_MEDIA = /^@media\s*\(\s*(max|min)-width\s*:\s*(\d+)px\s*\)$/;
const atWidth = width => all.map(r => {
  const m = r.media && WIDTH_MEDIA.exec(r.media);
  if (!m) return r;
  const meets = m[1] === 'max' ? width <= Number(m[2]) : width >= Number(m[2]);
  return meets ? Object.assign({}, r, { media: null }) : r;
});
const WIDTHS = [[320, atWidth(320)], [375, atWidth(375)], [414, atWidth(414)], [1280, atWidth(1280)]];

/* The rendered element and its ancestors up to (not including) the page, as cascade specs. */
const specOf = n => n.tag + [...n._cls].map(c => '.' + c).join('') + (n.attrs.type ? `[type=${n.attrs.type}]` : '');
const innerChain = input => {
  const out = [];
  for (let n = input; n && n.nodeType === 1 && !n._cls.has('gv-page'); n = n.parentNode) out.unshift(specOf(n));
  return out;
};

/* Boot a plan, open it on `screen` ('guided' or 'log'), return the inputs found by aria-label prefix. */
async function rendered(screen, planLine, exercise, labels) {
  const b = await H.boot({ planBody: `## D (any)\n\n- ${planLine}\n`, exercises: [exercise], workouts: [], settings: { soundMode: 'silent', guideRestSeconds: 0 } });
  const plan = b.ctx.activePlan();
  if (screen === 'log') b.ctx.startLog(plan, plan.model.days[0]);
  else {
    b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    H.advance(6000);
  }
  const inputs = H.page(b.ctx).querySelectorAll('input');
  const out = {};
  for (const [key, prefix] of Object.entries(labels)) {
    const i = inputs.find(x => String(x.getAttribute('aria-label') || '').startsWith(prefix));
    assert.ok(i, `${screen}: no input labelled "${prefix}..." (have: ${inputs.map(x => x.getAttribute('aria-label')).join(' | ')})`);
    out[key] = { node: i, inner: innerChain(i) };
  }
  H.killProcess();
  return out;
}

const chainFor = (skin, theme, inner) => cx.appChain({ theme, skin, narrow: true, host: PHONE }, ...inner);
const minWidth = (skin, theme, inner, rules) => { const h = cx.computed(chainFor(skin, theme, inner), 'min-width', rules); return h ? h.value : 'none'; };
const width = (skin, theme, inner, rules) => { const h = cx.declarationsFor(chainFor(skin, theme, inner), ['width'], rules)[0]; return h ? h.decl.value : 'none'; };
const every = (skins, fn) => { const bad = []; for (const [w, rules] of WIDTHS) for (const skin of skins) for (const theme of THEMES) { const m = fn(skin, theme, rules); if (m) bad.push(`${w}px ${skin}/${theme}: ${m}`); } return bad; };

(async () => {
  const RUN = H.ex('Easy Run', { unit: 'km' });
  const guidedRun = await rendered('guided', 'Easy Run | 2 x 5 km', RUN, { km: 'Distance in kilometres', min: 'Minutes' });
  const logRun = await rendered('log', 'Easy Run | 2 x 5 km', RUN, { km: 'Distance in kilometres', min: 'Minutes' });
  const guidedLift = await rendered('guided', 'Bench Press | 3 x 5 @ 60kg', H.ex('Bench Press'), { weight: 'Weight' });

  await check('K1 the guided km field carries the log km box\'s class; the minutes field does not', async () => {
    const km = guidedRun.km.node, min = guidedRun.min.node;
    assert.ok(logRun.km.node.classList.contains('gv-set-input-distance'), 'the log km box lost its class');
    assert.ok(km.classList.contains('gv-set-input-distance'), `the guided km field is "${km.className}", wants gv-set-input-distance`);
    assert.ok(!min.classList.contains('gv-set-input-distance'), 'the guided minutes field must not carry the km class');
    assert.ok(km.classList.contains('gv-set-input') && km.classList.contains('gv-session-distance'), 'the guided km field keeps its old classes');
    assert.strictEqual(km.getAttribute('placeholder'), 'km', 'placeholder unchanged');
  });

  await check('K2 in Editorial, light and dark, the guided km field gets the log km box\'s min-width', async () => {
    const bad = every(['editorial'], (skin, theme, rules) => {
      const log = minWidth(skin, theme, logRun.km.inner, rules), guided = minWidth(skin, theme, guidedRun.km.inner, rules);
      if (!/^calc\(/.test(log)) return `the log km box has min-width ${log}, wants its six-character calc()`;
      return guided === log ? null : `guided km min-width ${guided}, log km box ${log}`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('K3 outside Editorial the guided km field is as it was (no min-width)', async () => {
    const bad = every(['apex', 'lockin', 'floor', 'calm'], (skin, theme, rules) => {
      const v = minWidth(skin, theme, guidedRun.km.inner, rules);
      return v === 'none' || /^0(px)?$/.test(v) ? null : `min-width ${v}`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('K4 the guided minutes field and the guided weight field are unchanged in every style', async () => {
    /* The minutes field is the 66px narrow box everywhere. The weight field has its own size per style
       (Apex and Lock In set it in ch), so for it the check is that the km rule never reaches it, and that
       in Editorial it is still the 66px narrow box with no min-width. */
    const hit = (skin, theme, inner, prop, rules) => cx.declarationsFor(chainFor(skin, theme, inner), [prop], rules)[0];
    const bad = every(SKINS, (skin, theme, rules) => {
      const out = [];
      const mmw = minWidth(skin, theme, guidedRun.min.inner, rules), mw = width(skin, theme, guidedRun.min.inner, rules);
      if (mmw !== 'none') out.push(`minutes min-width ${mmw}`);
      if (mw !== '66px') out.push(`minutes width ${mw}, was 66px`);
      for (const prop of ['width', 'min-width']) {
        const h = hit(skin, theme, guidedLift.weight.inner, prop, rules);
        if (h && /gv-set-input-distance/.test(h.rule.selector)) out.push(`weight ${prop} comes from the km rule (${h.rule.selector})`);
      }
      if (skin === 'editorial') {
        const wmw = minWidth(skin, theme, guidedLift.weight.inner, rules), ww = width(skin, theme, guidedLift.weight.inner, rules);
        if (wmw !== 'none') out.push(`weight min-width ${wmw}`);
        if (ww !== '66px') out.push(`weight width ${ww}, was 66px`);
      }
      return out.length ? out.join('; ') : null;
    });
    assert.deepStrictEqual(bad, []);
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    else console.log(`  ok   ${name}`);
  }
  if (failed) { console.log(`guided km fit: ${failed} of ${results.length} FAILED`); process.exitCode = 1; }
  else console.log(`guided km fit OK (${results.length} checks)`);
})();
