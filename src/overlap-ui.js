'use strict';
/* THE SAME EXERCISE IN TWO PLANS, ON SCREEN: one card for each exercise, shown before a
   session starts. On the setup screen it is part of the page; in front of the log it is a
   small sheet. What is found and what a choice means is overlap.js. */

const { Modal } = require('obsidian');
const { el, ico, clear, focusOpener, restoreFocus } = require('./dom');
const { wearApp } = require('./modals');
const { countLabel, sessionsOf, workoutDate } = require('./stats');
const { rxLabel } = require('./plan-parse');
const { todayISO, weekdayKey } = require('./dates');
const { holdIn, why, isStop } = require('./pain');
const { holdsBox } = require('./pain-ui');
const { findOverlaps, choiceOf, isReady, dayFor, draftOverlap, draftBoth, linesToCount, withLines, coveredIn } = require('./overlap');

/* Everything a start needs, worked out from the choices made so far:
   { list      the cards, [] when there is nothing to say
     day       what will be started: the day itself when the list is empty
     ready     every target is chosen
     nothing   all of it was done today, so there is no session to start
     count     what to add to today's notes when it starts
     overlap   what the draft keeps of "Do it once"
     both      and of "Do both" }
   unitOf(name) is the exercise note's unit; `date` the day it is logged for, if chosen. */
function prepare(ctx, plan, day, { choices, unitOf, date }) {
  const today = todayISO();
  const list = plan && day ? findOverlaps({
    plan, day, date, today, unitOf, workouts: ctx.data.workouts, plans: ctx.data.plans, entries: ctx.daysOn ? ctx.daysOn(weekdayKey(today)) : [],
    held: name => { const h = holdIn(ctx, name); return h ? why(h) : ''; },
    stop: name => { const h = holdIn(ctx, name); return !!h && isStop(h.level); },
  }) : [];
  const eff = list.length ? dayFor(day, list, choices) : day;
  return {
    list, day: eff, ready: isReady(list, choices), nothing: list.length > 0 && !eff.items.length,
    count: linesToCount(list, choices), overlap: draftOverlap(list, choices), both: draftBoth(list, choices),
  };
}

/* Left out because another plan swapped it away is not the same as done. */
const nothingLeft = list => (list.some(x => x.swapped) ? 'Nothing left to do here today.' : 'Everything here is already done today.');
/* Those that are on hold as well, as a day's lines: what the pain check said comes first. */
const sweptAway = list => list.filter(x => x.swapped && x.held).map(x => ({ exercise: x.name }));
/* The Start button in the cases of its own, or null: { label, off }. */
function startState(o, choices) {
  if (!o.ready) return { label: o.list.some(x => x.blocks && !isReady([x], choices)) ? 'Pick one first' : 'Pick a target first', off: true };
  if (!o.nothing) return null;
  return o.count.length ? { label: 'Count for both plans', off: false } : { label: o.list.some(x => x.swapped) ? 'Nothing to start' : 'All done for today', off: true };
}

/* Add the lines to today's notes: in memory now, so the screens agree at once, and in the
   note behind the tap (a start never waits for the disk). A write that fails is undone and
   said. */
function countNow(ctx, count) {
  return Promise.all(count.map(async ({ note, lines }) => {
    const was = note.fm;
    note.fm = { ...was, also_done: withLines(was, lines) || was.also_done };
    try { await ctx.io.addAlsoDone(note.file, lines); }
    catch (e) { note.fm = was; ctx.notice(`could not count it for both plans (${e.message || e})`); return false; }
    return true;
  })).then(all => all.every(Boolean));
}

/* ---- the card ---- */

