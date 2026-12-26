import assert from 'node:assert/strict';
import test from 'node:test';
import { TvError } from '../server/smartcast.js';
import { DEFAULTS, Takeover, classify } from '../server/takeover.js';

const URL = 'http://192.168.1.10:8787/';
const app = (nameSpace, appId, message = null) => ({ nameSpace, appId, message });
const HOME = app(4, '1', '{"app":"home","bundle":"bundles/home"}');
const OURS = app(4, '17', URL);
const JELLYFIN = app(4, '17', 'http://192.168.1.10:8096/web/');
const NETFLIX = app(3, '1');

/** A TV whose state the test sets directly, and a clock that moves only when told. */
function setup({ showing = HOME, opens = true } = {}) {
  const state = { on: true, showing, error: null, launches: 0, clock: 1_000_000 };
  const log = [];
  const takeover = new Takeover({
    homeUrl: URL,
    now: () => state.clock,
    log: (type, detail) => log.push(`${type}: ${detail}`),
    tv: {
      isOn: async () => {
        if (state.error) throw state.error;
        return state.on;
      },
      currentApp: async () => state.showing,
      launchPage: async (url) => {
        assert.equal(url, URL);
        state.launches++;
        if (opens) state.showing = OURS;
      },
    },
  });
  /** Polls as the real loop would for `ms`. */
  const run = async (ms) => {
    const end = state.clock + ms;
    while (state.clock < end) state.clock += await takeover.tick();
  };
  return { state, takeover, log, run };
}

test('recognises what is on screen', () => {
  assert.equal(classify(HOME, URL), 'vizio-home');
  assert.equal(classify(app(4, '1'), URL), 'vizio-home');
  assert.equal(classify(app(4, '1', 'not json'), URL), 'vizio-home');
  assert.equal(classify(app(4, '1', '{"app":"settings"}'), URL), 'other');
  assert.equal(classify(OURS, URL), 'ours');
  assert.equal(classify(JELLYFIN, URL), 'other');
  assert.equal(classify(NETFLIX, URL), 'other');
  assert.equal(classify(app(0, '1', ''), URL), 'other'); // HDMI
  assert.equal(classify(null, URL), 'unknown');
});

test('takes over once when the Vizio home appears', async () => {
  const { state, run } = setup();
  await run(60_000);
  assert.equal(state.launches, 1);
  assert.equal(state.showing, OURS);
});

test('takes over again each time Home is pressed', async () => {
  const { state, run } = setup();
  for (let i = 0; i < 4; i++) {
    state.showing = HOME;
    await run(30_000);
  }
  assert.equal(state.launches, 4);
});

test('never interrupts Jellyfin, an app, HDMI or an unknown state', async () => {
  for (const showing of [JELLYFIN, NETFLIX, app(0, '1', ''), null]) {
    const { state, run } = setup({ showing });
    await run(2 * 60 * 60_000);
    assert.equal(state.launches, 0);
  }
});

test('ignores a single stray home reading while powering off', async () => {
  const { state, takeover, run } = setup({ showing: NETFLIX });
  await run(5000);
  state.showing = HOME;
  assert.equal(await takeover.tick(), DEFAULTS.confirmMs);
  state.on = false;
  await run(10_000);
  assert.equal(state.launches, 0);
});

test('waits while an app the user picked is still opening', async () => {
  const { state, takeover, run } = setup();
  takeover.appLaunching();
  await run(DEFAULTS.launchGraceMs - 1000);
  assert.equal(state.launches, 0);
  state.showing = NETFLIX;
  await run(60_000);
  assert.equal(state.launches, 0);
});

test('Home works straight away once the picked app has appeared', async () => {
  const { state, takeover, run } = setup({ showing: OURS });
  takeover.appLaunching();
  await run(1000);
  state.showing = JELLYFIN;
  await run(400); // shorter than the normal polling interval
  state.showing = HOME;
  await run(1000);
  assert.equal(state.launches, 1);
  state.showing = HOME; // and again right after our page came back
  await run(2000);
  assert.equal(state.launches, 2);
});

test('returns to our home if the picked app never opens', async () => {
  const { state, takeover, run } = setup();
  takeover.appLaunching();
  await run(DEFAULTS.launchGraceMs + 3000);
  assert.equal(state.launches, 1);
});

test('leaves Vizio Home alone when it was chosen, until an app is opened from it', async () => {
  const { state, takeover, run } = setup({ showing: OURS });
  await run(2000);
  takeover.allowVizioHome();
  state.showing = HOME;
  await run(60_000);
  assert.equal(state.launches, 0);
  state.showing = NETFLIX;
  await run(5000);
  state.showing = HOME;
  await run(5000);
  assert.equal(state.launches, 1);
});

test('choosing Vizio Home stops counting when the TV is turned off or time runs out', async () => {
  const off = setup({ showing: HOME });
  off.takeover.allowVizioHome();
  await off.run(3000);
  off.state.on = false;
  await off.run(5000);
  off.state.on = true;
  await off.run(5000);
  assert.equal(off.state.launches, 1);

  const timed = setup({ showing: HOME });
  timed.takeover.allowVizioHome();
  await timed.run(DEFAULTS.pauseMs - 5000);
  assert.equal(timed.state.launches, 0);
  await timed.run(10_000);
  assert.equal(timed.state.launches, 1);
});

test('gives up for a while if our page keeps failing to appear', async () => {
  const { state, log, run } = setup({ opens: false });
  await run(2 * 60_000);
  assert.equal(state.launches, DEFAULTS.loopLimit);
  assert.ok(log.some((line) => line.startsWith('paused: took over')));
  await run(DEFAULTS.loopPauseMs);
  assert.ok(state.launches > DEFAULTS.loopLimit, 'tries again after the pause');
});

test('survives the TV disappearing and coming back', async () => {
  const { state, takeover, run } = setup({ showing: OURS });
  state.error = new TvError('gone', 'UNREACHABLE');
  await run(60_000);
  assert.equal(takeover.tvState, 'unreachable');
  state.error = null;
  state.showing = HOME;
  await run(5000);
  assert.equal(state.launches, 1);
});

test('reports lost pairing', async () => {
  const { state, takeover } = setup();
  state.error = new TvError('no', 'AUTH');
  await takeover.tick();
  assert.equal(takeover.tvState, 'needs-pairing');
});

test('checks the power before acting on a home reading, however recently the TV was on', async () => {
  const { state, takeover, run } = setup({ showing: NETFLIX });
  await run(3000);
  assert.equal(takeover.tvState, 'other');
  state.showing = HOME; // what the TV says while turning off
  state.on = false;
  state.clock += 10;
  await takeover.tick();
  assert.equal(takeover.tvState, 'off');
  assert.equal(state.launches, 0);
});

test('returns to our home within a second of Home being pressed', async () => {
  const { state, run } = setup({ showing: NETFLIX });
  await run(3000);
  state.showing = HOME;
  await run(DEFAULTS.pollMs + DEFAULTS.confirmMs + 1);
  assert.equal(state.launches, 1);
  assert.ok(DEFAULTS.pollMs + DEFAULTS.confirmMs < 1000);
});
