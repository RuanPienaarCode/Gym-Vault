/* Minimal `obsidian` stand-in for the nav harness. setIcon draws a plain
   square-viewBox SVG per name: the harness is checking LAYOUT (how the tabs
   divide the bar, how big the glyph box is), not lucide's artwork, and a
   24x24 stroke SVG occupies exactly what the real one does. */
const PATHS = {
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
export class Notice {}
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
    (window.__modalHost || document.body).append(this.modalEl);
    document.addEventListener('keydown', this._onKey);
    this.onOpen && this.onOpen();
  }
  close() {
    document.removeEventListener('keydown', this._onKey);
    this.onClose && this.onClose();
    this.modalEl.remove();
  }
}
export class Plugin {}
export class ItemView {}
export class PluginSettingTab {}
export class Setting {}
export class TFile {}
export class TFolder {}
export const normalizePath = p => p;
/* A harness that needs downloads sets window.__requestUrl (clips.html). */
export const requestUrl = o => (window.__requestUrl ? window.__requestUrl(o) : undefined);