const names = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/* o: { plan: its name, choice, set(choice) } */
function card(x, o) {
  const { choice } = o;
  const key = part => ({ 'data-key': `${x.key}/${part}` });
  const seg = (once, label) => {
    const b = el('button', { class: `gv-segmented-btn${choice.once === once ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(choice.once === once), ...key(label) }, label);
    b.addEventListener('click', () => { if (choice.once !== once) o.set({ ...choice, once }); });
    return b;
  };
  const plans = x.others.map(y => y.plan);
  const title = x.swapped ? `${x.name} was swapped today` : !x.pending ? `${x.name} is already done today` : `${plans.length > 1 ? `${plans.length + 1} plans have` : 'Both plans have'} ${x.name} today`;
  const out = el('section', { class: 'gv-both' },
    el('h3', {}, title),
    el('div', { class: 'gv-segmented', role: 'radiogroup', 'aria-label': title },
      ...(x.swapped ? [seg(true, 'Leave it out'), seg(false, 'Do it here')] : [seg(true, x.pending ? 'Do it once' : 'Count it'), seg(false, x.pending ? 'Do both' : 'Do it again')])));
  const say = text => out.append(el('p', { class: 'gv-both-why' }, text));
  if (x.swapped) {
    say(`${plans[0]} ${x.into.length ? `did ${names(x.into)} instead` : 'left it out'}, so ${x.name} is not done yet.`);
    return out;
  }
  if (!x.pending) {
    const did = `${countLabel(x.doneSets, 'set')} with ${plans[0]}.`;
    say(choice.once ? `${did} Left out here and counted for both plans.` : `${did} This one counts for ${o.plan} only.`);
    return out;
  }
  const each = [[o.plan, x.mine], ...x.others.map(y => [y.plan, y.dose])];
  if (!choice.once) {
    out.append(el('div', { class: 'gv-both-do' }, el('span', { class: 'gv-both-big' }, x.mine), ...x.others.map(y => el('span', { class: 'gv-both-more' }, `+ ${y.dose}`))));
    say(`${o.plan} first, then ${names(plans)}.`);
    return out;
  }
  const picking = x.target === null;
  const target = picking ? x.options[choice.pick] : x.target;
  if (x.blocks) {
    out.append(el('div', { class: 'gv-both-lines', role: 'group', 'aria-label': 'Whose lines' }, ...x.blocks.map((block, i) => {
      const on = choice.pick === i;
      const b = el('button', { class: `gv-both-line${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(on), ...key(`pick${i}`) },
        el('span', { class: 'gv-both-linename' }, el('span', {}, block.plan), x.suggested === i ? el('span', { class: 'gv-both-tag' }, 'Suggested') : ''),
        ...block.lines.map(l => el('span', { class: 'gv-both-dose' }, l)),
        on ? el('span', { class: 'gv-both-tick', 'aria-hidden': 'true' }, ico('check')) : '');
      b.addEventListener('click', () => o.set({ once: true, pick: i }));
      return b;
    })));
    say(`${x.why} Counts for ${plans.length > 1 ? 'all of them' : 'both plans'}.`);
    return out;
  }
  out.append(el('div', { class: 'gv-both-do' }, el('span', { class: 'gv-both-big' }, x.asWritten ? x.mine :
    target === undefined ? countLabel(x.sets || 1, 'set') : rxLabel({ sets: x.sets, target }) || countLabel(x.sets || 1, 'set'))));
  if (picking) {
    out.append(el('div', { class: 'gv-both-pick', role: 'group', 'aria-label': 'Target' }, ...x.options.map((label, i) => {
      const on = choice.pick === i;
      const b = el('button', { class: `gv-chip gv-fchip${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(on), ...key(`pick${i}`) },
        on ? el('span', { class: 'gv-fchip-tick', 'aria-hidden': 'true' }, ico('check')) : '', el('span', {}, label || 'No target'));
      b.addEventListener('click', () => o.set({ once: true, pick: i }));
      return b;
    })));
  }
  say(`${x.why} Counts for ${plans.length > 1 ? 'all of them' : 'both plans'}.`);
  out.append(el('p', { class: 'gv-both-each' }, ...each.map(([name, dose]) => el('span', {}, `${name}: ${dose}`))));
  return out;
}

/* The cards, writing each choice into `choices` and then calling changed(). */
const cards = (plan, list, choices, changed) => list.map(x => card(x, { plan: plan.name, choice: choiceOf(x, choices), set: c => { choices[x.key] = c; changed(); } }));

/* Draw again, and give the focus back to the control that had it. Found by comparing: an
   exercise's name may hold a quote, which a selector would trip on. */
function keepFocus(root, draw) {
  const a = document.activeElement;
  const key = a && a.getAttribute ? a.getAttribute('data-key') : null;
  draw();
  const next = key && [...root.querySelectorAll('button')].find(b => b.getAttribute('data-key') === key);
  if (next) next.focus({ preventScroll: true });
}

/* ---- the sheet in front of the log ---- */

class OverlapSheet extends Modal {
  /* o: { ctx, plan, day, unitOf, date?, onStart(prepared, choices), onCount(prepared) } */
  constructor(app, o) { super(app); this.o = o; this.choices = {}; }

  onOpen() {
    this.opener = focusOpener();
    for (const c of ['gv-modal', 'gv-sheet', 'gv-sheet-preview', 'gv-sheet-pain', 'gv-sheet-both']) this.modalEl.addClass(c);
    wearApp(this.modalEl);
    const title = 'Before you start';
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', title);
    clear(this.contentEl);
    this.bodyEl = el('div', { class: 'gv-sheet-body' });
    this.acts = el('div', { class: 'gv-sheet-foot gv-pain-foot' });
    this.contentEl.append(
      el('div', { class: 'gv-sheet-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'gv-sheet-head' },
        el('button', { class: 'gv-icon-btn gv-sheet-x', type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, ico('x')),
        el('div', { class: 'gv-sheet-title' },
          el('span', { class: 'gv-sheet-kicker' }, el('span', {}, this.o.day.name || 'Session')),
          el('h2', { class: 'gv-sheet-name' }, title))),
      this.bodyEl, this.acts);
    this.draw();
  }

  /* In place, so the scroll and the pressed control's focus stay where they are. */
  draw() { keepFocus(this.contentEl, () => this.fill()); }

  fill() {
    const { ctx, plan, day } = this.o;
    const top = this.bodyEl.scrollTop;
    const p = prepare(ctx, plan, day, { ...this.o, choices: this.choices });
    clear(this.bodyEl); clear(this.acts);
    const first = sweptAway(p.list);
    this.bodyEl.append((first.length && holdsBox(ctx, { items: first })) || '', ...cards(plan, p.list, this.choices, () => this.draw()), p.nothing ? el('p', { class: 'gv-both-why' }, nothingLeft(p.list)) : '');
    const s = startState(p, this.choices) || { label: 'Start session', off: false };
    const go = el('button', { class: 'gv-btn is-main', type: 'button' }, s.label);
    go.disabled = s.off;
    go.addEventListener('click', () => { this.close(); if (p.nothing) this.o.onCount(p); else this.o.onStart(p, this.choices); });
    this.acts.append(el('div', { class: 'gv-pain-acts' }, go));
    this.bodyEl.scrollTop = top;
  }

  onClose() { restoreFocus(this.modalEl, this.opener); clear(this.contentEl); }
}

/* "Plank done with Example Plan", for a day another plan's log did some or all of today; ''
   when none did. { text, all } */
function coveredToday(ctx, plan, day) {
  const today = todayISO();
  const { items, all } = coveredIn(plan, day, sessionsOf(ctx.data.workouts).filter(w => workoutDate(w) === today));
  const from = names(items.map(x => x.from).filter((n, i, list) => list.indexOf(n) === i));
  return { all, text: !items.length ? '' : `${all ? 'Done today' : `${names(items.map(x => x.exercise))} done`} with ${from}` };
}

module.exports = { prepare, startState, countNow, cards, keepFocus, OverlapSheet, coveredToday, names, nothingLeft, sweptAway };
