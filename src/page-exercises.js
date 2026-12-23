'use strict';
/* Exercise library: one search, one Filters button, a list grouped by main muscle (refinement L3, Dec 2026).

   THE PAGE. Title and "+ Exercise" on row 1; the search and ONE Filters button (with a badge counting what is on) on
   row 2; a result line ("42 exercises", "3 of 42 exercises") under them, with the chosen filters named and a Clear when
   any are on. Every filter lives in the sheet (exercise-filter-sheet.js); the rules and the order are
   exercise-filter.js's. The chips that used to stand between the title and the first row are gone.

   THE ROW is 72px at least: a 56px picture slot, the name, one grey line (type · main muscle · kit), and the best figure
   the code already knew (stats.exerciseBests, in the exercise's own unit) only when there is one. The whole row is one
   button that opens the exercise page; the picture slot is a second button that opens a quick preview
   (exercise-preview-sheet.js). Edit and Delete are not on the row: Edit is on the exercise page, Delete is at the
   bottom of the edit form, behind the same confirmation as before.

   KEPT. ctx.state.exercisesUi holds the search text and the chosen filters, so they survive leaving the page and coming
   back in a session, as the old filter did. The three data warnings (duplicate names, plan lines naming an exercise
   with no note, plan headings with no weekday) are unchanged. */

const { Setting } = require('obsidian');
const { el, ico, fmtSeconds, emptyLine, clear } = require('./dom');
const { EXERCISE_TYPES } = require('./constants');
const { weightUnit, unitLabel } = require('./units');
const { exerciseBests } = require('./stats');
const { FormModal, ConfirmModal } = require('./modals');
const photo = require('./exercise-photo');
const F = require('./exercise-filter');
const thumb = require('./exercise-thumb');
const { openFilterSheet } = require('./exercise-filter-sheet');
const { openPreview } = require('./exercise-preview-sheet');
const { PATTERNS, traits, ownTraits } = require('./swap');

/* The lazy picture builder of the page now drawn; a redraw (a reload, a nav back) retires the old one. */
let liveLazy = null;

