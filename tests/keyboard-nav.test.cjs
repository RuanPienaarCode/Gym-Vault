'use strict';
/* THE BOTTOM TAB BAR GOES AWAY WITH THE KEYBOARD (iOS-safety review, 0.14.0).

   view.js already shrinks the app root to the visible viewport while the iOS
   soft keyboard is up. Apex and Lock In keep their tab bar at the BOTTOM of
   that root (a flex child), so it kept its ~56px and ate a quarter of a view
   the keyboard had already cut down: on the Log screen the set being typed
   into had barely any room. view.js now owns a root class, gv-kb, set while
   the keyboard is up; the stylesheet hides the bottom bar under it.

   Named cases:
     K1  keyboard opens: root gets gv-kb and the visible height; keyboard closes: both go
     K2  the threshold: a viewport 100px short is a toolbar, not a keyboard (no class)
     K3  a scroll event with the keyboard still up keeps the class (no flicker), a late resize drops it
     K4  teardown (onClose) removes the class and the height
     K5  the stylesheet hides .gv-nav under gv-kb for the Apex and Lock In bottom bars, and ONLY there
     K6  the unrelated focus-mode class is untouched by the keyboard class (they are two switches)

   THE WEB VIEW THAT SHRINKS WITH THE KEYBOARD (Ruan's iPhone, 23 Dec 2026). There window.innerHeight and the visual
   viewport shrink together, so their difference is 0 and K1's sum never sees the keyboard. The app itself says so on
   window (keyboardWillShow and friends, with keyboardHeight), and its own bottom bar goes by that too.
     K7  the app's event with a field focused: gv-kb, no height of ours (the pane is already right); the hide event ends it
     K8  a hardware keyboard (a short accessory bar, or none) leaves the bar alone
     K9  a keyboard opened outside Gym Vault leaves the bar alone
     K10 focus leaving brings the bar back; passing from one field to the next does not flicker it
     K10b the same with a keyboard that covers the page
     K11 closing the view drops the class, and a timer still running cannot put it back
     K12 a search box goes to the top, any other field to the middle, and only when the keyboard opens or the room changes
     K13 under gv-kb nothing is kept free for Obsidian's own bottom bar, in every look */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadSrc, makeRunner } = require('./gym-fake-vault');
const cx = require('./css-cascade.js');

const { GymView } = loadSrc('view.js');

function mk(innerHeight = 800) {
  const listeners = {};
  const vv = { height: innerHeight, offsetTop: 0, addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {} };
  const cls = new Set(['gv-app', 'gv-focus']);
  const on = {}, timers = [], inside = new Set();
  const listen = (t, f) => { (on[t] = on[t] || []).push(f); };
  const root = {
    addEventListener: listen,
    style: { height: '' },
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); return on; } },
    getBoundingClientRect: () => ({ top: 40 }),
    contains: n => inside.has(n),
  };
  global.window = Object.assign(global.window || {}, { visualViewport: vv, innerHeight, addEventListener: listen, setTimeout: f => timers.push(f), clearTimeout() {} });
  global.document = Object.assign(global.document || {}, { activeElement: null });
  const view = new GymView({}, {});
  view.contentEl = root;
  view.registerDomEvent = (t, ev, fn) => t.addEventListener(ev, fn);
  view.setupKeyboardViewport();
  const fire = (ev, height) => { if (height != null) vv.height = height; (listeners[ev] || []).forEach(f => f()); };
  /* One of the app's own keyboard events, a focus move, and the timers that were waiting. */
  const say = (ev, o) => (on[ev] || []).forEach(f => f(Object.assign({ type: ev }, o)));
  const tick = () => timers.splice(0).forEach(f => f());
  const field = (type = 'text') => { const n = { tagName: 'INPUT', type, moves: [], scrollIntoView(o) { this.moves.push(o.block); } }; inside.add(n); return n; };
  const focus = n => { const was = document.activeElement; document.activeElement = n; if (was) say('focusout'); if (n && inside.has(n)) say('focusin'); };
  const shrink = height => { global.window.innerHeight = height; fire('resize', height); };
  return { view, root, cls, fire, vv, say, tick, field, focus, shrink };
}

const { check, run } = makeRunner();

