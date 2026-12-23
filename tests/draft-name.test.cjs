'use strict';
/* An open session's name, said once (Ruan, 23 Dec 2026): a day called "Lunch Circuit" from the plan "Lunch Circuit ·
   30 Minutes" was "Lunch Circuit · Lunch Circuit · 30 Minutes" in the "already open" dialog and on the way back into it.
   Both now use the home screen's own name (page-home.draftTitle). The real controller, a fake browser. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');

const draft = over => ({ date: '2026-12-23', plan: 'Lunch Circuit · 30 Minutes', day: 'Lunch Circuit', entries: [], startedAt: 1, ...over });
async function open(over) {
  const b = await H.boot({});
  b.ctx.state.logDraft = draft(over);
  b.ctx.nav('history');
  return b;
}

test('starting another session names the open one once', async () => {
  const b = await open();
  b.ctx.start(b.ctx.data.plans[0], b.ctx.data.plans[0].model.days[0]);
  const ask = H.modals[H.modals.length - 1];
  assert.equal(ask.opts.title, 'A session is already open');
  assert.equal(ask.opts.message, 'Lunch Circuit is still in progress. Starting a new one discards everything logged in it.');
});

test('the "Session in progress" pill names it once', async () => {
  const b = await open();
  const pill = b.contentEl.querySelector('.gv-session-pill');
  assert.equal(pill.getAttribute('title'), 'Resume Lunch Circuit');
});

test('a day that does not say which plan it is keeps the plan: discarding the wrong one loses its sets', async () => {
  const b = await open({ plan: 'Kettlebell Strength', day: 'Day 1' });
  assert.equal(b.contentEl.querySelector('.gv-session-pill').getAttribute('title'), 'Resume Day 1 · Kettlebell Strength');
  b.ctx.start(b.ctx.data.plans[0], b.ctx.data.plans[0].model.days[0]);
  assert.match(H.modals[H.modals.length - 1].opts.message, /^Day 1 · Kettlebell Strength is still in progress\./);
});

test('a session with no day and no plan still has a name', async () => {
  const b = await open({ plan: '', day: '' });
  assert.equal(b.contentEl.querySelector('.gv-session-pill').getAttribute('title'), 'Resume Freestyle session');
});