function render(ctx, root) {
  const { data } = ctx;
  const ui = ctx.state.exercisesUi || (ctx.state.exercisesUi = { q: '', filters: F.emptyFilters() });
  ui.filters = F.tidy(ui.filters);
  if (typeof ui.q !== 'string') ui.q = '';
  if (liveLazy) liveLazy.disconnect();
  const lazy = liveLazy = thumb.lazyBuilder();
  ctx.state.pageCleanup = () => { lazy.disconnect(); if (liveLazy === lazy) liveLazy = null; };

  const bar = el('div', { class: 'gv-toolbar gv-toolbar-exercises' });
  const title = el('h2', { class: 'gv-toolbar-title' }, 'Exercises');
  const addBtn = el('button', { class: 'gv-btn', type: 'button', onclick: () => openAdd(ctx) },
    ico('plus'), el('span', {}, 'Exercise'));
  const search = el('input', {
    class: 'gv-search', type: 'search', placeholder: 'Search exercises…', value: ui.q, 'aria-label': 'Search exercises',
    oninput: e => { ui.q = e.target.value; refresh(); },
  });
  const filterBtn = el('button', { class: 'gv-btn gv-btn-ghost gv-exl-filters', type: 'button', 'aria-haspopup': 'dialog' },
    ico('sliders-horizontal'), el('span', {}, 'Filters'));
  const badgeHost = el('span', { class: 'gv-exl-badge-host' });
  filterBtn.append(badgeHost);
  filterBtn.addEventListener('click', () => {
    /* A phone's button does not take focus, so the keyboard a search left up would stay up over the sheet's Apply. */
    if (typeof search.blur === 'function') search.blur();
    openFilterSheet(ctx.app, {
      filters: ui.filters, q: ui.q, exercises: () => ctx.data.exercises, returnFocus: filterBtn,
      onApply: next => { ui.filters = F.tidy(next); refresh(); root.scrollTop = 0; },
    });
  });
  bar.append(title, addBtn, el('div', { class: 'gv-exl-find' }, search, filterBtn));
  root.append(bar);

  /* Two notes sharing a basename are genuinely ambiguous and only the user
     can resolve it: plans, goals and logged rows all reference an exercise
     BY NAME, so "Bench" in a plan cannot be pointed at one of two files.
     Each note is now reachable from its own card (nav carries the path), but
     the clash still has to be said out loud rather than silently picking the
     first match — which is what it used to do. */
  if (data.duplicateExercises && data.duplicateExercises.length) {
    const paths = data.duplicateExercises;
    root.append(el('div', { class: 'gv-warn-line' },
      ico('triangle-alert'),
      el('span', {}, `${paths.length === 1 ? '1 exercise shares' : `${paths.length} exercises share`} a name with another note `
        + `(${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ', …' : ''}). `
        + 'Plans and goals reference exercises by name, so rename one to be sure which is used.')));
  }

  /* The other half of the same hazard: a plan line or goal names an exercise
     that has no note — the note was renamed or deleted in Obsidian. Nothing
     rewrites the plans (that is the user's call), but the break must not be
     silent: the plan line goes inert, the goal reads "no data", and history
     stops lining up. */
  const missing = data.missingExercises || [];
  if (missing.length) {
    const SHOW = 5;
    const where = m => [
      m.plans.length ? `${m.plans.length === 1 ? 'plan' : 'plans'} ${m.plans.slice(0, 3).join(', ')}${m.plans.length > 3 ? ', …' : ''}` : '',
      m.goals.length ? `${m.goals.length === 1 ? 'goal' : 'goals'} ${m.goals.slice(0, 3).join(', ')}${m.goals.length > 3 ? ', …' : ''}` : '',
    ].filter(Boolean).join('; ');
    const named = missing.slice(0, SHOW).map(m => `"${m.name}" (${where(m)})`).join(', ');
    root.append(el('div', { class: 'gv-warn-line' },
      ico('triangle-alert'),
      el('span', {}, `${missing.length === 1 ? '1 exercise is' : `${missing.length} exercises are`} named in a plan or goal but ${missing.length === 1 ? 'has' : 'have'} no exercise note: `
        + `${named}${missing.length > SHOW ? `, and ${missing.length - SHOW} more` : ''}. `
        + 'Renamed or deleted? Rename the note back, or edit the plan line or goal.')));
  }

  /* A plan heading with no (weekday) is read as part of the day above it —
     the parse is deliberate (plan-parse.js), so it is said out loud instead. */
  const folded = data.foldedHeadings || [];
  if (folded.length) {
    const SHOW_FOLDED = 3;
    for (const f of folded.slice(0, SHOW_FOLDED)) {
      root.append(el('div', { class: 'gv-warn-line' },
        ico('triangle-alert'),
        el('span', {}, `‘${f.heading}’ in ${f.plan} has no (weekday), so it is read as part of ${f.day}. `
          + 'Add a weekday like (tue) to make it its own day.')));
    }
    if (folded.length > SHOW_FOLDED) {
      root.append(el('div', { class: 'gv-warn-line' },
        ico('triangle-alert'),
        el('span', {}, `${folded.length - SHOW_FOLDED} more plan headings have no (weekday).`)));
    }
  }

  /* The result line: the count, and, while filters are on, which ones and a Clear. */
  const status = el('div', { class: 'gv-exl-status' });
  const countEl = el('span', { class: 'gv-exl-count', role: 'status', 'aria-live': 'polite' });
  const activeBox = el('span', { class: 'gv-exl-active' });
  status.append(countEl, activeBox);
  root.append(status);

  const listWrap = el('div', { class: 'gv-exl-list' });
  root.append(listWrap);

  const clearFilters = () => { ui.filters = F.emptyFilters(); ui.q = ''; search.value = ''; refresh(); };

  /* A row is built once per exercise and moved, not rebuilt, as the list is redrawn: typing in the search re-draws
     the list on every key. */
  const rowCache = new Map();
  const bestCache = new Map();
  const calm = (ctx.settings && ctx.settings.skin) === 'calm';
  const rowFor = ex => {
    const k = ex.file && ex.file.path ? ex.file.path : ex.name;
    let row = rowCache.get(k);
    if (!row) {
      row = exerciseRow(ctx, ex, { lazy, calm, best: () => {
        if (!bestCache.has(ex.name)) bestCache.set(ex.name, bestFigure(ctx.data.workouts, ex, weightUnit(ctx.settings)));
        return bestCache.get(ex.name);
      } });
      rowCache.set(k, row);
    } else thumb.refreshStill(row._pics);
    return row;
  };

  function refresh() {
    const model = F.listModel(ctx.data.exercises, ui.filters, ui.q);
    const n = F.activeCount(ui.filters);
    clear(countEl);
    countEl.append(document.createTextNode(F.countLine(model.shown, model.total)));
    clear(badgeHost);
    if (n) badgeHost.append(el('span', { class: 'gv-exl-badge', 'aria-hidden': 'true' }, String(n)));
    filterBtn.setAttribute('aria-label', n ? `Filters, ${n} on` : 'Filters');
    clear(activeBox);
    if (n) {
      const clearBtn = el('button', { class: 'gv-exl-clear', type: 'button', 'aria-label': 'Clear all filters' }, 'Clear');
      clearBtn.addEventListener('click', () => { ui.filters = F.emptyFilters(); refresh(); });
      activeBox.append(el('span', { class: 'gv-exl-sum' }, F.summaryText(ui.filters)), clearBtn);
    }
    status.style.display = model.total ? '' : 'none';

    clear(listWrap);
    if (!model.total) { listWrap.append(emptyLine('No exercises yet — add one.')); return; }
    if (!model.shown) {
      const reset = el('button', { class: 'gv-btn gv-btn-ghost gv-exl-reset', type: 'button' }, el('span', {}, n ? 'Clear filters' : 'Clear search'));
      reset.addEventListener('click', clearFilters);
      listWrap.append(el('div', { class: 'gv-exl-none' }, el('p', {}, 'No exercises match'), reset));
      return;
    }
    for (const g of model.groups) {
      const section = el('section', { class: 'gv-exl-group' });
      if (!model.flat) {
        section.append(el('h3', { class: 'gv-exl-ghead' }, el('span', {}, g.label), el('span', { class: 'gv-exl-gcount' }, String(g.count))));
      }
      for (const ex of g.rows) section.append(rowFor(ex));
      listWrap.append(section);
    }
  }
  refresh();
}

