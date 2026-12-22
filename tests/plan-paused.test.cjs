'use strict';
/* PAUSE A PLAN THAT RUNS ALONGSIDE THE ACTIVE ONE (0.13.1).

   The complaint: Today shows two plans when only the active one is wanted, and
   the plan alongside it cannot be switched off. A plan with `parallel: true` runs alongside the active
   plan; one with `fallback: true` fills any weekday the active plan leaves
   empty. Both were ALWAYS on. In the invented week below the active
   plan has no Sunday, so Sunday's hero was Demo Extras — the unwanted second plan.

   `paused: true` in the plan note's frontmatter switches one off.

   CONTRACT (written before the code)
     isPaused(plan)                       plan-parse.js, pure
         true  only for a parallel or fallback plan whose fm.paused is true
         false for no key, `paused: false`, null, and an ORDINARY plan (a stray
               key there must not un-badge the plan Today runs)
     parallelPlansOf(plans, {includePaused})  controller.js, pure
     fallbackPlansOf(plans, {includePaused})  paused skipped unless asked;
                                              order and membership otherwise
                                              exactly the old filters
     runPlanOf(plans, isRunExercise)      chosen from EVERY parallel plan, so a
                                          paused running plan still owns the
                                          Running page's ladder
     io.setPaused(planRec, paused)        data.js, async -> true | false(gone)
         paused: writes `paused: true`; resume: REMOVES the key. Only the
         frontmatter line changes; every other key, key order and the body are
         the file's own. Stamped in _ownWrites. No-op when already so.
     planRole(p) for a paused plan is ''  (ordering), badgeWord(p) is 'paused'
     plan detail: a parallel / fallback plan has a role=switch row; ordinary
         and active plans do not.

   Everything drives the REAL modules. */
const assert = require('node:assert');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const { makeDocument, fire, flat, byTag, hasClass, obsidianStub: domStub, sheetOf } = require('./plans-dom-stub');
const fake = require('./gym-fake-vault');

global.document = makeDocument();
/* ONE obsidian stub for the whole file: data.js tests `instanceof TFile`, so the
   page modules and the fake vault must share the same class. */
const stub = { ...domStub, ...fake.obsidianStub };
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? stub : origLoad(req, ...rest));
const planParse = require('../src/plan-parse');
const controller = require('../src/controller');
const plansPage = require('../src/page-plans');
const exportMod = require('../src/export');
Module._load = origLoad;

const { isPaused } = planParse;
const { parallelPlansOf, fallbackPlansOf, runPlanOf, resolveDaysOn } = controller;
const { planRole, orderPlans, badgeWord } = plansPage;
const { makeIo } = fake.loadSrc('data.js');
const { parseFrontmatter } = fake.loadSrc('markdown.js');

const { check, run } = fake.makeRunner();

/* ---- fixtures (an invented example week) -------------------- */
const plan = (name, fm, days) => ({
  name, file: { path: `Gym/Plans/${name}.md` }, fm: { ...fm },
  model: { intro: [], days: (days || []).map(d => ({ name: d.name, weekday: d.weekday, notes: [], items: d.items || [], parts: [] })) },
});
const MAIN = plan('Demo Circuit', { active: true }, [{ name: 'Circuit', weekday: 'tue' }, { name: 'Circuit', weekday: 'fri' }]);
const EXTRAS = plan('Demo Extras', { parallel: true, active: false }, [{ name: 'Extras', weekday: 'sun' }, { name: 'Extras', weekday: 'fri' }]);
const TRAIL = plan('Trail Base', { parallel: true }, [{ name: 'Long Run', weekday: 'sat', items: [{ exercise: 'Trail Run', sets: 1, target: '10 km' }] }]);
TRAIL.fm.ladder = [5, 7, 10]; TRAIL.fm.start_date = '2026-09-01';
const REST = plan('Rest & Recovery', { parallel: true, fallback: true }, [{ name: 'Rest', weekday: 'any' }]);
const withPaused = (p, on = true) => { const c = plan(p.name, p.fm, []); c.model = p.model; if (on) c.fm.paused = true; return c; };
const names = list => list.map(p => p.name);

