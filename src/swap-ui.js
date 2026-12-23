'use strict';
/* SWAPPING AN EXERCISE, ON SCREEN: the row under an exercise (swapSlot) and the bottom sheet
   it opens (openSwap). The same two on the set screen and on the log card; the pain sheet
   opens the sheet as well. What can stand in and what a swap does to the draft is swap.js.

   THE ROW says one of these, or nothing at all:
     swapped     "In for Goblet Squat, today only", with Undo until a set is done
     hurt        6 or more, sharp, or a flag, last time or earlier today, and no set done yet:
                 a swap or an easier version is suggested before the set
     otherwise   one quiet "See swaps", only when there is something to offer
   Never in a circuit on the clock, in a saved session being edited, or for an exercise with
   tingling, numbness or weakness today. */

const { Modal } = require('obsidian');
const { el, ico, clear, focusOpener, restoreFocus } = require('./dom');
const { wearApp } = require('./modals');
const { setCounts, sameName, countLabel, workoutDate, sessionsOf } = require('./stats');
const { exerciseRecap, rowSummary } = require('./recap');
const { workoutsIn, weightUnit } = require('./units');
const { todayISO } = require('./dates');
const { labelFor } = require('./equipment');
const thumb = require('./exercise-thumb');
const overlapUi = require('./overlap-ui');
const P = require('./pain');
const S = require('./swap');

/* page-log draws its cards with this module, so it is asked for when it is needed. */
const makeFor = (ctx, draft) => (name, sets, target) => require('./page-log').makeEntry(ctx, name, sets, target, unitOf(ctx, draft));
const unitOf = (ctx, draft) => draft.weightUnit || weightUnit(ctx.settings);
const noteOf = (ctx, name) => (ctx.data.exercises || []).find(e => sameName(e.name, name));

/* Why it would be swapped: 'nerve' (today: no swap), 'pain' or 'other'. */
function becauseOf(ctx, draft, entry) {
  const hold = P.holdIn(ctx, entry.exercise, draft);
  if (hold && hold.nerve && hold.date === draft.date) return 'nerve';
  return hold || (entry.swap && entry.swap.because === 'pain') ? 'pain' : 'other';
}

/* The new exercise as this plan's line for today, looked up in the other plans of the day
   (overlap.js); null for a session without a plan. */
function dayWith(ctx, draft, items, choices) {
  const plan = (ctx.data.plans || []).find(p => sameName(p.name, draft.plan));
  if (!plan || !draft.day) return null;
  const p = overlapUi.prepare(ctx, plan, { name: draft.day, items }, { choices, date: draft.date, unitOf: name => { const ex = noteOf(ctx, name); return ex && ex.fm ? ex.fm.unit : null; } });
  return { ...p, plan };
}

function offersFor(ctx, draft, entry, because) {
  if (draft.timed || draft.editing) return [];
  const exercises = ctx.data.exercises || [];
  /* Done in another plan's session today: that is not one to be sent back to. */
  const did = name => sessionsOf(ctx.data.workouts).some(w => workoutDate(w) === draft.date && (w.rows || []).some(r => sameName(r.exercise, name)));
  return S.offers({
    name: entry.exercise, entries: draft.entries, exercises: exercises.filter(e => !did(e.name)), because,
    have: S.kitFor(ctx.settings, exercises, draft.entries), held: name => !!P.holdIn(ctx, name, draft),
  });
}

/* ---- the sheet ---- */

class SwapSheet extends Modal {
  /* o: { ctx, draft, entry, left, list, onPick(offer, plans), onSkip?, onClosed?, returnFocus? }
     `plans` is { day, overlap, both } when the other plans of the day were asked about. */
  constructor(app, o) { super(app); this.o = o; this.picked = null; this.choices = {}; }