check('K1 keyboard opens: root gets gv-kb and the visible height; keyboard closes: both go', () => {
  const t = mk();
  assert.ok(!t.cls.has('gv-kb'), 'no class before any resize');
  t.fire('resize', 460);                                   // 340px keyboard
  assert.ok(t.cls.has('gv-kb'), 'gv-kb while the keyboard is up');
  assert.strictEqual(t.root.style.height, '420px', 'height = visible bottom - root top');
  t.fire('resize', 800);
  assert.ok(!t.cls.has('gv-kb'), 'gv-kb gone with the keyboard');
  assert.strictEqual(t.root.style.height, '');
});

check('K2 a viewport 100px short is a toolbar, not a keyboard', () => {
  const t = mk();
  t.fire('resize', 700);
  assert.ok(!t.cls.has('gv-kb'));
  assert.strictEqual(t.root.style.height, '');
});

check('K3 scroll with the keyboard still up keeps the class; a late resize drops it', () => {
  const t = mk();
  t.fire('resize', 460);
  t.fire('scroll');
  assert.ok(t.cls.has('gv-kb'), 'a viewport scroll must not flicker the bar back');
  t.fire('scroll', 800);
  assert.ok(!t.cls.has('gv-kb'));
});

check('K4 teardown removes the class and the height', () => {
  const t = mk();
  t.fire('resize', 460);
  assert.ok(t.cls.has('gv-kb'));
  t.view.teardownKeyboardViewport();
  assert.ok(!t.cls.has('gv-kb'), 'a closed view must not leave the class on a re-used root');
  assert.strictEqual(t.root.style.height, '');
});

check('K4b onClose runs that teardown', async () => {
  const t = mk();
  t.fire('resize', 460);
  assert.ok(t.cls.has('gv-kb'), 'fixture: the keyboard class is set before the close');
  t.view.appCtl = { keepDraft: () => 'none', stop() {} };
  await t.view.onClose();
  assert.ok(!t.cls.has('gv-kb'));
});

check('K6 the focus-mode class is a separate switch the keyboard never touches', () => {
  const t = mk();
  t.fire('resize', 460);
  assert.ok(t.cls.has('gv-focus'), 'gv-focus survived the keyboard opening');
  t.fire('resize', 800);
  assert.ok(t.cls.has('gv-focus'), 'and the keyboard closing');
});

check('K5 the stylesheet hides .gv-nav under gv-kb for the bottom-bar skins, and only there', () => {
  const rules = cx.load();
  const hide = rules.filter(r => /\bgv-kb\b/.test(r.selector) && /\.gv-nav\b/.test(r.selector));
  assert.ok(hide.length, 'no rule hides .gv-nav under .gv-kb');
  for (const theme of ['light', 'dark']) {
    const visible = (skin, extra, kb) => {
      const classes = ['gv-skin-' + skin, 'gv-accent-lime', 'gv-narrow'].concat(extra || [], kb ? ['gv-kb'] : []);
      const chain = cx.chainOf(['body.theme-' + theme + '.is-mobile.is-phone', 'div.workspace-leaf-content', 'div.view-content.gv-app.' + classes.join('.'), 'nav.gv-nav']);
      const hit = cx.declarationsFor(chain, ['display'], rules)[0];
      return !hit || hit.decl.value !== 'none';
    };
    for (const skin of ['apex', 'lockin']) {
      assert.ok(visible(skin, [], false), `${theme}/${skin}: the bar is visible without the keyboard`);
      assert.ok(!visible(skin, [], true), `${theme}/${skin}: the bottom bar is hidden while the keyboard is up`);
    }
    for (const skin of ['floor', 'editorial']) {
      assert.ok(visible(skin, [], true), `${theme}/${skin}: a top bar is none of this rule's business`);
    }
  }
});

check('K7 the web view shrinks: the app\'s own event sets gv-kb, and the hide event ends it', () => {
  const t = mk(896);
  t.focus(t.field());
  assert.ok(!t.cls.has('gv-kb'), 'focus alone is not a keyboard');
  t.say('keyboardWillShow', { keyboardHeight: 347 });
  t.shrink(549);
  t.say('keyboardDidShow', { keyboardHeight: 347 });
  assert.ok(t.cls.has('gv-kb'));
  assert.strictEqual(t.root.style.height, '', 'the pane is already cut to size');
  t.say('keyboardWillHide', {});
  t.shrink(896);
  assert.ok(!t.cls.has('gv-kb'));
});

