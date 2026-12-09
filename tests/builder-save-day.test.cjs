'use strict';
/* SAVING THE BUILDER'S WORKOUT AS A NEW DAY OF A PLAN (refinement 5d, choice 1).

   S1  ONE `## <name> (<day>)` section is appended to the chosen plan note, and every byte that was in the note is still there,
       in place: a note with unusual spacing (no blank line under a heading, three blank lines, trailing spaces, a notes
       section, frontmatter keys the app does not model, a comment) comes back identical up to the section. Not a byte of the
       frontmatter, the other days or the notes text is rewritten.
   S2  that is ONE write of the note (a `process`), no create, no modify, no trash; nothing else in the vault is touched.
   S3  a day with the same name on the same weekday (letter case folded) already exists: nothing is written and the answer
       says "exists". The same name on another weekday is a new section. It never merges and never overwrites.
   S4  the check runs on the note AS IT IS NOW, not on the copy loaded earlier: a day another device added since is found,
       and an edit made outside since the load survives (the append is applied to the current text).
   S5  a note that cannot be read (undownloaded) is not written; a note that ends inside an unclosed code fence is not
       written; a plan deleted since is "gone". Every refusal leaves the file exactly as it was.
   S6  two saves at once to one plan queue behind each other and both land, in order, with no overlap.
   S7  the write is stamped as the app's own (the vault watcher skips it), before and after.
   S8  the reason it does not go through savePlan: that writer rebuilds the body from the model, which tidies spacing, so the
       fixture below would NOT come back byte for byte. (Recorded so the choice stays honest.)
   S9  the written section is what the preview showed, and reads back through plan-parse as what was built.
   Drives the real data.js, plan-parse.js and workout-builder.js over the fake vault (tests/gym-fake-vault.js). */
const assert = require('node:assert');
const FV = require('./gym-fake-vault');
const { makeIo } = FV.loadSrc('data.js');
const B = FV.loadSrc('workout-builder.js');
const L = require('../src/workout-builder-logic');
const P = require('../src/plan-parse');
const { parseFrontmatter } = require('../src/markdown');

const { check, run } = FV.makeRunner();

const PATH = 'Gym/Plans/Upper Plan.md';
/* Spacing nobody would write by accident, and keys the app does not model. Real shapes, invented content. */
const NOTE = [
  '---', 'active:   true', 'ladder: 3', '# a comment kept in place', 'my_key: keep me', 'tags:', '  - gym', '  - plan', '---',
  'Intro prose with trailing spaces.   ', '',
  '## A Pull (Mon)',
  'Rest ~90s between hard sets.',
  '- Pull-ups | 5 x submax',
  '',
  '',
  '',
  '* a coach note, not an exercise',
  '- Dead Hang | 2 x 30-45s',
  '## B Push (wed)', '', '', '- Dips | 3 x 8', '',
  'Notes: keep the elbows in.   ', '',
].join('\n');
const E = (name, patch) => ({ ...L.newEntry({ name, fm: { unit: 'reps' } }), ...(patch || {}) });
const ENTRIES = [E('Pull-ups'), { ...E('Chin-ups'), reps: { from: 6, to: 6 } }, L.setFree(L.setKind(E('Bent-over Row'), 'free'), '10 @ 16kg')];

async function setup(text, opts) {
  const v = FV.makeVault([['Gym/Profile.md', '---\nname: T\n---\n'], [PATH, text === undefined ? NOTE : text]], opts);
  const plugin = FV.makePlugin(v);
  const io = makeIo(plugin);
  const data = await io.loadAll();
  const ctx = { app: plugin.app, plugin, io, data, state: {}, notice() {} };
  return { v, plugin, io, ctx, plan: data.plans.find(p => p.name === 'Upper Plan') };
}
const write = (s, name, weekday, entries) => B.writeNewDay(s.ctx, s.plan, { name, weekday, entries: entries || ENTRIES });

