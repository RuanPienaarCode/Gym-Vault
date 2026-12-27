/* Minimal `obsidian` stand-in for the nav harness. setIcon draws a plain
   square-viewBox SVG per name: the harness is checking LAYOUT (how the tabs
   divide the bar, how big the glyph box is), not lucide's artwork, and a
   24x24 stroke SVG occupies exactly what the real one does. */
const PATHS = {
  'footprints': 'M7 4v8M7 16v3M16 8v8M16 19v2',
  'activity': 'M3 12h4l3-8 4 16 3-8h4',
  'ellipsis': 'M5 12h.01M12 12h.01M19 12h.01',
  'chevron-up': 'M18 15l-6-6-6 6',
  'list-plus': 'M11 12H3M16 6H3M16 18H3M18 9v6M21 12h-6',
  'music': 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  'bandage': 'M7 3l14 14-4 4L3 7z',
  'chevron-down': 'M6 9l6 6 6-6',
  'hammer': 'M14 6l4 4M4 20L14 10M12 4l8 8',
  'info': 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8h.01',
  'sliders-horizontal': 'M4 7h16M4 12h16M4 17h16M8 5v4M16 10v4M10 15v4',
  'file-text': 'M6 2h8l5 5v15H6zM9 12h7M9 16h7',
  'calendar-days': 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  'star': 'M12 3l3 6 6 1-4.5 4 1 6-5.500-3-5.500 3 1-6L3 10l6-1z',
  'trash-2': 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  'pencil': 'M4 20l1-5L16 4l4 4L9 19z',
  'trophy': 'M7 4h10v5a5 5 0 0 1-10 0zM12 14v4M8 21h8M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  'check': 'M20 6L9 17l-5-5',
  'search': 'M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M20 20l-4-4',
  'arrow-right': 'M5 12h14M12 5l7 7-7 7',
  'plus': 'M5 12h14M12 5v14',
  'minus': 'M5 12h14',
  'maximize-2': 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  x: 'M18 6L6 18M6 6l12 12',
  'chevron-left': 'M15 18l-6-6 6-6',
  'chevron-right': 'M9 18l6-6-6-6',
  'arrow-left': 'M12 19l-7-7 7-7M19 12H5',
  play: 'M6 3l14 9-14 9z',
  pause: 'M7 4v16M17 4v16',
  'volume-2': 'M11 5L6 9H2v6h4l5 4zM16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12',
  'volume-x': 'M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  image: 'M3 3h18v18H3zM3 16l5-5 11 10M15 8h.01',
  flame: 'M12 2s5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 1-3s1 2 2 2 2-8 2-8z',
  dumbbell: 'M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12',
  'clipboard-list': 'M9 3h6v3H9zM6 6h12v15H6zM9 12h6M9 16h6',
  target: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  footprints: 'M5 20a2 2 0 0 0 4 0c0-3 1-4 1-7a3 3 0 0 0-6 0c0 3 1 4 1 7zM15 16a2 2 0 0 0 4 0c0-3 1-4 1-7a3 3 0 0 0-6 0c0 3 1 4 1 7z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 5v4h4M12 8v4l3 2',
  user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  'share-2': 'M18 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 11l8-4M8 13l8 4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L6 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5c.1-.3.1-.7.1-1z',
};
export function setIcon(node, name) {
  const d = PATHS[name];
  if (!d) return; // same silent no-op the real setIcon has for an unknown name
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  svg.append(p);
  node.append(svg);
}
export class Notice { constructor(text) { (window.__notices = window.__notices || []).push(text); } }
/* A minimal working Modal for _preview/challenge.html: a full-screen box on
   the page, contentEl/modalEl/scope, open() → onOpen(), close() → onClose().
   Obsidian's own HTMLElement helpers (addClass, empty) are added only to the
   two nodes the modal hands out. Escape goes through scope like the real one. */
