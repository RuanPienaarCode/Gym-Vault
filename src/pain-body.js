'use strict';
/* THE BODY YOU TAP: where each area is on the picture, which one a tap means, and what a
   second tap does. Pure. Saved areas are words (pain.areaText), so the male and the female
   figure write the same thing and changing the setting changes no answer. */

const { AREAS, PAIRED } = require('./pain');
const PICTURES = require('./pain-pictures');

/* The size the figure is drawn at, in px. */
const W = 221;
const H = 400;

/* [x, y, half width, half height] of each area: x and y as shares of the picture, the rest
   in px. Paired areas are given for the PICTURE'S left; the other side is 1 - x. */
const POINTS = {
  male: {
    Neck: [0.5, 0.152, 24, 17], Shoulder: [0.272, 0.213, 25, 25], Elbow: [0.176, 0.352, 19, 24],
    Wrist: [0.102, 0.493, 17, 19], Hip: [0.352, 0.487, 25, 25], Knee: [0.352, 0.713, 22, 25],
    Ankle: [0.325, 0.925, 18, 21], 'Upper back': [0.5, 0.262, 44, 30], 'Lower back': [0.5, 0.392, 38, 21],
  },
  female: {
    Neck: [0.5, 0.15, 22, 16], Shoulder: [0.292, 0.214, 23, 24], Elbow: [0.205, 0.354, 17, 23],
    Wrist: [0.117, 0.487, 15, 18], Hip: [0.355, 0.487, 24, 25], Knee: [0.369, 0.713, 21, 25],
    Ankle: [0.362, 0.93, 17, 20], 'Upper back': [0.5, 0.255, 40, 29], 'Lower back': [0.5, 0.378, 34, 20],
  },
};
/* The neck seen from the front: the throat, under the chin and down to the collarbones. Only
   what is lit moves: a tap is still measured from POINTS, so the face goes on meaning neck.
   [y, half width, half height], as above. */
const THROAT = { male: [0.17, 20, 10.5], female: [0.165, 18, 9.5] };
const known = body => (body === 'female' ? 'female' : 'male');
const isBackArea = name => /back$/i.test(name || '');

/* Every area that shows on this side. `side` is the person's own: facing you, the
   picture's left is their right; from behind, left is left. */
function spots(body, back) {
  const out = [];
  for (const name of AREAS) {
    const [x, y, rx, ry] = POINTS[known(body)][name];
    if (PAIRED.includes(name)) {
      out.push({ name, side: back ? 'Left' : 'Right', x, y, rx, ry }, { name, side: back ? 'Right' : 'Left', x: 1 - x, y, rx, ry });
    } else if (name === 'Neck' && !back) {
      const [ly, lrx, lry] = THROAT[known(body)];
      out.push({ name, side: '', x, y: ly, rx: lrx, ry: lry, tapY: y });
    } else if (back || !isBackArea(name)) out.push({ name, side: '', x, y, rx, ry });
  }
  return out;
}

/* The spot closest to a tap at (px, py) on the figure. */
function nearest(list, px, py) {
  const far = s => (s.x * W - px) ** 2 + ((s.tapY || s.y) * H - py) ** 2;
  return list.reduce((best, s) => (far(s) < far(best) ? s : best));
}

const isChosen = (spot, area) => !!spot && spot.name === area.name && (!area.side || spot.side === 'Both' || spot.side === area.side);

/* The choice after tapping `area`: a new area replaces the old one, the other side makes
   both, and tapping a lit side takes it off again (null when nothing is left). */
function pick(spot, area) {
  if (!spot || spot.name !== area.name || (area.side && !spot.side)) return { name: area.name, side: area.side };
  if (!area.side || spot.side === area.side) return null;
  if (spot.side === 'Both') return { name: area.name, side: area.side === 'Left' ? 'Right' : 'Left' };
  return { name: area.name, side: 'Both' };
}

const pictures = (body, back) => PICTURES[known(body)][back ? 'back' : 'front'];

module.exports = { W, H, spots, nearest, isChosen, pick, pictures, isBackArea };
