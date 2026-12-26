import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ROOT, jellyfinWarning, readAuth, resolveConfig, writeAuth } from '../server/config.js';
import { launchJellyfin } from '../server/jellyfin.js';
import { SmartCast } from '../server/smartcast.js';
import { MockTv } from '../sim/mock-tv.js';
import { createServer } from '../server/http.js';
import { startSimulator } from '../sim/run.js';
import { until } from './browser.js';

const example = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8'));

test('TV client: pairs, reads state and launches over HTTPS', async (t) => {
  const mock = await new MockTv({ launchDelayMs: 5 }).listen();
  const tv = new SmartCast({ host: '127.0.0.1', port: mock.port, timeoutMs: 500 });
  t.after(() => (tv.close(), mock.close()));

  assert.equal((await tv.deviceInfo()).MODEL_NAME, 'SIMULATED');
  await assert.rejects(tv.currentApp(), { code: 'AUTH' });
  const challenge = await tv.startPairing('test-device', 'Test');
  await assert.rejects(tv.finishPairing(challenge, '0000'), { code: 'AUTH' });
  tv.authToken = await tv.finishPairing(challenge, '1234');

  assert.equal(await tv.isOn(), false);
  mock.pressPower();
  assert.equal(await tv.isOn(), true);
  assert.deepEqual(await tv.currentApp(), { nameSpace: 4, appId: '1', message: '{"app":"home","bundle":"bundles/home"}' });
  await tv.launchPage('http://example.test/');
  assert.deepEqual(mock.launches, [{ NAME_SPACE: 4, APP_ID: '17', MESSAGE: 'http://example.test/' }]);

  mock.asleep = true;
  await assert.rejects(tv.isOn(), { code: 'UNREACHABLE' });
});

test('Jellyfin: trusts the page text, not the HTTP status', async () => {
  const answer = (body, status = 200) => async () => new Response(body, { status });
  const link = 'http://192.168.1.10:8096/Vizio/Launch';
  await launchJellyfin(link, answer('<p>Launched on the TV.</p>'));
  await assert.rejects(launchJellyfin(link, answer("<p>Couldn't reach the TV: timed out</p>")), /timed out/);
  await assert.rejects(launchJellyfin(link, answer('', 404)), /not installed/);
  await assert.rejects(launchJellyfin(link, answer('', 500)), /HTTP 500/);
  await assert.rejects(launchJellyfin(link, async () => Promise.reject(new TypeError('fetch failed'))), /didn't answer/);
});

test('config: the example is valid and mistakes are named', () => {
  assert.equal(resolveConfig(example).home[0], 'jellyfin');
  assert.throws(() => resolveConfig({ ...example, tv: {} }), /tv\.host/);
  assert.throws(() => resolveConfig({ ...example, home: ['nope'] }), /unknown app "nope"/);
  assert.throws(() => resolveConfig({ ...example, home: ['hulu', 'hulu'] }), /listed twice/);
  assert.throws(() => resolveConfig({ ...example, jellyfin: {} }), /launchUrl/);
});

test('config: warns when the TV could not open the Jellyfin address', () => {
  assert.equal(jellyfinWarning(resolveConfig(example)), null);
  const local = resolveConfig({ ...example, jellyfin: { launchUrl: 'http://localhost:8096/Vizio/Launch' } });
  assert.match(jellyfinWarning(local), /localhost/);
});

test('the pairing token is stored privately', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'homeward-auth-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const file = path.join(folder, 'auth.json');
  assert.equal(readAuth(file), null);
  writeAuth({ authToken: 'x' }, file);
  assert.deepEqual(readAuth(file), { authToken: 'x' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('HTTP: opens listed apps only, refuses cross-site posts, and leaks nothing', async (t) => {
  const sim = await startSimulator({ port: 0 });
  t.after(() => sim.close());
  const post = (route, headers = { 'X-Homeward': '1' }) => fetch(sim.url + route, { method: 'POST', headers });

  const html = await (await fetch(sim.url)).text();
  const home = JSON.parse(/id="data">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(home.home.map(({ id }) => id), example.home);
  assert.equal(home.library.at(-1).id, 'vizio-home');

  assert.equal(home.measure, false);

  assert.equal((await post('api/open/hulu', {})).status, 403);
  assert.equal((await post('api/open/unlisted')).status, 404);
  assert.equal((await post('api/open/hulu')).status, 200);
  assert.deepEqual(sim.tv.launches.at(-1), { NAME_SPACE: 2, APP_ID: '3', MESSAGE: null });

  for (const route of ['..%2fconfig.example.json', '%2e%2e/package.json', 'fonts/..%2f..%2fserver/apps.json', 'artwork/..%2fpackage.json']) {
    assert.equal((await fetch(sim.url + route)).status, 404, route);
  }
  const everything = JSON.stringify([home, await (await fetch(`${sim.url}api/status`)).json()]);
  assert.ok(!everything.includes(sim.tv.token));
});

test('logos are optional', async (t) => {
  const logoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'homeward-logos-'));
  fs.writeFileSync(path.join(logoRoot, 'hulu.svg'), '<svg viewBox="0 0 1 1"></svg>');
  const server = createServer({ config: resolveConfig(example), notice: () => null, logoRoot });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => (server.close(), fs.rmSync(logoRoot, { recursive: true })));
  const html = await (await fetch(`http://127.0.0.1:${server.address().port}/`)).text();
  const { home } = JSON.parse(/id="data">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(home.filter(({ logo }) => logo).map(({ id }) => id), ['hulu']);
});

test('end to end: power, Home, apps and Jellyfin against the simulated TV', async (t) => {
  const quick = { pollMs: 40, slowPollMs: 40, powerMs: 40, watchMs: 20, confirmMs: 20, settleMs: 400, launchGraceMs: 400 };
  const sim = await startSimulator({ port: 0, takeover: quick, tvOptions: { launchDelayMs: 60, powerOffMs: 15 } });
  t.after(() => sim.close());
  const showing = () => `${sim.tv.app.NAME_SPACE}/${sim.tv.app.APP_ID} ${sim.tv.app.MESSAGE}`;
  const shows = (expected) => until(() => showing().startsWith(expected), `${expected}, still ${showing()}`);
  const open = (id) => fetch(`${sim.url}api/open/${id}`, { method: 'POST', headers: { 'X-Homeward': '1' } });
  const ours = `4/17 ${sim.url}`;

  sim.tv.pressPower();
  await shows(ours);
  assert.equal((await open('netflix')).status, 200);
  await shows('3/1');
  sim.tv.pressHome();
  await shows(ours);
  assert.equal((await open('jellyfin')).status, 200);
  await shows('4/17 http://127.0.0.1');
  await until(() => showing().endsWith('/web/'), 'Jellyfin');
  const launches = sim.tv.launches.length;
  await new Promise((resolve) => setTimeout(resolve, 800));
  assert.equal(sim.tv.launches.length, launches, 'Jellyfin was interrupted');

  sim.jellyfin.failWith = "Couldn't reach the TV: simulated";
  const failed = await open('jellyfin');
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /simulated/);

  sim.tv.pressPower();
  await until(() => !sim.tv.isOn, 'power off');
  sim.tv.pressPower();
  await shows(ours);
});
