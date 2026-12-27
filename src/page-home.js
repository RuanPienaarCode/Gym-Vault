'use strict';
/* THE PHONE HOME SCREEN (design/11-home-poster-days.html, approved by Ruan 23 Dec 2026: "too compressed", start the
   day's session quickly, then see the level). Apex in a narrow pane only; page-dashboard.render hands over here and every
   other look and every wide pane keeps the Today it had.

   ONE POSTER, ONE BUTTON. The poster is BRIGHT (the accent, a dark button) while something is waiting: today's workout
   not done, or a session still open. It is DARK when the day is done or a rest day: the rest day keeps an accent Start for
   the next workout, the done day has outlined buttons only. Under it, in reading order: the next workout (only when the
   poster is not already offering it), today's list (folded), anything else today, the other ways in, the level with the
   streak, the plan and its week, then the quest, ring, tiles and goals every look has.

   Nothing here works out a figure of its own: `parts` is page-dashboard's own rules (the day, the minutes, the list, the
   pickers), passed in so the two layouts cannot disagree and the modules do not import each other in a circle. */

const { el, ico } = require('./dom');
const { WEEKDAY_LABELS, startModes } = require('./constants');
const { fmtLong, ISO_DATE } = require('./dates');
const { sameName, sessionsOf, workoutDate, countLabel } = require('./stats');
const { isRestDay } = require('./plan-parse');
const { coveredToday } = require('./overlap-ui');

const usesPhoneHome = ctx => ((ctx.settings && ctx.settings.skin) || 'apex') === 'apex'
  && typeof ctx.isNarrow === 'function' && ctx.isNarrow() === true;

/* The name of an open session, once. A day and its plan often carry the same words ("Lunch Circuit" from "Lunch Circuit ·
   30 Minutes"), so the plan is only used when there is no day; repeats, a length and a leading label ("A ·") are dropped. `withPlan` adds the plan's
   own words after the day's: two plans can both have a "Day 1", and the "already open" dialog is about losing one of them. */
const LENGTH_ONLY = /^\d+\s*-?\s*min(ute)?s?$/i;
const LABEL_ONLY = part => part.replace(/[^\p{L}\p{N}]/gu, '').length < 2;
function draftTitle(draft, withPlan) {
  const d = draft || {};
  const names = [d.day, d.plan].map(s => String(s == null ? '' : s).trim()).filter(Boolean);
  const name = withPlan ? names.join(' · ') : names[0];
  if (!name) return 'Freestyle session';
  const seen = [];
  for (const part of name.split('·').map(s => s.trim()).filter(Boolean)) {
    if (LENGTH_ONLY.test(part) || LABEL_ONLY(part) || seen.some(s => sameName(s, part))) continue;
    seen.push(part);
  }
  return seen.join(' · ') || name;
}

/* The title's size, a step of the type ramp: 72 when the name takes two lines at most on a 375px phone, else 44, else 32.
   CSS cannot count characters. Barlow Condensed's italic capitals run about 0.47em with their spaces; a 375px phone leaves
   335px, so a line holds 9 characters at 72, 16 at 44 and 22 at 32. (A pane under 360px takes 72 down to 44 in CSS.) */
const linesAt = (words, room) => {
  let lines = 1, used = 0;
  for (const w of words) {
    const n = Array.from(w).length;
    if (n > room) return Infinity;
    if (used && used + 1 + n > room) { lines++; used = n; } else used += (used ? 1 : 0) + n;
  }
  return lines;
};
function titleFit(text) {
  const words = String(text == null ? '' : text).trim().split(/\s+/);
  return linesAt(words, 9) <= 2 ? 'is-72' : linesAt(words, 16) <= 3 ? 'is-44' : 'is-32';
}

/* A name's words, with an "&" kept beside the word after it and a hyphenated word kept whole, so a title breaks as
   "Hinge, lunge / & carry". The text itself is untouched. */
const NOWRAP_MAX = 14;
function titleWords(text) {
  const out = [];
  const words = String(text == null ? '' : text).trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    let w = words[i];
    if (w === '&' && words[i + 1]) { w = `& ${words[i + 1]}`; i++; }
    if (out.length) out.push(' ');
    out.push(/[ -]/.test(w) && Array.from(w).length <= NOWRAP_MAX ? el('span', { class: 'gv-home-keep' }, w) : w);
  }
  return out;
}

/* The filled button. A name too long for the button is cut with an ellipsis; `say` is the whole of it. */
const goButton = (label, onclick, say) => el('button', { class: 'gv-btn-go gv-home-go', type: 'button', 'aria-label': say || null, onclick },
  el('span', { class: 'gv-go-label' }, label), ico('arrow-right', 'gv-go-arrow'));
const ghostButton = (label, onclick, say) => el('button', { class: 'gv-btn-hero-ghost gv-home-ghost', type: 'button', 'aria-label': say || null, onclick },
  el('span', { class: 'gv-go-label' }, label));
const textButton = (label, onclick, say) => el('button', { class: 'gv-home-text', type: 'button', 'aria-label': say || null, onclick }, el('span', {}, label));

