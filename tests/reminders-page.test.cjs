'use strict';
/* THE REMINDERS PAGE, THE PROFILE ROW AND THE NUDGE CARD, through the REAL controller (refinement 5c, Dec 2026).

   The harness (tests/live-session-harness.js) mounts the real controller over a fake DOM; the vault under the page is a
   tiny recording fake, so "nothing was written" is a fact about the recording, not a hope.

     P1  opening the page writes NOTHING and says the one sentence; it is a routed page with a back control (to Profile).
     P2  defaults: 18:00, seven weekday buttons (aria-pressed false), Add to calendar disabled with a plain reason; the
         plan-days action is hidden when no plan has fixed training weekdays.
     P3  toggling a day, changing the time, "Use my plan's days" and the nudge controls write NOTHING to the vault and
         NOTHING to data.json (no saveData / saveSettings; the settings object is deep-equal to a copy taken before), and
         the only thing stored is one per-device key.
     P4  the tap writes exactly one file at exactly <gym folder>/Gym Vault reminders.ics, asks the phone to open it, shows
         the plain line and a quiet "Saved and opened <date> <time>" (the plugin offered the file; it cannot know Calendar took it), and stores what was written.
     P5  a failed write shows a plain error, stores nothing, writes nothing else.
     P6  the controller's vault watcher does NOT reload for the .ics event after the tap (own write), and still reloads
         for an outside edit of another file (so the guard is the path, not a blanket mute).
     P7  the Profile row: "Off" until something is set; the summary after a tap; it opens the page.
     P8  the nudge switch is a switch (off by default), N is a 44px stepper clamped 1-14.
     N1  Today: with the nudge on and the last session N+ days old, ONE card sits directly above the hero; it says
         "It has been N days." and "Next is <name>.", its Start uses ctx.start with that plan and day, its cross hides it
         for today on this device.
     N2  no card: switch off, a session logged today, no session ever, only a weekly-challenge go logged, N not reached.
     N3  Calm (simple Today) still shows it; Apex too.
     N4  with no next session the card has no Start and no "Next is" line.
     N5  the card does not move the hero: the hero still follows it with its Start. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const D = require('../src/dates');
const { REMINDERS_KEY } = require('../src/reminders-store');

/* The harness has no Profile photo listing, and P5 fails a write on purpose: both are logged by the app, neither is news. */
const realError = console.error;
console.error = (...a) => { if (/listPhotos|disk full/.test(a.map(String).join(' '))) return; realError.apply(console, a); };

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PATH = 'Gym/Gym Vault reminders.ics';
const TODAY = D.todayISO();
const ago = n => D.addDays(TODAY, -n);
const ROWS = [{ exercise: 'Push-ups', set: 1, reps: '12', weight_kg: '', seconds: '', note: '', distance_km: '' }];
const WEEK_PLAN = '## Pull day (mon)\n\n- Push-ups | 3 x 8\n\n## Rest (sun)\n\nSleep.\n\n## Push day (wed)\n\n- Push-ups | 3 x 8\n\n## Leg day (thu)\n\n- Push-ups | 3 x 8\n\n## Easy run (any)\n\n- Push-ups | 1 x 10\n';
const EVERY_DAY = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => `## Day ${d} (${d})\n\n- Push-ups | 3 x 8\n`).join('\n');

/* A recording vault just big enough for the one write. */
function recordingVault(opts) {
  const o = opts || {};
  const log = [], disk = new Map(), handlers = {};
  const files = new Map();
  return {
    log, disk, handlers,
    on: (evt, fn) => { handlers[evt] = fn; return {}; },
    getAbstractFileByPath: p => files.get(p) || null,
    getFileByPath: p => files.get(p) || null,
    getFolderByPath: () => null,
    async create(p, t) {
      log.push(['create', p]);
      if (o.failCreate) throw new Error(o.failCreate);
      disk.set(p, t); files.set(p, { path: p, name: p.split('/').pop(), extension: 'ics' });
    },
    async modify(f, t) { log.push(['modify', f.path]); disk.set(f.path, t); },
    async process(f, fn) { log.push(['process', f.path]); disk.set(f.path, fn(disk.get(f.path))); },
    createFolder: async p => { log.push(['createFolder', p]); },
    adapter: { exists: async p => disk.has(p), write: async (p, t) => { log.push(['adapter-write', p]); disk.set(p, t); } },
  };
}

