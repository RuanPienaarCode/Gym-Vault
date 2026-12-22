'use strict';
/* Running — the dedicated page for the trail build.

   Everything here is derived in stats.js like every other figure in this
   app; the page only arranges them. The ladder comes from the running
   plan's FRONTMATTER rather than being parsed out of prose, and which week of
   it you are on comes from the runs you logged (run-ladder.js). */

const { el, ico, fmt, fmtSeconds, statTile, emptyLine } = require('./dom');
const { WEEKDAY_LABELS, WEEKDAYS } = require('./constants');
const { todayISO, weekdayKey, fmtShort, startOfWeek, addDays } = require('./dates');
const { distanceInWeek, num, ranOn, workoutDate, sameName } = require('./stats');
const { ladderOf, runWeek, repeatFrom, weekText, isLongRunDay, runHold, runLimit, limitText } = require('./run-ladder');
const { savePainAnswer } = require('./page-log');
const { openSheet } = require('./pain-ui');
const { holdIn, isStop, why, setupLine, isRecorded, answerFor, isCheckNote, CHECKED } = require('./pain');
const { FormModal } = require('./modals');
const { runRows, longestRun, lastRunDate, paceOf, fmtPace } = require('./run-records');
const { isPaused } = require('./plan-parse');

const WALK = 'Recovery Walk';

/* The plan's days in the calendar week containing `today`, the week drawn the way
   Settings draws it. One ladder week per calendar week (run-ladder.runWeek), so
   every long run in the list, the headline and the strip share one rung. */
function weekRuns(plan, today, weekStartSetting) {
  const first = startOfWeek(today, weekStartSetting);
  const out = [];
  for (let i = 0; i < 7; i++) {
    const iso = addDays(first, i);
    const wk = weekdayKey(iso);
    for (const day of plan.model.days) if (day.weekday === wk) out.push({ iso, wk, day });
  }
  return out;
}

/* Save the week the ladder counts from, then redraw from the note. */
async function saveWeek(ctx, plan, week, from, said) {
  try {
    if (await ctx.io.setRunWeek(plan, week, from)) ctx.notice(said);
  } catch (e) {
    console.error('gym-vault running week', e);
    ctx.notice('Could not save your week. Try again.');
  } finally {
    await ctx.reload();
  }
}

function openSetWeek(ctx, plan, ladder, state) {
  new FormModal(ctx.app, {
    title: 'Set my week',
    submitLabel: 'Set week',
    fields: [{
      key: 'week', label: 'Week', kind: 'dropdown', value: String(state ? state.week : 1),
      desc: 'Pick the long run you are ready for. The plan counts on from there.',
      options: ladder.map((km, i) => [String(i + 1), weekText({ week: i + 1, km })]),
    }],
    onSubmit: v => saveWeek(ctx, plan, Number(v.week), todayISO(), `you are on week ${v.week}, ${ladder[Number(v.week) - 1]} km.`),
  }).open();
}

/* Said once: the week used to come from the calendar and now comes from the log.
   Only where the two differ, and never again after "Got it" or a chosen week. */
function movedNotice(ctx, state, setWeek) {
  if (ctx.settings.runWeekNoticeSeen || !state || state.manual || !(state.calendarWeek > state.week)) return null;
  return el('div', { class: 'gv-card gv-run-moved' },
    el('p', {}, `Your running plan now follows the runs you log. You're on week ${state.week} (${state.km} km). Ran more than that? Set your week.`),
    el('div', { class: 'gv-run-actions' },
      setWeek(),
      el('button', {
        class: 'gv-btn gv-btn-ghost', type: 'button',
        onclick: async () => {
          ctx.settings.runWeekNoticeSeen = true;
          ctx.rerender();
          try { await ctx.plugin.saveSettings(); } catch (e) { console.error('gym-vault running notice', e); }
        },
      }, 'Got it')));
}

/* "Check again": the way out of a hold for someone told to rest. The answer goes where the
   last one of today is: the session in progress, today's note with that run, or else a note
   of its own (io.savePain). */
