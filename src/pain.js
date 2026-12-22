'use strict';
/* THE PAIN CHECK: what an answer is, how it is written in the workout note, which
   answer is the latest, and what the app says about it. Pure: no DOM, no vault, no
   settings. Every screen and every prompt asks this file, so none has its own cut-offs.

   A RECORD: { exercise, score, area, sharp, nerve }
     score   0-10, or null: not recorded. A skipped question is NEVER a 0.
     area    '' or the person's own side in words: 'left knee', 'both knees',
             'lower back'. Any other hand-written text is kept as it is.
     sharp   "sharp pain" was ticked
     nerve   "tingling, numbness or weakness" was ticked

   IN THE NOTE, under the workout table (frontmatter and table are unchanged):

     ## Pain check

     - Goblet Squat | 6 | left knee | sharp pain
     - Plank | not recorded

   The cut-offs (0-2, 3-5, 6-10) are the owner's working rules, not medical fact, and
   every level is advice: nothing here locks anything. This is health data: it is never
   logged, and export.js leaves it out unless Health markers is on. */

const { escMd, unescMd, splitBarePipes } = require('./markdown');
const { compareWorkouts, workoutDate } = require('./stats');
const { todayISO } = require('./dates');
const { isRunName } = require('./run-records');

const HEADING = 'Pain check';
const SHARP = 'sharp pain';
const NERVE = 'tingling, numbness or weakness';
const BLANK = 'not recorded';
const GUIDE = 'General guidance only. You decide.';
const SKIP = 'Skip this exercise';
const CHECKED = 'Get this checked by a doctor or physio.';

/* ---- areas ---- */
const PAIRED = ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle'];
const AREAS = ['Neck', 'Shoulder', 'Elbow', 'Wrist', 'Upper back', 'Lower back', 'Hip', 'Knee', 'Ankle'];

/* { name, side } to the words saved in the note, and back. `side` is 'Left', 'Right' or
   'Both', always the person's own; '' for an area there is one of. */
function areaText(spot) {
  if (!spot || !spot.name) return '';
  const name = spot.name.toLowerCase();
  if (!PAIRED.includes(spot.name) || !spot.side) return name;
  return spot.side === 'Both' ? `both ${name}s` : `${spot.side.toLowerCase()} ${name}`;
}
/* null for text that is not one of ours: it is shown as written, with no lit spot. */
function parseArea(text) {
  const t = squash(text);
  for (const name of AREAS) {
    for (const side of PAIRED.includes(name) ? ['', 'Left', 'Right', 'Both'] : ['']) {
      if (areaText({ name, side }) === t) return { name, side };
    }
  }
  return null;
}

