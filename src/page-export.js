'use strict';
/* Export — hand the training log to a coach, or paste it into a chat.

   Two ways out, because neither works everywhere: copy to clipboard (fast,
   but a long export can be awkward on mobile) and save into Gym/Exports/
   (always works). What lands there is a REAL file of its own kind: the summary
   is a markdown note (on iOS it can go out through Obsidian's own share
   sheet); a CSV or JSON export is a .csv / .json file, which is not a note —
   it is shared from the Files app or Finder. */

const { el, ico, clickableCard, toggleRow } = require('./dom');
const { todayISO } = require('./dates');
const { buildSummary, buildCsv, buildJson } = require('./export');
const { weightUnit } = require('./units');

const FORMATS = [
  ['summary', 'Summary', 'Readable markdown — the one to send a coach or paste into a chat.', 'md'],
  ['csv', 'Raw sets (CSV)', 'One row per logged set, for a spreadsheet.', 'csv'],
  ['json', 'Everything (JSON)', 'Full structured data, best for analysis.', 'json'],
];
const RANGES = [[30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'Everything']];

/* Where the saved export is and how to send it on — true for the file that
   format actually produces. */
function savedNote(format) {
  const ext = (FORMATS.find(f => f[0] === format) || [])[3] || 'md';
  if (ext === 'md') {
    return 'Saved exports land in Gym/Exports. On a phone, open that note and use Obsidian’s share button to send it on.';
  }
  return `Saved to Gym/Exports as a .${ext} file, not a note, so Obsidian may not list it. `
    + 'On a phone share it from the Files app; on a Mac, from Finder.';
}

function render(ctx, root) {
  const ui = ctx.state.exportUi || (ctx.state.exportUi = {
    format: 'summary', days: 90, includeBody: true, includeHealth: false,
  });
  const today = todayISO();

  root.append(el('div', { class: 'gv-toolbar' }, el('h2', { class: 'gv-toolbar-title' }, 'Export')));
  root.append(el('p', { class: 'gv-hero-sub gv-export-lede' },
    'Build a snapshot of your training to share. Nothing leaves the vault until you copy or save it.'));

  const opts = () => ({ days: ui.days || null, includeBody: ui.includeBody, includeHealth: ui.includeHealth, today, weekStart: ctx.settings.weekStart, unit: weightUnit(ctx.settings) });
  const build = () => {
    try {
      if (ui.format === 'csv') return buildCsv(ctx.data, opts());
      if (ui.format === 'json') return buildJson(ctx.data, opts());
      return buildSummary(ctx.data, opts());
    } catch (e) {
      console.error('gym-vault export', e);
      return `Could not build the export (${e.message}).`;
    }
  };

  /* Format — a card group that behaves like radios (exactly one selected),
     so it carries radiogroup/radio semantics rather than a bare click
     target. Every card stays independently tabbable (rather than the
     textbook roving-tabindex-only-on-the-checked-one pattern) — with only
     three options and no arrow-key handling wired, roving tabindex would
     make the two UNselected formats unreachable by keyboard, which is worse
     than what this is fixing. */
  root.append(el('div', { class: 'gv-section-title' }, ico('clipboard-list'), el('span', {}, 'Format')));
  const fmtWrap = el('div', { class: 'gv-card-list', role: 'radiogroup', 'aria-label': 'Export format' });
  for (const [key, label, desc] of FORMATS) {
    const on = ui.format === key;
    const card = clickableCard(
      { class: `gv-card gv-optrow${on ? ' on' : ''}`, role: 'radio', 'aria-checked': on ? 'true' : 'false' },
      () => { ui.format = key; ctx.rerender(); },
      el('div', { class: 'gv-optrow-main' },
        el('div', { class: 'gv-optrow-name' }, label),
        el('div', { class: 'gv-optrow-desc' }, desc)),
      on ? ico('circle-check', 'gv-optrow-tick') : '');
    fmtWrap.append(card);
  }
  root.append(fmtWrap);

  /* Range — real <button>s already, so Tab/Enter/Space worked before this
     pass; what was missing is the radiogroup/radio exposure so a screen
     reader announces them as a mutually-exclusive set with a selected one,
     not three unrelated buttons. */
  root.append(el('div', { class: 'gv-section-title' }, ico('calendar-days'), el('span', {}, 'How much')));
  const chips = el('div', { class: 'gv-chips', role: 'radiogroup', 'aria-label': 'Export range' });
  for (const [days, label] of RANGES) {
    const on = ui.days === days;
    const c = el('button', { class: `gv-chip${on ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false' }, label);
    c.addEventListener('click', () => { ui.days = days; ctx.rerender(); });
    chips.append(c);
  }
  root.append(chips);

  /* What to include — health markers off by default and clearly labelled. */
  root.append(el('div', { class: 'gv-section-title' }, ico('user'), el('span', {}, 'Include')));
  const toggles = el('div', { class: 'gv-card-list' });
  toggles.append(optionRow(ctx, 'Body measurements', 'Weight, waist, body fat and the rest of the body log.',
    ui.includeBody, v => { ui.includeBody = v; if (!v) ui.includeHealth = false; }));
  toggles.append(optionRow(ctx, 'Health markers', 'Blood pressure, cholesterol, glucose and pain scores. Off by default — this is medical information.',
    ui.includeHealth, v => { ui.includeHealth = v; if (v) ui.includeBody = true; }));
  root.append(toggles);

  /* Preview + actions */
  const text = build();
  const bytes = text.length;   // ASCII-ish export; close enough for a size hint
  root.append(el('div', { class: 'gv-section-title' }, ico('search'), el('span', {}, 'Preview')));
  root.append(el('div', { class: 'gv-dim gv-export-size' },
    `${text.split('\n').length} lines · ~${Math.max(1, Math.round(bytes / 1024))} KB`));
  const pre = el('pre', { class: 'gv-export-preview' });
  pre.textContent = text;
  root.append(pre);

  const copyBtn = el('button', { class: 'gv-btn', type: 'button' }, ico('clipboard-list'), el('span', {}, 'Copy'));
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      ctx.notice('export copied to the clipboard.');
    } catch (e) {
      /* Clipboard can be refused (permissions, no gesture, older webview) —
         saying so beats a button that silently does nothing. */
      ctx.notice('could not reach the clipboard — use "Save to vault" instead.');
    }
  });
  const saveBtn = el('button', { class: 'gv-btn gv-btn-ghost', type: 'button' }, ico('plus'), el('span', {}, 'Save to vault'));
  saveBtn.addEventListener('click', async () => {
    try {
      const ext = (FORMATS.find(f => f[0] === ui.format) || [])[3] || 'md';
      const path = await ctx.io.saveExport(text, ui.format, ext);
      ctx.notice(`saved to ${path}`);
      ctx.reload();
    } catch (e) {
      ctx.notice(`could not save the export (${e.message || e})`);
    }
  });
  root.append(el('div', { class: 'gv-export-actions' }, copyBtn, saveBtn));
  root.append(el('p', { class: 'gv-dim gv-export-note' }, savedNote(ui.format)));
}

/* The switch row itself now lives in dom.js — the guided-session setup
   screen needs the identical control, and two hand-rolled copies of a
   role="switch" row is exactly how the two drift apart. */
const optionRow = (ctx, name, desc, value, onChange) =>
  toggleRow(name, desc, value, next => { onChange(next); ctx.rerender(); });

module.exports = { render };
