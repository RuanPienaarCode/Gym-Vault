'use strict';
/* WRITTEN BY scripts/refresh-clips.mjs from the finished clips. Do not edit: run it again.
   w, h: one frame, in pixels. bytes: each sheet's exact size, which is how a cut-off download is told from a whole one.
   LARGE: the 1.5 times larger dark sheets, for full screen only; a clip that is not in it has one size. */

const USUAL = {
  deadlift: { w: 321, h: 673, bytes: { 'male-dark': 157804, 'male-light': 146658, 'female-dark': 155704, 'female-light': 146606 } },
  revlunge: { w: 327, h: 638, bytes: { 'male-dark': 128502, 'male-light': 118990, 'female-dark': 129088, 'female-light': 120428 } },
  slbridge: { w: 583, h: 338, bytes: { 'male-dark': 136890, 'male-light': 125690, 'female-dark': 137182, 'female-light': 128814 } },
  bandwalk: { w: 286, h: 638, bytes: { 'male-dark': 153132, 'male-light': 141162, 'female-dark': 158672, 'female-light': 144254 } },
  deadbug: { w: 595, h: 311, bytes: { 'male-dark': 119844, 'male-light': 110018, 'female-dark': 122418, 'female-light': 113504 } },
  suitcase: { w: 280, h: 685, bytes: { 'male-dark': 187776, 'male-light': 172024, 'female-dark': 180872, 'female-light': 167142 } },
  boxsquat: { w: 391, h: 674, bytes: { 'male-dark': 169188, 'male-light': 159514, 'female-dark': 169614, 'female-light': 160628 } },
  stepup: { w: 263, h: 677, bytes: { 'male-dark': 130650, 'male-light': 122216, 'female-dark': 129404, 'female-light': 122298 } },
  sts: { w: 523, h: 648, bytes: { 'male-dark': 188562, 'male-light': 178600, 'female-dark': 189140, 'female-light': 180202 } },
  calf: { w: 351, h: 677, bytes: { 'male-dark': 128692, 'male-light': 126388, 'female-dark': 128160, 'female-light': 126982 } },
  sideplank: { w: 512, h: 269, bytes: { 'male-dark': 115336, 'male-light': 110608, 'female-dark': 111904, 'female-light': 106714 } },
  birddog: { w: 626, h: 218, bytes: { 'male-dark': 106600, 'male-light': 99082, 'female-dark': 103486, 'female-light': 96882 } },
  farmer: { w: 289, h: 685, bytes: { 'male-dark': 180388, 'male-light': 166512, 'female-dark': 173398, 'female-light': 159938 } },
};

const LARGE = {
};

module.exports = { USUAL, LARGE };