/* o: { bright, title, out (the outlined second word), lead, status, button }. The dark poster is a .gv-hero-head, the
   element Apex's graphite tokens are declared on, so light mode's dark poster takes them too. */
function posterNode(today, o) {
  return el('section', { class: `gv-home-poster ${o.bright ? 'is-bright' : 'is-dark gv-hero-head'}` },
    el('p', { class: 'gv-home-date' }, fmtLong(today)),
    el('h2', { class: `gv-display gv-home-title ${titleFit(o.out ? `${o.title} ${o.out}` : o.title)}` },
      ...titleWords(o.title), ...(o.out ? [' ', el('span', { class: 'gv-home-out' }, o.out)] : [])),
    o.lead ? el('p', { class: 'gv-home-lead' }, o.lead) : '',
    o.status ? el('p', { class: 'gv-home-status' }, o.status) : '',
    o.button);
}

/* A workout that is not the poster's: a line, its name, an outlined button. */
const block = (cls, line, name, ...rest) => el('section', { class: `gv-home-block ${cls}` },
  el('p', { class: 'gv-home-line' }, line),
  el('h3', { class: 'gv-display gv-home-name' }, ...titleWords(name)),
  ...rest);

const streakNode = streak => el('div', { class: 'gv-home-streak' },
  el('b', { class: 'gv-home-streak-num' }, String(streak)), ' ',
  el('span', { class: 'gv-home-streak-label' }, 'week streak'));

/* What a session logged today was, for the done poster. */
function loggedName(p, w) {
  const name = String((w.fm && w.fm.day) || '').trim();
  const label = name ? p.dayLabel(name) : null;
  return label ? label.word : name || 'Freestyle session';
}

/* Is today's main workout itself done? The one rule for the phone poster and for the Start button every other Today draws
   (page-dashboard.js): its own session is logged (`mine`), or another plan's log did all of it (`covered`). A run, another
   plan or a blank session does not finish it. `t` = { plan, day }; `logged` = today's sessions. */
const loggedOn = (ctx, today) => sessionsOf(ctx.data.workouts).filter(w => workoutDate(w) === today);
const isLogOf = (w, t) => sameName(w.fm && w.fm.day, t.day.name) && (!w.fm.plan || sameName(w.fm.plan, t.plan.name));
function workoutDone(ctx, t, logged) {
  const covered = isRestDay(t.day) ? { all: false, text: '' } : coveredToday(ctx, t.plan, t.day);
  const mine = logged.some(w => isLogOf(w, t));
  return { mine, covered, own: mine || covered.all };
}