/* ---- isPaused ------------------------------------------------------------ */
check('isPaused: a parallel plan with paused: true', () => assert.strictEqual(isPaused(withPaused(EXTRAS)), true));
check('isPaused: a fallback plan, and the string "true" a YAML parser can hand back', () => {
  const r = plan('R', { fallback: true, paused: 'true' }, []);
  assert.strictEqual(isPaused(r), true);
});
check('isPaused: no key -> not paused (every existing note behaves as before)', () => {
  for (const p of [MAIN, EXTRAS, TRAIL, REST]) assert.strictEqual(isPaused(p), false, p.name);
});
check('isPaused: paused: false, and an empty value, are not paused', () => {
  assert.strictEqual(isPaused(plan('x', { parallel: true, paused: false })), false);
  assert.strictEqual(isPaused(plan('x', { parallel: true, paused: '' })), false);
});
check('isPaused: null / no fm do not throw', () => {
  assert.strictEqual(isPaused(null), false);
  assert.strictEqual(isPaused({}), false);
});
check('isPaused: a stray paused: true on an ORDINARY plan means nothing', () => {
  assert.strictEqual(isPaused(plan('Strength', { paused: true, active: true })), false);
});

/* ---- parallelPlansOf / fallbackPlansOf ---------------------------------- */
const ALL = [MAIN, EXTRAS, TRAIL, REST];
check('parallelPlansOf: nothing paused -> exactly the old filter, same order', () => {
  const old = ALL.filter(p => String(p.fm.parallel) === 'true' && String(p.fm.fallback) !== 'true');
  assert.deepStrictEqual(names(parallelPlansOf(ALL)), names(old));
  assert.deepStrictEqual(names(parallelPlansOf(ALL)), ['Demo Extras', 'Trail Base']);
});
check('fallbackPlansOf: nothing paused -> exactly the old filter', () => {
  assert.deepStrictEqual(names(fallbackPlansOf(ALL)), ['Rest & Recovery']);
});
check('parallelPlansOf: a paused parallel plan is excluded, the rest keep their order', () => {
  assert.deepStrictEqual(names(parallelPlansOf([MAIN, withPaused(EXTRAS), TRAIL, REST])), ['Trail Base']);
});
check('parallelPlansOf: includePaused brings it back', () => {
  assert.deepStrictEqual(names(parallelPlansOf([MAIN, withPaused(EXTRAS), TRAIL, REST], { includePaused: true })), ['Demo Extras', 'Trail Base']);
});
check('fallbackPlansOf: a paused fallback plan is excluded; includePaused brings it back', () => {
  const plans = [MAIN, EXTRAS, withPaused(REST)];
  assert.deepStrictEqual(names(fallbackPlansOf(plans)), []);
  assert.deepStrictEqual(names(fallbackPlansOf(plans, { includePaused: true })), ['Rest & Recovery']);
});
check('a paused fallback+parallel plan is not mistaken for a parallel one', () => {
  assert.deepStrictEqual(names(parallelPlansOf([withPaused(REST)], { includePaused: true })), []);
});

