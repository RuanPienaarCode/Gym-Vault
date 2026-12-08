/* Three dialogs are drawn as bottom sheets: the exercise Filters sheet, the exercise quick preview and the plan's
   "How this plan runs" sheet. The first two draw their own head (grab bar, close, title), so Obsidian's own header is
   hidden on them; the plan sheet USES Obsidian's header, so nothing may hide it there. Found on 8 Dec 2026 after the
   lanes were merged: the hide rules named every .gv-sheet and the plan sheet lost its heading, and Obsidian 1.15's own
   close button (.modal-header-button, not .modal-close-button) was hidden on none of them. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cx = require('./css-cascade.js');

const rules = cx.load();
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const win = (nodes, prop) => { const h = cx.declarationsFor(cx.chainOf(nodes), [prop], rules)[0]; return h ? h.decl.value.trim() : null; };
/* only the plan sheet marks its container (.gv-sheet-host); the two exercise sheets are fixed to the bottom edge themselves */
const sheet = (kind, skin) => [kind === 'plan' ? 'div.modal-container.gv-sheet-host' : 'div.modal-container', `div.modal.gv-modal.gv-sheet.gv-sheet-${kind}.gv-app.gv-skin-${skin}`];

check('S1 the plan sheet keeps Obsidian\'s header and title in every skin', () => {
  for (const skin of SKINS) {
    assert.notStrictEqual(win([...sheet('plan', skin), 'div.modal-header'], 'display'), 'none', skin + ': header hidden');
    assert.notStrictEqual(win([...sheet('plan', skin), 'div.modal-header', 'div.modal-title'], 'display'), 'none', skin + ': title hidden');
    assert.notStrictEqual(win([...sheet('plan', skin), 'div.modal-title'], 'display'), 'none', skin + ': title (older host) hidden');
  }
});

check('S2 the two exercise sheets hide every piece of Obsidian\'s own header, the 1.15 close button included', () => {
  for (const kind of ['filters', 'preview']) for (const skin of SKINS) {
    for (const part of ['div.modal-header', 'div.modal-title', 'div.modal-close-button', 'div.modal-header-button.mod-raised.clickable-icon']) {
      assert.strictEqual(win([...sheet(kind, skin), part], 'display'), 'none', `${kind} / ${skin}: ${part} is shown`);
    }
  }
});

check('S3 the plan sheet\'s title row is as tall as the close button beside it, so the button never sits on the first control', () => {
  const v = win([...sheet('plan', 'apex'), 'div.modal-header', 'div.modal-title'], 'min-height');
  assert.ok(v && cx.pxOf(v) >= 44, 'min-height is ' + v);
});

check('S4 the plan sheet\'s body is not clipped: the content does not hide its overflow and the dialog scrolls', () => {
  assert.notStrictEqual(win([...sheet('plan', 'apex'), 'div.modal-content'], 'overflow'), 'hidden');
  assert.strictEqual(win(sheet('plan', 'apex'), 'overflow-y'), 'auto');
});

check('S5 a sheet never draws under the status bar: the cap leaves the top safe area free', () => {
  for (const kind of ['filters', 'preview']) {
    const v = win(sheet(kind, 'apex'), 'max-height');
    assert.ok(v && /env\(safe-area-inset-top/.test(v), kind + ': max-height is ' + v);
  }
  /* the plan sheet is short by rule: 85% of the pane leaves more than any status bar */
  assert.strictEqual(win(sheet('plan', 'apex'), 'max-height'), '85%');
});

check('S6 Calm rounds the top of every sheet', () => {
  for (const kind of ['filters', 'preview', 'plan']) {
    const v = win(sheet(kind, 'calm'), 'border-radius');
    assert.ok(v && !/^0(px)?$/.test(v), kind + ': border-radius is ' + v);
  }
});

check('S7 each sheet names itself', () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  assert.ok(/addClass\('gv-sheet-plan'\)/.test(src('plan-run-sheet.js')));
  assert.ok(/addClass\('gv-sheet-filters'\)/.test(src('exercise-filter-sheet.js')));
  assert.ok(/addClass\('gv-sheet-preview'\)/.test(src('exercise-preview-sheet.js')));
});

check('S8 opening Filters puts the search keyboard away first', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'page-exercises.js'), 'utf8');
  const at = src.indexOf("filterBtn.addEventListener('click'");
  assert.ok(at > 0);
  const body = src.slice(at, at + 600);
  assert.ok(body.indexOf('search.blur()') > 0 && body.indexOf('search.blur()') < body.indexOf('openFilterSheet('), 'the search is blurred before the sheet opens');
});

if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
console.log('sheet-cascade: all checks passed');
