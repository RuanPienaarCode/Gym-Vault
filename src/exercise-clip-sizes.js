'use strict';
/* WRITTEN BY scripts/refresh-clips.mjs from the finished clips. Do not edit: run it again.
   w, h: one frame, in pixels. bytes: each sheet's exact size, which is how a cut-off download is told from a whole one.
   LARGE: the 1.5 times larger dark sheets, for full screen only; a clip that is not in it has one size. */

const USUAL = {
  deadlift: { w: 326, h: 676, bytes: { 'male-dark': 158236, 'male-light': 147472, 'female-dark': 156854, 'female-light': 147372 } },
  revlunge: { w: 328, h: 640, bytes: { 'male-dark': 129000, 'male-light': 119598, 'female-dark': 129262, 'female-light': 120916 } },
  slbridge: { w: 586, h: 338, bytes: { 'male-dark': 135138, 'male-light': 127858, 'female-dark': 137980, 'female-light': 129468 } },
  bandwalk: { w: 284, h: 642, bytes: { 'male-dark': 153316, 'male-light': 142278, 'female-dark': 155554, 'female-light': 143810 } },
  deadbug: { w: 596, h: 310, bytes: { 'male-dark': 124730, 'male-light': 115304, 'female-dark': 122462, 'female-light': 113958 } },
  suitcase: { w: 280, h: 686, bytes: { 'male-dark': 190250, 'male-light': 174022, 'female-dark': 188030, 'female-light': 169406 } },
  boxsquat: { w: 392, h: 676, bytes: { 'male-dark': 168216, 'male-light': 159198, 'female-dark': 168692, 'female-light': 161116 } },
  stepup: { w: 264, h: 678, bytes: { 'male-dark': 130712, 'male-light': 122554, 'female-dark': 129678, 'female-light': 123174 } },
  sts: { w: 524, h: 652, bytes: { 'male-dark': 187208, 'male-light': 178016, 'female-dark': 188926, 'female-light': 179090 } },
  calf: { w: 352, h: 682, bytes: { 'male-dark': 128142, 'male-light': 126600, 'female-dark': 127784, 'female-light': 126498 } },
  sideplank: { w: 514, h: 270, bytes: { 'male-dark': 115980, 'male-light': 111650, 'female-dark': 111584, 'female-light': 106706 } },
  birddog: { w: 628, h: 220, bytes: { 'male-dark': 105500, 'male-light': 98250, 'female-dark': 102980, 'female-light': 96400 } },
  farmer: { w: 290, h: 686, bytes: { 'male-dark': 183966, 'male-light': 169154, 'female-dark': 176170, 'female-light': 162856 } },
};

const LARGE = {
  deadlift: { w: 489, h: 1014, bytes: { male: 226074, female: 224048 } },
  revlunge: { w: 492, h: 960, bytes: { male: 202210, female: 202892 } },
  bandwalk: { w: 426, h: 963, bytes: { male: 233208, female: 237590 } },
  suitcase: { w: 420, h: 1029, bytes: { male: 292350, female: 283250 } },
  boxsquat: { w: 588, h: 1014, bytes: { male: 266764, female: 266972 } },
  stepup: { w: 396, h: 1017, bytes: { male: 205250, female: 204790 } },
  calf: { w: 528, h: 1023, bytes: { male: 206732, female: 205674 } },
  farmer: { w: 435, h: 1029, bytes: { male: 284356, female: 274846 } },
};

module.exports = { USUAL, LARGE };
