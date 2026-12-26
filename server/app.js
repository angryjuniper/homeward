// Wires the pieces together. Used by both the real server and the simulator.
import { createServer } from './http.js';
import { launchJellyfin } from './jellyfin.js';
import { SmartCast } from './smartcast.js';
import { Takeover } from './takeover.js';
import { UpdateWatcher } from './updates.js';

const EVENT_LIMIT = 100;

export function createApp({ config, authToken, homeUrl, extra, measure, versionsFile, onEvent = () => {} }) {
  const tv = new SmartCast({ ...config.tv, authToken });
  const events = [];
  let page = null;
  let speed = null;

  const log = (type, detail) => {
    const event = { at: Date.now(), type, detail };
    events.push(event);
    if (events.length > EVENT_LIMIT) events.shift();
    onEvent(event);
  };
  const takeover = new Takeover({ tv, homeUrl, settings: config.takeover, log });

  /** Logs something the owner should know, and sends it to `notifyUrl` if there is one. */
  async function tell(message) {
    log('notice', message);
    if (!config.notifyUrl) return;
    try {
      const response = await fetch(config.notifyUrl, { method: 'POST', body: message, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      log('error', `Could not send that notice: ${error.message}`);
    }
  }
  const updates = new UpdateWatcher({ tv, takeover, file: versionsFile, settings: config.updates, log, tell });

  async function open(id) {
    const app = config.apps[id];
    log('open', app.name);
    try {
      if (app.kind === 'vizio-home') {
        takeover.allowVizioHome();
        await tv.launchVizioHome();
        return;
      }
      takeover.appLaunching();
      if (app.kind === 'jellyfin') await launchJellyfin(config.jellyfin.launchUrl);
      else await tv.launch(app.launch);
    } catch (error) {
      if (app.kind === 'vizio-home') takeover.resume('Vizio Home did not open');
      log('error', error.message);
      throw error;
    }
  }

  const server = createServer({
    config,
    open,
    extra,
    measure,
    status: () => ({ tv: takeover.tvState, pause: takeover.pause, page, speed, updates: updates.state, events }),
    notice: () => updates.notice,
    onHello: (hello) => {
      page = hello;
      updates.pageLoaded();
      log('page', `ready ${hello.loadMs} ms after the TV asked for it, ${JSON.stringify(hello.timing ?? {})}, ${hello.width}x${hello.height} @${hello.pixelRatio} ${hello.userAgent}`);
    },
    onSpeed: (result) => {
      speed = result;
      const { presses, medianMs, worstMs, frames, late } = result;
      log('speed', `${presses} presses answered in ${medianMs} ms (worst ${worstMs}); ${late} of ${frames} frames late`);
    },
  });

  return {
    server,
    tv,
    takeover,
    updates,
    events,
    start() {
      takeover.start();
      updates.start();
    },
    close() {
      takeover.stop();
      updates.stop();
      tv.close();
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