check('S1 one section is appended and every byte of the note is where it was', async () => {
  const s = await setup();
  const block = L.sectionBlock('Upper pull', 'thu', ENTRIES);
  const r = await write(s, 'Upper pull', 'thu');
  assert.deepStrictEqual({ ok: r.ok }, { ok: true }, JSON.stringify(r));
  const after = s.v._disk.get(PATH);
  assert.ok(after.startsWith(NOTE), 'the note is a prefix of what is on disk now');
  assert.ok(after.endsWith(block));
  const added = after.slice(NOTE.length, after.length - block.length);
  assert.ok(added === '' || added === '\n', `only a separator was added: ${JSON.stringify(added)}`);
  const m = P.parsePlanBody(parseFrontmatter(after).body);
  assert.deepStrictEqual(m.days.map(d => [d.name, d.weekday]), [['A Pull', 'mon'], ['B Push', 'wed'], ['Upper pull', 'thu']]);
  assert.strictEqual(parseFrontmatter(after).raw, parseFrontmatter(NOTE).raw, 'the frontmatter, byte for byte');
});

check('S2 one write of the note and nothing else', async () => {
  const s = await setup();
  s.v._log.length = 0;
  await write(s, 'Upper pull', 'thu');
  assert.deepStrictEqual(s.v._log, [['process', PATH]]);
  assert.strictEqual(s.v._disk.size, 2);
});

check('S3 the same name on the same weekday is refused and nothing is written; another weekday is fine', async () => {
  const s = await setup();
  assert.strictEqual((await write(s, 'Upper pull', 'thu')).ok, true);
  const after1 = s.v._disk.get(PATH);
  for (const name of ['Upper pull', 'upper PULL', '  Upper pull  ']) {
    s.v._log.length = 0;
    const r = await write(s, name, 'thu');
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.why, 'exists', name);
    assert.match(r.message, /upper pull/i);
    assert.strictEqual(s.v._disk.get(PATH), after1, 'not a byte changed');
  }
  const r = await write(s, 'Upper pull', 'fri');
  assert.strictEqual(r.ok, true);
  assert.ok(s.v._disk.get(PATH).startsWith(after1));
  const clash = await write(s, 'B Push', 'wed');
  assert.strictEqual(clash.why, 'exists', 'a day the note already had');
});

check('S4 the check and the append use the note as it is now', async () => {
  const s = await setup();
  const outside = NOTE + '\n## Upper pull (thu)\n\n- Elsewhere | 3 x 8\n';
  s.v.externalWrite(PATH, outside);                       // another device added this day after the page loaded
  const r = await write(s, 'Upper pull', 'thu');
  assert.strictEqual(r.why, 'exists');
  assert.strictEqual(s.v._disk.get(PATH), outside);
  const edit = NOTE + '\nAdded by hand outside the app.\n';
  s.v.externalWrite(PATH, edit);
  assert.strictEqual((await write(s, 'Legs', 'sat')).ok, true);
  assert.ok(s.v._disk.get(PATH).startsWith(edit), 'the outside edit survived: nothing was rebuilt from the old copy');
});

check('S5 an unreadable note, an open code fence and a deleted plan are refused with the file untouched', async () => {
  const a = await setup(undefined, { emptyRead: [PATH] });
  const before = a.v._disk.get(PATH);
  const ra = await write(a, 'Upper pull', 'thu');
  assert.deepStrictEqual([ra.ok, ra.why], [false, 'unreadable']);
  assert.strictEqual(a.v._disk.get(PATH), before, 'an unread note is never overwritten');
  const fenced = NOTE + '\n```\nexample, never closed\n';
  const b = await setup(fenced);
  const rb = await write(b, 'Upper pull', 'thu');
  assert.deepStrictEqual([rb.ok, rb.why], [false, 'unsafe']);
  assert.strictEqual(b.v._disk.get(PATH), fenced);
  const c = await setup();
  c.v.externalTrash(PATH);
  const rc = await write(c, 'Upper pull', 'thu');
  assert.deepStrictEqual([rc.ok, rc.why], [false, 'gone']);
  const d = await setup();
  const bad = await B.writeNewDay(d.ctx, d.plan, { name: '', weekday: 'thu', entries: ENTRIES });
  assert.deepStrictEqual([bad.ok, bad.why], [false, 'invalid']);
  const none = await B.writeNewDay(d.ctx, d.plan, { name: 'X', weekday: 'thu', entries: [] });
  assert.deepStrictEqual([none.ok, none.why], [false, 'invalid']);
  const wrongFree = await B.writeNewDay(d.ctx, d.plan, { name: 'X', weekday: 'thu', entries: [L.setFree(L.setKind(E('Z'), 'free'), 'a | b')] });
  assert.deepStrictEqual([wrongFree.ok, wrongFree.why], [false, 'invalid']);
  assert.strictEqual(d.v._disk.get(PATH), NOTE);
});

