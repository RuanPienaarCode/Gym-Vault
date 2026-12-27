'use strict';
/* WHAT THE PERSON SEES OF A SETTINGS FILE THAT IS BROKEN FOR GOOD. The repair
   itself is repair-settings.test.cjs; this drives the real controller and reads
   the page: the waiting card, the line on Today, the question, and how it
   ended. All data is invented. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
process.exitCode = 1;   // a promise that never settles is a failure too

const NO_GYM = { present: false, rootExists: false, exercises: [], plans: [], workouts: [] };
const SKINS = ['apex', 'floor', 'editorial', 'calm', 'lockin'];
const boot = (plugin, more) => H.boot(Object.assign({ plugin: Object.assign({ settingsLate: true, settingsBroken: true, manifest: { id: 'gym-app', dir: '.obsidian/plugins/gym-app' }, repairFolder: () => ({ folder: 'Gym', found: false, sure: true }), repairSettings: async () => ({ end: 'done', copy: 'data.broken-2026-12-27-101500.json' }) }, plugin) }, more));
const text = b => H.page(b.ctx).textContent;
const lines = b => H.page(b.ctx).querySelectorAll('.gv-repair-line');
const press = b => { const n = H.byText(H.page(b.ctx), 'Repair settings') || lines(b)[0]; assert.ok(n, `no button: ${text(b).slice(0, 120)}`); H.click(n); assert.strictEqual(H.modals.length, 1, 'one question'); return H.modals[0].opts; };

(async () => {
  await check('1 no gym here: the waiting card says so in one sentence, with one button', async () => {
    const b = await boot({}, { data: NO_GYM });
    assert.ok(/Your settings file is damaged and cannot be read\./.test(text(b)), text(b).slice(0, 160));
    assert.deepStrictEqual(H.page(b.ctx).querySelectorAll('button').map(x => x.textContent.trim()), ['Repair settings']);
  });

  await check('2 the file is only late: the same card has no button and does not say damaged', async () => {
    const b = await boot({ settingsBroken: false }, { data: NO_GYM });
    assert.ok(/Waiting for your settings/.test(text(b)) && !/damaged/.test(text(b)), text(b).slice(0, 160));
    assert.strictEqual(H.page(b.ctx).querySelectorAll('button').length, 0);
  });

  await check('3 the gym opens: one line on Today in every style, and none once it is over', async () => {
    for (const skin of SKINS) {
      const b = await boot({}, { settings: { skin } });
      assert.strictEqual(lines(b).length, 1, skin);
      assert.strictEqual(lines(b)[0].textContent, 'Your settings file is damaged. Repair', skin);
      b.plugin.settingsBroken = false; b.ctx.rerender();
      assert.strictEqual(lines(b).length, 0, `${skin}: still there`);
      H.killProcess();
    }
  });

  await check('4 the question says what is kept, what starts fresh and that the notes are safe; nothing runs before the yes', async () => {
    let runs = 0;
    const b = await boot({ repairSettings: async () => { runs++; return { end: 'done', copy: 'x.json' }; } });
    const q = press(b), said = q.message.join('\n');
    assert.strictEqual(q.title, 'Repair your settings?');
    assert.ok(/Your gym notes are not touched\./.test(said) && /Kept: a copy of the damaged file/.test(said) && /Starts fresh: every other setting/.test(said) && /other devices/.test(said), said);
    assert.ok(!/gym folder/.test(said), 'the gym is here, so its folder is no question');
    assert.strictEqual(runs, 0);
    await q.onConfirm();
    assert.strictEqual(runs, 1);
  });

  await check('5 no gym at the folder: the question names the folder that was found, or the one that will be used', async () => {
    const found = press(await boot({ repairFolder: () => ({ folder: 'Training', found: true, sure: true }) }, { data: NO_GYM })).message;
    assert.strictEqual(found[found.length - 1], 'Your gym was found in "Training", so that stays your gym folder.');
    H.modals.length = 0; H.killProcess();
    const none = press(await boot({ repairFolder: () => ({ folder: 'Gym', found: false, sure: false }) }, { data: NO_GYM })).message;
    assert.strictEqual(none[none.length - 1], 'The gym folder will be "Gym". If your gym is in another folder, choose it in settings afterwards.');
    for (const [sure, more] of [[true, ''], [false, ' If that is wrong, choose it in settings afterwards.']]) {
      H.modals.length = 0; H.killProcess();
      const own = press(await boot({ deviceFolder: 'Susan', repairFolder: () => ({ folder: 'Training', found: sure, sure }) })).message;
      assert.strictEqual(own[own.length - 1], `This device keeps its own gym folder, "Susan". For your other devices it will be "Training".${more}`);
    }
  });

  await check('6 every way it can end is told in plain words, and only a repair says repaired', async () => {
    const copy = 'data.broken-2026-12-27-101500.json';
    const ends = { done: /work again.*kept as \.obsidian\/plugins\/gym-app\/data\.broken-/, read: /can be read, so nothing was replaced/, changed: /just changed, so nothing was replaced/, uncopied: /could not be copied, so nothing was changed/, unsaved: /do not seem to be saved.*kept as \.obsidian\/plugins\/gym-app\/data\.broken-/ };
    for (const [end, says] of Object.entries(ends)) {
      H.modals.length = 0; H.notices.length = 0; H.killProcess();
      await press(await boot({ repairSettings: async () => ({ end, copy }) })).onConfirm();
      assert.strictEqual(H.notices.length, 1, end);
      assert.ok(says.test(H.notices[0]) && !/undefined/.test(H.notices[0]), `${end}: ${H.notices[0]}`);
      assert.strictEqual(/work again/.test(H.notices[0]), end === 'done', end);
    }
  });

  await check('7 the file gives an error: said, not thrown', async () => {
    const real = console.error; console.error = () => {};
    try { await press(await boot({ repairSettings: async () => { throw new Error('EIO'); } })).onConfirm(); } finally { console.error = real; }
    assert.ok(/did not answer, so nothing was changed/.test(H.notices[0]), H.notices[0]);
  });

  const failed = results.filter(r => r[1]);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n       ${String(e.message).split('\n')[0]}` : ''}`);
  if (failed.length) { console.error(`${failed.length} of ${results.length} failed`); process.exit(1); }
  process.exitCode = 0;
  console.log(`repair settings, what the person sees OK (${results.length} checks)`);
})();
