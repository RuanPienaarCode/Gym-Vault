'use strict';
/* ONE EXERCISE, TWO PLANS ON ONE DAY: finding it before the session starts, working out
   the one target that does for both, and reading back which plans a saved session counts
   for. Pure: no DOM, no vault, no settings. The card and the sheet are overlap-ui.js.

   IN THE NOTE: a session names one plan and one day, as it always did. When the person
   chose "Do it once", its frontmatter also names every other plan's line it counts for:

     also_done: ["Example Add-on > Core > Plank"]

   MATCHED, NEVER SPLIT. A plan's name may hold a comma, a quote or " > ", so nothing takes
   the text apart: a reader builds the text it is looking for (coverText) and compares.
   A line counts only while the note holds a saved set of that exercise, so a set removed in
   an edit takes its mark with it. A note without the key reads as it always did.

   IN THE DRAFT: draft.overlap = [{ exercise, lines: [coverText, ...] }], kept on the device
   with the sets. What is saved from it is alsoDone(draft, rows).

   AN OVERLAP (findOverlaps gives one for each exercise, in the day's own order):
     { key, name, others: [{ plan, day, dose, line }], mine: 'the dose as my plan has it',
       pending: true   the other plan's is still to do
         sets, target      "Do it once"; target is null when the targets cannot be compared
         asWritten         every plan has the very same lines, so they stay as they are
         options: [target] then, the targets to pick from, mine first; else []
         why               one sentence for the card
         held              why it is on hold after a pain check ('pain 4'), or ''
       pending: false  the other plan's was logged earlier today
         note              that workout; doneSets, how many sets it holds
         counted           it already says it counts for this plan
         line              what it has to say for that }
   A CHOICE is { once: bool, pick: index into options or null }, by overlap key. */

const { itemSets, rxLabel, isRestDay, isPaused, targetWeightOf, TARGET_WEIGHT } = require('./plan-parse');
const { sessionsOf, workoutDate } = require('./stats');
const { isOpenEnded } = require('./counter-target');
const { inKg } = require('./units');
const { weekdayKey } = require('./dates');

const text = v => String(v === null || v === undefined ? '' : v);
const squash = v => text(v).trim().toLowerCase().replace(/\s+/g, ' ');
const same = (a, b) => squash(a) === squash(b);

/* ---- which lines a note counts for ---- */
const coverText = (plan, day, exercise) => [plan, day, exercise].map(v => text(v).trim()).join(' > ');
const setsOf = (w, exercise) => ((w && w.rows) || []).filter(r => same(r.exercise, exercise)).length;
/* The note's own list. One line typed by hand with no brackets is a list of one. */
const listOf = fm => { const v = fm && fm.also_done; return (Array.isArray(v) ? v : [v]).map(text).filter(s => s.trim()); };
const says = (w, line) => listOf(w && w.fm).some(l => same(l, line));
const covers = (w, plan, day, exercise) => setsOf(w, exercise) > 0 && says(w, coverText(plan, day, exercise));
const isOwn = (w, plan, day) => same(w.fm && w.fm.plan, plan) && same(w.fm && w.fm.day, day);

/* ---- comparing targets ---- */

/* "8-12 each side @ 20kg" as { kind, low, high, rest, kg, weight }, or null when it does not
   start with a number of something. `rest` is every other word: two targets are only like
   for like when those are the same, so "10 each side" is never weighed against "12". */
