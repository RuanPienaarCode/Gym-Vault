'use strict';
/* AUDIT 5 DEC 2026, round 2 — markdown.parseFrontmatter.
   The closing `---` was not anchored to the end of its line, so
   `---\na: 1\n----\nbody` closed on the first three dashes of `----` and the body
   began "-\nbody". The closing fence is now a whole line: `---`, optional spaces or
   tabs, then a line break or the end of the text. */
const assert = require('node:assert');
const { parseFrontmatter } = require('../src/markdown');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message).split('\n').join('\n       ')}`); }
};

check('a `----` line is not the closing fence: no stray "-" at the head of the body', () => {
  const r = parseFrontmatter('---\na: 1\n----\nbody\n---\nafter\n');
  assert.strictEqual(r.fm.a, '1');
  assert.strictEqual(r.body, 'after\n', 'closes on the real `---`');
  const none = parseFrontmatter('---\na: 1\n----\nbody\n');
  assert.ok(!none.body.startsWith('-\n'), `body was ${JSON.stringify(none.body)}`);
});

check('`---x` at the start of a line is not a fence either', () => {
  const r = parseFrontmatter('---\na: 1\n---x\nb: 2\n---\nbody');
  assert.strictEqual(r.body, 'body');
  assert.strictEqual(r.fm.b, '2', 'the block runs on past `---x` to the real fence');
});

check('an empty block `---\\n----\\nbody` is not read as empty-block + "-" body', () => {
  const r = parseFrontmatter('---\n----\nbody\n');
  assert.ok(!r.body.startsWith('-\n'), `body was ${JSON.stringify(r.body)}`);
});

check('trailing spaces/tabs after the closing fence still close it', () => {
  const r = parseFrontmatter('---\na: 1\n---  \t\nbody\n');
  assert.strictEqual(r.fm.a, '1');
  assert.strictEqual(r.body, 'body\n');
  assert.strictEqual(parseFrontmatter('---\n---   \nbody').body, 'body');
});

check('CRLF files and a fence at the very end of the text still parse', () => {
  const r = parseFrontmatter('---\r\na: 1\r\n---\r\nbody\r\n');
  assert.strictEqual(r.fm.a, '1');
  assert.strictEqual(r.body, 'body\r\n');
  const eof = parseFrontmatter('---\na: 1\n---');
  assert.strictEqual(eof.fm.a, '1');
  assert.strictEqual(eof.body, '');
  assert.strictEqual(parseFrontmatter('---\n---').body, '');
  assert.strictEqual(parseFrontmatter('﻿---\na: 1\n---\nbody').body, 'body');
});

if (failed) { console.log(`audit-1205b parse frontmatter: ${failed} FAILED`); process.exit(1); }
console.log('audit-1205b parse frontmatter OK');
