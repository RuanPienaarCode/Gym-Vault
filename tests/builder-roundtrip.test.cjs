'use strict';
/* WHAT THE BUILDER WRITES PARSES BACK TO WHAT WAS BUILT (refinement 5d). The grammar does not change; this proves it.

   R1  the section is `## <name> (<day>)`, a blank line, then one line per exercise, ending in a newline; plan-parse reads
       it back as ONE day with that name and weekday and exactly the built items (exercise, sets, target), in order.
   R2  that holds for every target kind and every weekday (and `any`), for workout names with parentheses, a weekday word,
       a hash, brackets, and for exercise names with the characters the parser treats specially (a pipe, a backslash).
   R3  the section is a FIXPOINT of the plan editor's own writer: parse it and serialize it again and the text is the same,
       so opening the plan in edit mode and changing something else never rewrites the section.
   R4  appended to a note it is a PREFIX-preserving append: every byte of the note is still there, in place, followed by at
       most one blank line and the section; a note with CRLF line ends gets CRLF.
   R5  the check refuses what would not read back: a note that ends inside an unclosed code fence swallows the heading; a name
       the parser would change (`<br>`) is refused before anything is written.
   R6  names: a blank name or one with a newline is refused; the same name and weekday as an existing day (any letter case) is
       "exists", a different weekday is not.
   Pure module + plan-parse + markdown. */
const assert = require('node:assert');
const L = require('../src/workout-builder-logic');
const P = require('../src/plan-parse');
const { parseFrontmatter } = require('../src/markdown');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};
const E = (name, patch) => ({ ...L.newEntry({ name, fm: { unit: 'reps' } }), ...(patch || {}) });
const SET = (e, sets) => L.setSets(e, sets);
const FREE = (name, text, sets) => SET(L.setFree(L.setKind(E(name), 'free'), text), sets === undefined ? 3 : sets);
const SECS = (name, from, to) => ({ ...L.setKind(E(name), 'seconds'), secs: { from, to } });
const items = d => d.items.map(i => ({ exercise: i.exercise, sets: i.sets, target: i.target }));
const built = es => es.map(L.itemOf);

const ENTRIES = [E('Pull-ups'), SET({ ...E('Chin-ups'), reps: { from: 6, to: 6 } }, 4), FREE('Bent-over Dumbbell Row', '10 @ 16kg'), SECS('Dead Hang', 30, 45), FREE('Trail Run', '1km', 1)];

check('R1 the block reads back as one day with exactly the built items', () => {
  const block = L.sectionBlock('Upper pull', 'wed', ENTRIES);
  assert.strictEqual(block, '## Upper pull (wed)\n\n- Pull-ups | 3 x 8-12\n- Chin-ups | 4 x 6\n- Bent-over Dumbbell Row | 3 x 10 @ 16kg\n- Dead Hang | 3 x 30-45s\n- Trail Run | 1 x 1km\n');
  const m = P.parsePlanBody(block);
  assert.strictEqual(m.days.length, 1);
  assert.strictEqual(m.days[0].name, 'Upper pull');
  assert.strictEqual(m.days[0].weekday, 'wed');
  assert.deepStrictEqual(items(m.days[0]), built(ENTRIES));
  assert.deepStrictEqual(m.intro, []);
  assert.deepStrictEqual(m.folded, []);
  assert.strictEqual(L.verifyBlock(block, 'Upper pull', 'wed', ENTRIES), '');
});

check('R2 every weekday, tricky workout names and tricky exercise names', () => {
  for (const wd of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'any']) {
    assert.strictEqual(L.verifyBlock(L.sectionBlock('Day', wd, ENTRIES), 'Day', wd, ENTRIES), '', wd);
  }
  for (const name of ['Push (heavy)', 'Leg (wed) day', 'Prep (tue)', '# Heading', 'A [b] c', 'Back & Biceps - 2', 'a  b', '5 x 5', 'Ünïcode ✓']) {
    const block = L.sectionBlock(name, 'fri', ENTRIES);
    const m = P.parsePlanBody(block);
    assert.strictEqual(m.days.length, 1, name);
    assert.strictEqual(m.days[0].name, name, name);
    assert.strictEqual(m.days[0].weekday, 'fri', name);
    assert.strictEqual(L.verifyBlock(block, name, 'fri', ENTRIES), '', name);
  }
  for (const ex of ['A|B', 'A\\B', 'A\\|B', '1. Squat', '* Star', '- Dash', '- -', '---', 'Pull-ups [wide]', '#1', 'x', 'Ünï', '8 x 8', 'a | b | c']) {
    const es = [E(ex), FREE('Second', '8/leg')];
    const block = L.sectionBlock('Tricky', 'mon', es);
    const m = P.parsePlanBody(block);
    assert.deepStrictEqual(items(m.days[0]), built(es), JSON.stringify(ex));
    assert.strictEqual(L.verifyBlock(block, 'Tricky', 'mon', es), '', ex);
  }
});

