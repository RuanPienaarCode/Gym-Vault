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
const boot = (plugin, more) => H.boot(Object.assign({ plugin: Object.assign({ settingsLate: true, settingsBroken: true, manifest: { id: 'gym-app', dir: '.obsidian/plugins/gym-app' }, repairFolder: () => ({ folder: 'Gym', found: false, sure: true, own: null }), repairSettings: async () => ({ end: 'done', copy: 'data.old-2026-12-27-101500.json' }) }, plugin) }, more));
const text = b => H.page(b.ctx).textContent;
const lines = b => H.page(b.ctx).querySelectorAll('.gv-repair-line');
const press = b => { const n = H.byText(H.page(b.ctx), 'Repair settings') || lines(b)[0]; assert.ok(n, `no button: ${text(b).slice(0, 120)}`); H.click(n); assert.strictEqual(H.modals.length, 1, 'one question'); return H.modals[0].opts; };

(async () => {
  await check('1 no gym here: the card says so, what the button does, and has that one button', async () => {
    const b = await boot({}, { data: NO_GYM });
    assert.ok(/^Your settings cannot be readThis starts you with fresh settings and keeps a copy of the old file\./.test(text(b)) && !/Waiting/.test(text(b)), text(b).slice(0, 160));
    assert.deepStrictEqual(H.page(b.ctx).querySelectorAll('button').map(x => x.textContent.trim()), ['Repair settings']);
  });

  await check('2 the file is only late: the card waits, has no button and does not say it cannot be read', async () => {
    const b = await boot({ settingsBroken: false }, { data: NO_GYM });
    assert.ok(/Waiting for your settings/.test(text(b)) && !/cannot be read/.test(text(b)), text(b).slice(0, 160));
    assert.strictEqual(H.page(b.ctx).querySelectorAll('button').length, 0);
  });

  await check('3 the gym opens: one line on Today in every style, and none once it is over', async () => {
    for (const skin of SKINS) {
      const b = await boot({}, { settings: { skin } });
      assert.strictEqual(lines(b).length, 1, skin);
      assert.strictEqual(lines(b)[0].textContent, 'Your settings cannot be read. Repair', skin);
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
    assert.ok(/Your gym notes are not touched\./.test(said) && /Kept: a copy of the old file/.test(said) && /Starts fresh: all other settings/.test(said) && /your other devices too/.test(said) && said.includes('Does another device still show your own settings? Then press Cancel, change one setting there, such as the day the week starts, and give it a few minutes to arrive here. No repair is needed then.') && !/damaged|broken/i.test(said), said);
    assert.ok(!/gym folder/i.test(said), 'the gym is here, so its folder is no question');
    assert.strictEqual(runs, 0);
    await q.onConfirm();
    assert.strictEqual(runs, 1);
  });

  await check('5 no gym at the folder: the question names the folder that was found, or the one that will be used', async () => {
    const found = press(await boot({ repairFolder: () => ({ folder: 'Training', found: true, sure: false, own: null }) }, { data: NO_GYM })).message;
    assert.strictEqual(found[found.length - 1], 'A gym was found in "Training", so that will be your gym folder. If that is wrong, choose it in settings afterwards.');
    H.modals.length = 0; H.killProcess();
    const none = press(await boot({ repairFolder: () => ({ folder: 'Gym', found: false, sure: false, own: null }) }, { data: NO_GYM })).message;
    assert.strictEqual(none[none.length - 1], 'The gym folder will be "Gym". If that is wrong, choose it in settings afterwards.');
    for (const [sure, more] of [[true, ''], [false, ' If that is wrong, choose it in settings afterwards.']]) {
      H.modals.length = 0; H.killProcess();
      const own = press(await boot({ repairFolder: () => ({ folder: 'Training', found: !sure, sure, own: 'Susan' }) })).message;
      assert.strictEqual(own[own.length - 1], `This device keeps its own gym folder, "Susan". For your other devices it will be "Training".${more}`);
    }
  });

  await check('6 every way it can end is told in plain words, and only a repair says repaired', async () => {
    const copy = 'data.old-2026-12-27-101500.json';
    const ends = { done: /work again.*kept as \.obsidian\/plugins\/gym-app\/data\.old-/, read: /can be read, so nothing was replaced/, changed: /just changed, so nothing was replaced/, uncopied: /could not be copied, so nothing was changed/, unsaved: /do not seem to be saved.*kept as \.obsidian\/plugins\/gym-app\/data\.old-/ };
    for (const [end, says] of Object.entries(ends)) {
      H.modals.length = 0; H.notices.length = 0; H.killProcess();
      await press(await boot({ repairSettings: async () => ({ end, copy }) })).onConfirm();
      assert.strictEqual(H.notices.length, 1, end);
      assert.ok(says.test(H.notices[0]) && !/undefined|damaged|broken/.test(H.notices[0]), `${end}: ${H.notices[0]}`);
      assert.strictEqual(/work again/.test(H.notices[0]), end === 'done', end);
    }
  });

  await check('7 the file gives an error: said, not thrown', async () => {
    const real = console.error; console.error = () => {};
    try { await press(await boot({ repairSettings: async () => { throw new Error('EIO'); } })).onConfirm(); } finally { console.error = real; }
    assert.ok(/did not answer, so nothing was changed/.test(H.notices[0]), H.notices[0]);
  });

  await check('8 the folder is another one than the question said: asked again, with the new facts, and nothing is told as done', async () => {
    const facts = [{ folder: 'Training', found: true, sure: false, own: null }, { folder: 'Gym', found: false, sure: false, own: null }], given = [];
    let now = facts[0];
    const b = await boot({ repairFolder: () => now, repairSettings: async agreed => { given.push(agreed); return agreed === facts[1] ? { end: 'done', copy: 'x.json' } : { end: 'ask' }; } });
    const first = press(b);
    now = facts[1];
    await first.onConfirm();
    assert.strictEqual(H.notices.length, 0);
    assert.strictEqual(H.modals.length, 2, 'not asked again');
    const said = H.modals[1].opts.message;
    assert.strictEqual(said[0], 'Nothing is changed yet. Something in your vault changed while this was open, so please read it again.');
    assert.ok(/The gym folder will be "Gym"/.test(said[said.length - 1]), said[said.length - 1]);
    await H.modals[1].opts.onConfirm();
    assert.deepStrictEqual(given, facts, 'the repair gets what was read');
    assert.ok(/work again/.test(H.notices[0]));
  });

  await check('9 after the repair the keyboard is on the page heading, unless the person has moved on', async () => {
    const real = H.N.prototype.focus;
    H.N.prototype.focus = function () { H.document.activeElement = this; };
    try {
      for (const data of [undefined, NO_GYM]) for (const moved of [false, true]) {
        H.modals.length = 0; H.killProcess();
        const b = await boot({}, data && { data });
        b.plugin.repairSettings = async () => { b.plugin.settingsBroken = b.plugin.settingsLate = false; return { end: 'done', copy: 'x.json' }; };
        const q = press(b), other = new H.N('input');
        H.document.activeElement = moved ? other : null;
        await q.onConfirm(); for (let i = 0; i < 5; i++) await H.flush();
        const a = H.document.activeElement;
        if (moved) assert.strictEqual(a, other); else assert.ok(a && /^h[1-6]$/.test(a.tag) && a.isConnected, a && a.tag);
        if (!moved) {   // a reload that began before ends after it
          b.ctx.rerender();
          const again = H.document.activeElement;
          assert.ok(again !== a && again.isConnected, 'lost with the next redraw');
        }
      }
    } finally { H.N.prototype.focus = real; H.document.activeElement = null; }
  });

  const failed = results.filter(r => r[1]);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n       ${String(e.message).split('\n')[0]}` : ''}`);
  if (failed.length) { console.error(`${failed.length} of ${results.length} failed`); process.exit(1); }
  process.exitCode = 0;
  console.log(`repair settings, what the person sees OK (${results.length} checks)`);
})();
