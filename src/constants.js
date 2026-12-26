'use strict';
/* Shared constants. Pure — no DOM, no obsidian import. */

const VIEW_TYPE = 'gym-vault-view';

const DEFAULT_SETTINGS = {
  gymFolder: 'Gym',
  weekStart: 'mon',      // a WEEK_STARTS key: 'mon' | 'sat' | 'sun'
  openOnStartup: false,
  onboarded: false,
  runWeekNoticeSeen: false, // the one-time Running notice (page-running.js movedNotice)
  skin: 'apex',          // keys of SKINS — Apex is the default; a saved choice is never migrated
  accent: 'lime',        // keys of ACCENTS
  musicApp: 'none',      // keys of MUSIC_APPS — 'none' hides the guided-view button
  /* How the app counts back at you. Keys of SOUND_MODES. The per-session
     mute button is NOT this: mute means "silence right now", this means
     "when you do make a noise, make THIS one". */
  soundMode: 'voice',    // keys of SOUND_MODES
  /* A voiceURI from speechSynthesis.getVoices(). '' means the device
     default. Stored per-vault but resolved per-device: the voices on a
     phone are not the voices on a desktop, so a URI that isn't installed
     here falls back to the default rather than going silent. */
  voiceURI: '',
  /* Saved music links: [{name, url}]. The url is a share link the user
     pasted; music-link.js parses it at open time (never trusts a stored
     scheme) and settings-tab refuses anything it cannot parse. */
  playlists: [],
  /* Last-used guided-session setup, so a regular taps straight through the
     setup screen. FLAT KEYS ON PURPOSE: loadSettings() is a shallow
     Object.assign over DEFAULT_SETTINGS, so a nested `guide` object saved by
     an older version would replace the default wholesale and every key added
     later would arrive undefined. Flat keys each fall back on their own. */
  guideMode: 'reps',       // 'reps' (set-by-set, the original) | 'timed' (interval circuit)
  /* What every Start button opens (issue #28): 'guided' (the setup screen,
     then a led session) or 'log' (straight to the log, any order). The other
     one is always a tap away beside it — see startModes. */
  startOpens: 'guided',
  guideMinutes: 30,
  guideWarmup: false,
  guideCooldown: false,
  guideShuffle: false,
  guideTransitions: true,
  /* Seconds of rest between sets in REPS mode. The rest screen used to count
     UP with no target, so it never ended on its own and every set cost two
     taps — Done, then Next. It counts down from here instead and moves on by
     itself; Next stays as "go now". Zero means no rest screen at all, which
     is the "rest (if any)" case. */
  guideRestSeconds: 60,
  /* The timing of a TIMED circuit (src/timing.js owns the ranges and the clamp): seconds of work per exercise, seconds between
     two exercises, and a longer rest break after every N exercises. Shared by every device on the vault, like guideMinutes. */
  guideWorkSeconds: 45,
  guideBetweenSeconds: 10,
  guideBreaks: false,
  guideBreakEvery: 6,
  guideBreakSeconds: 30,
  /* The timed dial counts 'minutes' or whole 'rounds'; guideRounds is the rounds count (1-20). */
  guideBy: 'minutes',
  guideRounds: 3,
  /* Raw base of a plan library repo (see RuanPienaarCode/gym_plans). Any
     repo with the same shape — plans.json + plans/ + exercises/ — works. */
  planRepo: 'https://raw.githubusercontent.com/RuanPienaarCode/gym_plans/main',
  /* XP, levels, the weekly quest and medals (rewards.js). Off means nothing is awarded and the ledger is never read. */
  rewards: true,
  /* Calm motion (quiet-motion.js): no confetti, no looping pulses, still exercise images. */
  quietMotion: false,
  /* Calm colours (CALM_PALETTES): 'accent' = sage paper with the Accent color. */
  calmPalette: 'accent',
  /* Instruction images play their start/finish frames as an animation (the live
     set's thumbnail and the full-screen viewer; media-cycle.js autoPlayMedia
     is the one rule, and a missing key means ON). The Muscle Map obeys the same
     rule on the exercise page, the live set and in the viewer. */
  animateMedia: true,
  /* The Muscle Map (exercises that have a motion; motion-library.js): how much
     it explains, and which body it draws. Flat keys for the same shallow-merge
     reason as the rest; motion-library visualPrefs() normalises anything
     unexpected (a hand-edited value, a missing key) back to these. */
  exerciseVisual: 'basic',  // 'basic' | 'detailed'
  exerciseBody: 'male',     // 'male' | 'female'
  /* The unit LIFTED weights are entered and shown in (issue #29; units.js owns
     it): 'kg' | 'lb'. A saved note is never rewritten, only read in it. Body
     weight stays in kg. Anything else reads as kg (units.weightUnit). */
  weightUnit: 'kg',
  /* The kit there is, as the exercises name it (swap.js kitChoices). Empty is "not filled
     in": swaps then go by bodyweight plus what that day's session uses. */
  equipmentHave: [],
};