/* ---- resolveDaysOn: what Today is built from ---------------------------- */
check("a day the active plan leaves empty: Demo Circuit has no Sunday; Demo Extras paused -> it is NOT today's hero", () => {
  const live = resolveDaysOn('sun', MAIN, parallelPlansOf([MAIN, EXTRAS, TRAIL, REST]), fallbackPlansOf([MAIN, EXTRAS, TRAIL, REST]));
  assert.deepStrictEqual(live.map(x => x.plan.name), ['Demo Extras'], 'unpaused: the plan alongside takes the day');
  const plans = [MAIN, withPaused(EXTRAS), TRAIL, REST];
  const got = resolveDaysOn('sun', MAIN, parallelPlansOf(plans), fallbackPlansOf(plans));
  assert.deepStrictEqual(got.map(x => x.plan.name), ['Rest & Recovery'], 'paused: nothing alongside, the live fallback fills the day');
});
check('a paused parallel plan adds no day on a day the active plan also trains', () => {
  const plans = [MAIN, withPaused(EXTRAS)];
  const got = resolveDaysOn('fri', MAIN, parallelPlansOf(plans), fallbackPlansOf(plans));
  assert.deepStrictEqual(got.map(x => x.plan.name), ['Demo Circuit']);
});
check('a paused FALLBACK plan fills no day (its `any` day included)', () => {
  const plans = [MAIN, EXTRAS, TRAIL, withPaused(REST)];
  for (const wd of ['mon', 'wed', 'thu', 'sat']) {
    const got = resolveDaysOn(wd, MAIN, parallelPlansOf(plans), fallbackPlansOf(plans));
    assert.ok(!got.some(x => x.plan.name === 'Rest & Recovery'), `${wd} must not be filled by a paused fallback plan`);
  }
  assert.deepStrictEqual(resolveDaysOn('mon', MAIN, parallelPlansOf(plans), fallbackPlansOf(plans)), []);
});
check('every alongside plan paused: Today is the active plan alone, on every weekday', () => {
  const plans = [MAIN, withPaused(EXTRAS), withPaused(TRAIL), withPaused(REST)];
  for (const wd of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    const got = resolveDaysOn(wd, MAIN, parallelPlansOf(plans), fallbackPlansOf(plans));
    assert.ok(got.every(x => x.plan === MAIN), `${wd}: ${got.map(x => x.plan.name)}`);
  }
});

/* ---- runPlanOf: the Running page must survive pausing its plan ---------- */
const isRun = n => /run/i.test(n || '');
check('runPlanOf: nothing paused -> the plan with a run exercise', () => {
  assert.strictEqual(runPlanOf([MAIN, EXTRAS, TRAIL, REST], isRun), TRAIL);
});
check('runPlanOf: the running plan PAUSED is still the running plan, ladder intact', () => {
  const t = withPaused(TRAIL);
  const got = runPlanOf([MAIN, EXTRAS, t, REST], isRun);
  assert.strictEqual(got, t, 'pausing Trail Base must not blank the Running page');
  assert.deepStrictEqual(got.fm.ladder, [5, 7, 10]);
  assert.strictEqual(got.fm.start_date, '2026-09-01');
  assert.ok(!parallelPlansOf([MAIN, EXTRAS, t, REST]).includes(t), '...while Today no longer merges it');
});
check('runPlanOf: a live non-running parallel plan does not displace a paused running plan', () => {
  const t = withPaused(TRAIL);
  assert.strictEqual(runPlanOf([EXTRAS, t], isRun), t);
});
/* Audit 25 Nov 2026 #35: a plan with no run in it is never the running plan
   (it used to fall back to the first parallel plan). */
check('runPlanOf: no run exercise anywhere -> null; none -> null', () => {
  assert.strictEqual(runPlanOf([MAIN, EXTRAS], () => false), null);
  assert.strictEqual(runPlanOf([MAIN], isRun), null);
  assert.strictEqual(runPlanOf([], isRun), null);
});

/* ---- the wiring in mountApp (a closure: pinned in source, as the other
        controller guards do; the runtime harness drives the real thing) ---- */
check('controller wiring: ctx.parallelPlans / fallbackPlans / runPlan read the helpers; runPlan is NOT filtered', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controller.js'), 'utf8');
  assert.match(src, /ctx\.parallelPlans = \(\) => \(ctx\.data \? parallelPlansOf\(ctx\.data\.plans\) : \[\]\)/);
  assert.match(src, /ctx\.fallbackPlans = \(\) => \(ctx\.data \? fallbackPlansOf\(ctx\.data\.plans\) : \[\]\)/);
  assert.match(src, /ctx\.runPlan = \(\) => \(ctx\.data \? runPlanOf\(ctx\.data\.plans, isRunExercise\) : null\)/);
  assert.match(src, /ctx\.daysOn = weekday => resolveDaysOn\(weekday, ctx\.activePlan\(\), ctx\.parallelPlans\(\), ctx\.fallbackPlans\(\)\)/);
  assert.ok(!/ctx\.runPlan[^;]*ctx\.parallelPlans\(\)/.test(src.replace(/\n/g, ' ')), 'runPlan must not read the filtered list');
});