/* The best figure the code already knows for an exercise, in the exercise's own unit; null when there is none. A
   weight is labelled in the lifter's unit (`lift`, units.js; none is kg) - the `unit: kg` key means "tracked by
   weight", not a promise about kilograms. */
function bestFigure(workouts, ex, lift) {
  const bests = exerciseBests(workouts, ex.name);
  const unit = ex.fm.unit || 'reps';
  return unit === 'seconds' ? (bests.seconds !== null ? fmtSeconds(bests.seconds) : null)
    : unit === 'kg' ? (bests.weight !== null ? `${bests.weight}${unitLabel(lift)}` : null)
    : unit === 'km' ? (bests.distance !== null ? `${bests.distance}km` : null)
    : (bests.reps !== null ? String(bests.reps) : null);
}

/* The one grey line: "Strength · Back · Dumbbells". Calm says less: "Back · Strength", no kit. */
function metaLine(ex, calm) {
  const type = F.cap(F.typeOf(ex));
  const muscle = F.cap(F.musclesOf(ex)[0] || '');
  const kit = F.kitLabelsOf(ex).join(', ');
  return (calm ? [muscle, type] : [type, muscle, kit]).filter(Boolean).join(' · ');
}

/* A row: [picture button][open button]. The open button's own hit area is stretched over the whole row by CSS
   (.gv-exl-open::before), with the picture button stacked above it, so a tap anywhere on the row opens the exercise
   except on the picture, which opens the preview. Two siblings, never one button inside another. */
