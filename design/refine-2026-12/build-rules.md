# Gym Vault refinement — rules every build lane follows

Read `brief-context.md` in this folder first (the ask, plugin facts, house rules, measured problems).
The owner, Ruan, reviewed the mockups in this folder and said "apply it". The mockup for your lane
is the spec for layout and wording; where the mockup and the real data disagree, the data wins
and you say so in your report.

## What is already built (step 1, live in the vault, on origin/main at 9a3dc7b)

- Size tokens on `.gv-app`: `--gv-fs-12/13/15/17/20/24/32/44/72`, `--gv-sp-4/8/12/16/24/32`.
  `tests/type-scale.test.cjs` fails any plain-px `font-size` that is not a token or on its
  commented allow-list, and anything under 12px. Typing fields stay 16px (iOS zooms under 16).
- Roles: 12 uppercase labels (letter-spacing 0.08em) · 13 small meta · 15 body and any line read
  mid-workout · 17 row title in sans skins (Calm) · 20 row title in the display skins · 24 / 32 /
  44 headings · 72 hero word.
- Page gutter 16 (`--gv-page-gutter`), card padding 16, header 56, page-title block 112, tab
  labels 13. `fitToolbarTitles` in `src/dom.js` steps long titles 44 → 32 → 24; `controller.js`
  runs it after every page render.
- Vertical rhythm: a top-level block inside `.gv-page` carries only a `margin-top` of
  `--gv-sp-12`, `--gv-sp-16` or `--gv-sp-24` and no bottom margin; `tests/rhythm.test.cjs` lists
  each page's blocks. A new top-level block goes on that list.
- Tap targets 44px minimum hit area (`tests/tap-targets.test.cjs`); pad the hit area with a
  pseudo-element when the drawn control is smaller. Primary button 52.
- Today: one primary Start, a pair of 44px secondaries, one text button. History rows min 64.

## Where and how you work