/* How a guided session is played — [key, name, description]. Keys are what
   `guideMode` stores. Two genuinely different sessions, not a display
   preference: see page-session-setup.js. */
/* Human names for the routes a Back button can land on, so a nested page's
   label can say where it will actually take you instead of a bare "Back".
   Only the pages a back stack can hold need an entry — ctx.backTo falls back
   to the caller's own default. */
const PAGE_TITLES = {
  dashboard: 'Today',
  exercises: 'Exercises',
  plans: 'Plans',
  goals: 'Goals',
  running: 'Running',
  history: 'History',
  profile: 'Profile',
  export: 'Export',
  records: 'Records',
  'run-records': 'Running records',
  exercise: 'the exercise',
  browse: 'Browse',
  log: 'the log',
};

const GUIDE_MODES = [
  ['reps', 'Reps', 'One set at a time. You decide when each one is done.'],
  ['timed', 'Timed circuit', 'The clock runs the session. Hands free, eyes up.'],
];

/* The rest dial's range and step, in seconds. 0 is a real choice — no rest
   screen — which is why the floor is not the step. */
const GUIDE_REST = { min: 0, max: 300, step: 15 };

/* The duration dial's range and step, in minutes. */
const GUIDE_MINUTES = { min: 5, max: 90, step: 5 };

/* Selectable styles. Each key maps to a gv-skin-<key> class on the app root;
   the skin blocks live at the END of src/styles.css so they win ties. Apex
   is first because it is the default; the order is only the dropdown's. */
const SKINS = [
  ['apex', 'Apex — forward-leaning slabs, giant condensed italic, one accent'],
  ['lockin', 'Lock In — black + one hot accent, slanted slabs, giant italic type'],
  ['floor', 'Editorial Floor — a solid accent header, rows as blocks with an accent edge'],
  ['editorial', 'Editorial — magazine cover: huge type, hairlines, no floods'],
  ['calm', 'Calm — soft cards, quiet type, the accent as a gentle tint'],
];

/* Apex and Lock In are one poster in two palettes (slabs, giant condensed
   italic type, one accent). The rules they have in common are written ONCE in
   styles.css against `.gv-skin-poster`; the app root (and the rep-counter
   modal, which wears the skin too) carries that class IN ADDITION to
   gv-skin-<key>. Floor and Editorial do not. tests/skin-family.test.cjs pins
   that every place that sets the skin class sets this one. */
const POSTER_SKINS = ['apex', 'lockin'];
const skinClasses = skin => (POSTER_SKINS.indexOf(skin) >= 0 ? [`gv-skin-${skin}`, 'gv-skin-poster'] : [`gv-skin-${skin}`]);

/* Accent palettes. Each key maps to a gv-accent-<key> class that re-points
   the --gv-lime* tokens; the color values live ONLY in styles.css (one
   declaration per palette — never restate a hex here). */
const ACCENTS = [
  ['lime', 'Lime'],
  ['volt', 'Volt (yellow)'],
  ['blaze', 'Blaze (orange)'],
  ['electric', 'Electric (cyan)'],
  ['punch', 'Punch (magenta)'],
  ['olive', 'Olive (deep green)'],
];

/* Calm colours — Settings › Calm colour, the dropdown under Style while the
   style is Calm. Twelve complete palettes for the Calm
   style: a paper AND its own accent, light and dark. 'accent' (the default) is
   what Calm always was: sage paper and the Accent color above. The others are
   Calm-only accent classes (.gv-app.gv-skin-calm.gv-accent-<key> in styles.css);
   accentFor() below is the one place that decides which class a root wears.
   Lagoon is built from the ten colours Ruan supplied on 16 Nov 2026; Aurora,
   Sorbet, Carnival and Forest from the four sets of five he supplied on 17 Nov.
   tests/calm-palettes.test.cjs */
