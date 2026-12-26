import dgram from 'node:dgram';
import { createApp } from './app.js';
import { VERSIONS_FILE, jellyfinWarning, loadConfig, readAuth } from './config.js';

/** This machine's address as the TV sees it. Connecting a UDP socket sends nothing. */
function localAddressTowards(host) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    socket.on('error', reject);
    socket.connect(9, host, () => {
      const { address } = socket.address();
      socket.close();
      resolve(address);
    });
  });
}

async function main() {
  const config = loadConfig();
  const authToken = readAuth()?.authToken;
  if (!authToken) throw new Error('Not paired with the TV yet. Run: npm run pair');
  const warning = jellyfinWarning(config);
  if (warning) console.warn(`Warning: ${warning}`);

  const base = config.server.publicUrl ?? `http://${await localAddressTowards(config.tv.host)}:${config.server.port}`;
  const homeUrl = new URL('/', base).href;
  // Seen when starting before the network is up. The service then tries again.
  if (new URL(homeUrl).hostname === '0.0.0.0') throw new Error('No network yet');
  const once = process.argv.includes('--once');
  const app = createApp({
    config,
    measure: once,
    versionsFile: VERSIONS_FILE,
    authToken,
    homeUrl,
    onEvent: ({ at, type, detail }) => console.log(new Date(at).toISOString(), type, detail),
  });
  app.server.listen(config.server.port, () => {
    console.log(`Serving ${homeUrl}`);
    if (!once) return app.start();
    console.log('Opening the page once. Press Home on the remote to leave it. Takeover is off.');
    app.tv.launchPage(homeUrl).catch((error) => console.error(error.message));
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close().then(() => process.exit(0)));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
