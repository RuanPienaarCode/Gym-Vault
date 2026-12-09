'use strict';
/* THE WORKOUT BUILDER'S BOXES, FROM THE CASCADE (refinement 5d, items 4, 5, 6, 7 and 10).

   L1  the dialog covers the window (fixed, every edge 0, full height, 560px at most) and the host's own header, title and
       close button are hidden; its content is a column that does not scroll itself.
   L2  ADD: a list row is at least 72px with a 56 x 56 picture and a 44 x 44 mark; the row's one button stretches over the row.
   L3  every control is a 44px target (the header's buttons, up / down / remove, the dose button, the steppers, the Reps /
       Seconds / Free text switch, the day chips, the two choices) and the confirm is 52px.
   L4  the typing fields (the search, the name, a free-text target, the plan select) are 16px, so iOS does not zoom.
   L5  the name and free-text fields sit in a body that scrolls (overflow-y: auto); the bottom bar is a flex item, never
       fixed or sticky, so the on-screen keyboard can bring the field being typed in into view.
   L6  Calm: the kicker, labels, state name and exercise names are sentence case.
   L7  Apex / Lock In: the up / down arrows paint no slab, at rest or hovered.
   Every skin, both themes, on a phone (the host classes Obsidian mobile sets). Through tests/css-cascade.js; GV_STYLES_CSS
   points it at a broken copy of the stylesheet (mutation testing). */
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const all = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const rules = all.filter(r => !/::?(before|after)\s*$/.test(r.selector));
const before = all.filter(r => /::?before\s*$/.test(r.selector)).map(r => Object.assign({}, r, { selector: r.selector.replace(/::?before\s*$/, '') }));
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const THEMES = ['dark', 'light'];

const wb = (skin, theme, ...inner) => cx.chainOf([
  'body.is-mobile.is-phone.theme-' + theme,
  'div.modal-container.mod-dim',
  `div.modal.gv-modal.gv-wb.gv-app.gv-skin-${skin}.gv-accent-lime`,
  ...inner]);
const IN = ['div.modal-content', 'div.gv-wb-shell'];
const val = (chain, prop, rs) => { const c = cx.computed(chain, prop, rs || rules); return c ? cx.resolveVars(c.chain, c.value, rs || rules).trim() : null; };
const len = (chain, prop) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(val(chain, prop) || ''); return m ? Number(m[1]) : 0; };
const box = (chain, axis) => Math.max(len(chain, 'min-' + axis), len(chain, axis));
const fontPx = chain => { const c = cx.computed(chain, 'font-size', rules); assert.ok(c, 'no font-size'); return cx.pxOf(c.value, 390, { chain: c.chain, rules }); };
const each = fn => { for (const skin of SKINS) for (const theme of THEMES) fn(skin, theme); };

check('L1 the dialog covers the window; the host\'s header, title and close button are hidden; the content is a column', () => {
  each((skin, theme) => {
    const m = wb(skin, theme);
    const at = `${skin}/${theme}`;
    assert.strictEqual(val(m, 'position'), 'fixed', at);
    for (const side of ['top', 'right', 'bottom', 'left']) assert.strictEqual(val(m, side), '0', `${at}: ${side}`);
    assert.strictEqual(val(m, 'height'), '100%', at);
    assert.strictEqual(val(m, 'max-width'), '560px', at);
    assert.strictEqual(val(m, 'max-height'), 'none', at);
    assert.strictEqual(val(m, 'overflow'), 'hidden', at);
    /* the phone's keyboard does not resize the page, so the dialog keeps its scroller and bottom bar above it itself */
    assert.ok(/--keyboard-height/.test(String((cx.computed(m, 'padding', rules) || {}).value || '')), `${at}: the dialog leaves room for the keyboard`);
    for (const host of ['div.modal-close-button', 'div.modal-header-button', 'div.modal-title', 'div.modal-header']) assert.strictEqual(val(wb(skin, theme, host), 'display'), 'none', `${at}: ${host}`);
    const content = wb(skin, theme, 'div.modal-content');
    assert.strictEqual(val(content, 'display'), 'flex', at);
    assert.strictEqual(val(content, 'flex-direction'), 'column', at);
    assert.strictEqual(val(content, 'overflow'), 'hidden', at);
    assert.strictEqual(val(content, 'padding'), '0', `${at}: the phone host's 16px padding is undone`);
  });
});