- ONLY in the worktree your brief names. `node_modules` there is a symlink (git-excluded). Never
  touch `/Users/Ruan/Dev/Obsidian Plugins/gym-vault` (other sessions' files) except to read this
  design folder and to write harness pictures into the `after-<lane>/` folder your brief names.
  Never touch the Obsidian vault. No deploy, no push, no version bump, no merge.
- Stay inside the owner files your brief lists. `src/styles.css` is shared by four lanes working
  at once: put ALL your new rules in ONE block at the very end of the file under the banner
  comment your brief gives you, and edit or delete existing rules only for the components you
  own. Do not reformat, reorder or re-indent anything else. `tests/rhythm.test.cjs`,
  `tests/type-scale.test.cjs` and `tests/tap-targets.test.cjs` are shared too: add lines, do not
  rewrite.
- Root `main.js` and `styles.css` are tracked build output: rebuild and include them in each
  commit. Commit in small commits with explicit paths, never `git add -A`. End each commit
  message with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Test first. Guard tests are plain node files `tests/<name>.test.cjs` (read two neighbours for
  the style; `tests/css-cascade.js` answers "which declaration wins for this element"). Agree
  the contract in your brief against the code before the first failing test; see each named case
  fail before you make it pass. Green means the real behaviour, never a special case for the
  fixture. An existing pinned value moves only where the spec moved it: update it and report it;
  never delete or weaken an assertion. If a guard protects something real that your change would
  break, keep the old behaviour and report it.
- `./build.sh` (build + `node --check` + the whole suite, about 3 minutes, 334 files at the
  start) must be green at your last commit.

## Platform rules (the suite enforces most of these; a failing guard explains its rule)

- iOS 15 WebKit is the floor: no `:has()`, container queries, `@layer`, CSS nesting, popover,
  `structuredClone`, `.at()`, lookbehind regex, `Object.hasOwn`, `Array.prototype.findLast`,
  `inset` shorthand is fine from 14.5, flex `gap` is fine. `:focus-visible` only inside
  `@supports selector(:focus-visible)`.
- Every `prefers-reduced-motion` rule keeps its `.gv-quiet-motion` twin directly after it.
- No colour literals after the `REVIEW FIXES (0.14.0)` marker in `src/styles.css`: use the
  existing colour tokens. Do not invent colours. No glows, no coloured shadows.
- Every skin must work: apex and lockin (they share `.gv-skin-poster`), calm (sentence case, no
  uppercase, quieter; its colours only through the `--gv-calm-*` tokens), floor, editorial; dark
  and light. Apex light is a white page. Calm must stay short.
- DOM only through `el()` / `ico()` from `src/dom.js`; never innerHTML. No Node APIs in `src/`.
  A sheet or dialog is an Obsidian `Modal` (see `src/modals.js`, `src/workout-picker.js`).
  Icons through `setIcon` names that exist in Obsidian's bundled lucide set: reuse names already
  used in `src/` unless you verify a new one (the `obsidian-lucide-icons` skill does that).
- Data lives in Markdown notes; never change what is written to a note unless your brief says
  so. Every figure shown comes from data; nothing is made up to fill a layout.
- Pictures: an exercise's own `image` frames (`src/exercise-photo.js`) or the Muscle Map; where
  there is neither, a neutral placeholder slot with the type icon. Never a remote placeholder.

## Seeing it (required before you report)

Each lane worktree has the whole-app harness (git-excluded `_preview/review-*`; never commit it):

    npm run build && npm run preview && node _preview/review-build.mjs
    GV_OUT="<your after folder>" GV_PORT=<port> GV_CDP=<port+1> \
      GV_JOBS="exercises:apex:dark:414:896,exercises:calm:light:375:667" _preview/review-shot.sh

It serves the worktree, drives headless Chrome (muted) and writes `<screen>-<skin>-<theme>-<width>.png`
(+ `-scroll.png`) and `measurements.json`. Use ONLY the two ports your brief gives you. The fixture
is the plugin's starter data plus seven invented weeks; "today" is the real date. To reach a state
the runner does not (an open sheet, an opened row, a workout day) read `_preview/review-entry.js`
and `_preview/review-app.html` and add a query param or a small click step in YOUR copy.
Capture at least 414×896 and 375×667 in apex dark, and 414×896 in apex light and calm light.
Open the PNGs with the Read tool and LOOK: no wrapped button label, no clipped or colliding text,
no horizontal overflow, nothing under a sticky bar. Fix what you see before reporting.

## Report back (this shape, no preamble)

1. Commits (hash + subject) and the last lines of `./build.sh` with the test-file count.
2. Your contract, item by item: done / changed (why) / not done (why).
3. Before → after numbers from the harness for the things your brief names.
4. Existing tests whose pinned values moved (file, old → new, reason); anything kept because a
   guard had a real reason.
5. Every line you changed in shared files outside your own block (`src/styles.css` existing
   rules, shared tests, `src/controller.js`, `src/dom.js`, `src/constants.js`), so the merge is easy.
6. PNG paths you opened and what each showed.
7. Unverified, plus any behaviour you changed that the brief did not ask for.

---

# ADDENDUM for step 5 (written 8 Dec 2026, after steps 2–4 went live at 4c9f991)

This part overrides anything above that it contradicts.

## Also built and live now

- Today: one-line hero (`HERO_FIT` in `src/page-dashboard.js`), one figures line.
- Session: live set with Later / Skip set / Skip exercise + one filled Tick set; timed player with
  "m:ss of mm:ss" and "Interval n of N · Round r of R"; the pre-start screen (segmented Guide switch,
  dial, switches or the Rest-between-sets stepper, a pinned bottom bar `gv-has-bar` with the estimate
  and Start; app header and tab bar hidden there).
- Exercises: `src/exercise-filter.js` (pure filter / group / count logic), `openFilterSheet` in
  `src/exercise-filter-sheet.js`, `src/exercise-preview-sheet.js`, 72px rows `gv-exl-*`.
- Plans: `src/plan-week.js` (pure week logic), `src/plan-run-sheet.js`, week-first plan page,
  104px list cards, sticky "Up next" bar.
- The suite is 352 files. `./build.sh` must end "All N test files passed" with N ≥ 352 + yours.

## Lessons from the last wave — follow them

1. **Your own class prefix.** Every new class you add starts with the prefix your brief gives
   (`gv-tm-…`, `gv-pg-…`, `gv-rem-…`, `gv-wb-…`). Two lanes last time both styled `.gv-sheet` and one
   stripped the other's heading. Never write a rule whose selector is only a shared class
   (`.gv-sheet …`, `.gv-card …`, `.gv-toolbar …`) without your own class in it.
2. **Bottom sheets.** Do not write a new sheet shell or new sheet CSS. Reuse `PlanRunModal` from
   `src/plan-run-sheet.js` exactly as it is: `new PlanRunModal(app, { title, build(modal) }).open()`;
   `build` returns your body node (give it your own prefixed class); `modal.redraw()` rebuilds it. It
   is the app's generic bottom sheet with the host's header (title + Obsidian's close button), it
   scrolls, and it is proven against Obsidian's phone rules. Do not edit that file or the sheet CSS.
   A full-screen flow is a plain Obsidian `Modal` wearing `gv-modal` + `wearApp()` (see `src/modals.js`).
3. **Obsidian's phone host rules** that will touch your DOM inside a modal: `.is-phone .modal-content
   { padding: 16px; overflow: auto }`, `.is-phone .modal-title { text-align:center; white-space:nowrap;
   max-width:70vw }`, `.is-phone .modal .setting-item…`. Obsidian 1.15's dialog close button is
   `.modal-header-button` (older: `.modal-close-button`).
4. **Your CSS block** goes at the very end of `src/styles.css` under your banner, and must be
   self-contained: every `{` closed inside it, a blank line before and after.
5. **Each worktree has its own real `node_modules`.** Do not symlink, move or delete it. Never run
   `git stash`, `git reset --hard`, `git clean` or `git checkout -- .` in any worktree.
6. **Harness.** `_preview/review-*` is git-excluded; lane helper scripts named `_preview/lane-*` are
   too. The harness icon stub lacks some lucide names (a square shows instead): that is not a defect,
   but every icon name you add must exist in Obsidian's bundled set — reuse names already in `src/`.
   In zsh write `${s}:apex`, never `$s:apex`.
7. **Settings.** `data.json` (plugin settings) is shared by every device on the vault — two people
   use this vault on two phones. A choice that is personal to one phone (a reminder time, a dismissed
   card) goes in the per-device store the plugin already has (`src/device-look.js` shows the pattern:
   localStorage keyed by the vault), not in `data.json`. A training default (interval lengths) is a
   shared setting in `src/constants.js` DEFAULTS, read through the existing settings object.
8. **Writes.** The only new writes to the vault allowed are the ones your brief names, each only
   on an explicit tap, each through an existing writer where one exists, each covered by a test
   that proves nothing is written before the tap.
