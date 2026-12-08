'use strict';
/* A minimal DOM + obsidian stub sufficient to require and drive
   src/page-plans.js's render() through its PLAN-DETAIL path for real —
   not a reimplementation of its rules, the actual module. Shared by the
   plans-*.test.cjs files below so none of them reinvents it.

   Modelled on prose.test.cjs's document stub, extended with two things
   page-plans.js's edit-mode row actually depends on:
     - a real <input>.value property (setAttribute('value', …) updates it,
       matching a browser <input>'s reflected IDL attribute), because the
       Target-field peel reads and rewrites .value directly;
     - node.contains(), because the deferred-reload fix walks the row with
       it to decide whether focus left the row or just moved within it. */

function mkNode(tag) {
  const n = {
    nodeType: 1, tag, className: '', style: { display: '' },
    children: [], attrs: {}, listeners: {}, value: undefined, disabled: false,
    classList: { add(c) { n.className = (n.className + ' ' + c).trim(); } },
    setAttribute(k, v) {
      n.attrs[k] = String(v);
      if (k === 'value' && n.tag === 'input') n.value = String(v);
    },
    addEventListener(ev, fn) { (n.listeners[ev] ||= []).push(fn); },
    append(...kids) { for (const k of kids) n.children.push(k); },
    get firstChild() { return n.children[0] || null; },
    removeChild(k) { n.children = n.children.filter(c => c !== k); return k; },
    contains(other) {
      if (other === n) return true;
      return n.children.some(c => c && typeof c.contains === 'function' && c.contains(other));
    },
    querySelector: () => null,
    get textContent() {
      return n.children.map(c => (c.nodeType === 3 ? c.text : (c.textContent || ''))).join('');
    },
  };
  return n;
}

function makeDocument() {
  return {
    createElement: tag => mkNode(tag),
    createTextNode: t => ({ nodeType: 3, tag: '#text', text: String(t) }),
  };
}

/* Fire every listener registered for `type`, in the order they were added. */
function fire(node, type, evt) {
  for (const fn of (node.listeners[type] || [])) fn(evt || {});
}

/* Every node in the subtree, depth-first, text nodes included. */
function flat(node) {
  return node.nodeType === 3 ? [node] : [node, ...node.children.flatMap(flat)];
}

const byTag = (node, tag) => flat(node).filter(n => n.tag === tag);
const hasClass = (node, c) => String(node.className || '').split(/\s+/).includes(c);

/* The only obsidian surface page-plans.js's require tree actually touches:
   setIcon (dom.js), Modal/Setting/Notice (modals.js). None of the modal
   classes are exercised by these guards — Add/Delete are never clicked —
   so they only need to exist, not behave. */
const obsidianStub = {
  setIcon: () => {},
  Modal: class { constructor(app) { this.app = app; } open() {} close() {} },
  Setting: class { constructor(el) { this.el = el; } },
  Notice: class {},
};

/* THE PLAN PAGE'S TWO IN-PLACE STATES (refinement L4): a day of the timeline, and the "How this plan runs" sheet. They are
   opened the way a person opens them — by tapping the row — and what is then on screen is returned. The sheet is the real
   PlanRunModal; only the host's dialog (open(), and the four elements an Obsidian Modal owns) is faked here, whichever
   Modal stub the test installed. */
const rowHeads = root => flat(root).filter(n => n.nodeType === 1 && hasClass(n, 'gv-plan-rowhead'));
function openDay(root, i) { fire(rowHeads(root)[i || 0], 'click', {}); return root; }
function sheetOf(root) {
  const { PlanRunModal } = require('../src/plan-run-sheet');
  if (!global.document.querySelector) global.document.querySelector = () => null;
  const row = flat(root).find(n => n.nodeType === 1 && hasClass(n, 'gv-plan-runrow'));
  let m = null;
  const open = PlanRunModal.prototype.open;
  PlanRunModal.prototype.open = function () { m = this; };
  try { fire(row, 'click', {}); } finally { PlanRunModal.prototype.open = open; }
  const part = () => {
    const n = global.document.createElement('div');
    n.addClass = c => n.classList.add(c); n.removeClass = () => {};
    n.empty = () => { n.children = []; }; n.setText = t => { n.children = [global.document.createTextNode(t)]; };
    return n;
  };
  m.modalEl = part(); m.contentEl = part(); m.titleEl = part(); m.containerEl = part();
  m.onOpen();
  return m;
}

module.exports = { makeDocument, fire, flat, byTag, hasClass, obsidianStub, rowHeads, openDay, sheetOf };
