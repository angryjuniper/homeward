// Runs the real server against a simulated TV, with a virtual remote in the browser.
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { ROOT, resolveConfig } from '../server/config.js';
import { sendFile, sendJson } from '../server/http.js';
import { MockJellyfin } from './mock-jellyfin.js';
import { MockTv } from './mock-tv.js';

// The simulated Jellyfin is on another port, and the simulator shows it in a frame.
const SIM_POLICY = "default-src 'self'; frame-src http://127.0.0.1:*";

const WEB_LAUNCHER = '4/17';

export async function startSimulator({ port = 8787, takeover, updates, tvOptions, config: overrides = {} } = {}) {
  const tv = await new MockTv(tvOptions).listen();
  const jellyfin = await new MockJellyfin(tv).listen();
  const example = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8'));
  const config = resolveConfig({
    ...example,
    ...overrides,
    tv: { host: '127.0.0.1', port: tv.port },
    jellyfin: { launchUrl: jellyfin.launchUrl },
    takeover,
    updates,
  });

  let release = 720;
  const buttons = {
    power: () => tv.pressPower(),
    home: () => tv.pressHome(),
    'break-jellyfin': () => (jellyfin.failWith = jellyfin.failWith ? null : "Couldn't reach the TV: simulated failure"),
    'break-launcher': () => tv.brokenApps.delete(WEB_LAUNCHER) || tv.brokenApps.add(WEB_LAUNCHER),
    update: () => tv.installUpdate({ firmware: `5.${(release += 10)}.1.1-1` }),
  };

  let app;
  const extra = (req, res, pathname) => {
    if (!pathname.startsWith('/sim')) return false;
    const name = pathname.slice('/sim/'.length);
    if (req.method === 'POST' && buttons[name]) {
      buttons[name]();
      sendJson(res, 200, {});
    } else if (name === 'state') {
      sendJson(res, 200, {
        on: tv.isOn,
        app: tv.app,
        name: appName(config, tv.app),
        jellyfinBroken: Boolean(jellyfin.failWith),
        launcherBroken: tv.brokenApps.has(WEB_LAUNCHER),
        events: app.events,
      });
    } else {
      sendFile(res, path.join(ROOT, 'sim', 'ui'), name || 'index.html', SIM_POLICY);
    }
    return true;
  };

  app = createApp({ config, authToken: tv.token, homeUrl: null, extra });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(port, '127.0.0.1', resolve);
  });
  // The port, and so the address, is only known once the server is listening.
  const url = `http://127.0.0.1:${app.server.address().port}/`;
  app.takeover.homeUrl = url;
  app.start();

  return {
    url,
    tv,
    jellyfin,
    app,
    async close() {
      await app.close();
      await jellyfin.close();
      await tv.close();
    },
  };
}

function appName(config, current) {
  const match = Object.values(config.apps).find(
    ({ launch }) => launch && launch.nameSpace === current.NAME_SPACE && launch.appId === current.APP_ID,
  );
  return match?.name ?? null;
}

if (process.argv[1] === import.meta.filename) {
  // Shorter waits than on a real TV, so an update can be watched from start to finish.
  const updates = { standAsideMs: 10_000, everyMs: 5000 };
  const sim = await startSimulator({ port: Number(process.env.PORT) || 8787, updates });
  console.log(`Simulator: ${sim.url}sim/`);
  console.log('No real TV is contacted. Press Ctrl+C to stop.');
}