  onOpen() {
    const { entry, left } = this.o;
    this.opener = focusOpener(this.o.returnFocus);
    for (const c of ['gv-modal', 'gv-sheet', 'gv-sheet-preview', 'gv-sheet-pain', 'gv-sheet-swap']) this.modalEl.addClass(c);
    wearApp(this.modalEl);
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', `Swap ${entry.exercise}`);
    this.lazy = thumb.lazyBuilder();
    clear(this.contentEl);
    this.title = el('h2', { class: 'gv-sheet-name' });
    this.bodyEl = el('div', { class: 'gv-sheet-body' });
    this.acts = el('div', { class: 'gv-sheet-foot gv-pain-foot' });
    this.contentEl.append(
      el('div', { class: 'gv-sheet-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'gv-sheet-head' },
        el('button', { class: 'gv-icon-btn gv-sheet-x', type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, ico('x')),
        el('div', { class: 'gv-sheet-title' },
          el('span', { class: 'gv-sheet-kicker' }, el('span', {}, `Swap, ${countLabel(left, 'set')} left`)), this.title)),
      this.bodyEl, this.acts);
    this.draw();
  }

  finish(then) { this.then = then; this.close(); }

  draw() { overlapUi.keepFocus(this.contentEl, () => { clear(this.bodyEl); clear(this.acts); if (this.picked) this.drawPlans(); else this.drawList(); }); }

  drawList() {
    const { ctx, draft, entry, list, onSkip } = this.o;
    this.title.textContent = entry.exercise;
    this.bodyEl.append(
      el('p', { class: 'gv-swap-lede' }, 'Today only. Your plan stays the same.'),
      el('div', { class: 'gv-swap-list' }, ...list.map(x => this.offer(x, lastTime(ctx, draft, x.name)))));
    if (onSkip) this.acts.append(el('div', { class: 'gv-pain-acts' },
      el('button', { class: 'gv-btn gv-btn-ghost is-main', type: 'button', onclick: () => this.finish(onSkip) }, ico('skip-forward'), el('span', {}, 'Skip this exercise'))));
  }

  offer(x, last) {
    const pic = el('span', { class: 'gv-swap-ph', 'aria-hidden': 'true' }, ico(thumb.typeIcon(x.ex.fm && x.ex.fm.type)));
    thumb.addPicture(pic, this.o.ctx, x.ex, 'gv-swap-img', this.lazy);
    const needs = x.kit.filter(k => k !== 'bodyweight').map(k => labelFor(k).toLowerCase());
    const level = { same: 'Same level', easier: 'Easier', harder: 'Harder' }[x.level];
    const tags = [x.level === 'harder' ? ['trending-up', 'Harder'] : null, x.explosive ? ['rabbit', 'Explosive'] : null].filter(Boolean);
    const kit = needs.length ? needs.join(', ') : 'no kit';
    return el('button', { class: 'gv-swap-row', type: 'button', onclick: () => this.pick(x) },
      pic,
      el('span', { class: 'gv-swap-txt' },
        el('span', { class: 'gv-swap-name' }, x.name), ' ',
        /* "Harder" is on its label, so it is not said twice. */
        el('span', { class: 'gv-swap-meta' }, x.level === 'harder' ? kit.charAt(0).toUpperCase() + kit.slice(1) : `${level}, ${kit}`, el('br'), last ? `Last time ${last}` : 'First time'), ' ',
        tags.length ? el('span', { class: 'gv-swap-tags' }, ...tags.map(([icon, text]) => el('span', { class: 'gv-swap-tag' }, ico(icon), `${text} `))) : ''),
      ico('chevron-right'));
  }

  /* The new exercise may be in another plan today: then once or both is asked here, before
     anything changes. A plan with several different lines of it is asked by that plan's own
     session instead, when it starts. */
  pick(x) {
    const { ctx, draft, entry, left, onPick } = this.o;
    this.items = [{ exercise: x.name, sets: left, target: S.targetFor(entry, x.name, makeFor(ctx, draft)) }];
    const p = dayWith(ctx, draft, this.items, {});
    const ask = p && p.list.find(y => y.pending && !y.blocks);
    if (!ask) { this.finish(() => onPick(x)); return; }
    this.picked = x;
    this.draw();
  }

  drawPlans() {
    const x = this.picked, p = dayWith(this.o.ctx, this.o.draft, this.items, this.choices);
    this.title.textContent = x.name;
    this.bodyEl.append(...overlapUi.cards(p.plan, p.list, this.choices, () => this.draw()));
    const go = el('button', { class: 'gv-btn is-main', type: 'button', 'data-key': 'go' }, p.ready ? 'Swap it in' : 'Pick a target first');
    go.disabled = !p.ready;
    go.addEventListener('click', () => this.finish(() => this.o.onPick(x, { line: p.day.items[0], overlap: p.overlap, both: p.both })));
    this.acts.append(el('div', { class: 'gv-pain-acts' }, go,
      el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => { this.picked = null; this.choices = {}; this.draw(); } }, 'Back to the list')));
  }

  onClose() {
    if (this.lazy) this.lazy.disconnect();
    restoreFocus(this.modalEl, this.opener);
    clear(this.contentEl);
    if (this.o.onClosed) this.o.onClosed(!!this.then);
    if (this.then) this.then();
  }
}

/* "12, 10 and 8" as recap.js writes one set at a time; '' for a first time. */
function lastTime(ctx, draft, name) {
  const unit = unitOf(ctx, draft);
  const recap = exerciseRecap(workoutsIn(ctx.data.workouts, weightUnit(ctx.settings), unit), name);
  if (!recap || !recap.last) return '';
  const sets = recap.last.sets.map(r => rowSummary(r, unit)).filter(Boolean);
  if (!sets.length) return '';
  return sets.every(s => s === sets[0]) && sets.length > 1 ? `${sets.length} × ${sets[0]}` : sets.slice(0, 4).join(', ');
}