function checkAgain(ctx, hold, returnFocus) {
  const { exercise, area } = hold;
  const today = todayISO();
  const draft = ctx.state.logDraft;
  const live = draft && isRecorded(answerFor(draft.pain, exercise));
  const mine = ctx.data.workouts.filter(w => workoutDate(w) === today && (answerFor(w.pain, exercise) || (w.rows || []).some(r => sameName(r.exercise, exercise))));
  const note = mine.filter(w => !isCheckNote(w)).pop() || mine.pop();
  openSheet({
    ctx, names: [exercise], returnFocus, kicker: () => 'Check again', area,
    save: async record => {
      if (live) { savePainAnswer(ctx, draft, record); ctx.rerender(); return; }
      try { await ctx.io.savePain(note ? note.file : null, today, record); } catch (e) {
        /* Never the answer itself: a log is no place for it. */
        console.error('gym-vault pain check', e && e.message);
        ctx.notice('Could not save your answer. Try again.');
      }
      await ctx.reload();
    },
  });
}

function render(ctx, root) {
  const { data, settings } = ctx;
  const today = todayISO();
  const plan = ctx.runPlan();

  root.append(el('div', { class: 'gv-toolbar' },
    el('h2', { class: 'gv-toolbar-title' }, 'Running'),
    el('div', { class: 'gv-toolbar-actions' },
      /* Running records hang off this page the way strength records hang
         off History — see page-run-records.js for why they are not one page. */
      el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button', onclick: () => ctx.nav('run-records') },
        ico('trophy'), el('span', {}, 'Records')),
      plan ? el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button', onclick: () => ctx.nav('plans', { plan: plan.name }) },
        ico('clipboard-list'), el('span', {}, 'Plan')) : '')));

  /* ---- the ladder: which week, what's the target ---- */
  const ladder = ladderOf(plan);
  const startDate = plan ? (plan.fm.start_date || '') : '';
  const state = plan ? runWeek(plan, { workouts: data.workouts, exercises: data.exercises, today, weekStart: settings.weekStart }) : null;
  const week = state ? state.week : null;
  const target = state ? state.km : null;

  /* A pain check on any run holds all of them: a shorter most, or no distance at all.
     Advice only. The plan, its ladder and every Log button stay. */
  const hold = runHold({ workouts: data.workouts, exercises: data.exercises, current: ctx.state.logDraft });
  const limit = hold ? runLimit(state || {}, hold) : null;

  const hero = el('div', { class: `gv-hero${hold ? ' gv-hero-hold' : ''}` });
  const holdHero = () => hero.append(
    el('h2', { class: 'gv-display gv-hero-title' }, el('span', { class: 'gv-mark' }, limit.rest ? 'Rest from runs' : limitText(limit))),
    el('p', { class: 'gv-hero-sub' }, limit.rest
      ? `Your last run was ${why(hold)}, so there’s no distance this week. The plan waits for you.${hold.level === 'nerve' ? ` ${CHECKED}` : ''}`
      : `Your last run was ${why(hold)}, so ${limit.km} km is the most for this week, not a goal. Shorter is fine.`));
  hero.append(el('p', { class: 'gv-kicker' }, `${fmtShort(today)} · ${WEEKDAY_LABELS[weekdayKey(today)]}`));
  if (target !== null && hold) {
    holdHero();
  } else if (target !== null) {
    hero.append(el('h2', { class: 'gv-display gv-hero-title' },
      el('span', { class: 'gv-mark' }, `${target} km`)));
    hero.append(el('p', { class: 'gv-hero-sub' },
      `Week ${week} of ${ladder.length} — this week's long run. ` +
      (week > 1 && ladder[week - 1] < ladder[week - 2]
        ? 'A step down on purpose: this is where the adaptation lands.'
        : 'Slow, and walk the climbs.')));
  } else if (hold && isStop(hold.level)) {
    holdHero();
  } else {
    hero.append(el('h2', { class: 'gv-display gv-hero-title' }, el('span', { class: 'gv-mark' }, 'Running')));
    hero.append(el('p', { class: 'gv-hero-sub' }, plan
      ? (startDate ? 'The ladder starts on ' + fmtShort(startDate) + '.' : 'Add a start_date to the running plan to track the ladder.')
      : 'No running plan yet. Make a Run plan your main plan, or add one as an Add-on, on the Plans page.'));
  }
  root.append(hero);
  if (hold && !limit.rest && target === null) root.append(el('p', { class: 'gv-page-note' }, setupLine(hold)));
  /* A paused running plan still drives THIS page (ctx.runPlan reads every
     parallel plan); it just is not on Today. Say so, or "where are my runs on
     Today" has no answer. */
  if (plan && isPaused(plan)) {
    root.append(el('p', { class: 'gv-dim gv-page-note' }, 'This plan is paused, so its runs are not on Today. Switch it back on from the Plan page.'));
  }

  /* A walk is offered only while a walk is likely to be fine: never with the nerve flag, and
     not when the walk is on hold itself. */
  const walk = hold && hold.level === 'stop' && !holdIn(ctx, WALK) ? el('button', {
    class: 'gv-btn gv-btn-ghost gv-run-walk', type: 'button',
    onclick: () => ctx.startLog(plan, { name: WALK, items: [{ exercise: WALK, target: '1 x 20-30 min easy', sets: 1 }], notes: [] }),
  }, ico('footprints'), el('span', {}, `${WALK}, if walking doesn’t hurt`)) : null;
  if (hold) {
    root.append(el('div', { class: 'gv-run-actions' }, el('button', {
      class: 'gv-btn gv-btn-ghost', type: 'button', onclick: ev => checkAgain(ctx, hold, ev.currentTarget),
    }, ico('bandage'), el('span', {}, 'Check again')), walk || ''));
  }

  const setWeek = () => el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => openSetWeek(ctx, plan, ladder, state) }, 'Set my week');
  if (ladder.length) {
    const moved = movedNotice(ctx, state, setWeek);
    if (moved) root.append(moved);
    root.append(el('div', { class: 'gv-run-actions' },
      state ? el('button', {
        class: 'gv-btn gv-btn-ghost', type: 'button',
        onclick: () => saveWeek(ctx, plan, state.week, repeatFrom(state, today, settings.weekStart),
          state.done ? `next week is week ${state.week} again, ${state.km} km.` : `staying on week ${state.week}, ${state.km} km.`),
      }, 'Repeat this week') : '',
      moved ? '' : setWeek()));
  }

  /* ---- this week's runs, straight from the plan ---- */
  if (plan) {
    const scheduled = weekRuns(plan, today, settings.weekStart);
    if (scheduled.length) {
      root.append(el('div', { class: 'gv-section-title' }, ico('calendar-days'), el('span', {}, 'This week')));
      const list = el('div', { class: 'gv-card-list' });
      for (const s of scheduled) {
        /* stats.ranOn is the one rule for "a run happened that day" - it calls
           run-records.isRunRow, the same rule "last run" and the exercise page
           read (a distance, or a time on a km exercise: a timed circuit saves a
           run as minutes with no km). It reads the day through workoutDate, THE
           rule for a workout's day. */
        const done = ranOn(data.workouts, s.iso, data.exercises);
        /* Before the ladder starts a long run prints the plan's own text. */
        const rx = state && isLongRunDay(s.day) ? (limit ? limitText(limit) : `${state.km} km`) : limit && limit.rest ? limitText(limit) : (s.day.items[0] ? s.day.items[0].target : '');
        const row = el('div', { class: `gv-card gv-runday${s.iso === today ? ' today' : ''}${done ? ' done' : ''}` },
          el('div', { class: 'gv-runday-when' },
            el('div', { class: 'gv-runday-day' }, WEEKDAY_LABELS[s.wk].slice(0, 3)),
            el('div', { class: 'gv-runday-date' }, fmtShort(s.iso))),
          el('div', { class: 'gv-runday-main' },
            el('div', { class: 'gv-runday-name' }, s.day.name),
            el('div', { class: 'gv-runday-rx' }, rx || '')),
          done
            ? el('span', { class: 'gv-badge' }, 'done')
            : el('button', { class: 'gv-btn gv-btn-small', type: 'button', onclick: () => ctx.startLog(plan, s.day, s.iso < today ? { date: s.iso } : undefined) },
                ico('play'), el('span', {}, 'Log')));
        list.append(row);
      }
      root.append(list);
    }
  }

  /* ---- volume ---- */
  const thisWeekKm = distanceInWeek(data.workouts, today, settings.weekStart);
  const lastWeekKm = distanceInWeek(data.workouts, addDays(startOfWeek(today, settings.weekStart), -1), settings.weekStart);
  /* ONE SCAN, THE SAME ONE THE RECORDS PAGE USES. These tiles used to walk
     the CURRENT LIBRARY's km-unit notes and take exerciseBests per name,
     while "this week" (distanceInWeek) and the records page counted every
     distance_km row in history. So deleting an exercise note left the week
     tile at 10 km and the records hero at 10 km while "longest run" dropped
     to a dash — three surfaces, three rules, one of them quietly forgetting
     history the moment a note was renamed or removed.

     longestRun(runRows(...)) IS runRecords().longest: same function, same
     input, so the tile cannot disagree with the hero. */
  /* runRows(.., data.exercises) is every run you did (isRunRow); longestRun
     skips a km-less one, lastRunDate counts it. */
  const runs = runRows(data.workouts, data.exercises);
  const longestRunRow = longestRun(runs);
  const longest = longestRunRow ? longestRunRow.km : null;
  const lastRun = lastRunDate(runs);
  root.append(el('div', { class: 'gv-tiles' },
    statTile(ico('footprints'), fmt(thisWeekKm, ' km'), 'this week'),
    statTile(ico('chart-line'), fmt(lastWeekKm, ' km'), 'last week'),
    statTile(ico('trophy'), fmt(longest, ' km'), 'longest run'),
    statTile(ico('history'), lastRun ? fmtShort(lastRun) : '—', 'last run')));

  /* ---- the ladder strip ---- */
  if (ladder.length) {
    root.append(el('div', { class: 'gv-section-title' }, ico('target'), el('span', {}, 'The ladder')));
    const strip = el('div', { class: 'gv-ladder', role: 'img', 'aria-label': `Long-run ladder, week ${week || 0} of ${ladder.length}` });
    ladder.forEach((km, i) => {
      const n = i + 1;
      const cls = week === null ? '' : n < week ? ' past' : n === week ? ' now' : '';
      strip.append(el('div', { class: `gv-rung${cls}` },
        el('div', { class: 'gv-rung-km' }, String(km)),
        el('div', { class: 'gv-rung-wk' }, `w${n}`)));
    });
    root.append(strip);
    root.append(el('p', { class: 'gv-dim gv-ladder-note' },
      'Kilometres for the weekend long run. One run of at least 90% of the distance moves you on a week. Two weeks or more without a run moves you back.'));
  }

  /* ---- recent runs ---- */
  /* ONE PACE PER RUN, from that run's own two figures.

     This used to sum every distance row in a session and every seconds row,
     then divide. An untimed warm-up walk beside a timed main run therefore
     invented a pace neither of them had — the main run's time spread over
     both distances, reported as if it were a single effort. The session
     total is still shown as the distance, because that IS the sum of the
     rows; only the pace is per-run, and it appears only when the run it
     belongs to carries both figures. */
  const recent = [];
  for (let i = data.workouts.length - 1; i >= 0 && recent.length < 6; i--) {
    const w = data.workouts[i];
    const rows = (w.rows || []).filter(r => num(r.distance_km) !== null);
    if (!rows.length) continue;
    const km = Math.round(rows.reduce((n, r) => n + num(r.distance_km), 0) * 10) / 10;
    const secs = rows.reduce((n, r) => n + (num(r.seconds) || 0), 0);
    /* The pace of the LONGEST row that has both — the run of the session,
       rather than an average across a warm-up. A session whose rows are all
       untimed shows no pace at all, which is the honest answer. */
    const paced = rows
      .map(r => ({ km: num(r.distance_km), seconds: num(r.seconds) }))
      .filter(r => r.km > 0 && r.seconds > 0)
      .sort((a, b) => b.km - a.km)[0] || null;
    recent.push({
      date: workoutDate(w), name: rows[0].exercise, km, secs, file: w.file,
      pace: paced ? fmtPace(paceOf(paced)) : '',
      /* One row, or several? A session pace shown against a multi-row
         session has to say which run it belongs to. */
      paceIsPartial: !!paced && rows.length > 1,
    });
  }
  if (recent.length) {
    root.append(el('div', { class: 'gv-section-title' }, ico('history'), el('span', {}, 'Recent runs')));
    const list = el('div', { class: 'gv-card-list' });
    for (const r of recent) {
      list.append(el('div', { class: 'gv-card gv-runday' },
        el('div', { class: 'gv-runday-when' },
          el('div', { class: 'gv-runday-day' }, `${r.km}`),
          el('div', { class: 'gv-runday-date' }, 'km')),
        el('div', { class: 'gv-runday-main' },
          el('div', { class: 'gv-runday-name' }, r.name),
          el('div', { class: 'gv-runday-rx' },
            `${fmtShort(r.date)}${r.secs ? ' · ' + fmtSeconds(r.secs) : ''}${r.pace ? ` · ${r.pace}${r.paceIsPartial ? ' (longest leg)' : ''}` : ''}`))));
    }
    root.append(list);
  } else {
    root.append(emptyLine('No runs logged yet — the first one starts the trend.'));
  }
}

module.exports = { render, weekRuns };
