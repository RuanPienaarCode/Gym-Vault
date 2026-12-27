'use strict';
/* WHAT THE PERSON SEES OF A SETTINGS FILE THAT IS BROKEN FOR GOOD: what is wrong and one button (the card without a gym,
   the settings page, a line on Today), the question, and how it ended. The repair itself is main.js repairSettings. */

const { Notice } = require('obsidian');
const { el } = require('./dom');

const BROKEN = 'Your settings cannot be read';
const WHAT = 'This starts you with fresh settings and keeps a copy of the old file.';
const REPAIR = 'Repair settings';

/* The folder is named unless the gym is where it was and nothing else looks like one. */
function folderLine({ folder, found, sure, own }) {
  const wrong = sure ? '' : ' If that is wrong, choose it in settings afterwards.';
  if (own) return `This device keeps its own gym folder, "${own}". For your other devices it will be "${folder}".${wrong}`;
  if (found) return `A gym was found in "${folder}", so that will be your gym folder.${wrong}`;
  return sure ? null : `The gym folder will be "${folder}".${wrong}`;
}

const question = (facts, again) => [
  again && 'Nothing is changed yet. Something in your vault changed while this was open, so please read it again.',
  'Your gym notes are not touched.',
  'Kept: a copy of the old file, and what you changed in settings while it could not be read.',
  'Starts fresh: all other settings, such as the style, sounds and playlists, on your other devices too.',
  'Does another device still show your own settings? Then press Cancel, change one setting there, such as the day the week starts, and give it a few minutes to arrive here. No repair is needed then.',
  folderLine(facts),
].filter(Boolean);

const ENDS = {
  done: copy => `your settings work again. The old file is kept as ${copy}.`,
  read: () => 'your settings can be read, so nothing was replaced.',
  changed: () => 'the settings file has just changed, so nothing was replaced. Wait a few minutes to see if it can be read.',
  uncopied: () => 'the old file could not be copied, so nothing was changed.',
  unsaved: copy => `the fresh settings do not seem to be saved. A copy of the old file is kept as ${copy}.`,
  failed: () => 'the settings file did not answer, so nothing was changed. Try again later.',
};

/* The repair gets the very facts the person read. `back` puts the keyboard somewhere once the button is gone. */
function askRepair(plugin, back, again) {
  const { ConfirmModal } = require('./modals');   // here, not above: the settings page needs no sheets to be drawn
  const facts = plugin.repairFolder();
  new ConfirmModal(plugin.app, {
    title: 'Repair your settings?',
    message: question(facts, again),
    confirmLabel: REPAIR,
    onConfirm: async () => {
      let r;
      try { r = await plugin.repairSettings(facts); }
      catch (e) { console.error('gym-vault repair settings', e); r = { end: 'failed' }; }
      if (r.end === 'ask') { askRepair(plugin, back, true); return; }
      new Notice(`Gym: ${ENDS[r.end](`${plugin.manifest.dir}/${r.copy}`)}`, 10000);
      if (back) await back();
    },
  }).open();
}

/* Today's line; null while there is nothing to say. */
const repairLine = ctx => (ctx.plugin && ctx.plugin.settingsBroken
  ? el('button', { class: 'gv-repair-line', type: 'button', onclick: () => askRepair(ctx.plugin, ctx.refocus) },
    `${BROKEN}. `, el('span', {}, 'Repair'))
  : null);

module.exports = { BROKEN, REPAIR, WHAT, askRepair, repairLine };
