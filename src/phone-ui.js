'use strict';
/* THE PIECES THE ROOMY PHONE SCREENS SHARE (design/12-roomy-screens.html, approved by Ruan 23 Dec 2026): Apex in a narrow
   pane only (page-home.usesPhoneHome). They sit in a `.gv-home` so the home screen's posters and buttons are the same
   ones; what is new is `.gv-room` (styles.css, PHONE PAGES). Layout only: no page rule lives here. */

const { el, ico } = require('./dom');
const { goButton, titleWords, titleFit } = require('./page-home');

const room = (cls, ...kids) => el('div', { class: `gv-home gv-room ${cls}` }, ...kids.filter(Boolean));

const roomTitle = text => el('h2', { class: 'gv-display gv-room-title' }, ...titleWords(text));
const roomLabel = text => el('h3', { class: 'gv-room-label' }, text);

/* A square slab holding one icon: play, close, back. `say` is its name. */
const iconSlab = (icon, say, onclick, cls) => el('button', { class: `gv-icon-btn gv-room-slab${cls ? ` ${cls}` : ''}`, type: 'button', 'aria-label': say, onclick }, ico(icon));

/* A name with its lines under it. */
const rowText = (name, ...lines) => el('div', { class: 'gv-room-row-text' },
  el('div', { class: 'gv-display gv-room-row-name' }, ...titleWords(name)),
  ...lines.filter(Boolean).map(l => (l.nodeType ? l : el('p', { class: 'gv-room-row-sub' }, l))));

const searchField = (value, oninput) => el('div', { class: 'gv-room-find' }, ico('search'),
  el('input', { class: 'gv-search', type: 'search', placeholder: 'Search plans', value: value || null, 'aria-label': 'Search plans', oninput }));

/* The one bright card of a screen. o: { line, name, sub (text or a node), start, say, label, after } */
const brightCard = o => el('section', { class: 'gv-home-poster is-bright gv-room-card' },
  el('p', { class: 'gv-home-date' }, o.line),
  el('h3', { class: `gv-display gv-home-title ${titleFit(o.name) === 'is-32' ? 'is-32' : 'is-44'}` }, ...titleWords(o.name)),
  o.sub.nodeType ? o.sub : el('p', { class: 'gv-home-status' }, o.sub),
  goButton(o.label || 'Start workout', o.start, o.say),
  o.after || '');

/* Two buttons sharing a line. */
const pair = (...buttons) => el('div', { class: 'gv-room-pair' }, ...buttons);

module.exports = { room, roomTitle, roomLabel, iconSlab, rowText, searchField, brightCard, pair };