check('L2 ADD: a row is >= 72px, its picture 56 x 56, its mark 44 x 44, its button stretched over the row', () => {
  each((skin, theme) => {
    const at = `${skin}/${theme}`;
    const row = wb(skin, theme, ...IN, 'div.gv-wb-list.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row.gv-wb-row');
    assert.ok(box(row, 'height') >= 72, `${at}: row ${box(row, 'height')}`);
    const pic = wb(skin, theme, ...IN, 'div.gv-wb-list.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row.gv-wb-row', 'span.gv-exl-pic.gv-wb-pic');
    assert.deepStrictEqual([len(pic, 'width'), len(pic, 'height')], [56, 56], `${at}: picture`);
    assert.strictEqual(val(pic, 'pointer-events'), 'none', `${at}: a tap on the picture goes to the row`);
    const pick = wb(skin, theme, ...IN, 'div.gv-wb-list.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row.gv-wb-row', 'button.gv-exl-open.gv-wb-pick');
    const mark = cx.chainOf(pick.concat([cx.el('span.gv-wb-mark')]));
    assert.deepStrictEqual([len(mark, 'width'), len(mark, 'height')], [44, 44], `${at}: mark`);
    assert.strictEqual(val(pick, 'position', rules) || 'static', 'static', `${at}: the button is not positioned, so its ::before is placed on the row`);
    assert.ok(cx.declarationsFor(pick, ['content'], before)[0], `${at}: the row's button has a stretched ::before`);
    assert.strictEqual(val(pick, 'position', before), 'absolute', at);
    assert.strictEqual(val(row, 'position'), 'relative', at);
  });
});