/* ---- records ---- */
const squash = s => String(s === null || s === undefined ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
const isScore = n => Number.isInteger(n) && n >= 0 && n <= 10;
const sameExercise = (a, b) => squash(a) === squash(b);

/* Anything (a stored draft, a caller's object) as a record, or null when it names no exercise. */
function plainRecord(r) {
  if (!r || typeof r !== 'object' || typeof r.exercise !== 'string' || !r.exercise.trim()) return null;
  return {
    exercise: r.exercise.trim(), score: isScore(r.score) ? r.score : null,
    area: typeof r.area === 'string' ? r.area.trim() : '', sharp: r.sharp === true, nerve: r.nerve === true,
  };
}
/* Was anything answered? A place on its own is not an answer: no level can be read from it. */
const isRecorded = r => !!r && (isScore(r.score) || r.sharp === true || r.nerve === true);
const recordedOnly = list => (Array.isArray(list) ? list : []).map(plainRecord).filter(isRecorded);
const answerFor = (list, name) => (list || []).filter(r => sameExercise(r.exercise, name)).pop() || null;
/* A new list with this exercise's answer replaced. The list passed in is never changed. */
function setAnswer(list, rec) {
  const next = plainRecord(rec);
  const old = list || [];
  if (!next) return old.slice();
  const at = old.findIndex(r => sameExercise(r.exercise, next.exercise));
  return at < 0 ? old.concat([next]) : old.map((r, i) => (i === at ? next : r));
}

/* ---- the note ---- */
const isHeading = line => /^\s{0,3}#{1,6}\s/.test(line);
const isOurs = line => isHeading(line) && squash(line.replace(/^\s*#+/, '').replace(/[:#\s]+$/, '')) === 'pain check';

function lineOf(r) {
  const cells = [escMd(r.exercise), isScore(r.score) ? String(r.score) : BLANK, escMd(r.area)];
  if (r.sharp) cells.push(SHARP);
  if (r.nerve) cells.push(NERVE);
  if (!cells[2]) {
    if (cells.length > 3) cells[2] = ''; else cells.pop();
  }
  return '- ' + cells.join(' | ').replace(/\| +\|/g, '| |');
}
function parseLine(line) {
  const m = /^\s*[-*+]\s+(.*)$/.exec(line);
  if (!m) return null;
  const cells = splitBarePipes(m[1]).map(unescMd);
  const flags = cells.slice(2).map(squash);
  const score = /^\d{1,2}$/.test(cells[1] || '') ? Number(cells[1]) : null;
  const isFlag = t => /\bsharp\b|tingling|numb|weakness/.test(t);
  return plainRecord({
    exercise: cells[0], score,
    /* A person may leave the area out and write only the flag. */
    area: flags.length && !isFlag(flags[0]) ? flags[0] : '',
    sharp: flags.some(t => /\bsharp\b/.test(t)), nerve: flags.some(t => /tingling|numb|weakness/.test(t)),
  });
}
/* Where our lines are: [first line after the heading, the next heading or the end). */
function sectionSpan(lines) {
  const at = lines.findIndex(isOurs);
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && !isHeading(lines[end])) end++;
  return { start: at + 1, end };
}
function parsePain(body) {
  const lines = String(body || '').split(/\r?\n/);
  const span = sectionSpan(lines);
  if (!span) return [];
  return lines.slice(span.start, span.end).map(parseLine).filter(Boolean).reduce(setAnswer, []);
}

/* The section for a NEW note, or '' when nothing was answered, so a session nobody
   answered for is the note it always was. With an answer, the other exercises done are
   written as "not recorded": the note then says they were not answered. */
function painText(pain, done) {
  const answers = recordedOnly(pain).reduce(setAnswer, []);
  if (!answers.length) return '';
  const all = (done || []).reduce((l, name) => (answerFor(l, name) ? l : setAnswer(l, { exercise: name })), answers);
  return `## ${HEADING}\n\n${all.map(lineOf).join('\n')}\n`;
}

/* An edited note: only the lines whose answer changed are rewritten. Every other line,
   ours or the user's, keeps its own text; no line is ever removed. */
function replacePain(body, base, next) {
  const same = (a, b) => JSON.stringify(plainRecord(a)) === JSON.stringify(plainRecord(b));
  const changed = (next || []).map(plainRecord).filter(Boolean)
    .filter(r => { const was = answerFor(base, r.exercise); return was ? !same(was, r) : isRecorded(r); });
  if (!changed.length) return body;
  const eol = /\r\n/.test(body) ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const ends = body.match(/\r?\n/g) || [];
  const span = sectionSpan(lines);
  if (!span) return body.replace(/\s*$/, '') + eol + eol + painText(changed).replace(/\n/g, eol);
  const added = [];
  for (const r of changed) {
    let at = -1;
    for (let i = span.start; i < span.end; i++) {
      const was = parseLine(lines[i]);
      if (was && sameExercise(was.exercise, r.exercise)) at = i;
    }
    if (at >= 0) lines[at] = lineOf(r); else added.push(lineOf(r));
  }
  if (added.length) {
    let last = span.end - 1;
    while (last >= span.start && !lines[last].trim()) last--;
    if (last < span.start) added.unshift('');
    else if (!parseLine(lines[last])) added.unshift('');
    lines.splice(last + 1, 0, ...added);
    ends.splice(last, 0, ...added.map(() => eol));
  }
  return lines.map((l, i) => l + (i < lines.length - 1 ? ends[i] || eol : '')).join('');
}

/* ---- what it means ---- */

/* null (not recorded) | 'ok' | 'hold' | 'stop' | 'nerve'. 'nerve' is a stop too, with its
   own line and never a swap. */
function levelOf(r) {
  if (!r) return null;
  if (r.nerve) return 'nerve';
  if (r.sharp) return 'stop';
  if (!isScore(r.score)) return null;
  return r.score <= 2 ? 'ok' : r.score <= 5 ? 'hold' : 'stop';
}
const CHECK_KIND = 'pain-check';
const isCheckNote = w => !!w.fm && w.fm.kind === CHECK_KIND;
const severity = r => ['ok', 'hold', 'stop', 'nerve'].indexOf(levelOf(r));
const isStop = level => level === 'stop' || level === 'nerve';

/* IS THIS EXERCISE ON HOLD? null, or { level, score, area, sharp, nerve, date, exercise } from the
   latest answers. "Not recorded" says nothing, so it changes nothing. A 0-2 with no flag
   clears; until then a flag stays, whatever the score that came after it.
   `name` is an exercise, or a test for a group that shares one hold (run-ladder.runHold);
   the worst answer of one session then stands for the group. With `exercises` (the library's
   notes) a run is asked about as that group: sore on one run is sore on all of them.
   `current` is the session in progress ({ date, pain }): it is after the saved ones of its
   day. Notes with no readable date, or a later date than today, cannot be the latest. */
function holdFor(workouts, name, opts) {
  const { current, today = todayISO(), exercises } = opts || {};
  if (!(current && current.pain && current.pain.length) && !(workouts || []).some(w => w && w.pain && w.pain.length)) return null;
  const isRun = n => isRunName(n, workouts, exercises);
  const mine = typeof name === 'function' ? name : exercises && isRun(name) ? isRun : n => sameExercise(n, name);
  const answerIn = pain => pain.filter(r => isRecorded(r) && mine(r.exercise)).sort((a, b) => severity(b) - severity(a))[0] || null;
  /* A check with no session ("Check again", kind: pain-check) has no time of its own: it goes before the
     sessions of its day, so a run later that day has the last word. */
  const day = w => workoutDate(w) || '';
  const notes = (workouts || []).filter(w => w && w.pain && answerIn(w.pain))
    .sort((a, b) => (day(a) === day(b) ? isCheckNote(b) - isCheckNote(a) : 0) || compareWorkouts(a, b))
    .map(w => ({ date: workoutDate(w), pain: w.pain }));
  if (current && current.pain && current.pain.length) {
    const at = notes.findIndex(n => n.date > current.date);
    notes.splice(at < 0 ? notes.length : at, 0, current);
  }
  let hold = null;
  for (const n of notes) {
    if (!n.date || n.date > today) continue;
    const r = answerIn(n.pain);
    if (!r) continue;
    if (levelOf(r) === 'ok') { hold = null; continue; }
    const was = hold || { sharp: false, nerve: false, area: '', score: null };
    const now = { score: r.score, sharp: r.sharp || was.sharp, nerve: r.nerve || was.nerve, area: r.area || was.area, date: n.date, exercise: r.exercise };
    hold = { level: levelOf(now), ...now };
    /* A flag still open with a 0-2 after it was cleared above; one with no score at all
       keeps the last score only for its words. */
    if (hold.score === null) hold.score = was.score;
  }
  return hold;
}
/* The same question from a page's ctx: saved notes plus the session in progress
   (`draft`, when the caller holds one the page no longer does). */
function holdIn(ctx, name, draft) {
  return holdFor(ctx.data.workouts, name, { current: draft || (ctx.state && ctx.state.logDraft), exercises: ctx.data.exercises || [] });
}
/* The records of a session that may be shown and paid: none for an exercise on hold. */
const recordsOffHold = (ctx, list, draft) => (list || []).filter(r => !holdIn(ctx, r.exercise, draft));

/* ---- the words ---- */
const flagWords = r => [r.sharp ? SHARP : '', r.nerve ? NERVE : ''].filter(Boolean);
/* "pain 4, left knee" */
function said(r) {
  const head = r.score === null ? [] : [r.score === 0 ? 'no pain' : `pain ${r.score}`];
  return head.concat(r.area ? [r.area] : [], flagWords(r)).join(', ') || BLANK;
}
function shortLine(r) {
  return { ok: 'Carry on', hold: 'Keep it where it is', stop: 'Stop for today', nerve: CHECKED.slice(0, -1) }[levelOf(r)] || 'Not recorded';
}
/* What the sheet says for the answer being given. `setsLeft`: is there anything of this
   exercise left to leave out today? `skip` is the button's label, '' for no button. `canSwap`: another
   exercise can take its place (swap-ui.js); never for tingling, numbness or weakness. */
function advice(r, setsLeft, canSwap) {
  const level = levelOf(r);
  if (level === 'ok') return { level, title: r.score === 0 ? 'No pain. Carry on.' : 'Noted. Carry on.', text: 'Nothing changes in your plan.', skip: '' };
  if (level === 'hold') return { level, title: 'Keep it where it is', text: 'Stick to the same target until a check comes back at 2 or less.', skip: '' };
  if (level === 'nerve') return { level, title: 'Stop this one for today', text: CHECKED, skip: setsLeft ? 'Skip it today' : '' };
  if (level === 'stop') {
    if (canSwap) return { level, title: 'Stop this one for today', text: `${r.sharp ? 'You marked sharp pain.' : `You put it at ${r.score}.`} Swap it for another, or leave it out.`, skip: setsLeft ? 'Skip it' : '', swap: true };
    return { level, title: 'Stop this one for today', text: `${r.sharp ? 'You marked sharp pain.' : `You put it at ${r.score}.`} ${setsLeft ? 'Best to leave the rest of it out.' : 'Next time, try an easier version or leave it out.'}`, skip: setsLeft ? SKIP : '' };
  }
  return { level: null, title: '', text: '', skip: '' };
}
/* "pain 4", "sharp pain": why it is on hold. A flag is named first: it is what keeps it there. */
const why = h => (h.nerve ? NERVE : h.sharp ? SHARP : `pain ${h.score}`);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const lastLine = h => `On hold after ${why(h)} last time.`;
const holdAdvice = h => (h.level === 'nerve' ? CHECKED : h.level === 'stop' ? 'Best to sit this one out.' : 'Keep it where it is, no extra reps.');
const setupLine = h => `${capital(why(h))} last time. ${holdAdvice(h)}`;

module.exports = {
  AREAS, PAIRED, SHARP, NERVE, GUIDE, CHECKED, CHECK_KIND, areaText, parseArea,
  plainRecord, isRecorded, recordedOnly, answerFor, setAnswer, sameExercise,
  parsePain, painText, replacePain, levelOf, isStop, isCheckNote, holdFor, holdIn, recordsOffHold,
  said, why, shortLine, advice, lastLine, holdAdvice, setupLine,
};