async function open(o) {
  const opts = o || {};
  const vault = opts.vault || recordingVault();
  const storage = opts.storage || H.makeStorage();
  const asked = [];
  const calls = { saveData: 0, saveSettings: 0, loadData: 0 };
  if (opts.preset) storage.saveLocalStorage(REMINDERS_KEY, opts.preset);
  const b = await H.boot({
    storage,
    app: Object.assign({ vault, openWithDefaultApp: opts.noOpen ? undefined : p => { asked.push(p); } }, opts.app || {}),
    plugin: { saveData: async () => { calls.saveData++; }, saveSettings: async () => { calls.saveSettings++; }, loadData: async () => { calls.loadData++; return {}; } },
    settings: Object.assign({ gymFolder: 'Gym' }, opts.settings || {}),
    planBody: opts.planBody,
    workouts: opts.workouts,
  });
  return Object.assign(b, { vault, storage, asked, calls, stored: () => (storage.raw.has(REMINDERS_KEY) ? JSON.parse(storage.raw.get(REMINDERS_KEY)) : null) });
}
const goReminders = async b => { b.ctx.nav('reminders', null, { reset: true }); await H.flush(); return H.page(b.ctx); };
const texts = (root, sel) => root.querySelectorAll(sel).map(n => n.textContent.trim());
const dayBtn = (root, d) => root.querySelectorAll('button.gv-rem-day').find(b => b.getAttribute('data-day') === d);
const addBtn = root => root.querySelector('button.gv-rem-add');
const settle = async () => { for (let i = 0; i < 5; i++) await H.flush(); };

/* ---------- P: the page ---------- */

