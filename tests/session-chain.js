'use strict';
/* SHARED BY THE L2 SESSION GUARDS (not a *.test.cjs, so the runner does not execute it).

   The real screens are built by the real controller on the fake DOM (tests/live-session-harness.js).
   The cascade (tests/css-cascade.js) needs, for one element, the chain of its ancestors as
   { tag, classes, attrs } records. This turns a node of the fake DOM into that chain, from the
   child of main.gv-page down to the node, and resolves a property for it in a skin, theme and width. */
const cx = require('./css-cascade.js');

const describe = n => ({ tag: n.tag, classes: new Set([...n.classList]), attrs: Object.assign({}, n.attrs), state: {} });

/* the chain of `node` below `page` (the main.gv-page node), outermost first */
function chainBelow(page, node) {
  const out = [];
  for (let n = node; n && n !== page; n = n.parentNode) out.unshift(describe(n));
  return out;
}

/* the full chain for a skin / theme / width */
function fullChain(page, node, o) {
  return cx.appChain({ theme: o.theme, skin: o.skin, narrow: !!o.phone, host: o.phone ? ['is-phone', 'is-mobile'] : [] }, ...chainBelow(page, node));
}

/* a property's winning declaration for `node`, walking up for the properties that inherit */
function resolved(page, node, prop, o, rules) {
  const chain = fullChain(page, node, o);
  const inheritsProp = prop === 'text-transform' || prop === 'font-style' || prop === 'letter-spacing';
  if (!inheritsProp) return cx.computed(chain, prop, rules);
  for (let end = chain.length; end >= 1; end--) {
    const hit = cx.declarationsFor(chain.slice(0, end), [prop], rules)[0];
    if (hit && hit.decl.value !== 'inherit') return { value: hit.decl.value, rule: hit.rule, chain: chain.slice(0, end) };
  }
  return null;
}

/* px of a resolved length (`var(--gv-fs-15)`, `44px`, ...), or null when nothing declares it */
function px(page, node, prop, o, rules, vw) {
  const r = resolved(page, node, prop, o, rules);
  if (!r) return null;
  return cx.pxOf(r.value, vw || (o.phone ? 375 : 900), { chain: r.chain, rules });
}

module.exports = { describe, chainBelow, fullChain, resolved, px };
