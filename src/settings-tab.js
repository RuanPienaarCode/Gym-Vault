'use strict';

const { PluginSettingTab, Setting, Notice, Platform } = require('obsidian');
const { SKINS, WEEK_STARTS, START_OPENS, ACCENTS, CALM_PALETTES, accentApplies, calmPaletteOf, MUSIC_APPS, SOUND_MODES, GUIDE_REST } = require('./constants');
const { isMusicUrl, parseMusicTarget, appLabel } = require('./music-link');
const { makeIo } = require('./data');
const { downloadForOffline } = require('./exercise-clip-store');
const sound = require('./sound');
const { progressOf } = require('./voice-pack');
const { visualPrefs } = require('./motion-library');
const { rewardsEnabled } = require('./rewards');
const { autoPlayMedia } = require('./media-cycle');
const { quietMotionOn } = require('./quiet-motion');
const { WEIGHT_UNITS, weightUnit } = require('./units');
const { kitChoices } = require('./swap');
const { labelFor } = require('./equipment');
const { BROKEN, REPAIR, WHAT, askRepair } = require('./settings-repair');

/* A TEXT BOX IS NOT COMMITTED UNTIL YOU STOP TYPING.

   Setting.addText's onChange fires on every KEYSTROKE. The Gym folder field
   therefore saved and reloaded the open view once per character: typing
   "Training" over "Gym" persisted gymFolder "T", then "Tr", then "Tra",
   reloading against folders that do not exist — and closing the dialog
   mid-word left one of those persisted, so the next launch opened a gym that
   was not there.

   Committed on BLUR and on Enter instead, plus once more when the dialog
   closes, since a user can type and click straight out. `pending` is null
   whenever there is nothing uncommitted, so blur after a commit is a no-op
   and the field never saves the same value twice.

   Dropdowns and toggles are deliberately NOT routed through this: they have
   no half-finished state to protect, and making a week-start picker wait for
   focus to leave would be the opposite of a fix. */
function commitOnBlur(tab, t, onCommit) {
  let pending = null;
  const commit = () => {
    if (pending === null) return;
    const value = pending;
    pending = null;
    Promise.resolve(onCommit(value)).catch(e => console.error('gym-vault settings', e));
  };
  t.onChange(v => { pending = v; });
  t.inputEl.addEventListener('blur', commit);
  t.inputEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { commit(); t.inputEl.blur(); }
  });
  /* hide() runs them all: a field typed into and abandoned by closing the
     dialog is still a value the user entered. */
  (tab._pendingCommits || (tab._pendingCommits = [])).push(commit);
  return t;
}

/* Close Obsidian's settings window. `app.setting` is not in the published
   typings, so every hop is guarded (the header's Settings button in
   controller.js does the same going the other way): on a host without it the
   page still opens, just under the window. Never throws. */
function closeSettingsWindow(app) {
  try {
    const setting = app && app.setting;
    if (setting && typeof setting.close === 'function') setting.close();
  } catch (e) { console.error('gym-vault close settings', e); }
}

class GymSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl: c } = this;
    c.empty();
    /* display() rebuilds every control, so yesterday's commit callbacks point
       at inputs that no longer exist. */
    this._pendingCommits = [];
    /* display() runs again every time the tab is reopened, and each run
       subscribes to `voiceschanged`. Without this the listeners pile up on a
       global object that outlives the tab. */
    if (this._stopVoices) { this._stopVoices(); this._stopVoices = null; }

    /* FOUR SECTIONS, Obsidian's own heading rows (audit 25 Nov 2026, #31):
       about 25 rows with no headings were hard to scan. Look, Workouts, Sound
       and voice, Files. Labels changed, setting keys did not. */
    if (this.plugin.settingsBroken) {
      new Setting(c).setName(BROKEN).setDesc(WHAT)
        .addButton(b => b.setButtonText(REPAIR).setCta().onClick(() => askRepair(this.plugin, () => this.focusFirst())));
    }
    new Setting(c).setName('Look').setHeading();
    this.renderLook(c);
    new Setting(c).setName('Workouts').setHeading();
    this.renderWorkouts(c);
    new Setting(c).setName('Sound').setHeading();
    this.renderSound(c);
    new Setting(c)
      .setName('Music app')
      .setDesc('Adds a shortcut button in guided sessions to jump out and change the song.')
      .addDropdown(d => {
        for (const [key, label] of MUSIC_APPS) d.addOption(key, label);
        d.setValue(this.plugin.settings.musicApp || 'none')
          .onChange(async v => {
            this.plugin.settings.musicApp = v;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
      });
    this.renderPlaylists(c);
    new Setting(c).setName('Files').setHeading();
    this.renderFiles(c);
  }

  /* Style, then Calm colour directly under it (only while Calm is on; it has
     been moved three times and stays there), then Accent (only while the look
     uses it), then the device-only switch, then the rows that change how much
     moves. */
  renderLook(c) {
    const device = this.plugin.deviceLook ? ' Applies to this device only.' : '';
    const look = this._lookRows = { container: c, device };
    look.style = new Setting(c)
      .setName('Style')
      .setDesc(`How the gym looks. Lock In is made for the Blaze accent.${device}`)
      .addDropdown(d => {
        look.styleList = d;
        for (const [key, label] of SKINS) d.addOption(key, label);
        d.setValue(this.plugin.settings.skin || 'apex')
          .onChange(v => {
            this.plugin.setLook('skin', v);
            this.redrawFrom('style'); // the Calm colour and Accent rows come and go with the style
          });
      });

    if (this.plugin.settings.skin === 'calm') this.renderCalmColour();

    look.accent = new Setting(c)
      .setName('Accent color')
      .setDesc(`The highlight color threading through the whole app. Olive is the softest.${device}`)
      .addDropdown(d => {
        look.accentList = d;
        for (const [key, label] of ACCENTS) d.addOption(key, label);
        d.setValue(this.plugin.settings.accent || 'lime')
          .onChange(v => this.plugin.setLook('accent', v));
      });
    this.syncLookRows();

    look.deviceRow = new Setting(c)
      .setName('Look and feel on this device only')
      .setDesc('For a shared vault: on means Style, Calm colour, Accent, Rewards and Less motion change this phone or computer only, and the other devices keep theirs. Off follows the shared choice.')
      .addToggle(t => t
        .setValue(!!this.plugin.deviceLook)
        .onChange(v => {
          this.plugin.setDeviceLook(v);
          this.redrawFrom('deviceRow');
        }));

    new Setting(c)
      .setName('Rewards')
      .setDesc(`XP, levels, a weekly quest and medals, tracked in Gym/Rewards.md. Off means nothing is awarded, shown or written.${device}`)
      .addToggle(t => t
        .setValue(rewardsEnabled(this.plugin.settings))
        .onChange(v => this.plugin.setLook('rewards', v)));

    /* "Less motion", not "Calm motion": it applies to every style, and the old
       name read as part of the Calm style. The key is still quietMotion. */
    new Setting(c)
      .setName('Less motion')
      .setDesc(`For every style: no confetti, no pulsing, flickering or scrolling, and exercise images held still. Sounds and counting are unchanged.${device}`)
      .addToggle(t => t
        .setValue(quietMotionOn(this.plugin.settings))
        .onChange(v => this.plugin.setLook('quietMotion', v)));

    new Setting(c)
      .setName('Animate exercise images')
      .setDesc('Instruction images play their start/finish frames as an animation. Off keeps them still; you can still step through them. The muscle map follows this too.')
      .addToggle(t => t
        .setValue(autoPlayMedia(this.plugin.settings, false))
        .onChange(async v => {
          this.plugin.settings.animateMedia = v;
          await this.plugin.saveSettings();
          this.plugin.refreshViews();
        }));

    /* The Muscle Map: the animated figure exercises with a motion show instead
       of their photos. The same Basic/Detailed choice is also a switch on the
       visual itself; both write this one setting. */
    const visual = visualPrefs(this.plugin.settings);
    new Setting(c)
      .setName('Exercise visual')
      .setDesc('For exercises with a muscle map (push-ups, squats and pull-ups for now). Basic shows the working muscles; Detailed adds their names, the load and the steps. The switch on the map itself changes this too.')
      .addDropdown(d => d
        .addOption('basic', 'Basic')
        .addOption('detailed', 'Detailed')
        .setValue(visual.detail)
        .onChange(async v => {
          this.plugin.settings.exerciseVisual = v;
          await this.plugin.saveSettings();
          this.plugin.refreshViews();
        }));

    new Setting(c)
      .setName('Muscle map body')
      .setDesc('Which body the muscle map and the exercise clips show.')
      .addDropdown(d => d
        .addOption('male', 'Male')
        .addOption('female', 'Female')
        .setValue(visual.body)
        .onChange(async v => {
          this.plugin.settings.exerciseBody = v;
          await this.plugin.saveSettings();
          this.plugin.refreshViews();
        }));
  }

  /* Only Calm has colours of its own, so its list lives directly under Style
     and only while Calm is on (a row further down the tab was missed). */
  renderCalmColour() {
    const look = this._lookRows;
    look.calm = new Setting(look.container)
      .setName('Calm colour')
      .setDesc(`The colours Calm wears: a soft page and its own accent, each with a dark mode. Sage uses your Accent color; the others bring their own, so Accent color is hidden while one is on.${look.device}`)
      .addDropdown(d => {
        look.calmList = d;
        for (const [key, label] of CALM_PALETTES) d.addOption(key, label);
        d.setValue(calmPaletteOf(this.plugin.settings))
          .onChange(v => this.plugin.setLook('calmPalette', v));
      });
  }

  /* The look rows follow the look this device shows, whoever changed it: a
     pick here or a synced data.json. In place, not by display(): that would
     drop a half-typed box further down and take the keyboard off the list. */
  syncLookRows() {
    const look = this._lookRows;
    if (!look || !look.accent || !look.accent.settingEl) return;   // not on screen
    const s = this.plugin.settings;
    const show = (row, on) => { row.settingEl.style.display = on ? '' : 'none'; };
    if (s.skin === 'calm' && !look.calm) {
      this.renderCalmColour();
      look.container.insertBefore(look.calm.settingEl, look.accent.settingEl);
    }
    /* Shown before its value is set: Obsidian sizes a list when that happens,
       and a hidden one measures nothing. */
    look.styleList.setValue(s.skin || 'apex');
    if (look.calm) {
      show(look.calm, s.skin === 'calm');
      look.calmList.setValue(calmPaletteOf(s));
    }
    show(look.accent, accentApplies(s));
    look.accentList.setValue(s.accent || 'lime');
  }

  /* Redraw the tab, leaving the keyboard on the look row that was just used.
     Not on a phone: focusing a list there can open its picker again. */
  redrawFrom(name) {
    const old = this._lookRows[name].settingEl;
    const held = !!old && !(Platform && Platform.isMobile) && old.contains(document.activeElement);
    this.display();
    const control = held && this._lookRows[name].settingEl.querySelector('select, input');
    if (control) control.focus({ preventScroll: true });
  }

  renderWorkouts(c) {
    new Setting(c)
      .setName('Start opens')
      .setDesc('What the Start button does. Guided leads you set by set; Log screen opens the log, where you can work through the exercises in any order. The other one is always one tap away beside Start.')
      .addDropdown(d => {
        for (const [key, label] of START_OPENS) d.addOption(key, label);
        return d
          .setValue(this.plugin.settings.startOpens === 'log' ? 'log' : 'guided')
          .onChange(async v => {
            this.plugin.settings.startOpens = v;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
      });

    new Setting(c)
      .setName('Week starts on')
      .addDropdown(d => {
        for (const [key, label] of WEEK_STARTS) d.addOption(key, label);
        return d
          .setValue(this.plugin.settings.weekStart)
          .onChange(async v => {
            this.plugin.settings.weekStart = v;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
      });

    /* Issue #29. Saved notes are never rewritten, only read in this unit
       (units.readWorkout): the description says both. */
    new Setting(c)
      .setName('Weight unit')
      .setDesc('The unit you enter and see lifted weights in. Your saved notes are never changed: a set logged in the other unit is shown converted, so your bests and totals stay right if you switch. Plan targets written in the other unit are converted for the weight box. Body measurements stay metric.')
      .addDropdown(d => {
        for (const [key, label] of WEIGHT_UNITS) d.addOption(key, label);
        return d
          .setValue(weightUnit(this.plugin.settings))
          .onChange(async v => {
            this.plugin.settings.weightUnit = v;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
      });

    /* A DROPDOWN, not a text box: this is a choice from a short list, so it
       commits immediately — the blur rule above exists for half-typed
       values, and there is no such thing as half of "60 seconds". */
    new Setting(c)
      .setName('Rest between sets')
      .setDesc('How long the guided rest screen runs before it moves to the next set on its own. "No rest" goes straight there — Next is always available either way.')
      .addDropdown(d => {
        d.addOption('0', 'No rest');
        /* "1:15", not "1.25 mins" — a rest is read as a clock, and that is
           the same face the rest screen counts down in. */
        const label = n => (n < 60 ? `${n} seconds`
          : n % 60 === 0 ? `${n / 60} min`
            : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`);
        for (let n = GUIDE_REST.step; n <= GUIDE_REST.max; n += GUIDE_REST.step) {
          d.addOption(String(n), label(n));
        }
        d.setValue(String(this.plugin.settings.guideRestSeconds));
        d.onChange(async v => {
          this.plugin.settings.guideRestSeconds = Number(v);
          await this.plugin.saveSettings();
        });
      });

    this.renderEquipment(c);

    new Setting(c)
      .setName('Open on startup')
      .setDesc('Open the gym view when Obsidian launches.')
      .addToggle(t => t
        .setValue(this.plugin.settings.openOnStartup)
        .onChange(async v => {
          this.plugin.settings.openOnStartup = v;
          await this.plugin.saveSettings();
        }));
  }

  /* EQUIPMENT I HAVE. One switch for each thing the exercise library names (swap.js
     kitChoices), plus anything already switched on that the library no longer uses. The
     library comes from the open Gym view, or is read when there is none, so the switches
     arrive a moment after their heading row. */
  renderEquipment(c) {
    new Setting(c)
      .setName('Equipment I have')
      .setDesc('An exercise swap only offers what you have the equipment for. With nothing on here, it goes by bodyweight plus what that day\'s session uses.');
    const box = c.createDiv();
    const chosen = () => (Array.isArray(this.plugin.settings.equipmentHave) ? this.plugin.settings.equipmentHave : []);
    const draw = exercises => {
      const list = kitChoices(exercises);
      for (const key of chosen()) if (!list.some(x => x.key === key)) list.push({ key, label: labelFor(key) });
      for (const { key, label } of list) {
        new Setting(box).setName(label).addToggle(t => t
          .setValue(chosen().includes(key))
          .onChange(async v => {
            this.plugin.settings.equipmentHave = chosen().filter(k => k !== key).concat(v ? [key] : []);
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          }));
      }
    };
    this.library().then(draw).catch(e => console.error('gym-vault equipment', e));
  }

  async library() {
    let open = null;
    if (typeof this.plugin.forEachView === 'function') this.plugin.forEachView(ctl => { open = open || (ctl && ctl.ctx && ctl.ctx.data && ctl.ctx.data.exercises) || null; });
    if (open) return open;
    return this.plugin.app && this.plugin.app.vault ? (await makeIo(this.plugin).loadAll()).exercises || [] : [];
  }

  renderFiles(c) {
    /* While this device has its own folder (below), this row shows and edits
       the SHARED one: what data.json holds and the other devices follow. */
    const ownFolder = this.plugin.deviceFolder || null;
    const sharedFolder = ownFolder && typeof this.plugin.sharedGymFolder === 'function'
      ? this.plugin.sharedGymFolder() : this.plugin.settings.gymFolder;
    new Setting(c)
      .setName('Gym folder')
      .setDesc('Vault folder holding your exercises, plans, workouts, goals and body log.')
      .addText(t => commitOnBlur(this, t.setValue(sharedFolder), async v => {
        /* An empty box still means Gym — the fallback has to be here as well
           as at every read, or blanking the field persists ''. */
        const folder = v.trim() || 'Gym';
        if (ownFolder) { await this.plugin.setSharedFolder(folder); return; }
        this.plugin.settings.gymFolder = folder;
        await this.plugin.saveSettings();
        /* Once, on the finished folder name. */
        this.plugin.refreshViews();
      }));

    /* TWO PEOPLE, ONE VAULT (audit 25 Nov 2026, #20). data.json syncs, so the
       folder above is the same on every device. This keeps one for this device
       in local storage (src/device-look.js): on starts from the folder in use
       now, off follows the shared folder again. setDeviceFolder reloads the
       views, and a new empty folder shows the usual "Create my gym" card. */
    new Setting(c)
      .setName('Use a different Gym folder on this phone')
      .setDesc('For two people sharing one vault. This phone keeps its own plans, workouts and records in the folder below. Other devices are not changed.')
      .addToggle(t => t
        .setValue(!!ownFolder)
        .onChange(v => {
          this.plugin.setDeviceFolder(v ? this.plugin.settings.gymFolder : null);
          this.display();
        }));

    if (ownFolder) {
      new Setting(c)
        .setName("This phone's Gym folder")
        .setDesc('A folder in this vault, for example Gym Anna. Only this phone uses it.')
        .addText(t => commitOnBlur(this, t.setValue(ownFolder), async v => {
          if (this.plugin.setDeviceFolder(v) === false) {
            new Notice('Gym: that is not a folder in this vault. Type a folder name, for example Gym Anna.', 7000);
            t.setValue(this.plugin.deviceFolder || '');
          }
        }));
    }

    new Setting(c)
      .setName('Plan library')
      .setDesc('Where "Browse" on the Plans page fetches shared plans from. Any repo with a plans.json, plans/ and exercises/ works.')
      .addText(t => commitOnBlur(this, t.setValue(this.plugin.settings.planRepo), async v => {
        /* This one never reloaded the view, so it was only writing data.json
           per keystroke rather than reloading per keystroke — but a persisted
           half-typed "https://gith" is still not a plan library. */
        this.plugin.settings.planRepo = v.trim();
        await this.plugin.saveSettings();
      }));

    new Setting(c)
      .setName('Download images for offline')
      .setDesc('Fetch every remote exercise image into Gym/Attachments and point the notes at the local files, so the library works with no connection. Also fetches the moving clips your exercises use, for the body chosen above. Videos keep streaming (they are large).')
      .addButton(b => b
        .setButtonText('Download images')
        .onClick(async () => {
          b.setDisabled(true).setButtonText('Downloading…');
          try {
            const r = await downloadForOffline(this.plugin, makeIo(this.plugin));
            this.plugin.refreshViews();
            new Notice(r.saved || r.patched || r.clips
              ? `Gym: ${r.saved} image${r.saved === 1 ? '' : 's'} downloaded, ${r.patched} note${r.patched === 1 ? '' : 's'} updated${r.clips ? `, ${r.clips} clip file${r.clips === 1 ? '' : 's'} downloaded` : ''}${r.failed ? `, ${r.failed} failed (try again online)` : ''}.`
              : r.failed ? `Gym: downloads failed (${r.failed}) — are you online?` : 'Gym: all images are already local.', 7000);
          } catch (e) {
            new Notice(`Gym: download failed (${e.message || e})`, 6000);
          } finally {
            b.setDisabled(false).setButtonText('Download images');
          }
        }));

    new Setting(c)
      .setName('Refresh starter media')
      .setDesc('Update the demonstration images and videos on the starter exercises to the latest set. Only touches media that is still the bundled default — anything you set yourself stays.')
      .addButton(b => b
        .setButtonText('Refresh media')
        .onClick(async () => {
          try {
            const n = await makeIo(this.plugin).refreshSeedMedia();
            this.plugin.refreshViews();
            new Notice(n ? `Gym: media refreshed on ${n} exercise${n === 1 ? '' : 's'}.` : 'Gym: everything already up to date.', 5000);
          } catch (e) {
            new Notice(`Gym: media refresh failed (${e.message || e})`, 6000);
          }
        }));

    new Setting(c)
      .setName('Starter files')
      .setDesc('Re-run first-time setup. Existing files are never overwritten — only missing starters are created.')
      .addButton(b => b
        .setButtonText('Create starter files')
        .onClick(async () => {
          if (this.plugin.settingsLate) { new Notice('Gym: still waiting for your settings, so nothing was created.', 6000); return; }
          try {
            await makeIo(this.plugin).scaffold();
            this.plugin.settings.onboarded = true;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
            new Notice('Gym: starter files are in place.', 5000);
          } catch (e) {
            new Notice(`Gym: setup failed (${e.message || e})`, 6000);
          }
        }));
  }

  /* Saved music links, offered in guided sessions and on the setup screen.

     A link is validated HERE, at the point of entry, and refused if
     music-link.js cannot parse it — the alternative is storing it and having
     the button do nothing months later, mid-session, with no clue why. An
     already-stored link that no longer parses (a hand-edited settings file,
     a sync from an older version) is shown with its problem stated rather
     than quietly disappearing, because it does quietly disappear from the
     pickers and that would otherwise be inexplicable. */
  /* Sound and voice (the row was "Count-back" until 25 Nov 2026, #31; the
     key is still soundMode): HOW the app answers a rep, a countdown or a record.

     Two settings, not one, and the second only appears when the first is
     'voice' — a voice picker under "Beeps" is a control over nothing.

     Everything here is guarded by what the DEVICE can actually do, because
     the alternative is a settings screen that promises something and then
     stays quiet. sound.resolveMode() is the authority; this only surfaces
     its answer, and says so out loud when the two differ. */
  renderSound(c) {
    const caps = sound.capabilities();
    const mode = this.plugin.settings.soundMode || 'voice';
    const effective = sound.resolveMode(mode, caps);

    const desc = SOUND_MODES.find(m => m[0] === mode);
    const setting = new Setting(c)
      .setName('Sound and voice')
      .setDesc(desc ? desc[2] : '')
      .addDropdown(d => {
        for (const [key, label] of SOUND_MODES) {
          /* Vibration is listed only where navigator.vibrate exists — iOS
             WebKit has no such API, and an option that can only ever be a
             no-op on the user's own phone is worse than an absent one.

             THE STORED MODE IS ALWAYS LISTED, though, even when this device
             cannot do it. Settings sync across devices: a vault where
             'vibrate' was chosen on an Android phone opens on an iPhone
             where that option does not exist, and setValue() on a <select>
             that lacks the option selects NOTHING — so the dropdown would
             read "Voice" while the stored setting was still 'vibrate', and
             the next change would overwrite a choice the user never saw.
             Showing it, with the note below explaining what will actually
             happen, is the honest version. */
          const supported = key === 'vibrate' ? caps.vibrate
            : key === 'beep' ? caps.audio
            : key === 'custom' ? (caps.audio || caps.speech)
            : key === 'voice' ? (caps.speech || caps.audio)
            : true;
          if (!supported && key !== mode) continue;
          d.addOption(key, supported ? label : `${label} (not on this device)`);
        }
        d.setValue(mode).onChange(async v => {
          this.plugin.settings.soundMode = v;
          await this.plugin.saveSettings();
          this.plugin.refreshViews();
          this.display(); // the voice picker appears/disappears with the mode
        });
      });

    /* Said plainly rather than silently substituted: the user asked for one
       thing and is getting another, and finding that out in the gym is
       worse than reading it here. */
    if (effective !== mode) {
      setting.setDesc(
        `${desc ? desc[2] + ' ' : ''}This device cannot do that, so it will ` +
        (effective === 'silent' ? 'stay silent.' : `use ${effective}s instead.`),
      );
    }

    if (mode === 'custom') {
      const p = progressOf(sound.clipKeys());
      new Setting(c)
        .setName('Your recordings')
        .setDesc(p.recorded
          ? `${p.recorded} of ${p.total} recorded. The rest are spoken by the device voice until you record them.`
          : 'Nothing recorded yet — every count is spoken by the device voice until you record it. The recorder walks you through the list.')
        .addButton(b => b
          .setButtonText(p.recorded ? 'Open the recorder' : 'Start recording')
          .setCta()
          .onClick(() => {
            /* The settings window sits on top of the view; without closing it
               the recorder opens underneath and the button looks dead. */
            closeSettingsWindow(this.app);
            this.plugin.openPage('voice');
          }))
        .addButton(b => b
          .setButtonText('Test')
          .onClick(() => {
            sound.unlock();
            sound.cue('record', 'new record', this.plugin.settings);
          }));
      return;
    }

    if (mode !== 'voice' || !caps.speech) return;

    const voiceSetting = new Setting(c)
      .setName('Voice')
      .setDesc('Which voice does the counting. The list comes from this device — a voice picked on your phone may not exist on your desktop, where the default is used instead.');

    voiceSetting.addDropdown(d => {
      const fill = voices => {
        d.selectEl.empty();
        d.addOption('', 'Device default');
        for (const v of voices) d.addOption(v.voiceURI, v.lang ? `${v.name} (${v.lang})` : v.name);
        /* Re-assert the stored value AFTER repopulating: setValue on a
           <select> that does not yet contain the option silently selects
           nothing, which would read back as "Device default" and then
           overwrite the real choice on the next change. */
        const stored = this.plugin.settings.voiceURI || '';
        d.setValue(voices.some(v => v.voiceURI === stored) ? stored : '');
      };
      this._stopVoices = sound.watchVoices(fill);
      d.onChange(async v => {
        this.plugin.settings.voiceURI = v;
        await this.plugin.saveSettings();
      });
    });

    voiceSetting.addButton(b => b
      .setButtonText('Test')
      /* The click is the user gesture iOS wants before it will speak at all;
         unlock() has to happen in this stack, not after an await. */
      .onClick(() => {
        sound.unlock();
        sound.cue('record', 'three, two, one, new record', this.plugin.settings);
      }));
  }

  renderPlaylists(c) {
    /* Read the saved list when it is DRAWN and again when a button is PRESSED:
       the tab can stay open while another device's change arrives (settings are
       reloaded, a new array), and a list held from display() time wrote the
       old one back over it. */
    const current = () => (Array.isArray(this.plugin.settings.playlists) ? this.plugin.settings.playlists : []);
    const list = current();

    new Setting(c)
      .setName('Playlists')
      .setDesc('Saved Spotify or Apple Music links, offered alongside the music button in a guided session. Paste the share link — "Copy link to playlist" in Spotify, "Share → Copy Link" in Apple Music.');

    const save = async () => {
      await this.plugin.saveSettings();
      this.plugin.refreshViews();
      this.display();
    };

    list.forEach((pl, i) => {
      const target = parseMusicTarget(pl && pl.url);
      const row = new Setting(c).setName((pl && pl.name) || 'Untitled');
      row.setDesc(target
        ? `${appLabel(target.app)}${target.kind ? ` · ${target.kind}` : ''}`
        : 'This link can no longer be opened, so it is not offered in sessions. Remove it and paste the share link again.');
      row.addExtraButton(b => b
        .setIcon('trash-2')
        .setTooltip('Remove')
        .onClick(async () => {
          /* Find the row in the list as it is now (the index may have moved). */
          const now = current();
          let at = now.indexOf(pl);
          if (at < 0) at = now.findIndex(x => x && pl && x.name === pl.name && x.url === pl.url);
          if (at < 0) { await save(); return; }   // already gone: just redraw
          this.plugin.settings.playlists = now.slice(0, at).concat(now.slice(at + 1));
          await save();
        }));
    });

    if (!list.length) {
      new Setting(c).setDesc('Nothing saved yet — the music button still opens the app you picked above.');
    }

    /* Name and link get a row each rather than sharing one: two text inputs
       plus a button in a single Setting's control area is unusable on a
       phone, which is where a playlist actually gets added. */
    const draft = this._draft || (this._draft = { name: '', url: '' });   // see redrawOpen
    new Setting(c)
      .setName('Add a playlist')
      .setDesc('What you want to call it.')
      .addText(t => t.setPlaceholder('Name').setValue(draft.name).onChange(v => { draft.name = v; }));
    new Setting(c)
      .setDesc('The share link.')
      .addText(t => t.setPlaceholder('https://open.spotify.com/playlist/…').setValue(draft.url).onChange(v => { draft.url = v; }))
      .addButton(b => b
        .setButtonText('Add')
        .onClick(async () => {
          const name = draft.name.trim();
          if (!name) { new Notice('Gym: give the playlist a name.', 5000); return; }
          if (!isMusicUrl(draft.url)) {
            new Notice('Gym: that is not a Spotify or Apple Music link. Copy the share link from the app and paste it here.', 7000);
            return;
          }
          /* Save the link the plugin will actually open (music-link.js parses it the
             same way at play time): kind and id only, so the `?si=` share token
             and any utm_* / locale / query tracking a copied link carries is not
             stored in the vault (L6-03). */
          this.plugin.settings.playlists = current().concat([{ name, url: parseMusicTarget(draft.url).https }]);
          this._draft = null;
          await save();
        }));
  }

  /* The real settings came in after a start on the defaults: every row is out
     of date. Not under an open list, or a box being typed in: half a folder
     name is no choice.
     It is drawn again once that box is left, after the box's own commit and
     after the tap that left it has landed on its button or next box. */
  redrawOpen() {
    if (!this._lookRows || !this._lookRows.accent) return;   // not on screen
    const a = document.activeElement;
    if (a && (a.tagName === 'SELECT' || (a.tagName === 'INPUT' && a.type !== 'checkbox')) && this.containerEl.contains(a)) {
      a.addEventListener('blur', () => setTimeout(() => this.redrawOpen(), 500), { once: true });
      return;
    }
    const draft = this._draft;   // a playlist half filled in is not in the settings yet
    this.hide();
    this._draft = draft;
    this.display();
  }

  /* After the repair its button is gone, and the keyboard with it: on to the
     first setting, unless the person has gone somewhere since. */
  focusFirst() {
    const at = document.activeElement, first = this.containerEl.querySelector('select, input, button');
    if (first && (!at || at === document.body)) first.focus();
  }

  /* Obsidian calls hide() when the settings dialog closes. The voices
     listener is on window.speechSynthesis, which outlives this tab. */
  hide() {
    this._lookRows = null;   // a sync has no rows to move now
    this._draft = null;
    if (this._stopVoices) { this._stopVoices(); this._stopVoices = null; }
    /* Typing into a box and closing the dialog is still an edit. */
    for (const commit of this._pendingCommits || []) commit();
  }
}

module.exports = { GymSettingTab, closeSettingsWindow };
