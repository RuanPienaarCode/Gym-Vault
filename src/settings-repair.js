'use strict';
/* WHAT THE PERSON SEES OF A SETTINGS FILE THAT IS BROKEN FOR GOOD: one sentence and one button (the waiting card, the
   settings page, a line on Today), the question, and how it ended. The repair itself is main.js repairSettings. */

const { Notice } = require('obsidian');
const { el } = require('./dom');

const BROKEN = 'Your settings file is damaged and cannot be read.';
const REPAIR = 'Repair settings';

/* The folder is named unless the gym is where it was and there is no other. */
function folderLine(plugin) {
  const { folder, found, sure } = plugin.repairFolder();
  if (plugin.deviceFolder) return `This device keeps its own gym folder, "${plugin.deviceFolder}". For your other devices it will be "${folder}".${sure ? '' : ' If that is wrong, choose it in settings afterwards.'}`;
  if (found) return `Your gym was found in "${folder}", so that stays your gym folder.`;
  return sure ? null : `The gym folder will be "${folder}". If your gym is in another folder, choose it in settings afterwards.`;
}

const question = plugin => [
  'Your gym notes are not touched.',
  'Kept: a copy of the damaged file, and what you changed in settings while it could not be read.',
  'Starts fresh: every other setting, such as the style, the sounds and the playlists. Your other devices with this vault get the fresh settings too.',
  folderLine(plugin),
].filter(Boolean);

const ENDS = {
  done: copy => `your settings work again. The damaged file is kept as ${copy}.`,
  read: () => 'your settings can be read, so nothing was replaced.',
  changed: () => 'the settings file has just changed, so nothing was replaced. Wait a few minutes to see if it can be read.',
  uncopied: () => 'the damaged file could not be copied, so nothing was changed.',
  unsaved: copy => `the fresh settings do not seem to be saved. The copy is kept as ${copy}.`,
  failed: () => 'the settings file did not answer, so nothing was changed. Try again later.',
};

function askRepair(plugin) {
  const { ConfirmModal } = require('./modals');   // here, not above: the settings page needs no sheets to be drawn
  new ConfirmModal(plugin.app, {
    title: 'Repair your settings?',
    message: question(plugin),
    confirmLabel: REPAIR,
    onConfirm: async () => {
      let r;
      try { r = await plugin.repairSettings(); }
      catch (e) { console.error('gym-vault repair settings', e); r = { end: 'failed' }; }
      new Notice(`Gym: ${ENDS[r.end](`${plugin.manifest.dir}/${r.copy}`)}`, 10000);
    },
  }).open();
}

/* Today's line; null while there is nothing to say. */
const repairLine = ctx => (ctx.plugin && ctx.plugin.settingsBroken
  ? el('button', { class: 'gv-repair-line', type: 'button', onclick: () => askRepair(ctx.plugin) },
    'Your settings file is damaged. ', el('span', {}, 'Repair'))
  : null);

module.exports = { BROKEN, REPAIR, askRepair, repairLine };
