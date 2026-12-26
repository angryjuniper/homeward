// Reads the TV's public device info. Changes nothing, needs no pairing, and prints no identifiers.
import { SmartCast } from './smartcast.js';
import { readVersions } from './updates.js';

const host = process.argv[2];
if (!host) {
  console.error('Usage: npm run probe -- <TV IP address>');
  process.exit(1);
}
const tv = new SmartCast({ host, timeoutMs: 8000 });
try {
  const info = await tv.deviceInfo();
  console.log(JSON.stringify({ model: info.MODEL_NAME, ...readVersions(info) }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  tv.close();
}
