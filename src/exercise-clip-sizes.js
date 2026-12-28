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
  rdl: { w: 358, h: 672, bytes: { 'male-dark': 163522, 'male-light': 151086, 'female-dark': 158884, 'female-light': 148086 } },
  row: { w: 452, h: 470, bytes: { 'male-dark': 136602, 'male-light': 120990, 'female-dark': 137058, 'female-light': 125512 } },
  press: { w: 298, h: 694, bytes: { 'male-dark': 151922, 'male-light': 139450, 'female-dark': 151818, 'female-light': 139494 } },
  curl: { w: 366, h: 688, bytes: { 'male-dark': 142714, 'male-light': 129234, 'female-dark': 135250, 'female-light': 124158 } },
  latraise: { w: 646, h: 668, bytes: { 'male-dark': 169956, 'male-light': 156220, 'female-dark': 165930, 'female-light': 153926 } },
  plank: { w: 606, h: 176, bytes: { 'male-dark': 112782, 'male-light': 105084, 'female-dark': 111668, 'female-light': 104164 } },
  bulgarian: { w: 512, h: 644, bytes: { 'male-dark': 181080, 'male-light': 169394, 'female-dark': 179342, 'female-light': 169150 } },
  chinup: { w: 306, h: 704, bytes: { 'male-dark': 165946, 'male-light': 155970, 'female-dark': 167684, 'female-light': 158626 } },
  ohtri: { w: 218, h: 696, bytes: { 'male-dark': 116762, 'male-light': 104360, 'female-dark': 115748, 'female-light': 101908 } },
  dips: { w: 612, h: 568, bytes: { 'male-dark': 167988, 'male-light': 159676, 'female-dark': 171392, 'female-light': 162976 } },
  gobletsquat: { w: 280, h: 676, bytes: { 'male-dark': 147824, 'male-light': 137656, 'female-dark': 144196, 'female-light': 136356 } },
  floorpress: { w: 566, h: 408, bytes: { 'male-dark': 142488, 'male-light': 127998, 'female-dark': 141930, 'female-light': 128816 } },
  bbdeadlift: { w: 518, h: 668, bytes: { 'male-dark': 206620, 'male-light': 192260, 'female-dark': 204480, 'female-light': 191760 } },
  bbbench: { w: 632, h: 592, bytes: { 'male-dark': 190304, 'male-light': 191534, 'female-dark': 191912, 'female-light': 192866 } },
  bbsquat: { w: 626, h: 632, bytes: { 'male-dark': 223924, 'male-light': 207718, 'female-dark': 225598, 'female-light': 209602 } },
  bbfloor: { w: 638, h: 422, bytes: { 'male-dark': 164064, 'male-light': 165008, 'female-dark': 171174, 'female-light': 171792 } },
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
  rdl: { w: 537, h: 1008, bytes: { male: 255476, female: 248768 } },
  press: { w: 447, h: 1041, bytes: { male: 237468, female: 233758 } },
  curl: { w: 549, h: 1032, bytes: { male: 223714, female: 212952 } },
  latraise: { w: 969, h: 1002, bytes: { male: 268334, female: 262310 } },
  bulgarian: { w: 768, h: 966, bytes: { male: 284958, female: 281736 } },
  chinup: { w: 459, h: 1056, bytes: { male: 250428, female: 253828 } },
  ohtri: { w: 327, h: 1044, bytes: { male: 182626, female: 176292 } },
  gobletsquat: { w: 420, h: 1014, bytes: { male: 230022, female: 224252 } },
  bbdeadlift: { w: 777, h: 1002, bytes: { male: 324206, female: 320134 } },
  bbsquat: { w: 939, h: 948, bytes: { male: 351954, female: 381842 } },
};

module.exports = { USUAL, LARGE };