/* ---- io.setPaused: the write ------------------------------------------- */
const RUN_NOTE = [
  '---',
  'parallel: true',
  'active: false',
  'ladder:',
  '  - 5',
  '  - 7',
  'start_date: 2026-09-01',
  'trail_note: keep this line exactly',
  '---',
  '',
  'Intro prose with a [[Wikilink]] and *emphasis*.',
  '',
  '## Long Run (sat)',
  '',
  'Walk the climbs.',
  '',
  '- Trail Run | 1 x 10 km',
  '',
].join('\n');
const PATH = 'Gym/Plans/Trail Base.md';
async function rig(text = RUN_NOTE) {
  const v = fake.makeVault([[PATH, text]]);
  const pl = fake.makePlugin(v);
  const io = makeIo(pl);
  const data = await io.loadAll();
  return { v, pl, io, data, rec: data.plans.find(p => p.name === 'Trail Base') };
}
const fmLines = t => t.split('\n');

check('setPaused(true): the note gains ONE frontmatter line and nothing else changes', async () => {
  const { v, io, rec } = await rig();
  assert.strictEqual(await io.setPaused(rec, true), true);
  const after = v._disk.get(PATH);
  assert.strictEqual(after.replace('paused: true\n', ''), RUN_NOTE, 'removing the one line must give back the original bytes');
  assert.strictEqual(fmLines(after).length, fmLines(RUN_NOTE).length + 1);
  assert.strictEqual(String(parseFrontmatter(after).fm.paused), 'true');
});
check('setPaused(true): other keys, their order, the block list, the comment-ish line and the body are untouched', async () => {
  const { v, io, rec } = await rig();
  await io.setPaused(rec, true);
  const after = v._disk.get(PATH);
  assert.ok(after.includes('ladder:\n  - 5\n  - 7\n'), 'the block list stays a block list');
  assert.ok(after.includes('trail_note: keep this line exactly'));
  assert.ok(after.endsWith(RUN_NOTE.slice(RUN_NOTE.indexOf('Intro prose'))), 'the body is the file\'s own, byte for byte');
});
check('setPaused(false): the key is REMOVED, restoring a never-paused note byte for byte', async () => {
  const { v, io, rec } = await rig();
  await io.setPaused(rec, true);
  assert.strictEqual(await io.setPaused(rec, false), true);
  assert.strictEqual(v._disk.get(PATH), RUN_NOTE);
  assert.ok(!/paused/.test(v._disk.get(PATH)), 'no `paused: false` is left behind');
});
check('setPaused(false) on a note that says paused: false removes that line too', async () => {
  const { v, io, rec } = await rig(RUN_NOTE.replace('active: false\n', 'active: false\npaused: false\n'));
  await io.setPaused(rec, false);
  assert.ok(!/paused/.test(v._disk.get(PATH)));
});
check('setPaused is idempotent: pausing a paused note, or resuming a never-paused one, changes no byte', async () => {
  const { v, io, rec } = await rig();
  await io.setPaused(rec, false);                       // never paused, resuming
  assert.strictEqual(v._disk.get(PATH), RUN_NOTE);
  await io.setPaused(rec, true);
  const once = v._disk.get(PATH);
  await io.setPaused(rec, true);                        // already paused
  assert.strictEqual(v._disk.get(PATH), once, 'a second pause must not add a second key or move anything');
  assert.strictEqual(once.split('paused').length, 2);
});
check('setPaused on a hand-written note with NO blank line after the frontmatter: the seam\'s own join adds that one blank line (as Make active does), and the body is otherwise byte-identical', async () => {
  const tight = RUN_NOTE.replace('---\n\nIntro', '---\nIntro');
  const { v, io, rec } = await rig(tight);
  await io.setPaused(rec, true);
  assert.strictEqual(v._disk.get(PATH).replace('paused: true\n', ''), RUN_NOTE);
});
check('setFavourite(true): the note gains ONE frontmatter line and the record says so', async () => {
  const { v, io, rec } = await rig();
  assert.strictEqual(await io.setFavourite(rec, true), true);
  assert.strictEqual(v._disk.get(PATH).replace('favourite: true\n', ''), RUN_NOTE);
  assert.strictEqual(planParse.isFavourite(rec), true);
});
check('setFavourite(false): the key is REMOVED, restoring the note byte for byte', async () => {
  const { v, io, rec } = await rig();
  await io.setFavourite(rec, true);
  assert.strictEqual(await io.setFavourite(rec, false), true);
  assert.strictEqual(v._disk.get(PATH), RUN_NOTE);
  assert.strictEqual(planParse.isFavourite(rec), false);
});
check('favourite and paused are separate keys', async () => {
  const { v, io, rec } = await rig();
  await io.setFavourite(rec, true);
  await io.setPaused(rec, true);
  await io.setFavourite(rec, false);
  assert.strictEqual(v._disk.get(PATH).replace('paused: true\n', ''), RUN_NOTE);
});
check('setPaused registers the path in _ownWrites so the watcher does not bounce it', async () => {
  const { pl, io, rec } = await rig();
  assert.ok(!pl._ownWrites || !pl._ownWrites.has(PATH));
  await io.setPaused(rec, true);
  assert.ok(pl._ownWrites && pl._ownWrites.has(PATH), 'write not stamped');
  assert.ok(Date.now() - pl._ownWrites.get(PATH) < 1500);
});
check('setPaused updates the record, so the next savePlan is not mistaken for an outside edit', async () => {
  const { io, rec, v } = await rig();
  await io.setPaused(rec, true);
  assert.strictEqual(String(rec.fm.paused), 'true');
  assert.strictEqual(isPaused(rec), true);
  rec.model.intro = ['Edited after pausing.'];
  assert.strictEqual(await io.savePlan(rec), true, 'savePlan refused: it saw the pause write as an outside edit');
  assert.ok(/paused: true/.test(v._disk.get(PATH)), 'a later plan save keeps the pause');
  await io.setPaused(rec, false);
  assert.strictEqual(isPaused(rec), false);
  assert.ok(!('paused' in rec.fm));
});
check('setPaused patches the note\'s CURRENT text: an outside edit made since the load survives', async () => {
  const { v, io, rec } = await rig();
  v.externalWrite(PATH, RUN_NOTE.replace('trail_note: keep this line exactly', 'trail_note: edited on the phone'));
  await io.setPaused(rec, true);
  assert.ok(v._disk.get(PATH).includes('trail_note: edited on the phone'));
});
check('setPaused on a note deleted outside the app: false, and it does not resurrect it', async () => {
  const { v, io, rec } = await rig();
  v.externalTrash(PATH);
  assert.strictEqual(await io.setPaused(rec, true), false);
  assert.strictEqual(v.getFileByPath(PATH), null);
});

