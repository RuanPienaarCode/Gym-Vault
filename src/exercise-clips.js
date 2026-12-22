'use strict';
/* THE MOVING EXERCISE CLIPS: which exercises have one, which sheet to play, in what order. Pure - no DOM, no obsidian.

   A clip is a 3D body doing the exercise, its working muscles coloured in: twelve frames on ONE WebP sheet, four across and
   three down. Four sheets each: a male and a female body, for a dark and a light page. The sheets are NOT in this repo or in
   the plugin's own files; they are downloaded when first needed (exercise-clip-store.js) from CLIPS_BASE.

   A clip never touches a note. It is looked up by the exercise's NAME and shown in place of the starter pictures. The order
   on every page is: the note's own `motion:` or a drawn muscle map, then the user's OWN picture, then the clip, then the
   starter pictures (clipFor). */

const { isSeedMediaUrl } = require('./seed');
const { urlKey } = require('./url-key');
const { motionFor, visualPrefs } = require('./motion-library');

/* Where the sheets are downloaded from: one folder holding <key>-<body>-<theme>.webp. A changed clip gets a NEW address (a new
   tag) and a new CLIPS_VERSION, never a changed file at the old one: stored copies are found again by version and size. */
const CLIPS_BASE = 'https://raw.githubusercontent.com/RuanPienaarCode/gym-vault-clips/v1';
const CLIPS_VERSION = 'v1';

const COLS = 4, ROWS = 3, FRAMES = COLS * ROWS;
const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

/* w, h: one frame, in pixels. still: the frame shown when nothing may move. bytes: each sheet's exact size, which is how a
   cut-off download is told from a whole one. stock: the pictures the starter notes and the plan library give this exercise,
   as [url, bytes] - see isStock. */
const CLIPS = {
  deadlift: { name: 'Kettlebell Deadlift', w: 321, h: 673, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    bytes: { 'male-dark': 157804, 'male-light': 146658, 'female-dark': 155704, 'female-light': 146606 },
    stock: [['https://wger.de/media/exercise-images/1003/772d6e47-3865-4944-9255-7435d0b06782.png', 197184]] },
  revlunge: { name: 'Reverse Lunge', w: 327, h: 638, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    bytes: { 'male-dark': 128502, 'male-light': 118990, 'female-dark': 129088, 'female-light': 120428 },
    stock: [[FED + 'Dumbbell_Lunges/0.jpg', 55460], [FED + 'Dumbbell_Lunges/1.jpg', 61678]] },
  slbridge: { name: 'Single-leg Glute Bridge', w: 583, h: 338, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    bytes: { 'male-dark': 136890, 'male-light': 125690, 'female-dark': 137182, 'female-light': 128814 },
    stock: [[FED + 'Single_Leg_Glute_Bridge/0.jpg', 54678], [FED + 'Single_Leg_Glute_Bridge/1.jpg', 55170]] },
  bandwalk: { name: 'Band Lateral Walk', w: 286, h: 638, play: 'there-and-back', stepMs: 105, dwellMs: 100, still: 5,
    bytes: { 'male-dark': 153132, 'male-light': 141162, 'female-dark': 158672, 'female-light': 144254 },
    stock: [[FED + 'Monster_Walk/0.jpg', 42236], [FED + 'Monster_Walk/1.jpg', 42050]] },
  deadbug: { name: 'Dead Bug', w: 595, h: 311, play: 'there-and-back', stepMs: 125, dwellMs: 250, still: 11,
    bytes: { 'male-dark': 119844, 'male-light': 110018, 'female-dark': 122418, 'female-light': 113504 },
    stock: [[FED + 'Dead_Bug/0.jpg', 45381], [FED + 'Dead_Bug/1.jpg', 46759]] },
  suitcase: { name: 'Kettlebell Suitcase Carry', w: 280, h: 685, play: 'loop', stepMs: 110, dwellMs: 0, still: 0,
    bytes: { 'male-dark': 187776, 'male-light': 172024, 'female-dark': 180872, 'female-light': 167142 },
    stock: [] },
  boxsquat: { name: 'Kettlebell Box Squat', w: 391, h: 674, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    bytes: { 'male-dark': 169188, 'male-light': 159514, 'female-dark': 169614, 'female-light': 160628 },
    stock: [[FED + 'Goblet_Squat/0.jpg', 34299], [FED + 'Goblet_Squat/1.jpg', 34362]] },
  stepup: { name: 'Box Step-ups', w: 263, h: 677, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 0,
    bytes: { 'male-dark': 130650, 'male-light': 122216, 'female-dark': 129404, 'female-light': 122298 },
    stock: [[FED + 'Step-up_with_Knee_Raise/0.jpg', 50253], [FED + 'Step-up_with_Knee_Raise/1.jpg', 54122]] },
  sts: { name: 'Single-leg Sit-to-Stand', w: 523, h: 648, play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    bytes: { 'male-dark': 188562, 'male-light': 178600, 'female-dark': 189140, 'female-light': 180202 },
    stock: [['https://upload.wikimedia.org/wikipedia/commons/8/88/Exercise_Chair_Squat.png', 396353]] },
  calf: { name: 'Single-leg Calf Raise', w: 351, h: 677, play: 'there-and-back', stepMs: 105, dwellMs: 300, still: 11,
    bytes: { 'male-dark': 128692, 'male-light': 126388, 'female-dark': 128160, 'female-light': 126982 },
    stock: [[FED + 'Calf_Raise_On_A_Dumbbell/0.jpg', 49640], [FED + 'Calf_Raise_On_A_Dumbbell/1.jpg', 49784]] },
  sideplank: { name: 'Side Plank', w: 512, h: 269, play: 'there-and-back', stepMs: 105, dwellMs: 2500, still: 11,
    bytes: { 'male-dark': 115336, 'male-light': 110608, 'female-dark': 111904, 'female-light': 106714 },
    stock: [[FED + 'Side_Bridge/0.jpg', 69518], [FED + 'Side_Bridge/1.jpg', 63711]] },
  birddog: { name: 'Bird Dog', w: 626, h: 218, play: 'there-and-back', stepMs: 110, dwellMs: 1500, still: 11,
    bytes: { 'male-dark': 106600, 'male-light': 99082, 'female-dark': 103486, 'female-light': 96882 },
    stock: [['https://wger.de/media/exercise-images/957/0fd94587-6021-4763-856e-7227f5fcba2a.png', 77955]] },
  farmer: { name: "Farmer's Carry", w: 289, h: 685, play: 'loop', stepMs: 110, dwellMs: 0, still: 0,
    bytes: { 'male-dark': 180388, 'male-light': 166512, 'female-dark': 173398, 'female-light': 159938 },
    stock: [[FED + 'Farmers_Walk/0.jpg', 54501], [FED + 'Farmers_Walk/1.jpg', 51227]] },
};
for (const key of Object.keys(CLIPS)) CLIPS[key].key = key;

