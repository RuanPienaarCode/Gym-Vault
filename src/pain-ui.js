'use strict';
/* THE PAIN CHECK ON SCREEN: the one small question where an exercise ends (askSlot), the
   same for a whole session (finishBlock), and the bottom sheet they open: tap the body,
   then a score. What an answer means and every word about it is pain.js; where it is saved
   is the caller's `save`. Nothing here starts, stops or blocks a session. */

const { Modal } = require('obsidian');
const { el, ico, clear, focusOpener, restoreFocus } = require('./dom');
const { wearApp } = require('./modals');
const { sameName } = require('./stats');
const P = require('./pain');
const B = require('./pain-body');

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const button = (cls, label, onclick, attrs) => el('button', { class: cls, type: 'button', onclick, ...attrs }, ...[].concat(label));
const ghost = (label, onclick, attrs) => button('gv-btn gv-btn-ghost', label, onclick, attrs);
const levelIcon = level => (level === 'ok' ? 'circle-check' : level === 'hold' ? 'equal' : 'octagon-x');

/* ---- the figure ---- */

/* Drawn plain first: a filled ring marks the chosen area. Where the engine can mask and
   blend, styles.css hides the fill and lights the body itself instead. */
function figure(body, back, spot, offset) {
  const pic = B.pictures(body, back);
  const imgs = () => [el('img', { class: 'is-dark', alt: '', src: pic.dark }), el('img', { class: 'is-light', alt: '', src: pic.light })];
  const lit = [];
  for (const s of B.spots(body, back).filter(a => B.isChosen(spot, a))) {
    const x = s.x * B.W, y = s.y * B.H;
    const left = x - s.rx, top = y - s.ry;
    const box = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${2 * s.rx}px;height:${2 * s.ry}px`;
    /* A round window on a second copy of the body, set back by the window's own place. */
    lit.push(
      el('span', { class: 'gv-fig-hit', style: box },
        el('span', { class: 'gv-fig-tint', style: `left:${(-left).toFixed(1)}px;top:${(-top).toFixed(1)}px;-webkit-mask-image:url(${pic.dark});mask-image:url(${pic.dark})` }, ...imgs())),
      el('span', { class: 'gv-fig-ring', style: box }));
  }
  return el('span', { class: 'gv-fig', 'aria-hidden': 'true', ...(offset ? { style: `left:${offset[0]}px;top:${offset[1]}px` } : {}) }, ...imgs(), ...lit);
}

/* ---- the sheet ---- */

class PainSheet extends Modal {
  /* o: { body, names, read(name), save(record), area?(name), setsLeft?, kicker(), clock?,
          onSkip?, onCarryOn?, swapFor?(name), onClosed?, returnFocus? }
     swapFor gives what "See swaps" does for an exercise, or null when it has none to offer.
     One name opens on the body; several ask "Which one hurt?" first. An answer is saved
     once, as the sheet closes, however it closes; closing with none given saves nothing. */
  constructor(app, o) {
    super(app);
    this.o = o;
    this.timer = null;
  }

  onOpen() {
    this.opener = focusOpener(this.o.returnFocus);
    for (const c of ['gv-modal', 'gv-sheet', 'gv-sheet-preview', 'gv-sheet-pain']) this.modalEl.addClass(c);
    wearApp(this.modalEl);
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    const c = this.contentEl;
    clear(c);
    this.kicker = el('span', {}, this.o.kicker());
    this.title = el('h2', { class: 'gv-sheet-name' });
    this.bodyEl = el('div', { class: 'gv-sheet-body' });
    /* In the page before it says anything, so the advice is read out when it changes. */
    this.adviceEl = el('div', { role: 'status' });
    this.acts = el('div', {});
    c.append(
      el('div', { class: 'gv-sheet-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'gv-sheet-head' },
        button('gv-icon-btn gv-sheet-x', ico('x'), () => this.close(), { 'aria-label': 'Close' }),
        el('div', { class: 'gv-sheet-title' },
          el('span', { class: `gv-sheet-kicker${this.o.clock ? ' gv-pain-clock' : ''}` }, this.o.clock ? ico('timer') : '', this.kicker),
          this.title)),
      this.bodyEl,
      el('div', { class: 'gv-sheet-foot gv-pain-foot' }, this.adviceEl, this.acts));
    if (this.o.clock) this.timer = window.setInterval(() => { this.kicker.textContent = this.o.kicker(); }, 1000);
    if (this.o.names.length === 1) this.start(this.o.names[0]); else this.show(0);
  }

  /* Open one exercise: its answer if it has one, else the body. A "no pain" reopens on the
     body, because changing it means there is pain somewhere. */
  start(name) {
    const was = this.o.read(name);
    this.loaded = P.isRecorded(was) && !(was.score === 0 && P.levelOf(was) === 'ok') ? was : null;
    this.p = this.loaded ? { ...was } : { exercise: name, score: null, area: (this.o.area && this.o.area(name)) || '', sharp: false, nerve: false };
    this.back = B.isBackArea(this.p.area);
    this.show(this.loaded ? 2 : 1);
  }

  show(step) {
    this.step = step;
    const title = step === 0 ? 'Which one hurt?' : this.p.exercise;
    this.title.textContent = title;
    this.modalEl.setAttribute('aria-label', step === 0 ? title : `Pain check, ${title}`);
    this.draw();
    this.bodyEl.scrollTop = 0;
  }

  /* Redraw the step in place. The control that was used (`used`, its data-key) keeps the
     focus and stays in view: the advice takes room from a short screen as it appears. */
  draw(used) {
    const top = this.bodyEl.scrollTop;
    const a = document.activeElement;
    const key = a && a.getAttribute && this.contentEl.contains(a) ? a.getAttribute('data-key') : null;
    clear(this.bodyEl); clear(this.adviceEl); clear(this.acts);
    if (this.step === 0) this.drawWhich(); else if (this.step === 1) this.drawBody(); else this.drawScore();
    this.bodyEl.scrollTop = top;
    const pressed = used && this.bodyEl.querySelector(`[data-key="${used}"]`);
    if (pressed) pressed.scrollIntoView({ block: 'nearest' });
    if (!a || a === document.body || a.isConnected !== false) return;
    const same = key && this.bodyEl.querySelector(`[data-key="${key}"]`);
    const next = same || this.bodyEl.querySelector('button');
    if (next) next.focus({ preventScroll: true });
  }

  drawActs(...buttons) { this.acts.append(el('div', { class: 'gv-pain-acts' }, ...buttons)); }

  drawWhich() {
    this.bodyEl.append(el('div', { class: 'gv-pain-list' }, ...this.o.names.map(name =>
      button('gv-pain-which', [el('span', {}, name), ico('chevron-right')], () => this.start(name)))));
    this.drawActs(ghost('Not now', () => this.close(), { class: 'gv-btn gv-btn-ghost is-main' }));
  }

  drawBody() {
    const { back } = this;
    const spot = P.parseArea(this.p.area);
    const list = B.spots(this.o.body, back);
    const choose = s => { const next = B.pick(P.parseArea(this.p.area), s); this.p.area = P.areaText(next); this.draw(); };
    const turn = (to, label) => button(`gv-segmented-btn${back === to ? ' on' : ''}`, label, () => { this.back = to; this.draw(); }, { 'aria-pressed': String(back === to), 'data-key': label });
    const stage = el('div', { class: 'gv-pain-body' }, figure(this.o.body, back, spot),
      ...list.map(s => button(`gv-pain-pt${B.isChosen(spot, s) ? ' on' : ''}`, [], ev => { if (!ev.detail) choose(s); }, {
        'aria-label': capital(P.areaText(s)), 'aria-pressed': String(B.isChosen(spot, s)), 'data-key': P.areaText(s),
        style: `left:${Math.round(s.x * B.W - 22)}px;top:${Math.round(s.y * B.H - 22)}px`,
      })));
    /* A finger lands near an area, not on it, and the 44px buttons overlap: a pointer's tap
       goes to the nearest one. A keyboard's press (detail 0) is the button it is on. */
    stage.addEventListener('click', ev => {
      if (!ev.detail) return;
      const box = stage.getBoundingClientRect();
      choose(B.nearest(list, ev.clientX - box.left, ev.clientY - box.top));
    });
    const yours = side => el('span', { class: 'gv-pain-lr' }, 'Your', el('br'), side);
    this.bodyEl.append(
      el('div', { class: 'gv-pain-top' }, el('p', { class: 'gv-pain-lab' }, 'Tap where it hurts'),
        el('div', { class: 'gv-segmented', role: 'group', 'aria-label': 'Side of the body' }, turn(false, 'Front'), turn(true, 'Back'))),
      el('div', { class: 'gv-pain-stage' }, yours(back ? 'left' : 'right'), stage, yours(back ? 'right' : 'left')));
    this.drawActs(this.p.area
      ? button('gv-btn is-main', `${capital(this.p.area)}: how much?`, () => this.show(2))
      : ghost('Not sure where', () => this.show(2), { class: 'gv-btn gv-btn-ghost is-main' }));
  }

  drawScore() {
    const { p } = this;
    const spot = P.parseArea(p.area);
    const back = B.isBackArea(p.area) || (this.back && !!spot);
    const at = spot && B.spots(this.o.body, back).find(s => B.isChosen(spot, s));
    const tick = () => el('span', { class: 'gv-fchip-tick', 'aria-hidden': 'true' }, ico('check'));
    const score = (n, label, cls) => button(`gv-chip gv-fchip gv-pain-n${cls || ''}${p.score === n ? ' on' : ''}`, el('span', {}, label), () => { p.score = n; this.draw(`n${n}`); }, { 'aria-pressed': String(p.score === n), 'data-key': `n${n}` });
    const flag = (k, label) => button(`gv-chip gv-fchip gv-pain-flag${p[k] ? ' on' : ''}`, [p[k] ? tick() : el('span', { class: 'gv-pain-box', 'aria-hidden': 'true' }), el('span', {}, label)], () => { p[k] = !p[k]; this.draw(k); }, { 'aria-pressed': String(p[k]), 'data-key': k });
    this.bodyEl.append(
      el('div', { class: 'gv-pain-spot' },
        at ? el('span', { class: 'gv-pain-crop', 'aria-hidden': 'true' }, figure(this.o.body, back, spot, [Math.round(42 - at.x * B.W), Math.round(42 - at.y * B.H)])) : '',
        el('span', { class: 'gv-pain-spotname' }, el('b', {}, p.area ? capital(p.area) : 'No spot chosen'), el('span', {}, 'How much pain?')),
        button('gv-btn gv-btn-ghost gv-btn-small gv-pain-b', p.area ? 'Change' : 'Show where', () => { this.back = back; this.show(1); }, { 'data-key': 'where' })),
      el('div', { class: 'gv-sheet-sec' },
        el('div', { class: 'gv-pain-grid', role: 'group', 'aria-label': 'Pain from 0 to 10' },
          score(0, '0, no pain', ' gv-pain-zero'), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => score(n, String(n)))),
        el('p', { class: 'gv-pain-ends' }, el('span', {}, '1 barely there'), el('span', {}, '10 the worst'))),
      el('div', { class: 'gv-sheet-sec' }, el('p', { class: 'gv-pain-lab' }, 'Any of these?'),
        el('div', { class: 'gv-pain-flags' }, flag('sharp', capital(P.SHARP)), flag('nerve', capital(P.NERVE)))));

    const swap = this.o.swapFor && this.o.swapFor(p.exercise);
    const say = P.advice(p, !!this.o.setsLeft, !!swap);
    const done = then => () => { this.then = then; this.close(); };
    if (say.level) {
      this.adviceEl.append(el('div', { class: `gv-advice${P.isStop(say.level) ? ' is-stop' : ''}` },
        ico(levelIcon(say.level)), el('b', {}, say.title), el('span', { class: 'gv-advice-t' }, say.text)));
      if (say.level !== 'ok') this.acts.append(el('p', { class: 'gv-pain-guide' }, P.GUIDE));
    }
    /* A stop with sets left: another exercise can take its place (swap-ui.js). */
    if (say.swap) {
      this.drawActs(button('gv-btn is-main', [ico('arrow-left-right'), el('span', {}, 'See swaps')], done(swap)),
        ...(say.skip ? [ghost(say.skip, done(this.o.onSkip)), ghost('Carry on anyway', done(this.o.onCarryOn))] : [ghost('Leave it out', done())]));
      return;
    }
    if (say.skip) this.drawActs(button('gv-btn is-main', [ico('skip-forward'), el('span', {}, say.skip)], done(this.o.onSkip)), ghost('Carry on anyway', done(this.o.onCarryOn)));
    else this.drawActs(say.level ? button('gv-btn is-main', 'Done', done()) : ghost('Not now', done(), { class: 'gv-btn gv-btn-ghost is-main' }));
  }

  onClose() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    const { p, loaded } = this;
    if (P.isRecorded(p)) { if (JSON.stringify(p) !== JSON.stringify(loaded)) this.o.save(p); }
    /* An answer that was open here and is now empty was taken back: not recorded. */
    else if (loaded) this.o.save({ exercise: loaded.exercise });
    restoreFocus(this.modalEl, this.opener);
    clear(this.contentEl);
    if (this.o.onClosed) this.o.onClosed();
    if (this.then) this.then();
  }
}

/* ---- the question on a page ---- */

/* One exercise's question, its answer, or, on hold, the two choices. Repaints itself.
   o: { ctx, draft, name, cls, save(record), kicker(), clock?, setsLeft?, prefix?, onSkip?,
        onCarryOn?, swapFor?, onOpen?, onClosed?, onChange? } */
function askSlot(o) {
  const slot = el('div', { class: o.cls });
  const paint = () => { clear(slot); slot.append(...rowFor(o, open, answer)); };
  /* A caller that redraws its page after an answer does it in onChange; else only this does. */
  const answer = rec => { o.save(rec); (o.onChange || paint)(); };
  const open = returnFocus => {
    if (o.onOpen) o.onOpen();
    openSheet({ ...o, names: [o.name], save: answer, returnFocus, onClosed: () => {
      if (o.onClosed) o.onClosed();
      if (slot.isConnected !== false && returnFocus && returnFocus.isConnected === false) { const b = slot.querySelector('button'); if (b) b.focus(); }
    } });
  };
  paint();
  return slot;
}

/* An exercise's hold from the saved sessions. An old session being edited has none: a hold
   is about today. */
const holdBefore = (ctx, draft, name) => (draft && draft.editing ? null : P.holdFor(ctx.data.workouts, name, { exercises: ctx.data.exercises || [] }));

function openSheet(o) {
  const sheet = new PainSheet(o.ctx.app, {
    ...o,
    body: o.ctx.settings.exerciseBody,
    read: name => P.answerFor(o.draft && o.draft.pain, name),
    area: name => { const h = holdBefore(o.ctx, o.draft, name); return h ? h.area : o.area || ''; },
  });
  sheet.open();
  return sheet;
}

function rowFor(o, open, answer) {
  const { ctx, draft, name } = o;
  const rec = P.answerFor(draft.pain, name);
  const hold = holdBefore(ctx, draft, name);
  if (P.isRecorded(rec)) {
    const level = P.levelOf(rec);
    return [el('div', { class: 'gv-pain-row' },
      el('div', { class: 'gv-pain-rowtext' },
        el('div', { class: 'gv-pain-rowname' }, `${name}: ${P.said(rec)}`),
        el('div', { class: 'gv-pain-rowsub' }, ico(levelIcon(level)), el('span', {}, hold && level === 'ok' ? (P.holdIn(ctx, name, draft) ? 'Runs stay on hold: another one hurt today.' : 'Off hold. Your normal target is back.') : P.shortLine(rec)))),
      button('gv-btn gv-btn-ghost gv-btn-small gv-pain-b', 'Change', ev => open(ev.currentTarget), { 'aria-label': `Change the pain note for ${name}` }))];
  }
  if (hold) {
    return [el('div', { class: 'gv-pain-hold' },
      el('p', { class: 'gv-pain-rowname' }, hold.area ? `${name}: your ${hold.area}?` : `${name}: still sore?`),
      el('p', { class: 'gv-pain-rowsub' }, P.lastLine(hold)),
      el('div', { class: 'gv-pain-acts' },
        ghost('No pain today', () => answer({ exercise: name, score: 0 })),
        ghost('Still sore', ev => open(ev.currentTarget))))];
  }
  return [o.prefix ? el('span', {}, o.prefix) : '', askButton('Felt pain?', ev => open(ev.currentTarget), `Felt pain in ${name}?`)];
}
const askButton = (label, onclick, aria) => button('gv-btn gv-btn-ghost gv-btn-small gv-pain-ask', [ico('bandage'), el('span', {}, label)], onclick, aria ? { 'aria-label': aria } : {});

/* The end of a session: what was answered, what is on hold and was done, and one button
   for the rest. o: { ctx, draft, did(name), save(record), onChange() } */
function finishBlock(o) {
  const { ctx, draft } = o;
  const names = [];
  for (const e of draft.entries) if (!names.some(n => sameName(n, e.exercise))) names.push(e.exercise);
  const answered = name => P.isRecorded(P.answerFor(draft.pain, name));
  const shown = names.filter(n => answered(n) || (o.did(n) && holdBefore(ctx, draft, n)));
  const rest = names.filter(n => !shown.includes(n));
  const kicker = () => 'Session done';
  if (!names.length) return '';
  return el('div', { class: 'gv-pain-fin' },
    ...shown.map(name => askSlot({ ...o, name, cls: 'gv-pain-one', kicker })),
    rest.length ? askButton(names.some(answered) ? 'Pain anywhere else?' : 'Felt pain today?', ev => openSheet({
      ...o, names: rest, kicker, returnFocus: ev.currentTarget, save: rec => { o.save(rec); o.onChange(); },
    })) : '');
}

/* ---- before it starts ---- */

const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
/* What is on hold in this session after a pain check, and why: said before it starts,
   because a circuit's clock never stops to ask. null when nothing is. Advice only: the
   exercises stay in the session. */
function holdsBox(ctx, day, mode) {
  const seen = new Set();
  const held = [];
  for (const it of (day && day.items) || []) {
    const key = it.exercise.trim().toLowerCase();
    const hold = seen.has(key) ? null : P.holdIn(ctx, it.exercise);
    seen.add(key);
    if (hold) held.push({ name: it.exercise, hold });
  }
  if (!held.length) return null;
  return el('section', { class: 'gv-holds' },
    el('h3', {}, `${COUNT[held.length] || held.length} to go easy on`),
    el('ul', {}, ...held.map(({ name, hold }) => el('li', { class: P.isStop(hold.level) ? 'is-stop' : '' },
      ico(P.isStop(hold.level) ? 'octagon-x' : 'equal'), el('span', {}, el('b', {}, name), P.setupLine(hold))))),
    mode === 'timed' ? el('p', {}, 'The clock won’t stop to ask. Pause or end when you like. If something hurts, you can say so at the end.') : '');
}

module.exports = { PainSheet, askSlot, finishBlock, openSheet, holdsBox };
