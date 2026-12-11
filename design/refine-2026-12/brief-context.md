# Gym Vault refinement — shared context for every lane

Read this whole file before starting. It is the only history you get.

## The ask (Ruan, 8 Dec 2026)

"The gym plugin needs work and refinement, spacing, font sizes, and we want to bring some
improvements from an app we used to use years back." He attached 23 phone screenshots of that
old app. The lanes: (1) measure the plugin as it is, (2) list what the old app does that the
plugin does not, (3) propose design and layout improvements as mockups.

Nothing in this run changes plugin source, the vault, or git history. No commits, no deploys.

## The plugin

- Repo: `/Users/Ruan/Dev/Obsidian Plugins/gym-vault` (branch `main` at cd6bb89, plugin id `gym-app`,
  public repo, in the Obsidian community store, manifest 0.20.0). Another session may edit this
  checkout at any time: do NOT write inside it except where your brief names a folder, never run
  git commands that change it, never touch `main.js` / `styles.css` at the root (build output).
- Source: `src/*.js` (plain JS, no framework, DOM built with `el()` from `src/dom.js`),
  `src/styles.css` (8,077 lines) + `src/font.css` (embedded Barlow Condensed). Root `styles.css`
  is font.css + styles.css, built by `npm run build` (esbuild; `node_modules` is absent in the
  primary checkout, so `npm ci` first, and only in a worktree).
- Pages: `src/page-*.js` (dashboard = Today, plans, browse, exercises, exercise-detail,
  session-setup, session, log, history, records, run-records, running, goals, profile, voice,
  export). Shell and routes: `src/controller.js`, `src/view.js`. Settings: `src/settings-tab.js`.
- Data is plain Markdown notes with frontmatter in a `Gym/` folder of the vault. No database,
  no server. Exercise pictures come from free-exercise-db (two frames per exercise, start and
  finish) and from the plugin's own drawn "Muscle Map" mannequin (`src/muscle-map.js`,
  `src/motion-*.js`) for push-up, squat and pull-up.
- Skins (Settings → Style), all scoped under `.gv-app.gv-skin-<name>`: `apex` (the DEFAULT and
  Ruan's own; dark = graphite, light = WHITE page and white cards with a hairline + drop lift;
  lime accent; Barlow Condensed 800/900 italic uppercase display type), `lockin`, `calm` (built
  for his wife; quiet, sentence case, short home, twelve colour palettes), and the older `floor`
  / `editorial`. `poster` is the shared family class for apex + lockin.
- Layout classes set by JS on narrow or short panes: `gv-narrow`, `gv-short`, `gv-shorter`.
- Shipped reference mockups already in the repo: `design/10-lock-in-apex.html` (what Apex was
  built from), `design/07-just-do-it.html` (Lock In), `design/index.html`.
- Existing browser harness: `_preview/*.html` + `_preview/entry.js` + `_preview/obsidian-stub.js`,
  built by `npm run preview` (writes `_preview/bundle.js` and `_preview/gym.css`). It has single
  pages (plans, setup, timed, apex-progress, runrecords, nav, counter, ...) but NO full-app page.
  Run `npm run build` BEFORE `npm run preview` or the harness loads stale CSS.

## Static facts already measured from `src/styles.css` (do not re-derive)

- 97 distinct `font-size` values: 37 distinct px sizes plus about 26 different `clamp()` forms.
  Half-pixel steps are in use: 7.6, 8.5, 9.2, 9.5, 10.5 (22 uses), 11.5 (10), 12.5 (8), 13.5 (6).
- Small text dominates: 10px ×10, 10.5 ×22, 11 ×37, 11.5 ×10, 12 ×46. That is about 125 of
  roughly 390 px declarations at 12px or under.
- No type-scale or spacing tokens exist. Of 91 `--gv-*` custom properties, none is a font size
  or a spacing step (only `--gv-page-gutter`, `--gv-ticker-pad`, `--gv-calm-radius` are layout).
