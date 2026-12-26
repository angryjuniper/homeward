import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Takeover } from '../server/takeover.js';
import { UpdateWatcher } from '../server/updates.js';
import { startSimulator } from '../sim/run.js';
import { sleep, until } from './browser.js';

const takeover = { pollMs: 40, slowPollMs: 40, powerMs: 40, watchMs: 20, confirmMs: 20, settleMs: 150, launchGraceMs: 400 };
const updates = { everyMs: 60_000, standAsideMs: 500, checkMs: 700 };
const NEW = { firmware: '5.730.1.1-1', conjure: '132.0.1' };

/** A simulated TV that has been used once, is now off, and whose owner gets notices. */
async function setup(t) {
  const notices = [];
  const inbox = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    notices.push(text);
    res.end();
  });
  await new Promise((resolve) => inbox.listen(0, '127.0.0.1', resolve));
  const sim = await startSimulator({
    port: 0,
    takeover,
    updates,
    tvOptions: { launchDelayMs: 40, powerOffMs: 15 },
    config: { notifyUrl: `http://127.0.0.1:${inbox.address().port}/` },
  });
  t.after(async () => (await sim.close(), inbox.close()));
  const { tv, app } = sim;
  const shows = (appId) => until(() => tv.app.APP_ID === appId, `app ${appId}, still ${tv.app.APP_ID}`);
  const check = (expected) => until(() => app.updates.state.check === expected, `check to be ${expected}`);
  const off = async () => {
    if (tv.isOn) tv.pressPower();
    await until(() => app.takeover.tvState === 'off', 'the TV to be off');
  };
  /** What the page does when it opens. Returns the message it was given to show. */
  const loadPage = async () => {
    const html = await (await fetch(sim.url)).text();
    await fetch(`${sim.url}api/hello`, { method: 'POST', headers: { 'X-Homeward': '1' }, body: '{}' });
    return JSON.parse(/id="data">(.*?)<\/script>/s.exec(html)[1]).notice;
  };
  tv.pressPower();
  await shows('17');
  assert.equal(await loadPage(), null);
  await off();
  return { sim, tv, app, notices, shows, check, off, loadPage };
}

describe('TV updates', { concurrency: true }, () => {
  test('steps aside once, then confirms the home screen still works', async (t) => {
    const { tv, app, notices, shows, check, off, loadPage } = await setup(t);
    const launches = tv.launches.length;
    tv.installUpdate(NEW);
    tv.pressPower();
    await sleep(350);
    assert.equal(tv.app.APP_ID, '1', "Vizio's message was covered up");
    assert.equal(tv.launches.length, launches);
    await shows('17');
    assert.match(await loadPage(), /firmware 5\.730\.1\.1-1/);
    await check('passed');
    await until(() => notices.length, 'the notice');
    assert.match(notices[0], /firmware 5\.720\.10\.1-1 -> 5\.730\.1\.1-1, web engine 128\.1\.9\.3 -> 132\.0\.1\. The home screen still works/);

    // Back to normal from then on.
    assert.equal(await loadPage(), null);
    await off();
    const from = Date.now();
    tv.pressPower();
    await shows('17');
    assert.ok(Date.now() - from < updates.standAsideMs, 'stepped aside twice');
    assert.equal(notices.length, 1);
    assert.equal(app.updates.state.unseen, false);
  });

  test("leaves Vizio's home in place if the launcher stops working, and recovers", async (t) => {
    const { tv, app, notices, shows, check, off, loadPage } = await setup(t);
    tv.brokenApps.add('4/17');
    tv.installUpdate(NEW);
    tv.pressPower();
    await check('failed');
    const launches = tv.launches.length;
    await sleep(400);
    assert.equal(tv.launches.length, launches, 'kept trying');
    assert.equal(tv.app.APP_ID, '1');
    await until(() => notices.length, 'the notice');
    assert.match(notices[0], /Problem: the home screen didn't open/);

    tv.brokenApps.clear();
    await off();
    tv.pressPower();
    await shows('17');
    await until(() => app.updates.deadline, 'the check to start');
    await loadPage();
    await check('passed');
  });

  test("goes back to Vizio's home if our page opens but stays blank", async (t) => {
    const { tv, shows, check } = await setup(t);
    tv.installUpdate(NEW);
    tv.pressPower();
    await shows('17'); // and never calls home
    await check('failed');
    await shows('1');
    await sleep(300);
    assert.equal(tv.app.APP_ID, '1');
  });

  test('says so if the update undid the pairing', async (t) => {
    const { tv, notices, check } = await setup(t);
    tv.token = 'changed';
    tv.installUpdate(NEW);
    tv.pressPower();
    await check('failed');
    await until(() => notices.length, 'the notice');
    assert.match(notices[0], /needs pairing again/);
  });

  test("a new version of Vizio's home alone changes nothing", async (t) => {
    const { tv, app, notices, shows } = await setup(t);
    tv.installUpdate({ home: '26.10.02.1' });
    tv.pressPower();
    await shows('17');
    assert.equal(app.updates.state.check, 'none');
    assert.equal(app.updates.state.versions.vizioHome, '26.10.02.1');
    assert.deepEqual(notices, []);
  });

  test('remembers versions across restarts, and ignores failed or partial answers', async (t) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'homeward-'));
    t.after(() => fs.rmSync(folder, { recursive: true }));
    let answer;
    const start = () => {
      const tv = { deviceInfo: async () => answer ?? Promise.reject(new Error('unreachable')) };
      return new UpdateWatcher({ tv, takeover: new Takeover({ tv, homeUrl: 'http://x/' }), file: path.join(folder, 'data', 'v.json') });
    };
    const info = (VERSION, conjure) => ({ SYSTEM_INFO: { VERSION }, BINARIES: { conjure } });
    assert.equal(await start().look(), false);
    answer = info('1', '128');
    assert.equal(await start().look(), false); // the first reading is the starting point
    answer = info('1', undefined);
    assert.equal(await start().look(), false);
    answer = {};
    assert.equal(await start().look(), false);
    answer = info('2', '128');
    assert.equal(await start().look(), true);
    assert.equal(await start().look(), false);
    assert.deepEqual([start().state.check, start().state.unseen], ['pending', true]);
  });
});
