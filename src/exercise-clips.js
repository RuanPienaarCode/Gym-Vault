'use strict';
/* THE MOVING EXERCISE CLIPS: which exercises have one, which sheet to play, in what order. Pure - no DOM, no obsidian.

   A clip is a 3D body doing the exercise, its working muscles coloured in: all its frames on ONE WebP sheet, read left to
   right and then down. Each clip says how many frames it has and how they are laid out (`frames`, `cols`, `rows`; twelve on
   4 x 3 unless it says otherwise). Four sheets each: a male and a female body, for a dark and a light page. The sheets are NOT in this repo or in
   the plugin's own files; they are downloaded when first needed (exercise-clip-store.js) from CLIPS_BASE.

   A clip never touches a note. It is looked up by the exercise's NAME and shown in place of the starter pictures. The order
   on every page is: the note's own `motion:` or a drawn muscle map, then the user's OWN picture, then the clip, then the
   starter pictures (clipFor), which show only when the clip cannot be had. A clip marked `first` goes ahead of the muscle map
   the app gives its name (never of a `motion:` the note asks for), with a button between the two. */

const { isSeedMediaUrl } = require('./seed');
const { USUAL, LARGE } = require('./exercise-clip-sizes');
const { urlKey } = require('./url-key');
const { motionFor, visualPrefs } = require('./motion-library');

/* Where the sheets are downloaded from: one folder per version (a tag), holding <key>-<body>-<theme>.webp and the larger
   <key>-<body>-dark-large.webp. A published file never changes. A new or changed clip comes out under a NEW tag and only its
   own `version` below moves: that is in its address and in the name it is stored under, so every other clip keeps both, and
   nobody downloads it again. */
const CLIPS_BASE = 'https://raw.githubusercontent.com/RuanPienaarCode/gym-vault-clips';

const SHAPE = { frames: 12, cols: 4, rows: 3 };
const DOUBLE = { frames: 24, cols: 4, rows: 6 };
const FED = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

/* still: the frame shown when nothing may move. stock: the pictures the starter notes and the plan library give this
   exercise, as [url, bytes] - see isStock. also: a second name for the same movement. version: v1 when not given. first:
   shown ahead of the muscle map of the same name. ahead: in lists its still goes before the starter photo, which shows another
   version of the movement. Each also gets its key and its measured w, h and bytes (exercise-clip-sizes.js). */