const helpers = n => { n.addClass = c => n.classList.add(c); n.empty = () => { n.textContent = ''; }; return n; };
export class Modal {
  constructor(app) {
    this.app = app;
    this.modalEl = helpers(document.createElement('div'));
    this.modalEl.className = 'modal';
    this.contentEl = helpers(document.createElement('div'));
    this.contentEl.className = 'modal-content';
    this.modalEl.append(this.contentEl);
    /* window.__hostModal (roomy.html): the parts Obsidian really puts round a dialog, so its own app.css can lay them out. */
    if (window.__hostModal) {
      const div = cls => Object.assign(document.createElement('div'), { className: cls });
      this.titleEl = div('modal-title');
      this.titleEl.setText = t => { this.titleEl.textContent = t; };
      const header = div('modal-header'), shut = div('modal-close-button');
      header.append(this.titleEl);
      setIcon(shut, 'x');
      shut.addEventListener('click', () => this.close());
      this.modalEl.prepend(shut, header);
      this.contentEl.createEl = (tag, o) => { const n = document.createElement(tag); n.textContent = (o && o.text) || ''; this.contentEl.append(n); return n; };
      this.containerEl = div('modal-container mod-dim');
      this.containerEl.append(div('modal-bg'), this.modalEl);
    }
    /* Same order as Obsidian: the Modal's own Escape is registered FIRST and
       Scope stops at the first match, so a plugin's scope.register('Escape')
       never runs — override onEscapeKey instead. */
    const keys = [];
    this.scope = { register: (mods, key, fn) => keys.push({ key, fn }) };
    this.scope.register([], 'Escape', e => this.onEscapeKey(e));
    this._onKey = e => {
      const hit = keys.find(k => k.key === e.key);
      if (hit) hit.fn(e);
    };
  }
  onEscapeKey(e) { if (!e.defaultPrevented) { e.preventDefault(); this.close(); } }
  open() {
    (window.__modalHost || document.body).append(this.containerEl || this.modalEl);
    document.addEventListener('keydown', this._onKey);
    this.onOpen && this.onOpen();
  }
  close() {
    document.removeEventListener('keydown', this._onKey);
    this.onClose && this.onClose();
    (this.containerEl || this.modalEl).remove();
  }
}
export class Plugin {}
export class ItemView {}
export class PluginSettingTab { constructor(app) { this.app = app; this.containerEl = helpers(document.createElement('div')); this.containerEl.createDiv = o => { const n = helpers(document.createElement('div')); n.className = (o && o.cls) || ''; this.containerEl.append(n); return n; }; } }
/* Buttons only: what ConfirmModal draws. */
export class Setting {
  constructor(host) {
    if (!host || !window.__hostModal) return;
    this.row = document.createElement('div'); this.row.className = 'modal-button-container'; host.append(this.row);
  }
  addButton(fn) {
    if (!this.row) return this;
    const b = document.createElement('button'); this.row.append(b);
    const api = { setButtonText: t => { b.textContent = t; return api; }, setWarning: () => { b.classList.add('mod-warning'); return api; }, setCta: () => { b.classList.add('mod-cta'); return api; }, onClick: f => { b.addEventListener('click', f); return api; } };
    fn(api);
    return this;
  }
}
/* The rows of a settings page (repair.html), in the elements Obsidian draws them with. They need window.__hostModal too. */
const plainSetting = Setting.prototype;
const row = s => {
  if (s.settingEl) return s;
  const div = (cls, ...kids) => { const n = document.createElement('div'); n.className = cls; n.append(...kids); return n; };
  s.nameEl = div('setting-item-name'); s.descEl = div('setting-item-description'); s.controlEl = div('setting-item-control');
  s.settingEl = div('setting-item', div('setting-item-info', s.nameEl, s.descEl), s.controlEl);
  s.row.replaceWith(s.settingEl); s.row = s.controlEl;
  return s;
};
const field = (tag, more) => function (fn) {
  const n = document.createElement(tag), api = { inputEl: n, selectEl: n, setValue: v => { n.value = v; return api; }, onChange: f => { n.addEventListener('change', () => f(n.value)); return api; },
    setPlaceholder: v => { n.placeholder = v; return api; }, setDisabled: () => api, setIcon: () => api, setTooltip: () => api, onClick: () => api,
    addOption: (v, label) => { n.append(Object.assign(document.createElement('option'), { value: v, textContent: label })); return api; } };
  n.empty = () => { n.textContent = ''; };
  if (more) more(n, api);
  row(this).controlEl.append(n); fn(api); return this;
};
Object.assign(plainSetting, {
  setName(t) { row(this).nameEl.textContent = t; return this; },
  setDesc(t) { row(this).descEl.textContent = t; return this; },
  setHeading() { row(this).settingEl.classList.add('setting-item-heading'); return this; },
  addText: field('input', n => { n.type = 'text'; }), addDropdown: field('select', n => { n.className = 'dropdown'; }),
  addToggle: field('div', (n, api) => { n.className = 'checkbox-container'; api.setValue = v => { n.classList.toggle('is-enabled', !!v); return api; }; }),
  addExtraButton: field('div'),
});
export class TFile {}
export class TFolder {}
export const normalizePath = p => p;
export const Platform = { isMobile: true };
/* A harness that needs downloads sets window.__requestUrl (clips.html). */
export const requestUrl = o => (window.__requestUrl ? window.__requestUrl(o) : undefined);
