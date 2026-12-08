'use strict';
/* THE WORDS OF THE TIMED PLAYER'S TWO STATUS LINES (refinement L2, 8 Dec 2026).

   Pure: no DOM, no obsidian. page-session.js owns the pixels and the clock; this
   owns the formatting and the arithmetic, so each can be proved without a browser:

     clockLabel(secs)             0 -> "0:00", 5 -> "0:05", 754 -> "12:34", 3723 -> "1:02:03"
     elapsedLine(done, total)     "12:34 of 30:00": time spent of the circuit's own planned total
     positionLine(i, n, round, rounds)
                                  "Interval 3 of 34 · Round 1 of 6"; the round half only when
                                  the schedule has real laps to count

   NOTHING HERE INVENTS A FIGURE. Every number is the running schedule's own: the
   interval count and the total come from timed-plan's schedule, the clock from
   timer-state. A schedule that is one continuous run (timed-plan's `continuous`)
   has no laps, so it prints no round at all rather than "Round 1 of 1". */

const whole = n => Math.max(0, Math.round(Number.isFinite(Number(n)) ? Number(n) : 0));

function clockLabel(secs) {
  const n = whole(secs);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = n % 60;
  const two = v => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/* Elapsed never reads past the total: a skip hands time back and a round can end a
   little late, and "31:02 of 30:00" would say the circuit overran when it did not. */
function elapsedLine(doneSecs, totalSecs) {
  const total = whole(totalSecs);
  const done = total > 0 ? Math.min(whole(doneSecs), total) : whole(doneSecs);
  return `${clockLabel(done)} of ${clockLabel(total)}`;
}

/* `round` is timed-plan's 0-based lap of this interval, `rounds` the schedule's lap
   total (laps STARTED, the same figure the pre-start screen quotes). Either missing,
   or a schedule with a single continuous run, leaves the interval half alone. */
function positionLine(index, count, round, rounds) {
  const base = `Interval ${index} of ${count}`;
  if (!Number.isInteger(round) || !(rounds > 0)) return base;
  return `${base} · Round ${Math.min(round + 1, rounds)} of ${rounds}`;
}

module.exports = { clockLabel, elapsedLine, positionLine };