const FIGURE = /^(\d+(?:\.\d+)?)(?:\s*(?:-|\u2013|to)\s*(\d+(?:\.\d+)?))?\s*(?:(km|reps?|s|secs?|seconds?|mins?|minutes?)\b)?(.*)$/;
const METRES = /^(m|met(er|re)s?)\b/;
function readTarget(target, unit) {
  const weight = targetWeightOf(target);
  const words = squash(text(target).replace(TARGET_WEIGHT, ''));
  const m = isOpenEnded(words) ? null : FIGURE.exec(words);
  if (!m) return null;
  const u = m[3] || '';
  const kind = !u && METRES.test(m[4]) ? 'metres' : /^k/.test(u) ? 'km' : /^r/.test(u) ? 'reps' : u ? 'seconds' : unit === 'km' || unit === 'seconds' ? unit : 'reps';
  const each = /^m/.test(u) ? 60 : 1;
  const low = Number(m[1]) * each;
  return {
    kind, low, high: Math.max(low, Number(m[2] || 0) * each), rest: m[4].trim().replace(kind === 'seconds' ? /^holds?$/ : /^$/, ''),
    kg: weight ? inKg(weight.value, weight.unit) : null,
    weight: weight ? text(target).match(TARGET_WEIGHT)[0] : '',
  };
}

/* One target that is no harder than any of these, or what there is to pick from.
   { target, options, count: 'reps' | 'seconds' | 'km' | 'metres' | '', weight: bool }: `count` and
   `weight` say what differed. Reps and weight are taken apart, so 8 @ 24kg and 10 @ 20kg
   make 8 @ 20kg. */
function mergeTargets(targets, unit) {
  const list = targets.map(t => text(t).trim()).filter((t, i, all) => all.findIndex(x => same(x, t)) === i);
  if (list.length < 2) return { target: list[0] || '', options: [], count: '', weight: false };
  const read = list.map(t => readTarget(t, unit));
  const a = read[0];
  if (!read.every(r => r && a && r.kind === a.kind && r.rest === a.rest && (r.kg === null) === (a.kg === null))) {
    return { target: null, options: list, count: '', weight: false };
  }
  const least = by => read.reduce((best, r, i) => (by(r, read[best]) < 0 ? i : best), 0);
  const c = least((x, y) => x.low - y.low || x.high - y.high);
  const w = least((x, y) => x.kg - y.kg);
  return {
    target: read[c].weight ? list[c].replace(TARGET_WEIGHT, () => read[w].weight) : list[c], options: [],
    count: read.some(r => r.low !== a.low || r.high !== a.high) ? a.kind : '', weight: read.some(r => r.kg !== a.kg),
  };
}

/* ---- finding them ---- */

const dose = it => rxLabel(it) || rxLabel({ sets: itemSets(it), target: it.target });
/* A day's lines for one exercise, as one block. A line with no count means the usual three,
   except in a run, which is one effort; the count is only written down when a plan wrote one. */
const countOf = (it, unit) => (unit === 'km' ? it.sets || 1 : itemSets(it));
const linesFor = (day, name) => ((day && day.items) || []).filter(it => same(it.exercise, name));
const total = (items, unit) => items.reduce((n, it) => n + countOf(it, unit), 0);

function whyText(m, sets, held, name) {
  const two = sets.length === 2;
  if (m.target === null) return `These${two ? ' two' : ''} can’t be compared, so you pick the target.${held ? ` ${name} is on hold after ${held}, so none is picked for you.` : ''}`;
  const parts = [{ seconds: 'for the shorter time', km: 'for the shorter distance', reps: 'with fewer reps', metres: 'with the lower target' }[m.count], m.weight ? 'at the lighter weight' : ''].filter(Boolean);
  const more = sets.some(n => n !== sets[0]);
  if (held && parts.length) return `${name} is on hold after ${held}, so this is the easier target.`;
  if (!more && !parts.length) return two ? 'Both plans ask for the same.' : 'The plans all ask for the same.';
  return `${[more ? `The most sets of the ${two ? 'two' : 'plans'}` : 'The same sets', ...parts].join(', ')}.`;
}

/* o: { plan, day       what is being started (either null: freestyle, so nothing)
        entries         ctx.daysOn(today): what the plans that are on ask for today
        workouts, today
        date?           the day it is logged for, when that was chosen: only today is asked about
        plans?          every plan, to leave out a session of one that has been paused since
        unitOf(name)    the exercise note's unit
        held(name)      why it is on hold after a pain check, or '' } */
