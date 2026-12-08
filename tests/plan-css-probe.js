'use strict';
/* LENGTHS FROM THE CASCADE (refinement L4 guards: plans-card, plan-page-layout, plan-run-sheet).

   tests/css-cascade.js answers "which declaration wins for THIS element". The L4 guards also need the NUMBER a declaration comes to
   (a card's height is the sum of its box, a sticky bar's offset is minus the page's own padding), so this adds the little arithmetic the
   stylesheet uses for lengths: px, size tokens, calc() with + - *, max(), min(), and env(safe-area-inset-bottom, 0px) read as its
   fallback (a desktop pane, which is where the probes stand). Anything else throws, so a new unit cannot be skipped silently. */
const cx = require('./css-cascade.js');

const rules = cx.load();

function splitTop(text, test) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && test(text, i)) { out.push(cur); cur = ''; if (test.skip) i += test.skip - 1; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}
const ws = text => splitTop(text.trim(), (t, i) => /\s/.test(t[i])).filter(Boolean);
const commas = text => splitTop(text, (t, i) => t[i] === ',').map(s => s.trim());

/* "calc(32px + 0px)" / "max(a, b)" / "-24px" / "-1" -> a number (px, or a bare multiplier). */
function evalLen(text) {
  let s = String(text).trim().replace(/env\(\s*[^,()]+,\s*([^()]+)\)/g, '$1').replace(/env\(\s*[^,()]+\)/g, '0px');
  const fn = /^(calc|max|min)\(([\s\S]*)\)$/.exec(s);
  if (fn) {
    let depth = 0;
    for (let i = fn[1].length; i < s.length - 1; i++) { if (s[i] === '(') depth++; else if (s[i] === ')') depth--; if (depth === 0) throw new Error('plan-css-probe: more than one expression in ' + s); }
    if (fn[1] === 'calc') return sum(fn[2]);
    const vals = commas(fn[2]).map(evalLen);
    return fn[1] === 'max' ? Math.max(...vals) : Math.min(...vals);
  }
  if (s[0] === '(' && s[s.length - 1] === ')') return sum(s.slice(1, -1));
  const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(s);
  if (m) return Number(m[1]);
  throw new Error('plan-css-probe: cannot evaluate "' + text + '"');
}
function sum(text) {
  const parts = splitTop(text, (t, i) => (t[i] === ' ' && (t[i + 1] === '+' || t[i + 1] === '-') && t[i + 2] === ' ')).map(s => s.trim());
  /* splitTop drops the space before the operator; the operator itself stays at the start of the next part */
  let total = 0;
  parts.forEach((p, i) => {
    let sign = 1, body = p;
    if (i > 0) { sign = p[0] === '-' ? -1 : 1; body = p.slice(1).trim(); }
    total += sign * body.split(/\s\*\s/).map(f => evalLen(f)).reduce((a, b) => a * b, 1);
  });
  return total;
}

/* The element chain of one probe: a pane of `skin` in `theme`, `phone` adds the body classes of an iPhone, `narrow` the pane class. */
function chain(o, ...inner) {
  return cx.appChain({ theme: o.theme || 'dark', skin: o.skin || 'apex', host: o.host || (o.phone ? ['is-mobile', 'is-phone'] : []), narrow: o.narrow }, ...inner);
}
/* The value of `prop` on the last element of `ch`, tokens and var()s resolved; null when no rule sets it. */
function value(ch, prop) {
  const c = cx.computed(ch, prop, rules);
  return c ? cx.resolveVars(c.chain, c.value, rules).trim() : null;
}
/* A length in px; `fallback` when no rule sets the property. */
function len(ch, prop, fallback) {
  const v = value(ch, prop);
  if (v === null) { if (fallback === undefined) throw new Error('plan-css-probe: nothing sets ' + prop); return fallback; }
  return evalLen(v);
}
/* A 1-4 value box shorthand (margin, padding) as [top, right, bottom, left] in px ('auto' stays the string 'auto'). */
function box(ch, prop) {
  const v = value(ch, prop);
  if (v === null) return [0, 0, 0, 0];
  const p = ws(v).map(t => (t === 'auto' ? 'auto' : evalLen(t)));
  return [p[0], p[1] === undefined ? p[0] : p[1], p[2] === undefined ? p[0] : p[2], p[3] === undefined ? (p[1] === undefined ? p[0] : p[1]) : p[3]];
}
/* The width of a `border` shorthand ("1px solid var(--gv-line)"), 0 for none / 0. */
function border(ch, prop) {
  const v = value(ch, prop || 'border');
  if (v === null || /^(0|none)\b/.test(v)) return 0;
  return evalLen(ws(v)[0]);
}

module.exports = { rules, evalLen, chain, value, len, box, border, ws };