/* ---- the plan detail page ---------------------------------------------- */
const click = n => fire(n, 'click', { target: { closest: () => null } });
const flush = () => new Promise(r => setImmediate(r));
function detail(plans, open, io) {
  const calls = { reload: 0, setPaused: [] };
  const ctx = {
    data: { plans, exercises: [] }, app: {}, state: { params: { plan: open.name } },
    io: io || { setPaused: async (p, on) => { calls.setPaused.push([p.name, on]); return true; }, setActivePlan: async () => {}, savePlan: async () => true },
    nav: () => {}, rerender: () => {}, reload: () => { calls.reload++; }, notice: () => {}, openFile: () => {}, startGuided: () => {},
    activePlan: () => MAIN,
    mainPlans: () => plans.filter(p => String(p.fm.parallel) !== 'true' && String(p.fm.fallback) !== 'true'),
    backTo: f => f, back: () => {},
  };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  return { root, ctx, calls };
}
/* L4: the Active switch lives in the "How this plan runs" sheet, opened from the row under the plan's title. */
const switchOf = root => flat(sheetOf(root).contentEl).find(n => n.attrs && n.attrs.role === 'switch');

check('detail: a parallel plan shows ONE switch, ON, named for what it does', () => {
  const { root } = detail([MAIN, EXTRAS], EXTRAS);
  const sw = switchOf(root);
  assert.ok(sw, 'no switch on a parallel plan');
  assert.strictEqual(sw.attrs['aria-checked'], 'true');
  assert.strictEqual(sw.attrs['aria-label'], 'Show on Today');
  assert.ok(/Active/.test(sw.textContent) && /Its days are added to Today/.test(sw.textContent), sw.textContent);
  assert.strictEqual(flat(sheetOf(root).contentEl).filter(n => n.attrs && n.attrs.role === 'switch').length, 1);
});
check('detail: the old static line is gone', () => {
  const { root } = detail([MAIN, EXTRAS], EXTRAS);
  assert.ok(!flat(root).some(n => n.tag === 'span' && n.textContent === 'Runs alongside the active plan'));
});
check('detail: a paused plan shows the switch OFF and says Inactive', () => {
  const g = withPaused(EXTRAS);
  const { root } = detail([MAIN, g], g);
  const sw = switchOf(root);
  assert.strictEqual(sw.attrs['aria-checked'], 'false');
  assert.ok(/Inactive/.test(sw.textContent) && /Not on Today/.test(sw.textContent), sw.textContent);
});
check('detail: a fallback plan gets the same switch, with its own wording', () => {
  const { root } = detail([MAIN, REST], REST);
  assert.ok(/Fills the days your main plan leaves empty/.test(switchOf(root).textContent));
  const r = withPaused(REST);
  assert.ok(/Not on Today/.test(switchOf(detail([MAIN, r], r).root).textContent));
});
check('detail: the ACTIVE plan and an ORDINARY plan get the Active switch (on / off), and no Make active button', () => {
  const other = plan('Pull Day', {}, []);
  const a = detail([MAIN, other], MAIN);
  assert.strictEqual(switchOf(a.root).attrs['aria-checked'], 'true');
  assert.strictEqual(switchOf(a.root).attrs['aria-label'], 'Active plan');
  const o = detail([MAIN, other], other);
  assert.strictEqual(switchOf(o.root).attrs['aria-checked'], 'false');
  assert.ok(/instead of Demo Circuit/.test(switchOf(o.root).textContent), switchOf(o.root).textContent);
  assert.ok(!byTag(o.root, 'button').some(b => b.textContent.includes('Make active')));
});
check('detail: tapping the ON switch pauses (setPaused(plan, true)) and reloads', async () => {
  const { root, calls } = detail([MAIN, EXTRAS], EXTRAS);
  click(switchOf(root));
  await flush();
  assert.deepStrictEqual(calls.setPaused, [['Demo Extras', true]]);
  assert.strictEqual(calls.reload, 1);
});
check('detail: tapping the OFF switch resumes (setPaused(plan, false))', async () => {
  const g = withPaused(EXTRAS);
  const { root, calls } = detail([MAIN, g], g);
  click(switchOf(root));
  await flush();
  assert.deepStrictEqual(calls.setPaused, [['Demo Extras', false]]);
});
check('detail, end to end through the REAL io: the tap writes exactly the frontmatter change', async () => {
  const { v, io, data, rec } = await rig();
  const { root, ctx } = detail(data.plans, rec, io);
  click(switchOf(root));
  await flush(); await flush();
  assert.strictEqual(v._disk.get(PATH).replace('paused: true\n', ''), RUN_NOTE);
  assert.strictEqual(isPaused(rec), true);
});