/* o: { ctx, draft, entry, because, left?, before?(), onDone(index), onSkip?, onClosed?, returnFocus? }
   `before` puts the draft right first (sets that were skipped, say) once something is picked;
   `left` is how many sets are open after it. onClosed(going): `going` when a pick or the skip
   follows, which then draws the page itself. */
function openSwap(o) {
  const { ctx, draft, entry } = o;
  new SwapSheet(ctx.app, {
    ...o, left: o.left || S.openSets(entry), list: offersFor(ctx, draft, entry, o.because),
    onPick: (x, plans) => {
      if (o.before) o.before();
      const at = S.applySwap(draft, draft.entries.indexOf(entry), {
        name: x.name, because: o.because, make: makeFor(ctx, draft), ...(plans ? { sets: plans.line.sets, target: plans.line.target } : {}),
      });
      if (at < 0) { ctx.rerender(); return; }
      if (plans && plans.overlap.length) draft.overlap = (draft.overlap || []).concat(plans.overlap);
      if (plans && plans.both.length) draft.both = (draft.both || []).concat(plans.both);
      moved(ctx, draft);
      o.onDone(at);
    },
  }).open();
}
/* A paused clock is kept by its place in the list, and the places have changed. */
function moved(ctx, draft) {
  if (draft.live) draft.live.paused = null;
  if (ctx.state.sessionCarry) ctx.state.sessionCarry.paused = null;
}

/* ---- the row ---- */

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const seeButton = (cls, onclick) => el('button', { class: `gv-btn ${cls}`, type: 'button', onclick }, ico('arrow-left-right'), el('span', {}, 'See swaps'));

/* o: { ctx, draft, ei, open(opts), undone(index), onSkip?, left?, loose? }: `open` is the page's own way into
   openSwap (the set screen holds its set still meanwhile), given { because, returnFocus }.
   Returns a node, or '' when there is nothing to say. */
function swapSlot(o) {
  const { ctx, draft, ei } = o;
  const entry = draft.entries[ei];
  if (!entry || draft.timed || draft.editing) return '';
  const because = becauseOf(ctx, draft, entry);
  /* `left`: the sets still to do, when the page knows better than swap.openSets. `loose()`: the
     set on screen when only its weight was changed, which is not a set done. */
  const looseNow = () => (o.loose ? o.loose() : null), loose = looseNow();
  const can = (o.left === undefined ? S.openSets(entry) : o.left) > 0;
  /* Tingling, numbness or weakness today: nothing is offered. Another day it is a swap too. */
  const list = can && because !== 'nerve' ? offersFor(ctx, draft, entry, because) : [];
  const see = cls => seeButton(cls, ev => o.open({ because, returnFocus: ev.currentTarget }));
  if (entry.swap) {
    const undo = () => { const at = S.undoSwap(draft, draft.entries.indexOf(entry), looseNow()); if (at < 0) { ctx.rerender(); return; } moved(ctx, draft); o.undone(at); };
    const isNew = !exerciseRecap(ctx.data.workouts, entry.exercise);
    return el('div', { class: 'gv-swap-now' },
      el('span', { class: 'gv-swap-for' }, `In for ${entry.swap.for}, today only`, isNew ? el('span', { class: 'gv-swap-new' }, ' Your first time. Start easy.') : ''),
      S.canUndo(entry, loose) ? el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button', 'aria-label': `Undo the swap for ${entry.swap.for}`, onclick: undo }, 'Undo')
        : list.length ? see('gv-btn-ghost gv-btn-small') : '');
  }
  if (!can || because === 'nerve') return '';
  const hold = P.holdIn(ctx, entry.exercise, draft);
  if (hold && P.isStop(hold.level) && !entry.sets.some(s => s !== loose && setCounts(s))) {
    const when = hold.date === draft.date ? 'today' : 'last time';
    return el('div', { class: 'gv-swap-hurt' },
      el('p', { class: 'gv-pain-rowname' }, `${capital(P.why(hold))} ${when}`),
      el('p', { class: 'gv-swap-say' }, `${list.length ? 'Swap it, or do an easier version.' : 'Do an easier version, or leave it out.'}${hold.nerve ? ` ${P.CHECKED}` : ''}`),
      list.length ? el('div', { class: 'gv-pain-acts' }, see('gv-btn-ghost'))
        : o.onSkip ? el('div', { class: 'gv-pain-acts' }, el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: o.onSkip }, ico('skip-forward'), el('span', {}, 'Skip it'))) : '');
  }
  return list.length ? el('div', { class: 'gv-swap-ask' }, see('gv-btn-ghost gv-btn-small')) : '';
}

module.exports = { swapSlot, openSwap, offersFor };