(async () => {
  await check('P1 opening the page writes nothing and says the one sentence; it has a title and a back control to Profile', async () => {
    const b = await open();
    const pg = await goReminders(b);
    assert.strictEqual(b.ctx.state.page, 'reminders');
    assert.deepStrictEqual(b.vault.log, [], 'the vault was written to');
    assert.strictEqual(b.vault.disk.size, 0);
    assert.strictEqual(b.stored(), null, 'even the per-device store is untouched by opening');
    assert.deepStrictEqual(texts(pg, 'h2.gv-toolbar-title'), ['Reminders']);
    assert.strictEqual(texts(pg, '.gv-rem-note-text')[0], 'Obsidian cannot notify you while it is closed, so your calendar does the ringing.');
    const back = pg.querySelector('button.gv-icon-btn');
    assert.strictEqual(back.getAttribute('aria-label'), 'Back to Profile');
    H.click(back);
    assert.strictEqual(b.ctx.state.page, 'profile');
  });

  await check('P1 no control implies a push notification: no word "notification" or "push" on the page except the one sentence', async () => {
    const b = await open();
    const pg = await goReminders(b);
    const all = pg.textContent.replace('Obsidian cannot notify you while it is closed, so your calendar does the ringing.', '');
    assert.ok(!/notif|push|alert|remind me even/i.test(all), 'page text: ' + all);
    assert.strictEqual(pg.querySelectorAll('[role=switch]').length, 1, 'one switch (the nudge); Add to calendar is a button');
    assert.ok(addBtn(pg).tag === 'button');
  });

  await check('P2 defaults: 18:00, seven unpressed days, Add to calendar disabled with a reason, no plan-days action', async () => {
    const b = await open();
    const pg = await goReminders(b);
    const time = pg.querySelector('input.gv-rem-time');
    assert.strictEqual(time.getAttribute('type'), 'time');
    assert.strictEqual(time.value, '18:00');
    const days = pg.querySelectorAll('button.gv-rem-day');
    assert.strictEqual(days.length, 7);
    assert.deepStrictEqual(days.map(d => d.getAttribute('aria-label')), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    assert.deepStrictEqual(days.map(d => d.getAttribute('aria-pressed')), Array(7).fill('false'));
    assert.strictEqual(addBtn(pg).disabled, true);
    assert.strictEqual(addBtn(pg).textContent.trim(), 'Add to calendar');
    const reason = pg.querySelector('.gv-rem-reason');
    assert.strictEqual(reason.textContent, 'Choose at least one day first.');
    assert.ok(!reason.hidden);
    assert.ok(pg.querySelector('button.gv-rem-plan') === null, 'the default plan has only an (any) day: nothing to copy');
    assert.strictEqual(days.filter(d => d.querySelector('.gv-rem-day-check')).length, 7, 'every day carries a check mark node, shown only when chosen (state is not colour alone)');
  });

  await check('P2 the plan-days action is there when the plan has fixed training weekdays, and sets Mon/Wed/Thu (not the rest day, not "any")', async () => {
    const b = await open({ planBody: WEEK_PLAN });
    const pg = await goReminders(b);
    const plan = pg.querySelector('button.gv-rem-plan');
    assert.ok(plan, 'the action shows');
    assert.strictEqual(plan.textContent, "Use my plan's days");
    H.click(plan);
    assert.deepStrictEqual(pg.querySelectorAll('button.gv-rem-day').filter(d => d.getAttribute('aria-pressed') === 'true').map(d => d.getAttribute('data-day')), ['mon', 'wed', 'thu']);
    assert.strictEqual(addBtn(pg).disabled, false);
    assert.ok(pg.querySelector('.gv-rem-reason').hidden);
    assert.deepStrictEqual(b.vault.log, []);
    assert.deepStrictEqual(b.stored().days, ['mon', 'wed', 'thu']);
  });

  await check('P3 days, time and nudge controls write nothing to the vault or data.json; one per-device key only', async () => {
    const b = await open({ planBody: WEEK_PLAN });
    const before = JSON.stringify(b.plugin.settings);
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'tue'));
    H.click(dayBtn(pg, 'sat'));
    H.click(dayBtn(pg, 'tue'));
    assert.deepStrictEqual(pg.querySelectorAll('button.gv-rem-day').filter(d => d.getAttribute('aria-pressed') === 'true').map(d => d.getAttribute('data-day')), ['sat']);
    const time = pg.querySelector('input.gv-rem-time');
    time.value = '07:30';
    H.fire(time, 'change');
    assert.strictEqual(b.stored().time, '07:30');
    time.value = '';
    H.fire(time, 'change');
    assert.strictEqual(b.stored().time, '07:30', 'a cleared field does not wipe the time');
    H.click(pg.querySelector('[role=switch]'));
    H.click(pg.querySelector('button.gv-rem-step[aria-label="Nudge after more days"]'));
    H.click(pg.querySelector('button.gv-rem-plan'));
    await settle();
    assert.deepStrictEqual(b.vault.log, [], 'the vault was written to: ' + JSON.stringify(b.vault.log));
    assert.strictEqual(b.vault.disk.size, 0);
    assert.strictEqual(b.calls.saveData, 0, 'data.json was written (saveData)');
    assert.strictEqual(b.calls.saveSettings, 0, 'data.json was written (saveSettings)');
    assert.strictEqual(JSON.stringify(b.plugin.settings), before, 'the settings object changed');
    assert.deepStrictEqual([...b.storage.raw.keys()].filter(k => k !== REMINDERS_KEY), [], 'only the one per-device key is written');
    assert.ok(!('nudgeOn' in b.plugin.settings) && !('reminderTime' in b.plugin.settings));
  });

  await check('P4 the tap writes exactly one file at exactly <gym folder>/Gym Vault reminders.ics and opens it', async () => {
    const b = await open({ planBody: WEEK_PLAN });
    const pg = await goReminders(b);
    H.click(pg.querySelector('button.gv-rem-plan'));
    const t0 = new Date();
    H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', PATH]]);
    assert.deepStrictEqual(b.asked, [PATH]);
    const text = b.vault.disk.get(PATH);
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.strictEqual((text.match(/BEGIN:VEVENT/g) || []).length, 3);
    assert.ok(text.indexOf('DTSTART:') > 0 && /T180000\r\n/.test(text));
    const note = texts(pg, '.gv-rem-line')[0];
    assert.ok(note.indexOf('Wrote Gym/Gym Vault reminders.ics: Train at 18:00 on Mon, Wed, Thu, every week.') === 0, note);
    assert.ok(note.indexOf('To change the time, add it again. To stop, delete the events in Calendar.') > 0, note);
    assert.ok(/It was opened for you\. Choose Calendar to add the events/.test(note), note);
    assert.ok(!/Calendar can now add|^Added/.test(note), 'never claims the calendar took it');
    const added = texts(pg, '.gv-rem-added')[0];
    assert.match(added, /^Saved and opened \d{1,2} [A-Z][a-z]{2}( \d{4})? \d{2}:\d{2}$/);
    const st = b.stored();
    assert.deepStrictEqual(st.added.days, ['mon', 'wed', 'thu']);
    assert.strictEqual(st.added.at, '18:00');
    assert.strictEqual(st.added.how, 'opened');
    assert.ok(pg.querySelector('.gv-rem-error').hidden);
    assert.ok(t0 instanceof Date);
  });

  await check('P9 the whole flow (controls, the tap, the nudge cross) never calls saveData / saveSettings and leaves the settings object as it was', async () => {
    const b = await open({ planBody: WEEK_PLAN, workouts: [H.workout(ago(5), ROWS)] });
    const before = JSON.stringify(b.plugin.settings);
    const pg = await goReminders(b);
    H.click(pg.querySelector('button.gv-rem-plan'));
    H.click(pg.querySelector('[role=switch]'));
    H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', PATH]], 'the one write happened');
    b.ctx.nav('dashboard', null, { reset: true });
    await settle();
    const c = H.page(b.ctx).querySelector('.gv-rem-nudge');
    assert.ok(c, 'the nudge card shows on Today');
    H.click(c.querySelector('button.gv-rem-nudge-x'));
    await settle();
    assert.strictEqual(b.calls.saveData, 0, 'data.json was written (saveData)');
    assert.strictEqual(b.calls.saveSettings, 0, 'data.json was written (saveSettings)');
    assert.strictEqual(JSON.stringify(b.plugin.settings), before, 'the settings object changed');
    assert.deepStrictEqual(b.vault.log, [['create', PATH]], 'nothing but the one file was written');
  });

  await check('P4 before any tap the line says what it WILL write, and the tail', async () => {
    const b = await open();
    const pg = await goReminders(b);
    assert.strictEqual(texts(pg, '.gv-rem-line')[0], 'Writes Gym/Gym Vault reminders.ics, then opens it. Choose Calendar to add the events. To change the time, add it again. To stop, delete the events in Calendar.');
    assert.ok(pg.querySelector('.gv-rem-added').hidden);
  });

  await check('P4 the folder is the configured one, not a hard-coded Gym', async () => {
    const b = await open({ planBody: WEEK_PLAN, settings: { gymFolder: 'Health/Training' } });
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'mon'));
    H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', 'Health/Training/Gym Vault reminders.ics']]);
    assert.ok(texts(pg, '.gv-rem-line')[0].indexOf('Health/Training/Gym Vault reminders.ics') > 0);
  });

  await check('P4 with no way to open it the file is still written and the page says to open it from Files', async () => {
    const b = await open({ noOpen: true });
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'fri'));
    H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', PATH]]);
    const note = texts(pg, '.gv-rem-line')[0];
    assert.ok(/open it from Files/.test(note), note);
    assert.ok(!/Choose Calendar/.test(note));
    assert.match(texts(pg, '.gv-rem-added')[0], /^Saved /);
    assert.strictEqual(b.stored().added.how, 'saved');
  });

  await check('P4 a second tap overwrites that one file (process), never a second file; a double tap writes once', async () => {
    const b = await open();
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'mon'));
    H.click(addBtn(pg)); H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', PATH]], 'two quick taps = one write');
    H.click(dayBtn(pg, 'tue'));
    H.click(addBtn(pg));
    await settle();
    assert.deepStrictEqual(b.vault.log, [['create', PATH], ['process', PATH]]);
  });

  await check('P5 a failed write shows a plain error, stores no "added", and writes nothing else', async () => {
    const b = await open({ vault: recordingVault({ failCreate: 'disk full' }) });
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'mon'));
    H.click(addBtn(pg));
    await settle();
    const err = pg.querySelector('.gv-rem-error');
    assert.ok(!err.hidden);
    assert.strictEqual(err.textContent, 'Could not write Gym/Gym Vault reminders.ics (disk full). Nothing was changed.');
    assert.strictEqual(err.getAttribute('role'), 'alert');
    assert.ok(pg.querySelector('.gv-rem-added').hidden);
    assert.strictEqual(b.stored().added, null);
    assert.deepStrictEqual(b.vault.log, [['create', PATH]], 'one attempt only');
    assert.strictEqual(b.vault.disk.size, 0);
    assert.deepStrictEqual(b.asked, [], 'a file that was not written is not opened');
    assert.strictEqual(addBtn(pg).disabled, false, 'the button is usable again');
    /* the error clears on the next change */
    H.click(dayBtn(pg, 'tue'));
    assert.ok(err.hidden);
  });

  await check('P6 the vault watcher skips the .ics event after the tap but still reloads for an outside edit', async () => {
    const b = await open();
    let reloads = 0;
    b.ctx.reload = async () => { reloads++; };
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'mon'));
    H.click(addBtn(pg));
    await settle();
    const fire = path => { b.vault.handlers.create({ path }); H.advance(600); };
    fire(PATH);
    b.vault.handlers.modify({ path: PATH }); H.advance(600);
    assert.strictEqual(reloads, 0, 'the plugin reloaded its data for its own .ics write');
    b.vault.handlers.modify({ path: 'Gym/Exercises/Elsewhere.md' }); H.advance(600);
    assert.strictEqual(reloads, 1, 'an outside edit of another note must still reload');
  });

  await check('P7 the Profile row: Off, then the summary, and it opens the page', async () => {
    const { remindersRow } = require('../src/page-reminders');
    const b = await open({ planBody: WEEK_PLAN });
    let row = remindersRow(b.ctx);
    assert.strictEqual(texts(row, '.gv-optrow-name')[0], 'Reminders');
    assert.strictEqual(texts(row, '.gv-rem-link-sum')[0], 'Off');
    assert.strictEqual(row.querySelectorAll('.gv-rem-link-ico').length, 1);
    assert.ok(row.getAttribute('aria-label').indexOf('Reminders') === 0);
    H.click(row);
    assert.strictEqual(b.ctx.state.page, 'reminders');
    const pg = H.page(b.ctx);
    H.click(pg.querySelector('button.gv-rem-plan'));
    H.click(addBtn(pg));
    await settle();
    row = remindersRow(b.ctx);
    assert.strictEqual(texts(row, '.gv-rem-link-sum')[0], 'Mon, Wed, Thu at 18:00 · calendar file');
  });

  await check('P7 changing the days after the tap does not change what the row says was written', async () => {
    const { remindersRow } = require('../src/page-reminders');
    const b = await open();
    const pg = await goReminders(b);
    H.click(dayBtn(pg, 'mon')); H.click(addBtn(pg)); await settle();
    H.click(dayBtn(pg, 'tue'));
    assert.strictEqual(texts(remindersRow(b.ctx), '.gv-rem-link-sum')[0], 'Mon at 18:00 · calendar file');
  });

  await check('P8 the nudge switch is a switch, off by default; N is a stepper clamped 1-14', async () => {
    const b = await open();
    const pg = await goReminders(b);
    const sw = pg.querySelector('[role=switch]');
    assert.strictEqual(sw.getAttribute('aria-checked'), 'false');
    assert.ok(texts(pg, '.gv-optrow-desc').some(t => t === 'Shown when you open Gym Vault. It does not ring.'));
    H.click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
    assert.strictEqual(b.stored().nudgeOn, true);
    H.click(sw);
    assert.strictEqual(b.stored().nudgeOn, false);
    const val = () => pg.querySelector('.gv-rem-stepval').textContent;
    const more = pg.querySelector('button.gv-rem-step[aria-label="Nudge after more days"]');
    const less = pg.querySelector('button.gv-rem-step[aria-label="Nudge after fewer days"]');
    assert.strictEqual(val(), '3');
    for (let i = 0; i < 20; i++) if (!more.disabled) H.click(more);
    assert.strictEqual(val(), '14');
    assert.strictEqual(more.disabled, true);
    for (let i = 0; i < 20; i++) if (!less.disabled) H.click(less);
    assert.strictEqual(val(), '1');
    assert.strictEqual(less.disabled, true);
    assert.strictEqual(b.stored().nudgeAfter, 1);
    assert.strictEqual(texts(pg, '.gv-rem-stepunit')[0], 'days');
  });

  /* ---------- N: the card on Today ---------- */

  const onToday = async (o) => {
    const b = await open(Object.assign({ preset: { nudgeOn: true, nudgeAfter: 3 }, planBody: EVERY_DAY, workouts: [H.workout(ago(5), ROWS)] }, o || {}));
    return Object.assign(b, { pg: H.page(b.ctx) });
  };
  const card = pg => pg.querySelector('.gv-rem-nudge');

  await check('N1 the card sits directly above the hero and says what it should', async () => {
    const b = await onToday();
    const c = card(b.pg);
    assert.ok(c, 'no card');
    assert.strictEqual(b.pg.querySelectorAll('.gv-rem-nudge').length, 1);
    assert.strictEqual(texts(c, '.gv-rem-nudge-line')[0], 'It has been 5 days.');
    const todayName = b.ctx.daysOn(D.weekdayKey(TODAY))[0].day.name;
    assert.strictEqual(texts(c, '.gv-rem-nudge-next')[0], `Next is ${todayName}.`);
    assert.strictEqual(c.nextSibling.className.indexOf('gv-hero') >= 0, true, 'the hero follows the card');
    const start = c.querySelector('button.gv-rem-nudge-start');
    const x = c.querySelector('button.gv-rem-nudge-x');
    assert.ok(start && x);
    assert.strictEqual(x.getAttribute('aria-label'), 'Hide this for today');
    assert.strictEqual(c.getAttribute('aria-label'), 'Nudge');
    assert.deepStrictEqual(b.vault.log, [], 'showing the card writes nothing');
  });

  await check('N1 Start goes through ctx.start with the next session; the cross hides the card for today on this device', async () => {
    const b = await onToday();
    const started = [];
    b.ctx.start = (plan, day) => started.push([plan && plan.name, day && day.name]);
    const c = card(b.pg);
    H.click(c.querySelector('button.gv-rem-nudge-start'));
    const todayName = b.ctx.daysOn(D.weekdayKey(TODAY))[0].day.name;
    assert.deepStrictEqual(started, [['Synthetic Plan', todayName]]);
    H.click(c.querySelector('button.gv-rem-nudge-x'));
    await settle();
    assert.ok(card(H.page(b.ctx)) === null, 'hidden after the cross');
    assert.strictEqual(b.stored().nudgeHiddenOn, TODAY);
    assert.strictEqual(b.stored().nudgeOn, true, 'the switch stays on');
    assert.strictEqual(b.calls.saveData + b.calls.saveSettings, 0);
    assert.deepStrictEqual(b.vault.log, []);
  });

  await check('N1 a card hidden on an earlier day is back today', async () => {
    const b = await onToday({ preset: { nudgeOn: true, nudgeAfter: 3, nudgeHiddenOn: ago(1) } });
    assert.ok(card(b.pg));
  });

  await check('N1 on a rest day the next session is the next training day', async () => {
    const tomorrow = D.addDays(TODAY, 1);
    const key = D.weekdayKey(tomorrow);
    const plan = `## Only day (${key})\n\n- Push-ups | 3 x 8\n`;
    const b = await onToday({ planBody: plan });
    assert.strictEqual(texts(card(b.pg), '.gv-rem-nudge-next')[0], 'Next is Only day.');
  });

  await check('N2 no card: switch off / session logged today / no session ever / only a challenge go / N not reached', async () => {
    assert.ok(card((await onToday({ preset: { nudgeOn: false, nudgeAfter: 3 } })).pg) === null, 'switch off (the default)');
    assert.ok(card((await onToday({ preset: null })).pg) === null, 'nothing stored at all');
    assert.ok(card((await onToday({ workouts: [H.workout(ago(5), ROWS), H.workout(TODAY, ROWS)] })).pg) === null, 'a session logged today');
    assert.ok(card((await onToday({ workouts: [] })).pg) === null, 'no session ever logged');
    const go = H.workout(ago(9), ROWS); go.fm = { date: ago(1), day: 'Weekly challenge', plan: '' };
    const only = await onToday({ workouts: [go] });
    assert.ok(card(only.pg) === null, 'a challenge go is not a session');
    const withGo = await onToday({ workouts: [H.workout(ago(5), ROWS), go] });
    assert.ok(card(withGo.pg), 'a challenge go yesterday does not reset the count');
    assert.strictEqual(texts(card(withGo.pg), '.gv-rem-nudge-line')[0], 'It has been 5 days.');
    assert.ok(card((await onToday({ workouts: [H.workout(ago(2), ROWS)] })).pg) === null, 'N not reached (2 of 3)');
    assert.ok(card((await onToday({ workouts: [H.workout(ago(3), ROWS)] })).pg), 'N reached exactly (3 of 3)');
    assert.ok(card((await onToday({ preset: { nudgeOn: true, nudgeAfter: 1 }, workouts: [H.workout(ago(1), ROWS)] })).pg), 'N = 1');
  });

  await check('N3 Calm (the simple Today) and Apex both show it', async () => {
    for (const skin of ['calm', 'apex', 'lockin', 'floor', 'editorial']) {
      const b = await onToday({ settings: { skin } });
      assert.ok(card(b.pg), `${skin}: no card`);
      assert.ok(texts(card(b.pg), '.gv-rem-nudge-line')[0] === 'It has been 5 days.');
    }
  });

  await check('N4 with no next session: no Start and no "Next is" line, the cross stays', async () => {
    const b = await onToday({ planBody: '## Rest (sun)\n\nSleep.\n' });
    const c = card(b.pg);
    assert.ok(c);
    assert.strictEqual(texts(c, '.gv-rem-nudge-line')[0], 'It has been 5 days.');
    assert.ok(c.querySelector('.gv-rem-nudge-next') === null);
    assert.ok(c.querySelector('button.gv-rem-nudge-start') === null);
    assert.ok(c.querySelector('button.gv-rem-nudge-x'));
  });

  await check('N2 a session in progress hides the card (its Start would ask to discard the open one)', async () => {
    const b = await onToday();
    assert.ok(card(b.pg), 'the card shows with no draft');
    b.ctx.state.logDraft = { date: TODAY, plan: 'Synthetic Plan', day: 'Day A', exercises: [] };
    b.ctx.rerender();
    await settle();
    assert.ok(card(H.page(b.ctx)) === null, 'a draft is open: no card');
  });

  await check('N5 the hero and its Start still follow the card, in the same order', async () => {
    const b = await onToday();
    const kids = b.pg.querySelector('.gv-today').children.map(n => n.className.split(' ').filter(c => /^gv-(slot-level|rem-nudge|hero|week-head|week)$/.test(c))[0]).filter(Boolean);
    assert.deepStrictEqual(kids.slice(0, 3), ['gv-slot-level', 'gv-rem-nudge', 'gv-hero']);
    const none = await onToday({ preset: { nudgeOn: false } });
    const k2 = none.pg.querySelector('.gv-today').children.map(n => n.className.split(' ')[0]);
    assert.ok(k2.indexOf('gv-rem-nudge') < 0);
    assert.ok(none.pg.querySelector('.gv-hero').querySelector('.gv-btn-go'), 'the hero Start is there with no card');
    assert.ok(b.pg.querySelector('.gv-hero').querySelector('.gv-btn-go'), 'and with it');
  });

  let bad = 0;
  for (const [name, err] of results) {
    if (err) { bad++; console.log('  FAIL ' + name + '\n       ' + String(err && err.stack || err).split('\n').slice(0, 4).join('\n       ')); }
    else console.log('  ok   ' + name);
  }
  if (bad) { console.log(`reminders-page: ${bad} of ${results.length} FAILED`); process.exit(1); }
  console.log(`reminders-page OK (${results.length} checks)`);
  process.exit(0);
})();
