'use strict';
/* REMINDERS ON THIS DEVICE ONLY (refinement 5c, Dec 2026).

   Two people use this vault on two phones, and data.json (the plugin's settings) syncs with the vault. A reminder time,
   the days, when the calendar file was last added, the nudge switch, its N and the day its card was hidden belong to
   ONE phone, so they are kept the way src/device-look.js keeps the Style: in Obsidian's per-vault LOCAL storage, never
   synced and never in data.json. This module never touches plugin.settings or saveData.

   One value under one key. Every read comes back cleaned and complete (defaults filled), so junk in storage (a hand
   edit, an older shape) can never reach a control. The tiny local-storage wrapper is the same as device-look.js's
   makeStore (that one is not exported, and that file is not this lane's); it is kept identical on purpose. */

const { WEEKDAYS } = require('./constants');
const { ISO_DATE } = require('./dates');
const R = require('./reminders');

const REMINDERS_KEY = 'gym-app-device-reminders';

const DEFAULTS = Object.freeze({
  time: R.DEFAULT_TIME,       // HH:MM, the time the calendar events start
  days: [],                   // chosen weekdays, week order
  added: null,                // what the last "Add to calendar" tap wrote: { date, time, days, at, how }
  nudgeOn: false,             // off by default
  nudgeAfter: R.DEFAULT_AFTER,
  nudgeHiddenOn: '',          // ISO date the card's cross was last tapped
});

/* What the last tap wrote, or null. `date` + `time` is when it was tapped, `days` + `at` is what went into the file,
   `how` is 'opened' (the phone was asked to open the file) or 'saved' (it was written but could not be opened). */
function cleanAdded(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const days = R.cleanDays(raw.days);
  if (!ISO_DATE.test(String(raw.date || '')) || !R.isTime(raw.time) || !R.isTime(raw.at) || !days.length) return null;
  return { date: raw.date, time: raw.time, days, at: raw.at, how: raw.how === 'saved' ? 'saved' : 'opened' };
}

function cleanSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    time: R.isTime(r.time) ? r.time : DEFAULTS.time,
    days: R.cleanDays(r.days),
    added: cleanAdded(r.added),
    nudgeOn: r.nudgeOn === true,
    nudgeAfter: R.clampAfter(r.nudgeAfter),
    nudgeHiddenOn: ISO_DATE.test(String(r.nudgeHiddenOn || '')) ? r.nudgeHiddenOn : '',
  };
}

/* One local-storage value under `key`: the host's per-vault pair when there is one, else window.localStorage scoped by
   vault. `null` clears. (Same as device-look.js.) */
function makeStore(app, key, clean) {
  const hasHost = () => !!app && typeof app.saveLocalStorage === 'function' && typeof app.loadLocalStorage === 'function';
  const webKey = () => `${String((app && app.appId)
    || (app && app.vault && typeof app.vault.getName === 'function' && app.vault.getName()) || '')}-${key}`;
  const web = () => {
    try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; }
    catch (e) { return null; }
  };
  return {
    read() {
      try {
        if (hasHost()) return clean(app.loadLocalStorage(key));
        const ls = web();
        const text = ls ? ls.getItem(webKey()) : null;
        return text ? clean(JSON.parse(text)) : clean(null);
      } catch (e) { return clean(null); }
    },
    write(value) {
      try {
        if (hasHost()) { app.saveLocalStorage(key, value || null); return true; }
        const ls = web();
        if (!ls) return false;
        if (value) ls.setItem(webKey(), JSON.stringify(value)); else ls.removeItem(webKey());
        return true;
      } catch (e) { return false; }
    },
  };
}

/* get(): the cleaned, complete settings. set(patch): merge a patch over what is stored, clean it, write it, return it.
   Only known keys survive. */
function makeRemindersStore(app) {
  const store = makeStore(app, REMINDERS_KEY, cleanSettings);
  return {
    get: () => store.read(),
    set(patch) {
      const next = cleanSettings(Object.assign({}, store.read(), patch));
      store.write(next);
      return next;
    },
  };
}

module.exports = { REMINDERS_KEY, DEFAULTS, WEEKDAYS, cleanSettings, cleanAdded, makeRemindersStore };