const CALM_PALETTES = [
  ['accent', 'Sage, with your accent color'],
  ['oat', 'Oat — warm paper, olive green'],
  ['sea', 'Sea glass — pale aqua, deep teal'],
  ['blush', 'Blush — soft rose, berry'],
  ['lavender', 'Lavender — misty lilac, plum'],
  ['honey', 'Honey — warm cream, amber'],
  ['sky', 'Sky — pale blue, denim'],
  ['lagoon', 'Lagoon — mint, lime and ocean blues'],
  ['aurora', 'Aurora — pale aqua, indigo and neon pink'],
  ['sorbet', 'Sorbet — peach, rose, tangerine and gold'],
  ['carnival', 'Carnival — lilac, violet, pink and amber'],
  ['forest', 'Forest — vanilla cream, sea green and dark teal'],
];

/* Does the user's accent show in this look? Not under a Calm colour with an
   accent of its own. Settings offers Accent color by this same rule. */
function accentApplies(settings) {
  return !(settings && settings.skin === 'calm' && calmPaletteOf(settings) !== 'accent');
}

/* The accent class an app root (or a gym modal) wears: the user's accent, or
   the Calm palette when that brings its own. */
function accentFor(settings) {
  return accentApplies(settings) ? (settings && settings.accent) || 'lime' : calmPaletteOf(settings);
}

/* The stored Calm colour, or 'accent' (Sage) when it is missing or unknown. */
function calmPaletteOf(settings) {
  const pal = settings ? settings.calmPalette : undefined;
  return CALM_PALETTES.some(p => p[0] === pal) ? pal : 'accent';
}

/* Music-app shortcut shown in guided sessions. Keys (besides 'none') must
   match src/music-link.js's MUSIC_LINKS — that module owns the actual
   scheme/https URLs, this is just the settings-dropdown label list. */
const MUSIC_APPS = [
  ['none', 'None'],
  ['spotify', 'Spotify'],
  ['apple-music', 'Apple Music'],
];

/* How a rep count, a countdown or a record is announced — [key, name,
   description]. Keys are what `soundMode` stores.

   Every one of these is a real capability question on the device, not a
   preference the app can simply honour: speech needs speechSynthesis, beeps
   need WebAudio, vibration needs navigator.vibrate (which iOS WebKit does
   NOT implement — it is Android-only in practice). sound.js owns the
   probing and the fallback; this list is only the vocabulary. */
const SOUND_MODES = [
  ['voice', 'Voice', 'Counts each rep out loud, and says when you break a record.'],
  /* The user's own recordings (voice-pack.js lists them; the Your voice page
     records them). Anything not recorded yet is spoken by the device voice,
     per announcement — never skipped. */
  ['custom', 'My voice', 'Your own recordings count you in and count you back. Anything you have not recorded yet is spoken by the device voice.'],
  ['beep', 'Beeps', 'A short tone per rep instead of a voice. Works where speech does not.'],
  ['vibrate', 'Vibration', 'A buzz per rep, nothing audible. Android only — iOS does not allow it.'],
  ['silent', 'Silent', 'No sound at all. The count is still on screen, and still read by a screen reader.'],
];

/* Weekday keys in plan headings — `## Pull Priority (mon)`. Order is the
   canonical mon-first order; startOfWeek() in dates.js handles the sun-start
   setting, this array never reorders. */
/* The days a week may start on, as Settings offers them. dates.startOfWeek
   accepts any weekday key; this list is the choice, in the order shown. */
const WEEK_STARTS = [['mon', 'Monday'], ['sat', 'Saturday'], ['sun', 'Sunday']];

/* Start opens (settings.startOpens) — [key, name]. */
const START_OPENS = [['guided', 'Guided session'], ['log', 'Log screen']];

/* What a Start button opens and what sits one tap beside it. ONE rule for the
   Today hero, the "Also today" card and every Plans day card. Anything but
   'log' (missing, hand-edited) is Guided, the behaviour before the setting. */