- `padding`: 116 distinct values. `margin`: 94. `gap`: 20 (10px ×39, 8 ×32, 6 ×26, 12 ×24, 14 ×13).
- `letter-spacing`: 21 distinct values. `line-height`: 23 (many under 1: 0.82 to 0.95).
  `border-radius`: 13. `font-weight`: 800 ×96, 900 ×70, 700 ×52, 400 ×23, 600 ×21.
- 74 `@media` blocks; `.gv-narrow` appears 56 times, `.gv-short` 26, `.gv-shorter` 18.

## House rules for anything visual

1. Bring the old app's BEHAVIOUR and LAYOUT IDEAS, never its look. No navy-and-orange palette,
   none of its photos, illustrations, mannequin drawing, icons or wording. Do not name the old
   app in any file you write; call it "the reference app".
2. Stay inside Gym Vault's own skins. Apex first (dark and white-light), and say how the idea
   holds in Calm. Calm must stay short: his wife's verdict on an earlier home was "too busy,
   too much text".
3. No glows, no coloured shadows, no neon. Ruan has rejected them more than once.
4. Tap targets at least 44px. Body text you expect someone to read mid-workout at least 15px.
5. Phones that matter: 414×896 (the iPhone the screenshots came from), 375×667 (his mother's),
   390×844. No horizontal scroll at 375.
6. iOS 15 WebKit is the floor: no `:has()`, container queries, popover, `structuredClone`,
   `.at()`, or lookbehind regex without a fallback; `:focus-visible` rules sit inside
   `@supports selector(:focus-visible)`.
7. Pictures: free-exercise-db frames or the plugin's own Muscle Map. In mockups use neutral
   placeholder blocks or simple drawn shapes, never downloaded photos of people.
8. Every figure in a mockup is visibly sample data. Never present a number as Ruan's own.
9. Plain words. No sales language in headings or in reports.

## The 23 reference screenshots

All at `/Users/Ruan/.t3/userdata/attachments/5c12963f-899a-48cb-be20-ff729cfdfa34-<id>.png`,
828×1792 px (414×896 pt). You can open them with the Read tool. Index, with what each shows:

| # | file id | screen |
|---|---------|--------|
| 1 | c142f242-c206-471a-b2b3-5ad76799f6b0 | Profile top: three stat cards (Weekly progress 0/150 minutes, 0/4 workouts, steps; Today's activity; month stats), each a row of three ringed icons with a number and a one-word label |
| 2 | b9a3d2c9-19a4-4d10-9fbf-b91708a1856b | Profile lower: month activity calendar with today ringed, "+ Log activity", "Find a workout" row, "See my stats" |
| 3 | f864546f-e7bc-4db3-9a31-a407decb9af3 | Workout detail top: hero picture, title, "Last completed: date", Customize, favourite + share, two tiles (Difficulty as 3 flames, Equipment as an icon), exercise rows (thumbnail + name), sticky "Select workout" button |
| 4 | d2be351e-d412-480b-a0cb-5e1e6ce64579 | Same workout scrolled: header collapses to a slim title bar with the same actions |
| 5 | e877af74-9e76-4b9a-bade-4823ce16aa90 | A CIRCUIT workout top: "Warmups" and "Start circuit" steps on a thin vertical line, then exercises, each with a pill at the right: `x15`, `x25` reps or `90s` time |
| 6 | 029d4cbe-7ead-4c23-b10d-192530922063 | Circuit scrolled: a bracket line down the left edge shows the block that repeats, ending in a loop-back mark |
| 7 | 9cea354e-6d3c-4837-8b1b-4697aa0d2a80 | "Select workout time": one big dial (2 ROUNDS), minus and plus buttons, three switches (Warmups, Cooldowns, Shuffle exercises), "Estimated time: 17 mins", one button "Select 2 rounds" |
| 8 | 727cd67c-0590-4122-8f98-4507caf7b443 | Player: End, elapsed clock, music, settings; exercise name; large picture; one ringed countdown number; round chip "1/2"; previous / pause / next |
| 9 | 718ed7e3-5f5d-4833-995a-b8f1966bf61e | Workout settings (Timing | Audio tabs): Warmups, Cooldowns, Shuffle switches; transition pause 10 s; exercise interval 70 s; rest breaks switch with "take a break after 15 exercises" and "length 35 s" |
| 10 | 3e35d85a-0227-4a8c-a401-e2eb1d3c4166 | Same, lower: timing presets "HIIT 30 s work, 15 s rest" and "Tabata 20 s work, 10 s rest", Reset, Save |
| 11 | d738e58b-ce6b-45ae-9d59-61e356f1ee96 | Filters top: live result count in the title ("1072 exercises"), Age level, Difficulty (Easy/Medium/Hard), Exercise category (Strength, Cardio, Yoga, Pilates, Stretching, Post-rehab, Barre), sticky Clear + Apply |
| 12 | 151290d0-6da5-427a-8f1d-62a067905908 | Filters: "Focus areas" as a tappable body outline with a Front / Back switch |
| 13 | a7839d38-e847-4da9-b22e-5a9e3f2e517a | Filters lower: Equipment as icon tiles (Kettlebell, Bodyweight, Towel, Dumbbell, Band, Loop, Foam roller, Chair), Stance (Floor/Standing/Seated), Impact level (Low/Normal/High), Noise level (Quiet) |
| 14 | 47713cf0-5729-4f1b-b06c-fcb16d9bc79a | Custom workout builder: tray of chosen exercises across the top (thumbnail, name, × to remove), "Rest breaks" button, result count + Filters with a badge showing 4 active, search box, list rows with a + to add |
| 15 | 0db8b6cb-e596-4c67-a65a-1305463fce06 | Builder with a search typed ("push up" → 23 exercises), each row shows name + level |
| 16 | 249cccc2-6433-406b-b786-59e59c16ca3e | A timed workout detail: every row has a `30s` pill; left/right sides are separate rows |
| 17 | fded827c-6d07-410d-b246-9841b11e4444 | Plan top: hero with plan name, "Weekly goal" as four empty circles + "0 of 4", a bar "Workouts completed: 0 of 18", a short "How does it work?" note, then a numbered vertical timeline; item 1 carries an "Up next" flag |
| 18 | cf475760-d750-46ef-a805-9a3150873afb | Plan timeline items 4–8 |
| 19 | fdb8cc27-154c-4bbd-ae56-405e1516f42e | Plan timeline items 9–13 |
| 20 | 109b87aa-a1b8-4696-ba15-38968e8e67aa | Plan timeline items 14–18 |
| 21 | 989d0c31-bb7d-4e0e-a51f-e5811ccfaa39 | Plan bottom: "Reset progress" and "Explore other plans" buttons |
| 22 | 8a1a12d3-8f69-41c2-9f98-50c362e29e1d | Exercise library: search, result count, Filters with a badge (5), rows = thumbnail + name + level + a small play button to preview the move |
| 23 | 18689ee4-e5b0-4904-8f1d-62a067905908 | Reminders: three switches (daily reminder, "after 2 days of inactivity", next-workout reminder) |

What its layout does well, in general terms: one job per screen; a 16pt side gutter held on every
screen; list rows about 84pt tall with a 60×34pt thumbnail, a 17pt name and a 15pt grey second
line; section labels in small caps at one size; one sticky primary button at the bottom; body
text never under about 14pt.

---

# Wave 1 results (measured 8 Dec 2026) — design lanes build on these

## "Before" pictures of the real plugin

Folder: `/Users/Ruan/Dev/Obsidian Plugins/gym-vault/design/refine-2026-12/current/`
65 PNGs at 2x, rendered from the real `src/` and built CSS with starter-plan fixture data, plus
`measurements.json`. Names: `<screen>-<skin>-<theme>-<width>[-scroll].png`.
Screens: today, plans, plan, browse, exercises, exercise, setup-guided, setup-timed, live-set,
timed-screen, log, history, records, running, goals, profile (all in `apex-dark-414`); the first
seven of those also in `apex-light-414` and `calm-light-414`; today / exercises / setup-* also in
`apex-dark-375`. Open the ones for your lane with the Read tool before you draw anything.
Caveat: the harness does not load Obsidian's own app.css, and Today was captured on a rest day.

## Measured problems (414×896, Apex dark, unless noted)

1. Page gutter is 12px on every screen; card text then starts at x≈29 and exercise names at
   x=54, so a screen has 7 to 54 different left edges for text.
2. Page title block: 49.7px title with a 41px top margin; the toolbar holding it is 179px tall
   on Plans / Exercises / Browse / plan page and 218px on Records (96px title).
3. Exercises list: the first row starts at y=491 of 896 (title block, then a 200px wall of 13
   muscle chips). Four rows fit; at 375×667 ONE row fits. Rows are 71–119px tall, 68 rows, no
   thumbnail, and every row carries an Edit and a Delete button. Meta line is 10.5px uppercase.
4. Text under 13px per screen: Exercises 74 nodes, Records 66, Browse 54, History 51, Log 46,
   Today 32, Plans 29, Profile 29. Tab-bar labels are 11px on all six tabs.
5. Live set screen (read mid-workout): "Skip" 9.5px, "Last · 7 Dec" 10.5px, "Rest · starts on
   tick" 11.5px, "9 to go" 12.5px, last-time figures 12px. 16 distinct font sizes on one screen.
6. Timed screen header "Interval 1/34 · Round 1" is 10.5px; no elapsed clock.
7. Distinct font sizes per screen: Today 19, Profile 19, Live set 16, Running 14, Records 14,
   Plans 13, Log 12. Distinct letter-spacings: Today 17, Live set 14, plan page 13.
8. Vertical gaps between blocks are irregular: Profile 41/12/14/16/25/26, History
   -1/10/12/14/25/26, Running 8/12/13/14/26, plan page 12/14/18, Log 16/18/22.
9. Tap targets: text links about 15px tall (Today "Active plan" 157×14, Plans "Log manually"
   81×15, Records date links 50×15); Log has 25 icon buttons at 40×40 and a 107×32 date input;
   Today goal rows 42px. Calm: filter chips 26px tall, buttons 37px, inputs 40px.
10. At 375×667 the 98px sticky Start bar sits over the Sets −/+ buttons (guided setup) and the
    length slider (timed setup).
11. No list anywhere shows a picture: plan cards 239–269px, history rows 74px, browse cards
    121–377px, all text.
12. Today: the Start button label wraps to two lines ("START B · PUSH + VOLUME"), then three
    more full-width buttons stack under it before any content.
13. Plan page: Active switch + a three-option role picker sit above the day list, which starts
    below the fold.
14. Session setup: the Start button sits mid-page with the Warm-up / Cool-down / Shuffle
    switches BELOW it.
Good news to keep: no horizontal overflow at 414 or 375, nothing hidden under the tab bar.

## What the plugin has, partly has, and lacks (from the code)

HAS: timed player with ring countdown, prev/pause/next, interval + round label, music + sound in
the header (`src/page-session.js:2457-2672`); pre-start screen with a MINUTES dial, minus/plus,
Warm-up / Cool-down / Shuffle / Transitions switches and a live "n rounds · n intervals · n min"
line (`src/page-session-setup.js:262-604`); weekly workouts against a goal; log a past session;
warm-up and cool-down built from the user's own mobility notes (timed mode only).

PARTIAL: exercise search (name only, no count); muscle chips but no filter screen; equipment
filter exists on Plans only (`src/page-plans.js:241-252`, folded "Filters · N on"); plan favourite
star but no hero, no share; dose is plain text ("5 × submax") not a pill; Start is not sticky on
the plan page; weekly goal is a ring + 7-day strip, not N circles; History has a 16-week heat
grid, not a month calendar; plans can be created, edited, reordered, but exercises are added one
at a time from a dropdown in a modal; a library plan can be installed as an editable copy but
there is no "duplicate this plan".

MISSING: result count; row thumbnails; quick preview from a row; difficulty / level; stance,
impact, noise, age fields; a drawn circuit structure (plans have no circuit syntax: a day is a
flat list, and a "circuit" is just the timed player repeating the day); rest every N exercises;
editable work / transition seconds (hard-coded 45 s and 10 s in `src/timed-plan.js:35-48`, no UI);
timing presets; elapsed clock in the timed player; "N of M completed" and a numbered programme
timeline (plans are a WEEKLY PATTERN with no length or start; only `ladder` / `start_date`
frontmatter exists for running plans); weekly MINUTES target (`duration_min` is saved per workout,
so it is derivable); month totals; a stats page; reminders.

## Data the mockups must be honest about

- Exercise note frontmatter today: `type` (strength | cardio | mobility | skill), `muscles` (list
  over 12 groups: chest, back, shoulders, biceps, triceps, forearms, core, glutes, quads,
  hamstrings, calves, full body), `equipment` (free text; keys bar, bodyweight, dumbbells,
  kettlebell, box, band + a few more), `unit` (reps | kg | seconds | km), `image` (two frames),
  `video`. NO level/difficulty, stance, impact, noise, age. A filter on any of those needs a new
  field on about 200 notes: mark such a control "needs new data".
- Plan body grammar: `## <day name> (mon..sun|any)` then `- <exercise> | <sets> x <target>`;
  target is free text (`8-12`, `30-45s`, `submax`, `8/leg`, `@ 20kg`). No rounds, no circuit
  block, no per-item rest. Plan frontmatter: active, parallel (add-on), fallback (backup), paused,
  ladder, start_date, source, favourite.
- Settings that persist: guideMode, guideMinutes (5–90 by 5), guideWarmup, guideCooldown,
  guideShuffle, guideTransitions, guideRestSeconds (0–300 by 15, reps mode).
- Weekly goal: a goal note `metric: workouts-per-week` + `target`; else the count of non-rest days
  the plan schedules this week.

## Hard limits

- An Obsidian plugin cannot fire a notification while the app is closed. The owner's own
  reminders plugin works around it by writing a calendar (.ics) file with alarms that Apple
  Calendar then fires. So "daily reminder at a time" is doable as a calendar event; "after N days
  without training" and "next workout" can only be approximated, or shown inside the app.
- Steps and distance from the phone's health data cannot be read. Leave them out.

## Already ahead of the reference app (do not bury these)

Rep counting by phone motion and tap-to-count; personal records incl. running; XP, levels,
medals, weekly quest; weekly set challenge; goals with rings; running page with a long-run
ladder; Muscle Map mannequin; own-voice count-in; week streak; last-time recap per exercise; body
log and progress photos; export; plan library; plan roles (main / add-on / backup); skins.

## Provisional scale all design lanes draw with (lane 1 may argue for changes)

Type, px: 12 (labels, the floor) · 13 · 15 (body) · 17 (row title) · 20 · 24 · 32 · 44, plus
ONE display size for the page title `clamp(32px, 9vw, 40px)`. Nothing under 12; nothing a person
reads mid-set under 15. Spacing, px: 4 · 8 · 12 · 16 · 24 · 32. Page gutter 16. Card padding 16.
List row min-height 64 with a 56×56 picture slot. Tap target 44 minimum, primary button 52.
Letter-spacing: 0 for sentence text, 0.08em for uppercase labels, nothing else.