check('S6 two saves at once to one plan queue and both land, in order', async () => {
  const s = await setup(undefined, { delay: 15 });
  const [a, b] = await Promise.all([write(s, 'First', 'thu'), write(s, 'Second', 'fri')]);
  assert.strictEqual(a.ok && b.ok, true);
  assert.deepStrictEqual(s.v.overlaps, []);
  const m = P.parsePlanBody(parseFrontmatter(s.v._disk.get(PATH)).body);
  assert.deepStrictEqual(m.days.slice(2).map(d => d.name), ['First', 'Second']);
});

check('S7 the write is stamped as the app\'s own', async () => {
  const s = await setup();
  await write(s, 'Upper pull', 'thu');
  assert.ok(s.plugin._ownWrites instanceof Map && s.plugin._ownWrites.has(PATH));
});

check('S8 savePlan would have tidied the same note (why this does not use it)', async () => {
  const s = await setup();
  s.plan.model.days.push({ name: 'Upper pull', weekday: 'thu', parts: ENTRIES.map(e => ({ kind: 'item', item: L.itemOf(e) })), notes: [], items: [] });
  await s.io.savePlan(s.plan);
  assert.ok(!s.v._disk.get(PATH).startsWith(NOTE), 'savePlan rewrites the spacing of the days the user wrote');
});

check('S9 the written section is the previewed block and reads back as built', async () => {
  const s = await setup();
  await write(s, 'Upper pull', 'thu');
  const after = s.v._disk.get(PATH);
  const day = P.parsePlanBody(parseFrontmatter(after).body).days.pop();
  assert.deepStrictEqual(day.items.map(i => ({ exercise: i.exercise, sets: i.sets, target: i.target })), ENTRIES.map(L.itemOf));
  console.log('       written for the fixture:\n' + L.sectionBlock('Upper pull', 'thu', ENTRIES).split('\n').map(l => '         | ' + l).join('\n'));
});

check('S1 a note with CRLF line ends and one without a final newline', async () => {
  const crlf = '---\r\nactive: true\r\n---\r\n## A (mon)\r\n\r\n- x | 3 x 8\r\n';
  const s = await setup(crlf);
  assert.strictEqual((await write(s, 'Upper pull', 'thu')).ok, true);
  const out = s.v._disk.get(PATH);
  assert.ok(out.startsWith(crlf));
  assert.ok(!/[^\r]\n/.test(out.slice(crlf.length)));
  /* a note that ends in several blank lines keeps every one of them; the section goes after them */
  const airy = '---\nactive: true\n---\n## A (mon)\n\n- x | 3 x 8\n\n\n\n';
  const a = await setup(airy);
  assert.strictEqual((await write(a, 'Upper pull', 'thu')).ok, true);
  assert.strictEqual(a.v._disk.get(PATH), airy + L.sectionBlock('Upper pull', 'thu', ENTRIES));
  const bare = '---\nactive: true\n---\n## A (mon)\n\n- x | 3 x 8';
  const t = await setup(bare);
  assert.strictEqual((await write(t, 'Upper pull', 'thu')).ok, true);
  assert.ok(t.v._disk.get(PATH).startsWith(bare + '\n'));
});

run('builder save day');