/* ---- the plans list ----------------------------------------------------- */
check('list: a paused plan has role "" and the badge word "inactive"; live ones are unchanged', () => {
  const g = withPaused(EXTRAS), r = withPaused(REST);
  assert.strictEqual(planRole(g, MAIN), '');
  assert.strictEqual(planRole(r, MAIN), '');
  assert.strictEqual(badgeWord(g, MAIN), 'inactive');
  assert.strictEqual(badgeWord(r, MAIN), 'inactive');
  assert.strictEqual(planRole(EXTRAS, MAIN), 'alongside');
  assert.strictEqual(badgeWord(EXTRAS, MAIN), 'add-on');
  assert.strictEqual(badgeWord(REST, MAIN), 'backup');
  assert.strictEqual(badgeWord(MAIN, MAIN), 'active');
  assert.strictEqual(badgeWord(plan('Pull', {}), MAIN), '');
});
check('list: a paused plan sorts with the ordinary plans, in its original place', () => {
  const pull = plan('Pull Day', {}), push = plan('Push Day', {});
  const g = withPaused(EXTRAS);
  assert.deepStrictEqual(names(orderPlans([pull, g, MAIN, TRAIL, push, REST], MAIN)),
    ['Demo Circuit', 'Trail Base', 'Rest & Recovery', 'Pull Day', 'Demo Extras', 'Push Day']);
});
/* L4: the card's role is a tag (Main / Add-on / Backup) and a paused plan reads "Paused" quietly beside it; the aria-label
   says both. badgeWord (the function above) is unchanged. */