function exerciseRow(ctx, ex, opts) {
  const o = opts || {};
  const meta = metaLine(ex, !!o.calm);
  const pics = el('span', { class: 'gv-exl-pics' }, thumb.placeholder(F.typeOf(ex)));
  const slot = el('button', { class: 'gv-exl-pic', type: 'button', 'aria-label': `Preview ${ex.name}` },
    pics, el('span', { class: 'gv-exl-play', 'aria-hidden': 'true' }, ico('play')));
  const buildPicture = () => thumb.addPicture(pics, ctx, ex, 'gv-exl-img', o.lazy);
  if (o.lazy) o.lazy.watch(slot, buildPicture); else buildPicture();
  const go = () => ctx.nav('exercise', { exercise: ex.name, path: ex.file.path });
  slot.addEventListener('click', () => openPreview(ctx.app, { ctx, ex, line: meta, returnFocus: slot, onOpenExercise: go }));

  const best = o.best ? o.best() : null;
  const open = el('button', { class: 'gv-exl-open', type: 'button', 'aria-label': `Open ${ex.name}` },
    el('span', { class: 'gv-exl-main' },
      el('span', { class: 'gv-exl-name' }, ex.name),
      el('span', { class: 'gv-exl-meta' }, meta)),
    best !== null && best !== undefined
      ? el('span', { class: 'gv-exl-best' }, el('b', {}, best), el('span', {}, 'best'))
      : '');
  /* Carry the PATH as well as the name. readNotesIn walks subfolders, so
     two notes can share a basename; name alone always resolved to the
     first and left the other permanently unreachable. */
  open.addEventListener('click', go);
  const row = el('div', { class: 'gv-exl-row' }, slot, open);
  row._pics = pics;   // refreshStill needs it, for a list that keeps its rows
  return row;
}

function listOf(v) { return Array.isArray(v) ? v : v ? [v] : []; }

/* Deleting an exercise: the confirmation, then the trash. ONE copy, reached from the edit form's Delete button (it used
   to be a button on every row of the list). `onGone` runs after the user confirms, before the note goes: the edit form
   that asked closes itself. */
function confirmDelete(ctx, ex, onGone) {
  return new ConfirmModal(ctx.app, {
    title: 'Delete exercise?',
    /* THE WHOLE TRUTH, NOT JUST THE SAFE HALF (0.11.2 journey audit,
       finding L14). "Logged history keeps its rows" was true but only
       told half the story: any plan line naming this exercise keeps
       working too (plans reference exercises by name, not by note), but
       openAddItem's dropdown builds its options from ctx.data.exercises
       — so once the note is gone, that same exercise can no longer be
       ADDED to a plan from the picker, only typed in by hand. */
    message: `"${ex.name}" will be deleted, following your Obsidian "Deleted files" setting. Logged history keeps its rows, and any plan naming it keeps working — it just won't be offered again from the Add-exercise dropdown.`,
    onConfirm: async () => { if (onGone) onGone(); await ctx.io.trash(ex.file); ctx.reload(); },
  }).open();
}

/* The Images row's "Add photo" (audit 25 Nov 2026, #29): the picked picture,
   resized, saved under <Gym folder>/Attachments/<exercise>/ (the folder THIS
   device uses) and its path handed back to the form. The exercise's name is
   the folder, so a new exercise must have one first; the edit form has no
   Name field and passes the note's name. Called through `photo.` so the guard
   suite can stand in for the image decoding a WebView does. */