const normName = s => String(s === null || s === undefined ? '' : s).replace(/[\u2018\u2019]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ');
const BY_NAME = new Map(Object.values(CLIPS).map(c => [normName(c.name), c]));
const clipNamed = name => BY_NAME.get(normName(name)) || null;

/* The frames in playing order. there-and-back runs up to the last frame and back to frame 1 (0 is where it starts again). */
function sequence(clip) {
  const up = Array.from({ length: FRAMES }, (_, i) => i);
  return clip.play === 'loop' ? up : up.concat(up.slice(1, -1).reverse());
}

/* How long `frame` stays on screen: one step, plus the clip's pause at the far end of a there-and-back. */
const holdMs = (clip, frame) => clip.stepMs + (clip.play !== 'loop' && frame === FRAMES - 1 ? clip.dwellMs : 0);

/* Where `frame` sits on the sheet, in pixels: left to right, then down. */
const cell = (clip, frame) => [(frame % COLS) * clip.w, Math.floor(frame / COLS) * clip.h];

/* The one sheet to play. The body is Settings -> "Muscle map body", read by the same rule the muscle map uses. */
function sheetFor(clip, settings, theme) {
  const variant = `${visualPrefs(settings).body}-${theme === 'dark' ? 'dark' : 'light'}`;
  const file = `${clip.key}-${variant}.webp`;
  return { file, url: `${CLIPS_BASE}/${file}`, bytes: clip.bytes[variant], width: clip.w * COLS, height: clip.h * ROWS };
}

/* Is this `image:` value a picture the APP gave the exercise, not one the user chose? Either a link to a starter host (the rule
   "Refresh starter media" already replaces by), or the file "Download images for offline" stored for a known picture: named
   by its URL's key or, in the first versions, by its place in the list (0.jpg), where only the exact size proves it.
   Anything that cannot be proved is the user's. `sizeOf(value)` gives a vault file's size, or null. */
function isStock(clip, value, sizeOf) {
  const v = String(value).trim();
  if (/^https?:/i.test(v)) return isSeedMediaUrl(v) || clip.stock.some(([url]) => url === v);
  const m = /([^/\\|\]]+)\.(?:jpe?g|png|webp|gif)(?:\|[^\]]*)?(?:\]\])?$/i.exec(v);
  if (!m) return false;
  if (clip.stock.some(([url]) => urlKey(url) === m[1])) return true;
  if (!/^\d$/.test(m[1]) || typeof sizeOf !== 'function') return false;
  const known = clip.stock[Number(m[1])];
  return !!known && sizeOf(v) === known[1];
}

/* The clip this exercise shows, or null: none made, a note that has a muscle map, or a picture of the user's own. */
function clipFor(ex, sizeOf) {
  const clip = ex ? clipNamed(ex.name) : null;
  if (!clip || motionFor(ex)) return null;
  const image = ex.fm ? ex.fm.image : null;
  const list = (Array.isArray(image) ? image : [image]).filter(v => v !== null && v !== undefined && String(v).trim() !== '');
  return list.every(v => isStock(clip, v, sizeOf)) ? clip : null;
}

module.exports = { CLIPS, CLIPS_BASE, CLIPS_VERSION, FRAMES, clipNamed, clipFor, sequence, holdMs, cell, sheetFor };
