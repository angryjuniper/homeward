// Notices when Vizio updates the TV, gives Vizio's home a moment to say so, then checks that our
// home screen still works. If it doesn't, Vizio's home stays in place.
import fs from 'node:fs';
import path from 'node:path';
import { isAwake } from './takeover.js';

export const DEFAULTS = {
  everyMs: 30 * 60_000, // between looks; the TV is also checked whenever it wakes
  standAsideMs: 2 * 60_000, // time for Vizio's "update installed" message or new terms
  checkMs: 20_000, // our page must load within this long of first being opened
};

const LABELS = { firmware: 'firmware', os: 'system', webEngine: 'web engine', vizioHome: "Vizio's home" };

export function readVersions({ SYSTEM_INFO, BINARIES = {} }) {
  return {
    firmware: SYSTEM_INFO?.VERSION ?? null,
    os: BINARIES.ViziOS ?? null,
    webEngine: BINARIES.conjure ?? null,
    vizioHome: BINARIES.home ?? null,
  };
}

function load(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export class UpdateWatcher {
  /**
   * @param {object} options
   * @param {string|null} [options.file] where to remember versions, so an update during a restart isn't missed
   * @param {(message: string) => void} [options.tell] called once with the outcome of each update
   */
  constructor({ tv, takeover, file = null, settings = {}, log = () => {}, tell = () => {} }) {
    Object.assign(this, { tv, takeover, file, log, tell });
    this.settings = { ...DEFAULTS, ...settings };
    // check: none | pending | passed | failed. unseen: updated, but the TV hasn't been turned on since.
    this.state = (file && load(file)) ?? { versions: null, check: 'none', unseen: false, change: null, updatedAt: null };
    this.deadline = null; // set while waiting for our page to prove that it works
    takeover.onWake = () => this.#onWake();
    takeover.onTakeover = () => this.#onTakeover();
  }

  start() {
    this.timer = setInterval(async () => {
      // If the TV is already in use, its first screen has come and gone.
      if ((await this.look()) && isAwake(this.takeover.tvState)) this.#save({ unseen: false });
    }, this.settings.everyMs);
  }

  stop() {
    clearInterval(this.timer);
    clearTimeout(this.deadline);
  }

  /** Shown on our page the first time it opens after an update. */
  get notice() {
    return this.state.check === 'pending' ? `Your TV was updated to firmware ${this.state.versions.firmware}.` : null;
  }

  /** Reads the TV's versions. Resolves to whether its system software changed. */
  async look() {
    let found;
    try {
      found = readVersions(await this.tv.deviceInfo());
    } catch {
      return false; // asked again later
    }
    const before = this.state.versions;
    const known = Object.fromEntries(Object.entries(found).filter(([, version]) => version));
    const changed = Object.keys(LABELS).filter((key) => before?.[key] && known[key] && before[key] !== known[key]);
    if (before && !changed.length) return false;

    const change = changed.map((key) => `${LABELS[key]} ${before[key]} -> ${known[key]}`).join(', ');
    // Vizio refreshes its home without a system update. That is worth a log line but no more.
    const isUpdate = changed.some((key) => key !== 'vizioHome');
    if (change) this.log('update', change);
    this.#save({
      versions: { ...before, ...known },
      ...(isUpdate && { check: 'pending', unseen: true, change, updatedAt: new Date().toISOString() }),
    });
    return isUpdate;
  }

  /** Our page has loaded. That counts only if we have just opened it on the TV. */
  pageLoaded() {
    if (!this.deadline) return;
    this.#clearDeadline();
    this.#save({ check: 'passed' });
    this.tell(`Your TV was updated: ${this.state.change}. The home screen still works.`);
  }

  async #onWake() {
    await this.look();
    if (!this.state.unseen) return;
    this.#save({ unseen: false });
    if (this.takeover.tvState === 'needs-pairing') {
      return this.#fail('the TV needs pairing again. Run "npm run pair", then restart this server');
    }
    this.takeover.standAside(this.settings.standAsideMs, "letting Vizio's home show any message about the update");
  }

  #onTakeover() {
    if (this.deadline || !['pending', 'failed'].includes(this.state.check)) return;
    this.deadline = setTimeout(() => this.#outOfTime(), this.settings.checkMs);
  }

  async #outOfTime() {
    this.#clearDeadline();
    const { tvState } = this.takeover;
    if (tvState !== 'ours' && tvState !== 'vizio-home') return; // turned off or in an app, so judge it next time
    this.#fail("the home screen didn't open, so Vizio's own home is left in place");
    if (tvState === 'ours') await this.tv.launchVizioHome().catch((error) => this.log('error', error.message)); // a blank page
  }

  #fail(reason) {
    const isNews = this.state.check !== 'failed';
    this.#save({ check: 'failed' });
    this.takeover.giveUp(reason);
    if (isNews) this.tell(`Your TV was updated: ${this.state.change}. Problem: ${reason}.`);
  }

  #clearDeadline() {
    clearTimeout(this.deadline);
    this.deadline = null;
  }

  #save(changes) {
    this.state = { ...this.state, ...changes };
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2));
    } catch (error) {
      this.log('error', `Could not save the TV's versions: ${error.message}`);
    }
  }
}