check('L3 every control is a 44px target and the confirm is 52px', () => {
  const C = {
    'header button': [...IN, 'div.gv-wb-head', 'div.gv-wb-hl', 'button.gv-btn.gv-btn-ghost.gv-wb-hbtn'],
    'Review': [...IN, 'div.gv-wb-head', 'div.gv-wb-hr', 'button.gv-btn.gv-wb-hbtn.gv-wb-review'],
    'Filters': [...IN, 'div.gv-wb-find', 'button.gv-btn.gv-btn-ghost.gv-exl-filters.gv-wb-filters'],
    'tray picture': [...IN, 'div.gv-wb-tray', 'div.gv-wb-strip', 'button.gv-wb-chip'],
    'up / down': [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-irow', 'div.gv-wb-moves', 'button.gv-icon-btn.gv-wb-move'],
    'remove': [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-irow', 'button.gv-icon-btn.gv-wb-remove'],
    'dose': [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-irow', 'div.gv-wb-icol', 'button.gv-wb-dose'],
    'stepper': [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-ed', 'div.gv-wb-edrow', 'div.gv-rest-stepper.gv-wb-stepper', 'button.gv-icon-btn.gv-rest-btn.gv-wb-step'],
    'target kind': [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-ed', 'div.gv-wb-edrow.gv-wb-edkind', 'div.gv-segmented.gv-wb-seg', 'button.gv-segmented-btn'],
    'day chip': [...IN, 'div.gv-wb-body', 'div.gv-wb-choices', 'div.gv-wb-choice', 'div.gv-wb-pc', 'div.gv-wb-days', 'button.gv-chip.gv-wb-day'],
    'choice': [...IN, 'div.gv-wb-body', 'div.gv-wb-choices', 'div.gv-wb-choice', 'button.gv-wb-radio'],
    'Change the name': [...IN, 'div.gv-wb-body', 'button.gv-btn.gv-btn-ghost.gv-wb-changename'],
  };
  const bad = [];
  each((skin, theme) => {
    for (const [name, inner] of Object.entries(C)) {
      const c = wb(skin, theme, ...inner);
      const h = box(c, 'height');
      if (h < 44) bad.push(`${name} / ${skin} / ${theme}: ${h}px tall`);
    }
    for (const name of ['up / down', 'remove', 'stepper']) {
      const w = box(wb(skin, theme, ...C[name]), 'width');
      if (w < 44) bad.push(`${name} / ${skin} / ${theme}: ${w}px wide`);
    }
    const go = wb(skin, theme, ...IN, 'div.gv-wb-foot', 'button.gv-btn.gv-wb-primary');
    if (box(go, 'height') < 52) bad.push(`confirm / ${skin} / ${theme}: ${box(go, 'height')}px`);
  });
  assert.deepStrictEqual(bad, []);
});

check('L4 the typing fields are 16px in every skin', () => {
  each((skin, theme) => {
    for (const inner of [
      [...IN, 'div.gv-wb-find', 'input.gv-search.gv-wb-search'],
      [...IN, 'div.gv-wb-body', 'div.gv-wb-namebox', 'input.gv-wb-nameinput'],
      [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-ed', 'div.gv-wb-tbox', 'div.gv-wb-freebox', 'input.gv-wb-free'],
      [...IN, 'div.gv-wb-body', 'div.gv-wb-choices', 'div.gv-wb-choice', 'div.gv-wb-pc', 'select.gv-wb-select'],
    ]) assert.strictEqual(fontPx(wb(skin, theme, ...inner)), 16, `${skin}/${theme}: ${inner[inner.length - 1]}`);
  });
});

check('L5 the fields scroll with the body; the bottom bar is in the flow, never pinned over them', () => {
  each((skin, theme) => {
    const at = `${skin}/${theme}`;
    const body = wb(skin, theme, ...IN, 'div.gv-wb-body');
    assert.strictEqual(val(body, 'overflow-y'), 'auto', at);
    assert.strictEqual(val(body, 'min-height'), '0', `${at}: the body can shrink so it scrolls`);
    assert.match(val(body, 'flex') || '', /^1 1 /, at);
    const foot = wb(skin, theme, ...IN, 'div.gv-wb-foot');
    assert.ok(!/^(fixed|sticky|absolute)$/.test(val(foot, 'position') || 'static'), `${at}: the bar is not pinned`);
    assert.strictEqual(val(foot, 'flex'), '0 0 auto', at);
    const list = wb(skin, theme, ...IN, 'div.gv-wb-list.gv-exl-list');
    assert.strictEqual(val(list, 'overflow-y'), 'auto', `${at}: the ADD list scrolls on its own under the tray and search`);
  });
});

check('L6 Calm is sentence case; the poster skins keep their uppercase display face', () => {
  for (const theme of THEMES) {
    for (const inner of [
      [...IN, 'div.gv-wb-head', 'div.gv-wb-title', 'span.gv-wb-kicker'],
      [...IN, 'div.gv-wb-head', 'div.gv-wb-title', 'h2.gv-wb-name'],
      [...IN, 'div.gv-wb-body', 'div.gv-wb-namebox', 'label.gv-wb-lab'],
      [...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-irow', 'div.gv-wb-icol', 'span.gv-wb-iname'],
    ]) {
      assert.strictEqual(val(wb('calm', theme, ...inner), 'text-transform'), 'none', `calm/${theme}: ${inner[inner.length - 1]}`);
      assert.strictEqual(val(wb('apex', theme, ...inner), 'text-transform'), 'uppercase', `apex/${theme}: ${inner[inner.length - 1]}`);
    }
  }
});

check('L7 up / down carry no poster slab, at rest or under a pointer (two stacked slabs read as one broken block)', () => {
  for (const skin of ['apex', 'lockin']) for (const theme of THEMES) for (const state of ['', ':hover']) {
    const mv = wb(skin, theme, ...IN, 'div.gv-wb-body', 'ol.gv-wb-items', 'li.gv-wb-item', 'div.gv-wb-irow', 'div.gv-wb-moves', 'button.gv-icon-btn.gv-wb-move' + state);
    assert.strictEqual(val(mv, '--gv-slab'), 'transparent', `${skin}/${theme}${state}: --gv-slab`);
  }
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('builder layout: all checks passed');
