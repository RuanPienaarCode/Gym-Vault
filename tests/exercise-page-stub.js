'use strict';
/* A DOM + obsidian stand-in good enough to draw the REAL exercise library page, its two sheets and the edit form, for
   the L3 guards (exercises-toolbar, exercise-row, exercise-filter-sheet, exercise-delete-in-edit). Not a test (no
   .test.cjs suffix). Built on f3-stub; load src/ AFTER requiring this. A Modal here is a node pair that records what it
   was opened with and can be closed; a Setting records its buttons. */
const T = require('./f3-stub');

const withHelpers = n => {
  n.createDiv = () => { const d = T.mkNode('div'); d.setText = t => { d._text = t; }; n.append(d); return d; };
  n.createEl = (tag, o) => { const d = T.mkNode(tag); if (o && o.text !== undefined) d._text = String(o.text); n.append(d); return d; };
  n.addClass = c => n.classList.add(c);
  n.setText = t => { n._text = t; };
  n.contains = o => { for (let x = o; x; x = x.parent) if (x === n) return true; return false; };
  return n;
};

const opened = [];
class Modal {
  constructor(app) {
    this.app = app;
    this.modalEl = withHelpers(T.mkNode('div'));
    this.contentEl = withHelpers(T.mkNode('div'));
    this.titleEl = { setText() {} };
  }
  open() { this.isOpen = true; opened.push(this); this.onOpen(); }
  close() { if (!this.isOpen) return; this.isOpen = false; if (this.onClose) this.onClose(); this.closed = true; }
}
class Setting {
  constructor(container) {
    this.settingEl = T.mkNode('div'); this.controlEl = T.mkNode('div'); this.settingEl.append(this.controlEl);
    this.name = ''; container.append(this.settingEl);
    (Setting.all || (Setting.all = [])).push(this);
  }
  setName(n) { this.name = n; return this; }
  setDesc(d) { this.desc = d; return this; }
  addText(fn) { const t = { inputEl: { type: 'text' }, value: '', setValue(v) { this.value = String(v); return this; }, setPlaceholder() { return this; }, onChange(f) { this._c = f; return this; } }; fn(t); return this; }
  addDropdown(fn) { fn({ addOption() { return this; }, setValue() { return this; }, onChange() { return this; } }); return this; }
  addToggle(fn) { fn({ setValue() { return this; }, onChange() { return this; } }); return this; }
  addTextArea(fn) { return this.addText(fn); }
  addButton(fn) {
    const b = { label: '', warning: false, cta: false, setButtonText(x) { this.label = x; return this; }, setCta() { this.cta = true; return this; }, setWarning() { this.warning = true; return this; }, setDisabled() { return this; }, onClick(f) { this._click = f; return this; } };
    (this.buttons || (this.buttons = [])).push(b); fn(b); return this;
  }
}
const icons = [];
T.stub.setIcon = (node, name) => { icons.push(name); node.append(T.mkNode('svg')); };
T.stub.Modal = Modal;
T.stub.Setting = Setting;
global.document.querySelector = () => null;
/* a browser node knows its parent as parentNode; f3-stub's keeps it as .parent */
const mkBase = global.document.createElement;
global.document.createElement = tag => { const n = mkBase(tag); Object.defineProperty(n, 'parentNode', { get: () => n.parent || null }); return n; };
global.document.body = global.document.body || T.mkNode('body');

const flat = (n, out) => { out = out || []; out.push(n); for (const c of n.children || []) if (c && c.nodeType === 1) flat(c, out); return out; };
const hasClass = (n, c) => String(n.className || '').split(/\s+/).includes(c);
const all = (n, cls) => flat(n).filter(x => hasClass(x, cls));
const one = (n, cls) => { const r = all(n, cls); if (r.length !== 1) throw new Error(`expected one .${cls}, found ${r.length}`); return r[0]; };
const text = n => (n.nodeType === 3 ? n.text : n._text !== undefined ? n._text : (n.children || []).map(text).join(''));
const fire = (n, ev, e) => (n.listeners[ev] || []).forEach(fn => fn(Object.assign({ target: n, stopPropagation() {}, preventDefault() {} }, e || {})));
const click = n => fire(n, 'click');

const ex = (name, fm) => ({ name, fm: fm || {}, body: '', file: { path: `Gym/Exercises/${name}.md` } });

/* A ctx the page can draw: its own state, an in-memory log of navigation and trashing. */
function mkCtx(exercises, extra) {
  const ctx = Object.assign({
    app: {}, plugin: {}, settings: { skin: 'apex' },
    state: {},
    data: { exercises, workouts: [], duplicateExercises: [], missingExercises: [], foldedHeadings: [] },
    navs: [], trashed: [], reloads: 0,
    nav(page, params) { ctx.navs.push([page, params]); },
    reload() { ctx.reloads++; },
    notice() {},
    io: { async trash(f) { ctx.trashed.push(f.path); } },
  }, extra || {});
  return ctx;
}

module.exports = { T, Modal, Setting, icons, opened, flat, all, one, hasClass, text, fire, click, ex, mkCtx };