function startModes(settings) {
  const log = !!settings && settings.startOpens === 'log';
  return log ? { primary: 'log', alt: 'guided', altLabel: 'Guided' } : { primary: 'guided', alt: 'log', altLabel: 'Log manually' };
}

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAY_LABELS = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
  /* `any` is the wildcard weekday plan-parse.js already parses and
     controller.js's resolveDaysOn already gives real behaviour to (an
     active plan's own `any` day fills whichever weekday it does not
     otherwise claim) — but nothing offered it as something you could
     WRITE from the app, only something a hand-edited or downloaded plan
     could already contain (0.11.2 journey audit, finding L12). Named in
     the house voice here, not as the raw parser token. */
  any: 'Any day (fills the gap)',
};

/* The one column declaration per flat table (learned the hard way in the
   budget plugin: two figures derived by different rules is the recurring bug
   shape, and reordered columns silently corrupt every reader). APPEND-ONLY —
   never reorder, never rename a key. `label` is what lands in the markdown
   header row; `key` is what the code uses. */
const BODY_COLUMNS = [
  { key: 'date',        label: 'Date' },
  { key: 'weight_kg',   label: 'Weight (kg)' },
  { key: 'body_fat_pct', label: 'Body fat %' },
  { key: 'chest_cm',    label: 'Chest (cm)' },
  { key: 'waist_cm',    label: 'Waist (cm)' },
  { key: 'hips_cm',     label: 'Hips (cm)' },
  { key: 'arm_cm',      label: 'Arm (cm)' },
  { key: 'thigh_cm',    label: 'Thigh (cm)' },
  { key: 'resting_hr',  label: 'Resting HR' },
  { key: 'note',        label: 'Note' },
  /* Clinical markers from a health check (the "health stats" half of this
     app). APPENDED after `note` on purpose: the mapping is POSITIONAL, so
     inserting them mid-list would silently re-read every existing row's
     note column as a blood-pressure reading. Ugly order, correct data. */
  { key: 'bp_systolic',  label: 'Systolic (mmHg)' },
  { key: 'bp_diastolic', label: 'Diastolic (mmHg)' },
  { key: 'cholesterol',  label: 'Cholesterol (mmol/L)' },
  { key: 'glucose',      label: 'Glucose (mmol/L)' },
];

const WORKOUT_COLUMNS = [
  { key: 'exercise',  label: 'Exercise' },
  { key: 'set',       label: 'Set' },
  { key: 'reps',      label: 'Reps' },
  { key: 'weight_kg', label: 'Weight (kg)' },
  { key: 'seconds',   label: 'Time (s)' },
  { key: 'note',      label: 'Note' },
  /* Running. Appended (positional mapping — see BODY_COLUMNS note). */
  { key: 'distance_km', label: 'Distance (km)' },
];

/* Exercise kinds and goal metrics — closed vocabularies the UI renders
   pickers from. */
const EXERCISE_TYPES = ['strength', 'cardio', 'mobility', 'skill'];
const GOAL_METRICS = [
  'exercise-reps',      // best reps in a single set of `exercise`
  'exercise-reps-session', // most reps in one session, all its sets of `exercise` added up
  'exercise-duration',  // best seconds in a single set of `exercise`
  'exercise-weight',    // heaviest weight lifted in any set of `exercise`
  'exercise-distance',  // longest single distance of `exercise` (km)
  'body-weight',        // latest Body Log weight
  'workouts-per-week',  // sessions logged in the current week
  'minutes-per-week',   // saved minutes of this week's sessions (sum of duration_min)
];

const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves', 'full body'];

module.exports = {
  VIEW_TYPE, DEFAULT_SETTINGS, WEEK_STARTS, START_OPENS, startModes, WEEKDAYS, WEEKDAY_LABELS, SKINS, POSTER_SKINS, skinClasses, ACCENTS, CALM_PALETTES, accentApplies, accentFor, calmPaletteOf, MUSIC_APPS, SOUND_MODES,
  GUIDE_MODES, GUIDE_MINUTES, GUIDE_REST, PAGE_TITLES,
  BODY_COLUMNS, WORKOUT_COLUMNS, EXERCISE_TYPES, GOAL_METRICS, MUSCLE_GROUPS,
};