check('K8 a hardware keyboard leaves the bar', () => {
  for (const o of [{ keyboardHeight: 55 }, { keyboardHeight: 0 }, { hasPhysicalKeyboard: true }]) {
    const t = mk(896);
    t.focus(t.field());
    t.say('keyboardWillShow', o);
    t.say('keyboardDidShow', o);
    assert.ok(!t.cls.has('gv-kb'), JSON.stringify(o));
  }
});

check('K9 a keyboard opened outside Gym Vault leaves the bar', () => {
  const t = mk(896);
  document.activeElement = { tagName: 'INPUT' };
  t.say('keyboardWillShow', { keyboardHeight: 347 });
  assert.ok(!t.cls.has('gv-kb'));
});

check('K10 focus leaving brings the bar back; field to field does not flicker it', () => {
  const t = mk(896), a = t.field(), b = t.field();
  t.focus(a);
  t.say('keyboardWillShow', { keyboardHeight: 347 });
  document.activeElement = null;                            // between two fields a browser reports no focus at all
  t.say('focusout');
  assert.ok(t.cls.has('gv-kb'), 'not dropped in the middle of the move');
  t.focus(b);
  t.tick();
  assert.ok(t.cls.has('gv-kb'));
  t.focus(null);
  t.tick();
  assert.ok(!t.cls.has('gv-kb'));
  t.focus(a);
  assert.ok(t.cls.has('gv-kb'), 'and the keyboard is still known when focus returns');
});

check('K10b a keyboard that covers the page: the bar comes back when focus leaves, the height with the keyboard', () => {
  const t = mk(800), a = t.field();
  t.focus(a);
  t.fire('resize', 460);
  assert.ok(t.cls.has('gv-kb'));
  t.focus(null);
  t.tick();
  assert.ok(!t.cls.has('gv-kb'));
  assert.strictEqual(t.root.style.height, '420px', 'cut for as long as the keyboard is there');
  t.focus(a);
  assert.ok(t.cls.has('gv-kb'));
});

check('K11 closing the view drops the class, and a late timer cannot put it back', () => {
  const t = mk(896), a = t.field();
  t.focus(a);
  t.say('keyboardWillShow', { keyboardHeight: 347 });
  t.say('focusout');
  assert.ok(t.cls.has('gv-kb'));
  t.view.teardownKeyboardViewport();
  t.tick();
  assert.ok(!t.cls.has('gv-kb'));
  assert.deepStrictEqual(a.moves, [], 'nor scroll a closed page');
});

check('K12 a search box goes to the top, another field to the middle, once per change', () => {
  for (const [type, block] of [['search', 'start'], ['number', 'center']]) {
    const t = mk(896), a = t.field(type), b = t.field(type);
    t.focus(a);
    t.say('keyboardWillShow', { keyboardHeight: 347 });
    t.tick();
    assert.deepStrictEqual(a.moves, [block], type);
    t.shrink(549);
    t.tick();
    assert.deepStrictEqual(a.moves, [block, block], type + ': again when the room changed');
    t.focus(b);
    t.tick();
    assert.deepStrictEqual(b.moves, [], type + ': a field tapped while the keyboard is up is already in sight');
  }
});

check('K13 under gv-kb nothing is kept free for Obsidian\'s bottom bar, in every look', () => {
  const rules = cx.load();
  const top = (chain, props) => { const hit = cx.declarationsFor(chain, props, rules)[0]; return hit && hit.decl.value; };
  for (const host of ['is-floating-nav', 'auto-full-screen']) {
    for (const skin of ['apex', 'lockin', 'floor', 'editorial', 'calm']) {
      const root = ['body.theme-dark.is-mobile.is-phone.' + host, 'div.workspace-leaf-content', `div.view-content.gv-app.gv-skin-${skin}.gv-accent-lime.gv-narrow.gv-kb`];
      assert.strictEqual(top(cx.chainOf(root), ['--view-bottom-spacing']), '0px', `${host}/${skin}`);
      assert.match(String(top(cx.chainOf([...root, 'main.gv-page']), ['margin-bottom', 'margin'])), /^0(px)?$/, `${host}/${skin}: the page runs down to the keyboard`);
    }
  }
});

run('keyboard-nav');
