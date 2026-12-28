# Gym Vault

Plan your training, log every set, and track goals and body stats — all as
plain notes in your own vault. No account, no server, works offline on
desktop and mobile.

- **Today** — what's on the plan today, week strip, streak, goal snapshot,
  one tap into a live workout-logging screen.
- **Guided sessions** — pick *reps* (one set at a time, you set the pace) or a
  *timed circuit* that runs the session on the clock for however long you
  have, with an optional warm-up, cool-down, shuffled order, "next up"
  transitions and a spoken countdown into each interval. Both write to the
  same session, so you can drop to the plain log screen and back without
  losing anything. Every plan and day also shows the equipment it needs.
- **Exercises** — searchable library with muscle-group filters and your best
  set per exercise. Each exercise opens a detail page: how-to steps (the note
  body, rendered as markdown), an image or video, your bests and recent sets.
  Media comes from `image:` / `video:` frontmatter — a vault path (offline,
  synced) or an https URL. Starter images are linked from
  [free-exercise-db](https://github.com/yuhonas/free-exercise-db)
  (ownership unclear, being replaced) and [wger.de](https://wger.de) (CC-BY-SA 4.0);
  see *Third-party material* below. Tap any image — on the exercise page or the
  thumbnail on the live set — to open it full screen: the frames large, an
  animation you can pause, and previous/next (or swipe). Settings →
  *Animate exercise images* (on by default) controls whether the start/finish
  frames play by themselves; off keeps them still and you can still step
  through them. Reduced motion always starts paused. Push-ups, the bodyweight
  squat and pull-ups also have an animated *muscle map* — see *Muscle map*
  below, and thirty-five exercises a moving 3D body — see *Moving exercise clips*.
- **Plans** — weekly training plans as readable notes (`## Day (mon)` +
  `- Exercise | 4 x 8-12 @ 20kg`); one plan is *active* and drives the
  dashboard. Star the ones you like and they move up the Plans list. The full
  format is under *Plan format* below.
- **Goals** — targets measured from real logged data (best reps in a
  set, total reps in a session, best hold, heaviest weight, body weight,
  workouts per week). A best-set or best-hold goal can also be a *weekly
  challenge*, below.
- **History** — activity heatmap and every logged session, plus a Records
  page of every personal best. **Edit** reopens a saved session in the log
  and **Save changes** rewrites that note (no extra XP). **Log a past
  session** logs a workout for an earlier day.
- **Running** — the week's runs from your running plan, the long-run ladder
  (it follows the runs you log: see *A running plan* below),
  and a Running records page of its own: longest run, best pace over 1, 5,
  10, 15 and 21.1 km+, longest time on feet, biggest week, and every time
  the longest run moved. A pace is always one run's own time over its own
  distance.
- **Profile** — who's training, body stats log, weight trend, BMI, progress
  photos, and *Your voice*: record the count-in, the rep counts and the
  celebrations in your own voice.

## Installation

### From the Community Plugins browser

Settings → **Community plugins** → **Browse** → search for **Gym Vault** →
**Install**, then **Enable**.

### Manually

1. Download `main.js`, `manifest.json` and `styles.css` from the
   [latest release](https://github.com/RuanPienaarCode/Gym-Vault/releases/latest).
2. Put all three in `<your vault>/.obsidian/plugins/gym-app/`.
3. Reload Obsidian, then enable **Gym Vault** under Settings → Community plugins.

### Beta versions (BRAT)

Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin, then
**Add beta plugin** and enter `RuanPienaarCode/Gym-Vault` — the owner/repo
form, not the full URL.

Requires Obsidian 1.8.0 or newer. Works on desktop and on iOS/Android.

## Usage

**Open it.** Click the dumbbell in the left ribbon, or run **Open gym** from
the command palette (it appears as *Gym Vault: Open gym*).

**Commands.** All five are in the command palette, under *Gym Vault:*

- **Open gym** — opens the gym view.
- **Log today's workout** — opens the gym and starts logging today's day.
- **Open rep counter** — the full-screen rep counter, with no exercise chosen.
- **Start weekly challenge** — straight into your challenge if you have one,
  the Goals page if you have several, or the new-challenge picker if none.
- **Record your own count-in** — the *Your voice* recorder.

**Set up.** On first run the app offers **Create my gym**. It writes an
*example* gym for you to edit or replace, all as notes under your Gym folder:

- a starter library of about 70 exercises (with demonstration images and some
  videos linked from the web — see *Privacy and network use*);
- the **Get Over The Bar** plan, a four-day pull-up and muscle-up programme.
  It is set as your active plan unless you already have a plan that drives
  Today, in which case yours stays in charge;
- a running plan, **Trail Base — Road to 15km**, with a 12-week long-run ladder
  that moves on as you log its long runs, and a **Rest & Recovery** plan
  for days with no workout. Both arrive switched off: turn them on with the
  **Active** switch on the Plans page if you want them;
- seven goals (pull-ups, dips, box jumps, a plank, pistol squats, a dead hang
  and workouts per week);
- a `Profile.md` with empty fields and a `Body Log.md` table.

Nothing you already have is overwritten, and you can re-run it any time from
Settings → *Starter files*. Delete anything you do not want; the plugin works
from whatever notes are there.

**Train.** *Today* shows what's scheduled. Tap **Start** and choose how you
want to be guided, or tap **Log manually** beside it to go straight to the log
and work through the exercises in any order. Settings → *Start opens* swaps
the two: with *Log screen* chosen, Start opens the log and **Guided** sits
beside it. Every Start follows it: Today, *Also today* and each day on a plan's
page.

**Another day, another workout.** The date at the top of the log can be changed
to today or any earlier day, so a session you forgot is saved on the day you
did it. On Today, **Choose another** starts any plan's day once without
changing which plan is active. Leave a session and a **Session in progress**
button on every page takes you back to the screen you left.

**On a phone, in the Apex look**, Today opens with one poster and one big
button. The poster is bright when something is waiting (today's workout, or a
session you left open, which it offers to **Resume**) and dark when you are done
or resting. **See the workout** unfolds the exercise list. Your level and week
streak come next, then the plan and the week.

Each exercise in the log, and on the guided screen, shows what you did **last
time** (the date and up to six sets), your **best** set (the heaviest, with its own
reps) and your **most reps** (with the weight you did them at). A timed
exercise shows its last time and its **longest**; a run shows none of these,
because the Running pages own distance.

- **Reps** — one set at a time, at your pace. Tap to count reps, hold to time
  a plank, tick it off and move on. Someone on the machine you need? Tap
  **Later**: you move on to the next exercise, and the one you put off comes
  back at the end, on the set you left it on. (*Skip* is for not doing it.)
- **Timed circuit** — say how long you have and the app builds a circuit to
  fit it, looping the day's exercises and counting each one down. Warm-up,
  cool-down, shuffled order and between-exercise transitions are switches on
  the same screen, and it tells you up front how many rounds you'll get.
  It runs for the time you asked for: the last set is cut short when the
  clock runs out, and skipping an interval puts its time back into the circuit.
  **Timing** on the same screen sets the rhythm: seconds of work (45 by
  default), seconds between exercises (10), and an optional longer rest every
  few exercises. Two set-ups, *30s on · 15s off* and *20s on · 10s off*, fill
  it in for you. The same sheet opens from the player (the clock pauses while
  it is open) and changes only the intervals still to come. A time written in
  the plan line still wins. Rests are never logged. Plan by **Minutes** or by
  whole **Rounds**.
  A run written as `1 x` on a day with other exercises is your warm-up: it
  plays in the first round only.

On a phone, the **movement** button (the activity icon, under *Counter
settings* in a guided session) lets the sensor count reps for you, with taps
still working. The choice is remembered per exercise, in that exercise's note
as `motion_counting: true` (turning it off removes the line), so the next time
that exercise comes up, in any plan, counting starts on. The sensitivity you
pick is kept the same way, as `motion_sensitivity`. On iPhone the first grant
still comes from your tap on the button; if a remembered start can't begin
without one, the button stays off and says so.

**Pain check.** When you finish an exercise, in a guided session or on the
log, tap *Felt pain?* if something hurt. Tap the spot on the body, front or
back, then score it from 0 to 10. You can also mark sharp pain, or tingling,
numbness or weakness. After the last exercise of a guided session, and after a
timed circuit, the finish screen asks instead, with *Felt pain today?*. If you
end a session early, you can still add an answer: open it in History and tap
*Edit*. At 2 or less with neither mark, nothing changes. From 3 to 5, the
exercise goes on hold: the app does not ask you for more until a check comes
back at 2 or less with neither mark. All your runs share one hold. At 6 or
more, or with either mark, it also tells you to stop that exercise for today.
Nothing is locked, your plan stays as it is, and you never have to answer. An
answer is saved under *Pain check* in that workout's note. This is general
guidance, not medical advice.
Settings → *Muscle map body* picks a male or a female body.

**The same exercise in two plans.** When another active plan also has one of
today's exercises, a card asks about it before you start. *Do it once* counts
it for both plans, with one target; when the two plans' targets or sets cannot
be combined, you pick one. *Do both* keeps each plan's own sets: these now, the
other plan's in its own session. If you already did the exercise today with the
other plan, *Count it* leaves it out here and counts it for both, and *Do it
again* keeps it in.

**Swap an exercise.** *See swaps* in a session or on the log offers two or
three exercises of the same movement, the closest level first. The swap is for
this session only: your plan stays as it is, sets already done stay under the
first exercise, and the new one keeps its own history. After pain, easier
ones come first, the closest easier one on top; the same level only fills the
places left, and nothing harder is offered. Settings → *Equipment I have* says what you can use;
with nothing on, it goes by bodyweight plus that day's kit. Your own exercises
are offered once you set *Movement* and *Difficulty* in their form.

**Sound and voice.** Settings → *Sound and voice* chooses how a rep, a
countdown or a new record is announced: *Voice* (counted out loud), *My voice*
(your own recordings, below), *Beeps*, *Vibration* (Android only — iOS does not
allow it) or *Silent* (the count is still on screen).

**Pausing.** The hold timer, the rest countdown and the timed circuit's
interval each have a pause button; a pause freezes the clock exactly, and what
the screen stopped on is what the workout saves.

**Managing plans.** Every plan, on the Plans list and on its own page, has a
*Role* and an *Active* switch. The role is *Main plan* (the plan Today
follows — only one main plan is active at a time, so switching one on switches
the other off), *Add-on* (adds its days on top of your main plan) or *Backup*
(only shows on days your main plan has no workout). *How plans work*, above
the Plans list, explains the same in the app. Switching a plan
off keeps it in your library and deletes nothing; switch the main plan off and
Today shows *No active plan* with a *Choose a plan* button until you pick one.
A plan moved to *Main plan* arrives switched off, so it never takes Today over
by surprise.

**Building a workout.** *Plans → Build a workout* picks exercises from your
library, sets each one's sets and target, and saves them as a new day in a
plan you choose. Nothing is written until you confirm the save, and the save
only adds the new day to the end of the plan note. A day on a plan's page has
*Add from library* for the same list. The three-dots menu on a plan has
*Duplicate this plan*: the copy is named "<name> copy", arrives switched off,
and never replaces a note that already exists.

Either way the session is saved to `Gym/Workouts/` when you're done, and you
can switch to the plain log screen mid-session without losing a thing. Warm-up
and cool-down are guidance and are deliberately **not** logged — the plan note
stays the record of what the session actually was.

**Make it yours.** Everything is a note you can edit by hand. A plan is just
`## Day name (mon)` headings with `- Exercise | 4 x 8-12` lines underneath, so
the app and the editor always agree (see *Plan format*).

**Weekly challenges.** A goal measured by best reps in a set, or by best hold
(a plank, a wall sit), can be a weekly challenge: each week you try to beat
your best unbroken set, or longest hold. Week one is a test: do as many as you
can, and that sets the first target. Each later week's target is the best from
the last week you attempted, plus 10% (rounded up, and at least one more),
never more than the goal. The score is the best single unbroken set, never a
total. You pick a mode when you start:

- **Max** — one big set. A rest of more than a few seconds (5 by default; the
  goal's `rest_limit_s` changes it) closes the set, and the next rep opens a
  new one. For a hold, tap the screen when you stop.
- **Sets** — the week's target split across several sets, as a training day.
  Your biggest set still counts as the score.

Start one from the **Start** button on the goal's card, or the **Challenge**
button on Goals to make a new one, or run **Start weekly challenge** from the
command palette. Nothing is saved until you press Save on the summary.

**Progress.** *Profile* opens with this week (workouts and minutes, each as a
ring against a goal if you set one — *Minutes per week* is a goal like any
other), the month so far, and a month calendar: trained days are filled, the
active plan's coming days are dotted, a trained day opens that session, and
*Log a past session* fills in a day you missed.

**Reminders.** Obsidian cannot notify you while it is closed, so your
calendar does the ringing. *Profile → Reminders* takes a time and the days
you train and writes one calendar file, `Gym/Gym Vault reminders.ics`, then
opens it so you can add the events to your calendar app. To change the time,
add it again; to stop, delete the events in your calendar. *Nudge me on
Today* shows a card on Today when you have not trained for a few days; it
does not ring. Reminder choices are kept on the device, not in the vault, so
two people sharing a vault each have their own.

**Get plans from others.** *Plans → Browse* installs shared plans and any
exercises they need. Point it somewhere else under Settings → *Plan library*.

**See the change.** *Profile → Progress photos* takes a photo in a fixed
pose — standing, flexing, side on or back — and lays your previous photo over
the camera so you can line yourself up the same way each time. Drag the slider
to compare any two dates, or press play for a slow dissolve through all of
them. The photos are ordinary `.jpg` files in your vault.

**Count yourself in.** Settings → *Sound and voice* → **My voice**, then *Open
the recorder* (or Profile → *Your voice*, or the command *Record your own
count-in*). The recorder walks you through the list — five, four, three,
two, one, Begin, each rep number to thirty, target reached, new record,
goal met — one clip at a time: say the word, hear it back, keep it or go
again. Anything you have not recorded is spoken by the device voice, per
word, so a gap is never silence. Exercise names in a timed circuit always
stay in the device voice.

**Worth turning on.** Settings → *Download images for offline* (the *Download
images* button), so the exercise library works with no connection. There's
also an accent colour (hidden while Calm wears a colour with its own accent)
and five visual styles (Apex is the default; Lock In, a
black-and-one-hot-accent skin designed around the Blaze accent, Floor,
Editorial, and Calm, a quiet one with soft cards and sentence-case type that
pairs with the Olive accent, are also there).

**More settings.**

- **Week starts on** — Monday, Saturday or Sunday. The week strip, the week
  streak, the weekly goal and the weekly challenge all follow it.
- **Weight unit** — kilograms (the default) or pounds: the unit you enter and
  see lifted weights in. New session notes say `Weight (lb)` or `Weight (kg)` in
  their table, and a saved note always keeps the unit and the numbers it was
  written with, even when you edit it. A plan target
  written in the other unit is converted for the weight box (see *Plan
  format*). Body weight, the Body Log and BMI stay metric.

  You can switch at any time. A session you are in keeps the unit it started in.
  Sets logged in the other unit are converted when they are shown and compared
  (100 kg reads as 220.5 lb), so your bests, estimated 1RM, totals and
  last-time weights stay right. A weight goal stays in the unit you set it in.

  Exports follow the setting too. In pounds the CSV's weight column is called
  `weight_lb` instead of `weight_kg`, the JSON export carries
  `"weight_unit": "lb"` at the top (its set rows still use the `weight_kg`
  key, with the numbers in pounds), and the Markdown summary shows
  `lb` after each lifted weight. Body weight is exported in kg either way.
- **Rest between sets** — how long the guided rest screen runs before it moves
  on to the next set by itself. *No rest* goes straight there; **Next** is
  always available either way.
- **Open on startup** — opens the gym view when Obsidian launches.
- **Refresh starter media** — updates the demonstration images and videos on
  the starter exercises to the latest set. It only touches media that is still
  the bundled default; anything you set yourself stays.
- **Less motion** — no confetti, no pulsing, flickering or scrolling, and
  exercise images held still. Sounds and counting are unchanged.
- **Look and feel on this device only** — for a vault shared between devices
  or people. With it on, *Style* (the Calm colours included), *Accent color*, *Rewards* and
  *Less motion* are kept on that phone or computer only, in Obsidian's local
  storage, and are not written to the synced `data.json`, so the other devices
  keep their own. With it off they follow one shared choice.
- **Use a different Gym folder on this phone** — for two people sharing one
  vault. With it on, this phone keeps its own plans, workouts, records and
  body log in the folder you name; other devices are not changed.

## Plan format

A plan is a note in `Gym/Plans/`. The structure lives in the note body, so the
file reads naturally in Obsidian and the app and the editor always agree. An
invented example:

```
---
active: true
---
Four days a week. Anything written here, above the first day, is kept.

## Pull day (mon)

Rest about 90 seconds between hard sets.

- Pull-ups | 5 x submax
- Inverted Rows | 3 x 8-12 @ 20kg
Keep the elbows tucked on this one.
- Dead Hang | 2 x 30-45s
- Bench Press | 4 x 65% max

## Easy day (sat)

- Recovery Walk | 1 x 20 min easy
```

- **A day** is a `##` heading ending in a weekday in brackets: `(mon)` to
  `(sun)`. `(any)` is a wildcard that fills whatever weekday nothing else
  claims; it is meant for a *fallback* plan (below). A `##` heading with no
  weekday is not a day, so it folds into the day above it, and the Exercises
  page names it in a warning so a missing weekday doesn't go unnoticed.
- **An exercise line** is `- Name | sets x target`. The name should match an
  exercise note in `Gym/Exercises/`. The sets count is optional: `- Push-ups |
  12` means the default of 3 sets of 12. A bare `- Push-ups` is fine too.
  `* `, `+ ` and numbered (`1.` / `1)`) bullets also work, as long as the line
  has its `| prescription` (`1. Rows | 3 x 10`); without one, a starred or
  numbered line is read as a note, so a coach's numbered list stays prose.
  Hand-written shapes such as `3X8` and `4 sets of 10` are understood too.
- **Weight** is `@ 20kg`, `@ 45lb` or `@ 45 lbs` anywhere in the target
  (any case, with or without a space). The plan keeps it exactly as written.
  When it is in your *Weight unit* it fills the weight box as written. When it
  is in the other unit it fills the box converted and rounded to the nearest
  plate step (5 lb or 2.5 kg, and never below 0.5), and the target beside the
  box shows both, for example `8 @ 20kg ≈ 45 lb`. A number after `@` with no
  unit is not read as a weight.
- **Time**: a target such as `30-45s`, `60 sec` or `2 min` makes a timed set.
  For a range the first number is used, and the unit is read (`2 min` is 120
  seconds).
- **Distance**: an exercise whose note has `unit: km` is logged by distance and
  time; its target (`1 x 5 km`) is shown as you wrote it.
- **Free text and percentages**: `submax` or `65% max` are kept and shown as
  written. They are notes to yourself, so the set counter counts without a
  target for them. A rep count at a load, such as `8 @ 75%`, is still eight
  reps.
- **Prose** between lines, under a day or above the first one, is kept exactly
  where you wrote it. An *indented* bullet is your own annotation on the line
  above, not an exercise.
- **Frontmatter** (the *Role* and *Active* controls write these for you):
  `active: true` makes it the plan Today follows (switching a plan on in the
  app clears the flag on your other plans); `active: false` keeps a main plan
  off. A main plan with no `active` key at all may stand in when nothing is
  flagged. `parallel: true` makes it run alongside, `fallback: true` makes it
  fill gaps, and `paused: true` takes either of those off Today without
  deleting it; on a main plan `paused` means nothing.
  `records: true` lets an add-on or a backup plan ask for personal bests (off
  for those unless you add it); `records: false`, on a plan or on an exercise
  note, turns the prompts off. A mobility exercise never gets one.
  `favourite: true` is the star on the Plans list; it only moves the plan up
  the list.

**A running plan** is an ordinary plan with three differences. It sets
`parallel: true`, so its days are added to Today alongside your active plan
instead of replacing it; its exercises have `unit: km`; and its frontmatter
carries the long-run ladder that the Running page reads:

```
---
parallel: true
ladder: [4, 5, 6, 5, 7, 8]   # kilometres for the weekend long run, week by week
start_date: 2026-01-05       # the Monday that week 1 begins
ladder_week: 3               # optional, written by "Set my week" and "Repeat this week"
ladder_week_from: 2026-02-02 # the date that week counts from
---
## Long Run (sat)

- Long Trail Run | 1 x per the ladder
```

The week follows your log, not the calendar. One run of at least 90% of the
week's distance finishes the week, and the next calendar week moves on by one;
shorter runs are not added together and walks do not count. After 14 days with
no run the plan steps back to a distance at most 80% of the last one you
finished, and after 28 days to at most 50%. **Repeat this week** and **Set my
week** on the Running page change it by hand.

A plan with `fallback: true` (the starter *Rest & Recovery*) does not compete
with the others: it fills any weekday they leave empty.

## Muscle map

Push-ups, the bodyweight squat (a side and a front view) and pull-ups have an
animated *muscle map* in place of their photos: the body moves through a rep and
the muscles doing the work heat up with the load. You see it on the exercise
page, on the live set, and in the full-screen viewer, where a **Muscle map /
Photos** button switches between the map and the photos.

- Settings → **Exercise visual**: *Basic* shows the working muscles;
  *Detailed* adds their names, the load and the steps from the note. The same
  switch is on the map itself.
- Settings → **Muscle map body**: which body is drawn, male or female.
- Settings → **Animate exercise images**: off keeps the map and the photo
  frames still (you can still step through them). Reduced motion always starts
  paused.
- **Opting in.** Those three exercises get a map by name. Any other exercise
  note can opt in with `motion:` in its frontmatter, set to `push-up`, `squat`
  or `pull-up`. A `motion:` value the app does not know gives no map.
- **Which muscles work.** The map lights the muscles from the note's `muscles:`
  that this movement uses as prime movers (`chest, triceps`, or a list). If none
  of them match, it shows the movement's own prime movers.

## Moving exercise clips

Thirty-five exercises show a moving 3D body doing the exercise, with the main
muscles in bright green and the helping ones in a darker green: Kettlebell
Deadlift, Reverse Lunge, Single-leg Glute Bridge, Band Lateral Walk, Dead Bug,
Kettlebell Suitcase Carry, Kettlebell Box Squat, Box Step-ups, Single-leg
Sit-to-Stand, Single-leg Calf Raise, Side Plank, Bird Dog, Farmer's Carry,
Romanian Deadlift, One-arm Dumbbell Row, Standing Dumbbell Press, Dumbbell Curl,
Lateral Raise, Plank, Bulgarian Split Squat, Chin-ups, Overhead Triceps
Extension, Tricep Dips (or Bench Dips), Goblet Squat, Dumbbell Floor Press,
Barbell Deadlift, Barbell Bench Press, Barbell Squat, Barbell Floor Press,
Pull-ups, Push-ups, Kettlebell Swing, Kettlebell Push Press, Seated Cable Row
and Turkish Get-Up.
You see it on the live set, on the exercise page and full screen, where a
**Movement / Photos** button switches between the clip and the photos.

Pull-ups and Push-ups also have a muscle map (above): the clip shows first, with
a **Muscle map** button to the map and a **3D clip** button back. Without the clip
you get the map on the set screen and the exercise page.

The four barbell lifts, Seated Cable Row and Kettlebell Push Press are part of
the starter library, with a clip and no
photos. A new gym gets them. In an existing one, Settings → **Create starter
files** adds them, along with any other starter file that is missing, and leaves
every note you already have as it is. Or add an exercise yourself under one of
those exact names: the clip goes by the name.

- **Your own picture comes first.** The clip takes the place of the starter
  pictures only. Set your own `image:` on the note and that is what you see. (A
  picture linked from free-exercise-db or wger.de, where the starter pictures come
  from, counts as a starter picture.)
- Settings → **Muscle map body** picks the male or the female body. The clip
  follows Obsidian's light or dark theme; full screen is always dark.
- Settings → **Animate exercise images** off, *Calm motion* and reduced motion
  show one still frame. You can still press Play full screen.
- The clips are not part of the plugin's own files. Each one is downloaded the
  first time it is needed (about 100 to 370 KB) and kept in
  `Gym/Attachments/Exercise clips/`. Until it arrives, or with no connection,
  the exercise shows its usual pictures (the barbell lifts, the row and the push
  press have none). No note is
  changed. You can delete the
  folder at any time; a clip is downloaded again when next needed.
- Some of the exercises also have a larger, sharper clip (about
  180 to 580 KB) for full screen only. It is downloaded and kept the first time you open that
  exercise full screen. The usual clip plays until it arrives, and carries on with
  no connection.

## Privacy and network use

Your training data never leaves your vault. There is no account, no
telemetry and no server of ours.

The plugin makes network requests, or lets the app load remote files, for these
reasons only, and to these hosts:

- **raw.githubusercontent.com**, for the plan library. *Plans → Browse* reads
  the library index, the plans you pick and the exercise notes they need from
  the repository set under Settings → *Plan library*. The default is
  `RuanPienaarCode/gym_plans`; point it at your own repository, or any https
  host that serves the same files, to change that (plain http is refused). Some starter exercise images
  also come from this host (the free-exercise-db project), and so do the *moving
  exercise clips*: when an exercise that has one is first shown, the plugin
  downloads that clip from `RuanPienaarCode/gym-vault-clips` and keeps it. For
  some exercises, opening it full screen downloads a larger one the same way.
- **wger.de**, for some starter exercises' demonstration photos and videos
  (CC-BY-SA, credited in the exercise notes).
- **Anything else** an exercise note's `image:` / `video:` points to, if you
  or a downloaded plan set one.

Opening a starter exercise loads its online images and, if you play it, its
video. That is an ordinary web request, so the host sees your IP address and the
file you asked for. To stop that, use Settings → *Download images for offline*
(the *Download images* button): it fetches every remote image once, stores it
in `Gym/Attachments/` and points the notes at the local copies, so nothing is
fetched for images afterwards. It also downloads the moving clips your exercises
use, for the body you chose, for both the light and the dark theme (about 12 MB if
you have all thirty-five). It does not fetch the larger full-screen clips, so opening
an exercise full screen can still download one of those. Videos keep streaming because they are large.

The music button opens Spotify or Apple Music in a new window only when you tap
it, and the plugin does not itself send any request to either. The link you
chose is simply opened by your device. See *Music* below.

**Music.** Optional, off until you set it up. Settings → *Music app* adds a
button in guided sessions, and Settings → *Playlists* lets you save Spotify or
Apple Music share links to start from that button. Tapping it opens a link in
a new window — your music app if it's installed, that service's web player
otherwise. Nothing about your training is sent with it, no music service is
contacted unless you tap the button, and the plugin never reads what you are
playing. The share token Spotify appends to a copied link (`?si=…`) identifies
whoever shared it and is stripped from a link when you add it (a link saved
by an earlier version keeps it until you remove it and add it again).

**A session in progress.** Until you finish or discard it, the sets you have
logged are kept in Obsidian's local storage on that device only — not in your
vault and not synced — so closing the Gym tab, an app update or the phone
closing Obsidian in the background does not lose them; Today offers the
session back. Finishing writes it to your vault as a workout note and clears
the stored copy; discarding clears it too.

**Reminders.** Your reminder time, days and the *Nudge me on Today* choice are
kept in Obsidian's local storage on that device only. The calendar file is
written to your vault and handed to the phone to open; the plugin never talks
to your calendar and sends nothing anywhere.

**Clipboard.** The Export page's *Copy* button writes the export you are
looking at to the clipboard. The plugin never reads the clipboard.

**Microphone.** Used only while you are on the *Your voice* page and only
between your tap on *Record* and your tap on *Stop* (or a three-second cap);
the microphone is released the moment a take ends or you leave the page.
Each take is trimmed, levelled and written as a plain `.wav` file under
`Gym/Voice/` — never uploaded, never exported, and playable on every device
the vault syncs to. Delete them like any other file.

**Exports.** Blood pressure, cholesterol and glucose are treated as clinical
markers and are left out of every export format unless you explicitly switch
them on for that export. Pain scores are held back together with them, under
the same *Health markers* switch. The profile is exported as a fixed whitelist
— a key you added to your profile note yourself is never exported, because the
plugin cannot know it is safe to share.

**Camera and progress photos.** The camera is used only while the photo
screen is open, and the stream is released the moment you leave it. Photos are
written straight into your vault as ordinary `.jpg` files under
`Gym/Progress Photos/` and are never uploaded, never sent anywhere, and never
included in any export in any format — not even with every switch turned on.
Delete them like any other file. If your vault syncs, they sync with it, the
same as every other note; if that is not what you want, exclude that folder in
your sync settings.

## Data layout

Everything lives under one folder (default `Gym/`), all hand-editable:

```
Gym/
  Profile.md            # frontmatter: name, birth_year, height_cm, sex
  Body Log.md           # one markdown table, a row per measurement
                        # (only the table's lines are rewritten — headings and
                        #  prose you write around it are left alone)
  Exercises/<name>.md   # frontmatter: type, muscles, equipment, unit
                        # (optional: image, video, motion, motion_counting,
                        #  motion_sensitivity, and for swaps: pattern,
                        #  difficulty (1 to 5), explosive (true or false))
                        # subfolders are read too, but the NAME must be unique:
                        # plans and goals refer to exercises by name
  Plans/<name>.md       # day sections + exercise lines (see above)
  Goals/<name>.md       # frontmatter: metric, exercise, target, deadline
                        # (a weekly challenge also: challenge: weekly, started,
                        #  split, rest_limit_s)
  Workouts/<date> <day>.md  # frontmatter + a table of logged sets
                        # (a saved challenge run has kind: challenge; a
                        #  swap is noted as swapped: ["Planned > Done"])
  Attachments/<exercise>/   # exercise images saved by "Download images for offline"
  Attachments/Exercise clips/   # moving clips, kept after their first download
  Exports/              # exports you save from the Export page (.md, .csv, .json)
  Progress Photos/<pose>/<date>.jpg   # the folder IS the record — no index note
  Voice/<cue>.wav       # your own recordings: count-5 … count-1, go, rep-1 … rep-30,
                        # target, record, goal — the filename is the cue
  Rewards.md            # the XP ledger: one table row per award, append-only
  Gym Vault reminders.ics   # written only when you tap Add to calendar on Reminders
```

**Rewards (XP, levels, weekly quest, medals).** Finishing a session earns XP,
and XP builds levels, a weekly quest and medals. XP is counted forward from the
day the feature arrived — past workouts earn nothing. Every award is one line in
`Gym/Rewards.md` (`date | kind | key | xp | note`); your total and level are
simply the sum of those lines, and the weekly quest and the medals are worked
out from your plans and logged history, never stored. Each award has a stable
key, so paying the same one twice does nothing: a double tap on Finish, a retry,
or the same session finishing on two synced devices cannot pay twice. Lines are
only ever appended, so two devices merge by adding lines, and a hand-edited or
broken line is skipped without losing the others. Today shows your level, a
"From +N XP" figure (bonuses for a PB, a streak week or the quest pay on top) and the weekly quest; Session complete an XP card and any
medal unlocked; Records the medals; Profile your level and rank ladder. The
*Rewards* setting (on by default) turns it all off: nothing is awarded, shown
or written.

## Development

```
./build.sh            # bundle src/ → main.js, gate, test
./scripts/deploy.sh   # copy artifacts into the vault + sha256 proof
```

Both root `main.js` and root `styles.css` are **build output** — edit `src/`.
The bundle targets `safari15`: the real engine floor on Obsidian mobile. No
Node APIs, no `innerHTML`, no lookbehind regex literals anywhere in `src/`
(tests enforce this).

Where the rewards code lives: `src/rewards.js` holds the rules and
`src/rewards-ledger.js` the file format; vault reads and writes are
`io.readRewards` / `io.appendRewards` in `src/data.js`. `src/rewards-view.js`
is the words and figures (pure), `src/rewards-flow.js` the per-render ledger
cache, Session complete's preview and the one place awards are written (after
`page-log.finishSession` has saved the note, never throwing and never holding
the finish up), and `src/rewards-ui.js` the markup, which each skin draws in its
own register. Award keys look like `session:<workout file>`,
`week-streak:<week>` and `quest:<week>`.

## Third-party material

- **Fonts.** *Anton* (Vernon Adams) and *Barlow Condensed* (the Barlow Project
  Authors) are embedded in the stylesheet, under the SIL Open Font License 1.1.
- **Photos from free-exercise-db.** Many starter exercises link photos from
  [free-exercise-db](https://github.com/yuhonas/free-exercise-db). That
  project's exercise data is under the Unlicense. Its photos are different: the
  project says not to assume they are public domain. We do not know who owns
  them. Our licences do not cover them. We are replacing them.
- **Exercise photos and videos.** Some starter exercises link media from
  [wger.de](https://wger.de), licensed CC-BY-SA 4.0. The exercise notes that
  use it credit the authors.
- **Moving exercise clips.** Rendered from *Body Male - Realistic* and *Body
  Female - Realistic* by Dan Ulrich, in Blender's Human Base Meshes bundle,
  released under CC0 (public domain).
- **Downloaded plans.** Plans you download through Plans → Browse come from
  the plan library repository. Their text is licensed CC BY 4.0. That licence
  does not cover the photos and videos they link to.

The full licence text for both fonts, and the attributions, are in
[NOTICE](NOTICE).

## License

AGPL-3.0-only.