function findOverlaps(o) {
  const { plan, day, today } = o;
  if (!plan || !day || isRestDay(day) || isPaused(plan) || (o.date && o.date !== today)) return [];
  const notes = sessionsOf(o.workouts).filter(w => workoutDate(w) === today);
  const others = (o.entries || []).filter(e => !same(e.plan.name, plan.name) && !isRestDay(e.day) && !isPaused(e.plan));
  const asleep = name => (o.plans || []).some(p => same(p.name, name) && isPaused(p));
  const again = notes.some(w => isOwn(w, plan.name, day.name));
  const out = [];
  for (const it of day.items || []) {
    const name = it.exercise, key = squash(name);
    if (out.some(x => x.key === key)) continue;
    const unit = o.unitOf(name), mine = linesFor(day, name);
    const base = { key, name, mine: mine.map(dose).join(' + ') };
    const line = coverText(plan.name, day.name, name);
    const did = again ? [] : notes.filter(w => setsOf(w, name) && text(w.fm.plan).trim() && !same(w.fm.plan, plan.name) && !asleep(w.fm.plan));
    if (did.length) {
      const note = did.find(w => says(w, line)) || did[0];
      out.push({ ...base, pending: false, note, doneSets: setsOf(note, name), counted: says(note, line), line, others: [{ plan: text(note.fm.plan).trim(), day: text(note.fm.day).trim(), dose: '', line: '' }] });
      continue;
    }
    const open = others.map(e => ({ e, items: linesFor(e.day, name) })).filter(({ e, items }) => items.length
      && !notes.some(w => isOwn(w, e.plan.name, e.day.name) || covers(w, e.plan.name, e.day.name, name)));
    if (!open.length) continue;
    const blocks = [mine, ...open.map(x => x.items)];
    const counts = blocks.map(b => total(b, unit));
    /* Two lines each, a lighter set first say, and the same ones: nothing to work out. */
    const written = b => b.map(x => `${countOf(x, unit)} x ${squash(x.target)}`).join(' + ');
    const asWritten = mine.length > 1 && blocks.every(b => written(b) === written(mine));
    const m = asWritten ? { target: base.mine, options: [], count: '', weight: false } : mergeTargets([].concat(...blocks).map(x => x.target), unit);
    const held = o.held(name) || '';
    out.push({
      ...base, pending: true, held, asWritten, target: m.target, options: m.options,
      sets: blocks.every(b => b.length === 1 && b[0].sets == null) ? null : Math.max(...counts),
      why: whyText(m, counts, held, name),
      others: open.map(({ e, items }) => ({ plan: e.plan.name, day: e.day.name, dose: items.map(dose).join(' + '), line: coverText(e.plan.name, e.day.name, items[0].exercise) })),
    });
  }
  return out;
}

/* ---- the choice, and the session it makes ---- */

/* Once, unless told otherwise. Targets that cannot be compared start on this plan's own;
   on hold nobody can say that is not the harder one, so none is chosen. */
const defaultChoice = x => ({ once: true, pick: x.pending && x.options.length && !x.held ? 0 : null });
const choiceOf = (x, choices) => (choices && choices[x.key]) || defaultChoice(x);
const targetOf = (x, c) => (x.target === null ? x.options[c.pick] : x.target);
const isReady = (list, choices) => list.every(x => { const c = choiceOf(x, choices); return !c.once || !x.pending || targetOf(x, c) !== undefined; });

/* The day to start: a copy, with each "once" as its one line, and what is already done left out. */
function dayFor(day, list, choices) {
  const items = [], put = new Set();
  for (const it of day.items || []) {
    const x = list.find(y => y.key === squash(it.exercise));
    const c = x && choiceOf(x, choices);
    if (!x || !c.once || x.asWritten) { items.push(it); continue; }
    if (!x.pending || put.has(x.key)) continue;
    put.add(x.key);
    items.push({ ...it, sets: x.sets, target: targetOf(x, c) || '' });
  }
  return { ...day, items };
}
const draftOverlap = (list, choices) => list.filter(x => x.pending && choiceOf(x, choices).once).map(x => ({ exercise: x.name, lines: x.others.map(y => y.line) }));
/* What today's notes still have to say: [{ note, lines }]. */
function linesToCount(list, choices) {
  const out = [];
  for (const x of list) {
    if (x.pending || x.counted || !choiceOf(x, choices).once) continue;
    const at = out.find(y => y.note === x.note);
    if (at) at.lines.push(x.line); else out.push({ note: x.note, lines: [x.line] });
  }
  return out;
}