check('R2 free text with the characters a target may hold', () => {
  for (const t of ['submax', '8/leg', '65% max', '@ 20kg', '10 @ 16 kg', '5 sets', '4 x 10', 'x', '30 s', '8–12', '“quoted”', 'a:b', 'a,b', '1.5km', '[3]', '#2', '*bold*', '<b>']) {
    const es = [FREE('X', t)];
    assert.strictEqual(L.verifyBlock(L.sectionBlock('D', 'mon', es), 'D', 'mon', es), '', JSON.stringify(t));
  }
});

check('R3 the section is a fixpoint of the plan editor\'s writer', () => {
  const block = L.sectionBlock('Upper pull', 'wed', ENTRIES);
  assert.strictEqual(P.serializePlanBody(P.parsePlanBody(block)), block);
  const note = '---\nactive: false\n---\nIntro prose.\n\n## A (mon)\n\n- Pull-ups | 5 x submax\n';
  const next = L.appendSection(note, block);
  const body = parseFrontmatter(next).body;
  assert.strictEqual(P.serializePlanBody(P.parsePlanBody(body)), body, 'edit mode would not change a byte of the note');
});

check('R4 appending keeps every byte of the note and adds at most a blank line and the section', () => {
  const block = L.sectionBlock('Upper pull', 'wed', ENTRIES);
  const tails = ['', 'x', 'x\n', 'x\n\n', 'x\n\n\n', 'x\n   \n', '- item | 3 x 8'];
  for (const t of tails.slice(1)) {
    const note = `---\nactive: true\n---\n## A (mon)\n${t}`;
    const out = L.appendSection(note, block);
    assert.ok(out.startsWith(note), JSON.stringify(t));
    assert.ok(out.endsWith(block), JSON.stringify(t));
    const added = out.slice(note.length, out.length - block.length);
    assert.ok(/^\n?\n?$/.test(added) && added.length <= 2, `${JSON.stringify(t)} added ${JSON.stringify(added)}`);
    const last = out.slice(0, out.length - block.length);
    assert.ok(/\n[ \t]*\n$/.test(last), `${JSON.stringify(t)}: a blank line sits before the section`);
  }
  assert.strictEqual(L.appendSection('', block), block);
  const crlf = '---\r\nactive: true\r\n---\r\n## A (mon)\r\n\r\n- x | 3 x 8\r\n';
  const out = L.appendSection(crlf, block);
  assert.ok(out.startsWith(crlf));
  assert.ok(!/[^\r]\n/.test(out.slice(crlf.length)), 'a CRLF note gets CRLF line ends');
  assert.strictEqual(L.verifyAppended(crlf, out, 'Upper pull', 'wed', ENTRIES), '');
});

check('R5 a note that would not read the section back is refused before anything is written', () => {
  const block = L.sectionBlock('Upper pull', 'wed', ENTRIES);
  const fenced = '---\nactive: true\n---\n## A (mon)\n\n```\nexample\n';
  const out = L.appendSection(fenced, block);
  assert.match(L.verifyAppended(fenced, out, 'Upper pull', 'wed', ENTRIES), /\S/, 'inside an unclosed code fence the heading is not a day');
  const bad = [E('A<br>B')];
  assert.match(L.verifyBlock(L.sectionBlock('D', 'mon', bad), 'D', 'mon', bad), /\S/, '`<br>` would read back as a line break');
  const fine = '---\nactive: true\n---\n## A (mon)\n\n- x | 3 x 8\n';
  /* the guard itself: a result that changed ANY earlier byte is refused, even when it would parse the same */
  const tampered = fine.replace('active: true', 'active:  true') + '\n' + block;
  assert.match(L.verifyAppended(fine, tampered, 'Upper pull', 'wed', ENTRIES), /change before the new section/);
  assert.strictEqual(L.verifyAppended(fine, L.appendSection(fine, block), 'Upper pull', 'wed', ENTRIES), '');
  assert.match(L.verifyAppended(fine, fine + 'x', 'Upper pull', 'wed', ENTRIES), /\S/, 'a result that is not the old note plus one day');
});

check('R6 names, and a day that already exists', () => {
  assert.ok(L.nameProblem('') && L.nameProblem('   ') && L.nameProblem('a\nb'));
  assert.strictEqual(L.nameProblem('  Upper pull '), '');
  const model = P.parsePlanBody('## Upper pull (wed)\n\n- a | 3 x 8\n\n## Legs (fri)\n\n- b | 3 x 8\n');
  assert.ok(L.dayExists(model, 'Upper pull', 'wed'));
  assert.ok(L.dayExists(model, '  upper PULL ', 'wed'), 'letter case and padding do not make it a different name');
  assert.ok(!L.dayExists(model, 'Upper pull', 'thu'), 'the same name on another day is a different section');
  assert.ok(!L.dayExists(model, 'Upper pull 2', 'wed'));
  assert.strictEqual(L.defaultWeekday(model), 'mon', 'the first weekday the plan does not use');
  const full = P.parsePlanBody(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => `## D ${d} (${d})\n\n- a | 3 x 8\n`).join('\n'));
  assert.strictEqual(L.defaultWeekday(full), 'any');
  assert.throws(() => L.sectionBlock('X', 'funday', ENTRIES));
});

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('builder roundtrip OK');