function photoAdder(ctx, fallbackName) {
  return async (file, values) => {
    const name = String((values && values.name !== undefined ? values.name : fallbackName) || '').trim();
    if (!name) { ctx.notice('give the exercise a name first: the photo is saved in a folder named after it.'); return null; }
    const bytes = await photo.fileToJpeg(file);
    return photo.saveExercisePhoto(ctx.app, {
      gymFolder: ctx.settings.gymFolder, exercise: name, bytes,
      onWrite: p => photo.markOwnWrite(ctx.plugin, p),
    });
  };
}

function exerciseFields(fm, name, onPhoto, lift) {
  return [
    { key: 'name', label: 'Name', kind: 'text', value: name || '', placeholder: 'e.g. Pull-ups' },
    { key: 'type', label: 'Type', kind: 'dropdown', options: EXERCISE_TYPES.map(t => [t, t]), value: (fm && fm.type) || 'strength' },
    { key: 'muscles', label: 'Muscles', kind: 'text', value: listOf(fm && fm.muscles).join(', '), placeholder: 'back, biceps', desc: 'Comma-separated' },
    { key: 'equipment', label: 'Equipment', kind: 'text', value: listOf(fm && fm.equipment).join(', '), placeholder: 'bar, dumbbells, bodyweight', desc: 'Comma-separated' },
    { key: 'unit', label: 'Tracked as', kind: 'dropdown', options: [['reps', 'reps'], ['kg', `weight (${unitLabel(lift)})`], ['seconds', 'seconds'], ['km', 'distance (km)']], value: (fm && fm.unit) || 'reps' },
    { key: 'image', label: 'Images', kind: 'images', onPhoto, value: listOf(fm && fm.image).join(', '), placeholder: 'https:// link, or Add photo',
      desc: 'Add photo takes or picks a picture. Two pictures (start, finish) show the movement.' },
    { key: 'video', label: 'Video', kind: 'text', value: (fm && fm.video) || '', placeholder: 'vault path or https URL' },
    ...swapFields(fm, name),
  ];
}

/* What a swap goes by (swap.js). Blank is no key in the note: a built-in exercise then uses
   the app's own value, which the blank choice names; any other is not offered as a swap. */
function swapFields(fm, name) {
  const own = ownTraits(fm), seed = traits(name, null);
  const blank = v => ['', v === '' || v === null ? 'Not set' : `Built in: ${v === true ? 'yes' : v === false ? 'no' : v}`];
  const yesNo = v => (v === undefined ? '' : v ? 'yes' : 'no');
  return [
    { key: 'pattern', label: 'Movement', kind: 'dropdown', desc: 'For swaps: only exercises with the same movement stand in for each other.',
      options: [blank(seed.pattern), ...PATTERNS.map(p => [p, p]), ['none', 'none (no swaps)']], value: own.pattern || '' },
    { key: 'difficulty', label: 'Difficulty', kind: 'dropdown', desc: 'For swaps: 1 is the easiest and 5 the hardest of its movement.',
      options: [blank(seed.difficulty), ...[1, 2, 3, 4, 5].map(n => [String(n), String(n)])], value: String(own.difficulty || '') },
    { key: 'explosive', label: 'Explosive', kind: 'dropdown', desc: 'For swaps: jumps, swings and fast pulls. Never offered because of pain.',
      options: [blank(seed.explosive), ['no', 'no'], ['yes', 'yes']], value: yesNo(own.explosive) },
  ];
}
/* The three as the note should hold them: a value nobody changed stays as it was written (a
   list with a second movement in it, say). */
function swapValues(v, fm) {
  const was = swapFields(fm, ''), out = {};
  for (const f of was) out[f.key] = v[f.key] === f.value ? (fm || {})[f.key] : v[f.key] || '';
  return out;
}

const parseMuscles = s => (s || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);

/* The Equipment box invites a list ("bar, dumbbells") and equipment.js reads
   one. Written back as a plain STRING when there is a single value, so an
   ordinary `equipment: bar` note is never churned into `equipment: [bar]`
   just because someone renamed the exercise; a list only when it is one.
   Case is preserved here — equipment.js lowercases its own keys, and free
   text like "Treadmill or road" is the author's wording. */