const CLIPS = {
  deadlift: { name: 'Kettlebell Deadlift', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [['https://wger.de/media/exercise-images/1003/772d6e47-3865-4944-9255-7435d0b06782.png', 197184]] },
  revlunge: { name: 'Reverse Lunge', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Dumbbell_Lunges/0.jpg', 55460], [FED + 'Dumbbell_Lunges/1.jpg', 61678]] },
  slbridge: { name: 'Single-leg Glute Bridge', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Single_Leg_Glute_Bridge/0.jpg', 54678], [FED + 'Single_Leg_Glute_Bridge/1.jpg', 55170]] },
  bandwalk: { name: 'Band Lateral Walk', play: 'there-and-back', stepMs: 105, dwellMs: 100, still: 5,
    stock: [[FED + 'Monster_Walk/0.jpg', 42236], [FED + 'Monster_Walk/1.jpg', 42050]] },
  deadbug: { name: 'Dead Bug', play: 'there-and-back', stepMs: 125, dwellMs: 250, still: 11,
    stock: [[FED + 'Dead_Bug/0.jpg', 45381], [FED + 'Dead_Bug/1.jpg', 46759]] },
  suitcase: { name: 'Kettlebell Suitcase Carry', play: 'loop', stepMs: 110, dwellMs: 0, still: 0,
    stock: [] },
  boxsquat: { name: 'Kettlebell Box Squat', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Goblet_Squat/0.jpg', 34299], [FED + 'Goblet_Squat/1.jpg', 34362]] },
  stepup: { name: 'Box Step-ups', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 0,
    stock: [[FED + 'Step-up_with_Knee_Raise/0.jpg', 50253], [FED + 'Step-up_with_Knee_Raise/1.jpg', 54122]] },
  sts: { name: 'Single-leg Sit-to-Stand', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [['https://upload.wikimedia.org/wikipedia/commons/8/88/Exercise_Chair_Squat.png', 396353]] },
  calf: { name: 'Single-leg Calf Raise', play: 'there-and-back', stepMs: 105, dwellMs: 300, still: 11,
    stock: [[FED + 'Calf_Raise_On_A_Dumbbell/0.jpg', 49640], [FED + 'Calf_Raise_On_A_Dumbbell/1.jpg', 49784]] },
  sideplank: { name: 'Side Plank', play: 'there-and-back', stepMs: 105, dwellMs: 2500, still: 11,
    stock: [[FED + 'Side_Bridge/0.jpg', 69518], [FED + 'Side_Bridge/1.jpg', 63711]] },
  birddog: { name: 'Bird Dog', play: 'there-and-back', stepMs: 110, dwellMs: 1500, still: 11,
    stock: [['https://wger.de/media/exercise-images/957/0fd94587-6021-4763-856e-7227f5fcba2a.png', 77955]] },
  farmer: { name: "Farmer's Carry", play: 'loop', stepMs: 110, dwellMs: 0, still: 0,
    stock: [[FED + 'Farmers_Walk/0.jpg', 54501], [FED + 'Farmers_Walk/1.jpg', 51227]] },
  rdl: { version: 'v2', name: 'Romanian Deadlift', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Romanian_Deadlift/0.jpg', 59859], [FED + 'Romanian_Deadlift/1.jpg', 57367]] },
  row: { version: 'v2', name: 'One-arm Dumbbell Row', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'One-Arm_Dumbbell_Row/0.jpg', 70752], [FED + 'One-Arm_Dumbbell_Row/1.jpg', 71407]] },
  press: { version: 'v2', name: 'Standing Dumbbell Press', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Standing_Dumbbell_Press/0.jpg', 51603], [FED + 'Standing_Dumbbell_Press/1.jpg', 52825]] },
  curl: { version: 'v2', name: 'Dumbbell Curl', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Dumbbell_Bicep_Curl/0.jpg', 57223], [FED + 'Dumbbell_Bicep_Curl/1.jpg', 58066]] },
  latraise: { version: 'v2', name: 'Lateral Raise', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Side_Lateral_Raise/0.jpg', 57101], [FED + 'Side_Lateral_Raise/1.jpg', 56355]] },
  plank: { version: 'v2', name: 'Plank', play: 'there-and-back', stepMs: 105, dwellMs: 2500, still: 11,
    stock: [[FED + 'Plank/0.jpg', 43296], [FED + 'Plank/1.jpg', 43135]] },
  bulgarian: { version: 'v2', name: 'Bulgarian Split Squat', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Split_Squat_with_Dumbbells/0.jpg', 136429], [FED + 'Split_Squat_with_Dumbbells/1.jpg', 143547]] },
  chinup: { version: 'v2', name: 'Chin-ups', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Chin-Up/0.jpg', 45846], [FED + 'Chin-Up/1.jpg', 45627]] },
  ohtri: { version: 'v2', name: 'Overhead Triceps Extension', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Seated_Triceps_Press/0.jpg', 59013], [FED + 'Seated_Triceps_Press/1.jpg', 60767]] },
  /* bench dips: hands on a box behind you. Straight-bar Dips is another movement and has no clip. */
  dips: { version: 'v2', name: 'Tricep Dips', also: ['Bench Dips'], play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Bench_Dips/0.jpg', 58381], [FED + 'Bench_Dips/1.jpg', 58433]] },
  gobletsquat: { version: 'v2', name: 'Goblet Squat', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11,
    stock: [[FED + 'Goblet_Squat/0.jpg', 34299], [FED + 'Goblet_Squat/1.jpg', 34362]] },
  floorpress: { version: 'v2', name: 'Dumbbell Floor Press', play: 'there-and-back', stepMs: 105, dwellMs: 600, still: 0,
    stock: [[FED + 'Dumbbell_Floor_Press/0.jpg', 44549], [FED + 'Dumbbell_Floor_Press/1.jpg', 45309]] },
  /* the barbell lifts: the library gives them no picture. The floor press is filmed from the top down, so its still is frame 0. */
  bbdeadlift: { version: 'v3', name: 'Barbell Deadlift', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11, stock: [] },
  bbbench: { version: 'v3', name: 'Barbell Bench Press', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11, stock: [] },
  bbsquat: { version: 'v3', name: 'Barbell Squat', play: 'there-and-back', stepMs: 105, dwellMs: 150, still: 11, stock: [] },
  bbfloor: { version: 'v3', name: 'Barbell Floor Press', play: 'there-and-back', stepMs: 105, dwellMs: 600, still: 0, stock: [] },
  /* twice the frames, on 4 x 6 */
  pullup: { ...DOUBLE, version: 'v4', name: 'Pull-ups', also: ['Pull-up', 'Pullups', 'Pullup'], first: true, play: 'there-and-back', stepMs: 50, dwellMs: 205, still: 23,
    stock: [[FED + 'Pullups/0.jpg', 42281], [FED + 'Pullups/1.jpg', 40018], ['https://wger.de/media/exercise-images/475/b0554016-16fd-4dbe-be47-a2a17d16ae0e.jpg', 91689]] },
  pushup: { ...DOUBLE, version: 'v4', name: 'Push-ups', also: ['Push-up'], first: true, play: 'there-and-back', stepMs: 50, dwellMs: 205, still: 23,
    stock: [[FED + 'Pushups/0.jpg', 66786], [FED + 'Pushups/1.jpg', 64283]] },
  /* two hands; the starter photos show the one-arm swing */
  swing: { ...DOUBLE, version: 'v4', name: 'Kettlebell Swing', ahead: true, play: 'there-and-back', stepMs: 50, dwellMs: 205, still: 23,
    stock: [[FED + 'One-Arm_Kettlebell_Swings/0.jpg', 35521], [FED + 'One-Arm_Kettlebell_Swings/1.jpg', 35451]] },
  /* stored backwards, so the long pause is at the shoulder, frame 0 of the lift as it is done */
  pushpress: { ...DOUBLE, version: 'v4', name: 'Kettlebell Push Press', play: 'there-and-back', stepMs: 50, dwellMs: 1150, still: 0, stock: [] },
  cablerow: { ...DOUBLE, version: 'v4', name: 'Seated Cable Row', play: 'there-and-back', stepMs: 50, dwellMs: 205, still: 23, stock: [] },
  getup: { ...DOUBLE, version: 'v4', name: 'Turkish Get-Up', play: 'there-and-back', stepMs: 200, dwellMs: 500, still: 15,
    stock: [[FED + 'Kettlebell_Turkish_Get-Up_Squat_style/0.jpg', 36960], [FED + 'Kettlebell_Turkish_Get-Up_Squat_style/1.jpg', 36787]] },
};
for (const key of Object.keys(CLIPS)) CLIPS[key] = Object.assign({}, SHAPE, CLIPS[key], USUAL[key], { key, version: CLIPS[key].version || 'v1' });

const normName = s => String(s === null || s === undefined ? '' : s).replace(/[\u2018\u2019]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ');
const BY_NAME = new Map(Object.values(CLIPS).flatMap(c => [c.name].concat(c.also || []).map(n => [normName(n), c])));
const clipNamed = name => BY_NAME.get(normName(name)) || null;

/* The frames in playing order. there-and-back runs up to the last frame and back to frame 1 (0 is where it starts again). */
function sequence(clip) {
  const up = Array.from({ length: clip.frames }, (_, i) => i);
  return clip.play === 'loop' ? up : up.concat(up.slice(1, -1).reverse());
}

/* How long `frame` stays on screen: one step, plus the clip's pause at the far end of a there-and-back. */
const holdMs = (clip, frame) => clip.stepMs + (clip.play !== 'loop' && frame === clip.frames - 1 ? clip.dwellMs : 0);

/* Where `frame` sits on a sheet of w x h frames, in pixels: left to right, then down. */
const cell = ({ w, h, cols }, frame) => [(frame % cols) * w, Math.floor(frame / cols) * h];

/* The one sheet to play. The body is Settings -> "Muscle map body", read by the same rule the muscle map uses. */
function sheetFor(clip, settings, theme) {
  const variant = `${visualPrefs(settings).body}-${theme === 'dark' ? 'dark' : 'light'}`;
  return sheet(clip, `${clip.key}-${variant}.webp`, clip, clip.bytes[variant]);
}
const sheet = ({ version, cols, rows }, file, { w, h }, bytes) => ({ file, version, url: `${CLIPS_BASE}/${version}/${file}`, bytes, w, h, cols, width: w * cols, height: h * rows });

/* The larger sheet for full screen: the same frames at 1.5 times the size, always dark. null when this clip has none. */
function largeSheetFor(clip, settings) {
  const large = LARGE[clip.key], body = visualPrefs(settings).body;
  return large ? sheet(clip, `${clip.key}-${body}-dark-large.webp`, large, large.bytes[body]) : null;
}

/* Is this `image:` value a picture the APP gave the exercise, not one the user chose? Either a link to a starter host (the rule
   "Refresh starter media" already replaces by), or the file "Download images for offline" stored for a known picture: named
   by its URL's key or, in the first versions, by its place in the list (0.jpg), where only the exact size proves it.
   Anything that cannot be proved is the user's. `sizeOf(value)` gives a vault file's size, or null. */
function isStock(clip, value, sizeOf) {
  const v = String(value).trim();
  if (/^https?:/i.test(v)) return isSeedMediaUrl(v) || clip.stock.some(([url]) => url === v);
  const m = /([^/\\|[\]]+)\.(?:jpe?g|png|webp|gif)(?:\|[^\]]*)?(?:\]\])?$/i.exec(v);
  if (!m) return false;
  if (clip.stock.some(([url]) => urlKey(url) === m[1])) return true;
  if (!/^\d$/.test(m[1]) || typeof sizeOf !== 'function') return false;
  const known = clip.stock[Number(m[1])];
  return !!known && sizeOf(v) === known[1];
}

/* The clip this exercise shows, or null: none made, a note that has a muscle map (see `first`), or a picture of the user's own. */
function clipFor(ex, sizeOf) {
  const clip = ex ? clipNamed(ex.name) : null;
  if (!clip || (motionFor(ex) && !(clip.first && !(ex.fm && ex.fm.motion)))) return null;
  const image = ex.fm ? ex.fm.image : null;
  const list = (Array.isArray(image) ? image : [image]).filter(v => v !== null && v !== undefined && String(v).trim() !== '');
  return list.every(v => isStock(clip, v, sizeOf)) ? clip : null;
}

module.exports = { CLIPS, LARGE, CLIPS_BASE, clipNamed, clipFor, sequence, holdMs, cell, sheetFor, largeSheetFor };