/* ---- the draft and the note ---- */
/* draft.overlap from whatever the device holds, field by field; [] when there is none. */
function plainOverlap(raw) {
  return (Array.isArray(raw) ? raw : []).map(x => {
    const exercise = x && typeof x.exercise === 'string' ? x.exercise.trim() : '';
    const lines = (x && Array.isArray(x.lines) ? x.lines : []).filter(l => typeof l === 'string' && l.trim());
    return exercise && lines.length ? { exercise, lines } : null;
  }).filter(Boolean);
}
/* What the note says when these rows are saved. A session moved to a past day says nothing:
   the choice was about the day it was made on. */
function alsoDone(draft, rows) {
  if (!draft || draft.pickedDate) return [];
  return [].concat(...plainOverlap(draft.overlap).filter(x => setsOf({ rows }, x.exercise)).map(x => x.lines));
}
/* A note's list with these lines on the end, or null when it says them all already. */
function withLines(fm, lines) {
  const list = listOf(fm);
  for (const l of lines) if (!list.some(x => same(x, l))) list.push(l);
  return list.length > listOf(fm).length ? list : null;
}

/* ---- reading it back ---- */
/* What another plan's log did for this day: { items: [{ exercise, date, from, note }], all }.
   `all` when that is every exercise the day has. */
function coveredIn(plan, day, notes) {
  const names = [], items = [];
  if (day && !isRestDay(day)) for (const it of day.items || []) if (!names.some(n => same(n, it.exercise))) names.push(it.exercise);
  for (const exercise of names) {
    const note = notes.find(w => covers(w, plan.name, day.name, exercise));
    if (note) items.push({ exercise, date: workoutDate(note), from: text(note.fm.plan).trim(), note });
  }
  return { items, all: names.length > 0 && items.length === names.length };
}

/* The weekly quest's planned lines, [{ plan, day, exercise, sets, per, slot?, weekday? }], with the lines one
   log did together made into one: the most sets any of the plans asks for, at the fewest
   reps (`per`, null when a line is not counted in reps). `notes` are the week's sessions. `slot` tells two
   days of one name apart: one log stands in for one of them, the one on its own weekday when there is one. */
function questLines(lines, notes) {
  let left = lines.slice();
  for (const w of notes) {
    if (!listOf(w.fm).length) continue;
    const wk = weekdayKey(workoutDate(w));
    const names = left.map(l => l.exercise).filter((n, i, all) => all.findIndex(x => same(x, n)) === i);
    for (const name of names) {
      const mine = left.filter(l => !l.merged && same(l.exercise, name) && (isOwn(w, l.plan, l.day) || covers(w, l.plan, l.day, name)));
      const group = mine.filter(l => {
        const alike = mine.filter(x => same(x.plan, l.plan) && same(x.day, l.day));
        return l.slot === (alike.find(x => x.weekday === wk) || alike[0]).slot;
      });
      const blocks = new Map();
      for (const l of group) { const k = coverText(l.plan, l.day, ''); blocks.set(k, (blocks.get(k) || 0) + l.sets); }
      if (blocks.size < 2 || !setsOf(w, name)) continue;
      const pers = group.map(l => l.per);
      left = left.filter(l => !group.includes(l)).concat({ ...group[0], merged: true, sets: Math.max(...blocks.values()), per: pers.includes(null) ? null : Math.min(...pers) });
    }
  }
  return left;
}

module.exports = {
  coverText, covers, mergeTargets, findOverlaps, defaultChoice, choiceOf, isReady, dayFor, draftOverlap, linesToCount,
  plainOverlap, alsoDone, withLines, coveredIn, questLines,
};