/* page-dashboard.render's own figures and builders arrive in `p` (see the call there). */
function render(ctx, root, p) {
  const { today, todays, streak, plan, mains } = p;
  const page = el('div', { class: 'gv-home' });
  const alt = startModes(ctx.settings).altLabel;
  const main = todays[0] || null;
  const extras = todays.slice(1);
  const draft = ctx.state.logDraft;
  const isDraft = t => !!draft && draft.date === today && sameName(draft.day, t.day.name) && sameName(draft.plan, t.plan.name);

  /* What was logged today. `done` = the day has its session, as Today always counted it, except that a session of one
     of the OTHER plans' days does not finish the main one; `own` = that session was today's workout itself. */
  const logged = loggedOn(ctx, today);
  const rest = !main || isRestDay(main.day);
  const { mine, covered, own } = main ? workoutDone(ctx, main, logged) : { mine: false, covered: { all: false, text: '' }, own: false };
  const other = logged.filter(w => !extras.some(x => isLogOf(w, x))).pop();
  const done = own || !!other;
  const next = p.next;
  const nextLine = next ? `Next up on ${WEEKDAY_LABELS[next.weekday]}` : '';
  const start = t => () => ctx.start(t.plan, t.day);
  const minutes = t => p.estMinutes(t.day);
  const waiting = !!main && !rest && !own && !isDraft(main);

  /* ---- the poster ---- */
  const goPlans = () => ctx.nav('plans', null, { reset: true });
  let poster, pickOnPoster = false;
  if (draft) {
    const dated = typeof draft.date === 'string' && ISO_DATE.test(draft.date);
    poster = { bright: true, title: draftTitle(draft),
      lead: !dated ? 'Still open' : draft.date === today ? 'Started today' : `Still open from ${fmtLong(draft.date, { weekday: false })}`,
      status: 'Kept on this device. It saves to your vault when you finish.',
      button: goButton('Resume', () => ctx.resumeDraft()) };
  } else if (main && !rest) {
    const label = p.dayLabel(main.day.name);
    const name = label ? label.word : main.day.name;
    const ladder = p.ladderToday(ctx, main);
    poster = done
      ? { title: 'Workout', out: 'done', lead: own ? name : loggedName(p, other), status: mine || !own ? 'Logged for today. Nice work.' : `${covered.text}.`,
        /* A blank session, not this workout again (Ruan, 23 Dec 2026), and no plan on it: it is not part of one. */
        button: ghostButton('Log another session', () => ctx.startLog(null, null)) }
      : { bright: true, title: name, lead: label ? `Workout ${label.token}` : ladder ? p.ladderText(ctx, ladder) : '',
        status: `${countLabel(main.day.items.length, 'exercise')}, about ${minutes(main)} minutes.`,
        button: goButton('Start workout', start(main)) };
  } else if (!main && !plan) {
    pickOnPoster = mains.length > 0;
    poster = mains.length
      ? { title: 'Nothing planned today', status: 'Every main plan is switched off. Switch one on to fill Today.', button: goButton('Choose a plan', p.choosePlan) }
      : { title: 'No plan yet', status: 'Pick a plan, or build your own, on the Plans page.', button: goButton('Go to Plans', goPlans) };
  } else {
    const prose = main ? (main.day.notes || []).join(' ').trim() : '';
    const label = next ? p.dayLabel(next.day.name) : null;
    poster = { ...(main ? { title: main.day.name } : { title: 'Rest', out: 'day' }),
      lead: done ? 'Logged for today. Nice work.' : prose || (main ? 'Rest is where the adaptation happens.' : 'Progress lives on rest days.'),
      status: next ? `${nextLine}: ${next.day.name}.` : 'No workout is scheduled in the active plan yet.',
      button: next
        ? goButton(label ? `Start workout ${label.token}` : 'Start next workout', start(next), `Start ${next.day.name}`)
        : goButton('Go to Plans', goPlans) };
  }
  page.append(posterNode(today, poster));
  if (p.repair) page.append(p.repair);
  if (p.nudge) page.append(p.nudge);

  /* ---- the workout the poster is not offering ---- */
  if (waiting && (draft || done)) {
    page.append(block('gv-home-next', `${done ? 'On the plan today' : 'Today'}, about ${minutes(main)} minutes`, main.day.name, ghostButton('Start it now', start(main), `Start ${main.day.name}`)));
  } else if (next && !isDraft(next) && (draft || (!rest && done))) {
    page.append(block('gv-home-next', rest ? `Today is a rest day. ${nextLine}` : nextLine, next.day.name, ghostButton('Start it now', start(next), `Start ${next.day.name}`)));
  }

  /* ---- today's list, folded; a rest day written in the plan keeps its list and its Log ---- */
  if (main && (rest || !own)) {
    const list = p.dayList(main, rest);
    if (list) page.append(list);
    if (rest) page.append(el('div', { class: 'gv-home-block gv-home-recovery' }, ghostButton('Log recovery', () => ctx.startLog(main.plan, main.day))));
  }

  /* ---- anything else today ---- */
  for (const x of extras) {
    if (isDraft(x)) continue;
    const shared = coveredToday(ctx, x.plan, x.day);
    const did = logged.some(w => isLogOf(w, x));
    const over = did || shared.all;
    const ladder = p.ladderToday(ctx, x);
    const said = did ? 'Logged for today' : shared.text;
    page.append(block('gv-home-also', over ? 'Also today' : `Also today, about ${minutes(x)} minutes`, x.day.name,
      el('p', { class: 'gv-home-line' }, ladder ? `${x.plan.name}. ${p.ladderText(ctx, ladder)}` : x.plan.name),
      said ? el('p', { class: 'gv-both-done' }, ico('check'), el('span', {}, said)) : '',
      over ? '' : ghostButton(/\brun\b/i.test(x.day.name) ? 'Start run' : 'Start it now', start(x), `Start ${x.day.name}`),
      over ? '' : textButton(alt, () => ctx.startAlt(x.plan, x.day), `${alt}: ${x.day.name}`)));
  }

  /* ---- the other ways in ---- */
  const target = main && !rest ? main : next;
  const ways = [
    p.chooseAnother('gv-home-text'),
    target && !isDraft(target) ? textButton(alt, () => ctx.startAlt(target.plan, target.day), `${alt}: ${target.day.name}`) : null,
    !main || rest ? textButton('Log a freestyle session', () => ctx.startLog(plan, null)) : null,
  ].filter(Boolean);
  if (ways.length) page.append(el('div', { class: 'gv-home-ways' }, ...ways));

  /* ---- the level, with the streak beside it (rewards-ui draws the level over this when the ledger is read) ---- */
  if (streak > 0) p.slots.level.append(streakNode(streak));
  page.append(p.slots.level);

  /* ---- the plan and its week ---- */
  const planBox = el('section', { class: 'gv-home-week' });
  if (plan) planBox.append(p.planSwitch('gv-home-plan'));
  if (plan && ctx.activePlanIsImplicit()) {
    planBox.append(el('p', { class: 'gv-home-line' }, `No plan is marked active, so Today is using ${plan.name}.`),
      ghostButton('Make it active', p.claimPlan));
  } else if (!plan && mains.length && !pickOnPoster) {
    planBox.append(el('p', { class: 'gv-home-line' }, 'No active plan. Switch one on to fill Today.'), ghostButton('Choose a plan', p.choosePlan));
  }
  planBox.append(p.weekStrip());
  page.append(planBox, p.slots.quest);
  p.below(page);
  root.append(page);
}

module.exports = { render, usesPhoneHome, loggedOn, workoutDone, draftTitle, titleFit, titleWords, streakNode, goButton, ghostButton, textButton };