const parseEquipment = s => {
  const parts = (s || '').split(',').map(x => x.trim()).filter(Boolean);
  return parts.length > 1 ? parts : (parts[0] || '');
};

/* Comma-separated field → single string or list (two = start/finish pair).

   A comma separates entries EXCEPT inside a URL or an unclosed [[wikilink]]:
   `https://x/a.jpg?w=1,2` is one image, not two broken ones (L2-15). Inside an
   http(s) entry a comma only separates when whitespace, another URL or a
   [[link]] follows it; plain vault paths split on every comma, as before.
   Char-by-char — no lookbehind (iOS). */
function splitImageList(s) {
  const text = s || '';
  const out = [];
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ',') {
      const rest = text.slice(i + 1);
      const inLink = cur.indexOf('[[') >= 0 && cur.indexOf(']]') < 0;
      const inUrl = /^\s*https?:\/\//i.test(cur);
      if (!inLink && (!inUrl || rest === '' || /^\s/.test(rest) || /^(https?:\/\/|\[\[)/i.test(rest))) {
        out.push(cur);
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}
const parseImages = s => {
  const list = splitImageList(s).map(x => x.trim()).filter(Boolean);
  return list.length > 1 ? list : (list[0] || '');
};

function openAdd(ctx) {
  new FormModal(ctx.app, {
    title: 'New exercise',
    fields: exerciseFields(null, '', photoAdder(ctx, ''), weightUnit(ctx.settings)),
    submitLabel: 'Add',
    validate: v => (!v.name.trim() ? 'Give it a name.' : null),
    onSubmit: async v => {
      const created = await ctx.io.createExercise({
        name: v.name.trim(), type: v.type, muscles: parseMuscles(v.muscles), equipment: parseEquipment(v.equipment), unit: v.unit,
        image: parseImages(v.image), video: v.video.trim(), ...swapValues(v, null),
      });
      if (!created) ctx.notice('An exercise with that name already exists.');
      ctx.reload();
    },
  }).open();
}

/* The edit form, with Delete at its foot. A subclass rather than a FormModal option, so the shared form in modals.js is
   untouched: FormModal draws the fields and the Save button, this adds one warning-styled Setting under them. */
class ExerciseEditModal extends FormModal {
  constructor(app, opts, onDelete) { super(app, opts); this.onDelete = onDelete; }
  onOpen() {
    super.onOpen();
    new Setting(this.contentEl)
      .setName('Delete this exercise')
      .setDesc('Asks first. Logged history and plan lines keep working.')
      .addButton(b => b.setButtonText('Delete').setWarning().onClick(() => this.onDelete(this)));
  }
}

function openEdit(ctx, ex) {
  new ExerciseEditModal(ctx.app, {
    title: `Edit ${ex.name}`,
    /* No Name field: plans, goals and every logged row reference an exercise
       BY NAME, so renaming the note (the only way to rename one) detaches all
       of them — the missing-exercise warning above says so when it happens. */
    fields: exerciseFields(ex.fm, ex.name, photoAdder(ctx, ex.name), weightUnit(ctx.settings)).filter(f => f.key !== 'name'),
    onSubmit: async v => {
      ex.fm = {
        ...ex.fm, type: v.type, muscles: parseMuscles(v.muscles), equipment: parseEquipment(v.equipment), unit: v.unit,
        image: parseImages(v.image), video: v.video.trim(), ...swapValues(v, ex.fm),
      };
      await ctx.io.saveExercise(ex);
      ctx.reload();
    },
  }, form => confirmDelete(ctx, ex, () => form.close())).open();
}

module.exports = { render, editExercise: openEdit, parseImages, exerciseFields, photoAdder, exerciseRow, metaLine, bestFigure, confirmDelete };