check('list: a paused card carries its role tag, reads "Paused", and says so in its aria-label', () => {
  const g = withPaused(EXTRAS);
  const ctx = detail([MAIN, g, TRAIL], MAIN).ctx;
  ctx.state.params = {};
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  const cards = flat(root).filter(n => hasClass(n, 'gv-plan-card'));
  const card = cards.find(c => /Demo Extras/.test(c.attrs['aria-label']));
  assert.strictEqual(card.attrs['aria-label'], 'Open Demo Extras, add-on, paused');
  assert.deepStrictEqual(flat(card).filter(n => hasClass(n, 'gv-badge')).map(n => n.textContent), ['Add-on']);
  assert.deepStrictEqual(flat(card).filter(n => hasClass(n, 'gv-plan-paused')).map(n => n.textContent), ['Paused']);
  const live = cards.find(c => /Trail Base/.test(c.attrs['aria-label']));
  assert.strictEqual(live.attrs['aria-label'], 'Open Trail Base, add-on');
});

/* ---- the export --------------------------------------------------------- */
check('export: a paused plan says so in the markdown heading and the JSON; a live one is unchanged', () => {
  const day = [{ weekday: 'sun', name: 'Extras', items: [{ exercise: 'Pull-ups', sets: 5, target: 'submax' }] }];
  const mk = (name, fm) => ({ name, fm, model: { intro: [], days: day } });
  const data = {
    profile: { fm: {}, body: '' }, body: [], exercises: [], goals: [], workouts: [],
    plans: [mk('Live One', { parallel: true }), mk('Paused One', { parallel: true, paused: true }), mk('Main', { active: true })],
  };
  const md = exportMod.buildSummary(data, { today: '2026-10-11', days: 0 });
  assert.ok(md.includes('### Live One (runs alongside)'), 'a live plan keeps its tag');
  assert.ok(md.includes('### Paused One (runs alongside, paused)'), 'a paused plan says so');
  assert.ok(md.includes('### Main (active)'));
  const js = JSON.parse(exportMod.buildJson(data, { today: '2026-10-11', days: 0 }));
  assert.strictEqual(js.plans[1].paused, true);
  assert.ok(!('paused' in js.plans[0]) && !('paused' in js.plans[2]), 'the JSON of an unpaused plan has no new key');
});

run('plan paused');
